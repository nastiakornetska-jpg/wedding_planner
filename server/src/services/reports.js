// Дані для чотирьох звітних форм (табл. 2.9)
import { prisma } from '../db.js';
import { isoDate } from '../http.js';
import { countPersons } from '../algorithms/budget.js';
import { isOverdue, progress, today } from '../algorithms/tasks.js';
import { getBudget } from './budget.js';
import { getSeating } from './seating.js';

const builders = {
  async guests(weddingId) {
    const guests = await prisma.guest.findMany({
      where: { weddingId }, include: { group: true, table: true }, orderBy: { fullName: 'asc' },
    });
    const count = (s) => guests.filter((g) => g.rsvpStatus === s).length;
    return {
      rows: guests.map((g) => ({
        id: g.id, fullName: g.fullName, group: g.group?.name ?? null, rsvpStatus: g.rsvpStatus,
        plusOnes: g.plusOnes, childAges: g.childAges, diet: g.diet, table: g.table?.number ?? null,
      })),
      summary: {
        total: guests.length, accepted: count('accepted'), declined: count('declined'),
        pending: count('pending'), persons: countPersons(guests),
      },
    };
  },
  budget: getBudget,
  seating: getSeating,
  async tasks(weddingId) {
    const tasks = await prisma.task.findMany({
      where: { weddingId }, include: { assignee: true }, orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    });
    const now = today();
    const rows = tasks.map((t) => ({
      id: t.id, title: t.title, dueDate: isoDate(t.dueDate), status: t.status, assignee: t.assignee?.fullName ?? null,
    }));
    return { rows: rows.map((t) => ({ ...t, overdue: isOverdue(t, now) })), progress: progress(rows) };
  },
};

export const isReportType = (type) => Object.hasOwn(builders, type);

export async function buildReport(weddingId, type) {
  const wedding = await prisma.wedding.findUniqueOrThrow({ where: { id: weddingId } });
  return {
    type, wedding: { title: wedding.title, date: isoDate(wedding.date), city: wedding.city, venue: wedding.venue },
    createdAt: today(), data: await builders[type](weddingId),
  };
}
