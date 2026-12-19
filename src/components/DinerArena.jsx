import { useMemo, useRef, useEffect } from 'react'
import { DINER_MOON, DINER_AMBIENT, DINER_HEMI, DINER_BULB_COLOR } from '../arena/realLighting'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useGameStore } from '../store'
import {
  HW, HD, WALL_H, WALL_T,
  WIN_Y0, WIN_Y1, WIN_HALF,
  DOOR_X, DOOR_HALF,
  WINDOW_DEFS,
  SPAWN_CLUSTERS,
  CHEST_POS,
} from '../maps/diner'
import { modFx } from '../modifiers'
import { texBoxProps, texPlaneProps } from '../textures'
import StaticBake from './StaticBake'
import { REALISTIC } from '../graphics'

const WT = WALL_T
const WH = WALL_H
const DOOR_H = 2.2

// ─── Palette ─────────────────────────────────────────────────────────────────
const WALL_CLR   = '#8a7a5a'   // Grimy stucco
const WALL_TRIM  = '#4a4038'   // Dark trim band
const FLOOR_A    = '#8a1620'   // Checker tile — red
const FLOOR_B    = '#d8d2c0'   // Checker tile — off-white
const CEIL       = '#2a2620'
const COUNTER    = '#c8443a'   // Vinyl red counter face
const COUNTER_TOP= '#d8d4c8'   // Chrome-flecked formica top
const CHROME     = '#c8ccd0'
const BOOTH      = '#8a2028'   // Booth vinyl
const STEEL      = '#6a6e72'
const GLASS      = '#4a6a78'
const FORECOURT  = '#141414'   // Cracked asphalt
const SIGN_RED   = '#e0303a'
const SIGN_GLOW  = '#ff5560'
const CANOPY     = '#2a2e34'
const PUMP       = '#c0342e'
const PARKING_LINE = '#d8d8c8'

// Lo-fi surface textures (src/textures.js), picked by palette colour. Light touch:
// walls, counter, booths only. Emissive / transparent boxes stay flat.
const KIND_BY_COLOR = { [WALL_CLR]: 'plaster', [COUNTER]: 'vinyl', [BOOTH]: 'vinyl' }

function Box({ position, args, color, roughness = 0.9, metalness = 0, castShadow = true, receiveShadow = true, rotation, emissive, emissiveIntensity = 0, transparent = false, opacity = 1 }) {
  const kind = emissive || transparent ? null : KIND_BY_COLOR[color]
  if (kind) {
    return <mesh position={position} castShadow={castShadow} receiveShadow={receiveShadow} rotation={rotation} {...texBoxProps(args, kind, color, roughness, metalness)} />
  }
  return (
    <mesh position={position} castShadow={castShadow} receiveShadow={receiveShadow} rotation={rotation}>
      <boxGeometry args={args} />
      <meshStandardMaterial color={color} roughness={roughness} metalness={metalness} emissive={emissive} emissiveIntensity={emissiveIntensity} transparent={transparent} opacity={opacity} />
    </mesh>
  )
}

// ─── Checkerboard floor texture (procedural canvas, same pattern as ForestSkybox) ──

