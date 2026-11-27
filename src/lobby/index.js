// Builds the whole lobby (ground, buildings, props, zones, crew, ambient
// particles) and runs it each frame. Game rules live in game/state.js and the
// HUD; this module reports what the player walks into through `events`.
import { AdditiveBlending, DoubleSide, Group, Mesh, MeshBasicMaterial, PointLight, RingGeometry, Vector3 } from 'three'
import { LOBBY, STATUES } from '../config.js'
import { buildGround } from './ground.js'
import { buildBuildings } from './buildings.js'
import { buildProps } from './props.js'
import { createZones } from './zones.js'
import { buildDetails } from './details.js'
import { createNpcs } from './npcs.js'
import { createBursts, createEmitter, setParticleQuality, updateParticles } from './particles.js'
import { bakeStatic, surfaceAt } from './kit.js'

export { surfaceAt }

export function createLobby(scene, { preset, lighting, isZoneLocked, playerName, events }) {
  const root = new Group()
  root.name = 'lobby'
  scene.add(root)
  setParticleQuality(preset.particles ?? 1)
  const emit = (opts) => createEmitter(scene, opts)

  // A small budget of real point lights (the rest of the night lighting is faked).
  const maxLights = preset.shadows ? (preset.bloom ? 8 : 5) : 2
  const lights = []
  const addLight = (x, y, z, _bulb, color = '#ffd7a0', intensity = 26, distance = 17) => {
    if (lights.length >= maxLights) return null
    const l = new PointLight(color, intensity, distance, 1.6)
    l.position.set(x, y, z)
    scene.add(l)
    lights.push(l)
    return l
  }

  const ground = buildGround(root, { addLight })
  buildBuildings(root, { addLight })
  const bursts = createBursts(scene)
  const props = buildProps(root, { addLight: (x, y, z, b, color) => addLight(x, y, z, b, color ?? '#ffe2b8', 30, 16), createEmitter: emit, playerName })
  const zones = createZones(root, { createEmitter: emit, isLocked: isZoneLocked, events })
  const details = buildDetails(root)
  props.updaters.push(...details.updaters)

  // Obstacles the crew steer around (pedestals, the stall, vault, bus, boards).
  const obstacles = [
    ...STATUES.map((s) => ({ x: s.x, z: s.z, r: 1.2 })),
    { x: LOBBY.stall.x + 1, z: LOBBY.stall.z - 4, r: 3.5 },
    { x: LOBBY.stall.x + 1, z: LOBBY.stall.z + 4, r: 3.5 },
    { x: LOBBY.vault.x, z: LOBBY.vault.z + 1, r: 4.5 },
    { x: LOBBY.bus.x, z: LOBBY.bus.z - 3, r: 3 },
    { x: LOBBY.bus.x, z: LOBBY.bus.z + 3, r: 3 },
    { x: LOBBY.questBoard.x, z: LOBBY.questBoard.z, r: 3 },
    { x: 36.5, z: -27.8, r: 3 },
    ...ground.lamps.map((l) => ({ x: l.x, z: l.z, r: 0.5 })),
    ...details.obstacles,
  ]
  const npcs = createNpcs(root, { zones, bursts, count: preset.particles < 0.5 ? 5 : 7, obstacles })

  // Collect flagged parts before baking (bake removes the originals).
  const flickerList = []
  const spinnerList = []
  root.traverse((o) => {
    if (o.userData?.flicker) flickerList.push(o)
    if (o.userData?.spin) spinnerList.push(o)
  })
  const baked = bakeStatic(root)
  if (import.meta.env.DEV) console.info(`[lobby] baked ${baked.before} static meshes into ${baked.after}`)

  // --- Ambient particles ---
  // Fireflies over the lawn just outside the fence (and a few inside by the hedges).
  emit({ count: 70, texture: 'dot', life: [3, 6], size: [0.12, 0.2], color: '#d8ff6a', twinkle: 0.6, fadeIn: 0.3, fadeOut: 0.3, spawn: (p) => {
    const side = Math.floor(Math.random() * 4)
    const t = Math.random()
    const off = 2 + Math.random() * 12
    if (side === 0) [p.x, p.z] = [LOBBY.plaza.minX - off, -30 + t * 76]
    else if (side === 1) [p.x, p.z] = [LOBBY.plaza.maxX + off, -30 + t * 76]
    else if (side === 2) [p.x, p.z] = [-44 + t * 88, LOBBY.plaza.maxZ + off]
    else [p.x, p.z] = [(t < 0.5 ? -1 : 1) * (30 + Math.random() * 14), -36 - Math.random() * 8]
    p.y = 0.4 + Math.random() * 2.5
    p.vx = (Math.random() - 0.5) * 0.4
    p.vz = (Math.random() - 0.5) * 0.4
  }, step: (p, dt, time) => {
    p.vy = Math.sin(time * 1.3 + p.seed) * 0.25
  } })
  // Moths circling the lamp heads.
  const heads = ground.lamps
  emit({ count: heads.length * 4, texture: 'dot', life: [2, 4], size: [0.06, 0.1], color: '#fff1cf', fadeIn: 0.2, fadeOut: 0.2, spawn: (p) => {
    const h = heads[Math.floor(Math.random() * heads.length)]
    p.cx = h.x
    p.cy = h.y - 0.4
    p.cz = h.z
    p.a = Math.random() * 6.28
    p.r = 0.3 + Math.random() * 0.6
    p.w = (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 4)
  }, step: (p, dt) => {
    p.a += p.w * dt
    p.x = p.cx + Math.cos(p.a) * p.r
    p.z = p.cz + Math.sin(p.a) * p.r
    p.y = p.cy + Math.sin(p.a * 2.3) * 0.25
  } })
  // Low mist drifting across the plaza.
  emit({ count: 30, texture: 'dot', additive: false, life: [10, 18], size: [7, 12], color: '#9fb0d8', alpha: 0.05, fadeIn: 0.3, fadeOut: 0.4, spawn: (p) => {
    p.x = -50 + Math.random() * 100
    p.y = 0.6 + Math.random() * 0.8
    p.z = -30 + Math.random() * 78
    p.vx = 0.35 + Math.random() * 0.3
    p.vz = (Math.random() - 0.5) * 0.2
  } })
  // Faint dust motes catching the light near the player area.
  const near = new Vector3()
  emit({ count: 50, texture: 'dot', life: [4, 7], size: [0.03, 0.06], color: '#e9f0ff', alpha: 0.6, spawn: (p) => {
    p.x = near.x + (Math.random() - 0.5) * 16
    p.y = 0.5 + Math.random() * 4
    p.z = near.z + (Math.random() - 0.5) * 16
    p.vx = (Math.random() - 0.5) * 0.15
    p.vy = (Math.random() - 0.5) * 0.08
    p.vz = (Math.random() - 0.5) * 0.15
  } })

  // Blinking beacons and flickering lanterns.
  const beacons = [...(root.userData.beacons ?? []), ...(root.userData.mastBeacons ?? [])]
  if (root.userData.opsBeacon) beacons.push(root.userData.opsBeacon)
  if (props.boards.questBeacon) beacons.push(props.boards.questBeacon)
  const flicker = flickerList
  const spinners = spinnerList

  // Sound loops for audio.js (registered by main).
  const loops = [
    ...props.loops,
    ...zones.zones.map((z) => ({ kind: 'neon', x: z.def.x, y: 1, z: z.def.z, radius: 9, level: 0.45 })),
    { kind: 'hum', x: 46, y: 6, z: 30, radius: 22, level: 0.6 },
    { kind: 'hum', x: 0, y: 6, z: 50, radius: 18, level: 0.5 },
  ]

  // Pulsing ground ring under whatever the player can interact with.
  const ringMat = new MeshBasicMaterial({ color: '#5fe6ff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
  const ring = new Mesh(new RingGeometry(0.85, 1.0, 48), ringMat)
  ring.rotation.x = -Math.PI / 2
  ring.renderOrder = 4
  scene.add(ring)
  const ring2Mat = ringMat.clone()
  const ring2 = new Mesh(ring.geometry, ring2Mat)
  ring2.rotation.x = -Math.PI / 2
  ring2.renderOrder = 4
  scene.add(ring2)

  // Interactables: nearest one within its radius of the player.
  const interactables = props.interactables
  let nearest = null
  let ringT = 0

  let time = 0
  return {
    root,
    zones,
    npcs,
    props,
    bursts,
    loops,
    interactables,
    plane: props.plane,
    get nearest() {
      return nearest
    },
    update(dt, camera, px, pz, remoteZones = null) {
      time += dt
      near.set(px, 0, pz)
      zones.update(dt, time, px, pz, remoteZones)
      npcs.update(dt, time, px, pz)
      for (const u of props.updaters) u(dt, time)
      props.plane.update(time)
      // Moon and halo follow the camera along the moonlight direction.
      const dir = lighting.sunDirection()
      props.moon.moon.position.set(camera.position.x + dir.x * 380, camera.position.y + dir.y * 380, camera.position.z + dir.z * 380)
      props.moon.halo.position.copy(props.moon.moon.position)
      const blinkOn = time % 1.6 < 0.7
      for (const b of beacons) b.visible = blinkOn
      for (const f of flicker) f.scale.setScalar(0.92 + Math.sin(time * 23 + f.id) * 0.04 + Math.sin(time * 7.3) * 0.04)
      for (const s of spinners) s.rotation.y += dt * 6
      updateParticles(dt, time)
      // Nearest interactable.
      const prev = nearest
      nearest = null
      let best = Infinity
      for (const it of interactables) {
        const d = Math.hypot(it.x - px, it.z - pz)
        if (d < it.radius && d < best) {
          best = d
          nearest = it
        }
      }
      // Ring: fades in under the target (the class zone has its own glow).
      const show = nearest && !nearest.auto
      ringMat.opacity += ((show ? 0.9 : 0) - ringMat.opacity) * Math.min(1, dt * 8)
      if (show) {
        if (nearest !== prev) ringT = 0
        ringT += dt
        const tx = nearest.ringX ?? nearest.x
        const tz = nearest.ringZ ?? nearest.z
        ring.position.set(tx, 0.06, tz)
        ring2.position.set(tx, 0.06, tz)
        const r = nearest.ringR ?? 1.3
        const pulse = (ringT * 0.9) % 1
        ring.scale.setScalar(r * (1 + Math.sin(ringT * 4) * 0.04))
        ring2.scale.setScalar(r * (1 + pulse * 0.6))
        ring2Mat.opacity = ringMat.opacity * (1 - pulse) * 0.8
      }
      ring.visible = ring2.visible = ringMat.opacity > 0.02
    },
  }
}
