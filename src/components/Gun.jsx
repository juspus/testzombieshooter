import { useRef, useMemo, useLayoutEffect } from 'react'
import { useThree, useFrame, createPortal } from '@react-three/fiber'
import { useGameStore } from '../store'
import { applySkin } from '../cosmetics'
import * as THREE from 'three'
import { feel, getReduceMotion } from '../cameraFeel'
import { REALISTIC } from '../graphics'
import { gunMatReal, makeWeaponSceneReal } from '../gunMaterials'
import StaticBake from './StaticBake'
import { viewmodelParams } from '../cameraFov'
import { WEAPONS } from '../weapons'
import { registerFx, gun } from '../fxBus'

const _muzzleWorld = new THREE.Vector3()

// Muzzle flash sprite: two additive star meshes (outer orange + hot white core) shared
// across all weapons -- built once, toggled via .visible for ~2 frames per shot.
// meshBasicMaterial + additive: no lighting cost, one shader program for the whole game.
function _starGeo(points, outer, inner) {
  const sh = new THREE.Shape()
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2
    const r = i % 2 === 0 ? outer : inner
    if (i === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  sh.closePath()
  return new THREE.ShapeGeometry(sh)
}
const _flashOuterGeo = _starGeo(7, 0.5, 0.16)
const _flashCoreGeo = _starGeo(5, 0.3, 0.1)
const _flashOuterMat = new THREE.MeshBasicMaterial({ color: '#ff9a2a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide })
const _flashCoreMat = new THREE.MeshBasicMaterial({ color: '#fff4d0', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide })
// Realistic flash extras: a wide soft glow and long thin spikes (same material config as above => no new program).
// Hidden except for the ~2 frames of a shot, so they cost nothing the rest of the time.
const _flashGlowGeo = new THREE.CircleGeometry(0.5, 24)
const _flashSpikeGeo = _starGeo(4, 1.0, 0.035)
const _flashGlowMat = new THREE.MeshBasicMaterial({ color: '#ff7a1a', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide })
const _flashSpikeMat = new THREE.MeshBasicMaterial({ color: '#ffc070', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide })
const DYN = { dynamic: true }   // StaticBake leaves these (animated pump, crossbow bolt) as they are
const FLASH_SIZE = { pistol: 0.16, ak47: 0.2, deagle: 0.26, shotgun: 0.32, crossbow: 0.001 }

// Wave 3 Upgrade Bench: ONE shared emissive material (created at module load) replaces every
// part material of an upgraded gun. Same material type as the normal gun mats => no new shader program.
export const UPGRADED_MAT = new THREE.MeshStandardMaterial({ color: '#2f5f70', emissive: '#14d8ff', emissiveIntensity: 0.85, metalness: 0.6, roughness: 0.35 })
export const upgradedGunMat = () => <primitive object={UPGRADED_MAT} attach="material" />
// Plain (un-skinned) gunMat for props that show weapons outside the viewmodel (Mystery Box, bench, playground).
export const plainGunMat = (color, metalness = 0.7, roughness = 0.3) => (
  <meshStandardMaterial color={color} metalness={metalness} roughness={roughness} />
)

// Realistic-only gloved hands + sleeves (viewmodel only: Gun.jsx passes `hands`, props never do).
// `hands` = { glove, cloth } material factories. Merged with the rest of the gun by StaticBake.
function Hand({ hands, p = [0, 0, 0], r = [0, 0, 0], gz = 0.07, arm = [0.7, 0, 0] }) {
  const glove = hands.glove, cloth = hands.cloth
  return (
    <group position={p} rotation={r}>
      <mesh position={[0, 0, gz / 2 + 0.014]}><boxGeometry args={[0.068, 0.082, 0.03]} />{glove('#202022')}</mesh>
      <mesh position={[-0.037, 0, 0]}><boxGeometry args={[0.012, 0.074, gz + 0.04]} />{glove('#202022')}</mesh>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[0, 0.03 - i * 0.02, -(gz / 2 + 0.011)]}>
          <boxGeometry args={[0.074, 0.018, 0.026]} />{glove('#202022')}
        </mesh>
      ))}
      <mesh position={[0.04, 0.026, 0]} rotation={[0.2, 0, 0]}><boxGeometry args={[0.022, 0.03, gz + 0.025]} />{glove('#202022')}</mesh>
      <group position={[0, -0.03, gz / 2 + 0.03]} rotation={arm}>
        <mesh position={[0, 0, 0.03]}><boxGeometry args={[0.072, 0.072, 0.07]} />{glove('#202022')}</mesh>
        <mesh position={[0, 0, 0.2]}><boxGeometry args={[0.094, 0.094, 0.28]} />{cloth('#2c3026')}</mesh>
        <mesh position={[0, 0, 0.075]}><boxGeometry args={[0.1, 0.1, 0.02]} />{cloth('#2c3026')}</mesh>
      </group>
    </group>
  )
}

