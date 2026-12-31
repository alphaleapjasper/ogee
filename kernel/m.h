// SIMD + memory primitives. No libc.
#include <wasm_simd128.h>
typedef v128_t V;
typedef float f32;
typedef unsigned u32;
typedef int i32;
typedef unsigned short u16;
typedef unsigned char u8;
#define EX(n)          __attribute__((export_name(#n)))
#define NI             __attribute__((noinline))
#define COLD           __attribute__((minsize, noinline))
#define INL            static inline __attribute__((always_inline))
#define S(x)           wasm_f32x4_splat(x)
#define SI(x)          wasm_i32x4_splat(x)
#define F4(a, b, c, d) wasm_f32x4_make(a, b, c, d)
#define add            wasm_f32x4_add
#define sub            wasm_f32x4_sub
#define mul            wasm_f32x4_mul
#define dvd            wasm_f32x4_div
#define vmin           wasm_f32x4_pmin
#define vmax           wasm_f32x4_pmax
#define vsqrt          wasm_f32x4_sqrt
#define vabs           wasm_f32x4_abs
#define vneg           wasm_f32x4_neg
#define vflr           wasm_f32x4_floor
#define gt             wasm_f32x4_gt
#define ge             wasm_f32x4_ge
#define lt             wasm_f32x4_lt
#define vand           wasm_v128_and
#define vor            wasm_v128_or
#define vxor           wasm_v128_xor
#define sel            wasm_v128_bitselect /* sel(a,b,mask): mask?a:b */
#define any            wasm_v128_any_true
#define all            wasm_i32x4_all_true
#define L0(v, i)       wasm_f32x4_extract_lane(v, i)
#define LI(v, i)       wasm_u32x4_extract_lane(v, i)
#define SPL(v, i)      wasm_i32x4_shuffle(v, v, i, i, i, i)
#define mad(a, b, c)   add(mul(a, b), c)
#define PI             3.14159265358979f
typedef struct {
  V x, y, z;
} V3;
INL f32 fmn(f32 a, f32 b) { return a < b ? a : b; }
INL f32 fmx(f32 a, f32 b) { return a > b ? a : b; }
INL f32 clampf(f32 x, f32 a, f32 b) { return x < a ? a : x > b ? b : x; }
INL i32 imn(i32 a, i32 b) { return a < b ? a : b; }
INL i32 imx(i32 a, i32 b) { return a > b ? a : b; }
#define sqrtf  __builtin_sqrtf
#define floorf __builtin_floorf
#define fabsf  __builtin_fabsf
#define ceilf  __builtin_ceilf
INL V clamp4(V x, V a, V b) { return vmin(vmax(x, a), b); }
INL V sat(V x) { return vmin(vmax(x, S(0)), S(1)); }
INL V mix4(V a, V b, V t) { return add(a, mul(sub(b, a), t)); }
INL V dot3(V3 a, V3 b) { return add(mad(a.x, b.x, mul(a.y, b.y)), mul(a.z, b.z)); }
INL V ss01(V x) { return mul(mul(x, x), sub(S(3), add(x, x))); }
static V sin4(V x) {
  V k = wasm_f32x4_nearest(mul(x, S(0.318309886f)));
  V r = sub(sub(x, mul(k, S(3.140625f))), mul(k, S(9.67653589793e-4f)));
  V s = wasm_i32x4_shl(wasm_i32x4_trunc_sat_f32x4(k), 31), r2 = mul(r, r);
  V p = mad(r2, mad(r2, mad(r2, mad(r2, S(2.6083159e-6f), S(-1.9810700e-4f)), S(8.3330255e-3f)), S(-1.6666657e-1f)),
            S(1));
  return vxor(mul(r, p), s);
}
INL V cos4(V x) { return sin4(add(x, S(PI / 2))); }
static V exp2_4(V x) {
  x = clamp4(x, S(-126), S(126));
  V f = vflr(x), r = sub(x, f);
  V p = mad(r, mad(r, mad(r, mad(r, S(0.0135557f), S(0.0520323f)), S(0.2413793f)), S(0.6930292f)), S(1));
  return mul(p, wasm_i32x4_shl(wasm_i32x4_add(wasm_i32x4_trunc_sat_f32x4(f), SI(127)), 23));
}
static V log2_4(V x) {
  V e = wasm_f32x4_convert_i32x4(wasm_i32x4_sub(wasm_u32x4_shr(x, 23), SI(127)));
  V m = vor(vand(x, SI(0x7fffff)), SI(0x3f800000)), y = sub(m, S(1));
  V p = mad(
      y,
      mad(y,
          mad(y, mad(y, mad(y, mad(y, S(-0.0258411f), S(0.1217798f)), S(-0.2778056f)), S(0.4575486f)), S(-0.7181452f)),
          S(1.4424618f)),
      S(0));
  return add(e, p);
}
INL V pow4(V a, V b) { return vand(exp2_4(mul(b, log2_4(a))), gt(a, S(0))); }
static f32 sinf_(f32 x) { return L0(sin4(S(x)), 0); }
static f32 cosf_(f32 x) { return sinf_(x + PI / 2); }
INL V hash4(V x) { // identical integer hash in GLSL
  V u = add(x, S(0));
  V k = SI(0x45d9f3b);
  u = wasm_i32x4_mul(vxor(u, wasm_u32x4_shr(u, 16)), k);
  u = wasm_i32x4_mul(vxor(u, wasm_u32x4_shr(u, 16)), k);
  u = vxor(u, wasm_u32x4_shr(u, 16));
  return mul(wasm_f32x4_convert_u32x4(wasm_u32x4_shr(u, 8)), S(1.f / 16777216));
}
INL void tr4(V *a, V *b, V *c, V *d) {
  V p = wasm_i32x4_shuffle(*a, *b, 0, 4, 1, 5), q = wasm_i32x4_shuffle(*c, *d, 0, 4, 1, 5),
    r = wasm_i32x4_shuffle(*a, *b, 2, 6, 3, 7), s = wasm_i32x4_shuffle(*c, *d, 2, 6, 3, 7);
  *a = wasm_i64x2_shuffle(p, q, 0, 2);
  *b = wasm_i64x2_shuffle(p, q, 1, 3);
  *c = wasm_i64x2_shuffle(r, s, 0, 2);
  *d = wasm_i64x2_shuffle(r, s, 1, 3);
}
static V atan4_(V y, V x) {
  V ax = vabs(x), ay = vabs(y), mx = vmax(ax, ay), mn = vmin(ax, ay), a = dvd(mn, vmax(mx, S(1e-20f))), s = mul(a, a);
  V r = mad(mul(mad(mad(S(-0.0464964749f), s, S(0.15931422f)), s, S(-0.327622764f)), s), a, a);
  r = sel(sub(S(PI / 2), r), r, gt(ay, ax));
  r = sel(sub(S(PI), r), r, lt(x, S(0)));
  return sel(vneg(r), r, lt(y, S(0)));
}
// bump heap: [persistent][frame scratch...]
extern u8 __heap_base;
static u32 hp;
static void need(u32 e) {
  u32 h = __builtin_wasm_memory_size(0) << 16;
  if (e > h) __builtin_wasm_memory_grow(0, ((e - h) >> 16) + 1 + ((h >> 16) >> 3));
}
static void *al(u32 n) {
  if (!hp) hp = ((u32)&__heap_base + 15) & ~15u;
  u32 p = hp;
  hp = (hp + n + 15) & ~15u;
  need(hp + 64);
  return (void *)p;
}
// Infinite, NaN or beyond 1e18. Such a number must not reach the rasteriser: loops would not end and indices would
// leave their tables. It is stopped wherever numbers come in: rf() constants in the file, mend() shapes, evalnode()
// instances, tick() camera and lights. Compared as integers, because -ffast-math assumes that NaN does not exist
#define HUGE_(v)   ((V)wasm_i32x4_gt(wasm_v128_and(v, SI(0x7fffffff)), SI(0x5d800000)))
#define AL(T, n)   ((T *)al(sizeof(T) * (n)))
#define cpy        __builtin_memcpy
#define zero(p, n) __builtin_memset(p, 0, n)
