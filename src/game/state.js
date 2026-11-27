// Player progress and the lobby economy, saved to localStorage (best effort:
// storage can be blocked, the game then just forgets on reload). Cash is the
// only currency; everything is bought with it. Other modules listen with on().
import { CLASSES, CRATES, DUPLICATE_REFUND, ECONOMY, GEAR, GEAR_BONUS, PLAYTIME_REWARDS, QUEST_POOL, SAVE_KEY, SHIFT, SHOP, UPGRADES } from '../config.js'
import { mulberry32 } from '../textures.js'

const listeners = new Map()
export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, [])
  listeners.get(event).push(fn)
}
function emit(event, data) {
  for (const fn of listeners.get(event) ?? []) {
    try {
      fn(data)
    } catch (err) {
      console.error(err)
    }
  }
}

const fresh = () => ({
  cash: ECONOMY.startCash,
  owned: ['rookie'],
  equipped: 'rookie',
  gear: {}, // id -> count
  gearOn: null, // the one equipped gear id (its stat bonus applies on shifts)
  upgrades: {}, // upgrade id -> level (UPGRADES in config.js)
  gifts: { day: '', list: [] }, // playtime gifts claimed today (indices into PLAYTIME_REWARDS)
  perks: [],
  boostUntil: 0, // ms epoch, Double Pay
  vaultAt: 0, // ms epoch of the last collect
  bestShift: 0,
  bestEndless: 0, // furthest shift finished in an Endless run (local save)
  bestAccuracy: 0, // best share of right calls in an Endless shift, 0..100
  bestHard: 0,
  quests: { day: '', list: [] }, // [{ id, progress, done }]
  statuesSeen: [],
  tutorialDone: false, // finished or skipped the first-shift tutorial (shift/tutorial.js); saved on the server too
  totalEarned: 0,
  crashOuts: 0, // times the fear meter filled on a shift
  trust: { mo: 0, dez: 0, priya: 0 }, // -3..+3: what each coworker thinks of you (shift/coworkers.js)
  away: {}, // coworker id -> shifts until they come back after walking out
  badges: [],
  // The man who remembers (shift/killer.js): visits so far, how each one went, when he is back.
  killer: { met: 0, log: [], affinity: 0, escaped: 0, next: 0, ended: null, letterAt: 0, letterRead: false },
})

export const state = fresh()
export const session = { seconds: 0 }

try {
  const raw = localStorage.getItem(SAVE_KEY)
  if (raw) Object.assign(state, fresh(), JSON.parse(raw))
} catch {
  // Blocked or corrupt storage: start fresh.
}

let saveTimer = 0
function save() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state))
    } catch {
      // Ignore.
    }
    emit('save') // net.js pushes the save to the game server (signed-in players)
  }, 250)
}

// --- Server sync (net.js) ---
// The fields the server stores (Airport-security-backend/src/sanitize.ts); `statuesSeen` rides along.
const SAVED_KEYS = ['cash', 'owned', 'equipped', 'gear', 'gearOn', 'upgrades', 'gifts', 'perks', 'boostUntil', 'vaultAt', 'bestShift', 'bestHard', 'shifts', 'quests', 'statuesSeen', 'totalEarned', 'tutorialDone']
// Tells every listener the whole save changed (the cash counter follows state.cash on its own).
function announceAll() {
  for (const e of ['owned', 'equip', 'perks', 'upgrades', 'gear', 'boost', 'shift', 'quests', 'rewards']) emit(e, e === 'equip' ? state.equipped : undefined)
}
export function snapshot() {
  const out = {}
  for (const k of SAVED_KEYS) out[k] = state[k]
  return out
}
// Replaces the progress with the server's save (what the server has wins over this browser's copy).
// Counters that only go up keep the larger value so a stale server doc can't undo local progress
// that was never pushed.
export function hydrate(doc) {
  const keep = { bestShift: state.bestShift, bestHard: state.bestHard, shifts: state.shifts, totalEarned: state.totalEarned }
  const tutorial = state.tutorialDone // only ever becomes true: a server doc without it must not bring the tutorial back
  Object.assign(state, fresh())
  for (const k of SAVED_KEYS) if (doc[k] !== undefined) state[k] = doc[k]
  for (const k of Object.keys(keep)) state[k] = Math.max(state[k] ?? 0, keep[k] ?? 0)
  state.tutorialDone = state.tutorialDone === true || tutorial === true
  if (!state.owned.includes('rookie')) state.owned.unshift('rookie')
  rollQuests()
  save()
  emit('hydrate')
  announceAll()
}
// A different account signed in: nothing of the previous one may carry over.
export function resetProgress() {
  Object.assign(state, fresh())
  rollQuests()
  save()
  emit('hydrate')
  announceAll()
}
// Double Pay until `ms` (epoch), as decided by the server after a verified rewarded ad.
export function setBoostUntil(ms) {
  state.boostUntil = Math.max(state.boostUntil, ms)
  save()
  emit('boost', state.boostUntil)
}

