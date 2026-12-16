// Fortnite-style building, editing and harvesting for Calder City.
// Grid: 4 m cells, 3 m storeys. Walls sit on cell edges; floors, stairs and roofs fill cells.
// Materials: wood / brick / metal. Pieces are walkable, collidable and destructible.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const BUILD_CELL = 4;
export const BUILD_STORY = 3;
export const BUILD_COST = 10;
export const BUILD_MAX_STORY = 4;
export const BUILD_MATERIALS = [
  { id: 'wood', name: 'WOOD', hp: 150, matKey: 'wood' },
  { id: 'brick', name: 'BRICK', hp: 260, matKey: 'brick' },
  { id: 'metal', name: 'METAL', hp: 420, matKey: 'corrugated' },
];
export const BUILD_PIECES = ['wall', 'floor', 'stairs', 'roof'];
const PIECE_NAMES = { wall: 'WALL', floor: 'FLOOR', stairs: 'STAIRS', roof: 'ROOF' };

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
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x6ff5d0, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide });
    this.ghostLineMat = new THREE.LineBasicMaterial({ color: 0xa8ffe9, transparent: true, opacity: 0.9 });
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
    this.aimedPiece = null;
    this._lastVm = null;
    this._pickTarget = null;
    this._makePickaxe();
  }

  _makePickaxe() {
    const g = new THREE.Group();
    g.name = 'pickaxe';
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.8, metalness: 0.05 });
    const grip = new THREE.MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.85, metalness: 0.1 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xaeb6bd, roughness: 0.34, metalness: 0.85 });
    const edge = new THREE.MeshStandardMaterial({ color: 0xd6dde2, roughness: 0.25, metalness: 0.9 });
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.68, 8), wood);
    handle.position.y = -0.04; g.add(handle);
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.036, 0.2, 8), grip);
    wrap.position.y = -0.28; g.add(wrap);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.1), steel);
    head.position.y = 0.3; g.add(head);
    const tipA = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.05, 0.36, 5), steel);
    tipA.rotation.z = Math.PI / 2 + 0.22; tipA.position.set(0.18, 0.285, 0); g.add(tipA);
    const tipB = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.02, 0.28, 5), edge);
    tipB.rotation.z = -Math.PI / 2 - 0.3; tipB.position.set(-0.15, 0.265, 0); g.add(tipB);
    g.position.set(0.36, -0.42, -0.58);
    g.rotation.set(-0.38, 0.34, 0.52);
    g.visible = false;
    this.pickGroup = g;
    this.game.camera.add(g);
  }

  // ---------------------------------------------------------------- geometry cache
  _pieceGeo(type, axis = 'x', state = 'full') {
    const key = `${type}|${axis}|${state}`;
    let geo = this.geoCache.get(key);
    if (geo) return geo;
    let parts = [];
    if (type === 'wall') {
      const T = 0.15, S = 2.2;
      if (state === 'full') {
        parts.push(tileBoxGeo(3.88, 2.92, T, S, 0, 1.5, 0));
        parts.push(tileBoxGeo(3.94, 0.1, 0.22, S, 0, 0.05, 0));
        parts.push(tileBoxGeo(3.94, 0.12, 0.22, S, 0, 2.94, 0));
        for (const x of [-1.9, 0, 1.9]) parts.push(tileBoxGeo(0.1, 2.88, 0.22, S, x, 1.5, 0));
      } else if (state === 'window') {
        // Sill, header, side piers and a mullion leave a 2.3 x 1.45 m opening.
        parts.push(tileBoxGeo(3.94, 0.95, T, S, 0, 0.475, 0));
        parts.push(tileBoxGeo(3.94, 0.6, T, S, 0, 2.7, 0));
        parts.push(tileBoxGeo(0.8, 1.5, T, S, -1.55, 1.675, 0));
        parts.push(tileBoxGeo(0.8, 1.5, T, S, 1.55, 1.675, 0));
        parts.push(tileBoxGeo(3.96, 0.11, 0.26, S, 0, 0.95, 0));
        parts.push(tileBoxGeo(3.96, 0.11, 0.26, S, 0, 2.42, 0));
        parts.push(tileBoxGeo(0.09, 1.44, 0.2, S, 0, 1.68, 0));
      } else {
        // Door: 1.3 m wide, 2.35 m tall walk-through opening.
        parts.push(tileBoxGeo(1.32, 3.0, T, S, -1.31, 1.5, 0));
        parts.push(tileBoxGeo(1.32, 3.0, T, S, 1.31, 1.5, 0));
        parts.push(tileBoxGeo(1.3, 0.62, T, S, 0, 2.68, 0));
        parts.push(tileBoxGeo(0.1, 2.38, 0.22, S, -0.64, 1.19, 0));
        parts.push(tileBoxGeo(0.1, 2.38, 0.22, S, 0.64, 1.19, 0));
        parts.push(tileBoxGeo(1.42, 0.12, 0.22, S, 0, 2.37, 0));
      }
      geo = mergeAll(parts);
      if (axis === 'z') { geo.rotateY(Math.PI / 2); geo.computeBoundingSphere(); geo.computeBoundingBox(); }
    } else if (type === 'floor') {
      const S = 2.2;
      parts.push(tileBoxGeo(3.9, 0.14, 3.9, S, 0, 0.05, 0));
      parts.push(tileBoxGeo(0.16, 0.16, 3.9, S, -1.2, -0.055, 0));
      parts.push(tileBoxGeo(0.16, 0.16, 3.9, S, 1.2, -0.055, 0));
      parts.push(tileBoxGeo(3.9, 0.16, 0.16, S, 0, -0.055, -1.2));
      parts.push(tileBoxGeo(3.9, 0.16, 0.16, S, 0, -0.055, 1.2));
      geo = mergeAll(parts);
    } else if (type === 'stairs') {
      const S = 2.0;
      const steps = 7, run = 3.8 / steps, rise = 3.0 / steps;
      for (let i = 0; i < steps; i++) {
        const top = (i + 1) * rise;
        parts.push(tileBoxGeo(3.5, top, run + 0.03, S, 0, top / 2, -1.9 + (i + 0.5) * run));
      }
      // Sloped side stringers.
      const len = Math.hypot(3.8, 3.0);
      for (const x of [-1.77, 1.77]) {
        const sg = tileBoxGeo(0.12, 0.24, len + 0.15, S, 0, 0, 0);
        sg.rotateX(-Math.atan2(3.0, 3.8)); sg.translate(x, 1.56, 0);
        parts.push(sg);
      }
      geo = mergeAll(parts);
    } else {
      // Roof: four-sided pyramid on a square fascia.
      const cone = new THREE.ConeGeometry(2.9, 1.28, 4, 1);
      cone.rotateY(Math.PI / 4);
      const uv = cone.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.0, uv.getY(i) * 2.4);
      cone.translate(0, 0.72, 0);
      const rim = tileBoxGeo(3.96, 0.16, 3.96, 2.0, 0, 0.08, 0);
      let merged = null;
      try { merged = mergeGeometries([cone, rim], false); } catch { merged = null; }
      cone.dispose(); rim.dispose();
      if (merged) { merged.computeBoundingSphere(); merged.computeBoundingBox(); }
      geo = merged || new THREE.BoxGeometry(3.8, 1.2, 3.8);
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
        if (mat.color) mat.color.multiplyScalar(1.18);
        mat.emissive = new THREE.Color(glow[i]);
        mat.emissiveIntensity = 0.6;
        if (base.map) mat.emissiveMap = base.map;
        return mat;
      });
    }
    return this._buildMats[idx] || this.map.M.concrete;
  }

  setVisible(vmOn) {
    if (this._lastVm === vmOn) return;
    this._lastVm = vmOn;
    this.game.vm?.setVisible(vmOn);
  }

  clearPieces() {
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
    this.active = false; this.harvesting = false;
    this.pieceType = 'wall'; this.material = 0; this.rotation = 0;
    this.counts = { wood: 150, brick: 100, metal: 60 };
    this.cooldown = 0; this.editCd = 0; this.swingCd = 0; this.swingT = 0;
    this.aimInfo = null; this.aimedPiece = null; this._pickTarget = null;
    this.pickGroup.visible = false;
    this.setVisible(true);
  }

  get blocksWeapon() { return this.active || this.harvesting; }

  // ---------------------------------------------------------------- spec + validation
  _cellOf(v) { return Math.floor(v / BUILD_CELL); }
  _cellCenter(c) { return c * BUILD_CELL + BUILD_CELL / 2; }

  _computeSpec() {
    const p = this.game.player, map = this.map;
    p.eyePos(_cam); p.forwardVec(_fwd);
    const hit = map.raycast(_cam, _fwd, 9.5);
    let tx, tz;
    if (hit.hit) { tx = _cam.x + _fwd.x * hit.dist; tz = _cam.z + _fwd.z * hit.dist; }
    else { tx = _cam.x + _fwd.x * 6; tz = _cam.z + _fwd.z * 6; }
    let dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    if (d < 0.85) { dx = fx * 1.5; dz = fz * 1.5; d = 1.5; tx = p.x + dx; tz = p.z + dz; }
    if (d > 7.0) { tx = p.x + dx / d * 7.0; tz = p.z + dz / d * 7.0; dx = tx - p.x; dz = tz - p.z; d = 7.0; }
    const ux = dx / (d || 1), uz = dz / (d || 1);
    const story = clamp(Math.floor((p.y + 0.95) / BUILD_STORY), 0, BUILD_MAX_STORY);
    const y = story * BUILD_STORY;
    const targets = [{ x: tx, z: tz }, { x: tx + ux * 4.0, z: tz + uz * 4.0 }, { x: tx - ux * 2.0, z: tz - uz * 2.0 }];
    const type = this.pieceType;
    const mk = () => ({ type, state: 'full', story, y, rot: 0, rotY: 0 });
    if (type === 'wall') {
      let first = null;
      for (const T of targets) {
        const gx = Math.round(T.x / BUILD_CELL), gz = Math.round(T.z / BUILD_CELL);
        const cands = [
          { axis: 'x', off: Math.abs(T.z - gz * BUILD_CELL), cellX: this._cellOf(T.x), line: gz, cx: this._cellCenter(this._cellOf(T.x)), cz: gz * BUILD_CELL, key: `wx:${this._cellOf(T.x)}:${gz}:${story}` },
          { axis: 'z', off: Math.abs(T.x - gx * BUILD_CELL), cellZ: this._cellOf(T.z), line: gx, cx: gx * BUILD_CELL, cz: this._cellCenter(this._cellOf(T.z)), key: `wz:${gx}:${this._cellOf(T.z)}:${story}` },
        ].sort((a, b) => a.off - b.off || b.off - a.off);
        for (const c of cands) {
          const s = { ...mk(), ...c, x: c.cx, z: c.cz };
          if (!first) first = s;
          if (!this.pieces.has(s.key)) {
            const v = this._validateSpec(s, true);
            if (v.valid) return s;
          }
        }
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

  _collidersForSpec(s) {
    const y = s.y, T = 0.1;
    const base = { active: true, solid: true, blocksNav: true, tag: 'build' };
    if (s.type === 'wall') {
      const x = s.cx, z = s.cz;
      const rect = (a0, a1, b0, b1, y0, y1) => {
        if (s.axis === 'x') return { ...base, minX: x + a0, maxX: x + a1, minZ: z - T, maxZ: z + T, minY: y + y0, maxY: y + y1, pieceType: 'wall' };
        return { ...base, minX: x - T, maxX: x + T, minZ: z + a0, maxZ: z + a1, minY: y + y0, maxY: y + y1, pieceType: 'wall' };
      };
      if (s.state === 'full') return [rect(-1.95, 1.95, 0, 0, 0, 3.0)];
      if (s.state === 'window') return [rect(-1.95, 1.95, 0, 0, 0, 0.95), rect(-1.95, 1.95, 0, 0, 2.4, 3.0), rect(-1.95, -1.15, 0, 0, 0.95, 2.4), rect(1.15, 1.95, 0, 0, 0.95, 2.4)];
      return [rect(-1.95, -0.65, 0, 0, 0, 3.0), rect(0.65, 1.95, 0, 0, 0, 3.0), rect(-0.65, 0.65, 0, 0, 2.35, 3.0)];
    }
    if (s.type === 'floor') {
      return [{ ...base, blocksNav: false, minX: s.cx - 1.95, maxX: s.cx + 1.95, minZ: s.cz - 1.95, maxZ: s.cz + 1.95, minY: y - 0.02, maxY: y + 0.12, pieceType: 'floor', walkable: true }];
    }
    if (s.type === 'stairs') {
      const dx = Math.sin(s.rotY), dz = Math.cos(s.rotY);
      return [{ ...base, solid: false, blocksNav: false, minX: s.cx - 1.95, maxX: s.cx + 1.95, minZ: s.cz - 1.95, maxZ: s.cz + 1.95, minY: y, maxY: y + 3.0, tag: 'ramp', pieceType: 'stairs', walkable: true, ramp: { cx: s.cx, cz: s.cz, dx, dz, halfW: 1.75, len: 3.8, y } }];
    }
    return [{ ...base, minX: s.cx - 1.9, maxX: s.cx + 1.9, minZ: s.cz - 1.9, maxZ: s.cz + 1.9, minY: s.y, maxY: s.y + 1.3, pieceType: 'roof' }];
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
    }
    for (const c of cols) {
      if (c.tag === 'ramp' || c.pieceType === 'floor' || c.pieceType === 'roof') continue;
      if (this.map.boxBlocked(c.minX, c.maxX, c.minZ, c.maxZ, c.minY, c.maxY)) return { valid: false, reason: 'BLOCKED' };
    }
    if (s.type === 'wall') {
      const p = this.game.player;
      if (p.y + 1.3 > s.y && p.y < s.y + 3.0) {
        for (const c of cols) {
          if (this.map.circleVsAABB(p.x, p.z, 0.42, c)) return { valid: false, reason: 'TOO CLOSE' };
        }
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
    this.ghostMat.color.setHex(v.valid ? 0x6ff5d0 : 0xff5048);
    this.ghostLineMat.color.setHex(v.valid ? 0xb4ffec : 0xffb0aa);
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
    const geo = this._pieceGeo(s.type, s.axis || 'x', s.state || 'full');
    const mesh = new THREE.Mesh(geo, this.pieceMaterial(this.material));
    mesh.position.set(s.cx, s.y, s.cz);
    mesh.rotation.y = s.type === 'stairs' ? s.rotY : 0;
    this.root.add(mesh);
    const piece = {
      key: s.key, type: s.type, axis: s.axis || 'x', state: s.state || 'full', cellX: s.cellX, cellZ: s.cellZ,
      line: s.line, story: s.story, cx: s.cx, cz: s.cz, y: s.y, rotY: s.rotY || 0,
      material: this.material, hp: matDef.hp, maxHp: matDef.hp, mesh, colliders: [], collider: null, dead: false, hitT: 0,
    };
    for (const c of this._collidersForSpec(s)) {
      const col = { ...c, active: true, solid: c.solid !== false, blocksNav: c.blocksNav !== false, piece, __owner: 'build' };
      piece.colliders.push(col);
      this.map.colliders.push(col);
    }
    piece.collider = piece.colliders[0];
    this.pieces.set(piece.key, piece);
    this.map.markCollidersDirty?.();
    this._navUpdate(piece.colliders);
    this.counts[matDef.id] -= BUILD_COST;
    this.game.audio?.playMeleeSwing?.({ volume: 0.22 });
    return true;
  }

  // ---------------------------------------------------------------- editing + damage
  _aimHit(maxDist = 9) {
    const p = this.game.player;
    p.eyePos(_cam); p.forwardVec(_fwd);
    const hit = this.map.raycast(_cam, _fwd, maxDist);
    if (hit.hit) _hit.set(_cam.x + _fwd.x * hit.dist, _cam.y + _fwd.y * hit.dist, _cam.z + _fwd.z * hit.dist);
    hit.point = _hit;
    return hit;
  }

  _setWallState(piece, state) {
    if (!piece || piece.dead || piece.type !== 'wall') return;
    const oldCols = piece.colliders.slice();
    const old = new Set(oldCols);
    this.map.colliders = this.map.colliders.filter((c) => !old.has(c));
    piece.state = state;
    piece.mesh.geometry = this._pieceGeo('wall', piece.axis, state);
    const defs = this._collidersForSpec({ type: 'wall', state, axis: piece.axis, cx: piece.cx, cz: piece.cz, y: piece.y });
    piece.colliders = defs.map((c) => ({ ...c, active: true, solid: true, blocksNav: c.blocksNav !== false, piece }));
    for (const c of piece.colliders) this.map.colliders.push(c);
    piece.collider = piece.colliders[0];
    this.map.markCollidersDirty?.();
    this._navUpdate(oldCols.concat(piece.colliders));
  }

  _editAimed(cycle, resetOnly = false) {
    const hit = this._aimHit(9.5);
    let piece = hit.hit && hit.collider ? hit.collider.piece : null;
    if (!piece || piece.dead || piece.type !== 'wall') {
      // Edited walls have openings: keep editing the wall plane even when the crosshair passes through the hole.
      const p = this.game.player;
      p.eyePos(_cam); p.forwardVec(_fwd);
      let bestT = Infinity, best = null;
      for (const cand of this.pieces.values()) {
        if (cand.dead || cand.type !== 'wall') continue;
        const alongX = cand.axis === 'x';
        const denom = alongX ? _fwd.z : _fwd.x;
        if (Math.abs(denom) < 1e-4) continue;
        const t = ((alongX ? cand.cz : cand.cx) - (alongX ? _cam.z : _cam.x)) / denom;
        if (t < 0.3 || t > 9.5 || t >= bestT) continue;
        const hx = _cam.x + _fwd.x * t, hy = _cam.y + _fwd.y * t, hz = _cam.z + _fwd.z * t;
        if (Math.abs((alongX ? hx : hz) - (alongX ? cand.cx : cand.cz)) > 1.95) continue;
        if (hy < cand.y - 0.05 || hy > cand.y + 3.05) continue;
        bestT = t; best = cand;
      }
      piece = best;
    }
    if (!piece || piece.dead || piece.type !== 'wall') {
      if (cycle) this.game.notify?.('AIM AT A WALL TO EDIT', '');
      return resetOnly ? false : undefined;
    }
    if (!cycle) {
      if (piece.state === 'full') return false;
      this._setWallState(piece, 'full');
      this.game.notify?.('WALL EDIT RESET', '');
      this.game.audio?.playUi?.('toggle');
      return true;
    }
    const next = piece.state === 'full' ? 'window' : piece.state === 'window' ? 'door' : 'full';
    this._setWallState(piece, next);
    this.aimedPiece = piece;
    this.game.notify?.(`WALL EDIT: ${next === 'full' ? 'SOLID' : next.toUpperCase()}`, '');
    this.game.audio?.playUi?.('toggle');
    return true;
  }

  destroyPiece(piece, info = {}) {
    if (!piece || piece.dead) return;
    piece.dead = true;
    const oldCols = piece.colliders;
    const old = new Set(oldCols);
    this.map.colliders = this.map.colliders.filter((c) => !old.has(c));
    if (piece.mesh && piece.mesh.parent) piece.mesh.parent.remove(piece.mesh);
    this.pieces.delete(piece.key);
    this.map.markCollidersDirty?.();
    this._navUpdate(oldCols);
    const pt = info.point || { x: piece.cx, y: piece.y + 1.3, z: piece.cz };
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
      const m = BUILD_MATERIALS[piece.material];
      const gain = this._addMat(m.id, 4);
      this.damagePiece(piece, 34, { from: this.game.player, attacker: 'player', weapon: 'PICKAXE', point: pt });
      if (gain > 0) this.game.notify?.(`+${gain} ${m.name}`, '');
      return;
    }
    this.game.effects?.dust(pt, hit.nx || 0, hit.ny || 1, hit.nz || 0, 0x9aa2ad, 3);
  }

  // ---------------------------------------------------------------- per-frame update
  _enterBuild() {
    const p = this.game.player;
    this.active = true; this.harvesting = false;
    p.cancelReload?.(); p.cancelMelee?.(); p.adsToggle = false;
    if (this.pieceType === 'stairs') this.rotation = this._dirFromYaw(p.yaw);
    this.cooldown = 0.22; this.editCd = 0.18;
    this.aimInfo = null;
    this.game.audio?.playUi?.('toggle');
    this._updateGhost();
  }
  _exitBuild() {
    this.active = false; this._hideGhost(); this.ghostSpecKey = '';
    this.game.audio?.playUi?.('toggle');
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
      if (this.active || this.harvesting) { this.active = false; this.harvesting = false; this._hideGhost(); this.aimInfo = null; }
      this.pickGroup.visible = false;
      this.setVisible(alive && !inVeh);
      return;
    }
    if (!this.active && !this.harvesting) {
      if (input.wasPressed('buildMode')) this._enterBuild();
      else if (input.wasPressed('harvest')) {
        this.harvesting = true; p.cancelReload?.(); p.adsToggle = false; this.swingCd = 0.05; this.aimInfo = null;
        this.game.audio?.playUi?.('toggle');
        // Return now so the same key press is not read again as "holster" lower in this frame.
        this.setVisible(false); this.pickGroup.visible = true;
        return;
      }
      const on = !!(this.active || this.harvesting);
      this.setVisible(!on);
      this.pickGroup.visible = this.harvesting;
      if (!this.harvesting) { this.aimInfo = null; return; }
    } else {
      this.setVisible(false);
    }

    if (this.active) {
      this.pickGroup.visible = false;
      this.aimInfo = null;
      if (input.wasPressed('buildMode')) { this._exitBuild(); return; }
      if (input.wasPressed('buildWall')) this._setPieceType('wall');
      else if (input.wasPressed('buildFloor')) this._setPieceType('floor');
      else if (input.wasPressed('buildStairs')) this._setPieceType('stairs');
      else if (input.wasPressed('buildRoof')) this._setPieceType('roof');
      if (input.wasPressed('buildRotate')) {
        this.rotation = (this.rotation + 1) & 3;
        this.ghostSpecKey = '';
        this.game.audio?.playUi?.('toggle');
      }
      if (input.wasPressed('ads')) {
        // Fortnite: RMB changes material; on an edited wall it resets the edit instead.
        const reset = this._editAimed(false, true);
        if (!reset) {
          this.material = (this.material + 1) % BUILD_MATERIALS.length;
          this.ghostSpecKey = '';
          this.game.audio?.playUi?.('toggle');
          this.game.notify?.(`MATERIAL: ${BUILD_MATERIALS[this.material].name}`, '');
        }
      }
      if (input.wasPressed('buildEdit') && this.editCd <= 0) {
        this.editCd = 0.22;
        this._editAimed(true);
        this.ghostSpecKey = '';
      }
      this._updateGhost();
      const matDef = BUILD_MATERIALS[this.material];
      const pressed = input.wasPressed('fire');
      const held = input.isDown('fire');
      const wantPlace = pressed || (held && this.cooldown <= 0);
      if (wantPlace && this.cooldown <= 0) {
        const s = this.ghostSpec;
        const v = s ? this._validateSpec(s) : { valid: false, reason: 'INVALID' };
        if (v.valid) {
          if (this._place(s)) {
            // Holding fire keeps placing on the next free cell (turbo build).
            this.cooldown = pressed ? 0.13 : 0.095;
            this.ghostSpecKey = '';
            this._updateGhost();
          }
        } else {
          this.cooldown = pressed ? 0.26 : 0.2;
          this.game.audio?.playDryFire?.();
          if (pressed) {
            const msg = v.reason === 'NO MATERIALS' ? `NOT ENOUGH ${matDef.name}` : 'CANNOT BUILD THERE';
            this.game.notify?.(msg, 'warn');
          }
        }
      }
      return;
    }

    if (this.harvesting) {
      this.pickGroup.visible = true;
      this.pickGroup.position.set(0.36, -0.42, -0.58);
      const sw = this.swingT > 0 ? Math.sin((1 - this.swingT / 0.36) * Math.PI) : 0;
      const bobT = g.time * 2.2 + Math.sin(g.time * 1.3) * 0.5;
      this.pickGroup.position.y += Math.sin(bobT) * 0.008 + Math.min(0.03, p.speed * 0.006) * Math.sin(g.time * 9);
      this.pickGroup.rotation.set(-0.38 - sw * 1.32, 0.34 + sw * 0.32, 0.52 - sw * 0.72);
      if (input.wasPressed('harvest') || input.wasPressed('buildMode')) {
        this.harvesting = false; this.aimInfo = null; this._pickTarget = null;
        if (input.wasPressed('buildMode')) this._enterBuild();
        else this.game.audio?.playUi?.('toggle');
        return;
      }
      if (input.wasPressed('weapon1')) { this.harvesting = false; this.aimInfo = null; this.pickGroup.visible = false; p.switchTo('primary'); return; }
      if (input.wasPressed('weapon2')) { this.harvesting = false; this.aimInfo = null; this.pickGroup.visible = false; p.switchTo('sidearm'); return; }
      if (input.wasPressed('swapWeapon')) { this.harvesting = false; this.aimInfo = null; this.pickGroup.visible = false; p.switchTo(p.current === 'primary' ? 'sidearm' : 'primary'); return; }
      const hit = this._aimHit(3.5);
      let info = null;
      if (hit.hit && hit.collider) {
        const node = hit.collider.node;
        const piece = hit.collider.piece;
        if (node && !node.dead) {
          info = { kind: 'node', title: node.name, sub: `${Math.ceil(node.hp)} / ${node.maxHp} HP  ·  +${node.gain} ${node.def.resource.toUpperCase()}`, resource: node.def.resource };
        } else if (piece && !piece.dead) {
          const md = BUILD_MATERIALS[piece.material];
          info = { kind: 'piece', title: `${md.name} ${PIECE_NAMES[piece.type]}${piece.state !== 'full' ? ' (' + piece.state.toUpperCase() + ')' : ''}`, sub: `${Math.ceil(piece.hp)} / ${piece.maxHp} HP  ·  PICKAXE +4 ${md.name}`, resource: md.id };
        }
      }
      this.aimInfo = info;
      if ((input.isDown('fire') || input.wasPressed('fire')) && this.swingCd <= 0) this._swingPick(hit);
    }
  }

  getHudState() {
    return {
      active: this.active, harvesting: this.harvesting, pieceType: this.pieceType, pieceName: PIECE_NAMES[this.pieceType] || 'WALL',
      material: this.material, materialName: BUILD_MATERIALS[this.material].name, counts: { ...this.counts },
      materials: BUILD_MATERIALS.map((m) => ({ ...m, count: this.counts[m.id] })), cost: BUILD_COST,
      valid: this.ghostValid, reason: this.ghostReason, rotation: this.rotation, aim: this.aimInfo,
      pieces: this.countPieceTypes(), totalPieces: this.pieces.size, swing: this.swingT > 0,
    };
  }
}
