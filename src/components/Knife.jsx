import { useRef, useMemo, useLayoutEffect } from 'react'
import { useThree, useFrame, createPortal } from '@react-three/fiber'
import { useGameStore } from '../store'
import * as THREE from 'three'
import { KNIFE_PALETTES } from '../cosmetics'
import { registerFx, knife } from '../fxBus'
import { viewmodelParams } from '../cameraFov'
import { REALISTIC } from '../graphics'
import { gunMatReal, makeWeaponSceneReal } from '../gunMaterials'
import StaticBake from './StaticBake'

const SWING_DUR = 0.35  // seconds for full swing arc

export function HuntingKnifeModel({ hand = false }) {
  const kp = KNIFE_PALETTES[useGameStore((s) => s.cosmetics?.knifeSkin)] ?? KNIFE_PALETTES.default  // cosmetic only
  // Blade material always carries emissive (black / 0 on the default skin) so every
  // skin is the same material config -> one shader program, no recompile on equip.
  const R = (c, m, r, role, em = '#000000', ei = 0) => <primitive object={gunMatReal(c, m, r, role, em, ei)} attach="material" />
  const metal  = REALISTIC ? R(kp.color, kp.metalness, kp.roughness, 'chrome', kp.emissive, kp.emissiveIntensity) : (
    <meshStandardMaterial
      color={kp.color}
      metalness={kp.metalness}
      roughness={kp.roughness}
      emissive={kp.emissive}
      emissiveIntensity={kp.emissiveIntensity}
    />
  )
  const spine  = REALISTIC ? R('#1a1a1a', 0.8, 0.35, 'dark') : <meshStandardMaterial color="#1a1a1a" metalness={0.80} roughness={0.35} />
  const bolster = REALISTIC ? R('#888888', 0.85, 0.25, 'chrome') : <meshStandardMaterial color="#888888" metalness={0.85} roughness={0.25} />
  const grip   = REALISTIC ? R('#2e1006', 0, 0.88, 'wood') : <meshStandardMaterial color="#2e1006" metalness={0.00} roughness={0.88} />
  const band   = REALISTIC ? R('#1a1a1a', 0.7, 0.45, 'dark') : <meshStandardMaterial color="#1a1a1a" metalness={0.70} roughness={0.45} />
  const glove  = REALISTIC ? R('#1a1a1b', 0.1, 0.95, 'glove') : null
  const cloth  = REALISTIC ? R('#2c3026', 0, 1, 'cloth') : null

  return (
    <group>
      {/* ── Blade ─────────────────────────────────────────────────── */}
      {/* Main blade flat */}
      <mesh position={[0, 0.005, -0.225]}>
        <boxGeometry args={[0.032, 0.020, 0.360]} />
        {metal}
      </mesh>
      {/* Spine — slightly raised back edge */}
      <mesh position={[0, 0.015, -0.220]}>
        <boxGeometry args={[0.028, 0.007, 0.345]} />
        {spine}
      </mesh>
      {/* Fuller (blood groove) */}
      <mesh position={[0.010, 0.005, -0.205]}>
        <boxGeometry args={[0.004, 0.005, 0.300]} />
        {spine}
      </mesh>
      {/* Tip taper — first step */}
      <mesh position={[0, 0.003, -0.402]}>
        <boxGeometry args={[0.022, 0.013, 0.080]} />
        {metal}
      </mesh>
      {/* Tip taper — second step (point) */}
      <mesh position={[0, 0.001, -0.441]}>
        <boxGeometry args={[0.012, 0.007, 0.044]} />
        {metal}
      </mesh>

      {/* ── Guard / Bolster ───────────────────────────────────────── */}
      <mesh position={[0, 0.002, -0.018]}>
        <boxGeometry args={[0.052, 0.022, 0.018]} />
        {bolster}
      </mesh>
      {/* Guard face detail */}
      <mesh position={[0, 0.002, -0.008]}>
        <boxGeometry args={[0.050, 0.020, 0.004]} />
        {band}
      </mesh>

      {/* ── Handle ────────────────────────────────────────────────── */}
      {/* Main grip body (wood scales) */}
      <mesh position={[0, 0.000, 0.087]}>
        <boxGeometry args={[0.033, 0.031, 0.132]} />
        {grip}
      </mesh>
      {/* Grip underside bevel */}
      <mesh position={[0, -0.017, 0.087]}>
        <boxGeometry args={[0.029, 0.005, 0.128]} />
        {band}
      </mesh>
      {/* Brass finger groove bands */}
      {[0.025, 0.060, 0.095, 0.130].map((z) => (
        <mesh key={z} position={[0, -0.002, z]}>
          <boxGeometry args={[0.035, 0.033, 0.010]} />
          {bolster}
        </mesh>
      ))}
      {/* Pommel cap */}
      <mesh position={[0, 0.001, 0.162]}>
        <boxGeometry args={[0.037, 0.035, 0.020]} />
        {bolster}
      </mesh>
      {REALISTIC && (
        <>
          {/* edge bevel highlight, choil, rivets */}
          <mesh position={[0, -0.0035, -0.225]}><boxGeometry args={[0.034, 0.004, 0.36]} />{bolster}</mesh>
          {[0.04, 0.087, 0.135].map((z) => (
            <mesh key={z} position={[0.0175, 0.0, z]}><boxGeometry args={[0.003, 0.008, 0.008]} />{bolster}</mesh>
          ))}
        </>
      )}
      {REALISTIC && hand && (
        <group position={[0, 0, 0.09]}>
          <mesh position={[0, 0.0, 0]}><boxGeometry args={[0.058, 0.06, 0.1]} />{glove}</mesh>
          {[0, 1, 2, 3].map((i) => (
            <mesh key={i} position={[-0.03, 0.0, -0.036 + i * 0.026]}><boxGeometry args={[0.014, 0.05, 0.022]} />{glove}</mesh>
          ))}
          <mesh position={[0.012, 0.034, -0.03]} rotation={[0, 0, 0.3]}><boxGeometry args={[0.02, 0.02, 0.075]} />{glove}</mesh>
          <group position={[0, -0.02, 0.07]} rotation={[0.5, -0.1, 0]}>
            <mesh position={[0, 0, 0.03]}><boxGeometry args={[0.07, 0.07, 0.07]} />{glove}</mesh>
            <mesh position={[0, 0, 0.2]}><boxGeometry args={[0.094, 0.094, 0.28]} />{cloth}</mesh>
          </group>
        </group>
      )}
    </group>
  )
}

