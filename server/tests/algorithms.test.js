// Модульні тести алгоритмів п. 2.2. Очікувані числа взято з прикладів пояснювальної записки.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { budgetState, countPersons, planBudget, splitByWeights } from '../src/algorithms/budget.js';
import { sumByCurrency, toBudgetCurrency } from '../src/algorithms/currency.js';
import { adultSeats, kidsPlan } from '../src/algorithms/kids.js';
import { haversine, rankVendors } from '../src/algorithms/ranking.js';
import { autoSeat, checkMove } from '../src/algorithms/seating.js';
import { isOverdue, progress, taskDueDate } from '../src/algorithms/tasks.js';

const WEIGHTS = [0.45, 0.12, 0.12, 0.1, 0.08, 0.05, 0.05, 0.03];
const items = (closed = {}) => WEIGHTS.map((weight, i) => ({ weight, fact: closed[i] ?? 0, isClosed: i in closed }));
const sum = (a) => Math.round(a.reduce((s, x) => s + x, 0) * 100) / 100;

test('Бюджет: початковий розподіл збігається з табл. 2.4', () => {
  assert.deepEqual(planBudget(400000, items()), [180000, 48000, 48000, 40000, 32000, 20000, 20000, 12000]);
});
test('Бюджет: перерозподіл після закриття категорії збігається з табл. 2.4', () => {
  const plan = planBudget(400000, items({ 0: 190000 }));
  assert.deepEqual(plan, [190000, 45818.18, 45818.18, 38181.82, 30545.45, 19090.91, 19090.91, 11454.55]);
  assert.equal(sum(plan), 400000);
});
test('Бюджет: сума часток завжди дорівнює бюджету до копійки', () => {
  for (const total of [0, 0.01, 100, 333333.33, 999999.99]) {
    assert.equal(sum(splitByWeights(total, WEIGHTS)), total);
    assert.equal(sum(splitByWeights(total, [1, 1, 1])), total);
  }
});
test("Бюджет: план відкритих категорій не стає від'ємним", () => {
  assert.deepEqual(planBudget(100, [{ weight: 0.5, fact: 150, isClosed: true }, { weight: 0.5, fact: 0, isClosed: false }]), [150, 0]);
});
test('Бюджет: межі станів 0,9 і 1 за формулою (2.4)', () => {
  assert.deepEqual([900, 901, 1000, 1001].map((f) => budgetState(f, 1000)), ['ok', 'warning', 'warning', 'over']);
});
test('Гості: супутників враховано лише для тих, хто прийде (2.5)', () => {
  assert.equal(countPersons([
    { rsvpStatus: 'accepted', plusOnes: 2 }, { rsvpStatus: 'declined', plusOnes: 3 }, { rsvpStatus: 'accepted', plusOnes: 0 },
  ]), 4);
});

test('Валюти: витрата перераховується у валюту бюджету (2.2)', () => {
  const uah = { currency: 'UAH', rate: 1 };
  const usd = { currency: 'USD', rate: 40 };
  assert.equal(toBudgetCurrency({ amount: 150, currency: 'EUR', rate: 50 }, uah), 7500);
  assert.equal(toBudgetCurrency({ amount: 1000, currency: 'UAH', rate: 1 }, usd), 25);
  assert.equal(toBudgetCurrency({ amount: 100, currency: 'EUR', rate: 50 }, usd), 125);
  // Та сама валюта: сума не залежить від курсу
  assert.equal(toBudgetCurrency({ amount: 100, currency: 'USD', rate: 43 }, usd), 100);
});
test('Валюти: підсумки рахуються окремо для кожної валюти', () => {
  assert.deepEqual(sumByCurrency([{ currency: 'EUR', amount: 10.1 }, { currency: 'UAH', amount: 5 }, { currency: 'EUR', amount: 0.2 }]),
    [{ currency: 'UAH', amount: 5 }, { currency: 'EUR', amount: 10.3 }]);
});

