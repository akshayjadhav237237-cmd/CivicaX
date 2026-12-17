/**
 * floodEngine.js — Adapter between raw satellite/terrain fetches and engine.js
 *
 *  raw fetch results ──► buildEngineInputs() ──► engine.computeBasinRisk()
 *                                             └► engine.computeOutlook()  (24 h timeline)
 *                                             └► street segments (OSM) with depth per segment
 *
 * The return value keeps the field names the API and dashboards have always
 * used (score, level, factors, recommendation, floodZoneRisks, sources …) and
 * adds the full engine output (zones, runoff, composite, outlook, confidence).
 */

const logger = require('../../config/logger');
const engine = require('./engine');

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

/**
 * Grade and merge the raw fetch results into engine inputs.
 * Precedence for rain rate: GPM IMERG (satellite observation) → Open-Meteo.
 * Precedence for soil: SMAP (satellite) → Open-Meteo model soil → none (AMC-II assumed).
 */
function buildEngineInputs({ rain = {}, gpm = {}, soil = {}, terrain = {} } = {}) {
  const gpmRate = isNum(gpm?.mmPerHour) ? gpm.mmPerHour : null;
  const meteoRate = isNum(rain?.currentMmHr) ? rain.currentMmHr : null;

  const rainInput = {
    currentMmHr: gpmRate ?? meteoRate,
    past6hMm: isNum(rain?.past6hMm) ? rain.past6hMm : undefined,
    past72hMm: isNum(rain?.past72hMm) ? rain.past72hMm : undefined,
    next6hMm: isNum(rain?.next6hMm) ? rain.next6hMm : undefined,
    forecast24hMm: isNum(rain?.forecast24hTotal) ? rain.forecast24hTotal : undefined,
    stormHours: isNum(rain?.stormHours) ? rain.stormHours : undefined,
    quality: gpmRate !== null ? 'observed' : meteoRate !== null ? 'model' : 'missing',
    forecastQuality: 'model',
    source: gpmRate !== null ? 'GPM_IMERG' : meteoRate !== null ? 'open_meteo' : 'unavailable',
  };

  let soilInput;
  if (soil?.source === 'SMAP' && isNum(soil.soilMoistureM3)) {
    soilInput = { moistureM3: soil.soilMoistureM3, quality: 'observed', source: 'SMAP' };
  } else if (isNum(rain?.modelSoilMoistureM3)) {
    soilInput = { moistureM3: rain.modelSoilMoistureM3, quality: 'model', source: 'open_meteo_soil_model' };
  } else {
    soilInput = { moistureM3: undefined, quality: 'missing', source: soil?.source || 'unavailable' };
  }

  const terrainInput = isNum(terrain?.valleySlope) && terrain.valleySlope > 0
    ? {
      slope: terrain.valleySlope,
      quality: terrain.source === 'hardcoded_fallback' ? 'fallback' : 'observed',
      source: terrain.source || 'unknown',
    }
    : { slope: undefined, quality: 'missing', source: 'unavailable' };

  return { rain: rainInput, soil: soilInput, terrain: terrainInput };
}

/** Legacy `factors` block (one entry per composite term) used by dashboards and FloodSnapshot. */
function toFactors(result) {
  const { inputs, composite } = result;
  const f = (key, label, value, unit, source, extra = {}) => ({
    label,
    value,
    unit,
    normalized: composite.normalized[key],
    weight: composite.weights[key],
    contribution: composite.contributions[key],
    source,
    ...extra,
  });
  return {
    rain: f('rain', 'Current Rainfall', inputs.currentMmHr, 'mm/hr', inputs.sources.rain, { quality: result.quality.rain }),
    forecast: f('forecast', '24h Precipitation Forecast', inputs.forecast24hMm, 'mm', 'open_meteo', { quality: result.quality.forecast }),
    soil: f('soil', 'Soil Saturation', inputs.soilMoistureM3, 'm³/m³', inputs.sources.soil, {
      saturationPct: inputs.saturationPct,
      quality: result.quality.soil,
    }),
    terrain: f('slope', 'Valley Slope', inputs.slope, 'm/m', inputs.sources.terrain, { quality: result.quality.terrain }),
  };
}

/** Distance (m) from a point to the nearest vertex of the river polyline. */
function distanceToRiverM(lat, lng, riverCoords) {
  if (!Array.isArray(riverCoords) || riverCoords.length === 0) return null;
  let best = Infinity;
  for (const [rlng, rlat] of riverCoords) {
    const d = engine.haversineM(lat, lng, rlat, rlng);
    if (d < best) best = d;
  }
  return best;
}

