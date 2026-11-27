// CPU-simulated point particles drawn with one small shader per emitter:
// per-particle size, colour and alpha, a soft-dot or sparkle sprite, fog-aware,
// additive (glows, sparks) or normal blending (mist). Emitters are either
// continuous (dead particles respawn through `spawn`) or burst pools.
// Counts scale with the graphics preset's `particles` factor.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  NormalBlending,
  Points,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
} from 'three'
import { paintSoftDot, paintSparkle } from '../textures.js'

const vertex = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uScale;
  varying float vAlpha;
  varying vec3 vColor;
  #include <fog_pars_vertex>
  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = min(aSize * uScale / max(-mvPosition.z, 0.1), 256.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`
const fragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uAdditive;
  varying float vAlpha;
  varying vec3 vColor;
  #include <fog_pars_fragment>
  void main() {
    vec4 t = texture2D(uMap, gl_PointCoord);
    float a = t.a * vAlpha;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor * t.rgb, a);
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
      #endif
      // Additive particles fade out in fog; normal ones blend toward its colour.
      gl_FragColor.rgb = mix(gl_FragColor.rgb, uAdditive > 0.5 ? vec3(0.0) : fogColor, fogFactor);
    #endif
  }`

const textures = {}
function sprite(kind) {
  if (!textures[kind]) {
    const t = new CanvasTexture(kind === 'spark' ? paintSparkle(64) : paintSoftDot(64))
    textures[kind] = t
  }
  return textures[kind]
}

const emitters = []
let scale = 400
let quality = 1

export function setParticleQuality(q) {
  quality = q
}

// Pixel scale for size-attenuated points (call on resize).
export function setParticleScale(viewportHeightPx, fovDeg) {
  scale = viewportHeightPx / (2 * Math.tan((fovDeg * Math.PI) / 360))
  for (const e of emitters) e.material.uniforms.uScale.value = scale
}

// opts: { count, texture: 'dot'|'spark', additive = true, continuous = true,
//   life: [min, max] s, size: [min, max] m, color, spawn(p) (sets x,y,z,vx,vy,vz and
//   may override life/size/r/g/b), step(p, dt) optional, gravity, drag,
//   fadeIn (fraction of life), fadeOut (fraction), alpha, twinkle (Hz), minCount }
export function createEmitter(scene, opts) {
  const o = { texture: 'dot', additive: true, continuous: true, life: [1, 2], size: [0.2, 0.4], color: '#ffffff', gravity: 0, drag: 0, fadeIn: 0.15, fadeOut: 0.4, alpha: 1, twinkle: 0, ...opts }
  const count = Math.max(o.minCount ?? 4, Math.round(o.count * (o.continuous ? quality : 1)))
  const pos = new Float32Array(count * 3)
  const col = new Float32Array(count * 3)
  const size = new Float32Array(count)
  const alpha = new Float32Array(count)
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.setAttribute('aColor', new BufferAttribute(col, 3))
  geo.setAttribute('aSize', new BufferAttribute(size, 1))
  geo.setAttribute('aAlpha', new BufferAttribute(alpha, 1))
  const material = new ShaderMaterial({
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uMap: { value: null }, uScale: { value: scale }, uAdditive: { value: o.additive ? 1 : 0 } }]),
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    blending: o.additive ? AdditiveBlending : NormalBlending,
    fog: true,
  })
  material.uniforms.uMap.value = sprite(o.texture)
  const points = new Points(geo, material)
  points.frustumCulled = false
  points.renderOrder = 5
  scene.add(points)

  const base = new Color(o.color)
  const ps = Array.from({ length: count }, () => ({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, size: 0.3, r: 1, g: 1, b: 1, seed: Math.random() * 100 }))
  const rnd = (a) => a[0] + Math.random() * (a[1] - a[0])
  const respawn = (p) => {
    p.alive = true
    p.age = 0
    p.life = rnd(o.life)
    p.size = rnd(o.size)
    p.r = base.r
    p.g = base.g
    p.b = base.b
    p.vx = p.vy = p.vz = 0
    o.spawn?.(p)
  }
  if (o.continuous) for (const p of ps) {
    respawn(p)
    p.age = Math.random() * p.life // stagger the first wave
  }

  const e = {
    points,
    material,
    visible: true,
    setColor(c) {
      base.set(c)
    },
    setVisible(on) {
      e.visible = on
      points.visible = on
    },
    // Burst: n particles via `init(p, i)` (or the emitter's spawn).
    burst(n, init) {
      let made = 0
      for (const p of ps) {
        if (made >= n) break
        if (p.alive) continue
        respawn(p)
        init?.(p, made)
        made++
      }
    },
    update(dt, t) {
      if (!e.visible) return
      for (let i = 0; i < count; i++) {
        const p = ps[i]
        if (!p.alive) {
          alpha[i] = 0
          continue
        }
        p.age += dt
        if (p.age >= p.life) {
          if (o.continuous) respawn(p)
          else {
            p.alive = false
            alpha[i] = 0
            continue
          }
        }
        p.vy += o.gravity * dt
        if (o.drag) {
          const k = Math.max(0, 1 - o.drag * dt)
          p.vx *= k
          p.vy *= k
          p.vz *= k
        }
        o.step?.(p, dt, t)
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.z += p.vz * dt
        const u = p.age / p.life
        let a = o.alpha
        if (u < o.fadeIn) a *= u / o.fadeIn
        else if (u > 1 - o.fadeOut) a *= (1 - u) / o.fadeOut
        if (o.twinkle) a *= 0.35 + 0.65 * Math.max(0, Math.sin((t + p.seed) * o.twinkle * 6.283))
        pos[i * 3] = p.x
        pos[i * 3 + 1] = p.y
        pos[i * 3 + 2] = p.z
        col[i * 3] = p.r
        col[i * 3 + 1] = p.g
        col[i * 3 + 2] = p.b
        size[i] = p.size * (o.sizeOverLife ? o.sizeOverLife(u) : 1)
        alpha[i] = a
      }
      geo.attributes.position.needsUpdate = true
      geo.attributes.aColor.needsUpdate = true
      geo.attributes.aSize.needsUpdate = true
      geo.attributes.aAlpha.needsUpdate = true
    },
  }
  emitters.push(e)
  return e
}

