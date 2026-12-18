// Адміністрування: каталог підрядників, довідники, користувачі
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import {
  ApiError, currencyField, dateField, idField, idParam, int, latitude, longitude, money, num, optionalText, text, toDate, validate,
} from '../http.js';
import { withCoords } from '../cities.js';
import { signResetToken } from '../middleware/auth.js';
import { vendorView } from '../services/vendors.js';

const router = Router();

// ---------- Підрядники ----------
const vendorFields = {
  categoryId: idField,
  name: text('Назва', 150),
  city: text('Місто', 80),
  latitude,
  longitude,
  priceFrom: money('Ціна від'),
  currency: currencyField,
  rating: z.number({ error: '«Рейтинг» має бути числом' }).min(0, 'Рейтинг: від 0 до 5').max(5, 'Рейтинг: від 0 до 5'),
  reviewsCount: int('Відгуки', 0, 1_000_000),
  phone: optionalText(20),
  website: z.url({ protocol: /^https?$/, error: 'Сайт має починатися з http:// або https://' }).max(200).nullable().optional(),
  busyDates: z.array(dateField).max(400),
};
const newVendor = z.object({ ...vendorFields, currency: currencyField.default('UAH'), busyDates: vendorFields.busyDates.default([]) });
const include = { category: true, busyDates: true };
const dates = (list) => [...new Set(list)].map((d) => ({ date: toDate(d) }));

router.get('/vendors', async (_req, res) => {
  const list = await prisma.vendor.findMany({ where: { weddingId: null }, include, orderBy: [{ categoryId: 'asc' }, { name: 'asc' }] });
  res.json(list.map(vendorView));
});
router.post('/vendors', validate(newVendor), async (req, res) => {
  const { busyDates, ...data } = req.data;
  const v = await prisma.vendor.create({ data: { ...withCoords(data), busyDates: { create: dates(busyDates) } }, include });
  res.status(201).json(vendorView(v));
});
// Власні підрядники пар не входять до каталогу і змінюються лише самими парами
const catalogVendor = async (req) => {
  const v = await prisma.vendor.findFirst({ where: { id: idParam(req), weddingId: null } });
  if (!v) throw new ApiError(404, 'Підрядника не знайдено');
  return v;
};
router.patch('/vendors/:id', validate(z.object(vendorFields).partial()), async (req, res) => {
  await catalogVendor(req);
  const { busyDates, ...data } = req.data;
  const v = await prisma.vendor.update({
    where: { id: idParam(req) },
    data: { ...withCoords(data), ...(busyDates && { busyDates: { deleteMany: {}, create: dates(busyDates) } }) },
    include,
  });
  res.json(vendorView(v));
});
router.delete('/vendors/:id', async (req, res) => {
  await catalogVendor(req);
  await prisma.vendor.delete({ where: { id: idParam(req) } });
  res.status(204).end();
});

// ---------- Категорії витрат ----------
const category = z.object({ name: text('Назва', 80), defaultWeight: z.number({ error: '«Вага» має бути числом' }).min(0).max(1, 'Вага: від 0 до 1') });
const categoryView = (c) => ({ id: c.id, name: c.name, defaultWeight: num(c.defaultWeight) });
router.get('/categories', async (_req, res) => {
  res.json((await prisma.budgetCategory.findMany({ orderBy: { id: 'asc' } })).map(categoryView));
});
router.post('/categories', validate(category), async (req, res) => {
  res.status(201).json(categoryView(await prisma.budgetCategory.create({ data: req.data })));
});
router.patch('/categories/:id', validate(category.partial()), async (req, res) => {
  res.json(categoryView(await prisma.budgetCategory.update({ where: { id: idParam(req) }, data: req.data })));
});
router.delete('/categories/:id', async (req, res) => {
  await prisma.budgetCategory.delete({ where: { id: idParam(req) } });
  res.status(204).end();
});

// ---------- Шаблони задач ----------
const template = z.object({ title: text('Назва', 200), daysBefore: int('Днів до весілля', 0, 1000) });
router.get('/task-templates', async (_req, res) => {
  res.json(await prisma.taskTemplate.findMany({ orderBy: [{ daysBefore: 'desc' }, { id: 'asc' }] }));
});
router.post('/task-templates', validate(template), async (req, res) => {
  res.status(201).json(await prisma.taskTemplate.create({ data: req.data }));
});
router.patch('/task-templates/:id', validate(template.partial()), async (req, res) => {
  res.json(await prisma.taskTemplate.update({ where: { id: idParam(req) }, data: req.data }));
});
router.delete('/task-templates/:id', async (req, res) => {
  await prisma.taskTemplate.delete({ where: { id: idParam(req) } });
  res.status(204).end();
});

// ---------- Користувачі ----------
router.get('/users', async (_req, res) => {
  res.json(await prisma.user.findMany({
    select: { id: true, email: true, fullName: true, role: true, createdAt: true }, orderBy: { id: 'asc' },
  }));
});
router.patch('/users/:id', validate(z.object({ role: z.enum(['user', 'admin']) })), async (req, res) => {
  const id = idParam(req);
  if (id === req.user.id) throw new ApiError(409, 'Власну роль змінити не можна');
  const u = await prisma.user.update({ where: { id }, data: req.data });
  res.json({ id: u.id, email: u.email, fullName: u.fullName, role: u.role, createdAt: u.createdAt });
});

// Посилання, за яким користувач сам задасть новий пароль. Адміністратор пароля не бачить
router.post('/users/:id/reset-link', async (req, res) => {
  const id = idParam(req);
  if (id === req.user.id) throw new ApiError(409, 'Власний пароль змініть на сторінці «Мій акаунт»');
  const user = await prisma.user.findUniqueOrThrow({ where: { id } });
  res.json({ token: signResetToken(user) });
});

export default router;
