// World geometry, collision, doors, navigation grid and raycasting for Precinct 13.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { populateMap, setupLighting } from './content.js';
import { clamp } from '../utils.js';
import { CITY_BOUNDS, ASSAULT_BASES, CAPTURE_POINTS } from './citydata.js';
import { ChunkManager } from './chunks.js';

export const MAP = {
  bounds: { ...CITY_BOUNDS },
  play: { minX: CITY_BOUNDS.minX + 0.45, maxX: CITY_BOUNDS.maxX - 0.45, minZ: CITY_BOUNDS.minZ + 0.45, maxZ: CITY_BOUNDS.maxZ - 0.45 },
  city: true,
  building: { minX: -19, maxX: 19, minZ: -12, maxZ: 10 },
  interiorH: 4.0,
  exteriorH: 6.6,
  doorH: 2.32,
  wallT: 0.28,
  extT: 0.5,
};

// Door opening definitions shared by walls and doors
export const DOORWAY_DEFS = [
  // interior doors
  { id: 'bullpen', along: 'x', wall: 'z1', a: -14.6, b: -13.3, hinge: 'a', openDir: 1, style: 'wood', label: 'Bullpen' },
  { id: 'briefing', along: 'x', wall: 'z1', a: 10.4, b: 11.7, hinge: 'b', openDir: 1, style: 'wood', label: 'Briefing room' },
  { id: 'holding', along: 'x', wall: 'z-2', a: -15.1, b: -13.8, hinge: 'b', openDir: -1, style: 'heavy', label: 'Holding block' },
  { id: 'morgue', along: 'x', wall: 'z-2', a: -4.3, b: -3.0, hinge: 'b', openDir: -1, style: 'metal', label: 'Morgue' },
  { id: 'armory', along: 'x', wall: 'z-2', a: 5.0, b: 6.3, hinge: 'b', openDir: -1, style: 'heavy', label: 'Armory' },
  { id: 'archive', along: 'x', wall: 'z-2', a: 14.1, b: 15.4, hinge: 'a', openDir: -1, style: 'metal', label: 'Archive' },
  { id: 'evidenceLink', along: 'x', wall: 'z5.5', a: 11.8, b: 13.1, hinge: 'a', openDir: -1, style: 'wood', label: 'Briefing room' },
  // exterior doors
  { id: 'westExit', along: 'z', wall: 'x-19', a: 4.4, b: 5.7, hinge: 'b', openDir: 1, style: 'metal', label: 'West alley door' },
  { id: 'eastExit', along: 'z', wall: 'x19', a: 7.0, b: 8.3, hinge: 'a', openDir: -1, style: 'metal', label: 'East alley door' },
  { id: 'morgueBack', along: 'x', wall: 'z-12', a: -4.5, b: -3.3, hinge: 'a', openDir: 1, style: 'metal', label: 'Rear alley door' },
  { id: 'armoryBack', along: 'x', wall: 'z-12', a: 5.0, b: 6.2, hinge: 'b', openDir: 1, style: 'metal', label: 'Armory back door' },
  { id: 'archiveBack', along: 'x', wall: 'z-12', a: 14.2, b: 15.5, hinge: 'b', openDir: 1, style: 'metal', label: 'Archive back door' },
];

const GROUND_Y = 0;
const EYE_LIMIT = 1.6;
const NAV_RADIUS = 0.34;
const NAV_BUILD_PAD = 0.16;
const BODY_HEIGHT = 1.78;
const STEP_UP = 0.55;
// A 1.7 m Fortnite door opening is wide enough for one 1 m nav cell when the side pads are removed.
const NAV_DOOR_PAD = 0;
function navBuildPad(c) {
  if (!c.piece) return 0;
  if (c.piece.type === 'wall') {
    const m = c.piece.mask;
    if (m !== undefined && m !== null && !(m & 2)) return NAV_DOOR_PAD;
  }
  return NAV_BUILD_PAD;
}

function makeWorldBoxGeo(w, h, d, tile = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (tile > 0) {
    const uv = g.attributes.uv;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) {
      for (let i = 0; i < 4; i++) {
        const idx = f * 4 + i;
        uv.setXY(idx, uv.getX(idx) * (dims[f][0] / tile), uv.getY(idx) * (dims[f][1] / tile));
      }
    }
    uv.needsUpdate = true;
  }
  return g;
}

// Ray vs the sloped top of a stair ramp (quantized to its 8 treads). Returns { t, nx, ny, nz } or null.
function rayRamp(ox, oy, oz, dx, dy, dz, r, maxDist) {
  if (!r) return null;
  const H = r.height || 3.84, slope = H / r.len;
  const sx = ox - r.cx, sz = oz - r.cz;
  const sO = sx * r.dx + sz * r.dz, tO = sx * r.dz - sz * r.dx;
  const ds = dx * r.dx + dz * r.dz, dt = dx * r.dz - dz * r.dx;
  const fO = oy - (r.y + (sO + r.len / 2) * slope);
  const denom = dy - ds * slope;
  if (Math.abs(denom) < 1e-7) return null;
  const t = -fO / denom;
  if (t <= 0.001 || t >= maxDist) return null;
  const s = sO + ds * t, ac = tO + dt * t;
  if (Math.abs(s) > r.len / 2 || Math.abs(ac) > r.halfW) return null;
  const hl = Math.hypot(slope * r.dx, 1, slope * r.dz) || 1;
  return { t, nx: -slope * r.dx / hl, ny: 1 / hl, nz: -slope * r.dz / hl };
}

