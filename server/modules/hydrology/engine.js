/**
 * engine.js — CivicaX Hydrology Engine v2 (pure, deterministic, no I/O)
 *
 * One engine drives every flood number in the product: the 10-minute satellite
 * pipeline, per-zone predictions, the government briefing, and the what-if
 * simulator. Nothing here fetches data or touches the database, so the same
 * inputs always give the same answer and every step is unit-testable.
 *
 * Model chain
 * ───────────
 *  1. Inputs + data-quality grading (observed / model / fallback / missing).
 *     A reading of 0 mm/hr is a real reading, never "missing".
 *  2. Antecedent moisture: soil saturation and 3-day rain → wetness w ∈ [0,1]
 *     → AMC-adjusted Curve Number (Chow 1988 CN-I / CN-III conversions),
 *     slope-adjusted with Sharpley & Williams (1990).
 *  3. Storm depth P = observed rain (past 6 h) + forecast rain (next 6 h).
 *     SCS-CN runoff: Q = (P − Ia)² / (P − Ia + S), Ia = 0.2 S.
 *  4. Per micro-zone: Kirpich time of concentration, SCS triangular unit
 *     hydrograph peak qp = 0.208 · A · Q / Tp, plus monsoon baseflow.
 *  5. Manning bankfull capacity and stage (compound channel, solved by bisection);
 *     flood depth at the zone = stage − zone height above the river bed.
 *  6. Scores: README composite index R and a hydraulic loading score
 *     H = 80 × (peak / capacity) — so overflow (ratio 1.0) lands exactly on RED.
 *     Final score = max(R, H): either a strong meteorological signal or a
 *     physical overflow is enough to escalate.
 *  7. Tiers 40/60/80, population exposure, NDMA resource sizing, confidence.
 */

const defaults = require('./basin.config');

const LEVELS = ['green', 'yellow', 'orange', 'red'];

// ── Small numeric helpers ──────────────────────────────────────────────────────

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const round = (x, dp = 2) => {
  if (!Number.isFinite(x)) return x;
  const f = 10 ** dp;
  return Math.round(x * f) / f;
};
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const levelRank = (l) => Math.max(0, LEVELS.indexOf(l));
const maxLevel = (a, b) => (levelRank(a) >= levelRank(b) ? a : b);

function tierForScore(score, tiers = defaults.tiers) {
  if (score >= tiers.red) return 'red';
  if (score >= tiers.orange) return 'orange';
  if (score >= tiers.yellow) return 'yellow';
  return 'green';
}

// ── 1. Curve number & runoff ───────────────────────────────────────────────────

/** AMC-I (dry) CN from AMC-II CN — Chow, Maidment & Mays (1988), eq. 5.5.4 */
function cnDry(cn2) {
  return (4.2 * cn2) / (10 - 0.058 * cn2);
}

/** AMC-III (wet) CN from AMC-II CN — Chow, Maidment & Mays (1988), eq. 5.5.5 */
function cnWet(cn2) {
  return (23 * cn2) / (10 + 0.13 * cn2);
}

/**
 * Slope-adjusted AMC-II curve number — Sharpley & Williams (1990), EPIC model.
 * Tabulated CNs assume ~5 % slope; steeper ground sheds more water.
 */
function slopeAdjustedCN(cn2, slope) {
  const s = clamp(isNum(slope) ? slope : 0.05, 0, 1);
  return clamp(((cnWet(cn2) - cn2) / 3) * (1 - 2 * Math.exp(-13.86 * s)) + cn2, 30, 98);
}

/**
 * Antecedent wetness w ∈ [0, 1] from soil saturation and recent rain.
 * Takes the wetter of the two signals: either a saturated soil column or a
 * wet previous few days is enough to make the catchment respond quickly.
 */
