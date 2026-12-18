import { prisma } from '../db.js';
import { ApiError, num } from '../http.js';
import { autoSeat, checkMove, seatingQuality } from '../algorithms/seating.js';
import { adultSeats, kidsPlan, kidsRule } from '../algorithms/kids.js';

const toUnit = (g, plan) => ({ id: g.id, name: g.fullName, size: adultSeats(g, plan), groupId: g.groupId });

async function load(weddingId, db = prisma) {
  const [wedding, guests, tables, conflicts] = await Promise.all([
    db.wedding.findUniqueOrThrow({ where: { id: weddingId } }),
    db.guest.findMany({
      where: { weddingId, rsvpStatus: 'accepted' },
      include: { group: true },
      orderBy: { fullName: 'asc' },
    }),
    db.seatingTable.findMany({ where: { weddingId }, orderBy: { number: 'asc' } }),
    db.guestConflict.findMany({ where: { guestA: { weddingId } } }),
  ]);
  const rule = kidsRule(wedding);
  return { wedding, guests, tables, conflicts, rule, plan: kidsPlan(guests, rule) };
}

/** План дітей для весілля: потрібен для підрахунку місць гостя. */
export async function loadKidsPlan(weddingId, db = prisma) {
  const { plan } = await load(weddingId, db);
  return plan;
}

/** Схема розсадки: столи з гостями, нерозсаджені гості, значення Q, діти. */
export async function getSeating(weddingId) {
  const { wedding, guests, tables, conflicts, rule, plan } = await load(weddingId);
  const view = (g) => ({
    id: g.id, fullName: g.fullName, size: adultSeats(g, plan), group: g.group?.name ?? null, diet: g.diet,
    conflicts: conflicts.flatMap((c) => (c.guestAId === g.id ? [c.guestBId] : c.guestBId === g.id ? [c.guestAId] : [])),
  });
  // Діти гостя за дитячим столом: окремий запис, id з префіксом, щоб не плутати з дорослими
  const kidsView = (g) => ({
    id: `k${g.id}`, guestId: g.id, kids: true, fullName: `Діти: ${g.fullName}`, size: plan.perGuest.get(g.id),
    group: g.group?.name ?? null, diet: null, conflicts: [],
  });
  const withKids = guests.filter((g) => plan.perGuest.has(g.id));
  const seats = new Map(guests.filter((g) => g.tableId).map((g) => [g.id, g.tableId]));
  return {
    hall: { width: num(wedding.hallWidth), length: num(wedding.hallLength) },
    tables: tables.map((t) => {
      // Місця за столом ідуть у порядку, в якому гостей посадили
      const here = t.forKids
        ? withKids.filter((g) => g.kidsTableId === t.id).sort((a, b) => a.id - b.id).map(kidsView)
        : guests.filter((g) => g.tableId === t.id)
          .sort((a, b) => (a.seatOrder ?? Infinity) - (b.seatOrder ?? Infinity) || a.id - b.id).map(view);
      return {
        id: t.id, number: t.number, capacity: t.capacity, guests: here, forKids: t.forKids,
        shape: t.shape, posX: num(t.posX), posY: num(t.posY), rotation: t.rotation,
        free: t.capacity - here.reduce((s, g) => s + g.size, 0),
      };
    }),
    unseated: [
      ...guests.filter((g) => !g.tableId).map(view),
      ...withKids.filter((g) => !g.kidsTableId || !tables.some((t) => t.id === g.kidsTableId && t.forKids)).map(kidsView),
    ],
    quality: seatingQuality(guests.map((g) => toUnit(g, plan)), seats),
    kids: { ...rule, active: plan.active, total: plan.total, tables: tables.filter((t) => t.forKids).length },
  };
}

/**
 * Запускає алгоритм і зберігає результат в одній транзакції.
 * Президіум (head) пара заповнює сама: він і гості за ним у розрахунку не беруть участі.
 * Діти потрібного віку окремо розсаджуються за дитячі столи, якщо таких дітей достатньо.
 */