function makeCheckerTexture() {
  if (typeof document === 'undefined') return null
  const size = 64
  const tiles = 8
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false
  const cell = size / tiles
  for (let y = 0; y < tiles; y += 1) {
    for (let x = 0; x < tiles; x += 1) {
      ctx.fillStyle = (x + y) % 2 === 0 ? FLOOR_B : FLOOR_A
      ctx.fillRect(x * cell, y * cell, cell, cell)
    }
  }
  // Grime speckle + dark grout lines on the 8x8 px cells (fixed pattern, no RNG state)
  for (let i = 0; i < 90; i += 1) {
    const px = (i * 37 + (i * i) % 11) % size
    const py = (i * 53 + (i * i * 3) % 7) % size
    ctx.fillStyle = 'rgba(20,12,8,0.22)'
    ctx.fillRect(px, py, 1, 1)
  }
  ctx.fillStyle = 'rgba(20,12,8,0.3)'
  for (let i = 0; i < tiles; i += 1) {
    ctx.fillRect(i * cell, 0, 1, size)
    ctx.fillRect(0, i * cell, size, 1)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(HW * 2 / 2, HD * 2 / 2)
  texture.magFilter = REALISTIC ? THREE.LinearFilter : THREE.NearestFilter
  texture.minFilter = REALISTIC ? THREE.LinearMipmapLinearFilter : THREE.NearestMipmapLinearFilter
  texture.needsUpdate = true
  return texture
}

function DinerFloor() {
  const texture = useMemo(() => makeCheckerTexture(), [])
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[HW * 2, HD * 2]} />
      <meshStandardMaterial map={texture} roughness={0.85} />
    </mesh>
  )
}

// ─── Windows: glass pane + steel frame + sill/lintel fill ──────────────────

// Shared geometry/material for shatter shards — created once, reused across
// every window's burst so breaking glass never triggers a shader/geometry
// allocation spike (same reasoning as the zombie geometry cache in Zombie.jsx).
const SHARD_COUNT = 7
const _shardGeo = new THREE.BoxGeometry(0.16, 0.16, 0.02)
const _shardMat = new THREE.MeshStandardMaterial({
  color: GLASS, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false,
})

// One-shot debris burst — a fixed, always-mounted pool of shard meshes per
// window, hidden until the window breaks, animated briefly, then hidden again
// for good. Never creates/destroys meshes at runtime.
function GlassShards({ win }) {
  const isBroken = useGameStore((s) => !!s.brokenWindows[win.id])
  const wasBroken = useRef(false)
  const active = useRef(false)
  const elapsed = useRef(0)
  const shardRefs = useRef([])
  const vels = useRef(Array.from({ length: SHARD_COUNT }, () => new THREE.Vector3()))
  const rotVels = useRef(Array.from({ length: SHARD_COUNT }, () => [0, 0, 0]))

  useEffect(() => {
    if (!isBroken || wasBroken.current) return
    wasBroken.current = true
    active.current = true
    elapsed.current = 0
    const openH = WIN_Y1 - WIN_Y0
    for (let i = 0; i < SHARD_COUNT; i++) {
      const mesh = shardRefs.current[i]
      if (!mesh) continue
      mesh.position.set(
        win.winX + (Math.random() - 0.5) * WIN_HALF * 1.7,
        WIN_Y0 + Math.random() * openH,
        win.winZ,
      )
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
      mesh.visible = true
      vels.current[i].set((Math.random() - 0.5) * 3, Math.random() * 2 + 1.5, (Math.random() - 0.5) * 3)
      rotVels.current[i] = [Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5]
    }
  }, [isBroken, win])

  useFrame((_, rawDelta) => {
    if (!active.current) return
    const delta = Math.min(rawDelta, 0.05)
    elapsed.current += delta
    if (elapsed.current > 0.8) {
      active.current = false
      for (const mesh of shardRefs.current) if (mesh) mesh.visible = false
      return
    }
    for (let i = 0; i < SHARD_COUNT; i++) {
      const mesh = shardRefs.current[i]
      if (!mesh) continue
      const vel = vels.current[i]
      vel.y -= 9.8 * delta
      mesh.position.addScaledVector(vel, delta)
      const [rx, ry, rz] = rotVels.current[i]
      mesh.rotation.x += rx * delta
      mesh.rotation.y += ry * delta
      mesh.rotation.z += rz * delta
    }
  })

  return (
    <group>
      {Array.from({ length: SHARD_COUNT }).map((_, i) => (
        <mesh
          key={i}
          ref={(el) => { shardRefs.current[i] = el }}
          geometry={_shardGeo}
          material={_shardMat}
          visible={false}
          castShadow={false}
          receiveShadow={false}
        />
      ))}
    </group>
  )
}

