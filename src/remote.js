// The other players in the room. Two instances (main.js): `where: 'lobby'` draws everyone who is
// in the lobby (not on a shift team), `where: 'team'` draws only the local player's own shift team
// inside the shift scene, so a team never sees anyone else in the building. Each roster entry
// (net.roster(): pose, emote, outfit key, name) becomes an avatar on the shared rig that walks with
// the same procedural animator, plays Boxity emotes, wears its Boxity outfit when the character
// kit is on (otherwise the default look) and shows overhead chat bubbles. Nothing here may throw.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { loadBaseCharacter } from './avatar/character.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { EmoteLayer } from './avatar/emote.js'
import * as bloxity from './bloxity.js'
import * as net from './net.js'
import { label } from './propkit.js'

const LOBBY_RADIUS = 1000 // shift rooms sit ~3000 m away: those players are not in the lobby
const GROUND_Y = 0.05
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export function createRemotePlayers(parent, { where = 'lobby' } = {}) {
  const peers = new Map()
  let myTeam = ''
  // Does this roster entry belong in this scene?
  const wanted = (p) => (where === 'team' ? !!myTeam && p.team === myTeam : !p.team && Math.abs(p.x) < LOBBY_RADIUS && Math.abs(p.z) < LOBBY_RADIUS)

  async function spawn(sid, p) {
    const peer = {
      sid,
      group: new THREE.Group(),
      animator: null,
      emotes: null,
      kit: null,
      key: '',
      emoteId: '',
      name: '',
      tag: null,
      boxityId: p.boxityId || '',
      dead: false,
      ready: false,
      pos: new THREE.Vector3(p.x, GROUND_Y, p.z),
      facing: p.yaw,
      speed: 0,
    }
    peer.group.position.copy(peer.pos)
    peer.group.visible = false
    parent.add(peer.group)
    peers.set(sid, peer)
    try {
      const root = await loadBaseCharacter()
      if (peer.dead) return
      peer.group.add(root)
      peer.root = root
      await applyLook(peer, p.outfit)
      if (peer.dead) return
      peer.emotes = new EmoteLayer(root)
      peer.animator = makeAnimator(root)
      peer.ready = true
    } catch (err) {
      console.warn('[remote] could not build a player', err)
    }
  }

  // The Boxity outfit key -> the kit dresses the rig; no kit = the default look.
  async function applyLook(peer, key) {
    if (!peer.root || key === peer.key) return
    peer.key = key
    if (!key) {
      peer.kit?.dispose?.()
      peer.kit = null
      return
    }
    if (peer.kit) {
      if (!(await peer.kit.update(key))) peer.kit = null
    } else peer.kit = await bloxity.dressRig(THREE, GLTFLoader, peer.root, key)
  }

  function setName(peer, name) {
    if (peer.name === name && peer.tag) return
    peer.name = name
    if (peer.tag) {
      peer.group.remove(peer.tag)
      peer.tag.material.map?.dispose()
      peer.tag.material.dispose()
    }
    peer.tag = label(name || 'Player', 0.7, { colors: ['#ffffff'], outline: '#0b1024', font: 'italic 700 64px Fredoka, "Arial Black", sans-serif', outlineWidth: 10 })
    peer.tag.position.y = 2.55
    peer.group.add(peer.tag)
  }

  function drop(peer) {
    peer.dead = true
    disposeAnimator(peer.animator)
    peer.kit?.dispose?.()
    peer.tag?.material.map?.dispose()
    peer.tag?.material.dispose()
    parent.remove(peer.group)
    peers.delete(peer.sid)
  }

  return {
    // Per frame. `show` is false while the local player is in a shift (this scene is not drawn).
    update(dt, show) {
      const roster = net.roster()
      if (!roster) {
        for (const peer of [...peers.values()]) drop(peer)
        return
      }
      const me = net.mySession()
      myTeam = roster.get?.(me)?.team ?? ''
      const seen = new Set()
      roster.forEach((p, sid) => {
        if (sid === me) return
        seen.add(sid)
        let peer = peers.get(sid)
        if (!peer) {
          if (wanted(p)) spawn(sid, p)
          return
        }
        peer.boxityId = p.boxityId || peer.boxityId
        if (!peer.ready) return
        const here = wanted(p)
        peer.here = here
        peer.group.visible = show && here
        if (!here) return
        setName(peer, p.username)
        applyLook(peer, p.outfit)

        // Ease toward the last pose; snap when far (teleport, respawn).
        const k = 1 - Math.exp(-10 * dt)
        const dx = p.x - peer.pos.x
        const dz = p.z - peer.pos.z
        if (dx * dx + dz * dz > 400) peer.pos.set(p.x, GROUND_Y, p.z)
        else {
          peer.pos.x += dx * k
          peer.pos.z += dz * k
        }
        peer.facing += wrap(p.yaw - peer.facing) * k
        peer.group.position.copy(peer.pos)
        peer.group.rotation.y = peer.facing
        // Walk speed from what actually moved, so the feet match the glide.
        const moved = Math.hypot(dx, dz) * k / Math.max(dt, 1e-3)
        peer.speed += (Math.min(p.speed, moved * 1.2) - peer.speed) * (1 - Math.exp(-8 * dt))
        if (p.emote !== peer.emoteId) {
          peer.emoteId = p.emote
          if (!p.emote) peer.emotes.stop()
          else bloxity.emoteClips().then((clips) => !peer.dead && peer.emoteId === p.emote && peer.emotes.play(clips.get(p.emote)))
        }
        peer.animator?.update(dt, { grounded: true, speed: peer.speed, verticalVelocity: 0, turn: 0 })
        peer.emotes.update(dt, { moving: peer.speed > 0.5 })
      })
      for (const peer of [...peers.values()]) if (!seen.has(peer.sid)) drop(peer)
    },
    // The players drawn here right now as [{ id, name, x, z }] (world coords), into `out`.
    list(out = []) {
      out.length = 0
      for (const peer of peers.values()) if (peer.ready && peer.here) out.push({ id: peer.sid, name: peer.name || 'Player', x: peer.pos.x, z: peer.pos.z })
      return out
    },
    // The avatar of the player whose Boxity account sent a chat message, or null.
    byBoxityId(id) {
      for (const peer of peers.values()) if (peer.boxityId && peer.boxityId === id && peer.ready && peer.group.visible) return peer.group
      return null
    },
  }
}
