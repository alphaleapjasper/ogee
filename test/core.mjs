// node test/core.mjs — no dependencies, no browser
import { compile, open } from '../src/node.js'
import { readFileSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
let ok = 0,
  bad = 0
const T = (n, c, x = '') => {
  c ? ok++ : (bad++, console.log('FAIL', n, x))
}
const E = new URL('../examples/', import.meta.url),
  ex = [...readdirSync(E), ...readdirSync(new URL('showcase/', E)).map(f => 'showcase/' + f)].filter(f =>
    f.endsWith('.og'),
  )
// 1. motion VM vs reference maths: read instance x translation back from the kernel
const val = (e, t = 1.3, i = 0, n = 8) => {
  const r = compile(`var q 2.5\nsph 1 n ${n} pos ${e} 0 0`)
  if (r.errs.length) return r.errs[0].msg
  const s = open(r.bin, 64, 64)
  s.x.tick(t)
  return new Float32Array(s.x.memory.buffer, s.x.info(2) + i * 64, 4)[3]
}
const h = x => {
  const f = new Float32Array([x]),
    k = new Uint32Array(f.buffer)
  let u = k[0]
  u = Math.imul(u ^ (u >>> 16), 0x45d9f3b)
  u = Math.imul(u ^ (u >>> 16), 0x45d9f3b)
  u ^= u >>> 16
  return (u >>> 8) / 16777216
}
for (const [e, f] of Object.entries({
  'sin(t)': t => Math.sin(t),
  'cos(t*7.1)': t => Math.cos(t * 7.1),
  'sqrt(t)+t^3': t => Math.sqrt(t) + t ** 3,
  't%0.5': t => t % 0.5,
  'exp(-t)*4': t => Math.exp(-t) * 4,
  'log(t)': t => Math.log(t),
  'hash(t)': t => h(Math.fround(t)),
  'clamp(t,0,1)-mix(1,3,.25)': () => 1 - 1.5,
  'if(t-1,7,9)': () => 7,
  'if(t<1,7,9)': () => 9,
  'atan(t,-1)': t => Math.atan2(t, -1),
  'q*t': t => 2.5 * t,
  'smooth(0,2,t)': t => {
    const x = t / 2
    return x * x * (3 - 2 * x)
  },
  'key(t,0,0,2,10)': t => {
    const u = t / 2
    return 10 * u ** 3 * (u * (u * 6 - 15) + 10)
  },
  'keyl(t,0,1,1,3,2,0)': t => 3 - 3 * (t - 1),
  'keyh(t,0,1,1,3,2,0)': () => 3,
  'abs(-t)+floor(t)+fract(t)+sign(-t)': t => t + 1 + 0.3 - 1,
  'tri(t)': t => Math.abs(0.3 * 2 - 1),
  'osc(t)': t => 0.5 + 0.5 * Math.sin(2 * Math.PI * t),
  'min(t,max(.2,.9))': () => 0.9,
  '-t-2*-3': t => -t + 6,
  '2^3^0': () => 2,
  '10-3-2': () => 5,
  'step(1,t)+pow(t,2)': t => 1 + t * t,
}))
  T('vm ' + e, Math.abs(val(e) - f(1.3)) < 2e-3 * Math.max(1, Math.abs(f(1.3))), [val(e), f(1.3)])
for (const i of [0, 3, 7]) T('vm i', Math.abs(val('sin(i)+i/n', 0, i) - (Math.sin(i) + i / 8)) < 1e-4)
// whole-number maths must be exact: scenes index grids with mod(i,k) and floor(i/k)
{
  let wrong = 0
  const all = (e, n) => {
    const s = open(compile(`sph 1 n ${n} pos ${e} 0 0`).bin, 64, 64)
    s.x.tick(0)
    const f = new Float32Array(s.x.memory.buffer, s.x.info(2), n * 16)
    return i => f[16 * i + 3]
  }
  for (let k = 1; k <= 130; k++) {
    const a = all(`mod(i,${k})`, 1000),
      b = all(`floor(i/${k})`, 1000)
    for (let i = 0; i < 1000; i++) wrong += (a(i) !== i % k) + (b(i) !== Math.floor(i / k))
  }
  T('integer mod and floor division', wrong === 0, wrong)
}
// a value used many times is computed once: size stays linear, results stay equal, over-long input is an error and never a silent cut
{
  const deep = n =>
      'let a0 sin(t+i)\n' + Array.from({ length: n }, (_, k) => `let a${k + 1} a${k}*a${k}*.5+a${k}*.3`).join('\n'),
    r = compile(deep(30) + '\nsph 1 n 8 pos a30 a30 a30 col hsl(a30,.5,.5)')
  let v = Math.sin(1.3 + 3)
  for (let k = 0; k < 30; k++) v = v * v * 0.5 + v * 0.3
  const s = open(r.bin, 64, 64)
  s.x.tick(1.3)
  const f = new Float32Array(s.x.memory.buffer, s.x.info(2), 8 * 16)
  T('30 nested lets stay small', r.bin.length < 700, r.bin.length)
  T('  and evaluate correctly', Math.abs(f[3 * 16 + 3] - v) < 1e-5, [f[3 * 16 + 3], v])
  const long = compile('sph 1 pos ' + Array.from({ length: 2500 }, (_, k) => `sin(t*${k}.5)`).join('+') + ' 0 0')
  T('too long is an error', long.errs[0]?.code === 'limit', JSON.stringify(long.errs))
  T('too many blob parts is an error', compile('blob\n' + '+ sph 1\n'.repeat(70)).errs[0]?.code === 'limit')
}
// children follow their parent's pos, rot and scl, not the parent's shape size
{
  const f = src => {
    const s = open(compile(src).bin, 64, 64)
    s.x.tick(0)
    const a = new Float32Array(s.x.memory.buffer, s.x.info(2), 32),
      o = s.own()
    return [...a].slice(16 * [...o].indexOf(1), 16 * [...o].indexOf(1) + 12)
  }
  const a = f('q: box 30 .4 1 scl 2\nsph .5 in q pos 1 1 0'),
    b = f('q: box 30 .4 1 bev .05 scl 2\nsph .5 in q pos 1 1 0')
  T('child ignores parent dimensions', a.every((v, i) => Math.abs(v - b[i]) < 1e-5) && Math.abs(a[3] - 2) < 1e-5, [
    a,
    b,
  ])
}
// bands drawn by separate kernels join into exactly the full picture
for (const f of ['town.og', 'showcase/voxels.og', 'showcase/donut.og']) {
  const bin = compile(readFileSync(new URL(f, E), 'utf8')).bin,
    W = 320,
    H = 200,
    one = open(bin, W, H),
    k = [open(bin, W, H), open(bin, W, H)]
  let d = 0
  for (const t of [0, 0.4, 0.5]) {
    one.frame(t)
    const A = one.pixels()
    k.forEach((s, i) => {
      s.x.band(i * 3, i ? 7 : 3)
      s.frame(t)
      const B = s.pixels(),
        a = i * 96 * W * 4,
        b = (i ? H : 96) * W * 4
      for (let j = a; j < b; j++) d += A[j] !== B[j]
    })
  }
  T('bands equal one picture ' + f, d === 0, d)
}
// all four detail levels of a shape are the same size
for (const e of [
  'box 1 1 1 bev .1',
  'box 1 2 3',
  'cyl .5 1 .3 bev .1',
  'cone .5 1 bev .05',
  'cap .3 1',
  'tor 1 .2',
  'sph 1',
  'lathe 0,0 1,0 1,1 0,1 bev .1',
  'tube 0,0,0 1,1,0 2,0,0 rad .1',
  'ext 0,0 1,0 1,1 0,1 depth .3 bev .05',
]) {
  const x = open(compile(e).bin, 64, 64).x,
    I = x.info,
    b = [0, 1, 2, 3].map(l => {
      const m = new Uint32Array(x.memory.buffer, I(3) + l * 20, 5),
        P = new Float32Array(x.memory.buffer, m[0], m[3] * 4)
      return [0, 1, 2].flatMap(k => {
        let a = 9,
          c = -9
        for (let i = 0; i < m[3]; i++) {
          a = Math.min(a, P[4 * i + k])
          c = Math.max(c, P[4 * i + k])
        }
        return [a, c]
      })
    }),
    d = Math.max(...b.flatMap(v => v.map((q, i) => Math.abs(q - b[0][i]))))
  T('detail levels agree: ' + e, d < 0.09, b)
}
// a scene in which everything has size 0, and a path with a number after z, once caused endless loops. Run in a child process, so that it can fail
for (const src of [
  'sph 1 scl 0',
  'sph 1 scl t',
  'box 1 n 5 scl 0',
  'sph 1 pos 0 0 1e9 scl 0',
  'sph 1 scl 1e-30',
  'ext "M0 0L1 0L1 1z 9 0" depth .1\nsph 1',
]) {
  const code = `import{compile,open}from${JSON.stringify(new URL('../src/node.js', import.meta.url).href)};const r=compile(${JSON.stringify(src)});if(!r.errs.length){const s=open(r.bin,64,64);s.frame(0);s.frame(1)}`
  T(
    'comes to an end: ' + src,
    spawnSync(process.execPath, ['--input-type=module', '-e', code], { timeout: 10000 }).status === 0,
  )
}
// an embedded engine must be told from an address whatever its bytes: base64 may contain a slash early on
{
  const m = readFileSync(new URL('../src/ogee.js', import.meta.url), 'utf8').match(/\/\^\(H4sI[^/]*\//)
  const is = m && new RegExp(m[0].slice(1, -1))
  const raw = readFileSync(new URL('../dist/ogee.wasm', import.meta.url))
  T(
    'embedded engine is recognised, addresses are not',
    is &&
      [raw, gzipSync(raw, { level: 9 }), gzipSync(raw, { level: 1 })].every(b => is.test(b.toString('base64'))) &&
      !['./ogee.wasm', '/ogee.wasm', 'https://x.y/ogee.wasm', 'ogee.wasm'].some(u => is.test(u)),
  )
}
// an instance whose maths goes wrong is not drawn, and does not harm the others
{
  const shot = src => {
    const s = open(compile(src).bin, 160, 100)
    s.frame(0)
    return Buffer.from(s.pixels())
  }
  const scene = 'cam 0 1 6 at 0 0 0\nsph .5 #e43\npln 9 pos 0 -1 0\n'
  const good = shot(scene + 'box 1 #28f n 3 pos i*2-2 0 0 scl if(abs(i-1)-.5,1,0)')
  T(
    'an infinite size hides that instance only',
    good.equals(shot(scene + 'box 1 #28f n 3 pos i*2-2 0 0 scl if(abs(i-1)-.5,1,exp(80+i)*exp(80+i))')),
  )
  T(
    'a constant beyond the number range is an error',
    compile('sph 1 pos exp(200)*exp(200) 0 0').errs[0]?.code === 'nan',
  )
}
// 2. diagnostics: every error carries line, code, message; common slips carry a fix
for (const [s, c, f] of [
  ['shp 1', 'stmt', 'sph'],
  ['sph 1 gld', 'token'],
  ['mat gold #fc6\nsph 1 gol', 'token', 'gold'],
  ['sph 1 pos sin(t 0 0', 'paren'],
  ['sph 1 pos 0 sinn(t) 0', 'fn', 'sin'],
  ['sph 1 pos 0 0', 'args'],
  ['sph t', 'const'],
  ['sph 1 in arm', 'parent'],
  ['', 'empty'],
  ['+ sph 1', 'blob'],
  ['mat a #fff', 'reserved'],
  ['a: grp\nsph 1', 'reserved', 'rename'],
  ['let t 1\nsph 1', 'reserved'],
  ['mat q #fff r\nsph 1', 'args'],
  ['cam 0 1\nsph 1', 'args'],
  ['q:\nsph 1', 'args'],
  ['sph 1 pos foo 0 0', 'name'],
  ['box 1 #12', 'color'],
  ['sph 1 pos key(t,0,1) 0 0', 'args'],
  ['sph 1 pos key(t,1,0,0,1) 0 0', 'order'],
  ['def x w\nsph w', 'end'],
  ['sph 1 n 0', 'range'],
  ['let a1 a1+1\nsph 1 pos a1 0 0', 'cycle'],
]) {
  const r = compile(s)
  T(
    'err ' + JSON.stringify(s),
    r.errs[0]?.code === c && r.errs[0].line >= 0 && (!f || r.errs.some(e => e.fix?.includes(f))),
    JSON.stringify(r.errs),
  )
}
// 3. incremental redraw === full redraw, bit exact, over motion
for (const f of ex) {
  const r = compile(readFileSync(new URL(f, E), 'utf8'))
  T('compiles ' + f, !r.errs.length, JSON.stringify(r.errs))
  if (r.errs.length) continue
  const s = open(r.bin, 333, 250)
  s.frame(0)
  let worst = 0,
    partial = 0
  for (let k = 1; k <= 12; k++) {
    const d = s.frame(k * 0.07)
    if (d[2] - d[0] < 333 || d[3] - d[1] < 250) partial++
    const a = s.pixels().slice()
    s.x.dirty()
    s.frame(k * 0.07)
    const b = s.pixels()
    for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]))
  }
  T('incremental ' + f, worst === 0, 'max channel diff ' + worst)
  console.log('  ', f.padEnd(14), partial + '/12 frames redrew only part of the canvas')
}
// 4. static scene does no work after the first frame; picking returns what is on screen
{
  const s = open(compile('sph 1 #f00').bin, 200, 200)
  s.frame(0)
  T('idle tick', s.x.tick(5) === 0)
  T('pick hit', s.ids(100, 100) === 0)
  T('pick miss', s.ids(2, 2) === -1)
}
{
  const r = compile('cam 0 0 6 at 0 0 0\nq: sph .5 n 3 pos i*2-2 0 0 host'),
    s = open(r.bin, 300, 300)
  s.frame(0)
  const a = s.ids(150, 150)
  T('host pick', a === 1, a)
}
// 5. resize, odd sizes, near-plane clipping, fuzzed binaries never hang the host
{
  const s = open(compile('cam 0 .3 0 at 0 .3 -1\npln 50 #888\nsph 1 pos 0 0 -.8 n 1 scl 1+.1*sin(t)').bin, 1, 1)
  for (const [w, h] of [
    [1, 1],
    [33, 7],
    [640, 31],
    [95, 257],
  ]) {
    s.size(w, h)
    s.frame(w * 0.01)
    T(`size ${w}x${h}`, s.pixels()[3] === 255)
  }
}
// 6. bytes budget: these are the product
import { statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
const w = gzipSync(readFileSync(new URL('../dist/ogee.wasm', import.meta.url)), { level: 9 }).length
T('wasm budget 38 KB gz', w < 38000, w)
console.log(`${ok} passed, ${bad} failed`)
process.exit(bad ? 1 : 0)
