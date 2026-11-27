// Every tunable constant lives here; the rest of src/ holds no theme values.

// --- Identity -------------------------------------------------------------
export const GAME_SLUG = 'airport-security' // slug registered on bloxity.io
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
  Low: { shadows: false, shadowMap: 512, antialias: false, dpr: 1, bloom: false, particles: 0.35, lights: 4, feedHz: 8 },
  Medium: { shadows: true, shadowMap: 1024, antialias: false, dpr: 1.25, bloom: false, particles: 0.6, lights: 6, feedHz: 12 },
  High: { shadows: true, shadowMap: 2048, antialias: true, dpr: 2, bloom: true, particles: 1, lights: 8, feedHz: 15 },
  Ultra: { shadows: true, shadowMap: 4096, antialias: true, dpr: 2, bloom: true, particles: 1, lights: 8, feedHz: 15 },
}

// Bloom (postfx.js): only HDR-bright pixels (above threshold, linear, before
// tone mapping) glow: neon rails, waterfall, VIP gate, particles. Sunlit sand
// stays under the threshold.
export const BLOOM = { strength: 0.6, radius: 0.35, threshold: 2.0 }
// Neon materials (propkit.js): k = HDR colour multiplier with bloom on; with
// bloom off they are capped at plainMax so they stay coloured, not white.
export const NEON = { k: 3.5, plainMax: 1.2 }

// `lights` = real point lights the shift scene draws with at once (shift/lightpool.js: the ~30 lights the
// game drives borrow these slots, nearest the camera first); `feedHz` = redraw rate of the desk monitors' live pictures.
// Phones and tablets default to a lighter preset when the portal sends no value,
// and any preset is capped there (a phone at DPR 3 renders 9x the pixels; bloom
// is a full-screen multi-pass blur, so it stays off on phones).
export const COARSE_POINTER = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
export const DEFAULT_GRAPHICS = COARSE_POINTER ? 'Medium' : 'High'
export const MOBILE_GRAPHICS_CAP = { dpr: 1.5, shadowMap: 1024, particles: 0.6, lights: 6, feedHz: 12 }

// The preset to render with on this device.
export function graphicsPreset(name) {
  const p = GRAPHICS_PRESETS[name] ?? GRAPHICS_PRESETS[DEFAULT_GRAPHICS]
  if (!COARSE_POINTER) return p
  const cap = MOBILE_GRAPHICS_CAP
  return { ...p, dpr: Math.min(p.dpr, cap.dpr), shadowMap: Math.min(p.shadowMap, cap.shadowMap), bloom: false, particles: Math.min(p.particles, cap.particles), lights: Math.min(p.lights, cap.lights), feedHz: Math.min(p.feedHz, cap.feedHz) }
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
    { id: 'solo', label: 'SOLO', x: -27.5, z: -23, max: 1, countdown: 6 },
    { id: 'duo', label: 'DUO', x: -16.5, z: -23, max: 2, min: 2, countdown: 10 }, // min: the shift waits until this many real players stand in it
    { id: 'trio', label: 'TRIO', x: -5.5, z: -23, max: 3, min: 3, countdown: 11 },
    { id: 'squad', label: 'SQUAD', x: 5.5, z: -23, max: 4, min: 4, countdown: 12 },
    { id: 'hard', label: 'HARD MODE', x: 16.5, z: -23, max: 4, min: 4, countdown: 12, unlockShift: 6 },
    { id: 'endless', label: 'ENDLESS', x: 27.5, z: -23, max: 1, countdown: 6, unlockShift: 20 },
  ],
  zoneSize: { w: 8, d: 6.5, h: 3.2 },
  classZone: { x: -31.5, z: -4, w: 6, d: 6 }, // in front of the shuttle bus: opens the class picker
  stall: { x: 31, z: -10 }, // the Gear Depot
  vault: { x: -22, z: 40.5 },
  questBoard: { x: -43.2, z: 20 },
  bus: { x: -40, z: -4 },
  interactRadius: 3.4,
}

