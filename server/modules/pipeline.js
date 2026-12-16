/**
 * pipeline.js — Satellite Disaster Intelligence Pipeline Orchestrator
 *
 * Main entry point for the disaster intelligence brain.
 * Called once from server/index.js with the Socket.io instance.
 *
 * Execution order per run:
 *   1. Fetch Open-Meteo precipitation (guaranteed, no auth)
 *   2. Fetch NASA GPM IMERG (CMR metadata, graceful null if unavailable)
 *   3. Fetch NASA SMAP soil moisture (CMR metadata, 0.35 fallback if unavailable)
 *   4. Fetch SRTM elevation (3-tier: open-elevation → opentopo → hardcoded)
 *   5. Fetch Mandakini river geometry from Overpass (for urban spread calc)
 *   6. Run floodEngine.computeFloodRisk() → risk score + street FloodZoneRisks
 *   7. processRiskResult() → save to DB, emit WebSocket events
 *
 * Steps 1–5 run with Promise.allSettled() so one API failure never blocks others.
 * Polling interval: every 10 minutes.
 */

const logger = require('../config/logger');
const { fetchOpenMeteo } = require('./satellite/openMeteo');
const { fetchGPMImerg } = require('./satellite/gpmImerg');
const { fetchSMAPSoil } = require('./satellite/smapSoil');
const { fetchSRTMElevation } = require('./terrain/srtmElevation');
const { fetchMandakiniGeometry } = require('./terrain/osmWaterways');
const { computeFloodRisk } = require('./hydrology/floodEngine');
const { processRiskResult } = require('./alerts/alertGenerator');
const { startCameraPoller } = require('./camera/cameraPoller');
const { pipelineIntervalMs } = require('../shared/kedarnath.config');

// Track last run result for the /flood-risk endpoint to serve instantly
let _lastRiskResult = null;
let _lastRaw = null;
let _firstRun = null; // promise of the first cycle, so API callers can await it
let _isRunning = false;
let _lastRunTime = null;
let _lastDuration = null;
let _lastError = null;

/**
 * Execute one full pipeline cycle.
 * @param {Object} io - Socket.io server instance
 */
async function runDisasterPipeline(io) {
  // Health-check log — always printed, confirms pipeline is executing
  logger.info(`[Pipeline] Starting cycle at ${new Date().toISOString()}`);

  if (_isRunning) {
    logger.warn('[Pipeline] Previous cycle still running — skipping this tick');
    return;
  }

  _isRunning = true;
  const cycleStart = Date.now();
  logger.info('[Pipeline] ═══ Starting disaster intelligence cycle ═══');
  const fetchStart = Date.now();

  try {
    // ── Step 1–5: Fetch all data sources concurrently ─────────────────────
    const [
      rainResult,
      gpmResult,
      soilResult,
      terrainResult,
      waterwaysResult,
    ] = await Promise.allSettled([
      fetchOpenMeteo(),
      fetchGPMImerg(),
      fetchSMAPSoil(),
      fetchSRTMElevation(),
      fetchMandakiniGeometry(),
    ]);

    const fetchDuration = ((Date.now() - fetchStart) / 1000).toFixed(1);
    logger.info(`[Pipeline] Timing: API Fetch took ${fetchDuration}s`);

    // Extract values — a rejected fetch becomes an explicit "unavailable" record.
    // Never substitute plausible-looking numbers: the engine grades missing data itself.
    const rain = rainResult.status === 'fulfilled'
      ? rainResult.value
      : { source: 'open_meteo', currentMmHr: null, forecast24hTotal: null, hourlySeries: [], error: rainResult.reason?.message };

    const gpm = gpmResult.status === 'fulfilled'
      ? gpmResult.value
      : { source: 'unavailable', mmPerHour: null, error: gpmResult.reason?.message };

    const soil = soilResult.status === 'fulfilled'
      ? soilResult.value
      : { source: 'unavailable', soilMoistureM3: null, fallbackReason: soilResult.reason?.message };

    const terrain = terrainResult.status === 'fulfilled'
      ? terrainResult.value
      : { source: 'hardcoded_fallback', valleySlope: 0.08 };

    const waterways = waterwaysResult.status === 'fulfilled'
      ? waterwaysResult.value
      : { source: 'overpass', riverGeometry: null, error: waterwaysResult.reason?.message };

    _lastRaw = { rain, gpm, soil, terrain, waterways, fetchedAt: new Date().toISOString() };

    // Log fetch summary
    logger.info(
      `[Pipeline] Data fetch complete | ` +
      `Rain: ${rain.source}(${rain.currentMmHr ?? 'n/a'}mm/hr) | ` +
      `GPM: ${gpm.source} | ` +
      `Soil: ${soil.source}(${soil.soilMoistureM3 ?? 'n/a'}m³/m³) | ` +
      `Terrain: ${terrain.source}(slope=${terrain.valleySlope ?? 'n/a'}) | ` +
      `OSM: ${waterways.riverGeometry ? 'river OK' : 'no river'}`
    );

    // ── Step 6: Compute flood risk ────────────────────────────────────────
    const computeStart = Date.now();
    const riskResult = await computeFloodRisk(rain, gpm, soil, terrain, waterways);
    const computeDuration = ((Date.now() - computeStart) / 1000).toFixed(1);
    logger.info(`[Pipeline] Timing: Flood risk computation took ${computeDuration}s`);

    // Cache for instant API serving
    _lastRiskResult = riskResult;

    // ── Step 7: Persist and emit ──────────────────────────────────────────
    const dbStart = Date.now();
    await processRiskResult(riskResult, io);
    const dbDuration = ((Date.now() - dbStart) / 1000).toFixed(1);
    logger.info(`[Pipeline] Timing: DB persistence and Socket.io emit took ${dbDuration}s`);

    const duration = ((Date.now() - cycleStart) / 1000).toFixed(1);
    _lastRunTime = new Date().toISOString();
    _lastDuration = parseFloat(duration);
    _lastError = null;
    logger.info(
      `[Pipeline] ✅ Cycle complete in ${duration}s | Score: ${riskResult.score}/100 | Level: ${riskResult.level.toUpperCase()} | Streets: ${riskResult.floodZoneRisks.length} | Confidence: ${riskResult.confidence}`
    );
  } catch (err) {
    _lastError = err.message;
    logger.error(`[Pipeline] ❌ Cycle failed: ${err.message}`, err.stack);
  } finally {
    _isRunning = false;
  }
}

