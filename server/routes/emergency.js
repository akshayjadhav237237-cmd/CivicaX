/**
 * Emergency routes — Pillar I: Disaster Management
 * Handles alert zones, active alerts, safe zones, elevation data, population estimates, satellite status
 */
const express = require('express');
const { z } = require('zod');
const { authenticate } = require('../middleware/auth');
const { roleGuard } = require('../middleware/roleGuard');
const { getSatelliteStatus } = require('../services/satelliteService');
const { sendSMS } = require('../services/notificationService');
const logger = require('../config/logger');
const { predict: floodPredict } = require('../modules/hydrology/floodOrchestrator');
const prisma = require('../config/prisma');
const {
  DEMO_ZONES_GEOJSON,
  DEMO_ACTIVE_ALERTS,
  DEMO_SAFE_ZONES,
  DEMO_SATELLITE_DATA,
  DEMO_FLOOD_PREDICTION,
  DEMO_CIVIC_REPORTS,
  DEMO_SAFETY_REPORTS,
} = require('../shared/mockData');

let turf;
try { turf = require('@turf/turf'); } catch (_) { turf = null; }

const router = express.Router();

const engine = require('../modules/hydrology/engine');
const { buildZonePrediction, resolveZone } = require('../modules/hydrology/floodOrchestrator');
const { toFactors } = require('../modules/hydrology/floodEngine');

/** Latest basin result from the pipeline; if none can be produced, an honest "no data" result. */
async function currentBasinResult(req, timeoutMs = 8000) {
  try {
    const { ensureRiskResult } = require('../modules/pipeline');
    const r = await ensureRiskResult(req.app.get('io'), timeoutMs);
    if (r) return r;
  } catch (err) {
    logger.warn(`[emergency] pipeline unavailable: ${err.message}`);
  }
  const empty = engine.computeBasinRisk({});
  return { ...empty, factors: toFactors(empty), floodZoneRisks: [], outlook: [], sources: empty.inputs.sources };
}

/** Synthesised alert from the engine when the database has none (offline mode). */
function engineAlerts(result) {
  if (!['orange', 'red'].includes(result.level)) return [];
  const worst = result.zones.find((z) => z.id === result.worstZoneId);
  return [{
    id: `engine-${result.computedAt}`,
    level: result.level,
    title: result.level === 'red'
      ? `CRITICAL FLOOD RISK — ${worst ? worst.name : 'Mandakini Basin'}`
      : `Elevated flood alert — ${worst ? worst.name : 'Mandakini Basin'}`,
    description: result.recommendation,
    evacuationOrder: result.level === 'red',
    isActive: true,
    createdAt: result.computedAt,
    source: 'hydrology_engine',
    zone: { id: worst?.id || 'mandakini-basin', name: worst ? `${worst.name} (Zone ${worst.code})` : 'Mandakini River Basin' },
  }];
}

/** Overlay live engine values onto a zone GeoJSON feature collection. */
function overlayZones(featureCollection, result) {
  return {
    ...featureCollection,
    features: (featureCollection.features || []).map((f) => {
      const coords = f.geometry?.coordinates?.[0] || [];
      const lat = coords.length ? coords.reduce((a, c) => a + c[1], 0) / coords.length : undefined;
      const lng = coords.length ? coords.reduce((a, c) => a + c[0], 0) / coords.length : undefined;
      const z = resolveZone(result, { zoneId: f.properties?.id, lat, lng });
      return {
        ...f,
        properties: {
          ...f.properties,
          level: z.level,
          engineZoneId: z.id,
          floodRisk: z.hydraulicScore,
          inundationDepth: `${z.depthAtZoneM.toFixed(2)} m`,
          flowVelocity: `${z.velocityMs.toFixed(1)} m/s`,
          riverDischarge: `${Math.round(z.peakDischargeM3s)} m³/s`,
          rainfall: `${result.inputs.currentMmHr} mm/hr`,
          evacuationOrder: z.level === 'red',
          populationAtRisk: z.populationExposed,
          updatedAt: result.computedAt,
        },
      };
    }),
  };
}

/**
 * GET /api/v1/emergency/zones
 * Returns GeoJSON FeatureCollection of all emergency alert zones.
 * Role required: none (public)
 */
router.get('/zones', async (_req, res) => {
  try {
    const zones = await prisma.emergencyZone.findMany();
    if (zones && zones.length > 0) {
      const featureCollection = {
        type: 'FeatureCollection',
        features: zones.map(zone => ({
          type: 'Feature',
          geometry: zone.geojson,
          properties: {
            id: zone.id,
            name: zone.name,
            level: zone.level,
            description: zone.description,
            updatedAt: zone.updatedAt,
          },
        })),
      };
      res.set('Cache-Control', 'public, max-age=60');
      return res.json({ success: true, data: featureCollection, message: 'Zones retrieved' });
    }
    // No zones in the DB: serve the Kedarnath street zones with live engine levels
    const result = await currentBasinResult(_req, 4000);
    res.set('Cache-Control', 'public, max-age=60');
    return res.json({ success: true, data: overlayZones(DEMO_ZONES_GEOJSON, result), message: 'Zones retrieved (engine overlay)' });
  } catch (err) {
    logger.warn('DB error fetching zones, using engine overlay:', err.message);
    const result = await currentBasinResult(_req, 4000);
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ success: true, data: overlayZones(DEMO_ZONES_GEOJSON, result), message: 'Zones retrieved (engine overlay)' });
  }
});