export function PistolModel({ gunMat, hands }) {
  return (
    <>
      {/* Slide / upper receiver */}
      <mesh position={[0, 0.04, -0.04]}>
        <boxGeometry args={[0.065, 0.055, 0.26]} />
        {gunMat('#585858', 0.7, 0.3, 'metal')}
      </mesh>
      {/* Lower frame */}
      <mesh position={[0, -0.01, 0.02]}>
        <boxGeometry args={[0.06, 0.045, 0.18]} />
        {gunMat('#636363', 0.5, 0.4, 'metal')}
      </mesh>
      {/* Barrel */}
      <mesh position={[0, 0.02, -0.22]}>
        <boxGeometry args={[0.032, 0.032, 0.18]} />
        {gunMat('#444', 0.9, 0.15, 'dark')}
      </mesh>
      {/* Grip */}
      <mesh position={[0, -0.1, 0.06]} rotation={[0.15, 0, 0]}>
        <boxGeometry args={[0.058, 0.13, 0.082]} />
        {gunMat('#3a3a3a', 0.1, 0.95, 'grip')}
      </mesh>
      {/* Trigger guard */}
      <mesh position={[0, -0.035, 0.02]}>
        <boxGeometry args={[0.045, 0.014, 0.075]} />
        {gunMat('#555', 0.4, 0.5, 'dark')}
      </mesh>
      {/* Sight rear */}
      <mesh position={[0, 0.075, 0.08]}>
        <boxGeometry args={[0.05, 0.018, 0.014]} />
        {gunMat('#666', 0.6, 0.3, 'accent')}
      </mesh>
      {/* Sight front */}
      <mesh position={[0, 0.075, -0.14]}>
        <boxGeometry args={[0.01, 0.018, 0.01]} />
        {gunMat('#666', 0.6, 0.3, 'accent')}
      </mesh>
      {hands && (
        <>
          {/* ejection port, slide serrations, bore, trigger, hammer, mag base plate, 3-dot sights */}
          <mesh position={[0.034, 0.05, -0.02]}><boxGeometry args={[0.004, 0.03, 0.06]} />{gunMat('#0b0b0b', 0.5, 0.6, 'dark')}</mesh>
          {[0.03, 0.045, 0.06, 0.075, 0.09].flatMap((z) => [-1, 1].map((sd) => (
            <mesh key={z + '' + sd} position={[sd * 0.033, 0.04, z]}><boxGeometry args={[0.004, 0.044, 0.006]} />{gunMat('#222', 0.8, 0.5, 'dark')}</mesh>
          )))}
          <mesh position={[0, 0.011, -0.04]}><boxGeometry args={[0.066, 0.004, 0.2]} />{gunMat('#262626', 0.8, 0.5, 'dark')}</mesh>
          <mesh position={[0, 0.02, -0.311]}><boxGeometry args={[0.018, 0.018, 0.004]} />{gunMat('#040404', 0.2, 0.9, 'dark')}</mesh>
          <mesh position={[0, -0.03, 0.005]} rotation={[0.25, 0, 0]}><boxGeometry args={[0.008, 0.028, 0.012]} />{gunMat('#444', 0.9, 0.35, 'metal')}</mesh>
          <mesh position={[0, 0.07, 0.125]} rotation={[-0.4, 0, 0]}><boxGeometry args={[0.012, 0.022, 0.012]} />{gunMat('#333', 0.9, 0.4, 'dark')}</mesh>
          <mesh position={[0, -0.168, 0.075]} rotation={[0.15, 0, 0]}><boxGeometry args={[0.062, 0.01, 0.088]} />{gunMat('#2a2a2a', 0.2, 0.7, 'dark')}</mesh>
          <mesh position={[-0.015, 0.0775, 0.0875]}><boxGeometry args={[0.007, 0.007, 0.002]} />{gunMat('#e8e8d0', 0, 0.6, 'accent')}</mesh>
          <mesh position={[0.015, 0.0775, 0.0875]}><boxGeometry args={[0.007, 0.007, 0.002]} />{gunMat('#e8e8d0', 0, 0.6, 'accent')}</mesh>
          <mesh position={[0, 0.0775, -0.1345]}><boxGeometry args={[0.007, 0.007, 0.002]} />{gunMat('#e8e8d0', 0, 0.6, 'accent')}</mesh>
          <Hand hands={hands} p={[0, -0.1, 0.065]} r={[0.15, 0, 0]} gz={0.075} arm={[0.9, -0.15, 0]} />
        </>
      )}
    </>
  )
}

