// Input: pointer lock, the shop's cursor release, keyboard, wheel weapon switch, and the mobile buttons.
// Moved verbatim out of components/Player.jsx.
import { useEffect, useRef, useCallback } from 'react'
import { useGameStore } from '../store'
import { getSettings } from '../settings'
import { reloadTimeForPerks, playReloadFor, LOOK_SENSITIVITY } from './constants'
import { pauseGame, usePauseUi } from '../pause'
import {
  LOCK_PHASES, lockPointer, releaseLock, registerLockTarget, consumeExpectedRelease, decideUnlock,
  isTouchPrimary, setLockLost,
} from '../pointerLock'
import { isPanelShop, isFullShop, chestPressAction } from '../shopMode'
import { nextTab, rowForDigit } from '../shopMode'
import { panelRows, quickAmmo } from '../shopPanelActions'

// The lock went away and we did not ask for it (Esc, the browser, alt-tab): pause where the world can be
// frozen, otherwise leave a "Click to resume" banner. See pointerLock.decideUnlock.
function onLockLost() {
  const st = useGameStore.getState()
  // The side panel keeps the lock, so losing it means the player left the game window (Esc, alt-tab): close
  // the panel and decide as in play. Only the full overlay counts as a menu for the decision.
  if (isPanelShop(st)) st.closeShop()
  const guest = !!st.mpConnected && st.mpRole === 'guest'
  const action = decideUnlock({
    expected: consumeExpectedRelease(),
    hidden: typeof document !== 'undefined' && document.hidden,
    touch: isTouchPrimary(),
    phase: st.phase,
    menuOpen: !!usePauseUi.getState().menu,
    shopOpen: isFullShop(st),
    paused: st.paused,
    directorFrozen: !!(st.director?.active && st.director.role !== 'defender'),
    guest,
    versusLive: st.runMode === 'versus' && !!st.versus?.linked,
  })
  if (action === 'pause' && pauseGame()) return
  if (action !== 'none') setLockLost(true)
}

