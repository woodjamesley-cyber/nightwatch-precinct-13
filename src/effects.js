// Pooled world visual effects: tracers, sparks, blood, bullet holes, decals, dynamic lights, rain.
import * as THREE from 'three';

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();

export class Effects {
  constructor(scene, texPack, quality = { particles: 1 }) {
    this.scene = scene;
    this.tex = texPack;
    this.root = new THREE.Group();
    this.root.name = 'fx';
    scene.add(this.root);
    this.particlesScale = quality.particles ?? 1;

    // ---- Tracers ----
    this.tracers = [];
    const tracerGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 18; i++) {
      // Normal blending keeps tracers readable against the bright daytime sky.
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, blending: THREE.NormalBlending, depthWrite: false, toneMapped: false });
      const mesh = new THREE.Mesh(tracerGeo, mat);
      mesh.visible = false; mesh.frustumCulled = false;
      this.root.add(mesh);
      this.tracers.push({ mesh, mat, life: 0, maxLife: 0.085 });
    }
    this.tracerIdx = 0;

    // ---- Sprites (sparks / blood mist / flash) ----
    this.sprites = [];
    for (let i = 0; i < 64; i++) {
      const mat = new THREE.SpriteMaterial({ map: texPack.U.glow, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
      const sp = new THREE.Sprite(mat);
      sp.visible = false; sp.frustumCulled = false;
      this.root.add(sp);
      this.sprites.push({ sp, mat, life: 0, maxLife: 0.3, vx: 0, vy: 0, vz: 0, grav: 5, drag: 1, s0: 0.2, s1: 0.6, peak: 1 });
    }
    this.spriteIdx = 0;

    // ---- Bullet holes ----
    this.holes = [];
    const holeGeo = new THREE.PlaneGeometry(0.13, 0.13);
    const holeMat = new THREE.MeshBasicMaterial({ map: texPack.U.bulletHole, transparent: true, depthWrite: false, opacity: 0.92, polygonOffset: true, polygonOffsetFactor: -3, toneMapped: false });
    for (let i = 0; i < 34; i++) {
      const m = new THREE.Mesh(holeGeo, holeMat);
      m.visible = false;
      this.root.add(m);
      this.holes.push(m);
    }
    this.holeIdx = 0;

    // ---- Blood floor decals ----
    this.decals = [];
    const decalGeo = new THREE.PlaneGeometry(1, 1);
    const decalMats = texPack.U.bloodSplat.map((t) => new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }));
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(decalGeo, decalMats[i % decalMats.length]);
      m.rotation.x = -Math.PI / 2; m.visible = false;
      this.root.add(m);
      this.decals.push(m);
    }
    this.decalIdx = 0;

    // ---- Flash sprite (flashbang) ----
    const flashMat = new THREE.SpriteMaterial({ map: texPack.U.flash, color: 0xfff6e0, transparent: true, blending: THREE.NormalBlending, depthWrite: false, opacity: 0 });
    this.flashSprite = new THREE.Sprite(flashMat);
    this.flashSprite.visible = false; this.flashSprite.frustumCulled = false;
    this.root.add(this.flashSprite);
    this.flashLife = 0; this.flashMax = 0.3;

    // ---- Dynamic lights ----
    // Always visible (intensity 0 when idle): toggling light visibility changes the
    // scene light count and makes Three.js recompile every material shader mid-fight.
    this.lights = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffc27a, 0, 14, 2);
      l.visible = true;
      this.root.add(l);
      this.lights.push({ light: l, life: 0, maxLife: 0.08, peak: 0 });
    }
    this.lightIdx = 0;

    this._buildRain();
  }

  _buildRain() {
    // Light daytime shower: fewer, brighter streaks so rain never darkens the scene.
    const N = 420;
    this.rainN = N;
    const pos = new Float32Array(N * 3);
    this.rainSpeed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 26;
      pos[i * 3 + 1] = Math.random() * 13;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 26;
      this.rainSpeed[i] = 10 + Math.random() * 7;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // small streak texture
    const cv = document.createElement('canvas'); cv.width = 8; cv.height = 64;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, 'rgba(200,225,255,0)'); g.addColorStop(0.5, 'rgba(200,225,255,0.85)'); g.addColorStop(1, 'rgba(200,225,255,0)');
    ctx.fillStyle = g; ctx.fillRect(2.5, 0, 3, 64);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.PointsMaterial({ size: 0.28, map: tex, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xd8ecff, sizeAttenuation: true });
    this.rain = new THREE.Points(geo, mat);
    this.rain.frustumCulled = false; this.rain.visible = false;
    this.root.add(this.rain);
    this.rainPos = pos;
  }

  setQuality(q = {}) {
    this.particlesScale = q.particles ?? this.particlesScale ?? 1;
    if (this.rain) {
      this.rain.geometry.setDrawRange(0, Math.min(this.rainN, Math.max(60, Math.floor(this.rainN * Math.min(1.2, this.particlesScale)))));
    }
  }
  setRainVisible(v) {
    if (!this.rain) return;
    this.rain.visible = !!v;
    // Keep the optional shower subtle in bright daylight.
    if (this.rain.material) this.rain.material.opacity = 0.22;
  }

  _nextSprite() {
    for (let i = 0; i < this.sprites.length; i++) {
      const s = this.sprites[(this.spriteIdx + i) % this.sprites.length];
      if (s.life <= 0) { this.spriteIdx = (this.spriteIdx + i + 1) % this.sprites.length; return s; }
    }
    const s = this.sprites[this.spriteIdx];
    this.spriteIdx = (this.spriteIdx + 1) % this.sprites.length;
    return s;
  }

  _spawnSprite(x, y, z, opts) {
    const s = this._nextSprite();
    s.sp.position.set(x, y, z);
    s.mat.map = opts.map || this.tex.U.glow;
    s.mat.color.set(opts.color ?? 0xffffff);
    s.mat.blending = opts.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending;
    s.mat.opacity = opts.opacity ?? 0.9;
    s.life = s.maxLife = opts.life ?? 0.3;
    s.vx = opts.vx || 0; s.vy = opts.vy || 0; s.vz = opts.vz || 0;
    s.grav = opts.grav ?? 4; s.drag = opts.drag ?? 1.2;
    s.s0 = opts.s0 ?? 0.12; s.s1 = opts.s1 ?? 0.5;
    s.peak = opts.peak ?? 0.45; s.baseOp = opts.opacity ?? 0.9;
    s.sp.visible = true; s.sp.scale.setScalar(s.s0);
    return s;
  }

  tracer(from, to, color = 0xffd48a, width = 1) {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.4) return;
    const t = this.tracers[this.tracerIdx];
    this.tracerIdx = (this.tracerIdx + 1) % this.tracers.length;
    t.mesh.position.set(from.x + dx * 0.5, from.y + dy * 0.5, from.z + dz * 0.5);
    _v1.set(to.x, to.y, to.z);
    t.mesh.lookAt(_v1);
    t.mesh.scale.set(0.032 * width, 0.032 * width, len);
    t.mat.color.set(color).lerp(new THREE.Color(0xffffff), 0.3);
    t.mat.opacity = 0.95;
    t.life = t.maxLife;
    t.mesh.visible = true;
  }

  muzzleFlash(pos, color = 0xffc27a, intensity = 1) {
    const s = this._spawnSprite(pos.x, pos.y, pos.z, {
      map: this.tex.U.flash, color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.18), life: 0.065, s0: 0.14 + 0.1 * intensity, s1: 0.5 + 0.34 * intensity, opacity: 1, grav: 0, drag: 0,
    });
    s.sp.material.rotation = Math.random() * 6.28;
    // A small warm smoke puff gives the flash a readable shape in daylight.
    this._spawnSprite(pos.x, pos.y, pos.z, {
      map: this.tex.U.smoke, additive: false, color: 0xffe2b8, life: 0.16 + 0.04 * intensity,
      s0: 0.1 + 0.05 * intensity, s1: 0.34 + 0.16 * intensity, opacity: 0.34, grav: -0.2, drag: 2.2, peak: 0.3,
    });
    this.light(pos, 34 * intensity, color, 0.08);
  }

  light(pos, intensity = 20, color = 0xffc27a, life = 0.08) {
    const e = this.lights[this.lightIdx];
    this.lightIdx = (this.lightIdx + 1) % this.lights.length;
    e.light.position.set(pos.x, pos.y, pos.z);
    e.light.color.set(color);
    e.light.intensity = intensity;
    e.life = e.maxLife = life; e.peak = intensity;
  }

  sparks(point, nx, ny, nz, color = 0xffc27a, count = 5, speed = 3.2, life = 0.32) {
    if (this.particlesScale <= 0) return;
    count = Math.max(2, Math.round(count * Math.min(1.4, this.particlesScale)));
    for (let i = 0; i < count; i++) {
      const vx = nx * speed * (0.4 + Math.random()) + (Math.random() - 0.5) * speed * 1.2;
      const vy = ny * speed * (0.4 + Math.random()) + Math.random() * speed;
      const vz = nz * speed * (0.4 + Math.random()) + (Math.random() - 0.5) * speed * 1.2;
      this._spawnSprite(point.x + nx * 0.03, point.y + ny * 0.03, point.z + nz * 0.03, {
        additive: false, color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.18), life: life * (0.55 + Math.random() * 0.7), vx, vy, vz, grav: 8, drag: 1.6,
        s0: 0.085, s1: 0.025, opacity: 1, peak: 0.2,
      });
    }
  }

  dust(point, nx, ny, nz, color = 0xd8d2c4, count = 3) {
    if (this.particlesScale <= 0) return;
    count = Math.max(1, Math.round(count * Math.min(1.4, this.particlesScale)));
    for (let i = 0; i < count; i++) {
      this._spawnSprite(point.x + nx * 0.06, point.y + ny * 0.06, point.z + nz * 0.06, {
        map: this.tex.U.smoke, additive: false, color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.18), opacity: 0.5, life: 0.6 + Math.random() * 0.3,
        vx: nx * 0.5 + (Math.random() - 0.5) * 0.5, vy: ny * 0.4 + 0.25 + Math.random() * 0.3, vz: nz * 0.5 + (Math.random() - 0.5) * 0.5,
        grav: -0.15, drag: 2.0, s0: 0.18, s1: 0.74 + Math.random() * 0.3, peak: 0.25,
      });
    }
  }

  bulletHole(point, nx, ny, nz) {
    const m = this.holes[this.holeIdx];
    this.holeIdx = (this.holeIdx + 1) % this.holes.length;
    m.position.set(point.x + nx * 0.012, point.y + ny * 0.012, point.z + nz * 0.012);
    _v1.set(point.x + nx, point.y + ny, point.z + nz);
    m.lookAt(_v1);
    m.rotateZ(Math.random() * Math.PI * 2);
    const sc = 0.8 + Math.random() * 0.5;
    m.scale.set(sc, sc, 1);
    m.visible = true;
  }

  bloodBurst(point, dir, big = false) {
    const n = Math.round((big ? 9 : 5) * Math.min(1.5, this.particlesScale));
    for (let i = 0; i < n; i++) {
      const sp = 1.0 + Math.random() * (big ? 2.6 : 1.6);
      this._spawnSprite(point.x, point.y, point.z, {
        map: i % 2 ? this.tex.U.bloodSplat?.[0] || this.tex.U.glow : this.tex.U.glow,
        additive: false, color: i % 3 === 0 ? 0x9a1210 : 0xe0221a, opacity: 0.95,
        life: 0.3 + Math.random() * 0.25,
        vx: (dir?.x || 0) * sp * 0.8 + (Math.random() - 0.5) * sp * 1.4,
        vy: (dir?.y || 0) * sp * 0.5 + 0.5 + Math.random() * sp * 0.6,
        vz: (dir?.z || 0) * sp * 0.8 + (Math.random() - 0.5) * sp * 1.4,
        grav: 7.5, drag: 1.4, s0: 0.09, s1: big ? 0.44 : 0.26, peak: 0.15,
      });
    }
  }

  bloodPool(x, z, size = 2.0) {
    const m = this.decals[this.decalIdx];
    this.decalIdx = (this.decalIdx + 1) % this.decals.length;
    m.position.set(x, 0.045 + (this.decalIdx % 5) * 0.002, z);
    m.rotation.z = Math.random() * Math.PI * 2;
    const s = size * (0.8 + Math.random() * 0.4);
    m.scale.set(s, s, 1);
    m.visible = true;
  }

  cannonBlast(pos, scale = 1) {
    if (this.particlesScale <= 0) return;
    const n = Math.min(1.4, this.particlesScale ?? 1);
    // fireball
    this._spawnSprite(pos.x, pos.y, pos.z, { map: this.tex.U.flash, color: 0xfff0c0, life: 0.16, s0: 1.1 * scale, s1: 3.2 * scale, opacity: 1, grav: 0, drag: 0 });
    this._spawnSprite(pos.x, pos.y + 0.15, pos.z, { map: this.tex.U.glow, color: 0xffa24a, life: 0.24, s0: 1.3 * scale, s1: 3.8 * scale, opacity: 0.95, grav: -0.4, drag: 0.4 });
    // Normal-blended orange core keeps the fireball visible against the bright sky.
    this._spawnSprite(pos.x, pos.y + 0.1, pos.z, { map: this.tex.U.glow, additive: false, color: 0xff8a2a, life: 0.22, s0: 1.0 * scale, s1: 2.6 * scale, opacity: 0.85, grav: -0.3, drag: 0.6 });
    // rolling smoke column
    const smokes = Math.round(8 * n);
    for (let i = 0; i < smokes; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 1.5 * scale;
      this._spawnSprite(pos.x + Math.cos(a) * r * 0.5, pos.y + 0.2 + Math.random() * 0.8 * scale, pos.z + Math.sin(a) * r * 0.5, {
        map: this.tex.U.smoke, additive: false, color: i % 3 === 0 ? 0x5a5550 : 0x8a837c, opacity: 0.5,
        life: 0.85 + Math.random() * 0.7, vx: Math.cos(a) * (0.6 + Math.random()) * scale * 0.9, vy: 0.9 + Math.random() * 1.6 * scale, vz: Math.sin(a) * (0.6 + Math.random()) * scale * 0.9,
        grav: -0.35, drag: 1.3, s0: 0.35 * scale, s1: (1.5 + Math.random() * 0.9) * scale, peak: 0.35,
      });
    }
    // sparks + dirt
    const sp = Math.round(20 * n * Math.min(1.6, scale));
    for (let i = 0; i < sp; i++) {
      const a = Math.random() * Math.PI * 2, sp2 = (3 + Math.random() * 7) * scale;
      this._spawnSprite(pos.x, pos.y + 0.1, pos.z, {
        color: Math.random() < 0.5 ? 0xfff0a8 : 0xffb055, life: 0.24 + Math.random() * 0.3,
        vx: Math.cos(a) * sp2, vy: 1.6 + Math.random() * 4.2 * scale, vz: Math.sin(a) * sp2,
        grav: 9, drag: 1.1, s0: 0.16, s1: 0.04, opacity: 0.95, peak: 0.25,
      });
    }
    const dn = Math.round(5 * n);
    for (let i = 0; i < dn; i++) {
      const a = (i / dn) * Math.PI * 2 + Math.random() * 0.6, sp3 = (2.2 + Math.random() * 2) * scale;
      this._spawnSprite(pos.x, pos.y + 0.1, pos.z, {
        map: this.tex.U.smoke, additive: false, color: 0xb8b0a4, opacity: 0.4, life: 0.65 + Math.random() * 0.4,
        vx: Math.cos(a) * sp3, vy: 0.3 + Math.random() * 0.5, vz: Math.sin(a) * sp3, grav: 0.4, drag: 2.4,
        s0: 0.3 * scale, s1: 1.1 * scale, peak: 0.4,
      });
    }
    this.light({ x: pos.x, y: pos.y + 0.7, z: pos.z }, 220 * scale, 0xffc070, 0.26);
  }

  flashbang(pos, scale = 1) {
    this.flashSprite.position.set(pos.x, pos.y, pos.z);
    this.flashSprite.material.opacity = 1;
    this.flashSprite.scale.setScalar(3.0 * scale);
    this.flashSprite.visible = true;
    this.flashLife = this.flashMax = 0.34;
    this.light({ x: pos.x, y: pos.y + 0.2, z: pos.z }, 230 * scale, 0xf4f8ff, 0.36);
  }

  clear() {
    for (const t of this.tracers) { t.life = 0; t.mesh.visible = false; }
    for (const s of this.sprites) { s.life = 0; s.sp.visible = false; }
    for (const h of this.holes) h.visible = false;
    for (const d of this.decals) d.visible = false;
    for (const l of this.lights) { l.life = 0; l.light.intensity = 0; }
    this.flashSprite.visible = false; this.flashLife = 0;
  }

  update(dt, camera) {
    // tracers
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        t.mat.opacity = Math.max(0, t.life / t.maxLife) * 0.85;
        if (t.life <= 0) t.mesh.visible = false;
      }
    }
    // sprites
    for (const s of this.sprites) {
      if (s.life > 0) {
        s.life -= dt;
        if (s.life <= 0) { s.sp.visible = false; continue; }
        const age = 1 - s.life / s.maxLife;
        s.vy -= s.grav * dt;
        const drag = Math.max(0, 1 - s.drag * dt);
        s.vx *= drag; s.vz *= drag;
        s.sp.position.x += s.vx * dt; s.sp.position.y += s.vy * dt; s.sp.position.z += s.vz * dt;
        if (s.sp.position.y < 0.03) { s.sp.position.y = 0.03; s.vy *= -0.25; s.vx *= 0.5; s.vz *= 0.5; }
        const sc = s.s0 + (s.s1 - s.s0) * Math.min(1, age / Math.max(0.05, s.peak));
        s.sp.scale.setScalar(Math.max(0.01, sc));
        s.mat.opacity = s.baseOp * (1 - age * age);
      }
    }
    // lights
    for (const e of this.lights) {
      if (e.life > 0) {
        e.life -= dt;
        if (e.life <= 0) { e.life = 0; e.light.intensity = 0; }
        else e.light.intensity = e.peak * (e.life / e.maxLife);
      }
    }
    // flashbang sprite
    if (this.flashLife > 0) {
      this.flashLife -= dt;
      const p = Math.max(0, this.flashLife / this.flashMax);
      this.flashSprite.material.opacity = p;
      this.flashSprite.scale.multiplyScalar(1 + dt * 6);
      if (this.flashLife <= 0) this.flashSprite.visible = false;
    }
    // rain
    if (this.rain && this.rain.visible && camera) {
      const p = this.rainPos, cx = camera.position.x, cz = camera.position.z;
      this.rain.position.set(cx, 0, cz);
      // Same visible count as setDrawRange, so every drawn streak is animated even at zero particles.
      const n = Math.min(this.rainN, Math.max(60, Math.floor(this.rainN * Math.min(1.2, Math.max(0.05, this.particlesScale)))));
      for (let i = 0; i < n; i++) {
        let y = p[i * 3 + 1] - this.rainSpeed[i] * dt;
        if (y < 0) {
          y += 13;
          p[i * 3] = (Math.random() - 0.5) * 26;
          p[i * 3 + 2] = (Math.random() - 0.5) * 26;
        }
        p[i * 3 + 1] = y;
        p[i * 3] += dt * 0.8; // slight wind drift
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
  }
}
