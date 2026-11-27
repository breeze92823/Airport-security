// Every tunable constant lives here; the rest of src/ holds no theme values.

// --- Identity -------------------------------------------------------------
export const GAME_SLUG = 'bowling-roll' // slug registered on bloxity.io
export const GAME_TITLE = 'Airport Security'

// Forces the Bloxity SDK and avatar CDN to be treated as unavailable (see .env.example).
export const DEV_MODE = import.meta.env.VITE_DEV_MODE === 'true'

// --- World (metres: +X east, +Z south, +Y up) -------------------------------
export const GROUND_Y = 0
// The ground (world.js): one convex slab of land in a sea. The shoreline sweeps from
// the front edge (-Z) back toward +Z on both wings.
export const BEACH = {
  front: -46, // z of the shoreline at the front edge
  back: 90, // z of the back edge
  halfWidth: 75, // x extent of the wings
  wingZ: 24, // z of the shoreline at the far left/right ends
  gateEdge: 21.5, // half-width of the straight shoreline at the front edge
  depth: 4, // slab thickness above the sea floor
  tile: 18, // m per sand texture tile
  fenceHeight: 3, // invisible wall around the sand so nobody walks into the sea
}
export const WATER = { level: -0.6, size: 1400, color: '#12a9e6', shallow: '#7ff0ff' }
export const SPAWN = { x: 0, y: 0.05, z: 4 }
export const SPAWN_FACING = Math.PI // yaw the character faces on spawn (PI = toward -Z)

// --- Player modes (modes.js) -------------------------------------------------
// 'character' = third-person chase cam with the avatar on screen.
// 'player' = first-person, the camera is the player's eyes and the avatar is hidden.
export const MODES = ['character', 'player']
export const START_MODE = 'character'

// --- Physics (physics.js, player.js) ------------------------------------------
export const PHYSICS = {
  gravity: -22, // m/s^2 for dynamic bodies and the player
  fixedStep: 1 / 60, // s per physics tick; rendering interpolates between ticks
  maxSubSteps: 5, // a long frame never runs more ticks than this
  walkSpeed: 8, // m/s
  sprintSpeed: 14, // m/s with Shift held
  accel: 70, // m/s^2 toward the target velocity on the ground
  airAccel: 22, // m/s^2 steering while airborne
  decel: 60, // m/s^2 when no key is held
  turnSpeed: 12, // rad/s the body turns toward its heading
  jumpSpeed: 8.5, // m/s
  coyoteTime: 0.1, // s after leaving a ledge a jump still counts
  jumpBuffer: 0.12, // s a jump pressed before landing is remembered
  stepHeight: 0.45, // m autostep
  maxSlope: 50, // degrees the player can walk up
  snapToGround: 0.4, // m the controller stays glued to downward steps and slopes
  pushMass: 80, // kg the character weighs when shoving crates
  killY: -6, // sank this far: respawn
}
export const PLAYER_DIMS = { radius: 0.75, height: 1.8 } // capsule the character controller moves

// --- Look ------------------------------------------------------------------
export const RENDER = { exposure: 1.0 }
export const FOG = { near: 60, far: 330 }
// The two lighting moods lighting.js blends between (key N toggles).
export const TIME_OF_DAY = {
  transition: 2.5, // s to blend day <-> night
  start: 'night', // the lobby is a night scene
  day: {
    zenith: '#1576f0',
    horizon: '#a9e2ff',
    sunColor: '#fff4de',
    // Sun + hemi + env together keep the pale sand (#eed39c) near its own tan;
    // much more and ACES washes it (and the props) out to grey-white.
    sunIntensity: 2.4,
    sunElevation: 55, // degrees above the horizon
    sunAzimuth: 35, // degrees, 0 = from +Z
    hemiSky: '#e4f2ff',
    hemiGround: '#d8c39a',
    hemiIntensity: 0.8,
    envIntensity: 0.45,
    lampIntensity: 0,
    stars: 0,
    exposure: 0.95,
  },
  night: {
    zenith: '#02040d',
    horizon: '#1a2852',
    sunColor: '#a9bdff', // the moon
    sunIntensity: 1.25,
    sunElevation: 24,
    sunAzimuth: -38, // low over the quest board / vault side (south-west)
    hemiSky: '#5a6fa8',
    hemiGround: '#23252e',
    hemiIntensity: 1.05,
    envIntensity: 0.7,
    lampIntensity: 26,
    stars: 1,
    exposure: 1.45,
  },
}
export const LIGHT = {
  shadowRange: 40, // half-width of the sun's shadow box around the player
  lampColor: '#ffb35c',
  lampDistance: 22,
}

