// node test/site.mjs — the main page's world and the logic behind it. No browser, no dependencies
import { readFileSync } from 'node:fs'
import { compile, open } from '../src/node.js'
import { mesh, pillar } from '../web/world/rock.js'
import { dragon, girth, SEGMENTS } from '../web/world/dragon.js'
import { STOPS, rail, place, sunAt, airAt } from '../web/world/rail.js'
import { numberAt, nudge } from '../web/world/source.js'

let bad = 0
const ok = (name, v, more = '') => {
  bad += !v
  if (!v) console.log('FAIL', name, more)
}
const rd = f => readFileSync(new URL('../web/' + f, import.meta.url), 'utf8'),
  world = rd('world/world.og'),
  html = rd('index.html'),
  finite = a => a.every(Number.isFinite)

// ---- the scene compiles at every army size the page offers, and has the parts the page drives
const sizes = [...html.matchAll(/data-n="(\d+)"/g)].map(m => +m[1])
ok('the page offers army sizes', sizes.length === 4)
const small = compile(world.replace(/let army \d+/, `let army ${sizes[0]}`), { mesh })
ok('world compiles', !small.errs.length, JSON.stringify(small.errs[0]))
for (const n of sizes.slice(1)) {
  const r = compile(world.replace(/let army \d+/, `let army ${n}`), { mesh })
  ok(`army ${n} compiles`, !r.errs.length, JSON.stringify(r.errs[0]))
  ok(`army ${n} adds a body, a shaft and a blade each`, r.info?.instances - small.info.instances === 3 * (n - sizes[0]))
}
for (const v of 'cx cy cz ax ay az fv hr sx sy sz wx wz wt hx hy hz px py pz pl'.split(' '))
  ok(`var ${v}`, v in small.vars)
for (const n of ['seg', 'head', 'leg', 'ka1', 'ka2', 'ka3']) ok(`node ${n}`, n in small.names)
ok('the dragon has as many segments as its flight code', new RegExp(`seg: grp host n ${SEGMENTS}\\b`).test(world))
ok(
  'the size in the headline is right',
  html.includes(`>${Math.round(Buffer.byteLength(world) / 1000)}</span> kilobytes`),
)
{
  // the real kernel loads it and draws something
  const s = open(small.bin, 160, 90)
  s.frame(1)
  const px = s.pixels(),
    seen = new Set()
  for (let i = 0; i < px.length; i += 4) seen.add((px[i] >> 4) * 256 + (px[i + 1] >> 4) * 16 + (px[i + 2] >> 4))
  ok('the kernel draws the valley', seen.size > 40, `${seen.size} colours`)
}

// ---- rock: a closed skin within the 16-bit index limit, the same on every visit
for (const k of [1, 2, 5]) {
  const m = pillar(k),
    n = m.pos.length / 3
  ok(`pillar ${k} fits`, n < 65000 && finite(m.pos))
  ok(
    `pillar ${k} indexes`,
    m.idx.every(i => i >= 0 && i < n),
  )
  let lo = 9, hi = -9 // prettier-ignore
  for (let i = 1; i < m.pos.length; i += 3) ((lo = Math.min(lo, m.pos[i])), (hi = Math.max(hi, m.pos[i])))
  ok(`pillar ${k} is one unit high`, lo === 0 && hi === 1)
}
ok('rock is repeatable', pillar(1).pos.every((v, i, a) => v === a[i]) && pillar(3).pos.join() === pillar(3).pos.join())
ok('unknown meshes are refused', mesh('teapot') === null && mesh('pillar-') === null)

// ---- the dragon: stays in one piece, above the ground, whatever it is told to chase
{
  const host = n => Object.fromEntries('x y z rx ry rz sx sy sz'.split(' ').map(k => [k, new Float32Array(n)])),
    H = { seg: host(SEGMENTS), head: host(1), leg: host(4) },
    D = dragon({ host: k => H[k] })
  let gap = 0, low = 1e9, wild = 0 // prettier-ignore
  const goals = [[0, 40, -100], [0, -50, 0], [0, 200, 0], [80, 8, 40], [-80, 8, 40], [0, 9, -60]] // prettier-ignore
  for (let i = 0; i < 1800; i++) {
    D.fly(goals[Math.floor(i / 300)], i % 97 ? 1 / 60 : 0.1, {
      pace: i % 600 < 300 ? 30 : 74,
      agility: 1.7,
      drift: [i % 200 < 40 ? 46 : 0, 0],
    })
    const s = H.seg
    for (let k = 1; k < SEGMENTS; k++)
      gap = Math.max(gap, Math.hypot(s.x[k] - s.x[k - 1], s.y[k] - s.y[k - 1], s.z[k] - s.z[k - 1]))
    low = Math.min(low, D.pos[1])
    for (const h of Object.values(H)) for (const a of Object.values(h)) wild += !finite([...a])
  }
  ok('segments never part', gap < 3.2, `gap ${gap.toFixed(2)} m`)
  ok('never flies into the ground', low >= 7, `lowest ${low}`)
  ok('no broken numbers', !wild)
  D.put([1, 20, 3], [0, 0, -1])
  ok('put moves it', H.head.x[0] !== 0 && D.pos.join() === '1,20,3')
  ok('the body tapers', girth(1) < 0.25 && girth(0.4) > 1.9 && finite([girth(0), girth(1)]))
}