export default function Knife() {
  const { camera } = useThree()
  const activeItem = useGameStore((s) => s.activeItem)
  const skinKey = useGameStore((s) => s.cosmetics?.knifeSkin) ?? 'default'

  const gl3 = useThree((st) => st.gl)
  const weaponScene = useMemo(() => {
    if (REALISTIC) {   // same light setup as Gun.jsx (incl. an unlit point light) => the knife shares the gun's shader programs
      const rs = makeWeaponSceneReal(gl3)
      rs.add(new THREE.PointLight('#ff9900', 0, 4))
      return rs
    }
    const s = new THREE.Scene()
    s.add(new THREE.AmbientLight('#ffffff', 3))
    return s
  }, [gl3])

  const weaponCamera = useMemo(() => new THREE.PerspectiveCamera(60, 1, 0.01, 10), [])

  const vm = useMemo(() => ({ w: 0, h: 0, fov: 60, sx: 1, sy: 1, ss: 1 }), [])

  const groupRef = useRef()
  const swingT = useRef(0)  // counts from 1 → 0 during swing

  // fxBus.knife.swing
  useLayoutEffect(() => registerFx(knife, { swing: () => { swingT.current = 1 } }), [])

  useFrame(({ gl, scene, size }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05)
    if (vm.w !== size.width || vm.h !== size.height) {   // aspect-aware viewmodel (cameraFov.js), only on resize
      vm.w = size.width; vm.h = size.height
      viewmodelParams(size.width / size.height, vm)
      weaponCamera.aspect = size.width / size.height
      weaponCamera.fov = vm.fov
      weaponCamera.updateProjectionMatrix()
    }

    if (swingT.current > 0) swingT.current = Math.max(0, swingT.current - delta / SWING_DUR)

    if (groupRef.current) {
      const t = 1 - swingT.current        // 0 → 1 as swing plays
      const arc = Math.sin(t * Math.PI)   // bell: 0 → peak → 0

      // Right-to-left slash: sweep across screen in X, roll wrist through Z
      groupRef.current.position.set(
        (0.22 - arc * 0.42) * vm.sx,   // sweeps from right to left across screen
        (-0.16 + arc * 0.06) * vm.sy,  // slight rise at peak
        -0.28 - arc * 0.04,
      )
      groupRef.current.rotation.set(
         0.10 + arc * 0.20,  // slight forward pitch
         0.10 + arc * 0.25,  // yaw inward as blade crosses body
        -0.30 - arc * 1.80,  // strong Z roll — wrist rotating through the slash
      )
      groupRef.current.scale.setScalar(vm.ss)
    }

    if (activeItem !== 'knife') return

    gl.render(scene, camera)
    gl.autoClear = false
    gl.clearDepth()
    gl.render(weaponScene, weaponCamera)
    gl.autoClear = true
  }, 1)

  return createPortal(
    <group ref={groupRef}>
      {REALISTIC ? <StaticBake key={skinKey}><HuntingKnifeModel hand /></StaticBake> : <HuntingKnifeModel />}
    </group>,
    weaponScene
  )
}
