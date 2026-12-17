/**
 * floodOrchestrator.js — Per-zone flood predictions
 *
 * Projects the latest basin-wide engine result (pipeline.js → engine.js) onto a
 * single zone and returns the prediction shape the dashboards, AI briefings and
 * FloodPrediction table use. No satellite data is re-fetched per request: the
 * pipeline owns fetching; this module only interprets its result.
 */

const prisma = require('../../config/prisma');
const logger = require('../../config/logger');
const engine = require('./engine');
const { generateFloodSummary } = require('../ai/summaryGenerator');
const { generateGovernmentBriefingWithSource } = require('../ai/governmentBriefing');

// Previous alert level per zone (for change-detection broadcasts)
const prevAlertLevel = new Map();
// Cache: `${zoneId}|${computedAt}` → prediction (AI summaries are not regenerated per request)
const cache = new Map();

/** Resolve any zone id (engine id, legacy id) or coordinate to an engine micro-zone. */
function resolveZone(result, { zoneId, lat, lng } = {}) {
  if (zoneId) {
    const direct = result.zones.find((z) => z.id === zoneId || z.legacyIds?.includes(zoneId));
    if (direct) return direct;
  }
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    return engine.nearestZone(result.zones, lat, lng).zone;
  }
  return result.zones.find((z) => z.id === result.worstZoneId) || result.zones[0];
}

/** Build the zone prediction from a basin result (pure, no I/O). */
function buildZonePrediction(result, zone, { zoneId, zoneName } = {}) {
  const streets = (result.floodZoneRisks || []).filter((s) => s.zoneId === zone.id);
  const level = zone.level;
  const isOverflowing = zone.loadRatio >= 1;
  const pop = zone.populationExposed;

  const urbanImpact = streets.length || zone.depthAtZoneM > 0
    ? {
      affectedStreets: streets.slice(0, 50).map((s) => ({
        streetName: s.segmentName || `${s.highway || 'road'} segment`,
        osmId: s.osmSegmentId,
        coordinates: s.geometry?.coordinates || [],
        waterDepthM: s.waterDepthM,
        level: s.riskLevel,
      })),
      totalAffectedStreets: streets.length,
      maxDepthM: Math.max(zone.depthAtZoneM, ...streets.map((s) => s.waterDepthM), 0),
      estimatedAffectedAreaKm2: Number((streets.reduce((a, s) => a + (s.lengthKm || 0.1), 0) * 0.02).toFixed(3)),
      criticalZones: streets.filter((s) => s.waterDepthM >= 1.5).map((s) => s.segmentName).filter(Boolean),
    }
    : null;

  const forceN = Math.round(0.5 * 1000 * zone.velocityMs ** 2 * Math.max(0.1, zone.depthAtZoneM)); // drag per metre width, F = ½ρv²h

  return {
    zoneId: zoneId || zone.id,
    zoneName: zoneName || `${zone.name} (Zone ${zone.code})`,
    engineZoneId: zone.id,
    lat: zone.lat,
    lng: zone.lng,
    timestamp: result.computedAt,
    alertLevel: level,
    level,
    score: zone.hydraulicScore,
    basinScore: result.score,
    basinLevel: result.level,
    confidence: result.confidence,
    warnings: result.warnings,
    engineVersion: result.engineVersion,

    rainfall: {
      current: result.inputs.currentMmHr,
      past6h: result.inputs.past6hMm,
      next6h: result.inputs.next6hMm,
      forecast24h: result.inputs.forecast24hMm,
      unit: 'mm/hr',
      source: result.inputs.sources.rain,
      quality: result.quality.rain,
    },
    soilMoisture: {
      value: result.inputs.soilMoistureM3,
      saturationPercent: result.inputs.saturationPct,
      source: result.inputs.sources.soil,
      quality: result.quality.soil,
    },
    runoff: {
      runoffMM: result.runoff.runoffMm,
      runoffPercent: result.runoff.runoffPct,
      curveNumber: result.runoff.curveNumber,
      amc: result.runoff.amc,
      stormDepthMm: result.runoff.stormDepthMm,
      explanation: `AMC-${result.runoff.amc} catchment (CN ${result.runoff.curveNumber}): ${result.runoff.runoffPct}% of the ${result.runoff.stormDepthMm} mm storm window becomes runoff (${result.runoff.runoffMm} mm).`,
    },
    riverStatus: {
      velocityMs: zone.velocityMs,
      velocityKmh: Number((zone.velocityMs * 3.6).toFixed(2)),
      dischargeM3s: zone.peakDischargeM3s,
      capacityM3s: zone.capacityM3s,
      stageM: zone.stageM,
      bankfullDepthM: zone.bankfullDepthM,
      isOverflowing,
      overflowRatio: zone.loadRatio,
      overflowVolumeM3s: Number(Math.max(0, zone.peakDischargeM3s - zone.capacityM3s).toFixed(1)),
      etaMinutes: zone.waveEtaMin,
      timeToPeakMinutes: zone.timeToPeakMin,
      force: forceN,
      explanation: isOverflowing
        ? `Peak ${zone.peakDischargeM3s} m³/s exceeds the ${zone.capacityM3s} m³/s bankfull capacity — stage ${zone.stageM} m (${zone.overbankM} m over the banks). Surge from Kedarnath arrives in ~${zone.waveEtaMin} min.`
        : `Peak ${zone.peakDischargeM3s} m³/s is ${Math.round(zone.loadRatio * 100)}% of bankfull capacity — river stays inside its banks (stage ${zone.stageM} m of ${zone.bankfullDepthM} m).`,
    },
    urbanImpact,
    landslidRisk: null,
    populationAtRisk: pop,
    resourcesNeeded: engine.resourcesFor(pop, level),
    recommendation: result.recommendation,
    summary: result.recommendation,
  };
}

