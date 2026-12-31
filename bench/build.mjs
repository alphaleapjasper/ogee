import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { gzipSync, brotliCompressSync } from 'node:zlib'
import { compile } from '../src/compile.js'
const o = 'bench/out'
mkdirSync(o, { recursive: true })
const base = { bundle: true, minify: true, format: 'esm', legalComments: 'none', logLevel: 'error' }
await build({ ...base, entryPoints: ['bench/three-scenes.js'], outfile: o + '/three.js' })
await build({ ...base, entryPoints: ['src/ogee.js'], outfile: o + '/ogee.js', external: ['./compile.js'] })
copyFileSync('dist/ogee.wasm', o + '/ogee.wasm')
await build({ ...base, entryPoints: ['bench/three-hero.js'], outfile: o + '/three-hero.js' })
export const loadJSON = f => {
  const j = JSON.parse(readFileSync('bench/scenes/' + f))
  return { pos: j.data.attributes.position.array, idx: j.data.index.array }
}
for (const s of ['hero', 'cubes', 'suzanne', 'widget']) {
  const r = compile(readFileSync(`bench/scenes/${s}.og`, 'utf8'), { mesh: loadJSON })
  if (r.errs.length) throw Error(JSON.stringify(r.errs))
  writeFileSync(`${o}/${s}.ogb`, r.bin)
}
const sz = (...f) =>
  f.reduce(
    (a, x) => {
      const b = typeof x === 'string' ? readFileSync(`${o}/${x}`) : x
      return [a[0] + b.length, a[1] + gzipSync(b, { level: 9 }).length, a[2] + brotliCompressSync(b).length]
    },
    [0, 0, 0],
  )
const R = {
  three_hero: sz('three-hero.js'),
  ogee_hero: sz('ogee.js', 'ogee.wasm', 'hero.ogb'),
  ogee_scene_only: sz('hero.ogb'),
  suzanne_json: sz(readFileSync('bench/scenes/suzanne.json')),
  suzanne_ogb: sz('suzanne.ogb'),
}
writeFileSync(o + '/size.json', JSON.stringify(R, null, 1))
console.log('raw/gzip/brotli bytes', R)
const page = b =>
  `<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>bench</title><meta name=description content=bench><style>html,body{margin:0;height:100%}canvas{width:100%;height:100%;display:block}</style><h1 style="position:absolute;margin:24px;color:#fff;font:700 28px system-ui">Meet the new collection</h1><canvas id=c></canvas>${b}`
writeFileSync(o + '/three.html', page('<script type=module src=/three-hero.js></script>'))
writeFileSync(o + '/ogee.html', page(`<script type=module>import{ogee}from'/ogee.js';ogee(c,'/hero.ogb')</script>`))
writeFileSync(
  o + '/ogee-worker.html',
  page(`<script type=module>import{ogee}from'/ogee.js';ogee(c,'/hero.ogb',{worker:true})</script>`),
)