// ---- the camera rail: every section of the page has a stop, and nothing jumps
const ids = [...html.matchAll(/data-stop="([\w-]+)"/g)].map(m => m[1])
for (const id of ids)
  ok(
    `stop for ${id}`,
    STOPS.some(s => s.id === id),
  )
{
  const at = STOPS.map((s, i) => [s.id, i]).filter(s => s[0]).map(s => s[1]) // prettier-ignore
  ok(
    'stops follow the order of the page',
    ids.map(id => STOPS.findIndex(s => s.id === id)).every((v, i, a) => !i || v > a[i - 1]) &&
      at.length === ids.length + 1,
  )
  let jump = 0,
    was = rail(0)
  for (let p = 0; p <= STOPS.length - 1; p += 0.01) {
    const r = rail(p)
    jump = Math.max(jump, Math.hypot(...r.cam.map((v, k) => v - was.cam[k])))
    ok('rail is finite', finite([...r.cam, ...r.at, r.fov, r.hr, r.white]))
    ok('camera stays above the ground', r.cam[1] > 1, `${r.cam[1]} at ${p}`)
    was = r
  }
  ok('the camera never jumps', jump < 2.5, `${jump.toFixed(2)} m in a hundredth of a stop`)
  STOPS.forEach((s, i) =>
    ok(
      `rail passes through stop ${i}`,
      rail(i).cam.every((v, k) => Math.abs(v - s.cam[k]) < 1e-9),
    ),
  )
  ok(
    'out of range is clamped',
    rail(-5).cam.join() === rail(0).cam.join() && rail(99).cam.join() === rail(STOPS.length - 1).cam.join(),
  )
}
{
  const marks = [{ id: 'top', y: 0 }, { id: 'army', y: 1000 }, { id: 'docs', y: 5000 }], i = id => STOPS.findIndex(s => s.id === id) // prettier-ignore
  ok(
    'scroll at a mark is at its stop',
    place(marks, 0) === i('top') && place(marks, 1000) === i('army') && place(marks, 9e9) === i('docs'),
  )
  let last = -1
  for (let y = -50; y < 5200; y += 10) {
    const p = place(marks, y)
    ok('scrolling down never goes back', p >= last)
    last = p
  }
  ok('no marks, no crash', place([], 10) === 0)
}
for (const h of [-1, -0.4, 0, 0.5, 1]) ok(`light at ${h}`, sunAt(h)[1] > 0.1 && finite(sunAt(h)) && [...airAt(h).sunCol, ...airAt(h).mist].every(v => v >= 0 && v <= 1)) // prettier-ignore

// ---- dragging numbers in the source
const pick = (l, c) => numberAt(l, c)?.text ?? null
ok('finds a number', pick('tone film exp .9', 15) === '.9')
ok('finds a negative number', pick('disc -.7 .5 .8 size 60', 6) === '-.7')
ok('minus between two values is an operator', pick('pos i-1 0 0', 6) === '1')
ok('ignores colours', pick('mat a #123456 r .5', 9) === null)
ok('ignores digits inside names', pick('mesh "pillar-1" rock in ka1', 26) === null)
ok('ignores comments', pick('bg sky // 12 lines', 11) === null)
ok('nothing under the space', pick('box 1 2', 5) === null)
ok('dragging keeps the precision', nudge('.95', 60) === '1.05' && nudge('.95', -60) === '0.85')
ok('dragging a count moves by whole steps', nudge('10080', 6) === '10180' && nudge('3', 12) === '5')
ok('dragging back returns the number', nudge('46', 0) === '46')
ok('no minus zero', nudge('1', -6) === '0')

console.log(bad ? `${bad} site checks failed` : 'site: world, rock, dragon, camera and editor checks passed')
process.exit(bad ? 1 : 0)
