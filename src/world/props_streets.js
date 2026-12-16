// Rear alley, side alleys, perimeter fences, backdrop skyline and neon signs.
import * as THREE from 'three';
import { mulberry32 } from '../utils.js';
import {
  addGlow, colliderRot, signZ, signX, graffitiZ, graffitiX, puddle, papers, floorDebris, glassShards, bloodFloor,
  registerFakeFlicker, addCrate, addCone, addDumpster, addBarrier, addLampPost, addTacticalVan,
  addCar, addBodyBagFloor, addBarrel, addHangingCable,
} from './props_common.js';

// ============================================================================
// REAR ALLEY
// ============================================================================
export function buildRearAlley(m) {
  const M = m.M, rng = mulberry32(401);
  // Puddles
  for (const [px, pz, pw, pd, pr] of [[7.2, -19.8, 4.2, 2.0, 0.2], [-5.6, -14.8, 2.9, 1.4, 0.5], [18.6, -16.4, 3.0, 1.5, 0.15], [-19.0, -20.8, 3.2, 1.6, 0.4], [2.2, -20.8, 2.4, 1.2, 0.8]]) {
    puddle(m, px, pz, pw, pd, pr);
  }
  // Transport van along the rear of the precinct
  addTacticalVan(m, { x: -13.0, z: -18.6, ry: Math.PI / 2 - 0.04, short: true, bodyMat: M.metalPainted, dimBar: true });
  // Abandoned car
  addCar(m, { x: 1.5, z: -15.7, ry: 0.12, mat: M.plasticBlue, headlightsOff: true });
  // Dumpsters
  addDumpster(m, 11.8, -15.7, 0.12, {});
  addDumpster(m, 22.6, -14.8, Math.PI / 2, { lidMat: M.metalBlack });
  // Barriers
  addBarrier(m, -4.2, -17.4, 0.12);
  addBarrier(m, 7.6, -17.6, 0.08);
  addBarrier(m, -21.5, -15.4, 1.5);
  addBarrier(m, 9.5, -21.2, 0.0);
  addBarrier(m, 22.8, -21.3, 0.12);
  addBarrier(m, -2.5, -21.4, 1.52);
  // Crates at Bravo staging
  addCrate(m, 18.4, -14.6, 0.26, { w: 1.0, h: 0.8, d: 0.8, lod: 1 });
  addCrate(m, 18.45, -14.55, 0.4, { w: 0.72, h: 0.5, d: 0.6, y: 0.8, collide: false, lod: 1 });
  addCrate(m, 14.2, -19.3, -0.1, { w: 0.84, h: 0.56, d: 0.6, mat: M.metalPainted, lod: 1 });
  m.box(0.55, 0.03, 0.38, M.hazardYellow, 14.2, 0.575, -19.3, { ry: -0.1, lod: 2 });
  m.pickupSpawns.push({ x: 14.2, z: -19.3, y: 1.1, type: 'ammo' });
  // Bravo chem lights
  for (const [gx, gz] of [[13.1, -19.9], [15.2, -18.7], [20.9, -19.5], [22.0, -16.2]]) {
    m.box(0.05, 0.045, 0.16, new THREE.MeshBasicMaterial({ color: 0xff3524 }), gx, 0.06, gz, { lod: 2, ry: rng() * 3 });
    addGlow(m, gx, 0.12, gz, 0xff2a18, 0.95, 0.32, 1);
  }

  // Rear wall mechanical units, generator, conduits
  const wallUnit = (x, w, h, d, mat, kind = 'ac') => {
    const z = -12.25 - d / 2;
    m.box(w, h, d, mat, x, 0.2 + h / 2, z, { tile: 1.3, cast: true, receive: true });
    m.box(w + 0.12, 0.12, d + 0.12, M.metalBlack, x, 0.2 + h + 0.04, z, { lod: 1 });
    m.box(w - 0.2, 0.16, 0.06, M.metalBlack, x, 0.3, z - d / 2 - 0.02, { lod: 1 });
    const fz = z - d / 2 - 0.02;
    if (kind === 'ac') {
      m.cyl(0.42, 0.42, 0.05, 16, M.metalBlack, x - w * 0.16, 0.2 + h * 0.56, fz, { rx: Math.PI / 2, lod: 1 });
      m.box(0.78, 0.035, 0.035, M.metal, x - w * 0.16, 0.2 + h * 0.56, fz - 0.04, { lod: 2, rz: 0.5 });
      m.box(0.78, 0.035, 0.035, M.metal, x - w * 0.16, 0.2 + h * 0.56, fz - 0.04, { lod: 2, rz: -1.0 });
      m.box(w * 0.24, h * 0.22, 0.03, M.plasticDark, x + w * 0.27, 0.2 + h * 0.66, fz, { lod: 2 });
      m.box(0.07, 0.03, 0.02, M.emitGreen, x + w * 0.27, 0.2 + h * 0.4, fz - 0.01, { lod: 2 });
    } else {
      // generator: vents, warning plate, status lights
      for (let i = 0; i < 4; i++) m.box(w * 0.45, 0.05, 0.025, M.metalBlack, x + w * 0.18, 0.5 + i * 0.15, fz, { lod: 2 });
      m.box(0.3, 0.22, 0.03, M.hazardYellow, x - w * 0.26, 0.2 + h * 0.55, fz, { lod: 1 });
      const gmat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.62, 0.2) });
      m.box(0.07, 0.07, 0.025, gmat, x - w * 0.26, 0.2 + h * 0.72, fz - 0.01, { lod: 1 });
      m.box(0.07, 0.07, 0.025, new THREE.MeshBasicMaterial({ color: 0x39ff88 }), x - w * 0.17, 0.2 + h * 0.72, fz - 0.01, { lod: 1 });
      const gl = addGlow(m, x - w * 0.24, 0.2 + h * 0.7, fz - 0.3, 0xffa63a, 1.7, 0.26, 1);
      m.fakeFlickers.push({ mat: gmat, color: gmat.color.clone(), glows: [gl], type: 'soft', seed: 8.6 });
    }
    m.addCollider(x, z, w / 2, d / 2, h + 0.2, { tag: 'prop' });
  };
  wallUnit(-8.4, 2.2, 1.5, 0.95, M.metalPainted, 'ac');
  wallUnit(2.45, 1.9, 1.4, 0.9, M.metalPainted, 'ac');
  wallUnit(8.2, 2.1, 1.55, 1.0, M.metal, 'gen');
  wallUnit(11.65, 1.9, 1.35, 0.9, M.metalPainted, 'ac');
  wallUnit(17.6, 1.8, 1.45, 0.9, M.metalPainted, 'ac');
  // Conduits and pipes on the wall
  for (const px of [-7.0, -5.2, 4.9, 6.5, 10.3, 12.9, 13.6, 16.3, 18.9]) {
    m.cyl(0.035, 0.035, 6.3, 6, M.metal, px, 3.25, -12.3, { lod: 2 });
  }
  for (const py of [2.5, 4.8]) m.box(37.2, 0.07, 0.07, M.metalBlack, 0, py, -12.32, { lod: 2 });
  // Graffiti
  graffitiZ(m, 'noOneLeaves', -5.9, 2.25, -12.26, 2.55, 0.8, -1, 0.78);
  graffitiZ(m, 'theyHear', -1.0, 3.25, -12.26, 2.4, 0.75, -1, 0.74);
  // Street lamp + burning barrel + signs
  addLampPost(m, 16.2, -18.0, Math.PI + 0.15, { lit: true, height: 5.3, color: 0xb98c52, glowColor: 0xffb870 });
  addLampPost(m, -22.0, -13.8, 0.2, { lit: false, height: 5.2, color: 0x635238, glowColor: 0xffb870, flicker: 'bad' });
  addBarrel(m, -5.8, -22.0, { fire: true, mat: M.metalPainted });
  // Dumpster body bags and debris
  addBodyBagFloor(m, 13.6, -14.3, 0.35);
  addBodyBagFloor(m, -7.4, -20.9, -0.6);
  addCone(m, 12.9, -13.4, { ry: 0.3 });
  addCone(m, 13.5, -13.2, { ry: 1.0, tipped: true });
  addCone(m, -9.2, -17.0, { ry: 0.4 });
  // Trash bags near dumpsters
  for (const [bx, bz, s] of [[10.4, -15.2, 0.33], [13.0, -16.3, 0.3], [23.5, -13.5, 0.34], [24.0, -15.9, 0.28]]) {
    m.sphere(s, M.fabricDark, bx, s * 0.75, bz, { sx: 1.15, sy: 0.8, sz: 1.0, lod: 1 });
  }
  // Blood trails from the back doors
  bloodFloor(m, -3.9, -13.3, 1.0, 0.2, 0.68, 0, 0.04);
  bloodFloor(m, -4.8, -14.7, 0.9, 1.4, 0.6, 2, 0.04);
  bloodFloor(m, 5.6, -13.5, 1.05, 0.3, 0.72, 1, 0.04);
  bloodFloor(m, 5.2, -15.1, 1.2, 0.8, 0.66, 0, 0.04);
  bloodFloor(m, 6.2, -17.0, 0.95, 1.6, 0.62, 2, 0.04);
  bloodFloor(m, 13.3, -14.6, 1.7, 0.6, 0.72, 1, 0.04);
  bloodFloor(m, 14.4, -13.2, 0.9, 1.8, 0.58, 2, 0.04);
  papers(m, rng, -20, 24, -22, -13.2, 20, { y: 0.04 });
  floorDebris(m, rng, 5.8, -15.4, 4, 2.0);
  glassShards(m, rng, 0.8, -14.2, 5, 1.6);
}

