// Створює базу даних, таблиці та демонстраційні дані.
// npm run db:setup  — перше налаштування або оновлення структури (наявні дані зберігаються)
// npm run db:reset  — видалити базу і створити знову
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
if (!fs.existsSync(envFile)) fs.copyFileSync(path.join(root, '.env.example'), envFile);
const env = fs.readFileSync(envFile, 'utf8');
if (/^JWT_SECRET=""\s*$/m.test(env)) {
  fs.writeFileSync(envFile, env.replace(/^JWT_SECRET=""/m, `JWT_SECRET="${randomBytes(32).toString('hex')}"`));
}
await import('../src/env.js');

const url = new URL(process.env.DATABASE_URL);
const dbName = decodeURIComponent(url.pathname.slice(1));
const quoted = `"${dbName.replaceAll('"', '""')}"`;
const adminUrl = new URL(url);
adminUrl.pathname = '/postgres';

async function main() {
  const server = new pg.Client({ connectionString: adminUrl.href });
  await server.connect();
  if (process.argv.includes('--reset')) await server.query(`DROP DATABASE IF EXISTS ${quoted}`);
  const exists = await server.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (exists.rowCount === 0) {
    const create = `CREATE DATABASE ${quoted} ENCODING 'UTF8' TEMPLATE template0`;
    // Українська абетка для сортування і пошуку; без підтримки ICU береться мова сервера
    try {
      await server.query(`${create} LOCALE_PROVIDER icu ICU_LOCALE 'uk-UA' LOCALE 'C'`);
    } catch (e) {
      if (!['0A000', '22023', '42601', '42704'].includes(e.code)) throw e;
      await server.query(create);
    }
  }
  await server.end();

  const db = new pg.Client({ connectionString: url.href });
  await db.connect();
  const ready = await db.query("SELECT to_regclass('public.users') AS t");
  const isNew = !ready.rows[0].t;
  // Службова таблиця: які файли міграцій уже застосовано
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(100) PRIMARY KEY)');
  if (!isNew) await db.query("INSERT INTO schema_migrations VALUES ('0001_init') ON CONFLICT DO NOTHING");
  const applied = new Set((await db.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  const dir = path.join(root, 'prisma/migrations');
  let updates = 0;
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name, 'migration.sql');
    if (applied.has(name) || !fs.existsSync(file)) continue;
    await db.query(`BEGIN;\n${fs.readFileSync(file, 'utf8')}\nINSERT INTO schema_migrations VALUES ('${name}');\nCOMMIT;`);
    updates += 1;
  }
  await db.end();
  if (!isNew) {
    console.log(updates ? 'Структуру бази оновлено, дані збережено.' : 'База вже налаштована. Щоб створити її заново: npm run db:reset');
    return;
  }

  if (!process.argv.includes('--no-seed')) {
    const { seed } = await import('./seed.js');
    await seed();
  }
  console.log(`Базу «${dbName}» створено.`);
}

main().then(() => process.exit(0)).catch((e) => {
  const hints = {
    ECONNREFUSED: 'PostgreSQL не запущено або він працює на іншому порту.',
    '28P01': 'Неправильний пароль PostgreSQL. Виправте DATABASE_URL у файлі server/.env.',
    '55006': 'Базу зараз використовує інша програма. Зупиніть сервер (Ctrl+C) і повторіть.',
  };
  console.error('Не вдалося налаштувати базу даних.', hints[e.code] ?? e.message);
  process.exit(1);
});
