import { describe, it, expect, afterEach } from 'vitest'
import { isTextTarget, isTouchSurface, shouldBlockSelect, shouldBlockTouch, shouldBlockContextMenu, installNoLoupe } from '../noLoupe'

const html = (markup) => {
  document.body.innerHTML = markup
  return document.body
}

describe('noLoupe target decisions', () => {
  afterEach(() => { document.body.innerHTML = '' })

  it('treats text fields, contenteditable and [data-selectable] as text', () => {
    html('<input id="t" type="text"><input id="e"><textarea id="a"></textarea><input id="r" type="range"><input id="c" type="checkbox"><div id="s" data-selectable><span id="in">code</span></div><p id="p">plain</p>')
    const q = (id) => document.getElementById(id)
    expect(isTextTarget(q('t'))).toBe(true)
    expect(isTextTarget(q('e'))).toBe(true)
    expect(isTextTarget(q('a'))).toBe(true)
    expect(isTextTarget(q('in'))).toBe(true)
    expect(isTextTarget(q('in').firstChild)).toBe(true) // a Text node resolves to its parent
    expect(isTextTarget(q('r'))).toBe(false)
    expect(isTextTarget(q('c'))).toBe(false)
    expect(isTextTarget(q('p'))).toBe(false)
    expect(isTextTarget(q('p').firstChild)).toBe(false)
    expect(isTextTarget(null)).toBe(false)
  })

  it('blocks selection and the callout outside text, never inside it', () => {
    html('<input id="t"><div id="d">x</div>')
    expect(shouldBlockSelect(document.getElementById('d'))).toBe(true)
    expect(shouldBlockSelect(document.getElementById('t'))).toBe(false)
    expect(shouldBlockContextMenu(document.getElementById('d'))).toBe(true)
    expect(shouldBlockContextMenu(document.getElementById('t'))).toBe(false)
  })

  it('cancels touches only on gameplay surfaces', () => {
    html('<canvas id="cv"></canvas><div data-look-zone id="look"></div><div data-stick-zone id="stick"></div><div data-touch-guard><button id="ptt">MIC</button></div><button id="menu">PLAY</button><div class="scroll" id="scroll">list</div>')
    const q = (id) => document.getElementById(id)
    for (const id of ['cv', 'look', 'stick', 'ptt']) expect(shouldBlockTouch(q(id))).toBe(true)
    // menu buttons need their synthetic click, scroll areas their native pan
    expect(shouldBlockTouch(q('menu'))).toBe(false)
    expect(shouldBlockTouch(q('scroll'))).toBe(false)
    expect(isTouchSurface(q('menu'))).toBe(false)
  })

  it('installs once and its handlers cancel only what they should', () => {
    html('<canvas id="cv"></canvas><button id="menu">PLAY</button><input id="t">')
    const off = installNoLoupe(document)
    expect(installNoLoupe(document)).toBe(off) // second call reuses the first
    const fire = (type, el) => {
      const ev = new Event(type, { bubbles: true, cancelable: true })
      el.dispatchEvent(ev)
      return ev.defaultPrevented
    }
    const q = (id) => document.getElementById(id)
    expect(fire('touchstart', q('cv'))).toBe(true)
    expect(fire('touchmove', q('cv'))).toBe(true)
    expect(fire('touchstart', q('menu'))).toBe(false)
    expect(fire('selectstart', q('menu'))).toBe(true)
    expect(fire('selectstart', q('t'))).toBe(false)
    off()
    expect(fire('touchstart', q('cv'))).toBe(false)
  })
})