/**
 * Get the cached result from the last pipeline run.
 * Returns null if no cycle has completed yet.
 */
function getLastRiskResult() {
  return _lastRiskResult;
}

/** Raw fetch results from the last cycle (for telemetry endpoints — no re-fetching). */
function getLastRawInputs() {
  return _lastRaw;
}

/**
 * Latest result, running a cycle on demand if the pipeline has not produced one yet
 * (e.g. right after boot, or when background services are disabled in tests).
 */
async function ensureRiskResult(io = null, timeoutMs = 20000) {
  if (_lastRiskResult) return _lastRiskResult;
  if (!_firstRun) _firstRun = runDisasterPipeline(io).finally(() => { _firstRun = null; });
  await Promise.race([_firstRun, new Promise((r) => setTimeout(r, timeoutMs))]);
  return _lastRiskResult;
}

/**
 * Get current pipeline health & execution status.
 */
function getPipelineStatus() {
  return {
    status: _isRunning ? 'RUNNING' : (_lastRunTime ? 'HEALTHY' : 'READY'),
    isRunning: _isRunning,
    lastRunAt: _lastRunTime,
    lastDurationSec: _lastDuration,
    lastRiskScore: _lastRiskResult ? _lastRiskResult.score : null,
    lastRiskLevel: _lastRiskResult ? _lastRiskResult.level : null,
    lastError: _lastError,
    intervalMs: pipelineIntervalMs,
  };
}

/**
 * Start the pipeline — called once from server/index.js.
 * @param {Object} io - Socket.io server instance
 */
function startPipeline(io) {
  logger.info(`[Pipeline] Starting disaster intelligence pipeline (interval: ${pipelineIntervalMs / 60000}min)`);

  // Run immediately on startup (after a short delay for DB to be ready)
  setTimeout(() => { if (!_lastRiskResult && !_isRunning) runDisasterPipeline(io); }, 3000);

  // Then run on interval
  const interval = setInterval(() => runDisasterPipeline(io), pipelineIntervalMs);

  // Also start camera feed poller
  startCameraPoller(io);

  return interval;
}

module.exports = { startPipeline, runDisasterPipeline, getLastRiskResult, getLastRawInputs, ensureRiskResult, getPipelineStatus };
