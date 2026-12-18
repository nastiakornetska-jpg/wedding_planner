import { prisma } from '../db.js';
import { num } from '../http.js';
import { budgetState, countPersons, planBudget } from '../algorithms/budget.js';
import { sumByCurrency, toBudgetCurrency } from '../algorithms/currency.js';

const round2 = (n) => Math.round(n * 100) / 100;

const budgetOf = (wedding) => ({ currency: wedding.currency, rate: num(wedding.budgetRate) });
/** Витрата із сумою у валюті бюджету (value). */
const withValue = (expense, budget) => {
  const e = { categoryId: expense.categoryId, isPaid: expense.isPaid, currency: expense.currency, amount: num(expense.amount), rate: num(expense.rate) };
  return { ...e, value: toBudgetCurrency(e, budget) };
};
/** Фактичні витрати категорії у валюті бюджету (2.2). */
const factOf = (expenses, categoryId) =>
  round2(expenses.filter((e) => e.categoryId === categoryId).reduce((s, e) => s + e.value, 0));

/** Перераховує і зберігає плани категорій після зміни бюджету, ваг або витрат. */
export async function recalcBudget(weddingId, db = prisma) {
  const wedding = await db.wedding.findUniqueOrThrow({ where: { id: weddingId } });
  const items = await db.budgetItem.findMany({ where: { weddingId }, orderBy: { id: 'asc' } });
  const expenses = (await db.expense.findMany({ where: { weddingId } })).map((e) => withValue(e, budgetOf(wedding)));
  const plans = planBudget(
    num(wedding.totalBudget),
    items.map((i) => ({ weight: num(i.weight), fact: factOf(expenses, i.categoryId), isClosed: i.isClosed })),
  );
  for (const [k, item] of items.entries()) {
    if (num(item.plannedAmount) !== plans[k]) {
      await db.budgetItem.update({ where: { id: item.id }, data: { plannedAmount: plans[k] } });
    }
  }
}

export async function getBudget(weddingId) {
  const [wedding, items, expenseRows, guests] = await Promise.all([
    prisma.wedding.findUniqueOrThrow({ where: { id: weddingId } }),
    prisma.budgetItem.findMany({ where: { weddingId }, include: { category: true }, orderBy: { id: 'asc' } }),
    prisma.expense.findMany({ where: { weddingId } }),
    prisma.guest.findMany({ where: { weddingId }, select: { rsvpStatus: true, plusOnes: true, childAges: true } }),
  ]);
  const total = num(wedding.totalBudget);
  const expenses = expenseRows.map((e) => withValue(e, budgetOf(wedding)));
  const rows = items.map((i) => {
    const fact = factOf(expenses, i.categoryId);
    const plan = num(i.plannedAmount);
    return {
      id: i.id,
      categoryId: i.categoryId,
      name: i.category.name,
      weight: num(i.weight),
      typicalWeight: num(i.category.defaultWeight),
      plan,
      fact,
      diff: round2(plan - fact),
      isClosed: i.isClosed,
      state: budgetState(fact, plan),
    };
  });
  const spent = round2(rows.reduce((s, r) => s + r.fact, 0));
  const paid = round2(expenses.filter((e) => e.isPaid).reduce((s, e) => s + e.value, 0));
  const persons = countPersons(guests);
  const price = num(wedding.pricePerGuest);
  return {
    ...budgetOf(wedding), unpaid: sumByCurrency(expenses.filter((e) => !e.isPaid)),
    total, spent, paid, left: round2(total - spent), items: rows,
    catering: { persons, pricePerGuest: price, expected: price === null ? null : round2(persons * price) },
  };
}
