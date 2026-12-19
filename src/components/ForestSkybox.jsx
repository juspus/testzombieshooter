import { useMemo } from 'react'
import * as THREE from 'three'
import { registerSkyMaterial } from '../weather'
import { REALISTIC } from '../graphics'

const SKYBOX_RADIUS = 46
const SKYBOX_HEIGHT = 70
const TEXTURE_WIDTH = 2048
const TEXTURE_HEIGHT = 512
// Realistic graphics: the same painting at twice the pixels, smoothed (no stair-steps on branches or pines).
const RES = REALISTIC ? 2 : 1

const palette = {
  skyTop: '#040713',
  skyMid: '#080d20',
  skyLow: '#121522',
  moon: '#56606c',
  cloud: '#10121d',
  farTree: '#061011',
  midTree: '#040b0b',
  nearTree: '#010505',
  bark: '#101817',
  twig: '#0b1110',
  ground: '#050807',
  closeBrush: '#020605',
  leaf1: '#111008',
  leaf2: '#171108',
  leaf3: '#0d120c',
}

function createRandom(seed) {
  let value = seed >>> 0
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0
    return value / 0x100000000
  }
}

function drawPixelLine(ctx, x0, y0, x1, y1, color, width = 1) {
  if (REALISTIC) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.stroke()
    return
  }
  const dx = x1 - x0
  const dy = y1 - y0
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1)
  ctx.fillStyle = color

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps
    const x = Math.round(x0 + dx * t)
    const y = Math.round(y0 + dy * t)
    ctx.fillRect(x - Math.floor(width / 2), y - Math.floor(width / 2), width, width)
  }
}

// Realistic pine: drooping tiers as polygons with a ragged edge, so the silhouette has no 3 px steps.
function drawSmoothPine(ctx, x, baseY, height, width, color, trunkColor) {
  const tiers = Math.max(5, Math.floor(height / 24))
  ctx.fillStyle = trunkColor
  ctx.fillRect(x - Math.max(1.5, width / 20), baseY - height / 3, Math.max(3, width / 10), height / 3 + 40)
  ctx.fillStyle = color
  for (let i = 0; i < tiers; i += 1) {
    const top = baseY - height * (i + 1) / tiers - height / tiers * 0.6
    const bottom = baseY - height * i / tiers
    const w = width * (1 - i / (tiers + 0.6))
    const mid = (top + bottom) / 2
    ctx.beginPath()
    ctx.moveTo(x, top)
    ctx.lineTo(x + w * 0.55, mid)
    ctx.lineTo(x + w * 0.4, mid - 1)
    ctx.lineTo(x + w, bottom)
    ctx.quadraticCurveTo(x, bottom - (bottom - top) * 0.18, x - w, bottom)
    ctx.lineTo(x - w * 0.4, mid - 1)
    ctx.lineTo(x - w * 0.55, mid)
    ctx.closePath()
    ctx.fill()
  }
}

function drawPine(ctx, x, baseY, height, width, color, trunkColor) {
  if (REALISTIC) { drawSmoothPine(ctx, x, baseY, height, width, color, trunkColor); return }
  const tiers = Math.max(4, Math.floor(height / 30))
  ctx.fillStyle = color

  for (let i = 0; i < tiers; i += 1) {
    const top = baseY - Math.floor(height * (i + 1) / tiers)
    const bottom = baseY - Math.floor(height * i / tiers)
    const tierWidth = Math.floor(width * (1 - i / (tiers + 0.4)))

    for (let y = top; y < bottom; y += 3) {
      const span = Math.floor(tierWidth * ((y - top + 3) / Math.max(8, bottom - top)))
      ctx.fillRect(x - span, y, span * 2, 3)
    }
  }

  ctx.fillStyle = trunkColor
  ctx.fillRect(x - Math.max(2, Math.floor(width / 18)), baseY - Math.floor(height / 3), Math.max(4, Math.floor(width / 9)), 44)
}

function drawDeadTree(ctx, rng, x, baseY, height, width, color, highlight) {
  const lean = Math.floor(rng() * 36) - 18
  const topX = x + lean
  const topY = baseY - height

  drawPixelLine(ctx, x, baseY, topX, topY, color, width)

  for (const side of [-1, 1]) {
    drawPixelLine(ctx, x, baseY - 4, x + side * (10 + Math.floor(rng() * 24)), baseY + Math.floor(rng() * 14), color, Math.max(2, Math.floor(width / 2)))
  }

  const branches = 7 + Math.floor(rng() * 7)
  for (let i = 0; i < branches; i += 1) {
    const t = 0.14 + rng() * 0.72
    const branchX = Math.floor(x + lean * t + rng() * 8 - 4)
    const branchY = Math.floor(baseY - height * t)
    const side = rng() < 0.5 ? -1 : 1
    const endX = branchX + side * (width * (4 + rng() * 8)) + rng() * 20 - 10
    const endY = branchY - (12 + rng() * 58)

    drawPixelLine(ctx, branchX, branchY, endX, endY, color, Math.max(1, Math.floor(width / 2)))

    const twigs = 1 + Math.floor(rng() * 3)
    for (let j = 0; j < twigs; j += 1) {
      const twigT = rng()
      const twigX = branchX * (1 - twigT) + endX * twigT
      const twigY = branchY * (1 - twigT) + endY * twigT
      drawPixelLine(ctx, twigX, twigY, twigX + side * (8 + rng() * 24), twigY - (5 + rng() * 22), highlight, 1)
    }
  }
}

