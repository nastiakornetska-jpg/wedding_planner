import { prisma } from '../db.js';
import { isoDate, num } from '../http.js';
import { haversine, rankVendors } from '../algorithms/ranking.js';
import { getRates } from './rates.js';

export const vendorView = (v) => ({
  id: v.id, categoryId: v.categoryId, name: v.name, city: v.city,
  latitude: num(v.latitude), longitude: num(v.longitude),
  priceFrom: num(v.priceFrom), currency: v.currency, rating: num(v.rating), reviewsCount: v.reviewsCount,
  phone: v.phone, website: v.website, isOwn: v.weddingId !== null,
  ...(v.category && { category: v.category.name }),
  ...(v.busyDates && { busyDates: v.busyDates.map((d) => isoDate(d.date)).sort() }),
});

/** Вільні на дату весілля підрядники категорії, впорядковані за оцінкою (2.8). */
export async function findVendors(weddingId, { categoryId, weights, withinPlan }) {
  const wedding = await prisma.wedding.findUniqueOrThrow({ where: { id: weddingId } });
  const item = await prisma.budgetItem.findUnique({
    where: { weddingId_categoryId: { weddingId, categoryId } },
  });
  // Ціни підрядників і план категорії порівнюємо в гривнях
  const plan = item ? Math.round(num(item.plannedAmount) * num(wedding.budgetRate) * 100) / 100 : null;
  // Крок 1. Фільтрація за датою та, за бажанням, за планом категорії
  // Власні підрядники пари не ранжуються: їх показано окремим списком
  const own = await prisma.vendor.findMany({ where: { categoryId, weddingId }, orderBy: { name: 'asc' } });
  const all = await prisma.vendor.findMany({ where: { categoryId, weddingId: null } });
  const free = await prisma.vendor.findMany({
    where: {
      categoryId,
      weddingId: null,
      busyDates: { none: { date: wedding.date } },
      bookings: { none: { date: wedding.date, status: 'confirmed', weddingId: { not: weddingId } } },
    },
    orderBy: { id: 'asc' },
  });
  // Ціну в іноземній валюті переводимо в гривні за поточним курсом НБУ (2.2).
  // Без курсу ціна невідома: у формулі (2.6) вона отримує 0, а з фільтра «у межах плану» випадає
  const rates = free.some((v) => v.currency !== 'UAH') ? (await getRates()).rates : null;
  const inUah = (v) => {
    if (v.currency === 'UAH') return num(v.priceFrom);
    const rate = rates?.[v.currency];
    return rate ? Math.round(num(v.priceFrom) * rate * 100) / 100 : null;
  };
  const shown = withinPlan && plan !== null ? free.filter((v) => inUah(v) !== null && inUah(v) <= plan) : free;
  const hasCoords = wedding.latitude !== null && wedding.longitude !== null;
  // Кроки 2–3. Нормування критеріїв і зважена оцінка
  const ranked = rankVendors(
    shown.map((v) => ({
      ...vendorView(v),
      price: inUah(v),
      rating: num(v.rating),
      reviews: v.reviewsCount,
      distance: hasCoords && v.latitude !== null && v.longitude !== null
        ? haversine(num(wedding.latitude), num(wedding.longitude), num(v.latitude), num(v.longitude))
        : null,
    })),
    weights,
  );
  return { plan, hidden: all.length - shown.length, vendors: ranked, own: own.map(vendorView) };
}
