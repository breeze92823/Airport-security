// The game-server link (Colyseus, hosted on Bloxity): the signed-in player's save, the rewarded-ad
// claim and the room presence Boxity needs (friend invites, parties, join toasts).
// Rules from docs.bloxity.io: connect ONLY through the matchmaker (bloxity.resolveServerEndpoint),
// never to a fixed host; the identity is the platform token (the server verifies it, the client
// never sends an id); re-resolve with a backoff when the room or the resolve fails. Offline
// (dev mode, blocked SDK, no server) everything keeps working from the local save.
// Server: ../Airport-security-backend (src/rooms/WorldRoom.ts).
import { Client, Callbacks } from '@colyseus/sdk'
import * as bloxity from './bloxity.js'
import * as S from './game/state.js'
import { ECONOMY } from './config.js'

export const netState = { connected: false, loaded: false, signedIn: false }

const SAVE_DELAY_MS = 2500
const GIVE_UP_MS = 60000 // a cold start can take ~45 s; then stop retrying until the next sign-in
const listeners = new Set()
export const onNetChange = (fn) => (listeners.add(fn), () => listeners.delete(fn))
const notify = () => {
  for (const fn of listeners) {
    try {
      fn(netState)
    } catch (err) {
      console.warn('[net] listener threw', err)
    }
  }
}

let room = null
let userKey = null // account the live connection belongs to ('' = guest)
let generation = 0 // bumps on every (re)connect so a stale attempt can't land
let firstConnect = true
let saveTimer = 0
let retryTimer = 0
let wantSave = false
let pendingAd = null

const identity = () => bloxity.authState.user?._id ?? ''
export const online = () => !!room && netState.connected && netState.loaded

// --- Saving -------------------------------------------------------------------------
function pushSave() {
  clearTimeout(saveTimer)
  saveTimer = 0
  if (!online() || !netState.signedIn) return
  wantSave = false
  try {
    room.send('saveProgress', S.snapshot())
  } catch (err) {
    console.warn('[net] save failed', err)
  }
}
function scheduleSave() {
  if (!online() || !netState.signedIn) {
    wantSave = true // sent as soon as the load answers
    return
  }
  if (!saveTimer) saveTimer = setTimeout(pushSave, SAVE_DELAY_MS)
}
S.on('save', scheduleSave)
// Hand the last changes over before the tab goes away.
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && pushSave())
window.addEventListener('pagehide', pushSave)

// --- Connecting -----------------------------------------------------------------------
let lastRoom = null // { relay, id } of the live room: a sign-in mid-game rejoins it instead of re-matchmaking

// Dev builds only (stripped from production): `?server=ws://localhost:2567` joins a game server
// run on this machine (../Airport-security-backend, `npm start`) without the matchmaker, so two
// browser tabs can test zones and teams. Localhost only.
const DEV_SERVER = (() => {
  if (!import.meta.env.DEV) return ''
  try {
    const url = new URLSearchParams(location.search).get('server') || ''
    return /^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url) ? url : ''
  } catch {
    return ''
  }
})()

async function openRoom(opts) {
  if (DEV_SERVER) return { room: await new Client(DEV_SERVER).joinOrCreate('world', opts), relay: 'dev' }
  // Signed in (or out) mid-game: rejoin the SAME room by id so the player stays with their friends.
  if (rejoin && lastRoom) {
    rejoin = false
    try {
      const loc = await bloxity.locateRoom(`${lastRoom.relay}~${lastRoom.id}`)
      if (loc) return { room: await new Client(loc.endpoint).joinById(loc.roomId, opts), relay: loc.relayRoomId }
    } catch (err) {
      console.info('[net] old room is gone, matchmaking instead', err?.message ?? err)
    }
  }
  // A page opened from a friend invite / the game page's Join button carries ?roomId=.
  if (firstConnect) {
    const wanted = bloxity.launchRoomId()
    if (wanted) {
      try {
        const loc = await bloxity.locateRoom(wanted)
        if (loc) return { room: await new Client(loc.endpoint).joinById(loc.roomId, opts), relay: loc.relayRoomId }
      } catch (err) {
        console.info('[net] launch room unavailable, matchmaking instead', err?.message ?? err)
      }
    }
  }
  const { endpoint, relayRoomId } = await bloxity.resolveServerEndpoint(identity() || undefined)
  // Each endpoint is pinned to one pod: a new Client per resolve. Play with friends opens a NEW private room.
  const client = new Client(endpoint)
  if (firstConnect && bloxity.instantMultiplayer()) return { room: await client.create('world', { ...opts, private: true }), relay: relayRoomId }
  return { room: await client.joinOrCreate('world', opts), relay: relayRoomId }
}