// The first-shift tutorial was finished or skipped: never shown again (and pushed to the server).
export function setTutorialDone() {
  if (state.tutorialDone) return
  state.tutorialDone = true
  save()
}
// A brand-new player: no shift finished yet and the tutorial not done or skipped.
export const needsTutorial = () => !state.tutorialDone && !(state.bestShift > 0) && !(state.shifts > 0)

export const boostActive = () => Date.now() < state.boostUntil
export const classById = (id) => CLASSES.find((c) => c.id === id)
export const gearById = (id) => GEAR.find((g) => g.id === id)
export const crateById = (id) => CRATES.find((c) => c.id === id)

// --- Scaling: what the shift number and the player's purchases do to the numbers ---
export const payScale = (n) => ECONOMY.payCurve(n)
export const sideScale = () => ECONOMY.sideScale(state.bestShift ?? 0)
const round10 = (v) => Math.max(10, Math.round(v / 10) * 10)
export const upgradeDef = (id) => UPGRADES.find((u) => u.id === id)
export const upgradeLevel = (id) => Math.min(upgradeDef(id)?.prices.length ?? 0, Math.max(0, Math.floor(state.upgrades?.[id] ?? 0)))
// Price of the next level, or null at the top level.
export const upgradePrice = (id) => upgradeDef(id)?.prices[upgradeLevel(id)] ?? null
// The equipped gear item (it must still be owned), and its bonus to one stat (0 if it is another stat).
export function equippedGear() {
  const g = state.gearOn && (state.gear[state.gearOn] ?? 0) > 0 ? gearById(state.gearOn) : null
  return g ?? null
}
export const gearBonus = (stat) => {
  const g = equippedGear()
  return g && g.stat === stat ? GEAR_BONUS[g.rarity] : 0
}
// x fear per second on a shift: Steady Nerves levels compound, the gear bonus on top.
export const fearMul = () => Math.pow(1 - upgradeDef('nerves').step, upgradeLevel('nerves')) * (1 - gearBonus('nerve'))
// x every positive shift payout.
export const payBonus = () => (1 + upgradeDef('overtime').step * upgradeLevel('overtime')) * (1 + gearBonus('pay'))
export const taserCooldown = () => Math.max(SHIFT.taser.minCooldown, (SHIFT.taser.cooldown - upgradeDef('capacitor').step * upgradeLevel('capacitor')) * (1 - gearBonus('taser')))
export const sodaStock = () => SHIFT.sodaPerShift + upgradeDef('cooler').step * upgradeLevel('cooler')
// The current price of a shop item (Double Pay follows the best shift, or it would be free money late on).
export function shopPrice(item) {
  return item.scales ? round10(item.price * payScale(state.bestShift ?? 0)) : item.price
}

// Buys the next level. Returns { result: 'ok' | 'poor' | 'max' | 'missing', level }.
export function buyUpgrade(id) {
  const def = upgradeDef(id)
  if (!def) return { result: 'missing' }
  const price = upgradePrice(id)
  if (price == null) return { result: 'max', level: upgradeLevel(id) }
  if (!spend(price)) return { result: 'poor', level: upgradeLevel(id) }
  state.upgrades = { ...(state.upgrades ?? {}), [id]: upgradeLevel(id) + 1 }
  save()
  emit('upgrades', id)
  return { result: 'ok', level: upgradeLevel(id), max: upgradePrice(id) == null }
}
// Equips an owned gear item; equipping the worn one takes it off. Returns the equipped id or null.
export function equipGear(id) {
  if (!(state.gear[id] > 0) || !gearById(id)) return state.gearOn
  state.gearOn = state.gearOn === id ? null : id
  save()
  emit('gear', { id, source: 'equip' })
  return state.gearOn
}

