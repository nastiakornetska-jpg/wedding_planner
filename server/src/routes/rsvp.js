// Публічна сторінка гостя: доступ за особистим токеном, без входу
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ApiError, int, isoDate, optionalText, validate } from '../http.js';
import { childAgesField } from './weddings.js';
import { keepSeatIfValid } from '../services/guests.js';

const router = Router();
const schema = z.object({
  status: z.enum(['accepted', 'declined'], { error: 'Оберіть відповідь' }),
  plusOnes: int('Супутники', 0, 5).default(0),
  diet: optionalText(500),
  childAges: childAgesField.default([]),
});

async function findGuest(token) {
  const guest = await prisma.guest.findUnique({ where: { rsvpToken: token }, include: { wedding: true } });
  if (!guest) throw new ApiError(404, 'Запрошення не знайдено. Перевірте посилання');
  return guest;
}

const view = ({ wedding: w, ...g }) => ({
  guest: { fullName: g.fullName, status: g.rsvpStatus, plusOnes: g.plusOnes, diet: g.diet, childAges: g.childAges },
  wedding: { title: w.title, date: isoDate(w.date), city: w.city, venue: w.venue, program: w.program, dressCode: w.dressCode, withChildren: w.withChildren },
});

router.get('/:token', async (req, res) => res.json(view(await findGuest(req.params.token))));

router.post('/:token', validate(schema), async (req, res) => {
  const guest = await findGuest(req.params.token);
  const accepted = req.data.status === 'accepted';
  await prisma.$transaction(async (db) => {
    const updated = await db.guest.update({
      where: { id: guest.id },
      data: {
        rsvpStatus: req.data.status, plusOnes: accepted ? req.data.plusOnes : 0, diet: req.data.diet ?? null,
        // Свято без дітей: вік дітей не зберігаємо
        childAges: accepted && guest.wedding.withChildren ? req.data.childAges : [],
      },
    });
    await keepSeatIfValid(updated, db);
  });
  res.json(view(await findGuest(req.params.token)));
});

export default router;
