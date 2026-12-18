import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ApiError, emailField, text, validate } from '../http.js';
import { authenticate, signToken, userByResetToken } from '../middleware/auth.js';

const router = Router();
// bcrypt враховує лише перші 72 байти пароля
const password = z.string({ error: 'Вкажіть пароль' }).min(8, 'Пароль: не менше 8 символів')
  .refine((p) => Buffer.byteLength(p) <= 72, 'Пароль задовгий');
const registerSchema = z.object({ email: emailField, fullName: text("Ім'я та прізвище", 150), password });
const loginSchema = z.object({ email: emailField, password: z.string({ error: 'Вкажіть пароль' }) });

const view = (u) => ({ id: u.id, email: u.email, fullName: u.fullName, role: u.role });
// Порівнюємо з цим хешем, якщо e-mail невідомий: час відповіді не видає, чи є такий користувач
const DUMMY_HASH = bcrypt.hashSync('немає такого користувача', 10);

router.post('/register', validate(registerSchema), async (req, res) => {
  const { email, fullName } = req.data;
  if (await prisma.user.findUnique({ where: { email } })) {
    throw new ApiError(409, 'Користувач з таким e-mail вже зареєстрований');
  }
  const user = await prisma.user.create({
    data: { email, fullName, passwordHash: await bcrypt.hash(req.data.password, 10) },
  });
  res.status(201).json({ token: signToken(user), user: view(user) });
});

router.post('/login', validate(loginSchema), async (req, res) => {
  const user = await prisma.user.findUnique({ where: { email: req.data.email } });
  const matches = await bcrypt.compare(req.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !matches) throw new ApiError(401, 'Неправильний e-mail або пароль');
  res.json({ token: signToken(user), user: view(user) });
});

// ---------- Власний обліковий запис ----------
router.get('/me', authenticate, (req, res) => res.json(view(req.user)));

router.patch('/me', authenticate, validate(z.object({ fullName: text("Ім'я та прізвище", 150) })), async (req, res) => {
  res.json(view(await prisma.user.update({ where: { id: req.user.id }, data: req.data })));
});

/** Зберігає новий пароль і відкриває новий сеанс, а всі попередні завершуються. */
async function setPassword(id, value) {
  const user = await prisma.user.update({
    where: { id }, data: { passwordHash: await bcrypt.hash(value, 10), passwordChangedAt: new Date() },
  });
  return { token: signToken(user), user: view(user) };
}

const changeSchema = z.object({ current: z.string({ error: 'Вкажіть поточний пароль' }), password });
router.post('/password', authenticate, validate(changeSchema), async (req, res) => {
  if (!(await bcrypt.compare(req.data.current, req.user.passwordHash))) throw new ApiError(400, 'Поточний пароль неправильний');
  res.json(await setPassword(req.user.id, req.data.password));
});

// Забутий пароль: адміністратор видає одноразове посилання на 24 години
router.get('/reset/:token', async (req, res) => res.json({ email: (await userByResetToken(req.params.token)).email }));
router.post('/reset/:token', validate(z.object({ password })), async (req, res) => {
  const user = await userByResetToken(req.params.token);
  res.json(await setPassword(user.id, req.data.password));
});

export default router;
