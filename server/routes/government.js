/**
 * Government Command Center routes
 * Role required: government, admin for all endpoints
 */
const express = require('express');
const { z } = require('zod');
const { authenticate } = require('../middleware/auth');
const { roleGuard } = require('../middleware/roleGuard');
const { calculateResources } = require('../services/resourceCalculator');
const logger = require('../config/logger');
const prisma = require('../config/prisma');

const router = express.Router();

// Guards are per route: this router shares the /api/v1/government prefix with
// government-extra.js, so a router-wide guard would also block those routes.
const gov = [authenticate, roleGuard('government', 'admin')];
const command = [authenticate, roleGuard('government', 'admin', 'department_op')];
const field = [authenticate, roleGuard('government', 'admin', 'department_op', 'responder')];

/**
 * POST /api/v1/government/resource-estimate
 * Input: { population, disasterType, severityLevel }
 * Output: resource breakdown with formula results
 */
router.post('/resource-estimate', ...command, async (req, res) => {
  try {
    const schema = z.object({
      population: z.number().positive(),
      disasterType: z.enum(['flash_flood', 'landslide', 'both']),
      severityLevel: z.enum(['moderate', 'severe', 'catastrophic']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: parsed.error.issues[0].message, code: 'VALIDATION_ERROR' });
    }
    const result = calculateResources(parsed.data);
    await prisma.auditLog.create({
      data: { userId: req.user.id, action: 'RESOURCE_ESTIMATE', payload: parsed.data },
    });
    res.json({ success: true, data: result, message: 'Resource estimate calculated' });
  } catch (err) {
    logger.error('Resource estimate error:', err);
    res.status(500).json({ success: false, error: 'Calculation failed', code: 'CALC_ERROR' });
  }
});

/**
 * PUT /api/v1/government/safe-zones/:id/activate
 * Activates a relief camp and emits WebSocket event
 */
router.put('/safe-zones/:id/activate', ...gov, async (req, res) => {
  try {
    const schema = z.object({ status: z.enum(['available', 'activated', 'at_capacity']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, error: parsed.error.issues[0].message, code: 'VALIDATION_ERROR' });

    const safeZone = await prisma.safeZone.update({
      where: { id: req.params.id },
      data: { status: parsed.data.status },
    });

    await prisma.auditLog.create({
      data: { userId: req.user.id, action: 'ACTIVATE_CAMP', payload: { safeZoneId: safeZone.id, name: safeZone.name, status: safeZone.status } },
    });

    const io = req.app.get('io');
    if (io) {
      io.emit('zone:status-change', { type: 'safe_zone_status', safeZone });
      if (safeZone.status === 'activated') {
        io.emit('camp:activated', safeZone);
      }
    }

    logger.info(`Safe zone ${safeZone.name} status changed to ${safeZone.status} by ${req.user.email}`);
    res.json({ success: true, data: safeZone, message: `Camp ${safeZone.status === 'activated' ? 'activated' : 'status updated'}` });
  } catch (err) {
    logger.error('Safe zone activate error:', err);
    res.status(500).json({ success: false, error: 'Failed to update safe zone', code: 'DB_ERROR' });
  }
});

/**
 * GET /api/v1/government/audit-log
 * Returns audit log (append-only — cannot be modified)
 */
router.get('/audit-log', ...gov, async (req, res) => {
  try {
    const { page = 1, limit = 50 } = req.query;
    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        include: { user: { select: { id: true, name: true, email: true, role: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (parseInt(page) - 1) * parseInt(limit),
        take: parseInt(limit),
      }),
      prisma.auditLog.count(),
    ]);
    res.json({ success: true, data: { logs, total, page: parseInt(page) }, message: 'Audit log retrieved' });
  } catch (err) {
    logger.error('Audit log error:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch audit log', code: 'DB_ERROR' });
  }
});

/**
 * GET /api/v1/government/impact-summary
 * Returns population in red zones, civic issues count, urgent safety reports, safe zone capacity
 */
router.get('/impact-summary', ...command, async (_req, res) => {
  try {
    const [urgentSafety, activeCivic, safeZones] = await Promise.all([
      prisma.safetyReport.count({ where: { urgency: 'immediate', status: 'pending' } }),
      prisma.civicReport.count({ where: { status: { in: ['submitted', 'assigned', 'in_progress'] } } }),
      prisma.safeZone.findMany({ select: { capacity: true, status: true } }),
    ]);

    const availableCapacity = safeZones
      .filter(z => z.status === 'available' || z.status === 'activated')
      .reduce((sum, z) => sum + z.capacity, 0);

    res.json({
      success: true,
      data: {
        urgentSafetyReports: urgentSafety,
        activeCivicIssues: activeCivic,
        safeZoneCapacityAvailable: availableCapacity,
        note: 'Population in red zones calculated client-side from zone geometries × density table',
      },
      message: 'Impact summary retrieved',
    });
  } catch (err) {
    logger.error('Impact summary error:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch impact summary', code: 'DB_ERROR' });
  }
});

/**
 * GET /api/v1/government/users
 * Lists all users (admin only effectively, but government can see their team)
 */
router.get('/users', ...gov, async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      select: { id: true, name: true, email: true, role: true, city: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: users, message: 'Users retrieved' });
  } catch (err) {
    logger.error('Users list error:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch users', code: 'DB_ERROR' });
  }
});

const campSchema = z.object({
  occupancy: z.number().int().min(0).optional(),
  capacity: z.number().int().min(1).optional(),
  foodDays: z.number().int().min(0).nullable().optional(),
  waterLitres: z.number().int().min(0).nullable().optional(),
  medicalKits: z.number().int().min(0).nullable().optional(),
  blankets: z.number().int().min(0).nullable().optional(),
  status: z.enum(['available', 'activated', 'at_capacity']).optional(),
  contact: z.string().trim().max(40).nullable().optional(),
});