// Ray vs AABB. Returns { t, nx, ny, nz } or null. Origin inside returns t=0.
function rayAABB(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxDist) {
  let tmin = 0, tmax = maxDist, axis = -1, sign = 0;
  // X
  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return null;
  } else {
    let t1 = (minX - ox) / dx, t2 = (maxX - ox) / dx, s = -1;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 0; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (Math.abs(dy) < 1e-8) {
    if (oy < minY || oy > maxY) return null;
  } else {
    let t1 = (minY - oy) / dy, t2 = (maxY - oy) / dy, s = -1;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 1; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (Math.abs(dz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    let t1 = (minZ - oz) / dz, t2 = (maxZ - oz) / dz, s = -1;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 2; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (tmin > maxDist) return null;
  let nx = 0, ny = 0, nz = 0;
  if (axis === 0) nx = sign; else if (axis === 1) ny = sign; else if (axis === 2) nz = sign;
  return { t: tmin, nx, ny, nz, axis };
}

export class GameMap {
  constructor(scene, texPack) {
    this.scene = scene;
    this.M = texPack.mats;
    this._tuneDaylightMaterials();
    this.texPack = texPack;
    this.T = texPack.tex;
    this.root = new THREE.Group();
    this.root.name = 'world';
    scene.add(this.root);
    this.structRoot = new THREE.Group(); this.root.add(this.structRoot);
    this.propsRoot = new THREE.Group(); this.root.add(this.propsRoot);
    this.detailRoot = new THREE.Group(); this.root.add(this.detailRoot);
    this.fineRoot = new THREE.Group(); this.root.add(this.fineRoot);
    this.lightRoot = new THREE.Group(); this.root.add(this.lightRoot);
    this.signRoot = new THREE.Group(); this.root.add(this.signRoot);

    this.colliders = [];
    this.indoorZones = [];
    this.vehicleSpawns = [];
    this.doors = [];
    this.doorById = {};
    this.bounds = MAP.bounds;
    this.play = MAP.play;
    // Spatial hash for collider queries (16 m cells). Keeps collision, vision and
    // ray tests fast now that every outer-city collider stays active in this.colliders.
    this._colCell = 16;
    this._colCols = Math.ceil((this.bounds.maxX - this.bounds.minX) / this._colCell);
    this._colRows = Math.ceil((this.bounds.maxZ - this.bounds.minZ) / this._colCell);
    this._colMinX = this.bounds.minX; this._colMinZ = this.bounds.minZ;
    this._colGrid = new Map();
    this._colDirty = true;
    this._colQ = 0;
    this.geoCache = new Map();
    this.fixtures = {};
    this.flickers = [];
    this.fakeFlickers = [];
    this.extraLights = [];
    this.beacons = [];
    this.beaconLight = null;
    this.pickupSpawns = [];
    this.spawnAnchors = {};
    this.interactAnchors = {};
    this.quality = { shadows: 'high', lighting: 'high', detail: 'high', particles: 1 };
    this.shadowsEnabled = true;
    this.onDoorEvent = null;
    this.time = 0;
    this.lightTime = 0;
    this.focusX = 0; this.focusZ = 6;

    this.buildStructure();
    this.buildDoors();
    populateMap(this);
    setupLighting(this);
    this.optimizeStatics();
    this.chunkManager = new ChunkManager(this);
    this.buildNav();
    this.buildSpawns();
  }

  setFocus(x, z) { this.focusX = x; this.focusZ = z; }

  // Lift the few remaining near-black utility materials so they read cleanly in daylight.
  _tuneDaylightMaterials() {
    const M = this.M;
    const lift = (key, hex) => { if (M[key] && M[key].color) M[key].color.setHex(hex); };
    lift('metalBlack', 0x4a5562);
    lift('fabricDark', 0x46566e);
    lift('plasticDark', 0x4a586c);
    lift('glassDark', 0x3f7fa8);
    lift('woodDark', 0xc09a72);
    lift('concreteDark', 0xcfd5da);
    lift('plasterDark', 0xd6dcd4);
  }

  // Fold the thousands of static world meshes into a few merged meshes per
  // material, LOD layer and city sector. This cuts draw calls by roughly 8x,
  // which matters a lot on phones. Doors and transparent surfaces stay as-is.
  optimizeStatics() {
    const doors = new Set();
    for (const d of this.doors) if (d.group) d.group.traverse((o) => doors.add(o));
    this.root.updateMatrixWorld(true);
    const cats = new Map([[this.structRoot, 'struct'], [this.propsRoot, 'props'], [this.detailRoot, 'detail'], [this.fineRoot, 'fine'], [this.signRoot, 'sign']]);
    const catOf = (o) => { let p = o.parent; while (p && p !== this.root) { if (cats.has(p)) return cats.get(p); p = p.parent; } return 'props'; };
    const buckets = new Map();
    const bad = [];
    const pos = new THREE.Vector3();
    let skipped = 0;
    const finiteArr = (arr) => { for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) return false; return true; };
    this.root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
      if (doors.has(o) || o.children.length) { skipped++; return; }
      const mat = o.material;
      if (!mat || Array.isArray(mat) || mat.isShaderMaterial) { skipped++; return; }
      const geo = o.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position) { skipped++; return; }
      if (o.matrixWorld.determinant() < 0 || !finiteArr(o.matrixWorld.elements) || !finiteArr(geo.attributes.position.array)) {
        skipped++;
        if (bad.length < 16) { o.getWorldPosition(pos); bad.push({ mat: mat.type, color: mat.color ? mat.color.getHexString() : '', at: [+pos.x.toFixed(1), +pos.y.toFixed(1), +pos.z.toFixed(1)], scale: o.scale.toArray(), rot: [o.rotation.x, o.rotation.y, o.rotation.z], geoPos: finiteArr(geo.attributes.position.array), parent: o.parent?.name || o.parent?.type }); }
        return;
      }
      o.getWorldPosition(pos);
      const sig = Object.keys(geo.attributes).sort().join(',') + '|' + (geo.index ? 'i' : 'n');
      const cat = catOf(o);
      const key = [cat, mat.uuid, sig, o.renderOrder || 0, o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0].join('|');
      let b = buckets.get(key);
      if (!b) { b = { mat, cat, ro: o.renderOrder || 0, cast: !!o.castShadow, rec: !!o.receiveShadow, meshes: [] }; buckets.set(key, b); }
      b.meshes.push(o);
    });
    let made = 0, folded = 0;
    for (const b of buckets.values()) {
      if (b.meshes.length < 2) { skipped += b.meshes.length; continue; }
      const geos = [];
      let badGeo = false;
      for (const o of b.meshes) { const cg = o.geometry.clone(); cg.applyMatrix4(o.matrixWorld); if (!finiteArr(cg.attributes.position.array)) badGeo = true; geos.push(cg); }
      if (badGeo) { for (const g of geos) g.dispose(); skipped += b.meshes.length; continue; }
      let merged = null;
      try { merged = mergeGeometries(geos, false); } catch (err) { merged = null; }
      for (const g of geos) g.dispose();
      if (!merged) { skipped += b.meshes.length; continue; }
      merged.computeBoundingSphere(); merged.computeBoundingBox();
      const mesh = new THREE.Mesh(merged, b.mat);
      mesh.castShadow = b.cast && b.cat !== 'fine' && b.cat !== 'detail' && b.cat !== 'sign'; mesh.receiveShadow = b.rec; mesh.renderOrder = b.ro; mesh.name = 'merged';
      mesh.matrixAutoUpdate = false;
      const parent = b.cat === 'struct' ? this.structRoot : b.cat === 'detail' ? this.detailRoot : b.cat === 'fine' ? this.fineRoot : b.cat === 'sign' ? this.signRoot : this.propsRoot;
      parent.add(mesh);
      for (const o of b.meshes) o.parent.remove(o);
      made++; folded += b.meshes.length;
    }
    for (const d of this.doors) if (d.group) this._compactGroup(d.group);
    this.mergeStats = { mergedMeshes: made, folded, left: skipped, bad };
    this.optimizeGlows();
  }

  // Merge direct mesh children of one rigid group (door leaves) by material.
  _compactGroup(group) {
    const byMat = new Map();
    for (const ch of [...group.children]) {
      if (!ch.isMesh || ch.isInstancedMesh || Array.isArray(ch.material) || ch.children.length) continue;
      const geo = ch.geometry; if (!geo || !geo.attributes || !geo.attributes.position) continue;
      const sig = Object.keys(geo.attributes).sort().join(',') + '|' + (geo.index ? 'i' : 'n') + '|' + (ch.renderOrder || 0) + '|' + (ch.castShadow ? 1 : 0) + (ch.receiveShadow ? 1 : 0);
      const key = ch.material.uuid + '|' + sig;
      let list = byMat.get(key); if (!list) { list = { mat: ch.material, meshes: [] }; byMat.set(key, list); }
      list.meshes.push(ch);
    }
    for (const { mat, meshes } of byMat.values()) {
      if (meshes.length < 2) continue;
      const geos = meshes.map((m) => { m.updateMatrix(); const cg = m.geometry.clone(); cg.applyMatrix4(m.matrix); return cg; });
      let merged = null;
      try { merged = mergeGeometries(geos, false); } catch (err) { merged = null; }
      for (const g of geos) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.renderOrder = meshes[0].renderOrder || 0; mesh.castShadow = meshes[0].castShadow; mesh.receiveShadow = meshes[0].receiveShadow;
      mesh.name = 'merged'; group.add(mesh);
      for (const m of meshes) group.remove(m);
    }
  }

  // Batch static glow halos into one point cloud. Keeps the original sprites'
  // materials alive so flicker/beacon opacity animation still drives the batch.
  optimizeGlows() {
    const U = this.texPack.U;
    const list = [];
    this.root.traverse((o) => { if (o.isSprite && o.material && o.material.map === U.glow) list.push(o); });
    if (list.length < 8) return;
    this.root.updateMatrixWorld(true);
    const n = list.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), ops = new Float32Array(n);
    const v = new THREE.Vector3(), c = new THREE.Color(), entries = [];
    for (let i = 0; i < n; i++) {
      const s = list[i], m = s.material;
      s.getWorldPosition(v);
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
      c.copy(m.color); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      size[i] = Math.max(s.scale.x, s.scale.y) * 0.92;
      ops[i] = m.opacity;
      entries.push(s);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const opAttr = new THREE.BufferAttribute(ops, 1); opAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aOpacity', opAttr);
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: U.glow }, uViewportH: { value: 810 } },
      vertexShader: [
        'attribute vec3 aColor;', 'attribute float aSize;', 'attribute float aOpacity;', 'uniform float uViewportH;',
        'varying vec3 vColor;', 'varying float vOpacity;',
        'void main() {',
        '  vColor = aColor; vOpacity = aOpacity;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_Position = projectionMatrix * mv;',
        '  float d = max(0.35, -mv.z);',
        '  gl_PointSize = clamp(aSize * projectionMatrix[1][1] * uViewportH * 0.5 / d, 1.0, 1400.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uMap;', 'varying vec3 vColor;', 'varying float vOpacity;',
        'void main() {',
        '  float a = texture2D(uMap, gl_PointCoord).a * vOpacity;',
        '  if (a < 0.003) discard;',
        '  gl_FragColor = vec4(vColor, a);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}',
      ].join('\n'),
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false,
    });
    const points = new THREE.Points(geo, mat);
    points.name = 'glow-batch'; points.frustumCulled = true; points.renderOrder = 3;
    const buf = new THREE.Vector2();
    points.onBeforeRender = (renderer) => {
      const rt = renderer.getRenderTarget();
      if (rt) mat.uniforms.uViewportH.value = rt.height;
      else { renderer.getDrawingBufferSize(buf); mat.uniforms.uViewportH.value = buf.y; }
    };
    this.propsRoot.add(points);
    for (const s of list) if (s.parent) s.parent.remove(s);
    this._glowBatch = { entries, attr: opAttr, ops };
    this.glowStats = { batched: n - 1 };
  }

  // -------------------------------------------------------------------------
  // Geometry helpers
  // -------------------------------------------------------------------------
  geoBox(w, h, d, tile = 0) {
    const key = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${tile}`;
    let g = this.geoCache.get(key);
    if (!g) { g = makeWorldBoxGeo(w, h, d, tile); this.geoCache.set(key, g); }
    return g;
  }

  parentFor(opts) {
    if (opts.parent) return opts.parent;
    if (opts.lod === 1) return this.detailRoot;
    if (opts.lod === 2) return this.fineRoot;
    return this.propsRoot;
  }

  box(w, h, d, mat, x, y, z, opts = {}) {
    const mesh = new THREE.Mesh(this.geoBox(w, h, d, opts.tile || 0), mat);
    mesh.position.set(x, y, z);
    if (opts.ry) mesh.rotation.y = opts.ry;
    if (opts.rx) mesh.rotation.x = opts.rx;
    if (opts.rz) mesh.rotation.z = opts.rz;
    // Structural pieces cast and receive sun shadows by default; floor pads and the ground plate opt out of casting.
    const isStruct = opts.lod === 'struct';
    mesh.castShadow = opts.cast !== undefined ? opts.cast : isStruct;
    mesh.receiveShadow = opts.receive !== undefined ? opts.receive : isStruct;
    const parent = opts.lod === 'struct' ? this.structRoot : this.parentFor(opts);
    parent.add(mesh);
    return mesh;
  }

  cyl(rt, rb, h, seg, mat, x, y, z, opts = {}) {
    const key = `c|${rt}|${rb}|${h}|${seg}`;
    let g = this.geoCache.get(key);
    if (!g) { g = new THREE.CylinderGeometry(rt, rb, h, seg); this.geoCache.set(key, g); }
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(x, y, z);
    if (opts.rx) mesh.rotation.x = opts.rx;
    if (opts.ry) mesh.rotation.y = opts.ry;
    if (opts.rz) mesh.rotation.z = opts.rz;
    mesh.castShadow = opts.cast !== undefined ? opts.cast : false;
    mesh.receiveShadow = opts.receive !== undefined ? opts.receive : false;
    this.parentFor(opts).add(mesh);
    return mesh;
  }

  sphere(r, mat, x, y, z, opts = {}) {
    const key = `s|${r}|${opts.ws || 12}|${opts.hs || 8}|${opts.phi || 0}|${opts.theta || 0}`;
    let g = this.geoCache.get(key);
    if (!g) {
      if (opts.theta) g = new THREE.SphereGeometry(r, opts.ws || 14, opts.hs || 10, 0, Math.PI * 2, 0, opts.theta);
      else if (opts.phi) g = new THREE.SphereGeometry(r, opts.ws || 14, opts.hs || 10, 0, opts.phi, 0, opts.theta || Math.PI);
      else g = new THREE.SphereGeometry(r, opts.ws || 12, opts.hs || 8);
      this.geoCache.set(key, g);
    }
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(x, y, z);
    if (opts.sx || opts.sy || opts.sz) mesh.scale.set(opts.sx || 1, opts.sy || 1, opts.sz || 1);
    if (opts.rx) mesh.rotation.x = opts.rx;
    if (opts.ry) mesh.rotation.y = opts.ry;
    if (opts.rz) mesh.rotation.z = opts.rz;
    mesh.castShadow = opts.cast !== undefined ? opts.cast : false;
    this.parentFor(opts).add(mesh);
    return mesh;
  }

  plane(w, h, mat, x, y, z, opts = {}) {
    const key = `p|${w}|${h}`;
    let g = this.geoCache.get(key);
    if (!g) { g = new THREE.PlaneGeometry(w, h); this.geoCache.set(key, g); }
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(opts.rx || 0, opts.ry || 0, opts.rz || 0);
    if (opts.doubleSided) mesh.material = mat;
    mesh.renderOrder = opts.renderOrder || 0;
    mesh.receiveShadow = !!opts.receive;
    mesh.castShadow = false;
    const parent = opts.lod === 'struct' ? this.signRoot : this.parentFor(opts);
    parent.add(mesh);
    return mesh;
  }

  // Collision AABB from center and half-extents
  addCollider(cx, cz, hx, hz, h, opts = {}) {
    const c = {
      minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz,
      minY: opts.minY !== undefined ? opts.minY : 0, maxY: h,
      tag: opts.tag || 'prop', blocksNav: opts.blocksNav !== false, active: true, solid: opts.solid !== false,
    };
    this.colliders.push(c);
    this._colDirty = true;
    return c;
  }
  addAABB(minX, maxX, minZ, maxZ, h, opts = {}) {
    return this.addCollider((minX + maxX) / 2, (minZ + maxZ) / 2, (maxX - minX) / 2, (maxZ - minZ) / 2, h, opts);
  }

  // -------------------------------------------------------------------------
  // Structure: ground, floors, walls, ceiling, roof, facade
  // -------------------------------------------------------------------------
  wallZ(z, x1, x2, opts = {}) {
    const t = opts.t || MAP.wallT, h = opts.h || MAP.interiorH, mat = opts.mat || this.M.plasterDark;
    const gaps = (opts.gaps || []).slice().sort((a, b) => a.a - b.a);
    const tile = opts.tile || 2.2;
    const doorH = opts.doorH || MAP.doorH;
    let cur = x1;
    for (const g of gaps) {
      if (g.a > cur + 0.01) {
        const len = g.a - cur, cx = (cur + g.a) / 2;
        this.box(len, h, t, mat, cx, h / 2, z, { tile, lod: 'struct', receive: true });
        this.addAABB(cur, g.a, z - t / 2, z + t / 2, h, { tag: 'wall' });
      }
      if (g.lintel !== false) {
        const len = g.b - g.a, dh = g.doorH || doorH;
        this.box(len, h - dh, t, mat, (g.a + g.b) / 2, dh + (h - dh) / 2, z, { tile, lod: 'struct', receive: true });
        this.addAABB(g.a, g.b, z - t / 2, z + t / 2, h, { tag: 'wall', minY: dh });
      }
      cur = g.b;
    }
    if (cur < x2 - 0.01) {
      const len = x2 - cur, cx = (cur + x2) / 2;
      this.box(len, h, t, mat, cx, h / 2, z, { tile, lod: 'struct', receive: true });
      this.addAABB(cur, x2, z - t / 2, z + t / 2, h, { tag: 'wall' });
    }
  }
  wallX(x, z1, z2, opts = {}) {
    const t = opts.t || MAP.wallT, h = opts.h || MAP.interiorH, mat = opts.mat || this.M.plasterDark;
    const gaps = (opts.gaps || []).slice().sort((a, b) => a.a - b.a);
    const tile = opts.tile || 2.2;
    const doorH = opts.doorH || MAP.doorH;
    let cur = z1;
    for (const g of gaps) {
      if (g.a > cur + 0.01) {
        const len = g.a - cur, cz = (cur + g.a) / 2;
        this.box(t, h, len, mat, x, h / 2, cz, { tile, lod: 'struct', receive: true });
        this.addAABB(x - t / 2, x + t / 2, cur, g.a, h, { tag: 'wall' });
      }
      if (g.lintel !== false) {
        const len = g.b - g.a, dh = g.doorH || doorH;
        this.box(t, h - dh, len, mat, x, dh + (h - dh) / 2, (g.a + g.b) / 2, { tile, lod: 'struct', receive: true });
        this.addAABB(x - t / 2, x + t / 2, g.a, g.b, h, { tag: 'wall', minY: dh });
      }
      cur = g.b;
    }
    if (cur < z2 - 0.01) {
      const len = z2 - cur, cz = (cur + z2) / 2;
      this.box(t, h, len, mat, x, h / 2, cz, { tile, lod: 'struct', receive: true });
      this.addAABB(x - t / 2, x + t / 2, cur, z2, h, { tag: 'wall' });
    }
  }

  floorPad(x1, x2, z1, z2, mat, y = 0.02, tile = 2.0) {
    const w = x2 - x1, d = z2 - z1;
    const m = this.box(w, 0.04, d, mat, (x1 + x2) / 2, y - 0.02, (z1 + z2) / 2, { tile, lod: 'struct', receive: true });
    m.castShadow = false;
    return m;
  }

  buildStructure() {
    const M = this.M, B = MAP.building, IH = MAP.interiorH, EH = MAP.exteriorH, T = MAP.wallT, ET = MAP.extT;
    // Ground plate for the extended core city (256 m square; outer chunks add their own lots).
    this.box(256, 0.1, 256, M.asphalt, 0, -0.05, 0, { tile: 4.2, lod: 'struct', receive: true, cast: false });

    // Interior floors
    this.floorPad(-7, 7, 1, 10, M.lobbyFloor, 0.02, 1.9);         // lobby
    this.floorPad(-19, -7, 1, 10, M.carpet, 0.02, 2.0);           // bullpen
    this.floorPad(7, 19, 1, 5.5, M.carpet, 0.02, 2.0);            // briefing
    this.floorPad(7, 19, 5.5, 10, M.concreteDark, 0.02, 2.4);     // evidence
    this.floorPad(-19, 19, -2, 1, M.lobbyFloor, 0.03, 1.8);       // corridor
    this.floorPad(-19, -9, -12, -2, M.concreteDark, 0.02, 2.2);   // holding
    this.floorPad(-9, 1, -12, -2, M.morgueFloor, 0.02, 2.4);      // morgue
    this.floorPad(1, 10, -12, -2, M.concreteDark, 0.02, 2.4);     // armory
    this.floorPad(10, 19, -12, -2, M.carpet, 0.02, 2.2);          // archive

    // ---- Exterior walls (brick, tall facade) ----
    // South z=10, front entrance gap
    this.wallZ(10, -19, 19, { t: ET, h: EH, mat: M.brick, tile: 2.4, gaps: [{ a: -2.2, b: 2.2, doorH: 2.75 }] });
    // North z=-12
    this.wallZ(-12, -19, 19, { t: ET, h: EH, mat: M.brick, tile: 2.4, gaps: [{ a: -4.5, b: -3.3 }, { a: 5.0, b: 6.2 }, { a: 14.2, b: 15.5 }] });
    // West x=-19
    this.wallX(-19, -12, 10, { t: ET, h: EH, mat: M.brick, tile: 2.4, gaps: [{ a: 4.4, b: 5.7 }] });
    // East x=19
    this.wallX(19, -12, 10, { t: ET, h: EH, mat: M.brick, tile: 2.4, gaps: [{ a: 7.0, b: 8.3 }] });

    // ---- Interior walls (south block) ----
    // corridor south wall z=1
    this.wallZ(1, -19, 19, {
      t: T, h: IH, mat: M.plasterDark, tile: 2.2, gaps: [
        { a: -14.6, b: -13.3 }, { a: -2.6, b: 2.6, doorH: 2.55 }, { a: 10.4, b: 11.7 },
      ],
    });
    // corridor north wall z=-2
    this.wallZ(-2, -19, 19, {
      t: T, h: IH, mat: M.plasterDark, tile: 2.2, gaps: [
        { a: -15.1, b: -13.8 }, { a: -4.3, b: -3.0 }, { a: 5.0, b: 6.3 }, { a: 14.1, b: 15.4 },
      ],
    });
    // lobby/bullpen divider x=-7 with archway
    this.wallX(-7, 1, 10, { t: T, h: IH, mat: M.plaster, tile: 2.3, gaps: [{ a: 4.4, b: 6.6, doorH: 2.55 }] });
    // lobby/east wing divider x=7 with archway into evidence
    this.wallX(7, 1, 10, { t: T, h: IH, mat: M.plaster, tile: 2.3, gaps: [{ a: 6.8, b: 8.4, doorH: 2.55 }] });
    // briefing/evidence divider z=5.5
    this.wallZ(5.5, 7, 19, { t: T, h: IH, mat: M.plaster, tile: 2.3, gaps: [{ a: 11.8, b: 13.1 }] });
    // north room dividers
    this.wallX(-9, -12, -2, { t: T, h: IH, mat: M.plasterDark, tile: 2.2 });
    this.wallX(1, -12, -2, { t: T, h: IH, mat: M.plasterDark, tile: 2.2 });
    this.wallX(10, -12, -2, { t: T, h: IH, mat: M.plasterDark, tile: 2.2 });

    // ---- Interior ceiling + roof ----
    this.box(37.5, 0.12, 21.5, M.ceiling, 0, 4.06, -1, { tile: 2.3, lod: 'struct', receive: true });
    // roof slab & parapet cap above interior ceiling
    this.box(38.5, 0.22, 22.5, M.concreteDark, 0, 4.28, -1, { tile: 2.6, lod: 'struct' });
    // roof cap on exterior walls
    const capMat = M.concreteDark;
    this.box(39.2, 0.22, 0.75, capMat, 0, EH + 0.1, 10, { lod: 'struct' });
    this.box(39.2, 0.22, 0.75, capMat, 0, EH + 0.1, -12, { lod: 'struct' });
    this.box(0.75, 0.22, 22.8, capMat, -19, EH + 0.1, -1, { lod: 'struct' });
    this.box(0.75, 0.22, 22.8, capMat, 19, EH + 0.1, -1, { lod: 'struct' });

    // Ceiling beams inside (visual depth)
    for (const z of [1, 5.5, -2, -7, -11]) {
      this.box(37.6, 0.2, 0.2, M.concreteDark, 0, 3.92, z, { lod: 1 });
    }
    for (const x of [-7, 7, -9, 1, 10]) {
      this.box(0.2, 0.2, 21.6, M.concreteDark, x, 3.92, -1, { lod: 1 });
    }

    // Floor threshold strips at doors (metal)
    for (const d of DOORWAY_DEFS) {
      const mid = (d.a + d.b) / 2, w = d.b - d.a;
      if (d.along === 'x') {
        const z = d.wall === 'z1' ? 1 : d.wall === 'z-2' ? -2 : d.wall === 'z5.5' ? 5.5 : -12;
        this.box(w, 0.025, 0.34, M.metal, mid, 0.045, z, { lod: 1 });
      } else {
        const x = d.wall === 'x-19' ? -19 : d.wall === 'x19' ? 19 : 0;
        this.box(0.34, 0.025, w, M.metal, x, 0.045, mid, { lod: 1 });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Doors
  // -------------------------------------------------------------------------
  wallCoord(d) {
    if (d.wall === 'z1') return 1;
    if (d.wall === 'z-2') return -2;
    if (d.wall === 'z5.5') return 5.5;
    if (d.wall === 'z-12') return -12;
    if (d.wall === 'x-19') return -19;
    if (d.wall === 'x19') return 19;
    return 0;
  }

  buildDoors() {
    const M = this.M;
    for (const def of DOORWAY_DEFS) {
      const fixed = this.wallCoord(def);
      const width = def.b - def.a;
      const H = 2.27;
      const dir = def.hinge === 'a' ? 1 : -1;
      const hingePos = def.hinge === 'a' ? def.a : def.b;
      const group = new THREE.Group();
      let openAngle;
      if (def.along === 'x') {
        group.position.set(hingePos, 0, fixed);
        openAngle = -dir * def.openDir * 1.68;
      } else {
        group.position.set(fixed, 0, hingePos);
        openAngle = dir * def.openDir * 1.68;
      }
      const panelMat = def.style === 'wood' ? M.woodDark : def.style === 'metal' ? M.metalPainted : M.metal;
      const panel = new THREE.Mesh(this.geoBox(
        def.along === 'x' ? width - 0.04 : 0.075, H, def.along === 'x' ? 0.075 : width - 0.04, 1.2
      ), panelMat);
      panel.position.set(def.along === 'x' ? dir * width / 2 : 0, H / 2, def.along === 'z' ? dir * width / 2 : 0);
      panel.castShadow = true; panel.receiveShadow = true;
      group.add(panel);

      // trim details on the door (both sides)
      const push = (w, h, d, mat, lx, ly, lz) => {
        const m = new THREE.Mesh(this.geoBox(w, h, d), mat);
        m.position.set(lx, ly, lz);
        group.add(m);
        return m;
      };
      const halfT = 0.045;
      if (def.style === 'wood') {
        // upper inset panels + handle + push plate + small room plaque
        for (const side of [-1, 1]) {
          push(def.along === 'x' ? width * 0.62 : 0.02, 0.8, def.along === 'x' ? 0.02 : width * 0.62, M.wood, def.along === 'x' ? dir * width / 2 : side * halfT, 1.58, def.along === 'z' ? dir * width / 2 : side * halfT);
          push(def.along === 'x' ? width * 0.62 : 0.02, 0.46, def.along === 'x' ? 0.02 : width * 0.62, M.wood, def.along === 'x' ? dir * width / 2 : side * halfT, 0.55, def.along === 'z' ? dir * width / 2 : side * halfT);
        }
        // handle
        const hx = dir * (width - 0.2), hz = 0;
        if (def.along === 'x') { push(0.16, 0.04, 0.22, M.metal, hx, 1.02, 0); push(0.035, 0.16, 0.06, M.metal, dir * (width - 0.14), 1.02, 0.11); push(0.035, 0.16, 0.06, M.metal, dir * (width - 0.14), 1.02, -0.11); }
        else { push(0.22, 0.04, 0.16, M.metal, 0, 1.02, hz === 0 ? dir * (width - 0.2) : hz); push(0.06, 0.16, 0.035, M.metal, 0.11, 1.02, dir * (width - 0.14)); push(0.06, 0.16, 0.035, M.metal, -0.11, 1.02, dir * (width - 0.14)); }
        // kick plate
        if (def.along === 'x') { push(width - 0.18, 0.24, 0.018, M.metal, dir * width / 2, 0.18, halfT); push(width - 0.18, 0.24, 0.018, M.metal, dir * width / 2, 0.18, -halfT); }
      } else if (def.style === 'metal') {
        // wired glass slit window + kick plate + lever handle + rivets
        for (const side of [-1, 1]) {
          const ww = def.along === 'x' ? width * 0.42 : 0.022, dd = def.along === 'x' ? 0.022 : width * 0.42;
          const p = push(ww, 0.64, dd, M.glassDark, def.along === 'x' ? dir * width / 2 : side * halfT, 1.55, def.along === 'z' ? dir * width / 2 : side * halfT);
          p.renderOrder = 2;
          if (def.along === 'x') push(width - 0.16, 0.28, 0.016, M.metal, dir * width / 2, 0.2, side * halfT);
          else push(0.016, 0.28, width - 0.16, M.metal, side * halfT, 0.2, dir * width / 2);
        }
      } else {
        // heavy security door: slit + rivets + double plates
        for (const side of [-1, 1]) {
          if (def.along === 'x') {
            push(width * 0.36, 0.16, 0.024, M.metalBlack, dir * width / 2, 1.62, side * halfT);
            push(width - 0.2, 0.5, 0.02, M.metalPainted, dir * width / 2, 0.5, side * halfT);
          } else {
            push(0.024, 0.16, width * 0.36, M.metalBlack, side * halfT, 1.62, dir * width / 2);
            push(0.02, 0.5, width - 0.2, M.metalPainted, side * halfT, 0.5, dir * width / 2);
          }
        }
      }
      // handle for metal/heavy
      if (def.style !== 'wood') {
        if (def.along === 'x') { push(0.22, 0.05, 0.05, M.metal, dir * (width - 0.2), 1.05, 0.1); push(0.05, 0.12, 0.06, M.metalBlack, dir * (width - 0.2), 1.05, 0.13); }
        else { push(0.05, 0.05, 0.22, M.metal, 0.1, 1.05, dir * (width - 0.2)); push(0.06, 0.12, 0.05, M.metalBlack, 0.13, 1.05, dir * (width - 0.2)); }
      }
      this.root.add(group);

      // dynamic collider around the closed gap
      const t = 0.17;
      let collider;
      if (def.along === 'x') collider = { minX: def.a - 0.02, maxX: def.b + 0.02, minZ: fixed - t, maxZ: fixed + t, minY: 0, maxY: 2.35, tag: 'door', active: true, solid: true };
      else collider = { minX: fixed - t, maxX: fixed + t, minZ: def.a - 0.02, maxZ: def.b + 0.02, minY: 0, maxY: 2.35, tag: 'door', active: true, solid: true };
      const door = {
        ...def, fixed, width, group, collider, openT: 0, target: 0, openAngle, speed: 2.3,
        breach: false, locked: false, cx: def.along === 'x' ? (def.a + def.b) / 2 : fixed, cz: def.along === 'x' ? fixed : (def.a + def.b) / 2,
      };
      this.doors.push(door);
      this.doorById[def.id] = door;
    }
  }

  toggleDoor(doorOrId, opts = {}) {
    const door = typeof doorOrId === 'string' ? this.doorById[doorOrId] : doorOrId;
    if (!door || door.locked) return false;
    if (door.target < 0.5) {
      door.target = 1;
      door.breach = !!opts.breach;
      door.speed = opts.breach ? 8.5 : (opts.fast ? 4.2 : 2.35);
      if (this.onDoorEvent) this.onDoorEvent(door, opts.breach ? 'breach' : 'open');
      return true;
    }
    door.target = 0;
    door.breach = false;
    door.speed = 2.1;
    if (this.onDoorEvent) this.onDoorEvent(door, 'close');
    return true;
  }
  openDoor(doorOrId, opts = {}) {
    const door = typeof doorOrId === 'string' ? this.doorById[doorOrId] : doorOrId;
    if (!door || door.locked) return false;
    if (door.target < 0.5) {
      door.target = 1;
      door.breach = !!opts.breach;
      door.speed = opts.breach ? 8.5 : (opts.fast ? 4.2 : 2.35);
      if (this.onDoorEvent) this.onDoorEvent(door, opts.breach ? 'breach' : 'open');
      return true;
    }
    return false;
  }
  findDoorNear(x, z, maxDist = 2.1, feetY = 0) {
    let best = null, bd = maxDist;
    for (const d of this.doors) {
      if (d.collider.minY > feetY + BODY_HEIGHT || d.collider.maxY <= feetY + STEP_UP) continue;
      // Skip locked or already-open doors so they cannot hide a usable closed door behind them.
      if (d.locked || d.target >= 0.5) continue;
      const dist = Math.hypot(x - d.cx, z - d.cz);
      if (dist < bd) { bd = dist; best = d; }
    }
    return best;
  }

  // -------------------------------------------------------------------------
  // Collision helpers
  // -------------------------------------------------------------------------
  circleVsAABB(x, z, r, c) {
    const px = clamp(x, c.minX, c.maxX), pz = clamp(z, c.minZ, c.maxZ);
    let dx = x - px, dz = z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) return null;
    if (d2 > 1e-9) {
      const d = Math.sqrt(d2);
      return { pushX: (dx / d) * (r - d), pushZ: (dz / d) * (r - d) };
    }
    // center inside box: push out through nearest face
    const dl = x - c.minX, dr = c.maxX - x, dn = z - c.minZ, df = c.maxZ - z;
    const m = Math.min(dl, dr, dn, df);
    if (m === dl) return { pushX: -(dl + r), pushZ: 0 };
    if (m === dr) return { pushX: dr + r, pushZ: 0 };
    if (m === dn) return { pushX: 0, pushZ: -(dn + r) };
    return { pushX: 0, pushZ: df + r };
  }

  // -------------------------------------------------------------------------
  // Collider spatial hash
  // -------------------------------------------------------------------------
  markCollidersDirty() { this._colDirty = true; }

  _ensureColliderGrid() {
    if (!this._colDirty) return;
    this._colDirty = false;
    const grid = this._colGrid; grid.clear();
    const cell = this._colCell, minX = this._colMinX, minZ = this._colMinZ, cols = this._colCols, rows = this._colRows;
    for (const c of this.colliders) {
      if (!c || c.maxX < c.minX || c.maxZ < c.minZ) continue;
      const x0 = clamp(Math.floor((c.minX - minX) / cell), 0, cols - 1);
      const x1 = clamp(Math.floor((c.maxX - minX) / cell), 0, cols - 1);
      const z0 = clamp(Math.floor((c.minZ - minZ) / cell), 0, rows - 1);
      const z1 = clamp(Math.floor((c.maxZ - minZ) / cell), 0, rows - 1);
      for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
        const k = cz * cols + cx;
        let arr = grid.get(k);
        if (!arr) { arr = []; grid.set(k, arr); }
        arr.push(c);
      }
    }
  }

  // Calls fn for each collider whose AABB overlaps the query box. Stops early if fn returns true.
  eachColliderNear(minX, maxX, minZ, maxZ, fn) {
    if (minX > maxX) { const t = minX; minX = maxX; maxX = t; }
    if (minZ > maxZ) { const t = minZ; minZ = maxZ; maxZ = t; }
    this._ensureColliderGrid();
    const cell = this._colCell, cols = this._colCols, rows = this._colRows;
    const x0 = clamp(Math.floor((minX - this._colMinX) / cell), 0, cols - 1);
    const x1 = clamp(Math.floor((maxX - this._colMinX) / cell), 0, cols - 1);
    const z0 = clamp(Math.floor((minZ - this._colMinZ) / cell), 0, rows - 1);
    const z1 = clamp(Math.floor((maxZ - this._colMinZ) / cell), 0, rows - 1);
    const q = ++this._colQ;
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      const arr = this._colGrid.get(cz * cols + cx);
      if (!arr) continue;
      for (let i = 0; i < arr.length; i++) {
        const c = arr[i];
        if (c._q === q) continue;
        c._q = q;
        if (c.maxX < minX || c.minX > maxX || c.maxZ < minZ || c.minZ > maxZ) continue;
        if (fn(c) === true) return true;
      }
    }
    return false;
  }

  // Height of a stair ramp at a point, snapped to its 8 visible treads. Returns -Infinity outside the ramp.
  rampTopAt(c, x, z, margin = 0) {
    const r = c.ramp; if (!r) return -Infinity;
    const lx = x - r.cx, lz = z - r.cz;
    const s = lx * r.dx + lz * r.dz, t = lx * r.dz - lz * r.dx;
    if (Math.abs(t) > r.halfW + margin || Math.abs(s) > r.len / 2 + 0.12 + margin) return -Infinity;
    const k = clamp((s + r.len / 2) / r.len, 0, 1);
    const steps = 8;
    return r.y + Math.min(1, Math.ceil(k * steps - 1e-4) / steps) * (r.height || 3.84);
  }

  // feetY-aware horizontal collision. Floors are walked on; a stair ramp blocks from the side
  // once it rises above stepping height, while its low end can be walked onto. Head clearance
  // uses the full 1.78 m avatar height so edited wall openings match the visible body.
  resolveCircle(pos, radius, feetY = 0) {
    const fy = feetY || 0;
    for (let iter = 0; iter < 4; iter++) {
      this.eachColliderNear(pos.x - radius, pos.x + radius, pos.z - radius, pos.z + radius, (c) => {
        if (!c.active) return;
        if (c.ramp) {
          // Upper-storey stairs must not push a ground-floor player out of the cell below them.
          if (c.minY > fy + BODY_HEIGHT) return;
          if (this.rampTopAt(c, pos.x, pos.z) > fy + STEP_UP) {
            const res = this.circleVsAABB(pos.x, pos.z, radius, c);
            if (res) { pos.x += res.pushX; pos.z += res.pushZ; }
          }
          return;
        }
        if (!c.solid) return;
        if (c.pieceType === 'floor' || c.walkable || c.tag === 'ramp') return;
        if (c.minY > fy + BODY_HEIGHT) return;
        if (c.maxY <= fy + STEP_UP) return;
        const res = this.circleVsAABB(pos.x, pos.z, radius, c);
        if (res) { pos.x += res.pushX; pos.z += res.pushZ; }
      });
      for (const d of this.doors) {
        if (!d.collider.active) continue;
        if (d.collider.minY > fy + BODY_HEIGHT || d.collider.maxY <= fy + STEP_UP) continue;
        const res = this.circleVsAABB(pos.x, pos.z, radius, d.collider);
        if (res) { pos.x += res.pushX; pos.z += res.pushZ; }
      }
    }
    pos.x = clamp(pos.x, this.play.minX + radius, this.play.maxX - radius);
    pos.z = clamp(pos.z, this.play.minZ + radius, this.play.maxZ - radius);
    return pos;
  }

  isBlocked(x, z, radius = 0.35, feetY = 0) {
    const fy = feetY || 0;
    const hit = this.eachColliderNear(x - radius, x + radius, z - radius, z + radius, (c) => {
      if (!c.active) return;
      if (c.ramp) {
        if (c.minY > fy + BODY_HEIGHT) return;
        if (this.rampTopAt(c, x, z) > fy + STEP_UP && x + radius > c.minX && x - radius < c.maxX && z + radius > c.minZ && z - radius < c.maxZ) return true;
        return;
      }
      if (!c.solid) return;
      if (c.pieceType === 'floor' || c.walkable || c.tag === 'ramp') return;
      if (c.minY > fy + BODY_HEIGHT) return;
      if (c.maxY <= fy + STEP_UP) return;
      if (x + radius > c.minX && x - radius < c.maxX && z + radius > c.minZ && z - radius < c.maxZ) return true;
    });
    if (hit) return true;
    for (const d of this.doors) {
      if (!d.collider.active) continue;
      const c = d.collider;
      if (c.minY > fy + BODY_HEIGHT || c.maxY <= fy + STEP_UP) continue;
      if (x + radius > c.minX && x - radius < c.maxX && z + radius > c.minZ && z - radius < c.maxZ) return true;
    }
    return x < this.play.minX + radius || x > this.play.maxX - radius || z < this.play.minZ + radius || z > this.play.maxZ - radius;
  }

  // Highest walkable surface (ground, build floor or stair ramp) under a point
  // that is not higher than feetY + stepUp. Always returns at least ground (0).
  floorHeightAt(x, z, feetY = 0, stepUp = 0.55) {
    let best = 0;
    const limit = feetY + stepUp;
    this.eachColliderNear(x - 0.4, x + 0.4, z - 0.4, z + 0.4, (c) => {
      if (!c.active) return;
      let top = -Infinity;
      if (c.ramp) {
        top = this.rampTopAt(c, x, z);
      } else if (c.walkable) {
        if (x < c.minX - 0.22 || x > c.maxX + 0.22 || z < c.minZ - 0.22 || z > c.maxZ + 0.22) return;
        top = c.maxY;
      } else if (c.solid && c.pieceType !== 'roof' && c.tag !== 'stairBlock') {
        // Solid props, vehicles and wall tops can be mantled onto and stood on.
        if (x < c.minX - 0.08 || x > c.maxX + 0.08 || z < c.minZ - 0.08 || z > c.maxZ + 0.08) return;
        top = c.maxY;
      }
      if (top <= limit && top > best) best = top;
    });
    return best;
  }
  // True if any solid building piece or prop sits inside the box (used for build validation).
  boxBlocked(minX, maxX, minZ, maxZ, minY, maxY) {
    const hit = this.eachColliderNear(minX, maxX, minZ, maxZ, (c) => {
      if (!c.active || !c.solid) return;
      if (c.tag === 'ramp' || c.tag === 'stairBlock' || c.pieceType === 'floor') return;
      if (c.maxX <= minX + 0.02 || c.minX >= maxX - 0.02 || c.maxZ <= minZ + 0.02 || c.minZ >= maxZ - 0.02) return;
      if (c.maxY <= minY + 0.05 || c.minY >= maxY - 0.05) return;
      return true;
    });
    if (hit) return true;
    for (const d of this.doors) {
      const c = d.collider; if (!c.active) continue;
      if (c.maxX <= minX + 0.02 || c.minX >= maxX - 0.02 || c.maxZ <= minZ + 0.02 || c.minZ >= maxZ - 0.02) continue;
      if (c.maxY <= minY + 0.05 || c.minY >= maxY - 0.05) continue;
      return true;
    }
    return false;
  }

  // First hit along a ray against colliders, doors, and ground.
  raycast(origin, dir, maxDist = 120, opts = {}) {
    let bestT = maxDist, hit = false, nx = 0, ny = 0, nz = 0, tag = null, collider = null;
    const ox = origin.x, oy = origin.y, oz = origin.z, dx = dir.x, dy = dir.y, dz = dir.z;
    const skipDoors = !!opts.skipDoors;
    // ground
    if (!opts.noGround && dy < -1e-6) {
      const tg = -oy / dy;
      if (tg > 0.01 && tg < bestT) { bestT = tg; hit = true; nx = 0; ny = 1; nz = 0; tag = 'ground'; collider = null; }
    }
    const check = (c) => {
      if (!c.active) return;
      if (c.ramp) {
        const r = rayRamp(ox, oy, oz, dx, dy, dz, c.ramp, bestT);
        if (r && r.t < bestT) { bestT = r.t; hit = true; nx = r.nx; ny = r.ny; nz = r.nz; tag = 'ramp'; collider = c; }
        return;
      }
      if (!c.solid) return;
      const r = rayAABB(ox, oy, oz, dx, dy, dz, c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ, bestT);
      if (r && r.t < bestT && r.t >= 0) {
        bestT = r.t; hit = true; nx = r.nx; ny = r.ny; nz = r.nz; tag = c.tag; collider = c;
      }
    };
    const ex = ox + dx * maxDist, ez = oz + dz * maxDist;
    this.eachColliderNear(Math.min(ox, ex) - 0.05, Math.max(ox, ex) + 0.05, Math.min(oz, ez) - 0.05, Math.max(oz, ez) + 0.05, check);
    if (!skipDoors) for (const d of this.doors) check(d.collider);
    return { hit, dist: bestT, nx, ny, nz, tag, collider };
  }

  // Fast boolean line test for AI vision (no ground, no allocations)
  rayBlocked(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) return false;
    const ix = dx / len, iy = dy / len, iz = dz / len;
    const hit = this.eachColliderNear(Math.min(ax, bx) - 0.05, Math.max(ax, bx) + 0.05, Math.min(az, bz) - 0.05, Math.max(az, bz) + 0.05, (c) => {
      if (!c.active) return;
      if (c.ramp) {
        const rr = rayRamp(ax, ay, az, ix, iy, iz, c.ramp, len - 0.08);
        if (rr && rr.t < len - 0.08) return true;
        return;
      }
      if (!c.solid) return;
      const r = rayAABB(ax, ay, az, ix, iy, iz, c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ, len - 0.08);
      if (r && r.t >= 0 && r.t < len - 0.08) return true;
    });
    if (hit) return true;
    for (const d of this.doors) {
      if (!d.collider.active) continue;
      const c = d.collider;
      const r = rayAABB(ax, ay, az, ix, iy, iz, c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ, len - 0.08);
      if (r && r.t >= 0 && r.t < len - 0.08) return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // Navigation grid + A*
  // -------------------------------------------------------------------------
  buildNav() {
    // 1 m cells cover the full 1 km city: 1024 x 1024 grid. Outer-city colliders come
    // from the deterministic chunk plans so bots can path anywhere before chunks load.
    const cell = 1.0;
    const minX = this.bounds.minX, minZ = this.bounds.minZ;
    const cols = Math.round((this.bounds.maxX - this.bounds.minX) / cell);
    const rows = Math.round((this.bounds.maxZ - this.bounds.minZ) / cell);
    const blocked = new Uint8Array(cols * rows);
    const R = NAV_RADIUS;
    const inX = (x) => Math.floor((x - minX) / cell), inZ = (z) => Math.floor((z - minZ) / cell);
    // Mark out-of-bounds cells.
    for (let cz = 0; cz < rows; cz++) {
      const z = minZ + (cz + 0.5) * cell;
      for (let cx = 0; cx < cols; cx++) {
        const x = minX + (cx + 0.5) * cell;
        if (x < this.play.minX + 0.25 || x > this.play.maxX - 0.25 || z < this.play.minZ + 0.25 || z > this.play.maxZ - 0.25) blocked[cz * cols + cx] = 1;
      }
    }
    const raster = (c) => {
      if (!c.blocksNav || !c.active || c.solid === false || c.minY > EYE_LIMIT) return;
      // Thin player walls sit on grid lines between nav cells; pad them so their cells block.
      const ex = navBuildPad(c);
      const x0 = Math.max(0, inX(c.minX - R - ex - 0.02)), x1 = Math.min(cols - 1, inX(c.maxX + R + ex + 0.02));
      const z0 = Math.max(0, inZ(c.minZ - R - ex - 0.02)), z1 = Math.min(rows - 1, inZ(c.maxZ + R + ex + 0.02));
      for (let cz = z0; cz <= z1; cz++) {
        const z = minZ + (cz + 0.5) * cell;
        for (let cx = x0; cx <= x1; cx++) {
          if (blocked[cz * cols + cx]) continue;
          const x = minX + (cx + 0.5) * cell;
          const px = clamp(x, c.minX - ex, c.maxX + ex), pz = clamp(z, c.minZ - ex, c.maxZ + ex);
          const ddx = x - px, ddz = z - pz;
          if (ddx * ddx + ddz * ddz < R * R) blocked[cz * cols + cx] = 1;
        }
      }
    };
    for (const c of this.colliders) raster(c);
    this.nav = {
      cell, minX, minZ, cols, rows, blocked,
      g: new Float32Array(cols * rows), f: new Float32Array(cols * rows), parent: new Int32Array(cols * rows),
      stamp: new Uint32Array(cols * rows), closed: new Uint32Array(cols * rows), openStamp: new Uint32Array(cols * rows), searchId: 0,
    };
  }

  // Recompute the blocked state of the nav cells touched by a small world box.
  // Called when a build piece is placed, edited or destroyed, or a harvest node changes state.
  updateNavRegion(minX, maxX, minZ, maxZ) {
    const n = this.nav;
    if (!n) return;
    const R = NAV_RADIUS, cell = n.cell, cols = n.cols, rows = n.rows, pad = R + NAV_BUILD_PAD + 0.02;
    const x0 = Math.max(0, Math.floor((minX - pad - n.minX) / cell));
    const x1 = Math.min(cols - 1, Math.floor((maxX + pad - n.minX) / cell));
    const z0 = Math.max(0, Math.floor((minZ - pad - n.minZ) / cell));
    const z1 = Math.min(rows - 1, Math.floor((maxZ + pad - n.minZ) / cell));
    if (x0 > x1 || z0 > z1) return;
    const cands = [];
    // Edge cells can sit up to pad + 0.5 m outside the edited box, so query a wider collider band.
    this.eachColliderNear(minX - pad * 3, maxX + pad * 3, minZ - pad * 3, maxZ + pad * 3, (c) => {
      if (c.blocksNav && c.active && c.solid !== false && (c.minY || 0) <= EYE_LIMIT) cands.push(c);
    });
    for (let cz = z0; cz <= z1; cz++) {
      const z = n.minZ + (cz + 0.5) * cell;
      for (let cx = x0; cx <= x1; cx++) {
        const x = n.minX + (cx + 0.5) * cell;
        let blocked = 0;
        if (x < this.play.minX + 0.25 || x > this.play.maxX - 0.25 || z < this.play.minZ + 0.25 || z > this.play.maxZ - 0.25) blocked = 1;
        else {
          for (let i = 0; i < cands.length; i++) {
            const c = cands[i];
            const ex = navBuildPad(c);
            const px = clamp(x, c.minX - ex, c.maxX + ex), pz = clamp(z, c.minZ - ex, c.maxZ + ex);
            const dx = x - px, dz = z - pz;
            if (dx * dx + dz * dz < R * R) { blocked = 1; break; }
          }
        }
        n.blocked[cz * cols + cx] = blocked;
      }
    }
  }

  navIndex(cx, cz) { return cz * this.nav.cols + cx; }
  navWalkable(cx, cz) {
    const n = this.nav;
    return cx >= 0 && cz >= 0 && cx < n.cols && cz < n.rows && n.blocked[cz * n.cols + cx] === 0;
  }
  navToWorld(cx, cz) {
    const n = this.nav;
    return { x: n.minX + (cx + 0.5) * n.cell, z: n.minZ + (cz + 0.5) * n.cell };
  }
  worldToNav(x, z) {
    const n = this.nav;
    return { cx: Math.floor((x - n.minX) / n.cell), cz: Math.floor((z - n.minZ) / n.cell) };
  }
  nearestWalkable(x, z, maxRing = 14) {
    const n = this.nav;
    const { cx, cz } = this.worldToNav(x, z);
    if (this.navWalkable(cx, cz)) return { cx, cz, ...this.navToWorld(cx, cz) };
    for (let ring = 1; ring <= maxRing; ring++) {
      let best = null, bd = Infinity;
      for (let dz = -ring; dz <= ring; dz++) for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        const nx = cx + dx, nz = cz + dz;
        if (!this.navWalkable(nx, nz)) continue;
        const p = this.navToWorld(nx, nz);
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bd) { bd = d; best = { cx: nx, cz: nz, ...p }; }
      }
      if (best) return best;
    }
    return null;
  }
  isWalkableWorld(x, z) {
    const { cx, cz } = this.worldToNav(x, z);
    return this.navWalkable(cx, cz);
  }
  lineNavClear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(d / 0.3));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (!this.isWalkableWorld(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }

  findPath(sx, sz, tx, tz, maxIter = 30000) {
    const n = this.nav;
    const s = this.nearestWalkable(sx, sz, 8), g = this.nearestWalkable(tx, tz, 16);
    if (!s || !g) return [];
    if (s.cx === g.cx && s.cz === g.cz) return [{ x: g.x, z: g.z }];
    // Open-line fast path: most city routes across open ground/roads need no A* at all.
    if (this.lineNavClear(s.x, s.z, g.x, g.z)) return [{ x: g.x, z: g.z }];
    n.searchId++;
    const id = n.searchId;
    const cols = n.cols, rows = n.rows, blocked = n.blocked;
    const startIdx = s.cz * cols + s.cx, goalIdx = g.cz * cols + g.cx;
    // binary heap: parallel arrays of idx/f
    const heapI = [], heapF = [];
    const push = (idx, f) => {
      let i = heapI.length; heapI.push(idx); heapF.push(f);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heapF[p] <= f) break;
        heapI[i] = heapI[p]; heapF[i] = heapF[p]; i = p;
      }
      heapI[i] = idx; heapF[i] = f;
    };
    const pop = () => {
      const top = heapI[0];
      const li = heapI.pop(), lf = heapF.pop();
      if (heapI.length > 0) {
        let i = 0; const len = heapI.length;
        while (true) {
          let l = i * 2 + 1, r = l + 1, m = i;
          let mf = lf;
          if (l < len && heapF[l] < mf) { m = l; mf = heapF[l]; }
          if (r < len && heapF[r] < mf) { m = r; mf = heapF[r]; }
          if (m === i) break;
          heapI[i] = heapI[m]; heapF[i] = heapF[m]; i = m;
        }
        heapI[i] = li; heapF[i] = lf;
      }
      return top;
    };
    const h = (cx, cz) => {
      const dx = Math.abs(cx - g.cx), dz = Math.abs(cz - g.cz);
      return (Math.max(dx, dz) + 0.4142 * Math.min(dx, dz)) * 1.06;
    };
    n.stamp[startIdx] = id; n.g[startIdx] = 0; n.parent[startIdx] = -1;
    n.openStamp[startIdx] = id;
    push(startIdx, h(s.cx, s.cz));
    let iter = 0, found = false;
    const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
    while (heapI.length > 0 && iter++ < maxIter) {
      const cur = pop();
      if (n.closed[cur] === id) continue;
      n.closed[cur] = id;
      if (cur === goalIdx) { found = true; break; }
      const cx = cur % cols, cz = (cur / cols) | 0;
      for (const [dx, dz, cost] of DIRS) {
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue;
        const ni = nz * cols + nx;
        if (blocked[ni] || n.closed[ni] === id) continue;
        if (dx !== 0 && dz !== 0) {
          if (blocked[cz * cols + nx] || blocked[nz * cols + cx]) continue;
        }
        const ng = n.g[cur] + cost;
        if (n.stamp[ni] !== id || ng < n.g[ni]) {
          n.stamp[ni] = id; n.g[ni] = ng; n.parent[ni] = cur;
          push(ni, ng + h(nx, nz));
        }
      }
    }
    if (!found) return [];
    // Reconstruct
    const cells = [];
    let cur = goalIdx, guard = 0;
    while (cur !== -1 && guard++ < 5000) { cells.push(cur); cur = n.parent[cur]; }
    cells.reverse();
    const raw = cells.map((idx) => this.navToWorld(idx % cols, (idx / cols) | 0));
    // Smooth path with walkability line of sight. Limit look-ahead to keep long city paths cheap.
    const out = [];
    let i = 0;
    while (i < raw.length - 1) {
      let j = Math.min(raw.length - 1, i + 120);
      while (j > i + 1 && !this.lineNavClear(raw[i].x, raw[i].z, raw[j].x, raw[j].z)) j--;
      out.push(raw[j]);
      i = j;
    }
    if (raw.length === 1) out.push(raw[0]);
    return out;
  }

  // Find a free spot near (x,z) for spawning. Snaps to nav grid and verifies radius.
  findSpawnNear(x, z, radius = 0.42, maxDist = 8) {
    const best = this.nearestWalkable(x, z, Math.ceil(maxDist * 2));
    if (!best) return { x, z };
    // Check actual collision radius; walk outward from snapped cell in rings of 0.5m
    let px = best.x, pz = best.z;
    const blockedAt = (tx, tz) => this.isBlockedForSpawn(tx, tz, radius);
    if (!blockedAt(px, pz)) return { x: px, z: pz };
    // Keep widening the search while space exists; the old 2.5x cap could fall back to a blocked spot.
    for (let r = 0.5; r <= Math.max(maxDist * 4, 24); r += 0.5) {
      const n = r <= maxDist ? 16 : 24;
      for (let a = 0; a < n; a++) {
        const ang = (a / n) * Math.PI * 2 + r * 0.37;
        const tx = clamp(x + Math.cos(ang) * r, this.play.minX + radius, this.play.maxX - radius);
        const tz = clamp(z + Math.sin(ang) * r, this.play.minZ + radius, this.play.maxZ - radius);
        if (!blockedAt(tx, tz)) return { x: tx, z: tz };
      }
    }
    return { x: clamp(px, this.play.minX + radius, this.play.maxX - radius), z: clamp(pz, this.play.minZ + radius, this.play.maxZ - radius) };
  }
  isBlockedForSpawn(x, z, radius) {
    if (x < this.play.minX + radius || x > this.play.maxX - radius || z < this.play.minZ + radius || z > this.play.maxZ - radius) return true;
    const hit = this.eachColliderNear(x - radius, x + radius, z - radius, z + radius, (c) => {
      if (!c.active || !c.solid || c.minY > EYE_LIMIT) return;
      const px = clamp(x, c.minX, c.maxX), pz = clamp(z, c.minZ, c.maxZ);
      if ((x - px) ** 2 + (z - pz) ** 2 < radius * radius) return true;
    });
    if (hit) return true;
    for (const d of this.doors) {
      if (!d.collider.active) continue;
      const c = d.collider;
      if (c.minY > EYE_LIMIT) continue;
      const px = clamp(x, c.minX, c.maxX), pz = clamp(z, c.minZ, c.maxZ);
      if ((x - px) ** 2 + (z - pz) ** 2 < radius * radius) return true;
    }
    return false;
  }

  randomPointNear(x, z, radius) {
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * radius;
      const tx = x + Math.cos(a) * d, tz = z + Math.sin(a) * d;
      if (this.isWalkableWorld(tx, tz) && !this.isBlocked(tx, tz, 0.36)) return { x: tx, z: tz };
    }
    const w = this.nearestWalkable(x, z, 6);
    return w ? { x: w.x, z: w.z } : { x, z };
  }

  // -------------------------------------------------------------------------
  // Zones and spawn points
  // -------------------------------------------------------------------------
  zoneAt(x, z) {
    const zones = [
      ['lobby', -7, 7, 1, 10], ['bullpen', -19, -7, 1, 10], ['briefing', 7, 19, 1, 5.5],
      ['evidence', 7, 19, 5.5, 10], ['corridor', -19, 19, -1.8, 1], ['holding', -19, -9, -12, -2],
      ['morgue', -9, 1, -12, -2], ['armory', 1, 10, -12, -2], ['archive', 10, 19, -12, -2],
    ];
    for (const [name, x1, x2, z1, z2] of zones) if (x >= x1 && x <= x2 && z >= z1 && z <= z2) return name;
    for (const zn of this.indoorZones) if (x >= zn.x1 && x <= zn.x2 && z >= zn.z1 && z <= zn.z2) return zn.name;
    if (z > 10 && z <= 23 && Math.abs(x) <= 28) return 'plaza';
    if (z < -12 && z >= -23 && Math.abs(x) <= 28) return 'rear';
    if (x < -19 && x >= -28 && z > -12 && z < 10) return 'westAlley';
    if (x > 19 && x <= 28 && z > -12 && z < 10) return 'eastAlley';
    if (Math.abs(x) <= 28 && Math.abs(z) <= 23) return 'outside';
    if (z >= 32 && z <= 70) {
      if (x >= -28 && x <= 28) return 'crash';
      if (x < -28) return 'containerYard';
      return 'construction';
    }
    if (z <= -32 && z >= -70) {
      if (x >= -28 && x <= 28) return 'northSquare';
      if (x < -28) return z > -51 ? 'oldTown' : 'factory';
      return z > -51 ? 'trainDepot' : 'fuelDepot';
    }
    if (z > 70) return 'southRoad';
    if (z < -70) return 'northRoad';
    if (x < -81) return 'westRoad';
    if (x > 81) return 'eastRoad';
    return 'street';
  }
  isIndoors(x, z) {
    const b = MAP.building;
    if (x > b.minX + 0.3 && x < b.maxX - 0.3 && z > b.minZ + 0.3 && z < b.maxZ - 0.3) return true;
    for (const zn of this.indoorZones) if (x > zn.x1 + 0.2 && x < zn.x2 - 0.2 && z > zn.z1 + 0.2 && z < zn.z2 - 0.2) return true;
    return false;
  }
  surfaceAt(x, z) {
    const zone = this.zoneAt(x, z);
    if (!this.isIndoors(x, z)) return 'wet';
    if (['lobby', 'corridor', 'morgue', 'evidence'].includes(zone)) return 'tile';
    if (['bullpen', 'briefing', 'archive', 'hotelLobby'].includes(zone)) return 'carpet';
    return 'concrete';
  }

  buildSpawns() {
    // Full Assault team bases, plus extra fallback anchors so larger squads have room.
    this.spawnAnchors = {
      alpha: ASSAULT_BASES.alpha.anchors.map((a) => ({ ...a })),
      bravo: ASSAULT_BASES.bravo.anchors.map((a) => ({ ...a })),
    };
    // Team Deathmatch spans the whole city: precinct rooms, plaza, alleys and all six districts.
    this.tdmPOIs = [
      { x: 0, z: 6.0 }, { x: -13, z: 5.4 }, { x: 0, z: 0.0 }, { x: -14.2, z: -5.4 },
      { x: -4.0, z: -6.8 }, { x: 5.6, z: -6.4 }, { x: 15.0, z: -6.8 }, { x: 15.0, z: 3.2 },
      { x: 12.6, z: 7.8 }, { x: 0.0, z: 16.8 }, { x: 16.0, z: -17.5 }, { x: -23.2, z: 1.0 },
      { x: 23.4, z: 1.5 }, { x: -14.0, z: 17.0 }, { x: 11.0, z: 13.0 },
      { x: 0, z: 50 }, { x: -59, z: 51 }, { x: 57, z: 51 }, { x: -59, z: -41 }, { x: 58.5, z: -38.2 }, { x: 0, z: -51 },
      { x: -68, z: -61 }, { x: 67, z: -62 }, { x: 47, z: 38 }, { x: -59, z: 62 }, { x: -26, z: 27.5 }, { x: 26, z: -27.5 },
      { x: -32.5, z: -10 }, { x: 32.5, z: 12 }, { x: -85.5, z: 0 }, { x: 85.5, z: 20 },
      // Outer-city landmarks and road junctions across the full 1 km map.
      ...CAPTURE_POINTS.filter((cp) => cp.ix !== undefined).map((cp) => ({ x: cp.x, z: cp.z })),
      { x: -192, z: -192 }, { x: 192, z: 192 }, { x: -320, z: 320 }, { x: 320, z: 320 }, { x: -320, z: -320 }, { x: 320, z: -320 },
      { x: 0, z: 256 }, { x: 0, z: -256 }, { x: 256, z: 0 }, { x: -256, z: 0 },
      { x: 384, z: 384 }, { x: -384, z: 384 }, { x: 384, z: -384 }, { x: -384, z: -384 },
      { x: 0, z: 448 }, { x: 0, z: -448 }, { x: 448, z: 0 }, { x: -448, z: 0 },
      { x: -192, z: 192 }, { x: 192, z: -192 }, { x: 192, z: 64 }, { x: -192, z: -64 },
    ];
    const snapped = [];
    for (const raw of this.tdmPOIs) {
      const s = this.findSpawnNear(raw.x, raw.z, 0.36, 3);
      if (Math.hypot(s.x - raw.x, s.z - raw.z) > 6) continue;
      if (snapped.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 2.5)) continue;
      snapped.push({ x: s.x, z: s.z });
    }
    this.tdmPOIs = snapped;
  }

  // -------------------------------------------------------------------------
  // Quality + per-frame update
  // -------------------------------------------------------------------------
  setQuality(q = {}) {
    this.quality = { ...this.quality, ...q };
    this.shadowsEnabled = this.quality.shadows !== 'off';
    if (this.globalLights && this.globalLights.sun) this.globalLights.sun.castShadow = this.shadowsEnabled;
    const lighting = this.quality.lighting;
    for (const l of this.extraLights) {
      const on = lighting === 'high' || (lighting === 'medium' && l.tier === 1);
      l.light.visible = on;
    }
    const detail = this.quality.detail;
    this.detailRoot.visible = detail !== 'low';
    this.fineRoot.visible = detail === 'high';
  }

  update(dt, time) {
    this.time = time;
    // Stream outer-city chunks around the current focus (player position, or the menu camera).
    if (this.chunkManager) this.chunkManager.update(dt, time, this.focusX, this.focusZ);
    // City smoke columns drift and fade on a slow loop.
    if (this.citySmoke) {
      for (const s of this.citySmoke) {
        const k = ((time * 0.085 + s.phase) % 1 + 1) % 1;
        const vis = Math.min(1, k * 7) * (1 - k);
        s.sprite.position.set(
          s.x + Math.sin(time * 0.3 + s.phase * 9) * s.spread * k + s.drift * k,
          s.y0 + k * s.rise,
          s.z + Math.cos(time * 0.23 + s.phase * 7) * s.spread * 0.7 * k
        );
        const sc = s.scale * (0.55 + k * 1.8);
        s.sprite.scale.set(sc, sc, 1);
        s.sprite.material.opacity = s.opacity * vis;
      }
    }
    // Doors
    for (const d of this.doors) {
      if (d.openT !== d.target) {
        const step = d.speed * dt;
        if (d.openT < d.target) d.openT = Math.min(d.target, d.openT + step);
        else d.openT = Math.max(d.target, d.openT - step);
        // smooth ease visual
        const e = d.openT * d.openT * (3 - 2 * d.openT);
        d.group.rotation.y = d.openAngle * e;
        d.collider.active = d.openT < 0.62;
        if (d.openT === d.target && this.onDoorEvent) this.onDoorEvent(d, d.target === 1 ? 'opened' : 'closed');
      }
    }
    const t = time;
    // Real light flicker
    for (const f of this.flickers) {
      let k = 1;
      if (f.type === 'soft') k = 0.9 + 0.1 * Math.sin(t * 1.7 + f.seed) * Math.sin(t * 0.53 + f.seed * 2.1);
      else if (f.type === 'bad') {
        k = 0.86 + 0.14 * Math.sin(t * 2.2 + f.seed);
        const burst = Math.sin(t * 0.83 + f.seed) * Math.sin(t * 2.07 + f.seed * 1.7);
        if (burst > 0.42) k *= 0.18 + 0.5 * Math.abs(Math.sin(t * 23 + f.seed * 3) * Math.sin(t * 7.1 + f.seed));
        else k *= 0.86 + 0.14 * Math.abs(Math.sin(t * 15.3 + f.seed));
      } else if (f.type === 'pulse') {
        k = 0.72 + 0.28 * Math.sin(t * 1.3 + f.seed);
      } else if (f.type === 'alarm') {
        k = 0.55 + 0.45 * Math.pow(Math.abs(Math.sin(t * 2.6 + f.seed)), 3);
      }
      if (f.light) f.light.intensity = f.base * k;
      if (f.mat) f.mat.color.setRGB(f.color.r * (0.5 + 0.5 * k), f.color.g * (0.5 + 0.5 * k), f.color.b * (0.5 + 0.5 * k));
      if (f.glows) for (const g of f.glows) if (g && g.material) g.material.opacity = g.userData.baseOpacity * k;
    }
    for (const f of this.fakeFlickers) {
      let k = 0.85 + 0.15 * Math.sin(t * 3.1 + f.seed) * Math.sin(t * 1.3 + f.seed * 2);
      if (f.type === 'bad') {
        const burst = Math.sin(t * 0.71 + f.seed) * Math.sin(t * 1.93 + f.seed * 2.2);
        if (burst > 0.35) k *= 0.1 + 0.65 * Math.abs(Math.sin(t * 27 + f.seed * 4));
      } else if (f.type === 'alarm') {
        k = 0.4 + 0.6 * Math.pow(Math.abs(Math.sin(t * 2.4 + f.seed)), 4);
      }
      if (f.mat) f.mat.color.setRGB(f.color.r * k + 0.02, f.color.g * k + 0.02, f.color.b * k + 0.02);
      if (f.glows) for (const g of f.glows) if (g && g.material) g.material.opacity = g.userData.baseOpacity * k;
    }
    // Emergency beacons (red/blue alternating)
    if (this.beaconLight) {
      const ph = (t * 2.15) % 1;
      const isRed = ph < 0.5;
      const pulse = Math.pow(Math.abs(Math.sin(ph * Math.PI * 2)), 1.5);
      const k = 0.25 + 0.75 * pulse;
      const c = isRed ? [1.0, 0.14, 0.1] : [0.12, 0.42, 1.0];
      this.beaconLight.color.setRGB(c[0], c[1], c[2]);
      this.beaconLight.intensity = 42 * k;
      for (const b of this.beacons) {
        const active = b.color === 'red' ? isRed : !isRed;
        b.mat.color.setRGB(c[0] * (active ? 0.7 + k : 0.08), c[1] * (active ? 0.7 + k : 0.08), c[2] * (active ? 0.7 + k : 0.08));
        if (b.glow) b.glow.material.opacity = b.baseOpacity * (active ? 0.3 + k : 0.04);
      }
    }
    // Sync flicker / beacon opacity into the batched glow point cloud.
    if (this._glowBatch) {
      const { entries, attr, ops } = this._glowBatch;
      let dirty = false;
      for (let i = 0; i < entries.length; i++) {
        const s = entries[i];
        const o = s.visible ? s.material.opacity : 0;
        if (ops[i] !== o) { ops[i] = o; attr.array[i] = o; dirty = true; }
      }
      if (dirty) attr.needsUpdate = true;
    }
  }
}
