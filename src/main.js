import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { ACESFilmicToneMapping, Clock, Group, PCFSoftShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three'
import { CAMERA, CLASSES, CLASSES_ENABLED, ECONOMY, LOBBY, SHIFT, SPAWN, graphicsPreset, RENDER } from './config.js'
import { crewLine, crewNotice } from './lobby/crew.js'
import * as bloxity from './bloxity.js'
import { install as installInput, isLocked, onKey } from './input.js'
import { installTouch } from './touch.js'
import { createPlayerBody, interpolate as interpolatePlayer, player, resetPlayer, respawn, setSpeedScale } from './player.js'
import { getYaw, setCameraSensitivity, setLook, syncYawToPlayer, update as updateCamera } from './camera.js'
import { getMode, isFirstPerson, onModeChanged, setMode, toggleMode } from './modes.js'
import { bodyCount, initPhysics, stepPhysics } from './physics.js'
import { createLighting } from './lighting.js'
import { createPostFx } from './postfx.js'
import { fontReady, label, setNeonBloom } from './propkit.js'
import { buildDefaultCharacter, loadBaseCharacter } from './avatar/character.js'
import { applyProportions, attachEquippedAccessories } from './avatar/loader.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { EmoteLayer } from './avatar/emote.js'
import { createLobby, surfaceAt } from './lobby/index.js'
import { setParticleScale, updateParticles } from './lobby/particles.js'
import { addLoop, initAudio, isMuted, setAmbience, setMuted, sfx, updateAudio } from './audio.js'
import * as net from './net.js'
import { createRemotePlayers } from './remote.js'
import * as S from './game/state.js'
import { createHud } from './hud/hud.js'
import { renderClassThumbs } from './hud/thumbs.js'
import { createShift } from './shift/index.js'

// Boot order: Bloxity SDK -> renderer -> Rapier (async wasm) -> lighting, the
// lobby (ground, buildings, props, zones, crew, particles), player body ->
// HUD + audio -> avatar (async, swaps in when ready) -> loop. The SDK is optional at every step.
let lighting = null
let renderer = null
let postfx = null

// Settings come from the portal's settings menu (or their defaults offline).
function applySetting(key, value) {
  if (key === 'camera_sensitivity') setCameraSensitivity(value)
  else if (key === 'fullscreen') bloxity.requestFullscreen(value)
  else if (key === 'graphics_quality' && renderer) {
    const next = graphicsPreset(value)
    renderer.shadowMap.enabled = next.shadows
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, next.dpr))
    lighting?.setShadows(next)
    postfx?.configure(next)
    setNeonBloom(next.bloom)
    postfx?.setSize(window.innerWidth, window.innerHeight)
    resize()
  }
}
bloxity.onSetting(applySetting)
bloxity.init()
net.start() // the game-server link (save + rewarded ads + room presence); no-op offline
initAudio()

// Ad breaks (rewarded or a platform midroll) cover the screen: freeze the game and silence it.
let adPaused = false
let mutedBeforeAd = false
bloxity.onAdBreak((on) => {
  if (on === adPaused) return
  adPaused = on
  if (on) {
    mutedBeforeAd = isMuted()
    setMuted(true)
  } else setMuted(mutedBeforeAd)
})

// --- Renderer ---------------------------------------------------------------
const preset = graphicsPreset(bloxity.settings.graphics_quality)
renderer = new WebGLRenderer({ antialias: preset.antialias, powerPreference: 'high-performance' })
renderer.outputColorSpace = SRGBColorSpace
renderer.toneMapping = ACESFilmicToneMapping
renderer.toneMappingExposure = RENDER.exposure
renderer.shadowMap.enabled = preset.shadows
renderer.shadowMap.type = PCFSoftShadowMap
renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.dpr))
document.body.appendChild(renderer.domElement)
installInput(() => bloxity.showMenu(), renderer.domElement) // Esc opens the portal menu

const scene = new Scene()
const camera = new PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far)
postfx = createPostFx(renderer, scene, camera)
postfx.configure(preset)

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight)
  postfx.setSize(window.innerWidth, window.innerHeight)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  setParticleScale(window.innerHeight * renderer.getPixelRatio(), camera.fov)
}
window.addEventListener('resize', resize)
resize()

