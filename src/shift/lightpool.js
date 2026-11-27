import { PointLight, Vector3 } from 'three'

// A fixed pool of real point lights for the shift scene.
//
// Every PointLight in the scene costs every lit pixel one more loop pass in the
// standard material's fragment shader, and the shift builds ~30 of them (ceiling
// panels, lamps, fire / ghost / lockdown effects, ...), most dark at any moment.
// The rest of the game keeps writing to those lights exactly as before (position,
// colour, intensity, distance, decay), but they become *virtual*: they are hidden
// from the renderer, and each frame the `size` most relevant ones to the camera
// are copied onto `size` real lights that never leave the scene. Result:
//  - the shader always loops over `size` lights (not ~30),
//  - the light count never changes, so there are no shader recompiles,
//  - the look is unchanged where it matters (what is near the camera is lit by the
//    lights nearest the camera; far lights contribute little anyway).
// A source keeps its slot while it stays in the top set (hysteresis), and a source
// that newly takes a slot fades in over ~0.2 s so swaps do not pop.

const STICKY = 1.4 // a light that already holds a slot is scored x this
const FADE_RATE = 5 // new assignments reach full intensity in 1 / FADE_RATE s
const MIN_I = 0.01 // below this a source is dark and ignored

export function createLightPool(scene, size) {
  const slots = []
  for (let i = 0; i < size; i++) {
    const light = new PointLight('#ffffff', 0, 10, 2)
    light.userData.poolLight = true
    scene.add(light)
    slots.push({ light, src: null, fade: 1 })
  }
  const sources = []
  const known = new Set()
  const cand = []
  const keep = new Array(size).fill(null)
  let fresh = true // first assignment after (re)entering: full intensity at once
  const saved = slots.map(() => ({ src: null, fade: 1 }))

  // Take over every PointLight in the scene that is not already virtual. Safe to call again
  // (a light that appears later is picked up).
  function register() {
    scene.updateMatrixWorld(true)
    scene.traverse((o) => {
      if (!o.isPointLight || o.userData.poolLight || known.has(o)) return
      known.add(o)
      o.visible = false // hidden from the renderer's light state; the object itself still works
      sources.push({ light: o, x: 0, y: 0, z: 0, score: 0, slot: -1, direct: o.parent === scene })
    })
  }

  function place(s) {
    const l = s.light
    if (s.direct) {
      s.x = l.position.x
      s.y = l.position.y
      s.z = l.position.z
    } else {
      const e = l.matrixWorld.elements
      s.x = e[12]
      s.y = e[13]
      s.z = e[14]
    }
  }

  function write(slot) {
    const s = slot.src
    const l = slot.light
    if (!s) {
      l.intensity = 0
      return
    }
    const o = s.light
    l.position.set(s.x, s.y, s.z)
    l.color.copy(o.color)
    l.distance = o.distance
    l.decay = o.decay
    l.intensity = o.intensity * slot.fade
  }

  // Choose the `size` most relevant lit sources for a viewpoint and copy them onto the pool.
  // sticky = false ignores who held a slot before (used for one-off renders from elsewhere).
  function assign(x, y, z, dt, sticky) {
    cand.length = 0
    for (const s of sources) {
      s.score = 0
      if (s.light.intensity < MIN_I) {
        s.slot = -1
        continue
      }
      place(s)
      const dx = s.x - x
      const dy = s.y - y
      const dz = s.z - z
      const range = s.light.distance > 0 ? s.light.distance : 30
      const k = (dx * dx + dy * dy + dz * dz) / (range * range)
      s.score = (s.light.intensity / (1 + 4 * k)) * (sticky && s.slot >= 0 ? STICKY : 1)
      cand.push(s)
    }
    cand.sort(byScore)
    const n = Math.min(size, cand.length)
    // Winners that already hold a slot keep it; the others take the free slots.
    keep.fill(null)
    for (let i = 0; i < n; i++) {
      const s = cand[i]
      if (sticky && s.slot >= 0 && slots[s.slot].src === s) keep[s.slot] = s
    }
    let free = 0
    for (let i = 0; i < n; i++) {
      const s = cand[i]
      if (keep[s.slot] === s && s.slot >= 0) continue
      while (keep[free]) free++
      keep[free] = s
      s.slot = free
      slots[free].fade = sticky && !fresh ? 0 : 1
      free++
    }
    for (let i = 0; i < size; i++) {
      const slot = slots[i]
      const s = keep[i]
      if (slot.src && slot.src !== s) slot.src.slot = -1
      slot.src = s
      if (s) s.slot = i
      else slot.fade = 1
      if (slot.fade < 1) slot.fade = Math.min(1, slot.fade + dt * FADE_RATE)
      write(slot)
    }
  }

  return {
    register,
    reset() {
      fresh = true
    },
    get size() {
      return size
    },
    // Once per frame, after everything has set its lights' intensities, before drawing the main view.
    update(dt, camera) {
      camera.getWorldPosition(vec)
      assign(vec.x, vec.y, vec.z, dt, true)
      fresh = false
    },
    // Draw a different view (a monitor feed, the photo camera) with the lights chosen for *that*
    // viewpoint, then put the main view's lights back. `fn` does the renderer.render.
    renderFrom(position, fn) {
      for (let i = 0; i < size; i++) {
        saved[i].src = slots[i].src
        saved[i].fade = slots[i].fade
      }
      for (const s of sources) s.slot = -1
      assign(position.x, position.y, position.z, 0, false)
      try {
        fn()
      } finally {
        for (const s of sources) s.slot = -1
        for (let i = 0; i < size; i++) {
          slots[i].src = saved[i].src
          slots[i].fade = saved[i].fade
          if (slots[i].src) slots[i].src.slot = i
          write(slots[i])
        }
      }
    },
    // Dev: how many virtual lights are lit right now.
    debug: () => ({ size, sources: sources.length, lit: sources.filter((s) => s.light.intensity >= MIN_I).length }),
  }
}

const vec = new Vector3()
function byScore(a, b) {
  return b.score - a.score
}
