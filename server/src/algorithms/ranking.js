// Ранжування підрядників методом зваженої суми, SAW (п. 2.2.2, формули 2.6–2.8)
import { normalizeWeights } from './budget.js';

export const DEFAULT_WEIGHTS = { price: 0.35, rating: 0.35, reviews: 0.1, distance: 0.2 };
const EARTH_RADIUS_KM = 6371;

/** Відстань між двома точками за формулою гаверсинусів (2.7), км. */
export function haversine(lat1, lon1, lat2, lon2) {
  const rad = (d) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/** Нормування min-max до [0; 1] (2.6). Невідоме значення (null) отримує 0. */
export function minMax(values, higherIsBetter) {
  const known = values.filter((v) => v !== null);
  const min = Math.min(...known);
  const max = Math.max(...known);
  return values.map((v) => {
    if (v === null) return 0;
    if (max === min) return 1;
    return higherIsBetter ? (v - min) / (max - min) : (max - v) / (max - min);
  });
}

/**
 * @param {{price:number, rating:number, reviews:number, distance:number|null}[]} vendors
 * @returns той самий список з полями scores і score, впорядкований за спаданням оцінки (2.8)
 */
export function rankVendors(vendors, weights = DEFAULT_WEIGHTS) {
  if (vendors.length === 0) return [];
  const [wPrice, wRating, wReviews, wDistance] = normalizeWeights([
    weights.price, weights.rating, weights.reviews, weights.distance,
  ]);
  const price = minMax(vendors.map((v) => v.price), false);
  const rating = minMax(vendors.map((v) => v.rating), true);
  const reviews = minMax(vendors.map((v) => Math.log(1 + v.reviews)), true);
  const distance = minMax(vendors.map((v) => v.distance), false);
  return vendors
    .map((v, i) => ({
      ...v,
      scores: { price: price[i], rating: rating[i], reviews: reviews[i], distance: distance[i] },
      score: wPrice * price[i] + wRating * rating[i] + wReviews * reviews[i] + wDistance * distance[i],
    }))
    .sort((a, b) => b.score - a.score || a.price - b.price);
}