// Jagged stubs left clinging to the frame corners once a window is broken.
function BrokenGlassStubs({ win, isNS }) {
  const signs = [-1, 1]
  return (
    <>
      {signs.map((sx) => signs.map((sy) => (
        <mesh
          key={`${sx}-${sy}`}
          position={[
            win.winX + (isNS ? sx * (WIN_HALF - 0.15) : 0),
            (sy > 0 ? WIN_Y1 : WIN_Y0) + sy * 0.1,
            win.winZ + (isNS ? 0 : sx * (WIN_HALF - 0.15)),
          ]}
          rotation={[0, 0, sx * sy * 0.5]}
          castShadow={false}
          receiveShadow={false}
        >
          <boxGeometry args={isNS ? [0.35, 0.22, 0.03] : [0.03, 0.22, 0.35]} />
          <meshStandardMaterial color={GLASS} roughness={0.2} metalness={0} transparent opacity={0.4} depthWrite={false} />
        </mesh>
      )))}
    </>
  )
}

// Thin steel jambs at the left/right (or top/bottom, for E/W windows) edges of
// the opening only — must NOT cover the glass area itself. The previous
// version sized this box to the opening's full width/height, so it sat as an
// opaque slab directly over the transparent pane, hiding it completely.
function WindowFrame({ win, isNS, cy, openH }) {
  const jamb = 0.08
  const proud = 0.05
  const off = WIN_HALF + jamb / 2
  const [jW, jD] = isNS ? [jamb, WT + proud] : [WT + proud, jamb]
  const [x1, z1, x2, z2] = isNS
    ? [win.winX - off, win.winZ, win.winX + off, win.winZ]
    : [win.winX, win.winZ - off, win.winX, win.winZ + off]
  return (
    <>
      <Box position={[x1, cy, z1]} args={[jW, openH, jD]} color={STEEL} metalness={0.6} roughness={0.4} castShadow={false} />
      <Box position={[x2, cy, z2]} args={[jW, openH, jD]} color={STEEL} metalness={0.6} roughness={0.4} castShadow={false} />
    </>
  )
}

function WindowGlass({ win }) {
  const isBroken = useGameStore((s) => !!s.brokenWindows[win.id])
  const isNS = win.wall === 'N' || win.wall === 'S'
  const openH = WIN_Y1 - WIN_Y0
  const cy = WIN_Y0 + openH / 2
  const w = WIN_HALF * 2
  const [sw, sd] = isNS ? [w, WT] : [WT, w]
  return (
    <group>
      {/* Sill + lintel fill the wall above/below the glass */}
      <Box position={[win.winX, WIN_Y0 / 2, win.winZ]} args={isNS ? [sw, WIN_Y0, sd] : [sd, WIN_Y0, sw]} color={WALL_CLR} />
      <Box position={[win.winX, WIN_Y1 + (WH - WIN_Y1) / 2, win.winZ]} args={isNS ? [sw, WH - WIN_Y1, sd] : [sd, WH - WIN_Y1, sw]} color={WALL_CLR} />
      {/* Glass pane — intact until the first zombie reaches it or a bullet passes through */}
      {!isBroken && (
        <mesh position={[win.winX, cy, win.winZ]} castShadow={false} receiveShadow={false}>
          <boxGeometry args={isNS ? [w - 0.1, openH - 0.1, 0.04] : [0.04, openH - 0.1, w - 0.1]} />
          <meshStandardMaterial color={GLASS} roughness={0.15} metalness={0} transparent opacity={0.3} depthWrite={false} />
        </mesh>
      )}
      {isBroken && <BrokenGlassStubs win={win} isNS={isNS} />}
      <WindowFrame win={win} isNS={isNS} cy={cy} openH={openH} />
      <GlassShards win={win} />
    </group>
  )
}

// ─── Back door (north wall) — solid, cosmetic, matches cabin's barricaded-door convention ──

