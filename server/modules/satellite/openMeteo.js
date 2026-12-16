/**
 * openMeteo.js — Open-Meteo precipitation + soil-moisture fetcher (no API key)
 *
 * Returns observed rain for the last 72 h, forecast rain for the next 48 h and
 * model soil moisture, all indexed against the *current* UTC hour.
 *
 * API docs: https://open-meteo.com/en/docs
 */

const logger = require('../../config/logger');
const { center } = require('../../shared/kedarnath.config');

const OPEN_METEO_BASE = 'https://api.open-meteo.com/v1/forecast';
const TIMEOUT_MS = 12000;

const sumRange = (arr, from, to) => {
  let s = 0;
  for (let i = Math.max(0, from); i < Math.min(arr.length, to); i++) s += arr[i] || 0;
  return s;
};
const r2 = (x) => Math.round(x * 100) / 100;

/**
 * Pure parser — turns an Open-Meteo response (timeformat=unixtime, timezone=UTC)
 * into the windows the hydrology engine needs.
 *
 * Open-Meteo hourly precipitation at time T is the total of the hour ending at T,
 * so the "current hour" is the last timestamp ≤ now.
 */
function parseOpenMeteo(data, now = Date.now()) {
  const times = (data?.hourly?.time || []).map((t) => (typeof t === 'number' ? t * 1000 : Date.parse(t)));
  const precip = (data?.hourly?.precipitation || []).map((v) => (typeof v === 'number' ? v : 0));
  const soilArr = data?.hourly?.soil_moisture_9_to_27cm || data?.hourly?.soil_moisture_3_to_9cm || [];

  if (!times.length || !precip.length) throw new Error('Open-Meteo response has no hourly precipitation');

  let idx = 0;
  for (let i = 0; i < times.length; i++) {
    if (times[i] <= now) idx = i;
    else break;
  }

  const hourlySeries = times.map((t, i) => ({ time: new Date(t).toISOString(), precipMm: r2(precip[i] || 0) }));

  const currentFromHourly = precip[idx] || 0;
  const currentFromNow = typeof data?.current?.precipitation === 'number' ? data.current.precipitation : null;
  // `current.precipitation` covers the last 15 minutes; scale to an hourly rate and take the larger signal
  const currentMmHr = currentFromNow === null ? currentFromHourly : Math.max(currentFromHourly, currentFromNow * 4);

  let wetHours = 0;
  for (let i = idx - 5; i <= idx + 6; i++) if (i >= 0 && i < precip.length && precip[i] >= 1) wetHours++;

  const soilNow = typeof soilArr[idx] === 'number' ? soilArr[idx] : null;

  return {
    nowIndex: idx,
    currentMmHr: r2(currentMmHr),
    past6hMm: r2(sumRange(precip, idx - 5, idx + 1)),
    past24hMm: r2(sumRange(precip, idx - 23, idx + 1)),
    past72hMm: r2(sumRange(precip, idx - 71, idx + 1)),
    next6hMm: r2(sumRange(precip, idx + 1, idx + 7)),
    forecast24hTotal: r2(sumRange(precip, idx + 1, idx + 25)),
    forecast48hTotal: r2(sumRange(precip, idx + 1, idx + 49)),
    stormHours: wetHours,
    modelSoilMoistureM3: soilNow,
    hourlySeries,
    temperature: data?.current?.temperature_2m ?? null,
    windSpeedKmh: data?.current?.wind_speed_10m ?? null,
    humidity: data?.current?.relative_humidity_2m ?? null,
  };
}

/**
 * Fetch precipitation data for the Kedarnath basin centre point.
 * Never throws: on failure returns nulls and an `error`, so the engine can mark
 * rainfall as *missing* instead of mistaking an outage for a dry day.
 */
async function fetchOpenMeteo({ lat = center.lat, lng = center.lng } = {}) {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    current: 'temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation',
    hourly: 'precipitation,soil_moisture_9_to_27cm',
    past_days: '3',
    forecast_days: '3',
    timezone: 'UTC',
    timeformat: 'unixtime',
  });
  const url = `${OPEN_METEO_BASE}?${params.toString()}`;

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'User-Agent': 'CivicaX-DisasterPipeline/2.0' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    const parsed = parseOpenMeteo(await res.json());

    logger.info(
      `[OpenMeteo] ✅ now ${parsed.currentMmHr} mm/hr | past6h ${parsed.past6hMm} | next6h ${parsed.next6hMm} | 24h fcst ${parsed.forecast24hTotal} | soil ${parsed.modelSoilMoistureM3 ?? 'n/a'}`
    );
    return { source: 'open_meteo', ...parsed, fetchedAt: new Date().toISOString(), error: null };
  } catch (err) {
    logger.error(`[OpenMeteo] ❌ Fetch failed: ${err.message}`);
    return {
      source: 'open_meteo',
      currentMmHr: null,
      past6hMm: null,
      past24hMm: null,
      past72hMm: null,
      next6hMm: null,
      forecast24hTotal: null,
      forecast48hTotal: null,
      stormHours: null,
      modelSoilMoistureM3: null,
      hourlySeries: [],
      nowIndex: null,
      temperature: null,
      windSpeedKmh: null,
      humidity: null,
      fetchedAt: new Date().toISOString(),
      error: err.message,
    };
  }
}

module.exports = { fetchOpenMeteo, parseOpenMeteo };
