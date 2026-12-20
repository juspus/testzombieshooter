// Supply-chest rows and the small pure helpers around them (no React, no store import: state comes in as an
// argument, actions as an object). Used by components/Shop.jsx (tabbed overlay) and the desktop side panel.
// Prices and numbers come from the same constants the store charges; nothing is copied here.
import { GRENADE } from './grenades'
import { ammoPackFor, CALIBER_LABELS } from './weapons'
import { DEEP_POCKETS_AMMO_PACK_AMOUNT, AK_COST, AK_CLIP, DEAGLE_COST, DEAGLE_CLIP, SHOTGUN_COST, SHOTGUN_CLIP, FLAMETHROWER_COST, FLAMETHROWER_START_AMMO } from './store/weapons'
import { PERK_COSTS, BANDAGE_COST, BANDAGE_HEAL, HELMET_DEFS, BODY_ARMOR_DEFS } from './store/player'
import { STRONG_PLANK_COST, STRONG_HITS_PER_PLANK } from './store/building'

export const SHOP_TABS = ['weapons', 'armor', 'perks']
export const SHOP_TAB_LABELS = { weapons: 'WEAPONS', armor: 'ARMOR', perks: 'PERKS' }

// Guns for sale (the pistol is free and never listed).
const GUNS = [
  { id: 'ak47', name: 'AK-47', desc: `${CALIBER_LABELS.ak47} · auto · ${AK_CLIP} rds`, price: AK_COST },
  { id: 'deagle', name: 'Desert Eagle', desc: `${CALIBER_LABELS.deagle} · 1-shot kill · ${DEAGLE_CLIP} rds`, price: DEAGLE_COST },
  { id: 'shotgun', name: 'Pump Shotgun', desc: `${CALIBER_LABELS.shotgun} · spread · ${SHOTGUN_CLIP} shells`, price: SHOTGUN_COST },
  { id: 'flamethrower', name: 'Flamethrower', desc: `${CALIBER_LABELS.flamethrower} · burn · ${FLAMETHROWER_START_AMMO} fuel`, price: FLAMETHROWER_COST },
]

export const ITEMS = [
  { id: 'ammo_pack', name: 'Ammo Pack', kind: 'item', price: (st) => ammoPackPrice(st), desc: (st) => ammoPackDesc(st) },
  { id: 'grenade', name: 'Frag Grenade', kind: 'item', price: GRENADE.COST, desc: `G · throw · max ${GRENADE.MAX}` },
  { id: 'bandage', name: 'Bandage', kind: 'bandage', price: BANDAGE_COST, desc: `+${BANDAGE_HEAL} HP` },
  ...GUNS.map((g) => ({ ...g, kind: 'item', oneTime: true })),
]

export const HELMETS = Object.entries(HELMET_DEFS).map(([id, def]) => ({
  id,
  name: def.label,
  desc: `+${def.hp} HP${def.visionLimit ? ' · narrow view' : ''}`,
  price: def.cost,
}))

export const BODY_ARMORS = Object.entries(BODY_ARMOR_DEFS).map(([id, def]) => ({
  id,
  name: def.label,
  desc: `+${def.hp} HP${def.speedMultiplier ? ` · ${Math.round(def.speedMultiplier * 100)}% speed` : ''}`,
  price: def.cost,
}))

export const PERKS = [
  { id: 'fast_hands', name: 'Fast Hands', desc: 'Reload −33%', price: PERK_COSTS.fast_hands },
  { id: 'deep_pockets', name: 'Deep Pockets', desc: `Ammo packs +${DEEP_POCKETS_AMMO_PACK_AMOUNT}`, price: PERK_COSTS.deep_pockets },
  { id: 'iron_sights', name: 'Iron Sights', desc: 'Easier headshots', price: PERK_COSTS.iron_sights },
  { id: 'runners_breath', name: "Runner's Breath", desc: 'Speed +15%', price: PERK_COSTS.runners_breath },
  { id: 'carpenter', name: 'Carpenter', desc: 'Boarding −35% time', price: PERK_COSTS.carpenter },
  { id: 'knife_mastery', name: 'Knife Mastery', desc: 'Reach + recovery', price: PERK_COSTS.knife_mastery },
]