/**
 * GET /api/v1/emergency/alerts/active
 * Returns all currently active emergency alerts sorted by severity (red first).
 * Role required: none (public)
 */
router.get('/alerts/active', async (req, res) => {
  try {
    const levelOrder = { red: 0, orange: 1, yellow: 2, green: 3 };
    const alerts = await prisma.emergencyAlert.findMany({
      where: { isActive: true },
      include: { zone: true, creator: { select: { id: true, name: true, role: true } } },
      orderBy: { createdAt: 'desc' },
    });
    if (alerts && alerts.length > 0) {
      const sorted = alerts.sort((a, b) => (levelOrder[a.level] ?? 4) - (levelOrder[b.level] ?? 4));
      return res.json({ success: true, data: sorted, message: 'Active alerts retrieved' });
    }
    return res.json({ success: true, data: engineAlerts(await currentBasinResult(req, 4000)), message: 'Active alerts derived from the flood engine' });
  } catch (err) {
    logger.warn('DB error fetching active alerts, deriving from engine:', err.message);
    res.json({ success: true, data: engineAlerts(await currentBasinResult(req, 4000)), message: 'Active alerts derived from the flood engine' });
  }
});

/**
 * GET /api/v1/emergency/alerts
 * Returns all emergency alerts (history).
 */
router.get('/alerts', async (req, res) => {
  try {
    const alerts = await prisma.emergencyAlert.findMany({
      include: { zone: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    if (alerts && alerts.length > 0) {
      return res.json({ success: true, data: alerts, message: 'Alerts retrieved' });
    }
    return res.json({ success: true, data: engineAlerts(await currentBasinResult(req, 4000)), message: 'Alerts derived from the flood engine' });
  } catch (err) {
    logger.warn('DB error fetching alerts, deriving from engine:', err.message);
    res.json({ success: true, data: engineAlerts(await currentBasinResult(req, 4000)), message: 'Alerts derived from the flood engine' });
  }
});

/**
 * GET /api/v1/emergency/river-gauge
 * Returns the latest river discharge telemetries.
 * Role required: none (public)
 */
router.get('/river-gauge', async (req, res) => {
  try {
    const { fetchRiverGauge } = require('../modules/satellite/riverGauge');
    const data = await fetchRiverGauge();
    res.json({ success: true, data });
  } catch (err) {
    logger.error('Error in GET /river-gauge:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch river gauge readings' });
  }
});


/**
 * POST /api/v1/emergency/alerts
 * Creates a new emergency alert and emits WebSocket event to all connected clients.
 * Input: { zoneId, level, title, description, evacuationOrder? }
 * Role required: government, admin
 */
router.post('/alerts', authenticate, roleGuard('government', 'admin'), async (req, res) => {
  try {
    const schema = z.object({
      zoneId: z.string().min(1),
      level: z.enum(['yellow', 'orange', 'red', 'green']),
      title: z.string().min(5),
      description: z.string().min(10),
      evacuationOrder: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: parsed.error.issues[0].message, code: 'VALIDATION_ERROR' });
    }

    const alert = await prisma.emergencyAlert.create({
      data: { ...parsed.data, createdBy: req.user.id },
      include: { zone: true, creator: { select: { id: true, name: true, role: true } } },
    });

    // Update zone level to match the new alert
    await prisma.emergencyZone.update({ where: { id: parsed.data.zoneId }, data: { level: parsed.data.level } });

    // Log audit action
    await prisma.auditLog.create({
      data: { userId: req.user.id, action: 'CREATE_ALERT', payload: { alertId: alert.id, level: alert.level, title: alert.title } },
    });

    // Emit WebSocket event
    const io = req.app.get('io');
    io.emit('alert:new', alert);

    // SMS: notify all users with phone numbers when level is RED
    if (parsed.data.level === 'red') {
      (async () => {
        try {
          const recipients = await prisma.user.findMany({
            where: { phone: { not: null } },
            select: { phone: true },
          });
          const msg = `🚨 RED ALERT — CivicaX: ${alert.title}. ${alert.evacuationOrder ? 'EVACUATION ORDER IN EFFECT. ' : ''}${alert.description.slice(0, 120)}`;
          for (const u of recipients) {
            await sendSMS(u.phone, msg);
          }
        } catch (smsErr) {
          logger.error('[SMS] Red alert SMS failed:', smsErr.message);
        }
      })();
    }

    logger.info(`Alert created by ${req.user.email}: ${alert.title} (${alert.level})`);
    res.status(201).json({ success: true, data: alert, message: 'Alert created and broadcast' });
  } catch (err) {
    logger.error('Error creating alert:', err);
    res.status(500).json({ success: false, error: 'Failed to create alert', code: 'DB_ERROR' });
  }
});

/**
 * PUT /api/v1/emergency/alerts/:id
 * Updates an existing alert level or status.
 * Input: { level?, isActive?, description?, evacuationOrder? }
 * Role required: government, admin
 */
router.put('/alerts/:id', authenticate, roleGuard('government', 'admin'), async (req, res) => {
  try {
    const schema = z.object({
      level: z.enum(['yellow', 'orange', 'red', 'green']).optional(),
      isActive: z.boolean().optional(),
      description: z.string().optional(),
      evacuationOrder: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: parsed.error.issues[0].message, code: 'VALIDATION_ERROR' });
    }

    const alert = await prisma.emergencyAlert.update({
      where: { id: req.params.id },
      data: parsed.data,
      include: { zone: true },
    });

    await prisma.auditLog.create({
      data: { userId: req.user.id, action: 'UPDATE_ALERT', payload: { alertId: alert.id, changes: parsed.data } },
    });

    const io = req.app.get('io');
    io.emit('alert:updated', alert);

    res.json({ success: true, data: alert, message: 'Alert updated' });
  } catch (err) {
    logger.error('Error updating alert:', err);
    res.status(500).json({ success: false, error: 'Failed to update alert', code: 'DB_ERROR' });
  }
});

