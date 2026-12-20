import { lazy, memo, Suspense, useEffect, useRef, useState } from 'react'
import { MODIFIERS } from '../modifiers'
import { useGameStore, CLIP_SIZE, AK_CLIP, DEAGLE_CLIP, SHOTGUN_CLIP, PLANK_COST, STRONG_PLANK_COST, CALIBER_LABELS, HELMET_DEFS } from '../store'
import { CROSSHAIR_HEX } from '../cosmetics'
import DoorPrompt from './DoorPrompt'
import MachinePrompt from './MachinePrompt'
import { weaponName, clipSize as wrClipSize } from '../weaponRules'
import { HitMarker, DangerFx, DamageIndicator, LastKillFx } from './FeelFx'
import PowerUpHud from './PowerUpHud'
import GrenadeHud from './GrenadeHud'
import { hintsActive, noteWaveStarted } from '../hints'
import { loadDuelUi } from '../versusChunks'
import CoopFx from './CoopFx'   // W5 co-op down / revive
import { getIsPortrait } from '../menuTouch'
import { portraitBadgeTop } from '../mobileLayout'
import usePadLayout from '../usePadLayout'
import { ammoPackFor } from '../weapons'
import { isPanelShop } from '../shopMode'

// Seed Duel's rival stat: own chunk, mounted only in a duel run.
const DuelHudStat = lazy(() => loadDuelUi().then((m) => ({ default: m.DuelHudStat })))
function DuelHudSlot(props) {
  const duel = useGameStore((s) => s.runMode === 'duel')
  return duel ? <Suspense fallback={null}><DuelHudStat {...props} /></Suspense> : null
}

const BASE_KNIFE_COOLDOWN = 0.4
const KNIFE_MASTERY_COOLDOWN = 0.25
const DECAL_LIFETIME_MS = 260

const CLAW_POOL_SIZE = 5

// Cosmetic crosshair (pure CSS, no gameplay effect). Subscribes to the two
// cosmetic fields itself and is memoised, so HUD's frequent re-renders don't
// touch it. 'cross' + 'white' is the original look.
const Crosshair = memo(function Crosshair() {
  const shape = useGameStore((s) => s.cosmetics?.crosshair) ?? 'cross'
  const colorId = useGameStore((s) => s.cosmetics?.crosshairColor) ?? 'white'
  const c = CROSSHAIR_HEX[colorId] ?? CROSSHAIR_HEX.white
  const wrap = { position: 'absolute', top: '50%', left: '50%', width: 0, height: 0, opacity: 0.85 }
  const centered = { position: 'absolute', transform: 'translate(-50%, -50%)', background: c }
  if (shape === 'dot') {
    return <div data-crosshair style={wrap}><div style={{ ...centered, width: 6, height: 6, borderRadius: '50%' }} /></div>
  }
  if (shape === 'chevron') {
    // Two short lines forming a "^" whose apex sits just below screen centre.
    const arm = { ...centered, width: 11, height: 2 }
    return (
      <div data-crosshair style={wrap}>
        <div style={{ ...arm, left: -4, top: 11, transform: 'translate(-50%, -50%) rotate(-40deg)' }} />
        <div style={{ ...arm, left: 4, top: 11, transform: 'translate(-50%, -50%) rotate(40deg)' }} />
      </div>
    )
  }
  if (shape === 'circle') {
    return (
      <div data-crosshair style={wrap}>
        <div style={{ ...centered, background: 'transparent', width: 18, height: 18, borderRadius: '50%', border: `2px solid ${c}`, boxSizing: 'border-box' }} />
        <div style={{ ...centered, width: 4, height: 4, borderRadius: '50%' }} />
      </div>
    )
  }
  return (
    <div data-crosshair style={wrap}>
      <div style={{ ...centered, width: 20, height: 2 }} />
      <div style={{ ...centered, width: 2, height: 20 }} />
    </div>
  )
})

