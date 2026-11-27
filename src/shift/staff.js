// Airport staff on the night shift: detailed uniformed guards, a screener and a supervisor who
// patrol or hold posts (check-in hall door, passenger corridor, security hall, waiting area).
// They are full characters (life layer: blinking, glances, radio calls, fidgets, nods when you
// pass, alert + startle reactions) with footsteps and radio chatter that fade with distance.
// `guardLook(seed, role)` is exported so any other staff (gate guard, lobby crew) can share the
// same uniforms and variety.
import { Group } from 'three'
import { mulberry32 } from '../textures.js'
import { passengerAudio, spawnPassenger, updatePassenger, walkTo } from './passengers.js'
import { sfx } from '../audio.js'

const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)]
const SKINS = ['#f6d3b3', '#e0ac69', '#c68642', '#a1665e', '#8d5524', '#5c3a21', '#ffdbac', '#d19a66']
const HAIRS = ['#14100d', '#2b1a10', '#4a2f1c', '#7a4a24', '#a8793a', '#1b1b1b', '#9a9a9a']
const EYES = ['#3b2a1a', '#5a3a1e', '#2f6fd0', '#3f8a4a', '#6b7a8a']
const GUARD_STYLES = ['short', 'short', 'sidepart', 'buzz', 'ponytail', 'bob', 'long', 'braids', 'bald']
const BODIES = ['avg', 'avg', 'tall', 'stocky', 'slim', 'short']

// Roles: guard (light-blue shirt, navy cap), supervisor (white shirt, peaked cap), screener (blue
// vest + headset), wand (guard with a hand-held detector), ground (hi-vis apron crew).
export function guardLook(seed, role = 'guard') {
  const rand = mulberry32(seed * 7919 + 13)
  const female = rand() < 0.4
  const hairStyle = pick(rand, female ? ['ponytail', 'bob', 'long', 'braids', 'short'] : GUARD_STYLES)
  const colors = {
    skin: pick(rand, SKINS),
    hair: pick(rand, HAIRS),
    eyes: pick(rand, EYES),
    brow: pick(rand, ['normal', 'thick']),
    lashes: female,
    lip: female && rand() < 0.2 ? '#b3262e' : undefined,
    freckles: rand() < 0.1,
    eyeSize: pick(rand, ['big', 'big', 'normal']),
    smile: pick(rand, ['smile', 'flat', 'smirk']),
    pants: '#1a2238',
    shirt: '#7da7d9',
    cap: '#1c2a52',
    tie: '#14182a',
    belt: '#15161c',
    shoe: '#101014',
    top: 'long',
    bottom: 'pants',
    glasses: rand() < 0.15 ? 'square' : false,
  }
  if (!female && rand() < 0.3) colors.beard = pick(rand, ['stubble', 'full', 'mustache', 'goatee'])
  const look = { civilian: false, face: 'normal', hairStyle, body: pick(rand, BODIES), colors }
  switch (role) {
    case 'supervisor':
      colors.shirt = '#f4f6fa'
      colors.pants = '#10131c'
      colors.cap = '#0f1730'
      colors.tie = '#7a1f2b'
      colors.epaulette = '#0f1730'
      look.gear = 'brass'
      look.prop = 'none'
      look.body = pick(rand, ['avg', 'tall'])
      break
    case 'screener':
      colors.shirt = '#e8ecf4'
      colors.pants = '#232a3a'
      colors.vest = '#2b6cb0'
      colors.tie = undefined
      look.gear = 'headset'
      look.prop = 'none'
      look.kit = 'light'
      break
    case 'ground':
      colors.shirt = '#2a3350'
      colors.vest = '#ff7a1a'
      colors.pants = '#2a3350'
      colors.tie = undefined
      look.gear = 'headset'
      look.prop = 'none'
      look.kit = 'light'
      break
    case 'wand':
      look.prop = 'wand'
      break
    default:
      break
  }
  return look
}

// Patrol roster in room-local metres. Routes with one point are posts.
const ROSTER = [
  { id: 'door', role: 'guard', seed: 3, persona: 'alert', face: 0, route: [{ x: -6.4, z: -18.6 }, { x: -6.4, z: -12.4 }], wait: [4, 9] },
  { id: 'corridor', role: 'wand', seed: 8, persona: 'stern', face: 0, route: [{ x: -11, z: -5 }, { x: -11, z: 6 }, { x: -11, z: 14.5 }, { x: -11, z: 6 }], wait: [3, 7] },
  { id: 'hall', role: 'screener', seed: 15, persona: 'operator', face: Math.PI / 2, route: [{ x: -4.9, z: 19.3 }], wait: [4, 8] },
  { id: 'lounge', role: 'supervisor', seed: 21, persona: 'stern', face: Math.PI, route: [{ x: 11.6, z: 8.6 }, { x: 17.8, z: 8.6 }, { x: 17.8, z: 10.8 }, { x: 11.6, z: 10.8 }], wait: [3, 8] },
]