// ============================================================================
// WEST ALLEY
// ============================================================================
export function buildWestAlley(m) {
  const M = m.M, rng = mulberry32(411);
  for (const [px, pz, pw, pd, pr] of [[-22.8, -5.2, 2.8, 1.5, 0.2], [-24.8, -0.2, 3.2, 1.8, 0.8], [-21.6, 6.8, 2.3, 1.2, 0.5], [-25.6, 9.4, 2.4, 1.1, 0.2]]) puddle(m, px, pz, pw, pd, pr);
  addDumpster(m, -23.0, 2.4, Math.PI / 2 + 0.06, {});
  addCrate(m, -21.6, -5.4, 0.2, { w: 0.9, h: 0.75, d: 0.8, lod: 1 });
  addCrate(m, -21.58, -5.38, 0.42, { w: 0.62, h: 0.48, d: 0.58, y: 0.75, collide: false, lod: 1 });
  addCrate(m, -25.8, -7.6, -0.2, { w: 1.0, h: 0.85, d: 0.9, lod: 1 });
  addCrate(m, -25.76, -7.55, -0.05, { w: 0.7, h: 0.5, d: 0.6, y: 0.85, collide: false, mat: M.cardboard, lod: 1 });
  addBarrier(m, -22.4, -1.8, 0.1);
  addBarrier(m, -25.2, 5.8, 1.52);
  addLampPost(m, -26.8, -5.2, 0.1, { lit: false, height: 5.3, color: 0x67553a, glowColor: 0xffb870, flicker: 'bad' });
  // AC units on the west facade (normal -X)
  const wallUnitX = (xFace, z, w, h, d, nx) => {
    const x = xFace + nx * (d / 2 + 0.02);
    m.box(d, h, w, M.metalPainted, x, 0.2 + h / 2, z, { tile: 1.3, cast: true, receive: true });
    m.box(d + 0.1, 0.11, w + 0.12, M.metalBlack, x, 0.2 + h + 0.04, z, { lod: 1 });
    const fx = x + nx * (d / 2 + 0.025);
    m.cyl(0.4, 0.4, 0.05, 16, M.metalBlack, fx, 0.2 + h * 0.56, z - w * 0.16, { rz: Math.PI / 2, lod: 1 });
    m.box(0.035, 0.035, 0.74, M.metal, fx + nx * 0.035, 0.2 + h * 0.56, z - w * 0.16, { lod: 2, rx: 0.5 });
    m.box(0.035, 0.035, 0.74, M.metal, fx + nx * 0.035, 0.2 + h * 0.56, z - w * 0.16, { lod: 2, rx: -1.0 });
    m.addCollider(x, z, d / 2, w / 2, h + 0.2, { tag: 'prop' });
  };
  wallUnitX(-19.25, -8.2, 1.9, 1.4, 0.7, -1);
  wallUnitX(-19.25, -1.2, 2.2, 1.5, 0.75, -1);
  wallUnitX(-19.25, 8.0, 1.6, 1.3, 0.65, -1);
  // Wall ladder
  for (const dz of [-0.28, 0.28]) m.box(0.05, 5.4, 0.05, M.metalBlack, -19.31, 3.45, -5.1 + dz, { lod: 1 });
  for (let i = 0; i < 10; i++) m.box(0.045, 0.04, 0.56, M.metal, -19.31, 0.9 + i * 0.54, -5.1, { lod: 2 });
  // Utility pole + wires
  m.cyl(0.09, 0.12, 6.2, 8, M.woodDark, -27.95, 3.1, -2.6, { lod: 1 });
  m.box(1.5, 0.08, 0.08, M.woodDark, -27.95, 5.7, -2.6, { lod: 1 });
  m.box(0.08, 0.1, 0.2, M.metalWhite, -27.5, 5.85, -2.6, { lod: 2 });
  m.box(0.08, 0.1, 0.2, M.metalWhite, -28.35, 5.85, -2.6, { lod: 2 });
  addHangingCable(m, -19.3, 5.7, -2.8, -27.95, 5.85, -2.6, 0.7, 6, M.rubber);
  addHangingCable(m, -19.3, 5.85, 2.4, -27.95, 5.85, -2.6, 0.95, 8, M.rubber);
  addHangingCable(m, -19.3, 5.6, 8.5, -27.95, 5.7, -2.6, 1.1, 9, M.rubber);
  // Trash bags, cones, body bag
  m.sphere(0.34, M.fabricDark, -21.8, 0.27, 3.8, { sx: 1.1, sy: 0.8, sz: 1.0, lod: 1 });
  m.sphere(0.28, M.fabricDark, -21.6, 0.22, 4.5, { lod: 2 });
  addBodyBagFloor(m, -20.4, -9.6, 0.55);
  addCone(m, -23.9, 7.15, { ry: 0.4 });
  addCone(m, -24.4, 6.8, { ry: 0.9, tipped: true });
  // Blood from the side exit toward the dumpster
  bloodFloor(m, -19.6, 5.05, 0.95, 0.2, 0.68, 1, 0.04);
  bloodFloor(m, -20.7, 4.5, 1.05, 1.2, 0.64, 0, 0.04);
  bloodFloor(m, -21.8, 3.7, 1.25, 0.6, 0.68, 2, 0.04);
  bloodFloor(m, -21.9, -9.3, 1.5, 0.4, 0.62, 0, 0.04);
  // Med pickup
  m.box(0.32, 0.24, 0.24, M.metalWhite, -19.66, 0.85, -3.9, { lod: 1 });
  m.box(0.02, 0.12, 0.045, M.plasticRed, -19.48, 0.85, -3.9, { lod: 2 });
  m.box(0.02, 0.045, 0.12, M.plasticRed, -19.48, 0.85, -3.9, { lod: 2 });
  m.pickupSpawns.push({ x: -19.95, z: -3.9, y: 0.95, type: 'med' });
  papers(m, rng, -27, -20, -11.5, 10, 12, { y: 0.04 });
  glassShards(m, rng, -20.2, 6.4, 5, 1.6);
}

