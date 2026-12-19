import { describe, it, expect, vi } from 'vitest'

// Realistic graphics only: the gore pass (zombieSkin.goreParts) rebuilds each part list. Tests run retro, so
// mock graphics.js to realistic and load the real lazy module (zombieSkin, which realGfx re-exports) like the game does.
vi.mock('../graphics', async () => {
  const m = await import('../zombieSkin')
  return { REALISTIC: true, GRAPHICS: 'realistic', real: () => m, realReady: null, RealGate: ({ children }) => children, GFX_CHOICES: [], resolveGraphics: () => 'realistic' }
})

const { headGeo, bodyGeo, armGeo, legGeo, zombieGeometryJobs } = await import('../zombieParts')
const { ZOMBIE_ARCHETYPES } = await import('../store')

const tris = (g) => g.index.count / 3
const V = { noJaw: false, ribs: false, noArm: 0 }

describe('realistic zombie gore geometry', () => {
  it('every geometry is finite, colours stay within 0..1, eye glow is kept', () => {
    const types = Object.keys(ZOMBIE_ARCHETYPES)
    for (const job of zombieGeometryJobs(types)) job()
    for (const type of types.filter((t) => t !== 'spider')) {
      for (const g of [headGeo(type, V), headGeo(type, { ...V, noJaw: true }), bodyGeo(type, V, type === 'boss'), bodyGeo(type, { ...V, ribs: true }, false), armGeo(-1, type, V), armGeo(1, type, { ...V, noArm: 1 }), ...(type === 'crawler' ? [] : [legGeo(type)])]) {
        for (const k of ['position', 'normal', 'color', 'zmat', 'zemi', 'uv']) {
          const a = g.attributes[k].array
          for (let i = 0; i < a.length; i++) { if (!Number.isFinite(a[i])) throw new Error(`${type} ${k} not finite`); if (k === 'color' && a[i] > 1) throw new Error(`${type} colour > 1`) }
        }
      }
      const h = headGeo(type, V)
      let glow = 0
      for (let i = 0; i < h.attributes.position.count; i++) if (h.attributes.zemi.getW(i) >= 3) glow++
      expect(glow, `${type} eye glow vertices`).toBe(96)
    }
  })

  it('a walker stays within the triangle budget (stock is 1,320, at most +30%)', () => {
    const t = tris(headGeo('walker', V)) + tris(bodyGeo('walker', V, false)) + tris(armGeo(-1, 'walker', V)) + tris(armGeo(1, 'walker', V)) + 2 * tris(legGeo('walker'))
    expect(t).toBeLessThan(1720)
  })
})