// Adds cash (Double Pay doubles rewards, not refunds). Returns what was added.
export function addCash(n, source = 'reward') {
  const amount = Math.round(source === 'reward' && boostActive() ? n * 2 : n)
  state.cash += amount
  state.totalEarned += amount
  save()
  emit('cash', { amount, source })
  return amount
}
// A shift penalty: takes up to `n` cash (never below zero). Returns what was taken.
export function deductCash(n) {
  const amount = Math.min(Math.max(0, Math.round(n)), state.cash)
  if (!amount) return 0
  state.cash -= amount
  save()
  emit('cash', { amount: -amount, source: 'penalty' })
  return amount
}
function spend(n) {
  if (state.cash < n) return false
  state.cash -= n
  save()
  emit('cash', { amount: -n, source: 'spend' })
  return true
}

export function buyClass(id) {
  const c = classById(id)
  if (!c) return 'missing'
  if (state.owned.includes(id)) return 'owned'
  if (!spend(c.price)) return 'poor'
  state.owned.push(id)
  if (c.pass) grantGear('taser', 'pass') // the pass includes the Anomaly Scanner and a taser
  if (c.pass) grantGear('anomaly', 'pass')
  save()
  emit('owned', id)
  equipClass(id)
  return 'ok'
}

export function equipClass(id) {
  if (!state.owned.includes(id) || state.equipped === id) return false
  state.equipped = id
  save()
  emit('equip', id)
  return true
}

export function buyShopItem(id) {
  const item = SHOP.find((s) => s.id === id)
  if (!item) return { result: 'missing' }
  if (item.kind === 'class') return { result: buyClass(id) }
  if (item.kind === 'crate') return openCrate(id)
  if (item.kind === 'perk') {
    if (state.perks.includes(id)) return { result: 'owned' }
    if (!spend(item.price)) return { result: 'poor' }
    state.perks.push(id)
    save()
    emit('perks', id)
    return { result: 'ok' }
  }
  if (item.kind === 'boost') {
    if (!spend(shopPrice(item))) return { result: 'poor' }
    state.boostUntil = Math.max(Date.now(), state.boostUntil) + item.minutes * 60000
    save()
    emit('boost', state.boostUntil)
    return { result: 'ok' }
  }
  return { result: 'missing' }
}

function grantGear(id, source) {
  const g = gearById(id)
  const had = state.gear[id] ?? 0
  state.gear[id] = had + 1
  if (!equippedGear()) state.gearOn = id // the first item goes straight on
  save()
  emit('gear', { id, source })
  return { gear: g, duplicate: had > 0 }
}

// Rolls a crate. `free` skips the price (rewards). Duplicates pay out cash.
export function openCrate(id, { free = false } = {}) {
  const crate = crateById(id)
  if (!crate) return { result: 'missing' }
  if (!free && !spend(crate.price)) return { result: 'poor' }
  const total = crate.odds.reduce((a, b) => a + b, 0)
  let roll = Math.random() * total
  let rarity = 0
  for (let r = 0; r < crate.odds.length; r++) {
    if (roll < crate.odds[r]) {
      rarity = r
      break
    }
    roll -= crate.odds[r]
  }
  const pool = GEAR.filter((g) => g.rarity === rarity)
  const pick = pool[Math.floor(Math.random() * pool.length)]
  const { duplicate } = grantGear(pick.id, 'crate')
  const refund = duplicate ? addCash(DUPLICATE_REFUND[rarity], 'refund') : 0
  questProgress('crate', 1)
  return { result: 'ok', gear: pick, rarity, duplicate, refund, crate }
}

