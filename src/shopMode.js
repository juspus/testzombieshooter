// Panel vs full shop: which reads of `shopOpen` mean "any shop" and which mean "the full overlay".
// Pure (state in, answer out) so every site decides the same way and a test can pin it.
//
//   shopMode 'full'  : the tabbed overlay (touch USE button). The cursor is released, the world is frozen
//                      for the player (no walking, no looking), nothing else takes input.
//   shopMode 'panel' : the desktop side column (hold E at the chest). The pointer lock stays, the player
//                      keeps walking and looking, only shooting / throwing / weapon switching are off.
export const SHOP_TABS = ['weapons', 'armor', 'perks']
export const nextTab = (tab) => SHOP_TABS[(SHOP_TABS.indexOf(tab) + 1) % SHOP_TABS.length]
// Digit1..Digit9 -> row index 0..8, -1 for any other key.
export const rowForDigit = (code) => {
  const m = /^Digit([1-9])$/.exec(code || '')
  return m ? Number(m[1]) - 1 : -1
}

export const isShopOpen = (s) => !!s.shopOpen
export const isPanelShop = (s) => !!s.shopOpen && s.shopMode === 'panel'
export const isFullShop = (s) => !!s.shopOpen && s.shopMode !== 'panel'

// Player.jsx frame loop: the full overlay freezes the player, the panel does not.
export const shopBlocksMovement = isFullShop
// The mouse cursor is released / re-taken only for the full overlay.
export const shopFreesCursor = isFullShop
// Guns, knife, grenades, weapon switch, the Mail keys and the door / box / window E use stay off for any shop.
export const shopBlocksActions = isShopOpen
// "Click to resume" banner, the P pause key and the pointer-lock decision only treat the full overlay as a menu.
export const shopCountsAsMenu = isFullShop

// Tap vs hold of a key (E): 'pending' while it is down and short, 'tap' if released before holdMs,
// 'hold' once down for holdMs (a release after that is the same 'hold': already handled).
export function classifyPress(downAt, now, released, holdMs = 300) {
  const held = now - downAt
  if (released) return held < holdMs ? 'tap' : 'hold'
  return held >= holdMs ? 'hold' : 'pending'
}

// Tap vs hold E at the chest. `armedAt` is performance.now() of the keydown (0 = not armed).
// 'none' (not armed) | 'wait' (still short, key still down) | 'panel' (hold) | 'ammo' (tap).
// A release after the hold time without the frame having seen it also opens the panel.
export function chestPressAction(armedAt, now, released, holdMs = 300) {
  if (!armedAt) return 'none'
  const c = classifyPress(armedAt, now, released, holdMs)
  if (c === 'pending') return 'wait'
  return c === 'tap' ? 'ammo' : 'panel'
}
