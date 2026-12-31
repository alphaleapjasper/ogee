# Ogee

[![test](https://github.com/alphaleapjasper/ogee/actions/workflows/test.yml/badge.svg)](https://github.com/alphaleapjasper/ogee/actions/workflows/test.yml) [![licence: MIT](https://img.shields.io/badge/licence-MIT-14213d)](LICENSE) ![size: under 50 KB gzipped](https://img.shields.io/badge/engine-under%2050%20KB%20gzipped-f8961e) ![dependencies: none](https://img.shields.io/badge/dependencies-none-2ec4b6)

**A language, compiler and renderer for 3D, motion and games in the browser, made for AI agents to write.** One page of syntax, scenes of about a kilobyte, an engine under 50 KB. It draws well without a GPU, sleeps when nothing moves, and has no dependencies.

![Twelve scenes running in Ogee: a toy car, a block world, a donut, a plane, a spaceship, a globe, a road-crossing game, a flower, waves, metal rings, a mosaic and floating cubes](docs/hero.webp)

A complete animated scene, with lighting, shadows and 24 instances, in five lines. It compiles to 185 bytes:

```
cam 0 2 7 at 0 .8 0
mat red #e43 r .3
pln 30 #eee
ball: sph .5 red pos 0 .5+abs(sin(t*3)) 0
box .2 #28f n 24 bev .03 pos ring(2)+vec(0,.3,0) rot 0 t*40+i*15 0
```

## Start

```
npm i github:alphaleapjasper/ogee           # not on npm yet, so install from here
```

```html
<canvas id="c" style="width:100%;height:400px"></canvas>
<script type="module">
  import { ogee } from 'ogee' // without a bundler: './node_modules/ogee/dist/ogee.js'
  const scene = await ogee(document.getElementById('c'), 'scene.ogb') // built with: npx --no ogee build scene.og
</script>
```

**With an agent.** Give it [SPEC.md](SPEC.md) (1.8k tokens, the whole language) and these commands. It can check its work as text, without looking at a picture:

```
npx --no ogee probe scene.og -t 0,1 --map   # errors with fixes, or what is on screen as JSON
npx --no ogee shot  scene.og -t 0,1,2       # PNG contact sheet, no browser needed
npx --no ogee html  scene.og                # one self-contained file, about 80 KB
```

**Over MCP**, for any client that takes a server list:

```json
{ "mcpServers": { "ogee": { "command": "npx", "args": ["-y", "github:alphaleapjasper/ogee", "mcp"] } } }
```

[Language](SPEC.md) · [Showcase](examples/showcase/README.md) · [Changes](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

> **Help wanted: phones.** Ogee has only been tested on software renderers so far. If you try it on a real device, please file a [device report](https://github.com/alphaleapjasper/ogee/issues/new?template=device.yml).

## Showcase

<!--SHOWCASE-->
Twelve famous three.js and Blender works, remade and measured. Without a GPU, Ogee draws 7 of the 8 three.js scenes faster, and every one downloads less: 50 to 54 KB with the engine, against 124 to 3,878 KB. The four Blender subjects are our own scenes, rendered in both.

**Bruno Simon's portfolio (2019)**, by Bruno Simon. 403 ms per frame, 3,878 KB → **13 ms, 54 KB**

| Original, three.js | Ogee |
|---|---|
| ![Bruno Simon's portfolio (2019), the original](examples/showcase/img/drive-original.jpg) | ![Bruno Simon's portfolio (2019) in Ogee](examples/showcase/img/drive-ogee.jpg) |

**geometry / minecraft**, by three.js examples. 65 ms per frame, 134 KB → **28 ms, 51 KB**

| Original, three.js | Ogee |
|---|---|
| ![geometry / minecraft, the original](examples/showcase/img/voxels-original.jpg) | ![geometry / minecraft in Ogee](examples/showcase/img/voxels-ogee.jpg) |

**The Donut**, after Andrew Price, Blender Guru. Our own scene takes 32 s per frame in Cycles → **23 ms, live in the page**

| Same scene in Blender, Cycles | Ogee |
|---|---|
| ![The Donut, rendered in Cycles](examples/showcase/img/donut-original.jpg) | ![The Donut in Ogee](examples/showcase/img/donut-ogee.jpg) |

**The Aviator**, by Karim Maaloul, Codrops. 39 ms per frame, 163 KB → **15 ms, 51 KB**

| Original, three.js | Ogee |
|---|---|
| ![The Aviator, the original](examples/showcase/img/flight-original.jpg) | ![The Aviator in Ogee](examples/showcase/img/flight-ogee.jpg) |

**GitHub globe**, by Zhanarbek Osmonaliev, an open-source remake of the globe on GitHub's home page. 39 ms per frame, 374 KB → **22 ms, 52 KB**

| Original, three.js | Ogee |
|---|---|
| ![GitHub globe, the original](examples/showcase/img/globe-original.jpg) | ![GitHub globe in Ogee](examples/showcase/img/globe-ogee.jpg) |

**Spaceship Generator**, after Michael Davies. Our own scene takes 14 s per frame in Cycles → **19 ms, live in the page**

| Same scene in Blender, Cycles | Ogee |
|---|---|
| ![Spaceship Generator, rendered in Cycles](examples/showcase/img/starship-original.jpg) | ![Spaceship Generator in Ogee](examples/showcase/img/starship-ogee.jpg) |

All twelve pairs, with credits and what differs: **[examples/showcase](examples/showcase/README.md)**.

| three.js original | Ogee | Original, per frame | Ogee, per frame | | Original download | Ogee download |
|---|---|---|---|---|---|---|
| [The Aviator](https://github.com/yakudoo/TheAviator) | [`flight.og`](examples/showcase/flight.og), 56 lines | 39 ms | 15 ms | **2.5× faster** | 163 KB | 51 KB |
| [Bruno Simon's portfolio (2019)](https://github.com/brunosimon/folio-2019) | [`drive.og`](examples/showcase/drive.og), 49 lines + 274 of JavaScript | 403 ms | 13 ms | **32× faster** | 3,878 KB | 54 KB |
| [GitHub globe](https://github.com/janarosmonaliev/github-globe) | [`globe.og`](examples/showcase/globe.og), 20 lines + 102 of JavaScript | 39 ms | 22 ms | **1.8× faster** | 374 KB | 52 KB |
| [Crossy Road in three.js](https://github.com/GeekBoySupreme/crossy-road) | [`crossing.og`](examples/showcase/crossing.og), 57 lines + 264 of JavaScript | 120 ms | 27 ms | **4.4× faster** | 143 KB | 54 KB |
| [points / waves](https://github.com/mrdoob/three.js) | [`waves.og`](examples/showcase/waves.og), 9 lines | 5.5 ms | 24 ms | 4.4× slower | 124 KB | 50 KB |
| [instancing / dynamic](https://github.com/mrdoob/three.js) | [`mosaic.og`](examples/showcase/mosaic.og), 14 lines | 136 ms | 52 ms | **2.6× faster** | 133 KB | 50 KB |
| [interactive / cubes](https://github.com/mrdoob/three.js) | [`pick.og`](examples/showcase/pick.og), 14 lines + 16 of JavaScript | 30 ms | 14 ms | **2.1× faster** | 126 KB | 51 KB |
| [geometry / minecraft](https://github.com/mrdoob/three.js) | [`voxels.og`](examples/showcase/voxels.og), 21 lines | 65 ms | 28 ms | **2.3× faster** | 134 KB | 51 KB |

| Blender classic | Ogee | Cycles, one frame | Ogee, one frame | Ogee download |
|---|---|---|---|---|
| [The Donut](https://www.blenderguru.com/tutorials/blender-donut-v5-tutorial) | [`donut.og`](examples/showcase/donut.og), 43 lines | 32 s | 23 ms | 51 KB |
| [Loop of rings](https://github.com/CGArtPython/blender_plus_python) | [`rings.og`](examples/showcase/rings.og), 20 lines | 27 s | 39 ms | 50 KB |
| [Phyllotaxis flower](https://github.com/njanakiev/blender-scripting) | [`bloom.og`](examples/showcase/bloom.og), 16 lines | 30 s | 33 ms | 50 KB |
| [Spaceship Generator](https://github.com/a1studmuffin/SpaceshipGenerator) | [`starship.og`](examples/showcase/starship.og), 47 lines + 4 of JavaScript | 14 s | 19 ms | 51 KB |

Median of 3 fresh browser launches, 1280x720, 4-core 2.1 GHz Xeon, **no GPU**, both sides through the same harness with the frame rate uncapped. The originals run unmodified, the official examples bundled and minified so that size is compared fairly. Ogee's automatic resolution scaling is off.

- **points / waves** is slower in Ogee: 24 ms against 5.5 ms. The original draws flat white discs, which is far less work per point. It is the faster one here.
- **The 32× for Bruno Simon's site is not like for like.** The original is a whole website with a large world, a physics engine and sound. Ours is one corner of it.
- Ogee spreads a frame over up to four cores, and so does Chromium's software WebGL. Counted as processor time over all cores, Ogee needs less in 2 of 8 scenes and more in 6: flight (51 against 46 ms), globe (79 against 44 ms), waves (82 against 8.9 ms), mosaic (167 against 150 ms), pick (49 against 34 ms), voxels (101 against 70 ms).
- These are remakes with our own artwork, not ports. Most add shadows, rounded edges and light the original does not have, and some leave things out. Each entry in the [gallery](examples/showcase/README.md) says what.
- Cycles is a path tracer with bounced light, at 32 samples with denoising. It renders the geometry, materials, camera and lights exported from the Ogee scene; only the noise pattern on two materials is Blender's own. Compare the pictures and the time to get them, not the physics.
- No GPU was available. With one, both sides are far faster and the gap in frame time will be smaller. The download sizes stay as they are.
<!--/SHOWCASE-->

## Why it is small and fast

- **Scenes are maths, not data.** Shapes, repetition, motion and materials are parameters and expressions. Geometry and four levels of detail are synthesised on load.
- **Two renderers, one image.** With a GPU: WebGL2, one shader specialised to the scene, nodes merged by geometry, motion compiled to transform feedback so the CPU neither evaluates nor uploads it. Without one: a WASM SIMD tile renderer with 4x MSAA, soft shadows and PBR shading.
- **Error-bounded shading.** The software renderer shades a tile, an 8x8 block or a triangle at a few points, checks the prediction, and interpolates if the error is under 2 of 255 levels. Otherwise it shades fully.
- **Only what changed.** Incremental frames redraw dirty tiles only and are bit-identical to full redraws (tested).
- **All cores, no special headers.** When one core cannot keep up, up to four draw horizontal bands of the same frame in plain workers. The joined picture is identical to one core's, bit for bit (tested).
- **It sleeps.** Static, hidden or off-screen scenes cost nothing. Under load it lowers resolution before it drops frames, then sharpens when motion stops.

## Benchmarks

<!--BENCH-->
Median of 5 fresh browser launches. Chromium 159, 1280x720, 4-core 2.1 GHz Xeon, **no GPU**. three.js r188, tree-shaken, instanced, same lights, materials and MSAA. Ogee uses one thread; Chromium's software WebGL uses four.

| Scene | three.js frame | Ogee frame, software | three.js CPU, all processes | Ogee CPU | three.js script, GPU path | Ogee script, GPU path |
|---|---|---|---|---|---|---|
| Shapes with shadows | 55 ms | **15 ms** (3.6×) | 65 ms | **17 ms** (3.7×) | 0.43 ms | **0.20 ms** |
| One small moving part | 44 ms | **3.6 ms** (12×) | 53 ms | **4.5 ms** (12×) | 0.40 ms | **0.17 ms** |
| 1,000 spinning meshes | 150 ms | **61 ms** (2.5×) | 159 ms | **64 ms** (2.5×) | 0.40 ms | **0.17 ms** |
| 10,000 moving cubes | 120 ms | **49 ms** (2.4×) | 129 ms | **52 ms** (2.5×) | 1.51 ms | **0.29 ms** |

For 10,000 cubes as separate three.js meshes instead of an expert-written InstancedMesh: 146 ms per frame, 26 ms of it script, 7598 draw calls. Ogee batches automatically: 2 draw calls.

On the GPU path through the same software driver, frame times are 45 vs 55 ms, 33 vs 44 ms, 147 vs 150 ms, 107 vs 120 ms (Ogee vs three.js, same order). Pixel work is similar; the gain there is script time and download.

| Same product scene | three.js | Ogee | Ogee `worker:true` |
|---|---|---|---|
| Lighthouse 13 mobile performance, median of 3 | 65 | 96 | **100** |
| Total blocking time | 99 s | 0.2 s | **7 ms** |
| Speed index | 5.7 s | 0.6 s | **0.6 s** |
| Transfer, engine + scene, gzip | 138 KB | **50 KB** | same |
| Tokens to write it (o200k) | 541 | **151** | same |
| WebGL unavailable | throws, blank page | renders | renders |

Lighthouse ran on the same machine without a GPU, which is the worst case for three.js. three.js can also be moved to a worker by hand.

Against Blender 5.3.1, headless, same scene, process start to PNG: **0.12 s** for `ogee shot`, 14.4 s for Cycles at 32 samples, 6.2 s at 1 sample with denoising. EEVEE did not start without a GPU. Cycles is a path tracer with bounced light, so this compares time to a usable image, not equal physics. Scene files: 305 B compiled Ogee, 204 KB exported .glb.

Reproduce: `cd bench && npm i && cd .. && npm run bench`, `node bench/lh.mjs`, `python bench/blender.py CYCLES 32 out.png`.

## In production

- **Errors have codes.** `fetch`, `unsupported`, `csp`, `binary`, `version`, or a list of source errors with lines and fixes. Check `supported()` first and show a picture if it is false: Ogee needs WebAssembly SIMD (Chrome 91, Firefox 89, Safari 16.4 or newer).
- **Content-Security-Policy.** `script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'`. Without `worker-src` it draws on one core.
- **Bundlers.** Vite works without configuration, wasm and workers included (tested with Vite 6).
- **Ship `.ogb`, not source.** `ogee build scene.og` compiles ahead of time and saves the 14 KB compiler. The format has a version: rebuild when you update Ogee.
- **GPU loss is handled.** The scene comes back by itself.
- **Reduced motion is respected.** Visitors who ask for it get a still frame.
- **Tested against damage.** Corrupted files and random source are thrown at a build of the kernel that traps on any out-of-bounds access. GPU and CPU pictures are compared for every example. Run `npm test`, `npm run test:browser` and `sh test/checked.sh`.
- **Types** are included.

## Limits

- No image textures, skeletal animation, or refraction. Opacity is dithered, not blended.
- One shadow-casting light. No bounced light. Ambient occlusion is analytic and covers the 8 largest objects.
- `ext` outlines cannot have holes; cut them with `blob`.
- Imported meshes keep shape and base material only.
- **Not yet tested on physical phones or real GPUs.** The GPU path has only run on a software WebGL driver. Test on your target devices before you ship.
- It is not a modelling application. It replaces an authoring tool where the result is a real-time web scene, not where you need sculpting, simulation or film rendering.

MIT