// ============================================================================
// EAST ALLEY
// ============================================================================
export function buildEastAlley(m) {
  const M = m.M, rng = mulberry32(421);
  for (const [px, pz, pw, pd, pr] of [[23.8, -2.2, 3.4, 1.6, 0.2], [24.8, 7.8, 2.6, 1.3, 0.7], [20.6, 2.9, 2.0, 1.1, 0.4], [21.0, -9.9, 2.2, 1.1, 0.1]]) puddle(m, px, pz, pw, pd, pr);
  const carGreen = new THREE.MeshStandardMaterial({ color: 0x1f3a36, roughness: 0.48, metalness: 0.5 });
  addCar(m, { x: 24.7, z: 2.0, ry: Math.PI / 2 + 0.04, mat: carGreen, headlightsOff: true });
  addDumpster(m, 21.8, -8.7, Math.PI / 2, {});
  addCrate(m, 25.7, 7.3, 0.2, { w: 1.0, h: 0.8, d: 0.8, lod: 1 });
  addCrate(m, 25.74, 7.35, 0.42, { w: 0.72, h: 0.5, d: 0.6, y: 0.8, collide: false, lod: 1 });
  addCrate(m, 20.6, 5.0, -0.1, { w: 0.9, h: 0.65, d: 0.75, mat: M.cardboard, lod: 1 });
  addBarrier(m, 24.6, -5.2, 1.5);
  addBarrier(m, 21.4, 5.9, 0.1);
  addLampPost(m, 27.05, 6.7, Math.PI - 0.1, { lit: false, height: 5.3, color: 0x695538, glowColor: 0xffb870, flicker: 'bad' });
  // AC units on the east facade (normal +X)
  const unitX = (xFace, z, w, h, d, nx) => {
    const x = xFace + nx * (d / 2 + 0.02);
    m.box(d, h, w, M.metalPainted, x, 0.2 + h / 2, z, { tile: 1.3, cast: true, receive: true });
    m.box(d + 0.1, 0.11, w + 0.12, M.metalBlack, x, 0.2 + h + 0.04, z, { lod: 1 });
    const fx = x + nx * (d / 2 + 0.025);
    m.cyl(0.4, 0.4, 0.05, 16, M.metalBlack, fx, 0.2 + h * 0.56, z - w * 0.16, { rz: Math.PI / 2, lod: 1 });
    m.box(0.035, 0.035, 0.72, M.metal, fx + nx * 0.035, 0.2 + h * 0.56, z - w * 0.16, { lod: 2, rx: 0.5 });
    m.box(0.035, 0.035, 0.72, M.metal, fx + nx * 0.035, 0.2 + h * 0.56, z - w * 0.16, { lod: 2, rx: -1.0 });
    m.addCollider(x, z, d / 2, w / 2, h + 0.2, { tag: 'prop' });
  };
  unitX(19.25, -11.0, 1.2, 1.2, 0.65, 1);
  unitX(19.25, -6.3, 1.6, 1.4, 0.7, 1);
  unitX(19.25, -1.3, 1.7, 1.45, 0.7, 1);
  unitX(19.25, 9.0, 1.2, 1.2, 0.6, 1);
  // Wall ladder
  for (const dz of [-0.28, 0.28]) m.box(0.05, 5.4, 0.05, M.metalBlack, 19.31, 3.45, 2.1 + dz, { lod: 1 });
  for (let i = 0; i < 10; i++) m.box(0.045, 0.04, 0.56, M.metal, 19.31, 0.9 + i * 0.54, 2.1, { lod: 2 });
  // Utility pole + wires
  m.cyl(0.09, 0.12, 6.2, 8, M.woodDark, 27.95, 3.1, 9.4, { lod: 1 });
  m.box(1.5, 0.08, 0.08, M.woodDark, 27.95, 5.7, 9.4, { lod: 1 });
  addHangingCable(m, 19.3, 5.7, 0.4, 27.95, 5.85, 9.4, 1.0, 8, M.rubber);
  addHangingCable(m, 19.3, 5.85, 5.6, 27.95, 5.85, 9.4, 0.6, 6, M.rubber);
  // Trash bags + body bag + cones
  m.sphere(0.34, M.fabricDark, 22.8, 0.27, -7.9, { sx: 1.1, sy: 0.8, sz: 1.0, lod: 1 });
  m.sphere(0.27, M.fabricDark, 22.0, 0.21, -7.2, { lod: 2 });
  addBodyBagFloor(m, 23.7, -7.3, 1.05);
  addCone(m, 20.9, -4.9, { ry: 0.4 });
  addCone(m, 21.3, -4.5, { ry: 0.9, tipped: true });
  addCone(m, 22.4, 5.2, { ry: 0.2 });
  // Ammo pickup crate near the AC unit
  addCrate(m, 20.65, -4.1, 0.1, { w: 0.78, h: 0.52, d: 0.56, mat: M.metalPainted, lod: 1 });
  m.pickupSpawns.push({ x: 20.65, z: -4.1, y: 1.05, type: 'ammo' });
  // Blood from evidence exit
  bloodFloor(m, 19.55, 7.65, 0.95, 0.2, 0.68, 1, 0.04);
  bloodFloor(m, 20.9, 7.25, 1.0, 1.4, 0.64, 0, 0.04);
  bloodFloor(m, 22.1, 5.1, 1.15, 0.6, 0.66, 2, 0.04);
  bloodFloor(m, 23.9, -7.2, 1.45, 0.3, 0.66, 1, 0.04);
  papers(m, rng, 19.8, 27, -11.5, 10, 11, { y: 0.04 });
  glassShards(m, rng, 20.0, 6.9, 5, 1.6);
}

