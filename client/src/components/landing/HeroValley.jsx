/**
 * HeroValley — real-time 3D Kedarnath–Mandakini valley (react-three-fiber + custom GLSL).
 *
 *  • CPU-built heightfield with smooth normals, baked soft shadows and ambient occlusion
 *  • Snow-capped Himalayan massif, alpine rock, conifer forest, gravel banks and villages
 *  • Snow falls over the high ground, rain over the valley — both driven by the storm you hold
 *  • A storm cell follows the cursor (clouds, heavier rain, ripples, lightning at the peak)
 *  • River level, colour and mud load come from the hydrology engine via refs (no React re-render per frame)
 *  • Day (light theme) and night (dark theme) lighting, blended smoothly when the theme changes
 */
/* eslint-disable react-hooks/purity, react-hooks/immutability --
   three.js idiom: random seeds are generated once inside useMemo, and shader uniforms / object
   transforms are mutated in useFrame (outside React rendering) — exactly how react-three-fiber is meant to be used. */
import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { BOUNDS, GLSL_VALLEY, SUN_DIR, buildValley, floorY } from './valleyTerrain';

// ── Shared GLSL ──────────────────────────────────────────────────────────────
const RSMOOTH = /* glsl */ `
  // smoothstep with descending edges (GLSL leaves smoothstep(a, b, x) with a > b undefined)
  float rsmooth(float a, float b, float x){ return 1.0 - smoothstep(b, a, x); }
`;

const NOISE = /* glsl */ `
  ${RSMOOTH}
  float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm3(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ v += a * vnoise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v / 0.875; }
  float fbm5(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * vnoise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v / 0.97; }
`;

const LIGHT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunCol;
  uniform vec3 uSkyAmb;
  uniform vec3 uGndAmb;
  uniform vec3 uFogCol;
  uniform float uFogDensity;
  uniform float uNight;
  uniform float uStorm;
  uniform float uFlash;
  uniform float uTime;
  uniform float uSnowLine;
  vec3 lit(vec3 alb, vec3 n, float sh, float ao){
    float diff = max(dot(n, uSunDir), 0.0);
    // wrap lighting keeps shadowed faces readable
    float wrap = max((dot(n, uSunDir) + 0.35) / 1.35, 0.0) * 0.25;
    vec3 amb = mix(uGndAmb, uSkyAmb, n.y * 0.5 + 0.5) * ao;
    vec3 c = alb * (amb + uSunCol * (diff * sh + wrap * (1.0 - sh) * 0.6));
    c += alb * vec3(0.75, 0.82, 1.0) * uFlash * 1.4;
    return c;
  }
  vec3 fogged(vec3 c, vec3 wp, float rel){
    float dist = length(wp - cameraPosition);
    float f = 1.0 - exp(-pow(dist * uFogDensity, 1.7));
    // valley mist hugs the floor and thickens in the storm
    float mist = exp(-max(rel, 0.0) * 2.4) * (0.06 + mix(0.24, 0.42, uNight) * uStorm);
    return mix(c, uFogCol, clamp(f + mist, 0.0, 1.0));
  }
`;

const HEIGHT_TEX = /* glsl */ `
  uniform sampler2D uHeight;
  uniform vec4 uBounds;  // x0, z0, sizeX, sizeZ
  uniform vec2 uHRange;  // min, range
  float hAt(vec2 xz){ return uHRange.x + texture2D(uHeight, (xz - uBounds.xy) / uBounds.zw).r * uHRange.y; }
