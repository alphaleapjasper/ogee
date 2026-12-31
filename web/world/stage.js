// Runs the valley: builds the scene, flies the camera along the rail, moves pearl and dragon, and swaps scenes without a cut.
import { ogee } from '../ogee.js'
import { compile } from '../compile.js'
import { mesh as grow } from './rock.js'
import { dragon } from './dragon.js'
import { film } from './film.js'
import { rail, sunAt, airAt } from './rail.js'

// what else stands in the valley: the legs of the gate, the towers, the two giants
const STONE = [-1, 1].flatMap(s => [[s * 27, -210, 15, 74], [s * 50, -216, 21, 88], [s * 86, -238, 18, 72], [s * 50, -128, 24, 62]]) // prettier-ignore
const VIEW = ['cx', 'cy', 'cz', 'ax', 'ay', 'az']
const sub = (a, b) => a.map((v, k) => v - b[k]),
  add = (a, b, s = 1) => a.map((v, k) => v + b[k] * s),
  len = a => Math.hypot(...a) || 1,
  norm = a => a.map(v => v / len(a)),
  mix = (a, b, u) => a.map((v, k) => v + (b[k] - v) * u),
  clamp = (v, a, b) => Math.min(b, Math.max(a, v))
/** running median: one hitch does not move it */
const median = n => {
  const a = []
  return v => {
    a.push(v)
    if (a.length > n) a.shift()
    return [...a].sort((x, y) => x - y)[a.length >> 1]
  }
}
const once = f => {
  const m = new Map()
  return k => (m.has(k) || m.set(k, f(k)), m.get(k))
}
const mesh = once(grow)

/** compile errors carry .errs, a list of {line, msg, fix} */
export function build(src) {
  const a = performance.now(),
    r = compile(src, { mesh })
  if (r.errs.length) throw Object.assign(Error(r.errs[0].msg), { errs: r.errs })
  return { ...r, ms: performance.now() - a }
}

