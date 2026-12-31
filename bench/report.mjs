// bench/out/*.json -> bench/results.json (site) and the README table. No number is typed by hand except the Blender/CLI timings, passed in.
import { readFileSync as rd, writeFileSync as wr } from 'node:fs'
const J = f => JSON.parse(rd('bench/out/' + f))
const m = [...J('m1.json'), ...J('m2.json'), ...J('m3.json')],
  g = (s, l) => m.find(o => o.scene === s && o.lib === l),
  lh = J('lh.json'),
  sz = J('size.json'),
  md = (p, k) => lh[p].map(o => o[k]).sort((a, b) => a - b)[lh[p].length >> 1],
  B = JSON.parse(rd('bench/blender.json')),
  tk = JSON.parse(rd('bench/tokens.json'))
const x = (a, b) => {
    const r = a / b
    return (r >= 10 ? Math.round(r) : r.toFixed(1)) + '×'
  },
  ms = v => (v >= 10 ? Math.round(v) : v.toFixed(1)) + ' ms',
  kb = b => (b / 1000).toFixed(0) + ' KB',
  N = {
    hero: 'Shapes with shadows',
    widget: 'One small moving part',
    suzanne: '1,000 spinning meshes',
    cubes: '10,000 moving cubes',
  }
const rows = (s, k) => [
  ['three.js', g(s, 'three')[k], ms(g(s, 'three')[k])],
  ['Ogee', g(s, 'ogee-cpu')[k], ms(g(s, 'ogee-cpu')[k])],
]
const R = {
  big: [
    [
      x(g('hero', 'three').wall, g('hero', 'ogee-cpu').wall),
      'faster frames than three.js with no GPU, in a typical product scene',
    ],
    [x(g('widget', 'three').cpu, g('widget', 'ogee-cpu').cpu), 'less processor time when only a small part moves'],
    [
      x(sz.three_hero[1], sz.ogee_hero[1]),
      `smaller download: ${kb(sz.ogee_hero[1])} against ${kb(sz.three_hero[1])}, scene included`,
    ],
    [
      String(md('ogee-worker', 'score')),
      `Lighthouse mobile score in worker mode. three.js scored ${md('three', 'score')}`,
    ],
  ],
  left: ['hero', 'widget', 'suzanne', 'cubes'].map(s => ({ title: N[s] + ', time per frame', rows: rows(s, 'wall') })),
  right: [
    {
      title: 'Download for the shapes scene, gzipped',
      rows: [
        ['three.js', sz.three_hero[1], kb(sz.three_hero[1])],
        ['Ogee', sz.ogee_hero[1], kb(sz.ogee_hero[1])],
      ],
    },
    {
      title: 'Script time per frame, 10,000 cubes on the GPU path',
      rows: [
        ['three.js', g('cubes', 'three').js, ms(g('cubes', 'three').js)],
        ['Ogee', g('cubes', 'ogee-gpu').js, ms(g('cubes', 'ogee-gpu').js)],
      ],
    },
    {
      title: 'From command to finished image',
      rows: [
        ['Blender', B.total, B.total.toFixed(1) + ' s'],
        ['Ogee', B.ogee, B.ogee.toFixed(2) + ' s'],
      ],
    },
    {
      title: 'Tokens an agent writes for the same scene',
      rows: [
        ['Blender', tk.blender, String(tk.blender)],
        ['three.js', tk.three, String(tk.three)],
        ['Ogee', tk.ogee, String(tk.ogee)],
      ],
    },
  ],
}
wr('bench/results.json', JSON.stringify(R, null, 1))
const f = v => (v >= 10 ? v.toFixed(0) : v.toFixed(1)),
  line = s => {
    const a = g(s, 'three'),
      b = g(s, 'ogee-cpu'),
      c = g(s, 'ogee-gpu')
    return `| ${N[s]} | ${f(a.wall)} ms | **${f(b.wall)} ms** (${x(a.wall, b.wall)}) | ${f(a.cpu)} ms | **${f(b.cpu)} ms** (${x(a.cpu, b.cpu)}) | ${a.js.toFixed(2)} ms | **${c.js.toFixed(2)} ms** |`
  }
const T = `Median of 5 fresh browser launches. Chromium 159, 1280x720, 4-core 2.1 GHz Xeon, **no GPU**. three.js r188, tree-shaken, instanced, same lights, materials and MSAA. Ogee uses one thread; Chromium's software WebGL uses four.

| Scene | three.js frame | Ogee frame, software | three.js CPU, all processes | Ogee CPU | three.js script, GPU path | Ogee script, GPU path |
|---|---|---|---|---|---|---|
${['hero', 'widget', 'suzanne', 'cubes'].map(line).join('\n')}

For 10,000 cubes as separate three.js meshes instead of an expert-written InstancedMesh: ${f(g('cubes', 'three-naive').wall)} ms per frame, ${f(g('cubes', 'three-naive').js)} ms of it script, ${g('cubes', 'three-naive').draws} draw calls. Ogee batches automatically: 2 draw calls.

On the GPU path through the same software driver, frame times are ${['hero', 'widget', 'suzanne', 'cubes'].map(s => `${f(g(s, 'ogee-gpu').wall)} vs ${f(g(s, 'three').wall)} ms`).join(', ')} (Ogee vs three.js, same order). Pixel work is similar; the gain there is script time and download.

| Same product scene | three.js | Ogee | Ogee \`worker:true\` |
|---|---|---|---|
| Lighthouse 13 mobile performance, median of 3 | ${md('three', 'score')} | ${md('ogee', 'score')} | **${md('ogee-worker', 'score')}** |
| Total blocking time | ${(md('three', 'TBT') / 1000).toFixed(0)} s | ${(md('ogee', 'TBT') / 1000).toFixed(1)} s | **${md('ogee-worker', 'TBT')} ms** |
| Speed index | ${(md('three', 'SI') / 1000).toFixed(1)} s | ${(md('ogee', 'SI') / 1000).toFixed(1)} s | **${(md('ogee-worker', 'SI') / 1000).toFixed(1)} s** |
| Transfer, engine + scene, gzip | ${kb(sz.three_hero[1])} | **${kb(sz.ogee_hero[1])}** | same |
| Tokens to write it (o200k) | ${tk.three} | **${tk.ogee}** | same |
| WebGL unavailable | throws, blank page | renders | renders |

Lighthouse ran on the same machine without a GPU, which is the worst case for three.js. three.js can also be moved to a worker by hand.

Against Blender 5.3.1, headless, same scene, process start to PNG: **${B.ogee.toFixed(2)} s** for \`ogee shot\`, ${B.total.toFixed(1)} s for Cycles at 32 samples, ${B.total1.toFixed(1)} s at 1 sample with denoising. EEVEE did not start without a GPU. Cycles is a path tracer with bounced light, so this compares time to a usable image, not equal physics. Scene files: ${sz.ogee_scene_only[0]} B compiled Ogee, ${(B.glb / 1000).toFixed(0)} KB exported .glb.`
wr('README.md', rd('README.md', 'utf8').replace(/<!--BENCH-->[\s\S]*?(?=\n\nReproduce:)/, '<!--BENCH-->\n' + T))
console.log(T)
