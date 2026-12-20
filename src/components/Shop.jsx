import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useGameStore } from '../store'
import { Tabs } from './ui'
import { SHOP_TABS, SHOP_TAB_LABELS, buildShopRows, buyRow } from '../shopRows'

const TAB_DEFS = SHOP_TABS.map((id) => ({ id, label: SHOP_TAB_LABELS[id] }))
const MARKED = ['active', 'equipped']                  // statuses that get the diamond
const NO_PRICE = ['owned', 'active', 'equipped']       // price column shows a dash
const DIMMABLE_EXEMPT = ['owned', 'active', 'equipped', 'toggleOn', 'toggleOff', 'buy']

function getIsMobileShop() {
  if (typeof window === 'undefined') return false
  const coarsePointer = window.matchMedia?.('(hover: none) and (pointer: coarse)').matches
  const touchPoints = navigator.maxTouchPoints > 0
  const mobileSized = Math.min(window.innerWidth, window.innerHeight) <= 900
  return Boolean(coarsePointer || (touchPoints && mobileSized))
}


function nameColor(row) {
  if (MARKED.includes(row.status)) return '#4a8a2a'
  if (row.status === 'owned') return row.kind === 'perk' ? '#4a8a2a' : '#6aaa4a'
  if (row.status === 'toggleOn') return '#aaccee'
  return '#ddd'
}

function priceColor(row) {
  if (row.status === 'full') return '#6aaa4a'
  if (row.status === 'broke') return '#884422'
  if (row.status === 'toggleOn') return '#778899'
  return '#ffe066'
}

const BUTTON_LABEL = { active: 'ACTIVE', owned: 'OWNED', equipped: 'EQUIPPED', full: 'FULL', toggleOn: 'DISABLE', toggleOff: 'ENABLE' }

