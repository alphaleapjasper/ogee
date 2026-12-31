// assembles the demo site into web/out from dist/ + scenes + measured results
import { readFileSync as rd, writeFileSync as wr, mkdirSync, copyFileSync as cp } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { createRequire } from 'node:module'
import * as T from '../src/tools.js'
const { buildSync } = createRequire(new URL('../bench/', import.meta.url))('esbuild')
const o = 'web/out'
mkdirSync(o, { recursive: true })
const S = f => rd(f, 'utf8').replace(/ ao 0$/m, '')
cp('web/index.html', o + '/index.html')
cp('web/lab.html', o + '/lab.html')
cp('dist/ogee.js', o + '/ogee.js')
cp('dist/compile.js', o + '/compile.js')
cp('dist/ogee.wasm', o + '/ogee.wasm')
// the main page: the valley, its scripts and what they weigh
mkdirSync(o + '/world', { recursive: true })
for (const f of ['world.og', 'page.css']) cp('web/world/' + f, `${o}/world/${f}`)
buildSync({
  entryPoints: ['web/world/main.js'],
  outfile: o + '/world/main.js',
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  logLevel: 'error',
  external: ['../ogee.js', '../compile.js', '../sizes.js'],
})
{
  const gz = (...f) => Math.round(f.reduce((n, p) => n + gzipSync(rd(p), { level: 9 }).length, 0) / 1000),
    w = o + '/world/'
  wr(
    o + '/sizes.js',
    `export const sizes=${JSON.stringify({
      scene: Math.round(rd(w + 'world.og').length / 1000),
      scenegz: gz(w + 'world.og'),
      engine: gz(o + '/ogee.js', o + '/ogee.wasm'),
      compiler: gz(o + '/compile.js'),
      page: gz(w + 'main.js'),
    })}\n`,
  )
}
wr(
  o + '/wasm.js',
  `// dist/ogee.wasm, gzip + base64\nexport const WASM='${gzipSync(rd('dist/ogee.wasm'), { level: 9 }).toString('base64')}'\n`,
)
buildSync({
  entryPoints: ['bench/three-scenes.js'],
  outfile: o + '/three-race.js',
  bundle: true,
  minify: true,
  format: 'esm',
  logLevel: 'error',
})
const ex = n => rd(`examples/${n}.og`, 'utf8').trim() + '\n',
  scenes = {
    hero: S('web/scenes/hero.og'),
    creature: ex('creature'),
    bottle: ex('product'),
    title: ex('title'),
    town: ex('town'),
    logo: ex('logo').replace('bg none', 'bg #f1ede4'),
    basics: ex('basics'),
    hop: ex('hop'),
  }
const bench = n => rd(`bench/scenes/${n}.og`, 'utf8')
const src =
  'cam 3 2 5 at 0 .6 0\nmat gold #fc6 m 1 r .2\nring: tor .7 .2 gold pos 0 1 0 rot 60 t*40 0\nsph .3 #28f pos 1.3 .3 .4\nbox .5 #e43 pos 0 0 -30\nsph .4 #3c7 pos -9 .4 0'
const pr = T.probe(src)
const bad = T.check('cam 0 2 5\nmat gold #fc6\nsph 1 gol pos 0 sinn(t) 0')
const probe =
  '$ ogee probe scene.og\n' +
  JSON.stringify({ ...pr, nodes: pr.nodes.map(n => '@' + JSON.stringify(n) + '@') }, null, 1)
    .replace(/"@|@"/g, '')
    .replace(/\\"/g, '"') +
  '\n\n$ ogee check broken.og\n' +
  JSON.stringify(bad, null, 1)
wr(
  o + '/data.js',
  `export const scenes=${JSON.stringify(scenes, null, 1)}\nexport const race=${JSON.stringify(Object.fromEntries(['hero', 'widget', 'cubes'].map(n => [n, bench(n)])), null, 1)}\nexport const spec=${JSON.stringify(rd('SPEC.md', 'utf8'))}\nexport const probe=${JSON.stringify(probe)}\nexport const results=${rd('bench/results.json', 'utf8')}\n`,
)
for (const [k, v] of Object.entries(scenes)) {
  const r = T.check(v)
  if (!r.ok) throw Error(k + JSON.stringify(r.errs))
}
// showcase: scene text, its script, a picture of the original, measured numbers
const D = 'examples/showcase/',
  L = JSON.parse(rd(D + 'showcase.json')),
  Q = JSON.parse(rd(D + 'results.json')),
  HINT = {
    flight: 'Move the pointer to fly.',
    drive: 'Drag to drive.',
    globe: 'Drag to spin.',
    crossing: 'Swipe or use the arrow keys to play.',
    pick: 'Point at a shape.',
    starship: 'Tap for a new ship.',
    waves: 'Move the pointer to look around.',
  }
mkdirSync(o + '/show', { recursive: true })
const show = L.map(e => {
  const q = Q.find(r => r.name === e.name)
  let js = null
  try {
    cp(D + e.name + '.js', `${o}/show/${e.name}.js`)
    js = `./show/${e.name}.js`
  } catch {}
  cp(`${D}img/${e.name}-original.jpg`, `${o}/show/${e.name}.jpg`)
  const { orig, name, blend, ...m } = e
  return {
    name,
    ...m,
    img: `show/${name}.jpg`,
    js,
    hint: HINT[name],
    orig: q.orig,
    cycles: q.cycles?.render_s,
    ogee: q.ogee,
    src: rd(D + name + '.og', 'utf8'),
  }
})
wr(o + '/show.js', `export const show=${JSON.stringify(show, null, 1)}\n`)

// agents look for this file: the whole language in one page
cp('SPEC.md', o + '/llms.txt')
wr(o + '/.nojekyll', '')
