// Автентифікація за JWT та перевірка прав доступу
import jwt from 'jsonwebtoken';
import { prisma } from '../db.js';
import { ApiError, idParam } from '../http.js';

export function signToken(user) {
  return jwt.sign({ sub: String(user.id) }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

// Посилання для скидання пароля підписане ключем, що містить поточний хеш пароля,
// тому воно перестає діяти одразу після використання
const resetKey = (user) => `${process.env.JWT_SECRET}.${user.passwordHash}`;
export const signResetToken = (user) => jwt.sign({ sub: String(user.id) }, resetKey(user), { expiresIn: '24h' });
export async function userByResetToken(token) {
  const id = Number(jwt.decode(token)?.sub);
  const user = Number.isInteger(id) ? await prisma.user.findUnique({ where: { id } }) : null;
  try {
    jwt.verify(token, resetKey(user), { algorithms: ['HS256'] });
    return user;
  } catch {
    throw new ApiError(404, 'Посилання недійсне або вже використане. Попросіть нове');
  }
}

export async function authenticate(req, _res, next) {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new ApiError(401, 'Увійдіть у систему');
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw new ApiError(401, 'Сеанс завершено, увійдіть знову');
  }
  // Роль беремо з бази, щоб її зміна діяла одразу
  const user = await prisma.user.findUnique({ where: { id: Number(payload.sub) } });
  if (!user) throw new ApiError(401, 'Обліковий запис не знайдено');
  // Після зміни пароля старі сеанси на інших пристроях завершуються
  if (user.passwordChangedAt && payload.iat < Math.floor(user.passwordChangedAt / 1000)) throw new ApiError(401, 'Пароль змінено, увійдіть знову');
  req.user = user;
  next();
}

export function requireAdmin(req, _res, next) {
  if (req.user.role !== 'admin') throw new ApiError(403, 'Доступно лише адміністратору');
  next();
}

/** Перевіряє участь користувача у весіллі. Чуже весілля виглядає як неіснуюче. */
export async function checkMember(user, weddingId, ownerOnly = false) {
  const member = await prisma.weddingMember.findUnique({
    where: { weddingId_userId: { weddingId, userId: user.id } },
  });
  if (!member) throw new ApiError(404, 'Весілля не знайдено');
  if (ownerOnly && member.role !== 'owner') throw new ApiError(403, 'Це може зробити лише власник весілля');
  return member;
}

/** Middleware для маршрутів /api/weddings/:id/... */
export const requireMember = (ownerOnly = false) => async (req, _res, next) => {
  req.weddingId = idParam(req);
  req.member = await checkMember(req.user, req.weddingId, ownerOnly);
  next();
};
