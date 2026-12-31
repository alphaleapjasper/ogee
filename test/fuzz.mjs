// node test/fuzz.mjs [seconds] — corrupted .ogb files and random source must fail cleanly: never hang, never break the next scene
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
const run = b => {
  const x = new WebAssembly.Instance(mod, {}).exports,
    p = x.alloc(b.length + 16)
  new Uint8Array(x.memory.buffer).set(b, p)
  if (x.load(p, b.length) < 0) return 0
  x.size(96, 64)
  for (const t of [0, 0.5]) {
    x.tick(t)
    x.draw()
  }
  return 1
}
for (const b of bins) run(b) // undamaged scenes and one of each shape must simply work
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
  if (d > 3000) {
    slow++
    console.log('slow', d.toFixed(0), 'ms', Buffer.from(c).toString('base64'))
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
  console.log('FAIL: a corrupted file took more than 3 s')
  process.exit(1)
}
