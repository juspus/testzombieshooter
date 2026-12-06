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
