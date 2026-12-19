// Realistic-graphics code that only realistic mode needs, kept out of the main chunk (graphics.js
// imports it lazily; Game.jsx's RealGate holds the scene until it is here, so textures.js and
// LofiPass.jsx can read it synchronously through real()).
import { DepthTexture, Vector4 } from 'three'
import { rng } from './textures'
export * from './zombieSkin'
export * from './gunMaterials'

const SIZE = 64
const HI = 256
const SCALE = HI / SIZE

// Wrapped value noise on a `cells` grid over the HI tile (tiles seamlessly).
function valueNoise(r, cells) {
  const g = Float32Array.from({ length: cells * cells }, () => r())
  const at = (x, y) => g[((y % cells + cells) % cells) * cells + ((x % cells + cells) % cells)]
  const f = HI / cells
  return (x, y) => {
    const gx = x / f, gy = y / f
    const x0 = Math.floor(gx), y0 = Math.floor(gy)
    let tx = gx - x0, ty = gy - y0
    tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty)
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx
    return a + (b - a) * ty
  }
}

// 64 -> 256: bilinear with a sharpened blend factor (seams and mortar stay crisp, no stair steps),
// then fine grain in three octaves so close-up surfaces are not smooth plastic.
export function upscale(src, seed) {
  const out = new Uint8Array(HI * HI * 4)
  const r = rng(seed ^ 0x5EED)
  const n1 = valueNoise(r, 64), n2 = valueNoise(r, 128), n3 = valueNoise(r, 16)
  const px = (x, y, c) => src[((((y % SIZE) + SIZE) % SIZE) * SIZE + (((x % SIZE) + SIZE) % SIZE)) * 4 + c]
  const sharp = (t) => { const k = Math.min(1, Math.max(0, (t - 0.3) / 0.4)); return k * k * (3 - 2 * k) }
  for (let y = 0; y < HI; y++) {
    const gy = (y + 0.5) / SCALE - 0.5, y0 = Math.floor(gy), ty = sharp(gy - y0)
    for (let x = 0; x < HI; x++) {
      const gx = (x + 0.5) / SCALE - 0.5, x0 = Math.floor(gx), tx = sharp(gx - x0)
      const grain = 1 + (n1(x, y) - 0.5) * 0.10 + (n2(x, y) - 0.5) * 0.08 + (n3(x, y) - 0.5) * 0.10
      const i = (y * HI + x) * 4
      for (let c = 0; c < 3; c++) {
        const a = px(x0, y0, c) + (px(x0 + 1, y0, c) - px(x0, y0, c)) * tx
        const b = px(x0, y0 + 1, c) + (px(x0 + 1, y0 + 1, c) - px(x0, y0 + 1, c)) * tx
        out[i + c] = Math.max(0, Math.min(255, Math.round((a + (b - a) * ty) * grain)))
      }
      out[i + 3] = 255
    }
  }
  return out
}


// Realistic post pass extras: the target gets a depth texture (MSAA resolves it) for SSAO, and
// LofiPass hands the camera's projection to the shader every frame (no allocation).
export function attach(rt, mat) {
  rt.depthTexture = new DepthTexture(2, 2)
  mat.uniforms.tDepth = { value: rt.depthTexture }
  mat.uniforms.uCam = { value: new Vector4(0.1, 200, 1, 1) }   // near, far, P[0][0], P[1][1]
}
export function update(mat, camera) {
  const e = camera.projectionMatrix.elements
  mat.uniforms.uCam.value.set(camera.near, camera.far, e[0] || 1, e[5] || 1)
}

// Realistic grade (tune here).
const REAL = {
  ca: 0.005, bloom: 0.45, bloomThreshold: 0.8, saturation: 0.82, contrast: 0.22, vignette: 0.5, grain: 0.05,
  ao: 0.75, aoRadius: 0.55, sharpen: 0.4, glare: 0.12, dirt: 0.35,
}

