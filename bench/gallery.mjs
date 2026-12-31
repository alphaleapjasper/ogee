// Measurements + screenshots -> examples/showcase/{results.json,README.md,img/} and the showcase block of the main README. No number is typed by hand.
// node bench/gallery.mjs measured1.json [...]   (files written by bench/showcase.mjs o=..., pictures from bench/out/showcase, Cycles pictures and times from bench/out/cycles)
import { readFileSync as rd, writeFileSync as wr, existsSync, mkdirSync, statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { cpus } from 'node:os'
const R = fileURLToPath(new URL('..', import.meta.url)),
  D = R + 'examples/showcase/',
  P = R + 'bench/out/showcase/',
  C = R + 'bench/out/cycles/',
  L = JSON.parse(rd(D + 'showcase.json')),
  A = process.argv.slice(2)
const M = A.length ? A.flatMap(f => JSON.parse(rd(f))) : null,
  cyc = existsSync(C + 'times.json') ? JSON.parse(rd(C + 'times.json')) : {},
  old = existsSync(D + 'results.json') ? JSON.parse(rd(D + 'results.json')) : null
const res = M
  ? L.map(e => {
      const q = w => {
          const m = M.find(o => o.name === e.name && o.who === w)
          return m && { ms: m.ms, cpu: m.cpu, kb: m.kb, reqs: m.reqs, first: m.first, runs: m.runs }
        },
        g = q('ogee')
      g.scene = statSync(R + `bench/out/ogb/${e.name}.ogb`).size
      return { name: e.name, orig: q('orig') ?? null, cycles: cyc[e.name] ?? null, ogee: g }
    })
  : old
// size of the source as people read it: lines that are neither blank nor a comment
const count = f =>
  existsSync(D + f)
    ? rd(D + f, 'utf8')
        .split('\n')
        .filter(l => l.trim() && !/^\s*\/\//.test(l)).length
    : 0
for (const r of res) {
  r.ogee.lines = count(r.name + '.og')
  r.ogee.js = count(r.name + '.js')
}
wr(D + 'results.json', JSON.stringify(res, null, 1) + '\n')
// ---- pictures
if (M) {
  mkdirSync(D + 'img', { recursive: true })
  const { chromium } = createRequire(process.env.PW || '/usr/lib/node_modules/')('playwright'),
    b = await chromium.launch(),
    g = await b.newPage({ viewport: { width: 960, height: 540 } })
  const uri = f => 'data:image/png;base64,' + rd(f).toString('base64'),
    put = async (f, o) => {
      await g.setContent(`<body style="margin:0"><img src="${uri(f)}" style="width:960px;height:540px;display:block">`)
      await g.waitForFunction(() => document.images[0].complete)
      await g.screenshot({ path: o, type: 'jpeg', quality: 82 })
    }
  for (const e of L) {
    await put(e.blend ? C + e.name + '-cycles.png' : P + e.name + '-orig.png', D + `img/${e.name}-original.jpg`)
    await put(e.blend ? C + e.name + '-ogee.png' : P + e.name + '-ogee.png', D + `img/${e.name}-ogee.jpg`)
  }
  await b.close()
}
// ---- text
const f = v => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(0) : v.toFixed(1)),
  x = (a, b) => {
    const r = a / b
    return r >= 9.5 ? Math.round(r) + '×' : r.toFixed(1) + '×'
  },
  n = v => Math.round(v).toLocaleString('en'),
  ms = v => f(v) + ' ms',
  by = Object.fromEntries(res.map(r => [r.name, r]))
const speed = r =>
    r.orig.ms >= r.ogee.ms ? `**${x(r.orig.ms, r.ogee.ms)} faster**` : `${x(r.ogee.ms, r.orig.ms)} slower`,
  T = L.filter(e => !e.blend),
  B = L.filter(e => e.blend),
  link = (e, d) => `[\`${e.name}.og\`](${d}${e.name}.og)`
const how = `Median of ${res[0].ogee.runs} fresh browser launches, 1280x720, 4-core 2.1 GHz Xeon, **no GPU**, both sides through the same harness with the frame rate uncapped. The originals run unmodified, the official examples bundled and minified so that size is compared fairly. Ogee's automatic resolution scaling is off`
const size = o => `${o.lines} lines${o.js ? ` + ${o.js} of JavaScript` : ''}`
const table =
  d => `| three.js original | Ogee | Original, per frame | Ogee, per frame | | Original download | Ogee download |
|---|---|---|---|---|---|---|
${T.map(e => {
  const r = by[e.name]
  return `| [${e.title}](${e.src}) | ${link(e, d)}, ${size(r.ogee)} | ${ms(r.orig.ms)} | ${ms(r.ogee.ms)} | ${speed(r)} | ${n(r.orig.kb)} KB | ${n(r.ogee.kb)} KB |`
}).join('\n')}

| Blender classic | Ogee | Cycles, one frame | Ogee, one frame | Ogee download |
|---|---|---|---|---|
${B.map(e => {
  const r = by[e.name]
  return `| [${e.title}](${e.url}) | ${link(e, d)}, ${size(r.ogee)} | ${f(r.cycles.render_s)} s | ${ms(r.ogee.ms)} | ${n(r.ogee.kb)} KB |`
}).join('\n')}`
const pair = (e, d) =>
  `| ${e.blend ? 'Same scene in Blender, Cycles' : 'Original, three.js'} | Ogee |\n|---|---|\n| ![${e.title}, ${e.blend ? 'rendered in Cycles' : 'the original'}](${d}img/${e.name}-original.jpg) | ![${e.title} in Ogee](${d}img/${e.name}-ogee.jpg) |`
const wins = T.filter(e => by[e.name].orig.ms > by[e.name].ogee.ms).length,
  heavy = T.filter(e => by[e.name].ogee.cpu > by[e.name].orig.cpu),
  lose = T.filter(e => by[e.name].orig.ms <= by[e.name].ogee.ms),
  kbs = res.map(r => r.ogee.kb)
const honest = `- ${lose.map(e => `**${e.title}** is slower in Ogee: ${ms(by[e.name].ogee.ms)} against ${ms(by[e.name].orig.ms)}. ${e.lacks}`).join(' ')}
- **The ${x(by.drive.orig.ms, by.drive.ogee.ms)} for Bruno Simon's site is not like for like.** The original is a whole website with a large world, a physics engine and sound. Ours is one corner of it.
- Ogee spreads a frame over up to four cores, and so does Chromium's software WebGL. Counted as processor time over all cores, Ogee needs less in ${T.length - heavy.length} of ${T.length} scenes and more in ${heavy.length}: ${heavy.map(e => `${e.name} (${f(by[e.name].ogee.cpu)} against ${f(by[e.name].orig.cpu)} ms)`).join(', ')}.
- These are remakes with our own artwork, not ports. Most add shadows, rounded edges and light the original does not have, and some leave things out. Each entry in the [gallery](examples/showcase/README.md) says what.
- Cycles is a path tracer with bounced light, at 32 samples with denoising. It renders the geometry, materials, camera and lights exported from the Ogee scene; only the noise pattern on two materials is Blender's own. Compare the pictures and the time to get them, not the physics.
- No GPU was available. With one, both sides are far faster and the gap in frame time will be smaller. The download sizes stay as they are.`
const rel = s => s.replaceAll('examples/showcase/README.md', '#')
wr(
  D + 'README.md',
  `# Showcase

Twelve famous three.js and Blender works, remade in Ogee and measured. The eight three.js originals run unmodified next to our remakes. For the four Blender subjects we made our own scene and rendered it in both Cycles and Ogee.

Open one, from a clone of this repository: \`node bin/ogee.js html examples/showcase/voxels.og\`. Scenes with a \`.js\` file next to them (${L.filter(
    e => existsSync(D + e.name + '.js'),
  )
    .map(e => '`' + e.name + '`')
    .join(', ')}) export one function: \`(await import('./drive.js')).default(scene)\`.

${how}. A 1-pixel read-back after each frame makes the driver finish its work. Numbers: [results.json](results.json). Reproduce: \`npm run bench:showcase\`.

${table('')}

## Read this before quoting the numbers

${honest.replace(/ Each entry in the \[gallery\].*? says what\./, ' Each entry below says what.')}

${L.map(e => {
  const r = by[e.name],
    o = r.ogee
  return `## ${e.title}

${pair(e, '')}

${e.blend ? 'After' : 'By'} ${e.by}${e.year ? ', ' + e.year : ''}. [Page](${e.url})${e.src ? `, [source](${e.src})` : ''}. Licence: ${e.lic}.${e.more ? ' ' + e.more + '.' : ''}

- **Both:** ${e.same}${e.adds ? `\n- **Ogee adds:** ${e.adds}` : ''}${e.lacks ? `\n- **Ogee lacks, or differs:** ${e.lacks}` : ''}
- **Measured:** ${r.orig ? `${ms(r.orig.ms)} per frame and ${n(r.orig.kb)} KB in ${r.orig.reqs} requests → ${ms(o.ms)} and ${n(o.kb)} KB in ${o.reqs}. First picture after ${n(r.orig.first)} → ${n(o.first)} ms.` : `${f(r.cycles.render_s)} s for one frame in Cycles → ${ms(o.ms)} per frame, live. Download ${n(o.kb)} KB, first picture after ${n(o.first)} ms.`} Scene: ${size(o)}, ${n(o.scene)} bytes compiled.`
}).join('\n\n')}

## Credits

The originals belong to their authors, linked above. None of their code, models, textures or sounds are in this repository, and they do not endorse Ogee. Pictures of the originals are shown for comparison. The land mask of the globe comes from Natural Earth, public domain.
`,
)
const pick = ['drive', 'voxels', 'donut', 'flight', 'globe', 'starship'].map(k => L.find(e => e.name === k))
const block = `<!--SHOWCASE-->
Twelve famous three.js and Blender works, remade and measured. Without a GPU, Ogee draws ${wins} of the ${T.length} three.js scenes faster, and every one downloads less: ${n(Math.min(...kbs))} to ${n(Math.max(...kbs))} KB with the engine, against ${n(Math.min(...T.map(e => by[e.name].orig.kb)))} to ${n(Math.max(...T.map(e => by[e.name].orig.kb)))} KB. The four Blender subjects are our own scenes, rendered in both.

${pick
  .map(e => {
    const r = by[e.name]
    return `**${e.title}**, ${e.blend ? 'after' : 'by'} ${e.by}. ${r.orig ? `${ms(r.orig.ms)} per frame, ${n(r.orig.kb)} KB → **${ms(r.ogee.ms)}, ${n(r.ogee.kb)} KB**` : `Our own scene takes ${f(r.cycles.render_s)} s per frame in Cycles → **${ms(r.ogee.ms)}, live in the page**`}\n\n${pair(e, 'examples/showcase/')}`
  })
  .join('\n\n')}

All twelve pairs, with credits and what differs: **[examples/showcase](examples/showcase/README.md)**.

${table('examples/showcase/')}

${how}.

${honest}
<!--/SHOWCASE-->`
let main = rd(R + 'README.md', 'utf8')
if (!main.includes('<!--SHOWCASE-->')) throw Error('README.md needs <!--SHOWCASE--><!--/SHOWCASE-->')
main = main.replace(/<!--SHOWCASE-->[\s\S]*<!--\/SHOWCASE-->|<!--SHOWCASE-->/, () => block)
wr(R + 'README.md', main)
console.log(`${wins}/${T.length} faster, slower: ${lose.map(e => e.name)}, more CPU: ${heavy.map(e => e.name)}`)