function BackDoor() {
  const z = -HD
  const lintelH = WH - DOOR_H
  return (
    <group>
      <Box position={[DOOR_X, DOOR_H + lintelH / 2, z]} args={[DOOR_HALF * 2, lintelH, WT]} color={WALL_CLR} />
      <Box position={[DOOR_X, DOOR_H / 2, z + WT / 2 + 0.02]} args={[DOOR_HALF * 2 - 0.1, DOOR_H - 0.05, 0.05]} color={STEEL} metalness={0.4} roughness={0.6} />
      <Box position={[DOOR_X, DOOR_H * 0.5, z + WT / 2 + 0.05]} args={[0.06, 0.4, 0.06]} color={CHROME} metalness={0.7} roughness={0.3} castShadow={false} />
    </group>
  )
}

// ─── Walls, built from the same segment data the collision grid uses ───────

function SolidSegment({ seg }) {
  return <Box position={[seg.x, WH / 2, seg.z]} args={[seg.halfW * 2, WH, seg.halfD * 2]} color={WALL_CLR} />
}

function TrimBand() {
  // Waist-height trim band around the exterior walls, purely decorative.
  return (
    <group>
      <Box position={[0, 0.55, HD]} args={[HW * 2, 0.15, WT + 0.02]} color={WALL_TRIM} castShadow={false} />
      <Box position={[0, 0.55, -HD]} args={[HW * 2, 0.15, WT + 0.02]} color={WALL_TRIM} castShadow={false} />
      <Box position={[HW, 0.55, 0]} args={[WT + 0.02, 0.15, HD * 2]} color={WALL_TRIM} castShadow={false} />
      <Box position={[-HW, 0.55, 0]} args={[WT + 0.02, 0.15, HD * 2]} color={WALL_TRIM} castShadow={false} />
    </group>
  )
}

function Walls() {
  const southSolids = [
    { x: -7.5, z: HD, halfW: 0.5, halfD: WT / 2 },
    { x:   -4, z: HD, halfW:   1, halfD: WT / 2 },
    { x:    0, z: HD, halfW:   1, halfD: WT / 2 },
    { x:    4, z: HD, halfW:   1, halfD: WT / 2 },
    { x:  7.5, z: HD, halfW: 0.5, halfD: WT / 2 },
  ]
  const eastWestSolids = [
    { x:  HW, z: -3.5, halfW: WT / 2, halfD: 2.5 },
    { x:  HW, z:  3.5, halfW: WT / 2, halfD: 2.5 },
    { x: -HW, z: -3.5, halfW: WT / 2, halfD: 2.5 },
    { x: -HW, z:  3.5, halfW: WT / 2, halfD: 2.5 },
  ]

  return (
    <group>
      {southSolids.map((s, i) => <SolidSegment key={`s${i}`} seg={s} />)}
      {eastWestSolids.map((s, i) => <SolidSegment key={`ew${i}`} seg={s} />)}
      {/* North wall solid either side of the back door */}
      <SolidSegment seg={{ x: -4.6, z: -HD, halfW: 3.4, halfD: WT / 2 }} />
      <SolidSegment seg={{ x:  4.6, z: -HD, halfW: 3.4, halfD: WT / 2 }} />
      <BackDoor />
      {WINDOW_DEFS.map((win) => <WindowGlass key={win.id} win={win} />)}
      <TrimBand />
    </group>
  )
}

// ─── Window planks (boarding) — same visuals as the cabin, thinner/steel tone ──

const PLANK_CLR = '#4a3826'
const PLANK_W = WIN_HALF * 2
const PLANK_H = 0.13
const PLANK_D = 0.09
const STRIPE_CLR = '#6a7a8a'
const STRIPE_OFFSETS = [-0.62, 0, 0.62]

