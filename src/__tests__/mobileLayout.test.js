import { describe, it, expect } from 'vitest'
import { MAIL_LIST_H, MAIL_ROW_H, PAD_STRIP_H, PAD_EDGE, PAD_MIN, PAD_MAX, padHeight, padLayout } from '../padGeometry'
import {
  HIT_PAD, MIN_GAP, clusterLayout, layoutRects, padActive, stickZoneEdge,
  PORTRAIT_AWAY_TOP, PORTRAIT_TOAST_TOP, portraitBadgeTop, PORTRAIT_RIVAL_TOP,
} from '../mobileLayout'

const SIZES = [[360, 740], [390, 844], [430, 932], [375, 667]]
const SCALES = [1, 1.2]
const INSETS = [undefined, { l: 0, r: 0, t: 47, b: 34 }, { l: 12, r: 12, t: 20, b: 20 }]

function* cases(sizes) {
  for (const [w, h] of sizes) for (const k of SCALES) for (const leftHanded of [false, true]) for (const mail of [false, true]) for (const insets of INSETS) {
    yield { w, h, k, leftHanded, mail, insets }
  }
}
const label = (c) => `${c.w}x${c.h} k=${c.k}${c.leftHanded ? ' left' : ''}${c.mail ? ' mail' : ''}${c.insets ? ` inset ${c.insets.t}/${c.insets.b}/${c.insets.l}` : ''}`
const px = (v) => Number(/\+ (\d+)px/.exec(v)[1])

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
    expect(stickZoneEdge(844, 0)).toBeCloseTo(337.6)
    expect(stickZoneEdge(844, 44)).toBeCloseTo(381.6)
  })
  it('layoutRects keeps the buttons on screen, clear of the stick zone', () => {
    for (const [w, h] of [[844, 390], [932, 430]]) for (const leftHanded of [false, true]) {
      const { buttons, stick, screen } = layoutRects({ w, h, leftHanded, insets: { l: 44, r: 44, t: 0, b: 21 } })
      for (const [id, b] of Object.entries(buttons)) {
        expect(b.cx - b.r, id).toBeGreaterThanOrEqual(screen.x0)
        expect(b.cx + b.r, id).toBeLessThanOrEqual(screen.x1)
        expect(b.cy + b.r, id).toBeLessThanOrEqual(screen.y1)
        if (id !== 'mail') expect(leftHanded ? stick.x0 - (b.cx + b.r) : b.cx - b.r - stick.x1, id).toBeGreaterThanOrEqual(0)
      }
    }
  })
})

describe('when the pad shows', () => {
  const base = { touch: true, portrait: true, phase: 'playing', shopOpen: false, frozen: false }
  it('upright touch during a live run (and the shop over it)', () => {
    for (const phase of ['playing', 'intermission', 'wave_clear']) expect(padActive({ ...base, phase })).toBe(true)
    expect(padActive({ ...base, phase: 'intermission', shopOpen: true })).toBe(true)
    expect(padActive({ ...base, phase: 'dead', shopOpen: true })).toBe(true)
  })
  it('never in menus, landscape, on desktop, or under the Director', () => {
    for (const phase of ['start', 'dead', 'lobby']) expect(padActive({ ...base, phase })).toBe(false)
    expect(padActive({ ...base, portrait: false })).toBe(false)
    expect(padActive({ ...base, touch: false })).toBe(false)
    expect(padActive({ ...base, frozen: true })).toBe(false)
  })
})