// ============================================================================
// PERIMETER FENCE
// ============================================================================
function addFenceSide(m, ax, az, bx, bz, height = 3.05) {
  const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  const cx = (ax + bx) / 2, cz = (az + bz) / 2;
  const ry = Math.atan2(-dz, dx);
  // Chain link fabric
  const map = m.T.chainlink.clone();
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(len * 1.25, height * 1.25);
  map.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({ map, color: 0x66727c, alphaTest: 0.25, side: THREE.DoubleSide });
  m.plane(len, height, mat, cx, 0.4 + height / 2, cz, { ry, lod: 0 });
  // low concrete base + top rail
  const grp = new THREE.Group(); grp.position.set(cx, 0, cz); grp.rotation.y = ry; m.root.add(grp);
  m.box(len, 0.5, 0.2, m.M.concreteDark, 0, 0.25, 0, { parent: grp, tile: 2.4, receive: true, cast: false });
  m.box(len, 0.06, 0.06, m.M.metal, 0, 0.4 + height + 0.02, 0, { parent: grp, lod: 1 });
  const nPosts = Math.max(2, Math.round(len / 5.6));
  for (let i = 0; i <= nPosts; i++) {
    const t = i / nPosts;
    const px = ax + dx * t, pz = az + dz * t;
    m.box(0.1, height + 0.36, 0.1, m.M.metalBlack, px, 0.4 + (height + 0.36) / 2 - 0.1, pz, { lod: 1, ry });
    m.box(0.16, 0.1, 0.16, m.M.metal, px, 0.4 + height + 0.08, pz, { lod: 2 });
  }
}
export function buildPerimeter(m) {
  addFenceSide(m, -28.35, 23.35, 28.35, 23.35);
  addFenceSide(m, 28.35, 23.35, 28.35, -23.35);
  addFenceSide(m, 28.35, -23.35, -28.35, -23.35);
  addFenceSide(m, -28.35, -23.35, -28.35, 23.35);
}