function WindowPlankMesh({ win, count, isStrong }) {
  const isNS = win.wall === 'N' || win.wall === 'S'
  const offset = WT / 2 + 0.01
  const px = win.wall === 'E' ? win.winX - offset : win.wall === 'W' ? win.winX + offset : win.winX
  const pz = win.wall === 'N' ? win.winZ + offset : win.wall === 'S' ? win.winZ - offset : win.winZ
  const args = isNS ? [PLANK_W, PLANK_H, PLANK_D] : [PLANK_D, PLANK_H, PLANK_W]
  const stripeArgs = isNS ? [0.045, PLANK_H + 0.002, PLANK_D + 0.005] : [PLANK_D + 0.005, PLANK_H + 0.002, 0.045]
  const ys = count === 1 ? [1.25] : [0.85, 1.65]
  return (
    <>
      {ys.map((y, i) => (
        <group key={i} position={[px, y, pz]}>
          <mesh castShadow {...texBoxProps(args, 'wood', isStrong ? '#2a2018' : PLANK_CLR, 0.95)} />
          {isStrong && STRIPE_OFFSETS.map((off, j) => (
            <mesh key={j} position={isNS ? [off, 0, 0] : [0, 0, off]} {...texBoxProps(stripeArgs, 'metal', STRIPE_CLR, 0.2, 0.85)} />
          ))}
        </group>
      ))}
    </>
  )
}

function WindowPlanks() {
  const windowPlanks = useGameStore((s) => s.windowPlanks)
  const windowPlankStrong = useGameStore((s) => s.windowPlankStrong)
  return (
    <>
      {WINDOW_DEFS.map((win) => {
        const count = windowPlanks[win.id] ?? 0
        if (count === 0) return null
        return <WindowPlankMesh key={win.id} win={win} count={count} isStrong={windowPlankStrong[win.id] ?? false} />
      })}
    </>
  )
}

// ─── Counter — the diner's one interior obstacle, matches the collision segment ──

