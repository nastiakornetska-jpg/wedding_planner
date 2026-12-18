import { adultSeats } from '../algorithms/kids.js';
import { loadKidsPlan } from './seating.js';

/**
 * Звільняє місце гостя, якщо він відмовився або з новими супутниками чи дітьми не вміщується за столом.
 * Так само звільняє місця його дітей за дитячим столом.
 */
export async function keepSeatIfValid(guest, db) {
  if (!guest.tableId && !guest.kidsTableId) return guest;
  const accepted = guest.rsvpStatus === 'accepted';
  const plan = await loadKidsPlan(guest.weddingId, db);
  const data = {};
  if (guest.tableId) {
    let valid = accepted;
    if (valid) {
      const table = await db.seatingTable.findUnique({ where: { id: guest.tableId }, include: { guests: true } });
      valid = table.guests.reduce((s, g) => s + adultSeats(g, plan), 0) <= table.capacity;
    }
    if (!valid) data.tableId = null;
  }
  if (guest.kidsTableId) {
    let valid = accepted && plan.perGuest.has(guest.id);
    if (valid) {
      const table = await db.seatingTable.findUnique({ where: { id: guest.kidsTableId }, include: { kids: true } });
      valid = table.kids.reduce((s, g) => s + (plan.perGuest.get(g.id) ?? 0), 0) <= table.capacity;
    }
    if (!valid) data.kidsTableId = null;
  }
  return Object.keys(data).length ? db.guest.update({ where: { id: guest.id }, data }) : guest;
}
