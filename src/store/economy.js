// Money, the shop, and the pay rules: kill money, wave reward and the wave-clear bonus summary.
import { modifierBonus } from '../modifiers'
import * as WR from '../weaponRules'
import { WEAPONS, ammoPackFor } from '../weapons'
import { isSelfDowned } from './shared'

export const WAVE_REWARD = 15
export const ZOMBIE_KILL_REWARD = 1
export const HEADSHOT_KILL_BONUS = 0.5
export const KNIFE_KILL_BONUS = 2
export const NO_PLANK_LOSS_BONUS = 10
export const FAST_CLEAR_BONUS = 8
export const fastClearParForWave = (wave) => 10 + wave * 2

// ── Wave 3 "Power-ups" helpers ───────────────────────────────────────────────
// Money paid on each kill: base reward + headshot / knife bonus (x2 under Double Money).
// The wave-clear base reward and wave bonuses (no-planks-lost, fast clear, modifier)
// are paid in nextWave and NOT doubled.
export function killMoney(source, isHeadshot) {
  return ZOMBIE_KILL_REWARD
    + (source === 'gun' && isHeadshot ? HEADSHOT_KILL_BONUS : 0)
    + (source === 'knife' ? KNIFE_KILL_BONUS : 0)
}

export function buildWaveBonusSummary({ wave, waveKills, waveHeadshots, waveKnifeKills, wavePlanksLost, waveStartPlanks, waveElapsed, modifier = null }) {
  const fastClearPar = fastClearParForWave(wave)
  const headshots = waveHeadshots * HEADSHOT_KILL_BONUS
  const knifeKills = waveKnifeKills * KNIFE_KILL_BONUS
  const noPlanksLost = waveStartPlanks > 0 && wavePlanksLost === 0 ? NO_PLANK_LOSS_BONUS : 0
  const fastClear = waveElapsed > 0 && waveElapsed <= fastClearPar ? FAST_CLEAR_BONUS : 0
  const modBonus = modifierBonus(modifier)   // Wave 3 modifier waves pay extra
  return {
    base: WAVE_REWARD,
    kills: waveKills * ZOMBIE_KILL_REWARD,
    headshots,
    knifeKills,
    noPlanksLost,
    fastClear,
    modifier,
    modifierBonus: modBonus,
    // Kills / headshots / knife were paid on each kill; `total` is what nextWave pays on top of base.
    total: noPlanksLost + fastClear + modBonus,
    elapsed: waveElapsed,
    fastClearPar,
    headshotsCount: waveHeadshots,
    knifeKillsCount: waveKnifeKills,
    planksLost: wavePlanksLost,
    startPlanks: waveStartPlanks,
  }
}

// What every "close the shop" reset spreads into its setState (wave / run / director / net resets).
export const SHOP_CLOSED = { shopOpen: false, shopMode: null }

// Money and the shop: state, openShop / closeShop, buyItem, the supply-chest proximity flag.
export const createEconomySlice = (set, get) => ({
  money: 10,

  shopOpen: false,
  shopMode: null,       // 'panel' (desktop side panel, keeps pointer lock) | 'full' (overlay) | null
  shopTab: 'weapons',   // 'weapons' | 'armor' | 'perks' (src/shopRows.js SHOP_TABS); kept between opens
  shopSel: 0,           // highlighted row of the current tab (keyboard)
  shopFlash: null,      // { n, text, ok } last quick-buy result; n counts up so a repeat re-triggers the HUD flash
  nearChest: false,

  openShop: (mode = 'full') => { if (!isSelfDowned(get())) set({ shopOpen: true, shopMode: mode, shopSel: 0 }) },
  closeShop: () => set({ ...SHOP_CLOSED }),
  setShopTab: (tab) => set({ shopTab: tab, shopSel: 0 }),
  setShopSel: (i) => set({ shopSel: i }),
  moveShopSel: (d, n) => set((s) => ({ shopSel: n > 0 ? (((s.shopSel + d) % n) + n) % n : 0 })),

  // Tap-E quick ammo: one ammo pack, no menu. 'ok' | 'broke' ('full' is reserved: ammo packs have no
  // reserve cap today, buyItem only fails on money).
  buyAmmoQuick: () => {
    const ok = get().buyItem('ammo_pack')
    const result = ok ? 'ok' : 'broke'
    set((s) => ({ shopFlash: { n: (s.shopFlash?.n ?? 0) + 1, text: ok ? '+AMMO' : 'NO MONEY', ok } }))
    return result
  },

  buyItem: (itemId) => {
    const { money, weapon, reserveBullets, perks, ownedWeapons } = get()
    // Helper: save current weapon state then equip a newly bought weapon
    // (Shares giveWeapon with the Mystery Box; guns are never dropped during a run.)
    const buyWeapon = (id, cost, clip, startReserve = 0) => {
      if (ownedWeapons.includes(id) || money < cost) return false
      set({ money: money - cost, ...WR.giveWeapon(get(), id, { reserve: startReserve }) })
      return true
    }
    // Shop guns: any registry weapon with a price (ak47, deagle, shotgun, flamethrower).
    const shopGun = WEAPONS[itemId]
    if (shopGun && shopGun.cost != null) return buyWeapon(itemId, shopGun.cost, shopGun.clip, shopGun.buyReserve)
    if (itemId === 'grenade') return get().buyGrenade()
    if (itemId === 'ammo_pack') {
      const pack = ammoPackFor(weapon)
      if (money < pack.cost) return false
      const amount = perks.deep_pockets ? pack.deepAmount : pack.amount
      set({ money: money - pack.cost, reserveBullets: reserveBullets + amount })
      return true
    }
    return false
  },

  setNearChest: (v) => set({ nearChest: v }),
})