`;

// ── Terrain ──────────────────────────────────────────────────────────────────
const terrainVert = /* glsl */ `
  attribute vec2 aShade;
  varying vec3 vPos;
  varying vec3 vNormal;
  varying vec2 vShade;
  varying vec2 vNoise;
  ${NOISE}
  void main(){
    vPos = position;
    vNormal = normal;
    vShade = aShade;
    vNoise = vec2(fbm5(position.xz * 0.9 + 3.0), fbm3(position.xz * 0.45 - 2.0));
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;

const terrainFrag = /* glsl */ `
  uniform vec3 uMouse;
  uniform vec3 uRisk;
  uniform float uWater;
  varying vec3 vPos;
  varying vec3 vNormal;
  varying vec2 vShade;
  varying vec2 vNoise;
  ${NOISE}
  ${GLSL_VALLEY}
  ${LIGHT}
  void main(){
    vec3 n = normalize(vNormal);
    float slope = 1.0 - n.y;
    float h = vPos.y;
    float rel = h - floorY(vPos.z);
    float fine = vnoise(vPos.xz * 9.0);
    float nz = vNoise.x;

    vec3 meadow = mix(vec3(0.33, 0.39, 0.22), vec3(0.25, 0.33, 0.18), nz);
    vec3 forest = mix(vec3(0.10, 0.17, 0.11), vec3(0.14, 0.21, 0.13), fine);
    vec3 rock   = mix(vec3(0.43, 0.40, 0.37), vec3(0.30, 0.29, 0.29), vNoise.y * 0.6 + fine * 0.4);
    vec3 gravel = mix(vec3(0.52, 0.49, 0.44), vec3(0.42, 0.40, 0.37), fine);
    vec3 snowC  = vec3(0.94, 0.96, 0.99);

    float forestMask = smoothstep(0.42, 0.58, nz) * rsmooth(2.7, 1.9, rel) * rsmooth(0.42, 0.22, slope);
    vec3 alb = mix(meadow, forest, forestMask);
    alb = mix(alb, rock, smoothstep(0.30, 0.55, slope + (fine - 0.5) * 0.25));
    alb = mix(alb, rock, smoothstep(2.6, 3.5, h + (nz - 0.5) * 0.8));
    alb = mix(alb, gravel, rsmooth(0.28, 0.04, rel));

    // snow: settles on gentler high ground, streaks down the gullies of the massif
    float line = uSnowLine + (nz - 0.5) * 0.9;
    float snow = smoothstep(line - 0.1, line + 0.35, h) * rsmooth(0.62, 0.36, slope + (fine - 0.5) * 0.2);
    snow = max(snow, smoothstep(line + 1.0, line + 1.8, h) * (0.75 + 0.25 * fine));
    alb = mix(alb, snowC, snow);

    // wet ground darkens in the rain
    float wet = uStorm * rsmooth(2.4, 0.3, rel) * (1.0 - snow);
    alb *= 1.0 - 0.38 * wet;

    vec3 col = lit(alb, n, vShade.x, vShade.y);

    // specular: wet rock and sparkling snow
    vec3 V = normalize(cameraPosition - vPos);
    vec3 H = normalize(uSunDir + V);
    float spec = pow(max(dot(n, H), 0.0), 48.0) * (wet * 0.55 + snow * 0.18) * vShade.x;
    col += uSunCol * spec;

    // cursor "scanner": topographic contours appear around the storm cell
    float md = distance(vPos.xz, uMouse.xz);
    float lens = exp(-md * md * 0.32);
    float k = h * 5.0;
    float contour = 1.0 - min(abs(fract(k - 0.5) - 0.5) / fwidth(k), 1.0);
    vec3 cCol = mix(mix(vec3(0.16, 0.42, 0.95), vec3(0.55, 0.80, 1.0), uNight), uRisk, uStorm * 0.85);
    col = mix(col, cCol, contour * (0.03 + 0.55 * lens));
    float ring = abs(md - mod(uTime * 1.6, 4.0));
    col += mix(vec3(0.05, 0.55, 0.50), vec3(0.18, 0.90, 0.77), uNight) * rsmooth(0.06, 0.0, ring) * lens * (0.25 + 0.6 * uStorm);
    col *= 1.0 - 0.22 * uStorm * lens;

    gl_FragColor = vec4(fogged(col, vPos, rel), 1.0);
  }
`;

// ── River (a sloped water surface that floods the floor as the level rises) ──
const waterVert = /* glsl */ `
  uniform float uWater;
  varying vec3 vPos;
  ${GLSL_VALLEY}
  void main(){
    vec3 p = position;
    p.y = floorY(p.z) + uWater - 0.06;
    vPos = p;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const waterFrag = /* glsl */ `
  uniform vec3 uRisk;
  uniform vec3 uMouse;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform float uMud;
  varying vec3 vPos;
  ${NOISE}
  ${GLSL_VALLEY}
  ${LIGHT}
  ${HEIGHT_TEX}
  void main(){
    float depth = vPos.y - hAt(vPos.xz);
    if (depth < 0.0) discard;
    float speed = 1.1 + uStorm * 2.4;
    vec2 fuv = vec2(vPos.x * 2.6, vPos.z * 1.1 - uTime * speed);
    float n1 = fbm5(fuv);
    float n2 = fbm3(fuv * 2.3 + 4.0);
    // perturbed normal from the flow noise
    vec3 n = normalize(vec3((n1 - 0.5) * 0.6, 1.0, (n2 - 0.5) * 0.6));
    vec3 V = normalize(cameraPosition - vPos);
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, V), 0.0), 4.0);
    vec3 refl = mix(uHorizon, uZenith, 0.35);

    vec3 glacial = mix(vec3(0.20, 0.42, 0.46), vec3(0.05, 0.13, 0.24), uNight);
    vec3 muddy = mix(vec3(0.50, 0.40, 0.27), vec3(0.27, 0.21, 0.15), uNight);
    vec3 base = mix(glacial, muddy, uMud);
    base *= mix(0.65, 1.0, smoothstep(0.0, 0.5, depth));
    vec3 col = mix(base, refl, fres * 0.55);

    // white water in the rapids and along the banks
    float foam = smoothstep(0.62, 0.85, n1 + n2 * 0.25) * (0.35 + uStorm * 0.8);
    foam += rsmooth(0.07, 0.0, depth) * 0.8;
    col = mix(col, vec3(0.92, 0.95, 0.98) * (0.55 + 0.45 * (1.0 - uNight)), clamp(foam, 0.0, 0.85));

    // rain ripples under the storm cell
    vec2 rp = vPos.xz * 7.0;
    vec2 cell = floor(rp);
    float rip = 0.0;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++){
      vec2 c = cell + vec2(float(i), float(j));
      vec2 o = hash22(c);
      float t = fract(uTime * 1.3 + o.x * 7.0);
      float r = distance(rp, c + o) - t * 0.9;
      rip += rsmooth(0.08, 0.0, abs(r)) * (1.0 - t);
    }
    float md = distance(vPos.xz, uMouse.xz);
    col += rip * uStorm * (0.25 + exp(-md * md * 0.3)) * 0.35;

    // sun / moon glint
    vec3 H = normalize(uSunDir + V);
    col += uSunCol * pow(max(dot(n, H), 0.0), 140.0) * 1.4;
    // the river glows with the engine's risk colour as it rises
    col = mix(col, uRisk, 0.22 * uStorm * uNight + 0.1 * uStorm);
    col += uFlash * 0.4;

    float alpha = smoothstep(0.0, 0.05, depth) * 0.92;
    gl_FragColor = vec4(fogged(col, vPos, 0.2), alpha);
  }
