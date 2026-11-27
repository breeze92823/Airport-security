// The case table: every kind of passenger that is not simply "a passenger". One entry
// per class says what it is, which shifts it appears on, which tells it shows at the
// desk, what each test reads on it and what the reveal card says once you have dealt
// with it. passengers.js rolls a class into a passenger; the desk, the screening room and
// the X-ray hall all read their behaviour from here, so a new case is one more entry.
//
// kind:
//   'anomaly'  - not a person. Tase it, detain it, or it comes back for you.
//   'human'    - a person breaking the rules (the smuggler). Detain; a taser is overkill.
//   'innocent' - a person who only looks wrong. Punishing them is your mistake.
// tests: what each test reads. A string is one outcome, an array is picked from; anything
//   other than 'normal' is an ABNORMAL reading. eye / print / lie / brain are live
//   (screentests.js). cam / heat are what the security cameras show (cameras.js):
//   cam 'noReflection' = no reflection in the entrance glass; heat = warm | hot | cold
//   (nothing inside) | package (a cold block under the shirt) on the thermal view. `body` is what the
//   X-ray hall's body scanner shows: clean | anomaly | hollow | prosthetic.
import { SHIFT } from '../config.js'

export const CLASSES = {
  // --- Anomalies ---
  mimic: {
    kind: 'anomaly',
    name: 'The Mimic',
    from: 1,
    weight: 5,
    // It wears somebody: the papers and the camera give it away, the body does not.
    tells: { always: [], pool: ['photo', 'photo', 'idlook', 'name'], count: 2 },
    tests: { eye: 'normal', print: ['other', 'mirror', 'same', 'six'], lie: 'normal', brain: ['two', 'curled'], cam: 'noReflection' },
    body: 'clean',
    card: 'It copies a face it has seen. The camera and the fingerprints do not lie for it.',
    fails: 'Fingerprints, brain scan, check-in photo, no reflection on camera',
  },
  hollow: {
    kind: 'anomaly',
    name: 'The Hollow',
    from: 1,
    weight: 4,
    // Clothes with nothing in them: no hands in the cuffs, sleeves that swing loose.
    tells: { always: ['hollow'], pool: ['stare', 'voice'], count: 2 },
    tests: { eye: ['fixed', 'void'], print: 'none', lie: 'flatline', brain: 'none', cam: 'normal', heat: 'cold' },
    body: 'hollow',
    card: 'Clothes that learned to walk. Look at the cuffs: there are no hands in them.',
    fails: 'Eye exam, fingerprints, lie detector, brain scan, body scan, cold on thermal',
  },
  stretched: {
    kind: 'anomaly',
    name: 'The Stretched',
    from: 4,
    weight: 4,
    // Too tall, too thin, and it gets taller when you are not looking at it.
    tells: { always: ['stretched', 'grin'], pool: ['voice', 'dob'], count: 3 },
    tests: { eye: ['slit', 'reverse'], print: 'normal', lie: 'normal', brain: 'normal', cam: 'tooTall' },
    body: 'anomaly',
    card: 'It folds itself down to fit in a queue. Watch it when you look away.',
    fails: 'Eye exam, body scan, full height on camera',
  },
  // Never rolled for passengers: what a coworker may come back from a break as (coworkers.js).
  replaced: {
    kind: 'anomaly',
    name: 'The Replaced',
    enabled: false,
    from: 5,
    weight: 0,
    tells: { always: ['stare'], pool: [], count: 1 },
    tests: { eye: 'fixed', print: 'other', lie: 'normal', brain: ['two', 'curled'], cam: 'noReflection', heat: 'cold' },
    body: 'anomaly',
    card: 'It came back from the break wearing your coworker. It never blinks, and it gets the small things wrong.',
    fails: 'Missing glasses or headphones, no blinking, wrong advice, cold on thermal',
  },
  // Endless-only cases (endless.js builds them; never rolled for the queue).
  doubled: {
    kind: 'anomaly',
    name: 'The Doubled',
    enabled: false,
    from: 21,
    weight: 0,
    tells: { always: [], pool: [], count: 0 },
    tests: { eye: 'fixed', print: 'same', lie: 'normal', brain: 'curled', cam: 'noReflection', heat: 'cold' },
    body: 'anomaly',
    card: 'You had already checked that passenger in. Same face, same papers, same words. The first one was real.',
    fails: 'You have seen it before tonight; fingerprints, no reflection on camera',
  },
  backwards: {
    kind: 'anomaly',
    name: 'The One Before',
    enabled: false,
    from: 21,
    weight: 0,
    tells: { always: [], pool: [], count: 0 },
    tests: { eye: 'normal', print: 'normal', lie: 'normal', brain: 'normal', cam: 'normal', heat: 'warm' },
    body: 'clean',
    card: 'Every test read clean. But while it stood at your window the clock ran backwards.',
    fails: 'Nothing. Watch the clock.',
  },
  // What got off the burning plane (landing.js builds them; never rolled for the queue).
  unburnt: {
    kind: 'anomaly',
    name: 'The Unburnt',
    enabled: false,
    from: 10,
    weight: 0,
    tells: { always: [], pool: [], count: 0 },
    tests: { eye: 'fixed', print: 'none', lie: 'flatline', brain: 'none', cam: 'normal', heat: 'cold' },
    body: 'anomaly',
    card: 'It walked out of the fire without a mark on it. Nobody else on that plane did.',
    fails: 'Clean clothes among the burned, no cough, every test',
  },
  seat0: {
    kind: 'anomaly',
    name: 'Seat Zero',
    enabled: false,
    from: 10,
    weight: 0,
    tells: { always: [], pool: [], count: 0 },
    tests: { eye: 'reverse', print: 'other', lie: 'spikes', brain: 'two', cam: 'normal', heat: 'cold' },
    body: 'anomaly',
    card: 'The seat it gave was never on that aircraft. It did not come off the plane: it came with it.',
    fails: 'A seat that is not on the manifest',
  },
  double: {
    kind: 'anomaly',
    name: 'The Second One',
    enabled: false,
    from: 10,
    weight: 0,
    tells: { always: [], pool: [], count: 0 },
    tests: { eye: 'fixed', print: 'same', lie: 'normal', brain: 'curled', cam: 'noReflection', heat: 'cold' },
    body: 'anomaly',
    card: 'That seat had already walked past you once. The rescue count was right; this one was extra.',
    fails: 'Its seat was already triaged, one more than the rescue count',
  },
  // The spirit needs the crucifix (ghosts.js); the infected waits for the disinfectant.
  spirit: {
    kind: 'anomaly',
    name: 'The Waiting Passenger',
    from: 7,
    weight: 2,
    tells: { always: ['dob'], pool: ['stare'], count: 2 },
    tests: { eye: 'void', print: 'none', lie: 'flatline', brain: 'none', cam: 'normal', heat: 'cold' },
    body: 'hollow',
    counter: 'crucifix',
    card: 'Its flight left decades ago. It casts no shadow and a taser passes straight through: only the crucifix moves it on.',
    fails: 'Every test, the body scan, thermal camera',
  },
  infected: {
    kind: 'anomaly',
    name: 'Patient Zero',
    enabled: false,
    from: 7,
    weight: 2,
    tells: { always: ['grin'], pool: ['voice'], count: 2 },
    tests: { eye: ['reverse'], print: 'normal', lie: 'normal', brain: 'normal', cam: 'normal' },
    body: 'anomaly',
    counter: 'disinfectant',
    card: 'It spreads to whoever stands behind it in the queue.',
    fails: 'Eye exam, body scan',
  },

  // --- A human who is guilty ---
  smuggler: {
    kind: 'human',
    name: 'The Smuggler',
    from: 4,
    chance: (n) => Math.min(0.14, 0.04 + n * 0.012),
    // Somebody else's papers and a bag that should not fly. Sweats like the innocent do.
    tells: { always: ['name'], pool: ['idlook'], count: 1 },
    tests: { eye: 'normal', print: 'other', lie: 'spikes', brain: 'normal', cam: 'normal', heat: 'package' },
    body: 'clean',
    card: 'A real person on false papers. Detain them; the taser was never needed.',
    fails: 'Fingerprints, lie detector, booking name, cold package on thermal',
  },

  // --- Innocent people who only look wrong ---
  nervous: {
    kind: 'innocent',
    name: 'Nervous Flyer',
    from: 2,
    chance: (n) => Math.min(0.14, 0.06 + n * 0.01),
    tests: { eye: 'normal', print: 'normal', lie: 'jittery', brain: 'normal', cam: 'normal', heat: 'hot' },
    body: 'clean',
    card: 'Terrified of flying, not of you. The lie detector jumps on every answer, even their own name.',
    fails: 'Lie detector (stress on every answer, even the control)',
  },
  prosthetic: {
    kind: 'innocent',
    name: 'Prosthetic Limb',
    from: 4,
    chance: () => 0.06,
    tests: { eye: 'normal', print: 'normal', lie: 'normal', brain: 'normal', cam: 'normal' },
    body: 'prosthetic',
    card: 'An artificial arm, and it is on their booking. The body scan is not a crime scene.',
    fails: 'Body scan (missing arm bone)',
  },
  elderly: {
    kind: 'innocent',
    name: 'Worn Prints',
    from: 5,
    chance: () => 0.6, // of the passengers who are old enough
    tests: { eye: 'normal', print: 'none', lie: 'normal', brain: 'normal', cam: 'normal' },
    body: 'clean',
    card: 'Seventy years of work wears fingerprints smooth. One abnormal reading is not proof.',
    fails: 'Fingerprints (no ridges)',
  },
}

