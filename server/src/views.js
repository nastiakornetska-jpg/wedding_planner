// Перетворення записів БД на відповіді API
import { isoDate, num } from './http.js';

export const guestView = (g) => ({
  id: g.id, fullName: g.fullName, groupId: g.groupId, group: g.group?.name ?? null, phone: g.phone, email: g.email,
  plusOnes: g.plusOnes, diet: g.diet, rsvpStatus: g.rsvpStatus, rsvpToken: g.rsvpToken, invited: g.invitedAt !== null,
  tableId: g.tableId, table: g.table?.number ?? null, childAges: g.childAges, kidsTableId: g.kidsTableId,
});
export const expenseView = (e) => ({
  id: e.id, title: e.title, amount: num(e.amount), currency: e.currency, rate: num(e.rate), isPaid: e.isPaid, categoryId: e.categoryId,
  category: e.category.name, vendorId: e.vendorId, vendor: e.vendor?.name ?? null,
});
export const bookingView = (b) => ({
  id: b.id, vendorId: b.vendorId, vendor: b.vendor.name, categoryId: b.vendor.categoryId, category: b.vendor.category.name,
  phone: b.vendor.phone, date: isoDate(b.date), price: num(b.price), currency: b.currency, status: b.status,
});
export const taskView = (t) => ({
  id: t.id, title: t.title, dueDate: isoDate(t.dueDate), status: t.status, isGenerated: t.isGenerated,
  assigneeId: t.assigneeId, assignee: t.assignee?.fullName ?? null,
});