// Teams: real players only (no bots, no helper). Index = team size - 1. A bigger crew gets more
// passengers in total but fewer each, and every member is paid more, so a full crew is the best
// deal and a solo shift the hardest. The server (Airport-security-backend src/zones.ts) owns the
// zone head counts, the countdown and the launch; keep its ZONES in step with LOBBY.zones.
export const TEAM = {
  max: 4,
  passengers: [1, 1.7, 2.3, 2.8], // x the shift's passenger count
  pay: [1, 1.15, 1.3, 1.5], // x every positive payout, per player
  fullSeconds: 3, // a full zone cuts the countdown to this (offline mirror of the server)
}

// Switch for the class picker (HUD button, bus zone, statue inspection, Air Marshal offer). Off for now.
export const CLASSES_ENABLED = false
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
// One gear item can be equipped (state.gearOn). `stat` is what it improves on a shift, by
// GEAR_BONUS[rarity]: nerve = fear builds slower, taser = shorter cooldown, pay = more cash.
export const GEAR = [
  { id: 'flashlight', name: 'Pocket Flashlight', rarity: 0, icon: 'flashlight', stat: 'nerve' },
  { id: 'whistle', name: 'Brass Whistle', rarity: 0, icon: 'whistle', stat: 'pay' },
  { id: 'baton', name: 'Rubber Baton', rarity: 0, icon: 'baton', stat: 'taser' },
  { id: 'tacflash', name: 'Tactical Flashlight', rarity: 1, icon: 'flashlight', stat: 'nerve' },
  { id: 'wand', name: 'Detector Wand', rarity: 1, icon: 'wand', stat: 'pay' },
  { id: 'radio', name: 'Crew Radio', rarity: 1, icon: 'radio', stat: 'nerve' },
  { id: 'stun', name: 'Stun Baton', rarity: 2, icon: 'baton', stat: 'taser' },
  { id: 'uv', name: 'UV Scanner', rarity: 2, icon: 'scanner', stat: 'pay' },
  { id: 'bodycam', name: 'Bodycam', rarity: 2, icon: 'camera', stat: 'nerve' },
  { id: 'thermal', name: 'Thermal Goggles', rarity: 3, icon: 'goggles', stat: 'nerve' },
  { id: 'taser', name: 'Volt Taser', rarity: 3, icon: 'blaster', stat: 'taser' },
  { id: 'pulse', name: 'Pulse Blaster', rarity: 3, icon: 'blaster', stat: 'pay' },
  { id: 'anomaly', name: 'Anomaly Scanner', rarity: 4, icon: 'scanner', stat: 'pay' },
  { id: 'arclance', name: 'Arc Lance', rarity: 4, icon: 'lance', stat: 'taser' },
]
export const GEAR_BONUS = [0.02, 0.04, 0.07, 0.11, 0.16] // by rarity
export const GEAR_STATS = { nerve: 'slower fear', taser: 'faster taser', pay: 'shift pay' }
// shopOnly: sold in the Shop window only (the Gear Depot stall has two pads).
export const CRATES = [
  { id: 'carryon', name: 'Carry-On Crate', price: 350, color: '#4f6d9a', odds: [60, 28, 10, 2, 0] },
  { id: 'firstclass', name: 'First Class Crate', price: 1200, color: '#f2b230', odds: [0, 40, 35, 20, 5] },
  { id: 'charter', name: 'Charter Crate', price: 6000, color: '#b46bff', odds: [0, 0, 40, 40, 20], shopOnly: true },
]
export const DUPLICATE_REFUND = [40, 80, 160, 320, 600] // cash for a gear duplicate, by rarity