export function AKModel({ gunMat, hands }) {
  const metal  = (color) => gunMat(color, 0.8, 0.25, 'metal')
  const dark   = (color) => gunMat(color, 0.8, 0.25, 'dark')
  const wood   = (color) => gunMat(color, 0.0, 0.92, 'wood')
  const grip   = ()      => gunMat('#252525', 0.1, 0.9, 'grip')
  return (
    <>
      {/* Upper receiver */}
      <mesh position={[0, 0.03, -0.10]}>
        <boxGeometry args={[0.095, 0.058, 0.40]} />
        {metal('#3c3c3c')}
      </mesh>

      {/* Barrel */}
      <mesh position={[0, 0.030, -0.44]}>
        <boxGeometry args={[0.028, 0.028, 0.44]} />
        {metal('#2e2e2e')}
      </mesh>

      {/* Gas tube above barrel */}
      <mesh position={[0, 0.062, -0.33]}>
        <boxGeometry args={[0.018, 0.018, 0.24]} />
        {metal('#383838')}
      </mesh>

      {/* Wooden handguard (below barrel front half) */}
      <mesh position={[0, 0.005, -0.29]}>
        <boxGeometry args={[0.052, 0.030, 0.22]} />
        {wood('#5c3210')}
      </mesh>

      {/* Wooden stock */}
      <mesh position={[0, -0.008, 0.225]} rotation={[-0.07, 0, 0]}>
        <boxGeometry args={[0.058, 0.072, 0.25]} />
        {wood('#5c3210')}
      </mesh>
      {/* Stock toe (slightly angled end) */}
      <mesh position={[0, -0.025, 0.345]} rotation={[-0.18, 0, 0]}>
        <boxGeometry args={[0.055, 0.048, 0.06]} />
        {wood('#4e2a0c')}
      </mesh>

      {/* Pistol grip */}
      <mesh position={[0, -0.105, 0.055]} rotation={[0.22, 0, 0]}>
        <boxGeometry args={[0.052, 0.115, 0.068]} />
        {grip()}
      </mesh>

      {/* Trigger guard */}
      <mesh position={[0, -0.04, -0.01]}>
        <boxGeometry args={[0.040, 0.013, 0.09]} />
        {dark('#444')}
      </mesh>

      {/* Banana magazine — 3 angled segments */}
      <mesh position={[0, -0.088, -0.055]} rotation={[-0.08, 0, 0]}>
        <boxGeometry args={[0.058, 0.055, 0.075]} />
        {dark('#2a2a1a')}
      </mesh>
      <mesh position={[0, -0.148, -0.080]} rotation={[-0.20, 0, 0]}>
        <boxGeometry args={[0.056, 0.068, 0.085]} />
        {dark('#2a2a1a')}
      </mesh>
      <mesh position={[0, -0.208, -0.092]} rotation={[-0.30, 0, 0]}>
        <boxGeometry args={[0.054, 0.042, 0.055]} />
        {dark('#252515')}
      </mesh>

      {/* Front sight post */}
      <mesh position={[0, 0.068, -0.64]}>
        <boxGeometry args={[0.036, 0.065, 0.038]} />
        {dark('#333')}
      </mesh>

      {/* Rear sight */}
      <mesh position={[0, 0.068, -0.02]}>
        <boxGeometry args={[0.055, 0.024, 0.038]} />
        {dark('#444')}
      </mesh>
      {hands && (
        <>
          {/* dust cover seam, ejection port, charging handle, gas block, muzzle brake, mag ribs, heat shield, cleaning rod, selector, buttplate, trigger */}
          <mesh position={[0, 0.0605, -0.10]}><boxGeometry args={[0.07, 0.003, 0.38]} />{dark('#1a1a1a')}</mesh>
          <mesh position={[0.048, 0.035, -0.08]}><boxGeometry args={[0.004, 0.034, 0.085]} />{dark('#070707')}</mesh>
          <mesh position={[0.055, 0.045, -0.09]}><boxGeometry args={[0.016, 0.014, 0.03]} />{metal('#4a4a4a')}</mesh>
          <mesh position={[0, 0.045, -0.50]}><boxGeometry args={[0.04, 0.05, 0.04]} />{dark('#242424')}</mesh>
          <mesh position={[0, 0.03, -0.675]}><boxGeometry args={[0.036, 0.036, 0.075]} />{dark('#1c1c1c')}</mesh>
          <mesh position={[0, 0.04, -0.7125]}><boxGeometry args={[0.02, 0.012, 0.004]} />{dark('#020202')}</mesh>
          <mesh position={[0, 0.0675, -0.03]}><boxGeometry args={[0.03, 0.012, 0.09]} />{metal('#303030')}</mesh>
          {[-0.1, -0.15, -0.2].map((y, i) => (
            <mesh key={i} position={[0, y + 0.01, -0.07 - i * 0.026]} rotation={[-0.08 - i * 0.1, 0, 0]}><boxGeometry args={[0.06, 0.004, 0.06]} />{dark('#191910')}</mesh>
          ))}
          <mesh position={[0, 0.03, -0.29]}><boxGeometry args={[0.05, 0.004, 0.2]} />{metal('#2a2a2a')}</mesh>
          <mesh position={[0, -0.016, -0.42]}><boxGeometry args={[0.008, 0.008, 0.3]} />{metal('#555')}</mesh>
          <mesh position={[0.049, 0.01, -0.04]}><boxGeometry args={[0.004, 0.012, 0.07]} />{metal('#555')}</mesh>
          <mesh position={[0, -0.012, 0.358]} rotation={[-0.18, 0, 0]}><boxGeometry args={[0.06, 0.07, 0.008]} />{dark('#111')}</mesh>
          <mesh position={[0, -0.036, -0.005]}><boxGeometry args={[0.006, 0.026, 0.01]} />{metal('#555')}</mesh>
          <Hand hands={hands} p={[0, -0.1, 0.06]} r={[0.22, 0, 0]} gz={0.068} arm={[0.9, -0.12, 0]} />
          <Hand hands={hands} p={[0.0, -0.045, -0.29]} r={[0, 0, -1.5]} gz={0.036} arm={[0.3, 0.7, 0]} />
        </>
      )}
    </>
  )
}

