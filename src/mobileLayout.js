// Touch layout numbers (pure, no React). MobileControls renders from this, Game sizes the 3D view from
// it, HUD / toasts read the row offsets, and __tests__/mobileLayout.test.js checks the geometry.
//
// Two layouts:
//   * Landscape (and every phone-less layout): the buttons float over the full-screen 3D view. These are
//     the original numbers and must not move.
//   * Upright phone during a run: a handheld split. The 3D view takes the top of the screen and a solid
//     control PAD the bottom ~38%: a status strip (health, ammo) on top, the floating stick on the left
//     half, the buttons in two columns at the bottom right. `padLayout` (padGeometry.js, a lazy chunk: only
//     touch phones need it) returns every rectangle in screen px.
//
// Button geometry is in CSS px relative to the FIRE centre (dx right, dy up), scaled by `k` for the
// large-buttons setting and mirrored for left-handed play.

export const HIT_PAD = 8                       // invisible ring around every button's drawn circle
export const FIRE_R = 32
export const USE_R = 26
export const SMALL_R = 24
export const BTN_R = { fire: FIRE_R, use: USE_R, reload: SMALL_R, swap: SMALL_R, gren: SMALL_R, cycle: SMALL_R, mail: SMALL_R }
export const MIN_GAP = 8                       // clear space kept between buttons and from the stick zone

const LANDSCAPE = {
  anchorRight: 84,                             // FIRE centre to the screen edge (room for CYCLE + margin)
  anchorBottom: 70,
  offs: {
    reload: [-87, -30],
    swap: [-72, 57],
    gren: [-11, 91],
    cycle: [47, 79],
    use: [-112, 116],
    mail: [-150, 10],      // Zombie Mail (versus only): left of RELOAD, clear of every other button
  },
}

export const clusterLayout = () => LANDSCAPE
export const STICK_TOP = 110                   // landscape: keep clear of the pause button and the HUD top
export const stickZoneEdge = (w, inset = 0) => w * 0.4 + inset

// Landscape absolute geometry in screen px (y down). insets = { l, r, t, b } safe-area insets.
export function layoutRects({ w, h, k = 1, leftHanded = false, insets }) {
  const { l = 0, r = 0, t = 0, b = 0 } = insets ?? {}
  const lay = LANDSCAPE
  const ax = leftHanded ? l + lay.anchorRight * k : w - r - lay.anchorRight * k
  const ay = h - b - lay.anchorBottom * k
  const buttons = { fire: { cx: ax, cy: ay, r: FIRE_R * k } }
  for (const [id, [dx, dy]] of Object.entries(lay.offs)) {
    buttons[id] = { cx: ax + (leftHanded ? -dx : dx) * k, cy: ay - dy * k, r: BTN_R[id] * k }
  }
  const edge = stickZoneEdge(w, leftHanded ? r : l)
  const stick = leftHanded ? { x0: w - edge, x1: w, y0: STICK_TOP, y1: h } : { x0: 0, x1: edge, y0: STICK_TOP, y1: h }
  return { buttons, stick, anchor: { x: ax, y: ay }, screen: { x0: l, x1: w - r, y0: t, y1: h - b } }
}

// ── Upright phone: the control pad ────────────────────────────────────────────────────────────────

// When the pad shows: a touch screen held upright while a run is live (the shop counts: it opens over the
// run), unless the Director froze this world under its own screens.
export const RUN_PHASES = ['playing', 'intermission', 'wave_clear']
export const padActive = ({ touch, portrait, phase, shopOpen, frozen }) =>
  !!touch && !!portrait && !frozen && (RUN_PHASES.includes(phase) || !!shopOpen)

// HUD rows in the 3D view, from the top (added to max(10, safe top)). Row 1 (0..44) holds the pause button
// and, centred beside it, the wave / kills / money bar (health and ammo live on the pad). Row 2 (50): the
// modifier badge, or the rival strip in versus, which pushes the badge to row 3 (86). PARTNER AWAY,
// toasts and Zombie Mail lines sit below.
const rowTop = (px) => `calc(max(10px, env(safe-area-inset-top)) + ${px}px)`
export const PORTRAIT_ROW1 = 44                // pause button height
export const PORTRAIT_RIVAL_TOP = rowTop(50)
export const portraitBadgeTop = (versus) => rowTop(versus ? 86 : 50)
export const PORTRAIT_AWAY_TOP = rowTop(82)    // co-op PARTNER AWAY: under the badge row, above the toasts
export const PORTRAIT_TOAST_TOP = rowTop(118)
export const PORTRAIT_MAIL_WARN_TOP = rowTop(118)
export const PORTRAIT_MAIL_TOAST_TOP = rowTop(154)
export const PORTRAIT_MAIL_HINT_TOP = rowTop(184)
