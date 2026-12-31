// node test/fuzz.mjs [seconds] — corrupted .ogb files and random source must fail cleanly: never hang, never break the next scene
import { Worker } from 'node:worker_threads'
import { compile } from '../src/compile.js'
import { readFileSync, readdirSync } from 'node:fs'
const E = new URL('../examples/', import.meta.url),
  SEC = +(process.argv[2] || 15),
  mod = new WebAssembly.Module(readFileSync(process.env.OGEE_WASM ?? new URL('../dist/ogee.wasm', import.meta.url)))
const files = [
    ...readdirSync(E)
      .filter(f => f.endsWith('.og'))
      .map(f => f),
    ...readdirSync(new URL('showcase/', E))
      .filter(f => f.endsWith('.og'))
      .map(f => 'showcase/' + f),
  ],
  src = files.map(f => readFileSync(new URL(f, E), 'utf8')),
  KINDS =
    'box 1 1 1 bev .1\nbox 1\npln 2\nsph 1\ncyl 1 1 .4 bev .1\ncone 1 1 bev .1\ncap .3 1\ntor 1 .2\nlathe 0,0 1,0 1,1 0,1 smooth\nlathe 0,0 1,0 1,1 0,1 bev .1\ntube 0,0,0 1,1,0 2,0,0 rad .1 closed\ntube 0,0,0 0,0,0 1,1,0 2,0,0 rad .1\next 0,0 1,0 1,1 .5,.5 0,1 depth .3 bev .1\ntext "OGEE&#" 1 rad .1\nblob res 48\n+ sph 1\n- box 1 1 1 at .5 0 0 rd .1\n& cyl 1 2 mir',
  bins = [...src, KINDS].map(s => compile(s).bin).filter(b => b && b.length < 4000)
let seed = +(process.argv[3] || 1)
const R = n => {
  seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d)
  seed = Math.imul(seed ^ (seed >>> 12), 0x297a2d39)
  seed ^= seed >>> 15
  return (seed >>> 0) % n
}
let n = 0,
  rejected = 0,
  trapped = 0,
  ran = 0,
  slow = 0,
  worst = 0,
  errs = 0
const T0 = performance.now()
let objects = 0 // in the scene that ran last
// watchdog: a file or source that never finishes would block this thread for good, so another thread names it and ends the run
const seen = new Int32Array(new SharedArrayBuffer(12)),
  held = new Uint8Array(new SharedArrayBuffer(1 << 20))
const dog = new Worker(
  `const { workerData: { seen, held } } = require('worker_threads')
  let last = -1, since = Date.now()
  setInterval(() => {
    const n = Atomics.load(seen, 0)
    if (n !== last) return (last = n), (since = Date.now())
    if (!seen[1] || Date.now() - since < 60000 + seen[2] * 2) return
    require('fs').writeSync(1, 'FAIL: no end after ' + (60 + seen[2] / 500) + ' s: ' + Buffer.from(held.slice(0, seen[1])).toString('base64') + '\\n')
    process.kill(process.pid, 'SIGKILL')
  }, 1000)`,
  { eval: true, workerData: { seen, held } },
)
dog.unref()
const hold = b => {
  held.set(b.subarray(0, held.length))
  seen[1] = Math.min(b.length, held.length)
  seen[2] = 0
  Atomics.add(seen, 0, 1)
}
const run = b => {
  hold(b)
  try {
    return draw(b)
  } finally {
    seen[1] = 0
  }
}
const draw = b => {
  objects = 0
  const x = new WebAssembly.Instance(mod, {}).exports,
    p = x.alloc(b.length + 16)
  new Uint8Array(x.memory.buffer).set(b, p)
  if (x.load(p, b.length) < 0) return 0
  objects = seen[2] = x.info(5)
  if (objects > 100000) return (x.size(96, 64), x.tick(0), 1) // correct, but drawing so many shapes takes minutes
  x.size(96, 64)
  for (const t of [0, 0.5]) {
    x.tick(t)
    x.draw()
  }
  return 1
}
// files that once reached memory they should not have
for (const f of readdirSync(new URL('corpus/', import.meta.url)))
  run(new Uint8Array(readFileSync(new URL('corpus/' + f, import.meta.url))))
