// Internal size of the lo-fi render target. Pure; LofiPass.jsx applies it.
//
// Landscape (and square): height = min(level height, screen height), width follows the aspect
// (unchanged). Upright, that rule gives 185x400 on a phone: far fewer pixels than landscape's
// 866x400 and a coarse short side. So upright raises the height until the pixel count reaches the
// landscape 16:9 budget (levelHeight^2 * 16/9), never above the screen's own height. The governor
// only lowers `levelHeight` (400 / 340 / 288), and the budget scales with it, so portrait steps
// down in proportion.

const BUDGET_AR = 16 / 9

export function lofiSize(levelHeight, screenW, screenH, out) {
  const sh = Math.max(2, Math.round(screenH))
  let h = Math.min(levelHeight, sh)
  if (screenH > screenW && screenW > 0) {
    const a = screenW / screenH
    h = Math.min(sh, Math.max(h, Math.round(Math.sqrt(levelHeight * levelHeight * BUDGET_AR / a))))
  }
  out.h = h
  out.w = Math.max(2, Math.round(h * screenW / screenH))
  return out
}

// Realistic graphics: the canvas's own drawing-buffer size, the short side capped at REAL_CAP (1440p on a
// big monitor is plenty with 4x MSAA), times the governor's scale (LOFI level height / 400: 1, 0.85, 0.72).
export const REAL_CAP = 1440
export function realSize(scale, screenW, screenH, pixelRatio, out) {
  const bw = Math.max(2, screenW * pixelRatio), bh = Math.max(2, screenH * pixelRatio)
  const k = Math.min(1, REAL_CAP / Math.min(bw, bh)) * scale
  out.w = Math.max(2, Math.round(bw * k))
  out.h = Math.max(2, Math.round(bh * k))
  return out
}
