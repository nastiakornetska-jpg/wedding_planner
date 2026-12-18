// Довідники та демонстраційні дані. Усі люди, підрядники й телефони вигадані.
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/db.js';
import { toDate } from '../src/http.js';
import { CITIES } from '../src/cities.js';
import { addDays, generateTasks, today } from '../src/algorithms/tasks.js';
import { recalcBudget } from '../src/services/budget.js';

// Початкові ваги з табл. 2.4
export const CATEGORIES = [
  ['Зал і кейтеринг', 0.45], ['Фото і відео', 0.12], ['Вбрання і краса', 0.12], ['Музика і ведучий', 0.1],
  ['Декор і флористика', 0.08], ['Обручки', 0.05], ['Резерв', 0.05], ['Поліграфія і подарунки', 0.03],
];

export const TEMPLATES = [
  ['Визначити бюджет і орієнтовну кількість гостей', 300], ['Забронювати зал', 270],
  ['Обрати фотографа і відеографа', 240], ['Обрати ведучого та музику', 210], ['Скласти список гостей', 180],
  ['Обрати весільне вбрання', 150], ['Замовити декор і флористику', 120], ['Придбати обручки', 90],
  ['Подати заяву про реєстрацію шлюбу', 60], ['Надіслати гостям посилання для підтвердження', 60],
  ['Узгодити меню з рестораном', 45], ['Замовити торт', 30], ['Уточнити відповіді гостей', 21],
  ['Скласти схему розсадки', 14], ['Передати ресторану остаточну кількість гостей', 7],
  ['Підтвердити час приїзду всіх підрядників', 3],
];

// категорія, назва, місто, ціна, рейтинг, відгуки
const VENDORS = [
  [0, 'Ресторан «Під липами»', 'Львів', 180000, 4.7, 96], [0, 'Садиба «Тиха вода»', 'Стрий', 150000, 4.8, 41],
  [0, 'Зала «Панорама»', 'Львів', 210000, 4.9, 138], [0, 'Ресторан «Старий млин»', 'Дрогобич', 125000, 4.4, 27],
  [1, 'Фотостудія «Світло»', 'Львів', 38000, 4.9, 120], [1, 'Фото Марко Лис', 'Львів', 26000, 4.6, 40],
  [1, 'Студія «Два кадри»', 'Тернопіль', 45000, 5, 15], [1, 'Відео «Мить»', 'Стрий', 31000, 4.7, 58],
  [2, 'Салон «Біла нитка»', 'Львів', 42000, 4.8, 77], [2, 'Ательє «Стіжок»', 'Львів', 35000, 4.5, 32],
  [2, 'Візажистка Ірина Гай', 'Львів', 6000, 4.9, 64], [3, 'Ведучий Остап Дзвін', 'Львів', 25000, 4.8, 83],
  [3, 'Гурт «Вечірній експрес»', 'Івано-Франківськ', 36000, 4.9, 51], [3, 'Діджей Тарас К.', 'Львів', 14000, 4.5, 29],
  [4, 'Флористика «Полин»', 'Львів', 28000, 4.9, 72], [4, 'Декор «Тканина і світло»', 'Львів', 34000, 4.6, 38],
  [4, 'Майстерня «Мох»', 'Дрогобич', 19000, 4.7, 18], [5, 'Ювелірна майстерня «Коло»', 'Львів', 18000, 4.8, 90],
  [5, 'Ювелір Степан Ворох', 'Тернопіль', 15000, 4.6, 22], [7, 'Друкарня «Літера»', 'Львів', 8000, 4.7, 45],
  [7, 'Листівки «Папір і туш»', 'Львів', 11000, 4.9, 31],
];

