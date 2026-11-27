// Player progress and the lobby economy, saved to localStorage (best effort:
// storage can be blocked, the game then just forgets on reload). Cash is the
// only currency; everything is bought with it. Other modules listen with on().
import { CLASSES, CRATES, DUPLICATE_REFUND, ECONOMY, GEAR, PLAYTIME_REWARDS, QUEST_POOL, SAVE_KEY, SHOP } from '../config.js'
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
  perks: [],
  boostUntil: 0, // ms epoch, Double Pay
  vaultAt: 0, // ms epoch of the last collect
  bestShift: 0,
  bestHard: 0,
  quests: { day: '', list: [] }, // [{ id, progress, done }]
  statuesSeen: [],
  totalEarned: 0,
})

export const state = fresh()
export const session = { seconds: 0, claimed: new Set() }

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
  }, 250)
}

export const boostActive = () => Date.now() < state.boostUntil
export const classById = (id) => CLASSES.find((c) => c.id === id)
export const gearById = (id) => GEAR.find((g) => g.id === id)
export const crateById = (id) => CRATES.find((c) => c.id === id)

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
    if (!spend(item.price)) return { result: 'poor' }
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
export function collectVault() {
  if (vaultReadyIn() > 0) return 0
  state.vaultAt = Date.now()
  const bonus = state.perks.includes('luckybadge') ? 1 + ECONOMY.luckyBadgeBonus : 1
  const got = addCash(ECONOMY.vaultPay * bonus)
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
  const pool = [...QUEST_POOL]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  state.quests = { day: key, list: pool.slice(0, 3).map((q) => ({ id: q.id, progress: 0, done: false })) }
  state.statuesSeen = []
  save()
  emit('quests')
}
rollQuests()

export function questList() {
  rollQuests()
  return state.quests.list.map((q) => {
    const def = QUEST_POOL.find((d) => d.id === q.id)
    const p = Math.min(q.progress, def.target)
    const unit = def.unit === 'm' ? ' m' : def.unit === 's' ? '' : ''
    const status = q.done ? 'Complete!' : def.unit === 's' ? `${Math.floor(p / 60)}/${Math.round(def.target / 60)} min` : `${Math.floor(p)}/${def.target}${unit}`
    return { ...def, progress: p / def.target, status, done: q.done }
  })
}

// Adds progress to today's quest with this id (if it was picked today).
export function questProgress(id, amount) {
  rollQuests()
  const q = state.quests.list.find((x) => x.id === id)
  if (!q || q.done) return
  const def = QUEST_POOL.find((d) => d.id === id)
  const before = Math.floor(q.progress)
  q.progress = Math.min(def.target, q.progress + amount)
  if (q.progress >= def.target) {
    q.done = true
    const got = addCash(def.cash)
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
export function playtimeRewards() {
  return PLAYTIME_REWARDS.map((r, i) => ({ ...r, i, ready: session.seconds >= r.at, claimed: session.claimed.has(i) }))
}
export function claimPlaytime(i) {
  const r = PLAYTIME_REWARDS[i]
  if (!r || session.claimed.has(i) || session.seconds < r.at) return null
  session.claimed.add(i)
  let out = { kind: 'cash', amount: 0 }
  if (r.cash) out = { kind: 'cash', amount: addCash(r.cash) }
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

export function recordShift(n, hard) {
  if (hard) state.bestHard = Math.max(state.bestHard, n)
  else state.bestShift = Math.max(state.bestShift, n)
  save()
  emit('shift')
}
