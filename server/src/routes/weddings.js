// Маршрути /api/weddings: саме весілля та всі його розділи
import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../db.js';
import {
  ApiError, currencyField, dateField, emailField, idField, idParam, int, isoDate, latitude, longitude, money, num,
  optionalText, rateField, text, toDate, validate,
} from '../http.js';
import { requireMember } from '../middleware/auth.js';
import { withCoords } from '../cities.js';
import { normalizeWeights } from '../algorithms/budget.js';
import { DEFAULT_WEIGHTS } from '../algorithms/ranking.js';
import { addDays, daysBetween, generateTasks, isOverdue, progress, today } from '../algorithms/tasks.js';
import { getBudget, recalcBudget } from '../services/budget.js';
import { getSeating, runAutoSeating } from '../services/seating.js';
import { findVendors, vendorView } from '../services/vendors.js';
import { resolveRate } from '../services/rates.js';
import { buildReport, isReportType } from '../services/reports.js';
import { bookingView, expenseView, guestView, taskView } from '../views.js';

const router = Router();
const member = requireMember();
const owner = requireMember(true);

// ---------- Весілля ----------
const meters = (label) => z.number({ error: `«${label}» має бути числом` })
  .min(4, `«${label}»: не менше 4 м`).max(60, `«${label}»: не більше 60 м`).transform((n) => Math.round(n * 10) / 10);
const weddingFields = {
  title: text('Назва', 150),
  date: dateField,
  city: text('Місто', 80),
  venue: optionalText(200),
  latitude,
  longitude,
  program: optionalText(2000),
  dressCode: optionalText(200),
  totalBudget: money('Бюджет'),
  currency: currencyField,
  budgetRate: rateField.nullable().optional(),
  guestsEstimate: int('Кількість гостей', 0, 5000),
  pricePerGuest: money('Ціна за гостя').nullable().optional(),
  hallWidth: meters('Ширина залу').optional(),
  hallLength: meters('Довжина залу').optional(),
  // Діти: чи запрошені й коли потрібен окремий дитячий стіл
  withChildren: z.boolean().optional(),
  kidsTable: z.boolean().optional(),
  kidsMinAge: int('Вік дітей від', 0, 17).optional(),
  kidsMaxAge: int('Вік дітей до', 0, 17).optional(),
  kidsTableMin: int('Мінімум дітей для столу', 2, 50).optional(),
};
const createSchema = z.object({ ...weddingFields, guestsEstimate: weddingFields.guestsEstimate.default(0), currency: currencyField.default('UAH') });
const patchSchema = z.object(weddingFields).partial();

const weddingView = (w, role) => ({
  id: w.id, title: w.title, date: isoDate(w.date), city: w.city, venue: w.venue,
  latitude: num(w.latitude), longitude: num(w.longitude), program: w.program, dressCode: w.dressCode,
  totalBudget: num(w.totalBudget), currency: w.currency, budgetRate: num(w.budgetRate), guestsEstimate: w.guestsEstimate, pricePerGuest: num(w.pricePerGuest),
  hallWidth: num(w.hallWidth), hallLength: num(w.hallLength), role,
  withChildren: w.withChildren, kidsTable: w.kidsTable, kidsMinAge: w.kidsMinAge, kidsMaxAge: w.kidsMaxAge, kidsTableMin: w.kidsTableMin,
});

router.get('/', async (req, res) => {
  const list = await prisma.weddingMember.findMany({
    where: { userId: req.user.id }, include: { wedding: true }, orderBy: { wedding: { date: 'asc' } },
  });
  res.json(list.map((m) => weddingView(m.wedding, m.role)));
});

