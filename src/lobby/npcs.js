// The lobby crew: a handful of NPC officers in different class outfits who
// stroll between points of interest (the stall, vault, statues, quest board,
// the bus). They are scenery: they never step into a shift zone and never count
// as players (zones hold real players only). Movement is simple steering with obstacle avoidance
// (no physics bodies); the shared procedural animator walks them.
import { Group } from 'three'
import { CLASSES, LOBBY, STATUES } from '../config.js'
import { label } from '../propkit.js'
import { makeAnimator } from '../avatar/animator.js'
import { makeLife } from '../avatar/life.js'
import { sfx } from '../audio.js'
import { buildFigure } from './figure.js'

const NAMES = ['Maya', 'Dev', 'Rosa', 'Theo', 'Ivan', 'Lena', 'Omar', 'Kit']
const WALK = 2.6

export function createNpcs(root, { zones, bursts, count = 7, obstacles }) {
  const listener = { x: 0, z: 0 }
  const hear = (x, z) => Math.max(0, 1 - Math.hypot(x - listener.x, z - listener.z) / 26) ** 1.6
  const PERSONAS = ['cheerful', 'stern', 'chatty', 'calm', 'alert', 'tired', 'impatient']
  const L = LOBBY
  const spots = [
    { x: L.stall.x - 6, z: L.stall.z - 2, kind: 'stall' },
    { x: L.stall.x - 6, z: L.stall.z + 3, kind: 'stall' },
    { x: L.vault.x, z: L.vault.z - 5.5, kind: 'vault' },
    { x: L.questBoard.x + 4, z: L.questBoard.z + 1, kind: 'board' },
    { x: L.classZone.x, z: L.classZone.z, kind: 'bus' },
    { x: 38, z: 9, kind: 'leaders' },
    { x: 37, z: 18, kind: 'leaders' },
    { x: 0, z: 22, kind: 'wander' },
    { x: -14, z: 12, kind: 'wander' },
    { x: 16, z: 28, kind: 'wander' },
    { x: -26, z: 30, kind: 'wander' },
    ...STATUES.map((s) => ({ x: s.x + Math.sin(s.yaw) * 2.6, z: s.z + Math.cos(s.yaw) * 2.6, kind: 'statue' })),
  ]
  const looks = CLASSES
  const npcs = []
  for (let i = 0; i < count; i++) {
    const look = looks[(i * 3 + 1) % looks.length]
    const fig = buildFigure(look)
    const g = new Group()
    g.userData.dynamic = true
    g.add(fig)
    if (fig.userData.dog) {
      fig.userData.dog.position.set(0.8, 0, 0.3)
      g.add(fig.userData.dog)
    }
    const tag = label(`${NAMES[i % NAMES.length]} • ${look.name}`, 0.26, { color: '#d8ecff', outline: '#0b1024', outlineWidth: 10 })
    tag.position.y = 2.35
    g.add(tag)
    root.add(g)
    const start = spots[(i * 5) % spots.length]
    const n = {
      g,
      fig,
      animator: makeAnimator(fig),
      life: null,
      stepPh: 0,
      pitch: 0.85 + Math.random() * 0.45,
      x: start.x + (Math.random() - 0.5) * 2,
      z: start.z + (Math.random() - 0.5) * 2,
      yaw: Math.random() * 6,
      speed: 0,
      target: null,
      wait: 1 + Math.random() * 4,
      active: true,
      respawnT: 0,
      waveCd: Math.random() * 10,
      zone: null,
      dog: fig.userData.dog,
    }
    n.life = makeLife(fig, {
      persona: PERSONAS[(i * 2 + 1) % PERSONAS.length],
      onSound: (name) => {
        const v = hear(n.x, n.z)
        if (v > 0.05) sfx[name]?.(n.pitch, v)
      },
    })
    npcs.push(n)
  }

  const pickTarget = (n) => {
    const s = spots[Math.floor(Math.random() * spots.length)]
    return { x: s.x + (Math.random() - 0.5) * 2.4, z: s.z + (Math.random() - 0.5) * 2.4 }
  }

  const busDoor = { x: L.bus.x + 2.6, z: L.bus.z - 2.6 }
  // The crew walks around the shift zones (a circle over each), never through them.
  const avoid = [...obstacles, ...zones.zones.map((z) => ({ x: z.def.x, z: z.def.z, r: Math.hypot(L.zoneSize.w, L.zoneSize.d) / 2 }))]

  return {
    list: npcs,
    update(dt, t, px = listener.x, pz = listener.z) {
      listener.x = px
      listener.z = pz
      for (const n of npcs) {
        if (!n.active) {
          n.respawnT -= dt
          if (n.respawnT <= 0) {
            n.active = true
            n.g.visible = true
            n.x = busDoor.x
            n.z = busDoor.z
            n.wait = 0.5
            bursts.beam(n.x, 0.2, n.z, '#6fe8ff', 30)
          }
          continue
        }
        let moving = false
        if (n.target) {
          let dx = n.target.x - n.x
          let dz = n.target.z - n.z
          const d = Math.hypot(dx, dz)
          if (d < 0.35) {
            n.target = null
            n.wait = 3 + Math.random() * 7
          } else {
            dx /= d
            dz /= d
            // Steer around obstacles (circles).
            for (const o of avoid) {
              const ox = n.x - o.x
              const oz = n.z - o.z
              const od = Math.hypot(ox, oz)
              const reach = o.r + 1.4
              if (od < reach && od > 0.01) {
                const push = (reach - od) / reach
                dx += (ox / od) * push * 2.2
                dz += (oz / od) * push * 2.2
              }
            }
            const l = Math.hypot(dx, dz) || 1
            dx /= l
            dz /= l
            n.speed += (WALK - n.speed) * Math.min(1, dt * 4)
            n.x += dx * n.speed * dt
            n.z += dz * n.speed * dt
            const want = Math.atan2(dx, dz)
            let diff = want - n.yaw
            diff = Math.atan2(Math.sin(diff), Math.cos(diff))
            n.yaw += diff * Math.min(1, dt * 8)
            moving = true
          }
        } else {
          n.wait -= dt
          if (n.wait <= 0) n.target = pickTarget(n)
        }
        if (!moving) n.speed = Math.max(0, n.speed - dt * 8)
        n.g.position.set(n.x, 0, n.z)
        n.g.rotation.y = n.yaw
        n.animator?.update(dt, { grounded: true, speed: n.speed, verticalVelocity: 0, turn: 0 })
        if (moving && n.animator) {
          const ph = Math.floor(n.animator.phase / Math.PI)
          if (ph !== n.stepPh) {
            n.stepPh = ph
            const v = hear(n.x, n.z)
            if (v > 0.04) sfx.stepFar('asphalt', v * 0.9)
          }
        }
        // Wave at the player when they pass close by.
        const pd = Math.hypot(listener.x - n.x, listener.z - n.z)
        if (!moving && pd < 5 && pd > 1 && n.waveCd <= 0) {
          n.waveCd = 18 + Math.random() * 10
          n.life.wave()
          n.life.talk(0.6)
          sfx.hmm?.(n.pitch, hear(n.x, n.z))
        }
        n.waveCd -= dt
        let rel = null
        if (!moving && pd < 9) {
          rel = Math.atan2(listener.x - n.x, listener.z - n.z) - n.yaw
          rel = Math.atan2(Math.sin(rel), Math.cos(rel))
        }
        n.life.update(dt, t, { moving, seated: false, lookAt: rel })
        if (n.dog?.userData.tail) n.dog.userData.tail.rotation.y = Math.sin(t * 9) * 0.5
      }
    },
  }
}
