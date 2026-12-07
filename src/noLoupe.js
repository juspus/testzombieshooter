// iOS Safari text-magnifier (loupe) guard.
//
// Why CSS alone is not enough: the `* { user-select: none }` rule in index.html stops most selection, but iOS
// still starts its long-press / drag loupe from the touch itself. Pointer-event handlers (`onPointerDown` ...
// `e.preventDefault()`) do not cancel that: only preventDefault on the TOUCH events (touchstart / touchmove,
// registered passive:false) or on `selectstart` does. So, installed once at startup:
//
//   - `selectstart` is cancelled everywhere except inside a text field / contenteditable / [data-selectable]
//     (name and lobby-code inputs, the copyable room code and invite link).
//   - `touchstart` / `touchmove` are cancelled only on gameplay touch surfaces (the canvas, the look and stick
//     zones, anything marked `data-touch-guard`). Those surfaces take their input from pointer events, so
//     cancelling the touch default loses nothing. It is NOT done on menus and buttons: it would kill the
//     synthetic click, and scroll areas (touch-action: pan-y) need their native pan.
//   - `contextmenu` (long-press callout, desktop right click) is cancelled outside text targets.
//
// The decision functions are pure (duck-typed on the element) so they run in tests; the handlers allocate nothing.

export const SELECTABLE_SELECTOR = '[data-selectable]'
export const TOUCH_SURFACE_SELECTOR = 'canvas, [data-look-zone], [data-stick-zone], [data-touch-guard]'

// Input types that hold text; ranges, checkboxes and buttons are not selectable text.
const TEXT_INPUT_TYPES = new Set(['', 'text', 'search', 'url', 'tel', 'email', 'password', 'number'])

// The element a DOM node stands for (selectstart targets a Text node).
function elementOf(node) {
  if (!node) return null
  return node.nodeType === 3 ? node.parentElement : node
}

// True where the player may select text or place a caret: a real text field, contenteditable, or [data-selectable].
export function isTextTarget(node) {
  const el = elementOf(node)
  if (!el || typeof el.closest !== 'function') return false
  const tag = el.tagName
  if (tag === 'TEXTAREA') return true
  if (tag === 'INPUT') return TEXT_INPUT_TYPES.has((el.type || '').toLowerCase())
  if (el.isContentEditable) return true
  return el.closest(SELECTABLE_SELECTOR) !== null
}

// True for a gameplay surface whose touches may be cancelled (see the header).
export function isTouchSurface(node) {
  const el = elementOf(node)
  if (!el || typeof el.closest !== 'function') return false
  return el.closest(TOUCH_SURFACE_SELECTOR) !== null
}

export function shouldBlockSelect(node) { return !isTextTarget(node) }
export function shouldBlockTouch(node) { return isTouchSurface(node) && !isTextTarget(node) }
export function shouldBlockContextMenu(node) { return !isTextTarget(node) }

const NOT_PASSIVE = { passive: false }

// Installs the document-level guards; returns the uninstall function. Safe to call twice (second call is a no-op).
let uninstallCurrent = null
export function installNoLoupe(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return () => {}
  if (uninstallCurrent) return uninstallCurrent

  const onSelectStart = (e) => { if (shouldBlockSelect(e.target)) e.preventDefault() }
  const onTouch = (e) => { if (e.cancelable && shouldBlockTouch(e.target)) e.preventDefault() }
  const onContextMenu = (e) => { if (shouldBlockContextMenu(e.target)) e.preventDefault() }

  doc.addEventListener('selectstart', onSelectStart)
  doc.addEventListener('touchstart', onTouch, NOT_PASSIVE)
  doc.addEventListener('touchmove', onTouch, NOT_PASSIVE)
  doc.addEventListener('contextmenu', onContextMenu)

  uninstallCurrent = () => {
    doc.removeEventListener('selectstart', onSelectStart)
    doc.removeEventListener('touchstart', onTouch, NOT_PASSIVE)
    doc.removeEventListener('touchmove', onTouch, NOT_PASSIVE)
    doc.removeEventListener('contextmenu', onContextMenu)
    uninstallCurrent = null
  }
  return uninstallCurrent
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => { uninstallCurrent?.() })
}