/**
 * GET /api/v1/emergency/safe-zones
 * Returns list of safe zone locations with coordinates and capacity.
 * Role required: none (public)
 */
router.get('/safe-zones', async (_req, res) => {
  try {
    const safeZones = await prisma.safeZone.findMany({ orderBy: { name: 'asc' } });
    res.set('Cache-Control', 'public, max-age=60');
    return res.json({ success: true, data: safeZones, message: 'Safe zones retrieved' });
  } catch (err) {
    logger.warn('DB error fetching safe zones, returning demo safe zones:', err.message);
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ success: true, data: DEMO_SAFE_ZONES, message: 'Safe zones retrieved (demo mode)' });
  }
});

/**
 * GET /api/v1/emergency/elevation?lat=&lng=
 * Returns elevation profile data for a given coordinate.
 * Uses pre-loaded SRTM data for the demo region (Lonavla, Maharashtra).
 * Role required: none (public)
 */
router.get('/elevation', async (req, res) => {
  try {
    const region = req.query.region || 'lonavla';
    const data = await prisma.elevationData.findMany({
      where: { region },
      orderBy: { sequence: 'asc' },
    });
    res.json({
      success: true,
      data,
      message: 'Elevation data retrieved',
      meta: {
        source: 'SRTM 30m resolution',
        note: 'Pre-loaded for Lonavla demo region. To use for your region, download SRTM tiles from USGS EarthExplorer and load into PostGIS.',
      },
    });
  } catch (err) {
    logger.error('Error fetching elevation:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch elevation data', code: 'DB_ERROR' });
  }
});

/**
 * GET /api/v1/emergency/population-estimate?zoneId=
 * Returns estimated population in a zone.
 * Calculated from: zone polygon area × average population density.
 * Role required: none (public)
 */
router.get('/population-estimate', async (req, res) => {
  try {
    const { zoneId } = req.query;
    if (!zoneId) {
      return res.status(400).json({ success: false, error: 'zoneId is required', code: 'MISSING_PARAM' });
    }

    const zone = await prisma.emergencyZone.findUnique({ where: { id: zoneId } });
    if (!zone) {
      return res.status(404).json({ success: false, error: 'Zone not found', code: 'NOT_FOUND' });
    }

    const densityRecord = await prisma.populationDensity.findFirst({
      where: { regionName: { contains: 'lonavla', mode: 'insensitive' } },
    });
    const densityPerSqKm = densityRecord?.densityPerSqkm || 350;

    // Use turf.js for accurate polygon area, fall back to bbox approximation
    let areaKm2 = 5;
    try {
      const coords = zone.geojson?.coordinates?.[0];
      if (coords?.length > 0) {
        if (turf) {
          // turf.area accepts a GeoJSON polygon and returns area in m²
          const polygon = { type: 'Feature', geometry: zone.geojson };
          areaKm2 = turf.area(polygon) / 1_000_000;
        } else {
          // Fallback: rough bbox approximation
          const lats = coords.map(c => c[1]);
          const lngs = coords.map(c => c[0]);
          const latRange = Math.max(...lats) - Math.min(...lats);
          const lngRange = Math.max(...lngs) - Math.min(...lngs);
          areaKm2 = latRange * 111 * lngRange * 88;
        }
      }
    } catch (_) { /* use default */ }

    const estimatedPopulation = Math.round(areaKm2 * densityPerSqKm);
    res.set('Cache-Control', 'public, max-age=120');
    res.json({
      success: true,
      data: {
        zoneId,
        zoneName: zone.name,
        estimatedPopulation,
        densityPerSqKm,
        areaKm2: Math.round(areaKm2 * 100) / 100,
        disclaimer: 'Population estimate based on census density data. Real-time CCTV person detection can refine this.',
        crowdDataNotice: 'Real-time crowd detection requires (1) Google Maps Popular Times API (paid) or (2) CCTV person detection via YOLO. Currently showing static density estimate.',
      },
      message: 'Population estimate calculated',
    });
  } catch (err) {
    logger.error('Error calculating population:', err);
    res.status(500).json({ success: false, error: 'Failed to calculate population', code: 'CALC_ERROR' });
  }
});

