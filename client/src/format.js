// Форматування чисел, дат і слів
const moneyFormat = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const CURRENCY = {
  UAH: { sign: 'грн', name: 'гривня' }, USD: { sign: '$', name: 'долар США' }, EUR: { sign: '€', name: 'євро' },
  PLN: { sign: 'zł', name: 'злотий' }, GBP: { sign: '£', name: 'фунт' },
};
export const money = (n, currency = 'UAH') => `${moneyFormat.format(n)} ${CURRENCY[currency].sign}`;
export const longDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const shortDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
/** plural(5, 'гість', 'гості', 'гостей') → '5 гостей' */
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  const word = a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
  return `${n} ${word}`;
}
export const RSVP = { pending: 'очікуємо', accepted: 'прийде', declined: 'не прийде' };
export const RSVP_TONE = { pending: 'warn', accepted: 'good', declined: 'muted' };
// Гість без відповіді: запрошення ще не надіслано або вже чекаємо
export const guestStatus = (g) => (g.rsvpStatus === 'pending' && !g.invited ? ['не запрошено', 'muted'] : [RSVP[g.rsvpStatus], RSVP_TONE[g.rsvpStatus]]);
export const BUDGET_STATE = { ok: 'норма', warning: 'попередження', over: 'перевитрата' };
export const BUDGET_TONE = { ok: 'good', warning: 'warn', over: 'bad' };
export const BOOKING = { pending: 'очікує підтвердження', confirmed: 'підтверджено', cancelled: 'скасовано' };
export const BOOKING_TONE = { pending: 'warn', confirmed: 'good', cancelled: 'muted' };