for (const key of Object.keys(bloxity.settings)) applySetting(key, bloxity.settings[key])

// --- Physics, sky, lobby -------------------------------------------------------
bloxity.loadingStep('Starting physics')
await initPhysics()
// Signs are painted into canvases once: wait (briefly) for the web font.
bloxity.loadingStep('Painting signs')
await Promise.race([fontReady, new Promise((r) => setTimeout(r, 2500))])

lighting = createLighting(scene, renderer, preset)
setNeonBloom(preset.bloom)
bloxity.loadingStep('Building the airport')
const playerName = () => {
  const n = bloxity.displayName?.()
  return !n || n === 'Offline' ? 'You' : n
}
const isZoneLocked = (def) => !!def.unlockShift && S.state.bestShift < def.unlockShift

const lobby = createLobby(scene, {
  preset,
  lighting,
  isZoneLocked,
  playerName,
  events: {
    enter(z, locked) {
      if (locked) {
        sfx.error()
        hud.toast(`${z.def.id === 'endless' ? 'Endless' : 'Hard Mode'} unlocks after you finish Shift ${z.def.unlockShift}.`, 'bad')
        return
      }
      sfx.zoneEnter()
      S.questProgress('zone', 1)
    },
    leave() {
      sfx.zoneLeave()
    },
    tick(z, n) {
      sfx.tick(n)
    },
    launching() {
      sfx.whoosh()
    },
    // A zone launched (anyone's): the light column. The player's own launch comes from the
    // server (net.onLaunch below) or, offline, from soloLaunch.
    launch(z) {
      lobby.bursts.beam(z.def.x, 0.2, z.def.z, '#ffe07a', 70, 3)
    },
    soloLaunch(z) {
      startLaunch(z, null)
    },
  },
})
createPlayerBody()
syncYawToPlayer()

// Sound loops placed in the world (+ the airliner overhead, moved each frame).
for (const l of lobby.loops) addLoop(l.kind, l)
const jetLoop = addLoop('jet', { x: 0, y: 70, z: -200, radius: 260, level: 0.9 })

// --- HUD ---------------------------------------------------------------------------
const thumbs = renderClassThumbs()
const fxAt = () => ({ x: player.position.x, y: player.position.y + 1.4, z: player.position.z })
const hud = createHud({
  thumbs,
  onInteract: interact,
  fx: {
    coins(color) {
      const p = fxAt()
      lobby.bursts.coins(p.x, p.y, p.z, 36, color)
    },
    confetti() {
      const p = fxAt()
      lobby.bursts.confetti(p.x, p.y + 0.6, p.z, 90)
    },
    beam() {
      lobby.bursts.beam(player.position.x, player.position.y, player.position.z, '#6fe8ff', 50)
    },
  },
})
setTimeout(() => {
  if (!shift.active) hud.showOffer()
}, 25000)