export default function usePlayerInput(P) {
  const {
    gl,
    phase,
    shopOpen,
    shopMode,
    pausedRef,
    shopOpenRef,
    shopFullRef,
    chestPressRef,
    selfStatusRef,
    reviveNearRef,
    nearChestRef,
    weaponRef,
    activeItemRef,
    perksRef,
    yaw,
    pitch,
    keys,
    locked,
    reloadTimer,
  } = P

  const toggleItem = useGameStore((s) => s.toggleItem)

  const beginReload = useGameStore((s) => s.beginReload)

  const openShop = useGameStore((s) => s.openShop)
  const closeShop = useGameStore((s) => s.closeShop)

  const ownedWeapons = useGameStore((s) => s.ownedWeapons)
  const switchWeapon = useGameStore((s) => s.switchWeapon)

  const ownedWeaponsRef = useRef(ownedWeapons)

  useEffect(() => { ownedWeaponsRef.current = ownedWeapons }, [ownedWeapons])

  const requestLock = useCallback(() => {
    if (LOCK_PHASES.has(phase) && !shopFullRef.current) lockPointer({ el: gl.domElement })
  }, [phase, gl, shopFullRef])

  useEffect(() => registerLockTarget(gl.domElement), [gl])

  // Sync the shop refs and manage pointer lock: the FULL shop overlay frees the cursor, and
  // closing it re-locks if we had the lock going in (never true on touch). The desktop side panel
  // keeps the lock, so it neither releases nor re-locks.
  // Not on Escape: it's the browser's own unlock key, and on Windows Chrome
  // re-handles that same press after we re-lock, leaving the mouse half-locked.
  const relockAfterShopRef = useRef(false)
  useEffect(() => {
    shopOpenRef.current = shopOpen
    const full = shopOpen && shopMode !== 'panel'
    shopFullRef.current = full
    chestPressRef.current = 0
    if (full) {
      // Only ever set here: this re-runs when requestLock changes (phase), by
      // which point the lock is already released.
      if (locked.current) relockAfterShopRef.current = true
      releaseLock()
    } else if (relockAfterShopRef.current) {
      relockAfterShopRef.current = false
      requestLock()
    }
  }, [shopOpen, shopMode, requestLock, locked, shopOpenRef, shopFullRef, chestPressRef])

  useEffect(() => {
    const onLockChange = () => {
      locked.current = document.pointerLockElement === gl.domElement
      if (locked.current) setLockLost(false)
      else onLockLost()
    }
    const onMouseMove = (e) => {
      if (!locked.current || pausedRef.current) return
      yaw.current -= e.movementX * LOOK_SENSITIVITY * getSettings().lookSensitivity
      pitch.current -= e.movementY * LOOK_SENSITIVITY * getSettings().lookSensitivity
      pitch.current = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, pitch.current))
    }
    const onKeyDown = (e) => {
      keys.current[e.code] = true
      if (e.code === 'Escape' && shopOpenRef.current) {
        relockAfterShopRef.current = false
        closeShop()
        return
      }
      if (e.code === 'KeyE') {
        if (e.repeat) return   // a held E must not close the panel it just opened
        if (shopOpenRef.current) { closeShop(); return }
        if (selfStatusRef.current !== 'alive' || reviveNearRef.current) return
        if (nearChestRef.current) {
          // Desktop: tap = one ammo pack, hold = the side panel (resolved on keyup / in the frame step).
          // Touch-primary keeps the old behaviour: the full overlay.
          if (isTouchPrimary()) openShop()
          else if (!pausedRef.current) chestPressRef.current = e.timeStamp || performance.now()   // the event's own time: a slow frame cannot turn a tap into a hold
          return
        }
      }
      const shopState = shopOpenRef.current ? useGameStore.getState() : null
      if (shopState && isPanelShop(shopState)) {
        // Side panel keys: 1-9 pick a row, Q switches tab. Nothing else reads the digits then.
        if (e.code === 'KeyQ') { if (!e.repeat) shopState.setShopTab(nextTab(shopState.shopTab)); return }
        const i = rowForDigit(e.code)
        if (i >= 0) {
          if (i < panelRows(shopState).length) shopState.setShopSel(i)
          return
        }
      }
      if (e.code === 'KeyQ' && !shopOpenRef.current) {
        toggleItem()
        return
      }
      if (e.code === 'KeyR' && !shopFullRef.current && activeItemRef.current === 'gun' && beginReload()) {
        reloadTimer.current = reloadTimeForPerks(perksRef.current, weaponRef.current)
        playReloadFor(weaponRef.current)
      }
    }
    const onKeyUp = (e) => {
      keys.current[e.code] = false
      if (e.code === 'KeyE' && chestPressRef.current) {
        // Released: a short press is the quick ammo buy; one past the hold time that the frame step has not
        // seen yet (a stalled frame) still opens the panel. The release that ends a hold never closes it.
        const act = chestPressAction(chestPressRef.current, e.timeStamp || performance.now(), true)
        chestPressRef.current = 0
        if (act === 'ammo') {
          if (selfStatusRef.current === 'alive' && !reviveNearRef.current && nearChestRef.current && !shopOpenRef.current) quickAmmo()
        } else if (act === 'panel') {
          if (nearChestRef.current && !shopOpenRef.current) openShop('panel')
        }
      }
    }

    const onWheel = (e) => {
      if (pausedRef.current) return
      if (shopOpenRef.current) {
        const st = useGameStore.getState()
        if (isPanelShop(st)) st.moveShopSel(e.deltaY > 0 ? 1 : -1, panelRows(st).length)
        return
      }
      if (!locked.current) return
      const weapons = ownedWeaponsRef.current
      if (weapons.length <= 1) return
      const idx = weapons.indexOf(weaponRef.current)
      const dir = e.deltaY > 0 ? 1 : -1
      const next = (idx + dir + weapons.length) % weapons.length
      switchWeapon(weapons[next])
    }

    document.addEventListener('pointerlockchange', onLockChange)
    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('keyup', onKeyUp)
    document.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      document.removeEventListener('pointerlockchange', onLockChange)
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('keyup', onKeyUp)
      document.removeEventListener('wheel', onWheel)
    }
  }, [gl, switchWeapon, activeItemRef, beginReload, chestPressRef, closeShop, keys, locked, nearChestRef, openShop, pausedRef, perksRef, pitch, reloadTimer, reviveNearRef, selfStatusRef, shopFullRef, shopOpenRef, toggleItem, weaponRef, yaw])

  function mobileButtons(mobilePressed, downed) {
    if (mobilePressed.interact) {
      if (shopOpenRef.current) {
        closeShop()
        shopOpenRef.current = false
        shopFullRef.current = false
      } else if (!downed && !reviveNearRef.current && nearChestRef.current) {
        openShop()
        shopOpenRef.current = true
        shopFullRef.current = true
      }
    }

    if (mobilePressed.swap && !shopOpenRef.current) {
      toggleItem()
    }

    // Mobile has no scroll wheel: the ⇄ button cycles through the carried guns.
    if (mobilePressed.cycle && !shopOpenRef.current) {
      const weapons = ownedWeaponsRef.current
      if (weapons.length > 1) {
        switchWeapon(weapons[(weapons.indexOf(weaponRef.current) + 1) % weapons.length])
        if (activeItemRef.current === 'knife') toggleItem()
      }
    }

    if (mobilePressed.reload && !shopOpenRef.current && activeItemRef.current === 'gun' && beginReload()) {
      reloadTimer.current = reloadTimeForPerks(perksRef.current, weaponRef.current)
      playReloadFor(weaponRef.current)
    }
  }

  return { requestLock, mobileButtons }
}