for (const b of bins) run(b) // undamaged scenes and one of each shape must simply work
// the compiler allows blobs up to resolution 96. A file that asks for 400 once kept the kernel busy for 11 s: it must get the mesh of 96
{
  const varint = v => (v > 127 ? [(v & 127) | 128, ...varint(Math.floor(v / 128))] : [v])
  const blob = r => [...compile(`blob res ${r}\n+ sph 1\n+ sph .5 at 1 0 0`).bin]
  const file = blob(48)
  const at = file.findIndex((v, i) => v !== blob(49)[i])
  const size = varint(48 * 4000)
  if (size.some((v, i) => file[at + i] !== v)) throw Error('the binary layout changed: update this test')
  const vertices = b => {
    const x = new WebAssembly.Instance(mod, {}).exports,
      p = x.alloc(b.length + 16)
    new Uint8Array(x.memory.buffer).set(b, p)
    return x.load(p, b.length) < 0 ? -1 : new Uint32Array(x.memory.buffer, x.info(3), 5)[3]
  }
  const most = vertices(blob(96))
  const got = vertices([...file.slice(0, at), ...varint(400 * 4000), ...file.slice(at + size.length)])
  if (most < 1000 || got !== most) {
    console.log(`FAIL: blob resolution is not capped (${got} vertices, expected ${most})`)
    process.exit(1)
  }
}
while (performance.now() - T0 < SEC * 700) {
  const b = bins[R(bins.length)].slice()
  let c = b
  const k = R(4)
  if (k === 0) for (let i = 1 + R(6); i--;) b[3 + R(b.length - 3)] = R(256)
  else if (k === 1) c = b.slice(0, 3 + R(b.length - 3))
  else if (k === 2) {
    const a = 3 + R(b.length - 3),
      l = R(24)
    c = new Uint8Array([...b.slice(0, a), ...b.slice(a + l)])
  } else {
    const a = 3 + R(b.length - 3)
    c = new Uint8Array([...b.slice(0, a), ...Array.from({ length: 1 + R(8) }, () => R(256)), ...b.slice(a)])
  }
  const t = performance.now()
  try {
    run(c) ? ran++ : rejected++
  } catch (e) {
    if (!(e instanceof WebAssembly.RuntimeError || e instanceof RangeError)) throw e
    trapped++
    if (process.env.TRAPS)
      console.log(
        e.stack
          .split('\n')
          .slice(0, 5)
          .map(s => s.trim().replace(/ \(.*/, ''))
          .join(' <- '),
        Buffer.from(c).toString('base64'),
      )
  }
  const d = performance.now() - t
  if (d > worst) worst = d
  // A damaged file can still be a valid, huge scene, which may take its time. What it must not do is hang on little:
  // 3 s for any file, plus 2 ms for every object it really contains: enough to fill the whole shadow map with it in both frames
  if (d > 3000 + objects * 2) {
    slow++
    console.log('slow', d.toFixed(0), 'ms', objects, 'objects', Buffer.from(c).toString('base64'))
  }
  n++
}
// source fuzz: any text yields either a binary that loads or a list of errors, never an exception
const words = src.join('\n').split(/\s+/)
let m = 0,
  bugs = 0
while (performance.now() - T0 < SEC * 1000) {
  let s = src[R(src.length)].split('\n')
  for (let i = 1 + R(5); i--;) {
    const l = R(s.length),
      w = s[l].split(' ')
    w[R(w.length)] = R(3) ? words[R(words.length)] : ['', '-', '(', '1e9', 'nan', '"', '99999', '#12'][R(8)]
    s[l] = w.join(' ')
  }
  s = s.join('\n')
  let r
  hold(new TextEncoder().encode(s))
  try {
    r = compile(s)
  } catch (e) {
    console.log('compiler threw', e.stack.slice(0, 300), '\n', s.slice(0, 400))
    process.exit(1)
  }
  const bug = r.errs.find(e => e.code === 'internal')
  if (bug) {
    console.log('compiler bug', JSON.stringify(bug), s.split('\n')[bug.line - 1])
    bugs++
    if (bugs > 12) process.exit(1)
  }
  if (r.errs.length) errs++
  else if (r.bin.length < 3000 && r.nodes.reduce((a, d) => a + d.n, 0) < 4000) {
    const x = new WebAssembly.Instance(mod, {}).exports,
      p = x.alloc(r.bin.length + 16)
    new Uint8Array(x.memory.buffer).set(r.bin, p)
    if (x.load(p, r.bin.length) < 0) {
      console.log('kernel rejects what the compiler accepts:\n' + s.slice(0, 1500))
      process.exit(1)
    }
  }
  m++
}
console.log(
  `binaries ${n}: rejected ${rejected}, still valid ${ran}, trapped safely ${trapped}, slowest ${worst.toFixed(0)} ms | sources ${m}: ${errs} with errors, 0 exceptions`,
)
if (process.env.OGEE_WASM && trapped) {
  console.log('FAIL: the checked kernel trapped (TRAPS=1 shows where)')
  process.exit(1)
}
if (bugs) process.exit(1)
if (slow) {
  console.log('FAIL: a corrupted file took far longer than its size explains')
  process.exit(1)
}
