// Passengers: generated people (look, name, papers, flight, voice, lines) and
// the anomalies that pass for them. An anomaly carries "tells": some show on
// its papers (a different face on the ID, a name that does not match the
// booking, an impossible birth date or expiry), some in person (an unblinking
// stare with a cocked head, a wrong grin, a broken voice) and one only on the
// desk camera's still photo (hollow eyes on a layer only the photo camera
// renders). Each passenger is a blocky figure walked by the shared animator.
import { AdditiveBlending, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, Vector3 } from 'three'
import { makeAnimator } from '../avatar/animator.js'
import { buildFigure, face } from '../lobby/figure.js'
import { mulberry32 } from '../textures.js'

export const PHOTO_LAYER = 2

const FIRST = ['Marla', 'Devon', 'Priya', 'Tomas', 'Hana', 'Felix', 'Ines', 'Jonah', 'Ruth', 'Kofi', 'Lena', 'Oscar', 'Mei', 'Arlo', 'Nadia', 'Bram', 'Celia', 'Emil', 'Yara', 'Gus']
const LAST = ['Quinn', 'Okafor', 'Lindqvist', 'Haddad', 'Moreau', 'Tanaka', 'Brennan', 'Silva', 'Novak', 'Ferro', 'Ashby', 'Kowal', 'Reyes', 'Dunmore', 'Petrov', 'Vale']
const DESTS = ['PORTMERE', 'ASHFALL', 'NORTHWICK', 'LUMEN BAY', 'KESTON', 'RIVENHOLM', 'SALT CREEK', 'MARROW']
const SKINS = ['#f6d3b3', '#f1c27d', '#e0ac69', '#c68642', '#a1665e', '#8d5524', '#5c3a21', '#ffdbac']
const HAIRS = ['#2b1a10', '#4a2f1c', '#7a4a24', '#c8a15a', '#1b1b1b', '#a33a1f', '#d8d8d8', '#5a3a1e']
const SHIRTS = ['#f2c230', '#2f6fd0', '#3f9a4a', '#c0392b', '#7b4dff', '#e86f2a', '#2a9d8f', '#e45b9b', '#3b3f4e', '#f0f0f0']
const PANTS = ['#1f2a44', '#2a2a30', '#3d4f7a', '#5a4632', '#1b1b1f', '#6b6f7a']
const STYLES = ['short', 'short', 'long', 'pigtails', 'bun', 'curly', 'cap', 'bald']

const GREET = ["I'd like to get checked in.", 'Evening. Checking in, please.', 'Hi! Is this where I check in?', 'One for the late flight, please.', "I suppose I'm next.", 'Long night, huh? Check-in, please.']
const THANKS = ['Thanks, have a good night!', 'Perfect. Thank you.', 'Great, see you never!', "Cheers. Stay awake in here.", 'Thanks! Gate this way?']
const HURT = ['OW! What was THAT for?!', "Are you insane?! I'm reporting you!", 'I just wanted to fly home...']
const ANOMALY_GREET = ["I'd l̷ike to get ch3cked in.", 'Check me in. Check me in. Check me in.', 'Hello, officer. Lovely skin you have.', 'I am a normal passenger.', 'Ẅ̷e are going home tonight.', 'Do not look at the camera.']
const ANOMALY_LEAVE = ['Thank you. We will be seeing you.', 'heh.', 'You let us in.', 'Goodnight, officer. Sleep well.']

const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)]
const pad = (n) => String(n).padStart(2, '0')

