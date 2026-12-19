import { Component, lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { FOG_COLOR } from '../arena/realLighting'
import { Canvas, useThree } from '@react-three/fiber'
import { useGameStore } from '../store'
import { startEerieMusic, stopEerieMusic, setMusicIntensity } from '../sounds'
import DoorBarricades from './DoorBarricades'
import Player from './Player'
import Gun from './Gun'
import ZombieManager from './ZombieManager'
import BulletTrails from './BulletTrails'
import Grenades from './Grenades'
import ShellCasings from './ShellCasings'
import FlameSpray from './FlameSpray'
import HUD from './HUD'
import Screens from './Screens'
import Shop from './Shop'
import RemotePlayer from './RemotePlayer'
import PowerUps from './PowerUps'
import Machines from './Machines'
import NetManager from './NetManager'
import MobileControls from './MobileControls'
import Storm from './Storm'
import ModifierFx from './ModifierFx'
import FrameGovernor from './FrameGovernor'
import VoiceChat from './VoiceChat'
import useMobileViewport from '../useMobileViewport'
import usePadLayout, { padPanel } from '../usePadLayout'
import { getInitialMapId } from '../maps'
import { fovForAspect } from '../cameraFov'
import { initAnalytics } from '../analytics'
import { initProgression } from '../progressTracker'
import { initRunSave } from '../runSave'
import ProgressToasts from './ProgressToasts'
import PauseLayer from './PauseMenu'
import { installWakeLock } from '../wakeLock'
import { handleContextLost, handleContextRestored } from '../pause'
import PerfOverlay, { PERF_ON, BENCH_ON } from './PerfOverlay'
import LofiPass, { LOFI_ON, LOFI_EXPOSURE, renderLofiNow } from './LofiPass'
import { REALISTIC, realReady, RealGate } from '../graphics'

// The map is fixed per page load (mapSelect.js reloads to change it), so only the arena that will be
// used is downloaded, and its import starts right now, in parallel with the rest of startup.
// A chunk can fail on a flaky phone network. Re-importing the same module does not refetch it (Chromium caches
// the failed entry), so recover with ONE page reload (at most once a minute); after that SceneErrorBoundary
// shows "Couldn't load the map" with RELOAD.
const RELOAD_KEY = 'arenaChunkReloadAt'
const retryImport = (load) => load().catch((err) => {
  let last = 0
  try { last = Number(sessionStorage.getItem(RELOAD_KEY)) || 0 } catch { /* storage blocked */ }
  if (Date.now() - last < 60000) throw err
  try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())) } catch { throw err }   // no storage: no loop guard, no reload
  setTimeout(() => window.location.reload(), 1500)
  return new Promise(() => {})   // stay suspended (menu stays usable) until the reload
})
const afterReal = (load) => () => (realReady ? realReady.then(load) : load())   // realistic: textures need realGfx.js first
const Arena = lazy(() => retryImport(afterReal(() => import('./Arena'))))
const DinerArena = lazy(() => retryImport(afterReal(() => import('./DinerArena'))))
const ForestSkybox = lazy(() => retryImport(afterReal(() => import('./ForestSkybox'))))
const GasStationSkybox = lazy(() => retryImport(afterReal(() => import('./GasStationSkybox'))))
const ImpactFX = lazy(() => retryImport(afterReal(() => import('./ImpactFX'))))
const BloodFX = lazy(() => retryImport(afterReal(() => import('./BloodFX'))))
const Knife = lazy(() => retryImport(afterReal(() => import('./Knife'))))

// Without this, a failed arena chunk unmounts the whole app (menu included) to a blank page.
let sceneFailed = false   // the canvas tearing down fires webglcontextlost: not a "RECONNECTING" case
class SceneErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false } }
  static getDerivedStateFromError() { sceneFailed = true; return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#000', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: '#ddd', fontFamily: 'monospace', fontSize: 14 }}>
        <div>Couldn't load the map. Check your connection.</div>
        <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 44, minWidth: 120, fontSize: 14 }}>RELOAD</button>
      </div>
    )
  }
}
if (typeof window !== 'undefined') afterReal(() => (getInitialMapId() === 'diner' ? import('./DinerArena') : import('./Arena')))().catch(() => {})

// Versus-only UI (rival link, mail HUD, Director screens) is its own chunk. It mounts the first time a
// room is hosted or joined, a versus run starts or a Director match exists, then stays (like it always did).
const BodycamOverlay = REALISTIC ? lazy(() => retryImport(afterReal(() => import('./BodycamOverlay')))) : null
const VersusLayer = lazy(() => import('./VersusLayer'))
function VersusMount() {
  const needed = useGameStore((s) => Boolean(s.roomCode || s.mpRole || s.runMode === 'versus' || s.versus?.active || s.director?.active))
  const [seen, setSeen] = useState(false)
  if (needed && !seen) setSeen(true)
  return seen ? <Suspense fallback={null}><VersusLayer /></Suspense> : null
}

function ForceRenderOnShopOpen() {
  const shopOpen = useGameStore((s) => s.shopOpen)
  const { gl, scene, camera } = useThree()
  useLayoutEffect(() => {
    if (shopOpen) {
      console.log('[ForceRender] shopOpen=true → calling gl.render at', performance.now().toFixed(1))
      renderLofiNow(gl, scene, camera)
      console.log('[ForceRender] gl.render done at', performance.now().toFixed(1))
    }
  }, [shopOpen, gl, scene, camera])
  return null
}

