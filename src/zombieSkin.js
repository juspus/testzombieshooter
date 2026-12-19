// Realistic graphics only: the zombie's surface detail. One tileable 128x128 grayscale DataTexture
// (mottled skin / cloth grime) used as BOTH the diffuse multiplier and the bump map of the shared
// zombie material, plus helpers that tint baked vertex colours (creases, dried blood).
// Generated once, lazily; retro never calls any of this.
import * as THREE from 'three'

export const SKIN_TILE = 0.32   // metres of zombie surface per texture repeat
const N = 128

let _tex = null

function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 1274126177) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

// Tileable value noise at grid size `g` (g divides N).
function valueNoise(u, v, g, seed) {
  const x = u * g, y = v * g
  const x0 = Math.floor(x), y0 = Math.floor(y)
  const fx = x - x0, fy = y - y0
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  const w = (i) => ((i % g) + g) % g
  const a = hash(w(x0), w(y0), seed), b = hash(w(x0 + 1), w(y0), seed)
  const c = hash(w(x0), w(y0 + 1), seed), d = hash(w(x0 + 1), w(y0 + 1), seed)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}

export function buildSkinData() {
  const data = new Uint8Array(N * N * 4)
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const u = i / N, v = j / N
      const big = valueNoise(u, v, 4, 1)          // blotchy discolouration
      const mid = valueNoise(u, v, 16, 2)         // pores / clumps
      const fine = valueNoise(u, v, 64, 3)        // grain
      const veins = Math.abs(valueNoise(u, v, 8, 4) - 0.5) < 0.04 ? 0.12 : 0   // thin dark veins
      let t = 0.62 + 0.22 * big + 0.12 * mid + 0.08 * fine - veins
      if (big > 0.72) t -= (big - 0.72) * 0.9      // dark grime patches
      t = Math.max(0.15, Math.min(1, t))
      const o = (j * N + i) * 4
      const b = Math.round(t * 255)
      data[o] = data[o + 1] = data[o + 2] = b
      data[o + 3] = 255
    }
  }
  return data
}

export function getSkinTexture() {
  if (_tex) return _tex
  _tex = new THREE.DataTexture(buildSkinData(), N, N, THREE.RGBAFormat)
  _tex.wrapS = _tex.wrapT = THREE.RepeatWrapping
  _tex.magFilter = THREE.LinearFilter
  _tex.minFilter = THREE.LinearMipmapLinearFilter
  _tex.generateMipmaps = true
  _tex.needsUpdate = true
  return _tex
}

// Same guard as textures.js applyBump: a degenerate bump derivative can make the normal NaN.
export function skinNanGuard(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>',
    '#include <normal_fragment_maps>\n\tif (any(isnan(normal))) normal = nonPerturbedNormal;')
}

// Give a box geometry (position + normal, local to the zombie) world-scale planar UVs.
export function addSkinUVs(g) {
  const p = g.attributes.position, nr = g.attributes.normal
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(nr.getX(i)), ay = Math.abs(nr.getY(i)), az = Math.abs(nr.getZ(i))
    let u, v
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i) }
    else if (ay >= az) { u = p.getX(i); v = p.getZ(i) }
    else { u = p.getX(i); v = p.getY(i) }
    uv[i * 2] = u / SKIN_TILE; uv[i * 2 + 1] = v / SKIN_TILE
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

// Desaturate and dim a palette slot colour for the sickly realistic look (r,g,b linear in/out).
export function sicklyColor(slotName, c) {
  const L = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
  const sat = slotName === 'eye' || slotName === 'accent' ? 1 : 0.7
  const dim = slotName === 'skin' || slotName === 'skinDark' ? 0.88 : slotName === 'shirt' || slotName === 'pants' ? 0.8 : 1
  return c.map((x) => (L + (x - L) * sat) * dim)
}

// Per-vertex tint at bake time: noise variation, darker creases on undersides, dried blood on a few boxes.
// `rgb` is the [r,g,b] array slice start; mutates the colour Float32Array.
export function tintVertices(color, normals, positions, n, boxKey, allowBlood) {
  const seed = (boxKey * 2654435761) >>> 0
  const rnd = (k) => hash(seed & 0xffff, (seed >>> 16) + k, 7)
  const box = 0.9 + rnd(1) * 0.2
  const blood = allowBlood && rnd(2) > 0.86
  for (let i = 0; i < n; i++) {
    const ny = normals[i * 3 + 1]
    let f = box * (ny < -0.5 ? 0.72 : ny > 0.5 ? 1.04 : 0.95 + 0.05 * (positions[i * 3 + 1] > 0 ? 1 : 0))
    let r = color[i * 3] * f, g = color[i * 3 + 1] * f, b = color[i * 3 + 2] * f
    if (blood && ny < 0.5) { r *= 0.62; g *= 0.3; b *= 0.28 }
    color[i * 3] = r; color[i * 3 + 1] = g; color[i * 3 + 2] = b
  }
}