// Generates a passenger's data (no 3D yet). `anomaly` forces the choice;
// `tells` overrides the anomaly's tells (the tutorial uses obvious ones).
export function makePassenger(seed, { anomaly = false, tells = null } = {}) {
  const rand = mulberry32(seed)
  const style = pick(rand, STYLES)
  const look = {
    civilian: true,
    gear: 'none',
    hairStyle: style,
    face: rand() < 0.15 ? 'worried' : 'normal',
    colors: {
      skin: pick(rand, SKINS),
      hair: pick(rand, HAIRS),
      shirt: pick(rand, SHIRTS),
      pants: pick(rand, PANTS),
      hoodie: rand() < 0.4,
      glasses: rand() < 0.25,
      cap: pick(rand, ['#c0392b', '#1f3d8a', '#2a2a30', '#3f9a4a']),
      lanyard: rand() < 0.15 ? '#2f6fd0' : null,
    },
  }
  const first = pick(rand, FIRST)
  const last = pick(rand, LAST)
  const name = `${first.toUpperCase()} ${last.toUpperCase()}`
  const year = 1958 + Math.floor(rand() * 48)
  const p = {
    seed,
    look,
    idLook: look,
    name,
    idName: name,
    bookingName: name,
    dob: `${pad(1 + Math.floor(rand() * 12))}/${pad(1 + Math.floor(rand() * 28))}/${year}`,
    idNo: `GW-${Math.floor(100000 + rand() * 899999)}`,
    expires: `${pad(1 + Math.floor(rand() * 12))}/${pad(1 + Math.floor(rand() * 28))}/${2027 + Math.floor(rand() * 8)}`,
    flight: `GW ${100 + Math.floor(rand() * 800)}`,
    dest: pick(rand, DESTS),
    gate: `${pick(rand, ['A', 'B', 'C'])}${1 + Math.floor(rand() * 18)}`,
    seat: `${1 + Math.floor(rand() * 32)}${pick(rand, ['A', 'B', 'C', 'D', 'E', 'F'])}`,
    voice: 0.8 + rand() * 0.6,
    lines: { greet: pick(rand, GREET), thanks: pick(rand, THANKS), hurt: pick(rand, HURT) },
    anomaly: null,
  }
  if (anomaly) {
    const pool = ['idlook', 'name', 'dob', 'stare', 'grin', 'voice']
    let chosen = tells
    if (!chosen) {
      chosen = []
      if (rand() < 0.7) chosen.push('photo')
      while (chosen.length < 2) {
        const t = pick(rand, pool)
        if (!chosen.includes(t)) chosen.push(t)
      }
    }
    p.anomaly = { tells: chosen }
    if (chosen.includes('idlook')) {
      // The ID shows somebody else: different hair and skin.
      p.idLook = { ...look, hairStyle: pick(rand, STYLES.filter((s) => s !== style)), colors: { ...look.colors, hair: pick(rand, HAIRS.filter((h) => h !== look.colors.hair)), skin: pick(rand, SKINS.filter((s) => s !== look.colors.skin)) } }
    }
    if (chosen.includes('name')) {
      // One letter swapped or a digit slipped in: the booking does not match the ID.
      const letters = name.split('')
      const i = 1 + Math.floor(rand() * (letters.length - 2))
      letters[i] = letters[i] === ' ' ? '_' : pick(rand, ['0', '3', '1', 'X', 'Q', 'V'])
      p.bookingName = letters.join('')
    }
    if (chosen.includes('dob')) {
      p.dob = rand() < 0.5 ? `${pad(1 + Math.floor(rand() * 12))}/${pad(1 + Math.floor(rand() * 28))}/18${10 + Math.floor(rand() * 80)}` : '00/00/0000'
      p.expires = rand() < 0.5 ? 'NEVER' : p.expires
    }
    if (chosen.includes('stare')) look.face = 'wide'
    if (chosen.includes('grin')) look.face = 'grin'
    if (chosen.includes('voice')) {
      p.voice = 0.45
      p.lines.greet = pick(rand, ANOMALY_GREET)
    } else p.lines.greet = rand() < 0.3 ? pick(rand, ANOMALY_GREET.slice(2, 4)) : p.lines.greet
    p.lines.thanks = pick(rand, ANOMALY_LEAVE)
  }
  return p
}

