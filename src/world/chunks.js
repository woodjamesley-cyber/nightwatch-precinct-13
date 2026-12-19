// Streamed outer-city chunks for Calder City (1 km x 1 km).
// Every 64 m cell outside the core precinct has a deterministic plan. Only cells in
// view (radius 2 chunks) are built into merged meshes and colliders; cells more than
// 3 chunks away are disposed until the player returns.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../utils.js';
import { applyPBR } from '../pbr.js';
import {
  CITY_BOUNDS, CHUNK_SIZE, CORE_HALF, CHUNK_VIEW_RADIUS, CHUNK_KEEP_RADIUS, CAPTURE_POINTS, CITY_ROADS,
} from './citydata.js';

const HALF = (CITY_BOUNDS.maxX - CITY_BOUNDS.minX) / 2; // 512
const GRID = Math.round((CITY_BOUNDS.maxX - CITY_BOUNDS.minX) / CHUNK_SIZE); // 16
const CORE_MIN = Math.round((HALF - CORE_HALF) / CHUNK_SIZE); // 6
const CORE_MAX = CORE_MIN + Math.round((CORE_HALF * 2) / CHUNK_SIZE) - 1; // 9

const LANDMARKS = {
  '1,1': { name: 'MERIDIAN UNIVERSITY', theme: 'campus' },
  '14,1': { name: 'MERCY GENERAL HOSPITAL', theme: 'hospital' },
  '14,14': { name: 'LIBERTY PARK', theme: 'park' },
  '1,14': { name: 'SOUTHGATE ARENA', theme: 'arena' },
  '4,1': { name: 'NORTH MARKET', theme: 'commercial' },
  '11,1': { name: 'CIVIC CENTER', theme: 'commercial' },
  '1,5': { name: 'WESTGATE RAILYARD', theme: 'industrial' },
  '14,5': { name: 'FINANCIAL DISTRICT', theme: 'downtown' },
  '1,10': { name: 'FOUNDRY WORKS', theme: 'industrial' },
  '14,10': { name: 'EASTSIDE GALLERIA', theme: 'commercial' },
  '4,14': { name: 'SOUTH MARKET', theme: 'commercial' },
  '11,14': { name: 'CALDER GARDENS', theme: 'residential' },
  '3,4': { name: 'CALDER TECH COLLEGE', theme: 'campus' },
  '12,12': { name: 'ST. ANNE CLINIC', theme: 'hospital' },
  '12,1': { name: 'NORTHGATE TOWERS', theme: 'downtown' },
  '3,12': { name: 'HARBOR WORKS', theme: 'industrial' },
};

const FLAG_BY_CELL = {};
for (const cp of CAPTURE_POINTS) if (cp.ix !== undefined) FLAG_BY_CELL[`${cp.ix},${cp.iz}`] = cp;

export const HARVEST_TYPES = {
  tree: { label: 'OAK TREE', resource: 'wood', hp: 100, gain: 12, bonus: 18, name: 'OAK TREE' },
  crate: { label: 'SUPPLY CRATE', resource: 'wood', hp: 70, gain: 10, bonus: 14, name: 'SUPPLY CRATE' },
  brick: { label: 'BRICK PALLET', resource: 'brick', hp: 120, gain: 9, bonus: 16, name: 'BRICK PALLET' },
  scrap: { label: 'SCRAP METAL', resource: 'metal', hp: 140, gain: 11, bonus: 20, name: 'SCRAP METAL' },
};

const STYLE = {
  brick: { wall: 'wallBrickWarm', trim: 'trimCream', roof: 'roofTerracotta', awning: 'awningRed', tile: 3.0, lit: 0.22, accent: 'awningGold' },
  concrete: { wall: 'wallConcreteCream', trim: 'trimBlue', roof: 'roofGravel', awning: 'awningBlue', tile: 3.2, lit: 0.18, accent: 'awningTeal' },
  plaster: { wall: 'wallPlasterCream', trim: 'trimGold', roof: 'roofCream', awning: 'awningTeal', tile: 3.0, lit: 0.24, accent: 'awningRed' },
  dark: { wall: 'wallDarkBlue', trim: 'trimCream', roof: 'roofBlue', awning: 'awningGold', tile: 3.4, lit: 0.26, accent: 'awningBlue' },
  glass: { wall: 'wallGlassBlue', trim: 'trimWhite', roof: 'roofMetal', awning: 'awningBlue', tile: 3.6, lit: 0.3, accent: 'awningGold' },
  teal: { wall: 'wallTeal', trim: 'trimCream', roof: 'roofTeal', awning: 'awningGold', tile: 3.4, lit: 0.28, accent: 'awningRed' },
  industrial: { wall: 'wallIndustrial', trim: 'trimBlue', roof: 'roofMetal', awning: 'awningGold', tile: 3.0, lit: 0.1, accent: 'hazardYellow' },
  hospital: { wall: 'wallHospital', trim: 'trimBlue', roof: 'roofCream', awning: 'awningTeal', tile: 3.4, lit: 0.3, accent: 'awningBlue' },
  campus: { wall: 'wallCampus', trim: 'trimCream', roof: 'roofTerracotta', awning: 'awningBlue', tile: 3.0, lit: 0.28, accent: 'awningGold' },
};

function hashSeed(ix, iz, salt = 0) {
  let h = (ix * 73856093) ^ (iz * 19349663) ^ (salt * 83492791);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return (h ^ (h >>> 16)) >>> 0;
}

function tileBoxGeo(w, h, d, tile = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (tile > 0) {
    const uv = g.attributes.uv;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, uv.getX(idx) * (dims[f][0] / tile), uv.getY(idx) * (dims[f][1] / tile));
    }
    uv.needsUpdate = true;
  }
  return g;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}

export class ChunkManager {
  constructor(map) {
    this.map = map;
    this.scene = map.scene;
    this.M = map.M;
    this.root = new THREE.Group();
    this.root.name = 'chunks';
    this.scene.add(this.root);
    // The map owns the core lights; keep them in the scene even when the core root hides.
    this.scene.add(map.lightRoot);
    this.plans = new Map();
    this.loaded = new Map();
    this.pending = [];
    this.lastCell = null;
    this.initialized = false;
    this.loadAcc = 0;
    this.stats = {
      loads: 0, unloads: 0, lastLoadMs: 0, avgLoadMs: 0, maxLoadMs: 0, lastUnloadMs: 0,
      plansMs: 0, draws: 0, active: 0, pending: 0, lastUpdateMs: 0,
    };
    this._initMaterials();
    this._initHarvestAssets();
    this._initSignCache();
    const t0 = performance.now();
    this._buildPlans();
    this.stats.plansMs = performance.now() - t0;
    // Permanent base slab under the whole 1 km city. Clone the asphalt material with a
    // 130x tiled map so the 1040 m slab shows crisp 8 m tiles instead of one stretched texture.
    const roadMat = this.mat('asphalt');
    const baseMat = roadMat.clone();
    if (roadMat.map) {
      baseMat.map = roadMat.map.clone();
      baseMat.map.wrapS = baseMat.map.wrapT = THREE.RepeatWrapping;
      baseMat.map.repeat.set(130, 130);
      baseMat.map.needsUpdate = true;
    }
    const base = new THREE.Mesh(new THREE.BoxGeometry(1040, 0.08, 1040), baseMat);
    base.position.set(0, -0.06, 0);
    base.receiveShadow = true;
    base.matrixAutoUpdate = false; base.updateMatrix();
    this.ground = base;
    this.scene.add(base);
    // The core root is separate from the streamed outer chunks.
    this.coreVisible = true;
    // Harvestable resources inside the core precinct so building can start near spawn.
    this._addCoreHarvestables();
    // Every outer static collider and harvest-node collider stays active for the whole
    // match, so bots, vehicles and bullets respect outer buildings even when unloaded.
    this._addOuterColliders();
  }

  _addCoreHarvestables() {
    this.coreNodes = [];
    const map = this.map, rnd = mulberry32(0xC0FFEE);
    const roadClear = (x, z, pad) => {
      for (const r of Object.values(CITY_ROADS)) {
        if (x > r.x1 - pad && x < r.x2 + pad && z > r.z1 - pad && z < r.z2 + pad) return false;
      }
      return true;
    };
    const free = (x, z, rx, rz, margin) => {
      if (Math.abs(x) > CORE_HALF - 8 || Math.abs(z) > CORE_HALF - 8) return false;
      for (const c of CAPTURE_POINTS) if (c.ix === undefined && Math.hypot(x - c.x, z - c.z) < 8.5) return false;
      for (const c of map.colliders) {
        if (!c.active || (c.minY || 0) > 2.2) continue;
        if (x + rx + margin > c.minX && x - rx - margin < c.maxX && z + rz + margin > c.minZ && z - rz - margin < c.maxZ) return false;
      }
      for (const d of map.doors) {
        const c = d.collider;
        if (c && c.active && x + rx + margin > c.minX && x - rx - margin < c.maxX && z + rz + margin > c.minZ && z - rz - margin < c.maxZ) return false;
      }
      return true;
    };
    const dims = { tree: [0.55, 0.55, 3.2], crate: [0.66, 0.66, 1.0], brick: [0.95, 0.62, 1.2], scrap: [1.5, 0.85, 1.45] };
    const wanted = [
      { type: 'crate', near: [0, 6], maxD: 26 }, { type: 'brick', near: [0, 6], maxD: 32 }, { type: 'tree', near: [0, 6], maxD: 36 },
      { type: 'crate', near: [0, 50], maxD: 30 }, { type: 'brick', near: [-59, 51], maxD: 26 }, { type: 'scrap', near: [58, 51], maxD: 30 },
      { type: 'crate', near: [-59, -41], maxD: 26 }, { type: 'scrap', near: [58, -38], maxD: 26 }, { type: 'tree', near: [0, -51], maxD: 28 },
      { type: 'brick', near: [0, 74], maxD: 24 }, { type: 'scrap', near: [-85, -74], maxD: 26 }, { type: 'tree', near: [85, 74], maxD: 26 },
      { type: 'crate', near: [-85, 74], maxD: 26 }, { type: 'tree', near: [-85, -27], maxD: 24 }, { type: 'scrap', near: [85, -74], maxD: 24 },
    ];
    for (const w of wanted) {
      const [rx, rz, h] = dims[w.type];
      let spot = null;
      for (let i = 0; i < 240 && !spot; i++) {
        const ang = rnd() * Math.PI * 2, rad = 7 + rnd() * (w.maxD - 7);
        const x = w.near[0] + Math.cos(ang) * rad, z = w.near[1] + Math.sin(ang) * rad;
        if (!roadClear(x, z, 2.2 + Math.max(rx, rz))) continue;
        if (!free(x, z, rx, rz, 1.2)) continue;
        spot = { x, z };
      }
      if (!spot) continue;
      const def = HARVEST_TYPES[w.type];
      const mesh = new THREE.Mesh(this.harvestGeo[w.type], this.harvestMats[w.type]);
      const ry = rnd() * Math.PI * 2;
      mesh.position.set(spot.x, 0.04, spot.z); mesh.rotation.y = ry;
      mesh.castShadow = true; mesh.receiveShadow = true;
      map.root.add(mesh);
      const col = { minX: spot.x - rx, maxX: spot.x + rx, minZ: spot.z - rz, maxZ: spot.z + rz, minY: 0, maxY: h, tag: 'resource', active: true, solid: true, blocksNav: true };
      const node = {
        type: w.type, def, name: def.name, resource: def.resource, hp: def.hp, maxHp: def.hp, gain: def.gain, bonus: def.bonus,
        x: spot.x, z: spot.z, y: 0, h, mesh, collider: col, chunkId: null, dead: false, hitT: 0, baseScale: 1, baseRy: ry, core: true,
      };
      col.node = node;
      map.colliders.push(col);
      this.coreNodes.push(node);
    }
    this.map.markCollidersDirty?.();
  }

  _addOuterColliders() {
    for (const [id, plan] of this.plans) {
      const list = [];
      for (const pc of plan.colliders) {
        const c = { ...pc, active: true, solid: pc.solid !== false, blocksNav: pc.blocksNav !== false, __owner: id, __outer: true };
        list.push(c);
        this.map.colliders.push(c);
      }
      for (const h of plan.harvestables) {
        const col = {
          minX: h.x - h.hx, maxX: h.x + h.hx, minZ: h.z - h.hz, maxZ: h.z + h.hz, minY: 0, maxY: h.h,
          tag: 'resource', active: true, solid: true, blocksNav: true, __owner: id, __outer: true,
        };
        h._col = col;
        list.push(col);
        this.map.colliders.push(col);
      }
      plan.runtimeColliders = list;
    }
    this.map.markCollidersDirty?.();
  }

