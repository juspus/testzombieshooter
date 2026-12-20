import { useMemo } from 'react'
import { useGameStore } from '../store'
import { isPanelShop } from '../shopMode'
import { SHOP_TABS, SHOP_TAB_LABELS, buildShopRows } from '../shopRows'

// Desktop supply-chest side panel (hold E at the chest). A narrow column on the right, no backdrop, never takes
// the pointer: the player keeps the mouse lock, walks and looks while it is open. Keys live in
// player/usePlayerInput (wheel / 1-9 select, Q tab, E / Esc close) and the click in usePlayerFiring.
const MARKED = ['active', 'equipped']
const NO_PRICE = ['owned', 'active', 'equipped']
const STATUS_WORD = { owned: 'OWNED', active: 'ACTIVE', equipped: 'EQUIPPED', full: 'FULL', toggleOn: 'ON', toggleOff: 'OFF' }

function nameColor(row) {
  if (MARKED.includes(row.status) || row.status === 'owned') return '#6aaa4a'
  if (row.status === 'toggleOn') return '#aaccee'
  if (row.status === 'broke') return '#8a7a66'
  return '#ddd'
}
function priceColor(row) {
  if (row.status === 'full') return '#6aaa4a'
  if (row.status === 'broke') return '#cc5533'
  if (row.status === 'toggleOn') return '#778899'
  return '#ffe066'
}

export default function ShopPanel() {
  const visible = useGameStore(isPanelShop)
  const shopTab = useGameStore((s) => s.shopTab)
  const shopSel = useGameStore((s) => s.shopSel)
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

  const rows = useMemo(
    () => (visible ? buildShopRows(shopTab, { money, weapon, ownedWeapons, perks, hp, maxHp, helmet, bodyArmor, grenades, strongPlanksMode }) : []),
    [visible, shopTab, money, weapon, ownedWeapons, perks, hp, maxHp, helmet, bodyArmor, grenades, strongPlanksMode],
  )

  if (!visible) return null
  return (
    <div style={S.root} data-testid="shop-panel" aria-hidden="true">
      <div style={S.header}>
        <span style={S.title}>SUPPLY CHEST</span>
        <span style={S.money}>€{money.toFixed(2)}</span>
      </div>
      <div style={S.tabs}>
        {SHOP_TABS.map((t) => (
          <span key={t} style={{ ...S.tab, ...(t === shopTab ? S.tabOn : null) }}>{SHOP_TAB_LABELS[t]}</span>
        ))}
        <span style={S.tabKey}>Q</span>
      </div>
      <div style={S.list}>
        {rows.slice(0, 9).map((row, i) => {
          const sel = i === shopSel
          const dim = row.disabled && !['owned', 'active', 'equipped', 'toggleOn', 'toggleOff', 'buy'].includes(row.status)
          return (
            <div key={row.kind + row.id} data-sel={sel ? '1' : '0'} style={{ ...S.row, ...(sel ? S.rowSel : null), opacity: dim ? 0.6 : 1 }}>
              <span style={S.num}>{i + 1}</span>
              <span style={S.left}>
                <span style={{ ...S.name, color: nameColor(row) }}>{row.name}</span>
                <span style={S.desc}>{row.desc}</span>
              </span>
              <span style={{ ...S.price, color: priceColor(row) }}>
                {NO_PRICE.includes(row.status) || row.status === 'full' || row.status === 'toggleOn' || row.status === 'toggleOff'
                  ? (STATUS_WORD[row.status] ?? '')
                  : `€${row.price.toFixed(2)}`}
              </span>
            </div>
          )
        })}
      </div>
      <div style={S.hint}>Wheel / 1-9 select · Click buy · E close</div>
    </div>
  )
}

const FS = (n) => `max(var(--ui-fs-min), ${n}px)`
const S = {
  root: {
    position: 'fixed', right: 16, top: '42%', transform: 'translateY(-50%)', width: 330, zIndex: 12,
    pointerEvents: 'none', display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 10px 8px',
    background: 'rgba(10,8,4,0.82)', border: '1px solid #5a3a10', borderRadius: 8,
    fontFamily: 'Courier New, monospace', boxShadow: '0 0 24px rgba(180,100,0,0.18)',
  },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' },
  title: { color: '#c8801a', fontSize: FS(12), letterSpacing: 4, fontWeight: 'bold' },
  money: { color: '#ffe066', fontSize: FS(16), fontWeight: 'bold', letterSpacing: 1 },
  tabs: { display: 'flex', alignItems: 'center', gap: 6, borderBottom: '1px solid #2a1a08', paddingBottom: 4 },
  tab: { color: '#6f5a36', fontSize: FS(11), letterSpacing: 2, padding: '2px 4px' },
  tabOn: { color: '#ffb347', borderBottom: '2px solid #c8801a' },
  tabKey: {
    marginLeft: 'auto', color: '#ffe8a3', fontSize: FS(11), border: '1px solid #5a3a10', borderRadius: 3,
    padding: '0 5px', letterSpacing: 0,
  },
  list: { display: 'flex', flexDirection: 'column', gap: 2 },
  row: { display: 'flex', alignItems: 'center', gap: 8, padding: '4px 6px', border: '1px solid transparent', borderRadius: 4 },
  rowSel: { background: 'rgba(217,141,34,0.2)', border: '1px solid #d98d22' },
  num: { color: '#99722f', fontSize: FS(11), fontWeight: 'bold', width: 10, textAlign: 'center' },
  left: { display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 },
  name: { fontSize: FS(12), fontWeight: 'bold', letterSpacing: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  desc: { color: '#a89878', fontSize: FS(11), letterSpacing: 0.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
  price: { fontSize: FS(13), fontWeight: 'bold', letterSpacing: 1, flexShrink: 0, textAlign: 'right' },
  hint: { color: '#8a7048', fontSize: FS(11), letterSpacing: 0, textAlign: 'center', borderTop: '1px solid #2a1a08', paddingTop: 5 },
}
