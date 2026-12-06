// Touch layout numbers (pure, no React): the button cluster, the stick zone and the HUD spots that
// depend on them. MobileControls renders from this, HUD reads the cluster height from it, and
// __tests__/mobileLayout.test.js checks the geometry for phone sizes. Landscape numbers are the
// original ones and must not move; portrait (height > width) has its own taller, narrower cluster.
//
// Cluster geometry is in CSS px relative to the FIRE centre (dx right, dy up), scaled by `k` for the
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

// Upright phone: two columns on the right edge, stacked upward. Column A (dx 0): FIRE, KNIFE, CYCLE.
// Column B (dx -72): RELOAD, USE, GREN, MAIL. The whole cluster is 98 px (k = 1) wide to the left of
// the FIRE centre, so at 360 px wide the stick zone (150 px max) always leaves a gap.
const PORTRAIT = {
  anchorRight: 50,
  anchorBottom: 76,
  offs: {
    reload: [-72, 0],
    use: [-72, 62],
    gren: [-72, 124],
    mail: [-72, 186],
    swap: [0, 74],
    cycle: [0, 134],
  },
}

export const clusterLayout = (portrait) => (portrait ? PORTRAIT : LANDSCAPE)

// Stick zone and look zone share one edge: 40% of the width (portrait: at most 150 px) plus the
// safe-area inset on the stick's side.
export const PORTRAIT_STICK_MAX = 150
export const STICK_TOP = 110                   // landscape: keep clear of the pause button and the HUD top
export const stickZoneEdge = (w, portrait, inset = 0) => (portrait ? Math.min(w * 0.4, PORTRAIT_STICK_MAX) : w * 0.4) + inset

// Portrait: the HUD has two rows up top (pause + health, then the wave / kills / money bar).
export const PORTRAIT_ROW1 = 44                // pause button height
export const PORTRAIT_ROW2_GAP = 6
export const PORTRAIT_STICK_TOP_OFFSET = 100   // below row 2, added to max(10, safe top)
export const stickTop = (portrait, insetTop = 0) => (portrait ? Math.max(10, insetTop) + PORTRAIT_STICK_TOP_OFFSET : STICK_TOP)

// Absolute geometry in screen px (y down). insets = { l, r, t, b } safe-area insets.
export function layoutRects({ w, h, k = 1, portrait, leftHanded = false, insets }) {
  const { l = 0, r = 0, t = 0, b = 0 } = insets ?? {}
  const lay = clusterLayout(portrait)
  const ax = leftHanded ? l + lay.anchorRight * k : w - r - lay.anchorRight * k
  const ay = h - b - lay.anchorBottom * k
  const buttons = { fire: { cx: ax, cy: ay, r: FIRE_R * k } }
  for (const [id, [dx, dy]] of Object.entries(lay.offs)) {
    buttons[id] = { cx: ax + (leftHanded ? -dx : dx) * k, cy: ay - dy * k, r: BTN_R[id] * k }
  }
  const edge = stickZoneEdge(w, portrait, leftHanded ? r : l)
  const stick = leftHanded
    ? { x0: w - edge, x1: w, y0: stickTop(portrait, t), y1: h }
    : { x0: 0, x1: edge, y0: stickTop(portrait, t), y1: h }
  return { buttons, stick, anchor: { x: ax, y: ay }, screen: { x0: l, x1: w - r, y0: t, y1: h - b } }
}

// Height of the cluster above the screen bottom (without safe-area inset), for HUD pieces that sit
// just above it. `withMail` reserves the MAIL button's row.
export function portraitClusterTop(k = 1, withMail = false) {
  const { anchorBottom, offs } = PORTRAIT
  const top = Math.max(offs.swap[1], offs.cycle[1], offs.gren[1], offs.use[1], withMail ? offs.mail[1] : 0)
  return (anchorBottom + top + SMALL_R) * k
}

// Zombie Mail list (portrait): flush to the cluster's screen edge, standing on top of the cluster.
// Offsets are from the cluster anchor (the FIRE centre): `side` px inward, `bottom` px above it.
export const MAIL_LIST_H = 12 + 5 * 48 + 4 * 4   // padding + 5 rows of 48 + 4 gaps
export function portraitMailList(k = 1) {
  const { anchorRight, offs } = PORTRAIT
  return { side: -(anchorRight * k - 12), bottom: (offs.mail[1] + SMALL_R) * k + 10, width: 150 * k }
}

// Portrait HUD rows from the top (added to max(10, safe top)): pause + health 0..44, stat bar from 50,
// then row 3. Versus adds the rival strip on row 3, which pushes the modifier badge to row 4; toasts
// and Zombie Mail lines sit below everything.
const portraitTop = (px) => `calc(max(10px, env(safe-area-inset-top)) + ${px}px)`
export const PORTRAIT_STAT_TOP = portraitTop(PORTRAIT_ROW1 + PORTRAIT_ROW2_GAP)   // 50
export const PORTRAIT_RIVAL_TOP = portraitTop(92)
export const portraitBadgeTop = (versus) => portraitTop(versus ? 128 : 92)
export const PORTRAIT_TOAST_TOP = portraitTop(160)
export const PORTRAIT_AWAY_TOP = portraitTop(124)   // co-op PARTNER AWAY line: under the badge row (92), above the toasts (160)
export const PORTRAIT_MAIL_WARN_TOP = portraitTop(160)
export const PORTRAIT_MAIL_TOAST_TOP = portraitTop(196)
export const PORTRAIT_MAIL_HINT_TOP = portraitTop(226)