async function connect() {
  const mine = ++generation
  const started = Date.now()
  let delay = 800
  while (mine === generation) {
    try {
      if (firstConnect) {
        // Boxity parties arrive with a shared launch (hosted games are seated by the matchmaker).
        await Promise.race([bloxity.partyLaunch().then((p) => (party = p)), new Promise((r) => setTimeout(r, 2500))])
      }
      const opts = { token: bloxity.getToken(), username: bloxity.displayName(), pfp: bloxity.getPfp(), outfitKey: bloxity.outfitKey(), pose: lastPose }
      const joined = await openRoom(opts)
      if (mine !== generation) {
        joined.room.leave().catch?.(() => {})
        return
      }
      attach(joined.room, joined.relay, mine)
      return
    } catch (err) {
      console.info('[net] connect failed, retrying', err?.message ?? err)
      if (Date.now() - started > GIVE_UP_MS) {
        console.warn('[net] giving up: playing from the local save')
        return
      }
      await new Promise((r) => (retryTimer = setTimeout(r, delay)))
      delay = Math.min(delay * 1.7, 8000)
    }
  }
}
let party = null
let rejoin = false

function attach(next, relay, mine) {
  room = next
  userKey = identity()
  netState.connected = true
  netState.loaded = false
  netState.signedIn = !!userKey
  firstConnect = false
  notify()

  lastRoom = { relay, id: next.roomId }
  // Invites land in this exact room; a party must report the room it ended up in.
  bloxity.updateRoom(`${relay}~${next.roomId}`)
  if (party) bloxity.partyJoined(next.roomId)

  next.onMessage('progress', (doc) => {
    if (mine !== generation) return
    S.hydrate(doc)
    loaded()
  })
  next.onMessage('noProgress', () => {
    if (mine !== generation) return
    // A new account (or a guest): keep what this browser has; for an account, that becomes its save.
    loaded()
    if (netState.signedIn) pushSave()
  })
  next.onMessage('serverError', () => {
    // The save could not be read: never overwrite it. Stay on the local copy, saving stays off.
    console.warn('[net] server could not read the save; not saving')
    netState.signedIn = false
    notify()
  })
  // A zone this player stood in launched: the whole team gets the same message (see zones below).
  next.onMessage('launch', (msg) => {
    if (mine !== generation) return
    for (const fn of launchListeners) {
      try {
        fn(msg)
      } catch (err) {
        console.warn('[net] launch listener threw', err)
      }
    }
  })
  // A teammate's action, relayed by the server: { from, k, d }.
  next.onMessage('act', (msg) => {
    if (mine !== generation) return
    for (const fn of actListeners) {
      try {
        fn(msg.k, msg.d, msg.from)
      } catch (err) {
        console.warn('[net] act listener threw', err)
      }
    }
  })
  sendRank()
  next.onMessage('adResult', (res) => {
    pendingAd?.(res)
    pendingAd = null
  })
  next.onLeave((code) => {
    if (mine !== generation) return
    room = null
    netState.connected = false
    netState.loaded = false
    notify()
    bloxity.updateRoom('')
    if (code !== 1000 && code !== 4000) {
      // Dropped (or the pod was replaced): resolve again rather than reconnecting to the old pod.
      connect()
    }
  })

  // "X joined you" toasts for friends (non-friends produce no toast).
  try {
    const cb = Callbacks.get(next)
    let initial = true
    cb.onAdd('players', (p) => {
      if (p.username && p.boxityId !== bloxity.authState.user?._id) bloxity.playerJoined(p.username, initial)
    })
    setTimeout(() => (initial = false), 500)
  } catch {
    // Roster callbacks are optional.
  }
}

function loaded() {
  netState.loaded = true
  notify()
  if (wantSave) scheduleSave()
}

// --- Identity changes -------------------------------------------------------------------
// The token is the identity, so a sign-in / sign-out reconnects. A DIFFERENT account never inherits
// the previous one's progress; a guest who signs in keeps what they earned (it becomes the save of
// an account without one).
function onAuth() {
  if (!bloxity.authState.ready) return
  const now = identity()
  if (room && userKey === now) return
  if (userKey && now && userKey !== now) S.resetProgress()
  pushSave()
  rejoin = !!room
  const old = room
  room = null
  netState.connected = false
  netState.loaded = false
  generation++
  old?.leave().catch?.(() => {})
  connect()
}

let started = false
export function start() {
  if (started) return
  started = true
  if (DEV_SERVER) {
    console.info('[net] dev server', DEV_SERVER)
    connect()
    return
  }
  if (!bloxity.canResolveServer()) {
    console.info('[net] no matchmaker available: playing from the local save')
    return
  }
  bloxity.subscribeAuth(onAuth)
}

