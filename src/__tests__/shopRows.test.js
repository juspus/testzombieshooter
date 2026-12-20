import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../profilePersistence', () => ({ persistProfile: vi.fn() }))

import { useGameStore } from '../store'
import { GRENADE } from '../grenades'
import {
  SHOP_TABS, buildShopRows, wrapSel, rowForDigit, classifyPress, nextTab, buyRow, ammoPackPrice,
} from '../shopRows'

const base = {
  money: 1000, weapon: 'pistol', ownedWeapons: ['pistol'], perks: {}, hp: 10, maxHp: 20,
  helmet: null, bodyArmor: null, grenades: 0, strongPlanksMode: false,
}
const byId = (rows, id) => rows.find((r) => r.id === id)

describe('buildShopRows', () => {
  it('weapons tab: quick consumables first, then guns', () => {
    const rows = buildShopRows('weapons', base)
    expect(rows.map((r) => r.id)).toEqual(['ammo_pack', 'grenade', 'bandage', 'ak47', 'deagle', 'shotgun', 'flamethrower'])
    expect(rows.map((r) => r.kind)).toEqual(['item', 'item', 'bandage', 'item', 'item', 'item', 'item'])
    expect(byId(rows, 'ak47')).toMatchObject({ name: 'AK-47', price: 270, status: 'buy', disabled: false })
    expect(byId(rows, 'deagle').price).toBe(700)
  })

  it('marks owned, active and broke guns', () => {
    const rows = buildShopRows('weapons', { ...base, money: 100, weapon: 'ak47', ownedWeapons: ['pistol', 'ak47', 'shotgun'] })
    expect(byId(rows, 'ak47')).toMatchObject({ status: 'active', disabled: true })
    expect(byId(rows, 'shotgun')).toMatchObject({ status: 'owned', disabled: true })
    expect(byId(rows, 'deagle')).toMatchObject({ status: 'broke', disabled: true })
  })

  it('ammo pack: normal price, Deep Pockets amount, flamethrower fuel price', () => {
    const plain = byId(buildShopRows('weapons', base), 'ammo_pack')
    expect(plain.price).toBe(10)
    expect(plain.desc).toContain('+20')
    const deep = byId(buildShopRows('weapons', { ...base, perks: { deep_pockets: true } }), 'ammo_pack')
    expect(deep.desc).toContain('+30')
    const fuel = byId(buildShopRows('weapons', { ...base, weapon: 'flamethrower' }), 'ammo_pack')
    expect(fuel.price).toBe(100)
    expect(fuel.desc).toBe('+1000 fuel')
    expect(ammoPackPrice({ weapon: 'flamethrower' })).toBe(100)
    expect(ammoPackPrice({ weapon: 'ak47' })).toBe(10)
    expect(byId(buildShopRows('weapons', { ...base, money: 5 }), 'ammo_pack').status).toBe('broke')
  })

  it('bandage and grenade go full', () => {
    let rows = buildShopRows('weapons', { ...base, hp: 20, grenades: GRENADE.MAX })
    expect(byId(rows, 'bandage')).toMatchObject({ status: 'full', disabled: true })
    expect(byId(rows, 'grenade')).toMatchObject({ status: 'full', disabled: true, price: GRENADE.COST })
    rows = buildShopRows('weapons', { ...base, money: 1 })
    expect(byId(rows, 'bandage').status).toBe('broke')
  })

  it('armor tab: helmets, body armor, planks toggle', () => {
    const rows = buildShopRows('armor', { ...base, money: 90, helmet: 'bike_helmet' })
    expect(rows.map((r) => r.kind)).toEqual(['helmet', 'helmet', 'helmet', 'body', 'body', 'body', 'planks'])
    expect(byId(rows, 'bike_helmet')).toMatchObject({ status: 'equipped', disabled: true })
    expect(byId(rows, 'military_helmet')).toMatchObject({ status: 'broke', disabled: true })
    expect(byId(rows, 'biker_jacket')).toMatchObject({ status: 'buy', price: 60 })
    expect(byId(rows, 'strong_planks')).toMatchObject({ status: 'toggleOff', disabled: false, price: 20 })
    const on = byId(buildShopRows('armor', { ...base, strongPlanksMode: true }), 'strong_planks')
    expect(on.status).toBe('toggleOn')
  })

  it('perks tab', () => {
    const rows = buildShopRows('perks', { ...base, money: 80, perks: { fast_hands: true } })
    expect(rows).toHaveLength(6)
    expect(byId(rows, 'fast_hands')).toMatchObject({ kind: 'perk', status: 'owned', disabled: true })
    expect(byId(rows, 'deep_pockets').status).toBe('buy')
    expect(byId(rows, 'runners_breath').status).toBe('broke')
  })
})

