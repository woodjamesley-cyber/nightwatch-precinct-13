// CC0 PBR texture loader for the Poly Haven surface set in public/textures.
// Textures are applied when they finish loading so existing procedural maps stay visible until then.
import * as THREE from 'three';

const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
const loader = new THREE.TextureLoader();
const cache = new Map();
const MAX_ANISO = 8;

function loadMap(name, suffix, rx, ry, srgb, onReady) {
  const key = `${name}|${suffix}|${rx}|${ry}`;
  let rec = cache.get(key);
  if (!rec) {
    const url = `${BASE}textures/${name}_${suffix}.jpg`;
    const tex = loader.load(url, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      t.anisotropy = MAX_ANISO;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.needsUpdate = true;
      rec.ready = true;
      for (const cb of rec.cbs) cb(t);
      rec.cbs.length = 0;
    }, undefined, () => { rec.failed = true; rec.cbs.length = 0; });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = MAX_ANISO;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    rec = { tex, ready: false, failed: false, cbs: [] };
    cache.set(key, rec);
  }
  if (rec.failed) return;
  if (rec.ready) onReady(rec.tex);
  else rec.cbs.push(onReady);
}

/**
 * Apply a Poly Haven PBR set to a MeshStandardMaterial.
 * spec: 'concrete' or { diff, nor, rough } texture names.
 * opts: { normalScale, roughness, metalness, color }
 */
export function applyPBR(material, spec, rx = 1, ry = 1, opts = {}) {
  if (!material) return material;
  const s = typeof spec === 'string' ? { diff: spec, nor: spec, rough: spec } : spec;
  const normalScale = opts.normalScale ?? 0.85;
  // Apply plain values now so a missing or failed texture never leaves the old tint or roughness.
  if (opts.color !== undefined) material.color.set(opts.color);
  if (opts.roughness !== undefined) material.roughness = opts.roughness;
  if (s.diff) {
    loadMap(s.diff, 'diff', rx, ry, true, (tex) => {
      material.map = tex;
      if (opts.color !== undefined) material.color.set(opts.color);
      material.needsUpdate = true;
    });
  }
  if (s.nor) {
    loadMap(s.nor, 'nor', rx, ry, false, (tex) => {
      material.normalMap = tex;
      material.normalScale.set(normalScale, normalScale);
      material.bumpMap = null;
      material.needsUpdate = true;
    });
  }
  if (s.rough) {
    loadMap(s.rough, 'rough', rx, ry, false, (tex) => {
      material.roughnessMap = tex;
      if (opts.roughness !== undefined) material.roughness = opts.roughness;
      material.needsUpdate = true;
    });
  }
  if (opts.metalness !== undefined) material.metalness = opts.metalness;
  return material;
}

