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

// Per-vertex colour gradient across one box's height (baked blood soaking / running down).
// `tint` = [r,g,b] the colour is blended toward, `k` strength 0..1, `up` true = strongest at the top.
// Positions are in the part's space, so the box's own centre / height give the 0..1 ramp.
export function tintGradient(color, positions, n, cy, h, tint, k, up) {
  for (let i = 0; i < n; i++) {
    let t = (positions[i * 3 + 1] - (cy - h / 2)) / h
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const w = k * (up ? t : 1 - t) * (up ? t : 1 - t * 0.6)
    color[i * 3] += (tint[0] - color[i * 3]) * w
    color[i * 3 + 1] += (tint[1] - color[i * 3 + 1]) * w
    color[i * 3 + 2] += (tint[2] - color[i * 3 + 2]) * w
  }
}

// ── Gore anatomy (realistic only): turns the stock box lists of zombieParts.js into the gruesome ones.
// Every function takes the retro part list `P` and returns a new list. Retro never calls this.
// Extra part fields read by zombieMesh.bakeBox: tp = [tx, tz] taper (top scale vs bottom, mean kept),
// gr = { t: [r,g,b], k, up } vertex-colour gradient, sm = normal smoothing 0..1.
const hairC = '#141008'
const BONE = '#b9ad8c', BONE_D = '#8a7e5e'
const WET = '#3a0707', WET_B = '#5c0e0e', FLESH_W = '#7a2222', CAV = '#1a0303', RAW = '#6a1414'
const mk = (w, h, d, x, y, z, c, ro = 1, r = null, extra) => ({ s: [w, h, d], p: [x, y, z], r, c, ro, me: 0, em: null, ei: 0, ...extra })
const _v = new THREE.Vector3(), _eu = new THREE.Euler()
// A box placed in the frame of a rotated limb box (centre `o`, Euler `r`): (u across, v along, w thickness).
function onLimb(o, r, u, v, w, s, c, ro = 1, extra) {
  _v.set(u, v, w).applyEuler(_eu.set(r[0], r[1], r[2]))
  return mk(s[0], s[1], s[2], o[0] + _v.x, o[1] + _v.y, o[2] + _v.z, c, ro, r, extra)
}
const SHIRT = '@shirt', SKIN = '@skin', SKIND = '@skinDark', BONES = '@skullBone', TEAR = '@shirtTear', PANTS = '@pants'