// Default (fallback) character look, used only when player.glb cannot load.
export const CHARACTER_COLORS = { skin: '#f2c79a', suit: '#2f6fd0', hair: '#4a2f1c' }

export const MATERIAL_PBR = {
  PLAYER: { roughness: 0.7, metalness: 0 },
  GROUND: { roughness: 0.95, metalness: 0 },
}

// --- Graphics presets, picked by the Bloxity graphics_quality setting ----------
export const GRAPHICS_PRESETS = {
  Low: { shadows: false, shadowMap: 512, antialias: false, dpr: 1, bloom: false, particles: 0.35 },
  Medium: { shadows: true, shadowMap: 1024, antialias: false, dpr: 1.25, bloom: false, particles: 0.6 },
  High: { shadows: true, shadowMap: 2048, antialias: true, dpr: 2, bloom: true, particles: 1 },
  Ultra: { shadows: true, shadowMap: 4096, antialias: true, dpr: 2, bloom: true, particles: 1 },
}

// Bloom (postfx.js): only HDR-bright pixels (above threshold, linear, before
// tone mapping) glow: neon rails, waterfall, VIP gate, particles. Sunlit sand
// stays under the threshold.
export const BLOOM = { strength: 0.6, radius: 0.35, threshold: 2.0 }
// Neon materials (propkit.js): k = HDR colour multiplier with bloom on; with
// bloom off they are capped at plainMax so they stay coloured, not white.
export const NEON = { k: 3.5, plainMax: 1.2 }

// Phones and tablets default to a lighter preset when the portal sends no value,
// and any preset is capped there (a phone at DPR 3 renders 9x the pixels; bloom
// is a full-screen multi-pass blur, so it stays off on phones).
export const COARSE_POINTER = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
export const DEFAULT_GRAPHICS = COARSE_POINTER ? 'Medium' : 'High'
export const MOBILE_GRAPHICS_CAP = { dpr: 1.5, shadowMap: 1024, particles: 0.6 }

// The preset to render with on this device.
export function graphicsPreset(name) {
  const p = GRAPHICS_PRESETS[name] ?? GRAPHICS_PRESETS[DEFAULT_GRAPHICS]
  if (!COARSE_POINTER) return p
  const cap = MOBILE_GRAPHICS_CAP
  return { ...p, dpr: Math.min(p.dpr, cap.dpr), shadowMap: Math.min(p.shadowMap, cap.shadowMap), bloom: false, particles: Math.min(p.particles, cap.particles) }
}

// --- Touch controls (touch.js) --------------------------------------------------
export const TOUCH = {
  deadZone: 0.12, // fraction of the joystick radius that does nothing
  lookScale: 1.5, // touch drag pixels -> look, relative to a mouse pixel
  pinchPixelsPerNotch: 30, // finger spread change that equals one wheel notch
}

// --- Camera (camera.js) -------------------------------------------------------
export const CAMERA = {
  fov: 70,
  near: 0.2, // depth precision scales with near: 0.1 let distant decals/trim shimmer (z-fighting)
  far: 1200,
  startPitch: 0.14, // radians above the horizon (low chase cam)
  minPitch: -0.35,
  maxPitch: 1.25,
  firstPersonPitch: 1.45, // |pitch| limit looking up/down in player mode
  eyeHeight: 0.92, // eye height as a fraction of player height (player mode)
  distance: 12.4, // resting boom length, m
  minDistance: 2.5, // wheel in past this enters player mode
  maxDistance: 26,
  followLerp: 14, // 1/s: the one smoothing stage, on the point the camera follows
  targetHeight: 1.2, // look-at point as a fraction of player height
  lookSensitivity: 0.0026, // rad per pixel of mouse movement
  zoomStep: 0.9, // m per wheel notch
  zoomEase: 12, // 1/s the zoom glides to its target
  speedFov: 6, // degrees the FOV widens at sprint speed
  speedEase: 3, // 1/s the speed framing eases in and out
  clearEase: 6, // 1/s the boom eases back out once a wall stops blocking it
}

