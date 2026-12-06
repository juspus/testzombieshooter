// The upright-phone control pad geometry (pure, no React). Loaded on demand by usePadLayout (touch devices
// only), so desktop and landscape never download it; mobileLayout.js keeps the landscape numbers, the
// padActive rule and the HUD rows. See the header of mobileLayout.js for the layout.
import { FIRE_R, SMALL_R, BTN_R, MIN_GAP } from './mobileLayout'

export const PAD_FRAC = 0.38                   // share of the screen height
export const PAD_MIN = 280                     // content height (without the bottom safe-area inset)
export const PAD_MAX = 360
export const PAD_STRIP_H = 36                  // status strip at the top of the pad
export const PAD_EDGE = 10                     // FIRE to the screen side; minimum space above and below the controls
export const PAD_STICK_FRAC = 0.5              // the stick zone is the pad's left half (right half left-handed)

// Column A (dx 0): FIRE, KNIFE, CYCLE. Column B (dx -66): RELOAD, USE, GREN, MAIL. RELOAD's bottom edge
// lines up with FIRE's; neighbours are 8 px (centre gaps 58) to 10 px apart. MAIL (versus Mail only) is
// the highest button; without it CYCLE is.
const PAD_OFFS = {
  reload: [-66, -8],
  use: [-66, 50],
  gren: [-66, 108],
  mail: [-66, 166],
  swap: [0, 66],
  cycle: [0, 124],
}
const reachUp = (mail) => (mail ? 166 : 124) + SMALL_R   // FIRE centre to the top edge of the highest button (unscaled)
const REACH_DOWN = FIRE_R                                 // FIRE centre to the bottom edge of FIRE / RELOAD

// Pad content height: 38% of the screen, clamped to 280..360, but never less than the controls need
// (large buttons, MAIL's row in a Mail run).
export function padHeight(h, k = 1, mail = false) {
  const needed = Math.ceil(PAD_STRIP_H + 2 * PAD_EDGE + (REACH_DOWN + reachUp(mail)) * k)
  const lo = Math.max(PAD_MIN, needed)
  return Math.min(Math.max(PAD_MAX, needed), Math.max(lo, Math.round(h * PAD_FRAC)))
}

// Everything in screen px (y down). insets = { l, r, t, b } safe-area insets. `padTop` is where the pad's
// panel starts: the 3D view is the rectangle above it, `viewH` tall. The controls live in the pad area
// below the status strip, [padTop + strip .. h - b], and are centred on its horizontal mid line: the button
// cluster's vertical centre and the stick's resting hint both sit on `midY`. The stick zone is the pad's
// own half, the look zone is everything else (the whole view plus the pad's free space), so only `stick`
// is returned. `mail` is a versus Mail run: MAIL's slot is reserved (constant for the whole run).
export function padLayout({ w, h, k = 1, leftHanded = false, mail = false, insets }) {
  const { l = 0, r = 0, b = 0 } = insets ?? {}
  const padH = padHeight(h, k, mail)
  const total = padH + b
  const viewH = h - total
  const padTop = viewH
  const midY = (padTop + PAD_STRIP_H + h - b) / 2
  const ax = leftHanded ? l + PAD_EDGE + FIRE_R * k : w - r - PAD_EDGE - FIRE_R * k
  const ay = Math.round(midY + ((reachUp(mail) - REACH_DOWN) / 2) * k)   // the cluster's (top edge + bottom edge) / 2 lands on midY
  const buttons = { fire: { cx: ax, cy: ay, r: FIRE_R * k } }
  for (const [id, [dx, dy]] of Object.entries(PAD_OFFS)) {
    if (id === 'mail' && !mail) continue
    buttons[id] = { cx: ax + (leftHanded ? -dx : dx) * k, cy: ay - dy * k, r: BTN_R[id] * k }
  }
  // Stick zone: the pad's half on the side away from the buttons, shrunk if the large-button columns reach it.
  let edge = w * PAD_STICK_FRAC + (leftHanded ? r : l)
  if (leftHanded) edge = Math.min(edge, w - Math.max(...Object.values(buttons).map((bt) => bt.cx + bt.r)) - MIN_GAP)
  else edge = Math.min(edge, Math.min(...Object.values(buttons).map((bt) => bt.cx - bt.r)) - MIN_GAP)
  const stick = leftHanded ? { x0: w - edge, x1: w, y0: padTop, y1: h } : { x0: 0, x1: edge, y0: padTop, y1: h }
  // The resting hint ring: centred in the stick zone, on the mid line.
  const hint = { cx: leftHanded ? w - edge / 2 : edge / 2, cy: midY, r: 45 }
  // Zombie Mail list: a solid panel on the free (stick) side of the pad, centred on the mid line, so it never
  // reaches up into the HUD rows of the view. Its width is the free space, at most 190.
  const sideX0 = leftHanded ? stick.x0 + MIN_GAP : l + PAD_EDGE
  const sideX1 = leftHanded ? w - r - PAD_EDGE : stick.x1 - MIN_GAP
  const mailW = Math.min(190, sideX1 - sideX0)
  const mailX0 = leftHanded ? sideX1 - mailW : sideX0
  const mailY0 = Math.round(midY - MAIL_LIST_H / 2)
  const mailList = { x0: mailX0, x1: mailX0 + mailW, y0: mailY0, y1: mailY0 + MAIL_LIST_H, rowH: MAIL_ROW_H, gap: MAIL_LIST_GAP, padding: MAIL_LIST_PAD }
  return { padH, total, viewH, padTop, midY, leftHanded, insets: { l, r }, buttons, stick, hint, mailList }
}

export const MAIL_ROW_H = 44                    // the minimum touch target
export const MAIL_LIST_GAP = 3
export const MAIL_LIST_PAD = 4
export const MAIL_LIST_H = 2 + 2 * MAIL_LIST_PAD + 5 * MAIL_ROW_H + 4 * MAIL_LIST_GAP   // 242 (with the 1 px border): fits the 244 px area of a 667 px phone