export function DeagleModel({ gunMat, hands }) {
  const chrome = (r = 0.15) => gunMat('#aaaaaa', 0.9, r, 'chrome')
  const dark   = ()         => gunMat('#2e2e2e', 0.8, 0.2, 'dark')
  return (
    <>
      {/* Main slide — large and boxy */}
      <mesh position={[0, 0.04, -0.06]}>
        <boxGeometry args={[0.085, 0.075, 0.32]} />
        {chrome()}
      </mesh>

      {/* Slide top rib */}
      <mesh position={[0, 0.085, -0.06]}>
        <boxGeometry args={[0.030, 0.014, 0.32]} />
        {chrome(0.3)}
      </mesh>

      {/* Barrel — extends prominently past slide */}
      <mesh position={[0, 0.025, -0.30]}>
        <boxGeometry args={[0.038, 0.038, 0.22]} />
        {dark()}
      </mesh>

      {/* Frame / lower receiver */}
      <mesh position={[0, -0.01, 0.00]}>
        <boxGeometry args={[0.078, 0.052, 0.20]} />
        {chrome(0.25)}
      </mesh>

      {/* Trigger guard — large loop */}
      <mesh position={[0, -0.042, 0.01]}>
        <boxGeometry args={[0.058, 0.016, 0.095]} />
        {chrome(0.3)}
      </mesh>

      {/* Grip — chunky, checkered */}
      <mesh position={[0, -0.125, 0.08]} rotation={[0.12, 0, 0]}>
        <boxGeometry args={[0.075, 0.155, 0.105]} />
        {gunMat('#1a1a1a', 0.1, 0.95, 'grip')}
      </mesh>

      {/* Rear sight — wide notch block */}
      <mesh position={[0, 0.098, 0.08]}>
        <boxGeometry args={[0.065, 0.022, 0.018]} />
        {dark()}
      </mesh>

      {/* Front sight — tall post */}
      <mesh position={[0, 0.098, -0.22]}>
        <boxGeometry args={[0.014, 0.026, 0.012]} />
        {dark()}
      </mesh>

      {/* Rear serrations on slide (3 thin slabs) */}
      {[-0.02, 0.02, 0.06].map((z, i) => (
        <mesh key={i} position={[0.044, 0.04, z]}>
          <boxGeometry args={[0.006, 0.065, 0.012]} />
          {chrome(0.4)}
        </mesh>
      ))}
      {hands && (
        <>
          {/* top rail slots, ejection port, muzzle bore, slide release, trigger, grip panels, mag base */}
          {[-0.16, -0.12, -0.08, -0.04, 0, 0.04, 0.08].map((z) => (
            <mesh key={z} position={[0, 0.094, z - 0.02]}><boxGeometry args={[0.032, 0.004, 0.012]} />{dark()}</mesh>
          ))}
          <mesh position={[-0.0435, 0.055, -0.1]}><boxGeometry args={[0.004, 0.032, 0.085]} />{gunMat('#050505', 0.5, 0.6, 'dark')}</mesh>
          <mesh position={[0, 0.025, -0.411]}><boxGeometry args={[0.026, 0.026, 0.004]} />{gunMat('#030303', 0.2, 0.9, 'dark')}</mesh>
          <mesh position={[0.042, 0.01, -0.03]}><boxGeometry args={[0.006, 0.014, 0.03]} />{dark()}</mesh>
          <mesh position={[0, -0.04, 0.0]} rotation={[0.25, 0, 0]}><boxGeometry args={[0.008, 0.03, 0.012]} />{dark()}</mesh>
          {[-1, 1].map((sd) => (
            <mesh key={sd} position={[sd * 0.0395, -0.125, 0.082]} rotation={[0.12, 0, 0]}><boxGeometry args={[0.005, 0.14, 0.09]} />{gunMat('#0e0e0e', 0.1, 0.95, 'grip')}</mesh>
          ))}
          <mesh position={[0, -0.208, 0.092]} rotation={[0.12, 0, 0]}><boxGeometry args={[0.08, 0.012, 0.11]} />{dark()}</mesh>
          <Hand hands={hands} p={[0, -0.125, 0.085]} r={[0.12, 0, 0]} gz={0.105} arm={[0.85, -0.15, 0]} />
        </>
      )}
    </>
  )
}

export function ShotgunModel({ gunMat, pumpRef, hands }) {
  const metal = (c) => gunMat(c, 0.75, 0.3, 'metal')
  const dark  = (c) => gunMat(c, 0.75, 0.3, 'dark')
  const wood  = (c) => gunMat(c, 0.0,  0.9, 'wood')
  return (
    <>
      {/* Receiver / action block — wide and tall */}
      <mesh position={[0, 0.022, 0.02]}>
        <boxGeometry args={[0.120, 0.100, 0.22]} />
        {metal('#2e2e2e')}
      </mesh>

      {/* Main barrel — thick */}
      <mesh position={[0, 0.028, -0.36]}>
        <boxGeometry args={[0.058, 0.058, 0.54]} />
        {metal('#252525')}
      </mesh>

      {/* Muzzle end cap — pronounced flare */}
      <mesh position={[0, 0.028, -0.640]}>
        <boxGeometry args={[0.072, 0.072, 0.036]} />
        {dark('#333')}
      </mesh>

      {/* Tubular magazine under barrel — thick */}
      <mesh position={[0, -0.024, -0.30]}>
        <boxGeometry args={[0.048, 0.048, 0.46]} />
        {dark('#303030')}
      </mesh>

      {/* Pump / forend — chunky wood grip, animated on shot */}
      <mesh ref={pumpRef} position={[0, -0.012, -0.24]} userData={DYN}>
        <boxGeometry args={[0.095, 0.075, 0.20]} />
        {wood('#5a3010')}
        {hands && (
          <StaticBake>
            {[-0.07, -0.045, -0.02, 0.005, 0.03, 0.055].map((z) => (
              <mesh key={z} position={[0, -0.0385, z]}><boxGeometry args={[0.08, 0.004, 0.008]} />{wood('#2a1406')}</mesh>
            ))}
            <Hand hands={hands} p={[0, -0.005, 0]} r={[0, 0, -1.5]} gz={0.07} arm={[0.3, 0.7, 0]} />
          </StaticBake>
        )}
      </mesh>

      {/* Wood stock — wide and solid */}
      <mesh position={[0, -0.004, 0.205]} rotation={[-0.05, 0, 0]}>
        <boxGeometry args={[0.090, 0.100, 0.25]} />
        {wood('#5a3010')}
      </mesh>
      {/* Stock toe */}
      <mesh position={[0, -0.022, 0.330]} rotation={[-0.14, 0, 0]}>
        <boxGeometry args={[0.086, 0.075, 0.08]} />
        {wood('#4e2a0c')}
      </mesh>

      {/* Pistol grip wrist */}
      <mesh position={[0, -0.058, 0.105]} rotation={[0.08, 0, 0]}>
        <boxGeometry args={[0.082, 0.068, 0.10]} />
        {wood('#4a2808')}
      </mesh>

      {/* Trigger guard */}
      <mesh position={[0, -0.050, 0.022]}>
        <boxGeometry args={[0.068, 0.016, 0.10]} />
        {dark('#3a3a3a')}
      </mesh>

      {/* Front bead sight */}
      <mesh position={[0, 0.063, -0.60]}>
        <boxGeometry args={[0.014, 0.018, 0.012]} />
        {gunMat('#aaa', 0.9, 0.2, 'accent')}
      </mesh>

      {/* Shell ejection port */}
      <mesh position={[0.063, 0.024, 0.01]}>
        <boxGeometry args={[0.008, 0.038, 0.08]} />
        {dark('#1a1a1a')}
      </mesh>
      {hands && (
        <>
          {/* barrel rib, magazine cap, loading gate, trigger, safety, sling swivel, buttplate, receiver top */}
          <mesh position={[0, 0.0585, -0.36]}><boxGeometry args={[0.014, 0.004, 0.54]} />{metal('#3a3a3a')}</mesh>
          <mesh position={[0, -0.024, -0.545]}><boxGeometry args={[0.058, 0.058, 0.03]} />{dark('#222')}</mesh>
          <mesh position={[0, -0.03, 0.02]}><boxGeometry args={[0.07, 0.006, 0.07]} />{dark('#111')}</mesh>
          <mesh position={[0, -0.04, 0.025]} rotation={[0.25, 0, 0]}><boxGeometry args={[0.008, 0.028, 0.012]} />{metal('#444')}</mesh>
          <mesh position={[0, 0.076, 0.06]}><boxGeometry args={[0.012, 0.008, 0.02]} />{metal('#555')}</mesh>
          <mesh position={[0, -0.055, 0.27]}><boxGeometry args={[0.012, 0.012, 0.02]} />{metal('#555')}</mesh>
          <mesh position={[0, -0.03, 0.375]} rotation={[-0.14, 0, 0]}><boxGeometry args={[0.088, 0.085, 0.01]} />{gunMat('#101010', 0.0, 0.95, 'grip')}</mesh>
          <mesh position={[0, 0.0655, 0.11]}><boxGeometry args={[0.1, 0.006, 0.08]} />{dark('#1b1b1b')}</mesh>
          <Hand hands={hands} p={[0, -0.06, 0.115]} r={[0.08, 0, 0]} gz={0.1} arm={[0.9, -0.15, 0]} />
        </>
      )}
    </>
  )
}

