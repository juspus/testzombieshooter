import { useEffect, useState, useRef } from 'react'
import { useGameStore } from '../store'
import { getPeer, getRemotePeerId } from '../net'
import { listenForCall, callGuest, setPTT, onTalkingChange, teardownVoice } from '../voice'

export default function VoiceChat() {
  const mpConnected = useGameStore((s) => s.mpConnected)
  const mpRole      = useGameStore((s) => s.mpRole)
  const roomCode    = useGameStore((s) => s.roomCode)
  const [talking, setTalking]   = useState(false)
  const [micError, setMicError] = useState(false)
  const [isMobile]  = useState(() => navigator.maxTouchPoints > 0)
  const initialised = useRef(false)

  // Wire up voice when multiplayer connects
  useEffect(() => {
    if (!mpConnected || initialised.current) return
    initialised.current = true

    onTalkingChange(setTalking)

    const peer = getPeer()
    if (!peer) return

    let timer
    if (mpRole === 'guest') {
      // Guest listens first — synchronous, no delay needed
      listenForCall(peer)
    } else {
      // Host calls guest. Delay 800 ms so the guest's listener is registered first.
      timer = setTimeout(() => {
        const guestId = getRemotePeerId()
        if (!guestId) return
        callGuest(peer, guestId).catch(() => setMicError(true))
      }, 800)
    }

    return () => {
      clearTimeout(timer)
      teardownVoice()
      initialised.current = false
    }
  }, [mpConnected, mpRole])

  // V key PTT — desktop
  useEffect(() => {
    if (!mpConnected || isMobile) return
    const onDown = (e) => {
      if (e.code === 'KeyV' && !e.repeat) setPTT(true)
    }
    const onUp = (e) => {
      if (e.code === 'KeyV') setPTT(false)
    }
    document.addEventListener('keydown', onDown)
    document.addEventListener('keyup', onUp)
    return () => {
      document.removeEventListener('keydown', onDown)
      document.removeEventListener('keyup', onUp)
      setPTT(false)
    }
  }, [mpConnected, isMobile])

  if (!mpConnected) return null

  return (
    <>
      {/* Mic status indicator — top left */}
      <div style={isMobile ? { ...styles.indicator, top: 'max(26px, calc(env(safe-area-inset-top) + 16px))', left: 'auto', right: 'calc(68px + max(0px, env(safe-area-inset-right)))', fontSize: 11 } : styles.indicator}>
        <div style={{ ...styles.dot, background: micError ? '#ff4444' : talking ? '#00ff88' : 'rgba(255,255,255,0.25)' }} />
        <span style={{ ...styles.label, color: micError ? '#ff4444' : talking ? '#00ff88' : 'rgba(255,255,255,0.35)' }}>
          {micError ? 'MIC ERR' : talking ? 'TALKING' : isMobile ? 'MIC' : 'V — TALK'}
        </span>
      </div>

      {/* Mobile PTT button */}
      {isMobile && (
        <button
          data-touch-guard
          style={{ ...styles.pttBtn, background: talking ? 'rgba(0,255,136,0.25)' : 'rgba(0,0,0,0.5)', borderColor: talking ? '#00ff88' : 'rgba(255,255,255,0.2)' }}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setPTT(true) }}
          onPointerUp={() => setPTT(false)}
          onPointerCancel={() => setPTT(false)}
        >
          MIC
        </button>
      )}
    </>
  )
}

const styles = {
  indicator: {
    position: 'fixed',
    top: 20,
    left: 20,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontFamily: 'Courier New, monospace',
    fontSize: 11,
    letterSpacing: 2,
    pointerEvents: 'none',
    zIndex: 10,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: '50%',
    flexShrink: 0,
    transition: 'background 0.1s',
  },
  label: {
    transition: 'color 0.1s',
  },
  pttBtn: {
    position: 'fixed',
    // Top-right: the bottom-left is the floating stick zone (or the button cluster when left-handed)
    top: 'max(10px, env(safe-area-inset-top))',
    right: 'max(12px, env(safe-area-inset-right))',
    width: 48,
    height: 48,
    borderRadius: '50%',
    border: '1px solid',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 1,
    color: '#f4efe4',
    cursor: 'pointer',
    zIndex: 10,
    touchAction: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'background 0.1s, border-color 0.1s',
  },
}