export async function stage(box, first, o) {
  let S = null, F = null, D = null, bin = null, src = first, pillars = [] // prettier-ignore
  let p = 0, hour = null, frozen = false, flying = false, awake = true, calm = o.calm, flare = 0 // prettier-ignore
  const ptr = { x: 0, y: 0, seen: -1e9, down: false },
    lean = { x: 0, y: 0, on: false, fast: false }
  const V = { cam: [0, 2.2, 44], at: [0, 13, -40], fov: 40, hr: 0, pearl: [0, 30, 40], tilt: 0 }
  const L = { cam: V.cam, at: V.at, fov: V.fov, sun: [0, 0.155, -1], sunCol: [1, 0.72, 0.42], mist: [0.27, 0.225, 0.215], amount: 0.03, base: 0, fall: 0.075, white: 0, rays: 0.55, bloom: 0.4, sheets: o.sheets } // prettier-ignore
  const meter = { js: 0, gpu: 0, tris: 0, objects: 0, compile: 0, start: 0, fps: 0, scale: 1 }

  // ---- geometry of the view
  const ray = (nx, ny) => {
    const w = box.clientWidth, h = box.clientHeight, k = Math.tan((V.fov * Math.PI) / 360) / Math.min(w, h) // prettier-ignore
    const f = norm(sub(V.at, V.cam)),
      r = norm([-f[2], 0, f[0]]),
      u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
    return norm(add(add(f, r, nx * w * k), u, ny * h * k))
  }
  // ---- one step of the world
  const wander = (P, t) => [
    P.c[0] + P.r[0] * Math.sin(t * 0.31) * Math.cos(t * 0.043),
    P.c[1] + P.r[1] * Math.sin(t * 0.47 + 1),
    P.c[2] + P.r[2] * Math.cos(t * 0.31),
  ]
  const steer = (dt, goal, k) => {
    V.cam = mix(V.cam, goal.cam, k)
    V.at = mix(V.at, goal.at, k)
    V.fov += (goal.fov - V.fov) * k
  }
  // Stone is [x, z, radius, height, flare]: the flare is how much wider it is on the ground, as in rock.js
  const wide = ([, , r, h, flare = 0], y) => r + flare * Math.exp((-16 * Math.max(0, y)) / h)
  // look ahead along the flight and bend the wish away from whatever stands there
  const avoid = q => {
    const push = [0, 0]
    for (const ahead of [16, 34, 54]) {
      const y = D.pos[1] + D.dir[1] * ahead
      for (const o of pillars) {
        const dx = D.pos[0] + D.dir[0] * ahead - o[0],
          dz = D.pos[2] + D.dir[2] * ahead - o[1],
          d = Math.hypot(dx, dz) || 1,
          r = wide(o, y) + 9
        if (d > r || y > o[3]) continue
        push[0] += (dx / d / r) * (r - d) * 110
        push[1] += (dz / d / r) * (r - d) * 110
      }
    }
    // the cliffs are a wall with no way through: stay in the valley, or climb above the peaks
    const x = D.pos[0] + D.dir[0] * 45,
      z = D.pos[2] + D.dir[2] * 45,
      wall = 58 + 260 * clamp((D.pos[1] - 120) / 70, 0, 1)
    if (z < 50 && Math.abs(x) > wall) push[0] -= Math.sign(x) * (Math.abs(x) - wall) * 4
    return [q[0] + push[0], q[1], q[2] + push[1]]
  }
  // the way out of the stone for a point, as [dx, dz]. Pillars touch, so leaving one can mean entering the next: try a few times
  const outside = (q, room) => {
    let x = q[0],
      z = q[2]
    for (let i = 0; i < 4; i++)
      for (const o of pillars) {
        const dx = x - o[0],
          dz = z - o[1],
          d = Math.hypot(dx, dz) || 1,
          r = wide(o, q[1]) + room
        if (d >= r || q[1] > o[3]) continue
        x = o[0] + (dx / d) * r
        z = o[1] + (dz / d) * r
      }
    return [x - q[0], z - q[2]]
  }
  let age = 0 // seconds since the curtain went up
  const step = (t, dt) => {
    const entrance = age < 5 && p < 0.5 && !flying,
      active = performance.now() - ptr.seen < 5000 && !calm && !entrance
    age += dt
    let R = rail(p)
    if (flying) {
      const by = lean.on ? lean : ptr,
        fast = ptr.down || lean.fast,
        d = ray(by.x * 0.9, by.y * 0.9),
        goal = avoid(add(D.pos, d, 70))
      const home = len([D.pos[0], 0, D.pos[2] + 90]) > 430
      goal[1] = clamp(goal[1], 6, 190)
      V.pearl = mix(V.pearl, add(D.pos, D.dir, 34), 1 - Math.exp(-dt * 7))
      D.fly(home ? [0, 60, -90] : goal, dt, {
        pace: fast ? 74 : 40,
        agility: 1.7,
        floor: 5,
        drift: outside(D.pos, 5).map(v => clamp(v * 5, -46, 46)),
      })
      const back = add(add(D.pos, D.dir, -30), [0, 9.5, 0])
      back[1] = Math.max(3.5, back[1])
      steer(dt, { cam: back, at: add(add(D.pos, D.dir, 26), [0, 2, 0]), fov: fast ? 72 : 60 }, 1 - Math.exp(-dt * 3.4)) // prettier-ignore
      const away = outside(V.cam, 3)
      V.cam = [V.cam[0] + away[0], V.cam[1], V.cam[2] + away[1]]
      R = { ...R, white: 0 }
    } else {
      const sway = calm ? 0 : 1
      const goal = {
        cam: add(R.cam, [ptr.x * 1.6 + Math.sin(t * 0.23) * 0.5, ptr.y * 0.7 + Math.sin(t * 0.31) * 0.22, 0], sway),
        at: R.look ? mix(R.at, D.pos, R.look) : R.at,
        fov: R.fov,
      }
      steer(dt, goal, calm ? 1 : 1 - Math.exp(-dt * 2.6))
      let want = wander(R.pearl, t)
      if (active) {
        want = add(V.cam, ray(ptr.x, ptr.y), R.reach)
        want[1] = Math.max(6, want[1])
      }
      // the entrance: low over the visitor and down the causeway, between the guards
      if (entrance) want = [7 * Math.sin(age * 1.1), 11 + age * age * 0.9, D.pos[2] - 46]
      V.pearl = mix(V.pearl, want, 1 - Math.exp(-dt * (entrance ? 6 : active ? 3 : 1.1)))
      if (!calm) D.fly(avoid(V.pearl), dt, entrance ? { pace: 34 } : {})
    }
    // ---- light
    const hr = hour ?? R.hr
    V.hr += (hr - V.hr) * (calm ? 1 : 1 - Math.exp(-dt * 2.4))
    flare *= Math.exp(-dt * 2.2)
    Object.assign(L, airAt(V.hr), { cam: V.cam, at: V.at, fov: V.fov, sun: sunAt(V.hr), white: R.white })
  }
  const show = s => {
    VIEW.forEach((k, i) => s.set(k, i < 3 ? V.cam[i] : V.at[i - 3]))
    s.set('fv', V.fov).set('hr', V.hr).set('sx', L.sun[0]).set('sy', L.sun[1]).set('sz', L.sun[2])
    s.set('px', V.pearl[0]).set('py', V.pearl[1]).set('pz', V.pearl[2])
    s.set('pl', flying ? 0.001 : 1 + flare)
      .set('hx', D.pos[0])
      .set('hy', D.pos[1])
      .set('hz', D.pos[2])
  }
  // ---- measuring: triangles sent, script time, and GPU time where the browser tells
  const measure = (s, gl) => {
    const m = { tri: 0 },
      dei = gl.drawElementsInstanced.bind(gl),
      draw = s.draw
    let q = gl.getExtension('EXT_disjoint_timer_query_webgl2')
    gl.drawElementsInstanced = (a, n, b, c, k) => ((m.tri += (n / 3) * k), dei(a, n, b, c, k))
    let wait = null,
      last = 0
    const js = median(45),
      gpu = median(25)
    s.cv.addEventListener(
      'webglcontextrestored',
      () => {
        q = gl.getExtension('EXT_disjoint_timer_query_webgl2')
        wait = null
      },
      { signal: s.signal },
    )
    s.draw = t => {
      m.tri = 0
      const run = q && !wait && !gl.isContextLost() ? gl.createQuery() : null
      if (run) gl.beginQuery(q.TIME_ELAPSED_EXT, run)
      const n = s.stats.frames,
        a = performance.now(),
        r = draw(t),
        now = performance.now()
      if (run) (gl.endQuery(q.TIME_ELAPSED_EXT), (wait = run))
      else if (wait && gl.getQueryParameter(wait, gl.QUERY_RESULT_AVAILABLE)) {
        const v = gl.getQueryParameter(wait, gl.QUERY_RESULT) / 1e6
        if (s === S && !gl.getParameter(q.GPU_DISJOINT_EXT)) meter.gpu = gpu(v)
        gl.deleteQuery(wait)
        wait = null
      }
      if (s.stats.frames !== n && s === S) {
        meter.js = js(now - a)
        meter.tris = m.tri
        meter.scale = s.stats.scale
        if (last) meter.fps += (1000 / Math.max(1, now - last) - meter.fps) * 0.06
        last = now
      }
      return r
    }
  }
  const readPillars = s => {
    // where the rock stands: pos and size of each instance, from the engine's own table
    const x = s.x,
      out = STONE.slice()
    for (const k of ['ka1', 'ka2', 'ka3']) {
      if (!(k in s.nodes)) continue
      const d = new Uint32Array(x.memory.buffer, x.info(1) + s.nodes[k] * x.info(12), 52)
      for (let i = 0; i < d[45]; i++) {
        const m = new Float32Array(x.memory.buffer, x.info(2) + (d[46] + i) * 64, 12)
        const size = Math.hypot(m[0], m[4], m[8])
        out.push([m[3], m[11], size * 0.185, m[5], size * 0.085])
      }
    }
    return out
  }
  // ---- make a scene in a new canvas; the old one keeps running until the new one has drawn
  let job = 0,
    rest = 0
  const mount = async text => {
    const id = ++job,
      r = build(text),
      t0 = performance.now(),
      cv = document.createElement('canvas')
    cv.className = 'coming'
    box.append(cv)
    let s, f
    try {
      s = await ogee(cv, r.bin, {
        backend: o.gpu ? 'gpu' : 'cpu',
        manual: !o.gpu,
        shadow: o.shadow,
        dpr: o.dpr,
        power: 'high-performance',
        reduced: calm,
        still: 4,
        t: calm ? 0 : (S?.t ?? 0),
        on: (t, dt) => {
          if (s !== S || frozen) return
          step(t, dt)
          show(s)
        },
      })
      if (id !== job) throw Object.assign(Error('superseded'), { old: 1 })
      if (D) D.bind(s)
      else D = dragon(s, [7, 17, 104])
      if (o.gpu) {
        f = film(s, () => L)
        measure(s, cv.getContext('webgl2'))
      }
    } catch (e) {
      s?.stop()
      cv.remove()
      if (S && D) D.bind(S)
      throw e
    }
    const old = S
    if (f) f.on = F?.on ?? true
    ;[S, F, bin, src] = [s, f, r.bin, text]
    pillars = readPillars(s)
    Object.assign(meter, { objects: r.info.instances, compile: r.ms, js: 0, gpu: 0 })
    show(s)
    if (calm || !o.gpu) {
      step(s.t, 0)
      show(s)
      s.draw(s.t)
    }
    s.wake()
    await new Promise(ok => setTimeout(ok, 60))
    meter.start = performance.now() - t0
    cv.className = ''
    if (old) setTimeout(() => (old.stop(), old.cv.remove()), 420)
    return r
  }
  await mount(first)
  if (calm || !o.gpu) {
    // no motion: let the dragon take up a pose around the gate, unseen
    for (let i = 0; i < 500; i++) {
      V.pearl = wander(rail(0).pearl, i / 30)
      D.fly(V.pearl, 1 / 30)
    }
    step(S.t, 0)
    show(S)
    if (!o.gpu) S.draw(S.t)
  }
  // coming back to the tab wakes the scene, even if the documentation covers it: put it to sleep again
  document.addEventListener('visibilitychange', () => awake || setTimeout(() => S._vis(false)))
  if (!calm && o.gpu) {
    D.put([4, 13.5, 62], [-0.05, 0, -1])
    V.pearl = [2, 12, 20]
    age = 0
  }

  // with a GPU the loop picks changes up; without one every change asks for a new still, once things settle
  const redraw = (wait = 60) => {
    if (o.gpu) return S.wake()
    clearTimeout(rest)
    rest = setTimeout(() => {
      step(S.t, 1)
      show(S)
      S.x.dirty()
      S.draw(S.t)
    }, wait)
  }
  addEventListener('resize', () => {
    S._css([box.clientWidth, box.clientHeight])
    redraw(180)
  })

  return {
    meter,
    get src() {
      return src
    },
    get scene() {
      return S
    },
    mount,
    pointer(x, y) {
      Object.assign(ptr, { x, y, seen: performance.now() })
      lean.on = false
    },
    press(on) {
      ptr.down = on
    },
    /** steering by keys, x and y from -1 to 1. The pointer takes over again when it moves */
    lean(x, y, fast) {
      Object.assign(lean, { x: x * 0.7, y: y * 0.6, fast, on: lean.on || !!(x || y) })
    },
    /** place on the rail */
    go(v) {
      if (v === p) return
      p = v
      redraw(180)
    },
    /** null gives the hour back to the rail */
    hour(v) {
      hour = v
      redraw()
    },
    get hr() {
      return V.hr
    },
    /** order the guards at a point of the screen. False if there is no ground there */
    order(x, y) {
      const d = ray(x, y)
      flare = 1.6
      if (d[1] > -0.012) return false
      const k = -V.cam[1] / d[1]
      S.set('wx', V.cam[0] + d[0] * k).set('wz', V.cam[2] + d[2] * k).set('wt', S.t + 0.05) // prettier-ignore
      return true
    },
    fly(on) {
      flying = on
      if (on) flare = 0
    },
    get speed() {
      return ptr.down || lean.fast ? 74 : 40
    },
    get height() {
      return D.pos[1]
    },
    polish(on) {
      if (F) F.on = on
      S.x.dirty()
      S.wake()
    },
    /** stop drawing when the page has covered the valley */
    sleep(v) {
      if (awake === !v) return
      awake = !v
      S._vis(awake && !document.hidden)
    },
    set(k, v) {
      if (!(k in S.vars)) return
      S.set(k, v)
      redraw()
    },
    /** the frame on screen, once from the GPU and once from one CPU core, without the film pass */
    async twin(a, b) {
      frozen = true
      const w = Math.min(1600, S.cv.width),
        h = Math.round((w * S.cv.height) / S.cv.width),
        t = S.t,
        was = F?.on
      S.pause()
      if (F) F.on = false
      let c
      try {
        S.x.dirty()
        S.draw(t)
        a.width = w
        a.height = h
        const x = a.getContext('2d')
        x.imageSmoothingQuality = 'high'
        x.drawImage(S.cv, 0, 0, w, h)
        c = await ogee(b, bin, { backend: 'cpu', cores: 1, manual: true, width: w, height: h, t, reduced: false })
        new Float32Array(c.x.memory.buffer, c.x.vars(), 64).set(new Float32Array(S.x.memory.buffer, S.x.vars(), 64))
        D.bind(c)
        c.draw(t)
        c.x.dirty()
        return { ms: c.draw(t) }
      } finally {
        D.bind(S)
        c?.stop()
        if (F) F.on = was
      }
    },
    thaw() {
      frozen = false
      S.x.dirty() // the comparison left a frame without the film pass
      S.play()
    },
  }
}