// група, ім'я, супутники, відповідь, харчові обмеження
const GUESTS = [
  [0, 'Коваль Богдан', 1, 'accepted'], [0, 'Коваль Надія', 0, 'accepted', 'без глютену'], [0, 'Мельник Петро', 1, 'accepted'],
  [0, 'Мельник Юлія', 1, 'accepted'], [0, 'Гнатюк Олександра', 0, 'accepted'], [0, 'Гнатюк Роман', 2, 'pending'],
  [1, 'Савчук Михайло', 1, 'accepted'], [1, 'Савчук Леся', 0, 'accepted', 'вегетаріанське меню'], [1, 'Бойко Ігор', 1, 'accepted'],
  [1, 'Бойко Галина', 0, 'accepted'], [1, 'Ткачук Василь', 1, 'accepted'], [1, 'Ткачук Ольга', 1, 'declined'],
  [2, 'Лисенко Анна', 1, 'accepted'], [2, 'Шевчук Дмитро', 0, 'accepted'], [2, 'Поліщук Катерина', 1, 'accepted', 'веганське меню'],
  [2, 'Кравець Максим', 0, 'accepted'], [2, 'Олійник Софія', 0, 'pending'], [2, 'Руденко Артем', 1, 'accepted'],
  [3, 'Мороз Віталій', 0, 'accepted'], [3, 'Павленко Оксана', 1, 'accepted'], [3, 'Клименко Юрій', 0, 'accepted', 'алергія на горіхи'],
  [3, 'Білик Наталія', 0, 'pending'], [3, 'Захарчук Андрій', 1, 'declined'], [null, 'Федорів Марія', 0, 'accepted'],
];

async function seedWedding(owner, helper) {
  const now = today();
  // Найближча субота через пів року
  let date = addDays(now, 180);
  while (new Date(date).getUTCDay() !== 6) date = addDays(date, 1);

  const categories = await prisma.budgetCategory.findMany({ orderBy: { id: 'asc' } });
  const templates = await prisma.taskTemplate.findMany();
  const [latitude, longitude] = CITIES['Львів'];
  const wedding = await prisma.wedding.create({
    data: {
      title: 'Весілля Соломії та Назара', date: toDate(date), city: 'Львів', venue: 'Ресторан «Під липами»',
      latitude, longitude, dressCode: 'Пастельні кольори',
      program: '14:00 Збір гостей\n15:00 Церемонія\n16:00 Фуршет і фото\n17:30 Святкова вечеря\n22:00 Торт',
      totalBudget: 400000, guestsEstimate: 45, pricePerGuest: 5000,
      members: { create: [{ userId: owner.id, role: 'owner' }, { userId: helper.id, role: 'coorganizer' }] },
      budgetItems: { create: categories.map((c) => ({ categoryId: c.id, weight: c.defaultWeight })) },
      tasks: {
        create: generateTasks(templates, date, now).map((t, i) => ({
          title: t.title, dueDate: toDate(t.dueDate), isGenerated: true, assigneeId: i % 3 === 2 ? helper.id : owner.id,
        })),
      },
      hallWidth: 14, hallLength: 10,
      // форма, місця, центр столу в метрах
      tables: {
        create: [['round', 8, 2.4, 3.9], ['round', 8, 7, 4.6], ['round', 8, 11.6, 3.9], ['rect', 6, 3.6, 7.9], ['square', 8, 10.2, 7.9], ['head', 4, 7, 1.2]]
          .map(([shape, capacity, posX, posY], i) => ({ number: i + 1, shape, capacity, posX, posY })),
      },
    },
  });

  const groups = [];
  for (const name of ['Родина нареченої', 'Родина нареченого', 'Друзі', 'Колеги']) {
    groups.push(await prisma.guestGroup.create({ data: { weddingId: wedding.id, name } }));
  }
  const ids = {};
  let notAnswered = 0;
  for (const [g, fullName, plusOnes, rsvpStatus, diet] of GUESTS) {
    const guest = await prisma.guest.create({
      data: {
        weddingId: wedding.id, groupId: g === null ? null : groups[g].id, fullName,
        plusOnes, rsvpStatus, diet, rsvpToken: randomBytes(32).toString('hex'),
        // Двом гостям запрошення ще не надіслано
        invitedAt: rsvpStatus === 'pending' && ++notAnswered > 2 ? null : new Date(),
      },
    });
    ids[fullName] = guest.id;
  }
  const pair = [ids['Мельник Петро'], ids['Ткачук Василь']].sort((a, b) => a - b);
  await prisma.guestConflict.create({ data: { guestAId: pair[0], guestBId: pair[1] } });

  // Бюджет повторює приклад з табл. 2.4: зал закрито на 190 000 грн замість 180 000
  const hall = await prisma.vendor.findFirst({ where: { name: 'Ресторан «Під липами»' } });
  const photo = await prisma.vendor.findFirst({ where: { name: 'Фотостудія «Світло»' } });
  await prisma.booking.createMany({
    data: [
      { weddingId: wedding.id, vendorId: hall.id, date: toDate(date), price: 190000, status: 'confirmed' },
      { weddingId: wedding.id, vendorId: photo.id, date: toDate(date), price: 38000, status: 'pending' },
    ],
  });
  await prisma.expense.createMany({
    data: [
      { weddingId: wedding.id, categoryId: categories[0].id, vendorId: hall.id, title: 'Завдаток за зал', amount: 60000, isPaid: true },
      { weddingId: wedding.id, categoryId: categories[0].id, vendorId: hall.id, title: 'Решта за зал і меню', amount: 130000 },
      { weddingId: wedding.id, categoryId: categories[2].id, title: 'Весільна сукня', amount: 43500, isPaid: true },
      // Витрата в іншій валюті; курс 50 умовний
      { weddingId: wedding.id, categoryId: categories[5].id, title: 'Завдаток за обручки', amount: 150, currency: 'EUR', rate: 50 },
      { weddingId: wedding.id, categoryId: categories[7].id, title: 'Запрошення', amount: 12400, isPaid: true },
    ],
  });
  await prisma.budgetItem.updateMany({ where: { weddingId: wedding.id, categoryId: categories[0].id }, data: { isClosed: true } });
  await recalcBudget(wedding.id);

  const done = await prisma.task.findMany({ where: { weddingId: wedding.id }, orderBy: { id: 'asc' }, take: 3 });
  await prisma.task.updateMany({ where: { id: { in: done.map((t) => t.id) } }, data: { status: 'done' } });
  return date;
}