describe('pad split', () => {
  it('is about 38% of the screen, clamped to 280..360', () => {
    expect(padHeight(844)).toBe(321)
    expect(padHeight(740)).toBe(281)
    expect(padHeight(667)).toBe(PAD_MIN)
    expect(padHeight(932)).toBe(354)
    expect(padHeight(1400)).toBe(PAD_MAX)
    expect(padHeight(500)).toBe(PAD_MIN)
  })
  it('grows for large buttons (and a Mail run) so they still fit', () => {
    expect(padHeight(740, 1.2, true)).toBeGreaterThan(PAD_MIN)
    expect(padHeight(667, 1, true)).toBe(PAD_MIN)
  })
  it('splits 390x844 into a ~520 px view and the pad, with the bottom inset added to the pad', () => {
    const a = padLayout({ w: 390, h: 844 })
    expect(a.padH).toBe(321)
    expect(a.viewH).toBe(523)
    expect(a.padTop).toBe(a.viewH)
    const b = padLayout({ w: 390, h: 844, insets: { l: 0, r: 0, t: 47, b: 34 } })
    expect(b.total).toBe(321 + 34)
    expect(b.viewH + b.total).toBe(844)
  })
  it('keeps the view and the pad covering the screen exactly, the view never below 300 px', () => {
    for (const c of cases(SIZES)) {
      const p = padLayout(c)
      expect(p.viewH + p.total, label(c)).toBe(c.h)
      expect(p.viewH, label(c)).toBeGreaterThanOrEqual(300)
    }
  })
})

