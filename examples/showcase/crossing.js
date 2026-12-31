// endless crossing. A row's kind, speed and contents are pure functions of its number, so nothing is stored or streamed
const h = (a, b = 0) => {
    a = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return a - Math.floor(a)
  },
  mod = (a, b) => a - b * Math.floor(a / b),
  W = 11 // playfield half width
const kind = r =>
  r < 3 ? 0 : h(Math.floor(r / 2), 1) < 0.16 && r % 2 ? 3 : h(r, 2) < 0.34 ? 0 : h(Math.floor(r / 3), 3) < 0.38 ? 2 : 1 // 0 grass 1 road 2 water 3 rail
const dir = r => (h(r, 4) < 0.5 ? -1 : 1),
  speed = r => 1.4 + 2.2 * h(r, 5) + Math.min(1.5, r * 0.012)
const tree = (r, x) =>
    r < 0 ? 1 : kind(r) === 0 && (Math.abs(x) > 6 || ((r > 2 || Math.abs(x) > 2) && h(r, x + 40) < 0.2)),
  truck = r => h(r, 6) < 0.35
const span = 2 * W + 8,
  lane = (r, k, n, t) => mod((k * span) / n + h(r, 7) * span + dir(r) * speed(r) * t, span) - span / 2
const cars = r => (truck(r) ? 2 : 2 + ((h(r, 8) * 2) | 0)),
  logs = () => 4,
  len = r => 1.9 + 1.3 * h(r, 9)