router.post('/', validate(createSchema), async (req, res) => {
  const now = today();
  if (req.data.date < now) throw new ApiError(400, 'Дата весілля вже минула');
  const budgetRate = await resolveRate(req.data.currency, req.data.budgetRate);
  const wedding = await prisma.$transaction(async (db) => {
    const categories = await db.budgetCategory.findMany({ orderBy: { id: 'asc' } });
    const templates = await db.taskTemplate.findMany();
    const weights = normalizeWeights(categories.map((c) => num(c.defaultWeight)));
    const created = await db.wedding.create({
      data: {
        ...withCoords(req.data),
        date: toDate(req.data.date),
        budgetRate,
        members: { create: { userId: req.user.id, role: 'owner' } },
        budgetItems: { create: categories.map((c, i) => ({ categoryId: c.id, weight: weights[i].toFixed(8) })) },
        tasks: {
          create: generateTasks(templates, req.data.date, now)
            .map((t) => ({ title: t.title, dueDate: toDate(t.dueDate), isGenerated: true })),
        },
      },
    });
    await recalcBudget(created.id, db);
    return created;
  });
  res.status(201).json(weddingView(wedding, 'owner'));
});

router.get('/:id', member, async (req, res) => {
  const wedding = await prisma.wedding.findUniqueOrThrow({ where: { id: req.weddingId } });
  res.json(weddingView(wedding, req.member.role));
});

router.patch('/:id', member, validate(patchSchema), async (req, res) => {
  const { weddingId, data } = req;
  // Курс змінюємо, лише якщо змінили валюту або вказали новий курс
  if (data.currency) {
    const current = await prisma.wedding.findUniqueOrThrow({ where: { id: weddingId } });
    const sameCurrency = current.currency === data.currency;
    data.budgetRate = sameCurrency && !data.budgetRate ? num(current.budgetRate) : await resolveRate(data.currency, data.budgetRate);
  } else delete data.budgetRate;
  const wedding = await prisma.$transaction(async (db) => {
    const before = await db.wedding.findUniqueOrThrow({ where: { id: weddingId } });
    if ((data.kidsMinAge ?? before.kidsMinAge) > (data.kidsMaxAge ?? before.kidsMaxAge)) {
      throw new ApiError(400, 'Вік дітей «від» має бути не більшим за «до»');
    }
    const shift = data.date ? daysBetween(isoDate(before.date), data.date) : 0;
    if (shift !== 0) {
      if (data.date < today()) throw new ApiError(400, 'Дата весілля вже минула');
      // Терміни невиконаних згенерованих задач зсуваються разом із датою весілля
      const tasks = await db.task.findMany({ where: { weddingId, isGenerated: true, status: 'todo' } });
      for (const t of tasks) {
        await db.task.update({ where: { id: t.id }, data: { dueDate: toDate(addDays(isoDate(t.dueDate), shift)) } });
      }
      // Бронювання переносяться на нову дату, і їх треба підтвердити знову
      await db.booking.updateMany({
        where: { weddingId, status: { not: 'cancelled' } }, data: { date: toDate(data.date), status: 'pending' },
      });
    }
    const after = await db.wedding.update({
      where: { id: weddingId },
      data: { ...withCoords(data), ...(data.date && { date: toDate(data.date) }) },
    });
    if (data.totalBudget !== undefined || data.currency) await recalcBudget(weddingId, db);
    return after;
  });
  res.json(weddingView(wedding, req.member.role));
});

router.delete('/:id', owner, async (req, res) => {
  // Спершу бронювання: вони не дають видалити власних підрядників пари
  await prisma.$transaction([
    prisma.booking.deleteMany({ where: { weddingId: req.weddingId } }),
    prisma.wedding.delete({ where: { id: req.weddingId } }),
  ]);
  res.status(204).end();
});

