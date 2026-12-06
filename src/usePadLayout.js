import { useEffect, useMemo, useState } from 'react'
import { useGameStore } from './store'
import { useSettings } from './settings'
import useMenuEnv from './menuTouch'
import { padActive } from './mobileLayout'

// The upright-phone control pad (padGeometry.js): { ...padLayout } while it shows, null otherwise.
// Game sizes the 3D view from it, MobileControls and PadPanel draw into it. Every caller derives the
// same numbers from the same inputs (viewport, safe-area insets, button size, handedness).
//
// The padChunk module (geometry + the pad panel) is a lazy chunk (about 1.5 kB gzip that desktop never needs): any touch screen starts
// fetching it, in landscape and in the menus too, so it is there long before a run goes upright. Until it
// has loaded the pad is simply off (the full-screen layout), never half drawn.
let geom = null
let geomLoad = null
// The pad panel component, once the chunk is in (non-null whenever usePadLayout returns a pad).
export const padPanel = () => geom?.PadPanel
const loadGeom = () => (geomLoad ??= import('./padChunk').then((m) => { geom = m }).catch(() => { geomLoad = null }))

// Safe-area insets in px (CSS env() is not readable from JS, so a hidden probe carries them as padding).
let probe = null
export function readInsets() {
  if (typeof document === 'undefined' || !document.body) return { l: 0, r: 0, t: 0, b: 0 }
  if (!probe) {
    probe = document.createElement('div')
    probe.setAttribute('aria-hidden', 'true')
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
      'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
    document.body.appendChild(probe)
  }
  const cs = getComputedStyle(probe)
  const px = (v) => Math.max(0, Math.round(parseFloat(v) || 0))
  return { t: px(cs.paddingTop), r: px(cs.paddingRight), b: px(cs.paddingBottom), l: px(cs.paddingLeft) }
}

function readViewport() {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null
  const w = Math.round(vv?.width ?? window.innerWidth)
  const h = Math.round(vv?.height ?? window.innerHeight)
  const insets = readInsets()
  return { w, h, l: insets.l, r: insets.r, t: insets.t, b: insets.b }
}

const sameVp = (a, b) => a.w === b.w && a.h === b.h && a.l === b.l && a.r === b.r && a.t === b.t && a.b === b.b

export default function usePadLayout() {
  const { touch, portrait } = useMenuEnv()
  const phase = useGameStore((s) => s.phase)
  const shopOpen = useGameStore((s) => s.shopOpen)
  const frozen = useGameStore((s) => !!(s.director?.active && s.director.role !== 'defender'))
  const mail = useGameStore((s) => s.runMode === 'versus' && s.versus.mode === 'mail')   // reserves MAIL's slot, fixed for the run
  const buttonSize = useSettings((s) => s.buttonSize)
  const leftHanded = useSettings((s) => s.leftHanded)
  const [vp, setVp] = useState(readViewport)
  const [, setLoaded] = useState(!!geom)
  const on = !!geom && padActive({ touch, portrait, phase, shopOpen, frozen })

  useEffect(() => {
    if (touch && !geom) loadGeom().then(() => { if (geom) setLoaded(true) })
  }, [touch])

  useEffect(() => {
    const update = () => setVp((cur) => { const next = readViewport(); return sameVp(cur, next) ? cur : next })
    const vv = window.visualViewport
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    vv?.addEventListener('resize', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
      vv?.removeEventListener('resize', update)
    }
  }, [])

  const k = buttonSize === 'large' ? 1.2 : 1
  return useMemo(
    () => (on ? geom.padLayout({ w: vp.w, h: vp.h, k, leftHanded, mail, insets: { l: vp.l, r: vp.r, t: vp.t, b: vp.b } }) : null),
    [on, vp, k, leftHanded, mail],
  )
}