// --- The shift (counter room) ---------------------------------------------------
// A separate Scene far from the lobby in the same physics world. Entering swaps
// the rendered scene, HUD, ambience, walk speed and camera mode; leaving puts the
// player back on the curb in front of the zone they launched from.
const shift = createShift({
  renderer,
  camera,
  preset,
  thumbs,
  player,
  isFirstPerson,
  onExit: () => exitShift(),
  respawn: () => respawnHere(),
  setSpeed: (k) => setSpeedScale(k),
})
let shiftZone = null
let launching = false
// Clocking in. `team` = the server's launch message { team, zone, n, hard, size, seed, names },
// or null for an offline solo launch.
function startLaunch(z, team) {
  if (!z || launching || shift.active) return
  launching = true
  hud.setCrew(null)
  lobby.bursts.beam(player.position.x, player.position.y, player.position.z, '#6fe8ff', 60)
  const endless = z.def.id === 'endless'
  const n = endless ? SHIFT.endless.start : team?.n || Math.max(1, (z.def.id === 'hard' ? S.state.bestHard : S.state.bestShift) + 1)
  hud.launchSequence(z, () => {
    launching = false
    enterShift(z, team, n)
  }, { n, title: endless ? 'ENDLESS' : '', crew: crewLine(team?.size ?? 1), names: team?.names ?? [] })
}
net.onLaunch((msg) => startLaunch(lobby.zones.zones.find((z) => z.def.id === msg.zone), msg))
let modeBeforeShift = 'character'
let lobbyExposure = renderer.toneMappingExposure
function enterShift(z, team = null, forced = 0) {
  shiftZone = z
  const hard = z?.def.id === 'hard'
  const endless = z?.def.id === 'endless' // a run of shifts back to back, always from SHIFT.endless.start
  const n = forced || (endless ? SHIFT.endless.start : Math.max(1, (hard ? S.state.bestHard : S.state.bestShift) + 1))
  hud.setVisible(false)
  lobbyExposure = renderer.toneMappingExposure
  renderer.toneMappingExposure = SHIFT.exposure
  scene.remove(playerGroup)
  shift.scene.add(playerGroup)
  postfx.setScene(shift.scene)
  bloxity.adScreen('gameplay')
  shift.enter(n, { hard, endless: endless ? { run: 1, carry: 0 } : null, team: team ? { id: team.team, size: team.size, seed: team.seed, names: team.names } : null })
  const sp = shift.spawn()
  resetPlayer({ x: sp.x, y: sp.y, z: sp.z }, sp.facing)
  syncYawToPlayer()
  modeBeforeShift = getMode()
  setMode('player')
  setSpeedScale(SHIFT.speedScale)
  setAmbience('indoor')
  lastX = player.position.x
  lastZ = player.position.z
}
function exitShift() {
  const z = shiftZone
  net.sendShiftExit() // back in the lobby: the server takes this player off the team
  shift.scene.remove(playerGroup)
  scene.add(playerGroup)
  postfx.setScene(scene)
  renderer.toneMappingExposure = lobbyExposure
  setSpeedScale(1)
  setAmbience('outdoor')
  setMode(modeBeforeShift)
  hud.setVisible(true)
  const x = (z?.def.x ?? 0) * 0.6
  resetPlayer({ x, y: 0.05, z: 2 }, Math.PI)
  syncYawToPlayer()
  lastX = player.position.x
  lastZ = player.position.z
  lobby.bursts.beam(x, 0.1, 2, '#6fe8ff', 40)
  sfx.whoosh()
  lobby.props.boards.paintLeaders(S.state.bestShift, S.state.bestHard)
  bloxity.adScreen('gameplay')
}


