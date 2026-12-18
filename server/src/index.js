import './env.js';

if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) {
  console.error('Не налаштовано server/.env. Виконайте: npm run db:setup');
  process.exit(1);
}
const { default: app } = await import('./app.js');
const { shareAddress } = await import('./services/address.js');
const port = Number(process.env.PORT) || 3000;
app.listen(port, (err) => {
  if (err) {
    console.error(`Не вдалося запустити сервер: ${err.message}`);
    process.exit(1);
  }
  console.log(`Система працює: http://localhost:${port}`);
  const { url } = shareAddress();
  if (url) console.log(`Для телефонів і гостей: ${url}`);
});