// Wider vertical FOV on tall screens (cameraFov.js). Resize-driven only: never in a frame loop.
function CameraFov() {
  const camera = useThree((s) => s.camera)
  const width = useThree((s) => s.size.width)
  const height = useThree((s) => s.size.height)
  useLayoutEffect(() => {
    camera.fov = fovForAspect(width / height)
    camera.updateProjectionMatrix()
  }, [camera, width, height])
  return null
}

export default function Game() {
  useMobileViewport()
  useEffect(() => { initAnalytics(); initProgression(); initRunSave(useGameStore) }, [])
  const phase = useGameStore((s) => s.phase)
  const mapId = useGameStore((s) => s.mapId)
  // The Director: while directing / between turns / over, this world is frozen and covered; the 3D loop stops.
  const dirFrozen = useGameStore((s) => s.director?.active && s.director.role !== 'defender')
  // Upright phone during a run: the 3D view is the top of the screen, the control pad the bottom (mobileLayout.js).
  const pad = usePadLayout()
  const PadPanel = pad ? padPanel() : null   // the pad's own lazy chunk (usePadLayout loads it); not part of the scene's Suspense
  const isPlaying = phase === 'playing'
  const isActive = phase === 'playing' || phase === 'intermission'
  const inGame = phase === 'playing' || phase === 'wave_clear' || phase === 'intermission'

  // Release pointer lock only when leaving active gameplay entirely
  useEffect(() => {
    if (!isActive && document.pointerLockElement) {
      document.exitPointerLock?.()
    }
  }, [isActive])

  useEffect(() => installWakeLock(), [])

  useEffect(() => {
    if (inGame) startEerieMusic()
    else stopEerieMusic()
  }, [inGame])

  useEffect(() => {
    if (!inGame) return
    setMusicIntensity(isPlaying ? 1 : 0)
  }, [inGame, isPlaying])

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, width: 'var(--app-width, 100vw)', height: 'var(--app-height, 100dvh)', background: '#000', overflow: 'hidden' }}>
      {/* The view: the whole screen, or the area above the control pad. The Canvas always lives here (never
          remounted), so R3F just sees a resize; the HUD is positioned against this box, so everything the
          HUD centres (crosshair, prompts, banners) centres on the picture. */}
      <div data-view style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: pad ? 'auto' : 0, height: pad ? pad.viewH : undefined, overflow: 'hidden' }}>
      <SceneErrorBoundary>
      <Canvas
        shadows
        frameloop={dirFrozen ? 'never' : 'always'}
        // Lo-fi pass: the scene renders at ~300px tall, so MSAA and hi-dpi are wasted work. Realistic: the pass
        // renders into its own MSAA target at the canvas resolution, so the canvas keeps hi-dpi but needs no MSAA.
        gl={{ preserveDrawingBuffer: true, antialias: !LOFI_ON }}
        dpr={LOFI_ON && !REALISTIC ? 1 : [1, 2]}
        camera={{ fov: 75, near: 0.1, far: 200 }}
        style={{ width: '100%', height: '100%' }}
        // Never drop a resize: an ignored height-only change (bookmarks bar, URL bar, PWA launch)
        // left a black strip under the canvas until the next width change. The debounce only
        // coalesces a burst (toolbar animation, window drag) into one setSize at the final size.
        resize={{ debounce: { scroll: 50, resize: 100 } }}
        onCreated={({ gl, scene }) => {
          // Context loss (iOS reclaims memory from background tabs): keep the run. preventDefault lets
          // three.js rebuild its GPU resources on restore; the game pauses meanwhile (pause.js).
          gl.domElement.addEventListener('webglcontextlost', (e) => {
            e.preventDefault()
            if (sceneFailed) return
            handleContextLost()
          })
          gl.domElement.addEventListener('webglcontextrestored', () => handleContextRestored(scene))
        }}
      >
        {/* One boundary around the whole scene: nothing renders until the lazy arena (and its 11 lights) exists,
            so no shader is ever compiled for a light count the run will not have (that left 4 dead programs). */}
        <Suspense fallback={null}>
        {/* Realistic graphics: hold every texture user and LofiPass until realGfx.js is loaded (graphics.js). */}
        <RealGate>
        <fog attach="fog" args={[FOG_COLOR, 7, 34]} />
        {mapId === 'diner' ? <GasStationSkybox /> : <ForestSkybox />}
        {mapId === 'diner' ? <DinerArena /> : <Arena />}
        <DoorBarricades />
        <Machines />
        <Player />
        <ModifierFx />
        <Gun />
        <Knife />
        <ZombieManager />
        <BulletTrails />
        <ImpactFX />
        <Grenades />
        <ShellCasings />
        <FlameSpray />
        <BloodFX />
        <RemotePlayer />
        <PowerUps />
        <NetManager />
        <ForceRenderOnShopOpen />
        <CameraFov />
        {LOFI_ON && <LofiPass exposure={LOFI_EXPOSURE[mapId] ?? 1.5} />}
        <FrameGovernor />
        {(PERF_ON || BENCH_ON) && <PerfOverlay />}
        <Storm />
        </RealGate>
        </Suspense>
      </Canvas>
      </SceneErrorBoundary>

      {REALISTIC && BodycamOverlay && isActive && !dirFrozen && <Suspense fallback={null}><BodycamOverlay /></Suspense>}
      {isActive && !dirFrozen && <HUD />}
      </div>
      {PadPanel && <PadPanel pad={pad} />}
      <VoiceChat />
      {!dirFrozen && <MobileControls />}
      {!dirFrozen && <Shop />}
      <Screens />
      <ProgressToasts />
      <PauseLayer />
      <VersusMount />
    </div>
  )
}