// Statue price screens, leaderboards and the quests board follow the save.
function paintStatues() {
  for (const s of lobby.props.statues) s.paint(S.state.owned.includes(s.id), S.state.equipped === s.id)
}
paintStatues()
S.on('owned', paintStatues)
S.on('equip', paintStatues)
lobby.props.boards.paintLeaders(S.state.bestShift, S.state.bestHard)
S.on('shift', () => {
  lobby.props.boards.paintLeaders(S.state.bestShift, S.state.bestHard)
  lobby.zones.repaint()
})
// The plaza boards show Boxity's real standings (top 6 of each board) once they can be read.
async function refreshBoards() {
  const rows = (r) => r.slice(0, 6).map((x) => ({ name: x.displayName || x.username || 'Player', score: x.score }))
  const [a, b] = await Promise.all([bloxity.leaderboardTop('best_shift', 6), bloxity.leaderboardTop('best_hard_shift', 6)])
  if (!a.length && !b.length) return
  lobby.props.boards.setLive(rows(a), rows(b))
  lobby.props.boards.paintLeaders(S.state.bestShift, S.state.bestHard)
}
setTimeout(refreshBoards, 4000)
setInterval(refreshBoards, 90000)
function paintQuestBoard() {
  const s = S.secondsToMidnight()
  lobby.props.boards.paintQuests({ hours: Math.floor(s / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60, quests: S.questList() })
}
paintQuestBoard()

// Walk-up interactions (E or the on-screen prompt).
function promptFor(it) {
  if (it.id === 'vault') {
    const left = S.vaultReadyIn()
    const pay = ECONOMY.vaultPay * (S.state.perks.includes('luckybadge') ? 1 + ECONOMY.luckyBadgeBonus : 1)
    return left > 0 ? `Next payroll in ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : `Collect payroll ($${pay})`
  }
  return it.prompt
}
function interact() {
  if (shift.active) {
    shift.interact()
    return
  }
  const it = lobby.nearest
  if (!it || hud.isOpen()) return
  if (it.crate) hud.openCrate(it.crate)
  else if (it.cls) {
    if (!CLASSES_ENABLED) return
    S.inspectStatue(it.cls)
    hud.open('classes', { focus: it.cls })
  } else if (it.id === 'vault') {
    const got = S.collectVault()
    if (got) {
      sfx.buy()
      lobby.bursts.coins(it.anchor.x, it.anchor.y, it.anchor.z, 60)
      lobby.bursts.coins(it.anchor.x, it.anchor.y, it.anchor.z, 30, '#5fe6ff')
      hud.toast(`Payroll collected: +$${got}`, 'good')
    } else {
      sfx.error()
      hud.toast(promptFor(it), '')
    }
  } else if (it.id === 'quests') hud.open('quests')
  else if (it.id === 'gifts') hud.open('rewards')
  else if (it.id === 'classzone') hud.open('classes')
}
onKey('KeyE', interact)

// --- Player avatar ----------------------------------------------------------
// The Bloxity base rig (player.glb; procedural fallback if it fails), dressed
// with the signed-in player's equipped cosmetics and body proportions. It
// rebuilds on customizer edits and sign-in/out.
const playerGroup = new Group()
scene.add(playerGroup)
let avatar = null
let animator = null
let emotes = null
let generation = 0
let avatarReady = false

let avatarKit = null // Boxity character-kit handle while the kit dresses the rig (else the manual loader did)
function setAvatar(next, kit = null) {
  if (avatar) playerGroup.remove(avatar)
  emotes?.stop()
  avatarKit?.dispose?.()
  avatarKit = kit
  disposeAnimator(animator)
  avatar = next
  playerGroup.add(avatar)
  emotes = new EmoteLayer(avatar) // captured while the rig is in its bind pose
  animator = makeAnimator(avatar)
}

setAvatar(buildDefaultCharacter()) // visible immediately; replaced once the rig loads

async function loadAvatar() {
  // The SDK fires twice per change (optimistic + confirmed); only the newest load may land.
  const mine = ++generation
  try {
    const group = await loadBaseCharacter()
    if (mine !== generation) return
    // The platform character kit dresses the whole look from one outfit key (when Boxity has it on
    // for this game); otherwise the manual loader below is the fallback.
    const kit = bloxity.authState.user ? await bloxity.dressRig(THREE, GLTFLoader, group, bloxity.outfitKey()) : null
    if (mine !== generation) {
      kit?.dispose?.()
      return
    }
    if (!kit) {
      const equipped = bloxity.authState.user ? bloxity.getEquippedAvatar() : null
      await attachEquippedAccessories(group, equipped, { skinTextureUrl: bloxity.getSkinTextureUrl() })
      if (mine !== generation) return
      applyProportions(group, bloxity.authState.user ? bloxity.getProportions() : null)
    }
    setAvatar(group, kit)
    net.sendLook()
  } finally {
    if (mine === generation) avatarReady = true
  }
}

let tag = null // name tag sprite (makeTag)
let signedIn = null
bloxity.subscribeAuth((s) => {
  const now = !!s.user
  if (now !== signedIn) {
    signedIn = now
    loadAvatar() // also runs once at start to swap in the real rig
    makeTag()
  }
})
bloxity.onAvatarChanged(loadAvatar)
bloxity.onProportionsChanged(() => {
  if (avatarKit) avatarKit.update(bloxity.outfitKey()).then(() => net.sendLook())
  else applyProportions(avatar, bloxity.getProportions())
})

// Boxity emotes (the portal draws the picker; null = stop) and overhead chat bubbles.
bloxity.onEmote(async (id) => {
  net.sendEmote(id) // the others play it too
  if (!id) return emotes?.stop()
  const clips = await bloxity.emoteClips()
  emotes?.play(clips.get(id))
})
bloxity.onChat((m) => {
  if (m.isGif) return
  const who =m.isLocalPlayer ? playerGroup : (shift.active ? teamPlayers : remotePlayers).byBoxityId(m.userId)
  if (who) bloxity.chatBubble(THREE, who, m)
})
bloxity.onBadgeEarned(() => sfx.reward())
bloxity.onRespawnRequest(() => respawnHere())

// Name + class tag over the player's head (the class is the role they picked).
function makeTag() {
  if (tag) {
    tag.parent?.remove(tag)
    tag.material.map?.dispose()
    tag.material.dispose()
  }
  const cls = CLASSES.find((c) => c.id === S.state.equipped)
  tag = label(`${playerName()}\n${cls?.name ?? ''}`, 0.8, { colors: ['#ffffff', '#8fd8ff'], outline: '#0b1024', font: 'italic 700 64px Fredoka, "Arial Black", sans-serif', outlineWidth: 10 })
  tag.position.y = 2.55
  playerGroup.add(tag)
}
makeTag()
S.on('equip', makeTag)

// The other players: everyone in the lobby, and only the team in a shift.
const remotePlayers = createRemotePlayers(scene, { where: 'lobby' })
const teamPlayers = createRemotePlayers(shift.scene, { where: 'team' })
const mates = []

// --- Modes + keys --------------------------------------------------------------
onModeChanged((mode) => {
  playerGroup.visible = mode !== 'player' // first person: you are the camera
})
onKey('KeyV', toggleMode)
const respawnHere = () => {
  if (!shift.active) return respawn()
  const sp = shift.spawn()
  resetPlayer({ x: sp.x, y: sp.y, z: sp.z }, sp.facing)
  syncYawToPlayer()
}
onKey('KeyR', respawnHere)
onKey('Digit1', () => shift.active && shift.selectSlot('taser'))
onKey('Digit2', () => shift.active && shift.selectSlot('soda'))
onKey('Digit3', () => shift.active && shift.selectSlot('crucifix'))
onKey('Digit4', () => shift.active && shift.selectSlot('ext'))
onKey('KeyF', () => shift.active && shift.use())
// Left click while the cursor is captured uses the held item (fires the taser).
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (shift.active && e.button === 0 && e.pointerType === 'mouse' && isLocked()) shift.use()
})
installTouch({ mode: toggleMode, respawn: respawnHere })

// --- Loop -------------------------------------------------------------------
const clock = new Clock()
let shownLoading = true
let readySince = 0
let wasGrounded = true
let lastVy = 0
let stepDist = 0
let lastX = SPAWN.x
let lastZ = SPAWN.z
let slowAcc = 0
let inClassZone = false
const listener = { x: 0, y: 0, z: 0, yaw: 0 }

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1) // clamp huge frames (tab switch, breakpoint)
  if (adPaused) return // an ad break is on screen: the game is frozen

  stepPhysics(dt) // runs the player controller + world at the fixed rate, interpolates bodies
  interpolatePlayer()

  const p = player.renderPosition
  playerGroup.position.set(p.x, p.y, p.z)
  playerGroup.rotation.y = player.facing
  const speed = Math.hypot(player.velocity.x, player.velocity.z)
  animator?.update(dt, { grounded: player.grounded, speed, verticalVelocity: player.velocity.y, turn: 0 })
  const moving = speed > 0.5 || !player.grounded
  if (emotes?.active && moving) net.sendEmote(null) // walking off ends the emote for everyone
  emotes?.update(dt, { moving })
  net.sendPose(player.position.x, player.position.z, player.facing, speed)
  remotePlayers.update(dt, !shift.active)
  teamPlayers.update(dt, shift.active)

  // Footsteps, jumps, landings and the walking quests.
  const moved = Math.hypot(player.position.x - lastX, player.position.z - lastZ)
  lastX = player.position.x
  lastZ = player.position.z
  if (player.grounded && moved < 2) {
    const sprinting = speed > (shift.active ? 6.5 : 10)
    stepDist += moved
    const stride = shift.active ? (sprinting ? 1.5 : 1.05) : sprinting ? 2.1 : 1.45
    if (stepDist > stride) {
      stepDist = 0
      const surface = shift.active ? shift.surfaceAt(player.position.x, player.position.z) : surfaceAt(player.position.x, player.position.z)
      sfx.footstep(surface, Math.min(1, speed / (shift.active ? 8 : 13)))
      if (sprinting && !shift.active) lobby.bursts.dust(player.position.x, player.position.z, 2)
    }
    if (moved > 0.001) {
      S.questProgress('walk', moved)
      if (sprinting) S.questProgress('sprint', moved)
    }
  }
  if (wasGrounded && !player.grounded && player.velocity.y > 1) {
    sfx.jump()
    S.questProgress('jump', 1)
  }
  if (!wasGrounded && player.grounded) {
    const strength = Math.min(1, -lastVy / 14)
    if (strength > 0.15) {
      sfx.land(strength)
      if (!shift.active) lobby.bursts.dust(player.position.x, player.position.z, Math.round(2 + strength * 5))
    }
  }
  wasGrounded = player.grounded
  lastVy = player.velocity.y

  updateCamera(camera, dt)
  if (shift.active) {
    if (net.online()) shift.setRemotePlayers(teamPlayers.list(mates))
    shift.update(dt)
    updateParticles(dt, clock.elapsedTime)
  } else {
    lobby.update(dt, camera, player.position.x, player.position.z, net.zones())
    // Head-count notice for the zone the player stands in (highlighted: amber = harder).
    const zin = launching ? null : lobby.zones.zoneAt(player.position.x, player.position.z)
    hud.setCrew(zin && !lobby.zones.lockedFor(zin) && zin.count > 0 ? crewNotice(zin.def, zin.count) : null)
    lighting.update(dt, playerGroup.position)

    // Class zone by the bus: walking in opens the class picker once per visit.
    const C = LOBBY.classZone
    const inside = Math.abs(player.position.x - C.x) < C.w / 2 && Math.abs(player.position.z - C.z) < C.d / 2
    if (CLASSES_ENABLED && inside && !inClassZone) {
      sfx.zoneEnter()
      hud.open('classes')
    }
    inClassZone = inside

    // Prompt for the nearest interactable (the class zone opens on its own).
    const near = lobby.nearest
    if (near && !near.auto) near.promptText = promptFor(near)
    hud.setPrompt(near && !near.auto && (CLASSES_ENABLED || !near.cls) ? near : null)
  }

  // Audio listener follows the camera; the jet loop follows the plane.
  listener.x = camera.position.x
  listener.y = camera.position.y
  listener.z = camera.position.z
  listener.yaw = isFirstPerson() ? player.facing + Math.PI : getYaw()
  updateAudio(dt, listener)
  const pl = lobby.plane.object.position
  jetLoop?.setPosition(pl.x, pl.y, pl.z)

  S.tickSession(dt)
  if (!shift.active) hud.update(dt)
  slowAcc += dt
  if (slowAcc > 0.25) {
    slowAcc = 0
    lobby.props.vault.setReadyIn(S.vaultReadyIn())
    if (Math.floor(clock.elapsedTime) % 1 === 0) paintQuestBoard()
  }

  postfx.render()

  // Loading ends once the scene has drawn and the avatar has had its chance (max ~5 s).
  if (shownLoading) {
    readySince += dt
    if (avatarReady || readySince > 5) {
      shownLoading = false
      bloxity.notifyFirstFrame()
      bloxity.adScreen('gameplay')
    }
  }
})

window.addEventListener('beforeunload', bloxity.teardown)

// Dev-only console hook, e.g. __game.teleport(-24, 0, 6, Math.PI / 2)
if (import.meta.env.DEV) {
  const teleport = (x, y, z, facing = player.facing) => {
    resetPlayer({ x, y, z }, facing)
    syncYawToPlayer()
  }
  window.__game = { player, scene, renderer, camera, postfx, bodies: bodyCount, toggleMode, teleport, lobby, state: S, hud, shift, aimAt: (x, y, z) => {
      const dx = x - camera.position.x
      const dy = y - camera.position.y
      const dz = z - camera.position.z
      setLook(Math.atan2(-dx, -dz), -Math.atan2(dy, Math.hypot(dx, dz)))
    },
    enterShift: (id = 'solo') => enterShift(lobby.zones.zones.find((z) => z.def.id === id)) }
}
