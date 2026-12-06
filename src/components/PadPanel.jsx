import { lazy, Suspense } from 'react'

// The solid control pad under the 3D view on an upright phone (see mobileLayout.js `padLayout`): a dark
// panel with a status strip on top (health on one side, ammo on the other; its own small chunk so the main
// bundle stays in budget). It draws only; stick, look and button input all live in MobileControls above it.
const PadStatus = lazy(() => import('./PadStatus'))

export default function PadPanel({ pad }) {
  return (
    <div data-pad style={{ ...S.root, height: pad.total }}>
      <Suspense fallback={null}><PadStatus pad={pad} /></Suspense>
    </div>
  )
}

const S = {
  root: {
    position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 5, boxSizing: 'border-box',
    background: 'linear-gradient(180deg, #0e1014 0%, #07080b 100%)',
    borderTop: '1px solid rgba(200,128,26,0.4)',
    boxShadow: '0 -6px 18px rgba(0,0,0,0.55)',
    pointerEvents: 'none', userSelect: 'none', WebkitUserSelect: 'none',
  },
}