// --- Presence (the others in the lobby, src/remote.js) ---------------------------------
let lastPose = null
let poseAt = 0
let sentPose = ''
// Feet position / heading / speed, throttled to ~8 Hz and only when something changed.
export function sendPose(x, z, yaw, speed) {
  lastPose = { x, z, yaw, speed }
  const now = performance.now()
  if (!online() || now - poseAt < 125) return
  const key = `${x.toFixed(2)},${z.toFixed(2)},${yaw.toFixed(2)},${speed > 0.3 ? 1 : 0}`
  if (key === sentPose) return
  poseAt = now
  sentPose = key
  room.send('pose', lastPose)
}
export function sendEmote(id) {
  if (online()) room.send('emote', { id: id ?? null })
}
export function sendLook() {
  if (online()) room.send('look', { outfitKey: bloxity.outfitKey() })
}
// The live roster (a MapSchema of PlayerState keyed by sessionId) and our own session id, or null offline.
let fakeRoster = null // dev only: __game.fakeRoster(Map) drives the remote players without a second client
export const roster = () => fakeRoster ?? (online() ? room.state?.players ?? null : null)
export const mySession = () => room?.sessionId ?? ''
export function setFakeRoster(map) {
  if (import.meta.env.DEV) fakeRoster = map
}

// --- Shift zones and teams (server: src/zones.ts) ---------------------------------------
// The server counts the real players standing in each zone, runs the countdown and launches them
// as one team: every member gets `launch` { team, zone, n, hard, size, seed, names }. Offline the
// lobby falls back to a local solo countdown (lobby/zones.js).
const launchListeners = new Set()
export const onLaunch = (fn) => (launchListeners.add(fn), () => launchListeners.delete(fn))
// The live zone table (MapSchema keyed by zone id: { count, phase, left, open }), or null offline.
export const zones = () => (online() ? room.state?.zones ?? null : null)
// The team this player is on right now ('' = in the lobby) and its record { zone, size, n, hard }.
export const myTeam = () => (online() ? room.state?.players?.get(room.sessionId)?.team ?? '' : '')
export const teamInfo = (id = myTeam()) => (id && online() ? room.state?.teams?.get(id) ?? null : null)
// Finished shifts: they pick the team's shift number and unlock Hard Mode for the zone.
export function sendRank() {
  try {
    if (room && netState.connected) room.send('rank', { bestShift: S.state.bestShift, bestHard: S.state.bestHard })
  } catch {
    // Not connected after all.
  }
}
S.on('shift', sendRank)
S.on('hydrate', sendRank)
// Team actions: sendAct(kind, data) reaches every teammate's onAct(fn(kind, data, fromSession)),
// never anyone outside the team. The host (teams[id].host) is the one member whose client decides
// whatever is random or timed in a shared shift; the server moves it on if they leave.
const actListeners = new Set()
export const onAct = (fn) => (actListeners.add(fn), () => actListeners.delete(fn))
export function sendAct(k, d) {
  try {
    if (room && netState.connected && myTeam()) room.send('act', d === undefined ? { k } : { k, d })
  } catch {
    // Not connected after all.
  }
}
export const isHost = () => {
  const t = teamInfo()
  return !t || t.host === room?.sessionId // alone (or offline) = your own host
}
export function sendShiftExit() {
  try {
    if (room && netState.connected) room.send('shiftExit')
  } catch {
    // Not connected after all.
  }
}

// --- Rewarded ads -----------------------------------------------------------------------
// Watch an ad for Double Pay. The server verifies Boxity's single-use token and decides the length;
// with no server the client's own 'completed' is all there is (docs). -> { ok, reason? }
export async function watchAdForBoost() {
  if (!bloxity.adsAvailable()) return { ok: false, reason: 'unavailable' }
  const res = await bloxity.showRewardedAd('double-pay')
  if (res.status !== 'completed') return { ok: false, reason: res.status }
  if (online() && res.rewardToken) {
    const answer = await new Promise((resolve) => {
      pendingAd = resolve
      room.send('claimAd', { kind: 'boost', rewardToken: res.rewardToken })
      setTimeout(() => {
        if (pendingAd === resolve) {
          pendingAd = null
          resolve({ ok: false, reason: 'timeout' })
        }
      }, 10000)
    })
    if (answer.ok) {
      S.setBoostUntil(answer.boostUntil)
      return { ok: true }
    }
    return { ok: false, reason: answer.reason ?? 'refused' }
  }
  S.setBoostUntil(Math.max(Date.now(), S.state.boostUntil) + ECONOMY.adBoostMinutes * 60000)
  return { ok: true }
}