export function updateParticles(dt, t) {
  for (const e of emitters) e.update(dt, t)
}

// Shared one-shot effects: coin sparks, confetti, a rising beam, dust puffs.
export function createBursts(scene) {
  const sparks = createEmitter(scene, { count: 320, continuous: false, texture: 'spark', life: [0.6, 1.2], size: [0.25, 0.5], gravity: -9, drag: 1.2, fadeIn: 0.02, fadeOut: 0.5 })
  const confetti = createEmitter(scene, { count: 260, continuous: false, texture: 'dot', additive: false, life: [1.4, 2.2], size: [0.14, 0.24], gravity: -4, drag: 1.6, fadeIn: 0.02, fadeOut: 0.3 })
  const beam = createEmitter(scene, { count: 200, continuous: false, texture: 'spark', life: [0.8, 1.6], size: [0.2, 0.45], gravity: 0, drag: 0.2, fadeIn: 0.1, fadeOut: 0.6 })
  const dust = createEmitter(scene, { count: 90, continuous: false, texture: 'dot', additive: false, life: [0.5, 0.9], size: [0.35, 0.7], gravity: 0.3, drag: 3, fadeIn: 0.05, fadeOut: 0.8, alpha: 0.22, color: '#8a8f99', sizeOverLife: (u) => 0.6 + u * 0.9 })
  const palette = ['#ff4f6d', '#ffd23d', '#3fd6ff', '#5ee07a', '#b46bff', '#ffffff'].map((c) => new Color(c))
  const gold = new Color('#ffcf4a')
  return {
    coins(x, y, z, n = 40, color = gold) {
      const c = new Color(color)
      sparks.burst(n, (p) => {
        const a = Math.random() * Math.PI * 2
        const s = 2 + Math.random() * 4
        p.x = x
        p.y = y
        p.z = z
        p.vx = Math.cos(a) * s
        p.vz = Math.sin(a) * s
        p.vy = 3 + Math.random() * 5
        p.r = c.r
        p.g = c.g
        p.b = c.b
      })
    },
    confetti(x, y, z, n = 80) {
      confetti.burst(n, (p) => {
        const a = Math.random() * Math.PI * 2
        const s = 1.5 + Math.random() * 4
        p.x = x
        p.y = y
        p.z = z
        p.vx = Math.cos(a) * s
        p.vz = Math.sin(a) * s
        p.vy = 4 + Math.random() * 5
        const c = palette[Math.floor(Math.random() * palette.length)]
        p.r = c.r
        p.g = c.g
        p.b = c.b
      })
    },
    beam(x, y, z, color = '#6fe8ff', n = 60, radius = 0.8) {
      const c = new Color(color)
      beam.burst(n, (p) => {
        const a = Math.random() * Math.PI * 2
        const r = Math.random() * radius
        p.x = x + Math.cos(a) * r
        p.y = y + Math.random() * 0.6
        p.z = z + Math.sin(a) * r
        p.vy = 2 + Math.random() * 4
        p.vx = -Math.sin(a) * 0.6
        p.vz = Math.cos(a) * 0.6
        p.r = c.r
        p.g = c.g
        p.b = c.b
      })
    },
    dust(x, z, n = 3) {
      dust.burst(n, (p) => {
        p.x = x + (Math.random() - 0.5) * 0.4
        p.y = 0.12
        p.z = z + (Math.random() - 0.5) * 0.4
        p.vx = (Math.random() - 0.5) * 1.2
        p.vz = (Math.random() - 0.5) * 1.2
        p.vy = 0.4
      })
    },
  }
}
