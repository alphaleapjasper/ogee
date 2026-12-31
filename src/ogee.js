// Ogee client runtime. ogee(canvas, bytes|url|source, opts) -> scene
import { gpu } from './gl.js'
let MOD, HW, OWN
const SELF = globalThis.document?.currentScript // set only in the classic-script build: workers start from that script, inline or not
// is there a real GPU? Browsers may hand out software WebGL without saying so, which is slower than our own renderer
const hw = () =>
  (HW ??= (() => {
    try {
      const c = globalThis.document ? document.createElement('canvas') : new OffscreenCanvas(1, 1)
      c.width = c.height = 1
      const g = c.getContext('webgl2', { failIfMajorPerformanceCaveat: true })
      if (!g) return false
      const e = g.getExtension('WEBGL_debug_renderer_info'),
        r = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER))
      g.getExtension('WEBGL_lose_context')?.loseContext()
      return !/swiftshader|llvmpipe|softpipe|software|basic render|paravirtual/i.test(r)
    } catch {
      return false
    }
  })())
// is a string the engine itself or its address? base64 may contain slashes, so go by how gzip and wasm files begin
const B64 = /^(H4sI|AGFzb)/
const fail = (code, m) => Object.assign(Error('ogee: ' + m), { code })
const get = async u => {
  let r
  try {
    r = await fetch(u)
  } catch {
    throw fail('fetch', `cannot reach ${u}`)
  }
  if (!r.ok) throw fail('fetch', `${u} answered ${r.status}`)
  return r
}
// can this browser run Ogee at all? Chrome 91, Firefox 89, Safari 16.4 and newer
export const supported = () => {
  try {
    return WebAssembly.validate(
      Uint8Array.of(
        0,
        97,
        115,
        109,
        1,
        0,
        0,
        0,
        1,
        5,
        1,
        96,
        0,
        1,
        123,
        3,
        2,
        1,
        0,
        10,
        10,
        1,
        8,
        0,
        65,
        0,
        253,
        15,
        253,
        98,
        11,
      ),
    )
  } catch {
    return false
  }
}
const wasm = o =>
  (MOD ??= (async () => {
    if (!supported())
      throw fail('unsupported', 'this browser has no WebAssembly SIMD (needs Chrome 91, Firefox 89 or Safari 16.4)')
    let w = o.wasm ?? new URL('./ogee.wasm', import.meta.url)
    if (w instanceof WebAssembly.Module) return w
    if (typeof w === 'string' && B64.test(w)) w = Uint8Array.from(atob(w), c => c.charCodeAt())
    if (w[0] === 31)
      w = await new Response(new Blob([w]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    try {
      return await (w.buffer || w instanceof ArrayBuffer
        ? WebAssembly.compile(w)
        : WebAssembly.compileStreaming(get(w)).catch(async e => {
            if (e.code || /unsafe-eval|Content Security/i.test(e.message)) throw e
            return WebAssembly.compile(await (await get(w)).arrayBuffer())
          }))
    } catch (e) {
      throw /unsafe-eval|Content Security/i.test(e.message)
        ? fail('csp', "the page's Content-Security-Policy blocks WebAssembly: add 'wasm-unsafe-eval' to script-src")
        : e
    }
  })().catch(e => {
    MOD = undefined
    throw e
  })) // a failed download can be retried
// worker mode: identical scene, zero main-thread work. pick/stats become promises; on/host/draw are not available
const remote = async (cv, src, o) => {
  const w = new Worker(url(o), { type: 'module' }),
    off = cv.transferControlToOffscreen(),
    box = () => {
      const r = cv.getBoundingClientRect()
      return [r.width, r.height]
    },
    q = new Map()
  let id = 0
  if (typeof src === 'string') {
    if (/^\S+\.ogb(\?\S*)?$/.test(src)) src = new URL(src, document.baseURI).href
    else {
      const c = o.compile ?? (await import(/* @vite-ignore */ o.compiler ?? './compile.js')).compile,
        r = c(src, o)
      if (r.errs.length) throw Object.assign(Error('ogee: ' + JSON.stringify(r.errs)), { errs: r.errs })
      src = r.bin
    }
  }
  const { on, worker, compile, compiler, track, ...p } = o
  if (typeof p.wasm === 'string' && !B64.test(p.wasm)) p.wasm = new URL(p.wasm, document.baseURI).href
  const post = (m, ...a) => {
      w.postMessage({ m, a })
    },
    call = (m, ...a) =>
      new Promise(r => {
        q.set(++id, r)
        w.postMessage({ m, a, id })
      }),
    ac = new AbortController(),
    L = (t, e, f) => t.addEventListener(e, f, { signal: ac.signal, passive: true })
  const ready = new Promise((ok, no) => {
    w.onerror = e => no(Error('ogee worker: ' + (e.message || 'failed to start')))
    w.onmessage = ({ data: d }) => {
      if (d.id) (q.get(d.id)?.(d.r), q.delete(d.id))
      else if (d.err) no(Object.assign(Error(d.err), { code: d.code }))
      else ok(d)
    }
  })
  w.postMessage(
    {
      ogee: 1,
      cv: off,
      src,
      o: {
        ...p,
        backend: p.backend ?? 'cpu',
        css: box(),
        dpr: p.dpr ?? Math.min(devicePixelRatio || 1, 1.5),
        reduced: p.reduced ?? matchMedia('(prefers-reduced-motion:reduce)').matches,
      },
    },
    [off],
  )
  const d = await ready,
    h = k => k in d.vars,
    RO = new ResizeObserver(() => post('_css', box())),
    IO = new IntersectionObserver(e => post('_vis', e.at(-1).isIntersecting && !document.hidden))
  RO.observe(cv)
  IO.observe(cv)
  L(document, 'visibilitychange', () => post('_vis', !document.hidden))
  if (h('mx') || h('my'))
    L(o.track ?? cv, 'pointermove', e => {
      const r = cv.getBoundingClientRect()
      post('_ptr', ((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2)
    })
  if (h('dn')) {
    L(cv, 'pointerdown', () => post('set', 'dn', 1))
    L(globalThis, 'pointerup', () => post('set', 'dn', 0))
  }
  if (h('sc')) {
    const f = () => {
      const e = document.scrollingElement
      post('set', 'sc', e.scrollTop / Math.max(1, e.scrollHeight - e.clientHeight))
    }
    L(globalThis, 'scroll', f)
    f()
  }
  const S = {
    backend: 'worker:' + d.backend,
    nodes: d.nodes,
    vars: d.vars,
    cv,
    pick: (x, y) => call('pick', x, y),
    stats: () => call('_stats'),
    stop() {
      ac.abort()
      RO.disconnect()
      IO.disconnect()
      w.terminate()
    },
  }
  for (const m of ['set', 'hide', 'play', 'pause']) S[m] = (...a) => (post(m, ...a), S)
  return S
}
// band helper: a second kernel holding the same scene, drawing only some tile rows. Used by the pool below
const helper = d => {
  const x = new WebAssembly.Instance(d.mod, {}).exports,
    mem = x.memory,
    p = x.alloc(d.src.length + 16)
  new Uint8Array(mem.buffer).set(d.src, p)
  x.load(p, d.src.length)
  let W = 0,
    H = 0,
    fb = 0
  const NP = x.info(1),
    NS = x.info(12),
    nd = i => new Uint32Array(mem.buffer, NP + i * NS, NS / 4)
  return m => {
    const T = performance.now()
    if (m.w !== W || m.h !== H) {
      W = m.w
      H = m.h
      fb = x.size(W, H)
    }
    x.band(m.a, m.b)
    const V = x.vars()
    new Float32Array(mem.buffer, V, 64).set(m.v)
    for (const [i, h] of m.hosts) new Float32Array(mem.buffer, nd(i)[50], h.length).set(h)
    for (const [i, f] of m.flags) {
      const d = nd(i)
      d[47] = (d[47] & ~16) | f
      x.dirty()
    }
    let r = null,
      buf = m.buf
    if (x.tick(m.t) | m.force) {
      const q = x.draw(),
        [a, b, c, e] = new Int32Array(mem.buffer, q, 4)
      if (c > a) {
        const w = c - a,
          h = e - b,
          n = w * h * 4
        if (!buf || buf.byteLength !== n) buf = new ArrayBuffer(n)
        const o = new Uint8Array(buf),
          s = new Uint8Array(mem.buffer, fb, W * H * 4)
        if (w === W) o.set(s.subarray(b * W * 4, e * W * 4))
        else for (let y = 0; y < h; y++) o.set(s.subarray(((b + y) * W + a) * 4, ((b + y) * W + c) * 4), y * w * 4)
        r = [a, b, w, h]
      }
    }
    postMessage({ r, buf, ms: performance.now() - T }, buf ? [buf] : [])
  }
}
const url = o =>
  typeof o.worker === 'string' || o.worker instanceof URL
    ? o.worker
    : SELF
      ? (OWN ??= SELF.src || URL.createObjectURL(new Blob([SELF.textContent], { type: 'text/javascript' })))
      : new URL('./ogee.js', import.meta.url)
if (globalThis.WorkerGlobalScope && globalThis instanceof WorkerGlobalScope) {
  let S, B
  addEventListener('message', async ({ data: d }) => {
    if (d.band) {
      B = helper(d)
      postMessage({ ok: 1 })
    } else if (B) B(d)
    else if (d.ogee) {
      try {
        S = await ogee(d.cv, d.src, d.o)
        postMessage({ backend: S.backend, nodes: S.nodes, vars: S.vars })
      } catch (e) {
        postMessage({ err: e.message, code: e.code })
      }
    } else if (S) {
      const r = S[d.m](...d.a)
      if (d.id) postMessage({ id: d.id, r })
    }
  })
}
export async function ogee(cv, src, o = {}) {
  if (o.worker && globalThis.OffscreenCanvas && cv.transferControlToOffscreen && globalThis.document)
    return remote(cv, src, o)
  const mod = await wasm(o)
  if (typeof src === 'string') {
    if (/^\S+\.ogb(\?\S*)?$/.test(src)) src = new Uint8Array(await (await get(src)).arrayBuffer())
    else {
      const c = o.compile ?? (await import(/* @vite-ignore */ o.compiler ?? './compile.js')).compile,
        r = c(src, o)
      if (r.errs.length) throw Object.assign(Error('ogee: ' + JSON.stringify(r.errs)), { errs: r.errs })
      src = r.bin
    }
  }
  src = new Uint8Array(src.buffer ?? src, src.byteOffset ?? 0, src.byteLength)
  const raw = src.slice()
  const x = (await WebAssembly.instantiate(mod, {})).exports,
    mem = x.memory,
    p = x.alloc(src.length + 16)
  new Uint8Array(mem.buffer).set(src, p)
  {
    const e = x.load(p, src.length)
    if (e < 0)
      throw e === -2
        ? fail('version', 'this .ogb was built by a different Ogee version: rebuild it with the version you ship')
        : fail('binary', 'this is not a valid .ogb file')
  }
  const F = (p, n) => new Float32Array(mem.buffer, p, n),
    U = (p, n) => new Uint32Array(mem.buffer, p, n),
    info = x.info
  // trailing name tables
  let q = info(24)
  const B = new Uint8Array(mem.buffer),
    rv = () => {
      let r = 0,
        s = 0,
        b
      do {
        b = B[q++]
        r |= (b & 127) << s
        s += 7
      } while (b & 128)
      return r
    },
    tab = () => {
      const m = {}
      for (let n = rv(); n--;) {
        const i = rv(),
          l = rv()
        m[new TextDecoder().decode(B.slice(q, q + l))] = i
        q += l
      }
      return m
    }
  const nodes = tab(),
    vars = tab(),
    NP = info(1),
    NS = info(12),
    dyn = info(18),
    node = i => U(NP + i * NS, NS / 4),
    HN = [] // u32 view: 45 n, 46 base, 47 flags, 50 host ptr
  for (let i = 0; i < info(6); i++) if (node(i)[47] & 2) HN.push(i)
  let G = null,
    ctx = null,
    img = null,
    W = 0,
    H = 0,
    fb = 0,
    sc = 1,
    be = o.backend ?? 'auto'
  if (be === 'auto' && !hw()) be = 'cpu'
  if (be !== 'cpu') {
    G = gpu(cv, x, o, be === 'auto')
    if (!G && be === 'gpu') throw Error('ogee: no WebGL2')
  }
  if (!G) ctx = cv.getContext('2d', { alpha: F(info(0), 33)[32] === 3, desynchronized: !!o.desync })
  let lost = 0
  const S = {
    backend: G ? 'gpu' : 'cpu',
    get cores() {
      return P ? P.ws.length : 1
    },
    nodes,
    vars,
    x,
    cv,
    t: o.t ?? 0,
    speed: 1,
    fps: o.fps ?? 60,
    stats: { ms: 0, frames: 0, skipped: 0, scale: 1, draws: 0 },
    on: o.on ?? null,
  }
  const css = () => {
    if (o.css) return o.css
    const r = cv.getBoundingClientRect()
    return [r.width || cv.width, r.height || cv.height]
  }
  let cw = 0,
    ch = 0
  const fit = () => {
    const d = o.dpr ?? Math.min(globalThis.devicePixelRatio || 1, G ? 2 : 1.5),
      w = o.width ?? Math.max(1, Math.round(cw * d * sc)),
      h = o.height ?? Math.max(1, Math.round(ch * d * sc))
    if (w === W && h === H) return
    W = w
    H = h
    cv.width = w
    cv.height = h
    fb = x.size(w, h)
    img = null
    S.stats.scale = sc
    if ('asp' in vars) S.set('asp', cw / ch)
  }
  S.set = (k, v) => {
    const i = vars[k]
    if (i === undefined) throw Error(`ogee: no var "${k}" (have: ${Object.keys(vars)})`)
    const a = F(x.vars(), 64)
    if (a[i] !== v) {
      a[i] = v
      wake()
    }
    return S
  }
  S.host = k => {
    const i = nodes[k]
    if (i === undefined) throw Error(`ogee: no node "${k}" (have: ${Object.keys(nodes)})`)
    const d = node(i)
    if (!d[50]) throw Error(`ogee: "${k}" is not declared host`)
    const n = d[45],
      s = (n + 3) & ~3,
      at = d[50],
      o = { n }
    let b, v
    ;['x', 'y', 'z', 'rx', 'ry', 'rz', 'sx', 'sy', 'sz'].forEach((k, j) =>
      Object.defineProperty(o, k, {
        enumerable: true,
        get() {
          if (b !== mem.buffer) {
            b = mem.buffer
            v = []
            for (let q = 0; q < 9; q++) v.push(F(at + q * s * 4, n))
          }
          return v[j]
        },
      }),
    )
    wake()
    return o
  } // views refresh themselves when wasm memory grows, so a handle can be kept
  S.hide = (k, v = 1) => {
    const d = node(nodes[k])
    d[47] = v ? d[47] | 16 : d[47] & ~16
    flags.push([nodes[k], d[47] & 16])
    x.dirty()
    wake()
    return S
  }
  const byIdx = Object.fromEntries(Object.entries(nodes).map(([k, i]) => [i, k]))
  S.pick = (px, py) => {
    const g = G?.pause(1)
    if (g || P) x.tick(S.t)
    const a = Math.floor((px / cw) * W),
      b = Math.floor((py / ch) * H)
    let r = null
    if (a >= 0 && b >= 0 && a < W && b < H) {
      const id = U(x.ids(a, b), 1)[0]
      if (id) {
        const n = new Uint16Array(mem.buffer, info(11), info(5))[id - 1]
        r = { node: n, name: byIdx[n] ?? null, i: id - 1 - node(n)[46] }
      }
    }
    G?.pause(0)
    return r
  }
  // ---- pool: on several cores, k helpers draw horizontal bands of one frame. No shared memory, so no special HTTP headers
  const HC = globalThis.navigator?.hardwareConcurrency || 1,
    K = G || o.manual || !globalThis.Worker ? 1 : Math.min(o.cores ?? Math.min(HC, 4), HC, 8)
  let P = null,
    flags = []
  const pool = async () => {
    if (P !== null || K < 2) return
    P = 0
    try {
      const ws = await Promise.all(
        Array.from(
          { length: K },
          () =>
            new Promise((ok, no) => {
              const w = new Worker(url(o), { type: 'module' })
              w.onerror = e => {
                e.preventDefault?.()
                no(e)
              }
              w.onmessage = () => ok(w)
              w.postMessage({ band: 1, mod, src: raw })
            }),
        ),
      )
      if (!on) {
        ws.forEach(w => w.terminate())
        P = false
        return
      }
      flags = Object.values(nodes)
        .map(i => [i, node(i)[47] & 16])
        .filter(f => f[1])
      P = { ws, cut: null, bufs: [], busy: 0, done: null, n: 0 }
      ws.forEach((w, i) => {
        w.onmessage = ({ data: d }) => {
          P.got[i] = d
          if (!--P.busy) join()
        }
        w.onerror = () => {
          ws.forEach(w => w.terminate())
          P = false
          x.dirty()
          wake()
        }
      })
      cnt = 0
      ema = 0
      wake()
    } catch {
      P = false
    }
  }
  const post = (t, force) => {
    const rows = Math.ceil(H / 32)
    if (!P.cut || P.cut[K] !== rows) P.cut = Array.from({ length: K + 1 }, (_, i) => Math.round((rows * i) / K))
    P.at = performance.now()
    P.size = [W, H]
    P.busy = K
    P.got = []
    const v = F(x.vars(), 64).slice(),
      hosts = HN.map(i => {
        const d = node(i)
        return [i, F(d[50], ((d[45] + 3) & ~3) * 9).slice()]
      })
    P.ws.forEach((w, i) =>
      w.postMessage(
        { t, v, hosts, flags, w: W, h: H, a: P.cut[i], b: P.cut[i + 1], force, buf: P.bufs[i] },
        P.bufs[i] ? [P.bufs[i]] : [],
      ),
    )
    flags = []
    P.bufs = []
  }
  const join = () => {
    let any = 0
    const g = P.got,
      same = P.size[0] === W && P.size[1] === H
    g.forEach((d, i) => {
      if (d.r && same) {
        const [a, b, w, h] = d.r
        ctx.putImageData(new ImageData(new Uint8ClampedArray(d.buf), w, h), a, b)
        any = 1
      }
      P.bufs[i] = d.buf
    })
    if (!same) wake()
    const m = g.map(d => d.ms),
      top = Math.max(...m)
    P.done = any ? (S.stats.ms = performance.now() - P.at) : 0
    if (any) {
      S.stats.frames++
      S.stats.draws = 1
    } else S.stats.skipped++
    // move the cuts so every core finishes together
    if (any && ++P.n % 12 === 0 && top > (1.2 * m.reduce((a, b) => a + b)) / K) {
      const c = P.cut,
        R = c[K],
        per = []
      for (let i = 0; i < K; i++) for (let y = c[i]; y < c[i + 1]; y++) per.push(m[i] / (c[i + 1] - c[i]))
      const tot = per.reduce((a, b) => a + b),
        q = [0]
      let s = 0
      per.forEach((v, y) => {
        s += v
        if (q.length < K && s >= (tot * q.length) / K) q.push(Math.min(y + 1, R - (K - q.length)))
      })
      while (q.length < K) q.push(R - (K - q.length))
      q.push(R)
      for (let i = 1; i < K; i++) q[i] = Math.max(q[i], q[i - 1] + 1)
      P.cut = q
    }
    if (P.want) {
      P.want = 0
      wake(1)
    }
  }
  // returns ms spent on a changed frame, 0 if nothing changed, -1 if the pool is still drawing the previous one
  S.draw = t => {
    if (P?.busy) return -1
    if (lost) return 0
    fit()
    if (P) {
      if (t !== undefined) S.t = t
      const c = P.done
      post(S.t, S.force | 0)
      return c ?? -1
    }
    const a = performance.now()
    if (t !== undefined) S.t = t
    const r = x.tick(S.t)
    if (!r && !S.force) {
      S.stats.skipped++
      return 0
    }
    if (G) S.stats.draws = G.draw(S.t, W, H)
    else {
      const p = x.draw(),
        d = new Int32Array(mem.buffer, p, 4)
      if (d[2] > d[0]) {
        if (!img || img.data.buffer !== mem.buffer)
          img = new ImageData(new Uint8ClampedArray(mem.buffer, fb, W * H * 4), W, H)
        ctx.putImageData(img, 0, 0, d[0], d[1], d[2] - d[0], d[3] - d[1])
      }
    }
    S.stats.frames++
    return (S.stats.ms = performance.now() - a)
  }
  // ---- power governor: sleep when static/hidden, cap rate, trade resolution before dropping frames, sharpen when still
  const MIN = o.minScale ?? (G ? 0.5 : 0.45)
  let raf = 0,
    last = 0,
    vis = true,
    on = true,
    ema = 0,
    cnt = 0,
    still = 0,
    low = 0,
    late = 0, // several cores report a frame one step later: ignore the report of the sharpened one
    moving = dyn
  const RM = o.reduced ?? globalThis.matchMedia?.('(prefers-reduced-motion:reduce)').matches
  if (RM && !o.t) S.t = o.still ?? 1
  const next = () => {
      raf = requestAnimationFrame(loop)
    },
    loop = now => {
      raf = -1 // busy: set() and host() inside s.on must not start a second loop
      if (!vis || !on) {
        raf = 0
        return
      }
      const iv = 1000 / S.fps
      if (last && now - last < iv - 3) return next()
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
      const gap = last ? now - last : iv
      last = now
      if (!RM && S.speed) S.t += dt * S.speed
      S.on?.(S.t, dt)
      ease(dt)
      let c = S.draw()
      if (c < 0) {
        if (P?.busy) {
          P.want = 1
          raf = 0
        } else next()
        return
      }
      if (c && late) c = late = 0
      if (c) {
        const cost = G ? Math.max(c, gap > iv * 1.35 ? gap * 0.7 : 0) : c
        ema = cnt++ ? ema * 0.8 + cost * 0.2 : cost
        const lim = iv * 0.75
        if (P === null && K > 1 && cnt > 3 && ema > (o.cores ? 0 : 6))
          pool() // more cores first, fewer pixels second
        else if (o.adapt === false || P === 0) {
        } else if (cnt > (G ? 12 : 2) && ema > lim && sc > MIN) {
          sc = Math.max(MIN, sc * Math.max(0.6, Math.sqrt((iv * 0.5) / ema)))
          cnt = 0
        } else if (cnt > 90 && ema < iv * 0.25 && sc < 1) {
          sc = Math.min(1, sc * 1.12)
          cnt = 0
        }
        // still too slow at the smallest size: halve the frame rate rather than block the page
        else if (!G && cnt > 8 && ema > lim && sc <= MIN && S.fps > 15 && !o.fps) {
          S.fps /= 2
          cnt = 0
        }
      }
      if (c) {
        still = 0
        if (low) {
          sc = low
          low = 0
          cnt = 0
        }
      } else if (++still === 12 && sc < 1) {
        low = sc
        sc = 1
        if (P) late = 1
        else {
          S.force = 1
          S.draw()
          S.force = 0
        }
      }
      if ((moving && S.speed && !RM) || S.on || still < 14) next()
      else {
        last = 0
        raf = 0
      }
    }
  const wake = k => {
    if (!k) still = 0
    if (!raf && vis && on && !o.manual && !P?.want) next()
  }
  let tx = 0,
    ty = 0,
    cx_ = 0,
    cy_ = 0
  const ease = dt => {
    if (!('mx' in vars || 'my' in vars)) return
    const k = 1 - Math.exp(-dt * (o.ease ?? 10))
    cx_ += (tx - cx_) * k
    cy_ += (ty - cy_) * k
    if (Math.abs(tx - cx_) + Math.abs(ty - cy_) < 1e-3) {
      cx_ = tx
      cy_ = ty
    }
    'mx' in vars && S.set('mx', cx_)
    'my' in vars && S.set('my', cy_)
  }
  const ac = new AbortController(),
    L = (t, e, f, k) => t.addEventListener(e, f, { signal: ac.signal, passive: true, ...k })
  S.signal = ac.signal // aborted by stop(): pass it to addEventListener and nothing is left behind
  // the GPU can be taken away at any time (tab switches on phones, driver resets). Everything is rebuilt from the kernel's own memory
  if (G) {
    L(
      cv,
      'webglcontextlost',
      e => {
        e.preventDefault()
        lost = 1
      },
      { passive: false },
    )
    L(cv, 'webglcontextrestored', () => {
      G = gpu(cv, x, o, false)
      lost = 0
      x.dirty()
      wake()
    })
  }
  const dom = !!globalThis.document
  S._css = b => {
    ;[cw, ch] = o.css = b
    wake()
  }
  S._vis = v => {
    vis = v
    last = 0
    if (v) wake()
  }
  S._ptr = (x, y) => {
    tx = x
    ty = y
    wake()
  }
  S._stats = () => S.stats
  if (dom && ('mx' in vars || 'my' in vars))
    L(o.track ?? cv, 'pointermove', e => {
      const r = cv.getBoundingClientRect()
      tx = ((e.clientX - r.left) / r.width) * 2 - 1
      ty = 1 - ((e.clientY - r.top) / r.height) * 2
      wake()
    })
  if (dom && 'dn' in vars) {
    L(cv, 'pointerdown', () => S.set('dn', 1))
    L(globalThis, 'pointerup', () => S.set('dn', 0))
  }
  if (dom && 'sc' in vars) {
    const f = () => {
      const e = document.scrollingElement
      S.set('sc', e.scrollTop / Math.max(1, e.scrollHeight - e.clientHeight))
    }
    L(globalThis, 'scroll', f)
    f()
  }
  S.play = () => {
    on = true
    S.speed = S.speed || 1
    last = 0
    wake()
    return S
  }
  S.pause = () => {
    S.speed = 0
    return S
  }
  S.wake = wake
  S.stop = () => {
    on = false
    if (raf > 0) cancelAnimationFrame(raf)
    raf = 0
    ac.abort()
    P?.ws?.forEach(w => w.terminate())
    P = false
    RO?.disconnect()
    IO?.disconnect()
    G?.free()
  }
  ;[cw, ch] = css()
  const RO =
    globalThis.document &&
    new ResizeObserver(() => {
      ;[cw, ch] = css()
      wake()
    })
  RO?.observe(cv)
  const IO =
    globalThis.document &&
    new IntersectionObserver(e => {
      vis = e[e.length - 1].isIntersecting && !document.hidden
      last = 0
      if (vis) wake()
    })
  if (!o.manual && globalThis.document) {
    IO?.observe(cv)
    L(document, 'visibilitychange', () => {
      vis = !document.hidden
      last = 0
      if (vis) wake()
    })
  }
  navigator
    .getBattery?.()
    .then(b => {
      const f = () => {
        if (!o.fps) S.fps = !b.charging && b.level <= 0.2 ? 30 : 60
      }
      f()
      L(b, 'levelchange', f)
      L(b, 'chargingchange', f)
    })
    .catch(() => {})
  if (!o.manual) {
    const a = performance.now()
    S.draw()
    const c = performance.now() - a
    if (!G && o.adapt !== false && c > 70 * K) sc = Math.max(MIN, Math.sqrt((35 * K) / c))
    if (dyn && c > 12) pool()
    wake()
  } // a slow first frame picks the starting size
  return S
}
