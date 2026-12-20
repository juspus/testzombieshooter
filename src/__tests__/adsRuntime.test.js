import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// Runtime of src/ads/index.js against a fake store, a fake adsbygoogle and fake timers.
const h = vi.hoisted(() => {
  let state = {}
  const subs = new Set()
  const store = {
    getState: () => state,
    setState: (p) => { const prev = state; state = { ...state, ...p }; subs.forEach((f) => f(state, prev)) },
    subscribe: (f) => { subs.add(f); return () => subs.delete(f) },
    reset: (s) => { state = s; subs.clear() },
    subs,
  }
  return { store, setAudioHold: vi.fn(), track: vi.fn(), pauseGame: vi.fn() }
})
vi.mock('../store', () => ({ useGameStore: h.store }))
vi.mock('../sounds', () => ({ setAudioHold: h.setAudioHold }))
vi.mock('../analytics', () => ({ track: h.track }))
vi.mock('../pause', () => ({ pauseGame: h.pauseGame }))

const CONF = { client: 'ca-pub-1234567890123456', bannerSlot: '1234567890', test: true }
let pushes
const breakCall = () => pushes.find((o) => o?.type === 'next')
const root = () => document.getElementById('root')

async function boot(state = {}) {
  h.store.reset({ phase: 'dead', paused: false, runMode: 'normal', mpRole: null, director: { active: false }, entitlements: [], ...state })
  vi.resetModules()
  const mod = await import('../ads')
  mod.initAds(CONF)
  return mod
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  localStorage.setItem('cabin.ads.v1', JSON.stringify({ ms: 200000, lastBreakAt: 0 }))
  document.body.innerHTML = '<div id="root"></div>'
  pushes = []
  window.adsbygoogle = { push: (o) => pushes.push(o) }
  // jsdom never loads scripts: report the Google script as loaded as soon as it is added.
  vi.spyOn(document.head, 'appendChild').mockImplementation((el) => { queueMicrotask(() => el.onload?.()); return el })
  h.setAudioHold.mockClear(); h.track.mockClear()
  h.pauseGame.mockReset()
  h.pauseGame.mockImplementation(() => { h.store.setState({ paused: true }); return true })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('death video break', () => {
  it('Retry pressed before the ad starts: beforeAd pauses the world, and nothing stays locked after', async () => {
    await boot()
    await vi.advanceTimersByTimeAsync(3000)           // BREAK_DELAY: loads the script, pushes the break
    const b = breakCall()
    expect(b).toBeTruthy()
    expect(root().hasAttribute('inert')).toBe(true)   // death buttons locked while the break is pending
    h.store.setState({ phase: 'playing' })            // the player pressed Retry meanwhile
    b.beforeAd()
    expect(h.pauseGame).toHaveBeenCalledTimes(1)
    expect(h.store.getState().paused).toBe(true)
    expect(h.setAudioHold).toHaveBeenLastCalledWith(true, 'ad')
    expect(root().hasAttribute('inert')).toBe(true)
    b.afterAd()
    b.adBreakDone({ breakStatus: 'viewed' })
    expect(root().hasAttribute('inert')).toBe(false)
    expect(h.setAudioHold).toHaveBeenLastCalledWith(false, 'ad')
    expect(h.store.getState().paused).toBe(true)      // left paused: the player resumes
    expect(h.track).toHaveBeenCalledWith('ad_break', { name: 'death', result: 'viewed' })
    expect(JSON.parse(localStorage.getItem('cabin.ads.v1')).lastBreakAt).toBeGreaterThan(0)
  })

  it('beforeAd on the death screen does not pause the game', async () => {
    await boot()
    await vi.advanceTimersByTimeAsync(3000)
    const b = breakCall()
    b.beforeAd()
    expect(h.pauseGame).not.toHaveBeenCalled()
    b.adBreakDone({ breakStatus: 'viewed' })
    expect(root().hasAttribute('inert')).toBe(false)
  })

  it('a break that never calls back unlocks the death buttons after 3 s', async () => {
    await boot()
    await vi.advanceTimersByTimeAsync(3000)
    expect(breakCall()).toBeTruthy()
    expect(root().hasAttribute('inert')).toBe(true)
    await vi.advanceTimersByTimeAsync(2999)
    expect(root().hasAttribute('inert')).toBe(true)
    await vi.advanceTimersByTimeAsync(2)
    expect(root().hasAttribute('inert')).toBe(false)
    expect(h.setAudioHold).not.toHaveBeenCalled()     // audio was never touched: no ad started
  })

  it('an ad that starts but never ends is released after 90 s (audio hold included)', async () => {
    await boot()
    await vi.advanceTimersByTimeAsync(3000)
    breakCall().beforeAd()
    await vi.advanceTimersByTimeAsync(89000)
    expect(root().hasAttribute('inert')).toBe(true)
    expect(h.setAudioHold).toHaveBeenLastCalledWith(true, 'ad')
    await vi.advanceTimersByTimeAsync(1100)
    expect(root().hasAttribute('inert')).toBe(false)
    expect(h.setAudioHold).toHaveBeenLastCalledWith(false, 'ad')
  })

  it('no break within the 3-minute cap, none for a supporter, none during grace', async () => {
    localStorage.setItem('cabin.ads.v1', JSON.stringify({ ms: 200000, lastBreakAt: Date.now() - 60000 }))
    await boot()
    await vi.advanceTimersByTimeAsync(4000)
    expect(breakCall()).toBeUndefined()

    localStorage.setItem('cabin.ads.v1', JSON.stringify({ ms: 1000, lastBreakAt: 0 }))
    await boot()
    await vi.advanceTimersByTimeAsync(4000)
    expect(breakCall()).toBeUndefined()

    localStorage.setItem('cabin.ads.v1', JSON.stringify({ ms: 200000, lastBreakAt: 0 }))
    await boot({ entitlements: ['supporter_pack'] })
    await vi.advanceTimersByTimeAsync(4000)
    expect(breakCall()).toBeUndefined()
  })
})

describe('banner slots and supporters', () => {
  const startScreen = () => { document.body.innerHTML = '<div id="root"></div><div class="menu-screen"><button>Play</button></div>' }

  it('adds a sized slot with an ins to the start screen, and removes it when the player becomes a supporter', async () => {
    startScreen()
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 320 })
    await boot({ phase: 'start' })
    await vi.advanceTimersByTimeAsync(100)
    const slot = document.querySelector('[data-ad-where="start"]')
    expect(slot).toBeTruthy()
    expect(slot.style.width).toBe('320px')   // jsdom is 1024 wide
    expect(slot.querySelector('ins.adsbygoogle').getAttribute('data-ad-slot')).toBe('1234567890')
    h.store.setState({ entitlements: ['supporter_pack'] })
    expect(document.querySelector('[data-ad-where]')).toBeNull()
    expect(document.querySelector('ins.adsbygoogle')).toBeNull()
    await vi.advanceTimersByTimeAsync(5000)           // pending timers were cancelled: nothing was requested
    expect(pushes.filter((o) => o && !o.preloadAdBreaks)).toHaveLength(0)
    delete HTMLElement.prototype.offsetWidth
  })

  it('stops the grace ticker for a supporter and leaves play time unsaved', async () => {
    localStorage.setItem('cabin.ads.v1', JSON.stringify({ ms: 1000, lastBreakAt: 0 }))
    await boot({ phase: 'playing' })
    await vi.advanceTimersByTimeAsync(3000)
    h.store.setState({ entitlements: ['supporter_pack'] })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('counts only unpaused in-wave time toward the grace', async () => {
    localStorage.setItem('cabin.ads.v1', JSON.stringify({ ms: 178000, lastBreakAt: 0 }))
    await boot({ phase: 'playing', paused: true })
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.track).not.toHaveBeenCalledWith('ad_grace_done')
    h.store.setState({ paused: false })
    await vi.advanceTimersByTimeAsync(3000)
    expect(h.track).toHaveBeenCalledWith('ad_grace_done')
    expect(JSON.parse(localStorage.getItem('cabin.ads.v1')).ms).toBeGreaterThanOrEqual(180000)
  })

  it('does nothing without a valid client id', async () => {
    h.store.reset({ phase: 'start', paused: false, entitlements: [] })
    vi.resetModules()
    const mod = await import('../ads')
    mod.initAds({ client: 'nope', test: true })
    expect(h.store.subs.size).toBe(0)
  })
})
