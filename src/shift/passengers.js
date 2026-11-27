// Passengers: generated people (look, name, papers, flight, voice, lines) and
// the anomalies that pass for them. An anomaly carries "tells": some show on
// its papers (a different face on the ID, a name that does not match the
// booking, an impossible birth date or expiry), some in person (an unblinking
// stare with a cocked head, a wrong grin, a broken voice) and one only on the
// desk camera's still photo (hollow eyes on a layer only the photo camera
// renders). Each passenger is a blocky figure walked by the shared animator.
import { CLASSES, pickAnomalyClass, pickHumanClass, rollTells, rollTests } from './anomalies.js'
import { AdditiveBlending, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry } from 'three'
import { makeAnimator } from '../avatar/animator.js'
import { makeLife } from '../avatar/life.js'
import { sfx } from '../audio.js'
import { buildFigure, face } from '../lobby/figure.js'
import { mulberry32 } from '../textures.js'

export const PHOTO_LAYER = 2

// The listener (the player, in room-local metres) for distance-faded footsteps and body sounds.
// lx / lz: the direction the player is looking (some things only move when unwatched).
export const passengerAudio = { px: 0, pz: 0, lx: 0, lz: -1, on: false, surfaceAt: null }
const hearing = (x, z) => {
  const d = Math.hypot(x - passengerAudio.px, z - passengerAudio.pz)
  return Math.max(0, 1 - d / 24) ** 1.6
}

const FIRST = ['Marla', 'Devon', 'Priya', 'Tomas', 'Hana', 'Felix', 'Ines', 'Jonah', 'Ruth', 'Kofi', 'Lena', 'Oscar', 'Mei', 'Arlo', 'Nadia', 'Bram', 'Celia', 'Emil', 'Yara', 'Gus', 'Amara', 'Diego', 'Sakura', 'Malik', 'Freya', 'Ravi', 'Zoe', 'Tariq', 'Imani', 'Lucas', 'Aaliyah', 'Henrik', 'Mina', 'Omar', 'Greta', 'Joon', 'Sol', 'Wren', 'Anders', 'Leila']
const LAST = ['Quinn', 'Okafor', 'Lindqvist', 'Haddad', 'Moreau', 'Tanaka', 'Brennan', 'Silva', 'Novak', 'Ferro', 'Ashby', 'Kowal', 'Reyes', 'Dunmore', 'Petrov', 'Vale', 'Nakamura', 'Adeyemi', 'Rossi', 'Kaur', 'Larsen', 'Mbeki', 'Castillo', 'Hartmann', 'Osei', 'Yilmaz', 'Park', 'Dubois', 'Ibrahim', 'Sato']
const DESTS = ['PORTMERE', 'ASHFALL', 'NORTHWICK', 'LUMEN BAY', 'KESTON', 'RIVENHOLM', 'SALT CREEK', 'MARROW']
const SKINS = ['#fbe0c8', '#f6d3b3', '#f1c27d', '#e0ac69', '#d19a66', '#c68642', '#a1665e', '#8d5524', '#6b4226', '#5c3a21', '#44281a', '#ffdbac']
const NATURAL_HAIR = ['#14100d', '#2b1a10', '#4a2f1c', '#6b4423', '#7a4a24', '#a8793a', '#c8a15a', '#e1c27a', '#1b1b1b', '#a33a1f', '#c25b2a', '#5a3a1e']
const GRAY_HAIR = ['#d8d8d8', '#bdbdbd', '#9a9a9a', '#f0f0f0']
const DYED_HAIR = ['#3b82f6', '#ec4899', '#22c55e', '#a855f7']
const SHIRTS = ['#f2c230', '#2f6fd0', '#3f9a4a', '#c0392b', '#7b4dff', '#e86f2a', '#2a9d8f', '#e45b9b', '#3b3f4e', '#f0f0f0', '#7fb069', '#d9534f', '#4a90a4', '#c77dff', '#264653', '#e9c46a']
const PANTS = ['#1f2a44', '#2a2a30', '#3d4f7a', '#5a4632', '#1b1b1f', '#6b6f7a', '#3b5a8a', '#7a6a50', '#4b4b55']
const JEANS = ['#3b5f9e', '#2e4a7a', '#4d6fa8', '#1f2f50']
const SHOES = ['#141418', '#f4f4f4', '#7a4a26', '#c0392b', '#2f6fd0', '#3a3a42']
const EYES = ['#3b2a1a', '#3b2a1a', '#5a3a1e', '#2f6fd0', '#3f8a4a', '#8a6a2a', '#6b7a8a']
const MALE_STYLES = ['short', 'short', 'sidepart', 'sidepart', 'buzz', 'spiky', 'curly', 'afro', 'cap', 'beanie', 'bald', 'mohawk', 'ponytail']
const FEMALE_STYLES = ['long', 'long', 'bob', 'bob', 'pigtails', 'puffs', 'ponytail', 'bun', 'curly', 'braids', 'afro', 'short', 'hijab', 'sidepart']
const KID_STYLES = ['pigtails', 'puffs', 'short', 'spiky', 'bob', 'beanie', 'sidepart', 'ponytail']
const ELDER_STYLES = ['balding', 'balding', 'short', 'bun', 'bob', 'curly', 'sidepart', 'bald']
const STYLES = [...new Set([...MALE_STYLES, ...FEMALE_STYLES, ...KID_STYLES, ...ELDER_STYLES])]
const PERSONAS = ['calm', 'calm', 'nervous', 'cheerful', 'cheerful', 'tired', 'impatient', 'chatty']

