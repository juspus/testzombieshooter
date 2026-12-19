// Graphics style, fixed per page load: 'realistic' (full-res anti-aliased pass, smooth bump-mapped
// textures) or 'retro' (the original ~400 px pixel pass with chunky 64x64 textures).
//
// Read once at module load because the procedural textures are generated once and the render target
// is built once. The settings row saves the choice; it applies on the next load (SettingsPanel
// reloads right away from the menu). 'auto' = realistic on a mouse device, retro on touch (phones
// keep their frame budget). Dev/preview override: ?gfx=realistic | ?gfx=retro.

export const GFX_CHOICES = ['auto', 'realistic', 'retro']

export function resolveGraphics(choice, coarsePointer) {
  if (choice === 'realistic' || choice === 'retro') return choice
  return coarsePointer ? 'retro' : 'realistic'
}

function initial() {
  if (typeof window === 'undefined' || import.meta.env.MODE === 'test') return 'retro'   // tests: the original look
  let choice = 'auto'
  try { choice = JSON.parse(localStorage.getItem('cabin_settings'))?.graphics || 'auto' } catch { /* storage blocked */ }
  const q = new URLSearchParams(window.location.search).get('gfx')
  if (import.meta.env.VITE_VERCEL_ENV !== 'production' && (q === 'realistic' || q === 'retro')) choice = q
  const coarse = !!window.matchMedia?.('(pointer: coarse)').matches
  return resolveGraphics(choice, coarse)
}

export const GRAPHICS = initial()
export const REALISTIC = GRAPHICS === 'realistic'

// The realistic-only code (realGfx.js) is its own chunk. realReady settles once it is loaded (rejects if the
// chunk fails; the arena import chains on it, so retryImport's reload covers that).
let _real = null
export const realReady = REALISTIC ? import('./realGfx').then((m) => { _real = m }) : null
export const real = () => _real

// Wrap any scene that uses textures.js or LofiPass (inside a <Suspense>): holds it until realGfx.js is here.
let _failed = null
realReady?.catch((e) => { _failed = e })
export function RealGate({ children }) {
  if (REALISTIC && !_real) throw _failed || realReady
  return children
}