/** Показники сторінки «Огляд». */
router.get('/:id/overview', member, async (req, res) => {
  const { weddingId } = req;
  const now = today();
  const [wedding, budget, guests, tasks, bookings] = await Promise.all([
    prisma.wedding.findUniqueOrThrow({ where: { id: weddingId } }),
    getBudget(weddingId),
    prisma.guest.groupBy({ by: ['rsvpStatus'], where: { weddingId }, _count: true }),
    prisma.task.findMany({ where: { weddingId }, include: { assignee: true }, orderBy: [{ dueDate: 'asc' }, { id: 'asc' }] }),
    prisma.booking.findMany({ where: { weddingId, status: { not: 'cancelled' } }, include: { vendor: { include: { category: true } } } }),
  ]);
  const count = (s) => guests.find((g) => g.rsvpStatus === s)?._count ?? 0;
  const views = tasks.map(taskView);
  res.json({
    daysLeft: daysBetween(now, isoDate(wedding.date)),
    progress: progress(views),
    tasksDone: views.filter((t) => t.status === 'done').length,
    tasksTotal: views.length,
    overdue: views.filter((t) => isOverdue(t, now)).length,
    guests: { accepted: count('accepted'), pending: count('pending'), declined: count('declined'), persons: budget.catering.persons },
    budget: {
      currency: budget.currency, total: budget.total, spent: budget.spent, left: budget.left,
      over: budget.items.filter((i) => i.state === 'over').map((i) => i.name),
    },
    catering: budget.catering,
    nextTasks: views.filter((t) => t.status === 'todo').slice(0, 5).map((t) => ({ ...t, overdue: isOverdue(t, now) })),
    bookings: bookings.map(bookingView),
  });
});

// ---------- Учасники ----------
router.get('/:id/members', member, async (req, res) => {
  const list = await prisma.weddingMember.findMany({ where: { weddingId: req.weddingId }, include: { user: true } });
  res.json(list.map((m) => ({ userId: m.userId, fullName: m.user.fullName, email: m.user.email, role: m.role })));
});

router.post('/:id/members', owner, validate(z.object({ email: emailField })), async (req, res) => {
  const user = await prisma.user.findUnique({ where: { email: req.data.email } });
  if (!user) throw new ApiError(404, 'Користувача з таким e-mail немає. Попросіть його спершу зареєструватися');
  const key = { weddingId: req.weddingId, userId: user.id };
  if (await prisma.weddingMember.findUnique({ where: { weddingId_userId: key } })) {
    throw new ApiError(409, 'Цей користувач уже бере участь у плануванні');
  }
  await prisma.weddingMember.create({ data: { ...key, role: 'coorganizer' } });
  res.status(201).json({ userId: user.id, fullName: user.fullName, email: user.email, role: 'coorganizer' });
});

// Посилання, за яким можна стати співорганізатором. Створення нового вимикає попереднє
router.get('/:id/invite', owner, async (req, res) => {
  const { inviteToken } = await prisma.wedding.findUniqueOrThrow({ where: { id: req.weddingId } });
  res.json({ token: inviteToken });
});
const setInvite = async (req, res) => {
  const token = req.method === 'DELETE' ? null : randomBytes(32).toString('hex');
  await prisma.wedding.update({ where: { id: req.weddingId }, data: { inviteToken: token } });
  res.json({ token });
};
router.post('/:id/invite', owner, setInvite);
router.delete('/:id/invite', owner, setInvite);

router.delete('/:id/members/:userId', owner, async (req, res) => {
  const userId = idParam(req, 'userId');
  if (userId === req.user.id) throw new ApiError(409, 'Власника не можна вилучити');
  await prisma.$transaction([
    prisma.weddingMember.delete({ where: { weddingId_userId: { weddingId: req.weddingId, userId } } }),
    prisma.task.updateMany({ where: { weddingId: req.weddingId, assigneeId: userId }, data: { assigneeId: null } }),
    // Інакше людина змогла б повернутися за старим посиланням
    prisma.wedding.update({ where: { id: req.weddingId }, data: { inviteToken: null } }),
  ]);
  res.status(204).end();
});

// ---------- Групи, гості, конфліктні пари ----------
router.get('/:id/groups', member, async (req, res) => {
  res.json(await prisma.guestGroup.findMany({
    where: { weddingId: req.weddingId }, select: { id: true, name: true }, orderBy: { name: 'asc' },
  }));
});

router.post('/:id/groups', member, validate(z.object({ name: text('Назва групи', 80) })), async (req, res) => {
  const g = await prisma.guestGroup.create({ data: { weddingId: req.weddingId, name: req.data.name } });
  res.status(201).json({ id: g.id, name: g.name });
});