`;

// ── Trees & houses (instanced) ───────────────────────────────────────────────
const instVert = /* glsl */ `
  varying vec3 vPos;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying float vBaseY;
  void main(){
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
    vColor = instanceColor;
    vBaseY = instanceMatrix[3].y;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const instFrag = /* glsl */ `
  uniform float uSnowy;
  varying vec3 vPos;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying float vBaseY;
  ${GLSL_VALLEY}
  ${LIGHT}
  void main(){
    vec3 n = normalize(vNormal);
    vec3 alb = vColor;
    // fresh snow dusts the upper branches / roofs as the snow line drops
    float dust = smoothstep(uSnowLine - 0.9, uSnowLine - 0.1, vBaseY) * smoothstep(0.2, 0.8, n.y) * uSnowy;
    alb = mix(alb, vec3(0.92, 0.94, 0.98), dust);
    float wet = uStorm * (1.0 - dust);
    alb *= 1.0 - 0.3 * wet;
    vec3 col = lit(alb, n, 1.0, 1.0);
    gl_FragColor = vec4(fogged(col, vPos, vPos.y - floorY(vPos.z)), 1.0);
  }
`;

// ── Village lights (night) ───────────────────────────────────────────────────
const lightsVert = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uPx;
  varying float vSeed;
  void main(){
    vSeed = aSeed;
    vec4 mv = viewMatrix * vec4(position, 1.0);
    gl_PointSize = (0.07 + aSeed * 0.05) * uPx / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const lightsFrag = /* glsl */ `
  uniform float uNight;
  uniform float uTime;
  ${RSMOOTH}
  varying float vSeed;
  void main(){
    float d = length(gl_PointCoord - 0.5);
    float a = rsmooth(0.5, 0.0, d);
    float flicker = 0.85 + 0.15 * sin(uTime * (2.0 + vSeed * 3.0) + vSeed * 40.0);
    gl_FragColor = vec4(vec3(1.0, 0.74, 0.42) * (1.2 + 0.8 * pow(a, 4.0)), a * uNight * flicker);
  }
`;

// ── Precipitation: snow over the high ground, rain below ─────────────────────
const precipVert = /* glsl */ `
  attribute vec4 aSeed;
  uniform vec3 uMouse;
  uniform float uIntensity;
  uniform float uPx;
  uniform float uSnowLine;
  uniform float uTime;
  varying float vAlpha;
  varying float vSnow;
  varying float vStretch;
  ${RSMOOTH}
  ${HEIGHT_TEX}
  void main(){
    // half the drops blanket the valley, half concentrate under the storm cell (cursor)
    float cluster = step(0.55, aSeed.w);
    vec2 xz = mix(vec2(-10.0, -17.0), vec2(10.0, 7.5), aSeed.xy);
    vec2 cxz = uMouse.xz + (aSeed.xy - 0.5) * vec2(5.5, 5.5);
    xz = mix(xz, cxz, cluster);
    float ground = hAt(xz);
    float snow = step(uSnowLine - 0.35, ground);
    float span = mix(3.4, 2.6, snow);
    float speed = mix(7.0 + aSeed.z * 3.0, 0.45 + aSeed.z * 0.35, snow);
    float y = mod(aSeed.z * 97.0 * span - uTime * speed, span);
    vec3 p = vec3(xz.x, ground + y, xz.y);
    // snow drifts and sways; rain slants with the wind
    p.x += snow * sin(uTime * 1.2 + aSeed.z * 40.0) * 0.12 + (1.0 - snow) * y * 0.08;
    p.z += snow * cos(uTime * 0.9 + aSeed.x * 30.0) * 0.08;

    float density = snow > 0.5
      ? (0.32 + 0.68 * uIntensity) * (1.0 - cluster * (1.0 - uIntensity))
      : (cluster > 0.5 ? smoothstep(0.02, 0.35, uIntensity) : pow(uIntensity, 1.3) * 0.95);
    float visible = step(fract(aSeed.w * 7.31), density);
    vAlpha = visible * smoothstep(0.0, 0.25, y) * rsmooth(span, span - 0.6, y);
    vSnow = snow;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    float size = mix(0.2 + uIntensity * 0.1, 0.05 + aSeed.z * 0.04, snow);
    // drops right in front of the lens would be huge smears: fade them and cap the sprite size
    vAlpha *= smoothstep(3.5, 8.0, -mv.z);
    gl_PointSize = min(visible * size * uPx / -mv.z, 46.0);
    vStretch = size;
    gl_Position = projectionMatrix * mv;
  }
`;
const precipFrag = /* glsl */ `
  uniform vec3 uRainCol;
  uniform vec3 uSnowCol;
  uniform float uNight;
  varying float vAlpha;
  ${RSMOOTH}
  varying float vSnow;
  void main(){
    vec2 pc = gl_PointCoord;
    float a;
    vec3 c;
    if (vSnow > 0.5) {
      a = rsmooth(0.5, 0.1, length(pc - 0.5));
      c = uSnowCol;
    } else {
      float x = pc.x - 0.5 + (pc.y - 0.5) * 0.12;
      a = rsmooth(0.045, 0.0, abs(x)) * smoothstep(0.0, 0.35, pc.y) * rsmooth(1.0, 0.75, pc.y);
      c = uRainCol;
    }
    if (a * vAlpha < 0.01) discard;
    gl_FragColor = vec4(c, a * vAlpha * mix(0.78, 0.7, uNight) * (vSnow > 0.5 ? 1.25 : 1.0));
  }
`;

// ── Sky dome ─────────────────────────────────────────────────────────────────
const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main(){
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`;
const skyFrag = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunCol;
  uniform float uNight;
  uniform float uStorm;
  uniform float uFlash;
  uniform float uTime;
  varying vec3 vDir;
  ${NOISE}
  void main(){
    vec3 d = normalize(vDir);
    float t = smoothstep(-0.05, 0.55, d.y);
    vec3 col = mix(uHorizon, uZenith, t);
    float s = max(dot(d, uSunDir), 0.0);
    col += uSunCol * (pow(s, 600.0) * 2.0 + pow(s, 8.0) * 0.18) * (1.0 - uStorm * 0.8);
    // stars (night only, hidden by the storm)
    vec2 sp = d.xz / (d.y + 0.3) * 160.0;
    float star = step(0.9965, hash12(floor(sp))) * smoothstep(0.15, 0.5, d.y);
    col += star * uNight * (1.0 - uStorm) * (0.6 + 0.4 * sin(uTime * 3.0 + hash12(floor(sp)) * 50.0));
    col += uFlash * vec3(0.55, 0.6, 0.8);
    gl_FragColor = vec4(col, 1.0);
  }
`;

// ── Clouds (billboards) ──────────────────────────────────────────────────────
const cloudVert = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vPos;
  void main(){
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const cloudFrag = /* glsl */ `
  uniform float uSeed;
  uniform float uOpacity;
  uniform float uDark;
  varying vec2 vUv;
  varying vec3 vPos;
  ${NOISE}
  ${LIGHT}
  void main(){
    vec2 p = vUv * vec2(3.2, 1.7) + uSeed * 13.0 + vec2(uTime * 0.025, 0.0);
    float n = fbm5(p);
    vec2 c = (vUv - 0.5) * vec2(2.0, 2.4);
    float shape = 1.0 - dot(c, c);
    float dens = smoothstep(0.1, 0.65, n * 0.95 + shape * 0.75 - 0.42);
    if (dens < 0.01) discard;
    float top = smoothstep(0.2, 0.9, vUv.y + (n - 0.5) * 0.4);
    vec3 under = mix(vec3(0.55, 0.58, 0.64), vec3(0.06, 0.08, 0.13), uNight);
    vec3 over = mix(vec3(1.0, 0.99, 0.97), vec3(0.32, 0.38, 0.52), uNight);
    vec3 col = mix(under, over, top) * (1.0 - uDark * 0.6);
    col += uFlash * vec3(0.7, 0.75, 0.95) * (0.6 + top);
    gl_FragColor = vec4(fogged(col, vPos, 3.0), dens * uOpacity);
  }
`;

const RISK_COLORS = {
  green: new THREE.Color('#22C55E'),
  yellow: new THREE.Color('#EAB308'),
  orange: new THREE.Color('#F97316'),
  red: new THREE.Color('#EF4444'),
};

// Day / night palettes (display-space colours)
const PAL = {
  day: {
    sun: new THREE.Color(1.18, 1.1, 0.98), skyAmb: new THREE.Color(0.5, 0.6, 0.76), gndAmb: new THREE.Color(0.3, 0.27, 0.22),
    fog: new THREE.Color(0.8, 0.86, 0.92), zenith: new THREE.Color(0.32, 0.55, 0.86), horizon: new THREE.Color(0.82, 0.88, 0.94),
    rain: new THREE.Color(0.24, 0.31, 0.42), snow: new THREE.Color(1, 1, 1),
  },
  night: {
    sun: new THREE.Color(0.5, 0.6, 0.9), skyAmb: new THREE.Color(0.11, 0.15, 0.27), gndAmb: new THREE.Color(0.035, 0.04, 0.065),
    fog: new THREE.Color(0.03, 0.045, 0.09), zenith: new THREE.Color(0.008, 0.016, 0.045), horizon: new THREE.Color(0.04, 0.065, 0.13),
    rain: new THREE.Color(0.7, 0.8, 0.98), snow: new THREE.Color(0.86, 0.9, 1),
  },
  storm: {
    day: { fog: new THREE.Color(0.56, 0.6, 0.65), zenith: new THREE.Color(0.36, 0.4, 0.46), horizon: new THREE.Color(0.6, 0.63, 0.68) },
    night: { fog: new THREE.Color(0.02, 0.026, 0.04), zenith: new THREE.Color(0.01, 0.012, 0.02), horizon: new THREE.Color(0.03, 0.036, 0.055) },
  },
};

const tmpA = new THREE.Color();
const tmpB = new THREE.Color();
function blend(out, day, night, nightAmt, stormDay, stormNight, storm) {
  tmpA.copy(day);
  if (stormDay) tmpA.lerp(stormDay, storm);
  tmpB.copy(night);
  if (stormNight) tmpB.lerp(stormNight, storm);
  return out.copy(tmpA).lerp(tmpB, nightAmt);
}

const CLOUDS = [
  { p: [-4.6, 8.6, -15.5], s: [9, 3.2], o: 0.85, seed: 0.1 },
  { p: [3.8, 8.2, -16.5], s: [10, 3.4], o: 0.8, seed: 0.4 },
  { p: [8.5, 7.4, -12], s: [7, 2.6], o: 0.7, seed: 0.7 },
  { p: [-8.8, 7.0, -10.5], s: [7.5, 2.6], o: 0.65, seed: 0.9 },
  { p: [1.0, 5.4, -10.2], s: [4.5, 1.2], o: 0.45, seed: 0.25 },
  { p: [-3.4, 4.2, -5.5], s: [4, 1.0], o: 0.32, seed: 0.55 },
];

function makeBolt(from, to, segments = 18) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const jitter = i === 0 || i === segments ? 0 : (1 - Math.abs(t - 0.5) * 1.2) * 0.35;
    pts.push(
      from.x + (to.x - from.x) * t + (Math.random() - 0.5) * jitter,
      from.y + (to.y - from.y) * t,
      from.z + (to.z - from.z) * t + (Math.random() - 0.5) * jitter * 0.6,
    );
  }
  return pts;
}

function Scene({ stateRef, markerRefs, dark, quality }) {
  const { camera, gl } = useThree();
  const valley = useMemo(() => buildValley(quality), [quality]);
  const mouse = useRef(new THREE.Vector3(1.2, 1, -2));
  const mouseGoal = useRef(new THREE.Vector3(1.2, 1, -2));
  const target = useMemo(() => new THREE.Vector3(), []);
  const ray = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);
  const proj = useMemo(() => new THREE.Vector3(), []);
  const flash = useRef({ v: 0, next: 0, flicker: 0 });
  const cloudRefs = useRef([]);
  const stormCloud = useRef();
  const boltRef = useRef();

  const heightTex = useMemo(() => {
    const t = new THREE.DataTexture(valley.tex, valley.W, valley.D, THREE.RedFormat, THREE.UnsignedByteType);
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.unpackAlignment = 1; // rows are not 4-byte aligned
    t.needsUpdate = true;
    return t;
  }, [valley]);

  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uMouse: { value: new THREE.Vector3() },
    uIntensity: { value: 0 },
    uStorm: { value: 0 },
    uMud: { value: 0 },
    uWater: { value: 0.05 },
    uRisk: { value: new THREE.Color('#22C55E') },
    uSunDir: { value: new THREE.Vector3(...SUN_DIR) },
    uSunCol: { value: new THREE.Color() },
    uSkyAmb: { value: new THREE.Color() },
    uGndAmb: { value: new THREE.Color() },
    uFogCol: { value: new THREE.Color() },
    uFogDensity: { value: 0.03 },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uRainCol: { value: new THREE.Color() },
    uSnowCol: { value: new THREE.Color() },
    uNight: { value: dark ? 1 : 0 },
    uFlash: { value: 0 },
    uSnowLine: { value: 4.1 },
    uSnowy: { value: 0.35 },
    uPx: { value: 800 },
    uHeight: { value: heightTex },
    uBounds: { value: new THREE.Vector4(BOUNDS.x0, BOUNDS.z0, BOUNDS.x1 - BOUNDS.x0, BOUNDS.z1 - BOUNDS.z0) },
    uHRange: { value: new THREE.Vector2(valley.hMin, valley.hRange) },
  }), [heightTex, valley]); // eslint-disable-line react-hooks/exhaustive-deps

  const terrainGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(valley.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(valley.normals, 3));
    g.setAttribute('aShade', new THREE.BufferAttribute(valley.shade, 2));
    g.setIndex(new THREE.BufferAttribute(valley.index, 1));
    g.computeBoundingSphere();
    return g;
  }, [valley]);

  const waterGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(22, BOUNDS.z1 - BOUNDS.z0 - 1, 60, 120);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, (BOUNDS.z0 + BOUNDS.z1) / 2);
    return g;
  }, []);

  const trees = useMemo(() => {
    const cone = new THREE.ConeGeometry(0.045, 0.16, 7, 1);
    cone.translate(0, 0.08, 0);
    const cone2 = new THREE.ConeGeometry(0.032, 0.11, 7, 1);
    cone2.translate(0, 0.17, 0);
    const geo = mergeGeometries([cone, cone2]);
    const mesh = new THREE.InstancedMesh(geo, undefined, valley.trees.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    valley.trees.forEach((t, i) => {
      m.compose(new THREE.Vector3(t.x, t.y - 0.02, t.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.tone * 6.28), new THREE.Vector3(t.s, t.s * (0.9 + t.tone * 0.35), t.s));
      mesh.setMatrixAt(i, m);
      c.setRGB(0.08 + t.tone * 0.05, 0.16 + t.tone * 0.07, 0.1 + t.tone * 0.03).multiplyScalar(t.light);
      mesh.setColorAt(i, c);
    });
    return mesh;
  }, [valley]);

  const houses = useMemo(() => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(box, undefined, valley.houses.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    valley.houses.forEach((h, i) => {
      m.compose(new THREE.Vector3(h.x, h.y - 0.01, h.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), h.rot), new THREE.Vector3(h.w, h.h, h.d));
      mesh.setMatrixAt(i, m);
      c.setRGB(0.78, 0.72, 0.64).lerp(new THREE.Color(0.62, 0.36, 0.28), h.warm > 0.7 ? 0.8 : 0);
      mesh.setColorAt(i, c);
    });
    return mesh;
  }, [valley]);

  const lightsGeo = useMemo(() => {
    const n = valley.houses.length;
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    valley.houses.forEach((h, i) => {
      pos.set([h.x, h.y + h.h * 0.6 + 0.02, h.z], i * 3);
      seed[i] = (i * 0.618) % 1;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    return g;
  }, [valley]);

  const precipGeo = useMemo(() => {
    const N = quality === 'high' ? 14000 : 6000;
    const seeds = new Float32Array(N * 4);
    for (let i = 0; i < N * 4; i++) seeds[i] = Math.random();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 100);
    return g;
  }, [quality]);

  // Materials are created here (not as JSX props): react-three-fiber copies plain-number uniforms
  // from a `uniforms` prop, which would freeze uTime / uIntensity / uWater … in the shaders.
  const mats = useMemo(() => {
    const m = (vertexShader, fragmentShader, extra = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...extra });
    return {
      sky: m(skyVert, skyFrag, { side: THREE.BackSide, depthWrite: false }),
      terrain: m(terrainVert, terrainFrag),
      inst: m(instVert, instFrag),
      water: m(waterVert, waterFrag, { transparent: true, depthWrite: false }),
      lights: m(lightsVert, lightsFrag, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      precip: m(precipVert, precipFrag, { transparent: true, depthWrite: false }),
    };
  }, [uniforms]);
  useEffect(() => () => Object.values(mats).forEach((mt) => mt.dispose()), [mats]);

  const cloudMats = useMemo(() => CLOUDS.concat([{ storm: true, seed: 0.33 }]).map((c) => new THREE.ShaderMaterial({
    vertexShader: cloudVert,
    fragmentShader: cloudFrag,
    uniforms: { ...uniforms, uSeed: { value: c.seed }, uOpacity: { value: c.o ?? 0 }, uDark: { value: 0 } },
    transparent: true,
    depthWrite: false,
  })), [uniforms]);

  const boltGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(19 * 3), 3));
    return g;
  }, []);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = stateRef.current;
    const u = uniforms;
    u.uTime.value += dt;
    const t = u.uTime.value;

    // theme + storm blend
    u.uNight.value += ((dark ? 1 : 0) - u.uNight.value) * Math.min(1, dt * 2.5);
    u.uIntensity.value += (s.intensity - u.uIntensity.value) * Math.min(1, dt * 4);
    u.uStorm.value += (s.intensity - u.uStorm.value) * Math.min(1, dt * 1.6);
    const night = u.uNight.value;
    const storm = u.uStorm.value;
    blend(u.uSunCol.value, PAL.day.sun, PAL.night.sun, night).multiplyScalar(1 - storm * 0.62);
    blend(u.uSkyAmb.value, PAL.day.skyAmb, PAL.night.skyAmb, night).multiplyScalar(1 - storm * 0.25);
    blend(u.uGndAmb.value, PAL.day.gndAmb, PAL.night.gndAmb, night);
    blend(u.uFogCol.value, PAL.day.fog, PAL.night.fog, night, PAL.storm.day.fog, PAL.storm.night.fog, storm);
    blend(u.uZenith.value, PAL.day.zenith, PAL.night.zenith, night, PAL.storm.day.zenith, PAL.storm.night.zenith, storm);
    blend(u.uHorizon.value, PAL.day.horizon, PAL.night.horizon, night, PAL.storm.day.horizon, PAL.storm.night.horizon, storm);
    blend(u.uRainCol.value, PAL.day.rain, PAL.night.rain, night);
    blend(u.uSnowCol.value, PAL.day.snow, PAL.night.snow, night);
    u.uFogDensity.value = 0.026 + storm * (0.012 + 0.01 * night);
    u.uSnowLine.value = 4.15 - storm * 0.9;
    u.uSnowy.value = 0.25 + storm * 0.75;
    u.uWater.value += (s.water - u.uWater.value) * Math.min(1, dt * 1.2);
    u.uMud.value += (Math.min(1, s.intensity * 1.4) - u.uMud.value) * Math.min(1, dt * 0.6);
    u.uRisk.value.lerp(RISK_COLORS[s.level] || RISK_COLORS.green, Math.min(1, dt * 2));
    u.uPx.value = gl.domElement.height * camera.projectionMatrix.elements[5] * 0.5;

    // lightning once the storm is severe
    const f = flash.current;
    if (storm > 0.72 && t > f.next) {
      f.v = 1;
      f.flicker = 0.12;
      f.next = t + 1.2 + Math.random() * 3.2;
      const from = new THREE.Vector3(mouse.current.x + (Math.random() - 0.5) * 2, 0, mouse.current.z - 1 - Math.random() * 2);
      const groundY = valley.heightAt(from.x, from.z);
      from.y = groundY + 3.4;
      const to = new THREE.Vector3(from.x + (Math.random() - 0.5) * 1.2, groundY, from.z + (Math.random() - 0.5) * 0.6);
      const pts = makeBolt(from, to);
      boltGeo.attributes.position.array.set(pts);
      boltGeo.attributes.position.needsUpdate = true;
    }
    if (f.flicker > 0) {
      f.flicker -= dt;
      if (f.flicker <= 0 && f.v > 0.4) f.v = 0.85; // second pulse
    }
    f.v *= Math.exp(-dt * 6.5);
    u.uFlash.value = f.v * (0.55 + 0.45 * (1 - night * 0.3));
    if (boltRef.current) boltRef.current.material.opacity = Math.min(1, f.v * 1.6);

    // camera: framing adapts to the viewport, drifts slowly, follows the pointer, dives on scroll
    const aspect = state.size.width / Math.max(1, state.size.height);
    const narrow = aspect < 1;
    const p = s.pointer || { x: 0, y: 0 };
    const scroll = Math.min(1, (typeof window !== 'undefined' ? window.scrollY : 0) / Math.max(1, state.size.height));
    const drift = s.reduce ? 0 : Math.sin(t * 0.06) * 0.5;
    const goal = new THREE.Vector3(
      (narrow ? 0.6 : -3.4) + drift + (s.reduce ? 0 : p.x * 0.9),
      (narrow ? 8.4 : 6.7) + (s.reduce ? 0 : p.y * 0.35) + scroll * 1.2,
      (narrow ? 14.5 : 11.5) - scroll * 3.5,
    );
    camera.position.lerp(goal, Math.min(1, dt * 2.2));
    target.set(narrow ? 0.5 : 1.3, 1.7 - scroll * 0.8, -8.5);
    camera.lookAt(target);
    if (camera.fov !== (narrow ? 50 : 40)) {
      camera.fov = narrow ? 50 : 40;
      camera.updateProjectionMatrix();
    }

    // pointer → point on the terrain (ray-march the heightfield)
    if (s.pointerInside) {
      ndc.set(p.x, p.y);
      ray.setFromCamera(ndc, camera);
      const o = ray.ray.origin;
      const d = ray.ray.direction;
      for (let i = 1; i < 160; i++) {
        const l = i * 0.18;
        const x = o.x + d.x * l;
        const z = o.z + d.z * l;
        if (o.y + d.y * l <= valley.heightAt(x, z)) {
          mouseGoal.current.set(x, valley.heightAt(x, z), z);
          break;
        }
      }
    }
    mouse.current.lerp(mouseGoal.current, 1 - Math.pow(0.002, dt));
    u.uMouse.value.copy(mouse.current);

    // clouds face the camera; they darken and thicken with the storm
    cloudRefs.current.forEach((m, i) => {
      if (!m) return;
      m.quaternion.copy(camera.quaternion);
      const c = CLOUDS[i];
      m.position.x = c.p[0] + Math.sin(t * 0.03 + c.seed * 10) * 0.6;
      cloudMats[i].uniforms.uOpacity.value = c.o * (0.75 + storm * 0.5);
      cloudMats[i].uniforms.uDark.value = storm * 0.85;
    });
    if (stormCloud.current) {
      const sc = stormCloud.current;
      sc.quaternion.copy(camera.quaternion);
      const gy = valley.heightAt(mouse.current.x, mouse.current.z);
      sc.position.set(mouse.current.x, Math.max(gy + 2.9, floorY(mouse.current.z) + 3.2), mouse.current.z - 0.6);
      const k = Math.min(1, u.uIntensity.value * 1.3);
      sc.scale.set(3 + k * 3.5, 1.2 + k * 1.3, 1);
      const mat = cloudMats[CLOUDS.length];
      mat.uniforms.uOpacity.value = k * 0.92;
      mat.uniforms.uDark.value = 0.6 + k * 0.4;
    }

    // HTML zone markers track their 3D anchors
    const w = state.size.width;
    const h = state.size.height;
    valley.markers.forEach((mk) => {
      const el = markerRefs?.current?.[mk.name];
      if (!el) return;
      proj.set(mk.x, mk.y, mk.zPos).project(camera);
      const sx = (proj.x * 0.5 + 0.5) * w;
      const sy = (-proj.y * 0.5 + 0.5) * h;
      const overText = !narrow && sx < Math.min(w * 0.52, 760) && sy < h * 0.8;
      const off = proj.z > 1 || overText || sx < -40 || sx > w + 40 || sy < 90 || sy > h - 190;
      el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
      el.style.opacity = off ? '0' : '1';
    });
  });

  return (
    <>
      <mesh frustumCulled={false} renderOrder={-1} material={mats.sky}>
        <sphereGeometry args={[45, 32, 16]} />
      </mesh>

      <mesh geometry={terrainGeo} material={mats.terrain} />
      <primitive object={trees} material={mats.inst} />
      <primitive object={houses} material={mats.inst} />
      <mesh geometry={waterGeo} material={mats.water} renderOrder={1} />
      <points geometry={lightsGeo} material={mats.lights} renderOrder={2} />

      {CLOUDS.map((c, i) => (
        <mesh key={i} ref={(m) => { cloudRefs.current[i] = m; }} position={c.p} scale={[c.s[0], c.s[1], 1]} material={cloudMats[i]} renderOrder={3}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}
      <mesh ref={stormCloud} material={cloudMats[CLOUDS.length]} renderOrder={4}>
        <planeGeometry args={[1, 1]} />
      </mesh>

      <points geometry={precipGeo} material={mats.precip} frustumCulled={false} renderOrder={5} />

      <line ref={boltRef} geometry={boltGeo} renderOrder={6} frustumCulled={false}>
        <lineBasicMaterial color="#E6EEFF" transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} />
      </line>
    </>
  );
}

/** Minimal geometry merge (non-indexed) so we don't pull in three/examples for two cones. */
function mergeGeometries(geos) {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const count = parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

export default function HeroValley({ stateRef, markerRefs, active = true, dark = true }) {
  const quality = typeof window !== 'undefined' && (window.innerWidth < 768 || (navigator.hardwareConcurrency || 8) <= 4) ? 'low' : 'high';
  return (
    <Canvas
      flat
      dpr={quality === 'high' ? [1, 1.75] : [1, 1.5]}
      frameloop={active ? 'always' : 'never'}
      camera={{ position: [-3.4, 6.7, 11.5], fov: 40, near: 0.1, far: 120 }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <Scene stateRef={stateRef} markerRefs={markerRefs} dark={dark} quality={quality} />
    </Canvas>
  );
}