export function FlamethrowerModel({ gunMat, hands }) {
  const metal = (c) => gunMat(c, 0.75, 0.35, 'metal')
  const dark  = (c) => gunMat(c, 0.75, 0.35, 'dark')
  const tank  = (c) => gunMat(c, 0.6, 0.4, 'accent')
  return (
    <>
      {/* Fuel tank — large cylinder slung under/behind the nozzle */}
      <mesh position={[0.01, -0.05, 0.16]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.085, 0.085, 0.34, 16]} />
        {tank('#5a1f12')}
      </mesh>
      {/* Tank end caps */}
      <mesh position={[0.01, -0.05, -0.01]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.088, 0.088, 0.02, 16]} />
        {dark('#3a3a3a')}
      </mesh>
      <mesh position={[0.01, -0.05, 0.33]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.088, 0.088, 0.02, 16]} />
        {dark('#3a3a3a')}
      </mesh>
      {/* Tank stencil stripe */}
      <mesh position={[0.01, -0.012, 0.16]}>
        <boxGeometry args={[0.005, 0.02, 0.30]} />
        {gunMat('#d9b400', 0.2, 0.7, 'accent')}
      </mesh>
      {/* Pressure gauge */}
      <mesh position={[0.01, 0.03, 0.02]}>
        <cylinderGeometry args={[0.022, 0.022, 0.025, 10]} />
        {metal('#888')}
      </mesh>

      {/* Main receiver block, bridges tank to nozzle */}
      <mesh position={[0, 0.02, -0.06]}>
        <boxGeometry args={[0.090, 0.085, 0.16]} />
        {metal('#3c3c3c')}
      </mesh>

      {/* Fuel hose — curves from tank to receiver */}
      <mesh position={[0.045, -0.005, 0.05]} rotation={[0.2, 0, 0.35]}>
        <cylinderGeometry args={[0.018, 0.018, 0.20, 8]} />
        {gunMat('#1a1a1a', 0.2, 0.85, 'dark')}
      </mesh>

      {/* Igniter housing */}
      <mesh position={[0, 0.035, -0.16]}>
        <boxGeometry args={[0.060, 0.050, 0.06]} />
        {metal('#2e2e2e')}
      </mesh>
      {/* Pilot light glow */}
      <mesh position={[0, 0.035, -0.20]}>
        <sphereGeometry args={[0.018, 8, 8]} />
        {hands ? gunMat('#ff6a00', 0.2, 0.6, 'accent', '#ff6a00', 2.5) : <meshStandardMaterial color="#ff6a00" emissive="#ff6a00" emissiveIntensity={2.5} />}
      </mesh>

      {/* Nozzle barrel — wide tapering tube */}
      <mesh position={[0, 0.03, -0.42]}>
        <cylinderGeometry args={[0.040, 0.052, 0.46, 12]} />
        {metal('#2a2a2a')}
      </mesh>
      {/* Nozzle tip flare */}
      <mesh position={[0, 0.03, -0.66]}>
        <cylinderGeometry args={[0.034, 0.046, 0.06, 12]} />
        {metal('#1f1f1f')}
      </mesh>
      {/* Nozzle rim */}
      <mesh position={[0, 0.03, -0.695]}>
        <cylinderGeometry args={[0.036, 0.036, 0.015, 12]} />
        {metal('#444')}
      </mesh>

      {/* Pistol grip */}
      <mesh position={[0, -0.105, -0.02]} rotation={[0.18, 0, 0]}>
        <boxGeometry args={[0.060, 0.135, 0.075]} />
        {gunMat('#1c1c1c', 0.1, 0.9, 'grip')}
      </mesh>
      {/* Trigger guard */}
      <mesh position={[0, -0.045, -0.05]}>
        <boxGeometry args={[0.046, 0.014, 0.085]} />
        {dark('#3a3a3a')}
      </mesh>

      {/* Shoulder strap mount */}
      <mesh position={[0.01, -0.05, 0.33]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.03, 0.006, 6, 10]} />
        {dark('#222')}
      </mesh>
      {hands && (
        <>
          {/* nozzle cooling rings, tank bands, valve wheel */}
          {[-0.25, -0.33, -0.41, -0.49, -0.57].map((z) => (
            <mesh key={z} position={[0, 0.03, z]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.049 + (z + 0.25) * 0.02, 0.049 + (z + 0.25) * 0.02, 0.012, 12]} />{metal('#333')}</mesh>
          ))}
          <mesh position={[0.09, -0.05, 0.1]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.03, 0.03, 0.01, 12]} />{metal('#6a6a6a')}</mesh>
          {[0.06, 0.26].map((z) => (
            <mesh key={z} position={[0.01, -0.05, z]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.089, 0.089, 0.014, 16]} />{dark('#222')}</mesh>
          ))}
          <Hand hands={hands} p={[0, -0.105, -0.02]} r={[0.18, 0, 0]} gz={0.075} arm={[0.9, -0.15, 0]} />
        </>
      )}
    </>
  )
}