  _initMaterials() {
    const M = this.M;
    const tex = this.map.texPack.tex;
    const std = (o) => new THREE.MeshStandardMaterial(o);
    this.custom = {
      // ---- ground ----
      grass: std({ map: tex.fabric, color: 0x74b84e, roughness: 0.96, metalness: 0 }),
      park: std({ map: tex.fabric, color: 0x6fbd52, roughness: 0.96, metalness: 0 }),
      sidewalk: std({ map: tex.concrete, color: 0xe4dccb, roughness: 0.9, metalness: 0.02 }),
      lotPlaza: std({ map: tex.concrete, color: 0xeadcc2, roughness: 0.88, metalness: 0.02 }),
      lotAsphalt: std({ map: tex.asphalt, color: 0xa3afbd, roughness: 0.86, metalness: 0.05 }),
      lotCommercial: std({ map: tex.concreteDark, color: 0xdcd0bc, roughness: 0.88, metalness: 0.02 }),
      lotResidential: std({ map: tex.concreteDark, color: 0xcfc7b6, roughness: 0.9, metalness: 0.02 }),
      lane: std({ color: 0xfff0b8, roughness: 0.8, metalness: 0.04, emissive: 0x4a3a10, emissiveIntensity: 0.12 }),
      // ---- foliage ----
      leaf: std({ color: 0x3f9a4a, roughness: 0.95, metalness: 0 }),
      leaf2: std({ color: 0x66bd5c, roughness: 0.95, metalness: 0 }),
      leafBright: std({ color: 0x86d96c, roughness: 0.95, metalness: 0 }),
      leafDeep: std({ color: 0x2f7f48, roughness: 0.95, metalness: 0 }),
      hedge: std({ color: 0x4fa653, roughness: 0.95, metalness: 0 }),
      pond: std({ color: 0x2aa7d6, roughness: 0.12, metalness: 0.35, emissive: 0x0b4a66, emissiveIntensity: 0.35 }),
      rust: std({ color: 0xb86a3e, roughness: 0.82, metalness: 0.4 }),
      // ---- harvest nodes ----
      nodeWood: std({ map: tex.wood, color: 0xe0aa66, roughness: 0.8, metalness: 0.02 }),
      nodeBrick: std({ map: tex.brick, color: 0xe6bea0, roughness: 0.9, metalness: 0 }),
      nodeMetal: std({ map: tex.metal, color: 0xdbe4ee, roughness: 0.38, metalness: 0.72 }),
      nodeLeaf: std({ color: 0x5cbb5e, roughness: 0.95, metalness: 0 }),
      nodeTrunk: std({ map: tex.wood, color: 0x8f6a46, roughness: 0.88, metalness: 0.02 }),
      // ---- flags ----
      flagAmber: std({ color: 0xffc233, roughness: 0.5, metalness: 0.1, emissive: 0x8a4a00, emissiveIntensity: 0.35, side: THREE.DoubleSide }),
      flagWhite: std({ color: 0xfff8e8, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide }),
      // ---- colorful facades ----
      wallBrickWarm: std({ map: tex.brick, color: 0xffd8bf, roughness: 0.88, metalness: 0.02 }),
      wallBrickRed: std({ map: tex.brick, color: 0xffc4a8, roughness: 0.88, metalness: 0.02 }),
      wallConcreteCream: std({ map: tex.concrete, color: 0xfff1d6, roughness: 0.86, metalness: 0.02 }),
      wallConcreteCool: std({ map: tex.concrete, color: 0xd7e8ff, roughness: 0.86, metalness: 0.02 }),
      wallPlasterCream: std({ map: tex.plaster, color: 0xfff2d2, roughness: 0.88, metalness: 0.02 }),
      wallPlasterPeach: std({ map: tex.plaster, color: 0xffd7b5, roughness: 0.88, metalness: 0.02 }),
      wallPlasterSky: std({ map: tex.plaster, color: 0xcfe8ff, roughness: 0.88, metalness: 0.02 }),
      wallTeal: std({ map: tex.metalPainted, color: 0x5fd0d8, roughness: 0.62, metalness: 0.22 }),
      wallBlue: std({ map: tex.metalPainted, color: 0x5f9df2, roughness: 0.62, metalness: 0.22 }),
      wallGlassBlue: std({ map: tex.metalPainted, color: 0x6fb6e8, roughness: 0.5, metalness: 0.3 }),
      wallDarkBlue: std({ map: tex.concreteDark, color: 0x8fa6d8, roughness: 0.78, metalness: 0.08 }),
      wallIndustrial: std({ map: tex.corrugated, color: 0xd7e2ea, roughness: 0.68, metalness: 0.22 }),
      wallHospital: std({ map: tex.concrete, color: 0xf4f8ff, roughness: 0.84, metalness: 0.02 }),
      wallCampus: std({ map: tex.brick, color: 0xffe0c2, roughness: 0.88, metalness: 0.02 }),
      // ---- trim / roofs ----
      trimCream: std({ map: tex.concrete, color: 0xfff4dc, roughness: 0.82, metalness: 0.02 }),
      trimBlue: std({ map: tex.metalPainted, color: 0x4f8fe8, roughness: 0.55, metalness: 0.25 }),
      trimGold: std({ map: tex.metalPainted, color: 0xffc84a, roughness: 0.5, metalness: 0.35 }),
      trimWhite: std({ color: 0xfff8ec, roughness: 0.8, metalness: 0.02 }),
      roofGravel: std({ map: tex.concreteDark, color: 0xb8b2a4, roughness: 0.92, metalness: 0.02 }),
      roofBlue: std({ map: tex.metalPainted, color: 0x4f8fe8, roughness: 0.55, metalness: 0.3 }),
      roofTeal: std({ map: tex.metalPainted, color: 0x3fb8b8, roughness: 0.55, metalness: 0.3 }),
      roofTerracotta: std({ map: tex.brick, color: 0xf08a5a, roughness: 0.82, metalness: 0.04 }),
      roofCream: std({ map: tex.concrete, color: 0xf0e2c4, roughness: 0.88, metalness: 0.02 }),
      roofGreen: std({ map: tex.metalPainted, color: 0x5fae6a, roughness: 0.6, metalness: 0.2 }),
      roofMetal: std({ map: tex.metal, color: 0xcbd6e0, roughness: 0.45, metalness: 0.55 }),
      roofVent: std({ color: 0xb8c4d0, roughness: 0.5, metalness: 0.5 }),
      solar: std({ color: 0x1f4f9a, roughness: 0.22, metalness: 0.55, emissive: 0x0a1f4a, emissiveIntensity: 0.25 }),
      solarFrame: std({ color: 0xd9e2ec, roughness: 0.4, metalness: 0.6 }),
      // ---- awnings / planters / flowers ----
      awningRed: std({ color: 0xe8483e, roughness: 0.72, metalness: 0.04 }),
      awningBlue: std({ color: 0x2f7fe8, roughness: 0.72, metalness: 0.04 }),
      awningGold: std({ color: 0xffb52e, roughness: 0.72, metalness: 0.04 }),
      awningTeal: std({ color: 0x2fb8b0, roughness: 0.72, metalness: 0.04 }),
      awningWhite: std({ color: 0xfff6e6, roughness: 0.72, metalness: 0.04 }),
      planter: std({ map: tex.concrete, color: 0xe6d8bd, roughness: 0.88, metalness: 0.02 }),
      flowerRed: std({ color: 0xff5a5a, roughness: 0.8, metalness: 0.02 }),
      flowerYellow: std({ color: 0xffd84a, roughness: 0.8, metalness: 0.02 }),
      flowerPink: std({ color: 0xff8ac2, roughness: 0.8, metalness: 0.02 }),
      flowerPurple: std({ color: 0xb07aff, roughness: 0.8, metalness: 0.02 }),
      // ---- clean windows ----
      glassClean: std({ color: 0x8fd4ff, roughness: 0.12, metalness: 0.55, emissive: 0x1a4a6a, emissiveIntensity: 0.25 }),
      glassWarm: std({ color: 0xffd27a, roughness: 0.2, metalness: 0.2, emissive: 0xffa63a, emissiveIntensity: 0.55 }),
      glassCool: std({ color: 0x9fe0ff, roughness: 0.2, metalness: 0.2, emissive: 0x4aa6e8, emissiveIntensity: 0.45 }),
      // ---- bright cars ----
      carRed: std({ color: 0xe8483e, roughness: 0.36, metalness: 0.45 }),
      carBlue: std({ color: 0x2f7fe8, roughness: 0.36, metalness: 0.45 }),
      carYellow: std({ color: 0xffc233, roughness: 0.36, metalness: 0.45 }),
      carTeal: std({ color: 0x2fb8b0, roughness: 0.36, metalness: 0.45 }),
      carWhite: std({ color: 0xf4f2ea, roughness: 0.38, metalness: 0.35 }),
      carOrange: std({ color: 0xff8a2e, roughness: 0.36, metalness: 0.45 }),
      carGreen: std({ color: 0x55b86a, roughness: 0.36, metalness: 0.45 }),
      lampGlow: std({ color: 0xfff0b0, roughness: 0.3, metalness: 0.1, emissive: 0xffc84a, emissiveIntensity: 1.1 }),
    };
    // CC0 Poly Haven PBR maps for outer-city ground, harvest nodes and building facades.
    const C = this.custom;
    applyPBR(C.grass, 'grass', 4, 4, { color: 0xffffff, normalScale: 0.8, roughness: 1.0 });
    applyPBR(C.park, 'grass', 4, 4, { color: 0xe8ffd8, normalScale: 0.8, roughness: 1.0 });
    applyPBR(C.sidewalk, 'concrete', 2, 2, { color: 0xe4dccb, normalScale: 0.7, roughness: 1.0 });
    applyPBR(C.lotPlaza, 'concrete', 2, 2, { color: 0xeadcc2, normalScale: 0.7, roughness: 1.0 });
    applyPBR(C.lotAsphalt, 'asphalt', 2, 2, { color: 0xa3afbd, normalScale: 0.8, roughness: 1.0 });
    applyPBR(C.lotCommercial, 'concrete', 2, 2, { color: 0xdcd0bc, normalScale: 0.7, roughness: 1.0 });
    applyPBR(C.lotResidential, 'concrete', 2, 2, { color: 0xcfc7b6, normalScale: 0.7, roughness: 1.0 });
    applyPBR(C.nodeWood, 'wood', 2, 2, { color: 0xe0aa66, normalScale: 0.8, roughness: 1.0 });
    applyPBR(C.nodeBrick, 'brick', 2, 2, { color: 0xe6bea0, normalScale: 0.9, roughness: 1.0 });
    applyPBR(C.nodeMetal, 'metal', 2, 2, { color: 0xdbe4ee, normalScale: 0.6, roughness: 1.0, metalness: 0.72 });
    applyPBR(C.nodeTrunk, 'wood', 2, 2, { color: 0x8f6a46, normalScale: 0.8, roughness: 1.0 });
    applyPBR(C.wallBrickWarm, 'brick', 1, 1, { color: 0xffd8bf, normalScale: 0.9, roughness: 1.0 });
    applyPBR(C.wallBrickRed, 'brick', 1, 1, { color: 0xffc4a8, normalScale: 0.9, roughness: 1.0 });
    applyPBR(C.wallConcreteCream, 'concrete', 1, 1, { color: 0xfff1d6, normalScale: 0.8, roughness: 1.0 });
    applyPBR(C.wallConcreteCool, 'concrete', 1, 1, { color: 0xd7e8ff, normalScale: 0.8, roughness: 1.0 });
    applyPBR(C.wallPlasterCream, 'plaster', 1, 1, { color: 0xfff2d2, normalScale: 0.8, roughness: 1.0 });
    applyPBR(C.wallPlasterPeach, 'plaster', 1, 1, { color: 0xffd7b5, normalScale: 0.8, roughness: 1.0 });
    applyPBR(C.wallPlasterSky, 'plaster', 1, 1, { color: 0xcfe8ff, normalScale: 0.8, roughness: 1.0 });
    for (const k of ['wallTeal', 'wallBlue', 'wallGlassBlue']) applyPBR(C[k], { nor: 'metal', rough: 'metal' }, 1, 1, { normalScale: 0.5, roughness: 1.0 });
    applyPBR(C.wallDarkBlue, 'concrete', 1, 1, { color: 0x8fa6d8, normalScale: 0.8, roughness: 1.0 });
    applyPBR(C.wallIndustrial, 'corrugated', 1, 1, { color: 0xd7e2ea, normalScale: 0.9, roughness: 1.0, metalness: 0.4 });
    applyPBR(C.wallHospital, 'concrete', 1, 1, { color: 0xf4f8ff, normalScale: 0.8, roughness: 1.0 });
    // Material lookup by short plan key.
    this.matTable = {
      asphalt: M.asphalt, concrete: M.concrete, concreteDark: M.concreteDark, concreteWall: M.concreteWall,
      plaster: M.plaster, plasterDark: M.plasterDark, brick: M.brick, metal: M.metal, metalBlack: M.metalBlack,
      metalWhite: M.metalWhite, metalPainted: M.metalPainted, corrugated: M.corrugated, wood: M.wood,
      woodDark: M.woodDark, glassDark: M.glassDark, glassLitWarm: M.glassLitWarm, glassLitRed: M.glassLitRed,
      rubber: M.rubber, plasticRed: M.plasticRed, plasticBlue: M.plasticBlue, plasticDark: M.plasticDark,
      plasticWhite: M.plasticWhite, plasticTan: M.plasticTan, orange: M.orange, hazardYellow: M.hazardYellow,
      blueTarp: M.blueTarp, cardboard: M.cardboard, emitWarm: M.emitWarm, emitCool: M.emitCool, emitRed: M.emitRed,
      emitAmber: M.emitAmber, emitGreen: M.emitGreen, white: M.white, fabricTan: M.fabricTan, ceiling: M.ceiling,
      ...this.custom,
    };
  }

