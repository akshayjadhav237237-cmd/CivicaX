/**
 * sos.js — SOS distress signals.
 *
 * Anyone can raise an SOS (signed-in users are attached to it; guests may leave a phone number).
 * Responders and the command centre see the live list, acknowledge ("help is on the way")
 * and resolve signals; the person who raised it is notified at each step.
 */
const express = require('express');
const { z } = require('zod');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { roleGuard } = require('../middleware/roleGuard');
const { sendSMS } = require('../services/notificationService');
const { notifyUser, notifyRoles } = require('../socket/emergencySocket');
const logger = require('../config/logger');
const prisma = require('../config/prisma');

const router = express.Router();
const RESPONDERS = ['responder', 'government', 'admin'];

const sosSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  message: z.string().trim().max(300).optional(),
  urgency: z.enum(['critical', 'high']).optional().default('critical'),
  people: z.number().int().min(1).max(500).optional().default(1),
  phone: z.string().trim().max(20).optional(),
});

/** README payload shape plus the fields the consoles display. */
const toEvent = (s, user) => ({
  id: s.id,
  location: { lat: s.latitude, lon: s.longitude },
  latitude: s.latitude,
  longitude: s.longitude,
  message: s.message,
  urgency: s.urgency,
  people: s.people,
  status: s.status,
  userId: s.userId,
  name: user?.name || null,
  phone: user?.phone || null,
  createdAt: s.createdAt,
});

async function raiseSOS(req, res) {
  const parsed = sosSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ success: false, error: parsed.error.issues[0].message, code: 'VALIDATION_ERROR' });
  const { latitude, longitude, urgency, people, phone } = parsed.data;
  const message = parsed.data.message || 'EMERGENCY — I need help';
  const user = req.user || null;

  try {
    const signal = await prisma.sOSSignal.create({
      data: {
        userId: user?.id || 'anonymous',
        latitude, longitude, urgency, people,
        message: phone && !user ? `${message} | Contact: ${phone}` : message,
        status: 'active',
      },
    });
    const event = toEvent(signal, user ? { name: user.name, phone: user.phone || phone } : { name: 'Guest', phone });
    const io = req.app.get('io');
    if (io) io.emit('sos:new', event);
    notifyRoles(io, prisma, ['responder', 'government'], {
      type: 'sos',
      title: `SOS${people > 1 ? ` (${people} people)` : ''} — ${event.name || 'citizen'}`,
      body: `${message} · ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
    });

    // SMS the district control room if one is configured.
    const controlRoom = process.env.SOS_ALERT_PHONE;
    if (controlRoom) {
      sendSMS(controlRoom, `🚨 CivicaX SOS: ${message} at ${latitude.toFixed(4)},${longitude.toFixed(4)}${event.phone ? ` · call ${event.phone}` : ''}`)
        .catch((e) => logger.warn(`[SOS] SMS failed: ${e.message}`));
    }

    logger.info(`[SOS] ${signal.id} raised by ${user?.email || 'guest'} (${urgency}, ${people} people)`);
    return res.status(201).json({ success: true, data: event, message: 'SOS sent. Responders have been alerted.' });
  } catch (err) {
    logger.error('[SOS] Trigger error:', err.message);
    return res.status(500).json({ success: false, error: 'Could not send your SOS. Call 112 now.', code: 'SOS_FAILED' });
  }
}

/** POST /api/v1/sos and POST /api/v1/sos/trigger — raise an SOS. */
router.post('/', optionalAuth, raiseSOS);
router.post('/trigger', optionalAuth, raiseSOS);

/** GET /api/v1/sos/mine — the caller's SOS signals (so a citizen can see help is coming). */
router.get('/mine', authenticate, async (req, res) => {
  try {
    const signals = await prisma.sOSSignal.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 10 });
    res.json({ success: true, data: signals.map((s) => toEvent(s, req.user)) });
  } catch (err) {
    logger.error('[SOS] mine error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to load your SOS signals' });
  }
});

/** GET /api/v1/sos/active — open signals (active + acknowledged), newest first. */
router.get('/active', authenticate, roleGuard(...RESPONDERS, 'department_op'), async (_req, res) => {
  try {
    const signals = await prisma.sOSSignal.findMany({
      where: { status: { in: ['active', 'acknowledged'] } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const ids = [...new Set(signals.map((s) => s.userId).filter((id) => id !== 'anonymous'))];
    const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, phone: true } }) : [];
    const byId = Object.fromEntries(users.map((u) => [u.id, u]));
    res.json({ success: true, data: signals.map((s) => toEvent(s, byId[s.userId])) });
  } catch (err) {
    logger.error('[SOS] Fetch active signals error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to load active SOS signals' });
  }
});

async function setStatus(req, res, status) {
  try {
    const current = await prisma.sOSSignal.findUnique({ where: { id: req.params.id } });
    if (!current) return res.status(404).json({ success: false, error: 'SOS not found' });
    if (current.status === 'resolved') return res.status(409).json({ success: false, error: 'This SOS is already resolved' });
    const signal = await prisma.sOSSignal.update({
      where: { id: current.id },
      data: status === 'resolved'
        ? { status, resolvedBy: req.user.name || req.user.id, resolvedAt: new Date() }
        : { status, resolvedBy: req.user.name || req.user.id },
    });
    const io = req.app.get('io');
    if (io) io.emit(status === 'resolved' ? 'sos:resolved' : 'sos:acknowledged', { id: signal.id, status, by: req.user.name });
    if (signal.userId !== 'anonymous') {
      await notifyUser(io, prisma, signal.userId, status === 'resolved'
        ? { type: 'sos', title: 'Your SOS has been closed', body: `${req.user.name || 'A responder'} marked your SOS as resolved. Stay safe.` }
        : { type: 'sos', title: 'Help is on the way', body: `${req.user.name || 'A responder'} has your SOS and is responding. Stay where you are if it is safe.` });
    }
    return res.json({ success: true, data: signal, message: status === 'resolved' ? 'SOS resolved' : 'SOS acknowledged' });
  } catch (err) {
    logger.error(`[SOS] ${status} error:`, err.message);
    return res.status(500).json({ success: false, error: 'Failed to update the SOS' });
  }
}

/** PUT /api/v1/sos/:id/acknowledge — a responder has taken it. */
router.put('/:id/acknowledge', authenticate, roleGuard(...RESPONDERS), (req, res) => setStatus(req, res, 'acknowledged'));

/** PUT /api/v1/sos/:id/resolve */
router.put('/:id/resolve', authenticate, roleGuard(...RESPONDERS), (req, res) => setStatus(req, res, 'resolved'));

module.exports = router;