// What one Ammo Pack costs for the weapon in hand (flamethrower fuel vs the normal pack).
export function ammoPackPrice(state) {
  return ammoPackFor(state.weapon).cost
}

function ammoPackDesc(state) {
  const pack = ammoPackFor(state.weapon)
  if (state.weapon === 'flamethrower') return `+${pack.amount} fuel`
  return `${CALIBER_LABELS[state.weapon]} · +${state.perks?.deep_pockets ? pack.deepAmount : pack.amount}`
}

const row = (base, status, section = null) => ({
  ...base,
  status,
  section,
  disabled: status !== 'buy' && status !== 'toggleOn' && status !== 'toggleOff',
})

function itemRow(def, st) {
  const price = typeof def.price === 'function' ? def.price(st) : def.price
  const desc = typeof def.desc === 'function' ? def.desc(st) : def.desc
  const base = { id: def.id, kind: def.kind, name: def.name, desc, price }
  const money = st.money ?? 0
  let status
  if (def.oneTime && st.weapon === def.id) status = 'active'
  else if (def.oneTime && st.ownedWeapons?.includes(def.id)) status = 'owned'
  else if ((def.kind === 'bandage' && st.hp >= st.maxHp) || (def.id === 'grenade' && st.grenades >= GRENADE.MAX)) status = 'full'
  else status = money >= price ? 'buy' : 'broke'
  return row(base, status)
}

// The rows of one tab as plain data. state: money, weapon, ownedWeapons, perks, hp, maxHp, helmet, bodyArmor,
// grenades, strongPlanksMode (a store state object works as is).
export function buildShopRows(tab, state) {
  const st = state
  const money = st.money ?? 0
  if (tab === 'armor') {
    const armor = (defs, kind, current, section) => defs.map((d) => {
      const status = current === d.id ? 'equipped' : money >= d.price ? 'buy' : 'broke'
      return row({ id: d.id, kind, name: d.name, desc: d.desc, price: d.price }, status, section)
    })
    return [
      ...armor(HELMETS, 'helmet', st.helmet, 'HEAD ARMOR'),
      ...armor(BODY_ARMORS, 'body', st.bodyArmor, 'BODY ARMOR'),
      row({
        id: 'strong_planks', kind: 'planks', name: 'Strong Planks',
        desc: `€${STRONG_PLANK_COST.toFixed(2)}/plank · ${STRONG_HITS_PER_PLANK} hits`, price: STRONG_PLANK_COST,
      }, st.strongPlanksMode ? 'toggleOn' : 'toggleOff', 'PLANKS'),
    ]
  }
  if (tab === 'perks') {
    return PERKS.map((p) => row(
      { id: p.id, kind: 'perk', name: p.name, desc: p.desc, price: p.price },
      st.perks?.[p.id] ? 'owned' : money >= p.price ? 'buy' : 'broke',
    ))
  }
  return ITEMS.map((d) => itemRow(d, st))
}

// Selection helpers (keyboard). wrapSel wraps both ways; an empty list stays on 0.
export const wrapSel = (i, d, n) => (n > 0 ? (((i + d) % n) + n) % n : 0)
export const rowForDigit = (code) => {
  const m = /^Digit([1-9])$/.exec(code || '')
  return m ? Number(m[1]) - 1 : -1
}
export const nextTab = (tab) => SHOP_TABS[(SHOP_TABS.indexOf(tab) + 1) % SHOP_TABS.length]

// Tap vs hold of a key (E): 'pending' while it is down and short, 'tap' if released before holdMs,
// 'hold' once down for holdMs (a release after that is the same 'hold': already handled).
export function classifyPress(downAt, now, released, holdMs = 300) {
  const held = now - downAt
  if (released) return held < holdMs ? 'tap' : 'hold'
  return held >= holdMs ? 'hold' : 'pending'
}

// Buy / toggle one row; returns whatever the store action returns.
export function buyRow(row, actions) {
  switch (row.kind) {
    case 'bandage': return actions.buyBandage()
    case 'helmet': return actions.buyHelmet(row.id)
    case 'body': return actions.buyBodyArmor(row.id)
    case 'perk': return actions.buyPerk(row.id)
    case 'planks': return actions.toggleStrongPlanksMode()
    default: return actions.buyItem(row.id)
  }
}