router.get('/:id/guests', member, async (req, res) => {
  const { search, group, status } = req.query;
  const where = { weddingId: req.weddingId };
  if (typeof search === 'string' && search.trim()) where.fullName = { contains: search.trim(), mode: 'insensitive' };
  if (group) where.groupId = Number(group) || -1;
  if (['pending', 'accepted', 'declined'].includes(status)) where.rsvpStatus = status;
  if (status === 'new') Object.assign(where, { rsvpStatus: 'pending', invitedAt: null });
  if (status === 'pending') where.invitedAt = { not: null };
  const guests = await prisma.guest.findMany({ where, include: { group: true, table: true }, orderBy: { fullName: 'asc' } });
  res.json(guests.map(guestView));
});

/** Вік кожної дитини на день весілля. */
export const childAgesField = z.array(int('Вік дитини', 0, 17)).max(10, 'Не більше 10 дітей');

export const guestFields = {
  fullName: text("Прізвище та ім'я", 150),
  groupId: idField.nullable().optional(),
  phone: optionalText(20),
  email: emailField.nullable().optional(),
  plusOnes: int('Супутники', 0, 5),
  diet: optionalText(500),
  rsvpStatus: z.enum(['pending', 'accepted', 'declined']),
  childAges: childAgesField,
};
const newGuest = z.object({
  ...guestFields, plusOnes: guestFields.plusOnes.default(0), rsvpStatus: guestFields.rsvpStatus.default('pending'),
  childAges: childAgesField.default([]),
});

router.post('/:id/guests', member, validate(newGuest), async (req, res) => {
  if (req.data.groupId) await assertGroup(req.weddingId, req.data.groupId);
  const guest = await prisma.guest.create({
    data: { ...req.data, weddingId: req.weddingId, rsvpToken: randomBytes(32).toString('hex') },
    include: { group: true, table: true },
  });
  res.status(201).json(guestView(guest));
});

export async function assertGroup(weddingId, groupId) {
  if (!(await prisma.guestGroup.findFirst({ where: { id: groupId, weddingId } }))) {
    throw new ApiError(400, 'Групу не знайдено');
  }
}

router.get('/:id/conflicts', member, async (req, res) => {
  const list = await prisma.guestConflict.findMany({
    where: { guestA: { weddingId: req.weddingId } }, include: { guestA: true, guestB: true },
  });
  res.json(list.map((c) => ({
    a: { id: c.guestAId, fullName: c.guestA.fullName }, b: { id: c.guestBId, fullName: c.guestB.fullName },
  })));
});

router.post('/:id/conflicts', member, validate(z.object({ guestAId: idField, guestBId: idField })), async (req, res) => {
  const [a, b] = [req.data.guestAId, req.data.guestBId].sort((x, y) => x - y);
  if (a === b) throw new ApiError(400, 'Оберіть двох різних гостей');
  const pair = await prisma.guest.findMany({ where: { id: { in: [a, b] }, weddingId: req.weddingId } });
  if (pair.length !== 2) throw new ApiError(400, 'Гостя не знайдено');
  await prisma.$transaction(async (db) => {
    await db.guestConflict.create({ data: { guestAId: a, guestBId: b } });
    // Якщо вони вже сидять разом, другий гість повертається до нерозсаджених
    if (pair[0].tableId && pair[0].tableId === pair[1].tableId) {
      await db.guest.update({ where: { id: b }, data: { tableId: null } });
    }
  });
  res.status(201).json({ guestAId: a, guestBId: b });
});

router.delete('/:id/conflicts/:a/:b', member, async (req, res) => {
  const [a, b] = [idParam(req, 'a'), idParam(req, 'b')].sort((x, y) => x - y);
  await prisma.guestConflict.deleteMany({ where: { guestAId: a, guestBId: b, guestA: { weddingId: req.weddingId } } });
  res.status(204).end();
});

// ---------- Бюджет і витрати ----------
router.get('/:id/budget', member, async (req, res) => res.json(await getBudget(req.weddingId)));