const train = (r, t) => mod(t * 22 + h(r, 10) * 150, 150) - 60 // head of the train: long gaps, then a rush
export const danger = (r, x, t, pad = 0) => {
  const k = kind(r)
  if (k === 1) {
    const w = (truck(r) ? 1.75 : 1.05) + pad
    for (let i = 0, n = cars(r); i < n; i++) if (Math.abs(lane(r, i, n, t) - x) < w) return 'car'
  }
  if (k === 3) {
    const a = train(r, t)
    if (x < a + 1.6 + pad * 20 && x > a - 21) return 'train'
  }
  if (k === 2) return ride(r, x, t, pad) === null ? 'water' : null
  return null
}
const ride = (r, x, t, pad = 0) => {
  for (let i = 0; i < logs(); i++) {
    const c = lane(r, i, logs(), t)
    if (Math.abs(c - x) < len(r) / 2 + 0.05 - pad) return i
  }
  return null
}
export default (s, o = {}) => {
  const N = 34,
    H = n => s.host(n),
    hide = (a, i) => {
      a.sx[i] = a.sy[i] = a.sz[i] = 0
    },
    put = (a, i, x, y, z, k = 1) => {
      a.x[i] = x
      a.y[i] = y
      a.z[i] = z
      a.sx[i] = a.sy[i] = a.sz[i] = k
    }
  let r = 0,
    x = 0,
    best = 0,
    coins = 0,
    from = [0, 0],
    hop = 1,
    face = 0,
    dead = 0,
    cx = 0,
    cz = 0,
    T = 0,
    q = [],
    got = new Set()
  s.game = {
    get score() {
      return best
    },
    get coins() {
      return coins
    },
    get dead() {
      return dead > 0
    },
  }
  const go = (dr, dx) => {
    if (dead || hop < 1) {
      if (q.length < 2) q.push([dr, dx])
      return
    }
    const nr = r + dr,
      nx = kind(nr) === 2 ? x + dx : Math.round(x + dx)
    if (Math.abs(nx) > W - 3 || tree(nr, Math.round(nx))) return
    from = [x, r]
    r = nr
    x = nx
    hop = 0
    face = dr > 0 ? 0 : dr < 0 ? 180 : dx > 0 ? -90 : 90
    if (r > best) best = r
  }
  // autopilot for the demo: search a few hops ahead for a route that stays alive
  const plan = (r0, x0, t, d) => {
    if (!d) return [r0, null]
    let b = [-99, null]
    for (const [a, c] of [
      [1, 0],
      [0, -1],
      [0, 1],
      [0, 0],
    ]) {
      const rr = r0 + a,
        k = kind(rr)
      let xx = k !== 2 ? Math.round(x0 + c) : a || c ? x0 + c : x0 + dir(r0) * speed(r0) * 0.13
      if (Math.abs(xx) > 6 || tree(rr, Math.round(xx))) continue
      let ok = 1
      for (let u = 0.13; u <= 0.42; u += 0.07) {
        if (danger(rr, k === 2 ? xx + dir(rr) * speed(rr) * (u - 0.13) : xx, t + u, 0.22)) {
          ok = 0
          break
        }
      }
      if (!ok) continue
      const z = k === 2 ? xx + dir(rr) * speed(rr) * 0.2 : xx
      if (Math.abs(z) > W - 2.2) continue
      const e =
        plan(rr, z, t + 0.34, d - 1)[0] -
        (c ? 0.1 : 0) -
        Math.abs(xx) * 0.02 +
        (coin(rr) === Math.round(xx) && !got.has(rr) ? 0.3 : 0)
      if (e > b[0]) b = [e, [a, c]]
    }
    return b
  }
  const cv = s.cv,
    L = { signal: s.signal }
  let p0 = null
  cv.style.touchAction = 'none'
  cv.addEventListener('pointerdown', e => (p0 = [e.clientX, e.clientY]), L)
  cv.addEventListener(
    'pointerup',
    e => {
      if (!p0) return
      const a = e.clientX - p0[0],
        b = e.clientY - p0[1]
      p0 = null
      Math.max(Math.abs(a), Math.abs(b)) < 24
        ? go(1, 0)
        : Math.abs(a) > Math.abs(b)
          ? go(0, Math.sign(a))
          : go(b < 0 ? 1 : -1, 0)
    },
    L,
  )
  addEventListener(
    'keydown',
    e => {
      const k = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key]
      if (k) go(...k)
    },
    L,
  )
  s.on = (t, dt) => {
    T = t
    dt = Math.min(dt || 1 / 60, 0.05)
    if (dead && (dead += dt) > 1.1) {
      r = 0
      x = 0
      best = 0
      coins = 0
      dead = 0
      hop = 1
      q = []
      got.clear()
      from = [0, 0]
    }
    if (!dead) {
      if (hop < 1) {
        hop = Math.min(1, hop + dt * 7.5)
        if (hop === 1 && coin(r) !== null && !got.has(r) && Math.abs(coin(r) - x) < 0.6) {
          got.add(r)
          coins++
        }
      } else {
        if (q.length) go(...q.shift())
        else if (o.demo) {
          const m = plan(r, x, t, 7)[1]
          if (m && (m[0] || m[1])) go(...m)
        }
        if (kind(r) === 2) x += dir(r) * speed(r) * dt
      }
      const k = danger(r, x, t)
      if ((hop > 0.8 && k) || Math.abs(x) > W - 1.5) {
        dead = 0.001
        if (k === 'water') from = [x, -1]
      }
    }
    // rows, scenery and traffic around the camera
    const g = [H('gr'), H('rd'), H('wt'), H('rl')],
      tr = H('tree'),
      st = H('stone'),
      ca = H('car'),
      tk = H('truck'),
      lo = H('log'),
      tn = H('train'),
      co = H('coin')
    let a = 0,
      b = 0,
      c = 0,
      d = 0,
      e = 0,
      f = 0,
      m = 0
    const r0 = Math.round(-cz) - 8
    for (let i = 0; i < N; i++) {
      const y = r0 + i,
        k = kind(y),
        j = mod(y, N)
      for (let u = 0; u < 4; u++) u === k ? put(g[u], j, 0, [-0.25, -0.27, -0.36, -0.26][u], -y) : hide(g[u], j)
      if (k === 0)
        for (let X = -W - 2; X <= W + 2; X++)
          if (tree(y, X)) {
            if (h(y, X) < 0.16 && c < st.n) put(st, c++, X, 0.18, -y)
            else if (a < tr.n) put(tr, a++, X, 0, -y, 0.88 + 0.2 * h(X, y))
          }
      if (k === 1)
        for (let u = 0, n = cars(y); u < n; u++) {
          const big = truck(y),
            w = big ? tk : ca,
            I = big ? d++ : b++
          if (I < w.n) {
            put(w, I, lane(y, u, n, t), 0, -y)
            w.ry[I] = dir(y) < 0 ? 180 : 0
          }
        }
      if (k === 2)
        for (let u = 0; u < logs(); u++)
          if (e < lo.n) {
            put(lo, e, lane(y, u, logs(), t), -0.1, -y)
            lo.sx[e++] = len(y)
          }
      if (k === 3) for (let u = 0; u < 8; u++) if (f < tn.n) put(tn, f++, train(y, t) - 1 - u * 2.6, 1.1, -y)
      const w = coin(y)
      if (w !== null && !got.has(y) && m < co.n) {
        put(co, m, w, 0.42, -y)
        co.rx[m] = 90
        co.ry[m++] = t * 160
      }
    }
    for (const [A, i] of [
      [tr, a],
      [ca, b],
      [st, c],
      [tk, d],
      [lo, e],
      [tn, f],
      [co, m],
    ])
      for (let k = i; k < A.n; k++) hide(A, k)
    const n = H('hen'),
      u = hop,
      drown = dead && from[1] === -1,
      X = u < 1 ? from[0] + (x - from[0]) * u : x,
      Z = u < 1 ? from[1] + (r - from[1]) * u : r
    put(n, 0, X, (kind(r) === 2 ? 0.07 : 0) + Math.sin(Math.PI * u) * 0.55 - (drown ? dead * 1.6 : 0), -Z)
    const sq = u < 1 ? 1 + 0.14 * Math.sin(Math.PI * u) : 1
    n.sy[0] = dead && !drown ? 0.18 : sq
    n.sx[0] = n.sz[0] = dead && !drown ? 1.4 : 2 - sq
    n.ry[0] += mod(face - n.ry[0] + 180, 360) * Math.min(1, dt * 18) - 180 * Math.min(1, dt * 18)
    const k = 1 - Math.exp(-dt * 3.5)
    cx += (x * 0.6 - cx) * k
    cz += (-r - cz) * k
    s.set('cx', cx).set('cz', cz)
  }
  const coin = y => (y > 3 && kind(y) < 2 && h(y, 11) < 0.3 ? Math.round((h(y, 12) - 0.5) * 8) : null)
  s.on(0, 1 / 60)
}