const GREET = ["I'd like to get checked in.", 'Evening. Checking in, please.', 'Hi! Is this where I check in?', 'One for the late flight, please.', "I suppose I'm next.", 'Long night, huh? Check-in, please.']
const THANKS = ['Thanks, have a good night!', 'Perfect. Thank you.', 'Great, see you never!', "Cheers. Stay awake in here.", 'Thanks! Gate this way?']
const HURT = ['OW! What was THAT for?!', "Are you insane?! I'm reporting you!", 'I just wanted to fly home...']
const ANOMALY_GREET = ["I'd l̷ike to get ch3cked in.", 'Check me in. Check me in. Check me in.', 'Hello, officer. Lovely skin you have.', 'I am a normal passenger.', 'Ẅ̷e are going home tonight.', 'Do not look at the camera.']
const NERVOUS_GREET = ["H-hi. Sorry. Check-in? I hate flying.", 'Is it... is it always this quiet in here?', "I, um, I'd like to check in. Please. Sorry.", 'Sorry, my hands are shaking. Long day.']
const SMUGGLER_GREET = ['Evening. Quick check-in, I am in a hurry.', 'Just me. Nothing to declare. Check-in, please.', 'Can we speed this up? Flight is boarding.', 'Hi. Yes. One passenger. That is all.']
const SMUGGLER_HURT = ['Alright, alright! I will talk!', 'It is not even my bag!', 'Okay! You got me!']
const ANOMALY_LEAVE = ['Thank you. We will be seeing you.', 'heh.', 'You let us in.', 'Goodnight, officer. Sleep well.']

const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)]
const pad = (n) => String(n).padStart(2, '0')

const chance = (rand, p) => rand() < p
const voicePitch = (look, rand) => {
  const base = look.body === 'kid' ? 1.55 : look.body === 'teen' ? 1.25 : look.body === 'elder' ? 0.85 : look.gender === 'f' ? 1.2 : 0.9
  return base * (0.92 + rand() * 0.2)
}
const walkSpeed = (look, persona) => {
  const body = { kid: 1.18, teen: 1.08, elder: 0.62, tall: 1.05, stocky: 0.94, short: 0.97 }[look.body] ?? 1
  const mood = { tired: 0.82, impatient: 1.14, nervous: 1.05, cheerful: 1.05 }[persona] ?? 1
  return body * mood
}