// --- Payroll vault ---
export const vaultReadyIn = () => Math.max(0, state.vaultAt + ECONOMY.vaultCooldown * 1000 - Date.now()) / 1000
// What one collect pays right now: it grows with the best shift.
export const vaultPay = () => Math.round(ECONOMY.vaultPay(state.bestShift ?? 0) * (state.perks.includes('luckybadge') ? 1 + ECONOMY.luckyBadgeBonus : 1))
export function collectVault() {
  if (vaultReadyIn() > 0) return 0
  state.vaultAt = Date.now()
  const got = addCash(vaultPay())
  questProgress('vault', 1)
  emit('vault', got)
  return got
}

// --- Daily quests ---
const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
export function secondsToMidnight() {
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return Math.max(0, Math.floor((next - now) / 1000))
}
function rollQuests() {
  const key = dayKey()
  if (state.quests.day === key) return
  let seed = 0
  for (const ch of key) seed = (seed * 31 + ch.charCodeAt(0)) | 0
  const rand = mulberry32(seed)
  const shuffled = (list) => {
    const pool = [...list]
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    return pool
  }
  // Two lobby quests and one that is earned on a shift.
  const picked = [...shuffled(QUEST_POOL.filter((q) => !q.shift)).slice(0, 2), ...shuffled(QUEST_POOL.filter((q) => q.shift)).slice(0, 1)]
  state.quests = { day: key, list: picked.map((q) => ({ id: q.id, progress: 0, done: false })) }
  state.statuesSeen = []
  save()
  emit('quests')
}
rollQuests()

const questCash = (def) => round10(def.cash * sideScale())
export function questList() {
  rollQuests()
  return state.quests.list.filter((q) => QUEST_POOL.some((d) => d.id === q.id)).map((q) => {
    const def = QUEST_POOL.find((d) => d.id === q.id)
    const p = Math.min(q.progress, def.target)
    const unit = def.unit === 'm' ? ' m' : def.unit === 's' ? '' : ''
    const status = q.done ? 'Complete!' : def.unit === 's' ? `${Math.floor(p / 60)}/${Math.round(def.target / 60)} min` : `${Math.floor(p)}/${def.target}${unit}`
    return { ...def, cash: questCash(def), progress: p / def.target, status, done: q.done }
  })
}

// Adds progress to today's quest with this id (if it was picked today).
export function questProgress(id, amount) {
  rollQuests()
  const q = state.quests.list.find((x) => x.id === id)
  if (!q || q.done) return
  const def = QUEST_POOL.find((d) => d.id === id)
  if (!def) return
  const before = Math.floor(q.progress)
  q.progress = Math.min(def.target, q.progress + amount)
  if (q.progress >= def.target) {
    q.done = true
    const got = addCash(questCash(def))
    emit('questComplete', { def, got })
  }
  if (Math.floor(q.progress) !== before || q.done) {
    save()
    emit('quests')
  }
}

export function inspectStatue(id) {
  if (state.statuesSeen.includes(id)) return
  state.statuesSeen.push(id)
  save()
  questProgress('statues', 1)
}

// --- Playtime gifts (per session) ---
// Claims are saved per local day, so reloading the page does not hand the gifts out again.
function giftsToday() {
  const key = dayKey()
  if (state.gifts?.day !== key || !Array.isArray(state.gifts.list)) state.gifts = { day: key, list: [] }
  return state.gifts.list
}
export const giftClaimed = (i) => giftsToday().includes(i)
const giftCash = (r) => round10(r.cash * sideScale())
export function playtimeRewards() {
  return PLAYTIME_REWARDS.map((r, i) => ({ ...r, cash: r.cash ? giftCash(r) : 0, i, ready: session.seconds >= r.at, claimed: giftClaimed(i) }))
}
export function claimPlaytime(i) {
  const r = PLAYTIME_REWARDS[i]
  if (!r || giftClaimed(i) || session.seconds < r.at) return null
  state.gifts = { day: dayKey(), list: [...giftsToday(), i] }
  save()
  let out = { kind: 'cash', amount: 0 }
  if (r.cash) out = { kind: 'cash', amount: addCash(giftCash(r)) }
  else if (r.crate) out = { kind: 'crate', ...openCrate(r.crate, { free: true }) }
  else if (r.gear) out = { kind: 'gear', ...grantGear(r.gear, 'gift') }
  emit('rewards')
  return out
}
export const readyGifts = () => playtimeRewards().filter((r) => r.ready && !r.claimed).length

