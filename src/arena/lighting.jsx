import LivingLights, { lightReg } from '../components/LivingLights'
import { CHEST_POS } from '../maps/cabin'
import { WH } from './shared'
import { MOON, AMBIENT, HEMI, FILL } from './realLighting'

// The cabin's lights, in mount order: ambient, moonlight (the one shadow caster), hemisphere, five point
// fills, then LivingLights. With the two fireplace lights (props.jsx) that is the 11 the perf budget counts.
// The number never changes at runtime: LivingLights and Storm find these through lightReg.
export default function ArenaLighting() {
  return (
    <>
      {/* ── Lighting ─────────────────────────────────────────────────────── */}
      <ambientLight ref={(o) => { lightReg.amb = o }} intensity={AMBIENT.intensity} color={AMBIENT.color} />
      {/* Moonlight — shadow map only hits 6 proxy meshes per zombie now */}
      <directionalLight position={[-20, 35, -15]} color={MOON.color} intensity={MOON.intensity} castShadow
        shadow-bias={MOON.shadowBias} shadow-normalBias={MOON.normalBias} shadow-radius={MOON.radius}
        shadow-mapSize-width={512} shadow-mapSize-height={512}
        shadow-camera-near={1} shadow-camera-far={80}
        shadow-camera-left={-18} shadow-camera-right={18}
        shadow-camera-top={18} shadow-camera-bottom={-18}
      />
      {/* Hemisphere sky/ground fill */}
      <hemisphereLight skyColor={HEMI.sky} groundColor={HEMI.ground} intensity={HEMI.intensity} />
      {/* ── Scene point lights — kept to a minimum to avoid shader recompilation
           stutter when zombie materials mount.  Per-candle/lantern lights removed;
           these four fills + the two fireplace lights cover all four rooms.      ── */}
      {/* Main room warm fill */}
      <pointLight ref={(o) => { lightReg.main = o }} position={[3.5, WH - 0.5,  0]}  color={FILL.main.color} intensity={FILL.main.intensity} distance={FILL.main.distance} decay={2} />
      {/* West rooms fill (bedroom / hall / kitchen share one broad light) */}
      <pointLight ref={(o) => { lightReg.bed = o }} position={[-5.5, WH - 0.5, -7]}  color={FILL.bed.color} intensity={FILL.bed.intensity} distance={FILL.bed.distance} decay={2} />
      <pointLight ref={(o) => { lightReg.hall = o }} position={[-5.5, WH - 0.5,  0.5]} color={FILL.hall.color} intensity={FILL.hall.intensity} distance={FILL.hall.distance} decay={2} />
      <pointLight ref={(o) => { lightReg.kitchen = o }} position={[-5.5, WH - 0.5,  7.5]} color={FILL.kitchen.color} intensity={FILL.kitchen.intensity} distance={FILL.kitchen.distance} decay={2} />
      {/* Chest glow */}
      <pointLight ref={(o) => { lightReg.chest = o }} position={[CHEST_POS.x, 1.0, CHEST_POS.z]} color={FILL.chest.color} intensity={FILL.chest.intensity} distance={FILL.chest.distance} decay={2} />

      <LivingLights />
    </>
  )
}
