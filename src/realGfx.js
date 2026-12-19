// Realistic-graphics code that only realistic mode needs, kept out of the main chunk (graphics.js
// imports it lazily; Game.jsx's RealGate holds the scene until it is here, so textures.js and
// LofiPass.jsx can read it synchronously through real()).
import { rng } from './textures'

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


// Realistic grade (tune here).
const REAL = { ca: 0.006, bloom: 0.45, bloomThreshold: 0.8, saturation: 0.82, contrast: 0.22, vignette: 0.55, grain: 0.045 }

export const FRAG_REAL = /* glsl */`
uniform sampler2D tScene;
uniform vec2 uRes;
uniform float uTime;
uniform float uAspect;
uniform float uExposure;
uniform float uTint;
varying vec2 vUv;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 uv = vUv;
  vec2 d = (uv - 0.5) * vec2(uAspect, 1.0);
  float r2 = dot(d, d);

  // Lens: chromatic aberration grows toward the corners.
  vec2 ca = (uv - 0.5) * ${REAL.ca.toFixed(4)} * r2;
  vec3 col = vec3(texture2D(tScene, uv + ca).r, texture2D(tScene, uv).g, texture2D(tScene, uv - ca).b);

  // Bloom: three blurred mip levels of the scene (wide, soft glow around lamps and muzzle flash).
  vec3 b = textureLod(tScene, uv, 3.0).rgb * 0.5 + textureLod(tScene, uv, 4.5).rgb * 0.3 + textureLod(tScene, uv, 6.0).rgb * 0.2;
  col += max(b - vec3(${REAL.bloomThreshold.toFixed(2)}), 0.0) * ${REAL.bloom.toFixed(2)};

  gl_FragColor = vec4(col * uExposure, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>

  vec3 c = gl_FragColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(vec3(0.90, 0.98, 1.08), vec3(1.05, 1.0, 0.93), smoothstep(0.1, 0.65, l));   // cool shadows / warm lamplight
  c = mix(vec3(l), c, ${REAL.saturation.toFixed(2)});
  c += vec3(0.012, 0.018, 0.028) * (1.0 - l);                                         // faint cold shadow floor
  c = mix(c, vec3(l * 1.25 + 0.05, l * 0.32, l * 0.3), uTint * 0.5);                // bloodlust red grade
  c = mix(c, c * c * (3.0 - 2.0 * c), ${REAL.contrast.toFixed(2)});
  c *= mix(${REAL.vignette.toFixed(2)}, 1.0, smoothstep(1.0, 0.2, length(d)));
  vec2 px = floor(vUv * uRes);
  float n = hash(px + fract(floor(uTime * 24.0) * 0.618) * 913.0) - 0.5;
  c += n * ${REAL.grain.toFixed(3)} * (1.2 - l);                                      // film grain, stronger in shadow
  c += (hash(px.yx + 7.0) - 0.5) / 255.0;                                             // dither: no banding in the fog
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`
