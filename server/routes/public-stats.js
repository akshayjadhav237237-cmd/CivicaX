const express = require('express');
const prisma = require('../config/prisma');
const router = express.Router();

const { DEMO_PUBLIC_STATS } = require('../shared/mockData');

/**
 * GET /api/v1/stats/public
 * Live counters for the landing page. Flood numbers always come from the engine;
 * civic counters come from the database when one is attached.
 */
router.get('/public', async (req, res) => {
  const base = { ...(DEMO_PUBLIC_STATS || {}) };
  let source = 'demo';

  try {
    const [activeAlerts, resolvedGrievances, safeZones, responders] = await Promise.all([
      prisma.emergencyAlert.count({ where: { isActive: true } }),
      prisma.civicGrievance.count({ where: { status: 'resolved' } }),
      prisma.safeZone.count(),
      prisma.user.count({ where: { role: { in: ['responder', 'department_op', 'government'] } } }),
    ]);
    Object.assign(base, { activeAlerts, resolvedGrievances, safeZones, activeResponders: responders });
    source = 'database';
  } catch (_) { /* offline: keep demo civic counters */ }

  try {
    const { ensureRiskResult } = require('../modules/pipeline');
    const r = await ensureRiskResult(req.app.get('io'), 3000);
    if (r) {
      base.floodRisk = { score: r.score, level: r.level, confidence: r.confidence, computedAt: r.computedAt };
      base.populationAtRisk = r.populationAtRisk;
      base.zonesMonitored = r.zones.length;
      if (source === 'demo') base.activeAlerts = ['orange', 'red'].includes(r.level) ? 1 : 0;
    }
  } catch (_) { /* engine not ready */ }

  res.set('Cache-Control', 'public, max-age=30');
  res.json({ success: true, data: base, source, message: 'Public stats retrieved successfully' });
});

module.exports = router;