// --- Bloxity (bloxity.js, avatar/) -------------------------------------------------
// SDK setting keys this game listens for; registering a listener makes the control
// appear in the portal's settings menu.
export const SETTINGS = {
  graphics_quality: { def: DEFAULT_GRAPHICS, type: 'enum', values: ['Low', 'Medium', 'High', 'Ultra'] },
  camera_sensitivity: { def: '1', type: 'number', min: 0.1, max: 5 },
  show_fps: { def: 'false', type: 'bool' },
  fullscreen: { def: 'false', type: 'bool' },
}

// The base rig, measured from player.glb: origin at the feet, 6.4 units tall at bind pose.
export const RIG_HEIGHT = 6.4
// Bind-pose values of the rig nodes the SDK proportions drive.
export const RIG = { armOffsetX: 2, legOffsetX: 0.6, neckOffsetY: 0.6 }
// getProportions() ranges, straight from the SDK spec; clamped before they reach the scene graph.
export const PROPORTIONS = {
  height: { def: 1, min: 0.5, max: 1.6 },
  shoulderWidth: { def: 1, min: 0.5, max: 1.5 },
  armLength: { def: 1, min: 0.05, max: 3 },
  legOffsetX: { def: 1, min: -0.7, max: 5 },
  torsoScaleX: { def: 1, min: 0.3, max: 2 },
  neckHeight: { def: 1, min: 0.94, max: 1.2 },
  headScale: { def: 1, min: 0.3, max: 2.6 },
}

// Procedural animation (avatar/animator.js), ported from Clean Leaves for Loot.
// Rotations are radians in CHARACTER space: +X swings a limb backward, +Y yaws, +Z rolls.
const deg = (d) => (d * Math.PI) / 180
export const ANIM = {
  airborneDelay: 0.07, // s off the ground before the air pose (ignores a step down a ledge)
  // Walk -> run is one cycle at two depths; phase advances with distance travelled.
  locomotion: {
    minFrequency: 0.7,
    maxFrequency: 3.6,
    strideDistance: 3.8, // m per cycle
    idleSpeed: 0.6,
    walkSpeed: 2.5,
    runSpeed: 8,
    sprintSpeed: 13,
    hipSwing: { walk: deg(22), run: deg(42), sprint: deg(56) },
    kneeBend: { walk: deg(30), run: deg(58), sprint: deg(72) },
    armSwing: { walk: deg(18), run: deg(36), sprint: deg(52) },
    elbowBend: { walk: deg(14), run: deg(44), sprint: deg(70) },
    torsoTwist: { walk: deg(4), run: deg(7), sprint: deg(9) },
    torsoLean: { walk: deg(3), run: deg(10), sprint: deg(18) },
    headCounterTwist: { walk: deg(2), run: deg(4), sprint: deg(5) },
    torsoRoll: { walk: deg(2), run: deg(3), sprint: deg(3) },
    bob: { walk: 0.03, run: 0.07, sprint: 0.09 }, // m, on the avatar root
    bankAngle: deg(9),
    bankRate: 8,
  },
  idle: {
    breathFrequency: 0.35,
    breathAmount: deg(1.8),
    breathBob: 0.007,
    basePose: {
      ArmL1: { x: deg(-4), z: deg(8) },
      ArmL2: { x: deg(12) },
      ArmR1: { x: deg(-4), z: deg(-8) },
      ArmR2: { x: deg(12) },
      LegL1: { x: deg(-4) },
      LegR1: { x: deg(4) },
    },
  },
  airborne: {
    rise: {
      LegL1: { x: deg(-38) }, LegR1: { x: deg(8) }, LegL2: { x: deg(62) }, LegR2: { x: deg(40) },
      ArmL1: { x: deg(-40), z: deg(34) }, ArmR1: { x: deg(-30), z: deg(-34) },
      ArmL2: { x: deg(30) }, ArmR2: { x: deg(30) }, Spine1: { x: deg(6) },
    },
    fall: {
      LegL1: { x: deg(-14) }, LegR1: { x: deg(10) }, LegL2: { x: deg(22) }, LegR2: { x: deg(18) },
      ArmL1: { x: deg(-70), z: deg(40) }, ArmR1: { x: deg(-60), z: deg(-40) },
      ArmL2: { x: deg(20) }, ArmR2: { x: deg(20) }, Spine1: { x: deg(-4) },
    },
    velocityReference: 8, // m/s vertical speed that reads as fully rising / falling
  },
  landing: {
    duration: 0.16,
    pose: {
      LegL1: { x: deg(-34) }, LegR1: { x: deg(-34) }, LegL2: { x: deg(58) }, LegR2: { x: deg(58) },
      ArmL1: { x: deg(-18), z: deg(20) }, ArmR1: { x: deg(-18), z: deg(-20) }, Spine1: { x: deg(14) },
    },
    bobY: -0.2,
  },
  transitions: { toLocomotion: 0.14, toAirborne: 0.12, toLanding: 0.06 }, // s to blend a pose change
}

