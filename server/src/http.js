// Спільні засоби HTTP: помилки, перевірка вхідних даних, перетворення типів БД
import { z } from 'zod';
import { CURRENCIES } from './algorithms/currency.js';

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** Middleware: перевіряє тіло запиту за схемою zod. */
export const validate = (schema) => (req, _res, next) => {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    throw new ApiError(400, details[0].message, details);
  }
  req.data = result.data;
  next();
};

/** Читає числовий параметр адреси. */
export function idParam(req, name = 'id') {
  const id = Number(req.params[name]);
  if (!Number.isInteger(id) || id <= 0 || id > 2_147_483_647) throw new ApiError(404, 'Запис не знайдено');
  return id;
}

export const isoDate = (d) => (d ? d.toISOString().slice(0, 10) : null);
export const toDate = (iso) => new Date(`${iso}T00:00:00Z`);
export const num = (d) => (d === null || d === undefined ? null : Number(d));

// ---------- Поля, які повторюються у схемах ----------
export const text = (label, max) =>
  z.string({ error: `Заповніть поле «${label}»` }).trim()
    .min(1, `Заповніть поле «${label}»`).max(max, `«${label}»: не більше ${max} символів`);
export const optionalText = (max) =>
  z.string().trim().max(max, `Не більше ${max} символів`).transform((s) => s || null).nullable().optional();
export const money = (label) =>
  z.number({ error: `«${label}» має бути числом` }).min(0, `«${label}» не може бути від'ємним`)
    .max(9_999_999_999, `«${label}»: завелике число`).transform((n) => Math.round(n * 100) / 100);
export const currencyField = z.enum(CURRENCIES, { error: 'Оберіть валюту зі списку' });
export const rateField = z.number({ error: '«Курс» має бути числом' }).min(0.0001, '«Курс» має бути більшим за 0')
  .max(100_000, '«Курс»: завелике число').transform((n) => Math.round(n * 10_000) / 10_000);
export const int = (label, min, max) =>
  z.number({ error: `«${label}» має бути числом` }).int(`«${label}» має бути цілим числом`)
    .min(min, `«${label}»: не менше ${min}`).max(max, `«${label}»: не більше ${max}`);
export const dateField = z.iso.date({ error: 'Вкажіть правильну дату' })
  .refine((s) => s >= '2000-01-01' && s <= '2100-12-31', 'Вкажіть правильну дату');
export const emailField = z.string({ error: 'Вкажіть e-mail' }).trim().toLowerCase()
  .max(120, 'E-mail задовгий').pipe(z.email('Вкажіть правильний e-mail'));
export const idField = z.number({ error: 'Зробіть вибір зі списку' }).int().positive();
export const latitude = z.number().min(-90).max(90).nullable().optional();
export const longitude = z.number().min(-180).max(180).nullable().optional();