// ============================================================================
// BACKDROP SKYLINE + NEON
// ============================================================================
function neonTexture(text, hex, vertical = false) {
  const len = Math.max(1, text.length);
  const w = vertical ? 256 : 640;
  const h = vertical ? len * 210 + 70 : 240;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `900 ${vertical ? 168 : 170}px Impact, "Arial Black", sans-serif`;
  const drawText = () => {
    ctx.shadowColor = hex; ctx.shadowBlur = 38;
    ctx.fillStyle = hex; ctx.fillText(text, w / 2, vertical ? 35 + 105 : h / 2 + 6);
    ctx.shadowBlur = 14; ctx.fillStyle = '#ffffff'; ctx.fillText(text, w / 2, vertical ? 35 + 105 : h / 2 + 6);
  };
  if (vertical) {
    for (let i = 0; i < len; i++) {
      const ch = text[i];
      const cy = 35 + i * 210 + 105;
      ctx.shadowColor = hex; ctx.shadowBlur = 36; ctx.fillStyle = hex; ctx.fillText(ch, w / 2, cy);
      ctx.shadowBlur = 12; ctx.fillStyle = '#ffffff'; ctx.fillText(ch, w / 2, cy);
    }
  } else {
    ctx.shadowColor = hex; ctx.shadowBlur = 36; ctx.fillStyle = hex; ctx.fillText(text, w / 2, h / 2 + 6);
    ctx.shadowBlur = 12; ctx.fillStyle = '#ffffff'; ctx.fillText(text, w / 2, h / 2 + 6);
  }
  // tube outline pass
  ctx.shadowBlur = 10; ctx.lineWidth = 4; ctx.strokeStyle = hex; if (!vertical) ctx.strokeText(text, w / 2, h / 2 + 6);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  return { tex: t, ratio: w / h };
}