export function tickSession(dt) {
  const before = Math.floor(session.seconds)
  session.seconds += dt
  if (Math.floor(session.seconds) !== before) {
    questProgress('playtime', 1)
    if (PLAYTIME_REWARDS.some((r) => r.at === Math.floor(session.seconds))) emit('rewards')
  }
}

// --- Coworkers (local save only: the server does not store these) ---
export function setTrust(id, v) {
  state.trust = { ...(state.trust ?? {}), [id]: Math.max(-3, Math.min(3, v)) }
  save()
}
export function setAway(id, shifts) {
  state.away = { ...(state.away ?? {}), [id]: shifts }
  save()
}
// Returns true the first time a badge is earned.
export function addBadge(id) {
  state.badges ??= []
  if (state.badges.includes(id)) return false
  state.badges.push(id)
  save()
  return true
}
// --- Endless runs (local save only) ---
// Returns { furthest, accuracy }: which of the two records this shift just beat.
export function recordEndless(n, accuracy) {
  const out = { furthest: n > (state.bestEndless ?? 0), accuracy: accuracy > (state.bestAccuracy ?? 0) }
  state.bestEndless = Math.max(state.bestEndless ?? 0, n)
  state.bestAccuracy = Math.max(state.bestAccuracy ?? 0, accuracy)
  state.shifts = (state.shifts ?? 0) + 1
  questProgress('shifts', 1)
  save()
  return out
}
// --- The killer who remembers (local save only) ---
const KILLER_WEIGHT = { kind: 1, calm: 0, rude: -1, hurt: -2, caught: -1, ignored: -2 }
const KILLER_DEFAULTS = { met: 0, log: [], affinity: 0, escaped: 0, next: 0, ended: null, letterAt: 0, letterRead: false }
// Always the same object (older saves are topped up in place), so callers can hold on to it.
export function killerState() {
  const k = (state.killer ??= {})
  for (const key in KILLER_DEFAULTS) if (!(key in k)) k[key] = Array.isArray(KILLER_DEFAULTS[key]) ? [] : KILLER_DEFAULTS[key]
  return k
}
// One visit is over: entry = kind | calm | rude | hurt | caught | ignored; he is back `gap` shifts later.
export function killerVisit(entry, shiftN, gap) {
  const k = killerState()
  k.met++
  k.log = [...k.log, entry].slice(-24)
  k.affinity = Math.max(-5, Math.min(5, k.log.reduce((a, e) => a + (KILLER_WEIGHT[e] ?? 0), 0)))
  if (entry === 'caught') k.escaped++
  k.next = shiftN + gap
  save()
  return k
}
export function setKiller(patch) {
  Object.assign(killerState(), patch)
  save()
}
// End of a finished shift: grudges fade by one, whoever walked out is a shift closer to coming
// back (at -1), and a shift with no mistakes wins over whoever likes you least.
export function tickCoworkers(clean) {
  const trust = { mo: 0, dez: 0, priya: 0, ...(state.trust ?? {}) }
  const away = { ...(state.away ?? {}) }
  for (const id of Object.keys(trust)) {
    if (away[id] > 0) {
      away[id]--
      if (away[id] <= 0) {
        delete away[id]
        trust[id] = -1
      }
      continue
    }
    if (trust[id] < 0) trust[id]++
  }
  if (clean) {
    const here = Object.keys(trust).filter((id) => !(away[id] > 0))
    here.sort((a, b) => trust[a] - trust[b])
    if (here.length && trust[here[0]] < 3) trust[here[0]]++
  }
  state.trust = trust
  state.away = away
  save()
}

export function recordCrashOut() {
  state.crashOuts = (state.crashOuts ?? 0) + 1
  save()
}

export function recordShift(n, hard) {
  state.shifts = (state.shifts ?? 0) + 1
  questProgress('shifts', 1)
  if (hard) state.bestHard = Math.max(state.bestHard, n)
  else state.bestShift = Math.max(state.bestShift, n)
  save()
  emit('shift')
}
