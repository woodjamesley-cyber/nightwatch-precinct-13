// Fortnite-style building, editing and harvesting for Calder City.
// Fortnite scale: 5.12 m cells, 3.84 m storeys, 0.24 m walls, 1.92 m roofs.
// Walls sit on cell edges; floors, stairs and roofs fill cells.
// Materials: wood / brick / metal. Pieces are walkable, collidable and destructible.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const BUILD_CELL = 5.12;
export const BUILD_STORY = 3.84;
export const BUILD_COST = 10;
export const BUILD_MAX_STORY = 4;
export const BUILD_MATERIALS = [
  { id: 'wood', name: 'WOOD', hp: 150, matKey: 'wood' },
  { id: 'brick', name: 'BRICK', hp: 260, matKey: 'brick' },
  { id: 'metal', name: 'METAL', hp: 420, matKey: 'corrugated' },
];
export const BUILD_PIECES = ['wall', 'floor', 'stairs', 'roof'];
const PIECE_NAMES = { wall: 'WALL', floor: 'FLOOR', stairs: 'STAIRS', roof: 'ROOF' };
const PIECE_ACTIONS = [['buildWall', 'wall'], ['buildFloor', 'floor'], ['buildStairs', 'stairs'], ['buildRoof', 'roof']];
export const WALL_COLS = 3;
export const WALL_ROWS = 3;
// Shared Fortnite-scale dimensions (metres).
const WALL_T = 0.24;
const WALL_HALF_T = WALL_T / 2;
const WALL_HALF_W = BUILD_CELL / 2;
const WALL_TILE_W = BUILD_CELL / WALL_COLS;
const WALL_TILE_H = BUILD_STORY / WALL_ROWS;
const FLOOR_T = 0.32;
const FLOOR_HALF_T = FLOOR_T / 2;
const STAIR_RUN = 4.9;
const STAIR_HALF_RUN = STAIR_RUN / 2;
const ROOF_H = BUILD_STORY / 2;
const ROOF_COLLIDER_H = ROOF_H + 0.1;
export const WALL_FULL_MASK = (1 << (WALL_COLS * WALL_ROWS)) - 1;
export const WALL_WINDOW_MASK = WALL_FULL_MASK & ~(1 << 4);
export const WALL_DOOR_MASK = WALL_FULL_MASK & ~(1 << 1) & ~(1 << 4);
const WALL_PRESET_MASKS = { full: WALL_FULL_MASK, window: WALL_WINDOW_MASK, door: WALL_DOOR_MASK };
function wallMaskForState(state) { return WALL_PRESET_MASKS[state] !== undefined ? WALL_PRESET_MASKS[state] : WALL_FULL_MASK; }
function wallStateForMask(mask) {
  if (mask === WALL_FULL_MASK) return 'full';
  if (mask === WALL_WINDOW_MASK) return 'window';
  if (mask === WALL_DOOR_MASK) return 'door';
  return 'edited';
}
function countRemovedTiles(mask) { let n = 0; for (let i = 0; i < WALL_COLS * WALL_ROWS; i++) if (!(mask & (1 << i))) n++; return n; }

function tileBoxGeo(w, h, d, tile = 0, x = 0, y = 0, z = 0) {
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
  g.translate(x, y, z);
  return g;
}