export const FONT_FAMILY = 'Fredoka'

export function clamp(n, min, max) {
  return n < min ? min : n > max ? max : n
}

// Coerce one raw SDK string against its SETTINGS entry.
export function coerceSetting(key, raw) {
  const spec = SETTINGS[key]
  if (!spec) return raw
  const value = raw === '' || raw == null ? spec.def : raw
  if (spec.type === 'bool') return value === 'true' || value === true
  if (spec.type === 'enum') return spec.values.includes(value) ? value : spec.def
  const n = Number(value)
  return clamp(Number.isFinite(n) ? n : Number(spec.def), spec.min, spec.max)
}

// --- Lobby (src/lobby/, src/game/, src/hud/) ----------------------------------------
// The airport curbside lobby at night. Metres, +X east, +Z south; the terminal is
// north (-Z) of the spawn. Every price is in cash (the game's only currency):
// nothing is ever sold for premium currency.
export const AIRPORT_NAME = ['GREYWATER', 'AIRPORT']
export const LOBBY = {
  plaza: { minX: -46, maxX: 46, minZ: -33, maxZ: 46 }, // asphalt inside the perimeter wall
  wall: { height: 1.7, pillarEvery: 9, fenceHeight: 1.6 },
  terminal: { z: -33, width: 22, height: 12, depth: 13 }, // front face at z
  // Shift zones in a row in front of the terminal; stepping in starts a countdown.
  zones: [
    { id: 'solo', label: 'SOLO', x: -16.5, z: -23, max: 1, countdown: 6 },
    { id: 'duo', label: 'DUO', x: -5.5, z: -23, max: 2, countdown: 10 },
    { id: 'squad', label: 'SQUAD', x: 5.5, z: -23, max: 4, countdown: 12 },
    { id: 'hard', label: 'HARD MODE', x: 16.5, z: -23, max: 4, countdown: 12, unlockShift: 6 },
  ],
  zoneSize: { w: 8, d: 6.5, h: 3.2 },
  classZone: { x: -31.5, z: -4, w: 6, d: 6 }, // in front of the shuttle bus: opens the class picker
  stall: { x: 31, z: -10 }, // the Gear Depot
  vault: { x: -22, z: 40.5 },
  questBoard: { x: -43.2, z: 20 },
  bus: { x: -40, z: -4 },
  interactRadius: 3.4,
}