export function buildBackdrop(m) {
  const rng = mulberry32(431);
  // dark building materials with subtle texture
  const matA = new THREE.MeshStandardMaterial({ map: m.T.brick, color: 0x30343d, roughness: 0.96, metalness: 0.02 });
  const matB = new THREE.MeshStandardMaterial({ map: m.T.concrete, color: 0x242b35, roughness: 0.96, metalness: 0.02 });
  const matC = new THREE.MeshStandardMaterial({ map: m.T.concreteDark, color: 0x2b2a2c, roughness: 0.97, metalness: 0.02 });
  const matD = new THREE.MeshStandardMaterial({ map: m.T.brick, color: 0x2a2628, roughness: 0.97, metalness: 0.02 });
  const mats = [matA, matB, matC, matD];
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: 0.95 });
  const windowData = { warm: [], cool: [], red: [] };
  const dummy = new THREE.Object3D();
  const addWin = (x, y, z, ry, ww, hh, type) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(ww, hh, 1);
    dummy.updateMatrix();
    windowData[type].push(dummy.matrix.clone());
  };
  const addTower = (face, front, along, width, height, depth, mi, litProb = 0.24) => {
    let x, z, boxW, boxD, frontCoord, ry, alongAxis;
    if (face === '-z') { x = along; z = front + depth / 2; boxW = width; boxD = depth; frontCoord = front; ry = Math.PI; alongAxis = 'x'; }
    else if (face === '+z') { x = along; z = front - depth / 2; boxW = width; boxD = depth; frontCoord = front; ry = 0; alongAxis = 'x'; }
    else if (face === '-x') { x = front + depth / 2; z = along; boxW = depth; boxD = width; frontCoord = front; ry = -Math.PI / 2; alongAxis = 'z'; }
    else { x = front - depth / 2; z = along; boxW = depth; boxD = width; frontCoord = front; ry = Math.PI / 2; alongAxis = 'z'; }
    m.box(boxW, height, boxD, mats[mi % mats.length], x, height / 2, z, { tile: 3.0 });
    // parapet
    m.box(boxW + 0.35, 0.55, boxD + 0.35, matC, x, height + 0.25, z, { tile: 2.5, lod: 1 });
    // window grid
    const cols = Math.max(2, Math.floor((width - 1.8) / 2.3));
    const rows = Math.max(2, Math.floor((height - 3.6) / 2.9));
    for (let r = 0; r < rows; r++) {
      const y = 3.3 + r * 2.9;
      for (let cIdx = 0; cIdx < cols; cIdx++) {
        const a = -((cols - 1) / 2) * 2.3 + cIdx * 2.3;
        const q = rng();
        if (q > litProb) continue;
        const type = q < litProb * 0.56 ? 'warm' : q < litProb * 0.88 ? 'cool' : 'red';
        const ww = 0.95 + rng() * 0.3, hh = 1.25 + rng() * 0.35;
        if (alongAxis === 'x') addWin(x + a, y, frontCoord + (face === '-z' ? -0.04 : 0.04), ry, ww, hh, type);
        else addWin(frontCoord + (face === '-x' ? -0.04 : 0.04), y, z + a, ry, ww, hh, type);
      }
    }
    return { x, z, height, frontCoord, face, boxW, boxD, width };
  };
  // South skyline (faces -Z)
  addTower('-z', 25.7, -21.5, 15, 19, 9, 0, 0.22);
  addTower('-z', 25.7, -5.5, 14, 25, 10, 1, 0.26);
  addTower('-z', 25.7, 9.0, 13, 16, 9, 2, 0.25);
  addTower('-z', 25.7, 22.8, 13, 21, 10, 3, 0.22);
  // North skyline (faces +Z)
  addTower('+z', -25.7, -21.5, 15, 21, 10, 3, 0.22);
  addTower('+z', -25.7, -5.5, 14, 16, 9, 0, 0.25);
  addTower('+z', -25.7, 9.5, 15, 23, 10, 1, 0.24);
  addTower('+z', -25.7, 23.0, 12, 18, 9, 2, 0.23);
  // East skyline (faces -X)
  addTower('-x', 29.1, -14.6, 12.5, 19, 11, 1, 0.24);
  addTower('-x', 29.1, 0.0, 14, 26, 12, 2, 0.26);
  addTower('-x', 29.1, 14.2, 12.5, 17, 10, 0, 0.22);
  // West skyline (faces +X)
  addTower('+x', -29.1, -14.6, 12.5, 18, 10, 2, 0.22);
  addTower('+x', -29.1, 0.0, 14, 23, 12, 3, 0.25);
  addTower('+x', -29.1, 14.2, 12, 16, 10, 0, 0.24);

  // Instanced windows
  const planeGeo = new THREE.PlaneGeometry(1, 1);
  const winMats = {
    warm: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.82, 0.58, 0.3), side: THREE.DoubleSide }),
    cool: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.44, 0.62), side: THREE.DoubleSide }),
    red: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.62, 0.1, 0.07), side: THREE.DoubleSide }),
  };
  for (const key of Object.keys(windowData)) {
    const arr = windowData[key];
    if (!arr.length) continue;
    const inst = new THREE.InstancedMesh(planeGeo, winMats[key], arr.length);
    arr.forEach((mat4, i) => inst.setMatrixAt(i, mat4));
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    m.root.add(inst);
  }

  // Rooftop silhouettes: water towers, AC blocks, aerials
  const roofDressing = (x, topY, z, w, d, seed = 1) => {
    m.box(w, 1.1, d, roofMat, x, topY + 0.55, z, { lod: 1 });
    m.box(w * 0.45, 0.6, d * 0.5, roofMat, x + w * 0.2, topY + 1.35, z - d * 0.1, { lod: 2 });
    if (seed % 2 === 0) {
      m.cyl(0.05, 0.06, 4.6, 6, m.M.metalBlack, x - w * 0.3, topY + 2.3, z, { lod: 1 });
      m.box(0.9, 0.04, 0.04, m.M.metalBlack, x - w * 0.3, topY + 3.8, z, { lod: 2 });
      addGlow(m, x - w * 0.3, topY + 4.65, z, 0xff2a18, 0.7, 0.35, 2);
      m.sphere(0.05, m.M.emitRed, x - w * 0.3, topY + 4.65, z, { lod: 2 });
    }
  };
  roofDressing(-5.5, 25.0, 30.7, 3.6, 2.6, 2);
  roofDressing(9.0, 16.0, 30.2, 2.8, 2.2, 1);
  roofDressing(-21.5, 19.0, 30.2, 2.6, 2.0, 2);
  roofDressing(22.8, 21.0, 30.7, 3.0, 2.2, 1);
  roofDressing(-5.5, 16.0, -30.2, 3.0, 2.2, 2);
  roofDressing(9.5, 23.0, -30.7, 3.4, 2.4, 1);
  roofDressing(23.0, 18.0, -30.2, 2.6, 2.0, 2);
  // Water tower on north skyline
  const wtX = 9.0, wtZ = -31.5, wtBase = 23.0;
  for (const [sx, sz] of [[-1.2, -1.0], [1.2, -1.0], [-1.2, 1.0], [1.2, 1.0]]) m.box(0.14, 3.0, 0.14, m.M.metalBlack, wtX + sx, wtBase + 1.5, wtZ + sz, { lod: 1 });
  m.cyl(1.7, 1.7, 2.4, 12, m.M.woodDark, wtX, wtBase + 3.9, wtZ, { lod: 1 });
  m.cyl(0.2, 1.95, 1.1, 12, m.M.metalBlack, wtX, wtBase + 5.65, wtZ, { lod: 1 });

  // Neon signs
  const neon = (text, hex, x, y, z, ry, w, vertical = false, opts = {}) => {
    const { tex, ratio } = neonTexture(text, hex, vertical);
    const h = w / ratio;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const p = m.plane(w, h, mat, x, y, z, { ry, lod: 0, renderOrder: 3 });
    const gl = addGlow(m, x, y, z, new THREE.Color(hex), Math.max(w, h) * 1.25, opts.glow !== undefined ? opts.glow : 0.18, 0);
    if (opts.flicker) m.fakeFlickers.push({ mat, color: new THREE.Color(1, 1, 1), glows: [gl], type: opts.flicker, seed: opts.seed || 3.2 });
    return p;
  };
  neon('24H', '#38d6ff', -5.5, 8.1, 25.62, Math.PI, 3.1);
  neon('DINER', '#ffb02e', 9.0, 6.0, 25.62, Math.PI, 4.0, false, { flicker: 'soft', seed: 2.4 });
  neon('MOTEL', '#ff2f6d', 22.8, 11.4, 25.62, Math.PI, 1.35, true, { flicker: 'bad', seed: 5.1 });
  neon('BAR', '#ff4a2e', -21.5, 5.4, 25.62, Math.PI, 2.0);
  neon('PHARMACY', '#58ff9d', 9.5, 8.4, -25.62, 0, 5.2);
  neon('HOTEL', '#ff3b5b', 29.02, 11.2, 0.0, -Math.PI / 2, 1.35, true, { flicker: 'soft', seed: 1.6 });
  neon('PARKING', '#3aa8ff', 29.02, 5.6, -14.6, -Math.PI / 2, 3.8);
  neon('BAR', '#39e6ff', -29.02, 9.2, 0.0, Math.PI / 2, 1.15, true, { flicker: 'bad', seed: 4.4 });
  neon('OPEN', '#ffb02e', -29.02, 5.4, 14.2, Math.PI / 2, 2.2);

  // Distant sky glow
  addGlow(m, 0, 18, 42, 0x1e3554, 70, 0.12, 2);
  addGlow(m, 0, 16, -44, 0x22283e, 60, 0.1, 2);
}