export function createStaff(root, { surfaceAt = null } = {}) {
  const group = new Group()
  group.name = 'staff'
  root.add(group)
  const members = ROSTER.map((r) => {
    const look = guardLook(r.seed, r.role)
    const voice = look.colors.lashes ? 1.15 : 0.88 + (r.seed % 5) * 0.03
    const data = { look, anomaly: null, seed: r.seed, name: r.id.toUpperCase(), voice, persona: r.persona, walk: 0.85 }
    const node = spawnPassenger(group, data, r.route[0])
    node.yaw = r.face
    node.faceYaw = r.face
    node.isStaff = true
    node.hit.userData.passenger = null // staff are not taser targets
    return { r, node, i: 0, state: 'wait', timer: 1 + Math.random() * 3, greetCd: 0, radioCd: 4 + Math.random() * 10 }
  })
  void surfaceAt

  function nextLeg(m) {
    const { r, node } = m
    if (r.route.length < 2) {
      m.state = 'wait'
      m.timer = r.wait[0] + Math.random() * (r.wait[1] - r.wait[0])
      return
    }
    m.i = (m.i + 1) % r.route.length
    m.state = 'walk'
    walkTo(node, [r.route[m.i]], () => {
      m.state = 'wait'
      m.timer = r.wait[0] + Math.random() * (r.wait[1] - r.wait[0])
      // Face along the route's heading or down the corridor.
      node.faceYaw = Math.atan2(r.route[(m.i + 1) % r.route.length].x - node.x, r.route[(m.i + 1) % r.route.length].z - node.z)
    })
  }

  return {
    members,
    nodes: () => members.map((m) => m.node),
    // Something happened at (x, z) (a caught anomaly, a scare): staff within earshot turn and brace.
    alert(x, z, reason = 'alert') {
      for (const m of members) {
        const n = m.node
        const d = Math.hypot(n.x - x, n.z - z)
        if (d > 22) continue
        n.path = []
        n.faceYaw = Math.atan2(x - n.x, z - n.z)
        m.state = 'wait'
        m.timer = 3 + Math.random() * 3
        n.life.react(reason === 'scare' ? 'startle' : 'alert', 1.8)
        if (d < 18) setTimeout(() => sfx.huh?.(n.data.voice, Math.max(0.2, 1 - d / 22)), 200 + Math.random() * 400)
      }
    },
    update(dt, t) {
      for (const m of members) {
        const { node, r } = m
        updatePassenger(node, dt, t)
        m.greetCd -= dt
        m.radioCd -= dt
        if (m.state === 'wait') {
          m.timer -= dt
          if (m.timer <= 0) nextLeg(m)
        }
        if (!passengerAudio.on) continue
        const dx = passengerAudio.px - node.x
        const dz = passengerAudio.pz - node.z
        const d = Math.hypot(dx, dz)
        // Acknowledge the officer: turn, nod / wave and a little "hm-hm".
        if (d < 3.4 && m.greetCd <= 0 && node.speed < 0.2) {
          m.greetCd = 28 + Math.random() * 12
          node.faceYaw = Math.atan2(dx, dz)
          m.timer = Math.max(m.timer, 2.5)
          if (Math.random() < 0.5) node.life.nod()
          else node.life.wave()
          node.life.talk(0.7)
          sfx.hmm?.(node.data.voice, Math.max(0.3, 1 - d / 5))
        }
        // Radio chatter now and then (they stand still to call it in).
        if (m.radioCd <= 0) {
          m.radioCd = 22 + Math.random() * 30
          if (node.speed < 0.2 && d < 26) {
            node.life.react('radio', 3)
            node.life.talk(2.2)
          }
        }
      }
    },
    reset() {
      for (const m of members) {
        const n = m.node
        n.path = []
        n.x = m.r.route[0].x
        n.z = m.r.route[0].z
        n.yaw = n.faceYaw = m.r.face
        n.speed = 0
        m.i = 0
        m.state = 'wait'
        m.timer = 1 + Math.random() * 3
      }
    },
  }
}
