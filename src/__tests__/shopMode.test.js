import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../profilePersistence', () => ({ persistProfile: vi.fn() }))

import { useGameStore } from '../store'
import {
  isShopOpen, isPanelShop, isFullShop, shopBlocksMovement, shopFreesCursor, shopBlocksActions, shopCountsAsMenu,
  chestPressAction, classifyPress,
} from '../shopMode'
import { decideUnlock } from '../pointerLock'
import { panelRows, preloadShopRows } from '../shopPanelActions'
import { wrapSel } from '../shopRows'

const closed = { shopOpen: false, shopMode: null }
const panel = { shopOpen: true, shopMode: 'panel' }
const full = { shopOpen: true, shopMode: 'full' }

describe('panel vs full shop decisions', () => {
  it('closed: nothing is blocked', () => {
    for (const f of [isShopOpen, isPanelShop, isFullShop, shopBlocksMovement, shopFreesCursor, shopBlocksActions, shopCountsAsMenu]) {
      expect(f(closed)).toBe(false)
    }
  })

  it('panel: the player still moves and the cursor stays locked, but actions are off', () => {
    expect(isPanelShop(panel)).toBe(true)
    expect(shopBlocksMovement(panel)).toBe(false)
    expect(shopFreesCursor(panel)).toBe(false)
    expect(shopCountsAsMenu(panel)).toBe(false)
    expect(shopBlocksActions(panel)).toBe(true)
  })

  it('full overlay (and a mode-less open) freezes the player and frees the cursor', () => {
    for (const s of [full, { shopOpen: true, shopMode: null }]) {
      expect(isFullShop(s)).toBe(true)
      expect(shopBlocksMovement(s)).toBe(true)
      expect(shopFreesCursor(s)).toBe(true)
      expect(shopCountsAsMenu(s)).toBe(true)
      expect(shopBlocksActions(s)).toBe(true)
    }
  })

  it('an unexpected unlock with the panel open is decided like play (pause), the full overlay stays none', () => {
    const base = { phase: 'playing' }
    expect(decideUnlock({ ...base, shopOpen: isFullShop(panel) })).toBe('pause')
    expect(decideUnlock({ ...base, shopOpen: isFullShop(full) })).toBe('none')
  })
})

describe('chestPressAction (tap vs hold E)', () => {
  it('not armed -> none', () => {
    expect(chestPressAction(0, 1000, true)).toBe('none')
    expect(chestPressAction(0, 1000, false)).toBe('none')
  })
  it('key still down: wait, then panel at 300 ms', () => {
    expect(chestPressAction(1000, 1100, false)).toBe('wait')
    expect(chestPressAction(1000, 1299, false)).toBe('wait')
    expect(chestPressAction(1000, 1300, false)).toBe('panel')
  })
  it('released before 300 ms is the quick ammo tap', () => {
    expect(chestPressAction(1000, 1050, true)).toBe('ammo')
    expect(chestPressAction(1000, 1299, true)).toBe('ammo')
  })
  it('released after the hold time still opens the panel (a stalled frame never loses a hold)', () => {
    expect(chestPressAction(1000, 1300, true)).toBe('panel')
    expect(chestPressAction(1000, 2500, true)).toBe('panel')
  })
  it('classifyPress is the same one shopRows exposes', async () => {
    const rows = await import('../shopRows')
    expect(rows.classifyPress).toBe(classifyPress)
  })
})

describe('panel rows and selection', () => {
  beforeEach(async () => {
    await preloadShopRows()
    useGameStore.setState({ money: 500, weapon: 'pistol', shopTab: 'weapons', shopSel: 0, ...closed })
  })
  it('panelRows follows the store tab and fits the 1-9 digit keys', () => {
    for (const tab of ['weapons', 'armor', 'perks']) {
      useGameStore.setState({ shopTab: tab })
      const n = panelRows().length
      expect(n).toBeGreaterThan(0)
      expect(n).toBeLessThanOrEqual(9)
    }
  })
  it('wheel selection wraps through the rows', () => {
    const n = panelRows().length
    useGameStore.getState().openShop('panel')
    useGameStore.getState().moveShopSel(-1, n)
    expect(useGameStore.getState().shopSel).toBe(n - 1)
    useGameStore.getState().moveShopSel(1, n)
    expect(useGameStore.getState().shopSel).toBe(wrapSel(n - 1, 1, n))
  })
  it('hitPlayer closes the panel but not the full overlay', () => {
    useGameStore.setState({ phase: 'playing', hp: 20, maxHp: 20 })
    useGameStore.getState().openShop('full')
    useGameStore.getState().hitPlayer(1)
    expect(useGameStore.getState().shopOpen).toBe(true)
    useGameStore.getState().openShop('panel')
    useGameStore.getState().hitPlayer(1)
    expect(useGameStore.getState().shopOpen).toBe(false)
  })
})
