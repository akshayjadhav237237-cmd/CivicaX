import { computeBasinRisk } from '../../lib/hydro/engine';

/** Map a 0..1 "storm intensity" (hero press-and-hold) to rainfall in mm/hr. */
export const rainForIntensity = (i) => 1 + 69 * Math.pow(Math.max(0, Math.min(1, i)), 1.5);

/**
 * Run the real hydrology engine (same code as the server) on a what-if scenario.
 * A sustained storm: the last 6 h and the next 6 h follow the given rate.
 */
export function runScenario({ rainMmHr, soilMoisture = 0.34, past72hMm = 40, slope = 0.1, forecastFactor = 1.2 }) {
  return computeBasinRisk({
    rain: {
      currentMmHr: rainMmHr,
      past6hMm: rainMmHr * 1.8,
      next6hMm: rainMmHr * forecastFactor,
      forecast24hMm: rainMmHr * (forecastFactor + 1.3),
      past72hMm,
      quality: 'observed',
      forecastQuality: 'model',
    },
    soil: { moistureM3: soilMoisture, quality: 'model' },
    terrain: { slope, quality: 'observed' },
  });
}

export const maxLoad = (result) => Math.max(0, ...(result?.zones || []).map((z) => z.loadRatio || 0));

/** Water plane height in the 3D valley for a given river load. */
export const waterForLoad = (load) => 0.05 + Math.min(1, load / 4) * 1.3;