/**
 * GET /api/v1/emergency/satellite
 * Returns live satellite constellation telemetry feed including GPM IMERG, SMAP Soil Moisture,
 * SRTM Elevation profile, Open-Meteo Weather, and constellation status badges (Active / 99.8% nominal).
 * Role required: none (public)
 */
router.get('/satellite', async (req, res) => {
  try {
    const result = await currentBasinResult(req, 6000);
    const { getLastRawInputs } = require('../modules/pipeline');
    const raw = getLastRawInputs() || {};
    const rain = raw.rain || {};
    const gpm = raw.gpm || {};
    const soil = raw.soil || {};
    const terrain = raw.terrain || {};
    const statusOf = (ok, degraded) => (ok ? 'online' : degraded ? 'degraded' : 'offline');

    const sources = [
      { key: 'openMeteo', name: 'Open-Meteo forecast model', status: statusOf(!rain.error && typeof rain.currentMmHr === 'number'), detail: rain.error || 'Hourly precipitation, 72 h history + 48 h forecast', fetchedAt: rain.fetchedAt || null },
      { key: 'gpm', name: 'NASA GPM IMERG', status: statusOf(typeof gpm.mmPerHour === 'number', gpm.source === 'GPM_IMERG'), detail: gpm.error || (gpm.granuleId ? `Granule ${gpm.granuleId}` : 'No granule'), fetchedAt: gpm.fetchedAt || null },
      { key: 'smap', name: 'NASA SMAP L3 soil moisture', status: statusOf(soil.source === 'SMAP', false), detail: soil.fallbackReason || (soil.granuleDate ? `Granule ${soil.granuleDate}` : 'Satellite value'), fetchedAt: soil.fetchedAt || null },
      { key: 'srtm', name: 'SRTM 30 m elevation', status: statusOf(terrain.source && terrain.source !== 'hardcoded_fallback', terrain.source === 'hardcoded_fallback'), detail: terrain.error || terrain.source || 'n/a', fetchedAt: terrain.fetchedAt || null },
      { key: 'osm', name: 'OpenStreetMap river network', status: statusOf(raw.waterways?.source === 'overpass', raw.waterways?.source === 'fallback'), detail: raw.waterways?.error || raw.waterways?.source || 'n/a', fetchedAt: raw.waterways?.fetchedAt || null },
    ];
    const online = sources.filter((s) => s.status === 'online').length;

    const payload = {
      status: result.status,
      confidence: result.confidence,
      constellationStatus: {
        status: online === sources.length ? 'Active' : online > 0 ? 'Partial' : 'Offline',
        onlineSources: online,
        totalSources: sources.length,
        satellites: sources,
      },
      gpmImerg: {
        name: 'GPM IMERG Precipitation',
        precipitationRate: typeof gpm.mmPerHour === 'number' ? gpm.mmPerHour : null,
        unit: 'mm/hr',
        granuleId: gpm.granuleId || null,
        granuleTime: gpm.granuleTime || null,
        status: sources[1].status,
        source: 'NASA GPM IMERG',
      },
      smapSoil: {
        name: 'Soil moisture',
        soilMoisture: result.inputs.soilMoistureM3,
        saturationPct: result.inputs.saturationPct,
        unit: 'm³/m³',
        status: result.quality.soil,
        source: result.inputs.sources.soil,
      },
      srtmElevation: {
        name: 'SRTM Elevation Profile',
        region: 'Kedarnath Valley / Mandakini Basin, Uttarakhand',
        valleySlope: `${(result.inputs.slope * 100).toFixed(1)}%`,
        minElevationM: terrain.minElev ?? null,
        maxElevationM: terrain.maxElev ?? null,
        resolution: '30m SRTM DEM',
        status: result.quality.terrain,
        source: result.inputs.sources.terrain,
      },
      openMeteo: {
        name: 'Open-Meteo Weather Model',
        temperature: rain.temperature ?? null,
        currentRainMmHr: result.inputs.currentMmHr,
        past6hMm: result.inputs.past6hMm,
        forecast24hMm: result.inputs.forecast24hMm,
        windSpeedKmh: rain.windSpeedKmh ?? null,
        humidity: rain.humidity ?? null,
        status: sources[0].status,
        source: 'open_meteo',
      },
      floodRisk: { score: result.score, level: result.level, computedAt: result.computedAt },
      timestamp: new Date().toISOString(),
    };

    res.set('Cache-Control', 'public, max-age=30');
    res.json({ success: true, data: payload, message: `${online}/${sources.length} telemetry sources online` });
  } catch (err) {
    logger.error('Error fetching satellite feed:', err);
    res.status(500).json({ success: false, error: 'Failed to read satellite telemetry', code: 'TELEMETRY_ERROR' });
  }
});

/**
 * GET /api/v1/emergency/search?q=
 * Universal search endpoint across zones, alerts, civic reports, and safety reports.
 */
