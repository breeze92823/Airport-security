// Boxity emotes: the portal owns the picker and sends the emote id; the clip comes from the public
// catalogue (bloxity.emoteClips) and plays on the standard rig's bones as DELTAS over the bind pose
// (degrees, XYZ euler, right-multiplied onto the bone's bind quaternion, smoothstep between keys,
// clamped outside the key range, `loop` wraps on time % len). Unknown bones are ignored (the
// procedural fallback rig has none of them); an emote never throws and stops when the player moves.
import { Euler, Quaternion } from 'three'

const DEG = Math.PI / 180
const q = new Quaternion()
const e = new Euler()

function sample(keys, t) {
  if (!keys?.length) return null
  if (t <= keys[0][0]) return keys[0].slice(1)
  const last = keys[keys.length - 1]
  if (t >= last[0]) return last.slice(1)
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]
    const b = keys[i + 1]
    if (t >= a[0] && t <= b[0]) {
      let s = (t - a[0]) / (b[0] - a[0] || 1)
      s = s * s * (3 - 2 * s)
      return [1, 2, 3].map((j) => a[j] + (b[j] - a[j]) * s)
    }
  }
  return null
}

export class EmoteLayer {
  // Create it while the rig is still in its bind pose (right after the avatar is built).
  constructor(root) {
    this.nodes = root?.nodes ?? {}
    this.bind = new Map()
    for (const [name, bone] of Object.entries(this.nodes)) this.bind.set(name, bone.quaternion.clone())
    this.clip = null
    this.time = 0
  }

  get active() {
    return !!this.clip
  }

  play(emote) {
    const clip = emote?.clip
    if (!clip?.tracks) return
    this.stop()
    this.clip = clip
    this.time = 0
  }

  stop() {
    if (!this.clip) return
    for (const name of Object.keys(this.clip.tracks)) {
      const bone = this.nodes[name]
      const bind = this.bind.get(name)
      if (bone && bind) bone.quaternion.copy(bind)
    }
    this.clip = null
  }

  // After the locomotion animator, so the emote wins on the bones it drives.
  update(dt, { moving }) {
    if (!this.clip) return
    if (moving) {
      this.stop()
      return
    }
    this.time += dt
    const len = this.clip.len || 1
    if (!this.clip.loop && this.time > len) {
      this.stop()
      return
    }
    const t = this.clip.loop ? this.time % len : this.time
    for (const [name, keys] of Object.entries(this.clip.tracks)) {
      const bone = this.nodes[name]
      const bind = this.bind.get(name)
      const v = bone && bind ? sample(keys, t) : null
      if (!v) continue
      e.set(v[0] * DEG, v[1] * DEG, v[2] * DEG, 'XYZ')
      bone.quaternion.copy(bind).multiply(q.setFromEuler(e))
    }
  }
}