/**
 * Prediction for one zone. Uses the latest pipeline result (running a cycle if none yet).
 * @returns {Promise<Object>} prediction
 */
async function predict(lat, lng, zoneId, zoneName, io = null) {
  const { ensureRiskResult } = require('../pipeline');
  const result = await ensureRiskResult(io);
  if (!result) throw new Error('Flood engine has not produced a result yet');

  const zone = resolveZone(result, { zoneId, lat, lng });
  const key = `${zoneId || zone.id}|${result.computedAt}`;
  if (cache.has(key)) return cache.get(key);

  const prediction = buildZonePrediction(result, zone, { zoneId, zoneName });

  // AI narrative (falls back to deterministic templates without an API key)
  try {
    const [aiSummary, aiBriefing] = await Promise.all([
      generateFloodSummary(prediction),
      generateGovernmentBriefingWithSource(prediction),
    ]);
    prediction.summary = aiSummary || prediction.summary;
    prediction.governmentBriefing = aiBriefing.text;
    prediction.briefingSource = aiBriefing.provider;
  } catch (err) {
    logger.warn(`[FloodOrchestrator] AI summary unavailable: ${err.message}`);
  }

  cache.set(key, prediction);
  if (cache.size > 100) cache.delete(cache.keys().next().value);

  try {
    await prisma.floodPrediction.create({
      data: { zoneId: prediction.zoneId, alertLevel: prediction.alertLevel, predictionData: prediction },
    });
  } catch (dbErr) {
    logger.debug(`[FloodOrchestrator] Prediction not persisted: ${dbErr.message}`);
  }

  const prev = prevAlertLevel.get(prediction.zoneId);
  if (io && prev !== prediction.alertLevel) io.emit('zone:flood-prediction', prediction);
  prevAlertLevel.set(prediction.zoneId, prediction.alertLevel);

  return prediction;
}

module.exports = { predict, resolveZone, buildZonePrediction };