router.get('/search', async (req, res) => {
  try {
    const q = (req.query.q || '').trim().toLowerCase();
    if (!q) {
      return res.json({ success: true, data: [], message: 'Empty query' });
    }

    let zones = [], alerts = [], civicReports = [], safetyReports = [];
    try {
      [zones, alerts, civicReports, safetyReports] = await Promise.all([
        prisma.emergencyZone.findMany({
          where: {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { level: { contains: q, mode: 'insensitive' } },
            ],
          },
          take: 5,
        }),
        prisma.emergencyAlert.findMany({
          where: {
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { level: { contains: q, mode: 'insensitive' } },
            ],
          },
          include: { zone: true },
          take: 5,
        }),
        prisma.civicReport.findMany({
          where: {
            OR: [
              { id: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { address: { contains: q, mode: 'insensitive' } },
              { category: { contains: q, mode: 'insensitive' } },
            ],
          },
          take: 5,
        }),
        prisma.safetyReport.findMany({
          where: {
            OR: [
              { id: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { address: { contains: q, mode: 'insensitive' } },
            ],
          },
          take: 5,
        }),
      ]);
    } catch (dbErr) {
      logger.warn('DB search failed, using mock data search:', dbErr.message);
    }

    // If DB returned nothing or failed, search through DEMO data
    if (!zones.length && !alerts.length && !civicReports.length && !safetyReports.length) {
      zones = (DEMO_ZONES_GEOJSON.features || [])
        .filter(f => {
          const name = (f.properties?.name || f.properties?.streetName || '').toLowerCase();
          const desc = (f.properties?.description || f.properties?.hazardReason || '').toLowerCase();
          const lvl = (f.properties?.level || '').toLowerCase();
          const id = (f.properties?.id || '').toLowerCase();
          return name.includes(q) || desc.includes(q) || lvl.includes(q) || id.includes(q);
        })
        .map(f => ({
          id: f.properties?.id,
          name: f.properties?.name || f.properties?.streetName,
          description: f.properties?.description || f.properties?.hazardReason,
          level: f.properties?.level,
        }));
      
      alerts = (DEMO_ACTIVE_ALERTS || [])
        .filter(a => {
          const title = (a.title || '').toLowerCase();
          const desc = (a.description || '').toLowerCase();
          const lvl = (a.level || '').toLowerCase();
          return title.includes(q) || desc.includes(q) || lvl.includes(q);
        });

      civicReports = (DEMO_CIVIC_REPORTS || [])
        .filter(c => {
          const code = (c.reportCode || c.id || '').toLowerCase();
          const title = (c.title || '').toLowerCase();
          const desc = (c.description || '').toLowerCase();
          const cat = (c.category || '').toLowerCase();
          const addr = (c.address || '').toLowerCase();
          return code.includes(q) || title.includes(q) || desc.includes(q) || cat.includes(q) || addr.includes(q);
        });

      safetyReports = (DEMO_SAFETY_REPORTS || [])
        .filter(s => {
          const title = (s.title || '').toLowerCase();
          const desc = (s.description || '').toLowerCase();
          const cat = (s.category || '').toLowerCase();
          const addr = (s.address || '').toLowerCase();
          return title.includes(q) || desc.includes(q) || cat.includes(q) || addr.includes(q);
        });
    }

    const results = [
      ...zones.map((z) => ({
        type: 'zone',
        id: z.id,
        title: z.name,
        subtitle: z.description,
        level: z.level,
        url: `/emergency?zone=${encodeURIComponent(z.id)}`,
      })),
      ...alerts.map((a) => ({
        type: 'alert',
        id: a.id,
        title: a.title,
        subtitle: a.description,
        level: a.level,
        zoneName: a.zone?.name,
        url: `/emergency?alert=${encodeURIComponent(a.id)}`,
      })),
      ...civicReports.map((c) => ({
        type: 'civic',
        id: c.id,
        title: `${c.reportCode || 'CIV-REP'} • ${(c.category || '').replace('_', ' ')}`,
        subtitle: c.title || c.address || c.description,
        status: c.status,
        url: `/civic?report=${encodeURIComponent(c.id)}`,
      })),
      ...safetyReports.map((s) => ({
        type: 'safety',
        id: s.id,
        title: `${s.title || 'Safety Report'} • ${(s.category || '').replace('_', ' ')}`,
        subtitle: s.address || s.description,
        urgency: s.urgency,
        status: s.status,
        url: `/safety?incident=${encodeURIComponent(s.id)}`,
      })),
    ];

    res.json({ success: true, data: results, message: `Found ${results.length} results` });
  } catch (err) {
    logger.error('Error in universal search:', err);
    res.status(500).json({ success: false, error: 'Search failed', code: 'SEARCH_ERROR' });
  }
});

/**
 * GET /api/v1/emergency/satellite-status
 * Returns current satellite feed status.
 * Role required: none (public)
 */
