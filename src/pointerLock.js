// Desktop pointer lock: ONE place that takes and releases it.
//
// Taking: `lockPointer()` asks for raw (unadjusted) mouse input and falls back to a plain lock where the
// browser does not offer it; it never rejects (Chrome refuses a request for ~1 s after the player left the
// lock with Esc, and that is not an error for us), and can retry once.
//
// Releasing: every release WE make goes through `releaseLock()`, which notes it. The `pointerlockchange`
// handler (player/usePlayerInput.js) then tells "we let go" from "the player pressed Esc / the browser took
// it" and asks `decideUnlock()` what to do about the second kind: pause (solo / host), or show the
// "Click to resume" banner (co-op guest, live versus, wave_clear: the world cannot be frozen there).
//
// Touch devices never take a lock; every function here is a no-op for them.
import { create } from 'zustand'

// Phases where the cursor stays captured. (The shop is the one thing that frees it, via `releaseLock`.)
export const LOCK_PHASES = new Set(['playing', 'intermission', 'wave_clear'])

// A release we made is followed by one `pointerlockchange`, within a frame or two. Anything later than this
// window is not ours.
export const EXPECTED_WINDOW_MS = 500

// The banner flag. `lost` is set when the lock is gone and the player has to click to get it back, and is
// cleared the moment the lock is regained or the run leaves the lock phases.
export const usePointerLockUi = create(() => ({ lost: false }))
export const setLockLost = (lost) => {
  if (usePointerLockUi.getState().lost !== lost) usePointerLockUi.setState({ lost })
}

let _target = null          // the canvas (gl.domElement), registered by usePlayerInput
let _expectUntil = 0        // performance.now() until which a lost lock counts as ours
let _rawOk = true           // false once the browser said NotSupportedError for unadjustedMovement
let _retryTimer = null

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

export function registerLockTarget(el) {
  _target = el
  return () => { if (_target === el) _target = null }
}

// Primary input is touch (phone / tablet). A desktop with a touchscreen still has a mouse and a lock.
export function isTouchPrimary() {
  try { return !!window.matchMedia?.('(hover: none) and (pointer: coarse)').matches } catch { return false }
}

// ── Expected releases ──────────────────────────────────────────────────────────
export function markExpectedRelease(t = now()) { _expectUntil = t + EXPECTED_WINDOW_MS }

// Called once per lost lock: true when we caused it. Consumes the mark.
export function consumeExpectedRelease(t = now()) {
  const expected = t <= _expectUntil
  _expectUntil = 0
  return expected
}

// Release the lock on purpose (shop, pause, leaving the run, Director / Versus overlays).
export function releaseLock() {
  if (typeof document === 'undefined' || !document.pointerLockElement) return
  markExpectedRelease()
  try { document.exitPointerLock?.() } catch { /* ignore */ }
}

// ── What to do about a lock we did not release ─────────────────────────────────
// -> 'none' | 'pause' | 'banner'
export function decideUnlock({
  expected = false, hidden = false, touch = false, phase, menuOpen = false, shopOpen = false,
  paused = false, directorFrozen = false, guest = false, versusLive = false,
}) {
  if (expected || hidden || touch) return 'none'
  if (!LOCK_PHASES.has(phase)) return 'none'
  if (menuOpen || shopOpen || paused || directorFrozen) return 'none'
  // The world cannot be frozen here (a guest never pauses the host; versus keeps running; wave_clear
  // is not pausable): tell the player to click instead.
  if (guest || versusLive || phase === 'wave_clear') return 'banner'
  return 'pause'
}

// ── Taking the lock ────────────────────────────────────────────────────────────
// One attempt: raw input first, plain lock when raw is not supported (or the call threw).
async function attempt(el) {
  if (_rawOk) {
    try {
      const p = el.requestPointerLock({ unadjustedMovement: true })
      if (p && typeof p.then === 'function') await p
      return true
    } catch (e) {
      // Any other refusal (no gesture, left the lock <1 s ago) would fail the plain request too.
      if (e && e.name !== 'NotSupportedError' && e.name !== 'TypeError') return false
      if (e && e.name === 'NotSupportedError') _rawOk = false
    }
  }
  try {
    const p = el.requestPointerLock()
    if (p && typeof p.then === 'function') await p
    return true
  } catch { return false }
}

// Resolves true when the browser accepted the request, false when it refused (it never rejects).
// `retryMs` + `shouldRetry`: one more try after that long when the first was refused, and only while
// `shouldRetry()` is still true (the player has not paused / left in between).
export async function lockPointer({ el = _target, retryMs = 0, shouldRetry } = {}) {
  if (!el || typeof el.requestPointerLock !== 'function' || isTouchPrimary()) return false
  if (typeof document !== 'undefined' && document.pointerLockElement === el) return true
  clearTimeout(_retryTimer)
  _retryTimer = null
  let ok = false
  try { ok = await attempt(el) } catch { ok = false }
  if (!ok && retryMs > 0) {
    _retryTimer = setTimeout(() => {
      _retryTimer = null
      if (shouldRetry && !shouldRetry()) return
      if (document.pointerLockElement) return
      lockPointer({ el })
    }, retryMs)
  }
  return ok
}

// A gesture-driven resume (RESUME button, P key): lock again, retry once past Chrome's ~1 s cooldown.
export const RESUME_RETRY_MS = 1100

export function cancelLockRetry() { clearTimeout(_retryTimer); _retryTimer = null }

// Test hook.
export function _resetPointerLock() {
  _target = null; _expectUntil = 0; _rawOk = true; cancelLockRetry()
  usePointerLockUi.setState({ lost: false })
}
