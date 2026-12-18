// Зміна та видалення окремих записів: гості, бюджет, витрати, столи, задачі
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ApiError, idField, idParam, num, toDate, validate } from '../http.js';
import { checkMember } from '../middleware/auth.js';
import { getBudget, recalcBudget } from '../services/budget.js';
import { keepSeatIfValid } from '../services/guests.js';
import { adultSeats } from '../algorithms/kids.js';
import { assertCanSit, assertKidsCanSit, loadKidsPlan } from '../services/seating.js';
import { expenseView, guestView, taskView } from '../views.js';
import { assertAssignee, assertGroup, guestFields, tableFields, taskFields } from './weddings.js';

const router = Router();

/** Знаходить запис і перевіряє, що користувач має доступ до його весілля. */
const loadItem = (model) => async (req, _res, next) => {
  const item = await prisma[model].findUnique({ where: { id: idParam(req) } });
  if (!item) throw new ApiError(404, 'Запис не знайдено');
  await checkMember(req.user, item.weddingId);
  req.item = item;
  next();
};

// Гості
const guestPatch = z.object({ ...guestFields, tableId: idField.nullable(), kidsTableId: idField.nullable(), invited: z.boolean() }).partial();
router.patch('/guests/:id', loadItem('guest'), validate(guestPatch), async (req, res) => {
  const { tableId, kidsTableId, invited, ...data } = req.data;
  if (invited !== undefined) data.invitedAt = invited ? new Date() : null;
  if (data.groupId) await assertGroup(req.item.weddingId, data.groupId);
  const guest = await prisma.$transaction(async (db) => {
    let g = await db.guest.update({ where: { id: req.item.id }, data });
    if (tableId !== undefined) {
      if (tableId !== null) await assertCanSit(g, tableId, db);
      // Новий гість сідає на наступне вільне місце, а не за абеткою
      if (tableId !== req.item.tableId) {
        const last = tableId === null ? null : await db.guest.aggregate({ where: { tableId }, _max: { seatOrder: true } });
        g = await db.guest.update({ where: { id: g.id }, data: { tableId, seatOrder: last ? (last._max.seatOrder ?? 0) + 1 : null } });
      }
    } else if (kidsTableId !== undefined) {
      // Діти гостя пересідають за інший дитячий стіл або залишаються без місця
      if (kidsTableId !== null) await assertKidsCanSit(g, kidsTableId, db);
      g = await db.guest.update({ where: { id: g.id }, data: { kidsTableId } });
    } else {
      await keepSeatIfValid(g, db);
    }
    return db.guest.findUnique({ where: { id: g.id }, include: { group: true, table: true } });
  });
  res.json(guestView(guest));
});
router.delete('/guests/:id', loadItem('guest'), async (req, res) => {
  await prisma.guest.delete({ where: { id: req.item.id } });
  res.status(204).end();
});

// Категорії бюджету: вага і закриття з перерозподілом (2.3)
const budgetPatch = z.object({ weight: z.number().min(0.001, 'Вага має бути більшою за 0').max(0.99), isClosed: z.boolean() }).partial();
router.patch('/budget-items/:id', loadItem('budgetItem'), validate(budgetPatch), async (req, res) => {
  const { weddingId } = req.item;
  await prisma.$transaction(async (db) => {
    if (req.data.weight !== undefined) {
      // Нова вага фіксується, решта зменшується або збільшується пропорційно, щоб сума була 1
      const others = await db.budgetItem.findMany({ where: { weddingId, id: { not: req.item.id } } });
      const sum = others.reduce((s, i) => s + num(i.weight), 0);
      for (const i of others) {
        const weight = sum > 0 ? (num(i.weight) / sum) * (1 - req.data.weight) : (1 - req.data.weight) / others.length;
        await db.budgetItem.update({ where: { id: i.id }, data: { weight: weight.toFixed(8) } });
      }
    }
    await db.budgetItem.update({ where: { id: req.item.id }, data: req.data });
    await recalcBudget(weddingId, db);
  });
  res.json(await getBudget(weddingId));
});