// Частки всіх категорій одразу. Система нормує їх до 100%
const weightsSchema = z.object({
  weights: z.array(z.object({ id: idField, weight: z.number({ error: 'Частка має бути числом' }).min(0, 'Частка не може бути від\'ємною').max(1000, 'Завелика частка') })).min(1).max(200),
});
router.put('/:id/budget/weights', member, validate(weightsSchema), async (req, res) => {
  const { weights } = req.data;
  if (!weights.some((w) => w.weight > 0)) throw new ApiError(400, 'Хоча б одна частка має бути більшою за 0');
  await prisma.$transaction(async (db) => {
    const items = await db.budgetItem.findMany({ where: { weddingId: req.weddingId }, select: { id: true } });
    const ids = new Set(weights.map((w) => w.id));
    if (ids.size !== weights.length || items.length !== ids.size || items.some((i) => !ids.has(i.id))) {
      throw new ApiError(400, 'Вкажіть частки всіх категорій');
    }
    const shares = normalizeWeights(weights.map((w) => w.weight));
    for (const [k, { id }] of weights.entries()) await db.budgetItem.update({ where: { id }, data: { weight: shares[k].toFixed(8) } });
    await recalcBudget(req.weddingId, db);
  });
  res.json(await getBudget(req.weddingId));
});

router.get('/:id/expenses', member, async (req, res) => {
  const list = await prisma.expense.findMany({
    where: { weddingId: req.weddingId }, include: { category: true, vendor: true }, orderBy: { id: 'desc' },
  });
  res.json(list.map(expenseView));
});

const expenseSchema = z.object({
  title: text('Назва витрати', 150),
  amount: money('Сума'),
  currency: currencyField.default('UAH'),
  rate: rateField.nullable().optional(),
  categoryId: idField,
  vendorId: idField.nullable().optional(),
  isPaid: z.boolean().default(false),
});

router.post('/:id/expenses', member, validate(expenseSchema), async (req, res) => {
  const item = await prisma.budgetItem.findUnique({
    where: { weddingId_categoryId: { weddingId: req.weddingId, categoryId: req.data.categoryId } },
  });
  if (!item) throw new ApiError(400, 'Категорію не знайдено');
  // Курс фіксується в момент запису, тому пізніші зміни курсу не впливають на внесені витрати
  const wedding = await prisma.wedding.findUniqueOrThrow({ where: { id: req.weddingId } });
  const rate = req.data.currency === wedding.currency
    ? num(wedding.budgetRate) : await resolveRate(req.data.currency, req.data.rate);
  const expense = await prisma.$transaction(async (db) => {
    const e = await db.expense.create({
      data: { ...req.data, rate, weddingId: req.weddingId }, include: { category: true, vendor: true },
    });
    await recalcBudget(req.weddingId, db);
    return e;
  });
  res.status(201).json(expenseView(expense));
});

// ---------- Підрядники та бронювання ----------
router.get('/:id/vendors', member, async (req, res) => {
  const categoryId = Number(req.query.category);
  if (!Number.isInteger(categoryId) || categoryId <= 0) throw new ApiError(400, 'Оберіть категорію');
  // weights=ціна,рейтинг,відгуки,відстань
  let weights = DEFAULT_WEIGHTS;
  if (req.query.weights) {
    const w = String(req.query.weights).split(',').map(Number);
    if (w.length !== 4 || w.some((x) => !Number.isFinite(x) || x < 0 || x > 1000)) {
      throw new ApiError(400, "Ваги критеріїв мають бути невід'ємними числами");
    }
    weights = { price: w[0], rating: w[1], reviews: w[2], distance: w[3] };
  }
  res.json(await findVendors(req.weddingId, { categoryId, weights, withinPlan: req.query.withinPlan === '1' }));
});

router.get('/:id/bookings', member, async (req, res) => {
  const list = await prisma.booking.findMany({
    where: { weddingId: req.weddingId }, include: { vendor: { include: { category: true } } }, orderBy: { id: 'desc' },
  });
  res.json(list.map(bookingView));
});

