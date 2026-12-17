/**
 * volunteers.js — volunteer network.
 * Anyone can sign up (signed-in users are linked, so they can see their own registration).
 * Responders and the command centre see the roster and deploy volunteers.
 */
const express = require('express');
const { z } = require('zod');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { roleGuard } = require('../middleware/roleGuard');
const { notifyUser } = require('../socket/emergencySocket');
const logger = require('../config/logger');
const prisma = require('../config/prisma');

const router = express.Router();
const fieldGuard = [authenticate, roleGuard('government', 'admin', 'responder')];

/** GET /api/v1/volunteers — roster (?status=available|deployed). */
router.get('/', fieldGuard, async (req, res) => {
  try {
    const where = ['available', 'deployed'].includes(req.query.status) ? { status: req.query.status } : {};
    const list = await prisma.volunteer.findMany({ where, orderBy: { createdAt: 'desc' } });
    res.json({ success: true, data: list });
  } catch (err) {
    logger.error('[Volunteers] Fetch volunteers error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to load the volunteer roster' });
  }
});

/** GET /api/v1/volunteers/me — the caller's own registration, if any. */
router.get('/me', authenticate, async (req, res) => {
  try {
    const volunteer = await prisma.volunteer.findFirst({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' } });
    res.json({ success: true, data: volunteer });
  } catch (err) {
    logger.error('[Volunteers] me error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to load your registration' });
  }
});

const volunteerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(5).max(20).optional(),
  skills: z.array(z.string().trim().min(1)).min(1, 'Pick at least one skill'),
  languages: z.array(z.string()).default(['Hindi', 'English']),
  availability: z.enum(['immediate', '2h', '24h']),
  vehicle: z.enum(['yes', 'no']),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

/** POST /api/v1/volunteers — sign up. */
router.post('/', optionalAuth, async (req, res) => {
  const parsed = volunteerSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ success: false, error: parsed.error.issues[0].message, code: 'VALIDATION_ERROR' });
  try {
    const data = { ...parsed.data, userId: req.user?.id || null, status: 'available' };
    const existing = req.user ? await prisma.volunteer.findFirst({ where: { userId: req.user.id } }) : null;
    const volunteer = existing
      ? await prisma.volunteer.update({ where: { id: existing.id }, data: { ...parsed.data } })
      : await prisma.volunteer.create({ data });
    const io = req.app.get('io');
    if (io && !existing) io.to('staff').emit('volunteer:new', volunteer);
    res.status(existing ? 200 : 201).json({
      success: true,
      data: volunteer,
      message: existing ? 'Your volunteer details were updated.' : 'Thank you! You are now part of the CivicaX volunteer network.',
    });
  } catch (err) {
    logger.error('[Volunteers] Registration error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to complete volunteer registration' });
  }
});

/** PUT /api/v1/volunteers/:id/status — deploy / stand down. */
router.put('/:id/status', fieldGuard, async (req, res) => {
  const parsed = z.object({ status: z.enum(['available', 'deployed']), task: z.string().trim().max(200).optional() }).safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ success: false, error: 'status must be "available" or "deployed"' });
  try {
    const volunteer = await prisma.volunteer.update({ where: { id: req.params.id }, data: { status: parsed.data.status } });
    if (volunteer.userId && parsed.data.status === 'deployed') {
      await notifyUser(req.app.get('io'), prisma, volunteer.userId, {
        type: 'volunteer',
        title: 'You have been deployed',
        body: parsed.data.task || `${req.user.name || 'The command centre'} has requested your help. Check in at the nearest relief camp.`,
      });
    }
    res.json({ success: true, data: volunteer });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ success: false, error: 'Volunteer not found' });
    logger.error('[Volunteers] status error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update the volunteer' });
  }
});

module.exports = router;