// A varied civilian: body type, age, outfit, accessories, face and personality.
function makeLook(rand, anomalyTells) {
  void anomalyTells
  const r = rand()
  const body = r < 0.4 ? 'avg' : r < 0.55 ? 'slim' : r < 0.67 ? 'stocky' : r < 0.77 ? 'tall' : r < 0.85 ? 'short' : r < 0.9 ? 'teen' : r < 0.95 ? 'kid' : 'elder'
  const kid = body === 'kid'
  const teen = body === 'teen'
  const elder = body === 'elder'
  const g = rand() < 0.5 ? 'f' : 'm'
  const styles = kid ? KID_STYLES : elder ? ELDER_STYLES : g === 'f' ? FEMALE_STYLES : MALE_STYLES
  const hairStyle = pick(rand, styles)
  const skin = pick(rand, SKINS)
  const hair = elder ? pick(rand, GRAY_HAIR) : chance(rand, 0.05) ? pick(rand, DYED_HAIR) : pick(rand, NATURAL_HAIR)
  const shirt = pick(rand, SHIRTS)
  const colors = {
    skin,
    hair,
    shirt,
    pants: pick(rand, PANTS),
    cap: pick(rand, ['#c0392b', '#1f3d8a', '#2a2a30', '#3f9a4a', '#e9c46a']),
    scarf: pick(rand, ['#c0392b', '#e9c46a', '#2f6fd0', '#7b4dff', '#3f9a4a']),
    eyes: pick(rand, EYES),
    brow: pick(rand, ['thin', 'normal', 'normal', 'thick']),
    shoe: pick(rand, SHOES),
    shoeKind: pick(rand, ['sneaker', 'sneaker', 'shoe', 'boot']),
    sock: '#f2f2f2',
    stripe: pick(rand, ['#f2f2f2', '#e9c46a', '#264653']),
  }
  // Tops and bottoms.
  const tr = rand()
  colors.top = g === 'f' && !kid && chance(rand, 0.28) ? 'dress' : tr < 0.25 ? 'tee' : tr < 0.45 ? 'long' : tr < 0.62 ? 'hoodie' : tr < 0.78 ? 'sweater' : tr < 0.94 ? 'jacket' : 'tank'
  colors.hoodie = colors.top === 'hoodie'
  colors.jacket = pick(rand, ['#3a4a66', '#5a4632', '#2f3b2f', '#6b2e2e', '#4a4a55', '#274c77'])
  if (colors.top === 'jacket' || colors.top === 'sweater' || colors.top === 'hoodie') colors.print = null
  if (colors.top === 'tee' && chance(rand, 0.4)) colors.print = pick(rand, ['#f2f2f2', '#e9c46a', '#e45b9b', '#2a9d8f'])
  const br = rand()
  colors.bottom = colors.top === 'dress' ? 'pants' : br < 0.35 ? 'pants' : br < 0.65 ? 'jeans' : br < 0.78 ? 'cargo' : br < 0.9 ? 'shorts' : g === 'f' ? 'skirt' : 'shorts'
  if (colors.bottom === 'jeans') colors.pants = pick(rand, JEANS)
  if (colors.top === 'tank' || (colors.bottom === 'shorts' && chance(rand, 0.5))) colors.top = colors.top === 'tank' ? 'tank' : colors.top
  // Accessories.
  if (chance(rand, kid ? 0.5 : 0.26)) colors.backpack = pick(rand, ['#2f6fd0', '#c0392b', '#3b3f4e', '#2a9d8f', '#e86f2a', '#7b4dff'])
  else if (chance(rand, 0.15)) colors.satchel = pick(rand, ['#7a4a26', '#3b3f4e', '#8b2c2c'])
  if (chance(rand, 0.12)) colors.scarf = colors.scarf
  else colors.scarf = hairStyle === 'hijab' ? colors.scarf : null
  if (chance(rand, 0.1) && !colors.backpack) colors.headphones = pick(rand, [true, '#2f6fd0', '#f2f2f2'])
  if (g === 'f' && chance(rand, 0.32)) colors.earrings = pick(rand, [true, '#c0c8d8', '#e45b9b'])
  if (!kid && chance(rand, 0.26)) colors.watch = pick(rand, [true, '#c0c8d8', '#c0392b'])
  if (g === 'f' && chance(rand, 0.2)) colors.bracelet = pick(rand, ['#e9c46a', '#e45b9b'])
  colors.glasses = chance(rand, elder ? 0.6 : 0.24) ? pick(rand, [true, 'round', 'square', 'square', 'shades']) : false
  if (colors.glasses === 'shades' && chance(rand, 0.6)) colors.glasses = 'round'
  if (!colors.glasses && chance(rand, 0.06)) colors.sunHead = true
  colors.lanyard = chance(rand, 0.12) ? '#2f6fd0' : null
  // Face details.
  colors.freckles = chance(rand, 0.16)
  colors.blush = chance(rand, g === 'f' || kid ? 0.4 : 0.15)
  colors.lashes = g === 'f' && !kid && chance(rand, 0.7)
  colors.eyeSize = pick(rand, ['big', 'big', 'big', 'normal', 'small'])
  colors.smile = pick(rand, ['smile', 'smile', 'smile', 'smirk', 'flat', 'big'])
  if (g === 'f' && !kid && chance(rand, 0.25)) colors.lip = pick(rand, ['#c2185b', '#b3262e', '#d6657f'])
  if (g === 'm' && !kid && !teen && hairStyle !== 'hijab' && chance(rand, elder ? 0.4 : 0.32)) colors.beard = pick(rand, ['stubble', 'stubble', 'full', 'goatee', 'mustache'])
  if (elder && colors.beard) colors.beardColor = pick(rand, GRAY_HAIR)
  const prop = elder && chance(rand, 0.55) ? 'cane' : chance(rand, 0.12) ? 'coffee' : kid && chance(rand, 0.4) ? 'teddy' : chance(rand, 0.1) ? 'phone' : 'none'
  return {
    civilian: true,
    gear: 'none',
    hairStyle,
    body,
    prop,
    gender: g,
    face: rand() < 0.14 ? 'worried' : 'normal',
    colors,
  }
}

