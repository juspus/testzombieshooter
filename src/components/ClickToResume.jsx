import { useGameStore } from '../store'
import { usePauseUi } from '../pause'
import { usePointerLockUi, LOCK_PHASES } from '../pointerLock'
import { isFullShop } from '../shopMode'

// Shown when the mouse capture is gone and the world could not be paused for it (co-op guest, versus,
// wave_clear) or a resume could not re-capture it. Never blocks input: the click goes to the canvas.
export default function ClickToResume() {
  const lost = usePointerLockUi((s) => s.lost)
  const phase = useGameStore((s) => s.phase)
  const shopOpen = useGameStore(isFullShop)   // the side panel is not a menu: the banner may show over it
  const menu = usePauseUi((s) => s.menu)
  if (!lost || !LOCK_PHASES.has(phase) || shopOpen || menu) return null
  return (
    <div data-testid="click-to-resume" style={S.root}>
      <div style={S.text}>CLICK TO RESUME</div>
    </div>
  )
}

const S = {
  root: {
    position: 'absolute', left: 0, right: 0, top: '62%', zIndex: 55,
    display: 'flex', justifyContent: 'center', pointerEvents: 'none',
    fontFamily: 'Courier New, monospace',
  },
  text: {
    padding: '8px 18px', background: 'rgba(0,0,0,0.6)', color: '#ddd', letterSpacing: 4,
    fontSize: 'max(var(--ui-fs-min), 14px)', border: '1px solid rgba(255,255,255,0.25)',
  },
}