function antecedentWetness({ saturation, antecedentRainMm }, soilCfg = defaults.soil) {
  const [sLo, sHi] = soilCfg.saturationBand;
  const [pLo, pHi] = soilCfg.antecedentRainBandMm;
  const wSat = isNum(saturation) ? clamp((saturation - sLo) / (sHi - sLo), 0, 1) : 0.5;
  const wRain = isNum(antecedentRainMm) ? clamp((antecedentRainMm - pLo) / (pHi - pLo), 0, 1) : 0;
  return Math.max(wSat, wRain);
}

/** Continuous AMC: w=0 → CN-I, w=0.5 → CN-II, w=1 → CN-III */
function curveNumberForWetness(cn2, w) {
  const lo = cnDry(cn2);
  const hi = cnWet(cn2);
  const cn = w <= 0.5 ? lo + (cn2 - lo) * (w / 0.5) : cn2 + (hi - cn2) * ((w - 0.5) / 0.5);
  return clamp(cn, 30, 98);
}

function amcClass(w) {
  if (w < 1 / 3) return 'I';
  if (w < 2 / 3) return 'II';
  return 'III';
}

/**
 * SCS Curve Number runoff (NRCS NEH-630 Ch.10).
 * @returns {{ runoffMm, retentionMm, initialAbstractionMm }}
 */
function scsRunoff(rainMm, cn, lambda = 0.2) {
  const P = Math.max(0, rainMm || 0);
  const S = 25400 / cn - 254;
  const Ia = lambda * S;
  const Q = P > Ia ? (P - Ia) ** 2 / (P - Ia + S) : 0;
  return { runoffMm: Q, retentionMm: S, initialAbstractionMm: Ia };
}

// ── 2. Catchment response ──────────────────────────────────────────────────────

/** Kirpich (1940) time of concentration in hours. L in metres, S in m/m. */
function kirpichTcHours(lengthM, slope) {
  const L = Math.max(100, lengthM);
  const S = Math.max(0.001, slope);
  return (0.0195 * L ** 0.77 * S ** -0.385) / 60;
}

/**
 * SCS triangular unit-hydrograph peak (NEH-630 Ch.16):
 *   qp [m³/s] = 0.208 · A [km²] · Q [mm] / Tp [h],   Tp = D/2 + 0.6·Tc
 */
function scsPeakDischarge({ areaKm2, runoffMm, durationH, tcH }) {
  const Tp = Math.max(0.25, durationH / 2 + 0.6 * tcH);
  return { peakM3s: (0.208 * areaKm2 * runoffMm) / Tp, timeToPeakH: Tp };
}

// ── 3. Channel hydraulics ─────────────────────────────────────────────────────

/**
 * Compound rectangular section: main channel (width W, bank height hb) plus a
 * floodplain of width W·k above bankfull. Returns geometry for flow depth h.
 */
function sectionGeometry(h, W, hb, k) {
  if (h <= hb) {
    const A = W * h;
    const P = W + 2 * h;
    return { area: A, perimeter: P, topWidth: W };
  }
  const over = h - hb;
  const Wfp = W * k;
  const A = W * hb + Wfp * over;
  const P = W + 2 * hb + (Wfp - W) + 2 * over;
  return { area: A, perimeter: P, topWidth: Wfp };
}

/** Manning discharge (m³/s) for depth h. */
function manningDischarge(h, { widthM, bankfullDepthM, slope, n, floodplainWidthFactor }) {
  if (h <= 0) return { Q: 0, V: 0, R: 0, A: 0 };
  const g = sectionGeometry(h, widthM, bankfullDepthM, floodplainWidthFactor);
  const R = g.area / g.perimeter;
  const V = (1 / n) * R ** (2 / 3) * Math.sqrt(Math.max(1e-5, slope));
  return { Q: V * g.area, V, R, A: g.area };
}

