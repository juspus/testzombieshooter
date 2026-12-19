// Realistic-graphics lighting numbers (retro keeps the original values in lighting.jsx / DinerArena.jsx).
// Decided once at mount, never changed at runtime: the light COUNT and the single shadow caster are untouched.
import { REALISTIC } from '../graphics'

export const FOG_COLOR = REALISTIC ? '#0e1420' : '#0b1118'   // matches the realistic skybox horizon haze

// Cold moon, bluer and a touch dimmer; a bias that kills shadow acne on the bump-mapped walls (radius stays 1: no extra samples).
export const MOON = REALISTIC
  ? { color: '#9fb6e6', intensity: 1.55, shadowBias: -0.0004, normalBias: 0.045, radius: 1 }
  : { color: '#d0e0ff', intensity: 1.8, shadowBias: 0, normalBias: 0, radius: 1 }
export const DINER_MOON = REALISTIC ? { ...MOON, intensity: 1.4 } : { color: '#d0e0ff', intensity: 1.6, shadowBias: 0, normalBias: 0, radius: 1 }

export const AMBIENT = REALISTIC ? { color: '#7f93bd', intensity: 0.42 } : { color: '#c8d8f0', intensity: 0.55 }
export const DINER_AMBIENT = REALISTIC ? { color: '#8798b4', intensity: 0.46 } : { color: '#dce4e8', intensity: 0.6 }
export const HEMI = REALISTIC
  ? { sky: '#2c4274', ground: '#150e08', intensity: 0.5 }          // cold sky, warm earth bounce
  : { sky: '#3a5080', ground: '#0a1808', intensity: 0.4 }
export const DINER_HEMI = REALISTIC
  ? { sky: '#2c3c58', ground: '#181008', intensity: 0.5 }
  : { sky: '#3a4858', ground: '#100c08', intensity: 0.45 }

// Tungsten-ish warm fills (about 2200-2700K) in realistic mode; physically it falls off with decay 2.
const W = REALISTIC
export const FILL = {
  main: { color: W ? '#ffb468' : '#ffcc88', intensity: W ? 15 : 14, distance: W ? 26 : 24 },
  bed: { color: W ? '#ff9a4c' : '#ffaa66', intensity: W ? 12.5 : 12, distance: 14 },
  hall: { color: W ? '#ff9444' : '#ffaa55', intensity: W ? 12.5 : 12, distance: 14 },
  kitchen: { color: W ? '#ff9444' : '#ffaa55', intensity: W ? 10.5 : 10, distance: 12 },
  chest: { color: W ? '#ffbb44' : '#ffcc44', intensity: 5, distance: 8 },
}
export const DINER_BULB_COLOR = REALISTIC ? '#ffe2b0' : '#fff3d8'

// Fire flicker multiplier. Retro: the original sines. Realistic: layered value noise (slow breathing +
// fast turbulence) with rare sharp gusts, so it never looks periodic. No allocation.
function h(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }
function vnoise(x) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f)
  return h(i) * (1 - u) + h(i + 1) * u
}
export function fireFlicker(t, seed) {
  const slow = vnoise(t * 1.3 + seed) - 0.5
  const mid = vnoise(t * 4.1 + seed * 3.1) - 0.5
  const fast = vnoise(t * 13 + seed * 7.7) - 0.5
  const gust = Math.pow(vnoise(t * 0.55 + seed * 11), 6) * 0.35   // rare brightening
  return Math.max(0.35, 1 + 0.35 * slow + 0.3 * mid + 0.16 * fast + gust - 0.05)
}