function mergeAll(geos) {
  let m = null;
  try { m = mergeGeometries(geos, false); } catch { m = null; }
  for (const g of geos) g.dispose();
  if (m) { m.computeBoundingSphere(); m.computeBoundingBox(); }
  return m;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const _cam = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _hit = new THREE.Vector3();

export class BuildSystem {
  constructor(game) {
    this.game = game;
    this.map = game.map;
    this.active = false;
    this.harvesting = false;
    this.editing = null;
    this._editHoldArmed = false; this._editHoldT = 0; this._editHoldWall = null; this._editHoldFromActive = false;
    this.pieceType = 'wall';
    this.material = 0;
    this.rotation = 0;
    this.counts = { wood: 150, brick: 100, metal: 60 };
    this.pieces = new Map();
    this.geoCache = new Map();
    this.root = new THREE.Group(); this.root.name = 'build-pieces';
    game.scene.add(this.root);
    this.ghost = new THREE.Group(); this.ghost.name = 'build-ghost';
    this.ghost.visible = false;
    game.scene.add(this.ghost);
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x53e6ff, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide });
    this.ghostLineMat = new THREE.LineBasicMaterial({ color: 0xd6fdff, transparent: true, opacity: 0.95 });
    this.ghostSpecKey = '';
    this.ghostSpec = null;
    this.ghostValid = false;
    this.ghostReason = '';
    this.ghostAimPoint = new THREE.Vector3();
    this.cooldown = 0;
    this.editCd = 0;
    this.swingCd = 0;
    this.swingT = 0;
    this.aimInfo = null;
    this._lastVm = null;
    this._pickTarget = null;
    this._makePickaxe();
    this._makeEditOverlay();
  }

  _makeEditOverlay() {
    const g = new THREE.Group(); g.name = 'build-edit-overlay'; g.visible = false;
    this.game.scene.add(g);
    const pts = [];
    for (let c = 0; c <= WALL_COLS; c++) { const x = -WALL_HALF_W + c * WALL_TILE_W; pts.push(x, 0, 0, x, BUILD_STORY, 0); }
    for (let r = 0; r <= WALL_ROWS; r++) { const y = r * WALL_TILE_H; pts.push(-WALL_HALF_W, y, 0, WALL_HALF_W, y, 0); }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const gridMat = new THREE.LineBasicMaterial({ color: 0x53e6ff, transparent: true, opacity: 0.95, depthTest: true, depthWrite: false });
    const lines = new THREE.LineSegments(gridGeo, gridMat); lines.renderOrder = 30; lines.frustumCulled = false; g.add(lines);
    this.editTiles = [];
    for (let i = 0; i < WALL_COLS * WALL_ROWS; i++) {
      const row = Math.floor(i / WALL_COLS), col = i % WALL_COLS;
      const mat = new THREE.MeshBasicMaterial({ color: 0xffc247, transparent: true, opacity: 0.46, depthTest: true, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(WALL_TILE_W - 0.06, WALL_TILE_H - 0.06), mat);
      m.position.set((col - 1) * WALL_TILE_W, row * WALL_TILE_H + WALL_TILE_H / 2, 0.004);
      m.visible = false; m.renderOrder = 29; g.add(m);
      this.editTiles.push(m);
    }
    const hoverMat = new THREE.MeshBasicMaterial({ color: 0x7ff2ff, transparent: true, opacity: 0.32, depthTest: true, depthWrite: false, side: THREE.DoubleSide });
    const hover = new THREE.Mesh(new THREE.PlaneGeometry(WALL_TILE_W - 0.06, WALL_TILE_H - 0.06), hoverMat);
    hover.visible = false; hover.renderOrder = 31; g.add(hover);
    this.editHoverMesh = hover; this.editHoverMat = hoverMat;
    this.editGroup = g;
  }

  _makePickaxe() {
    // Chunky semi-realistic harvesting tool: orange grip, cyan energy bands, steel head with a glowing edge.
    const g = new THREE.Group();
    g.name = 'pickaxe';
    const orange = new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.42, metalness: 0.28 });
    const orangeDark = new THREE.MeshStandardMaterial({ color: 0xc94a0c, roughness: 0.55, metalness: 0.22 });
    const cyan = new THREE.MeshStandardMaterial({ color: 0x1fc9e8, roughness: 0.34, metalness: 0.42 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x9fb4c6, roughness: 0.3, metalness: 0.82 });
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x3b4a5a, roughness: 0.44, metalness: 0.72 });
    const edge = new THREE.MeshStandardMaterial({ color: 0xc8fbff, emissive: 0x35e6ff, emissiveIntensity: 1.9, roughness: 0.22, metalness: 0.55 });
    const bolt = new THREE.MeshStandardMaterial({ color: 0xffd15a, roughness: 0.3, metalness: 0.7 });
    const addPart = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
      m.castShadow = true; m.receiveShadow = true;
      g.add(m); return m;
    };
    // Shaft + chunky grip + pommel
    addPart(new THREE.CylinderGeometry(0.026, 0.032, 0.72, 10), steelDark, 0, -0.03, 0);
    addPart(new THREE.CylinderGeometry(0.04, 0.043, 0.22, 10), orange, 0, -0.25, 0);
    addPart(new THREE.CylinderGeometry(0.045, 0.045, 0.028, 10), cyan, 0, -0.15, 0);
    addPart(new THREE.CylinderGeometry(0.045, 0.045, 0.028, 10), cyan, 0, -0.35, 0);
    addPart(new THREE.CylinderGeometry(0.05, 0.036, 0.07, 10), orangeDark, 0, -0.405, 0);
    addPart(new THREE.SphereGeometry(0.036, 10, 7), bolt, 0, -0.445, 0);
    // Head hub + collar
    addPart(new THREE.BoxGeometry(0.17, 0.13, 0.14), steel, 0, 0.31, 0);
    addPart(new THREE.BoxGeometry(0.2, 0.045, 0.16), orange, 0, 0.365, 0);
    addPart(new THREE.BoxGeometry(0.19, 0.035, 0.155), cyan, 0, 0.255, 0);
    // Forward pick spike (chunky faceted cone) with glowing tip
    addPart(new THREE.ConeGeometry(0.075, 0.44, 4), steel, 0.29, 0.31, 0, 0, 0, -Math.PI / 2);
    addPart(new THREE.ConeGeometry(0.05, 0.16, 4), edge, 0.47, 0.31, 0, 0, 0, -Math.PI / 2);
    addPart(new THREE.BoxGeometry(0.1, 0.035, 0.1), cyan, 0.17, 0.31, 0);
    // Rear chisel blade with glowing cutting edge
    addPart(new THREE.BoxGeometry(0.24, 0.2, 0.055), steel, -0.2, 0.3, 0, 0, 0, 0.12);
    addPart(new THREE.BoxGeometry(0.055, 0.24, 0.07), edge, -0.325, 0.31, 0, 0, 0, 0.12);
    addPart(new THREE.BoxGeometry(0.12, 0.06, 0.11), orangeDark, -0.11, 0.31, 0);
    // Bolts on both sides of the hub
    for (const z of [-0.075, 0.075]) {
      addPart(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 8), bolt, 0.04, 0.31, z, Math.PI / 2, 0, 0);
      addPart(new THREE.CylinderGeometry(0.018, 0.018, 0.018, 8), bolt, -0.04, 0.31, z, Math.PI / 2, 0, 0);
    }
    // Small cyan energy cell on the back of the hub
    addPart(new THREE.BoxGeometry(0.05, 0.08, 0.05), edge, 0, 0.31, 0.09);
    g.position.set(0.36, -0.42, -0.58);
    g.rotation.set(-0.38, 0.34, 0.52);
    // Third-person camera: the first-person pickaxe must never float in front of the chase camera.
    // The group stays available as a hook for a player-model tool attachment.
    g.visible = false;
    this.pickGroup = g;
    this.game.camera.add(g);
  }

  // ---------------------------------------------------------------- geometry cache
  _pieceGeo(type, axis = 'x', state = 'full', mask = null) {
    const customWall = type === 'wall' && mask !== null && mask !== undefined && mask !== WALL_FULL_MASK;
    const key = customWall ? `wall|${axis}|m${mask}` : `${type}|${axis}|${state}`;
    let geo = this.geoCache.get(key);
    if (geo) return geo;
    let parts = [];
    if (type === 'wall') {
      const S = 2.56;
      if (customWall) {
        for (let r = 0; r < WALL_ROWS; r++) for (let c = 0; c < WALL_COLS; c++) {
          if (mask & (1 << (r * WALL_COLS + c))) parts.push(tileBoxGeo(WALL_TILE_W, WALL_TILE_H, WALL_T, S, (c - 1) * WALL_TILE_W, r * WALL_TILE_H + WALL_TILE_H / 2, 0));
        }
        geo = mergeAll(parts) || new THREE.BoxGeometry(0.02, 0.02, 0.02);
        if (axis === 'z') { geo.rotateY(-Math.PI / 2); geo.computeBoundingSphere(); geo.computeBoundingBox(); }
        this.geoCache.set(key, geo);
        return geo;
      }
      // 5.12 x 3.84 m Fortnite wall: 0.24 m panel with chunky beams and studs.
      parts.push(tileBoxGeo(BUILD_CELL - 0.24, BUILD_STORY - 0.16, WALL_T, S, 0, BUILD_STORY / 2, 0));
      parts.push(tileBoxGeo(BUILD_CELL, 0.14, 0.26, S, 0, 0.07, 0));
      parts.push(tileBoxGeo(BUILD_CELL, 0.14, 0.26, S, 0, BUILD_STORY - 0.07, 0));
      for (const x of [-2.49, 0, 2.49]) parts.push(tileBoxGeo(0.14, BUILD_STORY - 0.28, 0.26, S, x, BUILD_STORY / 2, 0));
      parts.push(tileBoxGeo(BUILD_CELL - 0.26, 0.1, 0.25, S, 0, BUILD_STORY / 2, 0));
      geo = mergeAll(parts);
      if (axis === 'z') { geo.rotateY(-Math.PI / 2); geo.computeBoundingSphere(); geo.computeBoundingBox(); }
    } else if (type === 'floor') {
      const S = 2.56;
      parts.push(tileBoxGeo(BUILD_CELL, FLOOR_T, BUILD_CELL, S, 0, 0, 0));
      for (const o of [-1.7, 1.7]) {
        parts.push(tileBoxGeo(0.18, 0.16, BUILD_CELL - 0.12, S, o, -0.08, 0));
        parts.push(tileBoxGeo(BUILD_CELL - 0.12, 0.16, 0.18, S, 0, -0.08, o));
      }
      geo = mergeAll(parts);
    } else if (type === 'stairs') {
      const S = 2.56;
      const steps = 8, run = STAIR_RUN / steps, rise = BUILD_STORY / steps;
      for (let i = 0; i < steps; i++) {
        const top = (i + 1) * rise;
        parts.push(tileBoxGeo(BUILD_CELL - 0.22, top, run + 0.03, S, 0, top / 2, -STAIR_HALF_RUN + (i + 0.5) * run));
      }
      // Sloped side stringers stay inside the 5.12 m cell and end flush with the top tread.
      const len = 5.9;
      for (const x of [-STAIR_HALF_RUN, STAIR_HALF_RUN]) {
        const sg = tileBoxGeo(0.16, 0.22, len, S, 0, 0, 0);
        sg.rotateX(-Math.atan2(BUILD_STORY, STAIR_RUN)); sg.translate(x, 1.9, 0);
        parts.push(sg);
      }
      geo = mergeAll(parts);
    } else {
      // Roof: 5.12 x 5.12 m four-sided pyramid, 1.92 m tall, on a square fascia.
      const cone = new THREE.ConeGeometry(WALL_HALF_W * Math.SQRT2, ROOF_H, 4, 1);
      cone.rotateY(Math.PI / 4);
      const uv = cone.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.6, uv.getY(i) * 3.6);
      cone.translate(0, ROOF_H / 2 + 0.1, 0);
      const rim = tileBoxGeo(BUILD_CELL, 0.2, BUILD_CELL, 2.56, 0, 0.1, 0);
      let merged = null;
      try { merged = mergeGeometries([cone, rim], false); } catch { merged = null; }
      cone.dispose(); rim.dispose();
      if (merged) { merged.computeBoundingSphere(); merged.computeBoundingBox(); }
      geo = merged || new THREE.BoxGeometry(BUILD_CELL, ROOF_H, BUILD_CELL);
    }
    this.geoCache.set(key, geo);
    return geo;
  }

  pieceMaterial(idx) {
    // Cloned materials with a faint self-lit texture so player builds stay readable in dark streets.
    if (!this._buildMats) {
      const glow = [0x3a2a18, 0x3a2018, 0x222c34];
      this._buildMats = BUILD_MATERIALS.map((m, i) => {
        const base = this.map.M[m.matKey] || this.map.M.concrete;
        const mat = base.clone();
        const tint = 1.18;
        if (mat.color) mat.color.copy(base.color).multiplyScalar(tint);
        mat.emissive = new THREE.Color(glow[i]);
        mat.emissiveIntensity = 0.6;
        if (base.map) mat.emissiveMap = base.map;
        // Keep the build material in sync when the CC0 PBR maps finish loading after the first piece is placed.
        mat.onBeforeRender = () => {
          let dirty = false;
          for (const k of ['map', 'normalMap', 'roughnessMap']) {
            if (base[k] && mat[k] !== base[k]) { mat[k] = base[k]; dirty = true; }
          }
          if (base.normalScale && mat.normalScale && mat.normalScale.x !== base.normalScale.x) { mat.normalScale.copy(base.normalScale); dirty = true; }
          if (mat.color && base.color && Math.abs(mat.color.r - base.color.r * tint) > 0.002) { mat.color.copy(base.color).multiplyScalar(tint); }
          if (Math.abs(mat.roughness - base.roughness) > 0.002) mat.roughness = base.roughness;
          if (Math.abs(mat.metalness - base.metalness) > 0.002) mat.metalness = base.metalness;
          if (dirty) { mat.emissiveMap = base.map || null; mat.needsUpdate = true; }
        };
        return mat;
      });
    }
    return this._buildMats[idx] || this.map.M.concrete;
  }

  setVisible(vmOn) {
    if (this._lastVm === vmOn) return;
    this._lastVm = vmOn;
    // Third-person only: the first-person viewmodel never renders.
    this.game.vm?.setVisible(false);
  }

  clearPieces() {
    if (this.editing) { this.editing = null; this._hideEditOverlay(); }
    if (this.pieces.size) {
      const cols = new Set();
      const all = [];
      for (const p of this.pieces.values()) {
        for (const c of p.colliders) { cols.add(c); all.push(c); }
        if (p.mesh && p.mesh.parent) p.mesh.parent.remove(p.mesh);
      }
      this.map.colliders = this.map.colliders.filter((c) => !cols.has(c));
      this.pieces.clear();
      this.map.markCollidersDirty?.();
      this._navUpdate(all);
    }
    this._hideGhost();
  }

  reset() {
    this.clearPieces();
    this.active = false; this.harvesting = false; this.editing = null;
    this._editHoldArmed = false; this._editHoldWall = null; this._hideEditOverlay();
    this.pieceType = 'wall'; this.material = 0; this.rotation = 0;
    this.counts = { wood: 150, brick: 100, metal: 60 };
    this.cooldown = 0; this.editCd = 0; this.swingCd = 0; this.swingT = 0;
    this.aimInfo = null; this._pickTarget = null;
    this.pickGroup.visible = false;
    this._setTool(false);
    this.setVisible(true);
  }

  get blocksWeapon() { return this.active || this.harvesting || !!this.editing; }

  // Third-person harvesting tool hook on the player avatar (camera pickaxe stays hidden).
  _setTool(on) {
    const model = this.game?.player?.model;
    if (model && typeof model.setTool === 'function') model.setTool(on ? 'pickaxe' : null);
  }

  // ---------------------------------------------------------------- spec + validation
  _cellOf(v) { return Math.floor(v / BUILD_CELL); }
  _cellCenter(c) { return c * BUILD_CELL + BUILD_CELL / 2; }

  _computeSpec() {
    const p = this.game.player, map = this.map;
    p.eyePos(_cam); p.forwardVec(_fwd);
    const hit = map.raycast(_cam, _fwd, 16);
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    let tx, tz, ty;
    if (hit.hit) {
      tx = _cam.x + _fwd.x * hit.dist; tz = _cam.z + _fwd.z * hit.dist; ty = _cam.y + _fwd.y * hit.dist;
    } else {
      const d0 = 7.5;
      tx = _cam.x + _fwd.x * d0; tz = _cam.z + _fwd.z * d0; ty = _cam.y + _fwd.y * d0;
    }
    // Keep the build target in front of the officer, never behind the camera shoulder.
    let dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    const ahead = dx * fx + dz * fz;
    if (ahead < 0.4) {
      const fwdDist = clamp(ahead + 4.8, 2.6, 6.2);
      tx = p.x + fx * fwdDist; tz = p.z + fz * fwdDist; d = fwdDist;
      dx = tx - p.x; dz = tz - p.z;
      ty = p.y + 0.95 + Math.max(-0.2, _fwd.y) * fwdDist;
    } else if (d < 1.6) {
      const k = 1.6 / Math.max(0.001, d);
      tx = p.x + dx * k; tz = p.z + dz * k; d = 1.6; dx = tx - p.x; dz = tz - p.z;
    }
    const maxReach = 8.2;
    if (d > maxReach) { tx = p.x + dx / d * maxReach; tz = p.z + dz / d * maxReach; dx = tx - p.x; dz = tz - p.z; d = maxReach; }
    const ux = dx / (d || 1), uz = dz / (d || 1);
    const inReach = (x, z, extra) => Math.hypot(x - p.x, z - p.z) <= maxReach + extra;
    // Aim-based storey selection: look up to build an upper floor or wall, look down to build at your feet.
    const pStory = clamp(Math.floor((p.y + 0.25) / BUILD_STORY), 0, BUILD_MAX_STORY);
    // You can build on your own storey or one storey above it, never two storeys up from the ground.
    const story = clamp(Math.floor(ty / BUILD_STORY), pStory, Math.min(BUILD_MAX_STORY, pStory + 1));
    const y = story * BUILD_STORY;
    const targets = [
      { x: tx, z: tz },
      { x: tx + ux * BUILD_CELL, z: tz + uz * BUILD_CELL },
      { x: tx - ux * BUILD_CELL * 0.5, z: tz - uz * BUILD_CELL * 0.5 },
      { x: p.x + fx * 3.2, z: p.z + fz * 3.2 },
    ];
    const type = this.pieceType;
    const mk = () => ({ type, state: 'full', story, y, rot: 0, rotY: 0 });
    if (type === 'wall') {
      let first = null;
      for (const T of targets) {
        const gx = Math.round(T.x / BUILD_CELL), gz = Math.round(T.z / BUILD_CELL);
        const cellX = this._cellOf(T.x), cellZ = this._cellOf(T.z);
        const cands = [
          { axis: 'x', off: Math.abs(T.z - gz * BUILD_CELL), cellX, cellZ, line: gz, cx: this._cellCenter(cellX), cz: gz * BUILD_CELL, key: `wx:${cellX}:${gz}:${story}` },
          { axis: 'z', off: Math.abs(T.x - gx * BUILD_CELL), cellX, cellZ, line: gx, cx: gx * BUILD_CELL, cz: this._cellCenter(cellZ), key: `wz:${gx}:${cellZ}:${story}` },
        ].sort((a, b) => a.off - b.off);
        for (const c of cands) {
          const s = { ...mk(), ...c, x: c.cx, z: c.cz };
          if (!inReach(s.cx, s.cz, 2.7)) continue;
          if (!first) first = s;
          if (!this.pieces.has(s.key)) {
            const v = this._validateSpec(s, true);
            if (v.valid) return s;
          }
        }
      }
      if (!first) {
        const fx2 = p.x + fx * 3.2, fz2 = p.z + fz * 3.2;
        const gz = Math.round(fz2 / BUILD_CELL), cellX = this._cellOf(fx2), cellZ = this._cellOf(fz2);
        first = { ...mk(), axis: 'x', cellX, cellZ, line: gz, cx: this._cellCenter(cellX), cz: gz * BUILD_CELL, x: this._cellCenter(cellX), z: gz * BUILD_CELL, key: `wx:${cellX}:${gz}:${story}` };
      }
      return first;
    }
    let first = null;
    for (const T of targets) {
      const cellX = this._cellOf(T.x), cellZ = this._cellOf(T.z);
      const cx = this._cellCenter(cellX), cz = this._cellCenter(cellZ);
      let s;
      if (type === 'floor') s = { ...mk(), cellX, cellZ, cx, cz, x: cx, z: cz, key: `f:${cellX}:${cellZ}:${story}` };
      else if (type === 'stairs') s = { ...mk(), cellX, cellZ, cx, cz, x: cx, z: cz, key: `s:${cellX}:${cellZ}:${story}`, rot: this.rotation & 3, rotY: (this.rotation & 3) * Math.PI / 2 };
      else s = { ...mk(), cellX, cellZ, cx, cz, x: cx, z: cz, key: `r:${cellX}:${cellZ}:${story}`, y: (story + 1) * BUILD_STORY };
      if (!inReach(cx, cz, 3.2)) continue;
      if (!first) first = s;
      if (!this.pieces.has(s.key)) {
        const v = this._validateSpec(s, true);
        if (v.valid) return s;
      }
    }
    return first;
  }

  _navUpdate(cols) {
    if (!cols || !cols.length || !this.map.updateNavRegion) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const c of cols) {
      if (c.minX < minX) minX = c.minX; if (c.maxX > maxX) maxX = c.maxX;
      if (c.minZ < minZ) minZ = c.minZ; if (c.maxZ > maxZ) maxZ = c.maxZ;
    }
    if (minX <= maxX && minZ <= maxZ) this.map.updateNavRegion(minX, maxX, minZ, maxZ);
  }

  _collidersForWallMask(s, mask) {
    const y = s.y, T = WALL_HALF_T, x = s.cx, z = s.cz;
    const base = { active: true, solid: true, blocksNav: true, tag: 'build', pieceType: 'wall' };
    const rect = (a0, a1, y0, y1) => {
      if (s.axis === 'x') return { ...base, minX: x + a0, maxX: x + a1, minZ: z - T, maxZ: z + T, minY: y + y0, maxY: y + y1 };
      return { ...base, minX: x - T, maxX: x + T, minZ: z + a0, maxZ: z + a1, minY: y + y0, maxY: y + y1 };
    };
    if (mask === WALL_FULL_MASK) return [rect(-WALL_HALF_W, WALL_HALF_W, 0, BUILD_STORY)];
    const out = [];
    for (let r = 0; r < WALL_ROWS; r++) {
      let c = 0;
      while (c < WALL_COLS) {
        if (!(mask & (1 << (r * WALL_COLS + c)))) { c++; continue; }
        let c1 = c;
        while (c1 + 1 < WALL_COLS && (mask & (1 << (r * WALL_COLS + c1 + 1)))) c1++;
        out.push(rect(c * WALL_TILE_W - WALL_HALF_W, (c1 + 1) * WALL_TILE_W - WALL_HALF_W, r * WALL_TILE_H, (r + 1) * WALL_TILE_H));
        c = c1 + 1;
      }
    }
    return out;
  }

  _collidersForSpec(s) {
    const y = s.y;
    const base = { active: true, solid: true, blocksNav: true, tag: 'build' };
    if (s.type === 'wall') {
      const mask = s.mask !== undefined && s.mask !== null ? s.mask : wallMaskForState(s.state || 'full');
      return this._collidersForWallMask(s, mask);
    }
    if (s.type === 'floor') {
      return [{ ...base, blocksNav: false, minX: s.cx - WALL_HALF_W, maxX: s.cx + WALL_HALF_W, minZ: s.cz - WALL_HALF_W, maxZ: s.cz + WALL_HALF_W, minY: y - FLOOR_HALF_T, maxY: y + FLOOR_HALF_T, pieceType: 'floor', walkable: true }];
    }
    if (s.type === 'stairs') {
      const dx = Math.sin(s.rotY), dz = Math.cos(s.rotY);
      const ramp = { ...base, solid: false, blocksNav: false, minX: s.cx - WALL_HALF_W, maxX: s.cx + WALL_HALF_W, minZ: s.cz - WALL_HALF_W, maxZ: s.cz + WALL_HALF_W, minY: y, maxY: y + BUILD_STORY, tag: 'ramp', pieceType: 'stairs', walkable: true, ramp: { cx: s.cx, cz: s.cz, dx, dz, halfW: STAIR_HALF_RUN, len: STAIR_RUN, height: BUILD_STORY, y } };
      // Solid back face at the high end so nobody walks through the tall end of the stairs.
      const hx = s.cx + dx * STAIR_HALF_RUN, hz = s.cz + dz * STAIR_HALF_RUN;
      const back = Math.abs(dx) > Math.abs(dz)
        ? { ...base, minX: hx - 0.06, maxX: hx + 0.06, minZ: s.cz - WALL_HALF_W, maxZ: s.cz + WALL_HALF_W, minY: y, maxY: y + BUILD_STORY, tag: 'stairBlock', pieceType: 'stairs' }
        : { ...base, minX: s.cx - WALL_HALF_W, maxX: s.cx + WALL_HALF_W, minZ: hz - 0.06, maxZ: hz + 0.06, minY: y, maxY: y + BUILD_STORY, tag: 'stairBlock', pieceType: 'stairs' };
      return [ramp, back];
    }
    return [{ ...base, minX: s.cx - WALL_HALF_W, maxX: s.cx + WALL_HALF_W, minZ: s.cz - WALL_HALF_W, maxZ: s.cz + WALL_HALF_W, minY: s.y, maxY: s.y + ROOF_COLLIDER_H, pieceType: 'roof' }];
  }

  _validateSpec(s, ignoreMats = false) {
    if (!s) return { valid: false, reason: 'INVALID' };
    if (this.pieces.has(s.key)) return { valid: false, reason: 'BLOCKED' };
    if (!ignoreMats && this.counts[BUILD_MATERIALS[this.material].id] < BUILD_COST) return { valid: false, reason: 'NO MATERIALS' };
    const cols = this._collidersForSpec(s);
    const play = this.map.play;
    for (const c of cols) {
      if (c.minX < play.minX - 1 || c.maxX > play.maxX + 1 || c.minZ < play.minZ - 1 || c.maxZ > play.maxZ + 1) return { valid: false, reason: 'OUT OF BOUNDS' };
    }
    // Flat pieces share a cell storey; block duplicates with other floors/stairs/roofs.
    if (s.type !== 'wall') {
      const level = s.type === 'roof' ? s.story + 1 : s.story;
      for (const p of this.pieces.values()) {
        if (p.type === 'wall' || p.dead) continue;
        const pl = p.type === 'roof' ? p.story + 1 : p.story;
        if (p.cellX === s.cellX && p.cellZ === s.cellZ && pl === level) return { valid: false, reason: 'BLOCKED' };
      }
      // Stairs directly under an existing floor or roof would push the player up through the slab; keep it open.
      if (s.type === 'stairs') {
        for (const p of this.pieces.values()) {
          if (p.dead || p.cellX !== s.cellX || p.cellZ !== s.cellZ) continue;
          if ((p.type === 'floor' && p.story === s.story + 1) || (p.type === 'roof' && p.story === s.story)) return { valid: false, reason: 'STAIRWELL' };
        }
      }
      // A floor or roof directly above stairs would seal the stairwell exit; keep it open.
      if (s.type === 'floor' || s.type === 'roof') {
        const stairStory = (s.type === 'roof' ? s.story + 1 : s.story) - 1;
        for (const p of this.pieces.values()) {
          if (!p.dead && p.type === 'stairs' && p.cellX === s.cellX && p.cellZ === s.cellZ && p.story === stairStory) return { valid: false, reason: 'STAIRWELL' };
        }
      }
    }
    for (const c of cols) {
      if (c.tag === 'ramp' || c.tag === 'stairBlock' || c.pieceType === 'floor' || c.pieceType === 'roof') continue;
      if (this.map.boxBlocked(c.minX, c.maxX, c.minZ, c.maxZ, c.minY, c.maxY)) return { valid: false, reason: 'BLOCKED' };
    }
    // A wall placed across an existing stair's entry or landing would seal it; allow only side walls.
    if (s.type === 'wall') {
      for (const p of this.pieces.values()) {
        if (p.dead || p.type !== 'stairs') continue;
        const sc = p.colliders?.[0]?.ramp; if (!sc) continue;
        const stairAlongX = Math.abs(sc.dx) > Math.abs(sc.dz);
        const wallAlongX = s.axis === 'x';
        if (wallAlongX === stairAlongX) continue;
        for (const c of cols) {
          if (c.maxX <= sc.cx - WALL_HALF_W + 0.06 || c.minX >= sc.cx + WALL_HALF_W - 0.06 || c.maxZ <= sc.cz - WALL_HALF_W + 0.06 || c.minZ >= sc.cz + WALL_HALF_W - 0.06) continue;
          if (c.maxY <= p.y + 0.6 || c.minY >= p.y + BUILD_STORY - 0.1) continue;
          return { valid: false, reason: 'STAIRWAY' };
        }
      }
    }
    // A roof also cannot be placed through walls on the storey above it.
    if (s.type === 'roof') {
      for (const c of cols) {
        if (this.map.boxBlocked(c.minX, c.maxX, c.minZ, c.maxZ, c.minY, c.maxY)) return { valid: false, reason: 'BLOCKED' };
      }
    }
    const p = this.game.player;
    const pFeet = p.y, pHead = p.y + 1.8;
    if (s.type === 'wall' || s.type === 'roof') {
      const top = s.y + (s.type === 'roof' ? ROOF_COLLIDER_H : BUILD_STORY);
      if (pHead > s.y && pFeet < top) {
        for (const c of cols) {
          if (this.map.circleVsAABB(p.x, p.z, 0.52, c)) return { valid: false, reason: 'TOO CLOSE' };
        }
      }
    }
    if (s.type === 'stairs') {
      const r = cols[0].ramp;
      const alongX = Math.abs(r.dx) > Math.abs(r.dz);
      // Entry zone at the low end: a wall or prop across the foot of the stairs blocks entry.
      const lowX = r.cx - r.dx * (r.len / 2), lowZ = r.cz - r.dz * (r.len / 2);
      // Outward from the low end is opposite the ramp direction.
      const outX = -Math.sign(r.dx), outZ = -Math.sign(r.dz);
      const entryDepth = 0.7, entryHalf = 0.75;
      const ex0 = alongX ? Math.min(lowX, lowX + outX * entryDepth) : lowX - entryHalf;
      const ex1 = alongX ? Math.max(lowX, lowX + outX * entryDepth) : lowX + entryHalf;
      const ez0 = alongX ? lowZ - entryHalf : Math.min(lowZ, lowZ + outZ * entryDepth);
      const ez1 = alongX ? lowZ + entryHalf : Math.max(lowZ, lowZ + outZ * entryDepth);
      if (this.map.boxBlocked(ex0, ex1, ez0, ez1, s.y + 0.05, s.y + 2.0)) return { valid: false, reason: 'BLOCKED' };
      // Ramp body: props or walls inside the stair footprint block it; side walls on the cell edge are allowed.
      const halfAlong = r.len / 2 - 0.15, halfAcross = 2.0;
      const bx0 = r.cx - (alongX ? halfAlong : halfAcross), bx1 = r.cx + (alongX ? halfAlong : halfAcross);
      const bz0 = r.cz - (alongX ? halfAcross : halfAlong), bz1 = r.cz + (alongX ? halfAcross : halfAlong);
      if (this.map.boxBlocked(bx0, bx1, bz0, bz1, s.y + 0.05, s.y + BUILD_STORY - 0.05)) return { valid: false, reason: 'BLOCKED' };
      // Reject a ramp that would rise too high right where the officer stands; low ramps lift the officer safely.
      const lx = p.x - r.cx, lz = p.z - r.cz;
      const along = lx * r.dx + lz * r.dz, across = lx * r.dz - lz * r.dx;
      if (Math.abs(across) <= r.halfW + 0.3 && Math.abs(along) <= r.len / 2 + 0.3) {
        const k = clamp((along + r.len / 2) / r.len, 0, 1);
        if (r.y + k * r.height > pFeet + 1.15) return { valid: false, reason: 'TOO CLOSE' };
      }
    }
    return { valid: true, reason: '' };
  }

  _hideGhost() {
    this.ghost.visible = false;
    if (this.ghostSpecKey) {
      for (const ch of [...this.ghost.children]) this.ghost.remove(ch);
      if (this._ghostEdges) { this._ghostEdges.dispose(); this._ghostEdges = null; }
    }
    this.ghostSpecKey = ''; this.ghostSpec = null; this.ghostValid = false; this.ghostReason = '';
  }

  _updateGhost() {
    const s = this._computeSpec();
    const v = this._validateSpec(s);
    this.ghostSpec = s; this.ghostValid = v.valid; this.ghostReason = v.reason;
    this.ghostAimPoint.set(s.cx, s.y, s.cz);
    const key = `${s.key}|${s.axis || ''}|${s.rotY || 0}|${this.material}|${v.valid ? 1 : 0}`;
    if (key === this.ghostSpecKey) return;
    for (const ch of [...this.ghost.children]) this.ghost.remove(ch);
    if (this._ghostEdges) { this._ghostEdges.dispose(); this._ghostEdges = null; }
    const geo = this._pieceGeo(s.type, s.axis || 'x', 'full');
    this.ghostMat.color.setHex(v.valid ? 0x53e6ff : 0xff5a4a);
    this.ghostLineMat.color.setHex(v.valid ? 0xd6fdff : 0xffc2ba);
    const mesh = new THREE.Mesh(geo, this.ghostMat);
    mesh.position.set(s.cx, s.y, s.cz);
    mesh.rotation.y = s.type === 'stairs' ? s.rotY : 0;
    mesh.renderOrder = 4;
    this.ghost.add(mesh);
    const eg = new THREE.EdgesGeometry(geo, 28);
    const lines = new THREE.LineSegments(eg, this.ghostLineMat);
    lines.position.copy(mesh.position); lines.rotation.copy(mesh.rotation); lines.renderOrder = 5;
    this.ghost.add(lines);
    this._ghostEdges = eg;
    this.ghost.visible = true;
    this.ghostSpecKey = key;
  }

  _place(s) {
    const matDef = BUILD_MATERIALS[this.material];
    if (this.counts[matDef.id] < BUILD_COST) return false;
    const mask = s.type === 'wall' ? (s.mask !== undefined && s.mask !== null ? s.mask : wallMaskForState(s.state || 'full')) : null;
    const state = s.type === 'wall' ? wallStateForMask(mask) : (s.state || 'full');
    const geo = this._pieceGeo(s.type, s.axis || 'x', state, mask);
    const mesh = new THREE.Mesh(geo, this.pieceMaterial(this.material));
    mesh.position.set(s.cx, s.y, s.cz);
    mesh.rotation.y = s.type === 'stairs' ? s.rotY : 0;
    this.root.add(mesh);
    const piece = {
      key: s.key, type: s.type, axis: s.axis || 'x', state, mask, cellX: s.cellX, cellZ: s.cellZ,
      line: s.line, story: s.story, cx: s.cx, cz: s.cz, y: s.y, rotY: s.rotY || 0,
      material: this.material, hp: matDef.hp, maxHp: matDef.hp, mesh, colliders: [], collider: null, dead: false, hitT: 0,
    };
    for (const c of this._collidersForSpec({ ...s, mask, state })) {
      const col = { ...c, active: true, solid: c.solid !== false, blocksNav: c.blocksNav !== false, piece, __owner: 'build' };
      piece.colliders.push(col);
      this.map.colliders.push(col);
    }
    piece.collider = piece.colliders[0];
    this.pieces.set(piece.key, piece);
    this.map.markCollidersDirty?.();
    this._navUpdate(piece.colliders);
    this.counts[matDef.id] -= BUILD_COST;
    // Safety net: never leave the officer trapped inside a freshly placed piece.
    const p = this.game.player;
    if (p && !p.dead) {
      if (piece.type === 'stairs') {
        const r = piece.colliders[0]?.ramp;
        if (r) {
          const lx = p.x - r.cx, lz = p.z - r.cz;
          const along = lx * r.dx + lz * r.dz, across = lx * r.dz - lz * r.dx;
          if (Math.abs(across) <= r.halfW && Math.abs(along) <= r.len / 2) {
            const k = clamp((along + r.len / 2) / r.len, 0, 1);
            const top = r.y + k * r.height;
            if (top > p.y && top - p.y <= 1.15) { p.y = top; p.vy = 0; p.grounded = true; }
          }
        }
      } else if (piece.type === 'wall' || piece.type === 'roof') {
        const pos = { x: p.x, z: p.z };
        this.map.resolveCircle(pos, 0.34, p.y);
        p.x = pos.x; p.z = pos.z;
      }
    }
    this.game.audio?.playMeleeSwing?.({ volume: 0.22 });
    return true;
  }

  // ---------------------------------------------------------------- editing + damage
  _aimHit(maxDist = 13) {
    const p = this.game.player;
    p.eyePos(_cam); p.forwardVec(_fwd);
    const hit = this.map.raycast(_cam, _fwd, maxDist);
    if (hit.hit) _hit.set(_cam.x + _fwd.x * hit.dist, _cam.y + _fwd.y * hit.dist, _cam.z + _fwd.z * hit.dist);
    hit.point = _hit;
    return hit;
  }

  _applyWallMask(piece, mask) {
    if (!piece || piece.dead || piece.type !== 'wall') return;
    mask = (mask & WALL_FULL_MASK) >>> 0;
    if (!mask) return;
    const oldCols = piece.colliders.slice();
    const old = new Set(oldCols);
    this.map.colliders = this.map.colliders.filter((c) => !old.has(c));
    piece.mask = mask;
    piece.state = wallStateForMask(mask);
    piece.mesh.geometry = this._pieceGeo('wall', piece.axis, piece.state, mask);
    const defs = this._collidersForSpec(piece);
    piece.colliders = defs.map((c) => ({ ...c, active: true, solid: c.solid !== false, blocksNav: c.blocksNav !== false, piece, __owner: 'build' }));
    for (const c of piece.colliders) this.map.colliders.push(c);
    piece.collider = piece.colliders[0] || null;
    this.map.markCollidersDirty?.();
    this._navUpdate(oldCols.concat(piece.colliders));
    // If an edit closes a tile on top of the officer, push them clear instead of trapping them.
    const pl = this.game.player;
    if (pl && !pl.dead) {
      const pos = { x: pl.x, z: pl.z };
      this.map.resolveCircle(pos, 0.34, pl.y);
      pl.x = pos.x; pl.z = pos.z;
    }
  }

  _setWallState(piece, state) {
    if (!piece || piece.dead || piece.type !== 'wall') return;
    this._applyWallMask(piece, wallMaskForState(state));
  }

  _findAimedWall(maxDist = 13) {
    const p = this.game.player;
    p.eyePos(_cam); p.forwardVec(_fwd);
    const hit = this.map.raycast(_cam, _fwd, maxDist);
    if (hit.hit && hit.collider) {
      const hp = hit.collider.piece;
      if (hp && !hp.dead && hp.type === 'wall') return hp;
      if (hit.collider.tag !== 'ground') return null;
    }
    // Plane fallback for edited walls whose opening the ray passes through.
    let bestT = Infinity, best = null;
    for (const cand of this.pieces.values()) {
      if (cand.dead || cand.type !== 'wall') continue;
      const alongX = cand.axis === 'x';
      const denom = alongX ? _fwd.z : _fwd.x;
      if (Math.abs(denom) < 1e-4) continue;
      const t = ((alongX ? cand.cz : cand.cx) - (alongX ? _cam.z : _cam.x)) / denom;
      if (t < 0.3 || t > maxDist || t >= bestT) continue;
      const hx = _cam.x + _fwd.x * t, hy = _cam.y + _fwd.y * t, hz = _cam.z + _fwd.z * t;
      if (Math.abs((alongX ? hx : hz) - (alongX ? cand.cx : cand.cz)) > WALL_HALF_W) continue;
      if (hy < cand.y - 0.05 || hy > cand.y + BUILD_STORY + 0.05) continue;
      bestT = t; best = cand;
    }
    return best;
  }

  canEditAimed() { return this.editCd <= 0 && !!this._findAimedWall(13); }

  _showEditOverlay() { this._updateEditOverlay(); }

  _hideEditOverlay() { if (this.editGroup) this.editGroup.visible = false; }

  _updateEditOverlay() {
    const ed = this.editing;
    if (!ed) { this._hideEditOverlay(); return; }
    const piece = ed.piece;
    // Float the overlay just in front of the camera-facing wall face and keep depth testing on.
    const nxW = piece.axis === 'z' ? -1 : 0, nzW = piece.axis === 'x' ? 1 : 0;
    const camP = this.game.camera.position;
    const side = ((camP.x - piece.cx) * nxW + (camP.z - piece.cz) * nzW) >= 0 ? 1 : -1;
    const off = side * (WALL_HALF_T + 0.06);
    this.editGroup.position.set(piece.cx + nxW * off, piece.y, piece.cz + nzW * off);
    this.editGroup.rotation.y = piece.axis === 'z' ? -Math.PI / 2 : 0;
    this.editGroup.visible = true;
    for (let i = 0; i < this.editTiles.length; i++) this.editTiles[i].visible = !(ed.mask & (1 << i));
    const h = ed.hover;
    if (h >= 0 && h < WALL_COLS * WALL_ROWS) {
      const row = Math.floor(h / WALL_COLS), col = h % WALL_COLS;
      this.editHoverMesh.position.set((col - 1) * WALL_TILE_W, row * WALL_TILE_H + WALL_TILE_H / 2, 0.008);
      this.editHoverMesh.visible = true;
      this.editHoverMat.color.setHex(ed.mask & (1 << h) ? 0x7fffe0 : 0xa8ff8f);
    } else {
      this.editHoverMesh.visible = false;
    }
  }

  _updateEditHover() {
    const ed = this.editing; if (!ed) return;
    const piece = ed.piece, p = this.game.player;
    p.eyePos(_cam); p.forwardVec(_fwd);
    const alongX = piece.axis === 'x';
    const denom = alongX ? _fwd.z : _fwd.x;
    let hover = -1;
    if (Math.abs(denom) > 1e-4) {
      const t = ((alongX ? piece.cz : piece.cx) - (alongX ? _cam.z : _cam.x)) / denom;
      if (t > 0.15 && t < 12) {
        const hx = _cam.x + _fwd.x * t, hy = _cam.y + _fwd.y * t, hz = _cam.z + _fwd.z * t;
        const u = alongX ? hx - piece.cx : hz - piece.cz;
        const v = hy - piece.y;
        if (u >= -WALL_HALF_W && u <= WALL_HALF_W && v >= 0 && v <= BUILD_STORY) {
          const col = Math.min(WALL_COLS - 1, Math.max(0, Math.floor((u + WALL_HALF_W) / WALL_TILE_W)));
          const row = Math.min(WALL_ROWS - 1, Math.max(0, Math.floor(v / WALL_TILE_H)));
          hover = row * WALL_COLS + col;
        }
      }
    }
    ed.hover = hover;
    this._updateEditOverlay();
  }

  _enterEdit(piece) {
    if (!piece || piece.dead || piece.type !== 'wall') return false;
    const g = this.game, p = g.player;
    const prevActive = this.active;
    const mask = piece.mask !== undefined && piece.mask !== null ? piece.mask : wallMaskForState(piece.state || 'full');
    piece.mask = mask;
    this.active = true; this.harvesting = false;
    this._editHoldArmed = false; this._editHoldWall = null;
    this._setTool(false);
    this.pickGroup.visible = false; this.setVisible(false); this._hideGhost(); this.ghostSpecKey = '';
    this.aimInfo = null;
    this.editing = { piece, mask, originalMask: mask, hover: -1, drag: false, dragValue: false, prevActive };
    p.cancelReload?.(); p.cancelMelee?.(); p.adsToggle = false;
    this._showEditOverlay(piece);
    this._updateEditHover();
    this.editCd = 0.22; this.cooldown = 0.15;
    g.audio?.playUi?.('toggle');
    return true;
  }

  _exitEdit(applyMask = null) {
    const ed = this.editing; if (!ed) return;
    if (applyMask !== null && applyMask !== undefined) this._applyWallMask(ed.piece, applyMask);
    this.editing = null; this._hideEditOverlay();
    this.active = !!ed.prevActive;
    this._setTool(false);
    this.ghostSpecKey = ''; this.cooldown = 0.14; this.editCd = 0.22;
    if (this.active) { this.setVisible(false); this._updateGhost(); }
    else { this._hideGhost(); this.pickGroup.visible = false; this.setVisible(true); }
  }

  _updateEdit(dt) {
    const g = this.game, input = g.input, ed = this.editing;
    if (!ed) return;
    if (!ed.piece || ed.piece.dead) { this._exitEdit(null); return; }
    this.pickGroup.visible = false; this.setVisible(false); this._hideGhost(); this.aimInfo = null;
    this._updateEditHover();
    const isPad = input.device === 'controller';
    const confirm = isPad ? input.wasPressed('buildMode') : input.wasPressed('buildEdit');
    const cancel = !isPad && input.wasPressed('buildMode');
    const reset = input.wasPressed('buildRotate') || (!isPad && input.wasPressed('ads'));
    if (cancel) { this._exitBuild(); return; }
    if (reset) {
      ed.mask = WALL_FULL_MASK; ed.drag = false;
      this._updateEditOverlay();
      g.audio?.playUi?.('toggle');
      g.notify?.('EDIT RESET — CONFIRM TO APPLY', '');
    }
    if (input.wasPressed('fire')) {
      if (ed.hover >= 0) {
        const bit = 1 << ed.hover;
        ed.dragValue = !(ed.mask & bit);
        ed.drag = true;
        if (ed.dragValue) ed.mask |= bit; else ed.mask &= ~bit;
        g.audio?.playUi?.('click');
        this._updateEditOverlay();
      }
    }
    if (ed.drag) {
      if (!input.isDown('fire')) ed.drag = false;
      else if (ed.hover >= 0) {
        const bit = 1 << ed.hover;
        const has = !!(ed.mask & bit);
        if (has !== ed.dragValue) {
          if (ed.dragValue) ed.mask |= bit; else ed.mask &= ~bit;
          this._updateEditOverlay();
        }
      }
    }
    if (confirm) {
      if (ed.mask === 0) {
        g.notify?.('CANNOT REMOVE ALL TILES', 'warn');
        g.audio?.playDryFire?.();
        return;
      }
      const mask = ed.mask, changed = mask !== ed.originalMask;
      this._exitEdit(changed ? mask : null);
      g.notify?.(changed ? 'WALL EDITED' : 'EDIT CLOSED', '');
      g.audio?.playUi?.('confirm');
    }
  }

  destroyPiece(piece, info = {}) {
    if (!piece || piece.dead) return;
    if (this.editing && this.editing.piece === piece) this._exitEdit(null);
    piece.dead = true;
    const oldCols = piece.colliders;
    const old = new Set(oldCols);
    this.map.colliders = this.map.colliders.filter((c) => !old.has(c));
    if (piece.mesh && piece.mesh.parent) piece.mesh.parent.remove(piece.mesh);
    this.pieces.delete(piece.key);
    this.map.markCollidersDirty?.();
    this._navUpdate(oldCols);
    const pt = info.point || { x: piece.cx, y: piece.y + BUILD_STORY / 2, z: piece.cz };
    const col = piece.material === 0 ? 0xb08a5c : piece.material === 1 ? 0xb07a68 : 0x9aa6b2;
    this.game.effects?.dust(pt, 0, 1, 0, col, 10);
    if (piece.material === 2) this.game.effects?.sparks(pt, 0, 1, 0, 0xffc27a, 6, 3.4);
    this.game.audio?.playMeleeHit?.({ volume: 0.55 });
  }

  damagePiece(piece, dmg, info = {}) {
    if (!piece || piece.dead) return;
    piece.hp -= dmg;
    piece.hitT = 0.2;
    if (piece.hp <= 0) this.destroyPiece(piece, info);
  }

  damageInRadius(x, y, z, radius, dmg, info = {}) {
    let destroyed = 0, hit = 0;
    for (const piece of [...this.pieces.values()]) {
      if (piece.dead) continue;
      let dmin = Infinity;
      for (const c of piece.colliders) {
        const dx = x < c.minX ? c.minX - x : x > c.maxX ? x - c.maxX : 0;
        const dy = y < c.minY ? c.minY - y : y > c.maxY ? y - c.maxY : 0;
        const dz = z < c.minZ ? c.minZ - z : z > c.maxZ ? z - c.maxZ : 0;
        const d = Math.hypot(dx, dy, dz);
        if (d < dmin) dmin = d;
      }
      if (dmin > radius) continue;
      const f = clamp(1 - dmin / (radius * 1.12), 0.22, 1);
      const wasDead = piece.dead;
      this.damagePiece(piece, dmg * f, info);
      hit++;
      if (!wasDead && piece.dead) destroyed++;
    }
    return { hit, destroyed };
  }

  countPieceTypes() {
    const out = { wall: 0, floor: 0, stairs: 0, roof: 0, edited: 0 };
    for (const p of this.pieces.values()) { out[p.type] = (out[p.type] || 0) + 1; if (p.type === 'wall' && p.state !== 'full') out.edited++; }
    return out;
  }

  // ---------------------------------------------------------------- harvesting
  _addMat(resource, n) {
    const cur = this.counts[resource] || 0;
    const next = Math.min(999, cur + n);
    this.counts[resource] = next;
    return next - cur;
  }

  _swingPick(hit) {
    this.swingT = 0.36; this.swingCd = 0.5;
    this.game.audio?.playMeleeSwing?.();
    this.game.input.rumble?.(0.2, 0.18, 65);
    if (!hit || !hit.hit || !hit.collider) return;
    const pt = hit.point || { x: _hit.x, y: _hit.y, z: _hit.z };
    const node = hit.collider.node;
    if (node && !node.dead) {
      const def = node.def;
      node.hp -= 34; node.hitT = 0.22;
      let gain = this._addMat(def.resource, node.gain);
      const col = def.resource === 'wood' ? 0xc79a5e : def.resource === 'brick' ? 0xc28f7e : 0xa9b4bd;
      this.game.effects?.dust({ x: node.x, y: 1.1, z: node.z }, 0, 1, 0, col, 6);
      this.game.audio?.playMeleeHit?.({ volume: 0.6 });
      if (node.hp <= 0) {
        gain += this._addMat(def.resource, node.bonus);
        this.game.map.chunkManager?.destroyNode(node);
        this.game.effects?.dust({ x: node.x, y: 1.0, z: node.z }, 0, 1, 0, col, 12);
        this.game.notify?.(`${node.name} HARVESTED  +${gain} ${def.resource.toUpperCase()}`, 'ok');
        this.game.audio?.playPickup?.('ammo');
      } else if (gain > 0) {
        this.game.notify?.(`+${gain} ${def.resource.toUpperCase()}  ·  ${node.name} ${Math.max(0, Math.ceil(node.hp))}/${node.maxHp}`, '');
      }
      this._pickTarget = null;
      return;
    }
    const piece = hit.collider.piece;
    if (piece && !piece.dead) {
      // Breaking a built piece must not pay out materials, or build-then-harvest would duplicate resources.
      this.damagePiece(piece, 34, { from: this.game.player, attacker: 'player', weapon: 'PICKAXE', point: pt });
      return;
    }
    this.game.effects?.dust(pt, hit.nx || 0, hit.ny || 1, hit.nz || 0, 0x9aa2ad, 3);
  }

  // ---------------------------------------------------------------- per-frame update
  cancelBuildState() {
    this.active = false; this.harvesting = false; this.editing = null;
    this._editHoldArmed = false; this._editHoldWall = null;
    this._hideGhost(); this._hideEditOverlay();
    this._setTool(false);
    if (this.pickGroup) this.pickGroup.visible = false;
  }
  _enterBuild(pieceType = null) {
    const p = this.game.player;
    this.active = true; this.harvesting = false; this.editing = null; this._hideEditOverlay();
    this._setTool(false);
    this.pickGroup.visible = false;
    if (pieceType && PIECE_NAMES[pieceType]) this.pieceType = pieceType;
    p.cancelReload?.(); p.cancelMelee?.(); p.adsToggle = false;
    if (this.pieceType === 'stairs') this.rotation = this._dirFromYaw(p.yaw);
    this.cooldown = 0.22; this.editCd = 0.18;
    this.aimInfo = null; this.ghostSpecKey = '';
    this.game.audio?.playUi?.('toggle');
    this._updateGhost();
  }
  _exitBuild() {
    if (this.editing) { this.editing = null; this._hideEditOverlay(); }
    this.active = false; this._hideGhost(); this.ghostSpecKey = '';
    this._editHoldArmed = false; this._editHoldWall = null;
    this._setTool(false);
    this.game.audio?.playUi?.('toggle');
  }
  _enterHarvest() {
    const p = this.game.player;
    this.active = false; this.harvesting = true; this.editing = null; this._hideEditOverlay();
    this._hideGhost(); this.ghostSpecKey = '';
    p.cancelReload?.(); p.cancelMelee?.(); p.adsToggle = false;
    this.swingCd = 0.05; this.aimInfo = null;
    this.game.audio?.playUi?.('toggle');
    this._setTool(true);
    this.setVisible(false); this.pickGroup.visible = false;
  }
  _pressedPieceType(input) {
    for (const [act, type] of PIECE_ACTIONS) if (input.wasPressed(act)) return type;
    return null;
  }
  _dirFromYaw(yaw) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let best = 0, bd = -Infinity;
    for (let i = 0; i < 4; i++) {
      const ry = i * Math.PI / 2;
      const d = fx * Math.sin(ry) + fz * Math.cos(ry);
      if (d > bd) { bd = d; best = i; }
    }
    return best;
  }
  _setPieceType(type) {
    if (this.pieceType === type) return;
    this.pieceType = type;
    if (type === 'stairs') this.rotation = this._dirFromYaw(this.game.player.yaw);
    this.ghostSpecKey = '';
    this.cooldown = Math.min(this.cooldown, 0.12);
    this.game.audio?.playUi?.('toggle');
  }

  update(dt) {
    const g = this.game, p = g.player, input = g.input;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.editCd = Math.max(0, this.editCd - dt);
    this.swingCd = Math.max(0, this.swingCd - dt);
    if (this.swingT > 0) this.swingT = Math.max(0, this.swingT - dt);
    // Hit wobble on damaged pieces.
    for (const piece of this.pieces.values()) {
      if (piece.hitT > 0) {
        piece.hitT -= dt;
        const k = Math.max(0, piece.hitT / 0.2);
        piece.mesh.scale.setScalar(1 + 0.03 * k);
        if (piece.hitT <= 0) piece.mesh.scale.setScalar(1);
      }
    }
    const inVeh = !!g.vehicles?.current;
    const alive = !p.dead;
    if (!alive || inVeh) {
      if (this.active || this.harvesting || this.editing) { this.cancelBuildState(); this.aimInfo = null; }
      this.pickGroup.visible = false;
      this.setVisible(alive && !inVeh);
      return;
    }
    const isPad = input.device === 'controller';
    // Controller: hold B / Circle to edit an aimed wall; tap to toggle build mode.
    if (this._editHoldArmed) {
      const wall = this._editHoldWall;
      if (isPad && input.isDown('buildMode') && wall && !wall.dead) {
        this._editHoldT += dt;
        if (this._editHoldT >= 0.28) {
          this._editHoldArmed = false; this._editHoldWall = null;
          this._enterEdit(wall);
          return;
        }
        if (this.active) this._updateGhost(); else { this.setVisible(true); this.pickGroup.visible = false; }
        return;
      }
      const fromActive = this._editHoldFromActive;
      this._editHoldArmed = false; this._editHoldWall = null;
      if (fromActive) this._exitBuild(); else this._enterBuild();
      return;
    }
    if (this.editing) {
      this._updateEdit(dt);
      return;
    }
    if (!this.active && !this.harvesting) {
      // Keyboard F1-F4 enter build mode with that piece selected.
      if (!isPad) {
        const pType = this._pressedPieceType(input);
        if (pType) { this._enterBuild(pType); return; }
      }
      if (isPad && input.wasPressed('buildMode')) {
        const wall = this._findAimedWall();
        if (wall) {
          this._editHoldArmed = true; this._editHoldT = 0; this._editHoldWall = wall; this._editHoldFromActive = false;
          return;
        }
        this._enterBuild(); return;
      }
      if (input.wasPressed('buildMode')) { this._enterBuild(); return; }
      if (input.wasPressed('buildEdit') && this.editCd <= 0) {
        const wall = this._findAimedWall();
        if (wall) { this._enterEdit(wall); return; }
      }
      if (input.wasPressed('harvest')) { this._enterHarvest(); return; }
      this.setVisible(true); this.pickGroup.visible = false; this.aimInfo = null;
      return;
    }

    if (this.active) {
      this.pickGroup.visible = false;
      this.aimInfo = null;
      // Controller Y / Triangle in build mode switches to the pickaxe.
      if (isPad && input.wasPressed('interact')) { this._enterHarvest(); return; }
      // Controller B: tap exits build mode, hold edits an aimed wall.
      if (isPad && input.wasPressed('buildMode')) {
        const wall = this._findAimedWall();
        if (wall) {
          this._editHoldArmed = true; this._editHoldT = 0; this._editHoldWall = wall; this._editHoldFromActive = true;
          return;
        }
        this._exitBuild(); return;
      }
      if (!isPad && input.wasPressed('buildMode')) { this._exitBuild(); return; }
      // Keyboard G / touch EDIT enters full edit mode on an aimed wall.
      if (!isPad && input.wasPressed('buildEdit') && this.editCd <= 0) {
        const wall = this._findAimedWall();
        if (wall) { this._enterEdit(wall); return; }
        g.notify?.('AIM AT YOUR WALL TO EDIT', '');
      }
      if (input.wasPressed('harvest')) { this._enterHarvest(); return; }
      if (!isPad) {
        if (input.wasPressed('weapon1')) { this._exitBuild(); p.switchTo('primary'); return; }
        if (input.wasPressed('weapon2')) { this._exitBuild(); p.switchTo('sidearm'); return; }
        if (input.wasPressed('swapWeapon')) { this._exitBuild(); p.switchTo(p.current === 'primary' ? 'sidearm' : 'primary'); return; }
      }
      let piecePressed = null;
      for (const [act, type] of PIECE_ACTIONS) if (input.wasPressed(act)) { piecePressed = type; break; }
      let skipPlace = false, piecePlacePressed = false;
      if (piecePressed) {
        if (this.pieceType !== piecePressed) {
          this._setPieceType(piecePressed);
          skipPlace = true;
          this.cooldown = Math.max(this.cooldown, 0.1);
        } else {
          piecePlacePressed = true;
        }
      }
      if (input.wasPressed('buildRotate')) {
        this.rotation = (this.rotation + 1) & 3;
        this.ghostSpecKey = '';
        g.audio?.playUi?.('toggle');
      }
      const matPressed = isPad ? input.wasPressed('buildMaterial') : input.wasPressed('ads');
      if (matPressed) {
        this.material = (this.material + 1) % BUILD_MATERIALS.length;
        this.ghostSpecKey = '';
        g.audio?.playUi?.('toggle');
        g.notify?.(`MATERIAL: ${BUILD_MATERIALS[this.material].name}`, '');
      }
      this._updateGhost();
      const matDef = BUILD_MATERIALS[this.material];
      const firePressed = input.wasPressed('fire') && !skipPlace;
      const fireHeld = input.isDown('fire') && !skipPlace;
      let pieceHeld = false;
      if (isPad) {
        const curAct = PIECE_ACTIONS.find(([, t]) => t === this.pieceType);
        if (curAct && input.isDown(curAct[0])) pieceHeld = true;
      }
      const pressed = piecePlacePressed || firePressed;
      const held = fireHeld || pieceHeld;
      const wantPlace = pressed || (held && this.cooldown <= 0);
      if (wantPlace && this.cooldown <= 0) {
        const s = this.ghostSpec;
        const v = s ? this._validateSpec(s) : { valid: false, reason: 'INVALID' };
        if (v.valid) {
          if (this._place(s)) {
            // Holding fire or the selected piece button keeps placing (turbo build).
            this.cooldown = pressed ? 0.13 : 0.095;
            this.ghostSpecKey = '';
            this._updateGhost();
          }
        } else {
          this.cooldown = pressed ? 0.26 : 0.2;
          g.audio?.playDryFire?.();
          if (pressed) {
            const msg = v.reason === 'NO MATERIALS' ? `NOT ENOUGH ${matDef.name}` : v.reason === 'TOO CLOSE' ? 'TOO CLOSE — STEP BACK' : 'CANNOT BUILD THERE';
            g.notify?.(msg, 'warn');
          }
        }
      }
      return;
    }

    if (this.harvesting) {
      // Third-person: keep the camera-attached pickaxe hidden; harvesting still works from the camera ray.
      this.pickGroup.visible = false;
      this.pickGroup.position.set(0.36, -0.42, -0.58);
      const sw = this.swingT > 0 ? Math.sin((1 - this.swingT / 0.36) * Math.PI) : 0;
      const bobT = g.time * 2.2 + Math.sin(g.time * 1.3) * 0.5;
      this.pickGroup.position.y += Math.sin(bobT) * 0.008 + Math.min(0.03, p.speed * 0.006) * Math.sin(g.time * 9);
      this.pickGroup.rotation.set(-0.38 - sw * 1.32, 0.34 + sw * 0.32, 0.52 - sw * 0.72);
      if (input.wasPressed('harvest') || input.wasPressed('buildMode') || (isPad && input.wasPressed('interact'))) {
        this.harvesting = false; this.aimInfo = null; this._pickTarget = null;
        if (input.wasPressed('buildMode')) this._enterBuild();
        else { this._setTool(false); this.pickGroup.visible = false; this.setVisible(true); this.game.audio?.playUi?.('toggle'); }
        return;
      }
      if (!isPad) {
        const pType = this._pressedPieceType(input);
        if (pType) { this.harvesting = false; this.pickGroup.visible = false; this._enterBuild(pType); return; }
      }
      if (input.wasPressed('weapon1')) { this.harvesting = false; this.aimInfo = null; this.pickGroup.visible = false; this._setTool(false); p.switchTo('primary'); return; }
      if (input.wasPressed('weapon2')) { this.harvesting = false; this.aimInfo = null; this.pickGroup.visible = false; this._setTool(false); p.switchTo('sidearm'); return; }
      if (input.wasPressed('swapWeapon')) { this.harvesting = false; this.aimInfo = null; this.pickGroup.visible = false; this._setTool(false); p.switchTo(p.current === 'primary' ? 'sidearm' : 'primary'); return; }
      const hit = this._aimHit(4.6);
      let info = null;
      if (hit.hit && hit.collider) {
        const node = hit.collider.node;
        const piece = hit.collider.piece;
        if (node && !node.dead) {
          info = { kind: 'node', title: node.name, sub: `${Math.ceil(node.hp)} / ${node.maxHp} HP  ·  +${node.gain} ${node.def.resource.toUpperCase()}`, resource: node.def.resource };
        } else if (piece && !piece.dead) {
          const md = BUILD_MATERIALS[piece.material];
          info = { kind: 'piece', title: `${md.name} ${PIECE_NAMES[piece.type]}${piece.state !== 'full' ? ' (' + piece.state.toUpperCase() + ')' : ''}`, sub: `${Math.ceil(piece.hp)} / ${piece.maxHp} HP`, resource: md.id };
        }
      }
      this.aimInfo = info;
      if ((input.isDown('fire') || input.wasPressed('fire')) && this.swingCd <= 0) this._swingPick(hit);
    }
  }

  getHudState() {
    return {
      active: this.active, harvesting: this.harvesting, editing: !!this.editing, pieceType: this.pieceType, pieceName: PIECE_NAMES[this.pieceType] || 'WALL',
      material: this.material, materialName: BUILD_MATERIALS[this.material].name, counts: { ...this.counts },
      materials: BUILD_MATERIALS.map((m) => ({ ...m, count: this.counts[m.id] })), cost: BUILD_COST,
      valid: this.ghostValid, reason: this.ghostReason, rotation: this.rotation, aim: this.aimInfo,
      editRemoved: this.editing ? countRemovedTiles(this.editing.mask) : 0, editTotal: WALL_COLS * WALL_ROWS,
      editMask: this.editing ? this.editing.mask : null, editHover: this.editing ? this.editing.hover : -1,
      editCanConfirm: this.editing ? this.editing.mask !== 0 : false,
      pieces: this.countPieceTypes(), totalPieces: this.pieces.size, swing: this.swingT > 0,
    };
  }
}