function flattenRiver(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'LineString') return geometry.coordinates;
  if (geometry.type === 'MultiLineString') return geometry.coordinates.flat();
  if (geometry.type === 'FeatureCollection') return geometry.features.flatMap((f) => flattenRiver(f.geometry));
  if (geometry.type === 'Feature') return flattenRiver(geometry.geometry);
  return [];
}

/** Street-level depth for each OSM segment near the river. */
function streetRisks(segments, result, riverGeometry) {
  const river = flattenRiver(riverGeometry);
  return segments
    .map((segment) => {
      const coords = segment.geometry?.coordinates || [];
      if (!coords.length) return null;
      const [lng, lat] = coords[Math.floor(coords.length / 2)] || coords[0];
      const { zone } = engine.nearestZone(result.zones, lat, lng);
      const dRiver = distanceToRiverM(lat, lng, river) ?? engine.haversineM(lat, lng, zone.lat, zone.lng);
      const depth = engine.streetDepth({ zone, distanceToRiverM: dRiver, elevationM: segment.properties?.elevationM });
      const { startLat, endLat } = segment.properties || {};
      const dLat = isNum(startLat) && isNum(endLat) ? endLat - startLat : 0;
      return {
        osmSegmentId: String(segment.properties?.osmId ?? `${lat},${lng}`),
        segmentName: segment.properties?.name || null,
        highway: segment.properties?.highway || null,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        geometry: segment.geometry,
        waterDepthM: depth,
        distanceToRiverM: Math.round(dRiver),
        zoneId: zone.id,
        flowDirection: Math.abs(dLat) < 0.001 ? 'lateral' : dLat < 0 ? 'downvalley' : 'upvalley',
        riskLevel: engine.depthToLevel(depth),
        riskScore: Math.round(result.score),
        lengthKm: segment.properties?.lengthKm ?? null,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.waterDepthM - a.waterDepthM);
}

/**
 * Compute basin flood risk from raw fetch results.
 * @param {Object} rain      fetchOpenMeteo()
 * @param {Object} gpm       fetchGPMImerg()
 * @param {Object} soil      fetchSMAPSoil()
 * @param {Object} terrain   fetchSRTMElevation()
 * @param {Object} waterways fetchMandakiniGeometry()
 * @param {Object} [opts]    { fetchStreets: async (riverGeometry) => GeoJSON Feature[] }
 */
async function computeFloodRisk(rain, gpm, soil, terrain, waterways, opts = {}) {
  const inputs = buildEngineInputs({ rain, gpm, soil, terrain });
  const result = engine.computeBasinRisk(inputs);

  const outlook = engine.computeOutlook({
    hourly: rain?.hourlySeries,
    nowIndex: rain?.nowIndex,
    soil: inputs.soil,
    terrain: inputs.terrain,
    past72hMm: rain?.past72hMm,
    hours: 24,
  });

  // Street-level spread only matters once water leaves the channel somewhere
  let floodZoneRisks = [];
  const anyOverbank = result.zones.some((z) => z.overbankM > 0);
  if (anyOverbank) {
    try {
      const fetchStreets = opts.fetchStreets || require('../terrain/osmWaterways').fetchStreetsNearRiver;
      const segments = await fetchStreets(waterways?.riverGeometry ?? null);
      floodZoneRisks = streetRisks(segments || [], result, waterways?.riverGeometry).filter((s) => s.waterDepthM > 0);
    } catch (err) {
      logger.warn(`[FloodEngine] Street segments unavailable: ${err.message}`);
    }
  }

  logger.info(
    `[FloodEngine] v${result.engineVersion} score ${result.score} → ${result.level.toUpperCase()} ` +
    `(composite ${result.compositeScore}, hydraulic ${result.hydraulicScore}, driver ${result.driver}) ` +
    `| storm ${result.runoff.stormDepthMm} mm, CN ${result.runoff.curveNumber}, runoff ${result.runoff.runoffMm} mm ` +
    `| confidence ${result.confidence} | streets ${floodZoneRisks.length}`
  );

  return {
    ...result,
    factors: toFactors(result),
    floodZoneRisks,
    outlook,
    sources: {
      rain: result.inputs.sources.rain,
      gpm: gpm?.source ?? 'unavailable',
      soil: result.inputs.sources.soil,
      terrain: result.inputs.sources.terrain,
    },
    weather: {
      temperature: rain?.temperature ?? null,
      windSpeedKmh: rain?.windSpeedKmh ?? null,
      humidity: rain?.humidity ?? null,
    },
  };
}

module.exports = {
  computeFloodRisk,
  buildEngineInputs,
  toFactors,
  streetRisks,
  scoreToLevel: (s) => engine.tierForScore(s),
};