  mat(key) { return this.matTable[key] || this.M.concrete; }

  _initSignCache() {
    this.signMats = new Map();
  }

  _signMat(text, accent = '#f2b705') {
    const key = `${text}|${accent}`;
    let m = this.signMats.get(key);
    if (m) return m;
    const w = 768, h = 192, c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#1f5fb8'); bgGrad.addColorStop(1, '#123a78');
    ctx.fillStyle = bgGrad; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(0, 0, w, h * 0.42);
    ctx.strokeStyle = accent; ctx.lineWidth = 6; roundRect(ctx, 8, 8, w - 16, h - 16, 14); ctx.stroke();
    ctx.fillStyle = accent; ctx.fillRect(26, h - 38, w - 52, 5);
    ctx.fillStyle = '#f3f0e6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let size = 92; ctx.font = `800 ${size}px "Barlow Condensed", "Arial Narrow", Impact, sans-serif`;
    while (ctx.measureText(text).width > w - 90 && size > 36) { size -= 4; ctx.font = `800 ${size}px "Barlow Condensed", "Arial Narrow", Impact, sans-serif`; }
    ctx.fillText(text, w / 2, h / 2 - 12);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.02, toneMapped: false });
    this.signMats.set(key, m);
    return m;
  }

  _initHarvestAssets() {
    const G = {};
    const part = (geo, x, y, z, ry = 0) => { const g = geo.clone(); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };
    // Tree: trunk + three faceted leaf masses (two material groups).
    {
      const trunk = mergeGeometries([
        part(new THREE.CylinderGeometry(0.26, 0.4, 2.9, 7), 0, 1.45, 0),
        part(new THREE.CylinderGeometry(0.11, 0.16, 1.1, 5), -0.55, 2.65, 0, 0.5),
        part(new THREE.CylinderGeometry(0.11, 0.16, 1.1, 5), 0.5, 2.7, 0.2, -0.4),
      ], false);
      const leaves = mergeGeometries([
        part(new THREE.IcosahedronGeometry(1.55, 1), 0, 3.75, 0),
        part(new THREE.IcosahedronGeometry(1.15, 1), -1.15, 3.25, 0.25),
        part(new THREE.IcosahedronGeometry(1.1, 1), 1.1, 3.3, -0.2),
        part(new THREE.IcosahedronGeometry(0.95, 1), 0.15, 4.65, 0.1),
      ], false);
      // Polyhedron leaves are non-indexed while cylinders are indexed; normalise before merging groups.
      const trunkNI = trunk.toNonIndexed(), leavesNI = leaves.toNonIndexed();
      const geo = mergeGeometries([trunkNI, leavesNI], true);
      trunk.dispose(); leaves.dispose(); trunkNI.dispose(); leavesNI.dispose();
      G.tree = geo;
    }
    // Wooden supply crate with cross braces.
    G.crate = mergeGeometries([
      part(new THREE.BoxGeometry(1.05, 0.86, 1.05), 0, 0.45, 0),
      part(new THREE.BoxGeometry(1.12, 0.12, 1.12), 0, 0.12, 0),
      part(new THREE.BoxGeometry(1.12, 0.12, 1.12), 0, 0.82, 0),
      part(new THREE.BoxGeometry(0.14, 0.92, 1.1), -0.3, 0.46, 0),
      part(new THREE.BoxGeometry(0.14, 0.92, 1.1), 0.3, 0.46, 0),
    ], false);
    // Brick pallet: stacked pallets of bricks.
    G.brick = mergeGeometries([
      part(new THREE.BoxGeometry(1.65, 0.42, 1.0), 0, 0.24, 0),
      part(new THREE.BoxGeometry(1.65, 0.42, 1.0), 0, 0.68, 0),
      part(new THREE.BoxGeometry(1.25, 0.36, 0.95), 0.1, 1.08, 0),
      part(new THREE.BoxGeometry(1.72, 0.08, 1.06), 0, 0.04, 0),
    ], false);
    // Scrap car: body, cabin, wheels (rust + metal groups).
    {
      const body = mergeGeometries([
        part(new THREE.BoxGeometry(2.55, 0.62, 1.35), 0, 0.62, 0),
        part(new THREE.BoxGeometry(1.45, 0.52, 1.22), -0.15, 1.16, 0),
        part(new THREE.BoxGeometry(0.55, 0.42, 1.3), 0.95, 0.98, 0.04, 0.08),
        part(new THREE.BoxGeometry(2.6, 0.16, 1.4), 0, 0.32, 0),
      ], false);
      const trim = mergeGeometries([
        part(new THREE.BoxGeometry(0.6, 0.6, 0.26), -0.8, 0.34, 0.62),
        part(new THREE.BoxGeometry(0.6, 0.6, 0.26), 0.8, 0.34, 0.62),
        part(new THREE.BoxGeometry(0.6, 0.6, 0.26), -0.8, 0.34, -0.62),
        part(new THREE.BoxGeometry(0.6, 0.6, 0.26), 0.8, 0.34, -0.62),
        part(new THREE.BoxGeometry(0.5, 0.36, 0.5), 1.45, 0.52, 0.25, 0.25),
      ], false);
      const bodyNI = body.toNonIndexed(), trimNI = trim.toNonIndexed();
      const geo = mergeGeometries([bodyNI, trimNI], true);
      body.dispose(); trim.dispose(); bodyNI.dispose(); trimNI.dispose();
      G.scrap = geo;
    }
    this.harvestGeo = G;
    this.harvestMats = {
      tree: [this.custom.nodeTrunk, this.custom.nodeLeaf],
      crate: this.custom.nodeWood,
      brick: this.custom.nodeBrick,
      scrap: [this.custom.rust, this.custom.nodeMetal],
    };
  }

  // ---------------------------------------------------------------- streaming
  cellOf(x, z) {
    return {
      ix: Math.max(0, Math.min(GRID - 1, Math.floor((x - CITY_BOUNDS.minX) / CHUNK_SIZE))),
      iz: Math.max(0, Math.min(GRID - 1, Math.floor((z - CITY_BOUNDS.minZ) / CHUNK_SIZE))),
    };
  }
  isCoreCell(ix, iz) { return ix >= CORE_MIN && ix <= CORE_MAX && iz >= CORE_MIN && iz <= CORE_MAX; }
  cellId(ix, iz) { return `${ix},${iz}`; }

  _buildPlans() {
    for (let iz = 0; iz < GRID; iz++) for (let ix = 0; ix < GRID; ix++) {
      if (this.isCoreCell(ix, iz)) continue;
      const id = this.cellId(ix, iz);
      this.plans.set(id, this._planChunk(ix, iz, id));
    }
  }

  _viewCells(px, pz) {
    const p = this.cellOf(px, pz);
    const out = [];
    for (let dz = -CHUNK_VIEW_RADIUS; dz <= CHUNK_VIEW_RADIUS; dz++) for (let dx = -CHUNK_VIEW_RADIUS; dx <= CHUNK_VIEW_RADIUS; dx++) {
      const ix = p.ix + dx, iz = p.iz + dz;
      if (ix < 0 || iz < 0 || ix >= GRID || iz >= GRID) continue;
      if (this.isCoreCell(ix, iz)) continue;
      out.push({ ix, iz, d: dx * dx + dz * dz });
    }
    out.sort((a, b) => a.d - b.d || a.iz - b.iz || a.ix - b.ix);
    return { pc: p, list: out };
  }

  stream(px, pz, dt = 0.016, force = false) {
    const t0 = performance.now();
    const pc = this.cellOf(px, pz);
    const same = this.initialized && this.lastCell && this.lastCell.ix === pc.ix && this.lastCell.iz === pc.iz;
    // Same cell, nothing pending: skip the 49-cell allocation and sort every frame.
    if (same && !force && !this.pending.length) {
      this.stats.active = this.loaded.size; this.stats.pending = 0; this.stats.lastUpdateMs = performance.now() - t0;
      return;
    }
    const { list } = this._viewCells(px, pz);
    // Core visibility follows the loaded region (core cells 6..9 in both axes).
    const coreVisible = pc.ix + CHUNK_VIEW_RADIUS >= CORE_MIN && pc.ix - CHUNK_VIEW_RADIUS <= CORE_MAX &&
      pc.iz + CHUNK_VIEW_RADIUS >= CORE_MIN && pc.iz - CHUNK_VIEW_RADIUS <= CORE_MAX;
    if (coreVisible !== this.coreVisible) {
      this.coreVisible = coreVisible;
      this.map.root.visible = coreVisible;
      // Moon, sky and ambient lights must stay on for the outer city; only the core's local point lights switch off.
      this.map.lightRoot.visible = true;
      for (const ch of this.map.lightRoot.children) if (ch.isPointLight) ch.visible = coreVisible;
    }
    if (!same || force) {
      this.lastCell = pc;
      // Unload chunks that are farther than KEEP_RADIUS from the player.
      for (const [id, chunk] of [...this.loaded]) {
        const d = Math.max(Math.abs(chunk.ix - pc.ix), Math.abs(chunk.iz - pc.iz));
        if (d > CHUNK_KEEP_RADIUS) this._unload(id);
      }
      const want = new Set(list.map((c) => this.cellId(c.ix, c.iz)));
      this.pending = list.filter((c) => !this.loaded.has(this.cellId(c.ix, c.iz)));
      this._want = want;
      if (!this.initialized || force) {
        for (const c of this.pending) this._load(c.ix, c.iz);
        this.pending = [];
        this.initialized = true;
      }
    }
    // Load a few pending chunks at a steady pace. The player's own cell is never left empty.
    if (this.pending.length) {
      if (!this.loaded.has(this.cellId(pc.ix, pc.iz)) && this.plans.has(this.cellId(pc.ix, pc.iz))) {
        this._load(pc.ix, pc.iz);
        this.pending = this.pending.filter((c) => c.ix !== pc.ix || c.iz !== pc.iz);
        this.loadAcc = 0;
      }
      this.loadAcc += dt;
      let budget = 2;
      while (this.pending.length && this.loadAcc >= 0.055 && budget-- > 0) {
        const c = this.pending.shift();
        if (this._want?.has(this.cellId(c.ix, c.iz))) this._load(c.ix, c.iz);
        this.loadAcc -= 0.055;
      }
      if (this.loadAcc > 0.25) this.loadAcc = 0.25;
    } else this.loadAcc = 0;
    this.stats.active = this.loaded.size;
    this.stats.pending = this.pending.length;
    this.stats.lastUpdateMs = performance.now() - t0;
  }

  _load(ix, iz) {
    const id = this.cellId(ix, iz);
    if (this.loaded.has(id)) return this.loaded.get(id);
    const plan = this.plans.get(id);
    if (!plan) return null;
    const t0 = performance.now();
    const group = new THREE.Group();
    group.name = `chunk-${id}`;
    const buckets = new Map();
    const emit = (matKey, w, h, d, x, y, z, ry = 0, tile = 0) => {
      const g = tileBoxGeo(w, h, d, tile);
      if (ry) g.rotateY(ry);
      g.translate(x, y, z);
      let b = buckets.get(matKey);
      if (!b) { b = []; buckets.set(matKey, b); }
      b.push(g);
    };
    const emitCyl = (matKey, rt, rb, h, seg, x, y, z, ry = 0, tile = 0) => {
      const g = new THREE.CylinderGeometry(rt, rb, h, seg);
      if (tile > 0) {
        const uv = g.attributes.uv, uvw = 2 * Math.PI * ((rt + rb) / 2), uhh = Math.hypot(h, rb - rt);
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (uvw / tile), uv.getY(i) * (uhh / tile));
      }
      if (ry) g.rotateY(ry);
      g.translate(x, y, z);
      let b = buckets.get(matKey);
      if (!b) { b = []; buckets.set(matKey, b); }
      b.push(g);
    };
    for (const b of plan.boxes) emit(b.m, b.w, b.h, b.d, b.x, b.y, b.z, b.ry || 0, b.t || 0);
    for (const c of plan.cyls) emitCyl(c.m, c.rt, c.rb, c.h, c.seg || 8, c.x, c.y, c.z, c.ry || 0, c.t || 0);
    for (const t of plan.trees) {
      const s = t.s || 1;
      emitCyl('woodDark', 0.26 * s, 0.4 * s, 2.7 * s, 6, t.x, 1.35 * s, t.z, 0, 0);
      emit('leaf', 2.5 * s, 2.0 * s, 2.5 * s, t.x, 3.25 * s, t.z, t.ry || 0, 0);
      emit('leaf2', 1.8 * s, 1.5 * s, 1.8 * s, t.x + 0.25 * s * Math.cos(t.ry || 0), 4.35 * s, t.z - 0.2 * s * Math.sin(t.ry || 0), (t.ry || 0) + 0.5, 0);
    }
    for (const b of plan.buildings) this._emitBuilding(plan, b, emit);
    // Merge every material bucket into one mesh.
    for (const [matKey, geos] of buckets) {
      let merged = null;
      try { merged = mergeGeometries(geos, false); } catch { merged = null; }
      for (const g of geos) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere(); merged.computeBoundingBox();
      const mesh = new THREE.Mesh(merged, this.mat(matKey));
      mesh.matrixAutoUpdate = false; mesh.name = `c-${matKey}`;
      mesh.frustumCulled = true;
      mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
    }
    // Landmark signs (cached materials, unique plane geometry).
    for (const s of plan.signs) {
      const geo = new THREE.PlaneGeometry(s.w, s.h);
      const mesh = new THREE.Mesh(geo, this._signMat(s.text, s.accent));
      mesh.position.set(s.x, s.y, s.z); mesh.rotation.y = s.ry || 0; mesh.renderOrder = 2;
      mesh.userData.disposeGeo = true;
      group.add(mesh);
    }
    // Flag plaza beacons: one additive glow per plaza (kept as its own sprite).
    const beacons = [];
    for (const g of plan.glows || []) {
      const sm = new THREE.SpriteMaterial({ map: this.map.texPack.U.glow, color: g.color || 0xffc43a, transparent: true, opacity: g.o || 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
      const sp = new THREE.Sprite(sm); sp.position.set(g.x, g.y, g.z); sp.scale.set(g.s || 4, g.s || 4, 1);
      group.add(sp); beacons.push({ sp, sm, base: g.o || 0.4, phase: (g.x + g.z) * 0.13 });
    }
    this.root.add(group);
    // Static colliders and harvest-node colliders are permanent in map.colliders
    // (built once in _addOuterColliders), so bots and vehicles collide with outer
    // buildings even while this chunk's meshes are unloaded.
    const colliders = plan.runtimeColliders || [];
    // Harvestable resource nodes.
    const nodes = [];
    for (const h of plan.harvestables) {
      const def = HARVEST_TYPES[h.type];
      const geo = this.harvestGeo[h.type];
      if (!def || !geo) continue;
      const col = h._col;
      if (col) col.active = true;
      const mesh = new THREE.Mesh(geo, this.harvestMats[h.type]);
      mesh.position.set(h.x, 0.04, h.z); mesh.rotation.y = h.ry || 0; mesh.scale.setScalar(h.s || 1);
      mesh.matrixAutoUpdate = true;
      mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
      const node = {
        type: h.type, def, name: def.name, resource: def.resource, hp: def.hp, maxHp: def.hp,
        gain: def.gain, bonus: def.bonus, x: h.x, z: h.z, y: 0, h: h.h,
        mesh, collider: col, chunkId: id, dead: false, hitT: 0, baseScale: h.s || 1, baseRy: h.ry || 0,
      };
      if (col) col.node = node;
      nodes.push(node);
    }
    const chunk = { ix, iz, id, plan, group, colliders, nodes, beacons };
    this.loaded.set(id, chunk);
    const ms = performance.now() - t0;
    this.stats.loads++;
    this.stats.lastLoadMs = ms;
    this.stats.maxLoadMs = Math.max(this.stats.maxLoadMs, ms);
    const n = this.stats.loads;
    this.stats.avgLoadMs = n <= 1 ? ms : this.stats.avgLoadMs + (ms - this.stats.avgLoadMs) / Math.min(n, 50);
    this.stats.draws += group.children.length;
    return chunk;
  }

  _unload(id) {
    const chunk = this.loaded.get(id);
    if (!chunk) return;
    const t0 = performance.now();
    this.root.remove(chunk.group);
    chunk.group.traverse((o) => {
      if (o.isMesh && o.geometry && o.userData.disposeGeo) o.geometry.dispose();
      else if (o.isMesh && o.geometry && o.name.startsWith('c-')) o.geometry.dispose();
    });
    for (const b of chunk.beacons) { b.sm.dispose(); }
    for (const n of chunk.nodes) {
      // Harvested nodes come back when their chunk reloads; re-block their nav cells.
      if (n.collider && !n.collider.active) {
        n.collider.active = true;
        this.map.updateNavRegion?.(n.collider.minX, n.collider.maxX, n.collider.minZ, n.collider.maxZ);
      }
      n.dead = true; n.mesh = null;
    }
    chunk.colliders = []; chunk.nodes.length = 0;
    this.loaded.delete(id);
    this.stats.unloads++;
    this.stats.draws = Math.max(0, this.stats.draws - chunk.group.children.length);
    this.stats.lastUnloadMs = performance.now() - t0;
  }

  // Remove a destroyed harvestable node's mesh and disable its collider (chunk stays loaded).
  destroyNode(node) {
    if (!node || node.dead) return;
    node.dead = true;
    if (node.mesh && node.mesh.parent) node.mesh.parent.remove(node.mesh);
    if (node.collider) {
      node.collider.active = false;
      this.map.updateNavRegion?.(node.collider.minX, node.collider.maxX, node.collider.minZ, node.collider.maxZ);
    }
    node.mesh = null;
  }

  update(dt, time, px, pz) {
    this.stream(px, pz, dt, false);
    for (const chunk of this.loaded.values()) {
      for (const n of chunk.nodes) {
        if (n.dead || !n.mesh) continue;
        if (n.hitT > 0) {
          n.hitT -= dt;
          const k = Math.max(0, n.hitT / 0.22);
          n.mesh.rotation.z = Math.sin(time * 55) * 0.09 * k;
          n.mesh.scale.setScalar(n.baseScale * (1 + 0.045 * k));
          if (n.hitT <= 0) { n.mesh.rotation.z = 0; n.mesh.scale.setScalar(n.baseScale); }
        }
      }
      for (const b of chunk.beacons) {
        b.sm.opacity = b.base * (0.78 + 0.22 * Math.sin(time * 2.3 + b.phase));
      }
    }
    for (const n of this.coreNodes || []) {
      if (n.dead || !n.mesh) continue;
      if (n.hitT > 0) {
        n.hitT -= dt;
        const k = Math.max(0, n.hitT / 0.22);
        n.mesh.rotation.z = Math.sin(time * 55) * 0.09 * k;
        n.mesh.scale.setScalar(n.baseScale * (1 + 0.045 * k));
        if (n.hitT <= 0) { n.mesh.rotation.z = 0; n.mesh.scale.setScalar(n.baseScale); }
      }
    }
  }

  // ---------------------------------------------------------------- plan helpers
  _box(plan, m, w, h, d, x, y, z, ry = 0, t = 0) {
    plan.boxes.push({ m, w, h, d, x, y, z, ry, t });
  }
  _cyl(plan, m, rt, rb, h, seg, x, y, z, ry = 0, t = 0) {
    plan.cyls.push({ m, rt, rb, h, seg, x, y, z, ry, t });
  }
  _col(plan, minX, maxX, minZ, maxZ, h, opts = {}) {
    const c = {
      minX, maxX, minZ, maxZ, minY: opts.minY || 0, maxY: h, tag: opts.tag || 'outer',
      blocksNav: opts.blocksNav !== false, solid: opts.solid !== false,
    };
    plan.colliders.push(c);
    return c;
  }
  _addTree(plan, x, z, s = 1, ry = 0, harvest = false) {
    if (harvest) return;
    plan.trees.push({ x, z, s, ry });
  }
  _addLamp(plan, x, z) {
    this._cyl(plan, 'trimBlue', 0.09, 0.15, 5.4, 6, x, 2.7, z);
    this._box(plan, 'trimBlue', 0.62, 0.12, 0.62, x, 5.42, z);
    this._box(plan, 'lampGlow', 0.42, 0.22, 0.42, x, 5.3, z);
    this._col(plan, x - 0.2, x + 0.2, z - 0.2, z + 0.2, 5.4, { tag: 'outer', blocksNav: true });
  }
  _addBench(plan, x, z, ry = 0) {
    this._box(plan, 'wood', 1.9, 0.1, 0.5, x, 0.48, z, ry);
    this._box(plan, 'wood', 1.9, 0.46, 0.1, x - Math.sin(ry) * 0.24, 0.72, z - Math.cos(ry) * 0.24, ry);
    this._box(plan, 'trimBlue', 0.12, 0.46, 0.42, x + Math.cos(ry) * 0.75, 0.25, z - Math.sin(ry) * 0.75, ry);
    this._box(plan, 'trimBlue', 0.12, 0.46, 0.42, x - Math.cos(ry) * 0.75, 0.25, z + Math.sin(ry) * 0.75, ry);
    // Bounding half-extents of the rotated 2.0 x 1.0 m footprint for any yaw.
    const hx = Math.abs(Math.cos(ry)) * 1.0 + Math.abs(Math.sin(ry)) * 0.5;
    const hz = Math.abs(Math.sin(ry)) * 1.0 + Math.abs(Math.cos(ry)) * 0.5;
    this._col(plan, x - hx, x + hx, z - hz, z + hz, 0.95, { tag: 'bench' });
  }
  _addCar(plan, x, z, ry = 0, color = 'metalPainted', collide = true) {
    const c = Math.abs(Math.cos(ry)) > 0.7;
    const w = c ? 4.3 : 1.85, d = c ? 1.85 : 4.3;
    // Map generic paint keys to a bright stylized car palette so streets feel colorful.
    const palette = ['carRed', 'carBlue', 'carYellow', 'carTeal', 'carWhite', 'carOrange', 'carGreen'];
    const generic = color === 'metalPainted' || color === 'metalBlack' || color === 'plasticBlue' || color === 'metalWhite';
    const paint = generic ? palette[Math.abs(Math.round(x * 7 + z * 13)) % palette.length] : color;
    this._box(plan, paint, w * 0.96, 0.62, d * 0.96, x, 0.66, z, 0);
    this._box(plan, paint, c ? 2.2 : 1.62, 0.62, c ? 1.62 : 2.2, x, 1.26, z, 0);
    this._box(plan, 'glassClean', c ? 1.9 : 1.68, 0.45, c ? 1.68 : 1.9, x, 1.3, z, 0);
    // Bumpers, headlights and roof trim.
    this._box(plan, 'trimWhite', c ? 0.28 : w * 0.9, 0.18, c ? d * 0.9 : 0.28, x + (c ? w * 0.48 : 0), 0.52, z + (c ? 0 : d * 0.48), 0);
    this._box(plan, 'trimWhite', c ? 0.28 : w * 0.9, 0.18, c ? d * 0.9 : 0.28, x - (c ? w * 0.48 : 0), 0.52, z - (c ? 0 : d * 0.48), 0);
    this._box(plan, 'lampGlow', c ? 0.16 : 0.42, 0.2, c ? 0.42 : 0.16, x + (c ? w * 0.49 : 0), 0.78, z + (c ? 0 : d * 0.49), 0);
    this._box(plan, 'emitRed', c ? 0.16 : 0.42, 0.18, c ? 0.42 : 0.16, x - (c ? w * 0.49 : 0), 0.78, z - (c ? 0 : d * 0.49), 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const wx = x + (c ? sx * w * 0.32 : sx * w * 0.46), wz = z + (c ? sz * d * 0.46 : sz * d * 0.32);
      this._box(plan, 'rubber', c ? 0.68 : 0.28, 0.66, c ? 0.28 : 0.68, wx, 0.34, wz);
      this._box(plan, 'trimWhite', c ? 0.36 : 0.16, 0.36, c ? 0.16 : 0.36, wx, 0.34, wz);
    }
    if (collide) this._col(plan, x - w / 2, x + w / 2, z - d / 2, z + d / 2, 1.55, { tag: 'car' });
  }
  _addSign(plan, text, x, y, z, ry, w, h, accent = '#f2b705') {
    plan.signs.push({ text, x, y, z, ry, w, h, accent });
  }
  _addBuilding(plan, b) {
    const w = b.w, d = b.d;
    const full = { style: 'concrete', shop: 0, seed: (Math.random() * 1e9) | 0, ...b };
    plan.buildings.push(full);
    this._col(plan, full.x - w / 2 - 0.16, full.x + w / 2 + 0.16, full.z - d / 2 - 0.16, full.z + d / 2 + 0.16, full.h, { tag: 'outer' });
    return full;
  }

  _pickTheme(ix, iz, rng) {
    const h = rng();
    if (iz <= 5 && ix >= 10) return h < 0.55 ? 'downtown' : 'commercial';
    if (iz <= 5 && ix <= 5) return h < 0.42 ? 'residential' : h < 0.8 ? 'commercial' : 'industrial';
    if (iz >= 10 && ix <= 5) return h < 0.58 ? 'industrial' : h < 0.84 ? 'residential' : 'commercial';
    if (iz >= 10 && ix >= 10) return h < 0.55 ? 'residential' : h < 0.82 ? 'commercial' : 'park';
    if (iz <= 5) return h < 0.52 ? 'commercial' : 'residential';
    if (iz >= 10) return h < 0.52 ? 'commercial' : 'industrial';
    if (ix <= 5) return h < 0.5 ? 'industrial' : 'commercial';
    if (ix >= 10) return h < 0.5 ? 'commercial' : 'downtown';
    return h < 0.42 ? 'commercial' : h < 0.8 ? 'residential' : 'park';
  }

  _planChunk(ix, iz, id) {
    const rng = mulberry32(hashSeed(ix, iz, 7));
    const x0 = CITY_BOUNDS.minX + ix * CHUNK_SIZE, z0 = CITY_BOUNDS.minZ + iz * CHUNK_SIZE;
    const cx = x0 + 32, cz = z0 + 32;
    const flag = FLAG_BY_CELL[id] || null;
    const lm = LANDMARKS[id] || null;
    const theme = flag ? 'plaza' : lm ? lm.theme : this._pickTheme(ix, iz, rng);
    const plan = {
      ix, iz, x0, z0, cx, cz, theme, landmark: flag ? `${flag.name}` : lm ? lm.name : null, flag,
      boxes: [], cyls: [], trees: [], buildings: [], signs: [], glows: [], colliders: [], harvestables: [],
    };
    // ---- ground: each cell draws only its low-side roads, so shared boundaries are never doubled ----
    const rt = 0.03, rh = 0.05;
    this._box(plan, 'asphalt', 5, rh, 64, x0, rt - rh / 2, cz, 0, 4.2);
    this._box(plan, 'asphalt', 59, rh, 5, cx, rt - rh / 2, z0, 0, 4.2);
    // Dashes are emitted once per boundary by the cell on its positive side.
    for (let k = 10; k <= 54; k += 8) {
      this._box(plan, 'lane', 0.16, 0.014, 2.6, x0 + k, rt + 0.035, z0, 0, 0);
      this._box(plan, 'lane', 2.6, 0.014, 0.16, x0, rt + 0.035, z0 + k, 0, 0);
    }
    // crosswalks on the two positive edges
    for (let k = -1.7; k <= 1.7; k += 0.85) {
      this._box(plan, 'lane', 0.42, 0.014, 2.2, x0 + k, rt + 0.036, z0 + 7.6, 0, 0);
      this._box(plan, 'lane', 2.2, 0.014, 0.42, x0 + 7.6, rt + 0.036, z0 + k, 0, 0);
    }
    // Sidewalk ring + inner lot (52.4 m square).
    const swTop = 0.05, swH = 0.07;
    for (const [w, d, x, z] of [
      [57.6, 2.6, cx, z0 + 4.5], [57.6, 2.6, cx, z0 + 59.5], [2.6, 52.4, x0 + 4.5, cz], [2.6, 52.4, x0 + 59.5, cz],
    ]) this._box(plan, 'sidewalk', w, swH, d, x, swTop - swH / 2, z, 0, 2.4);
    const lotMat = theme === 'park' ? 'park' : (theme === 'plaza' || theme === 'campus' || theme === 'hospital') ? 'lotPlaza' :
      (theme === 'industrial' || theme === 'arena') ? 'lotAsphalt' : theme === 'residential' ? 'lotResidential' : 'lotCommercial';
    this._box(plan, lotMat, 52.4, 0.045, 52.4, cx, 0.02 - 0.0225, cz, 0, theme === 'park' ? 4.0 : 3.0);

    if (theme === 'plaza') this._planPlaza(plan, rng, flag);
    else if (theme === 'park') this._planPark(plan, rng, lm);
    else if (theme === 'downtown') this._planDowntown(plan, rng, lm);
    else if (theme === 'commercial') this._planCommercial(plan, rng, lm);
    else if (theme === 'residential') this._planResidential(plan, rng, lm);
    else if (theme === 'industrial') this._planIndustrial(plan, rng, lm);
    else if (theme === 'campus') this._planCampus(plan, rng, lm);
    else if (theme === 'hospital') this._planHospital(plan, rng, lm);
    else if (theme === 'arena') this._planArena(plan, rng, lm);
    else this._planCommercial(plan, rng, lm);

    // Street lamps on the sidewalk corners (all non-plaza themes; plazas place their own lamps).
    if (theme !== 'plaza') {
      this._addLamp(plan, x0 + 6.6, z0 + 11.5);
      this._addLamp(plan, x0 + 57.4, z0 + 52.5);
      if (rng() < 0.65) this._addLamp(plan, x0 + 52.5, z0 + 6.6);
      if (rng() < 0.65) this._addLamp(plan, x0 + 11.5, z0 + 57.4);
    }
    // Bright street trees in planters along the sidewalks (cheap, merged with the chunk).
    const streetTrees = [
      [x0 + 6.6, z0 + 21.5], [x0 + 57.4, z0 + 42.5], [x0 + 21.5, z0 + 6.6], [x0 + 42.5, z0 + 57.4],
    ];
    for (const [tx, tz] of streetTrees) {
      if (rng() < 0.25 || !this._freeAt(plan, tx, tz, 0.85)) continue;
      this._box(plan, 'planter', 1.5, 0.42, 1.5, tx, 0.24, tz, 0, 2.0);
      this._box(plan, 'hedge', 1.25, 0.3, 1.25, tx, 0.58, tz, 0, 0);
      this._box(plan, rng() < 0.5 ? 'flowerYellow' : 'flowerPink', 0.28, 0.2, 0.28, tx - 0.32, 0.8, tz + 0.2, 0, 0);
      this._box(plan, rng() < 0.5 ? 'flowerRed' : 'flowerPurple', 0.28, 0.2, 0.28, tx + 0.32, 0.8, tz - 0.2, 0, 0);
      // Visual-only street tree: no new collider, so collision data stays unchanged.
      plan.trees.push({ x: tx, z: tz, s: 0.72 + rng() * 0.18, ry: rng() * 6.28 });
    }
    this._planHarvestables(plan, rng);
    return plan;
  }

  // ---------------------------------------------------------------- building geometry at load time
  _emitBuilding(plan, b, emit) {
    const st = STYLE[b.style] || STYLE.concrete;
    const rng = mulberry32(b.seed || 1);
    const { x, z, w, d, h } = b;
    const trim = st.trim;
    const roof = st.roof || 'roofGravel';
    emit(st.wall, w, h, d, x, h / 2, z, 0, st.tile);
    emit(trim, w + 0.36, 0.6, d + 0.36, x, 0.3, z, 0, 2.4);
    // Colored roof slab + bright parapet cap.
    emit(roof, w - 0.5, 0.2, d - 0.5, x, h + 0.14, z, 0, 2.0);
    emit(trim, w + 0.34, 0.34, d + 0.34, x, h + 0.08, z, 0, 2.4);
    emit(roof, w + 0.44, 0.16, d + 0.44, x, h + 0.78, z, 0, 2.0);
    emit(trim, w + 0.2, 0.62, 0.3, x, h + 0.45, z + d / 2 - 0.05, 0, 2.0);
    emit(trim, w + 0.2, 0.62, 0.3, x, h + 0.45, z - d / 2 + 0.05, 0, 2.0);
    emit(trim, 0.3, 0.62, d + 0.2, x + w / 2 - 0.05, h + 0.45, z, 0, 2.0);
    emit(trim, 0.3, 0.62, d + 0.2, x - w / 2 + 0.05, h + 0.45, z, 0, 2.0);
    if (b.classical) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) emit(trim, 0.7, h, 0.7, x + sx * (w / 2 - 0.25), h / 2, z + sz * (d / 2 - 0.25), 0, 2.4);
      for (let y = 9.5; y < h - 2; y += 8.5) {
        emit(trim, w + 0.1, 0.32, d + 0.1, x, y, z, 0, 2.2);
      }
    } else if (b.style === 'glass' || b.style === 'teal' || b.style === 'dark') {
      // Modern ribbon accents between window rows.
      for (let y = 4.2; y < h - 1.5; y += 6.0) emit(trim, w + 0.12, 0.24, d + 0.12, x, y, z, 0, 2.2);
    }
    // ---- upper-floor windows ----
    const rows = Math.max(0, Math.min(15, Math.floor((h - 4.7) / 3.0)));
    const colsW = Math.max(2, Math.min(5, Math.round(w / 4.2)));
    const colsD = Math.max(1, Math.min(4, Math.round(d / 4.2)));
    const paneH = Math.min(1.48, d < 7 ? 1.0 : 1.48);
    for (let r = 0; r < rows; r++) {
      const y = 5.55 + r * 3.0;
      if (y > h - 1.3) break;
      for (let c = 0; c < colsW; c++) {
        const px = x - w / 2 + (c + 0.5) * (w / colsW), pw = (w / colsW) * 0.62;
        const mat = rng() < st.lit ? 'glassWarm' : rng() < 0.12 ? 'glassCool' : 'glassClean';
        emit(mat, pw, paneH, 0.1, px, y, z + d / 2 + 0.035, 0, 0);
        const mat2 = rng() < st.lit ? 'glassWarm' : rng() < 0.12 ? 'glassCool' : 'glassClean';
        emit(mat2, pw, paneH, 0.1, px, y, z - d / 2 - 0.035, 0, 0);
      }
      for (let c = 0; c < colsD; c++) {
        const pz = z - d / 2 + (c + 0.5) * (d / colsD), pd = (d / colsD) * 0.62;
        const mat = rng() < st.lit ? 'glassWarm' : rng() < 0.12 ? 'glassCool' : 'glassClean';
        emit(mat, 0.1, paneH, pd, x + w / 2 + 0.035, y, pz, 0, 0);
        const mat2 = rng() < st.lit ? 'glassWarm' : rng() < 0.12 ? 'glassCool' : 'glassClean';
        emit(mat2, 0.1, paneH, pd, x - w / 2 - 0.035, y, pz, 0, 0);
      }
      // Clean bright sills under each window row.
      emit(trim, w + 0.1, 0.14, 0.22, x, y - paneH / 2 - 0.14, z + d / 2 + 0.08, 0, 0);
      emit(trim, w + 0.1, 0.14, 0.22, x, y - paneH / 2 - 0.14, z - d / 2 - 0.08, 0, 0);
    }
    // ---- ground floor frontage (+Z faces the road) ----
    const frontZ = z + d / 2;
    if (b.style === 'industrial') {
      emit('trimBlue', 5.2, 4.4, 0.16, x + w * 0.18, 2.25, frontZ + 0.05, 0, 0);
      emit('hazardYellow', 5.5, 0.24, 0.2, x + w * 0.18, 4.55, frontZ + 0.06, 0, 0);
      emit('glassWarm', 2.0, 1.15, 0.1, x - w * 0.28, 2.5, frontZ + 0.04, 0, 0);
      emit('trimCream', 5.6, 0.5, 3.2, x + w * 0.18, 0.25, frontZ + 1.35, 0, 2.2);
      emit('awningGold', 2.4, 0.16, 1.2, x - w * 0.28, 3.25, frontZ + 0.55, 0, 0);
    } else if (b.style === 'concrete' && b.institution) {
      // Hospital / institutional entrance: bright canopy on columns, clean glass doors, red emergency light.
      emit('glassClean', w * 0.34, 2.7, 0.12, x, 1.95, frontZ + 0.05, 0, 0);
      emit('glassWarm', w * 0.12, 2.4, 0.12, x - w * 0.1, 1.9, frontZ + 0.07, 0, 0);
      emit('awningTeal', w * 0.56, 0.32, 2.6, x, 3.7, frontZ + 1.2, 0, 2.2);
      emit('trimWhite', w * 0.56, 0.12, 0.18, x, 3.52, frontZ + 2.45, 0, 0);
      for (const sx of [-1, 1]) emit('trimBlue', 0.32, 3.6, 0.32, x + sx * w * 0.25, 1.8, frontZ + 2.3, 0, 0);
      emit('emitRed', 0.4, 0.3, 0.16, x, 3.36, frontZ + 0.12, 0, 0);
      for (const sx of [-1, 1]) {
        emit('planter', 1.5, 0.55, 0.8, x + sx * (w * 0.34), 0.3, frontZ + 1.1, 0, 0);
        emit('hedge', 1.3, 0.5, 0.65, x + sx * (w * 0.34), 0.8, frontZ + 1.1, 0, 0);
        emit('flowerYellow', 0.3, 0.22, 0.3, x + sx * (w * 0.34) - 0.35, 1.08, frontZ + 1.1, 0, 0);
        emit('flowerPink', 0.3, 0.22, 0.3, x + sx * (w * 0.34) + 0.35, 1.08, frontZ + 1.1, 0, 0);
      }
    } else {
      const gw = Math.min(4.2, w * 0.26);
      emit('glassClean', gw, 2.5, 0.12, x - w * 0.25, 1.85, frontZ + 0.05, 0, 0);
      emit('glassWarm', gw, 2.5, 0.12, x + w * 0.25, 1.85, frontZ + 0.05, 0, 0);
      emit('trimBlue', 1.15, 2.35, 0.14, x, 1.7, frontZ + 0.06, 0, 0);
      emit('lampGlow', 0.3, 0.3, 0.16, x, 2.55, frontZ + 0.14, 0, 0);
      // Striped awning over the storefront.
      const aw = Math.min(w * 0.72, 11.5), ax = x, az = frontZ + 0.62;
      emit(st.accent, aw, 0.2, 1.35, ax, 3.38, az, 0, 0);
      emit('awningWhite', aw * 0.34, 0.21, 1.37, ax - aw * 0.28, 3.38, az, 0, 0);
      emit('awningWhite', aw * 0.34, 0.21, 1.37, ax + aw * 0.28, 3.38, az, 0, 0);
      emit('trimWhite', aw, 0.16, 0.12, ax, 3.22, az + 0.68, 0, 0);
      // Flower boxes under the shop windows.
      for (const sx of [-1, 1]) {
        const fx = x + sx * w * 0.25;
        emit('planter', gw * 0.86, 0.3, 0.42, fx, 0.62, frontZ + 0.3, 0, 0);
        emit('leafBright', gw * 0.78, 0.22, 0.34, fx, 0.86, frontZ + 0.3, 0, 0);
        emit(sx < 0 ? 'flowerRed' : 'flowerYellow', 0.28, 0.2, 0.28, fx - gw * 0.22, 1.02, frontZ + 0.3, 0, 0);
        emit(sx < 0 ? 'flowerPink' : 'flowerPurple', 0.28, 0.2, 0.28, fx + gw * 0.22, 1.02, frontZ + 0.3, 0, 0);
      }
    }
    // ---- roof plant + colorful rooftop details ----
    if (b.roofPlant !== false) {
      const n = h > 25 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const bw = 1.8 + rng() * 2.6, bd = 1.8 + rng() * 2.4, bh = 1.0 + rng() * 2.2;
        const bx = x + (rng() - 0.5) * (w - bw - 3.2), bz = z + (rng() - 0.5) * (d - bd - 3.2);
        emit(i === 0 ? 'trimBlue' : 'roofVent', bw, bh, bd, bx, h + 0.15 + bh / 2, bz, 0, 2.0);
        emit('trimCream', bw + 0.18, 0.16, bd + 0.18, bx, h + 0.15 + bh + 0.08, bz, 0, 0);
      }
      // Solar panel array on the sunny side of the roof.
      const panels = 2 + ((rng() * 3) | 0);
      for (let i = 0; i < panels; i++) {
        const px = x - w * 0.28 + i * 1.75, pz = z - d * 0.24;
        emit('solarFrame', 1.55, 0.12, 1.05, px, h + 0.42, pz, 0, 0);
        emit('solar', 1.42, 0.08, 0.92, px, h + 0.5, pz, 0, 0);
      }
      // Rooftop water tank / access hut.
      if (rng() < 0.55) {
        const tx = x + w * 0.24, tz = z + d * 0.18;
        emit('roofVent', 1.5, 1.1, 1.5, tx, h + 0.7, tz, 0, 0);
        emit('trimBlue', 1.7, 0.18, 1.7, tx, h + 1.32, tz, 0, 0);
        emit('trimCream', 0.9, 0.7, 0.9, tx, h + 1.7, tz, 0, 0);
      }
      // Roof vents.
      for (let i = 0; i < 2; i++) {
        const vx = x + (rng() - 0.5) * (w * 0.5), vz = z + (rng() - 0.5) * (d * 0.5);
        emit('roofVent', 0.5, 0.7, 0.5, vx, h + 0.5, vz, 0, 0);
        emit('trimBlue', 0.72, 0.12, 0.72, vx, h + 0.9, vz, 0, 0);
      }
    }
    if (h > 20) {
      const ax = x + (w * 0.24), az = z - (d * 0.2);
      emit('trimBlue', 0.16, 6.5, 0.16, ax, h + 3.25, az, 0, 0);
      emit('emitRed', 0.3, 0.3, 0.3, ax, h + 6.6, az, 0, 0);
    }
  }

  _addTreeC(plan, x, z, s = 1, ry = 0) {
    plan.trees.push({ x, z, s, ry });
    const r = 0.3 * s;
    this._col(plan, x - r, x + r, z - r, z + r, 2.7 * s, { tag: 'tree' });
  }
  _freeAt(plan, x, z, r) {
    for (const c of plan.colliders) {
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- theme layouts
  _planPlaza(plan, rng, flag) {
    const { cx, cz, x0, z0 } = plan;
    // Paving rings and a low central dais.
    this._cyl(plan, 'sidewalk', 13.2, 13.2, 0.07, 28, cx, 0.075, cz, 0, 2.6);
    this._cyl(plan, 'lotPlaza', 9.6, 9.6, 0.1, 28, cx, 0.13, cz, 0, 2.4);
    this._cyl(plan, 'concreteDark', 6.6, 6.6, 0.2, 24, cx, 0.24, cz, 0, 2.4);
    // Flagpole, dais base and banner at the exact capture centre.
    this._cyl(plan, 'concreteDark', 0.62, 0.72, 0.55, 10, cx, 0.52, cz);
    this._cyl(plan, 'metal', 0.1, 0.13, 9.6, 8, cx, 5.55, cz);
    this._box(plan, 'flagAmber', 2.3, 2.0, 0.07, cx + 1.6, 9.0, cz);
    this._box(plan, 'flagWhite', 1.0, 2.0, 0.075, cx + 3.25, 9.0, cz);
    this._box(plan, 'emitAmber', 0.26, 0.26, 0.26, cx, 10.42, cz);
    this._col(plan, cx - 0.6, cx + 0.6, cz - 0.6, cz + 0.6, 1.2, { tag: 'post' });
    // Four beacon pylons on the outside of the capture zone.
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 0.25 + i * Math.PI * 0.5;
      const px = cx + Math.cos(a) * 12.2, pz = cz + Math.sin(a) * 12.2;
      this._col(plan, px - 0.62, px + 0.62, pz - 0.62, pz + 0.62, 4.6, { tag: 'pillar' });
      this._box(plan, 'concreteDark', 1.25, 1.5, 1.25, px, 0.8, pz, 0, 2.0);
      this._box(plan, 'metalPainted', 0.55, 2.2, 0.55, px, 2.6, pz);
      this._box(plan, 'emitWarm', 0.68, 0.68, 0.68, px, 3.95, pz);
      this._box(plan, 'metalBlack', 0.92, 0.16, 0.92, px, 4.4, pz);
      plan.glows.push({ x: px, y: 3.95, z: pz, color: 0xffc43a, s: 5.2, o: 0.45 });
    }
    plan.glows.push({ x: cx, y: 10.4, z: cz, color: 0xffd05a, s: 5.5, o: 0.5 });
    // Name monument facing the plaza centre.
    const sz = cz - 16.2;
    for (const sx of [-1, 1]) {
      this._box(plan, 'metalBlack', 0.26, 5.6, 0.26, cx + sx * 4.0, 2.8, sz - 0.2);
      this._col(plan, cx + sx * 4.0 - 0.2, cx + sx * 4.0 + 0.2, sz - 0.4, sz, 5.6, { tag: 'post' });
    }
    this._addSign(plan, `FLAG ${flag.id} · ${flag.name}`, cx, 5.3, sz, 0, 9.6, 2.4, '#f2b705');
    // Benches on the axes, trees and planters on the outer ring.
    this._box(plan, 'concrete', 3.4, 0.55, 1.25, cx - 16.6, 0.32, cz + 2.5, 0, 2.0);
    this._box(plan, 'leaf2', 3.0, 0.55, 0.9, cx - 16.6, 0.86, cz + 2.5, 0, 0);
    this._col(plan, cx - 18.3, cx - 14.9, cz + 1.9, cz + 3.1, 1.0, { tag: 'planter' });
    this._box(plan, 'concrete', 3.4, 0.55, 1.25, cx + 16.6, 0.32, cz - 2.5, 0, 2.0);
    this._box(plan, 'leaf2', 3.0, 0.55, 0.9, cx + 16.6, 0.86, cz - 2.5, 0, 0);
    this._col(plan, cx + 14.9, cx + 18.3, cz - 3.1, cz - 1.9, 1.0, { tag: 'planter' });
    this._addBench(plan, cx - 2.2, cz + 15.8, 0);
    this._addBench(plan, cx + 2.2, cz - 19.2, Math.PI);
    for (const [dx, dz, s] of [[-17.2, 12.5, 1.05], [17.2, -12.5, 1.0], [17.4, 12.2, 0.95], [-17.4, -12.2, 1.08], [-19.6, 5.2, 0.9], [19.6, -5.2, 0.92]]) {
      if (this._freeAt(plan, cx + dx, cz + dz, 0.8)) this._addTreeC(plan, cx + dx, cz + dz, s, rng() * 6.28);
    }
    // Two warm corner lamps on the sidewalk.
    this._addLamp(plan, x0 + 6.8, z0 + 11.2);
    this._addLamp(plan, x0 + 57.2, z0 + 52.8);
  }

  _planPark(plan, rng, lm) {
    const { cx, cz, x0, z0 } = plan;
    // Crossing footpaths.
    this._box(plan, 'sidewalk', 3.4, 0.06, 48, cx, 0.045, cz, 0, 2.2);
    this._box(plan, 'sidewalk', 48, 0.058, 3.0, cx, 0.043, cz + 10.5, 0, 2.2);
    // Pond with a stone rim.
    const px = cx - 11.5, pz = cz + 11.0;
    this._cyl(plan, 'concrete', 7.0, 7.0, 0.06, 22, px, 0.068, pz, 0, 2.0);
    this._cyl(plan, 'pond', 6.1, 6.1, 0.09, 22, px, 0.085, pz, 0, 1.0);
    this._col(plan, px - 5.2, px + 5.2, pz - 5.2, pz + 5.2, 0.3, { tag: 'pond' });
    // Gazebo on the east side.
    const gx = cx + 12.8, gz = cz - 11.8;
    this._box(plan, 'wood', 4.8, 0.3, 4.8, gx, 0.2, gz, 0, 2.0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this._box(plan, 'trimCream', 0.26, 2.9, 0.26, gx + sx * 1.95, 1.75, gz + sz * 1.95, 0, 1.6);
    this._cyl(plan, 'roofTeal', 0.08, 3.1, 1.5, 8, gx, 3.95, gz, Math.PI / 8, 1.8);
    this._box(plan, 'trimGold', 0.36, 0.36, 0.36, gx, 4.78, gz, 0, 0);
    this._col(plan, gx - 2.3, gx + 2.3, gz - 2.3, gz + 2.3, 3.2, { tag: 'gazebo' });
    // Bright flower beds around the pond.
    for (const [fx, fz, fm] of [[px - 8.2, pz + 2.0, 'flowerPink'], [px + 8.0, pz - 2.4, 'flowerYellow'], [px - 2.0, pz + 8.2, 'flowerRed'], [px + 2.6, pz - 8.0, 'flowerPurple']]) {
      this._box(plan, 'planter', 2.2, 0.36, 1.1, fx, 0.22, fz, 0, 0);
      this._box(plan, 'hedge', 1.9, 0.26, 0.85, fx, 0.5, fz, 0, 0);
      this._box(plan, fm, 0.34, 0.22, 0.34, fx - 0.5, 0.72, fz, 0, 0);
      this._box(plan, 'flowerYellow', 0.34, 0.22, 0.34, fx + 0.5, 0.72, fz, 0, 0);
    }
    // Entrance sign.
    const sy = cz - 19.5;
    for (const sx of [-1, 1]) {
      this._box(plan, 'woodDark', 0.24, 4.4, 0.24, cx + sx * 3.6, 2.2, sy - 0.15);
      this._col(plan, cx + sx * 3.6 - 0.18, cx + sx * 3.6 + 0.18, sy - 0.33, sy + 0.03, 4.4, { tag: 'post' });
    }
    this._addSign(plan, lm ? lm.name : 'CALDER PARK', cx, 4.3, sy, 0, 8.4, 2.0, '#f2b705');
    this._addBench(plan, cx + 2.3, cz + 4.0, -Math.PI / 2);
    this._addBench(plan, cx - 2.4, cz - 6.0, Math.PI / 2);
    this._addBench(plan, px + 8.2, pz - 2.2, -0.5);
    // Trees scattered through the park (solid + harvestable added later).
    const spots = [[-16, -14], [14, 14], [-6, -17], [18, 3], [-18, 2], [6, 18], [16, -4], [-14, 18], [-20, -8], [9, -15]];
    for (const [dx, dz] of spots) {
      const tx = cx + dx + (rng() - 0.5) * 2, tz = cz + dz + (rng() - 0.5) * 2;
      if (this._freeAt(plan, tx, tz, 1.0)) this._addTreeC(plan, tx, tz, 0.9 + rng() * 0.5, rng() * 6.28);
    }
    for (const [dx, dz] of [[-22, -20], [22, 20], [-22, 20], [22, -20]]) {
      if (this._freeAt(plan, cx + dx, cz + dz, 0.4)) {
        this._box(plan, 'metalBlack', 0.12, 3.6, 0.12, cx + dx, 1.8, cz + dz);
        this._box(plan, 'emitWarm', 0.36, 0.3, 0.36, cx + dx, 3.7, cz + dz);
        plan.glows.push({ x: cx + dx, y: 3.7, z: cz + dz, color: 0xffc27a, s: 3.6, o: 0.34 });
        this._col(plan, cx + dx - 0.16, cx + dx + 0.16, cz + dz - 0.16, cz + dz + 0.16, 3.8, { tag: 'post' });
      }
    }
  }

  _planDowntown(plan, rng, lm) {
    const { cx, cz, x0, z0 } = plan;
    const styles = ['glass', 'teal', 'dark', 'concrete'];
    if (rng() < 0.56) {
      // Twin towers with a service alley between them.
      const cxL = x0 + 20.0, cxR = x0 + 44.0;
      const bx = [{ x: cxL, z: cz - 1.2 + (rng() - 0.5) * 2, w: 16.5 + rng() * 3.0, d: 18 + rng() * 7, h: 30 + rng() * 26, style: styles[(rng() * 3) | 0] },
        { x: cxR, z: cz + 1.0 + (rng() - 0.5) * 2, w: 16.5 + rng() * 3.0, d: 18 + rng() * 7, h: 34 + rng() * 30, style: styles[(rng() * 4) | 0] }];
      bx[0].h = Math.round(bx[0].h / 2) * 2; bx[1].h = Math.round(bx[1].h / 2) * 2;
      bx.sort((a, b) => b.h - a.h);
      const names = ['MERIDIAN TOWER', 'CALDER TRUST', 'AXIOM PLAZA'];
      for (const b of bx) this._addBuilding(plan, { ...b, shop: 0, seed: hashSeed(plan.ix, plan.iz, Math.round(b.x * 7 + b.z)) });
      const top = bx[0];
      const title = lm ? lm.name : names[(rng() * names.length) | 0];
      this._addSign(plan, title, top.x, Math.min(top.h - 2.6, 24), top.z + top.d / 2 + 0.14, 0, Math.min(top.w * 0.82, 13.5), 2.3, '#39d5ff');
      // Street-level planters and a drop-off bay.
      this._box(plan, 'sidewalk', 2.0, 0.5, 7.0, x0 + 31.8, 0.29, cz - 8.0, 0, 2.0);
      this._box(plan, 'leaf2', 1.5, 0.5, 6.2, x0 + 31.8, 0.78, cz - 8.0);
      this._col(plan, x0 + 30.8, x0 + 32.8, cz - 11.5, cz - 4.5, 1.05, { tag: 'planter' });
      this._addCar(plan, x0 + 32, cz + 12.0, Math.PI / 2, rng() < 0.5 ? 'metalBlack' : 'plasticBlue');
    } else {
      // One landmark tower plus a retail wing and a small plaza.
      const tw = 20 + rng() * 3.5, td = 20 + rng() * 3.5, th = 46 + rng() * 26;
      const tx = cx - 5.5, tz = cz - 1.2;
      this._addBuilding(plan, { x: tx, z: tz, w: tw, d: td, h: Math.round(th), style: rng() < 0.5 ? 'glass' : 'dark', seed: hashSeed(plan.ix, plan.iz, 31) });
      this._addBuilding(plan, { x: x0 + 46.2, z: cz + 2.5, w: 14.5, d: 26 + rng() * 3, h: 8.5 + rng() * 3.5, style: 'brick', seed: hashSeed(plan.ix, plan.iz, 32) });
      const title = lm ? lm.name : 'CALDER FINANCIAL';
      this._addSign(plan, title, tx, Math.min(th - 2.8, 26), tz + td / 2 + 0.14, 0, Math.min(tw * 0.8, 13.5), 2.4, '#39d5ff');
      this._box(plan, 'grass', 10.5, 0.05, 15.0, x0 + 12.8, 0.045, cz + 12.5, 0, 3.0);
      if (this._freeAt(plan, x0 + 11.8, cz + 15.5, 0.7)) this._addTreeC(plan, x0 + 11.8, cz + 15.5, 0.95, rng() * 6.28);
      if (this._freeAt(plan, x0 + 14.2, cz + 9.8, 0.6)) this._addTreeC(plan, x0 + 14.2, cz + 9.8, 0.8, rng() * 6.28);
    }
  }

  _planCommercial(plan, rng, lm) {
    const { cx, cz, x0, z0 } = plan;
    const qx = [x0 + 20.4, x0 + 43.8], qz = [z0 + 20.4, z0 + 43.8];
    const skip = (rng() * 4) | 0;
    const styles = ['brick', 'concrete', 'plaster', 'dark'];
    const names = ['CALDER MARKET', 'NORTHSIDE ARCADE', 'UNION HOUSE', 'THE EXCHANGE'];
    let tallest = null;
    for (let i = 0; i < 4; i++) {
      const ax = i % 2, az = (i / 2) | 0;
      const qcx = qx[ax], qcz = qz[az];
      if (i === skip) {
        // Small parking lot with parked cars and a pay kiosk.
        this._box(plan, 'lotAsphalt', 17.2, 0.04, 17.2, qcx, 0.05, qcz, 0, 3.2);
        for (let k = -2; k <= 2; k++) this._box(plan, 'lane', 0.12, 0.012, 5.2, qcx + k * 2.9, 0.078, qcz - 4.8, 0, 0);
        this._addCar(plan, qcx - 4.2, qcz - 4.6, 0, ['plasticRed', 'plasticBlue', 'metalPainted', 'metalWhite'][(rng() * 4) | 0]);
        if (rng() < 0.7) this._addCar(plan, qcx + 5.4, qcz - 4.6, 0, ['plasticRed', 'plasticBlue', 'metalPainted'][(rng() * 3) | 0]);
        this._box(plan, 'metalPainted', 2.2, 2.7, 2.2, qcx + 6.2, 1.4, qcz + 5.4, 0, 2.0);
        this._col(plan, qcx + 5.1, qcx + 7.3, qcz + 4.3, qcz + 6.5, 2.8, { tag: 'kiosk' });
        continue;
      }
      const w = 13.6 + rng() * 3.8, d = 12.6 + rng() * 3.8, h = 8 + rng() * 9.5;
      const b = this._addBuilding(plan, {
        x: qcx + (rng() - 0.5) * 1.4, z: qcz + (rng() - 0.5) * 1.4, w, d, h, style: styles[(rng() * styles.length) | 0],
        seed: hashSeed(plan.ix, plan.iz, 50 + i),
      });
      if (!tallest || b.h > tallest.h) tallest = b;
    }
    // Courtyard tree in the middle gap.
    if (this._freeAt(plan, cx, cz, 0.73)) this._addTreeC(plan, cx, cz, 0.86, rng() * 6.28);
    if (lm) this._addSign(plan, lm.name, tallest.x, Math.min(tallest.h - 1.9, 12), tallest.z + tallest.d / 2 + 0.14, 0, Math.min(tallest.w * 0.82, 12), 2.0, '#f2b705');
    else if (rng() < 0.35) this._addSign(plan, names[(rng() * names.length) | 0], tallest.x, Math.min(tallest.h - 1.9, 12), tallest.z + tallest.d / 2 + 0.14, 0, Math.min(tallest.w * 0.7, 10), 1.7, '#39d5ff');
  }

  _planResidential(plan, rng, lm) {
    const { cx, cz, x0, z0 } = plan;
    // Central garden court between four buildings.
    this._box(plan, 'grass', 8.6, 0.05, 8.6, cx, 0.045, cz, 0, 2.6);
    this._addBench(plan, cx, cz + 2.9, 0);
    if (this._freeAt(plan, cx - 2.4, cz - 2.0, 0.7)) this._addTreeC(plan, cx - 2.4, cz - 2.0, 0.85, rng() * 6.28);
    const styles = ['brick', 'plaster', 'concrete', 'brick'];
    let tallest = null;
    for (let i = 0; i < 4; i++) {
      const ax = i % 2, az = (i / 2) | 0;
      const dirX = ax === 0 ? -1 : 1, dirZ = az === 0 ? -1 : 1;
      const w = 11.5 + rng() * 3.2, d = 10.5 + rng() * 3.0, h = 6.4 + rng() * 5.4;
      const qcx = cx + dirX * 12.4, qcz = cz + dirZ * 12.8;
      const b = this._addBuilding(plan, {
        x: qcx + (rng() - 0.5) * 1.2, z: qcz + (rng() - 0.5) * 1.2, w, d, h, style: styles[(rng() * styles.length) | 0],
        roofPlant: rng() < 0.4, seed: hashSeed(plan.ix, plan.iz, 70 + i),
      });
      // Front yard strip toward the nearest road.
      const yx = b.x, yz = b.z + dirZ * (d / 2 + 2.2);
      this._box(plan, 'grass', Math.min(w, 13), 0.045, 3.4, yx, 0.04, yz - dirZ * 0.2, 0, 2.4);
      if (this._freeAt(plan, yx + dirX * (w * 0.28), yz, 0.55)) this._addTreeC(plan, yx + dirX * (w * 0.28), yz, 0.62 + rng() * 0.15, rng() * 6.28);
      if (!tallest || b.h > tallest.h) tallest = b;
    }
    if (lm) this._addSign(plan, lm.name, tallest.x, Math.min(tallest.h - 1.8, 9.5), tallest.z + tallest.d / 2 + 0.14, 0, Math.min(tallest.w * 0.82, 11), 1.8, '#f2b705');
  }

  _planIndustrial(plan, rng, lm) {
    const { cx, cz, x0, z0 } = plan;
    let tallest = null;
    if (rng() < 0.5) {
      const bx = [x0 + 20.0, x0 + 44.0];
      for (let i = 0; i < 2; i++) {
        const b = this._addBuilding(plan, {
          x: bx[i], z: cz + (rng() - 0.5) * 3.0, w: 16.5 + rng() * 2.6, d: 25 + rng() * 8, h: 6.8 + rng() * 3.8,
          style: 'industrial', roofPlant: rng() < 0.5, seed: hashSeed(plan.ix, plan.iz, 90 + i),
        });
        if (!tallest || b.h > tallest.h) tallest = b;
      }
    } else {
      const b = this._addBuilding(plan, {
        x: cx - 4.5, z: cz - 4.6, w: 28 + rng() * 3.5, d: 21 + rng() * 3.5, h: 8.2 + rng() * 3.2,
        style: 'industrial', roofPlant: false, seed: hashSeed(plan.ix, plan.iz, 91),
      });
      tallest = b;
      if (this._freeAt(plan, x0 + 48.0, cz + 12.0, 5.8)) {
        const office = this._addBuilding(plan, { x: x0 + 48.0, z: cz + 12.0, w: 10.5, d: 11.5, h: 7.2 + rng() * 2.2, style: 'brick', roofPlant: true, seed: hashSeed(plan.ix, plan.iz, 92) });
        if (office.h > tallest.h) tallest = office;
      }
    }
    // Storage tanks / container stacks in any clear yard space.
    const tankSpots = [[x0 + 48.5, z0 + 15.5], [x0 + 48.5, z0 + 30.0], [x0 + 15.0, z0 + 14.5]];
    let tanks = 0;
    for (const [tx, tz] of tankSpots) {
      if (tanks >= 3 || rng() < 0.2) continue;
      if (!this._freeAt(plan, tx, tz, 2.9)) continue;
      const r = 2.0 + rng() * 0.45, h = 5.4 + rng() * 3.6;
      this._cyl(plan, 'concreteDark', r + 0.35, r + 0.4, 0.45, 12, tx, 0.25, tz, 0, 2.0);
      this._cyl(plan, tanks % 2 ? 'metalWhite' : 'corrugated', r, r, h, 12, tx, h / 2 + 0.45, tz, 0, 2.6);
      this._cyl(plan, 'metalPainted', r * 0.5, r + 0.08, 0.8, 12, tx, h + 0.85, tz, 0, 2.0);
      this._col(plan, tx - r, tx + r, tz - r, tz + r, h + 0.5, { tag: 'tank' });
      tanks++;
    }
    const cols = ['plasticRed', 'plasticBlue', 'orange', 'metalPainted', 'corrugated'];
    const boxSpots = [[x0 + 13.5, z0 + 46.0], [x0 + 21.5, z0 + 47.5], [x0 + 30.0, z0 + 47.0], [x0 + 20.0, z0 + 10.8], [x0 + 29.5, z0 + 11.5]];
    for (let i = 0; i < boxSpots.length; i++) {
      if (rng() < 0.25) continue;
      const [sx, sz] = boxSpots[i], ry = rng() < 0.3 ? Math.PI / 2 : 0;
      if (!this._freeAt(plan, sx, sz, 3.3)) continue;
      const col = cols[(rng() * cols.length) | 0];
      this._box(plan, col, 6.0, 2.55, 2.5, sx, 1.33, sz, ry, 2.0);
      if (rng() < 0.45 && this._freeAt(plan, sx, sz, 1.2)) this._box(plan, cols[(rng() * cols.length) | 0], 5.8, 2.45, 2.4, sx, 3.84, sz, ry + (rng() - 0.5) * 0.25, 2.0);
      const c = Math.abs(Math.cos(ry)) > 0.7;
      this._col(plan, sx - (c ? 3.05 : 1.3), sx + (c ? 3.05 : 1.3), sz - (c ? 1.3 : 3.05), sz + (c ? 1.3 : 3.05), 2.65, { tag: 'container' });
    }
    const nm = lm ? lm.name : ['CALDER FREIGHT', 'DOCKSIDE LOGISTICS', 'IRONWORKS DEPOT'][(rng() * 3) | 0];
    this._addSign(plan, nm, tallest.x, Math.min(tallest.h - 1.6, 9.5), tallest.z + tallest.d / 2 + 0.15, 0, Math.min(tallest.w * 0.62, 12), 1.9, '#f2b705');
  }

  _planCampus(plan, rng, lm) {
    const { cx, cz, x0, z0 } = plan;
    const hall = this._addBuilding(plan, {
      x: cx - 4.2, z: cz - 8.2, w: 26 + rng() * 3, d: 11.5 + rng() * 1.6, h: 11 + rng() * 3.5,
      style: 'brick', classical: true, seed: hashSeed(plan.ix, plan.iz, 110),
    });
    this._addBuilding(plan, { x: cx + 17.6, z: cz - 5.6, w: 10.8, d: 19 + rng() * 4, h: 8 + rng() * 2.8, style: 'concrete', classical: true, seed: hashSeed(plan.ix, plan.iz, 111) });
    // Front steps and quad lawn.
    const frontZ = hall.z + hall.d / 2;
    this._box(plan, 'concrete', 10.5, 0.28, 2.0, hall.x, 0.16, frontZ + 0.95, 0, 2.2);
    this._box(plan, 'concrete', 7.6, 0.28, 1.2, hall.x, 0.44, frontZ + 0.6, 0, 2.2);
    this._box(plan, 'grass', 39, 0.05, 17.6, cx - 5.5, 0.045, cz + 12.6, 0, 3.4);
    this._box(plan, 'sidewalk', 3.2, 0.06, 18.2, hall.x, 0.047, cz + 12.6, 0, 2.2);
    // Quad paths, benches and trees.
    this._box(plan, 'sidewalk', 36, 0.056, 2.4, cx - 6.8, 0.046, cz + 9.0, 0, 2.2);
    this._addBench(plan, cx - 14.0, cz + 11.4, Math.PI);
    this._addBench(plan, cx + 2.0, cz + 11.4, Math.PI);
    for (const [dx, dz, s] of [[-18.2, 14.8, 1.0], [-10.8, 16.8, 0.9], [5.2, 15.8, 1.05], [13.6, 14.6, 0.9], [-3.2, 18.6, 0.95]]) {
      const tx = cx + dx, tz = cz + dz;
      if (this._freeAt(plan, tx, tz, 0.75)) this._addTreeC(plan, tx, tz, s, rng() * 6.28);
    }
    this._addSign(plan, lm ? lm.name : 'CALDER UNIVERSITY', hall.x, Math.min(hall.h - 2.2, 10.5), frontZ + 0.15, 0, Math.min(hall.w * 0.62, 12.5), 2.1, '#f2b705');
  }

  _planHospital(plan, rng, lm) {
    const { cx, cz, x0, z0 } = plan;
    const main = this._addBuilding(plan, {
      x: cx - 3.2, z: cz - 5.2, w: 29 + rng() * 3, d: 14.5 + rng() * 2, h: 15 + rng() * 4,
      style: 'hospital', institution: true, classical: true, seed: hashSeed(plan.ix, plan.iz, 130),
    });
    if (this._freeAt(plan, x0 + 47.0, cz + 10.2, 6.6)) {
      this._addBuilding(plan, { x: x0 + 47.0, z: cz + 10.2, w: 11.8, d: 15.5, h: 9.2 + rng() * 2.8, style: 'concrete', institution: false, seed: hashSeed(plan.ix, plan.iz, 131) });
    }
    // Ambulance bay and parking court.
    this._box(plan, 'lotAsphalt', 19.5, 0.04, 11.5, x0 + 19.5, 0.05, cz + 12.6, 0, 3.0);
    for (let k = -2; k <= 2; k++) this._box(plan, 'lane', 0.12, 0.012, 5.0, x0 + 19.5 + k * 3.2, 0.078, cz + 12.6, 0, 0);
    this._addCar(plan, x0 + 14.4, cz + 13.6, Math.PI / 2, 'metalWhite');
    if (rng() < 0.7) this._addCar(plan, x0 + 23.6, cz + 13.6, Math.PI / 2, 'plasticRed');
    this._addSign(plan, lm ? lm.name : 'MERCY GENERAL HOSPITAL', main.x, Math.min(main.h - 2.6, 13), main.z + main.d / 2 + 0.2, 0, Math.min(main.w * 0.62, 14), 2.3, '#ff5540');
    for (const [dx, dz] of [[-18.6, 14.5], [4.0, 17.2], [10.0, 16.8]]) {
      const tx = cx + dx, tz = cz + dz;
      if (this._freeAt(plan, tx, tz, 0.7)) this._addTreeC(plan, tx, tz, 0.78, rng() * 6.28);
    }
  }

  _planArena(plan, rng, lm) {
    const { cx, cz, x0, z0 } = plan;
    const hall = this._addBuilding(plan, {
      x: cx - 3.0, z: cz - 5.4, w: 33.5 + rng() * 2.2, d: 22.5 + rng() * 2.2, h: 13.5 + rng() * 3.2,
      style: 'teal', roofPlant: true, classical: false, seed: hashSeed(plan.ix, plan.iz, 150),
    });
    const fz = hall.z + hall.d / 2;
    // Ribbed front facade: tall accent fins across the arena wall.
    for (let k = -3; k <= 3; k++) {
      this._box(plan, k % 2 ? 'metalBlack' : 'hazardYellow', 0.5, hall.h * 0.82, 0.55, hall.x + k * 4.3, hall.h * 0.44, fz + 0.22);
    }
    this._addSign(plan, lm ? lm.name : 'CALDER ARENA', hall.x, Math.min(hall.h - 2.2, 11.6), fz + 0.58, 0, 18, 3.2, '#ff5540');
    // Ticket plaza in front.
    this._box(plan, 'lotPlaza', 31, 0.05, 8.6, cx - 3.0, 0.055, fz + 5.6, 0, 2.8);
    for (const sx of [-13.5, 7.5]) {
      this._box(plan, 'concreteDark', 1.2, 1.9, 1.2, cx - 3.0 + sx, 1.0, fz + 3.2, 0, 2.0);
      this._box(plan, 'emitAmber', 0.6, 0.5, 0.6, cx - 3.0 + sx, 2.2, fz + 3.2);
      this._col(plan, cx - 3.0 + sx - 0.7, cx - 3.0 + sx + 0.7, fz + 2.5, fz + 3.9, 1.95, { tag: 'pillar' });
    }
    this._addLamp(plan, x0 + 12.0, z0 + 52.8);
    this._addLamp(plan, x0 + 52.0, z0 + 52.8);
  }

  // ---------------------------------------------------------------- harvestable placement
  _findHarvestSpot(plan, rng, hx, hz, flagClear = Infinity) {
    const { x0, z0, cx, cz, flag } = plan;
    const clear = flag ? Math.max(flagClear, 13.8) : flagClear;
    for (let i = 0; i < 44; i++) {
      const x = x0 + 9.2 + hx + 0.5 + rng() * Math.max(0.1, 44.2 - hx * 2 - hz * 0.5);
      const z = z0 + 9.2 + hz + 0.5 + rng() * Math.max(0.1, 44.2 - hz * 2 - hx * 0.5);
      if (x + hx > x0 + 55.2 || z + hz > z0 + 55.2) continue;
      if (flag && Math.hypot(x - flag.x, z - flag.z) < clear + Math.max(hx, hz)) continue;
      if (this._spotBlocked(plan, x, z, hx + 0.65, hz + 0.65)) continue;
      return { x, z };
    }
    return null;
  }
  _spotBlocked(plan, x, z, hx, hz) {
    for (const c of plan.colliders) if (x + hx > c.minX && x - hx < c.maxX && z + hz > c.minZ && z - hz < c.maxZ) return true;
    for (const h of plan.harvestables) if (x + hx > h.x - h.hx && x - hx < h.x + h.hx && z + hz > h.z - h.hz && z - hz < h.z + h.hz) return true;
    return false;
  }
  _planHarvestables(plan, rng) {
    const counts = {
      plaza: { tree: 3, crate: 1, brick: 1, scrap: 1 }, park: { tree: 4, crate: 1, brick: 0, scrap: 1 },
      campus: { tree: 3, crate: 1, brick: 1, scrap: 1 }, hospital: { tree: 2, crate: 1, brick: 1, scrap: 1 },
      residential: { tree: 2, crate: 1, brick: 1, scrap: 1 }, downtown: { tree: 1, crate: 1, brick: 1, scrap: 1 },
      commercial: { tree: 1, crate: 1, brick: 1, scrap: 1 }, industrial: { tree: 1, crate: 1, brick: 1, scrap: 2 },
      arena: { tree: 2, crate: 1, brick: 1, scrap: 1 },
    }[plan.theme] || { tree: 1, crate: 1, brick: 1, scrap: 1 };
    const meta = {
      tree: { hx: 0.42, hz: 0.42, h: 3.0, ry: 0, sMin: 0.92, sMax: 1.25 },
      crate: { hx: 0.58, hz: 0.58, h: 1.0, ry: 0, sMin: 1, sMax: 1 },
      brick: { hx: 0.88, hz: 0.56, h: 1.2, ry: 0, sMin: 1, sMax: 1 },
      scrap: { hx: 1.35, hz: 0.82, h: 1.45, ry: 0, sMin: 1, sMax: 1 },
    };
    const order = ['tree', 'crate', 'brick', 'scrap'];
    for (const type of order) {
      for (let n = 0; n < counts[type]; n++) {
        const m = meta[type];
        const s = m.sMin + rng() * (m.sMax - m.sMin);
        const ry = type === 'scrap' ? (rng() - 0.5) * 0.9 + (rng() < 0.5 ? 0 : Math.PI / 2) : 0;
        const hx = type === 'scrap' ? (Math.abs(Math.cos(ry)) > 0.6 ? 1.35 : 0.95) : m.hx * s;
        const hz = type === 'scrap' ? (Math.abs(Math.cos(ry)) > 0.6 ? 0.95 : 1.35) : m.hz * s;
        let spot = this._findHarvestSpot(plan, rng, hx, hz);
        if (!spot && plan.flag) spot = this._findHarvestSpot(plan, rng, hx, hz, 12.0);
        if (!spot && (type === 'tree' || type === 'crate')) {
          // Sidewalk fallback so every outer chunk still has at least some wood to harvest.
          for (let k = 0; k < 18 && !spot; k++) {
            const edge = (rng() * 4) | 0, t = 10 + rng() * 44;
            const x = edge === 0 ? plan.x0 + 4.5 : edge === 1 ? plan.x0 + 59.5 : plan.x0 + t;
            const z = edge === 2 ? plan.z0 + 4.5 : edge === 3 ? plan.z0 + 59.5 : plan.z0 + t;
            if (!this._spotBlocked(plan, x, z, hx + 0.5, hz + 0.5)) spot = { x, z };
          }
        }
        if (!spot) continue;
        plan.harvestables.push({ type, x: spot.x, z: spot.z, hx, hz, h: m.h * s, ry, s });
      }
    }
  }
}
