/**
 * Procedural Kedarnath–Mandakini valley, generated once on the CPU.
 *
 * The heightfield is built here (not in a shader) so that we get smooth vertex normals,
 * baked sun shadows + ambient occlusion, a height texture for rain / water depth,
 * and exact positions for trees, villages and the HTML zone markers.
 */

export const BOUNDS = { x0: -13, x1: 13, z0: -19, z1: 9 };

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** River centre line (x as a function of z). Mirrored in GLSL as `riverX`. */
export const riverX = (z) => Math.sin(z * 0.42) * 0.85 + Math.sin(z * 0.17 + 1.3) * 0.55;
/** Valley floor rises upstream (negative z = towards Kedarnath). Mirrored in GLSL as `floorY`. */
export const floorY = (z) => 1.35 * Math.pow(clamp01((4 - z) / 17), 1.5);

export const GLSL_VALLEY = /* glsl */ `
  float riverX(float z){ return sin(z * 0.42) * 0.85 + sin(z * 0.17 + 1.3) * 0.55; }
  float floorY(float z){ return 1.35 * pow(clamp((4.0 - z) / 17.0, 0.0, 1.0), 1.5); }
`;

// ── Perlin-style gradient noise (deterministic) ─────────────────────────────
function hash2(ix, iy) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function grad(ix, iy, x, y) {
  const a = hash2(ix, iy) * 6.283185307;
  return Math.cos(a) * x + Math.sin(a) * y;
}
function pnoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const n00 = grad(ix, iy, fx, fy);
  const n10 = grad(ix + 1, iy, fx - 1, fy);
  const n01 = grad(ix, iy + 1, fx, fy - 1);
  const n11 = grad(ix + 1, iy + 1, fx - 1, fy - 1);
  const a = n00 + (n10 - n00) * u;
  const b = n01 + (n11 - n01) * u;
  return (a + (b - a) * v) * 1.414; // ≈ [-1, 1]
}
function fbm(x, y, oct = 5) {
  let v = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    v += a * pnoise(x * f + i * 17.3, y * f - i * 9.1);
    f *= 2.03;
    a *= 0.5;
  }
  return v * 0.5 + 0.5; // ≈ [0, 1]
}
/** Ridged multifractal — sharp, connected mountain ridges. */
function ridged(x, y, oct = 6) {
  let v = 0;
  let a = 0.55;
  let f = 1;
  let w = 1;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(pnoise(x * f + i * 3.7, y * f + i * 5.3));
    n *= n;
    n *= w;
    w = clamp01(n * 1.7);
    v += n * a;
    f *= 2.05;
    a *= 0.5;
  }
  return v;
}

/** Terrain height at world (x, z). */
export function terrainHeight(x, z) {
  const d = Math.abs(x - riverX(z));
  const open = smoothstep(0.7, 3.4, d); // 0 on the valley floor, 1 on the slopes
  const walls = Math.pow(smoothstep(0.6, 8.0, d), 1.1) * 2.7;
  const ridges = ridged(x * 0.26 + 7.1, z * 0.26 - 3.7) * 1.25 * open;
  const hills = fbm(x * 0.55 + 2.3, z * 0.55 + 9.1, 4) * 0.55 * open;
  const upstream = smoothstep(-3, -15, z);
  const massif = upstream * (0.9 + ridged(x * 0.2 - 4.2, z * 0.2 + 1.3) * 1.5) * smoothstep(1.0, 4.5, d);
  const bed = -0.36 * Math.exp(-d * d * 3.2);
  const terrace = 0.13 * smoothstep(0.3, 1.05, d); // dry floodplain above the channel at normal flow
  const detail = (fbm(x * 2.2, z * 2.2, 3) - 0.5) * 0.1 * (0.2 + open);
  return floorY(z) + walls + ridges + hills + massif + bed + terrace + detail - 0.05;
}