// Generates a passenger's data (no 3D yet). `anomaly` forces an anomaly; `cls` forces a
// class from the case table (anomalies.js: 'mimic', 'hollow', 'smuggler', 'nervous', ...);
// `tells` overrides an anomaly's tells (the tutorial uses obvious ones); `shift` decides
// which classes can turn up.
export function makePassenger(seed, { anomaly = false, tells = null, cls = null, shift = 2 } = {}) {
  const rand = mulberry32(seed)
  const look = makeLook(rand)
  const style = look.hairStyle
  const persona = pick(rand, PERSONAS)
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
    voice: voicePitch(look, rand),
    persona,
    walk: walkSpeed(look, persona),
    lines: { greet: pick(rand, GREET), thanks: pick(rand, THANKS), hurt: pick(rand, HURT) },
    anomaly: null, // { cls, tells } for the things that are not people
    smuggler: false, // a person on false papers with a bag that should not fly
    innocent: null, // 'nervous' | 'prosthetic' | 'elderly': looks wrong, is not
    cls: null, // key into the case table (anomalies.js), or null for an ordinary passenger
    note: '', // shown on the booking record once the ID is scanned
  }
  // Which case is this? An anomaly's class, or (for everybody else) maybe a smuggler or an
  // innocent who only looks wrong.
  let kind = cls && CLASSES[cls] ? cls : null
  if (kind && CLASSES[kind].kind === 'anomaly') anomaly = true
  if (anomaly) kind = kind && CLASSES[kind].kind === 'anomaly' ? kind : pickAnomalyClass(rand, shift)
  else if (!kind) kind = pickHumanClass(rand, shift, { elder: look.body === 'elder' })
  p.cls = kind
  let chosen = null
  if (anomaly) {
    chosen = tells ?? rollTells(rand, kind)
    p.anomaly = { cls: kind, tells: chosen }
    p.persona = 'uncanny'
    // The body-shaped ones are always grown: their tells have to show over the counter.
    if ((chosen.includes('hollow') || chosen.includes('stretched')) && (look.body === 'kid' || look.body === 'teen' || look.body === 'short' || look.body === 'elder')) look.body = chosen.includes('stretched') ? 'slim' : 'avg'
    if (chosen.includes('hollow')) {
      // Clothes with nothing in them: long sleeves, empty cuffs, nothing in the hands.
      const c = look.colors
      if (c.top === 'tee' || c.top === 'tank' || c.top === 'dress') c.top = 'long'
      c.noHands = true
      c.watch = c.bracelet = null
      look.prop = 'none'
    }
    if (chosen.includes('stretched')) {
      look.stretched = true
      look.prop = 'none'
    }
    if (kind === 'spirit') {
      // Dressed for a flight that left long ago: drained skin, a heavy coat, nothing in the hands.
      const c = look.colors
      c.skin = '#c4ced8'
      c.coat = pick(rand, ['#39414f', '#4a4038', '#2f3b3a'])
      c.blush = false
      c.watch = c.bracelet = c.headphones = c.backpack = null
      look.prop = 'none'
      p.lines.greet = pick(rand, ['Is this the desk for the night flight? I have been waiting such a long time.', 'They said to wait by the gate. Nobody ever called it.', 'I only have the one ticket. It was good when I bought it.'])
      p.voice = 0.7
    }
  } else if (kind === 'smuggler') {
    chosen = rollTells(rand, kind)
    p.smuggler = true
    p.persona = 'nervous'
    look.sweaty = true
    p.lines.greet = pick(rand, SMUGGLER_GREET)
    p.lines.hurt = pick(rand, SMUGGLER_HURT)
  } else if (kind === 'nervous') {
    p.innocent = 'nervous'
    p.persona = 'nervous'
    look.face = 'worried'
    look.sweaty = true
    p.lines.greet = pick(rand, NERVOUS_GREET)
  } else if (kind === 'prosthetic') {
    const side = rand() < 0.5 ? 'L' : 'R'
    p.innocent = 'prosthetic'
    look.colors.prosthetic = side
    if (side === 'R') look.prop = 'none'
    p.note = `Medical: prosthetic ${side === 'L' ? 'left' : 'right'} arm`
  } else if (kind === 'elderly') {
    p.innocent = 'elderly'
    p.dob = `${pad(1 + Math.floor(rand() * 12))}/${pad(1 + Math.floor(rand() * 28))}/${1936 + Math.floor(rand() * 16)}`
  }
  if (chosen) {
    if (chosen.includes('idlook')) {
      // The ID shows somebody else: different hair and skin.
      p.idLook = { ...look, hairStyle: pick(rand, STYLES.filter((s) => s !== style)), colors: { ...look.colors, hair: pick(rand, NATURAL_HAIR.filter((h) => h !== look.colors.hair)), skin: pick(rand, SKINS.filter((s) => s !== look.colors.skin)) } }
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
  }
  if (anomaly) {
    if (chosen.includes('voice')) {
      p.voice = 0.45
      p.lines.greet = pick(rand, ANOMALY_GREET)
    } else p.lines.greet = rand() < 0.3 ? pick(rand, ANOMALY_GREET.slice(2, 4)) : p.lines.greet
    p.lines.thanks = pick(rand, ANOMALY_LEAVE)
  }
  p.tests = rollTests(rand, kind)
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
    for (const x of [-0.245, 0.245]) {
      const glowM = new Mesh(new SphereGeometry(0.16, 10, 8), new MeshBasicMaterial({ color: '#ff1a1a', transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false }))
      glowM.position.set(x, 0.87, 0.75)
      glowM.layers.set(PHOTO_LAYER)
      head.add(glowM)
    }
  }
  // A "stare" anomaly cocks its head and stops breathing.
  const animator = makeAnimator(fig)
  const uncanny = !!p.anomaly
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
    walkMul: p.walk ?? 1,
    stepPh: 0,
    life: null,
    baseScale: fig.userData.baseScale.clone(),
  }
  const pitch = p.voice ?? 1
  node.life = makeLife(fig, {
    persona: p.persona ?? 'calm',
    noBlink: !!p.anomaly?.tells.includes('stare'),
    lockFace: uncanny && (p.anomaly.tells.includes('stare') || p.anomaly.tells.includes('grin')),
    gaze: uncanny ? 1.3 : 1,
    onSound: (name) => {
      const vol = hearing(node.x, node.z)
      if (vol < 0.05) return
      sfx[name]?.(Math.min(1.8, pitch), vol)
    },
  })
  if (uncanny) node.life.idleWait = 1e9 // anomalies hold unnaturally still
  applyClassBody(node)
  g.userData.passengerNode = node
  return node
}