function makeForestTexture() {
  if (typeof document === 'undefined') return null

  const rng = createRandom(7319)
  const canvas = document.createElement('canvas')
  canvas.width = TEXTURE_WIDTH * RES
  canvas.height = TEXTURE_HEIGHT * RES

  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = REALISTIC
  ctx.scale(RES, RES)

  const sky = ctx.createLinearGradient(0, 0, 0, TEXTURE_HEIGHT)
  sky.addColorStop(0, palette.skyTop)
  sky.addColorStop(0.56, palette.skyMid)
  sky.addColorStop(1, palette.skyLow)
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT)

  // Blocky horizontal sky bands and a muted crescent moon.
  if (!REALISTIC) for (let y = 0; y < TEXTURE_HEIGHT; y += 4) {
    ctx.fillStyle = `rgba(0, 0, 0, ${0.05 + Math.sin(y * 0.035) * 0.025})`
    ctx.fillRect(0, y, TEXTURE_WIDTH, 4)
  }
  // Realistic: a pale horizon glow from the moon-lit haze, brighter than the zenith.
  if (REALISTIC) {
    const hz = ctx.createLinearGradient(0, 150, 0, 330)
    hz.addColorStop(0, 'rgba(40, 58, 92, 0)')
    hz.addColorStop(1, 'rgba(44, 62, 96, 0.38)')
    ctx.fillStyle = hz
    ctx.fillRect(0, 150, TEXTURE_WIDTH, 190)
  }

  const moonX = TEXTURE_WIDTH * 0.73
  const moonY = TEXTURE_HEIGHT * 0.18
  const glow = ctx.createRadialGradient(moonX, moonY, 10, moonX, moonY, 150)
  glow.addColorStop(0, 'rgba(86, 96, 108, 0.28)')
  glow.addColorStop(1, 'rgba(86, 96, 108, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT)
  if (REALISTIC) {
    // Soft near-full moon with a bright halo.
    const halo = ctx.createRadialGradient(moonX, moonY, 14, moonX, moonY, 90)
    halo.addColorStop(0, 'rgba(150, 170, 200, 0.35)')
    halo.addColorStop(1, 'rgba(150, 170, 200, 0)')
    ctx.fillStyle = halo
    ctx.fillRect(moonX - 100, moonY - 100, 200, 200)
    const disc = ctx.createRadialGradient(moonX - 4, moonY - 4, 2, moonX, moonY, 18)
    disc.addColorStop(0, '#b8c4d4')
    disc.addColorStop(1, '#8a98ac')
    ctx.fillStyle = disc
    ctx.beginPath()
    ctx.arc(moonX, moonY, 17, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(70, 84, 104, 0.35)'
    for (const [dx, dy, r] of [[-5, 3, 4], [4, -5, 3], [5, 6, 2.5]]) {
      ctx.beginPath(); ctx.arc(moonX + dx, moonY + dy, r, 0, Math.PI * 2); ctx.fill()
    }
    // Stars: many faint, a few bright, denser toward the zenith.
    for (let i = 0; i < 520; i += 1) {
      const sx = rng() * TEXTURE_WIDTH
      const sy = Math.pow(rng(), 1.6) * 250
      const b = rng()
      const r = b > 0.97 ? 1.1 : 0.45 + b * 0.4
      ctx.fillStyle = `rgba(${170 + b * 70}, ${185 + b * 60}, 255, ${0.25 + b * 0.55})`
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill()
    }
    // Soft cloud banks: stacked low-alpha radial puffs, lit faintly from the moon side.
    for (let band = 0; band < 9; band += 1) {
      const cy = 70 + rng() * 210
      const cx0 = rng() * TEXTURE_WIDTH
      for (let k = 0; k < 14; k += 1) {
        const cx = cx0 + k * (22 + rng() * 26)
        const rw = 40 + rng() * 70
        const rh = 7 + rng() * 12
        ctx.save()
        ctx.translate(cx % TEXTURE_WIDTH, cy + Math.sin(k * 0.9) * 6)
        ctx.scale(1, rh / rw)
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rw)
        g.addColorStop(0, 'rgba(18, 24, 38, 0.30)')
        g.addColorStop(1, 'rgba(18, 24, 38, 0)')
        ctx.fillStyle = g
        ctx.beginPath(); ctx.arc(0, 0, rw, 0, Math.PI * 2); ctx.fill()
        ctx.restore()
      }
    }
  } else {
  ctx.fillStyle = palette.moon
  ctx.beginPath()
  ctx.arc(moonX, moonY, 18, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = palette.skyMid
  ctx.beginPath()
  ctx.arc(moonX + 9, moonY - 4, 17, 0, Math.PI * 2)
  ctx.fill()

  for (let i = 0; i < 190; i += 1) {
    ctx.fillStyle = rng() < 0.78 ? '#344050' : '#4c525e'
    ctx.fillRect(Math.floor(rng() * TEXTURE_WIDTH), Math.floor(12 + rng() * 214), rng() < 0.85 ? 1 : 2, 1)
  }
  }

  if (!REALISTIC) for (let band = 0; band < 11; band += 1) {
    const y = 55 + rng() * 235
    const height = 4 + rng() * 11
    ctx.fillStyle = palette.cloud
    for (let x = 0; x < TEXTURE_WIDTH; x += 8) {
      const wave = Math.sin(x * 0.012 + band) + 0.55 * Math.sin(x * 0.031 + rng() * 4)
      if (wave > rng() - 0.55) {
        ctx.fillRect(x, y + wave * 6, 8 + rng() * 24, height)
      }
    }
  }

  // Pull the woods up into the foreground so the cabin feels hemmed in.
  ctx.fillStyle = '#030808'
  for (let x = 0; x < TEXTURE_WIDTH; x += 1) {
    const hillY = 286 + 14 * Math.sin((x / TEXTURE_WIDTH) * Math.PI * 4 + 1.5) + 8 * Math.sin((x / TEXTURE_WIDTH) * Math.PI * 10)
    ctx.fillRect(x, hillY, 1, TEXTURE_HEIGHT - hillY)
  }

  for (let x = -40; x < TEXTURE_WIDTH + 40; x += 15) {
    drawPine(ctx, x, 330 + rng() * 26, 110 + rng() * 98, 20 + rng() * 34, palette.farTree, '#050b0b')
  }

  for (let x = -45; x < TEXTURE_WIDTH + 45; x += 18) {
    if (rng() < 0.6) {
      drawPine(ctx, x + rng() * 12 - 6, 370 + rng() * 30, 160 + rng() * 155, 36 + rng() * 62, palette.midTree, '#040908')
    } else {
      drawDeadTree(ctx, rng, x + rng() * 16 - 8, 378 + rng() * 30, 170 + rng() * 165, 4 + rng() * 7, palette.midTree, palette.twig)
    }
  }

  for (let x = -65; x < TEXTURE_WIDTH + 65; x += 24) {
    if (rng() < 0.5) {
      drawPine(ctx, x + rng() * 24 - 12, 474 + rng() * 30, 270 + rng() * 210, 72 + rng() * 88, palette.nearTree, '#030807')
    } else {
      drawDeadTree(ctx, rng, x + rng() * 22 - 11, 472 + rng() * 34, 285 + rng() * 230, 9 + rng() * 11, palette.nearTree, palette.bark)
    }
  }

  ctx.fillStyle = palette.ground
  ctx.fillRect(0, 362, TEXTURE_WIDTH, 150)
  for (let i = 0; i < 1300; i += 1) {
    ctx.fillStyle = [palette.leaf1, palette.leaf2, palette.leaf3, palette.ground, palette.closeBrush][Math.floor(rng() * 5)]
    ctx.fillRect(rng() * TEXTURE_WIDTH, 362 + rng() * 150, 2 + rng() * 7, 1 + rng() * 4)
  }

  for (let x = 0; x < TEXTURE_WIDTH; x += 8) {
    const baseY = 410 + rng() * 102
    for (let i = 0; i < 3 + rng() * 5; i += 1) {
      drawPixelLine(ctx, x + rng() * 12 - 6, baseY, x + rng() * 34 - 17, baseY - 28 - rng() * 68, palette.closeBrush, 1)
    }
  }

  if (REALISTIC) {
    // Low ground mist between the tree layers, matching the scene fog colour.
    const mist = ctx.createLinearGradient(0, 300, 0, 440)
    mist.addColorStop(0, 'rgba(14, 19, 28, 0)')
    mist.addColorStop(0.5, 'rgba(14, 19, 28, 0.35)')
    mist.addColorStop(1, 'rgba(14, 19, 28, 0)')
    ctx.fillStyle = mist
    ctx.fillRect(0, 300, TEXTURE_WIDTH, 140)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = REALISTIC ? THREE.LinearFilter : THREE.NearestFilter
  texture.minFilter = REALISTIC ? THREE.LinearFilter : THREE.NearestFilter
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.generateMipmaps = false
  texture.needsUpdate = true

  return texture
}

export default function ForestSkybox() {
  const texture = useMemo(() => makeForestTexture(), [])

  if (!texture) return null

  return (
    <mesh position={[0, 22, 0]} frustumCulled={false} renderOrder={-100}>
      <cylinderGeometry args={[SKYBOX_RADIUS, SKYBOX_RADIUS, SKYBOX_HEIGHT, 96, 1, true]} />
      <meshBasicMaterial
        ref={registerSkyMaterial}
        map={texture}
        side={THREE.BackSide}
        depthWrite={false}
        depthTest={false}
        fog={false}
        toneMapped={false}
      />
    </mesh>
  )
}
