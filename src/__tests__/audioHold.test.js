import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'

// The audio hold has one holder per reason (pause menu, video ad): the context resumes only when none is left.
class FakeCtx {
  constructor() { this.currentTime = 0; this.state = 'running'; this.sampleRate = 8000; this.destination = { connect() {} } }
  resume = vi.fn(() => Promise.resolve())
  suspend = vi.fn(() => Promise.resolve())
  createGain() { return { gain: { value: 1, setTargetAtTime() {} }, connect(n) { return n } } }
  createBiquadFilter() { return { frequency: {}, Q: {}, connect(n) { return n } } }
}

let core, ac
beforeAll(async () => {
  window.AudioContext = FakeCtx
  core = await import('../sounds/core')
  ac = core.getAudioContext()
})
beforeEach(() => {
  core.setAudioHold(false, 'pause')
  core.setAudioHold(false, 'ad')
  ac.resume.mockClear()
  ac.suspend.mockClear()
})

describe('setAudioHold owners', () => {
  it('keeps the old single-owner behaviour for the pause menu', () => {
    core.setAudioHold(true)
    expect(ac.suspend).toHaveBeenCalledTimes(1)
    core.setAudioHold(false)
    expect(ac.resume).toHaveBeenCalledTimes(1)
  })

  it('an ad ending does not resume audio under a paused game', () => {
    core.setAudioHold(true, 'pause')
    core.setAudioHold(true, 'ad')
    core.setAudioHold(false, 'ad')
    expect(ac.resume).not.toHaveBeenCalled()
    expect(ac.suspend).toHaveBeenCalledTimes(3)   // the release re-asserts the suspend
    core.setAudioHold(false, 'pause')
    expect(ac.resume).toHaveBeenCalledTimes(1)
  })

  it('unpausing during an ad leaves audio held until the ad ends', () => {
    core.setAudioHold(true, 'ad')
    core.setAudioHold(true, 'pause')
    core.setAudioHold(false, 'pause')
    expect(ac.resume).not.toHaveBeenCalled()
    core.setAudioHold(false, 'ad')
    expect(ac.resume).toHaveBeenCalledTimes(1)
  })

  it('a holder is a set member: holding twice then releasing once releases', () => {
    core.setAudioHold(true, 'ad')
    core.setAudioHold(true, 'ad')
    core.setAudioHold(false, 'ad')
    expect(ac.resume).toHaveBeenCalledTimes(1)
  })
})
