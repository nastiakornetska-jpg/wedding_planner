// Запрошення співорганізатора: перегляд без входу, приєднання після входу
import { Router } from 'express';
import { prisma } from '../db.js';
import { ApiError, isoDate } from '../http.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

async function findWedding(token) {
  const wedding = await prisma.wedding.findUnique({
    where: { inviteToken: token }, include: { members: { where: { role: 'owner' }, include: { user: true } } },
  });
  if (!wedding) throw new ApiError(404, 'Запрошення недійсне. Попросіть нове посилання');
  return wedding;
}

router.get('/:token', async (req, res) => {
  const w = await findWedding(req.params.token);
  res.json({ title: w.title, date: isoDate(w.date), city: w.city, owner: w.members[0]?.user.fullName ?? null });
});

router.post('/:token', authenticate, async (req, res) => {
  const { id: weddingId } = await findWedding(req.params.token);
  // Хто вже бере участь, просто переходить до весілля зі своєю роллю
  await prisma.weddingMember.upsert({
    where: { weddingId_userId: { weddingId, userId: req.user.id } },
    create: { weddingId, userId: req.user.id, role: 'coorganizer' }, update: {},
  });
  res.json({ weddingId });
});

export default router;
