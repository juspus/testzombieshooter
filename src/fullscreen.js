// Android / Chrome: go fullscreen on the tap that starts a run.
// Best effort: a no-op on iPhone (no Fullscreen API on documentElement), on desktop (never forced there)
// and wherever the browser refuses. The orientation is not locked: phones play upright or sideways.
// Must run inside a user gesture.
import { isIos } from './installHint'
import { getIsTouchScreen } from './menuTouch'

export function enterRunFullscreen() {
  try {
    if (typeof document === 'undefined' || typeof navigator === 'undefined') return
    if (!getIsTouchScreen()) return
    if (isIos({ ua: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints })) return
    const el = document.documentElement
    let p
    try {
      if (!document.fullscreenElement && el.requestFullscreen) p = el.requestFullscreen()
    } catch { /* ignore */ }
    p?.catch?.(() => {})
  } catch { /* never block starting a run */ }
}
