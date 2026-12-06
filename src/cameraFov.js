// Pure camera math for tall (portrait) screens. No three.js, no DOM.
//
// World camera: the vertical FOV is 75 deg on every screen at aspect >= 1 (landscape and square,
// unchanged). Held upright (aspect < 1) a fixed vertical FOV squeezes the horizontal view to a
// tunnel (390x844 = ~38 deg). So below aspect 1 the vertical FOV grows to keep the HORIZONTAL FOV
// of a 75 deg camera at aspect 1 (square), capped at PORTRAIT_MAX_FOV: matching 16:9 width would need
// ~142 deg vertical (fisheye). 390x844 lands on the cap: 105 vertical, ~61 horizontal.
//
// Viewmodel camera (Gun.jsx, Knife.jsx): 60 deg vertical in landscape. Upright its vertical FOV
// widens the same way (cap VM_MAX_FOV) and the gun's x / y offsets shrink with it, so the gun stays
// bottom-right and in frame instead of falling outside the frustum.

export const BASE_FOV = 75
export const PORTRAIT_MAX_FOV = 105

export const VM_BASE_FOV = 60
export const VM_MAX_FOV = 90

const RAD = Math.PI / 180
const DEG = 180 / Math.PI

// Vertical FOV (deg) that gives the same horizontal FOV as `base` at aspect 1, capped at `cap`.
function portraitFov(base, cap, aspect) {
  const v = 2 * Math.atan(Math.tan(base * RAD / 2) / aspect) * DEG
  return Math.min(cap, v)
}

export function fovForAspect(aspect) {
  if (!(aspect > 0) || aspect >= 1) return BASE_FOV
  return portraitFov(BASE_FOV, PORTRAIT_MAX_FOV, aspect)
}

// Fills `out` = { fov, sx, sy, ss } for the viewmodel camera at this aspect (no allocation: pass a reused object).
// Landscape and square: fov 60, scales 1 (byte-for-byte the old behaviour). Upright: wider fov, and the
// y offset scales by tan(30)/tan(fov/2) so the gun sits at the same screen height; x scales the same
// times sqrt(aspect) so it hugs the right edge less than a straight match would. The wider fov would make
// the model huge against a narrow screen, so ss (model scale) follows sy: the gun keeps a landscape-like
// share of the screen.
export function viewmodelParams(aspect, out) {
  if (!(aspect > 0) || aspect >= 1) {
    out.fov = VM_BASE_FOV; out.sx = 1; out.sy = 1; out.ss = 1
    return out
  }
  const fov = portraitFov(VM_BASE_FOV, VM_MAX_FOV, aspect)
  const sy = Math.tan(VM_BASE_FOV * RAD / 2) / Math.tan(fov * RAD / 2)
  out.fov = fov
  out.sy = sy
  out.ss = sy
  out.sx = sy * Math.sqrt(aspect)
  return out
}