export const SHOP = [
  { id: 'marshal', kind: 'class', name: 'Air Marshal Pass', price: 9999, desc: 'A free taser every shift + the Anomaly Scanner. Keep it forever.', badge: 'BEST' },
  { id: 'nightvision', kind: 'perk', name: 'Night Vision', price: 2500, desc: 'See clearly in blacked-out terminals.' },
  { id: 'luckybadge', kind: 'perk', name: 'Lucky Badge', price: 1200, desc: '+50% cash from the Payroll Vault, forever.' },
  { id: 'printscan', kind: 'perk', name: 'Fingerprint Scanner', price: 150, desc: 'Unlocks the fingerprint test in the screening room, forever.' },
  { id: 'polygraph', kind: 'perk', name: 'Lie Detector', price: 300, desc: 'Unlocks the lie detector in the screening room, forever.' },
  { id: 'brainscan', kind: 'perk', name: 'Brain Scanner', price: 600, desc: 'Unlocks the brain scan in the screening room, forever.' },
  { id: 'camrewind', kind: 'perk', name: 'Camera Rewind', price: 250, desc: 'Replay the last 10 seconds on any security camera, forever.' },
  { id: 'camthermal', kind: 'perk', name: 'Thermal Cameras', price: 400, desc: 'See body heat on the security cameras, forever.' },
  { id: 'crucifix', kind: 'perk', name: 'Crucifix', price: 200, desc: 'Banishes ghosts within 4 m. A taser passes straight through them. Yours forever.' },
  { id: 'doublepay', kind: 'boost', name: 'Double Pay (30 min)', price: 900, desc: 'Every cash reward is doubled for 30 minutes. The price follows your best shift.', minutes: 30, scales: true },
  { id: 'carryon', kind: 'crate', name: 'Carry-On Crate', price: 350, desc: 'Common to Epic gear.' },
  { id: 'firstclass', kind: 'crate', name: 'First Class Crate', price: 1200, desc: 'Uncommon to Legendary gear.' },
  { id: 'charter', kind: 'crate', name: 'Charter Crate', price: 6000, desc: 'Rare to Legendary gear only.' },
]

// Upgrades (Shop window): bought level by level, cash only. `prices[i]` buys level i + 1.
// What a level does is read where it applies (state.js: fearMul, payBonus, taserCooldown, sodaStock).
export const UPGRADES = [
  { id: 'nerves', name: 'Steady Nerves', icon: 'goggles', step: 0.08, desc: 'Fear builds 8% slower per level.', prices: [400, 900, 2000, 4400, 9700, 21000, 47000, 100000] },
  { id: 'overtime', name: 'Overtime Contract', icon: 'radio', step: 0.05, desc: '+5% cash from every shift payout per level.', prices: [600, 1500, 3800, 9500, 24000, 60000] },
  { id: 'capacitor', name: 'Taser Capacitor', icon: 'blaster', step: 0.5, desc: 'Taser recharges 0.5 s faster per level.', prices: [500, 2000, 8000, 30000] },
  { id: 'cooler', name: 'Cooler Stock', icon: 'whistle', step: 1, desc: '+1 soda in the staff cooler every shift.', prices: [300, 1200, 5000, 20000] },
]

