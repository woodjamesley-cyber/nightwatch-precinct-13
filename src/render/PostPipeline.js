// Render pipeline: scene -> low-res target -> bodycam post process (lens, grain, grading, night vision).
import * as THREE from 'three';

const POST_VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const POST_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform sampler2D tDirt;
uniform vec2 uResolution;
uniform float uTime;
uniform float uExposure;
uniform float uBrightness;
uniform float uContrast;
uniform float uSaturation;
uniform vec3 uTint;
uniform float uGrain;
uniform float uVignette;
uniform float uChroma;
uniform float uDistortion;
uniform float uScanlines;
uniform float uBloom;
uniform float uLensDirt;
uniform float uMotionBlur;
uniform float uNV;
uniform float uNVGain;
uniform float uDamage;
uniform float uFlash;
uniform float uDesat;
uniform float uPostHigh;
uniform float uFade;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
vec3 sampleScene(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec3(0.0);
  return texture2D(tDiffuse, uv).rgb;
}
void main() {
  vec2 px = 1.0 / uResolution;
  vec2 cc = vUv - 0.5;
  float r2 = dot(cc, cc);

  // ---- Barrel distortion ----
  float k = 1.0 + uDistortion * 0.42 * r2 + uDistortion * 0.05 * r2 * r2;
  vec2 uv = 0.5 + cc * k;

  // ---- Chromatic aberration ----
  vec2 ca = cc * (0.0012 + r2 * 0.012) * uChroma;
  vec3 col;
  col.r = sampleScene(uv + ca).r;
  col.g = sampleScene(uv).g;
  col.b = sampleScene(uv - ca).b;

  // ---- Radial motion blur ----
  if (uMotionBlur > 0.004) {
    float m = uMotionBlur * 0.06;
    vec3 acc = col;
    vec2 dirs[4];
    dirs[0] = vec2(0.55, 0.2); dirs[1] = vec2(-0.35, 0.55); dirs[2] = vec2(-0.55, -0.3); dirs[3] = vec2(0.3, -0.55);
    for (int i = 0; i < 4; i++) {
      vec2 su = uv - (cc + dirs[i] * 0.12) * m * (float(i) + 1.0) * 0.35;
      acc += sampleScene(su);
    }
    col = acc / 5.0;
    if (uPostHigh > 0.5) {
      vec3 acc2 = col;
      for (int i = 0; i < 4; i++) {
        vec2 su = uv - (cc * 1.4 + dirs[i] * 0.2) * m * (float(i) + 1.0) * 0.55;
        acc2 += sampleScene(su);
      }
      col = acc2 / 5.0;
    }
  }

  // ---- HDR-ish bloom + lens dirt ----
  vec3 bloom = vec3(0.0);
  if (uBloom > 0.001) {
    vec2 bpx = px * 4.0;
    vec2 o[8];
    o[0] = vec2( 1.0,  0.0); o[1] = vec2(-1.0,  0.0); o[2] = vec2( 0.0,  1.0); o[3] = vec2( 0.0, -1.0);
    o[4] = vec2( 0.7,  0.7); o[5] = vec2(-0.7,  0.7); o[6] = vec2( 0.7, -0.7); o[7] = vec2(-0.7, -0.7);
    for (int i = 0; i < 8; i++) {
      if (i >= 4 && uPostHigh < 0.5) break;
      vec3 s = sampleScene(uv + o[i] * bpx * 1.6);
      float br = max(max(s.r, s.g), s.b);
      bloom += s * smoothstep(0.52, 0.95, br);
    }
    bloom /= (uPostHigh > 0.5) ? 8.0 : 4.0;
    if (uPostHigh > 0.5) {
      vec3 wide = vec3(0.0);
      for (int i = 0; i < 4; i++) {
        vec3 s = sampleScene(uv + o[i] * bpx * 3.4);
        float br = max(max(s.r, s.g), s.b);
        wide += s * smoothstep(0.5, 0.9, br);
      }
      bloom = bloom * 0.62 + (wide / 4.0) * 0.5;
    }
    float dirt = texture2D(tDirt, vUv).r;
    float dirtAmt = 0.72 + dirt * uLensDirt * 2.6;
    col += bloom * uBloom * dirtAmt * vec3(1.0, 0.9, 0.78);
    // lens dirt also picks up an overall glow when very bright
    col += vec3(0.9, 0.8, 0.62) * dirt * uLensDirt * dot(bloom, vec3(0.4)) * 0.22;
  }

  // ---- Exposure & tone mapping ----
  col *= uExposure * uBrightness;
  col = aces(col);
  col = pow(col, vec3(1.0 / 2.2));

  // ---- Grade ----
  col *= uTint;
  col = (col - 0.5) * uContrast + 0.5;
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, uSaturation);
  col = max(col, vec3(0.0));

  // ---- Low-health desaturation ----
  col = mix(col, vec3(dot(col, vec3(0.299, 0.587, 0.114))) * vec3(0.92, 0.88, 0.9), uDesat * 0.55);

  // ---- Night vision ----
  if (uNV > 0.001) {
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    l = pow(clamp(l * uNVGain + 0.018, 0.0, 1.0), 0.84);
    float grain = hash(vUv * uResolution + fract(uTime) * 316.7);
    vec3 nv = vec3(l * 0.42, l * 1.28, l * 0.5);
    nv += vec3(0.0, (grain - 0.5) * 0.11, (grain - 0.5) * 0.05);
    nv *= 1.0 - 0.16 * smoothstep(0.38, 0.95, length(cc * vec2(1.0, 1.15)));
    nv *= 0.93 + 0.07 * sin(vUv.y * uResolution.y * 3.14159 + uTime * 1.5);
    col = mix(col, nv, uNV);
  }

  // ---- Scanlines ----
  float scan = 0.5 + 0.5 * sin(vUv.y * uResolution.y * 3.14159 + uTime * 0.6);
  col *= 1.0 - uScanlines * 0.085 * scan;

  // ---- Grain ----
  if (uGrain > 0.001) {
    float gr = hash(vUv * uResolution + fract(uTime * 13.0) * 97.13) - 0.5;
    float gr2 = hash(vUv * uResolution * 0.5 + fract(uTime * 7.0) * 31.7) - 0.5;
    col += (gr * 0.7 + gr2 * 0.3) * uGrain * (0.24 + 0.1 * (1.0 - luma));
  }

  // ---- Vignette ----
  float vig = 1.0 - uVignette * smoothstep(0.22, 0.92, length(cc * vec2(1.05, 1.12)));
  col *= clamp(vig, 0.12, 1.0);

  // ---- Damage vignette ----
  if (uDamage > 0.001) {
    float edge = smoothstep(0.22, 0.78, length(cc * vec2(1.08, 1.0)));
    col = mix(col, vec3(0.42, 0.015, 0.01) + col * 0.25, clamp(uDamage * edge * 1.25, 0.0, 0.86));
  }

  // ---- Flashbang / white flash ----
  col = mix(col, vec3(1.0, 0.97, 0.9), clamp(uFlash, 0.0, 1.0));

  // ---- Fade ----
  col *= uFade;

  // Subtle dither to avoid banding
  float dither = (hash(vUv * uResolution + 13.7) - 0.5) / 255.0;
  gl_FragColor = vec4(col + dither, 1.0);
}
`;

export class PostPipeline {
  constructor(renderer, texPack) {
    this.renderer = renderer;
    this.texPack = texPack;
    this.width = 1; this.height = 1;
    this.renderWidth = 1; this.renderHeight = 1;
    this.target = new THREE.WebGLRenderTarget(2, 2, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat, type: THREE.UnsignedByteType,
      depthBuffer: true, stencilBuffer: false, generateMipmaps: false,
    });
    this.target.texture.colorSpace = THREE.NoColorSpace;
    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.uniforms = {
      tDiffuse: { value: this.target.texture },
      tDirt: { value: texPack.U.lensDirt },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uTime: { value: 0 },
      // Clean daytime defaults; applyBodycam() overrides these from settings.
      uExposure: { value: 1.0 },
      uBrightness: { value: 1.0 },
      uContrast: { value: 1.06 },
      uSaturation: { value: 1.16 },
      uTint: { value: new THREE.Color(1.03, 1.02, 1.0) },
      uGrain: { value: 0 },
      uVignette: { value: 0 },
      uChroma: { value: 0 },
      uDistortion: { value: 0 },
      uScanlines: { value: 0 },
      uBloom: { value: 0.22 },
      uLensDirt: { value: 0 },
      uMotionBlur: { value: 0 },
      uNV: { value: 0 },
      uNVGain: { value: 1.55 },
      uDamage: { value: 0 },
      uFlash: { value: 0 },
      uDesat: { value: 0 },
      uPostHigh: { value: 1 },
      uFade: { value: 1 },
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: POST_VERT, fragmentShader: POST_FRAG, uniforms: this.uniforms,
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    const quad = new THREE.Mesh(this.quadGeo, this.material);
    quad.frustumCulled = false;
    this.postScene.add(quad);
    this.bodycamEnabled = false;
    this.gradePresets = {
      night: { tint: [0.95, 0.99, 1.04], saturation: 1.05, contrast: 1.04 },
      neutral: { tint: [1.0, 1.0, 1.0], saturation: 1.0, contrast: 1.03 },
      warm: { tint: [1.08, 1.0, 0.9], saturation: 1.08, contrast: 1.05 },
      cold: { tint: [0.82, 0.95, 1.14], saturation: 0.95, contrast: 1.09 },
      raw: { tint: [1.0, 1.0, 1.0], saturation: 1.03, contrast: 1.02 },
      fortnite: { tint: [1.03, 1.02, 1.0], saturation: 1.16, contrast: 1.06 },
      day: { tint: [1.02, 1.03, 1.04], saturation: 1.12, contrast: 1.05 },
    };
  }

  setSize(cssW, cssH, dpr, scale) {
    this.width = Math.max(2, Math.floor(cssW));
    this.height = Math.max(2, Math.floor(cssH));
    const dprCap = Math.min(dpr || 1, 1.5);
    const maxDim = 2560;
    let w = Math.max(2, Math.round(this.width * dprCap * scale));
    let h = Math.max(2, Math.round(this.height * dprCap * scale));
    if (w > maxDim) { const k = maxDim / w; w = maxDim; h = Math.round(h * k); }
    if (h > 1600) { const k = 1600 / h; h = 1600; w = Math.round(w * k); }
    this.renderWidth = w; this.renderHeight = h;
    this.target.setSize(w, h);
    this.uniforms.uResolution.value.set(w, h);
    this.renderer.setSize(this.width, this.height, false);
  }

  applyBodycam(settings) {
    const u = this.uniforms, b = settings.bodycam || {}, v = settings.video || {};
    const enabled = b.enabled === true;
    const num = (val, fallback) => (Number.isFinite(Number(val)) ? Number(val) : fallback);
    this.bodycamEnabled = enabled;
    u.uBrightness.value = num(v.brightness, 1.0);
    if (!enabled) {
      // Clean default look: no bodycam lens, grain, distortion or stamp effects.
      u.uGrain.value = 0;
      u.uVignette.value = 0;
      u.uChroma.value = 0;
      u.uDistortion.value = 0;
      u.uScanlines.value = 0;
      u.uLensDirt.value = 0;
      u.uBloom.value = 0.22;
      u.uMotionBlur.value = 0;
      const g = this.gradePresets.fortnite;
      u.uTint.value.setRGB(g.tint[0], g.tint[1], g.tint[2]);
      u.uSaturation.value = g.saturation;
      u.uContrast.value = g.contrast;
      return;
    }
    u.uGrain.value = num(b.filmGrain, 0.34);
    u.uVignette.value = num(b.vignette, 0.4);
    u.uChroma.value = num(b.chromatic, 0.36);
    u.uDistortion.value = num(b.lensDistortion, 0.36);
    u.uScanlines.value = num(b.scanlines, 0.22);
    u.uBloom.value = num(b.bloom, 0.42);
    u.uLensDirt.value = num(b.lensDirt, 0.28);
    u.uMotionBlur.value = 0; // the game loop drives motion blur each frame while bodycam is on
    const g = this.gradePresets[b.colorGrade] || this.gradePresets.night;
    u.uTint.value.setRGB(g.tint[0], g.tint[1], g.tint[2]);
    u.uSaturation.value = g.saturation;
    u.uContrast.value = g.contrast;
  }

  setPostLow(isLow) { this.uniforms.uPostHigh.value = isLow ? 0 : 1; }

  // True when the clean daytime grade is active and bodycam lens effects are off.
  isCleanLook() { return !this.bodycamEnabled; }

  render(scene, camera, weaponScene, weaponCamera, time) {
    const r = this.renderer;
    // Save renderer state so later direct render passes keep their own clear/clear-target behaviour.
    const prevAutoClear = r.autoClear, prevTarget = r.getRenderTarget();
    this.uniforms.uTime.value = time;
    r.autoClear = false;
    r.setRenderTarget(this.target);
    r.clear(true, true, true);
    r.render(scene, camera);
    if (weaponScene && weaponCamera) {
      r.clearDepth();
      r.render(weaponScene, weaponCamera);
    }
    r.setRenderTarget(null);
    r.clear(true, true, true);
    r.render(this.postScene, this.postCamera);
    r.autoClear = prevAutoClear;
    r.setRenderTarget(prevTarget);
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
    this.quadGeo?.dispose?.();
  }
}