export const FRAG_REAL = /* glsl */`
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform vec2 uRes;
uniform float uTime;
uniform float uAspect;
uniform float uExposure;
uniform float uTint;
uniform vec4 uCam;
varying vec2 vUv;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

// View-space distance from a depth sample (clamped: never divides by ~0).
float linZ(float d) {
  float n = uCam.x, f = uCam.y;
  return 2.0 * n * f / max((f + n) - (d * 2.0 - 1.0) * (f - n), 1e-4);
}
vec3 viewPos(vec2 uv, float z) {
  return vec3((uv * 2.0 - 1.0) * z / max(uCam.zw, vec2(1e-3)), -z);
}
float zAt(vec2 uv) { return linZ(texture2D(tDepth, uv).r); }

// Cheap SSAO: normal from screen-space derivatives of the view position (no extra fetches), 6 noise-rotated
// hemisphere taps (6 depth fetches total), range-checked.
float ssao(vec2 uv, vec2 px, float z) {
  vec3 p = viewPos(uv, z);
  vec3 nrm = cross(dFdx(p), dFdy(p));
  float nl = length(nrm);
  if (nl < 1e-8) return 1.0;
  nrm = nrm / nl;
  if (nrm.z < 0.0) nrm = -nrm;

  float ign = fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
  float ang0 = ign * 6.2831853;
  vec3 rv = vec3(cos(ang0), sin(ang0), 0.0);
  vec3 tg = normalize(rv - nrm * dot(rv, nrm) + vec3(1e-5));
  vec3 bt = cross(nrm, tg);
  float R = ${REAL.aoRadius.toFixed(2)};
  float occ = 0.0;
  for (int i = 0; i < 6; i++) {
    float fi = (float(i) + 0.5) / 6.0;
    float a = float(i) * 2.399963;
    float hz = mix(0.15, 1.0, fi);
    float hr = sqrt(max(1.0 - hz * hz, 0.0));
    vec3 sp = p + (tg * (hr * cos(a)) + bt * (hr * sin(a)) + nrm * hz) * (R * mix(0.2, 1.0, fi * fi));
    float sz = max(-sp.z, 0.05);
    vec2 suv = (sp.xy * uCam.zw / sz) * 0.5 + 0.5;
    float surf = zAt(suv);
    float range = smoothstep(0.0, 1.0, R / max(abs(z - surf), 1e-3));
    occ += (surf < sz - 0.03 ? 1.0 : 0.0) * range;
  }
  return 1.0 - occ * (1.0 / 6.0) * 1.3;
}

void main() {
  vec2 uv = vUv;
  vec2 d = (uv - 0.5) * vec2(uAspect, 1.0);
  float r2 = dot(d, d);
  vec2 px = floor(vUv * uRes);
  vec2 t = 1.0 / uRes;

  // Lens: chromatic aberration grows toward the corners.
  vec2 ca = (uv - 0.5) * ${REAL.ca.toFixed(4)} * r2;
  vec3 col = vec3(texture2D(tScene, uv + ca).r, texture2D(tScene, uv).g, texture2D(tScene, uv - ca).b);

  // Sharpen: unsharp mask against the mip chain (MSAA + linear upscale softens), clamped so HDR highlights never ring.
  vec3 soft = textureLod(tScene, uv, 1.5).rgb;
  col += clamp(col - soft, vec3(-0.25), vec3(0.25)) * ${REAL.sharpen.toFixed(2)};
  col = max(col, vec3(0.0));

  // SSAO from the depth texture; fades out by ~3.8 m (the viewmodel gun renders with its own projection, so its depth reads 4 m or more and must stay AO-free) and on bright emitters.
  float dep = texture2D(tDepth, uv).r;
  if (dep < 0.99999) {
    float z = linZ(dep);
    float fade = 1.0 - smoothstep(2.4, 3.8, z);
    if (fade > 0.01) {
      float ao = ssao(uv, px, z);
      float lum0 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float k = ${REAL.ao.toFixed(2)} * fade * (1.0 - smoothstep(0.8, 3.0, lum0));
      col *= mix(1.0, clamp(ao, 0.0, 1.0), k);
    }
  }

  // Bloom: three blurred mip levels of the scene (wide, soft glow around lamps and muzzle flash).
  vec3 b = textureLod(tScene, uv, 3.0).rgb * 0.5 + textureLod(tScene, uv, 4.5).rgb * 0.3 + textureLod(tScene, uv, 6.0).rgb * 0.2;
  vec3 glow = max(b - vec3(${REAL.bloomThreshold.toFixed(2)}), 0.0);
  // Lens dirt: smudges that only show where the glow is.
  float dirt = 0.6 * vnoise(uv * vec2(uAspect, 1.0) * 5.0) + 0.4 * vnoise(uv * vec2(uAspect, 1.0) * 13.0 + 7.0);
  col += glow * (${REAL.bloom.toFixed(2)} + ${REAL.dirt.toFixed(2)} * dirt * dirt * 2.0);
  // Anamorphic glare streak: bright pixels smear sideways (mip 2 taps along x).
  vec3 g = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i < 2 ? i - 2 : i - 1);   // -2 -1 1 2
    g += max(textureLod(tScene, uv + vec2(fi * 22.0 * t.x, 0.0), 3.0).rgb - vec3(1.4), 0.0) * (1.0 - abs(fi) / 3.0);
  }
  col += g * vec3(0.8, 0.9, 1.2) * ${REAL.glare.toFixed(2)};

  // Natural vignette (cos^4 falloff) before the tone curve.
  float cv = 1.0 / (1.0 + r2 * 1.1);
  col *= mix(1.0, cv * cv, 0.55);

  gl_FragColor = vec4(col * uExposure, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>

  vec3 c = gl_FragColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(vec3(0.90, 0.98, 1.08), vec3(1.05, 1.0, 0.93), smoothstep(0.1, 0.65, l));   // cool shadows / warm lamplight
  c = mix(vec3(l), c, ${REAL.saturation.toFixed(2)});
  c = mix(c, vec3(l), smoothstep(0.75, 1.0, l) * 0.5);                                // highlights roll off toward white, like film
  c += vec3(0.012, 0.018, 0.028) * (1.0 - l);                                         // faint cold shadow floor
  c = mix(c, vec3(l * 1.25 + 0.05, l * 0.32, l * 0.3), uTint * 0.5);                // bloodlust red grade
  c = mix(c, c * c * (3.0 - 2.0 * c), ${REAL.contrast.toFixed(2)});
  c *= mix(${REAL.vignette.toFixed(2)}, 1.0, smoothstep(1.05, 0.2, length(d)));
  // Film grain: soft ~1.5px clumps (two scales), strongest in mid-tones and shadows, animated at 24 fps.
  float fr = fract(floor(uTime * 24.0) * 0.618) * 913.0;
  float n = (vnoise(px * 0.7 + fr) + vnoise(px * 1.3 + fr * 1.7) - 1.0);
  c += n * ${REAL.grain.toFixed(3)} * (0.35 + 1.4 * l * (1.0 - l)) * (1.1 - l * 0.6);
  c += (hash(px.yx + 7.0) - 0.5) / 255.0;                                             // dither: no banding in the fog
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`
