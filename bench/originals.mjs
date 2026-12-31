// Downloads the original works named in examples/showcase/showcase.json into bench/.cache/orig and prepares them to run unmodified.
// Nothing here is redistributed with Ogee. Official three.js examples are bundled, tree-shaken and minified so that size is compared fairly.
import { execFileSync as X } from 'node:child_process'
import { mkdirSync, existsSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const HERE = fileURLToPath(new URL('.', import.meta.url)),
  D = process.env.ORIG || HERE + '.cache/orig/',
  only = process.argv[2]?.split(',')
const sh = (c, a, cwd) => X(c, a, { cwd, stdio: ['ignore', 'inherit', 'inherit'] }),
  want = n => !only || only.includes(n)
const repo = (n, r, ref) => {
  if (!want(n) || existsSync(D + n)) return
  mkdirSync(D + n, { recursive: true })
  sh('curl', ['-sSfL', '-o', D + n + '.tgz', `https://codeload.github.com/${r}/tar.gz/${ref}`])
  sh('tar', ['xzf', D + n + '.tgz', '-C', D + n, '--strip-components=1'])
  rmSync(D + n + '.tgz')
}
const npm = (n, p) => {
  if (existsSync(D + n)) return
  mkdirSync(D + n, { recursive: true })
  writeFileSync(D + n + '/package.json', '{}')
  sh('npm', ['i', '--ignore-scripts', '--no-audit', '--no-fund', p], D + n)
}
repo('aviator', 'yakudoo/TheAviator', 'master')
repo('crossy', 'GeekBoySupreme/crossy-road', 'master')
repo('globe', 'janarosmonaliev/github-globe', 'main')
repo('folio', 'brunosimon/folio-2019', 'master')
repo('ship', 'a1studmuffin/SpaceshipGenerator', 'master')
repo('cgart', 'CGArtPython/blender_plus_python', 'main')
if (want('crossy')) npm('npm99', 'three@0.99.0')
if (want('folio') && !existsSync(D + 'folio/dist')) {
  sh('npm', ['i', '--ignore-scripts', '--no-audit', '--no-fund'], D + 'folio')
  sh('./node_modules/.bin/vite', ['build'], D + 'folio')
}
if (want('tjs')) {
  npm('npm180', 'three@0.180.0')
  const { build } = createRequire(import.meta.url)('esbuild'),
    B = 'https://raw.githubusercontent.com/mrdoob/three.js/r180/examples/',
    T = D + 'npm180/node_modules/three'
  for (const n of [
    'webgl_points_waves',
    'webgl_instancing_dynamic',
    'webgl_interactive_cubes',
    'webgl_geometry_minecraft',
  ]) {
    const d = D + 'tjs-min/' + n + '/'
    mkdirSync(d + 'textures/minecraft', { recursive: true })
    const h = await (await fetch(B + n + '.html')).text(),
      src = h.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
    const r = await build({
      stdin: { contents: src, resolveDir: T, loader: 'js' },
      bundle: true,
      minify: true,
      format: 'esm',
      write: false,
      plugins: [
        {
          name: 'three',
          setup(b) {
            b.onResolve({ filter: /^three$/ }, () => ({ path: T + '/build/three.module.js' }))
            b.onResolve({ filter: /^three\/addons\// }, a => ({ path: T + '/examples/jsm/' + a.path.slice(13) }))
          },
        },
      ],
    })
    writeFileSync(d + 'app.js', r.outputFiles[0].text)
    writeFileSync(
      d + 'index.html',
      h
        .replace(/<script type="importmap">[\s\S]*?<\/script>/, '')
        .replace(/<script type="module">[\s\S]*?<\/script>/, '<script type="module" src="app.js"></script>'),
    )
    for (const f of ['main.css', ...(src.match(/textures\/[\w\/.]+/g) || [])])
      writeFileSync(d + f, Buffer.from(await (await fetch(B + f)).arrayBuffer()))
  }
}
