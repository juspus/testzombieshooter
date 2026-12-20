// Google ads, as a lazy chunk (loaded by src/main.jsx only when VITE_ADSENSE_CLIENT is set; it starts itself).
// Plain DOM, no three.js, no new net messages. Two things:
//   * a display banner in a slot this module adds to the start and death screens (AdSense <ins>), and
//   * one full-screen video break on the death screen (Google H5 Games Ads: adBreak type 'next').
// Rules and eligibility live in ./eligibility.js (pure, tested). Never throws: a blocked or failed
// ad script leaves the game exactly as it was.
import { useGameStore } from '../store'
import { setAudioHold } from '../sounds'
import { pauseGame } from '../pause'
import { track } from '../analytics'
import { SUPPORTER_SKU } from '../cosmetics'
import { adsEligibility, staticReason, accruePlayTime, bannerSize, parseAdState, readAdFlags, GRACE_MS } from './eligibility'

const STORE_KEY = 'cabin.ads.v1'
const ATTACH_DELAY_MS = 1500     // lets a signed-in supporter's entitlements arrive before a banner is requested
const BREAK_DELAY_MS = 3000      // death screen: show the result first
const PENDING_LOCK_MS = 3000     // death buttons stay inert at most this long while a break is requested but not showing
const FAILSAFE_MS = 90000        // an ad that never reports back must not leave the screen locked

// Build-time settings; initAds(override) replaces them in tests.
let conf = {
  client: import.meta.env.VITE_ADSENSE_CLIENT,
  bannerSlot: import.meta.env.VITE_ADSENSE_BANNER_SLOT,
  test: readAdFlags(typeof location === 'undefined' ? '' : location.search).test,
}
const noAds = readAdFlags(typeof location === 'undefined' ? '' : location.search).noAds
let st = { ms: 0, done: false, lastBreakAt: 0 }
let started = false
let disabled = false
let scriptP = null
let inFlight = false
let timers = []
let teardowns = []

const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id }

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ ms: st.ms, lastBreakAt: st.lastBreakAt })) } catch { /* storage blocked */ }
}

const isSupporter = (s) => Array.isArray(s.entitlements) && s.entitlements.includes(SUPPORTER_SKU)

function inputs() {
  const s = useGameStore.getState()
  return {
    client: conf.client,
    dev: !import.meta.env.PROD,
    test: conf.test,
    noAds,
    webdriver: typeof navigator !== 'undefined' && !!navigator.webdriver,
    supporter: isSupporter(s),
    playMs: st.ms,
    runMode: s.runMode,
    mpRole: s.mpRole,
    director: !!s.director?.active,
    now: Date.now(),
    lastBreakAt: st.lastBreakAt,
  }
}

// adBreak = adConfig = (o) => adsbygoogle.push(o), as in Google's H5 Games Ads docs.
const adPush = (o) => (window.adsbygoogle = window.adsbygoogle || []).push(o)
const adConfig = adPush
const adBreak = adPush

