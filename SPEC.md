# Ogee 1 — language
One statement per line (`;` also separates, `//` comments). Tokens split on spaces, so no spaces inside an expression unless in ( ). Y up, right-handed, camera looks toward `at`. Angles: degrees for rot/fov, radians inside sin/cos. Colors #rgb/#rrggbb. Every shape is centered on its origin. Unknown words are errors with a fix, never ignored.

## Scene (all optional; defaults already look lit)
cam x y z at x y z fov 40 roll 0        // fov spans the smaller screen side: portrait phones just work
sun x y z col #fff i 3 sh 1 soft 1      // x y z = direction toward the sun; sh 0 = no shadow; soft 2 = softer
sky TOP HORIZON GROUND i 1 ao .85       // ambient light + reflections (or 2 colors: TOP GROUND); ao = contact darkening
disc x y z size 25 col #fff i 3         // softbox in that direction: reflections + fill, max 4
lamp x y z col #fff i 10 r 20           // point light, max 8, no shadow
bg #color | bg TOP BOTTOM | bg sky | bg none   // none = transparent canvas
fog #color density                      // try .02 to .1
tone soft|film|none exp 1
mat NAME #color m 0 r .5 e 0            // metal, roughness, emission; plus one pattern: chk checks|str stripes|grd grid lines|noi noise, then SCALE #color2

## Shapes:  [label:] shape args [material|#color] [props]
box w [h d] [bev r]        sph r              pln w [d]   (ground, faces +Y)
cyl r h [rTop] [bev r]     cone r h [bev r]   cap r h (h = straight part)   tor R r (lies flat)
lathe r,y r,y ... [bev r] [smooth]            // revolve a profile, bottom to top, start/end at r=0 to close
tube x,y,z x,y,z ... rad .05 [closed]         // smooth path; repeat a point for a sharp corner
ext x,y x,y ... depth .2 [bev r]              // extrude an outline; or ext "SVG path d" size 2 depth .3
text "HELLO" size [rad stroke] [each]         // A-Z 0-9 .,!?-+:'/=()%#&$<>* ; each = one instance per letter, i = letter
mesh "model.glb"                              // .glb .obj, compile time; size counts toward payload
grp                                           // no shape, only a parent
blob [res 48]                                 // implicit solid; following lines sculpt it, order matters:
+ sph r | box w h d | cap r h | cyl r h | tor R r | ell rx ry rz   at x y z rot x y z k BLEND rd ROUND mir
- ... (cut)   & ... (keep overlap)            // k .1 melts parts together, mir mirrors across x=0

Props (each value may be an expression; shape args are constants):
pos x y z | pos VEC      rot x y z (roll z, then pitch x, then yaw y)      scl s | scl x y z      col COLOR      a opacity (dithered)
n COUNT (instances)      in LABEL (parent)               nosh (casts no shadow) hid (hidden)   host (JS drives it)
If a parent has n instances every child is made once per parent instance. Children follow the parent's pos, rot and scl, not its shape size.
Labels, lets, vars and materials cannot reuse a word of this language (a, n, t, i, r, e, m, in ...).

## Expressions
t seconds, i instance index, n count, p parent's index, pi, tau, + - * / % ^ < >
sin cos tan atan(y,x) abs floor ceil round fract sqrt exp log sign min max pow mod(a,b) clamp(x,a,b) mix(a,b,x) step(e,x) smooth(a,b,x) if(c,a,b) — c true when >0
hash(x) 0..1, rand(i,seed) 0..1, noise(x) -1..1 smooth, osc(x) 0..1 sine with period 1, tri(x) 0..1, loop(t,secs)
key(x, t0,v0, t1,v1, ...) keyframes. Ease by name: key in-out, keyl linear, keyo out, keyi in, keyb overshoot, keys spring, keyh hold. Stagger: key(t-i*.1, ...). Repeat: key(loop(t,4), ...)
Vectors for pos/scl/rot: vec(x,y,z) grid(nx,ny,nz,gap) ring(r) disc(r) ball(r) helix(r,h,turns) rnd(sx,sy,sz,seed) — they add and multiply: pos ring(3)+vec(0,sin(t+i),0)
Colors: hsl(h,s,l) rgb(r,g,b) 0..1, mix(#f00,#00f,x)
let NAME expr       // macro, may use t and i
var NAME 0          // set from JS. Built in: mx my pointer -1..1, dn pressed, sc page scroll 0..1, asp aspect
def NAME a b ... end   // prefab. Use: NAME 1 2 pos .. n 20 ; inside, i counts within one copy, p = which copy

## Example
cam 0 2 7 at 0 .8 0
mat floor #eee r .9
mat red #e43 r .3
pln 30 floor
ball: sph .5 red pos 0 .5+abs(sin(t*3)) 0
box .2 #28f n 24 bev .03 pos ring(2)+vec(0,.3,0) rot 0 t*40+i*15 0 scl .6+.4*osc(t+i/n)

## Run
import {ogee} from 'ogee3d'; const s = await ogee(canvas, 'scene.ogb' | bytes | source)
s.set('name',v)  s.pick(x,y) -> {name,node,i}|null (css px)  s.on=(t,dt)=>{}  s.pause() s.play() s.stop()  s.signal (aborted by stop: use it for your listeners)  s.draw(t)  s.stats  s.hide('label')
s.host('label') -> {n,x,y,z,rx,ry,rz,sx,sy,sz} Float32Arrays; write them inside s.on. The handle can be kept
Options: worker true (render off the main thread; pick and stats return promises, no on/host), cores 4 (software renderer), backend 'auto'|'cpu'|'gpu', fps 60, dpr, width/height, manual (you call draw), reduced, still
It sleeps when nothing moves, when hidden or off-screen, and lowers resolution before dropping frames.
Errors carry e.code: fetch, unsupported (no WASM SIMD; test first with supported()), csp (add 'wasm-unsafe-eval' to script-src, and worker-src 'self' for several cores), binary, version (rebuild the .ogb).
Limits, each a compile error: 64 materials, 8 lamps, 4 discs, 64 vars, 64 blob parts, 4,000 operations per expression.

## Agent loop
The npm package is ogee3d. Not installed: npx ogee3d probe f.og ...
ogee probe f.og -t 0,1 --map   -> errors with fixes, or what is visible, where, how big, plus warnings. No image needed.
ogee shot f.og -t 0,.5,1,1.5   -> one contact-sheet PNG to judge motion
ogee html f.og | ogee build f.og | ogee video f.og -d 4