router.post('/:id/bookings', member, validate(z.object({ vendorId: idField, price: money('Ціна'), currency: currencyField.default('UAH') })), async (req, res) => {
  const wedding = await prisma.wedding.findUniqueOrThrow({ where: { id: req.weddingId } });
  const vendor = await prisma.vendor.findUnique({ where: { id: req.data.vendorId }, include: { busyDates: true } });
  if (!vendor || (vendor.weddingId !== null && vendor.weddingId !== req.weddingId)) throw new ApiError(404, 'Підрядника не знайдено');
  if (vendorView(vendor).busyDates.includes(isoDate(wedding.date))) throw new ApiError(409, 'Підрядник зайнятий на цю дату');
  const same = await prisma.booking.findFirst({
    where: { weddingId: req.weddingId, vendorId: vendor.id, status: { not: 'cancelled' } },
  });
  if (same) throw new ApiError(409, 'Ви вже забронювали цього підрядника');
  const booking = await prisma.booking.create({
    data: { weddingId: req.weddingId, vendorId: vendor.id, date: wedding.date, price: req.data.price, currency: req.data.currency },
    include: { vendor: { include: { category: true } } },
  });
  res.status(201).json(bookingView(booking));
});

router.patch('/:id/bookings/:bookingId', member,
  validate(z.object({ status: z.enum(['pending', 'confirmed', 'cancelled']) })),
  async (req, res) => {
    const booking = await prisma.booking.findFirst({ where: { id: idParam(req, 'bookingId'), weddingId: req.weddingId } });
    if (!booking) throw new ApiError(404, 'Бронювання не знайдено');
    const { status } = req.data;
    if (status === 'confirmed') {
      const taken = await prisma.booking.findFirst({
        where: { vendorId: booking.vendorId, date: booking.date, status: 'confirmed', id: { not: booking.id } },
      });
      const busy = await prisma.vendorBusyDate.findUnique({
        where: { vendorId_date: { vendorId: booking.vendorId, date: booking.date } },
      });
      if (taken || busy) throw new ApiError(409, 'Підрядник уже зайнятий на цю дату');
    }
    const updated = await prisma.booking.update({
      where: { id: booking.id }, data: { status }, include: { vendor: { include: { category: true } } },
    });
    res.json(bookingView(updated));
  });

// ---------- Власні підрядники пари ----------
const ownFields = {
  categoryId: idField,
  name: text('Назва', 150),
  city: optionalText(80),
  priceFrom: money('Ціна'),
  currency: currencyField,
  phone: optionalText(20),
  website: z.url({ protocol: /^https?$/, error: 'Сайт має починатися з http:// або https://' }).max(200).nullable().optional(),
};
const ownVendor = async (req) => {
  const v = await prisma.vendor.findFirst({ where: { id: idParam(req, 'vendorId'), weddingId: req.weddingId } });
  if (!v) throw new ApiError(404, 'Підрядника не знайдено');
  return v;
};
const ownData = ({ city, ...data }) => (city === undefined ? data : withCoords({ ...data, city: city ?? '' }));

router.post('/:id/own-vendors', member,
  validate(z.object({ ...ownFields, currency: currencyField.default('UAH'), book: z.boolean().default(false) })),
  async (req, res) => {
    const { book, ...data } = req.data;
    const wedding = await prisma.wedding.findUniqueOrThrow({ where: { id: req.weddingId } });
    const vendor = await prisma.vendor.create({ data: { ...ownData({ city: null, ...data }), weddingId: req.weddingId } });
    // За бажанням одразу бронюємо за вказаною ціною
    if (book) {
      await prisma.booking.create({
        data: { weddingId: req.weddingId, vendorId: vendor.id, date: wedding.date, price: vendor.priceFrom, currency: vendor.currency },
      });
    }
    res.status(201).json(vendorView(vendor));
  });
router.patch('/:id/own-vendors/:vendorId', member, validate(z.object(ownFields).partial()), async (req, res) => {
  const v = await ownVendor(req);
  res.json(vendorView(await prisma.vendor.update({ where: { id: v.id }, data: ownData(req.data) })));
});
router.delete('/:id/own-vendors/:vendorId', member, async (req, res) => {
  const v = await ownVendor(req);
  const booked = await prisma.booking.findFirst({ where: { vendorId: v.id, status: { not: 'cancelled' } } });
  if (booked) throw new ApiError(409, 'Спершу скасуйте бронювання цього підрядника');
  await prisma.$transaction([prisma.booking.deleteMany({ where: { vendorId: v.id } }), prisma.vendor.delete({ where: { id: v.id } })]);
  res.status(204).end();
});