/** Deterministic PRNG for scattering. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Villages along the river, matching the engine's zones (A/B Kedarnath … E Sonprayag). */
export const VILLAGES = [
  { codes: ['A', 'B'], name: 'Kedarnath', z: -10.2, side: 1, houses: 34 },
  { codes: ['C'], name: 'Rambara', z: -5.6, side: -1, houses: 12 },
  { codes: ['D'], name: 'Gaurikund', z: -1.2, side: 1, houses: 22 },
  { codes: ['E'], name: 'Sonprayag', z: 3.6, side: -1, houses: 26 },
];

export const SUN_DIR = (() => {
  const v = [-0.62, 0.62, -0.48];
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
})();

/**
 * Build everything the scene needs.
 * quality: 'high' | 'low'
 */
export function buildValley(quality = 'high') {
  const { x0, x1, z0, z1 } = BOUNDS;
  const nx = quality === 'high' ? 260 : 160; // segments along x
  const nz = quality === 'high' ? 280 : 170; // segments along z
  const W = nx + 1;
  const D = nz + 1;
  const sx = (x1 - x0) / nx;
  const sz = (z1 - z0) / nz;

  // Height grid
  const heights = new Float32Array(W * D);
  let hMin = Infinity;
  let hMax = -Infinity;
  for (let j = 0; j < D; j++) {
    const z = z0 + j * sz;
    for (let i = 0; i < W; i++) {
      const h = terrainHeight(x0 + i * sx, z);
      heights[j * W + i] = h;
      if (h < hMin) hMin = h;
      if (h > hMax) hMax = h;
    }
  }
  const at = (i, j) => heights[Math.min(D - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
  /** Bilinear height lookup in world space. */
  const heightAt = (x, z) => {
    const fi = (x - x0) / sx;
    const fj = (z - z0) / sz;
    const i = Math.floor(fi);
    const j = Math.floor(fj);
    const u = fi - i;
    const v = fj - j;
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
    return a + (b - a) * v;
  };

  // Geometry
  const positions = new Float32Array(W * D * 3);
  for (let j = 0; j < D; j++) {
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      positions[k * 3] = x0 + i * sx;
      positions[k * 3 + 1] = heights[k];
      positions[k * 3 + 2] = z0 + j * sz;
    }
  }
  const index = new Uint32Array(nx * nz * 6);
  let p = 0;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * W + i;
      const b = a + 1;
      const c = a + W;
      const d = c + 1;
      index[p++] = a; index[p++] = c; index[p++] = b;
      index[p++] = b; index[p++] = c; index[p++] = d;
    }
  }

  // Smooth normals from central differences (cheaper and smoother than per-face averaging)
  const normals = new Float32Array(W * D * 3);
  for (let j = 0; j < D; j++) {
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const dx = (at(i + 1, j) - at(i - 1, j)) / (2 * sx);
      const dz = (at(i, j + 1) - at(i, j - 1)) / (2 * sz);
      const l = Math.hypot(dx, 1, dz);
      normals[k * 3] = -dx / l;
      normals[k * 3 + 1] = 1 / l;
      normals[k * 3 + 2] = -dz / l;
    }
  }

  // Ambient occlusion: how far below its blurred neighbourhood a point sits
  const R = quality === 'high' ? 7 : 4;
  const tmp = new Float32Array(W * D);
  const blur = new Float32Array(W * D);
  for (let j = 0; j < D; j++) {
    let acc = 0;
    for (let i = -R; i <= R; i++) acc += at(i, j);
    for (let i = 0; i < W; i++) {
      tmp[j * W + i] = acc / (2 * R + 1);
      acc += at(i + R + 1, j) - at(i - R, j);
    }
  }
  for (let i = 0; i < W; i++) {
    let acc = 0;
    for (let j = -R; j <= R; j++) acc += tmp[Math.min(D - 1, Math.max(0, j)) * W + i];
    for (let j = 0; j < D; j++) {
      blur[j * W + i] = acc / (2 * R + 1);
      acc += tmp[Math.min(D - 1, j + R + 1) * W + i] - tmp[Math.max(0, j - R) * W + i];
    }
  }

  // Soft sun shadows by marching the heightfield towards the sun
  const [lx, ly, lz] = SUN_DIR;
  const lh = Math.hypot(lx, lz);
  const rise = ly / lh;
  const stepLen = Math.min(sx, sz) * 1.6;
  const steps = quality === 'high' ? 48 : 32;
  const shade = new Float32Array(W * D * 2);
  for (let j = 0; j < D; j++) {
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const x = x0 + i * sx;
      const z = z0 + j * sz;
      const h = heights[k];
      let occ = 0;
      for (let s = 1; s <= steps; s++) {
        const dist = s * stepLen * (1 + s * 0.04);
        const th = heightAt(x + (lx / lh) * dist, z + (lz / lh) * dist);
        const over = (th - (h + 0.02 + rise * dist)) / dist;
        if (over > occ) occ = over;
      }
      shade[k * 2] = 1 - smoothstep(0, 0.12, occ);
      shade[k * 2 + 1] = 0.42 + 0.58 * (1 - smoothstep(0, 0.9, blur[k] - h));
    }
  }

  // Height texture (8-bit is plenty for rain end-points and water depth)
  const hRange = hMax - hMin;
  const tex = new Uint8Array(W * D);
  for (let k = 0; k < W * D; k++) tex[k] = Math.round(((heights[k] - hMin) / hRange) * 255);

  const normalYAt = (x, z) => {
    const e = 0.08;
    const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
    const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    return 1 / Math.hypot(dx, 1, dz);
  };
  const shadeAt = (x, z) => {
    const i = Math.round((x - x0) / sx);
    const j = Math.round((z - z0) / sz);
    const k = Math.min(D - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i));
    return [shade[k * 2], shade[k * 2 + 1]];
  };

  // Forest: conifers on gentle, sub-alpine slopes
  const rnd = mulberry32(20130616);
  const trees = [];
  const treeTarget = quality === 'high' ? 3400 : 1400;
  for (let n = 0; n < treeTarget * 8 && trees.length < treeTarget; n++) {
    const x = -10.5 + rnd() * 21;
    const z = -15 + rnd() * 23;
    const h = heightAt(x, z);
    const rel = h - floorY(z);
    const d = Math.abs(x - riverX(z));
    if (d < 1.0 || rel < 0.12 || rel > 2.6 || h > 3.4) continue;
    if (normalYAt(x, z) < 0.74) continue;
    if (fbm(x * 0.7 + 3.1, z * 0.7 - 1.7, 3) < 0.44) continue;
    const [sh, ao] = shadeAt(x, z);
    trees.push({ x, y: h, z, s: 0.75 + rnd() * 0.6, tone: rnd(), light: 0.55 + 0.45 * sh * ao });
  }

  // Villages: houses on the flatter bank next to the river, plus an anchor for the HTML marker
  const houses = [];
  const markers = [];
  for (const v of VILLAGES) {
    const cx = riverX(v.z) + v.side * 1.15;
    let placed = 0;
    for (let n = 0; n < 600 && placed < v.houses; n++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 0.62;
      const x = cx + Math.cos(a) * r;
      const z = v.z + Math.sin(a) * r * 1.4;
      const d = Math.abs(x - riverX(z));
      if (d < 0.85 || normalYAt(x, z) < 0.86) continue;
      const h = heightAt(x, z);
      houses.push({ x, y: h, z, w: 0.05 + rnd() * 0.05, d: 0.05 + rnd() * 0.04, h: 0.035 + rnd() * 0.04, rot: rnd() * Math.PI, warm: rnd() });
      placed++;
    }
    markers.push({ ...v, x: cx, y: heightAt(cx, v.z) + 0.32, zPos: v.z });
  }

  return {
    W, D, sx, sz, hMin, hRange,
    positions, normals, index, shade, tex,
    heightAt,
    trees, houses, markers,
  };
}
