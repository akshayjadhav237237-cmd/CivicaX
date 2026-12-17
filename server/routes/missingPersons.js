/**
 * missingPersons.js — missing persons registry with family reunification.
 *
 * Anyone can search. Signed-in users report a missing relative (the report is linked to them).
 * Responders and the command centre mark a person found; the family who reported it is notified
 * at once (socket + notification), which is the reunification alert.
 */
const express = require('express');
const { z } = require('zod');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { roleGuard } = require('../middleware/roleGuard');
const { notifyUser, notifyRoles } = require('../socket/emergencySocket');
const logger = require('../config/logger');
const prisma = require('../config/prisma');

const router = express.Router();
const fieldGuard = [authenticate, roleGuard('government', 'admin', 'responder')];
const STAFF = ['government', 'admin', 'responder'];

/** Contact details are only shown to staff and to the person who filed the report. */
const redact = (p, user) => {
  if (user && (STAFF.includes(user.role) || p.reportedById === user.id)) return { ...p, isMine: p.reportedById === user?.id };
  const contact = p.reporterContact || '';
  return { ...p, reporterContact: contact.length > 4 ? `••••••${contact.slice(-4)}` : '••••', isMine: false };
};

/** GET /api/v1/missing?q=&status=active|found */
router.get('/', optionalAuth, async (req, res) => {
  try {
    const { status, q } = req.query;
    const where = {};
    if (status === 'active' || status === 'found') where.status = status;
    if (req.query.mine === 'true' && req.user) where.reportedById = req.user.id;
    if (q && String(q).trim()) {
      const term = String(q).trim();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
      ];
    }
    const list = await prisma.missingPerson.findMany({ where, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }], take: 200 });
    const counts = await prisma.missingPerson.groupBy({ by: ['status'], _count: { _all: true } });
    const summary = Object.fromEntries(counts.map((c) => [c.status, c._count._all]));
    res.json({ success: true, data: list.map((p) => redact(p, req.user)), summary: { active: summary.active || 0, found: summary.found || 0 } });
  } catch (err) {
    logger.error('[Missing] Fetch registry error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to search the missing persons registry' });
  }
});

const reportSchema = z.object({
  name: z.string().trim().min(2).max(120),
  age: z.number().int().min(0).max(120),
  gender: z.string().trim().min(1).max(20),
  lastKnownLat: z.number().min(-90).max(90),
  lastKnownLng: z.number().min(-180).max(180),
  description: z.string().trim().min(10, 'Describe the person and where they were last seen (10+ characters)').max(2000),
  photoUrl: z.string().max(500).optional(),
  reporterContact: z.string().trim().min(5, 'Enter a phone number we can reach you on').max(40),
  reporterRelationship: z.string().trim().min(2).max(40),
});

/** POST /api/v1/missing — report a missing person. */
router.post('/', authenticate, async (req, res) => {
  const parsed = reportSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ success: false, error: parsed.error.issues[0].message, code: 'VALIDATION_ERROR' });
  try {
    const record = await prisma.missingPerson.create({
      data: { ...parsed.data, status: 'active', reportedById: req.user.id },
    });
    const io = req.app.get('io');
    if (io) io.emit('missing:new', redact(record, null));
    notifyRoles(io, prisma, ['responder', 'government'], {
      type: 'missing',
      title: `Missing: ${record.name}, ${record.age}`,
      body: record.description.slice(0, 160),
    });
    logger.info(`[Missing] ${record.name} reported by ${req.user.email}`);
    res.status(201).json({ success: true, data: redact(record, req.user), message: `${record.name} is now in the registry. Responders have been alerted.` });
  } catch (err) {
    logger.error('[Missing] Record submission error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to register the missing person report' });
  }
});

const statusSchema = z.object({
  status: z.enum(['active', 'found']),
  note: z.string().trim().max(500).optional(),
});

/** PUT /api/v1/missing/:id/status — mark found (or re-open). Triggers the reunification alert. */
router.put('/:id/status', fieldGuard, async (req, res) => {
  const parsed = statusSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ success: false, error: 'status must be "active" or "found"', code: 'VALIDATION_ERROR' });
  const { status, note } = parsed.data;
  try {
    const record = await prisma.missingPerson.update({
      where: { id: req.params.id },
      data: status === 'found'
        ? { status, foundAt: new Date(), foundNote: note || null }
        : { status, foundAt: null, foundNote: null },
    });
    const io = req.app.get('io');
    if (io) io.emit('missing:status-update', { id: record.id, status, name: record.name, foundNote: record.foundNote });
    if (status === 'found' && record.reportedById) {
      await notifyUser(io, prisma, record.reportedById, {
        type: 'reunification',
        title: `${record.name} has been found`,
        body: note ? `${note} — reported by ${req.user.name || 'a responder'}.` : `Marked safe by ${req.user.name || 'a responder'}. Contact the district control room (1070) for the meeting point.`,
      });
    }
    res.json({ success: true, data: redact(record, req.user), message: status === 'found' ? `${record.name} marked found — family notified` : `${record.name} is missing again` });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ success: false, error: 'Record not found' });
    logger.error('[Missing] Status update error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update the record' });
  }
});

module.exports = router;
