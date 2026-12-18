// Інтеграційні тести REST API. Працюють з окремою базою wedding_planner_test,
// яка створюється заново перед кожним запуском.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import request from 'supertest';
import { SERVER_DIR } from '../src/env.js';

const testUrl = new URL(process.env.DATABASE_URL);
testUrl.pathname = '/wedding_planner_test';
process.env.DATABASE_URL = testUrl.href;

// Замість НБУ відповідає локальний сервер у тому самому форматі
let bankWorks = true;
const bank = createServer((_req, res) => {
  res.statusCode = bankWorks ? 200 : 500;
  res.end(JSON.stringify([
    { r030: 840, txt: 'Долар США', rate: 40, cc: 'USD', exchangedate: '15.12.2026', special: null },
    { r030: 978, txt: 'Євро', rate: 50, cc: 'EUR', exchangedate: '15.12.2026', special: null },
    { r030: 392, txt: 'Єна', rate: 0.3, cc: 'JPY', exchangedate: '15.12.2026', special: null },
  ]));
});

let app, prisma, addDays, today;
const tokens = {};
let wedding, hallId;

const call = (method, path, who, body) => {
  const r = request(app)[method](path);
  if (who) r.set('Authorization', `Bearer ${tokens[who]}`);
  return body === undefined ? r : r.send(body);
};

before(async () => {
  await new Promise((ok) => bank.listen(0, '127.0.0.1', ok));
  process.env.NBU_URL = `http://127.0.0.1:${bank.address().port}/`;
  execFileSync(process.execPath, ['scripts/db-setup.js', '--reset', '--no-seed'], { cwd: SERVER_DIR, env: process.env });
  ({ default: app } = await import('../src/app.js'));
  ({ prisma } = await import('../src/db.js'));
  ({ addDays, today } = await import('../src/algorithms/tasks.js'));
  const { seedDictionaries } = await import('../scripts/seed.js');
  await seedDictionaries();
  for (const name of ['owner', 'helper', 'stranger', 'admin']) {
    const res = await request(app).post('/api/auth/register')
      .send({ email: `${name}@test.ua`, fullName: name, password: 'password1' });
    assert.equal(res.status, 201);
    tokens[name] = res.body.token;
  }
  await prisma.user.update({ where: { email: 'admin@test.ua' }, data: { role: 'admin' } });
});
after(async () => { bank.close(); await prisma.$disconnect(); });

