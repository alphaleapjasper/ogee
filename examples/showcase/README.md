# Showcase

Twelve famous three.js and Blender works, remade in Ogee and measured. The eight three.js originals run unmodified next to our remakes. For the four Blender subjects we made our own scene and rendered it in both Cycles and Ogee.

Open one, from a clone of this repository: `node bin/ogee.js html examples/showcase/voxels.og`. Scenes with a `.js` file next to them (`drive`, `globe`, `crossing`, `pick`, `starship`) export one function: `(await import('./drive.js')).default(scene)`.

Median of 3 fresh browser launches, 1280x720, 4-core 2.1 GHz Xeon, **no GPU**, both sides through the same harness with the frame rate uncapped. The originals run unmodified, the official examples bundled and minified so that size is compared fairly. Ogee's automatic resolution scaling is off. A 1-pixel read-back after each frame makes the driver finish its work. Numbers: [results.json](results.json). Reproduce: `npm run bench:showcase`.

| three.js original | Ogee | Original, per frame | Ogee, per frame | | Original download | Ogee download |
|---|---|---|---|---|---|---|
| [The Aviator](https://github.com/yakudoo/TheAviator) | [`flight.og`](flight.og), 56 lines | 39 ms | 15 ms | **2.5× faster** | 163 KB | 51 KB |
| [Bruno Simon's portfolio (2019)](https://github.com/brunosimon/folio-2019) | [`drive.og`](drive.og), 49 lines + 274 of JavaScript | 403 ms | 13 ms | **32× faster** | 3,878 KB | 54 KB |
| [GitHub globe](https://github.com/janarosmonaliev/github-globe) | [`globe.og`](globe.og), 20 lines + 102 of JavaScript | 39 ms | 22 ms | **1.8× faster** | 374 KB | 52 KB |
| [Crossy Road in three.js](https://github.com/GeekBoySupreme/crossy-road) | [`crossing.og`](crossing.og), 57 lines + 264 of JavaScript | 120 ms | 27 ms | **4.4× faster** | 143 KB | 54 KB |
| [points / waves](https://github.com/mrdoob/three.js) | [`waves.og`](waves.og), 9 lines | 5.5 ms | 24 ms | 4.4× slower | 124 KB | 50 KB |
| [instancing / dynamic](https://github.com/mrdoob/three.js) | [`mosaic.og`](mosaic.og), 14 lines | 136 ms | 52 ms | **2.6× faster** | 133 KB | 50 KB |
| [interactive / cubes](https://github.com/mrdoob/three.js) | [`pick.og`](pick.og), 14 lines + 16 of JavaScript | 30 ms | 14 ms | **2.1× faster** | 126 KB | 51 KB |
| [geometry / minecraft](https://github.com/mrdoob/three.js) | [`voxels.og`](voxels.og), 21 lines | 65 ms | 28 ms | **2.3× faster** | 134 KB | 51 KB |

| Blender classic | Ogee | Cycles, one frame | Ogee, one frame | Ogee download |
|---|---|---|---|---|
| [The Donut](https://www.blenderguru.com/tutorials/blender-donut-v5-tutorial) | [`donut.og`](donut.og), 43 lines | 32 s | 23 ms | 51 KB |
| [Loop of rings](https://github.com/CGArtPython/blender_plus_python) | [`rings.og`](rings.og), 20 lines | 27 s | 39 ms | 50 KB |
| [Phyllotaxis flower](https://github.com/njanakiev/blender-scripting) | [`bloom.og`](bloom.og), 16 lines | 30 s | 33 ms | 50 KB |
| [Spaceship Generator](https://github.com/a1studmuffin/SpaceshipGenerator) | [`starship.og`](starship.og), 47 lines + 4 of JavaScript | 14 s | 19 ms | 51 KB |

## Read this before quoting the numbers

- **points / waves** is slower in Ogee: 24 ms against 5.5 ms. The original draws flat white discs, which is far less work per point. It is the faster one here.
- **The 32× for Bruno Simon's site is not like for like.** The original is a whole website with a large world, a physics engine and sound. Ours is one corner of it.
- Ogee spreads a frame over up to four cores, and so does Chromium's software WebGL. Counted as processor time over all cores, Ogee needs less in 2 of 8 scenes and more in 6: flight (51 against 46 ms), globe (79 against 44 ms), waves (82 against 8.9 ms), mosaic (167 against 150 ms), pick (49 against 34 ms), voxels (101 against 70 ms).
- These are remakes with our own artwork, not ports. Most add shadows, rounded edges and light the original does not have, and some leave things out. Each entry below says what.
- Cycles is a path tracer with bounced light, at 32 samples with denoising. It renders the geometry, materials, camera and lights exported from the Ogee scene; only the noise pattern on two materials is Blender's own. Compare the pictures and the time to get them, not the physics.
- No GPU was available. With one, both sides are far faster and the gap in frame time will be smaller. The download sizes stay as they are.

## The Aviator

| Original, three.js | Ogee |
|---|---|
| ![The Aviator, the original](img/flight-original.jpg) | ![The Aviator in Ogee](img/flight-ogee.jpg) |

By Karim Maaloul, Codrops, 2016. [Page](https://tympanus.net/codrops/2016/04/26/the-aviator-animating-basic-3d-scene-threejs), [source](https://github.com/yakudoo/TheAviator). Licence: free to build on, not to redistribute as is.

- **Both:** Low-poly plane over a rolling round sea, clouds, coins, follows the pointer.
- **Ogee adds:** Islands with houses and trees, boats, reflecting water.
- **Ogee lacks, or differs:** The original is a full game with enemies, energy and score. Ours is the flying scene.
- **Measured:** 39 ms per frame and 163 KB in 7 requests → 15 ms and 51 KB in 4. First picture after 569 → 141 ms. Scene: 56 lines, 1,886 bytes compiled.

## Bruno Simon's portfolio (2019)

| Original, three.js | Ogee |
|---|---|
| ![Bruno Simon's portfolio (2019), the original](img/drive-original.jpg) | ![Bruno Simon's portfolio (2019) in Ogee](img/drive-ogee.jpg) |

By Bruno Simon, 2019. [Page](https://bruno-simon.com), [source](https://github.com/brunosimon/folio-2019). Licence: MIT. Awwwards Site of the Month, November 2019.

- **Both:** Drive a toy car around an orange world, knock over bricks, pins and a ball.
- **Ogee adds:** Drives towards your finger. Driving, collisions and physics are in `drive.js`, with no library.
- **Ogee lacks, or differs:** The original is a whole site: a full physics engine, sound, project pages and baked lighting.
- **Measured:** 403 ms per frame and 3,878 KB in 175 requests → 13 ms and 54 KB in 5. First picture after 751 → 127 ms. Scene: 49 lines + 274 of JavaScript, 1,694 bytes compiled.

## GitHub globe

| Original, three.js | Ogee |
|---|---|
| ![GitHub globe, the original](img/globe-original.jpg) | ![GitHub globe in Ogee](img/globe-ogee.jpg) |

By Zhanarbek Osmonaliev, an open-source remake of the globe on GitHub's home page, 2021. [Page](https://github.blog/engineering/how-we-built-the-github-globe/), [source](https://github.com/janarosmonaliev/github-globe). Licence: MIT.

- **Both:** Dotted land, glowing rim, arcs between cities, drag to spin.
- **Ogee adds:** Arcs are live data: call `connect(from, to)`.
- **Ogee lacks, or differs:** The original also labels cities with 3D text.
- **Measured:** 39 ms per frame and 374 KB in 2 requests → 22 ms and 52 KB in 5. First picture after 993 → 115 ms. Scene: 20 lines + 102 of JavaScript, 701 bytes compiled.

## Crossy Road in three.js

| Original, three.js | Ogee |
|---|---|
| ![Crossy Road in three.js, the original](img/crossing-original.jpg) | ![Crossy Road in three.js in Ogee](img/crossing-ogee.jpg) |

By Shuvam Manna, 2020. [Page](https://github.com/GeekBoySupreme/crossy-road), [source](https://github.com/GeekBoySupreme/crossy-road). Licence: MIT.

- **Both:** Endless hop-across-the-road game with cars, trees and a score.
- **Ogee adds:** Rivers with moving logs, railways with express trains, coins, and an autopilot that plays when nobody does.
- **Ogee lacks, or differs:** The score is in `scene.game`; the page has to draw it.
- **Measured:** 120 ms per frame and 143 KB in 4 requests → 27 ms and 54 KB in 5. First picture after 774 → 196 ms. Scene: 57 lines + 264 of JavaScript, 1,625 bytes compiled.

## points / waves

| Original, three.js | Ogee |
|---|---|
| ![points / waves, the original](img/waves-original.jpg) | ![points / waves in Ogee](img/waves-ogee.jpg) |

By three.js examples. [Page](https://threejs.org/examples/#webgl_points_waves), [source](https://github.com/mrdoob/three.js). Licence: MIT.

- **Both:** 2,500 points rolling as two crossed waves, camera follows the pointer.
- **Ogee adds:** Lit, shaded, coloured spheres.
- **Ogee lacks, or differs:** The original draws flat white discs, which is far less work per point. It is the faster one here.
- **Measured:** 5.5 ms per frame and 124 KB in 3 requests → 24 ms and 50 KB in 4. First picture after 114 → 149 ms. Scene: 9 lines, 536 bytes compiled.

## instancing / dynamic

| Original, three.js | Ogee |
|---|---|
| ![instancing / dynamic, the original](img/mosaic-original.jpg) | ![instancing / dynamic in Ogee](img/mosaic-ogee.jpg) |

By three.js examples. [Page](https://threejs.org/examples/#webgl_instancing_dynamic), [source](https://github.com/mrdoob/three.js). Licence: MIT.

- **Both:** 10,000 moving instances repainted from the centre outwards.
- **Ogee adds:** Rounded blocks with shadows and distance haze.
- **Measured:** 136 ms per frame and 133 KB in 4 requests → 52 ms and 50 KB in 4. First picture after 936 → 238 ms. Scene: 14 lines, 546 bytes compiled.

## interactive / cubes

| Original, three.js | Ogee |
|---|---|
| ![interactive / cubes, the original](img/pick-original.jpg) | ![interactive / cubes in Ogee](img/pick-ogee.jpg) |

By three.js examples. [Page](https://threejs.org/examples/#webgl_interactive_cubes), [source](https://github.com/mrdoob/three.js). Licence: MIT.

- **Both:** 2,000 random boxes, the one under the pointer lights up.
- **Ogee adds:** Rounded, lit, slowly turning. Picking is one call: `s.pick(x, y)`.
- **Measured:** 30 ms per frame and 126 KB in 3 requests → 14 ms and 51 KB in 5. First picture after 193 → 108 ms. Scene: 14 lines + 16 of JavaScript, 572 bytes compiled.

## geometry / minecraft

| Original, three.js | Ogee |
|---|---|
| ![geometry / minecraft, the original](img/voxels-original.jpg) | ![geometry / minecraft in Ogee](img/voxels-ogee.jpg) |

By three.js examples. [Page](https://threejs.org/examples/#webgl_geometry_minecraft), [source](https://github.com/mrdoob/three.js). Licence: MIT.

- **Both:** A 128 x 128 block world from noise.
- **Ogee adds:** Shadows, sea, beaches, snow, drifting clouds and 300 trees.
- **Ogee lacks, or differs:** The original has a block texture and first-person flying. Ours is a slow aerial orbit.
- **Measured:** 65 ms per frame and 134 KB in 4 requests → 28 ms and 51 KB in 4. First picture after 293 → 201 ms. Scene: 21 lines, 1,370 bytes compiled.

## The Donut

| Same scene in Blender, Cycles | Ogee |
|---|---|
| ![The Donut, rendered in Cycles](img/donut-original.jpg) | ![The Donut in Ogee](img/donut-ogee.jpg) |

After Andrew Price, Blender Guru. [Page](https://www.blenderguru.com/tutorials/blender-donut-v5-tutorial). Licence: own scene, original artwork.

- **Both:** The first thing almost everyone makes in Blender: iced donut, sprinkles, plate, coffee.
- **Ogee adds:** Turns live in the page.
- **Ogee lacks, or differs:** No bounced light: the shadow on the plate stays grey where Cycles tints it pink.
- **Measured:** 32 s for one frame in Cycles → 23 ms per frame, live. Download 51 KB, first picture after 283 ms. Scene: 43 lines, 1,262 bytes compiled.

## Loop of rings

| Same scene in Blender, Cycles | Ogee |
|---|---|
| ![Loop of rings, rendered in Cycles](img/rings-original.jpg) | ![Loop of rings in Ogee](img/rings-ogee.jpg) |

After CG Python, loop_of_rings. [Page](https://github.com/CGArtPython/blender_plus_python). Licence: original script MIT; own scene.

- **Both:** 50 metal rings, each a little wider and a little later than the last.
- **Ogee lacks, or differs:** Rings do not mirror each other, so Ogee's copper is darker.
- **Measured:** 27 s for one frame in Cycles → 39 ms per frame, live. Download 50 KB, first picture after 162 ms. Scene: 20 lines, 742 bytes compiled.

## Phyllotaxis flower

| Same scene in Blender, Cycles | Ogee |
|---|---|
| ![Phyllotaxis flower, rendered in Cycles](img/bloom-original.jpg) | ![Phyllotaxis flower in Ogee](img/bloom-ogee.jpg) |

After a classic of Blender Python scripting, for example CG Python and Nikolai Janakiev. [Page](https://github.com/njanakiev/blender-scripting). Licence: original scripts MIT; own scene.

- **Both:** Petals placed by the golden angle.
- **Ogee adds:** 420 petals that breathe.
- **Ogee lacks, or differs:** Colour does not bounce between petals, so the centre is less warm.
- **Measured:** 30 s for one frame in Cycles → 33 ms per frame, live. Download 50 KB, first picture after 165 ms. Scene: 16 lines, 617 bytes compiled.

## Spaceship Generator

| Same scene in Blender, Cycles | Ogee |
|---|---|
| ![Spaceship Generator, rendered in Cycles](img/starship-original.jpg) | ![Spaceship Generator in Ogee](img/starship-ogee.jpg) |

After Michael Davies. [Page](https://github.com/a1studmuffin/SpaceshipGenerator). Licence: original script MIT; own design.

- **Both:** A new ship for every seed, built from boxes, panels and engines.
- **Ogee adds:** A new ship on every tap, at once.
- **Ogee lacks, or differs:** The original makes far more detailed hulls and uses textures. Ours is a simpler toy.
- **Measured:** 14 s for one frame in Cycles → 19 ms per frame, live. Download 51 KB, first picture after 110 ms. Scene: 47 lines + 4 of JavaScript, 2,647 bytes compiled.

## Credits

The originals belong to their authors, linked above. None of their code, models, textures or sounds are in this repository, and they do not endorse Ogee. Pictures of the originals are shown for comparison. The land mask of the globe comes from Natural Earth, public domain.
