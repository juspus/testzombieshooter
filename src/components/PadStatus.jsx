import { useGameStore } from '../store'
import { weaponName } from '../weaponRules'
import { PAD_STRIP_H } from '../mobileLayout'

// The pad's status strip (lazy chunk, loaded by PadPanel): health on one side, weapon + ammo on the other.

const FONT = 'Courier New, monospace'

function Health({ rev }) {
  const hp = useGameStore((s) => s.hp)
  const maxHp = useGameStore((s) => s.maxHp)
  const pct = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0
  const color = pct <= 0.25 ? '#ff3300' : pct <= 0.5 ? '#ffaa00' : '#00ff88'
  return (
    <div data-pad-health style={{ ...S.cell, flexDirection: rev ? 'row-reverse' : 'row' }}>
      <span style={S.label}>HP</span>
      <div style={S.hpTrack}><div style={{ ...S.hpFill, width: `${pct * 100}%`, background: color }} /></div>
      <span style={{ ...S.num, color, minWidth: 30, textAlign: rev ? 'left' : 'right' }}>{Math.ceil(hp)}</span>
    </div>
  )
}

function Ammo({ rev }) {
  const weapon = useGameStore((s) => s.weapon)
  const activeItem = useGameStore((s) => s.activeItem)
  const upgraded = useGameStore((s) => !!s.upgradedWeapons[s.weapon])
  const clip = useGameStore((s) => s.bulletsInClip)
  const reserve = useGameStore((s) => s.reserveBullets)
  const reloading = useGameStore((s) => s.isReloading)
  const knifeCooldown = useGameStore((s) => s.knifeCooldown)
  let name = weaponName(weapon, upgraded).toUpperCase()
  let value
  if (activeItem === 'knife') {
    name = 'KNIFE'
    value = knifeCooldown > 0
      ? <span style={{ ...S.num, color: '#ff6600' }}>COOLDOWN</span>
      : <span style={{ ...S.num, color: '#00ff88' }}>READY</span>
  } else if (weapon === 'flamethrower') {
    name = 'FLAMETHROWER'
    value = <span style={{ ...S.num, color: reserve === 0 ? '#ff3300' : reserve <= 150 ? '#ffaa00' : '#fff' }}>{Math.ceil(reserve)}<span style={S.sep}> fuel</span></span>
  } else if (reloading) {
    value = <span style={{ ...S.num, color: '#ffaa00' }}>RELOADING</span>
  } else {
    value = <span style={{ ...S.num, color: clip === 0 ? '#ff3300' : clip <= 3 ? '#ffaa00' : '#fff' }}>{clip}<span style={S.sep}>/</span>{clip + reserve}</span>
  }
  return (
    <div data-pad-ammo style={{ ...S.cell, flexDirection: rev ? 'row-reverse' : 'row', justifyContent: 'flex-end', minWidth: 0 }}>
      <span style={{ ...S.label, ...(upgraded && activeItem !== 'knife' ? { color: '#58e6ff' } : null), overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{name}</span>
      {value}
    </div>
  )
}

export default function PadStatus({ pad }) {
  const rev = pad.leftHanded
  const { l, r } = pad.insets
  return (
    <div style={{ ...S.strip, paddingLeft: Math.max(12, l + 12), paddingRight: Math.max(12, r + 12), flexDirection: rev ? 'row-reverse' : 'row' }}>
      <Health rev={rev} />
      <Ammo rev={rev} />
    </div>
  )
}

const S = {
  strip: {
    height: PAD_STRIP_H, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14,
    borderBottom: '1px solid rgba(255,255,255,0.06)', fontFamily: FONT,
  },
  cell: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 },
  label: { color: '#888', fontSize: 11, letterSpacing: 1.5, fontWeight: 'bold' },
  num: { fontSize: 15, fontWeight: 'bold', letterSpacing: 1, lineHeight: 1, whiteSpace: 'nowrap' },
  sep: { color: '#666', margin: '0 1px', fontSize: 13 },
  hpTrack: { width: 76, height: 8, background: 'rgba(255,255,255,0.12)', borderRadius: 4, overflow: 'hidden' },
  hpFill: { height: '100%', borderRadius: 4, transition: 'width 0.2s, background 0.2s' },
}
