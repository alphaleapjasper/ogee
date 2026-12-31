# Changelog

## 0.2.1

Fixes only; scenes and code need no changes. Recommended for everyone, above all on phones.

- **Freeze:** a scene in which every shape has size 0 at one point, such as `sph 1 scl t` at its first frame, never finished drawing. The compiler never finished on an SVG path with a number right after `z`; it now reports an error.
- **One-file pages:** whether a page made with `ogee3d html` could start depended on chance, on which bytes the engine file happened to begin with.
- **Battery:** with several cores and reduced resolution, a scene that stopped moving kept switching between sharp and blurry instead of sleeping. It now sharpens once and sleeps.
- A shape or instance whose position or size is infinite or not a number, for example after an overflow, is skipped, and a camera or light value like that counts as 0. Either could read outside the kernel's memory.
- Scenes with tens of thousands of detailed shapes no longer reserve too little memory for triangles. Beyond 4 million triangles they switch to coarser detail.
- Shadows of shapes far larger than the scene are drawn up to 5 times faster.
- The compiler reports a constant too large for the engine (1e18) as an error on its line, instead of producing a file that does not load.

## 0.2.0

The npm package is called `ogee3d`. The language, the command and the import `{ ogee }` keep their name.

Rendering
- The software renderer draws on several cores when one is not enough. Helpers are plain workers without shared memory, so no special HTTP headers are needed. Output is identical to one core. Option `cores`, reading `scene.cores`.
- Faster rasteriser for small triangles, tighter depth rejection, shadow casters culled when their shadow cannot reach the picture.
- A value used in several properties is computed once.
- The GPU context can be lost and restored; the scene carries on.

Correctness
- Rounded boxes had wrong proportions at the highest detail level, seen close up (a buffer two entries short). Found by rendering the same scene in Blender. Every shape is now tested at every detail level, and the kernel is fuzzed with bounds checks on.
- `mod(i,k)` and `floor(i/k)` are exact for whole numbers. Before, `mod(7,7)` could give 7.
- Children no longer inherit the size of a parent's shape, only its `pos rot scl`.
- `scene.host()` handles stay valid when memory grows. `set()` inside `on()` no longer starts extra loops.
- Scenes at reduced resolution sharpen once and then sleep.

Safety
- Damaged `.ogb` files are rejected instead of being read past their end. A fuzz test covers this and the compiler.
- Loading errors carry a code: `fetch`, `unsupported`, `csp`, `binary`, `version`. `supported()` tells you up front.
- Reserved words used as labels, lets or vars, missing values, and oversized expressions are errors with a fix.

Added
- 12 showcase scenes in `examples/showcase`, measured against the originals.
- TypeScript definitions, CI, contributor and security guides.
- Source is formatted with prettier and clang-format. The built files are identical to before.

Breaking: the binary format is version 2. Rebuild `.ogb` files.

## 0.1.0

First version.