// A fixed pool of always-mounted claw-decal slots, cycled round-robin and
// faded via direct ref mutation of style.opacity. Subscribes to hitEventId
// itself (rather than taking it as a prop from HUD) so this component only
// re-renders when a hit actually happens — HUD re-renders constantly during
// combat (hp, ammo, etc.), and each of those re-renders reapplies this
// component's JSX-declared `opacity: 0`, which was stomping the ref-driven
// fade a frame or two after it started. Decoupling the subscription fixes it.
function ClawDecalPool() {
  const hitEventId = useGameStore((s) => s.hitEventId)
  const slotRefs = useRef([])
  const nextSlot = useRef(0)
  const prevHitEventId = useRef(hitEventId)

  useEffect(() => {
    if (prevHitEventId.current === hitEventId) return
    prevHitEventId.current = hitEventId
    const slot = slotRefs.current[nextSlot.current]
    nextSlot.current = (nextSlot.current + 1) % CLAW_POOL_SIZE
    if (!slot) return
    slot.style.left = `${10 + Math.random() * 80}%`
    slot.style.top = `${10 + Math.random() * 80}%`
    slot.style.opacity = '1'
    const start = performance.now()
    const tick = () => {
      const t = Math.min(1, (performance.now() - start) / DECAL_LIFETIME_MS)
      slot.style.opacity = String(1 - t)
      if (t < 1) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, [hitEventId])

  return (
    <>
      {Array.from({ length: CLAW_POOL_SIZE }, (_, i) => (
        <div key={i} ref={(el) => { slotRefs.current[i] = el }} style={{ ...styles.clawDecal, opacity: 0 }}>
          <div style={{ ...styles.clawSlash, transform: 'rotate(18deg)', left: '3.8vmin' }} />
          <div style={{ ...styles.clawSlash, transform: 'rotate(24deg)', left: '13vmin' }} />
          <div style={{ ...styles.clawSlash, transform: 'rotate(14deg)', left: '22.2vmin' }} />
        </div>
      ))}
    </>
  )
}

// "+€1.50" under MONEY whenever money goes up mid-run (kills, wave pay, nuke...).
// Gains inside the fade window add up. Store subscription + WAAPI: no re-renders.
// Phase gate on both sides skips the run reset (dead/start -> intermission).
// Phones: right of the bar, since toasts sit right under it there.
const MONEY_GAIN_PHASES = new Set(['playing', 'wave_clear', 'intermission'])
const MoneyGain = memo(function MoneyGain({ side }) {
  const dx = side ? '0' : '-50%'
  const ref = useRef(null)
  useEffect(() => {
    let sum = 0
    let anim = null
    const unsub = useGameStore.subscribe((s, prev) => {
      const gain = s.money - prev.money
      if (!(gain > 0.001) || !MONEY_GAIN_PHASES.has(s.phase) || !MONEY_GAIN_PHASES.has(prev.phase)) return
      const el = ref.current
      if (!el?.animate) return
      sum = anim?.playState === 'running' ? sum + gain : gain
      el.textContent = `+€${sum.toFixed(2)}`
      anim?.cancel()
      anim = el.animate([
        { opacity: 1, transform: `translate(${dx}, -3px)` },
        { opacity: 1, transform: `translate(${dx}, 0)`, offset: 0.15 },
        { opacity: 1, transform: `translate(${dx}, 1px)`, offset: 0.7 },
        { opacity: 0, transform: `translate(${dx}, 5px)` },
      ], { duration: 1000, easing: 'ease-out' })
    })
    return () => { unsub(); anim?.cancel() }
  }, [dx])
  const place = side ? { bottom: 0, left: 'calc(100% + 14px)' } : { top: '100%', left: '50%' }
  return (
    <span ref={ref} data-money-gain style={{
      position: 'absolute', ...place, opacity: 0,
      color: '#8dff6a', fontSize: side ? 14 : 16, fontWeight: 'bold', fontFamily: 'Courier New, monospace',
      letterSpacing: 1, whiteSpace: 'nowrap', pointerEvents: 'none', textShadow: '0 1px 2px #000',
    }} />
  )
})

function getIsMobileHud() {
  if (typeof window === 'undefined') return false
  const coarsePointer = window.matchMedia?.('(hover: none) and (pointer: coarse)').matches
  const touchPoints = navigator.maxTouchPoints > 0
  const mobileSized = Math.min(window.innerWidth, window.innerHeight) <= 900
  return Boolean(coarsePointer || (touchPoints && mobileSized))
}

export default function HUD() {
  const [isMobile, setIsMobile] = useState(getIsMobileHud)
  const [portrait, setPortrait] = useState(getIsPortrait)
  const pad = usePadLayout()
  const versusRun = useGameStore((s) => s.runMode === 'versus')   // room for the MAIL button row
  const [showHints, setShowHints] = useState(hintsActive)
  const phase = useGameStore((s) => s.phase)
  const wave = useGameStore((s) => s.wave)
  const waveKills = useGameStore((s) => s.waveKills)
  const zombieCount = useGameStore((s) => s.zombies.filter((z) => !z.corpse).length)
  const total = useGameStore((s) => s.getZombiesForWave())
  const bulletsInClip = useGameStore((s) => s.bulletsInClip)
  const reserveBullets = useGameStore((s) => s.reserveBullets)
  const isReloading = useGameStore((s) => s.isReloading)
  const nearWindowId = useGameStore((s) => s.nearWindowId)
  const windowPlanks = useGameStore((s) => s.windowPlanks)
  const windowPlankStrong = useGameStore((s) => s.windowPlankStrong)
  const strongPlanksMode = useGameStore((s) => s.strongPlanksMode)
  const boardingProgress = useGameStore((s) => s.boardingProgress)
  const money = useGameStore((s) => s.money)
  const weapon = useGameStore((s) => s.weapon)
  const ownedWeapons = useGameStore((s) => s.ownedWeapons)
  const activeItem = useGameStore((s) => s.activeItem)
  const perks = useGameStore((s) => s.perks)
  const knifeCooldown = useGameStore((s) => s.knifeCooldown)
  const nearChest = useGameStore((s) => s.nearChest)
  const chestPanelOpen = useGameStore(isPanelShop)
  const ammoPrice = ammoPackFor(weapon).cost
  // Quick-buy result (tap E): shows for ~0.9 s each time shopFlash.n changes. One timeout, no per-frame work.
  const shopFlash = useGameStore((s) => s.shopFlash)
  const [flash, setFlash] = useState(null)
  useEffect(() => {
    if (!shopFlash) return undefined
    setFlash(shopFlash)
    const t = setTimeout(() => setFlash(null), 900)
    return () => clearTimeout(t)
  }, [shopFlash])
  const hp = useGameStore((s) => s.hp)
  const waveModifier = useGameStore((s) => s.waveModifier)
  const maxHp = useGameStore((s) => s.maxHp)
  const helmet = useGameStore((s) => s.helmet)
  const knifeCooldownMax = perks.knife_mastery ? KNIFE_MASTERY_COOLDOWN : BASE_KNIFE_COOLDOWN
  const weaponUpgraded = useGameStore((s) => !!s.upgradedWeapons[s.weapon])
  const nearMachine = useGameStore((s) => s.nearMachine)
  const clipSize = wrClipSize(weapon, weaponUpgraded)
  const nearPlankCount = nearWindowId >= 0 ? (windowPlanks[nearWindowId] ?? 0) : 0
  const nearPlanksAreStrong = nearWindowId >= 0 ? (windowPlankStrong[nearWindowId] ?? false) : false
  const canAddPlank = nearPlankCount < 2
  const canUpgrade = strongPlanksMode && nearPlankCount > 0 && !nearPlanksAreStrong
  const showBoardPrompt = nearWindowId >= 0 && (canAddPlank || canUpgrade) && !nearChest && !nearMachine
  const activeCost = strongPlanksMode ? STRONG_PLANK_COST : PLANK_COST
  const upgradeCost = STRONG_PLANK_COST * nearPlankCount
  const canAfford = canUpgrade ? money >= upgradeCost : money >= activeCost
  // Upright phone (the control pad is up): the stat bar sits beside the pause button; health and ammo are on the pad (PadPanel).
  const portraitHud = isMobile && portrait
  const onPad = !!pad   // health and ammo are on the pad (not before its chunk has loaded)
  const topBarStyle = isMobile ? { ...styles.topBar, ...styles.mobileTopBar, ...(portraitHud ? styles.portraitTopBar : null) } : styles.topBar
  const statStyle = isMobile ? { ...styles.stat, ...styles.mobileStat } : styles.stat
  const labelStyle = isMobile ? { ...styles.label, ...styles.mobileLabel } : styles.label
  const valueStyle = isMobile ? { ...styles.value, ...styles.mobileValue } : styles.value
  const showTopBar = !(isMobile && phase === 'intermission')
  const ammoBoxStyle = isMobile ? { ...styles.ammoBox, ...styles.mobileAmmoBox } : styles.ammoBox
  const weaponLabelStyle = isMobile ? { ...styles.weaponLabel, ...styles.mobileWeaponLabel } : styles.weaponLabel
  const ammoCountStyle = isMobile ? { ...styles.ammoCount, ...styles.mobileAmmoCount } : styles.ammoCount
  const reloadHintStyle = isMobile ? { ...styles.reloadHint, ...styles.mobileReloadHint } : styles.reloadHint
  const pipsStyle = isMobile ? { ...styles.pips, ...styles.mobilePips } : styles.pips
  const pipStyle = isMobile ? { ...styles.pip, ...styles.mobilePip } : styles.pip
  const barOuterStyle = isMobile ? { ...styles.barOuter, ...styles.mobileBarOuter } : styles.barOuter
  const hpPct = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0
  const hpColor = hpPct <= 0.25 ? '#ff3300' : hpPct <= 0.5 ? '#ffaa00' : '#00ff88'
  const visionLimited = Boolean(HELMET_DEFS[helmet]?.visionLimit)

  // Count each started wave; control hints fade out after the first few.
  useEffect(() => {
    if (phase !== 'playing') return
    noteWaveStarted()
    setShowHints(hintsActive())
  }, [phase, wave])

  useEffect(() => {
    const update = () => { setIsMobile(getIsMobileHud()); setPortrait(getIsPortrait()) }
    const media = window.matchMedia?.('(hover: none) and (pointer: coarse)')
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    media?.addEventListener?.('change', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
      media?.removeEventListener?.('change', update)
    }
  }, [])

  return (
    <div style={styles.hud}>
      {/* Knight helmet visor — persistent narrow-vision overlay while equipped.
          Rendered first so every other HUD element (ammo, HP, wave info)
          paints on top of it — it should darken the game view, not hide the
          UI the player needs to read. Two solid dark panels (top/bottom
          bars) leave a single horizontal gap as the great-helm's eye slit.
          Fully static CSS, no per-frame updates. */}
      {visionLimited && (
        <div style={styles.visorOverlay}>
          <div style={styles.visorTop} />
          <div style={styles.visorBottom} />
        </div>
      )}

      {/* Crosshair */}
      <Crosshair />

      {/* Top bar */}
      {showTopBar && (
        <div style={topBarStyle}>
          <div style={statStyle}>
            <span style={labelStyle}>WAVE</span>
            <span style={valueStyle}>{wave}</span>
          </div>
          <div style={statStyle}>
            <span style={labelStyle}>KILLS</span>
            <span style={valueStyle}>{waveKills} / {total}</span>
          </div>
          <DuelHudSlot statStyle={statStyle} labelStyle={labelStyle} valueStyle={valueStyle} />
          <div style={{ ...statStyle, position: 'relative' }}>
            <span style={labelStyle}>MONEY</span>
            <span style={{ ...valueStyle, color: canAfford ? '#ffe066' : '#ff6644' }}>
              €{money.toFixed(2)}
            </span>
            <MoneyGain side={isMobile && !portrait} />
          </div>
        </div>
      )}

      {/* Wave 3: active wave modifier badge */}
      {phase === 'playing' && waveModifier && MODIFIERS[waveModifier] && (
        <div data-modifier-badge={waveModifier} style={{
          position: 'absolute', top: portraitHud ? portraitBadgeTop(versusRun) : isMobile ? 94 : 150, left: '50%', transform: 'translateX(-50%)',
          padding: '2px 10px', borderRadius: 4, background: 'rgba(0,0,0,0.55)',
          border: `1px solid ${MODIFIERS[waveModifier].color}`, color: MODIFIERS[waveModifier].color,
          fontFamily: 'Courier New, monospace', fontSize: isMobile ? 11 : 13, letterSpacing: 3, fontWeight: 'bold',
          pointerEvents: 'none', whiteSpace: 'nowrap',
        }}>
          {MODIFIERS[waveModifier].name}
        </div>
      )}


      {/* Weapon info — bottom right (upright phone: on the pad) */}
      {onPad ? null : activeItem === 'knife' ? (
        <div style={ammoBoxStyle}>
          <div style={weaponLabelStyle}>KNIFE</div>
          {knifeCooldown > 0 ? (
            <>
              <div style={{ ...ammoCountStyle, color: '#ff6600', fontSize: isMobile ? 13 : 20, letterSpacing: isMobile ? 1.5 : 3 }}>
                COOLDOWN
              </div>
              <div style={{ ...styles.cooldownTrack, ...(isMobile ? styles.mobileCooldownTrack : {}) }}>
                <div style={{
                  ...styles.cooldownFill,
                  width: `${Math.max(0, Math.min(1, (knifeCooldownMax - knifeCooldown) / knifeCooldownMax)) * 100}%`,
                }} />
              </div>
            </>
          ) : (
            <div style={{ ...ammoCountStyle, color: '#00ff88', fontSize: isMobile ? 13 : 20, letterSpacing: isMobile ? 1.5 : 3 }}>
              READY
            </div>
          )}
          {!isMobile && showHints && <div style={reloadHintStyle}>Q — gun</div>}
        </div>
      ) : weapon === 'flamethrower' ? (
        <div style={ammoBoxStyle}>
          <div style={weaponLabelStyle}>FLAMETHROWER</div>
          <div style={styles.caliberLabel}>{CALIBER_LABELS.flamethrower}</div>
          <div style={{
            ...ammoCountStyle,
            color: reserveBullets === 0 ? '#ff3300' : reserveBullets <= 150 ? '#ffaa00' : '#fff',
          }}>
            {Math.ceil(reserveBullets)}<span style={styles.ammoSep}> fuel</span>
          </div>
          {!isMobile && showHints && <div style={styles.reloadHint}>Q — knife</div>}
        </div>
      ) : (
        <div style={ammoBoxStyle}>
          <div style={{ ...weaponLabelStyle, ...(weaponUpgraded ? { color: '#58e6ff', textShadow: '0 0 8px #14d8ff' } : {}) }}>{weaponName(weapon, weaponUpgraded).toUpperCase()}</div>
          <div style={styles.caliberLabel}>{CALIBER_LABELS[weapon]}</div>
          {isReloading ? (
            <div style={{ ...styles.reloading, ...(isMobile ? styles.mobileReloading : {}) }}>RELOADING…</div>
          ) : (
            <div style={{
              ...ammoCountStyle,
              color: bulletsInClip === 0 ? '#ff3300' : bulletsInClip <= 3 ? '#ffaa00' : '#fff',
            }}>
              {bulletsInClip}<span style={styles.ammoSep}>/</span>{bulletsInClip + reserveBullets}
            </div>
          )}
          {/* Bullet pip row — hidden on mobile */}
          {!isMobile && (
            <div style={{ ...pipsStyle, flexWrap: 'wrap', maxWidth: clipSize <= 10 ? 'auto' : 90 }}>
              {Array.from({ length: clipSize }).map((_, i) => (
                <div key={i} style={{
                  ...pipStyle,
                  background: i < bulletsInClip ? '#ffe066' : '#333',
                }} />
              ))}
            </div>
          )}
          {!isMobile && showHints && (
            <div style={styles.reloadHint}>
              {ownedWeapons.length > 1 ? 'Scroll · ' : ''}R · Q
            </div>
          )}
        </div>
      )}

      {/* Chest prompt */}
      {nearChest && !showBoardPrompt && (
        <div style={{ ...styles.boardPrompt, ...(isMobile ? styles.mobileBoardPrompt : {}), borderColor: '#5a3a10', ...(isMobile ? {} : { bottom: 90 }) }}>
          <span style={{ color: '#c8801a' }}>
            {isMobile ? 'USE chest' : chestPanelOpen ? 'E close' : `E ammo €${ammoPrice.toFixed(2)} · hold E shop`}
          </span>
        </div>
      )}
      {!isMobile && flash && (
        <div data-testid="shop-flash" style={{ ...styles.boardPrompt, bottom: 140, borderColor: flash.ok ? '#2a5a1a' : '#552200' }}>
          <span style={{ color: flash.ok ? '#6aca4a' : '#ff6644', fontWeight: 'bold' }}>{flash.text}</span>
        </div>
      )}

      {/* Window board prompt */}
      {showBoardPrompt && (
        <div style={{ ...styles.boardPrompt, ...(isMobile ? styles.mobileBoardPrompt : {}), borderColor: canAfford ? (strongPlanksMode ? '#446688' : '#554400') : '#552200' }}>
          <span style={{ color: canAfford ? (strongPlanksMode ? '#aaccee' : '#ffe066') : '#ff6644' }}>
            {canUpgrade
              ? canAfford
                ? `${isMobile ? '' : 'E  '}UPGRADE €${upgradeCost.toFixed(2)}`
                : `€${upgradeCost.toFixed(2)}`
              : canAfford
                ? `${isMobile ? 'BOARD' : 'E  board'} ${nearPlankCount}/2 · €${activeCost.toFixed(2)}${strongPlanksMode ? ' STRONG' : ''}`
                : `€${activeCost.toFixed(2)}`}
          </span>
          {canAfford && (
            <div style={styles.boardBar}>
              <div style={{ ...styles.boardBarFill, width: `${boardingProgress * 100}%`, background: strongPlanksMode ? '#aaccee' : '#ffe066' }} />
            </div>
          )}
        </div>
      )}

      {/* Wave 3: buyable door prompt */}
      <DoorPrompt isMobile={isMobile} />
      <MachinePrompt isMobile={isMobile} />

      {/* Bottom hint */}
      {!isMobile && showHints && <div style={styles.hint}>WASD · Mouse · Click</div>}

      {/* Zombie count bar */}
      <div style={barOuterStyle}>
        <div
          style={{
            ...styles.barInner,
            width: `${((total - zombieCount) / total) * 100}%`,
          }}
        />
      </div>

      {/* HP readout — bottom left, mirrors the ammo box on the bottom right */}
      {!isMobile && (
        <div style={styles.hpBox}>
          <div style={styles.weaponLabel}>HP</div>
          <div style={{ ...styles.ammoCount, fontSize: 28, color: hpColor }}>
            {Math.ceil(hp)}<span style={styles.ammoSep}>/</span>{maxHp}
          </div>
          <div style={styles.hpBarOuter}>
            <div style={{ ...styles.hpBarInner, width: `${hpPct * 100}%`, background: hpColor }} />
          </div>
        </div>
      )}
      {isMobile && !onPad && (
        <div style={styles.mobileHpBox}>
          <div style={styles.hpBarOuter}>
            <div style={{ ...styles.hpBarInner, width: `${hpPct * 100}%`, background: hpColor }} />
          </div>
          <div style={{ ...styles.mobileValue, color: hpColor }}>{Math.ceil(hp)}</div>
        </div>
      )}

      {/* Claw-mark damage decals — a fixed pool of slots re-fired on every
          hitEventId change (see ClawDecalPool for why it's not a dynamic array) */}
      <ClawDecalPool />

      {/* Wave 1 feel: hit markers, low-HP danger, damage direction, last-kill fx */}
      <HitMarker />
      <DangerFx />
      <DamageIndicator />
      <CoopFx />
      <LastKillFx />
      <PowerUpHud />
      <GrenadeHud />
    </div>
  )
}

const styles = {
  hud: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  threatBox: {
    position: 'relative',
    marginTop: 8,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 2,
    background: 'rgba(30,0,0,0.45)',
    border: '1px solid rgba(140,30,20,0.5)',
    borderRadius: 6,
    padding: '7px 18px',
    fontFamily: 'Courier New, monospace',
  },
  threatLabel: {
    color: '#c66',
    fontSize: 10,
    letterSpacing: 3,
  },
  threatValue: {
    color: '#ffb088',
    fontSize: 13,
    fontWeight: 'bold',
    letterSpacing: 2,
  },
  topBar: {
    position: 'relative',
    display: 'flex',
    gap: 60,
    marginTop: 20,
    background: 'rgba(0,0,0,0.55)',
    padding: '12px 40px',
    borderRadius: 8,
    border: '1px solid #333',
  },
  // Portrait: row 1, beside the pause button (44 px tall), vertically centred on it.
  portraitTopBar: {
    marginTop: 'calc(max(10px, env(safe-area-inset-top)) + 5px)',
  },
  mobileTopBar: {
    gap: 8,
    marginTop: 'max(6px, env(safe-area-inset-top))',
    padding: '4px 8px',
    borderRadius: 6,
    background: 'rgba(0,0,0,0.46)',
  },
  stat: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 2,
  },
  mobileStat: {
    minWidth: 38,
    gap: 0,
  },
  label: {
    color: '#888',
    fontSize: 11,
    letterSpacing: 3,
    fontFamily: 'Courier New, monospace',
  },
  mobileLabel: {
    fontSize: 11,
    letterSpacing: 1.5,
  },
  value: {
    color: '#fff',
    fontSize: 28,
    fontWeight: 'bold',
    fontFamily: 'Courier New, monospace',
    letterSpacing: 2,
  },
  mobileValue: {
    fontSize: 14,
    letterSpacing: 1,
    lineHeight: 1.05,
  },
  hint: {
    position: 'absolute',
    bottom: 50,
    color: 'rgba(255,255,255,0.35)',
    fontSize: 12,
    letterSpacing: 2,
    fontFamily: 'Courier New, monospace',
  },
  barOuter: {
    position: 'absolute',
    bottom: 30,
    width: 300,
    height: 6,
    background: 'rgba(255,255,255,0.1)',
    borderRadius: 3,
    overflow: 'hidden',
  },
  mobileBarOuter: {
    bottom: 8,
    width: 120,
    height: 3,
  },
  barInner: {
    height: '100%',
    background: '#00ff88',
    transition: 'width 0.2s',
    borderRadius: 3,
  },
  ammoBox: {
    position: 'absolute',
    bottom: 40,
    right: 40,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: 4,
    fontFamily: 'Courier New, monospace',
  },
  mobileAmmoBox: {
    // Center at the very bottom of the screen, above the kill bar
    left: '50%',
    transform: 'translateX(-50%)',
    bottom: 'max(22px, calc(env(safe-area-inset-bottom) + 16px))',
    right: 'auto',
    alignItems: 'center',
    gap: 0,
    padding: '2px 10px 3px',
    borderRadius: 5,
    background: 'rgba(0,0,0,0.40)',
    border: '1px solid rgba(255,255,255,0.09)',
    whiteSpace: 'nowrap',
  },
  weaponLabel: {
    color: '#888',
    fontSize: 11,
    letterSpacing: 3,
    marginBottom: 0,
  },
  caliberLabel: {
    color: '#c8801a',
    fontSize: 11,
    letterSpacing: 3,
    marginBottom: 2,
  },
  mobileWeaponLabel: {
    fontSize: 11,
    letterSpacing: 1.5,
    marginBottom: 0,
  },
  ammoCount: {
    fontSize: 36,
    fontWeight: 'bold',
    letterSpacing: 2,
    lineHeight: 1,
  },
  mobileAmmoCount: {
    fontSize: 17,
    letterSpacing: 1,
  },
  ammoSep: {
    color: '#555',
    margin: '0 2px',
    fontSize: 24,
  },
  reserve: {
    color: '#888',
    fontSize: 13,
    letterSpacing: 1,
  },
  reloading: {
    color: '#ffaa00',
    fontSize: 18,
    letterSpacing: 4,
    fontWeight: 'bold',
    animation: 'none',
  },
  mobileReloading: {
    fontSize: 12,
    letterSpacing: 2,
  },
  reloadHint: {
    color: '#444',
    fontSize: 11,
    letterSpacing: 2,
    marginTop: 2,
  },
  mobileReloadHint: {
    display: 'none',
  },
  boardPrompt: {
    position: 'absolute',
    bottom: 90,
    background: 'rgba(0,0,0,0.6)',
    color: '#ffe066',
    fontSize: 14,
    letterSpacing: 3,
    fontFamily: 'Courier New, monospace',
    padding: '8px 18px 10px',
    borderRadius: 4,
    border: '1px solid #554400',
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    minWidth: 220,
  },
  mobileBoardPrompt: {
    bottom: 'auto',
    top: 'calc(50% + 18px)',
    left: '50%',
    transform: 'translateX(-50%)',
    whiteSpace: 'nowrap',
    fontSize: 11,
    letterSpacing: 1,
    padding: '3px 9px 4px',
    borderRadius: 3,
    gap: 3,
    minWidth: 0,
  },
  boardBar: {
    width: '100%',
    height: 5,
    background: 'rgba(255,255,255,0.12)',
    borderRadius: 3,
    overflow: 'hidden',
  },
  boardBarFill: {
    height: '100%',
    background: '#ffe066',
    borderRadius: 3,
    transition: 'width 0.05s linear',
  },
  pips: {
    display: 'flex',
    gap: 3,
    marginTop: 4,
  },
  mobilePips: {
    gap: 2,
    marginTop: 1,
    justifyContent: 'flex-end',
  },
  pip: {
    width: 6,
    height: 14,
    borderRadius: 2,
    transition: 'background 0.1s',
  },
  mobilePip: {
    width: 3,
    height: 7,
    borderRadius: 1,
  },
  cooldownTrack: {
    width: 100,
    height: 6,
    background: 'rgba(255,255,255,0.12)',
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 6,
  },
  mobileCooldownTrack: {
    width: 56,
    height: 4,
    marginTop: 3,
  },
  cooldownFill: {
    height: '100%',
    background: '#ff6600',
    borderRadius: 3,
    transition: 'width 0.05s linear',
  },
  hpBox: {
    position: 'absolute',
    bottom: 40,
    left: 40,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 4,
    fontFamily: 'Courier New, monospace',
  },
  // Top-left, right of the 44 px pause button (PauseMenu: left max(12, inset), top max(10, inset)),
  // vertically centred on it. Keeps the bottom-left free for the floating stick.
  mobileHpBox: {
    position: 'absolute',
    top: 'max(10px, env(safe-area-inset-top))',
    left: 'calc(68px + max(0px, env(safe-area-inset-left)))',
    height: 44,
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    fontFamily: 'Courier New, monospace',
  },
  hpBarOuter: {
    width: 110,
    height: 8,
    background: 'rgba(255,255,255,0.12)',
    borderRadius: 4,
    overflow: 'hidden',
  },
  hpBarInner: {
    height: '100%',
    borderRadius: 4,
    transition: 'width 0.2s, background 0.2s',
  },
  clawDecal: {
    position: 'absolute',
    width: '42vmin',
    height: '50vmin',
    transform: 'translate(-50%, -50%)',
    pointerEvents: 'none',
    zIndex: 5,
  },
  clawSlash: {
    position: 'absolute',
    top: 0,
    width: '5.4vmin',
    height: '50vmin',
    borderRadius: '2.7vmin',
    background: 'linear-gradient(to bottom, rgba(200,0,0,0) 0%, rgba(230,15,15,0.95) 20%, rgba(160,0,0,0.95) 80%, rgba(200,0,0,0) 100%)',
  },
  // Knight helmet visor: 2 opaque panels covering everything except a single
  // narrow horizontal "eye slit" gap (45-55% of height). Static layout, no
  // animation, no per-frame cost.
  visorOverlay: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
  },
  visorTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '45%',
    background: '#050302',
  },
  visorBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '45%',
    background: '#050302',
  },
}