function Counter() {
  return (
    <group position={[0, 0, -1.5]}>
      <Box position={[0, 0.45, 0]} args={[12, 0.9, 0.6]} color={COUNTER} />
      <Box position={[0, 0.92, 0]} args={[12.1, 0.06, 0.65]} color={COUNTER_TOP} roughness={0.4} metalness={0.15} />
      {/* Stool row facing the counter */}
      {[-4.5, -2.5, -0.5, 1.5, 3.5].map((x) => (
        <group key={x} position={[x, 0, 0.75]}>
          <mesh position={[0, 0.45, 0]} castShadow={false}>
            <cylinderGeometry args={[0.03, 0.03, 0.9, 6]} />
            <meshStandardMaterial color={CHROME} metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.92, 0]} castShadow={false}>
            <cylinderGeometry args={[0.22, 0.22, 0.08, 10]} />
            <meshStandardMaterial color={BOOTH} roughness={0.7} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

// ─── Booths — decorative seating along the east/west walls, no collision ──

function Booth({ position, rotation }) {
  return (
    <group position={position} rotation={rotation}>
      <Box position={[0, 0.35, 0]} args={[1.3, 0.7, 0.5]} color={BOOTH} castShadow={false} />
      <Box position={[0, 0.2, 0.7]} args={[1.3, 0.4, 0.5]} color={BOOTH} castShadow={false} />
      <Box position={[0, 0.55, -0.28]} args={[1.3, 0.9, 0.12]} color={BOOTH} castShadow={false} />
      <Box position={[0, 0.42, 0.42]} args={[0.9, 0.05, 0.6]} color={COUNTER_TOP} roughness={0.4} castShadow={false} />
    </group>
  )
}

function Booths() {
  return (
    <group>
      <Booth position={[-6.6, 0, -4]} rotation={[0, Math.PI / 2, 0]} />
      <Booth position={[-6.6, 0, -1.5]} rotation={[0, Math.PI / 2, 0]} />
      <Booth position={[6.6, 0, -4]} rotation={[0, -Math.PI / 2, 0]} />
      <Booth position={[6.6, 0, -1.5]} rotation={[0, -Math.PI / 2, 0]} />
    </group>
  )
}

// ─── Ceiling + fluorescent panels ───────────────────────────────────────────

function Ceiling() {
  const panelXs = [-5, -1.67, 1.67, 5]
  return (
    <group>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, WH, 0]} {...texPlaneProps(HW * 2, HD * 2, 'plaster', CEIL, 1, 0, THREE.BackSide)} />
      {panelXs.map((x) => (
        <Box key={x} position={[x, WH - 0.05, 0]} args={[2.6, 0.06, HD * 1.6]} color="#dfe6ea" emissive="#dfe6ea" emissiveIntensity={0.5} castShadow={false} receiveShadow={false} />
      ))}
    </group>
  )
}

// ─── Flat roof + parapet + rooftop sign ─────────────────────────────────────

function Roof() {
  return (
    <group>
      <Box position={[0, WH + 0.15, 0]} args={[HW * 2 + 0.6, 0.3, HD * 2 + 0.6]} color="#1c1a16" castShadow={false} receiveShadow={false} />
      {/* Parapet lip */}
      <Box position={[0, WH + 0.4, HD + 0.25]} args={[HW * 2 + 0.6, 0.4, 0.12]} color={WALL_TRIM} castShadow={false} />
      <Box position={[0, WH + 0.4, -HD - 0.25]} args={[HW * 2 + 0.6, 0.4, 0.12]} color={WALL_TRIM} castShadow={false} />
      <Box position={[HW + 0.25, WH + 0.4, 0]} args={[0.12, 0.4, HD * 2 + 0.6]} color={WALL_TRIM} castShadow={false} />
      <Box position={[-HW - 0.25, WH + 0.4, 0]} args={[0.12, 0.4, HD * 2 + 0.6]} color={WALL_TRIM} castShadow={false} />
      {/* Rooftop sign facing the forecourt */}
      <group position={[0, WH + 1.3, HD - 1]}>
        <Box position={[0, 0, 0]} args={[4.5, 1.1, 0.12]} color={SIGN_RED} emissive={SIGN_GLOW} emissiveIntensity={0.9} castShadow={false} />
      </group>
    </group>
  )
}

// ─── Exterior: gas station forecourt (visible through the storefront glass) ──

function Canopy({ position }) {
  return (
    <group position={position}>
      <Box position={[0, 3.2, 0]} args={[6, 0.25, 4]} color={CANOPY} castShadow={false} />
      {[[-2.6, -1.6], [2.6, -1.6], [-2.6, 1.6], [2.6, 1.6]].map(([x, z], i) => (
        <Box key={i} position={[x, 1.6, z]} args={[0.18, 3.2, 0.18]} color={STEEL} metalness={0.3} roughness={0.6} castShadow={false} />
      ))}
      <Box position={[0, 3.05, 0]} args={[5.8, 0.06, 3.8]} color="#dfe6ea" emissive="#dfe6ea" emissiveIntensity={0.35} castShadow={false} />
    </group>
  )
}

function Pump({ position }) {
  return (
    <group position={position}>
      <Box position={[0, 0.6, 0]} args={[0.55, 1.2, 0.4]} color={PUMP} castShadow={false} />
      <Box position={[0, 1.25, 0]} args={[0.6, 0.1, 0.45]} color={STEEL} metalness={0.4} roughness={0.5} castShadow={false} />
      <Box position={[0, 0.75, 0.22]} args={[0.35, 0.4, 0.02]} color="#dfe6ea" emissive="#dfe6ea" emissiveIntensity={0.4} castShadow={false} />
    </group>
  )
}

function Forecourt() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow {...texPlaneProps(90, 90, 'asphalt', FORECOURT, 1)} />
      {/* Parking stall lines out front, under the canopy */}
      {[-4, 0, 4].map((x) => (
        <Box key={x} position={[x, 0.01, HD + 6]} args={[0.15, 0.01, 4]} color={PARKING_LINE} castShadow={false} receiveShadow={false} />
      ))}
      <Canopy position={[0, 0, HD + 6.5]} />
      <Pump position={[-2, 0, HD + 6.5]} />
      <Pump position={[2, 0, HD + 6.5]} />
    </group>
  )
}

