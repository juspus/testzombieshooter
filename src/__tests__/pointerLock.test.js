import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  decideUnlock, LOCK_PHASES, markExpectedRelease, consumeExpectedRelease, releaseLock, lockPointer,
  EXPECTED_WINDOW_MS, usePointerLockUi, setLockLost, _resetPointerLock,
} from '../pointerLock'

const solo = { phase: 'playing' }

describe('decideUnlock', () => {
  it('pauses an unexpected unlock in solo play and intermission', () => {
    expect(decideUnlock(solo)).toBe('pause')
    expect(decideUnlock({ phase: 'intermission' })).toBe('pause')
  })
  it('co-op guest and live versus get the banner (the world cannot be frozen)', () => {
    expect(decideUnlock({ ...solo, guest: true })).toBe('banner')
    expect(decideUnlock({ ...solo, versusLive: true })).toBe('banner')
  })
  it('wave_clear gets the banner (not pausable)', () => {
    expect(decideUnlock({ phase: 'wave_clear' })).toBe('banner')
  })
  it('does nothing for our own releases, hidden tab, touch, open menus, shop, pause or a frozen Director', () => {
    for (const k of ['expected', 'hidden', 'touch', 'menuOpen', 'shopOpen', 'paused', 'directorFrozen']) {
      expect(decideUnlock({ ...solo, [k]: true }), k).toBe('none')
    }
  })
  it('does nothing outside the lock phases', () => {
    for (const phase of ['start', 'dead']) expect(decideUnlock({ phase })).toBe('none')
    expect([...LOCK_PHASES].sort()).toEqual(['intermission', 'playing', 'wave_clear'])
  })
})

describe('expected releases', () => {
  beforeEach(() => _resetPointerLock())
  afterEach(() => { delete document.pointerLockElement; delete document.exitPointerLock })

  it('a marked release is expected once, within the window', () => {
    markExpectedRelease(1000)
    expect(consumeExpectedRelease(1000 + EXPECTED_WINDOW_MS - 1)).toBe(true)
    expect(consumeExpectedRelease(1000 + 1)).toBe(false)   // consumed
  })
  it('a mark that was never followed by a change expires', () => {
    markExpectedRelease(1000)
    expect(consumeExpectedRelease(1000 + EXPECTED_WINDOW_MS + 1)).toBe(false)
  })
  it('an unmarked unlock (Esc) is not expected', () => {
    expect(consumeExpectedRelease(5000)).toBe(false)
  })
  it('releaseLock marks only when a lock is held, and calls exitPointerLock', () => {
    document.exitPointerLock = vi.fn()
    releaseLock()
    expect(document.exitPointerLock).not.toHaveBeenCalled()
    expect(consumeExpectedRelease()).toBe(false)
    Object.defineProperty(document, 'pointerLockElement', { value: document.body, configurable: true })
    releaseLock()
    expect(document.exitPointerLock).toHaveBeenCalledTimes(1)
    expect(consumeExpectedRelease()).toBe(true)
  })
})

describe('lockPointer', () => {
  beforeEach(() => { _resetPointerLock(); vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers(); delete document.pointerLockElement })
  const el = (impl) => ({ requestPointerLock: vi.fn(impl) })
  const err = (name) => Object.assign(new Error(name), { name })

  it('asks for raw input first', async () => {
    const e = el(() => Promise.resolve())
    expect(await lockPointer({ el: e })).toBe(true)
    expect(e.requestPointerLock).toHaveBeenCalledTimes(1)
    expect(e.requestPointerLock).toHaveBeenCalledWith({ unadjustedMovement: true })
  })
  it('falls back to a plain lock on NotSupportedError, and remembers it', async () => {
    const e = el((opts) => (opts ? Promise.reject(err('NotSupportedError')) : Promise.resolve()))
    expect(await lockPointer({ el: e })).toBe(true)
    expect(e.requestPointerLock.mock.calls).toEqual([[{ unadjustedMovement: true }], []])
    e.requestPointerLock.mockClear()
    await lockPointer({ el: e })
    expect(e.requestPointerLock.mock.calls).toEqual([[]])
  })
  it('falls back when the raw call throws synchronously', async () => {
    const e = el((opts) => { if (opts) throw new TypeError('bad options'); return undefined })
    expect(await lockPointer({ el: e })).toBe(true)
    expect(e.requestPointerLock).toHaveBeenCalledTimes(2)
  })
  it('a refusal resolves false (never rejects) and does not try the plain lock', async () => {
    const e = el(() => Promise.reject(err('SecurityError')))
    expect(await lockPointer({ el: e })).toBe(false)
    expect(e.requestPointerLock).toHaveBeenCalledTimes(1)
  })
  it('retries once after retryMs while shouldRetry holds', async () => {
    let n = 0
    const e = el(() => (++n === 1 ? Promise.reject(err('SecurityError')) : Promise.resolve()))
    const should = vi.fn(() => true)
    expect(await lockPointer({ el: e, retryMs: 1100, shouldRetry: should })).toBe(false)
    await vi.advanceTimersByTimeAsync(1100)
    expect(e.requestPointerLock).toHaveBeenCalledTimes(2)
    expect(should).toHaveBeenCalledTimes(1)
  })
  it('does not retry once shouldRetry says no', async () => {
    const e = el(() => Promise.reject(err('SecurityError')))
    await lockPointer({ el: e, retryMs: 1100, shouldRetry: () => false })
    await vi.advanceTimersByTimeAsync(2000)
    expect(e.requestPointerLock).toHaveBeenCalledTimes(1)
  })
  it('is a no-op without an element, and when already locked', async () => {
    expect(await lockPointer({ el: null })).toBe(false)
    const e = el(() => Promise.resolve())
    Object.defineProperty(document, 'pointerLockElement', { value: e, configurable: true })
    expect(await lockPointer({ el: e })).toBe(true)
    expect(e.requestPointerLock).not.toHaveBeenCalled()
  })
})

describe('banner flag', () => {
  it('setLockLost toggles the store flag', () => {
    _resetPointerLock()
    setLockLost(true)
    expect(usePointerLockUi.getState().lost).toBe(true)
    setLockLost(false)
    expect(usePointerLockUi.getState().lost).toBe(false)
  })
})
