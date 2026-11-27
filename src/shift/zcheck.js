// Dev-only z-fighting finder: before the static meshes are merged it looks at every axis-aligned
// box / plane and reports pairs of faces that face the same way, lie within ~4 mm of each other
// and overlap. Those are the pairs that shimmer. Run via `__game.shift.zfight()`.
import { Box3, Matrix4, Vector3 } from 'three'

const EPS = 0.0012
const tmp = new Box3()
const v = new Vector3()

function axisAligned(m) {
  const e = m.elements
  const ok = (a, b, c) => [a, b, c].filter((x) => Math.abs(x) > 0.995).length === 1 && [a, b, c].filter((x) => Math.abs(x) < 0.005).length === 2
  return ok(e[0], e[1], e[2]) && ok(e[4], e[5], e[6]) && ok(e[8], e[9], e[10])
}

export function collectFaces(root) {
  root.updateMatrixWorld(true)
  const faces = []
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return
    const type = o.geometry.type
    const isBox = type === 'BoxGeometry' || type === 'RoundedBoxGeometry'
    const isPlane = type === 'PlaneGeometry'
    if (!isBox && !isPlane) return
    if (o.material?.visible === false || (Array.isArray(o.material))) return
    if (!axisAligned(o.matrixWorld)) return
    const geo = o.geometry
    if (!geo.boundingBox) geo.computeBoundingBox()
    tmp.copy(geo.boundingBox).applyMatrix4(o.matrixWorld)
    const mn = tmp.min
    const mx = tmp.max
    const label = `${type[0]}${o.material?.color ? o.material.color.getHexString() : '??????'}@${((mn.x + mx.x) / 2).toFixed(2)},${((mn.y + mx.y) / 2).toFixed(2)},${((mn.z + mx.z) / 2).toFixed(2)}`
    const push = (axis, pos, dir) => {
      const a = [0, 1, 2].filter((i) => i !== axis)
      faces.push({ axis, pos, dir, lo: [mn.getComponent(a[0]), mn.getComponent(a[1])], hi: [mx.getComponent(a[0]), mx.getComponent(a[1])], label, o, plane: isPlane })
    }
    if (isBox) {
      for (let axis = 0; axis < 3; axis++) {
        push(axis, mn.getComponent(axis), -1)
        push(axis, mx.getComponent(axis), 1)
      }
    } else {
      // A plane faces its local +Z; transparent / additive ones are skipped (they blend, they do not fight).
      if (o.material?.transparent && o.material?.depthWrite === false) return
      const n = v.set(0, 0, 1).transformDirection(o.matrixWorld)
      const axis = Math.abs(n.x) > 0.9 ? 0 : Math.abs(n.y) > 0.9 ? 1 : 2
      const dir = Math.sign(n.getComponent(axis))
      push(axis, (mn.getComponent(axis) + mx.getComponent(axis)) / 2, dir)
    }
  })
  return faces
}

export function findZFights(root, limit = 200) {
  const faces = collectFaces(root)
  const out = []
  const byAxis = [[], [], []]
  for (const f of faces) byAxis[f.axis].push(f)
  for (const list of byAxis) {
    list.sort((a, b) => a.pos - b.pos)
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length && list[j].pos - list[i].pos < EPS; j++) {
        const a = list[i]
        const b = list[j]
        if (a.dir !== b.dir || a.o === b.o) continue
        // Same material + same mesh geometry stacked is invisible; different surfaces are the problem.
        const w = Math.min(a.hi[0], b.hi[0]) - Math.max(a.lo[0], b.lo[0])
        const h = Math.min(a.hi[1], b.hi[1]) - Math.max(a.lo[1], b.lo[1])
        if (w <= 0.01 || h <= 0.01 || w * h < 0.004) continue
        // Same colour = nothing to see; floor undersides and ceiling tops are never visible.
        if (a.label.slice(1, 7) === b.label.slice(1, 7) && !a.plane && !b.plane) continue
        if (a.axis === 1 && ((a.dir < 0 && a.pos < 0.02) || (a.dir > 0 && a.pos > 3.3))) continue
        // Polygon-offset decals are meant to sit on something.
        const offA = a.o.material?.polygonOffset
        const offB = b.o.material?.polygonOffset
        if (offA !== offB) continue
        out.push({ axis: 'xyz'[a.axis], pos: +a.pos.toFixed(3), dir: a.dir, area: +(w * h).toFixed(3), a: a.label, b: b.label })
        if (out.length >= limit) return out
      }
    }
  }
  return out
}
