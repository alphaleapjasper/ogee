# Working on this repo
Using Ogee: read SPEC.md (1.8k tokens, complete). Changing Ogee:

kernel/m.h      SIMD primitives, maths, bump allocator
kernel/geo.h    geometry synthesis: revolve, box, tube, extrude, implicit surfaces, clustering LODs
kernel/ogee.c   binary decoder, motion VM, camera, culling, AO occluders, shadow map
kernel/shade.h  lighting for 4 fragments per call. Its GLSL twin is in src/gl.js: change both, then run test/parity.mjs
kernel/tile.h   binning, 4x MSAA raster, error-bounded shading, dirty tiles, picking, GPU batches
src/compile.js  text -> binary. src/ogee.js client runtime + power governor. src/gl.js WebGL2 backend
src/tools.js    check/probe/shot/html used by bin/ogee.js and src/mcp.js
web/            the site: index.html and world/ are the valley, lab.html the workshop. `node web/build.mjs` writes web/out

Build: `sh build.sh` (clang with wasm32 target, wasm-ld; wasm-opt if present), then `node dist.mjs` (esbuild from bench/).
Test: `npm test` (core + site + fuzz, no dependencies), `npm run test:browser` (GPU parity, worker mode, failure modes; Playwright). All must pass.
`node test/fuzz.mjs SECONDS SEED` corrupts scenes and source at random: it must never hang, throw or let the compiler accept what the kernel rejects.
After any kernel change also run `sh test/checked.sh`: the same on a build that traps on out-of-bounds access.

Invariants
1. An incremental frame equals a full redraw, bit for bit. Anything that lets one object affect distant pixels must be added to smark().
2. CPU and GPU output agree on every example: above 34 dB per 4x4 block and 24 dB per pixel (antialiasing differs on pixel-thin lines).
3. dist/ogee.wasm stays under 38 KB gzipped.
4. The library has no dependencies. Benchmark opponents live in bench/ only.
5. Compile errors carry line, code, msg, and a fix whenever one can be guessed. Nothing is silently ignored.
6. Changing the binary layout means bumping the version byte in both load() and compile().
7. Bands drawn by separate kernels (`cores`) join into exactly the picture one kernel draws. Nothing in a frame may depend on rows outside the band except the shadow map.
8. Equal channel code means equal values: the kernel copies such channels. So a register that is read across channels is never reused within a node.
