// Shared hitscan geometry helpers for player and bots.

export function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const dl = Math.hypot(dx, dy, dz);
  if (!(dl > 1e-9) || !(r > 0)) return -1;
  dx /= dl; dy /= dl; dz /= dl;
  const mx = ox - cx, my = oy - cy, mz = oz - cz;
  const c = mx * mx + my * my + mz * mz - r * r;
  // Origin is already inside the sphere: the hit is at distance zero.
  if (c <= 0) return 0;
  const b = mx * dx + my * dy + mz * dz;
  if (b > 0) return -1;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : -1;
}

export function rayBox(ox, oy, oz, dx, dy, dz, b, maxDist = 1e9) {
  let tmin = 0, tmax = maxDist;
  const axes = [[ox, dx, b.minX, b.maxX], [oy, dy, b.minY, b.maxY], [oz, dz, b.minZ, b.maxZ]];
  for (let i = 0; i < 3; i++) {
    const [o, d, mn, mx] = axes[i];
    if (Math.abs(d) < 1e-9) {
      if (o < mn || o > mx) return -1;
    } else {
      let t1 = (mn - o) / d, t2 = (mx - o) / d;
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}

// Returns { t, part } for the nearest hit on an entity exposing hitParams(), else null.
export function raycastEntity(origin, dir, maxDist, entity) {
  if (!entity || !entity.hitParams || !origin || !dir) return null;
  if (!(maxDist > 0)) return null;
  const hp = entity.hitParams();
  if (!hp || !hp.alive) return null;
  let bestT = maxDist, part = null;
  if (hp.head) {
    const th = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, hp.head.x, hp.head.y, hp.head.z, hp.head.r);
    if (th >= 0 && th < bestT) { bestT = th; part = 'head'; }
  }
  if (hp.body) {
    const tb = rayBox(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, hp.body, bestT);
    if (tb >= 0 && tb < bestT) { bestT = tb; part = 'body'; }
  }
  if (hp.legs) {
    const tl = rayBox(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, hp.legs, bestT);
    if (tl >= 0 && tl < bestT) { bestT = tl; part = 'legs'; }
  }
  return part ? { t: bestT, part } : null;
}

export function falloffDamage(weapon, dist) {
  const fs = weapon.falloffStart ?? 20, fe = weapon.falloffEnd ?? 55, min = weapon.minDmg ?? 0.6;
  if (!Number.isFinite(dist) || dist <= fs) return 1;
  if (!(fe > fs) || dist >= fe) return min;
  const k = (dist - fs) / (fe - fs);
  return 1 + (min - 1) * k;
}
