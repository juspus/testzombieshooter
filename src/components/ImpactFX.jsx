import { useEffect, useLayoutEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useGameStore } from '../store'
import { impactMesh, updateImpacts } from '../impactParticles'
import { REALISTIC } from '../graphics'
import { registerFx, bulletHoles } from '../fxBus'

// Pooled sparks / splinters / debris. Spawn through impactParticles.spawnImpact(point, normal, kind, intensity?)
// (kind: 'wall' | 'plank' | 'floor' | 'break' | 'metal'); this component only draws and steps them.
//
// Realistic mode also keeps persistent bullet holes: one InstancedMesh (fixed pool, oldest recycled, one
// material) filled through the fxBus bulletHoles channel, cleared when the wave ends like the blood decals.

const HOLES = 48
const _holeGeo = REALISTIC ? new THREE.PlaneGeometry(1, 1) : null
const _holeMat = REALISTIC ? (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const ctx = c.getContext('2d')
  if (ctx) {
    // lighter chipped rim, dark crater, black core
    let g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30)
    g.addColorStop(0, 'rgba(34,30,25,1)'); g.addColorStop(0.55, 'rgba(34,30,25,0.55)'); g.addColorStop(1, 'rgba(34,30,25,0)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64)
    g = ctx.createRadialGradient(32, 32, 0, 32, 32, 9)
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.8, 'rgba(8,6,4,0.95)'); g.addColorStop(1, 'rgba(8,6,4,0)')
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64)
  }
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshBasicMaterial({ map, alphaTest: 0.2, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
})() : null

const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _n = new THREE.Vector3()
const _z = new THREE.Vector3(0, 0, 1)
let holeMesh = null
let hNext = 0, hHigh = 0

function addHole(point, normal, kind) {
  if (!holeMesh) return
  const i = hNext
  hNext = (hNext + 1) % HOLES
  if (i + 1 > hHigh) hHigh = i + 1
  _n.set(normal.x, normal.y, normal.z)
  _q.setFromUnitVectors(_z, _n)
  _q2.setFromAxisAngle(_z, Math.random() * 6.283)
  _q.multiply(_q2)
  _p.set(point.x + _n.x * (0.008 + i * 0.00005), point.y + _n.y * (0.008 + i * 0.00005), point.z + _n.z * (0.008 + i * 0.00005))
  const sc = (kind === 'plank' ? 0.1 : 0.085) * (0.8 + Math.random() * 0.5)
  _s.set(sc, sc, 1)
  _m.compose(_p, _q, _s)
  holeMesh.setMatrixAt(i, _m)
  holeMesh.count = hHigh
  holeMesh.instanceMatrix.needsUpdate = true
}

export default function ImpactFX() {
  const hRef = useRef()
  useFrame((_, delta) => updateImpacts(Math.min(delta, 0.05)))

  useEffect(() => {
    if (!REALISTIC || !hRef.current?.setMatrixAt) return
    holeMesh = hRef.current
    holeMesh.count = 0
    hNext = hHigh = 0
    return () => { holeMesh = null }
  }, [])

  // A fresh closure per mount: registerFx's cleanup compares function identity.
  useLayoutEffect(() => (REALISTIC ? registerFx(bulletHoles, { add: (point, normal, kind) => addHole(point, normal, kind) }) : undefined), [])

  // Holes last the wave: a new run / next wave pass through 'intermission'; 'start' is the menu.
  useEffect(() => {
    if (!REALISTIC || !useGameStore.subscribe) return
    let prev = useGameStore.getState().phase
    return useGameStore.subscribe((s) => {
      if (s.phase === prev) return
      prev = s.phase
      if ((s.phase === 'intermission' || s.phase === 'start') && holeMesh) { hNext = hHigh = 0; holeMesh.count = 0 }
    })
  }, [])

  return (
    <>
      <primitive object={impactMesh} />
      {REALISTIC && <instancedMesh ref={hRef} args={[_holeGeo, _holeMat, HOLES]} frustumCulled={false} raycast={() => null} renderOrder={1} />}
    </>
  )
}
