// arcade car + small rigid bodies, 80 lines. Host nodes are plain Float32Arrays: write them, the engine draws them
const D = 180 / Math.PI,
  rnd = n => {
    n = Math.sin(n * 127.1) * 43758.5453
    return n - Math.floor(n)
  }
export default (s, o = {}) => {
  const car = { x: 0, z: 0, h: 2.2, v: 0, st: 0, sp: 0 },
    B = [],
    fix = [],
    key = {}
  let ptr = null,
    T = 0,
    cx = 0,
    cz = 0
  // ---- scenery
  const put = (l, i, x, y, z, ry = 0, k = 1) => {
    const h = s.host(l)
    h.x[i] = x
    h.y[i] = y
    h.z[i] = z
    h.ry[i] = ry
    h.sx[i] = h.sy[i] = h.sz[i] = k
  }
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4,
      r = 9 + rnd(i) * 26,
      x = r * Math.cos(a) + 3,
      z = r * Math.sin(a) - 2,
      k = 0.8 + 0.5 * rnd(i + 50)
    put('tree', i, x, 0, z, rnd(i + 9) * 360, k)
    fix.push([x, z, 0.35 * k])
  }
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4 + 1,
      r = 7 + rnd(i + 77) * 26,
      x = r * Math.cos(a) + 3,
      z = r * Math.sin(a) - 2,
      k = 0.5 + 1 * rnd(i + 31)
    put('rock', i, x, 0.25 * k, z, rnd(i + 3) * 360, k)
    fix.push([x, z, 0.5 * k])
  }
  // ---- loose bodies: half extents, position, velocity, angles, spin
  const add = (l, i, hx, hy, hz, x, y, z, ry = 0) =>
    B.push({
      h: s.host(l),
      l,
      i,
      hx,
      hy,
      hz,
      r: Math.max(hx, hz) * 0.95,
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      a: [0, ry, 0],
      w: [0, 0, 0],
      on: 0,
    })
  const wall = (n0, x, z, yaw, len, rows) => {
    const c = Math.cos(yaw / D),
      q = Math.sin(yaw / D)
    let n = n0
    for (let r = 0; r < rows; r++)
      for (let k = 0; k < len - (r & 1); k++, n++) {
        const u = (k - (len - 1 - (r & 1)) / 2) * 1.03
        add('brick', n, 0.5, 0.22, 0.23, x + u * c, 0.22 + r * 0.44, z - u * q, yaw)
      }
    return n
  }
  let n = wall(0, 6.5, -4.5, -35, 6, 5)
  n = wall(n, -7, -5, 40, 6, 4)
  wall(n, 1, -13, 0, 5, 2)
  for (let r = 0, i = 0; r < 4; r++)
    for (let k = 0; k <= r; k++, i++)
      add('pin', i, 0.17, 0.5, 0.17, 13.6 + (k - r / 2) * 0.62 + r * 0.3, 0.5, -9 - r * 0.55)
  add('ball', 0, 0.62, 0.62, 0.62, 9.6, 0.62, -6.2)
  for (let i = 0; i < 4; i++) add('l' + i, 0, 0.72, 1.1, 0.24, -8.4 + i * 1.9, 1.12, 3.2 + i * 1.5, -38)
  const up = b => {
    const x = b.a[0] / D,
      z = b.a[2] / D
    return (
      b.hx * Math.abs(Math.cos(x) * Math.sin(z)) +
      b.hy * Math.abs(Math.cos(x) * Math.cos(z)) +
      b.hz * Math.abs(Math.sin(x))
    )
  }
  const under = b => {
    let f = 0
    for (const c of B)
      if (c !== b && c.y < b.y - 0.1 && (c.x - b.x) ** 2 + (c.z - b.z) ** 2 < (0.62 * (c.r + b.r)) ** 2)
        f = Math.max(f, c.y + up(c))
    return f
  }
  const show = b => {
    const h = b.h,
      i = b.i
    h.x[i] = b.x
    h.y[i] = b.y
    h.z[i] = b.z
    h.rx[i] = b.a[0]
    h.ry[i] = b.a[1]
    h.rz[i] = b.a[2]
  }
  const kick = (b, nx, nz, p) => {
    b.on = 1
    b.vx += nx * p
    b.vz += nz * p
    b.vy += p * (b.l === 'ball' ? 0.05 : 0.35)
    const j = rnd(b.x + b.z + T) - 0.5
    if (b.l !== 'ball') {
      b.w[0] += p * 70 * (j + 0.3)
      b.w[1] += p * 90 * j
      b.w[2] += p * 70 * (0.3 - j)
    }
  }
  const body = (b, dt) => {
    b.vy -= 16 * dt
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.z += b.vz * dt
    for (let k = 0; k < 3; k++) b.a[k] += b.w[k] * dt
    const f = under(b) + up(b)
    if (b.y < f) {
      b.y = Math.max(f, b.y - 0.3)
      if (b.vy < 0) b.vy *= -0.28
      const roll = b.l === 'ball',
        g = Math.exp(-dt * (roll ? 0.5 : 6))
      b.vx *= g
      b.vz *= g
      if (roll) {
        b.a[0] += (b.vz / b.hx) * dt * D
        b.a[2] -= (b.vx / b.hx) * dt * D
      } else
        for (const k of [0, 2]) {
          b.w[k] = b.w[k] * Math.exp(-dt * 7) + (Math.round(b.a[k] / 90) * 90 - b.a[k]) * 22 * dt
        }
      b.w[1] *= g
      if (Math.hypot(b.vx, b.vz) + Math.abs(b.vy) < 0.12 && Math.abs(b.w[0]) + Math.abs(b.w[2]) < 3) b.on = 0
    }
    for (const c of B)
      if (c !== b) {
        const dx = c.x - b.x,
          dz = c.z - b.z,
          r = (c.r + b.r) * 0.8,
          d = Math.hypot(dx, dz)
        if (d < r && d > 1e-3 && Math.abs(c.y - b.y) < c.hy + b.hy) {
          const nx = dx / d,
            nz = dz / d,
            rel = (b.vx - c.vx) * nx + (b.vz - c.vz) * nz
          if (rel > 0.35) {
            kick(c, nx, nz, rel * 0.62)
            b.vx -= nx * rel * 0.55
            b.vz -= nz * rel * 0.55
          }
        }
      }
  }
  const drive = (gas, turn, dt) => {
    car.v += (gas * 9 - car.v) * Math.min(1, dt * (gas ? 1.5 : 2.2))
    car.st += (turn * 32 - car.st) * Math.min(1, dt * 9)
    car.h += ((car.v * Math.tan(car.st / D)) / 1.56) * dt
    car.x += Math.sin(car.h) * car.v * dt
    car.z += Math.cos(car.h) * car.v * dt
    car.sp = (car.sp + (car.v / 0.36) * dt * D) % 360
    for (const [x, z, r] of fix) {
      const dx = car.x - x,
        dz = car.z - z,
        d = Math.hypot(dx, dz),
        m = r + 0.85
      if (d < m && d > 1e-3) {
        car.x = x + (dx / d) * m
        car.z = z + (dz / d) * m
        car.v *= 0.6
      }
    }
    const c = Math.cos(car.h),
      q = Math.sin(car.h)
    for (const b of B) {
      const dx = b.x - car.x,
        dz = b.z - car.z,
        lx = dx * c - dz * q,
        lz = dx * q + dz * c,
        px = Math.max(-0.62, Math.min(0.62, lx)),
        pz = Math.max(-1.25, Math.min(1.25, lz)),
        ex = lx - px,
        ez = lz - pz,
        d = Math.hypot(ex, ez)
      if (d < b.r * 0.8 && b.y - b.hy < 1.2) {
        const nx = d > 1e-3 ? ex / d : 0,
          nz = d > 1e-3 ? ez / d : Math.sign(car.v) || 1,
          wx = nx * c + nz * q,
          wz = -nx * q + nz * c,
          push = b.r * 0.8 - d
        b.x += wx * push
        b.z += wz * push
        const cv = car.v * (q * wx + c * wz) - (b.vx * wx + b.vz * wz)
        if (cv > 0.2) {
          kick(b, wx, wz, cv * 1.15)
          car.v *= 0.985
        }
      }
    }
    for (const b of B) if (!b.on && b.y > b.hy + 0.1 && b.l !== 'l0' && under(b) + up(b) < b.y - 0.06) b.on = 1
  }
  // ---- input: drag anywhere to drive toward the finger, or arrow keys
  const cv = s.cv,
    L = { signal: s.signal },
    at = e => {
      const r = cv.getBoundingClientRect()
      ptr = [(e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5]
    }
  cv.style.touchAction = 'none'
  cv.addEventListener('pointerdown', at, L)
  cv.addEventListener('pointermove', e => ptr && at(e), L)
  addEventListener('pointerup', () => (ptr = null), L)
  addEventListener('keydown', e => (key[e.key] = 1), L)
  addEventListener('keyup', e => (key[e.key] = 0), L)
  const way = [
    [5, -2.6],
    [8.6, -7],
    [14.3, -10.2],
    [19, -13],
    [19, -3],
    [8, 3],
    [-1, 1],
    [-6.4, 6.6],
    [-10, 9],
    [-13, 2],
    [-9, -3],
    [-4.5, -7.6],
    [1, -10],
    [1, -16],
    [9, -15],
  ]
  let w = 0
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
  s.on = (t, dt) => {
    T = t
    dt = Math.min(dt || 1 / 60, 1 / 30)
    let gas = (key.ArrowUp || key.w || 0) - (key.ArrowDown || key.s || 0),
      turn = (key.ArrowLeft || key.a || 0) - (key.ArrowRight || key.d || 0),
      aim = null
    if (ptr) {
      aim = Math.atan2(ptr[0], ptr[1]) + Math.atan2(10, 13)
      gas = Math.min(1, Math.hypot(...ptr) * 4)
    } else if (o.demo) {
      const [x, z] = way[w % way.length]
      if (Math.hypot(x - car.x, z - car.z) < 1.6) w++
      aim = Math.atan2(x - car.x, z - car.z)
      gas = 0.8
    }
    if (aim !== null) {
      const e = wrap(aim - car.h)
      turn = Math.max(-1, Math.min(1, e * 2.2))
    }
    drive(gas, turn, dt)
    for (const b of B)
      if (b.on) {
        body(b, dt)
        show(b)
      }
    const h = s.host('car')
    h.x[0] = car.x
    h.z[0] = car.z
    h.ry[0] = car.h * D
    h.rz[0] = car.v * car.st * 0.02
    h.rx[0] = (car.v - gas * 9) * 0.35
    const k = 1 - Math.exp(-dt * 4)
    cx += (car.x - cx) * k
    cz += (car.z - cz) * k
    s.set('cx', cx).set('cz', cz).set('st', car.st).set('sp', car.sp)
  }
  B.forEach(show)
}