// Crossbow (Mystery Box exclusive): wooden stock, steel prod + string, one bolt on the rail.
// `boltRef` lets the viewmodel hide the bolt while the crossbow is unloaded.
export function CrossbowModel({ gunMat, boltRef, hands }) {
  const wood = (c) => gunMat(c, 0.0, 0.9, 'wood')
  const steel = (c) => gunMat(c, 0.8, 0.3, 'metal')
  return (
    <>
      {/* Stock */}
      <mesh position={[0, -0.005, 0.12]}>
        <boxGeometry args={[0.05, 0.065, 0.52]} />
        {wood('#5a3416')}
      </mesh>
      {/* Grip */}
      <mesh position={[0, -0.095, 0.12]} rotation={[0.2, 0, 0]}>
        <boxGeometry args={[0.045, 0.12, 0.06]} />
        {wood('#3e2410')}
      </mesh>
      {/* Rail / flight groove */}
      <mesh position={[0, 0.034, -0.14]}>
        <boxGeometry args={[0.03, 0.02, 0.5]} />
        {steel('#555')}
      </mesh>
      {/* Prod (limbs), swept forward at the tips */}
      <mesh position={[-0.1, 0.04, -0.29]} rotation={[0, 0.32, 0]}>
        <boxGeometry args={[0.2, 0.024, 0.034]} />
        {steel('#2d2d30')}
      </mesh>
      <mesh position={[0.1, 0.04, -0.29]} rotation={[0, -0.32, 0]}>
        <boxGeometry args={[0.2, 0.024, 0.034]} />
        {steel('#2d2d30')}
      </mesh>
      {/* Stirrup */}
      <mesh position={[0, 0.0, -0.4]}>
        <boxGeometry args={[0.06, 0.02, 0.05]} />
        {steel('#444')}
      </mesh>
      {/* String */}
      <mesh position={[0, 0.04, -0.23]}>
        <boxGeometry args={[0.34, 0.004, 0.004]} />
        {gunMat('#d8cfae', 0, 1, 'accent')}
      </mesh>
      {/* Bolt */}
      <group ref={boltRef} userData={DYN}>
        <mesh position={[0, 0.052, -0.17]}>
          <boxGeometry args={[0.011, 0.011, 0.42]} />
          {steel('#aaa')}
        </mesh>
        <mesh position={[0, 0.052, -0.4]}>
          <boxGeometry args={[0.022, 0.022, 0.05]} />
          {steel('#ddd')}
        </mesh>
        <mesh position={[0, 0.052, 0.02]}>
          <boxGeometry args={[0.04, 0.012, 0.05]} />
          {gunMat('#a33', 0, 0.9, 'accent')}
        </mesh>
      </group>
      {hands && (
        <>
          {/* limb cams, trigger, latch, stock butt */}
          {[-1, 1].map((sd) => (
            <mesh key={sd} position={[sd * 0.19, 0.04, -0.34]}><cylinderGeometry args={[0.014, 0.014, 0.03, 10]} />{steel('#444')}</mesh>
          ))}
          <mesh position={[0, -0.04, 0.06]} rotation={[0.2, 0, 0]}><boxGeometry args={[0.006, 0.03, 0.012]} />{steel('#555')}</mesh>
          <mesh position={[0, 0.03, 0.04]}><boxGeometry args={[0.03, 0.012, 0.04]} />{steel('#3a3a3a')}</mesh>
          <mesh position={[0, -0.01, 0.385]}><boxGeometry args={[0.052, 0.07, 0.012]} />{gunMat('#101010', 0, 0.95, 'grip')}</mesh>
          <Hand hands={hands} p={[0, -0.095, 0.125]} r={[0.2, 0, 0]} gz={0.06} arm={[0.9, -0.15, 0]} />
          <Hand hands={hands} p={[0, -0.005, -0.12]} r={[0, 0, -1.5]} gz={0.065} arm={[0.3, 0.7, 0]} />
        </>
      )}
    </>
  )
}