// Builds the 3D body for a passenger inside `parent` (room-local coords).
export function spawnPassenger(parent, p, at) {
  const fig = buildFigure(p.look)
  const g = new Group()
  g.userData.dynamic = true
  g.add(fig)
  g.position.set(at.x, 0, at.z)
  parent.add(g)
  // Ray target: a box around the body (taser + interaction).
  const hit = new Mesh(new PlaneGeometry(0.9, 1.9), new MeshBasicMaterial({ visible: false, side: DoubleSide }))
  hit.position.y = 0.95
  hit.userData.passenger = p
  g.add(hit)
  // Photo-only overlay: hollow sockets and a red glow, seen by the still camera only.
  if (p.anomaly?.tells.includes('photo')) {
    const head = fig.userData.head
    const overlay = new Mesh(new PlaneGeometry(1.3, 1.3), new MeshStandardMaterial({ map: face('hollow'), transparent: true, roughness: 0.8, color: '#ffffff', emissive: '#300000' }))
    overlay.position.set(0, 0.8, 0.72)
    overlay.layers.set(PHOTO_LAYER)
    head.add(overlay)
    for (const x of [-0.3, 0.3]) {
      const glowM = new Mesh(new SphereGeometry(0.16, 10, 8), new MeshBasicMaterial({ color: '#ff1a1a', transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false }))
      glowM.position.set(x, 0.86, 0.75)
      glowM.layers.set(PHOTO_LAYER)
      head.add(glowM)
    }
  }
  // A "stare" anomaly cocks its head and stops breathing.
  const animator = makeAnimator(fig)
  const node = {
    data: p,
    g,
    fig,
    hit,
    animator,
    x: at.x,
    z: at.z,
    yaw: Math.PI,
    speed: 0,
    path: [],
    onArrive: null,
    jitter: 0,
    dissolve: 0,
    alive: true,
    tilt: p.anomaly?.tells.includes('stare') ? 0.42 : 0,
    bubble: null,
  }
  g.userData.passengerNode = node
  return node
}

const WALK = 1.7
const tmpV = new Vector3()

// Moves a passenger along its path; returns false once it has been removed.
export function updatePassenger(n, dt, time) {
  if (!n.alive) return false
  if (n.path.length) {
    const t = n.path[0]
    const dx = t.x - n.x
    const dz = t.z - n.z
    const d = Math.hypot(dx, dz)
    if (d < 0.08) {
      n.path.shift()
      if (!n.path.length) {
        n.speed = 0
        const cb = n.onArrive
        n.onArrive = null
        cb?.()
      }
    } else {
      n.speed = Math.min(WALK, n.speed + dt * 4)
      const step = Math.min(d, n.speed * dt)
      n.x += (dx / d) * step
      n.z += (dz / d) * step
      const want = Math.atan2(dx, dz)
      n.yaw += Math.atan2(Math.sin(want - n.yaw), Math.cos(want - n.yaw)) * Math.min(1, dt * 8)
    }
  } else {
    n.speed = Math.max(0, n.speed - dt * 6)
    if (n.faceYaw !== undefined) n.yaw += Math.atan2(Math.sin(n.faceYaw - n.yaw), Math.cos(n.faceYaw - n.yaw)) * Math.min(1, dt * 5)
  }
  n.g.position.set(n.x, 0, n.z)
  n.g.rotation.y = n.yaw
  const still = n.tilt > 0 && n.speed < 0.1
  if (!still) n.animator?.update(dt, { grounded: true, speed: n.speed, verticalVelocity: 0, turn: 0 })
  const head = n.fig.userData.head
  if (head) head.rotation.z = n.tilt && n.speed < 0.1 ? n.tilt : 0
  // Stun: violent shaking; anomalies also glitch sideways.
  if (n.jitter > 0) {
    n.jitter -= dt
    n.g.position.x += (Math.random() - 0.5) * 0.12
    n.g.position.z += (Math.random() - 0.5) * 0.08
    n.g.rotation.y += (Math.random() - 0.5) * 0.5
    n.fig.rotation.z = (Math.random() - 0.5) * 0.3
    if (n.jitter <= 0) n.fig.rotation.z = 0
  }
  if (n.dissolve > 0) {
    n.dissolve += dt
    const u = Math.min(1, n.dissolve / 1.1)
    n.fig.scale.setScalar(n.baseScale * (1 - u * u) + 0.0001)
    n.g.position.y = u * 0.6
    if (u >= 1) {
      n.alive = false
      n.g.parent?.remove(n.g)
      return false
    }
  }
  if (n.bubble) {
    n.bubble.position.set(0, 2.45 + Math.sin(time * 2) * 0.02, 0)
  }
  void tmpV
  return true
}

export function walkTo(n, points, onArrive) {
  n.path = points.map((p) => ({ x: p.x, z: p.z }))
  n.onArrive = onArrive
  n.faceYaw = undefined
}

export function removePassenger(n) {
  n.alive = false
  n.g.parent?.remove(n.g)
}

export function startDissolve(n) {
  n.baseScale = n.fig.scale.x
  n.dissolve = 0.0001
}
