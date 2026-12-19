import { describe, it, expect } from 'vitest'
import { resolveGraphics, GRAPHICS } from '../graphics'
import { sanitize } from '../settings'
import { realSize, REAL_CAP } from '../lofiSize'
import { upscale } from '../realGfx'

describe('graphics style', () => {
  it('auto is realistic with a mouse, retro on touch; explicit choices win', () => {
    expect(resolveGraphics('auto', false)).toBe('realistic')
    expect(resolveGraphics('auto', true)).toBe('retro')
    expect(resolveGraphics('realistic', true)).toBe('realistic')
    expect(resolveGraphics('retro', false)).toBe('retro')
    expect(resolveGraphics('bogus', false)).toBe('realistic')
  })

  it('tests run the original retro look', () => { expect(GRAPHICS).toBe('retro') })

  it('the setting is sanitized', () => {
    expect(sanitize({}).graphics).toBe('auto')
    expect(sanitize({ graphics: 'retro' }).graphics).toBe('retro')
    expect(sanitize({ graphics: 'ultra' }).graphics).toBe('auto')
  })
})

describe('realSize', () => {
  it('matches the drawing buffer, caps the short side, scales with the governor', () => {
    expect(realSize(1, 1280, 720, 1, {})).toEqual({ w: 1280, h: 720 })
    expect(realSize(1, 1920, 1080, 2, {}).h).toBe(REAL_CAP)
    expect(realSize(0.72, 1280, 720, 1, {})).toEqual({ w: 922, h: 518 })
    const up = realSize(1, 390, 844, 3, {})
    expect(up).toEqual({ w: 1170, h: 2532 })   // 3x phone: under the cap
  })
})

describe('realistic textures', () => {
  it('upscales a 64x64 pattern to 256x256, opaque, deterministic', () => {
    const src = new Uint8Array(64 * 64 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 7) & 255))
    const a = upscale(src, 1), b = upscale(src, 1)
    expect(a.length).toBe(256 * 256 * 4)
    expect(a).toEqual(b)
    for (let i = 3; i < a.length; i += 4 * 97) expect(a[i]).toBe(255)
  })
})
