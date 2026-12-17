/**
 * HeroValley — real-time 3D Mandakini valley (react-three-fiber + custom GLSL).
 *
 *  • Procedural V-shaped Himalayan valley with a meandering river, snow line and glowing contours
 *  • A storm cell follows the cursor: radar sweep + falling rain over the terrain
 *  • Water level and tint are driven by the hydrology engine (via refs, no React re-render per frame)
 *  • Camera parallax follows the pointer
 */
/* eslint-disable react-hooks/purity, react-hooks/immutability --
   three.js idiom: random seeds are generated once inside useMemo, and shader uniforms are
   mutated in useFrame (outside React rendering) — exactly how react-three-fiber is meant to be used. */
import { useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

const NOISE = /* glsl */ `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
    return v;
  }
  float riverX(float z){ return sin(z * 0.42) * 0.85 + sin(z * 0.17 + 1.3) * 0.55; }
  float terrainHeight(vec2 p){
    float d = abs(p.x - riverX(p.y));
    float walls = pow(smoothstep(0.0, 6.5, d), 1.3) * 3.9;
    float ridges = fbm(p * 0.42 + 3.0) * 2.4 * smoothstep(0.5, 3.2, d);
    float detail = fbm(p * 1.7) * 0.32;
    float backPeaks = smoothstep(-1.0, -10.0, p.y) * 2.2 * smoothstep(0.8, 3.0, d);
    return walls + ridges + detail + backPeaks - 0.25;
  }
`;

const terrainVert = /* glsl */ `
  ${NOISE}
  varying vec3 vPos;
  void main(){
    vec3 p = position;
    p.y = terrainHeight(p.xz);
    vPos = p;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const terrainFrag = /* glsl */ `
  uniform vec3 uMouse;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uWater;
  uniform vec3 uRisk;
  varying vec3 vPos;
  void main(){
    vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
    vec3 lightDir = normalize(vec3(-0.55, 0.75, 0.35));
    float diff = clamp(dot(n, lightDir), 0.0, 1.0);
    float h = vPos.y;

    vec3 low  = vec3(0.045, 0.062, 0.115);
    vec3 mid  = vec3(0.105, 0.135, 0.215);
    vec3 rock = vec3(0.17, 0.19, 0.25);
    vec3 snow = vec3(0.80, 0.86, 0.95);
    vec3 col = mix(low, mid, smoothstep(0.0, 2.2, h));
    col = mix(col, rock, smoothstep(2.4, 3.6, h) * (1.0 - n.y));
    col = mix(col, snow, smoothstep(3.7, 5.0, h + n.y * 0.7));
    col *= 0.42 + 0.95 * diff;

    // wet banks darken just above the water line
    col *= mix(1.0, 0.65, smoothstep(0.45, 0.0, h - uWater) * step(uWater, h));

    // contour lines (screen-space anti-aliased)
    float k = h * 4.0;
    float lineW = abs(fract(k - 0.5) - 0.5) / fwidth(k);
    float contour = 1.0 - min(lineW, 1.0);

    float md = distance(vPos.xz, uMouse.xz);
    float spot = exp(-md * md * 0.30);
    vec3 contourCol = mix(vec3(0.30, 0.55, 1.0), uRisk, uIntensity * 0.8);
    col += contourCol * contour * (0.07 + 0.6 * spot);

    // radar sweep ring around the storm cell
    float ring = abs(md - mod(uTime * 1.5, 4.5));
    col += vec3(0.18, 0.90, 0.77) * smoothstep(0.07, 0.0, ring) * spot * 0.55;
    // storm darkening under the cell
    col *= 1.0 - 0.35 * uIntensity * spot;

    float fog = smoothstep(5.5, 15.0, length(vPos.xz - vec2(0.0, 1.5)));
    col = mix(col, vec3(0.023, 0.031, 0.059), fog);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const waterVert = /* glsl */ `
  uniform float uWater;
  varying vec3 vPos;
  void main(){
    vec3 p = position;
    p.y = uWater;
    vPos = p;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const waterFrag = /* glsl */ `
  uniform float uTime;
  uniform vec3 uRisk;
  uniform float uIntensity;
  uniform vec3 uMouse;
  varying vec3 vPos;
  ${NOISE}
  void main(){
    float flow = fbm(vec2(vPos.x * 2.2, vPos.z * 0.8 + uTime * 0.9));
    float shimmer = smoothstep(0.55, 0.9, fbm(vPos.xz * 3.0 - uTime * 0.5));
    vec3 deep = vec3(0.05, 0.18, 0.42);
    vec3 bright = vec3(0.30, 0.62, 1.0);
    vec3 col = mix(deep, bright, flow * 0.7 + shimmer * 0.4);
    col = mix(col, uRisk, 0.55 * uIntensity);
    float md = distance(vPos.xz, uMouse.xz);
    col += 0.25 * exp(-md * md * 0.4) * vec3(0.4, 0.7, 1.0);
    float fog = smoothstep(5.0, 14.0, length(vPos.xz - vec2(0.0, 1.5)));
    gl_FragColor = vec4(col, (0.86 - fog * 0.86));
  }
`;

const rainVert = /* glsl */ `
  attribute vec3 aSeed;
  attribute float aEnd;
  uniform vec3 uMouse;
  uniform float uTime;
  uniform float uIntensity;
  varying float vAlpha;
  void main(){
    float r = sqrt(aSeed.x) * 2.3;
    float a = aSeed.y * 6.2831;
    vec3 p = vec3(uMouse.x + cos(a) * r, 0.0, uMouse.z + sin(a) * r);
    float speed = 7.0 + aSeed.z * 3.0;
    float top = 7.0;
    float y = mod(aSeed.z * top - uTime * speed, top) + 0.3;
    p.y = y - aEnd * (0.22 + uIntensity * 0.35);
    vAlpha = uIntensity * (1.0 - r / 2.6) * smoothstep(0.0, 1.2, y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const rainFrag = /* glsl */ `
  varying float vAlpha;
  void main(){ gl_FragColor = vec4(0.72, 0.84, 1.0, vAlpha * 0.85); }
`;

const RISK_COLORS = {
  green: new THREE.Color('#22C55E'),
  yellow: new THREE.Color('#EAB308'),
  orange: new THREE.Color('#F97316'),
  red: new THREE.Color('#EF4444'),
};

function Scene({ stateRef }) {
  const { camera, pointer } = useThree();
  const target = useMemo(() => new THREE.Vector3(-1.3, 0.2, -2.6), []);
  const mouse = useRef(new THREE.Vector3(0.4, 0, 1.2));
  const mouseGoal = useRef(new THREE.Vector3(0.4, 0, 1.2));

  const uniforms = useMemo(() => ({
    uTime: { value: 0 },
    uMouse: { value: new THREE.Vector3() },
    uIntensity: { value: 0 },
    uWater: { value: 0.05 },
    uRisk: { value: new THREE.Color('#22C55E') },
  }), []);

  const terrainGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(24, 22, 260, 240);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -2);
    return g;
  }, []);
  const waterGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(24, 22, 1, 1);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -2);
    return g;
  }, []);
  const rainGeo = useMemo(() => {
    const N = 1400;
    const seeds = new Float32Array(N * 2 * 3);
    const ends = new Float32Array(N * 2);
    const pos = new Float32Array(N * 2 * 3);
    for (let i = 0; i < N; i++) {
      const s = [Math.random(), Math.random(), Math.random()];
      for (let j = 0; j < 2; j++) {
        seeds.set(s, (i * 2 + j) * 3);
        ends[i * 2 + j] = j;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
    return g;
  }, []);

  useFrame((state, dt) => {
    const s = stateRef.current;
    uniforms.uTime.value += Math.min(dt, 0.05);
    mouse.current.lerp(mouseGoal.current, 1 - Math.pow(0.0015, dt));
    uniforms.uMouse.value.copy(mouse.current);
    uniforms.uIntensity.value += (s.intensity - uniforms.uIntensity.value) * Math.min(1, dt * 3);
    uniforms.uWater.value += (s.water - uniforms.uWater.value) * Math.min(1, dt * 1.5);
    uniforms.uRisk.value.lerp(RISK_COLORS[s.level] || RISK_COLORS.green, Math.min(1, dt * 2));

    // camera parallax
    camera.position.x += (-1.3 + pointer.x * 1.1 - camera.position.x) * Math.min(1, dt * 2);
    camera.position.y += (7.0 + pointer.y * 0.5 - camera.position.y) * Math.min(1, dt * 2);
    camera.lookAt(target);
  });

  const onMove = (e) => {
    mouseGoal.current.set(e.point.x, 0, e.point.z);
    stateRef.current.cursorActive = true;
  };

  return (
    <>
      <mesh geometry={terrainGeo} onPointerMove={onMove}>
        <shaderMaterial vertexShader={terrainVert} fragmentShader={terrainFrag} uniforms={uniforms} extensions={{ derivatives: true }} />
      </mesh>
      <mesh geometry={waterGeo} renderOrder={1}>
        <shaderMaterial vertexShader={waterVert} fragmentShader={waterFrag} uniforms={uniforms} transparent depthWrite={false} />
      </mesh>
      <lineSegments geometry={rainGeo} renderOrder={2} frustumCulled={false}>
        <shaderMaterial vertexShader={rainVert} fragmentShader={rainFrag} uniforms={uniforms} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </lineSegments>
    </>
  );
}

export default function HeroValley({ stateRef, active = true }) {
  return (
    <Canvas
      dpr={[1, 1.75]}
      frameloop={active ? 'always' : 'never'}
      camera={{ position: [-1.3, 7.0, 9.2], fov: 42, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <Scene stateRef={stateRef} />
    </Canvas>
  );
}