/** Invert Manning for stage: find h such that Q(h) = target (bisection, monotone). */
function solveStage(targetQ, section) {
  if (!(targetQ > 0)) return { stageM: 0, velocityMs: 0 };
  let lo = 0;
  let hi = Math.max(1, section.bankfullDepthM);
  while (manningDischarge(hi, section).Q < targetQ && hi < 200) hi *= 2;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (manningDischarge(mid, section).Q < targetQ) lo = mid;
    else hi = mid;
  }
  const h = (lo + hi) / 2;
  return { stageM: h, velocityMs: manningDischarge(h, section).V };
}

// ── 4. Scores ─────────────────────────────────────────────────────────────────

/** README composite index R ∈ [0,1] with per-factor breakdown. */
function compositeIndex({ currentMmHr, forecast24hMm, saturation, slope }, cfg = defaults.composite) {
  const { weights: w, maxima: m } = cfg;
  const n = {
    rain: clamp((currentMmHr || 0) / m.rainMmHr, 0, 1),
    forecast: clamp((forecast24hMm || 0) / m.forecast24hMm, 0, 1),
    soil: clamp(isNum(saturation) ? saturation : 0, 0, 1),
    slope: clamp((slope || 0) / m.slope, 0, 1),
  };
  const contributions = {
    rain: w.rain * n.rain,
    forecast: w.forecast * n.forecast,
    soil: w.soil * n.soil,
    slope: w.slope * n.slope,
  };
  const R = contributions.rain + contributions.forecast + contributions.soil + contributions.slope;
  return { R, normalized: n, contributions, weights: w };
}

/** Hydraulic loading score: ratio 0.5 → 40 (yellow), 0.75 → 60 (orange), 1.0 → 80 (red). */
function hydraulicScore(loadRatio) {
  return clamp(80 * (loadRatio || 0), 0, 100);
}

// ── 5. Data quality ───────────────────────────────────────────────────────────

const QUALITY_WEIGHT = { observed: 1, model: 0.8, fallback: 0.4, missing: 0 };

function confidenceFrom(quality, weights = defaults.composite.weights) {
  const parts = {
    rain: QUALITY_WEIGHT[quality.rain] ?? 0,
    forecast: QUALITY_WEIGHT[quality.forecast] ?? 0,
    soil: QUALITY_WEIGHT[quality.soil] ?? 0,
    slope: QUALITY_WEIGHT[quality.terrain] ?? 0,
  };
  const c = parts.rain * weights.rain + parts.forecast * weights.forecast + parts.soil * weights.soil + parts.slope * weights.slope;
  return clamp(c, 0, 1);
}

// ── 6. Resources (NDMA planning ratios, same as services/resourceCalculator) ───

function resourcesFor(populationAtRisk, level) {
  if (levelRank(level) < levelRank('orange') || populationAtRisk <= 0) return null;
  const mult = level === 'red' ? 1.5 : 1.0;
  const pop = Math.ceil(populationAtRisk * mult);
  return {
    rescueBoats: Math.ceil(pop / 15 / 10), // swift-water teams: 1 boat per ~150 people in river corridors
    ambulances: Math.ceil(pop * 0.05 / 10),
    reliefKits: pop * 3,
    evacuationBuses: Math.ceil(pop / 50),
    medicalPersonnel: Math.ceil(pop * 0.02),
  };
}

const EXPOSURE = { green: 0, yellow: 0.1, orange: 0.5, red: 1 };

// ── 7. Recommendation text ─────────────────────────────────────────────────────

function recommendationFor(level, { currentMmHr, saturationPct, worstZone, stormDepthMm }) {
  const rain = `${round(currentMmHr, 1)} mm/hr`;
  const where = worstZone ? `${worstZone.name} (Zone ${worstZone.code})` : 'riverside settlements';
  switch (level) {
    case 'red':
      return `CRITICAL: Mandakini overflow expected at ${where}. Rain ${rain}, ${round(stormDepthMm, 0)} mm storm window, soil ${saturationPct}% saturated. Evacuate riverbank zones to high ground now; close the Kedarnath–Gaurikund trek route.`;
    case 'orange':
      return `HIGH RISK: river loading is approaching bankfull at ${where}. Rain ${rain}. Stage evacuation transport, pre-position rescue teams at Gaurikund and Sonprayag, keep pilgrims off the riverbank.`;
    case 'yellow':
      return `WATCH: elevated flood potential in the Mandakini valley. Rain ${rain}. Mobilise field observers and check gauge readings every 30 minutes.`;
    default:
      return `NORMAL: flood risk is low. Rain ${rain}, river well inside its banks. Continue routine monitoring.`;
  }
}

