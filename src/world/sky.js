// Stylized bright sky dome, low-poly puffy clouds and sun disk for the Fortnite-style look.
// API: createSky(scene) -> sky handle; updateSky(dt, camera, time) keeps the dome on the camera and drifts clouds.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const SKY_COLORS = Object.freeze({
  zenith: 0x2a74e0,
  mid: 0x62c4ff,
  horizon: 0xffe3ad,
  sun: 0xfff2c2,
  cloud: 0xffffff,
  cloudShade: 0xcfe2ff,
  fallback: 0x6fc8ff,
});

const SUN_DIR = new THREE.Vector3(-28, 42, 22).normalize();
const SKY_RADIUS = 500;

let activeSky = null;

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uTime;

void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.2, 1.0);
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.30, h));
  col = mix(col, uZenith, smoothstep(0.24, 0.88, h));

  // Warm sun halo and crisp sun disk.
  vec3 sunDir = normalize(uSunDir);
  float sd = max(dot(d, sunDir), 0.0);
  float halo = pow(sd, 28.0) * 0.42 + pow(sd, 7.0) * 0.14;
  col += uSunColor * halo;
  float disk = smoothstep(0.99915, 0.99965, sd);
  col = mix(col, uSunColor * 1.55, disk);

  // Warm glow on the sun side of the horizon.
  vec2 flatD = normalize(d.xz + vec2(1e-5));
  vec2 flatSun = normalize(sunDir.xz + vec2(1e-5));
  float sunSide = pow(max(dot(flatD, flatSun), 0.0), 3.0);
  col += uSunColor * sunSide * (1.0 - smoothstep(0.0, 0.38, h)) * 0.09;

  // Soft warm haze below the horizon line (edge order is valid for GLSL smoothstep).
  float below = smoothstep(0.0, 0.14, -d.y);
  col = mix(col, uHorizon * 0.82, below);

  // Very subtle high-altitude shimmer so the sky is not completely static.
  float band = sin(d.x * 7.0 + uTime * 0.03) * sin(d.z * 5.0 - uTime * 0.02);
  col += vec3(0.012, 0.016, 0.02) * band * smoothstep(0.15, 0.7, h);

  gl_FragColor = vec4(col, 1.0);
}
`;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildClouds() {
  const rng = mulberry32(1307);
  const base = new THREE.IcosahedronGeometry(1, 1);
  const lightGeos = [];
  const shadeGeos = [];
  const dummy = new THREE.Object3D();
  const cloudCount = 14;

  for (let i = 0; i < cloudCount; i++) {
    const angle = (i / cloudCount) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const radius = 170 + rng() * 190;
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    const cy = 58 + rng() * 62;
    const puffs = 4 + Math.floor(rng() * 3);
    const size = 7 + rng() * 8;
    const stretch = 1.35 + rng() * 0.7;

    for (let p = 0; p < puffs; p++) {
      const t = puffs > 1 ? p / (puffs - 1) - 0.5 : 0;
      const px = cx + t * size * 2.5 * stretch + (rng() - 0.5) * size * 0.7;
      const py = cy + (rng() - 0.5) * size * 0.45 + (1 - Math.abs(t) * 2) * size * 0.35;
      const pz = cz + (rng() - 0.5) * size * 1.1;
      const sx = size * (0.75 + rng() * 0.55) * stretch;
      const sy = size * (0.5 + rng() * 0.35);
      const sz = size * (0.7 + rng() * 0.5);
      dummy.position.set(px, py, pz);
      dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.3);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      const g = base.clone();
      g.applyMatrix4(dummy.matrix);
      if (p % 3 === 2) shadeGeos.push(g); else lightGeos.push(g);
    }
  }
  base.dispose();

  const group = new THREE.Group();
  group.name = 'sky-clouds';
  const lightMat = new THREE.MeshLambertMaterial({
    color: SKY_COLORS.cloud, emissive: 0x9fc4f0, emissiveIntensity: 0.32,
    flatShading: true, fog: false, depthWrite: false,
  });
  const shadeMat = new THREE.MeshLambertMaterial({
    color: SKY_COLORS.cloudShade, emissive: 0x6f96c8, emissiveIntensity: 0.24,
    flatShading: true, fog: false, depthWrite: false,
  });

  if (lightGeos.length) {
    const merged = mergeGeometries(lightGeos, false);
    for (const g of lightGeos) g.dispose();
    if (merged) {
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, lightMat);
      mesh.name = 'sky-clouds-light';
      mesh.frustumCulled = false;
      mesh.renderOrder = -9;
      group.add(mesh);
    }
  }
  if (shadeGeos.length) {
    const merged = mergeGeometries(shadeGeos, false);
    for (const g of shadeGeos) g.dispose();
    if (merged) {
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, shadeMat);
      mesh.name = 'sky-clouds-shade';
      mesh.frustumCulled = false;
      mesh.renderOrder = -9;
      group.add(mesh);
    }
  }
  return group;
}

export function createSky(scene) {
  if (!scene) return null;

  // Remove a previous sky if createSky is called again on the same scene.
  const prev = scene.userData && scene.userData.sky;
  if (prev && prev.root) {
    scene.remove(prev.root);
    prev.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((mm) => mm.dispose());
        else o.material.dispose();
      }
    });
  }

  // Bright fallback background if the scene still has the old dark night color.
  const bg = scene.background;
  const darkBg = !bg || (bg.isColor && (bg.r * 0.299 + bg.g * 0.587 + bg.b * 0.114) < 0.22);
  if (darkBg) scene.background = new THREE.Color(SKY_COLORS.fallback);

  const root = new THREE.Group();
  root.name = 'sky-root';

  const uniforms = {
    uZenith: { value: new THREE.Color(SKY_COLORS.zenith) },
    uMid: { value: new THREE.Color(SKY_COLORS.mid) },
    uHorizon: { value: new THREE.Color(SKY_COLORS.horizon) },
    uSunColor: { value: new THREE.Color(SKY_COLORS.sun) },
    uSunDir: { value: SUN_DIR.clone() },
    uTime: { value: 0 },
  };

  const domeGeo = new THREE.SphereGeometry(SKY_RADIUS, 32, 20);
  const domeMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: false,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.name = 'sky-dome';
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  root.add(dome);

  const cloudRoot = buildClouds();
  root.add(cloudRoot);

  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(13, 16, 12),
    new THREE.MeshBasicMaterial({ color: SKY_COLORS.sun, fog: false, depthWrite: false, toneMapped: false })
  );
  sunMesh.name = 'sky-sun';
  sunMesh.position.copy(SUN_DIR).multiplyScalar(SKY_RADIUS * 0.86);
  sunMesh.frustumCulled = false;
  // Draw after the dome but before the clouds so clouds pass in front of the sun.
  sunMesh.renderOrder = -9.5;
  root.add(sunMesh);

  scene.add(root);
  const handle = { root, dome, cloudRoot, sunMesh, uniforms };
  scene.userData.sky = handle;
  activeSky = handle;
  return handle;
}

export function updateSky(dt, camera, time = 0) {
  const sky = activeSky;
  if (!sky || !sky.root) return;
  const d = Math.min(Math.max(dt || 0, 0), 0.1);
  if (camera && camera.position) {
    // Keep the horizon at world y=0 while following the camera horizontally.
    sky.root.position.set(camera.position.x, 0, camera.position.z);
  }
  sky.uniforms.uTime.value = time || 0;
  if (sky.cloudRoot) {
    sky.cloudRoot.rotation.y += d * 0.0035;
    sky.cloudRoot.position.y = Math.sin((time || 0) * 0.04) * 1.2;
  }
}