describe('helpers', () => {
  it('wrapSel wraps and handles empty', () => {
    expect(wrapSel(0, -1, 5)).toBe(4)
    expect(wrapSel(4, 1, 5)).toBe(0)
    expect(wrapSel(2, 1, 5)).toBe(3)
    expect(wrapSel(3, 0, 0)).toBe(0)
  })
  it('rowForDigit', () => {
    expect(rowForDigit('Digit1')).toBe(0)
    expect(rowForDigit('Digit9')).toBe(8)
    expect(rowForDigit('Digit0')).toBe(-1)
    expect(rowForDigit('KeyE')).toBe(-1)
    expect(rowForDigit(undefined)).toBe(-1)
  })
  it('classifyPress', () => {
    expect(classifyPress(1000, 1299, true)).toBe('tap')
    expect(classifyPress(1000, 1300, true)).toBe('hold')
    expect(classifyPress(1000, 1299, false)).toBe('pending')
    expect(classifyPress(1000, 1300, false)).toBe('hold')
    expect(classifyPress(1000, 1150, true, 100)).toBe('hold')
  })
  it('nextTab cycles', () => {
    expect(nextTab('weapons')).toBe('armor')
    expect(nextTab('perks')).toBe('weapons')
    expect(SHOP_TABS).toEqual(['weapons', 'armor', 'perks'])
  })
  it('buyRow dispatches by kind', () => {
    const a = { buyItem: vi.fn(() => 1), buyBandage: vi.fn(() => 2), buyHelmet: vi.fn(() => 3), buyBodyArmor: vi.fn(() => 4), buyPerk: vi.fn(() => 5), toggleStrongPlanksMode: vi.fn(() => 6) }
    expect(buyRow({ kind: 'item', id: 'ak47' }, a)).toBe(1)
    expect(a.buyItem).toHaveBeenCalledWith('ak47')
    expect(buyRow({ kind: 'bandage', id: 'bandage' }, a)).toBe(2)
    expect(buyRow({ kind: 'helmet', id: 'bike_helmet' }, a)).toBe(3)
    expect(a.buyHelmet).toHaveBeenCalledWith('bike_helmet')
    expect(buyRow({ kind: 'body', id: 'biker_jacket' }, a)).toBe(4)
    expect(buyRow({ kind: 'perk', id: 'fast_hands' }, a)).toBe(5)
    expect(a.buyPerk).toHaveBeenCalledWith('fast_hands')
    expect(buyRow({ kind: 'planks', id: 'strong_planks' }, a)).toBe(6)
  })
})

describe('shop store state', () => {
  beforeEach(() => { useGameStore.getState().startGame(); useGameStore.setState({ phase: 'playing' }) })

  it('openShop / closeShop / tab and selection', () => {
    const st = () => useGameStore.getState()
    st().openShop()
    expect(st()).toMatchObject({ shopOpen: true, shopMode: 'full', shopSel: 0 })
    st().setShopTab('perks')
    st().setShopSel(3)
    st().closeShop()
    expect(st()).toMatchObject({ shopOpen: false, shopMode: null, shopTab: 'perks' })
    st().openShop('panel')
    expect(st()).toMatchObject({ shopOpen: true, shopMode: 'panel', shopSel: 0, shopTab: 'perks' })
    st().setShopSel(2)
    st().setShopTab('armor')
    expect(st().shopSel).toBe(0)
    st().moveShopSel(-1, 4)
    expect(st().shopSel).toBe(3)
    st().moveShopSel(1, 4)
    expect(st().shopSel).toBe(0)
  })

  it('buyAmmoQuick: ok, broke, flash counter', () => {
    const st = () => useGameStore.getState()
    useGameStore.setState({ money: 25, reserveBullets: 0, shopFlash: null })
    expect(st().buyAmmoQuick()).toBe('ok')
    expect(st().money).toBe(15)
    expect(st().reserveBullets).toBeGreaterThan(0)
    expect(st().shopFlash).toEqual({ n: 1, text: '+AMMO', ok: true })
    useGameStore.setState({ money: 0 })
    expect(st().buyAmmoQuick()).toBe('broke')
    expect(st().shopFlash).toEqual({ n: 2, text: 'NO MONEY', ok: false })
  })

  it('hitPlayer closes the panel shop but not the full shop', () => {
    const st = () => useGameStore.getState()
    useGameStore.setState({ hp: 20, maxHp: 20 })
    st().openShop('full')
    st().hitPlayer(1)
    expect(st()).toMatchObject({ shopOpen: true, shopMode: 'full' })
    st().openShop('panel')
    st().hitPlayer(0)
    expect(st().shopOpen).toBe(true)
    st().hitPlayer(1)
    expect(st()).toMatchObject({ shopOpen: false, shopMode: null })
  })
})