const PHOTOGRAPHERS = [
  { name: 'А', price: 18000, rating: 4.9, reviews: 120, distance: 12 },
  { name: 'Б', price: 12000, rating: 4.6, reviews: 40, distance: 5 },
  { name: 'В', price: 25000, rating: 5, reviews: 15, distance: 30 },
];
test('Підрядники: оцінки збігаються з табл. 2.5', () => {
  const r = rankVendors(PHOTOGRAPHERS);
  assert.deepEqual(r.map((v) => v.name), ['А', 'Б', 'В']);
  assert.deepEqual(r.map((v) => v.score.toFixed(3)), ['0.695', '0.597', '0.350']);
});
test('Підрядники: більша вага ціни виводить найдешевшого на перше місце', () => {
  assert.equal(rankVendors(PHOTOGRAPHERS, { price: 80, rating: 10, reviews: 5, distance: 5 })[0].name, 'Б');
});
test('Підрядники: єдиний варіант отримує оцінку 1, порожній список не дає помилки', () => {
  assert.equal(rankVendors([PHOTOGRAPHERS[0]])[0].score.toFixed(3), '1.000');
  assert.deepEqual(rankVendors([]), []);
});
test('Підрядники: відстань між Львовом і Києвом близько 468 км (2.7)', () => {
  assert.ok(Math.abs(haversine(49.8397, 24.0297, 50.4501, 30.5234) - 468) < 3);
});

/** Перевіряє всі обмеження (2.9). */
function assertValid(units, tables, conflicts, result) {
  for (const t of tables) {
    const here = units.filter((u) => result.seats.get(u.id) === t.id);
    assert.ok(here.reduce((s, u) => s + u.size, 0) <= t.capacity, 'перевищено місткість');
  }
  for (const [a, b] of conflicts) {
    if (result.seats.has(a)) assert.notEqual(result.seats.get(a), result.seats.get(b), 'конфліктна пара разом');
  }
  assert.equal(result.seats.size + result.unseated.length, units.length);
}
test('Розсадка: групи, що вміщуються, сидять разом', () => {
  const units = [1, 2, 3, 4, 5, 6].map((id) => ({ id, size: 1, groupId: id <= 3 ? 1 : 2 }));
  const tables = [{ id: 1, capacity: 3 }, { id: 2, capacity: 3 }];
  const r = autoSeat(units, tables, []);
  assertValid(units, tables, [], r);
  assert.equal(r.quality, 6);
});
test('Розсадка: конфліктна пара з однієї групи сидить окремо', () => {
  const units = [1, 2, 3].map((id) => ({ id, size: 1, groupId: 1 }));
  const tables = [{ id: 1, capacity: 4 }, { id: 2, capacity: 4 }];
  const r = autoSeat(units, tables, [[1, 2]]);
  assertValid(units, tables, [[1, 2]], r);
  assert.deepEqual(r.unseated, []);
});
test('Розсадка: повідомляє, скільки місць бракує', () => {
  const r = autoSeat([{ id: 1, size: 5, groupId: null }], [{ id: 1, capacity: 3 }], []);
  assert.deepEqual([r.ok, r.missing], [false, 2]);
});
test('Розсадка: одиниця, більша за будь-який стіл, лишається нерозсадженою', () => {
  const r = autoSeat([{ id: 1, size: 4, groupId: null }], [{ id: 1, capacity: 3 }, { id: 2, capacity: 3 }], []);
  assert.deepEqual(r.unseated, [1]);
});
test('Розсадка: 200 випадкових наборів не порушують обмежень', () => {
  let seed = 42;
  const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let k = 0; k < 200; k++) {
    const units = Array.from({ length: 5 + rnd(40) }, (_, i) => ({ id: i + 1, size: 1 + rnd(3), groupId: rnd(5) || null }));
    const tables = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, capacity: 6 + rnd(6) }));
    const conflicts = Array.from({ length: rnd(6) }, () => [1 + rnd(units.length), 1 + rnd(units.length)]).filter(([a, b]) => a !== b);
    const r = autoSeat(units, tables, conflicts);
    if (r.ok) assertValid(units, tables, conflicts, r);
  }
});
test('Розсадка: 200 гостей розраховуються швидше ніж за 2 секунди', () => {
  const units = Array.from({ length: 200 }, (_, i) => ({ id: i + 1, size: 1 + (i % 2), groupId: 1 + (i % 12) }));
  const tables = Array.from({ length: 32 }, (_, i) => ({ id: i + 1, capacity: 10 }));
  const start = performance.now();
  assertValid(units, tables, [], autoSeat(units, tables, []));
  assert.ok(performance.now() - start < 2000);
});
test('Розсадка: ручне переміщення за повний стіл відхиляється', () => {
  const table = { number: 1, capacity: 2 };
  assert.match(checkMove({ id: 1, size: 2, name: 'А' }, table, [{ id: 2, size: 1, name: 'Б' }], new Set()), /вільних місць: 1/);
  assert.equal(checkMove({ id: 1, size: 1, name: 'А' }, table, [{ id: 2, size: 1, name: 'Б' }], new Set()), null);
});

