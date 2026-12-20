import { describe, it, expect } from 'vitest'
import {
  GRACE_MS, BREAK_CAP_MS, adsEligibility, accruePlayTime, bannerSize, parseAdState, readAdFlags, staticReason,
} from '../ads/eligibility'

const ok = {
  client: 'ca-pub-1234567890123456', dev: false, test: false, noAds: false, webdriver: false, supporter: false,
  playMs: GRACE_MS, runMode: 'normal', mpRole: null, director: false, now: 1_000_000, lastBreakAt: 0,
}
const el = (o = {}) => adsEligibility({ ...ok, ...o })

describe('adsEligibility', () => {
  it('allows banner and video once the grace is done', () => {
    expect(el()).toEqual({ banner: true, video: true, reason: '' })
  })

  it('is off without a client id (kill switch)', () => {
    expect(el({ client: undefined })).toEqual({ banner: false, video: false, reason: 'no_client' })
    expect(el({ client: '' }).reason).toBe('no_client')
    for (const bad of ['pub-1234567890123456', 'ca-pub-123', 'ca-pub-12345678901234567890123', 'ca-pub-abc4567890', ' ca-pub-1234567890'])
      expect(el({ client: bad }).reason).toBe('no_client')
  })

  it('is off for Supporter Pack owners', () => {
    expect(el({ supporter: true })).toEqual({ banner: false, video: false, reason: 'supporter' })
  })

  it('shows nothing before 3 minutes of play, banner included', () => {
    expect(el({ playMs: GRACE_MS - 1 })).toEqual({ banner: false, video: false, reason: 'grace' })
    expect(el({ playMs: 0 }).banner).toBe(false)
    expect(el({ playMs: GRACE_MS }).banner).toBe(true)
  })

  it('is off for headless browsers and ?noads, and in dev unless ?ads=test', () => {
    expect(el({ webdriver: true }).reason).toBe('webdriver')
    expect(el({ noAds: true }).reason).toBe('noads')
    expect(el({ dev: true }).reason).toBe('dev')
    expect(el({ dev: true, test: true }).banner).toBe(true)
    expect(el({ webdriver: true, test: true }).banner).toBe(true)
    expect(el({ noAds: true, test: true }).reason).toBe('noads')
    expect(el({ client: '', test: true }).reason).toBe('no_client')
  })

  it('is off in versus, duel, director and co-op runs, on in daily', () => {
    expect(el({ runMode: 'versus' }).reason).toBe('versus')
    expect(el({ runMode: 'duel' }).reason).toBe('versus')
    expect(el({ director: true }).reason).toBe('director')
    expect(el({ mpRole: 'host' }).reason).toBe('coop')
    expect(el({ mpRole: 'guest' }).banner).toBe(false)
    expect(el({ runMode: 'daily' }).video).toBe(true)
  })

  it('caps the video break at once per 3 minutes but keeps the banner', () => {
    const last = 900_000
    expect(el({ lastBreakAt: last, now: last + BREAK_CAP_MS - 1 })).toEqual({ banner: true, video: false, reason: 'cap' })
    expect(el({ lastBreakAt: last, now: last + BREAK_CAP_MS }).video).toBe(true)
    expect(el({ lastBreakAt: 0 }).video).toBe(true)
  })
})

describe('staticReason', () => {
  it('is empty for a normal production page', () => {
    expect(staticReason(ok)).toBe('')
  })
})

describe('accruePlayTime', () => {
  const live = { playing: true, paused: false, hidden: false }
  it('counts only live, unpaused, visible time', () => {
    expect(accruePlayTime(0, 1000, live)).toBe(1000)
    expect(accruePlayTime(500, 1000, { ...live, playing: false })).toBe(500)
    expect(accruePlayTime(500, 1000, { ...live, paused: true })).toBe(500)
    expect(accruePlayTime(500, 1000, { ...live, hidden: true })).toBe(500)
  })

  it('ignores bad steps and caps a stalled timer at 2 s', () => {
    expect(accruePlayTime(0, -5, live)).toBe(0)
    expect(accruePlayTime(0, NaN, live)).toBe(0)
    expect(accruePlayTime(0, 60_000, live)).toBe(2000)
  })

  it('reaches the grace after 180 one-second steps', () => {
    let ms = 0
    for (let i = 0; i < 179; i++) ms = accruePlayTime(ms, 1000, live)
    expect(ms).toBeLessThan(GRACE_MS)
    ms = accruePlayTime(ms, 1000, live)
    expect(ms).toBe(GRACE_MS)
  })
})

describe('storage and flags', () => {
  it('parses saved state defensively', () => {
    expect(parseAdState(null)).toEqual({ ms: 0, done: false, lastBreakAt: 0 })
    expect(parseAdState('{bad')).toEqual({ ms: 0, done: false, lastBreakAt: 0 })
    expect(parseAdState('{"ms":5000,"done":true,"lastBreakAt":7}')).toEqual({ ms: 5000, done: false, lastBreakAt: 7 })   // stored done is ignored
    expect(parseAdState(`{"ms":${GRACE_MS},"done":false}`)).toEqual({ ms: GRACE_MS, done: true, lastBreakAt: 0 })
    expect(parseAdState('{"ms":"x","done":1,"lastBreakAt":-3}')).toEqual({ ms: 0, done: false, lastBreakAt: 0 })
  })

  it('reads ?ads=test and ?noads', () => {
    expect(readAdFlags('?ads=test')).toEqual({ test: true, noAds: false })
    expect(readAdFlags('?noads')).toEqual({ test: false, noAds: true })
    expect(readAdFlags('?ads=1')).toEqual({ test: false, noAds: false })
    expect(readAdFlags('')).toEqual({ test: false, noAds: false })
  })
})

describe('bannerSize', () => {
  it('death screen: 728x90 desktop, 320x100 phone, 320x50 on short screens', () => {
    expect(bannerSize(1280, 720, 'death')).toEqual([728, 90])
    expect(bannerSize(390, 844, 'death')).toEqual([320, 100])
    expect(bannerSize(667, 375, 'death')).toEqual([320, 50])
  })

  it('start screen: only where the menu leaves room', () => {
    expect(bannerSize(1280, 720, 'start')).toEqual([728, 90])
    expect(bannerSize(1024, 768, 'start')).toEqual([320, 100])
    expect(bannerSize(390, 844, 'start')).toEqual([320, 100])
    expect(bannerSize(390, 667, 'start')).toBeNull()
    expect(bannerSize(667, 375, 'start')).toBeNull()
  })
})