router.get('/satellite-status', async (req, res) => {
  try {
    const lat = parseFloat(req.query.lat) || 30.7346;
    const lng = parseFloat(req.query.lng) || 79.0669;
    const status = await getSatelliteStatus(lat, lng);
    res.json({ success: true, data: status || DEMO_SATELLITE_DATA, message: 'Satellite status retrieved' });
  } catch (err) {
    logger.warn('Error fetching satellite status, using demo fallback:', err.message);
    res.json({ success: true, data: DEMO_SATELLITE_DATA, message: 'Satellite status retrieved (demo mode)' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Satellite Pipeline Routes — Phase 2 (Mandakini Basin Disaster Intelligence)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/v1/emergency/flood-risk
 * Returns the latest FloodSnapshot with full factor breakdown.
 * Role required: none (public)
 */
router.get('/flood-risk', async (req, res) => {
  try {
    const { getLastRiskResult } = require('../modules/pipeline');
    let result = getLastRiskResult();
    let source = 'pipeline_cache';

    if (!result) {
      // Serve the latest persisted snapshot instantly while the first cycle runs
      try {
        const snapshot = await prisma.floodSnapshot.findFirst({ orderBy: { snapshotAt: 'desc' } });
        if (snapshot && Date.now() - new Date(snapshot.snapshotAt).getTime() < 60 * 60 * 1000) {
          const eng = snapshot.factorsJson?.engine || {};
          return res.set('Cache-Control', 'public, max-age=30').json({
            success: true,
            data: {
              score: snapshot.riskScore,
              level: snapshot.riskLevel,
              overflowDetected: snapshot.overflowDetected,
              factors: snapshot.factorsJson,
              recommendation: snapshot.recommendation,
              zones: eng.zones || [],
              runoff: eng.runoff || null,
              confidence: eng.confidence ?? null,
              driver: eng.driver || null,
              sources: { rain: snapshot.rainSource, soil: snapshot.soilSource, terrain: snapshot.terrainSource },
              computedAt: snapshot.snapshotAt,
              snapshotId: snapshot.id,
            },
            source: 'database',
            message: 'Flood risk retrieved from latest snapshot',
          });
        }
      } catch (dbErr) {
        logger.debug(`[flood-risk] snapshot lookup skipped: ${dbErr.message}`);
      }
      result = await currentBasinResult(req);
      source = result.status === 'insufficient_data' ? 'engine_no_data' : 'pipeline_live';
    }

    const { floodZoneRisks, ...rest } = result;
    res.set('Cache-Control', 'public, max-age=30').json({
      success: true,
      data: { ...rest, segmentCount: floodZoneRisks?.length || 0 },
      source,
      message: 'Flood risk computed by the CivicaX hydrology engine',
    });
  } catch (err) {
    logger.error('Error fetching flood risk:', err);
    res.status(500).json({ success: false, error: 'Failed to compute flood risk', code: 'ENGINE_ERROR' });
  }
});

/**
 * GET /api/v1/emergency/flood-history?limit=24
 * Recent basin risk cycles (oldest → newest) for trend charts: score, level, rain and soil per cycle.
 */
router.get('/flood-history', async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 24, 1), 200);
  try {
    const rows = await prisma.floodSnapshot.findMany({
      orderBy: { snapshotAt: 'desc' },
      take: limit,
      select: {
        id: true, riskScore: true, riskLevel: true, rainfallMmHr: true, forecast24hMm: true,
        soilMoistureM3: true, overflowDetected: true, rainSource: true, snapshotAt: true,
      },
    });
    let data = rows.reverse().map((r) => ({
      id: r.id,
      score: Math.round(r.riskScore),
      level: r.riskLevel,
      rainfallMmHr: r.rainfallMmHr,
      forecast24hMm: r.forecast24hMm,
      soilMoisture: r.soilMoistureM3,
      overflowDetected: r.overflowDetected,
      source: r.rainSource,
      at: r.snapshotAt,
    }));
    let source = 'database';
    if (!data.length) {
      const result = await currentBasinResult(req);
      data = result?.score != null ? [{
        id: 'current', score: Math.round(result.score), level: result.level,
        rainfallMmHr: result.factors?.rainfall?.currentMmHr ?? null,
        forecast24hMm: result.factors?.rainfall?.forecast24hMm ?? null,
        soilMoisture: result.factors?.soil?.moisture ?? null,
        overflowDetected: !!result.overflowDetected, source: result.sources?.rain || 'engine', at: result.computedAt || new Date(),
      }] : [];
      source = 'engine';
    }
    res.set('Cache-Control', 'public, max-age=30').json({ success: true, data, meta: { count: data.length, source } });
  } catch (err) {
    logger.error('[flood-history] Error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to load flood history', code: 'DB_ERROR' });
  }
});

/**
 * POST /api/v1/emergency/flood-risk/simulate
 * What-if run of the engine with user-supplied inputs (nothing is persisted or broadcast).
 * Body: { currentMmHr, past6hMm?, next6hMm?, forecast24hMm, past72hMm?, soilMoistureM3?, slope?, stormHours? }
 */
const simulateSchema = z.object({
  currentMmHr: z.coerce.number().min(0).max(300),
  past6hMm: z.coerce.number().min(0).max(1000).optional(),
  next6hMm: z.coerce.number().min(0).max(1000).optional(),
  forecast24hMm: z.coerce.number().min(0).max(1500),
  past72hMm: z.coerce.number().min(0).max(3000).optional(),
  soilMoistureM3: z.coerce.number().min(0).max(0.6).optional(),
  slope: z.coerce.number().min(0.001).max(1).optional(),
  stormHours: z.coerce.number().min(1).max(12).optional(),
});

router.post('/flood-risk/simulate', (req, res) => {
  const parsed = simulateSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: parsed.error.issues[0].message, code: 'VALIDATION_ERROR' });
  }
  const b = parsed.data;
  const result = engine.computeBasinRisk({
    rain: { currentMmHr: b.currentMmHr, past6hMm: b.past6hMm, next6hMm: b.next6hMm, forecast24hMm: b.forecast24hMm, past72hMm: b.past72hMm, stormHours: b.stormHours, quality: 'observed', source: 'scenario' },
    soil: b.soilMoistureM3 === undefined ? {} : { moistureM3: b.soilMoistureM3, quality: 'observed', source: 'scenario' },
    terrain: { slope: b.slope ?? 0.08, quality: 'observed', source: 'scenario' },
  });
  res.json({ success: true, data: { ...result, factors: toFactors(result) }, message: 'Scenario simulated' });
});