export default function Gun() {
  const { camera } = useThree()
  const weapon = useGameStore((s) => s.weapon)
  const activeItem = useGameStore((s) => s.activeItem)
  const skin = useGameStore((s) => s.cosmetics.skin)  // cosmetic only; read once here, not in the factory
  const isAK = weapon === 'ak47'
  const isDeagle = weapon === 'deagle'
  const isShotgun = weapon === 'shotgun'
  const isFlamethrower = weapon === 'flamethrower'
  const isCrossbow = weapon === 'crossbow'
  const upgraded = useGameStore((s) => !!s.upgradedWeapons[s.weapon])  // Upgrade Bench glow
  const boltRef = useRef()

  const gl3 = useThree((st) => st.gl)
  const weaponScene = useMemo(() => {
    if (REALISTIC) return makeWeaponSceneReal(gl3)   // ambient + key light + environment (gunMaterials.js)
    const s = new THREE.Scene()
    s.add(new THREE.AmbientLight('#ffffff', 3))
    return s
  }, [gl3])

  const weaponCamera = useMemo(
    () => new THREE.PerspectiveCamera(60, 1, 0.01, 10),
    []
  )

  const vm = useMemo(() => ({ w: 0, h: 0, fov: 60, sx: 1, sy: 1, ss: 1 }), [])

  const groupRef = useRef()
  const modelRef = useRef()   // meshes only: the muzzle light stays visible so the weapon scene's light count never changes
  const flashRef = useRef()
  const flashSpriteRef = useRef()
  const pumpRef = useRef()
  const recoil = useRef(0)
  const flashLife = useRef(0)
  const flashSize = useRef(0.16)
  const spring = useRef({ x: 0, v: 0, t: 0 })   // realistic recoil: damped spring (kick, overshoot, settle)
  const pumpAnim = useRef(0)
  const flameActive = useRef(false)
  const flameTime = useRef(0)

  // fxBus.gun: fire / pump / flame glow / muzzle position (Player and the weapon files drive the viewmodel)
  useLayoutEffect(() => registerFx(gun, {
    fire: () => {
      recoil.current = 1
      flashLife.current = 1
      spring.current.v = getReduceMotion() ? 12 : 30
      if (flashSpriteRef.current) {
        flashSpriteRef.current.rotation.z = Math.random() * Math.PI * 2
        if (REALISTIC) flashSpriteRef.current.scale.setScalar(flashSize.current * (0.8 + Math.random() * 0.5))
      }
    },
    pump: () => { pumpAnim.current = 1 },
    setFlameActive: (active) => { flameActive.current = active },
    getMuzzlePosition: () => _muzzleWorld.clone(),
  }), [])

  useFrame(({ gl, scene, size }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05)
    // Aspect-aware viewmodel (cameraFov.js): landscape is fov 60 with scales 1, upright widens the fov and
    // pulls the offsets in so the gun stays in frame. Recomputed only when the size changes.
    if (vm.w !== size.width || vm.h !== size.height) {
      vm.w = size.width; vm.h = size.height
      viewmodelParams(size.width / size.height, vm)
      weaponCamera.aspect = size.width / size.height
      weaponCamera.fov = vm.fov
      weaponCamera.updateProjectionMatrix()
    }

    if (recoil.current > 0) recoil.current = Math.max(0, recoil.current - delta * 10)
    let rk = recoil.current
    if (REALISTIC) {   // damped spring: sharp kick, small overshoot, natural settle; reduce-motion keeps it gentle
      const sp = spring.current
      sp.v += (-420 * sp.x - 22 * sp.v) * delta
      sp.x += sp.v * delta
      rk = sp.x > 0 ? sp.x : sp.x * 0.5
      if (rk > 1.3) rk = 1.3
      sp.t += delta
    }
    if (flashRef.current) {
      if (isFlamethrower) {
        if (flameActive.current) {
          flameTime.current += delta
          flashRef.current.intensity = 3 + Math.sin(flameTime.current * 40) * 1.2 + Math.random() * 0.6
        } else {
          flashRef.current.intensity = 0
        }
      } else {
        flashLife.current = Math.max(0, flashLife.current - delta * 20)
        flashRef.current.intensity = isCrossbow ? 0 : flashLife.current * 4
      }
    }
    // Sprite shows for the first ~2 frames of the flash only
    if (flashSpriteRef.current) flashSpriteRef.current.visible = !isFlamethrower && !isCrossbow && flashLife.current > 0.4

    // Pump animation: sine arc so forend slides back then snaps forward
    if (pumpAnim.current > 0) {
      pumpAnim.current = Math.max(0, pumpAnim.current - delta / 0.42)
      if (pumpRef.current) {
        const t = 1 - pumpAnim.current
        pumpRef.current.position.z = -0.24 + Math.sin(t * Math.PI) * 0.14
      }
    }

    if (groupRef.current) {
      if (isAK) {
        const recoilZ = rk * 0.04
        const recoilAngle = rk * 0.10
        groupRef.current.position.set(0.10, -0.26, -(0.30 - recoilZ))
        groupRef.current.rotation.set(recoilAngle, 0, 0)
      } else if (isDeagle) {
        const recoilZ = rk * 0.05
        const recoilAngle = rk * 0.22
        groupRef.current.position.set(0.21, -0.21, -(0.36 - recoilZ))
        groupRef.current.rotation.set(recoilAngle, 0, 0)
      } else if (isShotgun) {
        const recoilZ = rk * 0.05
        const recoilAngle = rk * 0.14
        groupRef.current.position.set(0.11, -0.27, -(0.28 - recoilZ))
        groupRef.current.rotation.set(recoilAngle, 0, 0)
      } else if (isFlamethrower) {
        // Continuous low-amplitude jitter while spraying instead of a discrete recoil kick
        const jitterX = flameActive.current ? Math.sin(flameTime.current * 23) * 0.006 : 0
        const jitterY = flameActive.current ? Math.cos(flameTime.current * 17) * 0.005 : 0
        groupRef.current.position.set(0.18 + jitterX, -0.25 + jitterY, -0.28)
        groupRef.current.rotation.set(0, 0, 0)
      } else if (isCrossbow) {
        // Hard kick back + muzzle climb, then (while reloading) a cranking wobble and dip
        const st = useGameStore.getState()
        const crank = st.isReloading ? Math.sin(performance.now() * 0.016) : 0
        groupRef.current.position.set(0.17 + crank * 0.006, -0.24 - (st.isReloading ? 0.035 : 0), -(0.5 - rk * 0.11))
        groupRef.current.rotation.set(rk * 0.2 + (st.isReloading ? 0.12 : 0), 0, crank * 0.07)
        if (boltRef.current) boltRef.current.visible = st.bulletsInClip > 0 && !st.isReloading
      } else {
        const recoilZ = rk * 0.06
        const recoilAngle = rk * 0.18
        groupRef.current.position.set(0.22, -0.22, -(0.38 - recoilZ))
        groupRef.current.rotation.set(recoilAngle, 0, 0)
      }
      // Sway (viewmodel lags aim, springs back) + walking bob, from cameraFeel
      const g = groupRef.current
      g.position.x += feel.lagX * 0.8 + feel.gunBobX
      g.position.y += -feel.lagY * 0.8 + feel.gunBobY
      g.rotation.y -= feel.lagX
      g.rotation.x -= feel.lagY
      g.position.x *= vm.sx
      g.position.y *= vm.sy
      if (REALISTIC && !getReduceMotion()) {   // idle breathing: tiny, slow, visual only
        const br = Math.sin(spring.current.t * 1.7)
        g.position.y += br * 0.0012
        g.rotation.x += br * 0.002
        g.rotation.z += Math.sin(spring.current.t * 0.9) * 0.0015 + rk * 0.015
      }
      g.scale.setScalar(vm.ss)
      if (modelRef.current) modelRef.current.visible = !useGameStore.getState().benchBusy   // the gun is inside the Upgrade Bench
      g.updateMatrixWorld()
    }

    const muzzleLocal = isAK
      ? new THREE.Vector3(0.10, -0.237, -0.82)
      : isDeagle
        ? new THREE.Vector3(0.21, -0.195, -0.73)
        : isShotgun
          ? new THREE.Vector3(0.11, -0.245, -0.75)
          : isFlamethrower
            ? new THREE.Vector3(0.18, -0.22, -0.95)
            : isCrossbow
              ? new THREE.Vector3(0.15, -0.16, -0.7)
              : new THREE.Vector3(0.22, -0.20, -0.69)
    muzzleLocal.x *= vm.sx
    muzzleLocal.y *= vm.sy
    muzzleLocal.applyMatrix4(camera.matrixWorld)
    _muzzleWorld.copy(muzzleLocal)

    // Knife.jsx handles the full render cycle when knife is active
    if (activeItem !== 'gun') return

    gl.render(scene, camera)
    gl.autoClear = false
    gl.clearDepth()
    gl.render(weaponScene, weaponCamera)
    gl.autoClear = true
  }, 1)

  // `role` ('metal' | 'dark' | 'wood' | 'grip' | 'chrome' | 'accent') lets a cosmetic skin
  // override color/metalness/roughness. Same material type + props => same shader program.
  // applySkin is a lookup into frozen module-level palettes (no allocation).
  const gunMat = (color, metalness = 0.7, roughness = 0.3, role, emissive, emissiveIntensity) => {
    if (upgraded) return upgradedGunMat()
    const o = role ? applySkin(skin, role) : null
    if (REALISTIC) {
      const m = gunMatReal(o ? o.color : color, o ? o.metalness : metalness, o ? o.roughness : roughness, role, emissive, emissiveIntensity)
      return <primitive object={m} attach="material" />
    }
    return (
      <meshStandardMaterial
        color={o ? o.color : color}
        metalness={o ? o.metalness : metalness}
        roughness={o ? o.roughness : roughness}
      />
    )
  }

  // The model comes from the weapon's own file (`model` in src/weapons/<gun>.js); each model reads only the refs it needs.
  const GunModel = WEAPON_MODELS[weapon] ?? PistolModel

  flashSize.current = FLASH_SIZE[weapon] ?? 0.16
  // Gloved hands (realistic only): glove / sleeve materials come from the same cached family as the gun.
  const hands = REALISTIC && !upgraded ? HANDS : null

  const flashZ = isCrossbow ? -0.5 : isAK ? -0.65 : isDeagle ? -0.40 : isShotgun ? -0.58 : isFlamethrower ? -0.66 : -0.31

  return createPortal(
    <group ref={groupRef}>
      <group ref={modelRef}>
      {REALISTIC ? (
        <StaticBake key={`${weapon}|${skin}|${upgraded}`}>
          <GunModel gunMat={gunMat} pumpRef={pumpRef} boltRef={boltRef} hands={hands} />
        </StaticBake>
      ) : (
        <GunModel gunMat={gunMat} pumpRef={pumpRef} boltRef={boltRef} />
      )}
      <group ref={flashSpriteRef} position={[0, 0.03, flashZ - 0.02]} scale={FLASH_SIZE[weapon] ?? 0.16} visible={false} renderOrder={10}>
        <mesh geometry={_flashOuterGeo} material={_flashOuterMat} />
        <mesh geometry={_flashCoreGeo} material={_flashCoreMat} rotation={[0, 0, 0.5]} scale={0.8} />
        {REALISTIC && (
          <>
            <mesh geometry={_flashGlowGeo} material={_flashGlowMat} scale={1.5} />
            <mesh geometry={_flashSpikeGeo} material={_flashSpikeMat} rotation={[0, 0, 0.4]} scale={1.2} />
          </>
        )}
      </group>
      </group>
      <pointLight ref={flashRef} position={[0, 0.03, flashZ]} intensity={0} color={isFlamethrower ? '#ff5500' : '#ff9900'} distance={isFlamethrower ? 6 : 4} />
    </group>,
    weaponScene
  )
}

// Glove / sleeve material factories for the viewmodel hands (module level: created once, no per-render allocation).
const HANDS = REALISTIC ? {
  glove: (c) => <primitive object={gunMatReal(c, 0.1, 0.95, 'glove')} attach="material" />,
  cloth: (c) => <primitive object={gunMatReal(c, 0.0, 1, 'cloth')} attach="material" />,
} : null

// Model component per weapon id, resolved from the `model` name in src/weapons/<gun>.js. The Gun picks its model here.
const GUN_MODELS = { PistolModel, AKModel, DeagleModel, ShotgunModel, FlamethrowerModel, CrossbowModel }
export const WEAPON_MODELS = Object.fromEntries(Object.values(WEAPONS).map((w) => [w.id, GUN_MODELS[w.model]]))
