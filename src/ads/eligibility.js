// Ads rules, pure (no DOM, no store): who may see an ad, when, and how play time is counted.
// The runtime in ./index.js feeds this the live state; __tests__/ads.test.js pins every rule.
// Rules (docs/MONETIZATION.md, "Ads"): kill switch, 3 minutes of real play before any ad, Supporter
// Pack owners never see one, never in versus / duel / director / co-op runs, and a video break at most
// once every 3 minutes. Ads only ever show on the start and death screens, never during a wave.

export const GRACE_MS = 3 * 60 * 1000       // total in-wave play time (all sessions) before the first ad
export const BREAK_CAP_MS = 3 * 60 * 1000   // our own cap between video breaks, on top of Google's pacing
const CLIENT_RE = /^ca-pub-\d{10,20}$/
const MAX_TICK_MS = 2000                    // one accrual step counts at most this (a throttled timer is not play time)

// ?ads=test turns on Google's test ads (and lets a dev / headless browser see the slots); ?noads turns ads off.
export function readAdFlags(search = '') {
  let q
  try { q = new URLSearchParams(search) } catch { return { test: false, noAds: false } }
  return { test: q.get('ads') === 'test', noAds: q.has('noads') }
}

// The checks that cannot change during a page visit. Returns the reason ads are off, or '' when they may run.
export function staticReason({ client, dev, test, noAds, webdriver }) {
  if (!CLIENT_RE.test(client ?? '')) return 'no_client'   // kill switch: VITE_ADSENSE_CLIENT unset or malformed
  if (noAds) return 'noads'
  if (webdriver && !test) return 'webdriver'   // smoke / perf scripts stay untouched
  if (dev && !test) return 'dev'
  return ''
}

// The full decision for one screen. `i` carries the live state (see index.js `inputs()`).
// Returns { banner, video, reason }; reason is '' when both are allowed.
export function adsEligibility(i) {
  const off = (reason) => ({ banner: false, video: false, reason })
  const why = staticReason(i)
  if (why) return off(why)
  if (i.supporter) return off('supporter')
  if (i.runMode === 'versus' || i.runMode === 'duel') return off('versus')
  if (i.director) return off('director')
  if (i.mpRole) return off('coop')
  if (!(i.playMs >= GRACE_MS)) return off('grace')
  const capped = i.lastBreakAt > 0 && i.now - i.lastBreakAt < BREAK_CAP_MS
  return { banner: true, video: !capped, reason: capped ? 'cap' : '' }
}

// Adds real in-wave time: only while a wave is live, the game is not paused and the tab is visible.
export function accruePlayTime(ms, dtMs, { playing, paused, hidden }) {
  if (!playing || paused || hidden) return ms
  if (!(dtMs > 0)) return ms
  return ms + Math.min(dtMs, MAX_TICK_MS)
}

// A fixed banner size (AdSense sizes) for a screen, or null when the screen has no room for one.
// 'death' sits in the screen's own flow (it scrolls); 'start' is pinned at the bottom, clear of the menu.
export function bannerSize(w, h, where) {
  if (where === 'death') {
    if (h < 480) return [320, 50]
    return w >= 768 ? [728, 90] : [320, 100]
  }
  if (h < 560) return null                  // short landscape phones: the menu fills the screen
  if (w <= 640) return h >= 800 && w >= 340 ? [320, 100] : null
  return w >= 1180 ? [728, 90] : [320, 100]
}

// What we keep in localStorage: play time and when the last video break ran. `done` is derived from the play
// time (a stored flag is ignored), so editing storage cannot skip the grace except by editing the time.
export function parseAdState(raw) {
  let o
  try { o = JSON.parse(raw) } catch { o = null }
  const num = (v) => (Number.isFinite(v) && v > 0 ? v : 0)
  const ms = num(o?.ms)
  return { ms, done: ms >= GRACE_MS, lastBreakAt: num(o?.lastBreakAt) }
}