/**
 * GET /api/v1/emergency/flood-zones
 * Returns all FloodZoneRisk records for Leaflet street-level map coloring.
 * Each record has {latitude, longitude, geometry, waterDepthM, riskLevel, flowDirection}.
 * Role required: none (public)
 */
router.get('/flood-zones', async (req, res) => {
  try {
    const level = req.query.level;
    const where = level ? { riskLevel: level } : {};

    let zones = [];
    try {
      zones = await prisma.floodZoneRisk.findMany({
        where,
        orderBy: { riskScore: 'desc' },
        take: 500,
        select: {
          id: true,
          osmSegmentId: true,
          segmentName: true,
          highway: true,
          latitude: true,
          longitude: true,
          geometry: true,
          waterDepthM: true,
          flowDirection: true,
          riskLevel: true,
          riskScore: true,
          lengthKm: true,
          updatedAt: true,
        },
      });
    } catch (dbErr) {
      logger.debug(`[flood-zones] DB unavailable, serving pipeline cache: ${dbErr.message}`);
    }

    if (!zones.length) {
      const { getLastRiskResult } = require('../modules/pipeline');
      zones = (getLastRiskResult()?.floodZoneRisks || [])
        .filter((z) => !level || z.riskLevel === level)
        .map((z) => ({ ...z, id: z.osmSegmentId, updatedAt: getLastRiskResult().computedAt }));
    }

    const featureCollection = {
      type: 'FeatureCollection',
      features: zones.map((z) => ({
        type: 'Feature',
        geometry: z.geometry,
        properties: {
          id: z.id,
          osmSegmentId: z.osmSegmentId,
          name: z.segmentName,
          highway: z.highway,
          lat: z.latitude,
          lng: z.longitude,
          waterDepthM: z.waterDepthM,
          flowDirection: z.flowDirection,
          riskLevel: z.riskLevel,
          riskScore: z.riskScore,
          lengthKm: z.lengthKm,
          updatedAt: z.updatedAt,
        },
      })),
    };

    res.set('Cache-Control', 'public, max-age=120').json({
      success: true,
      data: featureCollection,
      meta: {
        total: zones.length,
        level: level || 'all',
        note: 'Street-level flood zone risks derived from satellite data + Manning equation',
      },
      message: 'Flood zones retrieved',
    });
  } catch (err) {
    logger.error('Error fetching flood zones:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch flood zones', code: 'DB_ERROR' });
  }
});

/**
 * GET /api/v1/emergency/camera-feeds
 * Returns all registered RTSP camera feeds with latest water detection results.
 * Role required: none (public)
 */
router.get('/camera-feeds', async (_req, res) => {
  try {
    let feeds = [];
    try {
      feeds = await prisma.cameraFeed.findMany({
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          latitude: true,
          longitude: true,
          locationLabel: true,
          isActive: true,
          isOnline: true,
          latencyMs: true,
          lastPolledAt: true,
          lastWaterDetected: true,
          lastDetectionConfidence: true,
          lastDetectionMethod: true,
          connectionError: true,
          updatedAt: true,
        },
      });
    } catch (dbErr) {
      logger.warn('[camera-feeds] cameraFeed table not found — migration pending:', dbErr.message);
      return res.json({
        success: true,
        data: [],
        meta: { total: 0, online: 0, waterDetected: 0, status: 'pending_migration' },
        message: 'Camera feed table not yet created — redeploy will fix this',
      });
    }

    res.set('Cache-Control', 'public, max-age=30').json({
      success: true,
      data: feeds,
      meta: {
        total: feeds.length,
        online: feeds.filter((f) => f.isOnline).length,
        waterDetected: feeds.filter((f) => f.lastWaterDetected).length,
      },
      message: 'Camera feeds retrieved',
    });
  } catch (err) {
    logger.error('Error fetching camera feeds:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch camera feeds', code: 'DB_ERROR' });
  }
});

/**
 * POST /api/v1/emergency/flood-prediction/trigger
 * Triggers a manual flood prediction cycle for a specific zone and returns the result.
 */