// What a class does to the body itself (the case table only names the tell).
function applyClassBody(node) {
  const p = node.data
  const fig = node.fig
  const tells = p.anomaly?.tells ?? []
  const n = fig.nodes
  if (tells.includes('hollow')) {
    // Nothing holds the head up: it floats a hand's width over a collar with a dark inside,
    // and the sleeves swing loose (see updatePassenger).
    const off = n.Neck_Offset
    if (off) {
      const hole = new Mesh(new CylinderGeometry(0.62, 0.62, 0.06, 14), new MeshStandardMaterial({ color: '#030304', roughness: 1 }))
      hole.position.set(off.position.x, off.position.y + 0.02, off.position.z)
      off.parent.add(hole)
      node.hollow = { off, y: off.position.y, x: off.position.x }
    } else node.hollow = {}
  }
  if (tells.includes('stretched')) {
    // Too tall and too thin: a long neck, long arms, a narrow frame.
    const sc = fig.scale
    sc.set(sc.x * 0.88, sc.y * 1.15, sc.z * 0.88)
    fig.userData.baseScale.copy(sc)
    node.baseScale = sc.clone()
    const off = n.Neck_Offset
    if (off) {
      const neck = new Mesh(new CylinderGeometry(0.3, 0.36, 0.78, 10), new MeshStandardMaterial({ color: p.look.colors.skin, roughness: 0.6 }))
      neck.position.set(off.position.x, off.position.y + 0.3, off.position.z)
      neck.castShadow = true
      off.parent.add(neck)
      off.position.y += 0.62
    }
    for (const arm of [n.ArmR1, n.ArmL1]) if (arm) arm.scale.y = 1.22
    node.stretch = { k: 0, crackAt: 0 }
  }
  // A spirit casts no shadow and never quite touches the floor (see updatePassenger).
  if (p.anomaly?.cls === 'spirit') {
    fig.traverse((o) => {
      if (o.isMesh) o.castShadow = false
    })
    node.spirit = { seed: Math.random() * 6 }
  }
  // The mimic's borrowed face slips for an instant every few seconds.
  if (p.anomaly?.cls === 'mimic') node.slip = { at: 4 + Math.random() * 6, t: 0 }
}