// ── Google script (loaded once, only when an ad is about to be requested) ───────────────────────
function loadScript() {
  if (scriptP) return scriptP
  scriptP = new Promise((resolve) => {
    try {
      adConfig({ preloadAdBreaks: 'on', sound: 'on' })
      const s = document.createElement('script')
      s.async = true
      s.crossOrigin = 'anonymous'
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(conf.client)}`
      s.setAttribute('data-ad-client', conf.client)
      if (conf.test) s.setAttribute('data-adbreak-test', 'on')
      s.onload = () => resolve(true)
      s.onerror = () => resolve(false)   // ad blocker or offline: stay silent
      document.head.appendChild(s)
    } catch { resolve(false) }
  })
  return scriptP
}

// ── Banner ──────────────────────────────────────────────────────────────────────────────────────
// Our slot div (data-ad-where) is added to the screen's own markup; its ins is AdSense's.
const slotOf = (where) => document.querySelector(`[data-ad-where="${where}"]`)

function parentOf(where) {
  if (where === 'start') return document.querySelector('.menu-screen')
  return document.querySelector('.death-actions')?.parentElement?.parentElement   // the death column, under the buttons
}

// The start-screen banner never covers a menu button or the install tip: if the layout leaves it no clear room, skip it.
function touchesMenu(slot) {
  if (slot.dataset.adWhere !== 'start') return false
  const a = slot.getBoundingClientRect()
  const m = 8
  return [...document.querySelectorAll('.menu-screen button, .menu-install > *')].some((el) => {
    const b = el.getBoundingClientRect()
    return b.width > 0 && !(b.right + m <= a.left || b.left - m >= a.right || b.bottom + m <= a.top || b.top - m >= a.bottom)
  })
}

// Adds the slot and reserves its fixed size straight away, so nothing jumps when the ad arrives.
function reserve(where) {
  if (disabled || slotOf(where)) return
  if (!adsEligibility(inputs()).banner || !conf.bannerSlot) return
  const size = bannerSize(innerWidth, innerHeight, where)
  const parent = size && parentOf(where)
  if (!parent) return
  const slot = document.createElement('div')
  slot.dataset.adWhere = where
  slot.dataset.adOn = '1'
  slot.style.width = `${size[0]}px`
  slot.style.height = `${size[1]}px`
  const ins = document.createElement('ins')
  ins.className = 'adsbygoogle'
  ins.style.cssText = `display:inline-block;width:${size[0]}px;height:${size[1]}px`
  ins.setAttribute('data-ad-client', conf.client)
  ins.setAttribute('data-ad-slot', conf.bannerSlot)
  if (conf.test) ins.setAttribute('data-adtest', 'on')
  slot.appendChild(ins)
  parent.appendChild(slot)
}

// Asks Google to fill the reserved slot, once the slot is actually visible.
function request(where) {
  const slot = slotOf(where)
  if (!slot) return
  if (disabled || !adsEligibility(inputs()).banner) { slot.remove(); return }   // e.g. a supporter signed in meanwhile
  const ins = slot.querySelector('ins')
  const collapse = () => { delete slot.dataset.adOn; slot.style.width = slot.style.height = '' }
  let pushed = false
  let ro = null
  const push = () => {
    if (pushed || !slot.isConnected || !slot.offsetWidth) return   // a hidden slot (a menu panel is open) has no size to fill
    if (touchesMenu(slot)) { collapse(); return }
    pushed = true
    ro?.disconnect()
    try { adPush({}) } catch { collapse(); return }
    track('ad_banner_view', { where })
  }
  loadScript().then((ok) => {
    if (!ok) { collapse(); return }
    try {
      new MutationObserver(() => { if (ins.getAttribute('data-ad-status') === 'unfilled') collapse() })
        .observe(ins, { attributes: true, attributeFilter: ['data-ad-status'] })
      if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(push); ro.observe(slot) }
    } catch { /* optional */ }
    push()
  })
}

// ── Video break on the death screen ─────────────────────────────────────────────────────────────
// Two reasons to lock the screen: `pending` (a break was requested and may start any moment; capped at
// PENDING_LOCK_MS so a slow ad never blocks the buttons for long) and `showing` (the ad is on screen).
// While locked, #root is inert: no click or key reaches the death buttons.
const locks = { pending: false, showing: false }
let failsafe = null
let pendingTimer = null

function applyLocks() {
  try {
    const root = document.getElementById('root')
    if (locks.pending || locks.showing) { document.activeElement?.blur?.(); root?.setAttribute('inert', '') } else root?.removeAttribute('inert')
  } catch { /* ignore */ }
}
function setPending(on) {
  clearTimeout(pendingTimer)
  locks.pending = on
  if (on) pendingTimer = setTimeout(() => setPending(false), PENDING_LOCK_MS)
  applyLocks()
}
function setShowing(on) {
  clearTimeout(failsafe)
  locks.showing = on
  failsafe = on ? setTimeout(() => setShowing(false), FAILSAFE_MS) : null
  try { setAudioHold(on, 'ad') } catch { /* audio unavailable */ }   // the one AudioContext; resumes only if nobody else holds it
  applyLocks()
}

function deathBreak() {
  if (inFlight || disabled || useGameStore.getState().phase !== 'dead' || !adsEligibility(inputs()).video) return
  inFlight = true
  later(() => { inFlight = false }, FAILSAFE_MS + 5000)
  loadScript().then((ok) => {
    if (!ok || disabled || useGameStore.getState().phase !== 'dead') { inFlight = false; return }
    let shown = false
    setPending(true)
    try {
      adBreak({
        type: 'next',
        name: 'death',
        beforeAd: () => {
          shown = true
          setPending(false)
          setShowing(true)
          // Retry was pressed while Google was getting the ad ready: the new wave must not run under it. Freeze
          // the world through the pause API; it stays paused afterwards (the player resumes), never auto-unpaused.
          if (useGameStore.getState().phase !== 'dead') pauseGame()
        },
        afterAd: () => setShowing(false),
        adBreakDone: (info) => {
          inFlight = false
          setPending(false)
          if (shown) { setShowing(false); st.lastBreakAt = Date.now(); save() }
          track('ad_break', { name: 'death', result: String(info?.breakStatus ?? 'unknown').slice(0, 24) })
        },
      })
    } catch { inFlight = false; setPending(false) }
  })
}

// ── Screens ─────────────────────────────────────────────────────────────────────────────────────
function onPhase(phase) {
  timers.forEach(clearTimeout)
  timers = []
  if (disabled || (phase !== 'start' && phase !== 'dead')) return
  const where = phase === 'dead' ? 'death' : 'start'
  const same = (fn) => () => { if (useGameStore.getState().phase === phase) fn() }
  // The screen renders just after the store changes: add the slot on the next ticks, then request the ad.
  later(same(() => reserve(where)), 80)
  later(same(() => reserve(where)), 400)
  later(same(() => request(where)), ATTACH_DELAY_MS)
  if (phase === 'dead') later(deathBreak, BREAK_DELAY_MS)
}

// Counts real in-wave time (not paused, tab visible) toward the grace; stops once it is done. Returns a stop function.
function startGraceTicker() {
  if (st.done) return () => {}
  let last = performance.now()
  const flush = () => { if (!st.done) save() }
  const onVis = () => { if (document.hidden) flush() }
  const stop = () => {
    clearInterval(id)
    removeEventListener('pagehide', flush)
    document.removeEventListener('visibilitychange', onVis)
  }
  const id = setInterval(() => {
    const now = performance.now()
    const s = useGameStore.getState()
    st.ms = accruePlayTime(st.ms, now - last, { playing: s.phase === 'playing', paused: s.paused, hidden: document.hidden })
    last = now
    if (st.ms >= GRACE_MS) {
      st.done = true
      save()
      stop()
      track('ad_grace_done')
    }
  }, 1000)
  addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', onVis)
  return stop
}

// Everything off for good: a supporter signed in. Removes the banners, stops the ticker and pending timers.
function disable() {
  disabled = true
  teardown()
  document.querySelectorAll('[data-ad-where]').forEach((el) => el.remove())
}

function teardown() {
  timers.forEach(clearTimeout)
  timers = []
  teardowns.forEach((f) => f())
  teardowns = []
}

export function initAds(override) {
  if (started) return
  if (override) conf = { ...conf, ...override }
  try {
    if (staticReason(inputs())) return    // kill switch, ?noads, webdriver, dev: do nothing at all
    started = true
    st = parseAdState(localStorage.getItem(STORE_KEY))
    const s0 = useGameStore.getState()
    if (isSupporter(s0)) { disabled = true }
    else teardowns.push(startGraceTicker())
    let prev = s0.phase
    teardowns.push(useGameStore.subscribe((s, p) => {
      if (!disabled && isSupporter(s) && !isSupporter(p ?? {})) disable()
      if (s.phase !== prev) { prev = s.phase; onPhase(prev) }
    }))
    onPhase(prev)
    import.meta.hot?.dispose(() => { teardown(); started = false })
  } catch { /* ads are optional */ }
}

initAds()