router.post('/flood-prediction/trigger', async (req, res) => {
  const { zoneId } = req.body || {};
  const lat = parseFloat(req.body?.lat);
  const lng = parseFloat(req.body?.lng);
  if (!zoneId) {
    return res.status(400).json({ success: false, error: 'zoneId is required', code: 'VALIDATION_ERROR' });
  }
  try {
    const { runDisasterPipeline } = require('../modules/pipeline');
    const io = req.app.get('io');
    await Promise.race([runDisasterPipeline(io), new Promise((r) => setTimeout(r, 20000))]);
    const fresh = await floodPredict(Number.isFinite(lat) ? lat : undefined, Number.isFinite(lng) ? lng : undefined, zoneId, undefined, io);
    res.json({ success: true, data: fresh, message: 'Prediction recomputed from fresh telemetry' });
  } catch (err) {
    logger.warn(`[flood-prediction/trigger] ${err.message}`);
    const result = await currentBasinResult(req);
    res.json({ success: true, data: buildZonePrediction(result, resolveZone(result, { zoneId, lat, lng }), { zoneId }), message: 'Prediction from latest engine state' });
  }
});

/**
 * GET /api/v1/emergency/flood-prediction/:zoneId
 * Latest engine prediction for a zone + recent persisted history (if a DB is attached).
 */
router.get('/flood-prediction/:zoneId', async (req, res) => {
  const { zoneId } = req.params;
  try {
    let prediction;
    try {
      prediction = await floodPredict(undefined, undefined, zoneId, undefined, req.app.get('io'));
    } catch (_) {
      const result = await currentBasinResult(req);
      prediction = buildZonePrediction(result, resolveZone(result, { zoneId }), { zoneId });
    }

    let history = [];
    try {
      history = await prisma.floodPrediction.findMany({
        where: { zoneId },
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: { id: true, alertLevel: true, createdAt: true, predictionData: true },
      });
    } catch (_) { /* no DB */ }

    res.json({
      success: true,
      data: {
        ...prediction,
        latest: prediction,
        history: history.length
          ? history.map((h) => ({ id: h.id, alertLevel: h.alertLevel, createdAt: h.createdAt, summary: h.predictionData?.summary }))
          : [{ id: 'current', alertLevel: prediction.alertLevel, createdAt: prediction.timestamp, summary: prediction.summary }],
        onDemand: false,
      },
    });
  } catch (err) {
    logger.error('[flood-prediction] Error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to compute prediction', code: 'ENGINE_ERROR' });
  }
});

/**
 * GET /api/v1/emergency/flood-predictions/active
 * Returns all zones where latest alertLevel is 'orange' or 'red'.
 * Used by government dashboard.
 * Requires: authenticated government or admin role.
 */
router.get('/flood-predictions/active', authenticate, roleGuard('government', 'admin', 'department_op'), async (_req, res) => {
  try {
    // Get the latest prediction per zone using a subquery approach
    const allLatest = await prisma.floodPrediction.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200, // safety cap
    });

    // De-duplicate: keep only the most recent per zoneId
    const byZone = new Map();
    for (const p of allLatest) {
      if (!byZone.has(p.zoneId)) byZone.set(p.zoneId, p);
    }

    const active = [...byZone.values()].filter(
      p => p.alertLevel === 'orange' || p.alertLevel === 'red'
    );

    res.json({
      success: true,
      data: active.map(p => ({
        zoneId:     p.zoneId,
        alertLevel: p.alertLevel,
        createdAt:  p.createdAt,
        summary:    p.predictionData?.summary,
        riverStatus: p.predictionData?.riverStatus,
        populationAtRisk: p.predictionData?.populationAtRisk,
        resourcesNeeded:  p.predictionData?.resourcesNeeded,
        governmentBriefing: p.predictionData?.governmentBriefing,
      })),
      meta: { total: active.length, orange: active.filter(p => p.alertLevel === 'orange').length, red: active.filter(p => p.alertLevel === 'red').length },
    });
  } catch (err) {
    logger.warn(`[flood-predictions/active] DB unavailable, using engine zones: ${err.message}`);
    const result = await currentBasinResult(_req);
    const active = result.zones
      .filter((z) => z.level === 'orange' || z.level === 'red')
      .map((z) => buildZonePrediction(result, z));
    res.json({
      success: true,
      data: active.map((p) => ({ ...p, createdAt: p.timestamp })),
      meta: { total: active.length, orange: active.filter((p) => p.alertLevel === 'orange').length, red: active.filter((p) => p.alertLevel === 'red').length },
    });
  }
});

/**
 * GET /api/v1/emergency/dam-risk
 * Returns latest dam breach risks.
 * Role required: none (public)
 */
router.get('/dam-risk', async (req, res) => {
  try {
    const { computeDamRisks } = require('../modules/terrain/damRisk');
    const data = await computeDamRisks();
    res.json({ success: true, data });
  } catch (err) {
    logger.error('Error in GET /dam-risk:', err);
    res.status(500).json({ success: false, error: 'Failed to compute check dam risk indicators' });
  }
});

module.exports = router;