// ── 8. Main entry ──────────────────────────────────────────────────────────────

/**
 * @param {Object} inputs
 * @param {Object} inputs.rain   { currentMmHr, past6hMm, past72hMm, next6hMm, forecast24hMm, stormHours?, quality, forecastQuality, source }
 * @param {Object} inputs.soil   { moistureM3, quality, source }
 * @param {Object} inputs.terrain{ slope, quality, source }
 * @param {string} [inputs.at]   ISO timestamp the result is valid for
 * @param {Object} [cfg]         override of basin.config (for other basins / tests)
 */
function computeBasinRisk(inputs = {}, cfg = defaults) {
  const rain = inputs.rain || {};
  const soil = inputs.soil || {};
  const terrain = inputs.terrain || {};
  const warnings = [];

  // ── Inputs — zeros are real data; only null/undefined counts as missing ────
  const quality = {
    rain: isNum(rain.currentMmHr) ? rain.quality || 'observed' : 'missing',
    forecast: isNum(rain.forecast24hMm) ? rain.forecastQuality || 'model' : 'missing',
    soil: isNum(soil.moistureM3) ? soil.quality || 'observed' : 'missing',
    terrain: isNum(terrain.slope) ? terrain.quality || 'observed' : 'missing',
  };

  const currentMmHr = Math.max(0, isNum(rain.currentMmHr) ? rain.currentMmHr : 0);
  const forecast24hMm = Math.max(0, isNum(rain.forecast24hMm) ? rain.forecast24hMm : 0);
  const past6hMm = Math.max(0, isNum(rain.past6hMm) ? rain.past6hMm : currentMmHr * cfg.storm.pastHours * 0.5);
  const next6hMm = Math.max(0, isNum(rain.next6hMm) ? rain.next6hMm : forecast24hMm / 4);
  const past72hMm = isNum(rain.past72hMm) ? Math.max(0, rain.past72hMm) : null;

  // Without a soil reading assume AMC-II (mid wetness) rather than inventing saturation
  const porosity = cfg.soil.porosityM3;
  const saturation = isNum(soil.moistureM3) ? clamp(soil.moistureM3 / porosity, 0, 1) : null;
  const slope = isNum(terrain.slope) && terrain.slope > 0 ? terrain.slope : 0.08;

  if (quality.rain === 'missing') warnings.push('No rainfall observation available — risk is based on forecast and soil only.');
  if (quality.forecast === 'missing') warnings.push('No precipitation forecast available.');
  if (quality.soil === 'missing' || quality.soil === 'fallback') warnings.push('Soil moisture not observed — assuming average (AMC-II) wetness.');
  if (quality.terrain === 'missing') warnings.push('Terrain slope not measured — using the surveyed Mandakini valley gradient (8 %).');

  // ── Antecedent moisture & curve number ──────────────────────────────────────
  const wetness = antecedentWetness({ saturation: quality.soil === 'fallback' ? null : saturation, antecedentRainMm: past72hMm }, cfg.soil);
  const cn2Slope = slopeAdjustedCN(cfg.soil.curveNumberII, slope);
  const cn = curveNumberForWetness(cn2Slope, wetness);

  // ── Storm depth & runoff ────────────────────────────────────────────────────
  const stormDepthMm = past6hMm + next6hMm;
  const windowHours = cfg.storm.pastHours + cfg.storm.futureHours;
  const stormHours = isNum(rain.stormHours) && rain.stormHours > 0
    ? clamp(rain.stormHours, 1, windowHours)
    : clamp(stormDepthMm / Math.max(1, currentMmHr || stormDepthMm / windowHours || 1), 1, windowHours);
  const runoff = scsRunoff(stormDepthMm, cn, cfg.soil.initialAbstractionRatio);

  // ── Per-zone hydraulics ─────────────────────────────────────────────────────
  const zones = cfg.zones.map((z) => {
    const tcH = kirpichTcHours(z.channelLengthKm * 1000, z.bedSlope);
    const { peakM3s, timeToPeakH } = scsPeakDischarge({
      areaKm2: z.drainageAreaKm2,
      runoffMm: runoff.runoffMm,
      durationH: stormHours,
      tcH,
    });
    const baseflow = cfg.channel.baseflowM3sPerKm2 * z.drainageAreaKm2;
    const peak = peakM3s + baseflow;

    const section = {
      widthM: z.channelWidthM,
      bankfullDepthM: z.bankfullDepthM,
      slope: z.bedSlope,
      n: cfg.channel.manningN,
      floodplainWidthFactor: cfg.channel.floodplainWidthFactor,
    };
    const capacity = manningDischarge(z.bankfullDepthM, section);
    const { stageM, velocityMs } = solveStage(peak, section);
    const loadRatio = capacity.Q > 0 ? peak / capacity.Q : 0;
    const overbankM = Math.max(0, stageM - z.bankfullDepthM);
    const depthAtZoneM = Math.max(0, stageM - z.heightAboveBedM);

    // A zone is at least orange if water reaches its ground, red when > 0.5 m (NDMA: knee-deep fast water is lethal)
    let level = tierForScore(hydraulicScore(loadRatio), cfg.tiers);
    if (depthAtZoneM > 0) level = maxLevel(level, 'orange');
    if (depthAtZoneM >= 0.5) level = 'red';

    const celerity = cfg.channel.waveCelerityFactor * Math.max(0.5, velocityMs);

    return {
      id: z.id,
      code: z.code,
      name: z.name,
      role: z.role,
      lat: z.lat,
      lng: z.lng,
      chainageKm: z.chainageKm,
      drainageAreaKm2: z.drainageAreaKm2,
      timeOfConcentrationMin: round(tcH * 60, 0),
      timeToPeakMin: round(timeToPeakH * 60, 0),
      peakDischargeM3s: round(peak, 1),
      baseflowM3s: round(baseflow, 1),
      capacityM3s: round(capacity.Q, 1),
      loadRatio: round(loadRatio, 3),
      stageM: round(stageM, 2),
      bankfullDepthM: z.bankfullDepthM,
      overbankM: round(overbankM, 2),
      depthAtZoneM: round(depthAtZoneM, 2),
      velocityMs: round(velocityMs, 2),
      waveCelerityMs: round(celerity, 2),
      hydraulicScore: round(hydraulicScore(loadRatio), 1),
      level,
      population: z.population,
      populationExposed: Math.round(z.population * (depthAtZoneM > 0 ? 1 : EXPOSURE[level])),
      bedElevationM: z.bedElevationM,
      heightAboveBedM: z.heightAboveBedM,
      legacyIds: z.legacyIds || [],
    };
  });

  // Surge arrival from Kedarnath accumulates reach by reach (mean celerity of each reach)
  let eta = 0;
  zones.forEach((z, i) => {
    if (i > 0) {
      const prev = zones[i - 1];
      const reachM = Math.max(0, z.chainageKm - prev.chainageKm) * 1000;
      eta += reachM / ((z.waveCelerityMs + prev.waveCelerityMs) / 2) / 60;
    }
    z.waveEtaMin = round(eta, 0);
  });

  const worstZone = zones.reduce((a, b) => (b.hydraulicScore > a.hydraulicScore || levelRank(b.level) > levelRank(a.level) ? b : a), zones[0]);

  // ── Scores & level ──────────────────────────────────────────────────────────
  const comp = compositeIndex({ currentMmHr, forecast24hMm, saturation: saturation ?? 0.5, slope }, cfg.composite);
  const compositeScore = round(comp.R * 100, 1);
  const hydScore = worstZone ? worstZone.hydraulicScore : 0;
  const score = round(Math.max(compositeScore, hydScore), 1);
  let level = tierForScore(score, cfg.tiers);
  // A zone with water on the ground overrides the score
  for (const z of zones) level = maxLevel(level, z.level);

  const overflowDetected = zones.some((z) => z.loadRatio >= 1);
  const populationAtRisk = zones.reduce((s, z) => s + z.populationExposed, 0);
  const confidence = round(confidenceFrom(quality, cfg.composite.weights), 2);
  if (confidence < 0.5) warnings.push('Low data confidence — treat this assessment as indicative only.');

  const driver = hydScore >= compositeScore ? 'hydraulic' : 'meteorological';
  const saturationPct = saturation === null ? null : Math.round(saturation * 100);

  const status = confidence < 0.3 ? 'insufficient_data' : confidence < 0.6 ? 'degraded' : 'ok';

  return {
    engineVersion: cfg.engineVersion,
    status,
    computedAt: inputs.at || new Date().toISOString(),
    score,
    level,
    driver,
    compositeScore,
    hydraulicScore: hydScore,
    overflowDetected,
    confidence,
    quality,
    warnings,
    tiers: cfg.tiers,
    inputs: {
      currentMmHr: round(currentMmHr, 2),
      past6hMm: round(past6hMm, 1),
      next6hMm: round(next6hMm, 1),
      past72hMm: past72hMm === null ? null : round(past72hMm, 1),
      forecast24hMm: round(forecast24hMm, 1),
      soilMoistureM3: isNum(soil.moistureM3) ? round(soil.moistureM3, 3) : null,
      saturationPct,
      slope: round(slope, 4),
      sources: { rain: rain.source || null, soil: soil.source || null, terrain: terrain.source || null },
    },
    composite: {
      R: round(comp.R, 3),
      normalized: Object.fromEntries(Object.entries(comp.normalized).map(([k, v]) => [k, round(v, 3)])),
      contributions: Object.fromEntries(Object.entries(comp.contributions).map(([k, v]) => [k, round(v * 100, 2)])),
      weights: comp.weights,
    },
    runoff: {
      stormDepthMm: round(stormDepthMm, 1),
      stormHours: round(stormHours, 1),
      wetness: round(wetness, 2),
      amc: amcClass(wetness),
      curveNumber: round(cn, 1),
      retentionMm: round(runoff.retentionMm, 1),
      initialAbstractionMm: round(runoff.initialAbstractionMm, 1),
      runoffMm: round(runoff.runoffMm, 2),
      runoffPct: stormDepthMm > 0 ? round((runoff.runoffMm / stormDepthMm) * 100, 1) : 0,
    },
    zones,
    worstZoneId: worstZone ? worstZone.id : null,
    populationAtRisk,
    resourcesNeeded: resourcesFor(populationAtRisk, level),
    recommendation: recommendationFor(level, { currentMmHr, saturationPct: saturationPct ?? '—', worstZone, stormDepthMm }),
  };
}