// ---------- Столи та розсадка ----------
router.get('/:id/seating', member, async (req, res) => res.json(await getSeating(req.weddingId)));
router.post('/:id/seating/auto', member, async (req, res) => res.json(await runAutoSeating(req.weddingId)));

router.get('/:id/tables', member, async (req, res) => {
  res.json(await prisma.seatingTable.findMany({
    where: { weddingId: req.weddingId }, select: { id: true, number: true, capacity: true, shape: true }, orderBy: { number: 'asc' },
  }));
});

export const tableFields = {
  capacity: int('Місткість', 1, 50),
  shape: z.enum(['round', 'square', 'rect', 'head'], { error: 'Оберіть форму столу' }),
  // Центр столу на плані залу, метри від лівого верхнього кута
  posX: z.number().min(0).max(60),
  posY: z.number().min(0).max(60),
  rotation: int('Поворот', 0, 359),
  forKids: z.boolean(),
};
const tablesSchema = z.object({
  ...tableFields, shape: tableFields.shape.default('round'), posX: tableFields.posX.optional(), posY: tableFields.posY.optional(),
  forKids: tableFields.forKids.default(false),
  rotation: tableFields.rotation.default(0), count: int('Кількість столів', 1, 50).default(1),
});
router.post('/:id/tables', member, validate(tablesSchema), async (req, res) => {
  const { _max } = await prisma.seatingTable.aggregate({ where: { weddingId: req.weddingId }, _max: { number: true } });
  const first = (_max.number ?? 0) + 1;
  const { count, ...table } = req.data;
  await prisma.seatingTable.createMany({
    data: Array.from({ length: count }, (_, i) => ({ ...table, weddingId: req.weddingId, number: first + i })),
  });
  res.status(201).json(await getSeating(req.weddingId));
});

// Зберігає розташування кількох столів одразу (кнопка «Розставити столи»)
const layoutSchema = z.object({
  tables: z.array(z.object({ id: idField, posX: tableFields.posX, posY: tableFields.posY, rotation: tableFields.rotation })).min(1).max(200),
});
router.post('/:id/tables/layout', member, validate(layoutSchema), async (req, res) => {
  await prisma.$transaction(req.data.tables.map(({ id, ...place }) =>
    prisma.seatingTable.updateMany({ where: { id, weddingId: req.weddingId }, data: place })));
  res.json(await getSeating(req.weddingId));
});

// ---------- Задачі ----------
router.get('/:id/tasks', member, async (req, res) => {
  const now = today();
  const tasks = await prisma.task.findMany({
    where: { weddingId: req.weddingId }, include: { assignee: true }, orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
  });
  res.json(tasks.map(taskView).map((t) => ({ ...t, overdue: isOverdue(t, now) })));
});

export const taskFields = {
  title: text('Назва задачі', 200), dueDate: dateField, assigneeId: idField.nullable().optional(),
};
export async function assertAssignee(weddingId, userId) {
  if (!(await prisma.weddingMember.findUnique({ where: { weddingId_userId: { weddingId, userId } } }))) {
    throw new ApiError(400, 'Відповідальний має бути учасником планування');
  }
}

router.post('/:id/tasks', member, validate(z.object(taskFields)), async (req, res) => {
  if (req.data.assigneeId) await assertAssignee(req.weddingId, req.data.assigneeId);
  const task = await prisma.task.create({
    data: { ...req.data, dueDate: toDate(req.data.dueDate), weddingId: req.weddingId }, include: { assignee: true },
  });
  res.status(201).json(taskView(task));
});

// ---------- Звіти ----------
router.get('/:id/reports/:type', member, async (req, res) => {
  if (!isReportType(req.params.type)) throw new ApiError(404, 'Такого звіту немає');
  res.json(await buildReport(req.weddingId, req.params.type));
});

export default router;
