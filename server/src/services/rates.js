// Офіційні курси валют з відкритого API Національного банку України
import { CURRENCIES } from '../algorithms/currency.js';
import { ApiError } from '../http.js';

const DEFAULT_URL = 'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchangenew?json';
const FRESH_MS = 60 * 60 * 1000; // оновлюємо не частіше ніж раз на годину
const RETRY_MS = 60 * 1000; // після помилки пробуємо знову за хвилину
let cache = { rates: null, date: null };
let nextTry = 0;

/** Курси { USD: 43.26, … } і дата. rates: null, якщо НБУ ще жодного разу не відповів. */
export async function getRates() {
  if (Date.now() < nextTry) return cache;
  try {
    const res = await fetch(process.env.NBU_URL || DEFAULT_URL, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`НБУ відповів кодом ${res.status}`);
    const list = (await res.json()).filter((x) => CURRENCIES.includes(x.cc) && Number(x.rate) > 0);
    if (list.length === 0) throw new Error('НБУ повернув порожній список');
    cache = { rates: Object.fromEntries(list.map((x) => [x.cc, Number(x.rate)])), date: list[0].exchangedate };
    nextTry = Date.now() + FRESH_MS;
  } catch (e) {
    console.warn(`Не вдалося отримати курси НБУ: ${e.message}`);
    nextTry = Date.now() + RETRY_MS;
  }
  return cache;
}

/** Курс для запису: вказаний користувачем, а якщо його немає, то курс НБУ. */
export async function resolveRate(currency, rate) {
  if (currency === 'UAH') return 1;
  if (rate) return rate;
  const { rates } = await getRates();
  if (!rates?.[currency]) throw new ApiError(400, 'Курс НБУ зараз недоступний. Вкажіть курс вручну');
  return rates[currency];
}