test('Задачі: термін рахується від дати весілля (2.11)', () => {
  assert.equal(taskDueDate('2027-06-12', 30, '2026-12-15'), '2027-05-13');
});
test('Задачі: минулий термін стає «сьогодні + 7 днів», але не після весілля', () => {
  assert.equal(taskDueDate('2027-03-15', 180, '2026-12-15'), '2026-12-22');
  assert.equal(taskDueDate('2026-12-18', 180, '2026-12-15'), '2026-12-18');
});
test('Задачі: прострочення і прогрес (2.11)–(2.12)', () => {
  assert.equal(isOverdue({ status: 'todo', dueDate: '2026-12-14' }, '2026-12-15'), true);
  assert.equal(isOverdue({ status: 'todo', dueDate: '2026-12-15' }, '2026-12-15'), false);
  assert.equal(isOverdue({ status: 'done', dueDate: '2026-12-14' }, '2026-12-15'), false);
  assert.equal(progress([{ status: 'done' }, { status: 'todo' }, { status: 'todo' }]), 33);
  assert.equal(progress([]), 0);
});

const RULE = { on: true, minAge: 4, maxAge: 12, least: 5 };
const family = (id, childAges, plusOnes = 1) => ({ id, plusOnes, childAges });
test('Діти: окремий стіл лише для дітей 4–12 років і лише коли їх достатньо', () => {
  const guests = [family(1, [2, 6, 9]), family(2, [5, 13]), family(3, [7, 11])];
  // Віком 4–12: 6, 9, 5, 7, 11 — п'ятеро, тож стіл потрібен
  const plan = kidsPlan(guests, RULE);
  assert.equal(plan.active, true);
  assert.equal(plan.total, 5);
  assert.deepEqual([...plan.perGuest], [[1, 2], [2, 1], [3, 2]]);
  // Малюк і підліток сидять із батьками
  assert.deepEqual(guests.map((g) => adultSeats(g, plan)), [3, 3, 2]);
});
test('Діти: двоє дітей сидять із батьками, окремий стіл не потрібен', () => {
  const guests = [family(1, [6]), family(2, [8])];
  const plan = kidsPlan(guests, RULE);
  assert.equal(plan.active, false);
  assert.equal(plan.total, 2);
  assert.deepEqual(guests.map((g) => adultSeats(g, plan)), [3, 3]);
  // Пара вимкнула дитячий стіл або змінила межі віку
  assert.equal(kidsPlan([family(1, [5, 6, 7, 8, 9])], { ...RULE, on: false }).active, false);
  assert.equal(kidsPlan([family(1, [5, 6])], { ...RULE, least: 2 }).active, true);
  assert.equal(countPersons([{ rsvpStatus: 'accepted', plusOnes: 1, childAges: [3, 7] }]), 4);
});
