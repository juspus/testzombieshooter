import { describe, it, expect } from 'vitest'
import { HIT_PAD, MIN_GAP, MAIL_LIST_H, clusterLayout, layoutRects, portraitClusterTop, portraitMailList, stickZoneEdge, PORTRAIT_AWAY_TOP, PORTRAIT_TOAST_TOP, portraitBadgeTop } from '../mobileLayout'

const SIZES = [[360, 740], [390, 844], [430, 932]]
const SCALES = [1, 1.2]
const INSETS = [undefined, { l: 0, r: 0, t: 47, b: 34 }, { l: 12, r: 12, t: 20, b: 20 }]

function* cases(portrait, sizes) {
  for (const [w, h] of sizes) for (const k of SCALES) for (const leftHanded of [false, true]) for (const insets of INSETS) {
    yield { w, h, k, leftHanded, insets, portrait }
  }
}
const label = (c) => `${c.w}x${c.h} k=${c.k}${c.leftHanded ? ' left' : ''}${c.insets ? ` inset ${c.insets.t}/${c.insets.b}/${c.insets.l}` : ''}`

describe('landscape cluster is unchanged', () => {
  it('keeps the original anchor and offsets', () => {
    const lay = clusterLayout(false)
    expect(lay.anchorRight).toBe(84)
    expect(lay.anchorBottom).toBe(70)
    expect(lay.offs).toEqual({
      reload: [-87, -30], swap: [-72, 57], gren: [-11, 91], cycle: [47, 79], use: [-112, 116], mail: [-150, 10],
    })
  })
  it('stick zone is 40% of the width', () => {
    expect(stickZoneEdge(844, false, 0)).toBeCloseTo(337.6)
    expect(stickZoneEdge(844, false, 44)).toBeCloseTo(381.6)
  })
})

describe('portrait cluster', () => {
  it('stays fully outside the stick zone with a clear gap', () => {
    for (const c of cases(true, SIZES)) {
      const { buttons, stick } = layoutRects(c)
      for (const [id, b] of Object.entries(buttons)) {
        const gap = c.leftHanded ? stick.x0 - (b.cx + b.r) : b.cx - b.r - stick.x1
        expect(gap, `${id} @ ${label(c)}`).toBeGreaterThanOrEqual(MIN_GAP)
      }
    }
  })

  it('keeps a clear gap between every pair of buttons (hit rings never overlap)', () => {
    for (const c of cases(true, SIZES)) {
      const ids = Object.keys(layoutRects(c).buttons)
      const { buttons } = layoutRects(c)
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const a = buttons[ids[i]], b = buttons[ids[j]]
        const gap = Math.hypot(a.cx - b.cx, a.cy - b.cy) - a.r - b.r
        expect(gap, `${ids[i]}-${ids[j]} @ ${label(c)}`).toBeGreaterThanOrEqual(MIN_GAP)
      }
    }
  })

  it('stays on screen inside the safe-area insets', () => {
    for (const c of cases(true, SIZES)) {
      const { buttons, screen } = layoutRects(c)
      for (const [id, b] of Object.entries(buttons)) {
        const at = `${id} @ ${label(c)}`
        expect(b.cx - b.r, at).toBeGreaterThanOrEqual(screen.x0)
        expect(b.cx + b.r, at).toBeLessThanOrEqual(screen.x1)
        expect(b.cy - b.r, at).toBeGreaterThanOrEqual(screen.y0)
        expect(b.cy + b.r, at).toBeLessThanOrEqual(screen.y1)
      }
    }
  })

  it('sits below the stick zone top so no button is in the HUD rows', () => {
    for (const c of cases(true, SIZES)) {
      const { buttons, stick } = layoutRects(c)
      for (const [id, b] of Object.entries(buttons)) expect(b.cy - b.r, `${id} @ ${label(c)}`).toBeGreaterThan(stick.y0)
    }
  })

  it('narrows the stick zone to 150 px on wide phones and keeps 40% on narrow ones', () => {
    expect(stickZoneEdge(360, true)).toBeCloseTo(144)
    expect(stickZoneEdge(390, true)).toBe(150)
    expect(stickZoneEdge(430, true)).toBe(150)
    expect(stickZoneEdge(390, true, 10)).toBe(160)
  })

  it('leaves a usable look zone on the buttons side', () => {
    for (const [w] of SIZES) expect(w - stickZoneEdge(w, true)).toBeGreaterThanOrEqual(w * 0.6)
  })

  it('hit rings of neighbours never reach a different button centre (nearest edge wins)', () => {
    for (const c of cases(true, SIZES)) {
      const { buttons } = layoutRects(c)
      const list = Object.entries(buttons)
      for (const [ia, a] of list) for (const [ib, b] of list) {
        if (ia === ib) continue
        expect(Math.hypot(a.cx - b.cx, a.cy - b.cy) - a.r - HIT_PAD, `${ia}->${ib} @ ${label(c)}`).toBeGreaterThan(0)
      }
    }
  })

  it('the Zombie Mail list stands above the cluster, on screen and clear of every button', () => {
    for (const c of cases(true, SIZES)) {
      const { buttons, anchor, stick, screen } = layoutRects(c)
      const m = portraitMailList(c.k)
      const w = m.width
      // `side` px from the anchor toward the stick; negative = out toward the screen edge
      const edge = c.leftHanded ? anchor.x + m.side : anchor.x - m.side   // the list's screen-edge side
      const x0 = c.leftHanded ? edge : edge - w
      const x1 = x0 + w
      const y1 = anchor.y - m.bottom
      const y0 = y1 - MAIL_LIST_H
      const at = label(c)
      expect(x0, at).toBeGreaterThanOrEqual(screen.x0)
      expect(x1, at).toBeLessThanOrEqual(screen.x1)
      expect(y0, at).toBeGreaterThan(0)
      if (!c.leftHanded) expect(x0, `${at} vs stick`).toBeGreaterThanOrEqual(stick.x1)
      else expect(x1, `${at} vs stick`).toBeLessThanOrEqual(stick.x0)
      for (const [id, b] of Object.entries(buttons)) {
        const nearX = Math.max(x0 - b.cx, 0, b.cx - x1)
        const nearY = Math.max(y0 - b.cy, 0, b.cy - y1)
        expect(Math.hypot(nearX, nearY) - b.r, `${id} @ ${at}`).toBeGreaterThanOrEqual(MIN_GAP)
      }
    }
  })

  it('portraitClusterTop clears the highest button', () => {
    for (const k of SCALES) {
      const { buttons, anchor } = layoutRects({ w: 390, h: 844, k, portrait: true })
      const topNoMail = Math.max(...Object.entries(buttons).filter(([id]) => id !== 'mail').map(([, b]) => 844 - (b.cy - b.r)))
      expect(portraitClusterTop(k, false)).toBeGreaterThanOrEqual(topNoMail - 0.001)
      expect(portraitClusterTop(k, true)).toBeGreaterThan(portraitClusterTop(k, false))
      expect(anchor.y).toBeLessThan(844)
    }
  })
})

describe('portrait HUD rows', () => {
  it('PARTNER AWAY sits under the badge row and above the toasts', () => {
    const px = (v) => Number(/\+ (\d+)px/.exec(v)[1])
    expect(px(PORTRAIT_AWAY_TOP)).toBeGreaterThanOrEqual(px(portraitBadgeTop(false)) + 22)
    expect(px(PORTRAIT_AWAY_TOP) + 22).toBeLessThanOrEqual(px(PORTRAIT_TOAST_TOP))
  })
})