const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)]
const live = (c, n) => c.enabled !== false && n >= c.from

// Which anomaly walks in on shift n.
export function pickAnomalyClass(rand, n) {
  const pool = Object.entries(CLASSES).filter(([, c]) => c.kind === 'anomaly' && live(c, n))
  let total = 0
  for (const [, c] of pool) total += c.weight
  let r = rand() * total
  for (const [id, c] of pool) {
    r -= c.weight
    if (r <= 0) return id
  }
  return pool[0][0]
}

// A non-anomaly may still be a special case: a smuggler, or an innocent who looks wrong.
// `elder` = the passenger rolled an old body (worn prints only make sense on them).
export function pickHumanClass(rand, n, { elder = false } = {}) {
  if (n < SHIFT.screening.from) return null
  const C = CLASSES
  if (elder) return live(C.elderly, n) && rand() < C.elderly.chance(n) ? 'elderly' : null
  if (live(C.smuggler, n) && rand() < C.smuggler.chance(n)) return 'smuggler'
  if (live(C.nervous, n) && rand() < C.nervous.chance(n)) return 'nervous'
  if (live(C.prosthetic, n) && rand() < C.prosthetic.chance(n)) return 'prosthetic'
  return null
}

// The tells a class shows at the desk (photo / idlook / name / dob / stare / grin / voice
// are painted by passengers.js; hollow / stretched change the body itself).
export function rollTells(rand, cls) {
  const t = CLASSES[cls]?.tells
  if (!t) return []
  const out = [...t.always]
  let guard = 0
  while (out.length < t.count && t.pool.length && guard++ < 20) {
    const k = pick(rand, t.pool)
    if (!out.includes(k)) out.push(k)
  }
  return out
}

// What every test reads on this passenger. No class = an ordinary person.
export function rollTests(rand, cls) {
  const out = { eye: 'normal', print: 'normal', lie: 'normal', brain: 'normal', cam: 'normal', heat: 'warm', body: 'clean' }
  const c = CLASSES[cls]
  if (!c) return out
  for (const k in c.tests) out[k] = Array.isArray(c.tests[k]) ? pick(rand, c.tests[k]) : c.tests[k]
  out.body = c.body ?? 'clean'
  return out
}

// 'anomaly' | 'human' | null: is detaining / stopping this passenger the right call?
export const guiltOf = (data) => (data?.anomaly ? 'anomaly' : data?.smuggler ? 'human' : null)
export const classOf = (data) => CLASSES[data?.cls] ?? null

// The reveal card shown once a case is settled: { title, text, fails, good }.
export function caseCard(data, good) {
  const c = classOf(data)
  if (!c) return null
  return { title: c.name, text: c.card, fails: c.fails, kind: c.kind, good }
}
