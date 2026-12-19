import { useEffect, useRef } from 'react'

// Realistic mode only (lazy-mounted from Game.jsx): body-cam burn-in. A fake night clock and date
// in the top-right corner, a blinking REC dot and a generic unit ID. The text is written straight to
// DOM nodes twice a second, so React never re-renders it (and the HUD is untouched).
const START_S = 2 * 3600 + 13 * 60 + 7   // the night shift "starts" at 02:13:07
const pad = (n) => (n < 10 ? '0' : '') + n

export default function BodycamOverlay() {
  const clock = useRef(null)
  const dot = useRef(null)
  useEffect(() => {
    const d = new Date()
    const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    const t0 = performance.now()
    const tick = () => {
      const s = (START_S + Math.floor((performance.now() - t0) / 1000)) % 86400
      if (clock.current) clock.current.textContent = `${date}  ${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`
      if (dot.current) dot.current.style.opacity = Math.floor((performance.now() - t0) / 700) % 2 ? '0.15' : '1'
    }
    tick()
    const id = setInterval(tick, 350)
    return () => clearInterval(id)
  }, [])
  const glow = '0 0 4px rgba(255,255,255,0.9), 0 0 10px rgba(255,255,255,0.35)'
  return (
    <div aria-hidden="true" data-testid="bodycam-overlay" style={{
      position: 'absolute', top: 'max(10px, env(safe-area-inset-top))', right: 'max(14px, env(safe-area-inset-right))',
      pointerEvents: 'none', zIndex: 3, textAlign: 'right', fontFamily: 'Courier New, monospace', fontWeight: 700,
      fontSize: 'max(var(--ui-fs-min, 11px), 13px)', letterSpacing: 1, lineHeight: 1.35, color: '#f4f4f0', textShadow: glow, mixBlendMode: 'screen',
    }}>
      <div><span ref={dot} style={{ display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: '#e02020', boxShadow: '0 0 6px #e02020', marginRight: 6 }} />REC</div>
      <div ref={clock} />
      <div>UNIT 07</div>
    </div>
  )
}
