/**
 * hydrology-validation.test.js — CivicaX Hydrology Engine v2
 *
 * 1. Physics primitives against published reference values (NRCS NEH-630, Chow 1988, Kirpich 1940, Manning).
 * 2. Behaviour: the engine must never invent a storm, must escalate with rain,
 *    and must reach RED for cloudburst / 2013-class events.
 * 3. Data handling: Open-Meteo parsing, input grading, zone projection.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const engine = require('../modules/hydrology/engine');
const { buildEngineInputs, computeFloodRisk } = require('../modules/hydrology/floodEngine');
const { buildZonePrediction, resolveZone } = require('../modules/hydrology/floodOrchestrator');
const { parseOpenMeteo } = require('../modules/satellite/openMeteo');

const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg || ''} expected ≈${expected} ±${tol}, got ${actual}`);

const scenario = (rain, moistureM3 = 0.3, slope = 0.08) => ({
  rain: { quality: 'observed', ...rain },
  soil: { moistureM3, quality: 'observed' },
  terrain: { slope, quality: 'observed' },
});

describe('1. Physics primitives', () => {
  it('SCS-CN runoff reproduces the NEH-630 worked example (CN 75, P = 50 mm → 9.29 mm)', () => {
    const r = engine.scsRunoff(50, 75);
    near(r.retentionMm, 84.67, 0.01, 'S');
    near(r.initialAbstractionMm, 16.93, 0.01, 'Ia');
    near(r.runoffMm, 9.29, 0.02, 'Q');
  });

  it('produces no runoff while rain is below the initial abstraction', () => {
    assert.equal(engine.scsRunoff(12, 75).runoffMm, 0);
    assert.equal(engine.scsRunoff(0, 98).runoffMm, 0);
  });

  it('converts AMC-II curve numbers with the Chow (1988) dry/wet equations', () => {
    near(engine.cnDry(75), 55.8, 0.1, 'CN-I(75)');
    near(engine.cnWet(75), 87.3, 0.1, 'CN-III(75)');
    assert.equal(engine.curveNumberForWetness(75, 0.5), 75);
    near(engine.curveNumberForWetness(75, 0), engine.cnDry(75), 1e-9);
    near(engine.curveNumberForWetness(75, 1), engine.cnWet(75), 1e-9);
  });

  it('Sharpley–Williams slope adjustment leaves 5 % slopes ~unchanged and raises CN on steep ground', () => {
    near(engine.slopeAdjustedCN(74, 0.05), 74, 0.2);
    assert.ok(engine.slopeAdjustedCN(74, 0.3) > engine.slopeAdjustedCN(74, 0.08));
  });

  it('Kirpich time of concentration matches the closed form', () => {
    // L = 6 km, S = 0.10 → 0.0195·6000^0.77·0.1^-0.385 ≈ 38.4 min
    near(engine.kirpichTcHours(6000, 0.1) * 60, 38.4, 0.2);
  });

  it('SCS triangular peak: qp = 0.208·A·Q/Tp', () => {
    const { peakM3s, timeToPeakH } = engine.scsPeakDischarge({ areaKm2: 100, runoffMm: 10, durationH: 2, tcH: 1 });
    near(timeToPeakH, 1.6, 1e-9);
    near(peakM3s, (0.208 * 100 * 10) / 1.6, 1e-9);
  });

  it("Manning's equation V = (1/n)·R^(2/3)·S^(1/2) for a rectangular channel", () => {
    const sec = { widthM: 15, bankfullDepthM: 2.5, slope: 0.08, n: 0.045, floodplainWidthFactor: 4 };
    const { V, R, Q } = engine.manningDischarge(2.5, sec);
    near(R, 1.875, 1e-9, 'R');
    near(V, 9.557, 0.01, 'V');
    near(Q, 37.5 * V, 1e-6, 'Q');
  });

  it('stage solver inverts Manning (round trip) including overbank flow', () => {
    const sec = { widthM: 20, bankfullDepthM: 3, slope: 0.05, n: 0.07, floodplainWidthFactor: 4 };
    for (const h of [0.5, 2.9, 4.2]) {
      const { Q } = engine.manningDischarge(h, sec);
      near(engine.solveStage(Q, sec).stageM, h, 1e-4, `h=${h}`);
    }
  });

  it('README composite index uses weights 0.35 / 0.30 / 0.25 / 0.10 and saturates at 1', () => {
    const c = engine.compositeIndex({ currentMmHr: 25, forecast24hMm: 75, saturation: 0.5, slope: 0.075 });
    near(c.R, 0.35 * 0.5 + 0.3 * 0.5 + 0.25 * 0.5 + 0.1 * 0.5, 1e-9);
    near(engine.compositeIndex({ currentMmHr: 500, forecast24hMm: 900, saturation: 1, slope: 1 }).R, 1, 1e-9);
  });

  it('alert tiers follow the README bands (40 / 60 / 80)', () => {
    assert.equal(engine.tierForScore(39.9), 'green');
    assert.equal(engine.tierForScore(40), 'yellow');
    assert.equal(engine.tierForScore(60), 'orange');
    assert.equal(engine.tierForScore(80), 'red');
    assert.equal(engine.hydraulicScore(1), 80, 'bankfull overflow lands exactly on RED');
  });
});

describe('2. Engine behaviour', () => {
  it('a dry day is GREEN — zero rain is data, not a reason to assume a storm', () => {
    const r = engine.computeBasinRisk(scenario({ currentMmHr: 0, past6hMm: 0, next6hMm: 0, forecast24hMm: 0, past72hMm: 0 }, 0.18));
    assert.equal(r.level, 'green');
    assert.equal(r.overflowDetected, false);
    assert.equal(r.runoff.runoffMm, 0);
    assert.equal(r.populationAtRisk, 0);
    assert.equal(r.resourcesNeeded, null);
  });

  it('missing data never escalates: no inputs → GREEN with zero confidence and a warning', () => {
    const r = engine.computeBasinRisk({});
    assert.equal(r.level, 'green');
    assert.equal(r.confidence, 0);
    assert.equal(r.status, 'insufficient_data');
    assert.ok(r.warnings.length > 0);
  });

  it('a normal monsoon day (≈45 mm / 12 h) is at most a WATCH', () => {
    const r = engine.computeBasinRisk(scenario({ currentMmHr: 6, past6hMm: 25, next6hMm: 20, forecast24hMm: 60, past72hMm: 60, stormHours: 10 }, 0.34));
    assert.ok(['green', 'yellow'].includes(r.level), `got ${r.level} (${r.score})`);
    assert.equal(r.overflowDetected, false);
  });

  it('risk is monotonic in rainfall', () => {
    let prev = -1;
    for (const mm of [0, 10, 20, 40, 60, 90, 130]) {
      const r = engine.computeBasinRisk(scenario({ currentMmHr: mm / 6, past6hMm: mm / 2, next6hMm: mm / 2, forecast24hMm: mm * 1.5, past72hMm: 40 }, 0.32));
      assert.ok(r.score >= prev, `score fell from ${prev} to ${r.score} at ${mm} mm`);
      prev = r.score;
    }
  });

  it('wetter antecedent soil yields more runoff for the same storm', () => {
    const dry = engine.computeBasinRisk(scenario({ currentMmHr: 10, past6hMm: 40, next6hMm: 30, forecast24hMm: 80, past72hMm: 5 }, 0.12));
    const wet = engine.computeBasinRisk(scenario({ currentMmHr: 10, past6hMm: 40, next6hMm: 30, forecast24hMm: 80, past72hMm: 5 }, 0.42));
    assert.ok(wet.runoff.curveNumber > dry.runoff.curveNumber);
    assert.ok(wet.runoff.runoffMm > dry.runoff.runoffMm);
  });

  it('a cloudburst (90 mm/hr) is RED with water on the ground in riverside zones', () => {
    const r = engine.computeBasinRisk(scenario({ currentMmHr: 90, past6hMm: 100, next6hMm: 20, forecast24hMm: 60, past72hMm: 40, stormHours: 2 }, 0.33));
    assert.equal(r.level, 'red');
    assert.ok(r.overflowDetected);
    assert.ok(r.zones.some((z) => z.depthAtZoneM > 0.5));
    assert.ok(r.resourcesNeeded && r.resourcesNeeded.evacuationBuses > 0);
  });

  it('reproduces the June 2013 Kedarnath event as RED with severe overflow', () => {
    const r = engine.computeBasinRisk(scenario({ currentMmHr: 30, past6hMm: 150, next6hMm: 120, forecast24hMm: 300, past72hMm: 200, stormHours: 12 }, 0.43));
    assert.equal(r.level, 'red');
    assert.equal(r.runoff.amc, 'III');
    const ked = r.zones.find((z) => z.code === 'A');
    assert.ok(ked.loadRatio > 2.5, `Kedarnath load ratio ${ked.loadRatio}`);
  });

  it('surge arrival times increase downstream', () => {
    const r = engine.computeBasinRisk(scenario({ currentMmHr: 40, past6hMm: 80, next6hMm: 40, forecast24hMm: 120, past72hMm: 60 }, 0.38));
    const etas = r.zones.map((z) => z.waveEtaMin);
    for (let i = 1; i < etas.length; i++) assert.ok(etas[i] >= etas[i - 1], `ETA not monotonic: ${etas}`);
    assert.ok(etas[etas.length - 1] > 10, 'Sonprayag should get a usable warning window');
  });

  it('outlook slides the storm window over the hourly forecast', () => {
    const hourly = Array.from({ length: 48 }, (_, i) => ({ time: new Date(Date.UTC(2026, 6, 1, i)).toISOString(), precipMm: i >= 30 && i < 36 ? 25 : 0 }));
    const out = engine.computeOutlook({ hourly, nowIndex: 24, soil: { moistureM3: 0.35 }, terrain: { slope: 0.08 }, hours: 18 });
    assert.equal(out.length, 19);
    assert.equal(out[0].level === 'green' || out[0].level === 'yellow', true);
    assert.ok(Math.max(...out.map((o) => o.score)) > out[0].score, 'risk should peak when the forecast storm arrives');
  });

  it('street depth uses the DEM when available, distance decay otherwise', () => {
    const r = engine.computeBasinRisk(scenario({ currentMmHr: 90, past6hMm: 100, next6hMm: 20, forecast24hMm: 60, stormHours: 2 }, 0.38));
    const zone = r.zones[0];
    assert.equal(engine.streetDepth({ zone, elevationM: zone.bedElevationM + zone.stageM + 1 }), 0, 'street above water surface stays dry');
    const nearRiver = engine.streetDepth({ zone, distanceToRiverM: 10 });
    const farRiver = engine.streetDepth({ zone, distanceToRiverM: 600 });
    assert.ok(nearRiver > farRiver);
    assert.equal(engine.streetDepth({ zone, distanceToRiverM: 5000 }), 0);
  });
});

describe('3. Data handling', () => {
  const t0 = Date.UTC(2026, 6, 10, 0);
  const hours = 6 * 24;
  const fixture = {
    current: { precipitation: 0.5, temperature_2m: 11, wind_speed_10m: 9, relative_humidity_2m: 96 },
    hourly: {
      time: Array.from({ length: hours }, (_, i) => (t0 + i * 3600e3) / 1000),
      precipitation: Array.from({ length: hours }, (_, i) => (i % 2 === 0 ? 2 : 0)),
      soil_moisture_9_to_27cm: Array.from({ length: hours }, () => 0.31),
    },
  };

  it('indexes Open-Meteo hourly data from the current UTC hour, not midnight', () => {
    const now = t0 + 72 * 3600e3 + 20 * 60e3; // 72 h 20 min after the first sample
    const p = parseOpenMeteo(fixture, now);
    assert.equal(p.nowIndex, 72);
    assert.equal(p.past6hMm, 6); // hours 67..72 → three wet hours of 2 mm
    assert.equal(p.next6hMm, 6); // hours 73..78
    assert.equal(p.forecast24hTotal, 24);
    assert.equal(p.past72hMm, 72);
    assert.equal(p.modelSoilMoistureM3, 0.31);
    assert.equal(p.currentMmHr, 2);
  });

  it('treats 0 mm/hr as an observation and an outage as missing', () => {
    const zero = buildEngineInputs({ rain: { currentMmHr: 0, forecast24hTotal: 0 } });
    assert.equal(zero.rain.currentMmHr, 0);
    assert.equal(zero.rain.quality, 'model');
    const outage = buildEngineInputs({ rain: { currentMmHr: null, forecast24hTotal: null, error: 'timeout' } });
    assert.equal(outage.rain.currentMmHr, null);
    assert.equal(outage.rain.quality, 'missing');
  });

  it('prefers SMAP soil, then the Open-Meteo soil model, and ignores the hard-coded fallback', () => {
    assert.equal(buildEngineInputs({ soil: { source: 'SMAP', soilMoistureM3: 0.4 } }).soil.quality, 'observed');
    const model = buildEngineInputs({ rain: { modelSoilMoistureM3: 0.28 }, soil: { source: 'default_fallback', soilMoistureM3: 0.35 } });
    assert.equal(model.soil.moistureM3, 0.28);
    assert.equal(model.soil.quality, 'model');
    assert.equal(buildEngineInputs({ soil: { source: 'default_fallback', soilMoistureM3: 0.35 } }).soil.quality, 'missing');
  });

  it('computeFloodRisk keeps the legacy fields and attaches street depths on overflow', async () => {
    const rain = { source: 'open_meteo', currentMmHr: 90, past6hMm: 100, next6hMm: 20, forecast24hTotal: 60, past72hMm: 40, stormHours: 2, modelSoilMoistureM3: 0.35 };
    const street = {
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [[79.0680, 30.7360], [79.0682, 30.7361]] },
      properties: { osmId: 1, name: 'Ghat Road', highway: 'residential', lengthKm: 0.05, startLat: 30.7360, endLat: 30.7361 },
    };
    const res = await computeFloodRisk(rain, {}, {}, { source: 'open_elevation', valleySlope: 0.08 },
      { riverGeometry: { type: 'LineString', coordinates: [[79.0684, 30.7362]] } },
      { fetchStreets: async () => [street] });
    assert.equal(res.level, 'red');
    for (const k of ['rain', 'forecast', 'soil', 'terrain']) assert.ok(res.factors[k], `factor ${k}`);
    assert.equal(res.floodZoneRisks.length, 1);
    assert.ok(res.floodZoneRisks[0].waterDepthM > 0);
  });

  it('maps legacy zone ids onto engine micro-zones', () => {
    const r = engine.computeBasinRisk(scenario({ currentMmHr: 5, forecast24hMm: 20 }));
    assert.equal(resolveZone(r, { zoneId: 'zone-rambara-002' }).code, 'C');
    assert.equal(resolveZone(r, { zoneId: 'zone-gaurikund-bus-008' }).code, 'D');
    assert.equal(resolveZone(r, { lat: 30.634, lng: 79.0 }).code, 'E');
    const p = buildZonePrediction(r, resolveZone(r, { zoneId: 'zone-kedarnath-001' }), { zoneId: 'zone-kedarnath-001' });
    assert.equal(p.zoneId, 'zone-kedarnath-001');
    assert.ok(p.riverStatus && typeof p.riverStatus.overflowRatio === 'number');
  });
});

describe('4. Browser engine parity', () => {
  it('client/src/lib/hydro/engine.js produces identical results to the server engine', async () => {
    const path = require('node:path');
    const { pathToFileURL } = require('node:url');
    const file = path.resolve(__dirname, '../../client/src/lib/hydro/engine.js');
    if (!require('node:fs').existsSync(file)) return; // server deployed without the client tree
    const client = await import(pathToFileURL(file).href);
    const cases = [
      {},
      scenario({ currentMmHr: 0, past6hMm: 0, next6hMm: 0, forecast24hMm: 0, past72hMm: 0 }, 0.18),
      scenario({ currentMmHr: 6, past6hMm: 25, next6hMm: 20, forecast24hMm: 60, past72hMm: 60, stormHours: 10 }, 0.34),
      scenario({ currentMmHr: 90, past6hMm: 100, next6hMm: 20, forecast24hMm: 60, past72hMm: 40, stormHours: 2 }, 0.33),
    ];
    for (const c of cases) {
      const at = '2026-07-01T00:00:00.000Z';
      assert.deepEqual(client.computeBasinRisk({ ...c, at }), engine.computeBasinRisk({ ...c, at }), 'engines drifted — run `npm run sync:engine` in client/');
    }
  });
});