export const ECONOMY = {
  startCash: 0,
  // Both curves take the shift number. Pay and fines grow 6% a shift, fear pressure 4% a shift:
  // upgrades (UPGRADES) are what lets a player keep up with the second one.
  payCurve: (n) => Math.pow(1.06, Math.max(0, n - 1)),
  fearCurve: (n) => Math.pow(1.04, Math.max(0, n - 1)),
  sideScale: (best) => 1 + 0.1 * best, // playtime gifts and daily quests, by best shift
  vaultPay: (best) => 100 + 25 * best, // cash per Payroll Vault collect
  vaultCooldown: 600, // s between collects
  luckyBadgeBonus: 0.5,
  adBoostMinutes: 10, // Double Pay from one rewarded ad (the server decides it when online; Airport-security-backend AD_REWARDS)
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
  // shift: true = earned on shifts; one of these is always among the day's three.
  { id: 'shifts', text: 'Finish 2 shifts', target: 2, cash: 400, shift: true },
  { id: 'catch', text: 'Catch 5 anomalies', target: 5, cash: 350, shift: true },
  { id: 'clean', text: 'Finish a shift with no mistakes', target: 1, cash: 500, shift: true },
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
  passengers: (n) => (n <= 8 ? 1 + n : Math.min(14, 9 + Math.floor((n - 8) / 4))),
  anomalyChance: (n) => Math.min(0.5, 0.22 + n * 0.04),
  pay: { checkIn: 14, catch: 30, lockdown: 18, wrongTase: -20, missed: -15, detain: 30, perfectRead: 15, innocentDetained: -20, coworkerRight: 45, coworkerWrong: -40, slackWrong: -15, intruder: 25, lockdownClear: 30, banish: 20, crierLeft: 10, medic: 20, hero: 100, landing: 60, killerFound: 30, killerCaught: 60, killerLetter: 500, killerSpared: 200, doorLeft: 25, fireOut: 15, fireLost: -25, completeBonus: (n) => 40 + n * 15 },
  stress: { perSecond: 0.09, scare: 14, flicker: 4, wrongTase: 18, missedAnomaly: 35, soda: -28, caught: -6, crash: 100, eyeContact: 0.6, watcher: 4, testRun: 1.5, testFail: 3, innocentDetained: 8, perfectRead: -10, suspectWait: 2, coworkerWrong: 8, coworkerLost: 10, lockdownStart: 12, lockdownClear: -15, intruderTouch: 25, ghostTouch: 25, crier: 10, taken: 25, banish: -6, crierLeft: -4, spiritMiss: 5, medic: -5, flyover: 8, fire: 0.09, landingClear: -10, killerCall: 6, killerMiss: 8, killerHere: 3, thunder: 1.5, doorKnock: 1, doorLeft: -6 },
  // Fear (the stress meter is the only life bar, see src/shift/fear.js). Stages start at
  // these percentages: 1 uneasy, 2 shaken (false tells, the watcher), 3 panic. `leave` is
  // the hysteresis below a threshold before a stage drops again.
  fear: {
    stages: [25, 50, 75],
    names: ['CALM', 'UNEASY', 'SHAKEN', 'PANIC'],
    leave: 4,
    falseTell: 0.15, // chance an innocent shows a tell that is not there, from stage 2
    eyeContactAfter: 2, // s of holding an anomaly's gaze before it starts to cost
    blackouts: 1, // crash outs you wake up from per shift; the next one ends the shift
    wake: 40, // fear you wake up with
    watcher: { every: [16, 30], look: 0.55, near: 3.6 }, // the hallucination: s between sightings, s of looking before it breaks, m
  },
  taser: { range: 14, cooldown: 5, minCooldown: 1.5 },
  sodaPerShift: 2, // cans in the staff cooler each shift (+ the Cooler Stock upgrade)
  lockZ: -6.2, // the lockdown panel on the right wall (room-local z)
  // Terminal lockdown (src/shift/lockdown.js): intruders loose in the building.
  lockdown: {
    from: 6, // first shift a lockdown can happen by chance
    chance: (n) => Math.min(0.6, 0.05 * n), // rolled once, when 70% of the passengers are done
    letThrough: 3, // this many anomalies let through in one shift forces one
    alarm: 5, // s of sirens before anything moves
    survive: 55, // s to hold out (+2 per shift number)
    maxHunters: 6,
    hunterSpeed: 1.12, // x a passenger's walk
    doorHold: (n) => Math.max(6, 15 - 0.3 * n), // s a shut door holds an intruder, by shift
    doorJam: 22, // s a forced door stays jammed open
    paLure: 10, // s intruders follow a PA chime
    paCooldown: 18,
    searchTime: 6, // s one searches a room you are hiding in before it moves on
    hideCalm: 0.25, // fear off per second while hidden
    touch: 1.05, // m: this close and it has you
    blackoutFrom: 8, // first shift the power-failure variant can happen
  },
  // Endless mode (src/shift/endless.js): a run of shifts back to back, each with modifiers.
  endless: {
    start: 21, // a run always begins at this shift number (the zone unlocks via LOBBY.zones)
    passengerCap: 14, // passengers per shift: min(cap, SHIFT.passengers(n))
    carry: 0.5, // share of your fear that comes with you into the next shift
    payStep: 0.05, // every positive payment is x (1 + payStep * (n - 20)), on top of ECONOMY.payCurve
    modEvery: 5, // one modifier, plus one more for every this many shifts into the run
    maxMods: 3,
    blackout: { k: 0.07, kPerk: 0.45 }, // how much light is left (with the Night Vision perk)
    storm: { queue: 1.35, strike: [7, 15], close: 0.35 }, // more passengers; s between lightning; share of strikes that are close
    inspector: { pay: 2, fine: 3 }, // pay x2, penalties x3
    doubled: { chance: 0.35 }, // a second copy of someone you already checked in
    backwards: { from: 22, chance: 0.3, speed: -9 }, // the clock runs backwards while it stands at your window
    door: { from: 22, chance: 0.3, at: [35, 80], stay: 40, knock: [3, 5.5] }, // a door that was not there
  },
  // The man who remembers (src/shift/killer.js): one human, the same one, in a new disguise.
  killer: {
    from: 3, // first shift he can stand in your line
    gap: [3, 5], // shifts between visits
    at: 0.5, // where in the line he stands (share of the queue ahead of him)
    posterFrom: 2, // visits before the wanted notice goes up on the cork board
    replyWait: 11, // s he waits for an answer before taking silence as one
    noteAbove: 2, // affinity from which he leaves you a true warning between visits...
    noteChance: 0.7,
    callBelow: -2, // ...and affinity at which he phones the booth instead
    callChance: 0.75,
    callAt: 0.35, // share of the passengers handled before the phone rings
    ringFor: 16, // s it rings before he gives up
    callLen: 45, // s he stays on a camera after you pick up
    findTime: 1.4, // s his feed has to be on screen to count as found
    holdAfter: 3, // the Nth time he is detained, it sticks
    spareAffinity: 4, // this well liked (and never hurt) after `spareAfter` visits: he says goodbye
    spareAfter: 5,
  },
  // The burning emergency landing (src/shift/landing.js): a Major Incident.
  landing: {
    every: 10, // every Nth shift has one
    from: 12, // from this shift there is also a chance on any other shift
    chance: 0.1,
    at: 0.3, // it starts once this share of the passengers has been handled
    approach: 20, // s from the first call to the survivors reaching the doors
    crashAt: 15, // s into the approach the aircraft goes over the roof
    survivors: [6, 8],
    anomalies: (n) => (n >= 20 ? 3 : 2),
    rows: 24, // the aircraft's last seat row (seats A-F)
    medicStay: 13, // s a survivor sits with the medic before the ambulance takes them
    fires: [26, 58], // s into the flood each fire breaks out in the hall
    grow: 40, // s for a fire to reach full size
    burnout: 80, // s before the sprinklers deal with one you left (and you are docked)
    spray: { range: 5, cone: 0.42, burst: 1.1, knock: 0.42 }, // extinguisher: m, rad, s per press, heat off per burst
  },
  // Hauntings (src/shift/ghosts.js): things the taser does nothing to.
  ghosts: {
    from: 4, // first shift anything haunts the building
    perShift: (n) => Math.min(5, 0.5 + 0.1 * n), // expected hauntings in a shift (the fraction is a chance of one more)
    first: [18, 34], // s into the shift before the first one
    gap: [26, 48], // s of quiet between two
    chillRange: 9, // m: frost creeps in at the edge of the screen from here
    crucifix: { perk: 'crucifix', radius: 4, cooldown: 20, missCooldown: 8 },
    flier: { speed: 0.8, speedPerShift: 0.02, touch: 0.9, life: 70 },
    dark: { step: 8, hold: 3, strike: 3.2 }, // s per room going dark; s on the breaker; s it stands behind you
    crier: { life: 55, near: 3, look: 1.5, follow: 0.65, followFor: 22, touch: 0.9 },
    tape: { step: 13, watch: 5 }, // s unwatched before it moves a camera closer; s on screen to burn it off the tape
  },
  // The night crew (src/shift/coworkers.js): Mo, Dez and Priya.
  coworkers: {
    from: 2, // first shift they are on
    calmRadius: 4.5, // m: standing this close to Mo...
    calm: 0.3, // ...takes this much fear off per second
    dezTalk: 0.1, // fear per second while Dez is talking at you
    priyaRight: 0.6, // how often her radio call is right
    radioEvery: [42, 70], // s between her calls
    perkTrust: 3, // trust at which each of them does something extra for you
    replaceFrom: 5, // first shift one of them may come back from a break replaced
    replaceChance: 0.22,
    breakLen: [24, 38], // s away on a break
    strikeAfter: 85, // s a copy waits before it comes for you
    awayShifts: 3, // shifts someone who walked out stays away
  },
  // The camera desk (src/shift/cameras.js): thermal and rewind are bought once.
  cameras: {
    thermal: { perk: 'camthermal' },
    rewind: { perk: 'camrewind', seconds: 10, step: 0.2, speed: 2.5 }, // s kept, s between samples, playback speed
    staticRange: 5, // m: an anomaly this close to a lens makes the picture crackle
  },
  // Screening room (src/shift/screening.js): flag a passenger at the desk intercom, they
  // are sent to the room east of the hall, you run tests on them and decide. Room-local
  // metres; both doors are in the room's west wall (x = room.minX).
  screening: {
    from: 2, // first shift the intercom works on (shift 1 is the tutorial)
    room: { minX: 9.3, maxX: 15.1, minZ: -10.5, maxZ: -3.3, height: 3.2 },
    staffDoorZ: -4.6, // from the counter room
    suspectDoorZ: -8.1, // from the passenger hall
    doorHW: 0.5, // the suspects' door (passengers only)
    staffDoorHW: 0.85, // the officer's door: the player capsule is 1.5 m wide, so it must clear it
    doorH: 2.15,
    table: { x: 12.3, z: -6.9 },
    chair: { x: 12.3, z: -7.86 },
    tests: {
      eye: { time: 8, hold: 0.9 }, // s allowed, s of light each eye needs
      print: { time: 10, hold: 0.7, tol: 0.07, perk: 'printscan' }, // tol: alignment tolerance (fraction of the pad)
      lie: { time: 34, rounds: 3, need: 2, perk: 'polygraph' }, // questions asked, responses you must capture
      brain: { time: 16, slices: 4, need: 3, perk: 'brainscan' }, // slices scanned, clean slices needed
    },
    maxTests: 3, // tests you may run on one suspect (a retry of an UNCLEAR one does not count)
    failChance: 0.65, // chance an anomaly fails each test (it always fails at least one)
    wrongReading: 0.2, // at panic a machine reading may come back wrong (marked "?")
    retry: 1, // re-runs allowed for an UNCLEAR result
    patience: 110, // s a suspect sits before something happens
  },
  // X-ray hall (behind the staff door): what a normal passenger's bag / body scan
  // hides, by shift number, and what each call pays (cash only).
  security: {
    contraband: (n) => (n <= 1 ? 0 : Math.min(0.3, 0.1 + n * 0.04)),
    concealed: (n) => (n <= 2 ? 0 : Math.min(0.15, 0.04 + n * 0.02)),
    pay: { clear: 8, contraband: 16, mistake: -12 },
  },
  // The gate guard at the waiting-area door checks every passenger's paperwork. A skipped
  // desk step (ID never scanned, no photo taken, no boarding pass handed over) costs cash.
  guard: { fine: { id: 25, photo: 20, pass: 35 }, stress: 5 },
  sodaPrice: 0, // the staff cooler is free (one can at a time)
  ranks: [
    { at: 0, name: 'Trainee' },
    { at: 3, name: 'Officer' },
    { at: 6, name: 'Senior Officer' },
    { at: 10, name: 'Chief of Security' },
    { at: 15, name: 'Inspector' },
    { at: 20, name: 'Terminal Commander' },
    { at: 30, name: 'Director' },
    { at: 40, name: 'Night Legend' },
    { at: 50, name: 'Greywater Veteran' },
  ],
  startHour: 23, // the wall clock starts at 23:00 and runs 1 game minute per 2 s
}