const WALK = 1.7

// Moves a passenger along its path; returns false once it has been removed.
export function updatePassenger(n, dt, time) {
  if (!n.alive) return false
  const walk = WALK * n.walkMul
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
      n.speed = Math.min(walk, n.speed + dt * 4)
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
  n.g.position.set(n.x, n.sit ? -n.sit.drop : n.spirit ? 0.05 + Math.sin(time * 1.4 + n.spirit.seed) * 0.025 : 0, n.z)
  n.g.rotation.y = n.yaw
  const still = n.tilt > 0 && n.speed < 0.1
  const moving = n.speed > 0.1
  if (n.sit) {
    // Seated: thighs forward, arms resting on the lap.
    n.animator?.reapply()
    const nodes = n.fig.nodes
    if (nodes.LegR1) nodes.LegR1.rotation.x = nodes.LegL1.rotation.x = -Math.PI / 2
    if (nodes.ArmR1) nodes.ArmR1.rotation.x = nodes.ArmL1.rotation.x = -0.75
  } else if (!still) n.animator?.update(dt, { grounded: true, speed: n.speed, verticalVelocity: 0, turn: 0 })
  else n.animator?.reapply()
  // Footsteps from the stride phase, faded by distance and picked by the floor.
  if (moving && !n.sit && n.animator && passengerAudio.on) {
    const ph = Math.floor(n.animator.phase / Math.PI)
    if (ph !== n.stepPh) {
      n.stepPh = ph
      const vol = hearing(n.x, n.z)
      if (vol > 0.04) {
        sfx.stepFar(passengerAudio.surfaceAt?.(n.x, n.z) ?? 'carpet', vol * (n.spirit ? 0 : n.hollow ? 0.35 : 0.9))
        if (n.hollow) sfx.clothFlap(vol)
      }
    }
  }
  // Life: blinks, talking mouth, glances, fidgets, reactions. Looks at the player when near.
  if (n.life && n.dissolve <= 0 && n.jitter <= 0) {
    let lookAt = null
    if (passengerAudio.on && !moving) {
      const dx = passengerAudio.px - n.x
      const dz = passengerAudio.pz - n.z
      if (dx * dx + dz * dz < 64) {
        let rel = Math.atan2(dx, dz) - n.yaw
        rel = Math.atan2(Math.sin(rel), Math.cos(rel))
        lookAt = rel
      }
    }
    n.life.update(dt, time, { moving, seated: !!n.sit, lookAt })
  }
  const head = n.fig.userData.head
  if (head && n.tilt && n.speed < 0.1) head.rotation.z = n.tilt
  // --- Class behaviour ---
  if (n.hollow && !n.sit && n.dissolve <= 0) {
    // Nothing in the sleeves: they swing late and too far when it walks, and hang dead still.
    const a = n.fig.nodes
    const sw = moving ? Math.sin((n.animator?.phase ?? 0) - 1.3) * 0.8 : Math.sin(time * 1.3 + n.x) * 0.05
    if (a.ArmR1) a.ArmR1.rotation.set(sw, 0, 0.05 + Math.abs(sw) * 0.12)
    if (a.ArmL1) a.ArmL1.rotation.set(-sw, 0, -0.05 - Math.abs(sw) * 0.12)
  }
  if (n.hollow?.off && n.dissolve <= 0) {
    // The head hovers over the empty collar and trails a little behind the body.
    const h = n.hollow
    h.off.position.y = h.y + 0.5 + Math.sin(time * 1.7 + n.z) * 0.08
    h.off.position.x = h.x + Math.sin(time * 0.9 + n.x) * 0.06
  }
  if (n.stretch && n.dissolve <= 0) {
    // It unfolds while you are not looking at it and snaps back the moment you do.
    const st = n.stretch
    const dx = n.x - passengerAudio.px
    const dz = n.z - passengerAudio.pz
    const d = Math.hypot(dx, dz)
    const seen = !passengerAudio.on || d < 0.5 || (dx * passengerAudio.lx + dz * passengerAudio.lz) / d > 0.72
    st.k += ((seen ? 0 : 1) - st.k) * Math.min(1, dt * (seen ? 7 : 0.45))
    n.fig.scale.y = n.baseScale.y * (1 + st.k * 0.13)
    if (head && n.speed < 0.1) head.rotation.z = (n.tilt || 0) + Math.sin(time * 0.9 + n.z) * 0.07 + st.k * 0.25
    if (!seen && st.k > 0.4 && time > st.crackAt && d < 16) {
      st.crackAt = time + 2.2 + Math.random() * 3
      sfx.jointCrack(hearing(n.x, n.z))
    }
  }
  if (n.slip && n.dissolve <= 0 && n.jitter <= 0) {
    const sl = n.slip
    if (sl.t > 0) {
      sl.t -= dt
      n.g.position.x += (Math.random() - 0.5) * 0.045
      if (head) head.rotation.y += (Math.random() - 0.5) * 0.25
      if (sl.t <= 0) n.fig.userData.setExpression?.({ kind: n.fig.userData.baseKind })
    } else if (!moving) {
      sl.at -= dt
      if (sl.at <= 0) {
        sl.at = 5 + Math.random() * 7
        sl.t = 0.13
        n.fig.userData.setExpression?.({ kind: 'hollow' })
        const vol = hearing(n.x, n.z)
        if (vol > 0.05) sfx.mimicSlip(vol)
      }
    }
  }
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
    if (n.hollow) {
      const f = 1 - Math.pow(1 - Math.min(1, u * 1.5), 3)
      n.fig.scale.set(n.baseScale.x * (1 + f * 0.35), n.baseScale.y * Math.max(0.03, 1 - f * 0.97), n.baseScale.z * (1 + f * 0.35))
      n.g.position.y = 0
    } else {
      n.fig.scale.copy(n.baseScale).multiplyScalar(1 - u * u + 0.0001)
      n.g.position.y = u * 0.6
    }
    if (u >= 1) {
      n.alive = false
      n.g.parent?.remove(n.g)
      return false
    }
  }
  if (n.bubble) {
    n.bubble.position.set(0, 2.45 + Math.sin(time * 2) * 0.02, 0)
  }
  return true
}