describe('pad controls', () => {
  it('every button sits inside the pad, below the status strip, inside the safe insets', () => {
    for (const c of cases(SIZES)) {
      const p = padLayout(c)
      const { l = 0, r = 0, b = 0 } = c.insets ?? {}
      for (const [id, bt] of Object.entries(p.buttons)) {
        const at = `${id} @ ${label(c)}`
        expect(bt.cy - bt.r, at).toBeGreaterThanOrEqual(p.padTop + PAD_STRIP_H + 8)   // at least 8 px under the strip
        expect(bt.cy + bt.r, at).toBeLessThanOrEqual(c.h - b - 8)                       // and above the bottom inset
        expect(bt.cx - bt.r, at).toBeGreaterThanOrEqual(l)
        expect(bt.cx + bt.r, at).toBeLessThanOrEqual(c.w - r)
      }
    }
  })

  it('keeps a clear gap between every pair of buttons and the screen edge', () => {
    for (const c of cases(SIZES)) {
      const { buttons } = padLayout(c)
      const ids = Object.keys(buttons)
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const a = buttons[ids[i]], b = buttons[ids[j]]
        expect(Math.hypot(a.cx - b.cx, a.cy - b.cy) - a.r - b.r, `${ids[i]}-${ids[j]} @ ${label(c)}`).toBeGreaterThanOrEqual(MIN_GAP - 1e-9)
      }
      const fire = buttons.fire
      const { l = 0, r = 0 } = c.insets ?? {}
      expect(c.leftHanded ? fire.cx - fire.r - l : c.w - r - (fire.cx + fire.r), label(c)).toBeGreaterThanOrEqual(PAD_EDGE - 1e-9)
    }
  })

  it('the cluster and the stick hint are centred on the mid line of the pad area below the strip', () => {
    for (const c of cases(SIZES)) {
      const p = padLayout(c)
      const { b = 0 } = c.insets ?? {}
      const mid = (p.padTop + PAD_STRIP_H + c.h - b) / 2
      const all = Object.values(p.buttons)
      const top = Math.min(...all.map((bt) => bt.cy - bt.r))
      const bottom = Math.max(...all.map((bt) => bt.cy + bt.r))
      expect(p.midY, label(c)).toBe(mid)
      expect(Math.abs((top + bottom) / 2 - mid), label(c)).toBeLessThanOrEqual(1)
      expect(p.hint.cy, label(c)).toBe(mid)
      // equal space above and below, never under 8 px
      expect(top - (p.padTop + PAD_STRIP_H), label(c)).toBeGreaterThanOrEqual(8)
      expect(c.h - b - bottom, label(c)).toBeGreaterThanOrEqual(8)
      expect(Math.abs(top - (p.padTop + PAD_STRIP_H) - (c.h - b - bottom)), label(c)).toBeLessThanOrEqual(1)
    }
  })

  it('MAIL only has a button in a Mail run, and the rest of the layout shifts to make room for it', () => {
    const a = padLayout({ w: 390, h: 844 })
    const m = padLayout({ w: 390, h: 844, mail: true })
    expect(a.buttons.mail).toBeUndefined()
    expect(m.buttons.mail).toBeDefined()
    expect(a.viewH).toBe(m.viewH)
  })

  it('hit rings of neighbours never reach a different button centre (nearest edge wins)', () => {
    for (const c of cases(SIZES)) {
      const list = Object.entries(padLayout(c).buttons)
      for (const [ia, a] of list) for (const [ib, b] of list) {
        if (ia === ib) continue
        expect(Math.hypot(a.cx - b.cx, a.cy - b.cy) - a.r - HIT_PAD, `${ia}->${ib} @ ${label(c)}`).toBeGreaterThan(0)
      }
    }
  })

  it('the stick zone is the pad half away from the buttons and clear of them', () => {
    for (const c of cases(SIZES)) {
      const { stick, buttons, padTop } = padLayout(c)
      const at = label(c)
      expect(stick.y0, at).toBe(padTop)
      expect(stick.y1, at).toBe(c.h)
      expect(stick.x1 - stick.x0, at).toBeGreaterThan(c.w * 0.4)
      for (const [id, b] of Object.entries(buttons)) {
        const gap = c.leftHanded ? stick.x0 - (b.cx + b.r) : b.cx - b.r - stick.x1
        expect(gap, `${id} @ ${at}`).toBeGreaterThanOrEqual(MIN_GAP - 1e-9)
      }
      expect(c.leftHanded ? stick.x1 : stick.x0, at).toBe(c.leftHanded ? c.w : 0)
    }
  })

  it('the resting stick hint sits inside the stick zone, below the strip', () => {
    for (const c of cases(SIZES)) {
      const { hint, stick, padTop } = padLayout(c)
      expect(hint.cx - hint.r, label(c)).toBeGreaterThanOrEqual(stick.x0)
      expect(hint.cx + hint.r, label(c)).toBeLessThanOrEqual(stick.x1)
      expect(hint.cy - hint.r, label(c)).toBeGreaterThanOrEqual(padTop + PAD_STRIP_H + 8)
    }
  })

  it('left-handed mirrors the right-handed layout', () => {
    const a = padLayout({ w: 390, h: 844 })
    const b = padLayout({ w: 390, h: 844, leftHanded: true })
    for (const id of Object.keys(a.buttons)) {
      expect(b.buttons[id].cx).toBeCloseTo(390 - a.buttons[id].cx)
      expect(b.buttons[id].cy).toBeCloseTo(a.buttons[id].cy)
    }
  })

  it('the Zombie Mail list lies in the free half of the pad (every phone, 44 px rows), clear of the buttons and the strip', () => {
    for (const c of cases(SIZES)) {
      const p = padLayout({ ...c, mail: true })
      const m = p.mailList
      const { l = 0, r = 0, b = 0 } = c.insets ?? {}
      const at = label(c)
      expect(m.x0, at).toBeGreaterThanOrEqual(l)
      expect(m.x1, at).toBeLessThanOrEqual(c.w - r)
      expect(m.x1 - m.x0, at).toBeGreaterThanOrEqual(150)
      expect(m.y1 - m.y0, at).toBe(MAIL_LIST_H)
      expect(MAIL_ROW_H).toBeGreaterThanOrEqual(44)
      expect(m.y0, at).toBeGreaterThanOrEqual(p.padTop + PAD_STRIP_H)
      expect(m.y1, at).toBeLessThanOrEqual(c.h - b)
      for (const [id, bt] of Object.entries(p.buttons)) {
        const gap = c.leftHanded ? m.x0 - (bt.cx + bt.r) : bt.cx - bt.r - m.x1
        expect(gap, `${id} @ ${at}`).toBeGreaterThanOrEqual(MIN_GAP - 1e-9)
      }
    }
  })
})

describe('portrait HUD rows (3D view)', () => {
  it('PARTNER AWAY sits under the badge row and above the toasts', () => {
    expect(px(PORTRAIT_AWAY_TOP)).toBeGreaterThanOrEqual(px(portraitBadgeTop(false)) + 22)
    expect(px(PORTRAIT_AWAY_TOP) + 22).toBeLessThanOrEqual(px(PORTRAIT_TOAST_TOP))
  })
  it('versus: the badge sits under the rival strip', () => {
    expect(px(portraitBadgeTop(true))).toBeGreaterThanOrEqual(px(PORTRAIT_RIVAL_TOP) + 32)
    expect(px(portraitBadgeTop(true)) + 22).toBeLessThanOrEqual(px(PORTRAIT_TOAST_TOP))
  })
})