export async function seedDictionaries() {
  for (const [name, defaultWeight] of CATEGORIES) await prisma.budgetCategory.create({ data: { name, defaultWeight } });
  for (const [title, daysBefore] of TEMPLATES) await prisma.taskTemplate.create({ data: { title, daysBefore } });
}

export async function seed() {
  await seedDictionaries();
  const categories = await prisma.budgetCategory.findMany({ orderBy: { id: 'asc' } });
  for (const [i, [c, name, city, priceFrom, rating, reviewsCount]] of VENDORS.entries()) {
    const [latitude, longitude] = CITIES[city];
    await prisma.vendor.create({
      data: {
        categoryId: categories[c].id, name, city, latitude, longitude, priceFrom, rating, reviewsCount,
        phone: `+380 00 000 00 ${String(i + 1).padStart(2, '0')}`,
      },
    });
  }
  const passwordHash = await bcrypt.hash('demo12345', 10);
  await prisma.user.create({ data: { email: 'admin@demo.ua', fullName: 'Адміністратор', role: 'admin', passwordHash } });
  const owner = await prisma.user.create({ data: { email: 'para@demo.ua', fullName: 'Соломія Коваль', passwordHash } });
  const helper = await prisma.user.create({ data: { email: 'druzhka@demo.ua', fullName: 'Анна Лисенко', passwordHash } });
  const date = await seedWedding(owner, helper);
  // Один фотограф зайнятий у день весілля: його не буде в підборі
  const busy = await prisma.vendor.findFirst({ where: { name: 'Відео «Мить»' } });
  await prisma.vendorBusyDate.create({ data: { vendorId: busy.id, date: toDate(date) } });
  console.log('Демонстраційні записи: para@demo.ua, druzhka@demo.ua, admin@demo.ua (пароль demo12345)');
}