// Makes a passenger's mouth move for a spoken line, with a matching gesture.
export function speak(n, text, kind = 'talk') {
  const life = n?.life
  if (!life) return
  life.talk(Math.min(4.5, 0.4 + text.length * 0.05))
  if (kind === 'greet' && n.data.persona === 'cheerful') life.wave()
  else if (kind === 'greet' || kind === 'thanks') life.nod()
  else if (kind === 'hurt') life.react('flinch', 1.4)
}

export function walkTo(n, points, onArrive) {
  if (n.sit) standUp(n)
  n.path = points.map((p) => ({ x: p.x, z: p.z }))
  n.onArrive = onArrive
  n.faceYaw = undefined
}

// Sits a passenger on a seat at (x, z) facing `yaw` (hips ~0.5 m up).
export function sitDown(n, x, z, yaw) {
  n.path = []
  n.speed = 0
  n.x = x
  n.z = z
  n.yaw = yaw
  n.faceYaw = undefined
  n.sit = { drop: Math.max(0, n.fig.scale.y * 2.4 - 0.5) }
}

export function standUp(n) {
  n.sit = null
  n.speed = 0
}

export function removePassenger(n) {
  n.alive = false
  n.g.parent?.remove(n.g)
}

export function startDissolve(n) {
  n.baseScale = n.fig.userData.baseScale.clone()
  n.dissolve = 0.0001
}
