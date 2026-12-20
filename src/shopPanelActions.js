// Desktop chest actions that touch the store and the sound: tap-E quick ammo and the panel's click-to-buy.
// The decisions (tap vs hold, which row) are pure and live in shopMode.js / shopRows.js.
//
// shopRows.js (the item tables) is NOT in the main chunk: it loads with the shop UI. `preloadShopRows()` runs
// when the player walks up to the chest, so by the time hold-E opens the panel `panelRows()` has its rows.
import { useGameStore } from './store'
import { playShopBuy, playDoorDenied } from './sounds'

let rowsMod = null
let rowsLoading = null
export function preloadShopRows() {
  if (rowsMod) return Promise.resolve()
  if (!rowsLoading) rowsLoading = import('./shopRows').then((m) => { rowsMod = m }).catch(() => { rowsLoading = null })
  return rowsLoading
}

export function panelRows(st = useGameStore.getState()) {
  return rowsMod ? rowsMod.buildShopRows(st.shopTab, st) : []
}

// Tap E: one ammo pack for the weapon in hand.
export function quickAmmo() {
  const r = useGameStore.getState().buyAmmoQuick()
  if (r === 'ok') playShopBuy()
  else playDoorDenied()
  return r
}

// Click in the panel: buy / toggle the highlighted row. Returns true when something was bought.
export function buyPanelSelection() {
  const st = useGameStore.getState()
  const row = panelRows(st)[st.shopSel]
  if (!row) return false
  if (row.disabled) { playDoorDenied(); return false }
  const res = rowsMod.buyRow(row, st)
  if (res || row.kind === 'planks') { playShopBuy(); return true }
  playDoorDenied()
  return false
}