export default function Shop() {
  const [isMobile, setIsMobile] = useState(getIsMobileShop)
  const shopOpen = useGameStore((s) => s.shopOpen)
  const shopMode = useGameStore((s) => s.shopMode)
  const shopTab = useGameStore((s) => s.shopTab)
  const setShopTab = useGameStore((s) => s.setShopTab)
  const closeShop = useGameStore((s) => s.closeShop)
  const buyItem = useGameStore((s) => s.buyItem)
  const buyPerk = useGameStore((s) => s.buyPerk)
  const buyBandage = useGameStore((s) => s.buyBandage)
  const buyHelmet = useGameStore((s) => s.buyHelmet)
  const buyBodyArmor = useGameStore((s) => s.buyBodyArmor)
  const toggleStrongPlanksMode = useGameStore((s) => s.toggleStrongPlanksMode)
  const money = useGameStore((s) => s.money)
  const weapon = useGameStore((s) => s.weapon)
  const ownedWeapons = useGameStore((s) => s.ownedWeapons)
  const perks = useGameStore((s) => s.perks)
  const hp = useGameStore((s) => s.hp)
  const maxHp = useGameStore((s) => s.maxHp)
  const helmet = useGameStore((s) => s.helmet)
  const bodyArmor = useGameStore((s) => s.bodyArmor)
  const grenades = useGameStore((s) => s.grenades)
  const strongPlanksMode = useGameStore((s) => s.strongPlanksMode)

  // The desktop side panel (shopMode 'panel') replaces this overlay; everything else is the full overlay.
  const visible = shopOpen && shopMode !== 'panel'

  const actions = useMemo(
    () => ({ buyItem, buyBandage, buyHelmet, buyBodyArmor, buyPerk, toggleStrongPlanksMode }),
    [buyItem, buyBandage, buyHelmet, buyBodyArmor, buyPerk, toggleStrongPlanksMode],
  )
  const rows = useMemo(
    () => buildShopRows(shopTab, { money, weapon, ownedWeapons, perks, hp, maxHp, helmet, bodyArmor, grenades, strongPlanksMode }),
    [shopTab, money, weapon, ownedWeapons, perks, hp, maxHp, helmet, bodyArmor, grenades, strongPlanksMode],
  )

  useEffect(() => {
    const update = () => setIsMobile(getIsMobileShop())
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

  const openedAtRef = useRef(Infinity)
  const downAtRef = useRef(0)   // last pointerdown on the panel since it opened (0 = none)
  useLayoutEffect(() => {
    downAtRef.current = 0
    if (visible) openedAtRef.current = performance.now()
    else openedAtRef.current = Infinity
  }, [visible])

  // Always render so iOS never needs to create a new GPU compositing layer
  // when the shop opens — layer creation on top of the WebGL canvas can blank it.
  const overlayStyle = isMobile ? { ...styles.overlay, ...styles.mobileOverlay } : styles.overlay
  const panelStyle = isMobile ? { ...styles.panel, ...styles.mobilePanel } : styles.panel
  const headerStyle = isMobile ? { ...styles.header, ...styles.mobileHeader } : styles.header
  const titleStyle = isMobile ? { ...styles.title, ...styles.mobileTitle } : styles.title
  const moneyStyle = isMobile ? { ...styles.money, ...styles.mobileMoney } : styles.money
  const hpStyle = isMobile ? { ...styles.hp, ...styles.mobileHp } : styles.hp
  const rowStyle = isMobile ? { ...styles.row, ...styles.mobileRow } : styles.row
  const rowNameStyle = isMobile ? { ...styles.rowName, ...styles.mobileRowName } : styles.rowName
  const rowDescStyle = isMobile ? { ...styles.rowDesc, ...styles.mobileRowDesc } : styles.rowDesc
  const rowRightStyle = isMobile ? { ...styles.rowRight, ...styles.mobileRowRight } : styles.rowRight
  const rowPriceStyle = isMobile ? { ...styles.rowPrice, ...styles.mobileRowPrice } : styles.rowPrice
  const btnStyle = isMobile ? { ...styles.btn, ...styles.mobileBtn } : styles.btn

  return (
    <div
      style={{ ...overlayStyle, opacity: visible ? 1 : 0, pointerEvents: visible ? 'auto' : 'none' }}
      onClick={(e) => { if (e.target === e.currentTarget && performance.now() - openedAtRef.current > 500) closeShop() }}
    >
      <div
        style={panelStyle}
        // The USE tap that opens the shop lifts its finger over the panel: swallow that click
        // (a quick tap, or a slower one whose pointerdown landed before the shop opened) so it
        // cannot buy whatever row the USE button happens to sit on.
        onPointerDownCapture={() => { downAtRef.current = performance.now() }}
        onClickCapture={(e) => {
          const since = performance.now() - openedAtRef.current
          // detail 0 = keyboard / programmatic click: never a finger lifting over the panel
          const ghost = e.detail !== 0 && (since < 350 || (downAtRef.current === 0 && since < 1500))
          if (ghost) { e.stopPropagation(); e.preventDefault() }
        }}
        onClick={(e) => e.stopPropagation()}
      >

        <div style={headerStyle}>
          <span style={titleStyle}>SUPPLY CHEST</span>
          <span style={hpStyle}>HP {hp}/{maxHp}</span>
          <span style={moneyStyle}>€{money.toFixed(2)}</span>
          {isMobile && <button type="button" aria-label="Close" style={styles.closeBtn} onClick={closeShop}>×</button>}
        </div>

        <Tabs tabs={TAB_DEFS} value={shopTab} onChange={setShopTab} />

        <div style={styles.list}>
          {rows.map((row, i) => {
            const dim = row.disabled && !DIMMABLE_EXEMPT.includes(row.status)
            const section = row.section && row.section !== rows[i - 1]?.section ? row.section : null
            return (
              <div key={row.kind + row.id}>
                {section && <div style={styles.sectionLabel}>{section}</div>}
                <div style={{ ...rowStyle, opacity: dim ? 0.45 : 1 }}>
                  <div style={styles.rowLeft}>
                    <span style={{ ...rowNameStyle, color: nameColor(row) }}>
                      {row.name}{MARKED.includes(row.status) ? ' ◆' : ''}
                    </span>
                    <span style={rowDescStyle}>{row.desc}</span>
                  </div>
                  <div style={rowRightStyle}>
                    <span style={{ ...rowPriceStyle, color: priceColor(row) }}>
                      {NO_PRICE.includes(row.status) ? '—' : row.status === 'toggleOn' ? 'ACTIVE' : `€${row.price.toFixed(2)}`}
                    </span>
                    <button
                      style={{ ...btnStyle, ...(['owned', 'active', 'equipped', 'full'].includes(row.status) ? styles.btnOwned : row.status === 'broke' ? styles.btnCant : row.status === 'toggleOn' ? styles.btnStrong : styles.btnBuy) }}
                      disabled={row.disabled}
                      onClick={() => buyRow(row, actions)}
                    >
                      {BUTTON_LABEL[row.status] ?? 'BUY'}
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div style={styles.divider} />
        <div style={styles.hint}>{isMobile ? '' : 'E / ESC'}</div>
      </div>
    </div>
  )
}

const styles = {
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.75)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  mobileOverlay: {
    position: 'fixed',
    background: 'rgba(0,0,0,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 'max(8px, env(safe-area-inset-top)) max(10px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(10px, env(safe-area-inset-left))',
    zIndex: 30,
    touchAction: 'none',
  },
  panel: {
    background: 'rgba(10,8,4,0.98)',
    border: '1px solid #5a3a10',
    borderRadius: 8,
    padding: '22px 28px 18px',
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    width: 560,
    maxHeight: '82vh',
    overflowY: 'auto',
    fontFamily: 'Courier New, monospace',
    boxShadow: '0 0 40px rgba(180,100,0,0.2)',
  },
  mobilePanel: {
    width: 'min(540px, calc(var(--app-width, 100vw) - 16px))',
    maxHeight: 'calc(var(--app-height, 100dvh) - 12px)',
    padding: '7px 10px 6px',
    gap: 5,
    borderRadius: 10,
    background: 'linear-gradient(180deg, rgba(34,22,10,0.98), rgba(13,10,7,0.98))',
    border: '2px solid rgba(200,128,26,0.75)',
    boxShadow: '0 0 0 1px rgba(255,224,102,0.12), 0 0 28px rgba(0,0,0,0.55)',
    touchAction: 'pan-y',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  mobileHeader: {
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: '#c8801a',
    fontSize: 16,
    letterSpacing: 6,
    fontWeight: 'bold',
  },
  mobileTitle: {
    fontSize: 11,
    letterSpacing: 2,
    color: '#ffb347',
  },
  money: {
    color: '#ffe066',
    fontSize: 22,
    fontWeight: 'bold',
    letterSpacing: 2,
  },
  mobileMoney: {
    fontSize: 14,
    letterSpacing: 1,
    color: '#ffe066',
  },
  hp: {
    color: '#c85050',
    fontSize: 15,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  mobileHp: {
    fontSize: 11,
    letterSpacing: 0.5,
  },
  divider: {
    borderBottom: '1px solid #2a1a08',
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  sectionLabel: {
    color: '#99722f',
    fontSize: 11,
    letterSpacing: 4,
    fontWeight: 'bold',
    margin: '8px 4px 2px',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '10px 4px',
    gap: 16,
    borderBottom: '1px solid #1a1008',
  },
  mobileRow: {
    padding: '4px 2px',
    gap: 6,
    background: 'rgba(255,255,255,0.025)',
    borderBottom: '1px solid rgba(200,128,26,0.16)',
  },
  rowLeft: {
    display: 'flex',
    flexDirection: 'column',
    gap: 3,
    flex: 1,
  },
  rowName: {
    fontSize: 13,
    fontWeight: 'bold',
    letterSpacing: 2,
  },
  mobileRowName: {
    fontSize: 12,
    letterSpacing: 1,
  },
  rowDesc: {
    color: '#777',
    fontSize: 11,
    letterSpacing: 1,
  },
  mobileRowDesc: {
    color: '#b0a088',
    fontSize: 11,
    letterSpacing: 0.3,
  },
  rowRight: {
    display: 'flex',
    alignItems: 'center',
    gap: 14,
    flexShrink: 0,
  },
  mobileRowRight: {
    gap: 5,
  },
  rowPrice: {
    fontSize: 15,
    fontWeight: 'bold',
    letterSpacing: 1,
    minWidth: 72,
    textAlign: 'right',
  },
  mobileRowPrice: {
    fontSize: 12,
    minWidth: 52,
  },
  btn: {
    padding: '6px 14px',
    border: 'none',
    borderRadius: 3,
    fontSize: 11,
    letterSpacing: 3,
    fontFamily: 'Courier New, monospace',
    fontWeight: 'bold',
    cursor: 'pointer',
    minWidth: 72,
  },
  mobileBtn: {
    padding: '0 8px',
    minWidth: 68,
    minHeight: 44,
    fontSize: 11,
    letterSpacing: 1,
    touchAction: 'manipulation',
  },
  closeBtn: {
    border: '1px solid rgba(255,224,102,0.35)',
    borderRadius: 999,
    width: 44,
    height: 44,
    background: 'rgba(255,255,255,0.12)',
    color: '#ffe8a3',
    fontSize: 24,
    lineHeight: 1,
    flexShrink: 0,
    touchAction: 'manipulation',
  },
  btnBuy: {
    background: '#d98d22',
    color: '#000',
  },
  btnCant: {
    background: '#1e1e1e',
    color: '#444',
    cursor: 'default',
  },
  btnOwned: {
    background: '#0e200a',
    color: '#3a6a1a',
    cursor: 'default',
  },
  btnStrong: {
    background: '#0e1a22',
    color: '#556677',
  },
  hint: {
    color: '#6f5a36',
    fontSize: 11,
    letterSpacing: 3,
    textAlign: 'center',
  },
}