// Витрати
router.patch('/expenses/:id', loadItem('expense'), validate(z.object({ isPaid: z.boolean() })), async (req, res) => {
  const e = await prisma.expense.update({
    where: { id: req.item.id }, data: req.data, include: { category: true, vendor: true },
  });
  res.json(expenseView(e));
});
router.delete('/expenses/:id', loadItem('expense'), async (req, res) => {
  await prisma.$transaction(async (db) => {
    await db.expense.delete({ where: { id: req.item.id } });
    await recalcBudget(req.item.weddingId, db);
  });
  res.status(204).end();
});

// Столи
router.patch('/tables/:id', loadItem('seatingTable'), validate(z.object(tableFields).partial()), async (req, res) => {
  const table = req.item;
  const plan = await loadKidsPlan(table.weddingId);
  const [adults, kids] = await Promise.all([
    prisma.guest.findMany({ where: { tableId: table.id } }),
    prisma.guest.findMany({ where: { kidsTableId: table.id } }),
  ]);
  const forKids = req.data.forKids ?? table.forKids;
  if (forKids && adults.length) throw new ApiError(409, 'Щоб зробити стіл дитячим, спершу пересадіть із нього дорослих');
  const taken = forKids
    ? kids.reduce((s, g) => s + (plan.perGuest.get(g.id) ?? 0), 0)
    : adults.reduce((s, g) => s + adultSeats(g, plan), 0);
  if (req.data.capacity !== undefined && taken > req.data.capacity) throw new ApiError(409, `За столом уже сидить осіб: ${taken}. Спершу пересадіть гостей`);
  const t = await prisma.$transaction(async (db) => {
    // Стіл більше не дитячий: діти з нього залишаються без місця
    if (!forKids && kids.length) await db.guest.updateMany({ where: { kidsTableId: table.id }, data: { kidsTableId: null } });
    return db.seatingTable.update({ where: { id: table.id }, data: req.data });
  });
  res.json({ id: t.id, number: t.number, capacity: t.capacity, shape: t.shape, posX: num(t.posX), posY: num(t.posY), rotation: t.rotation, forKids: t.forKids });
});
// Новий порядок місць за столом (перетягування гостя на місце іншого)
router.post('/tables/:id/order', loadItem('seatingTable'), validate(z.object({ guestIds: z.array(idField).max(100) })), async (req, res) => {
  const here = await prisma.guest.findMany({ where: { tableId: req.item.id }, select: { id: true } });
  const ids = req.data.guestIds;
  if (ids.length !== here.length || new Set(ids).size !== ids.length || !here.every((g) => ids.includes(g.id))) {
    throw new ApiError(409, 'Розсадка змінилася. Оновіть сторінку');
  }
  await prisma.$transaction(ids.map((id, i) => prisma.guest.update({ where: { id }, data: { seatOrder: i + 1 } })));
  res.status(204).end();
});
router.delete('/tables/:id', loadItem('seatingTable'), async (req, res) => {
  await prisma.seatingTable.delete({ where: { id: req.item.id } });
  res.status(204).end();
});

// Задачі
const taskPatch = z.object({ ...taskFields, status: z.enum(['todo', 'done']) }).partial();
router.patch('/tasks/:id', loadItem('task'), validate(taskPatch), async (req, res) => {
  const { dueDate, ...data } = req.data;
  if (data.assigneeId) await assertAssignee(req.item.weddingId, data.assigneeId);
  const t = await prisma.task.update({
    where: { id: req.item.id }, data: { ...data, ...(dueDate && { dueDate: toDate(dueDate) }) }, include: { assignee: true },
  });
  res.json(taskView(t));
});
router.delete('/tasks/:id', loadItem('task'), async (req, res) => {
  await prisma.task.delete({ where: { id: req.item.id } });
  res.status(204).end();
});

export default router;