/**
 * Hour-by-hour outlook: re-run the engine as the storm window slides forward
 * over an hourly precipitation series (index `nowIndex` = current hour).
 */
function computeOutlook({ hourly, nowIndex, soil, terrain, hours = 24, past72hMm }, cfg = defaults) {
  if (!Array.isArray(hourly) || hourly.length === 0 || !isNum(nowIndex)) return [];
  const sum = (from, to) => {
    let s = 0;
    for (let i = Math.max(0, from); i < Math.min(hourly.length, to); i++) s += hourly[i].precipMm || 0;
    return s;
  };
  const out = [];
  for (let k = 0; k <= hours; k += 1) {
    const t = nowIndex + k;
    if (t >= hourly.length) break;
    const r = computeBasinRisk({
      at: hourly[t].time,
      rain: {
        currentMmHr: hourly[t].precipMm || 0,
        past6hMm: sum(t - cfg.storm.pastHours + 1, t + 1),
        next6hMm: sum(t + 1, t + 1 + cfg.storm.futureHours),
        forecast24hMm: sum(t + 1, t + 25),
        past72hMm: isNum(past72hMm) ? past72hMm + sum(nowIndex + 1, t + 1) : sum(t - 71, t + 1),
        stormHours: countWet(hourly, t - cfg.storm.pastHours + 1, t + 1 + cfg.storm.futureHours, cfg.storm.wetHourThresholdMm),
        quality: k === 0 ? 'observed' : 'model',
      },
      soil,
      terrain,
    }, cfg);
    out.push({
      time: hourly[t].time,
      hourOffset: k,
      precipMm: round(hourly[t].precipMm || 0, 2),
      score: r.score,
      level: r.level,
      peakDischargeM3s: r.zones.find((z) => z.id === r.worstZoneId)?.peakDischargeM3s ?? 0,
      loadRatio: Math.max(...r.zones.map((z) => z.loadRatio)),
    });
  }
  return out;
}

