// Realistic-mode viewmodel materials and weapon-scene lighting (Gun.jsx, Knife.jsx). REALISTIC only:
// retro keeps the plain flat materials. Every viewmodel material is a MeshStandardMaterial that carries
// the SAME set of maps (map + roughnessMap + bumpMap), so all guns, the hands and the knife share one
// shader program per weapon-scene light setup. Materials are created once and cached by value; nothing
// is created on a weapon swap after the first time that colour combination is seen.
import * as THREE from 'three'

// ── tiny deterministic noise (cosmetic textures only, generated once) ─────────────────────────────
function lcg(seed) {
  let s = seed >>> 0
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
}
function valueNoise(size, cells, rnd) {
  const g = new Float32Array(cells * cells)
  for (let i = 0; i < g.length; i++) g[i] = rnd()
  const out = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells, fy = (y / size) * cells
      const x0 = Math.floor(fx), y0 = Math.floor(fy)
      const tx = fx - x0, ty = fy - y0
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty)
      const a = g[(y0 % cells) * cells + (x0 % cells)]
      const b = g[(y0 % cells) * cells + ((x0 + 1) % cells)]
      const c = g[((y0 + 1) % cells) * cells + (x0 % cells)]
      const d = g[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)]
      out[y * size + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
    }
  }
  return out
}
function tex(data, size, srgb) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

const SIZE = 128

// Each family returns { map (colour detail, sRGB), rough (R = bump height, G = roughness multiplier) }.
function buildFamily(kind) {
  const rnd = lcg(kind === 'metal' ? 11 : kind === 'wood' ? 23 : kind === 'grip' ? 37 : 53)
  const n1 = valueNoise(SIZE, 8, rnd)
  const n2 = valueNoise(SIZE, 32, rnd)
  const px = SIZE * SIZE
  const height = new Float32Array(px)
  const detail = new Float32Array(px)
  const rough = new Float32Array(px)
  if (kind === 'metal') {
    const scr = new Float32Array(px)   // hairline scratches and edge wear, wrapped
    for (let i = 0; i < 70; i++) {
      let x = rnd() * SIZE, y = rnd() * SIZE
      const a = (rnd() < 0.7 ? 0 : (rnd() - 0.5) * 1.2) + (rnd() - 0.5) * 0.15
      const len = 10 + rnd() * 50, w = 0.6 + rnd() * 0.5
      const dx = Math.cos(a), dy = Math.sin(a)
      for (let s = 0; s < len; s++) {
        x += dx; y += dy
        for (let k = -1; k <= 0; k++) {
          const ix = ((Math.floor(x) % SIZE) + SIZE) % SIZE, iy = ((Math.floor(y + k * w) % SIZE) + SIZE) % SIZE
          scr[iy * SIZE + ix] = Math.min(1, scr[iy * SIZE + ix] + 0.7)
        }
      }
    }
    for (let i = 0; i < px; i++) {
      const smudge = n1[i] * 0.6 + n2[i] * 0.4
      height[i] = 0.5 + (n2[i] - 0.5) * 0.15 - scr[i] * 0.3
      detail[i] = Math.min(1, 0.72 + smudge * 0.2 + scr[i] * 0.28)
      rough[i] = Math.min(1, 0.6 + smudge * 0.35 + scr[i] * 0.3)   // oily smudges are smoother, scratches rough
    }
  } else if (kind === 'wood') {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x
        const warp = n1[i] * 6
        const ring = Math.sin((y / SIZE) * 38 + warp) * 0.5 + 0.5
        const fine = n2[(y * SIZE + ((x * 3) % SIZE))] * 0.5
        const g = ring * 0.55 + fine * 0.45
        height[i] = 0.5 + (g - 0.5) * 0.25
        detail[i] = 0.62 + g * 0.38
        rough[i] = 0.78 + n2[i] * 0.22
      }
    }
  } else if (kind === 'grip') {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x
        const bump = n2[i] > 0.5 ? 1 : 0.15   // pebbled polymer / leather stipple
        height[i] = 0.25 + bump * 0.6 * (0.7 + n1[i] * 0.3)
        detail[i] = 0.72 + n1[i] * 0.18 + bump * 0.1
        rough[i] = 0.85 + n2[i] * 0.15
      }
    }
  } else {   // cloth weave
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x
        const wv = (Math.sin(x * 1.6) * Math.sin(y * 1.6)) * 0.5 + 0.5
        height[i] = 0.3 + wv * 0.5
        detail[i] = 0.7 + wv * 0.2 + n1[i] * 0.1
        rough[i] = 0.9 + n2[i] * 0.1
      }
    }
  }
  const dm = new Uint8Array(px * 4), rm = new Uint8Array(px * 4)
  for (let i = 0; i < px; i++) {
    const d = Math.round(detail[i] * 255)
    dm[i * 4] = dm[i * 4 + 1] = dm[i * 4 + 2] = d; dm[i * 4 + 3] = 255
    rm[i * 4] = Math.round(Math.max(0, Math.min(1, height[i])) * 255)
    rm[i * 4 + 1] = Math.round(rough[i] * 255)
    rm[i * 4 + 2] = 0; rm[i * 4 + 3] = 255
  }
  return { map: tex(dm, SIZE, true), rough: tex(rm, SIZE, false) }
}