export async function runAutoSeating(weddingId) {
  await prisma.$transaction(async (db) => {
    const all = await load(weddingId, db);
    const { conflicts, plan } = all;
    const tables = all.tables.filter((t) => t.shape !== 'head' && !t.forKids);
    const kidsTables = all.tables.filter((t) => t.forKids);
    const fixed = new Set(all.tables.filter((t) => t.shape === 'head').map((t) => t.id));
    const guests = all.guests.filter((g) => !fixed.has(g.tableId));
    if (all.guests.length === 0) throw new ApiError(409, 'Ще немає гостей, які підтвердили участь');
    if (tables.length === 0) throw new ApiError(409, 'Спершу додайте столи');
    if (plan.active && kidsTables.length === 0) {
      throw new ApiError(409, `Дітей від ${all.rule.minAge} до ${all.rule.maxAge} років: ${plan.total}. Додайте дитячий стіл або вимкніть його в налаштуваннях весілля`);
    }
    const result = autoSeat(guests.map((g) => toUnit(g, plan)), tables, conflicts.map((c) => [c.guestAId, c.guestBId]));
    if (!result.ok) throw new ApiError(409, `Не вистачає місць: ${result.missing}. Додайте столи або збільште місткість`);
    const kids = all.guests.filter((g) => plan.perGuest.has(g.id)).map((g) => ({ id: g.id, size: plan.perGuest.get(g.id), groupId: g.groupId }));
    const kidsResult = autoSeat(kids, kidsTables, []);
    if (!kidsResult.ok) throw new ApiError(409, `За дитячими столами не вистачає місць: ${kidsResult.missing}. Збільште місткість або додайте ще один дитячий стіл`);

    await db.guest.updateMany({ where: { id: { in: guests.map((g) => g.id) } }, data: { tableId: null } });
    for (const t of tables) {
      // Гості однієї групи сідають поруч, у порядку внесення до списку
      const here = guests.filter((g) => result.seats.get(g.id) === t.id)
        .sort((a, b) => (a.groupId ?? Infinity) - (b.groupId ?? Infinity) || a.id - b.id);
      for (const [i, g] of here.entries()) await db.guest.update({ where: { id: g.id }, data: { tableId: t.id, seatOrder: i + 1 } });
    }
    await db.guest.updateMany({ where: { weddingId }, data: { kidsTableId: null } });
    for (const k of kids) await db.guest.update({ where: { id: k.id }, data: { kidsTableId: kidsResult.seats.get(k.id) } });
  });
  return getSeating(weddingId);
}

/** Перевіряє ручне пересаджування гостя за стіл tableId. */
export async function assertCanSit(guest, tableId, db = prisma) {
  if (guest.rsvpStatus !== 'accepted') throw new ApiError(409, 'Розсаджувати можна лише гостей, які підтвердили участь');
  const table = await db.seatingTable.findFirst({ where: { id: tableId, weddingId: guest.weddingId } });
  if (!table) throw new ApiError(404, 'Стіл не знайдено');
  if (table.forKids) throw new ApiError(409, 'За дитячим столом сидять лише діти');
  const [there, pairs, plan] = await Promise.all([
    db.guest.findMany({ where: { tableId } }),
    db.guestConflict.findMany({ where: { OR: [{ guestAId: guest.id }, { guestBId: guest.id }] } }),
    loadKidsPlan(guest.weddingId, db),
  ]);
  const foes = new Set(pairs.map((c) => (c.guestAId === guest.id ? c.guestBId : c.guestAId)));
  const problem = checkMove(toUnit(guest, plan), table, there.map((g) => toUnit(g, plan)), foes);
  if (problem) throw new ApiError(409, problem);
}

/** Перевіряє, чи можна посадити дітей гостя за дитячий стіл tableId. */
export async function assertKidsCanSit(guest, tableId, db = prisma) {
  const plan = await loadKidsPlan(guest.weddingId, db);
  const count = plan.perGuest.get(guest.id);
  if (!count || guest.rsvpStatus !== 'accepted') throw new ApiError(409, 'У цього гостя немає дітей для дитячого столу');
  const table = await db.seatingTable.findFirst({ where: { id: tableId, weddingId: guest.weddingId } });
  if (!table) throw new ApiError(404, 'Стіл не знайдено');
  if (!table.forKids) throw new ApiError(409, 'Діти цього віку сидять за дитячим столом');
  const there = await db.guest.findMany({ where: { kidsTableId: tableId, id: { not: guest.id } } });
  const free = table.capacity - there.reduce((s, g) => s + (plan.perGuest.get(g.id) ?? 0), 0);
  if (count > free) throw new ApiError(409, `За дитячим столом ${table.number} вільних місць: ${free}, а потрібно ${count}`);
}
