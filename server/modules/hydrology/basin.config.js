/**
 * basin.config.js — Calibration parameters for the CivicaX Hydrology Engine v2
 *
 * Every number the engine uses lives here, with its unit and where it comes from,
 * so the model can be re-calibrated for another basin without touching the physics.
 *
 * Basin: Mandakini River, Kedarnath → Sonprayag (Rudraprayag district, Uttarakhand)
 */

module.exports = {
  engineVersion: '2.0.0',

  // ── Alert tiers on the 0–100 score (README: 0.40 / 0.60 / 0.80 on R ∈ [0,1]) ──
  tiers: {
    yellow: 40,
    orange: 60,
    red: 80,
  },

  // ── Composite index (README formula) ─────────────────────────────────────────
  // R = rain×0.35 + forecast×0.30 + soil×0.25 + slope×0.10, each term normalised to [0,1]
  composite: {
    weights: { rain: 0.35, forecast: 0.30, soil: 0.25, slope: 0.10 },
    // Values at which each term saturates (normalised = 1)
    maxima: {
      rainMmHr: 50,      // 50 mm/hr ≈ cloudburst-class intensity
      forecast24hMm: 150, // 150 mm/24h ≈ IMD "very heavy" upper band in hills
      slope: 0.15,        // 15 % valley gradient
    },
  },

  // ── Soil / runoff (SCS Curve Number, NRCS NEH-630 Ch.10) ─────────────────────
  soil: {
    porosityM3: 0.45,          // volumetric water content at field saturation (m³/m³)
    curveNumberII: 74,         // AMC-II CN: steep forested/rocky hillslope, HSG C
    initialAbstractionRatio: 0.2,
    // Wetness → AMC mapping: saturation fraction band and 5-day antecedent rain band
    saturationBand: [0.35, 0.9],   // ≤0.35 → AMC I, ≥0.9 → AMC III
    antecedentRainBandMm: [13, 53], // NRCS growing-season AMC thresholds (5-day)
  },

  // ── Storm window used as the SCS event depth ─────────────────────────────────
  storm: {
    pastHours: 6,
    futureHours: 6,
    wetHourThresholdMm: 1, // an hour counts toward storm duration when ≥ 1 mm
  },

  // ── Channel hydraulics (Manning) ─────────────────────────────────────────────
  channel: {
    manningN: 0.07,            // boulder-bed Himalayan torrent (Chow 1959, Table 5-6)
    floodplainWidthFactor: 4,  // overbank section is this many times the channel width
    waveCelerityFactor: 5 / 3, // kinematic wave celerity ≈ 5/3 × mean velocity (wide channel)
    baseflowM3sPerKm2: 0.04,   // monsoon baseflow per km² of drainage area
  },

  // ── Street-level spread ──────────────────────────────────────────────────────
  inundation: {
    lateralDecayM: 150, // overbank water depth halves roughly every ~100 m (e-folding 150 m)
    maxStreetDistanceM: 1500,
  },

  // ── Micro-zones, ordered upstream → downstream ───────────────────────────────
  // drainageAreaKm2: catchment upstream of the zone's river section
  // channelLengthKm: longest flow path upstream (for time of concentration)
  // heightAboveBedM: ground level of the zone above the local river bed
  zones: [
    {
      id: 'zone-a-north-bank',
      code: 'A',
      name: 'Mandakini North Bank',
      role: 'High-velocity inundation corridor',
      lat: 30.7362, lng: 79.0684,
      chainageKm: 0,
      bedElevationM: 3540,
      drainageAreaKm2: 67,
      channelLengthKm: 6,
      bedSlope: 0.10,
      channelWidthM: 12,
      bankfullDepthM: 2.0,
      heightAboveBedM: 2.5,
      population: 1800,
      legacyIds: ['zone-kedarnath-001', 'zone-mandakini-ghat-001', 'zone-saraswati-bridge-003'],
    },
    {
      id: 'zone-b-temple-plaza',
      code: 'B',
      name: 'Temple Complex Plaza',
      role: 'Pedestrian & pilgrim concentration area',
      lat: 30.7352, lng: 79.0669,
      chainageKm: 0.2,
      bedElevationM: 3538,
      drainageAreaKm2: 67,
      channelLengthKm: 6.2,
      bedSlope: 0.10,
      channelWidthM: 12,
      bankfullDepthM: 2.0,
      heightAboveBedM: 5.5,
      population: 5000,
      legacyIds: ['zone-temple-bazaar-002', 'zone-upper-helipad-004'],
    },
    {
      id: 'zone-c-rambara-bridge',
      code: 'C',
      name: 'Rambara Bridge Approach',
      role: 'Critical chokepoint & evacuation axis',
      lat: 30.7050, lng: 79.0580,
      chainageKm: 7,
      bedElevationM: 2740,
      drainageAreaKm2: 120,
      channelLengthKm: 13,
      bedSlope: 0.12,
      channelWidthM: 14,
      bankfullDepthM: 2.5,
      heightAboveBedM: 3.0,
      population: 600,
      legacyIds: ['zone-rambara-002', 'zone-rambara-bridge-005', 'zone-lincholi-track-006'],
    },
    {
      id: 'zone-d-gaurikund',
      code: 'D',
      name: 'Gaurikund Base Transit',
      role: 'Shelter staging & resource depot',
      lat: 30.6531, lng: 79.0247,
      chainageKm: 16,
      bedElevationM: 1980,
      drainageAreaKm2: 210,
      channelLengthKm: 21,
      bedSlope: 0.09,
      channelWidthM: 20,
      bankfullDepthM: 3.0,
      heightAboveBedM: 4.0,
      population: 3500,
      legacyIds: ['zone-gaurikund-003', 'zone-gaurikund-kund-007', 'zone-gaurikund-bus-008'],
    },
    {
      id: 'zone-e-sonprayag',
      code: 'E',
      name: 'Sonprayag Confluence',
      role: 'Basin outlet & NH-107 junction',
      lat: 30.6331, lng: 79.0006,
      chainageKm: 21,
      bedElevationM: 1810,
      drainageAreaKm2: 380, // Mandakini + Son Ganga above the confluence
      channelLengthKm: 25,
      bedSlope: 0.08,
      channelWidthM: 30,
      bankfullDepthM: 3.5,
      heightAboveBedM: 5.0,
      population: 2500,
      legacyIds: ['zone-sonprayag-bay-009'],
    },
  ],
};