const FAMILY_OF = { metal: 'metal', dark: 'metal', chrome: 'metal', accent: 'metal', wood: 'wood', grip: 'grip', glove: 'grip', cloth: 'cloth' }
const BUMP = { metal: 0.12, wood: 0.5, grip: 1.6, cloth: 0.8 }
const _fams = {}
const _mats = new Map()

// A shared, cached material. `role` picks the texture family; colour / metalness / roughness are the
// per-part values the models already use (or a skin override). Same config => same shader program.
// Colours / metalness / roughness are snapped to a coarse grid so a gun collapses to a handful of
// materials; StaticBake then merges each gun into one mesh per material (few draw calls).
const _c = new THREE.Color()
function snapColor(hex) {
  _c.set(hex)
  const q = (v) => Math.round(Math.round(v * 255 / 36) * 36) // 0..255 in steps of 36
  const h = (v) => Math.max(0, Math.min(255, q(v))).toString(16).padStart(2, '0')
  return `#${h(_c.r)}${h(_c.g)}${h(_c.b)}`
}

export function gunMatReal(color, metalness = 0.7, roughness = 0.3, role = 'metal', emissive = '#000000', emissiveIntensity = 0) {
  const fam = FAMILY_OF[role] || 'metal'
  if (emissiveIntensity === 0) { color = snapColor(color); metalness = metalness < 0.3 ? 0.05 : 0.8; roughness = roughness < 0.22 ? 0.2 : roughness < 0.55 ? 0.35 : 0.9 }
  const key = `${fam}|${color}|${metalness}|${roughness}|${emissive}|${emissiveIntensity}`
  let m = _mats.get(key)
  if (!m) {
    const f = _fams[fam] || (_fams[fam] = buildFamily(fam))
    m = new THREE.MeshStandardMaterial({
      color, metalness, roughness: Math.min(1, roughness * 1.25),
      map: f.map, roughnessMap: f.rough, bumpMap: f.rough, bumpScale: BUMP[fam],
      emissive, emissiveIntensity, envMapIntensity: 1,
    })
    _mats.set(key, m)
  }
  return m
}

// ── lighting: a small studio-ish environment plus one key light ───────────────────────────────────
let _env = null
function envTexture(gl) {
  if (_env) return _env
  const W = 128, H = 64
  const data = new Uint16Array(W * H * 4)
  const h = THREE.DataUtils.toHalfFloat
  for (let y = 0; y < H; y++) {
    const el = (0.5 - y / H) * Math.PI   // +pi/2 straight up
    for (let x = 0; x < W; x++) {
      const az = (x / W) * Math.PI * 2 - Math.PI
      let r, g, b
      if (el > 0.05) { const t = Math.min(1, el / 1.2); r = 0.34 - 0.16 * t; g = 0.36 - 0.14 * t; b = 0.42 - 0.12 * t }
      else if (el > -0.1) { r = 0.30; g = 0.27; b = 0.24 }
      else { r = 0.07; g = 0.06; b = 0.05 }
      // two soft bright window / lamp patches so polished metal gets believable highlights
      const patch = (a0, e0, wa, we, k) => {
        const da = Math.atan2(Math.sin(az - a0), Math.cos(az - a0)) / wa, de = (el - e0) / we
        const q = Math.max(0, 1 - (da * da + de * de))
        return q * q * k
      }
      const p = patch(-0.9, 0.35, 0.45, 0.3, 2.4) + patch(1.9, 0.5, 0.6, 0.25, 1)
      r += p * 1.0; g += p * 0.9; b += p * 0.75
      const o = (y * W + x) * 4
      data[o] = h(r); data[o + 1] = h(g); data[o + 2] = h(b); data[o + 3] = h(1)
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType)
  t.mapping = THREE.EquirectangularReflectionMapping
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  const pm = new THREE.PMREMGenerator(gl)
  _env = pm.fromEquirectangular(t).texture
  pm.dispose(); t.dispose()
  return _env
}

// The viewmodel scene (used by both Gun and Knife so they share shader programs): ambient + one key
// directional + one muzzle point light (the caller animates its intensity; the count never changes).
export function makeWeaponSceneReal(gl) {
  const s = new THREE.Scene()
  s.add(new THREE.AmbientLight('#ffffff', 0.9))
  const key = new THREE.DirectionalLight("#ffe9d0", 1.6)
  key.position.set(-0.6, 1, 0.8)
  s.add(key)
  s.environment = envTexture(gl)
  s.environmentIntensity = 0.9
  return s
}