export const CLASSES = [
  { id: 'rookie', name: 'Rookie Officer', price: 0, perk: 'Standard issue. Sharp eyes, steady nerves.', colors: { shirt: '#3b5f9e', pants: '#1f2a44', skin: '#f1c27d', hair: '#3a2518' } },
  { id: 'radar', name: 'Radar Operator', price: 1200, perk: 'Hears anomalies coming: +15% detection range.', colors: { shirt: '#24314f', vest: '#ff7a1a', pants: '#2a3350', skin: '#e0ac69', hair: '#5a3a1e' }, gear: 'headset' },
  { id: 'grounds', name: 'Groundskeeper', price: 1500, perk: 'Knows every shortcut: +10% walk speed on shift.', colors: { shirt: '#3f7a3a', pants: '#2f5a2c', skin: '#8d5524', hair: '#1b1b1b' }, gear: 'blower' },
  { id: 'watchman', name: 'Night Watchman', price: 1800, perk: 'Lantern never runs dry on night shifts.', colors: { shirt: '#2b2f3a', coat: '#1d2230', pants: '#1a1d26', skin: '#f5d0a9', hair: '#9a9a9a' }, gear: 'lantern' },
  { id: 'k9', name: 'K-9 Handler', price: 2500, perk: 'Comes with Biscuit, who sniffs out one anomaly per shift.', colors: { shirt: '#1e2b45', vest: '#11182a', pants: '#1a2236', skin: '#c68642', hair: '#2b1a10' }, gear: 'dog' },
  { id: 'inspector', name: 'Customs Inspector', price: 3000, perk: 'Inspects bags 25% faster.', colors: { shirt: '#e8e2d0', coat: '#b39a6b', pants: '#4a3d2a', skin: '#ffdbac', hair: '#7a4a24' }, gear: 'magnifier' },
  { id: 'analyst', name: 'Paranormal Analyst', price: 4000, perk: 'Field meter flags anomalies through walls.', colors: { shirt: '#e9eef5', pants: '#cfd8e3', skin: '#f1c27d', hair: '#d8d8d8' }, gear: 'pack' },
  { id: 'marshal', name: 'Air Marshal', price: 9999, perk: 'A free taser every shift + the Anomaly Scanner. Keep it forever.', colors: { shirt: '#f5f5f5', coat: '#14161c', pants: '#14161c', skin: '#e0ac69', hair: '#1b1b1b' }, gear: 'shades', pass: true },
]
// Where each class statue stands (x, z, yaw). The rookie is free and has none.
export const STATUES = [
  { id: 'radar', x: -11, z: -30.6, yaw: 0 },
  { id: 'watchman', x: 0, z: -30.6, yaw: 0 },
  { id: 'analyst', x: 11, z: -30.6, yaw: 0 },
  { id: 'k9', x: -33.5, z: -13.5, yaw: Math.PI / 2 },
  { id: 'inspector', x: -33.5, z: 5.5, yaw: Math.PI / 2 },
  { id: 'grounds', x: -33, z: 40.6, yaw: Math.PI + 0.25 },
  { id: 'marshal', x: -11, z: 40.6, yaw: Math.PI - 0.25 },
]

export const RARITIES = [
  { name: 'Common', color: '#b8c4d6' },
  { name: 'Uncommon', color: '#5ee07a' },
  { name: 'Rare', color: '#3fa9ff' },
  { name: 'Epic', color: '#b46bff' },
  { name: 'Legendary', color: '#ffc23d' },
]
export const GEAR = [
  { id: 'flashlight', name: 'Pocket Flashlight', rarity: 0, icon: 'flashlight' },
  { id: 'whistle', name: 'Brass Whistle', rarity: 0, icon: 'whistle' },
  { id: 'baton', name: 'Rubber Baton', rarity: 0, icon: 'baton' },
  { id: 'tacflash', name: 'Tactical Flashlight', rarity: 1, icon: 'flashlight' },
  { id: 'wand', name: 'Detector Wand', rarity: 1, icon: 'wand' },
  { id: 'radio', name: 'Crew Radio', rarity: 1, icon: 'radio' },
  { id: 'stun', name: 'Stun Baton', rarity: 2, icon: 'baton' },
  { id: 'uv', name: 'UV Scanner', rarity: 2, icon: 'scanner' },
  { id: 'bodycam', name: 'Bodycam', rarity: 2, icon: 'camera' },
  { id: 'thermal', name: 'Thermal Goggles', rarity: 3, icon: 'goggles' },
  { id: 'taser', name: 'Volt Taser', rarity: 3, icon: 'blaster' },
  { id: 'pulse', name: 'Pulse Blaster', rarity: 3, icon: 'blaster' },
  { id: 'anomaly', name: 'Anomaly Scanner', rarity: 4, icon: 'scanner' },
  { id: 'arclance', name: 'Arc Lance', rarity: 4, icon: 'lance' },
]
export const CRATES = [
  { id: 'carryon', name: 'Carry-On Crate', price: 350, color: '#4f6d9a', odds: [60, 28, 10, 2, 0] },
  { id: 'firstclass', name: 'First Class Crate', price: 1200, color: '#f2b230', odds: [0, 40, 35, 20, 5] },
]
export const DUPLICATE_REFUND = [40, 80, 160, 320, 600] // cash for a gear duplicate, by rarity

export const SHOP = [
  { id: 'marshal', kind: 'class', name: 'Air Marshal Pass', price: 9999, desc: 'A free taser every shift + the Anomaly Scanner. Keep it forever.', badge: 'BEST' },
  { id: 'nightvision', kind: 'perk', name: 'Night Vision', price: 2500, desc: 'See clearly in blacked-out terminals.' },
  { id: 'luckybadge', kind: 'perk', name: 'Lucky Badge', price: 3000, desc: '+25% cash from the Payroll Vault, forever.' },
  { id: 'doublepay', kind: 'boost', name: 'Double Pay (30 min)', price: 900, desc: 'Every cash reward is doubled for 30 minutes.', minutes: 30 },
  { id: 'carryon', kind: 'crate', name: 'Carry-On Crate', price: 350, desc: 'Common to Epic gear.' },
  { id: 'firstclass', kind: 'crate', name: 'First Class Crate', price: 1200, desc: 'Uncommon to Legendary gear.' },
]

