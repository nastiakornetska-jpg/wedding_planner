import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { SERVER_DIR } from './env.js';
import { Prisma } from './db.js';
import { ApiError } from './http.js';
import { authenticate, requireAdmin } from './middleware/auth.js';
import { CITIES } from './cities.js';
import { getRates } from './services/rates.js';
import auth from './routes/auth.js';
import rsvp from './routes/rsvp.js';
import weddings from './routes/weddings.js';
import items from './routes/items.js';
import admin from './routes/admin.js';
import join from './routes/join.js';
import { shareAddress } from './services/address.js';
import { prisma } from './db.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

// Публічні маршрути
app.use('/api/auth', auth);
app.use('/api/rsvp', rsvp);
app.use('/api/join', join);
app.get('/api/cities', (_req, res) => res.json(Object.keys(CITIES)));
// Куди писати, якщо забули пароль: SUPPORT_EMAIL з .env або пошта першого адміністратора
app.get('/api/support', async (_req, res) => {
  const own = process.env.SUPPORT_EMAIL?.trim();
  const admin = own ? null : await prisma.user.findFirst({ where: { role: 'admin' }, orderBy: { id: 'asc' }, select: { email: true } });
  res.json({ email: own || admin?.email || null });
});

// Решта API потребує входу
app.use('/api', authenticate);
app.get('/api/rates', async (_req, res) => res.json(await getRates()));
app.get('/api/address', (_req, res) => res.json(shareAddress()));
app.use('/api/weddings', weddings);
app.use('/api/admin', requireAdmin, admin);
app.use('/api', items);
app.use('/api', () => {
  throw new ApiError(404, 'Маршрут не знайдено');
});

// Зібраний веб-інтерфейс (npm run build)
const dist = path.resolve(SERVER_DIR, '../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('/{*path}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// Відомі помилки бази даних
const DB_ERRORS = {
  P2002: [409, 'Такий запис уже існує'],
  P2003: [409, 'Запис використовується, тому видалити його не можна'],
  P2025: [404, 'Запис не знайдено'],
};

// Централізований обробник помилок
app.use((err, _req, res, _next) => {
  if (err instanceof ApiError) return res.status(err.status).json({ error: err.message, details: err.details });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Неправильний формат JSON' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Завеликий запит' });
  if (err instanceof Prisma.PrismaClientKnownRequestError && DB_ERRORS[err.code]) {
    const [status, message] = DB_ERRORS[err.code];
    return res.status(status).json({ error: message });
  }
  console.error(err);
  res.status(500).json({ error: 'Внутрішня помилка сервера' });
});

export default app;