test('Вхід: правильний пароль приймається, неправильний ні', async () => {
  const good = await call('post', '/api/auth/login', null, { email: 'OWNER@test.ua', password: 'password1' });
  assert.equal(good.status, 200);
  assert.equal(good.body.user.passwordHash, undefined);
  assert.equal((await call('post', '/api/auth/login', null, { email: 'owner@test.ua', password: 'wrong' })).status, 401);
});
test('Реєстрація: повторний e-mail і короткий пароль відхиляються', async () => {
  assert.equal((await call('post', '/api/auth/register', null, { email: 'owner@test.ua', fullName: 'x', password: 'password1' })).status, 409);
  assert.equal((await call('post', '/api/auth/register', null, { email: 'new@test.ua', fullName: 'x', password: '123' })).status, 400);
});
test('Зміна пароля: потрібен поточний, старі сеанси завершуються', async () => {
  const login = async (password) => call('post', '/api/auth/login', null, { email: 'helper@test.ua', password });
  assert.equal((await call('post', '/api/auth/password', 'helper', { current: 'wrong', password: 'password2' })).status, 400);
  assert.equal((await call('post', '/api/auth/password', 'helper', { current: 'password1', password: '123' })).status, 400);
  await new Promise((ok) => setTimeout(ok, 1100)); // час видачі токена зберігається в секундах
  const old = tokens.helper;
  const res = await call('post', '/api/auth/password', 'helper', { current: 'password1', password: 'password2' });
  assert.equal(res.status, 200);
  assert.equal((await call('get', '/api/auth/me', 'helper')).status, 401);
  tokens.helper = res.body.token;
  assert.equal((await call('get', '/api/auth/me', 'helper')).status, 200);
  assert.notEqual(tokens.helper, old);
  assert.equal((await login('password1')).status, 401);
  assert.equal((await login('password2')).status, 200);
});
test('Забутий пароль: посилання від адміністратора діє один раз', async () => {
  // Сторінка входу підказує, кому писати
  delete process.env.SUPPORT_EMAIL;
  assert.equal((await call('get', '/api/support')).body.email, 'admin@test.ua');
  process.env.SUPPORT_EMAIL = 'help@test.ua';
  assert.equal((await call('get', '/api/support')).body.email, 'help@test.ua');
  delete process.env.SUPPORT_EMAIL;
  const { id } = (await call('get', '/api/auth/me', 'stranger')).body;
  assert.equal((await call('post', `/api/admin/users/${id}/reset-link`, 'owner')).status, 403);
  const { token } = (await call('post', `/api/admin/users/${id}/reset-link`, 'admin')).body;
  // Це посилання не є входом у систему
  assert.equal((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`)).status, 401);
  assert.equal((await call('get', `/api/auth/reset/${token}`)).body.email, 'stranger@test.ua');
  const res = await call('post', `/api/auth/reset/${token}`, null, { password: 'password3' });
  assert.equal(res.status, 200);
  tokens.stranger = res.body.token;
  assert.equal((await call('post', `/api/auth/reset/${token}`, null, { password: 'password4' })).status, 404);
  assert.equal((await call('get', '/api/auth/reset/abc')).status, 404);
});
test('Без токена або з підробленим токеном доступу немає', async () => {
  assert.equal((await call('get', '/api/weddings')).status, 401);
  assert.equal((await request(app).get('/api/weddings').set('Authorization', 'Bearer abc.def.ghi')).status, 401);
});
test('Створення весілля формує бюджет і задачі', async () => {
  const res = await call('post', '/api/weddings', 'owner', {
    title: 'Тестове весілля', date: addDays(today(), 400), city: 'Львів', totalBudget: 400000, guestsEstimate: 50,
  });
  assert.equal(res.status, 201);
  wedding = `/api/weddings/${res.body.id}`;
  const budget = (await call('get', `${wedding}/budget`, 'owner')).body;
  assert.equal(budget.items.reduce((s, i) => s + i.plan, 0), 400000);
  hallId = budget.items[0].id;
  assert.equal((await call('get', `${wedding}/tasks`, 'owner')).body.length, 16);
});
test('Весілля з минулою датою або без назви не створюється', async () => {
  const base = { title: 'x', city: 'Львів', totalBudget: 1 };
  assert.equal((await call('post', '/api/weddings', 'owner', { ...base, date: '2020-01-01' })).status, 400);
  assert.equal((await call('post', '/api/weddings', 'owner', { ...base, title: ' ', date: addDays(today(), 9) })).status, 400);
});
test('Чуже весілля недоступне, а співорганізатор не може його видалити', async () => {
  assert.equal((await call('get', wedding, 'stranger')).status, 404);
  assert.equal((await call('get', `${wedding}/guests`, 'stranger')).status, 404);
  assert.equal((await call('post', `${wedding}/members`, 'owner', { email: 'helper@test.ua' })).status, 201);
  assert.equal((await call('get', wedding, 'helper')).body.role, 'coorganizer');
  assert.equal((await call('delete', wedding, 'helper')).status, 403);
  assert.equal((await call('post', `${wedding}/members`, 'helper', { email: 'stranger@test.ua' })).status, 403);
});
test('Співорганізатор приєднується за посиланням', async () => {
  assert.equal((await call('post', `${wedding}/invite`, 'helper')).status, 403);
  const { token } = (await call('post', `${wedding}/invite`, 'owner')).body;
  const page = (await call('get', `/api/join/${token}`)).body;
  assert.deepEqual([page.title, page.owner], ['Тестове весілля', 'owner']);
  assert.equal((await call('post', `/api/join/${token}`)).status, 401);
  assert.equal((await call('post', `/api/join/${token}`, 'stranger')).status, 200);
  assert.equal((await call('get', wedding, 'stranger')).body.role, 'coorganizer');
  // Власник за цим посиланням не втрачає своєї ролі
  await call('post', `/api/join/${token}`, 'owner');
  assert.equal((await call('get', wedding, 'owner')).body.role, 'owner');
  // Після вилучення старе посилання не діє
  const { id } = (await call('get', '/api/auth/me', 'stranger')).body;
  assert.equal((await call('delete', `${wedding}/members/${id}`, 'owner')).status, 204);
  assert.equal((await call('post', `/api/join/${token}`, 'stranger')).status, 404);
  assert.equal((await call('get', wedding, 'stranger')).status, 404);
});
test('Пара задає власні частки бюджету, довідник не змінюється', async () => {
  const w = (await call('post', '/api/weddings', 'stranger', { title: 'Частки', date: addDays(today(), 90), city: 'Львів', totalBudget: 100000 })).body;
  const base = `/api/weddings/${w.id}`;
  const { items } = (await call('get', `${base}/budget`, 'stranger')).body;
  // Разом 120: система зводить до 100%
  const weights = items.map((i, k) => ({ id: i.id, weight: k === 0 ? 90 : k === 1 ? 30 : 0 }));
  const res = await call('put', `${base}/budget/weights`, 'stranger', { weights });
  assert.deepEqual(res.body.items.slice(0, 3).map((i) => i.plan), [75000, 25000, 0]);
  assert.equal(res.body.items[0].typicalWeight, items[0].typicalWeight);
  assert.equal((await call('put', `${base}/budget/weights`, 'stranger', { weights: weights.slice(1) })).status, 400);
  assert.equal((await call('put', `${base}/budget/weights`, 'stranger', { weights: weights.map((x) => ({ ...x, weight: 0 })) })).status, 400);
  assert.equal((await call('put', `${base}/budget/weights`, 'owner', { weights })).status, 404);
  await call('delete', base, 'stranger');
});
test('Нову задачу може додати і власник, і співорганізатор', async () => {
  for (const who of ['owner', 'helper']) {
    const { id } = (await call('get', '/api/auth/me', who)).body;
    const task = await call('post', `${wedding}/tasks`, who, { title: 'Замовити торт', dueDate: addDays(today(), 30), assigneeId: id });
    assert.equal(task.status, 201);
    assert.equal(task.body.assignee, who);
    await call('delete', `/api/tasks/${task.body.id}`, who);
  }
});
test('Закриття категорії перерозподіляє бюджет', async () => {
  const { categoryId } = (await call('get', `${wedding}/budget`, 'owner')).body.items[0];
  await call('post', `${wedding}/expenses`, 'owner', { title: 'Зал', amount: 190000, categoryId });
  const res = await call('patch', `/api/budget-items/${hallId}`, 'owner', { isClosed: true });
  assert.equal(res.body.items[0].plan, 190000);
  assert.equal(res.body.items[1].plan, 45818.18);
  assert.equal((await call('patch', `/api/budget-items/${hallId}`, 'stranger', { isClosed: false })).status, 404);
});
test('Витрата в іншій валюті: курс НБУ, власний курс, підсумок', async () => {
  const rates = (await call('get', '/api/rates', 'owner')).body;
  assert.deepEqual(rates, { rates: { USD: 40, EUR: 50 }, date: '15.12.2026' });
  const { categoryId } = (await call('get', `${wedding}/budget`, 'owner')).body.items[5];
  const byBank = await call('post', `${wedding}/expenses`, 'owner', { title: 'Обручки', amount: 100, currency: 'EUR', categoryId });
  assert.equal(byBank.body.rate, 50);
  const own = await call('post', `${wedding}/expenses`, 'owner', { title: 'Футляр', amount: 10, currency: 'USD', rate: 41.5, categoryId });
  assert.equal(own.body.rate, 41.5);
  const budget = (await call('get', `${wedding}/budget`, 'owner')).body;
  assert.equal(budget.items[5].fact, 5415);
  assert.deepEqual(budget.unpaid, [{ currency: 'UAH', amount: 190000 }, { currency: 'USD', amount: 10 }, { currency: 'EUR', amount: 100 }]);
  assert.equal((await call('post', `${wedding}/expenses`, 'owner', { title: 'x', amount: 1, currency: 'JPY', categoryId })).status, 400);
  // НБУ не знає цієї валюти, а курс не вказано
  assert.equal((await call('post', `${wedding}/expenses`, 'owner', { title: 'x', amount: 1, currency: 'GBP', categoryId })).status, 400);
  for (const e of [byBank, own]) await call('delete', `/api/expenses/${e.body.id}`, 'owner');
});
test('Бюджет у доларах: плани й витрати в доларах', async () => {
  const w = (await call('post', '/api/weddings', 'stranger', { title: 'USD', date: addDays(today(), 90), city: 'Львів', totalBudget: 10000, currency: 'USD' })).body;
  assert.equal(w.budgetRate, 40);
  const base = `/api/weddings/${w.id}`;
  const { categoryId } = (await call('get', `${base}/budget`, 'stranger')).body.items[0];
  await call('post', `${base}/expenses`, 'stranger', { title: 'Зал', amount: 80000, categoryId });
  await call('post', `${base}/expenses`, 'stranger', { title: 'Завдаток', amount: 500, currency: 'USD', categoryId });
  const budget = (await call('get', `${base}/budget`, 'stranger')).body;
  assert.equal(budget.currency, 'USD');
  assert.equal(budget.items[0].plan, 4500);
  assert.equal(budget.items[0].fact, 2500);
  // Зміна валюти бюджету перераховує факт за новим курсом
  await call('patch', base, 'stranger', { currency: 'UAH', totalBudget: 400000 });
  assert.equal((await call('get', `${base}/budget`, 'stranger')).body.items[0].fact, 100000);
  await call('delete', base, 'stranger');
});
test('Гість відповідає за особистим посиланням без входу', async () => {
  const guest = (await call('post', `${wedding}/guests`, 'owner', { fullName: 'Гість Перший' })).body;
  assert.equal(guest.rsvpToken.length, 64);
  assert.equal((await call('get', `${wedding}/guests?status=new`, 'owner')).body.length, 1);
  assert.equal((await call('patch', `/api/guests/${guest.id}`, 'owner', { invited: true })).body.invited, true);
  assert.equal((await call('get', `${wedding}/guests?status=new`, 'owner')).body.length, 0);
  const page = await call('get', `/api/rsvp/${guest.rsvpToken}`);
  assert.equal(page.body.guest.fullName, 'Гість Перший');
  assert.equal(page.body.wedding.totalBudget, undefined);
  const res = await call('post', `/api/rsvp/${guest.rsvpToken}`, null, { status: 'accepted', plusOnes: 1, diet: 'без глютену' });
  assert.equal(res.body.guest.status, 'accepted');
  assert.equal((await call('get', '/api/rsvp/unknown')).status, 404);
  assert.equal((await call('post', `/api/rsvp/${guest.rsvpToken}`, null, { status: 'accepted', plusOnes: 99 })).status, 400);
});
test('Розсадка: нестача місць, автоматична розсадка, конфлікт під час переміщення', async () => {
  const second = (await call('post', `${wedding}/guests`, 'owner', { fullName: 'Гість Другий', rsvpStatus: 'accepted' })).body;
  const first = (await call('get', `${wedding}/guests?search=Перший`, 'owner')).body[0];
  await call('post', `${wedding}/tables`, 'owner', { capacity: 2, count: 1 });
  assert.equal((await call('post', `${wedding}/seating/auto`, 'owner', {})).status, 409);
  await call('post', `${wedding}/tables`, 'owner', { capacity: 4, count: 1 });
  await call('post', `${wedding}/conflicts`, 'owner', { guestAId: first.id, guestBId: second.id });
  const seating = (await call('post', `${wedding}/seating/auto`, 'owner', {})).body;
  assert.equal(seating.unseated.length, 0);
  const tableOf = (id) => seating.tables.find((t) => t.guests.some((g) => g.id === id)).id;
  assert.notEqual(tableOf(first.id), tableOf(second.id));
  const big = seating.tables.find((t) => t.capacity === 4).id;
  const other = tableOf(first.id) === big ? second.id : first.id;
  const move = await call('patch', `/api/guests/${other}`, 'owner', { tableId: big });
  assert.equal(move.status, 409);
});
test('План залу: форма, розташування і поворот столу зберігаються', async () => {
  const before = (await call('get', `${wedding}/seating`, 'owner')).body;
  assert.deepEqual(before.hall, { width: 14, length: 10 });
  const { id } = before.tables[0];
  const res = await call('patch', `/api/tables/${id}`, 'owner', { shape: 'rect', posX: 3.25, posY: 4.5, rotation: 90 });
  assert.equal(res.status, 200);
  const layout = await call('post', `${wedding}/tables/layout`, 'owner', { tables: before.tables.map((t, i) => ({ id: t.id, posX: 2 + i, posY: 5, rotation: 0 })) });
  assert.deepEqual(layout.body.tables.map((t) => [t.posX, t.posY, t.rotation]), [[2, 5, 0], [3, 5, 0]]);
  assert.equal(layout.body.tables[0].shape, 'rect');
  assert.equal((await call('patch', `/api/tables/${id}`, 'owner', { rotation: 400 })).status, 400);
  assert.equal((await call('patch', `/api/tables/${id}`, 'stranger', { posX: 1 })).status, 404);
  assert.equal((await call('patch', wedding, 'owner', { hallWidth: 2 })).status, 400);
});
test('Автоматична розсадка не чіпає президіум', async () => {
  const added = (await call('post', `${wedding}/tables`, 'owner', { shape: 'head', capacity: 2 })).body;
  const head = added.tables.find((t) => t.shape === 'head');
  const guest = (await call('get', `${wedding}/guests?search=Другий`, 'owner')).body[0];
  const bride = (await call('post', `${wedding}/guests`, 'owner', { fullName: 'Аліна', rsvpStatus: 'accepted' })).body;
  assert.equal((await call('patch', `/api/guests/${guest.id}`, 'owner', { tableId: head.id })).status, 200);
  assert.equal((await call('patch', `/api/guests/${bride.id}`, 'owner', { tableId: head.id })).status, 200);
  const result = (await call('post', `${wedding}/seating/auto`, 'owner', {})).body;
  // Місця в порядку, в якому гостей посадили, а не за абеткою
  assert.deepEqual(result.tables.find((t) => t.id === head.id).guests.map((g) => g.id), [guest.id, bride.id]);
  await call('delete', `/api/tables/${head.id}`, 'owner');
});
test('Відмова гостя звільняє його місце за столом', async () => {
  const first = (await call('get', `${wedding}/guests?search=Перший`, 'owner')).body[0];
  assert.ok(first.tableId);
  await call('post', `/api/rsvp/${first.rsvpToken}`, null, { status: 'declined' });
  assert.equal((await call('get', `${wedding}/guests?search=Перший`, 'owner')).body[0].tableId, null);
});
test('Каталогом керує лише адміністратор', async () => {
  const { categoryId } = (await call('get', `${wedding}/budget`, 'owner')).body.items[1];
  const vendor = { categoryId, name: 'Фотограф', city: 'Львів', priceFrom: 20000, rating: 4.8, reviewsCount: 10 };
  assert.equal((await call('post', '/api/admin/vendors', 'owner', vendor)).status, 403);
  assert.equal((await call('post', '/api/admin/vendors', 'admin', vendor)).status, 201);
  const date = (await call('get', wedding, 'owner')).body.date;
  await call('post', '/api/admin/vendors', 'admin', { ...vendor, name: 'Зайнятий', busyDates: [date] });
  const found = (await call('get', `${wedding}/vendors?category=${categoryId}`, 'owner')).body;
  assert.deepEqual(found.vendors.map((v) => v.name), ['Фотограф']);
  assert.equal(found.hidden, 1);
});
test('Ціни підрядників в іноземній валюті порівнюються в гривнях', async () => {
  const { categoryId } = (await call('get', `${wedding}/budget`, 'owner')).body.items[2];
  const url = `${wedding}/vendors?category=${categoryId}&weights=1,0,0,0`;
  const { plan } = (await call('get', url, 'owner')).body;
  const base = { categoryId, city: 'Львів', rating: 4.5, reviewsCount: 5 };
  // Тестовий курс НБУ: 1 € = 50 грн
  await call('post', '/api/admin/vendors', 'admin', { ...base, name: 'Гривні', priceFrom: Math.floor(plan * 0.9) });
  const euro = (await call('post', '/api/admin/vendors', 'admin', { ...base, name: 'Євро', priceFrom: Math.floor((plan * 0.6) / 50), currency: 'EUR' })).body;
  assert.equal(euro.currency, 'EUR');
  // Число менше за план, але в гривнях більше: 1,25 плану
  await call('post', '/api/admin/vendors', 'admin', { ...base, name: 'Дорогий', priceFrom: Math.ceil(plan / 40), currency: 'EUR' });
  const all = (await call('get', url, 'owner')).body.vendors;
  assert.deepEqual(all.map((v) => v.name), ['Євро', 'Гривні', 'Дорогий']);
  assert.equal(all[0].price, euro.priceFrom * 50);
  assert.deepEqual([all[0].priceFrom, all[0].currency], [euro.priceFrom, 'EUR']);
  const within = (await call('get', `${url}&withinPlan=1`, 'owner')).body;
  assert.deepEqual(within.vendors.map((v) => v.name), ['Євро', 'Гривні']);
  assert.equal(within.hidden, 1);
  assert.equal((await call('post', '/api/admin/vendors', 'admin', { ...base, name: 'Х', priceFrom: 1, currency: 'JPY' })).status, 400);
});
test('Пара додає власного підрядника, якого бачить лише вона', async () => {
  const categoryId = (await call('get', `${wedding}/budget`, 'owner')).body.items[0].categoryId;
  const res = await call('post', `${wedding}/own-vendors`, 'owner',
    { name: 'Знайомий фотограф', categoryId, priceFrom: 300, currency: 'USD', phone: '+380501112233', book: true });
  assert.equal(res.status, 201);
  assert.equal(res.body.isOwn, true);
  const id = res.body.id;
  // Одразу заброньовано за вказаною ціною
  const booking = (await call('get', `${wedding}/bookings`, 'owner')).body.find((b) => b.vendorId === id);
  assert.deepEqual([booking.price, booking.currency, booking.status], [300, 'USD', 'pending']);
  // Окремий список, не в рейтингу і не в каталозі адміністратора
  const found = (await call('get', `${wedding}/vendors?category=${categoryId}`, 'owner')).body;
  assert.deepEqual(found.own.map((v) => v.id), [id]);
  assert.ok(!found.vendors.some((v) => v.id === id));
  assert.ok(!(await call('get', '/api/admin/vendors', 'admin')).body.some((v) => v.id === id));
  assert.equal((await call('patch', `/api/admin/vendors/${id}`, 'admin', { name: 'X' })).status, 404);
  // Чуже весілля не може ні бачити, ні бронювати
  const other = (await call('post', '/api/weddings', 'stranger', { title: 'Інше', date: addDays(today(), 200), city: 'Київ', totalBudget: 100000 })).body.id;
  assert.equal((await call('post', `/api/weddings/${other}/bookings`, 'stranger', { vendorId: id, price: 1 })).status, 404);
  assert.equal((await call('patch', `/api/weddings/${other}/own-vendors/${id}`, 'stranger', { name: 'X' })).status, 404);
  assert.equal((await call('patch', `${wedding}/own-vendors/${id}`, 'owner', { name: 'Фотограф Олег' })).body.name, 'Фотограф Олег');
  // Видалити можна лише після скасування бронювання
  assert.equal((await call('delete', `${wedding}/own-vendors/${id}`, 'owner')).status, 409);
  await call('patch', `${wedding}/bookings/${booking.id}`, 'owner', { status: 'cancelled' });
  assert.equal((await call('delete', `${wedding}/own-vendors/${id}`, 'owner')).status, 204);
  await call('delete', `/api/weddings/${other}`, 'stranger');
});
test('Підрядника не можна підтвердити двом весіллям на одну дату', async () => {
  const { date } = (await call('get', wedding, 'owner')).body;
  const other = (await call('post', '/api/weddings', 'stranger', { title: 'Інше', date, city: 'Львів', totalBudget: 1000 })).body;
  const vendor = (await call('get', '/api/admin/vendors', 'admin')).body.find((v) => v.name === 'Фотограф');
  const b1 = (await call('post', `${wedding}/bookings`, 'owner', { vendorId: vendor.id, price: 20000 })).body;
  const b2 = (await call('post', `/api/weddings/${other.id}/bookings`, 'stranger', { vendorId: vendor.id, price: 21000 })).body;
  assert.equal((await call('patch', `${wedding}/bookings/${b1.id}`, 'owner', { status: 'confirmed' })).status, 200);
  assert.equal((await call('patch', `/api/weddings/${other.id}/bookings/${b2.id}`, 'stranger', { status: 'confirmed' })).status, 409);
});
test('Зміна дати зсуває терміни невиконаних задач', async () => {
  const before = (await call('get', `${wedding}/tasks`, 'owner')).body;
  const { date } = (await call('get', wedding, 'owner')).body;
  await call('patch', wedding, 'owner', { date: addDays(date, 10) });
  const now = (await call('get', `${wedding}/tasks`, 'owner')).body;
  assert.equal(now[0].dueDate, addDays(before[0].dueDate, 10));
});
test('Формуються всі чотири звіти', async () => {
  for (const type of ['guests', 'budget', 'seating', 'tasks']) {
    const res = await call('get', `${wedding}/reports/${type}`, 'helper');
    assert.equal(res.status, 200);
    assert.equal(res.body.wedding.title, 'Тестове весілля');
  }
  assert.equal((await call('get', `${wedding}/reports/constructor`, 'owner')).status, 404);
});
test('Діти: відповідь гостя, налаштування пари і дитячий стіл', async () => {
  const w = `/api/weddings/${(await call('post', '/api/weddings', 'owner', {
    title: 'З дітьми', date: addDays(today(), 300), city: 'Львів', totalBudget: 100000,
  })).body.id}`;
  const add = async (fullName, plusOnes = 1) => (await call('post', `${w}/guests`, 'owner', { fullName, plusOnes })).body;
  const [a, b, c] = [await add('Родина А'), await add('Родина Б'), await add('Сам', 0)];
  // Гості відповідають самі й указують вік дітей на день весілля
  await call('post', `/api/rsvp/${a.rsvpToken}`, null, { status: 'accepted', plusOnes: 1, childAges: [1, 6, 9] });
  await call('post', `/api/rsvp/${b.rsvpToken}`, null, { status: 'accepted', plusOnes: 1, childAges: [5] });
  await call('post', `/api/rsvp/${c.rsvpToken}`, null, { status: 'accepted', plusOnes: 0 });
  assert.equal((await call('post', `/api/rsvp/${c.rsvpToken}`, null, { status: 'accepted', childAges: [30] })).status, 400);
  // Дітей 4–12 років троє: менше п'яти, тож усі сидять із батьками
  await call('post', `${w}/tables`, 'owner', { capacity: 10 });
  let seating = (await call('post', `${w}/seating/auto`, 'owner', {})).body;
  assert.equal(seating.kids.active, false);
  assert.deepEqual(seating.tables[0].guests.map((g) => g.size).sort(), [1, 3, 5]);
  // Пара знижує поріг до трьох: потрібен дитячий стіл
  assert.equal((await call('patch', w, 'owner', { kidsMinAge: 13, kidsMaxAge: 12 })).status, 400);
  assert.equal((await call('patch', w, 'owner', { kidsTableMin: 3 })).body.kidsTableMin, 3);
  const res = await call('post', `${w}/seating/auto`, 'owner', {});
  assert.equal(res.status, 409);
  assert.match(res.body.error, /дитячий стіл/);
  const kidsTable = (await call('post', `${w}/tables`, 'owner', { capacity: 6, forKids: true })).body.tables.find((t) => t.forKids);
  seating = (await call('post', `${w}/seating/auto`, 'owner', {})).body;
  const kids = seating.tables.find((t) => t.forKids);
  assert.deepEqual(kids.guests.map((g) => [g.guestId, g.size]), [[a.id, 2], [b.id, 1]]);
  assert.equal(kids.free, 3);
  // Малюк лишається з батьками: родина А займає 3 місця за дорослим столом
  assert.deepEqual(seating.tables[0].guests.map((g) => g.size).sort(), [1, 2, 3]);
  // Дорослий не сідає за дитячий стіл, діти не сідають за дорослий
  assert.equal((await call('patch', `/api/guests/${c.id}`, 'owner', { tableId: kidsTable.id })).status, 409);
  assert.equal((await call('patch', `/api/guests/${a.id}`, 'owner', { kidsTableId: seating.tables[0].id })).status, 409);
  assert.equal((await call('patch', `/api/guests/${a.id}`, 'owner', { kidsTableId: null })).status, 200);
  assert.equal((await call('get', `${w}/seating`, 'owner')).body.unseated[0].id, `k${a.id}`);
  assert.equal((await call('patch', `/api/guests/${a.id}`, 'owner', { kidsTableId: kidsTable.id })).status, 200);
  assert.equal((await call('patch', `/api/tables/${kidsTable.id}`, 'owner', { capacity: 2 })).status, 409);
  // Свято без дітей: гість не може вказати дітей
  await call('patch', w, 'owner', { withChildren: false });
  await call('post', `/api/rsvp/${b.rsvpToken}`, null, { status: 'accepted', plusOnes: 1, childAges: [5] });
  assert.deepEqual((await call('get', `/api/rsvp/${b.rsvpToken}`)).body.guest.childAges, []);
  assert.equal((await call('get', `${w}/seating`, 'owner')).body.kids.active, false);
  await call('delete', w, 'owner');
});
test('Видалення весілля видаляє пов’язані дані', async () => {
  const id = Number(wedding.split('/').pop());
  // Власний заброньований підрядник видаляється разом із весіллям
  const categoryId = (await call('get', `${wedding}/budget`, 'owner')).body.items[0].categoryId;
  await call('post', `${wedding}/own-vendors`, 'owner', { name: 'Свій', categoryId, priceFrom: 1, book: true });
  assert.equal((await call('delete', wedding, 'owner')).status, 204);
  assert.equal(await prisma.vendor.count({ where: { weddingId: id } }), 0);
  assert.equal(await prisma.guest.count({ where: { weddingId: id } }), 0);
  assert.equal(await prisma.task.count({ where: { weddingId: id } }), 0);
});