function countWet(hourly, from, to, threshold = 1) {
  let n = 0;
  for (let i = Math.max(0, from); i < Math.min(hourly.length, to); i++) if ((hourly[i].precipMm || 0) >= threshold) n++;
  return n;
}

// ── 9. Street-level depth ──────────────────────────────────────────────────────

/** Great-circle distance in metres. */
function haversineM(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function nearestZone(zones, lat, lng) {
  let best = null;
  let bestD = Infinity;
  for (const z of zones) {
    const d = haversineM(lat, lng, z.lat, z.lng);
    if (d < bestD) { bestD = d; best = z; }
  }
  return { zone: best, distanceM: bestD };
}

/**
 * Water depth on a street segment.
 *  - With a DEM elevation: depth = (bed elevation + stage) − street elevation.
 *  - Without one: the zone's overbank depth decays exponentially with distance from the river.
 */
function streetDepth({ zone, distanceToRiverM, elevationM }, cfg = defaults) {
  if (!zone) return 0;
  if (isNum(elevationM)) {
    const waterSurface = zone.bedElevationM + zone.stageM;
    return round(clamp(waterSurface - elevationM, 0, 10), 2);
  }
  const d = Math.max(0, distanceToRiverM || 0);
  if (d > cfg.inundation.maxStreetDistanceM) return 0;
  const surfaceAboveGround = zone.stageM - zone.heightAboveBedM * 0.5; // streets sit lower than the zone reference point on average
  if (surfaceAboveGround <= 0) return 0;
  return round(surfaceAboveGround * Math.exp(-d / cfg.inundation.lateralDecayM), 2);
}

function depthToLevel(depthM) {
  if (depthM >= 1.5) return 'red';
  if (depthM >= 0.6) return 'orange';
  if (depthM >= 0.2) return 'yellow';
  return 'green';
}

module.exports = {
  LEVELS,
  computeBasinRisk,
  computeOutlook,
  tierForScore,
  levelRank,
  maxLevel,
  // physics primitives (exported for tests and other modules)
  cnDry,
  cnWet,
  slopeAdjustedCN,
  antecedentWetness,
  curveNumberForWetness,
  scsRunoff,
  kirpichTcHours,
  scsPeakDischarge,
  manningDischarge,
  solveStage,
  compositeIndex,
  hydraulicScore,
  confidenceFrom,
  resourcesFor,
  streetDepth,
  depthToLevel,
  nearestZone,
  haversineM,
  countWet,
  config: defaults,
};