export const ECONOMY = {
  startCash: 300,
  vaultPay: 150, // cash per Payroll Vault collect
  vaultCooldown: 600, // s between collects
  luckyBadgeBonus: 0.25,
}
// Playtime gifts (Rewards window): claimable once the session has lasted `at` seconds.
export const PLAYTIME_REWARDS = [
  { at: 60, cash: 100 },
  { at: 180, cash: 200 },
  { at: 360, crate: 'carryon' },
  { at: 600, cash: 400 },
  { at: 900, gear: 'tacflash' },
  { at: 1500, cash: 750 },
  { at: 2400, crate: 'firstclass' },
]
// Daily quests: three picked per local day (seeded by the date), reset at midnight.
export const QUEST_POOL = [
  { id: 'walk', text: 'Patrol the lobby', target: 600, unit: 'm', cash: 250 },
  { id: 'jump', text: 'Jump 30 times', target: 30, cash: 150 },
  { id: 'zone', text: 'Step into a shift zone', target: 1, cash: 150 },
  { id: 'crate', text: 'Open a crate', target: 1, cash: 300 },
  { id: 'vault', text: 'Collect from the Payroll Vault', target: 2, cash: 250 },
  { id: 'statues', text: 'Inspect 3 class statues', target: 3, cash: 200 },
  { id: 'sprint', text: 'Sprint 300 m', target: 300, unit: 'm', cash: 200 },
  { id: 'playtime', text: 'Stay on duty 10 minutes', target: 600, unit: 's', cash: 300 },
]
export const SAVE_KEY = 'airport-security-lobby-v1'

// --- Shift: the check-in counter room (src/shift/) ------------------------------
// The room is built far from the lobby (origin at SHIFT.origin) in its own Scene
// and shares the physics world. Room-local metres: +X right (facing the
// windows), -Z toward the passenger hall, +Y up. Every reward is cash.
export const SHIFT = {
  origin: { x: 3000, y: 0, z: 0 },
  room: { minX: -9, maxX: 9, minZ: -7, maxZ: 7, height: 4.2 },
  hall: { minZ: -21, height: 4.6 }, // the passenger hall beyond the front wall (same width)
  spawn: { x: 0, z: 2.6, facing: Math.PI }, // facing the windows
  stations: [-4.2, 4.2], // x of each check-in window
  speedScale: 0.62, // indoor walk/sprint speed vs the lobby
  exposure: 1.0,
  reach: 3.3, // m from the player to an interactable
  // Passengers per shift: base + per shift number, capped.
  passengers: (n) => Math.min(9, 1 + n),
  anomalyChance: (n) => Math.min(0.5, 0.22 + n * 0.04),
  pay: { checkIn: 14, catch: 30, lockdown: 18, wrongTase: -20, missed: -15, completeBonus: (n) => 40 + n * 15 },
  stress: { perSecond: 0.11, scare: 14, flicker: 4, wrongTase: 18, missedAnomaly: 35, soda: -28, caught: -6, crash: 100 },
  taser: { range: 14, cooldown: 5 },
  // X-ray hall (behind the staff door): what a normal passenger's bag / body scan
  // hides, by shift number, and what each call pays (cash only).
  security: {
    contraband: (n) => (n <= 1 ? 0 : Math.min(0.3, 0.1 + n * 0.04)),
    concealed: (n) => (n <= 2 ? 0 : Math.min(0.15, 0.04 + n * 0.02)),
    pay: { clear: 8, contraband: 16, mistake: -12 },
  },
  sodaPrice: 0, // the staff cooler is free (one can at a time)
  ranks: [
    { at: 0, name: 'Trainee' },
    { at: 3, name: 'Officer' },
    { at: 6, name: 'Senior Officer' },
    { at: 10, name: 'Chief of Security' },
  ],
  startHour: 23, // the wall clock starts at 23:00 and runs 1 game minute per 2 s
}