/** Days of food/water left at current headcount → logistics warning level. */
function campLogistics(c) {
  const occupancyPct = c.capacity ? Math.round((c.occupancy / c.capacity) * 100) : 0;
  const waterDays = c.waterLitres != null && c.occupancy > 0 ? Math.floor(c.waterLitres / (c.occupancy * 15)) : null; // 15 L/person/day (Sphere standard)
  const shortages = [];
  if (c.foodDays != null && c.foodDays <= 2) shortages.push('food');
  if (waterDays != null && waterDays <= 2) shortages.push('water');
  if (c.medicalKits != null && c.occupancy > 0 && c.medicalKits < Math.ceil(c.occupancy / 50)) shortages.push('medical');
  if (c.blankets != null && c.blankets < c.occupancy) shortages.push('blankets');
  return { occupancyPct, beds: Math.max(0, c.capacity - c.occupancy), waterDays, shortages };
}

/**
 * GET /api/v1/government/briefing?zoneId=
 * AI situation briefing (Gemini → OpenAI → rule-based) for the most threatened zone, or the zone asked for.
 */
router.get('/briefing', ...command, async (req, res) => {
  try {
    const { ensureRiskResult } = require('../modules/pipeline');
    const { predict } = require('../modules/hydrology/floodOrchestrator');
    const { activeProvider } = require('../modules/ai/llm');
    const io = req.app.get('io');
    const result = await ensureRiskResult(io);
    if (!result || !Array.isArray(result.zones) || !result.zones.length) {
      return res.status(503).json({ success: false, error: 'The flood engine has not produced a reading yet. Try again in a minute.', code: 'ENGINE_WARMING' });
    }
    const zone = req.query.zoneId
      ? result.zones.find((z) => z.id === req.query.zoneId) || result.zones[0]
      : [...result.zones].sort((a, b) => (b.hydraulicScore ?? 0) - (a.hydraulicScore ?? 0))[0];
    const p = await predict(undefined, undefined, zone.id, undefined, io);
    // The rule-based briefing is translated on the page; an AI-written one is asked for in Hindi directly.
    let briefing = p.governmentBriefing;
    let source = p.briefingSource || 'rules';
    if (req.query.lang === 'hi' && source !== 'rules') {
      const { generateGovernmentBriefingWithSource } = require('../modules/ai/governmentBriefing');
      const hi = await generateGovernmentBriefingWithSource(p, { lang: 'hi' });
      if (hi.provider !== 'rules') { briefing = hi.text; source = hi.provider; }
    }
    res.json({
      success: true,
      data: {
        zoneId: p.zoneId,
        zoneName: p.zoneName,
        alertLevel: p.alertLevel,
        briefing,
        summary: p.summary,
        source,
        configuredProvider: activeProvider(),
        populationAtRisk: p.populationAtRisk,
        resourcesNeeded: p.resourcesNeeded,
        generatedAt: p.timestamp || new Date().toISOString(),
        zones: result.zones.map((z) => ({ id: z.id, name: z.name, level: z.level, score: z.hydraulicScore })),
      },
    });
  } catch (err) {
    logger.error('[Gov] briefing error:', err.message);
    res.status(500).json({ success: false, error: 'Could not generate the briefing' });
  }
});

/**
 * GET /api/v1/government/camps — relief camp logistics (beds, food, water, medical, blankets).
 */
router.get('/camps', ...field, async (_req, res) => {
  try {
    const camps = await prisma.safeZone.findMany({ orderBy: [{ status: 'asc' }, { name: 'asc' }] });
    const data = camps.map((c) => ({ ...c, logistics: campLogistics(c) }));
    const totals = data.reduce((t, c) => ({
      capacity: t.capacity + c.capacity,
      occupancy: t.occupancy + c.occupancy,
      campsWithShortages: t.campsWithShortages + (c.logistics.shortages.length ? 1 : 0),
    }), { capacity: 0, occupancy: 0, campsWithShortages: 0 });
    res.json({ success: true, data, totals, message: 'Relief camps retrieved' });
  } catch (err) {
    logger.error('Camps error:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch relief camps', code: 'DB_ERROR' });
  }
});

/**
 * PUT /api/v1/government/camps/:id — update headcount and supplies.
 */
router.put('/camps/:id', ...gov, async (req, res) => {
  const parsed = campSchema.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ success: false, error: parsed.error.issues[0].message, code: 'VALIDATION_ERROR' });
  try {
    const data = { ...parsed.data };
    const existing = await prisma.safeZone.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ success: false, error: 'Camp not found' });
    const cap = data.capacity ?? existing.capacity;
    const occ = data.occupancy ?? existing.occupancy;
    if (!data.status && occ >= cap) data.status = 'at_capacity';
    else if (!data.status && existing.status === 'at_capacity' && occ < cap) data.status = 'activated';
    const camp = await prisma.safeZone.update({ where: { id: req.params.id }, data });
    const payload = { ...camp, logistics: campLogistics(camp) };
    const io = req.app.get('io');
    if (io) io.emit('camp:updated', payload);
    await prisma.auditLog.create({ data: { userId: req.user.id, action: 'camp_update', payload: { campId: camp.id, ...parsed.data } } }).catch(() => {});
    res.json({ success: true, data: payload, message: `${camp.name} updated` });
  } catch (err) {
    logger.error('Camp update error:', err);
    res.status(500).json({ success: false, error: 'Failed to update camp', code: 'DB_ERROR' });
  }
});

module.exports = router;
