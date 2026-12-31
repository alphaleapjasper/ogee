// The dragon: a head that hunts the pearl, and a body that follows the path the head has flown.
// Ogee is told where 120 segments, 4 legs and the head are. Scales, fins, mane and whiskers hang from those in the scene file.
const D = 180 / Math.PI
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
export const SEGMENTS = 120
const GAP = 1.42 // metres between segments
const LEGS = [26, 26, 66, 66]
// body radius along its length, u = 0 at the neck, 1 at the tail
export const girth = u =>
  (0.62 + 1.0 * Math.sin(Math.min(1, u * 1.9 + 0.12) * Math.PI * 0.5)) * (1 - u ** 1.7 * 0.93) * 1.55

// a turned towards b by at most `most` radians. Easing by the angle keeps the last degrees soft
const turned = (a, b, most) => {
  const l = Math.hypot(...b) || 1,
    c = clamp((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / l, -1, 1),
    angle = Math.acos(c)
  let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    m = Math.hypot(...n)
  if (m < 1e-4 * l) {
    if (c > 0) return a
    ;[n, m] = [[0, 1, 0], 1] // straight behind: go round sideways
  }
  const q = most * Math.min(1, 0.15 + angle * 1.6),
    r = Math.min(angle, q),
    k = n.map(v => v / m),
    x = [k[1] * a[2] - k[2] * a[1], k[2] * a[0] - k[0] * a[2], k[0] * a[1] - k[1] * a[0]],
    o = a.map((v, i) => v * Math.cos(r) + x[i] * Math.sin(r)),
    z = Math.hypot(...o)
  return o.map(v => v / z)
}

export function dragon(S, start = [40, 60, -150]) {
  let seg, head, leg
  const bind = S => {
    seg = S.host('seg')
    head = S.host('head')
    leg = S.host('leg')
  }
  bind(S)
  const LEN = SEGMENTS * GAP + 12,
    STEP = 0.5,
    M = Math.ceil(LEN / STEP) + 8
  // trail of the head, newest first, one point every STEP metres
  const trail = new Float32Array(M * 3)
  let p = start.slice(),
    dir = [-0.6, 0, -0.8],
    speed = 26,
    left = 0,
    phase = 0,
    bank = 0,
    slide = [0, 0]
  for (let i = 0; i < M; i++) for (let k = 0; k < 3; k++) trail[i * 3 + k] = p[k] - dir[k] * i * STEP
  const push = q => {
    trail.copyWithin(3, 0, (M - 1) * 3)
    trail.set(q, 0)
  }
  // the point d metres behind the head. The newest point of the trail is itself `left` metres behind
  const at = (d, o) => {
    const f = clamp((d - left) / STEP, -1, M - 2)
    if (f < 0) {
      const u = left > 0 ? clamp(d / left, 0, 1) : 1
      for (let k = 0; k < 3; k++) o[k] = p[k] * (1 - u) + trail[k] * u
      return o
    }
    const i = f | 0,
      u = f - i
    for (let k = 0; k < 3; k++) o[k] = trail[i * 3 + k] * (1 - u) + trail[i * 3 + 3 + k] * u
    return o
  }
  const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0] // prettier-ignore
  // a slow wave runs down the body, stronger towards the tail
  const spot = (d, o) => {
    at(d, o)
    at(d + 1, c)
    const fx = o[0] - c[0],
      fz = o[2] - c[2],
      l = Math.hypot(fx, o[1] - c[1], fz) || 1, // the full length: where the body is upright, sideways means nothing
      w = Math.sin(d * 0.105 - phase) * Math.min(3.4, d * 0.05),
      v = Math.cos(d * 0.082 - phase * 0.8) * Math.min(2.2, d * 0.03)
    o[0] += (-fz / l) * w
    o[2] += (fx / l) * w
    o[1] += v
    return o
  }
  const aim = (h, i, from, to, roll) => {
    const x = to[0] - from[0],
      y = to[1] - from[1],
      z = to[2] - from[2]
    h.ry[i] = Math.atan2(x, z) * D
    h.rx[i] = -Math.atan2(y, Math.hypot(x, z)) * D
    h.rz[i] = roll
  }
  const place = () => {
    const ps = [seg.x, seg.y, seg.z]
    for (let i = 0; i < SEGMENTS; i++) {
      const d = 5.2 + i * GAP
      spot(d, a)
      spot(d - 0.8, b)
      for (let k = 0; k < 3; k++) ps[k][i] = a[k]
      const u = i / (SEGMENTS - 1),
        r = girth(u)
      seg.sx[i] = seg.sy[i] = r
      seg.sz[i] = 0.55 + r * 0.45
      aim(seg, i, a, b, bank * (1 - u) + Math.sin(d * 0.105 - phase) * 9)
    }
    LEGS.forEach((s, i) => {
      leg.x[i] = ps[0][s]
      leg.y[i] = ps[1][s]
      leg.z[i] = ps[2][s]
      leg.ry[i] = seg.ry[s]
      leg.rx[i] = seg.rx[s] + 14 * Math.sin(phase * 1.3 + i * 1.7)
      leg.rz[i] = seg.rz[s]
      leg.sx[i] = (i % 2 ? -1 : 1) * 1.55
      leg.sy[i] = leg.sz[i] = 1.55
    })
    spot(0, a)
    spot(-0.01 + 3.4, b)
    head.x[0] = a[0]
    head.y[0] = a[1]
    head.z[0] = a[2]
    aim(head, 0, b, a, bank * 1.2)
    head.sx[0] = head.sy[0] = head.sz[0] = 2.5
  }
  place()
  return {
    get pos() {
      return p
    },
    get dir() {
      return dir
    },
    /** steer another copy of the scene, and pose it at once */
    bind(S) {
      bind(S)
      place()
    },
    /** jump somewhere else, with the body stretched out behind */
    put(q, d) {
      p = q.slice()
      dir = d.slice()
      left = 0
      for (let i = 0; i < M; i++) for (let k = 0; k < 3; k++) trail[i * 3 + k] = p[k] - dir[k] * i * STEP
      place()
    },
    /** fly towards target for dt seconds. agility: how sharply it can turn, floor: lowest height, drift: metres a second sideways, away from rock */
    fly(target, dt, { pace = 30, agility = 1.15, floor = 7, drift = [0, 0] } = {}) {
      const n = Math.max(1, Math.ceil(dt / 0.017)),
        h = dt / n
      for (let s = 0; s < n; s++) {
        const w = [0, 1, 2].map(k => target[k] - p[k]),
          far = Math.hypot(...w) || 1,
          want = w.map(v => v / far)
        const side = dir[0] * want[2] - dir[2] * want[0]
        dir = turned(dir, want, agility * h * (far < 16 ? 0.6 : 1.25))
        // level out before the ground, and never point straight up or down
        const pitch = clamp(dir[1], -Math.min(0.8, Math.max(0, p[1] - floor) / 22), 0.8),
          flat = Math.sqrt(1 - pitch * pitch) / (Math.hypot(dir[0], dir[2]) || 1)
        dir = [dir[0] * flat, pitch, dir[2] * flat]
        bank += (clamp(-side * 46, -52, 52) - bank) * Math.min(1, h * 2.4)
        speed += ((far < 22 ? pace * 0.7 : pace * (1 + Math.min(0.9, far / 160))) - speed) * Math.min(1, h * 1.2)
        // a push gathers and fades, it never jerks, and only its sideways part counts: against the flight it would fold the body
        const against = Math.min(0, slide[0] * dir[0] + slide[1] * dir[2])
        slide = slide.map((v, k) => v - dir[k * 2] * against + (drift[k] - v) * Math.min(1, h * 4))
        const go = speed * h,
          to = [
            p[0] + dir[0] * go + slide[0] * h,
            Math.max(floor, p[1] + dir[1] * go),
            p[2] + dir[2] * go + slide[1] * h,
          ],
          way = to.map((v, k) => v - p[k]),
          run = Math.hypot(...way) || 1e-6 // the path really flown: drift counts, or the body would stretch
        phase += go * 0.085
        p = to
        left += run
        while (left >= STEP) {
          left -= STEP
          push(p.map((v, k) => v - (way[k] / run) * left))
        }
      }
      place()
    },
  }
}
