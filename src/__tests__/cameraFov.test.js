import { describe, it, expect } from 'vitest'
import { fovForAspect, viewmodelParams, BASE_FOV, PORTRAIT_MAX_FOV, VM_BASE_FOV, VM_MAX_FOV, VM_PORTRAIT_SHRINK, VM_PORTRAIT_NUDGE_X, VM_PORTRAIT_NUDGE_Y } from '../cameraFov'
import { lofiSize } from '../lofiSize'

const hfov = (v, a) => 2 * Math.atan(Math.tan(v * Math.PI / 360) * a) * 180 / Math.PI

describe('fovForAspect', () => {
  it('landscape and square stay at 75', () => {
    for (const a of [1, 1.2, 16 / 9, 844 / 390, 2.5]) expect(fovForAspect(a)).toBe(BASE_FOV)
  })
  it('keeps the horizontal FOV of a square view until the cap', () => {
    const sq = hfov(BASE_FOV, 1)
    for (const a of [0.99, 0.9, 0.8, 0.7]) expect(hfov(fovForAspect(a), a)).toBeCloseTo(sq, 6)
  })
  it('is continuous at aspect 1', () => {
    expect(fovForAspect(0.9999)).toBeCloseTo(75, 1)
  })
  it('caps the vertical FOV', () => {
    expect(fovForAspect(390 / 844)).toBe(PORTRAIT_MAX_FOV)
    expect(fovForAspect(0.1)).toBe(PORTRAIT_MAX_FOV)
    expect(hfov(fovForAspect(390 / 844), 390 / 844)).toBeGreaterThan(55)
  })
  it('never narrows as the screen gets taller, and ignores junk', () => {
    let prev = 0
    for (let a = 1.5; a > 0.2; a -= 0.02) { const f = fovForAspect(a); expect(f).toBeGreaterThanOrEqual(prev); prev = f }
    expect(fovForAspect(0)).toBe(BASE_FOV)
    expect(fovForAspect(NaN)).toBe(BASE_FOV)
  })
})

describe('viewmodelParams', () => {
  it('landscape is exactly the old camera', () => {
    for (const a of [1, 16 / 9, 844 / 390]) expect(viewmodelParams(a, {})).toEqual({ fov: VM_BASE_FOV, sx: 1, sy: 1, ss: 1 })
  })
  it('is continuous at aspect 1 and caps the fov', () => {
    const o = viewmodelParams(0.9999, {})
    expect(o.fov).toBeCloseTo(60, 1); expect(o.sx).toBeCloseTo(1, 2); expect(o.sy).toBeCloseTo(1, 2)
    expect(viewmodelParams(0.3, {}).fov).toBe(VM_MAX_FOV)
  })
  it('pulls the x offset and the model scale in as the screen gets taller (never grows), y never exceeds landscape', () => {
    let prevX = 1, prevS = 1
    for (let a = 0.99; a > 0.3; a -= 0.03) {
      const o = viewmodelParams(a, {})
      expect(o.sx).toBeLessThanOrEqual(prevX + 1e-9); expect(o.ss).toBeLessThanOrEqual(prevS + 1e-9)
      expect(o.sy).toBeLessThanOrEqual(1 + 1e-9)
      prevX = o.sx; prevS = o.ss
    }
    // The widest gun offset (x 0.22 at z -0.28) stays inside the frustum upright.
    const a = 390 / 844
    const o = viewmodelParams(a, {})
    const ndcX = (0.22 * o.sx) / (0.28 * Math.tan(o.fov * Math.PI / 360) * a)
    expect(ndcX).toBeLessThan(0.85)
  })
  it('upright viewmodel is 80% of the plain fov match, nudged right and down; square is not shrunk', () => {
    const a = 390 / 844
    const o = viewmodelParams(a, {})
    const base = Math.tan(VM_BASE_FOV * Math.PI / 360) / Math.tan(o.fov * Math.PI / 360)
    expect(o.ss).toBeCloseTo(base * VM_PORTRAIT_SHRINK, 6)
    expect(o.sy).toBeCloseTo(base * (1 + VM_PORTRAIT_NUDGE_Y), 6)
    expect(o.sx).toBeCloseTo(base * Math.sqrt(a) * (1 + VM_PORTRAIT_NUDGE_X), 6)
    expect(viewmodelParams(0.999, {}).ss).toBeCloseTo(1, 2)
    expect(viewmodelParams(0.2, {}).ss).toBeCloseTo(o.ss, 6)   // taller than the reference phone: no further shrink
  })
})

describe('lofiSize', () => {
  const o = {}
  it('landscape is unchanged: min(level, screen height), width follows the aspect', () => {
    expect(lofiSize(400, 844, 390, o)).toEqual({ w: 844, h: 390 })
    expect(lofiSize(400, 1280, 720, o)).toEqual({ w: 711, h: 400 })
    expect(lofiSize(288, 1280, 720, o)).toEqual({ w: 512, h: 288 })
    expect(lofiSize(400, 1000, 1000, o)).toEqual({ w: 400, h: 400 })
  })
  it('upright raises the height up to the 16:9 pixel budget', () => {
    const { w, h } = lofiSize(400, 390, 844, o)
    expect(h).toBeGreaterThan(400)
    expect(w * h).toBeLessThanOrEqual(400 * 400 * 16 / 9 * 1.01)
    expect(w).toBeGreaterThan(300)
    expect(Math.abs(w / h - 390 / 844)).toBeLessThan(0.01)
  })
  it('never exceeds the screen height and scales with the governor level', () => {
    expect(lofiSize(400, 200, 300, o).h).toBeLessThanOrEqual(300)
    const full = lofiSize(400, 360, 740, {}); const low = lofiSize(288, 360, 740, {})
    expect(low.h).toBeLessThan(full.h)
    expect((low.w * low.h) / (full.w * full.h)).toBeCloseTo((288 / 400) ** 2, 1)
  })
})