export function goreParts(kind, P, f) {
  const out = []
  if (kind === 'head') {
    // Rebuilt from scratch (fewer, better boxes). Keep only the eyes (glow) and the gear: helmet, spitter pouches.
    for (const p of P) if (p.em || p.me > 0 || p.c === '#7fa03a' || p.c === '#161d24' || p.c === '#c9ccd0') out.push(p)
    const M = (...a) => out.push(mk(...a))
    // cranium: tapered box + a 45 degree copy = octagonal section, pale wasted skin
    M(0.30, 0.35, 0.27, 0, 0.775, -0.005, SKIN, 0.8, null, { tp: [0.86, 0.9], gr: { t: [0.4, 0.05, 0.05], k: 0.55, up: true } })
    M(0.255, 0.31, 0.25, 0, 0.78, -0.005, SKIN, 0.8, [0, 0.785, 0], { tp: [0.86, 0.9] })
    M(0.285, 0.07, 0.10, 0, 0.815, 0.095, SKIND, 0.85)                                  // heavy brow
    // sunken bruised orbits, black sockets, (glowing eyes kept from the stock list)
    for (const sx of [-1, 1]) {
      M(0.115, 0.10, 0.03, sx * 0.082, 0.762, 0.128, '#2a1216', 0.9)
      M(0.088, 0.078, 0.02, sx * 0.082, 0.762, 0.126, '#040201', 1)
      M(0.012, 0.15, 0.006, sx * 0.094, 0.665, 0.150, WET, 0.2)                          // bloody tear track
      M(0.04, 0.06, 0.11, sx * 0.148, 0.715, 0.09, SKIN, 0.8)                            // cheekbone
      if (sx > 0) M(0.02, 0.07, 0.05, sx * 0.158, 0.76, -0.02, SKIND, 0.9)               // right ear; the left was torn off
    }
    M(0.07, 0.07, 0.03, 0, 0.712, 0.140, '#060302', 1)                                   // nose gone: dark hole
    M(0.012, 0.06, 0.02, -0.032, 0.724, 0.140, BONE, 0.6)
    M(0.012, 0.05, 0.02, 0.034, 0.722, 0.140, BONE_D, 0.6)
    M(0.24, 0.075, 0.20, 0, 0.65, 0.05, SKIN, 0.8, null, { tp: [1.1, 1.0] })              // upper jaw
    M(0.20, 0.024, 0.02, 0, 0.616, 0.135, '#7a2a2a', 0.3)                                // gum
    for (const [x, h] of [[-0.075, 0.03], [-0.025, 0.04], [0.03, 0.042], [0.078, 0.028]]) M(0.022, h, 0.018, x, 0.604 - h / 2, 0.138, '#b4a47a', 0.55)
    M(0.215, 0.115, 0.095, 0, 0.562, 0.098, '#030101', 1)                                // mouth void
    if (!f.noJaw) {
      M(0.13, 0.024, 0.11, 0, 0.528, 0.092, '#7a1a1a', 0.3, [0.4, 0, 0])                 // tongue
      M(0.22, 0.06, 0.17, 0, 0.53, 0.07, BONES, 0.7, [0.44, 0, 0], { gr: { t: [0.35, 0.03, 0.03], k: 0.6 } })   // jaw, wide open
      for (const [x, h] of [[-0.062, 0.032], [-0.012, 0.042], [0.04, 0.036]]) M(0.022, h, 0.016, x, 0.519 + h / 2, 0.14, '#b4a47a', 0.55)
      for (const sx of [-0.075, 0.0, 0.075]) M(0.011, 0.075, 0.011, sx, 0.572, 0.128, RAW, 0.25, [0.2, 0, sx * 2])   // flesh strings
    } else {
      M(0.17, 0.05, 0.10, 0, 0.535, 0.09, CAV, 0.2)                                      // jaw torn away
      M(0.04, 0.15, 0.012, -0.03, 0.46, 0.14, WET, 0.2, [0, 0, 0.1])
    }
    M(0.06, 0.13, 0.012, 0.01, 0.468, 0.145, WET, 0.2, null, { tp: [0.5, 1] })           // blood down the chin
    // torn open scalp: wet cavity, bone shard, hanging skin flap; temple bone patch; torn cheek
    M(0.115, 0.05, 0.10, 0.065, 0.936, 0.02, CAV, 0.2, [0, 0, -0.2])
    M(0.06, 0.02, 0.05, 0.03, 0.952, 0.0, BONE, 0.6, [0.1, 0.3, 0.2])
    M(0.075, 0.014, 0.10, -0.12, 0.925, 0.03, SKIN, 0.9, [0, 0, 0.9], { gr: { t: [0.5, 0.04, 0.04], k: 0.6 } })
    M(0.03, 0.10, 0.11, -0.145, 0.82, 0.03, CAV, 0.2)
    M(0.02, 0.07, 0.08, -0.158, 0.82, 0.03, BONE, 0.6)
    M(0.028, 0.08, 0.085, -0.155, 0.668, 0.095, CAV, 0.2)
    M(0.014, 0.05, 0.045, -0.168, 0.672, 0.10, BONE, 0.6)
    M(0.014, 0.10, 0.01, -0.152, 0.612, 0.135, RAW, 0.3, [0, 0, 0.2])
    // right temple smashed in, skull back opened
    M(0.04, 0.12, 0.13, 0.148, 0.83, 0.05, CAV, 0.2, [0, 0.2, 0.1])
    M(0.03, 0.08, 0.09, 0.16, 0.835, 0.05, BONE, 0.6, [0, 0.2, 0.3])
    M(0.12, 0.13, 0.04, 0.03, 0.78, -0.145, CAV, 0.2, [0.1, 0, 0.2])
    M(0.06, 0.05, 0.03, 0.03, 0.8, -0.155, BONE, 0.6, [0, 0, 0.5])
    M(0.01, 0.07, 0.006, -0.08, 0.93, 0.1, hairC, 1, [0.3, 0, 0.2])
    return out
  }
  if (kind === 'body') {
    for (const p of P) {
      if (p.c === '@shirt' && p.s[0] === 0.44 && p.s[1] === 0.38) { out.push({ ...p, tp: [1.18, 1.0], gr: { t: [0.5, 0.05, 0.05], k: 0.6, up: true } }); continue }   // chest: soaked from the throat down
      if (p.c === '@shirt' && p.s[0] === 0.36) { out.push({ ...p, tp: [0.88, 0.95], gr: { t: [0.45, 0.03, 0.03], k: 0.7 } }); continue }              // sunken belly
      if (p.c === '@skin' && p.s[0] === 0.15) { out.push({ ...p, s: [0.12, 0.13, 0.12], tp: [1.2, 1.2] }); continue }                                // thin neck
      if ((p.c === '#3a0b0a' || p.c === '#5a1210' || p.c === '@shirtTear') && p.s[2] < 0.03 && p.p[1] > 0.1) continue                                // flat decals: baked instead
      out.push(p)
    }
    // the bite: wet gap in the throat, vertebra, hanging flesh, blood curtain down the shirt
    out.push(mk(0.075, 0.085, 0.07, -0.06, 0.54, 0.04, CAV, 0.2))
    out.push(mk(0.11, 0.05, 0.045, -0.06, 0.565, 0.045, FLESH_W, 0.25, [0, 0, 0.45]))
    out.push(mk(0.11, 0.035, 0.04, -0.07, 0.505, 0.07, RAW, 0.25, [0, 0, -0.3]))
    out.push(mk(0.03, 0.03, 0.028, -0.045, 0.53, 0.012, BONE, 0.6))
    out.push(mk(0.014, 0.1, 0.01, -0.09, 0.455, 0.112, WET_B, 0.25, [0, 0, 0.25]))
    out.push(mk(0.05, 0.2, 0.008, -0.06, 0.37, 0.114, WET, 0.2, null, { tp: [0.45, 1] }))
    out.push(mk(0.026, 0.14, 0.008, 0.05, 0.38, 0.114, WET, 0.2, null, { tp: [0.5, 1] }))
    const covered = f.kind === 'armored' || f.kind === 'exploder' || f.kind === 'screamer'
    // hunch: hump of the upper back, sharp shoulder blades
    out.push(mk(0.30, 0.14, 0.11, 0, 0.43, -0.11, SHIRT, 0.95, [0.45, 0, 0], { gr: { t: [0.5, 0.35, 0.3], k: 0.5 } }))
    if (!covered) {
      // collarbones jutting through the torn collar
      for (const sx of [-1, 1]) out.push(mk(0.12, 0.022, 0.026, sx * 0.09, 0.468, 0.11, BONE, 0.6, [0, 0, sx * -0.18]))
      // torn back: bare skin, spine knuckles, shoulder blades
      out.push(mk(0.17, 0.32, 0.012, 0, 0.26, -0.113, SKIND, 0.9, null, { gr: { t: [0.6, 0.1, 0.1], k: 0.55 } }))
      for (let i = 0; i < 5; i++) out.push(mk(0.034, 0.03, 0.03, 0, 0.14 + i * 0.062, -0.124, BONE, 0.6))
      for (const sx of [-1, 1]) out.push(mk(0.09, 0.13, 0.025, sx * 0.115, 0.31, -0.122, SKIN, 0.9, [0.1, 0, sx * 0.2]))
      // flank opened: ribs through a wet wound (right side)
      out.push(mk(0.014, 0.18, 0.15, 0.221, 0.2, 0.02, CAV, 0.2))
      for (let i = 0; i < 4; i++) out.push(mk(0.016, 0.016, 0.145, 0.227, 0.135 + i * 0.045, 0.02, BONE, 0.6, [0, 0, 0.12]))
      out.push(mk(0.012, 0.2, 0.04, 0.226, 0.21, 0.105, RAW, 0.25, [0, 0, 0.15]))
    }
    if (f.ribs) {
      // bigger open chest: more ribs, wet organs behind them
      out.push(mk(0.14, 0.1, 0.02, -0.06, 0.20, 0.108, WET_B, 0.2))
      out.push(mk(0.05, 0.016, 0.014, -0.06, 0.145, 0.128, BONE, 0.6, [0, 0, 0.2]))
    }
    return out
  }
  if (kind === 'arm') {
    const L = f.side < 0
    const x = (v) => (L ? -v : v)
    const rx = L ? -1.05 : -0.95, rz = L ? -0.08 : 0.08
    const fc = [x(L ? 0.077 : 0.074), L ? -0.347 : -0.325, L ? 0.300 : 0.285]
    const fr = [rx, 0, rz]
    let fingerIdx = 0
    for (const p of P) {
      if (p.c === '@shirt' && p.s[1] === 0.36) { out.push({ ...p, tp: [1.3, 1.25], gr: { t: [0.45, 0.04, 0.04], k: 0.75 } }); continue }             // sleeve, blood running down
      if (p.c === '@skin' && p.s[1] === 0.32) { out.push({ ...p, tp: [1.55, 1.5], gr: { t: [0.5, 0.15, 0.12], k: 0.5 } }); continue }              // wasted forearm
      if (p.c === BONES && p.s[0] === 0.105) { out.push({ ...p, c: SKIN, ro: 0.8 }); continue }
      if (p.c === BONES && p.s[0] === 0.025 && p.s[1] >= 0.068) {                                                                                     // fingers
        fingerIdx++
        if (fingerIdx === (L ? 3 : 1)) { out.push({ ...p, s: [0.026, 0.028, 0.024], c: WET, ro: 0.2 }); continue }                                  // bitten off stub
        out.push({ ...p, s: [p.s[0], p.s[1] * 1.15, p.s[2]], c: '@skin', ro: 0.8, tp: [0.7, 0.7] }); continue                                       // long thin fingers
      }
      out.push(p)
    }
    if (!f.noArm) {
      out.push(onLimb(fc, fr, 0.0, 0.02, 0.052, [0.07, 0.15, 0.02], CAV, 0.2))                                                                          // open wound
      out.push(onLimb(fc, fr, 0.0, 0.02, 0.064, [0.03, 0.11, 0.022], BONE, 0.6))                                                                        // radius showing
      out.push(onLimb(fc, fr, 0.03, 0.09, 0.056, [0.03, 0.08, 0.014], RAW, 0.25, { }))
      out.push(onLimb(fc, fr, -0.03, -0.07, 0.058, [0.02, 0.1, 0.012], FLESH_W, 0.25))
      out.push(mk(0.018, 0.13, 0.014, x(0.12), -0.31, 0.12, TEAR, 1, [-0.5, 0, x(0.25)]))                                                                // torn sleeve
    } else {
      out.push(mk(0.06, 0.06, 0.06, x(L ? 0.07 : 0.068), L ? -0.36 : -0.34, L ? 0.2 : 0.19, BONE, 0.6))
    }
    return out
  }
  if (kind === 'leg') {
    for (const p of P) {
      if (p.c === '@pants' && p.s[1] === 0.36) { out.push({ ...p, tp: [1.25, 1.2], gr: { t: [0.4, 0.05, 0.05], k: 0.5 } }); continue }
      if (p.s[0] === 0.08 && p.s[1] === 0.07) continue
      if (p.c === '@pants' && p.s[1] === 0.30) { out.push({ ...p, tp: [1.3, 1.25], gr: { t: [0.3, 0.1, 0.07], k: 0.45 } }); continue }
      out.push(p)
    }
    // shin torn open: wet flesh, bone, trouser rags
    out.push(mk(0.09, 0.16, 0.02, 0, -0.5, 0.093, CAV, 0.2, [0, 0, 0.12]))
    out.push(mk(0.03, 0.14, 0.024, 0.0, -0.5, 0.098, BONE, 0.6, [0.05, 0, 0.2]))
    out.push(mk(0.02, 0.12, 0.012, 0.06, -0.55, 0.09, PANTS, 1, [0, 0, 0.3]))
    out.push(mk(0.016, 0.1, 0.012, -0.055, -0.53, 0.088, RAW, 0.3, [0, 0, -0.2]))
    return out
  }
  return P
}
