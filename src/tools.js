// Agent tools: every function takes source text and returns plain data. CLI and MCP are thin wrappers.
import { readFileSync, existsSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { resolve, dirname } from 'node:path'
import { compile, open, png } from './node.js'
import { read } from './mesh.js'
const go = (r, w, h) => {
  const s = open(r.bin, w, h)
  if (r.vars.asp) new Float32Array(s.x.memory.buffer, s.x.vars(), 64)[r.vars.asp.i] = w / h
  return s
}
const meshAt = dir => f => {
  const p = resolve(dir, f)
  return existsSync(p) ? read(f, readFileSync(p)) : null
}
export const comp = (src, dir = '.', o = {}) => compile(src, { mesh: meshAt(dir), ...o })
export function check(src, dir) {
  const r = comp(src, dir)
  return r.errs.length
    ? { ok: false, errs: r.errs }
    : { ok: true, bytes: r.bin.length, ...r.info, labels: Object.keys(r.names), vars: Object.keys(r.vars) }
}
export function shot(src, { dir, times = [0], w = 800, h = 500, ss = 1 } = {}) {
  const r = comp(src, dir)
  if (r.errs.length) return { errs: r.errs }
  const s = go(r, w, h),
    c = Math.ceil(Math.sqrt(times.length)),
    rows = Math.ceil(times.length / c),
    out = new Uint8Array(w * c * h * rows * 4)
  times.forEach((t, i) => {
    s.frame(t)
    s.x.dirty()
    s.frame(t)
    const p = s.pixels(),
      ox = (i % c) * w,
      oy = ((i / c) | 0) * h
    for (let y = 0; y < h; y++) out.set(p.subarray(y * w * 4, (y + 1) * w * 4), ((oy + y) * w * c + ox) * 4)
  })
  return {
    png: png(out, w * c, h * rows),
    w: w * c,
    h: h * rows,
    layout: times.length > 1 ? `${c}x${rows} grid, left-to-right: t=${times.join(',')}` : undefined,
  }
}
// what is on screen, as text: lets an agent verify composition without looking at pixels
export function probe(src, { dir, times = [0], w = 400, h = 250, map = false } = {}) {
  const r = comp(src, dir)
  if (r.errs.length) return { ok: false, errs: r.errs }
  const s = go(r, w, h),
    nm = r.nodes.map(d => d.name || `${d.kind}@${d.line}`),
    frames = []
  const R = v => Math.round(v * 1000) / 1000
  for (const t of times) {
    s.frame(t)
    s.x.dirty()
    s.frame(t)
    const px = s.pixels().slice()
    let hi = 0,
      lo = 0,
      lum = 0
    for (let i = 0; i < px.length; i += 4) {
      const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]
      lum += l
      hi += Math.min(px[i], px[i + 1], px[i + 2]) >= 250
      lo += l < 6
    }
    const id = s.ids().slice(),
      own = s.own(),
      A = r.nodes.map(() => ({ n: 0, x0: w, y0: h, x1: 0, y1: 0, s: new Set(), r: 0, g: 0, b: 0 }))
    id.forEach((v, i) => {
      if (!v) return
      const a = A[own[v - 1]],
        x = i % w,
        y = (i / w) | 0
      a.n++
      a.s.add(v)
      a.x0 = Math.min(a.x0, x)
      a.x1 = Math.max(a.x1, x + 1)
      a.y0 = Math.min(a.y0, y)
      a.y1 = Math.max(a.y1, y + 1)
      a.r += px[4 * i]
      a.g += px[4 * i + 1]
      a.b += px[4 * i + 2]
    })
    const f = (p, n) => new Float32Array(s.x.memory.buffer, s.x.info(p), n),
      cam = f(0, 3),
      cr = f(20, 3),
      cu = f(21, 3),
      cf = f(22, 3),
      fx = f(23, 1)[0],
      bs = f(19, s.x.info(5) * 4),
      nodes = [],
      warn = []
    let base = 0
    const first = {}
    own.forEach((o, i) => (first[o] ??= i))
    r.nodes.forEach((d, i) => {
      if (!d.geo) return
      const a = A[i]
      if (a.n) {
        const o = {
          id: nm[i],
          cover: R(a.n / (w * h)),
          box: [a.x0 / w, a.y0 / h, a.x1 / w, a.y1 / h].map(R),
          color:
            '#' +
            [a.r, a.g, a.b]
              .map(v =>
                Math.round(v / a.n)
                  .toString(16)
                  .padStart(2, '0'),
              )
              .join(''),
        }
        if (d.n > 1) o.seen = `${a.s.size}/${d.n}`
        nodes.push(o)
        if (d.kind !== 'pln' && (a.x0 <= 1 || a.y0 <= 1 || a.x1 >= w - 1 || a.y1 >= h - 1) && d.n === 1)
          warn.push(`${nm[i]} touches the frame edge`)
        if (a.n / (w * h) < 0.0002) warn.push(`${nm[i]} is nearly invisible (${a.n} px of ${w * h})`)
      } else {
        const k = first[i] * 4,
          v = [0, 1, 2].map(c => bs[k + c] - cam[c]),
          D = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
          z = D(v, cf),
          x = (D(v, cr) * fx) / z,
          y = (D(v, cu) * fx) / z,
          q = (bs[k + 3] * fx) / z
        warn.push(
          `${nm[i]} not visible: ` +
            (z < 0
              ? 'behind the camera'
              : Math.abs(x) - q > w / 2 || Math.abs(y) - q > h / 2
                ? `off-screen ${Math.abs(x) - q > w / 2 ? (x > 0 ? 'right' : 'left') : y > 0 ? 'above' : 'below'}`
                : q < 0.3
                  ? 'too small'
                  : 'hidden behind other objects, faded out, or scaled to 0'),
        )
      }
    })
    nodes.sort((a, b) => b.cover - a.cover)
    if (hi / (w * h) > 0.35)
      warn.push(`${Math.round((hi / w / h) * 100)}% of pixels are blown out: lower sun i, sky i or tone exp`)
    if (lo / (w * h) > 0.7)
      warn.push(`${Math.round((lo / w / h) * 100)}% of pixels are near black: raise sun i / sky i, or add a disc`)
    const o = { t, brightness: R(lum / (w * h) / 255), nodes, warn }
    if (map) {
      const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
        gw = 48,
        gh = Math.round((48 * h) / w / 2)
      const key = {}
      o.map = [...Array(gh)].map((_, y) =>
        [...Array(gw)]
          .map((_, x) => {
            const v = id[Math.floor(((y + 0.5) / gh) * h) * w + Math.floor(((x + 0.5) / gw) * w)]
            if (!v) return '.'
            const k = own[v - 1],
              c = L[k % 52]
            key[c] = nm[k]
            return c
          })
          .join(''),
      )
      o.key = key
    }
    frames.push(o)
  }
  return { ok: true, bytes: r.bin.length, ...(frames.length === 1 ? frames[0] : { frames }) }
}
export function html(src, { dir, title = 'ogee', opts = {} } = {}) {
  const r = comp(src, dir)
  if (r.errs.length) return { errs: r.errs }
  const D = f => readFileSync(new URL('../dist/' + f, import.meta.url)),
    b = x => Buffer.from(x).toString('base64')
  return {
    html: `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>${title.replace(/[<&]/g, '')}</title><style>html,body{margin:0;height:100%;overflow:hidden}canvas{width:100%;height:100%;display:block;touch-action:none}</style><canvas id=c></canvas><script>${D(
      'ogee.iife.js',
    )
      .toString()
      .replace(
        /<\/script/g,
        '<\\/script',
      )}</script><script>Ogee.ogee(c,Uint8Array.from(atob("${b(r.bin)}"),c=>c.charCodeAt()),{wasm:"${b(gzipSync(D('ogee.wasm'), { level: 9 }))}",...${JSON.stringify(opts)}}).then(s=>window.scene=s)</script>`,
  }
}
export const opener = go
export const spec = () => readFileSync(new URL('../SPEC.md', import.meta.url), 'utf8')
