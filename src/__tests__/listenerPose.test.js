// Firefox's AudioListener has no positionX / forwardX AudioParams (only setPosition / setOrientation).
// setListenerPose runs in the player frame loop, so a throw there froze movement on Firefox.
import { describe, it, expect, vi } from 'vitest'

const ctx = { listener: null }
vi.mock('../sounds/core', () => ({ get _ctx() { return ctx } }))
const { setListenerPose } = await import('../sounds/spatial')

const param = () => ({ value: 0 })

describe('setListenerPose', () => {
  it('uses AudioParams when the browser has them (Chromium, Safari)', () => {
    const l = {}
    for (const k of ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ']) l[k] = param()
    ctx.listener = l
    setListenerPose(1, 2, 3, 0.6, -0.8)
    expect([l.positionX.value, l.positionY.value, l.positionZ.value]).toEqual([1, 2, 3])
    expect([l.forwardX.value, l.forwardY.value, l.forwardZ.value, l.upY.value]).toEqual([0.6, 0, -0.8, 1])
  })

  it('falls back to setPosition / setOrientation without throwing (Firefox)', () => {
    const l = { setPosition: vi.fn(), setOrientation: vi.fn() }
    ctx.listener = l
    expect(() => setListenerPose(1, 2, 3, 0.6, -0.8)).not.toThrow()
    expect(l.setPosition).toHaveBeenCalledWith(1, 2, 3)
    expect(l.setOrientation).toHaveBeenCalledWith(0.6, 0, -0.8, 0, 1, 0)
  })
})
