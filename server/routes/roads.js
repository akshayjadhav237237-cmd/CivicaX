/**
 * roads.js — road closures and blockages.
 * Anyone can read them (routing avoids them); responders and the command centre log and clear them.
 */
const express = require('express');
const { z } = require('zod');
const { authenticate } = require('../middleware/auth');
const { roleGuard } = require('../middleware/roleGuard');
const logger = require('../config/logger');
const prisma = require('../config/prisma');

const router = express.Router();
const fieldGuard = [authenticate, roleGuard('government', 'admin', 'responder')];

/** README event/payload shape for road:blockage, plus the stored fields. */
const toEvent = (c) => ({
  ...c,
  roadId: c.id,
  lat: c.latitude,
  lon: c.longitude,
  reason: c.reason || c.blockageType.replace('_', ' '),
  alternativeRoute: c.alternativeRoute || null,
});

async function list(req, res) {
  try {
    const where = req.query.status === 'all' ? {} : { status: req.query.status === 'cleared' ? 'cleared' : 'active' };
    const closures = await prisma.roadClosure.findMany({ where, orderBy: { createdAt: 'desc' } });
    res.json({ success: true, data: closures.map(toEvent) });
  } catch (err) {
    logger.error('[Roads] Fetch closures error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to load road closures' });
  }
}

/** GET /api/v1/roads and /api/v1/roads/closures — ?status=active (default) | cleared | all */
router.get('/', list);
router.get('/closures', list);

const closureSchema = z.object({
  roadName: z.string().trim().min(3).max(140),
  blockageType: z.enum(['flood', 'landslide', 'accident', 'bridge_damage', 'other']),
  severity: z.enum(['partial', 'full']),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  reason: z.string().trim().max(300).optional(),
  alternativeRoute: z.string().trim().max(300).optional(),
  photoUrl: z.string().url().optional(),
});

/** POST /api/v1/roads/closures — log a blockage. */
router.post('/closures', fieldGuard, async (req, res) => {
  const parsed = closureSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ success: false, error: parsed.error.issues[0].message, code: 'VALIDATION_ERROR' });
  try {
    const closure = await prisma.roadClosure.create({
      data: { ...parsed.data, status: 'active', reportedById: req.user.id },
    });
    const io = req.app.get('io');
    if (io) io.emit('road:blockage', toEvent(closure));
    logger.info(`[Roads] ${closure.roadName} closed (${closure.blockageType}) by ${req.user.email}`);
    res.status(201).json({ success: true, data: toEvent(closure), message: `Closure logged: ${closure.roadName}` });
  } catch (err) {
    logger.error('[Roads] Log closure error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to record the road closure' });
  }
});

/** PUT /api/v1/roads/closures/:id/clear — road open again. */
router.put('/closures/:id/clear', fieldGuard, async (req, res) => {
  try {
    const closure = await prisma.roadClosure.update({ where: { id: req.params.id }, data: { status: 'cleared' } });
    const io = req.app.get('io');
    if (io) io.emit('road:cleared', { id: closure.id, roadId: closure.id, roadName: closure.roadName });
    res.json({ success: true, data: toEvent(closure), message: `${closure.roadName} is open again` });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ success: false, error: 'Closure not found' });
    logger.error('[Roads] Clear closure error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to clear the road closure' });
  }
});

module.exports = router;