// ─── Spawn-point cover (low forecourt clutter marking each spawn cluster) ──

function SpawnClutter() {
  return (
    <group>
      {SPAWN_CLUSTERS.map((c, i) => (
        <Box key={i} position={[c.x, 0.25, c.z]} args={[0.7, 0.5, 0.7]} color="#0f0f0f" castShadow={false} receiveShadow={false} />
      ))}
    </group>
  )
}

// ─── Loot chest ──────────────────────────────────────────────────────────────

function Chest() {
  const x = CHEST_POS.x, z = CHEST_POS.z
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.9, 0.44, 0.55]} />
        <meshStandardMaterial color="#2a2018" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.49, -0.04]} castShadow>
        <boxGeometry args={[0.9, 0.13, 0.5]} />
        <meshStandardMaterial color="#362a1a" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.3, 0.285]}>
        <boxGeometry args={[0.13, 0.11, 0.04]} />
        <meshStandardMaterial color="#555" metalness={0.8} roughness={0.3} />
      </mesh>
    </group>
  )
}

// ─── DinerArena export ──────────────────────────────────────────────────────

// The diner's three interior point lights. Intensity-only animation (never mount/unmount):
// the Blackout wave modifier eases modFx.lightMul to 0, same as the cabin's LivingLights.
const BULBS = [
  { pos: [0, WH - 0.4, 2], color: DINER_BULB_COLOR, i: 12, d: 16 },
  { pos: [0, WH - 0.4, -3.5], color: DINER_BULB_COLOR, i: 10, d: 14 },
  { pos: [CHEST_POS.x, 1.0, CHEST_POS.z], color: '#ffcc44', i: 5, d: 8 },
]
function DinerBulbs() {
  const refs = useRef([])
  const last = useRef(1)
  useFrame(() => {
    const m = modFx.lightMul
    if (m === last.current) return
    last.current = m
    for (let k = 0; k < BULBS.length; k++) if (refs.current[k]) refs.current[k].intensity = BULBS[k].i * m
  })
  return BULBS.map((b, k) => (
    <pointLight key={k} ref={(o) => { refs.current[k] = o }} position={b.pos} color={b.color} intensity={b.i} distance={b.d} decay={2} />
  ))
}

export default function DinerArena() {
  return (
    <group>
      {/* ── Lighting — same shape as the cabin's rig: one shadow-casting
           directional light, ambient + hemisphere fill, a few non-shadow
           point lights for interior glow. No new shadow casters. ── */}
      <ambientLight intensity={DINER_AMBIENT.intensity} color={DINER_AMBIENT.color} />
      <directionalLight position={[-20, 35, -15]} color={DINER_MOON.color} intensity={DINER_MOON.intensity} castShadow
        shadow-bias={DINER_MOON.shadowBias} shadow-normalBias={DINER_MOON.normalBias} shadow-radius={DINER_MOON.radius}
        shadow-mapSize-width={512} shadow-mapSize-height={512}
        shadow-camera-near={1} shadow-camera-far={80}
        shadow-camera-left={-14} shadow-camera-right={14}
        shadow-camera-top={14} shadow-camera-bottom={-14}
      />
      <hemisphereLight skyColor={DINER_HEMI.sky} groundColor={DINER_HEMI.ground} intensity={DINER_HEMI.intensity} />
      <DinerBulbs />

      {/* Window planks follow the store: they stay out of the bake. */}
      <WindowPlanks />

      {/* Everything below is merged per material once after mount (staticMerge.js). Window glass and
          its shards are transparent / hidden, so they stay separate meshes and keep working. */}
      <StaticBake>
        <DinerFloor />
        <Forecourt />
        <SpawnClutter />

        <Ceiling />
        <Roof />
        <Walls />

        <Counter />
        <Booths />
        <Chest />
      </StaticBake>
    </group>
  )
}
