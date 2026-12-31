// ===== physically based shading, 4 fragments per call. GLSL twin lives in src/gl.js =====
typedef struct {
  V q0, qx, qy;
  f32 x0, y0;
  u32 vi, mi;
  V c0, cx, cy;
  u32 fast, p_[3];
} Set; // q=(n/w,1/w) screen planes, relative to (x0,y0)
typedef struct {
  V dif, f0;
  Inst *in;
  u32 mat, pk, ao;
} MI; // dif=(rgb,roughness) f0=(rgb,emission)
static MI *mis;
static u32 ngl, nla;
static V kG[g_N];
static V kO[8][12];
static u32 ta[8], nta; // occluders touching the current tile
static void kset(void) {
  for (u32 i = 0; i < noc; i++)
    for (u32 j = 0; j < 12; j++) kO[i][j] = S(oc[i][j]);
  for (u32 i = 0; i < g_N; i++) kG[i] = S(G[i]);
  ngl = (u32)G[g_ngl];
  nla = (u32)G[g_nla];
}
static void aoall(void) {
  nta = G[42] > 0 ? noc : 0;
  for (u32 i = 0; i < nta; i++) ta[i] = i;
}
#define K3(i)                                                                                                          \
  (V3) { kG[i], kG[i + 1], kG[i + 2] }
INL V3 mix3(V3 a, V3 b, V t) { return (V3){mix4(a.x, b.x, t), mix4(a.y, b.y, t), mix4(a.z, b.z, t)}; }
INL V3 mad3(V3 a, V3 b, V t) { return (V3){mad(b.x, t, a.x), mad(b.y, t, a.y), mad(b.z, t, a.z)}; }
static NI V3
env4(V3 d, V ro) { // analytic studio sky: three-stop gradient + soft discs, prefiltered by roughness in closed form
  V o = S(1), ay = vmin(vabs(d.y), o), i = sub(o, ay), a = sub(o, mul(i, i));
  a = mix4(a, S(.45f), mul(ro, S(.6f)));
  V t = ss01(sat(mad(dvd(d.y, mad(ro, S(.7f), S(.04f))), S(.5f), S(.5f))));
  V3 h = K3(g_hor);
  V3 c = mix3(mix3(h, K3(g_gnd), a), mix3(h, K3(g_top), a), t);
  c.x = mul(c.x, kG[g_env]);
  c.y = mul(c.y, kG[g_env]);
  c.z = mul(c.z, kG[g_env]);
  V w = mad(mul(ro, ro), S(.8f), S(.006f));
  for (u32 k = 0; k < ngl; k++) {
    V *g = kG + g_glo + 8 * k;
    V cc = dot3(d, (V3){g[0], g[1], g[2]}), sz = sub(o, g[3]);
    V s = ss01(sat(mad(dvd(sub(cc, g[3]), w), S(.5f), S(.5f))));
    s = mul(s, dvd(sz, mad(w, S(.5f), sz)));
    c = mad3(c, (V3){g[4], g[5], g[6]}, s);
  }
  return c;
}
static u32 shu;                     // set when any sample fell in a penumbra
static NI V sh4(V3 P, V3 N, V nL) { // 1 = lit
  f32 tx = 2 * fc[2] / SR;
  V of = S(tx * 1.6f);
  P = mad3(P, N, of);
  V k = S(SR * .5f / fc[2]);
  V u = mad(sub(dot3(P, (V3){S(Lu[0]), S(Lu[1]), S(Lu[2])}), S(fc[0])), k, S(SR * .5f - .5f)),
    v = mad(sub(dot3(P, (V3){S(Lv[0]), S(Lv[1]), S(Lv[2])}), S(fc[1])), k, S(SR * .5f - .5f)),
    h = add(dot3(P, (V3){S(Ld[0]), S(Ld[1]), S(Ld[2])}), S(tx * .6f));
  V fu = vflr(u), fv = vflr(v), iu = wasm_i32x4_trunc_sat_f32x4(fu), iv = wasm_i32x4_trunc_sat_f32x4(fv);
  fu = sub(u, fu);
  fv = sub(v, fv);
  i32 U[4], W[4];
  f32 NL[4];
  wasm_v128_store(NL, nL);
  f32 H[4], A[4], B[4], r[4];
  wasm_v128_store(U, iu);
  wasm_v128_store(W, iv);
  wasm_v128_store(H, h);
  wasm_v128_store(A, fu);
  wasm_v128_store(B, fv);
  for (u32 i = 0; i < 4; i++) {
    i32 x = U[i], y = W[i];
    if (NL[i] <= 0 || x < 2 || y < 2 || x >= (i32)SR - 3 || y >= (i32)SR - 3) {
      r[i] = 1;
      continue;
    }
    u32 b = (y - 1 >> 2) * (SR / 4) + (x - 1 >> 2), dx = (x + 2 >> 2) - (x - 1 >> 2),
        dy = ((y + 2 >> 2) - (y - 1 >> 2)) * (SR / 4);
    f32 h = H[i];
    if (smx[b] <= h && smx[b + dx] <= h && smx[b + dy] <= h && smx[b + dx + dy] <= h) {
      r[i] = 1;
      continue;
    }
    if (smn[b] > h && smn[b + dx] > h && smn[b + dy] > h && smn[b + dx + dy] > h) {
      r[i] = 0;
      continue;
    }
    shu = 1;
    V hh = S(H[i]), wx = F4(1 - A[i], 1, 1, A[i]);
    f32 *p = sm + (y - 1) * SR + x - 1; // 4x4 texels, bilinear 3x3 tent
#define RW(o) vand(wx, ge(hh, wasm_v128_load(p + (o) * SR)))
    V s = add(add(mul(RW(0), S(1 - B[i])), RW(1)), add(RW(2), mul(RW(3), S(B[i]))));
    r[i] = (L0(s, 0) + L0(s, 1) + L0(s, 2) + L0(s, 3)) * (1.f / 9);
  }
  return wasm_v128_load(r);
}
INL V hi3(V x, V y, V z) {
  V u = vxor(vxor(wasm_i32x4_mul(x, SI(73856093)), wasm_i32x4_mul(y, SI(19349663))), wasm_i32x4_mul(z, SI(83492791))),
    k = SI(0x45d9f3b);
  u = wasm_i32x4_mul(vxor(u, wasm_u32x4_shr(u, 16)), k);
  u = wasm_i32x4_mul(vxor(u, wasm_u32x4_shr(u, 16)), k);
  u = vxor(u, wasm_u32x4_shr(u, 16));
  return mul(wasm_f32x4_convert_u32x4(wasm_u32x4_shr(u, 8)), S(1.f / 16777216));
}
static __attribute__((noinline)) V vn3(V x, V y, V z) {
  V a = vflr(x), b = vflr(y), c = vflr(z), f = ss01(sub(x, a)), g = ss01(sub(y, b)), h = ss01(sub(z, c)),
    i = wasm_i32x4_trunc_sat_f32x4(a), j = wasm_i32x4_trunc_sat_f32x4(b), k = wasm_i32x4_trunc_sat_f32x4(c), o = SI(1),
    i1 = wasm_i32x4_add(i, o), j1 = wasm_i32x4_add(j, o), k1 = wasm_i32x4_add(k, o);
  return mix4(mix4(mix4(hi3(i, j, k), hi3(i1, j, k), f), mix4(hi3(i, j1, k), hi3(i1, j1, k), f), g),
              mix4(mix4(hi3(i, j, k1), hi3(i1, j, k1), f), mix4(hi3(i, j1, k1), hi3(i1, j1, k1), f), g), h);
}
static __attribute__((noinline)) V
pat1(MI *m, V3 P, V3 N, V fw) { // procedural surface with analytic filtering; returns blend to second colour
  Mat *t = mats + m->mat;
  Inst *p = m->in;
  V o[3], w[3], n_[3], is = S(1 / t->ps), z = S(0), one = S(1);
  fw = mul(fw, is);
  P.x = sub(P.x, SPL(p->r0, 3));
  P.y = sub(P.y, SPL(p->r1, 3));
  P.z = sub(P.z, SPL(p->r2, 3));
  V l = mad(p->r0, p->r0, mad(p->r1, p->r1, mul(p->r2, p->r2)));
  l = dvd(one, vsqrt(vmax(l, S(1e-20f))));
  V r0 = mul(p->r0, l), r1 = mul(p->r1, l), r2 = mul(p->r2, l);
#define AXP(k)                                                                                                         \
  {                                                                                                                    \
    V a = SPL(r0, k), b = SPL(r1, k), c = SPL(r2, k), n = mad(a, N.x, mad(b, N.y, mul(c, N.z)));                       \
    n_[k] = vabs(n);                                                                                                   \
    o[k] = mul(sub(mad(a, P.x, mad(b, P.y, mul(c, P.z))), mul(n, S(.004f))), is);                                      \
    w[k] = mul(fw, sub(S(1.02f), n_[k]));                                                                              \
  }
  AXP(0)
  AXP(1) AXP(2)
#define TRW(x)                                                                                                         \
  ({                                                                                                                   \
    V x_ = mul(x, S(.5f));                                                                                             \
    vabs(sub(sub(x_, vflr(x_)), S(.5f)));                                                                              \
  })
      V hf = S(.5f);
  if (m->pk == 1) {
    V c = one;
    for (u32 k = 0; k < 3; k++) {
      V h = mul(hf, w[k]);
      c = mul(c, dvd(mul(S(2), sub(TRW(sub(o[k], h)), TRW(add(o[k], h)))), w[k]));
    }
    return sub(hf, mul(hf, c));
  }
  if (m->pk == 2) {
    V x = add(o[0], o[1]), W = add(w[0], w[1]), h = mul(hf, W);
    return add(hf, dvd(sub(TRW(sub(x, h)), TRW(add(x, h))), W));
  }
  if (m->pk == 3) {
    V c = z;
    for (u32 k = 0; k < 3; k++) {
      V d = vabs(sub(o[k], vflr(add(o[k], hf)))), W = add(w[k], S(1e-4f));
      V q = mul(sat(mad(dvd(sub(S(.02f), d), W), one, hf)), vmin(one, dvd(S(.04f), W)));
      c = vmax(c, vand(q, lt(n_[k], S(.9f))));
    }
    return c;
  }
  V a = z;
  f32 am = .5f;
  for (u32 k = 0; k < 4; k++) {
    a = mad(vn3(o[0], o[1], o[2]), S(am), a);
    am *= .5f;
    for (u32 i = 0; i < 3; i++) o[i] = mad(o[i], S(2), S(7.3f));
  }
  return ss01(sat(mul(sub(a, S(.3f)), S(2.4f))));
}
static u32 patm; // 0 evaluate, 1 force first colour, 2 force second
static V patt(MI **m, V3 P, V3 N, V fw) {
  V r = S(0);
  u32 dn = 0;
  for (u32 i = 0; i < 4; i++) {
    if (dn >> i & 1 || !m[i]->pk) continue;
    u32 mk[4];
    for (u32 j = 0; j < 4; j++) {
      mk[j] = m[j] == m[i] ? ~0u : 0;
      if (mk[j]) dn |= 1 << j;
    }
    r = sel(pat1(m[i], P, N, fw), r, wasm_v128_load(mk));
  }
  return r;
}
#define SRGB(x)                                                                                                        \
  ({                                                                                                                   \
    V x_ = sat(x), a_ = vsqrt(x_);                                                                                     \
    V h_ = mad(mad(mad(mad(mad(S(131.810726f), a_, S(-413.757608f)), a_, S(517.800004f)), a_, S(-357.610208f)), a_,    \
                   S(387.068799f)),                                                                                    \
               a_, S(-10.228061f));                                                                                    \
    clamp4(sel(mul(x_, S(12.92f * 255)), h_, lt(x_, S(.0031308f))), S(0), S(255));                                     \
  })
static V3 sr4(V3 c) { return (V3){SRGB(c.x), SRGB(c.y), SRGB(c.z)}; }
static NI V3 fin4(V3 c) { // exposure, tone curve, sRGB -> 0..255
  V o = S(1);
  u32 t = (u32)G[g_tone];
  c.x = mul(c.x, kG[g_exp]);
  c.y = mul(c.y, kG[g_exp]);
  c.z = mul(c.z, kG[g_exp]);
  if (t == 1) {
    V x = vmin(c.x, vmin(c.y, c.z)), of = sel(sub(x, mul(S(6.25f), mul(x, x))), S(.04f), lt(x, S(.08f)));
    c.x = sub(c.x, of);
    c.y = sub(c.y, of);
    c.z = sub(c.z, of);
    V p = vmax(c.x, vmax(c.y, c.z)), m = ge(p, S(.76f));
    if (any(m)) {
      V np = sub(o, dvd(S(.0576f), add(p, S(-.52f)))), s = dvd(np, vmax(p, S(1e-6f))),
        g = sub(o, dvd(o, mad(S(.15f), sub(p, np), o)));
      c.x = sel(mix4(mul(c.x, s), np, g), c.x, m);
      c.y = sel(mix4(mul(c.y, s), np, g), c.y, m);
      c.z = sel(mix4(mul(c.z, s), np, g), c.z, m);
    }
  } else if (t == 2) {
#define FILM(x) dvd(mul(x, mad(x, S(2.51f), S(.03f))), mad(x, mad(x, S(2.43f), S(.59f)), S(.14f)))
    c.x = FILM(c.x);
    c.y = FILM(c.y);
    c.z = FILM(c.z);
  }
  return sr4(c);
}
INL V3 ray4(V fx, V fy) {
  V a = mul(sub(fx, S(Wd * .5f)), S(1 / fx_)), b = mul(sub(S(Ht * .5f), fy), S(1 / fx_));
  return (V3){add(S(cF[0]), mad(a, S(cR[0]), mul(b, S(cU[0])))), add(S(cF[1]), mad(a, S(cR[1]), mul(b, S(cU[1])))),
              add(S(cF[2]), mad(a, S(cR[2]), mul(b, S(cU[2]))))};
}
static u32 shen;
static V3 bg4(V fx, V fy) {
  u32 m = (u32)G[g_bgm];
  if (m == 1) return sr4(K3(g_bga));
  if (m == 2) return mix3(sr4(K3(g_bga)), sr4(K3(g_bgb)), mul(fy, S(1.f / Ht)));
  if (m == 3) return (V3){S(0), S(0), S(0)};
  V3 d = ray4(fx, fy);
  V l = dvd(S(1), vsqrt(dot3(d, d)));
  d.x = mul(d.x, l);
  d.y = mul(d.y, l);
  d.z = mul(d.z, l);
  return fin4(env4(d, S(.25f)));
}
typedef struct {
  V3 N, P, E;
  V nv, occ, w, dl;
  MI *m[4];
  u32 fl;
} Frag;
INL void frag(Frag *F, V fx, V fy, Set **s) { // reconstruct surface point from screen planes
  V q[4];
  f32 X[4], Y[4];
  wasm_v128_store(X, fx);
  wasm_v128_store(Y, fy);
  const V o = S(1);
  u32 ao = 0;
  F->fl = 0;
  for (u32 i = 0; i < 4; i++) {
    Set *e = s[i];
    q[i] = add(e->q0, add(mul(e->qx, S(X[i] - e->x0)), mul(e->qy, S(Y[i] - e->y0))));
    MI *m = F->m[i] = mis + e->vi;
    F->fl |= m->pk;
    ao |= m->ao;
  }
  tr4(q, q + 1, q + 2, q + 3);
  V w = dvd(o, vmax(q[3], S(1e-8f)));
  V3 d = ray4(fx, fy), N = {mul(q[0], w), mul(q[1], w), mul(q[2], w)};
  F->P = mad3((V3){kG[0], kG[1], kG[2]}, d, w);
  V nl = vsqrt(add(dot3(N, N), S(1e-20f))), il = dvd(o, nl);
  N.x = mul(N.x, il);
  N.y = mul(N.y, il);
  N.z = mul(N.z, il);
  F->occ = ao ? vmin(nl, o) : o;
  F->N = N;
  F->w = w;
  F->dl = vsqrt(dot3(d, d));
  il = dvd(S(-1), F->dl);
  F->E = (V3){mul(d.x, il), mul(d.y, il), mul(d.z, il)};
  F->nv = vmax(dot3(N, F->E), S(1e-3f));
}
INL V fpat(Frag *F) {
  return patt(F->m, F->P, F->N, mad(dvd(mul(F->w, F->dl), vmax(F->nv, S(.08f))), S(1 / fx_), S(1e-5f)));
}
static V pat4(V fx, V fy, Set **s) {
  Frag F;
  frag(&F, fx, fy, s);
  return fpat(&F);
}
static V3 shade4(V fx, V fy, Set **s) {
  Frag F;
  frag(&F, fx, fy, s);
  const V o = S(1), z = S(0);
  V3 N = F.N, P = F.P, E = F.E;
  V nv = F.nv, occ = F.occ, w = F.w, dl = F.dl;
  MI **m = F.m;
  V a = m[0]->dif, b = m[1]->dif, c = m[2]->dif, ro = m[3]->dif, e = m[0]->f0, f = m[1]->f0, g = m[2]->f0,
    em = m[3]->f0;
  if (F.fl) {
    V t = patm ? S(patm - 1.f) : fpat(&F);
    f32 tt[4];
    wasm_v128_store(tt, t);
    V *D[4] = {&a, &b, &c, &ro};
    for (u32 i = 0; i < 4; i++)
      if (m[i]->pk) {
        Mat *M = mats + m[i]->mat;
        *D[i] = mix4(*D[i], F4(M->p1 * (1 - M->m), M->p2 * (1 - M->m), M->p3 * (1 - M->m), L0(*D[i], 3)), S(tt[i]));
      }
  }
  tr4(&a, &b, &c, &ro);
  tr4(&e, &f, &g, &em);
  V3 A = {a, b, c}, F0 = {e, f, g};
  ro = vmax(ro, S(.045f));
  for (u32 i = 0; i < nta; i++) {
    V *k = kO[ta[i]];
    V q0 = mad(P.x, k[0], mad(P.y, k[1], mad(P.z, k[2], k[3]))),
      q1 = mad(P.x, k[4], mad(P.y, k[5], mad(P.z, k[6], k[7]))),
      q2 = mad(P.x, k[8], mad(P.y, k[9], mad(P.z, k[10], k[11]))), l2 = mad(q0, q0, mad(q1, q1, mul(q2, q2)));
    if (!any(lt(l2, S(9)))) continue;
    V3 g_ = {mad(q0, k[0], mad(q1, k[4], mul(q2, k[8]))), mad(q0, k[1], mad(q1, k[5], mul(q2, k[9]))),
             mad(q0, k[2], mad(q1, k[6], mul(q2, k[10])))};
    V d_ = dvd(dot3(N, g_), vsqrt(add(dot3(g_, g_), S(1e-12f))));
    V o_ = mul(sat(vneg(d_)), sat(mul(sub(dvd(o, vmax(l2, o)), S(1.f / 9)), S(1.125f))));
    occ = mul(occ, sub(o, mul(o_, kG[42])));
  }
  V a1 = mul(ro, ro), a2 = mul(a1, a1), i2 = sub(o, a2);
  V gv = vsqrt(mad(mul(nv, nv), i2, a2));
  V3 Ld_ = {z, z, z}, Ls = {z, z, z};
#define LIGHT(LX, CR, CG, CB, NL)                                                                                      \
  {                                                                                                                    \
    V3 H = {add(LX.x, E.x), add(LX.y, E.y), add(LX.z, E.z)};                                                           \
    V hl = dvd(o, vsqrt(add(dot3(H, H), S(1e-12f))));                                                                  \
    V nh = mul(add(dot3(N, LX), dot3(N, E)), hl), vh = mul(dot3(E, H), hl);                                            \
    V t = sub(o, mul(mul(nh, nh), i2)), Dg = dvd(a2, mul(S(PI), mul(t, t))),                                           \
      Vs = dvd(S(.5f), add(mul(NL, gv), mul(nv, vsqrt(mad(mul(NL, NL), i2, a2)))));                                    \
    V y = sub(o, sat(vh)), y2 = mul(y, y), y5 = mul(mul(y2, y2), y);                                                   \
    V sp = mul(mul(Dg, Vs), NL);                                                                                       \
    V dk = mul(NL, S(1 / PI));                                                                                         \
    Ld_.x = mad(CR, dk, Ld_.x);                                                                                        \
    Ld_.y = mad(CG, dk, Ld_.y);                                                                                        \
    Ld_.z = mad(CB, dk, Ld_.z);                                                                                        \
    Ls.x = mad(mul(CR, sp), mad(sub(o, F0.x), y5, F0.x), Ls.x);                                                        \
    Ls.y = mad(mul(CG, sp), mad(sub(o, F0.y), y5, F0.y), Ls.y);                                                        \
    Ls.z = mad(mul(CB, sp), mad(sub(o, F0.z), y5, F0.z), Ls.z);                                                        \
  }
  {
    V3 L = {S(Ld[0]), S(Ld[1]), S(Ld[2])};
    V nL = dot3(N, L);
    if (any(gt(nL, z))) {
      nL = vmax(nL, z);
      V k = o;
      if (shen) {
        k = vand(k, gt(nL, z));
        k = sub(o, mul(kG[g_shs], sub(o, sh4(P, N, nL))));
      }
      V cr = mul(kG[g_sc], k), cg = mul(kG[g_sc + 1], k), cb = mul(kG[g_sc + 2], k);
      LIGHT(L, cr, cg, cb, nL)
    }
  }
  for (u32 i = 0; i < nla; i++) {
    V *g_ = kG + g_lam + 8 * i;
    V3 L = {sub(g_[0], P.x), sub(g_[1], P.y), sub(g_[2], P.z)};
    V d2 = add(dot3(L, L), S(1e-4f)), di = dvd(o, vsqrt(d2));
    L.x = mul(L.x, di);
    L.y = mul(L.y, di);
    L.z = mul(L.z, di);
    V nL = vmax(dot3(N, L), z);
    V x = dvd(d2, mul(g_[3], g_[3])), wn = sat(sub(o, mul(x, x)));
    V at = mul(mul(wn, wn), mul(di, di));
    if (any(gt(mul(nL, at), z))) {
      V cr = mul(g_[4], at), cg = mul(g_[5], at), cb = mul(g_[6], at);
      LIGHT(L, cr, cg, cb, nL)
    }
  }
  // ambient: diffuse irradiance from the 3-stop sky + discs; specular from prefiltered env with split-sum fit
  V hy = mad(N.y, S(.5f), S(.5f)), hw = mul(mul(kG[g_hw], S(.35f)), sub(o, mul(N.y, N.y)));
  V3 I = mix3(mix3(K3(g_gnd), K3(g_top), hy), K3(g_hor), hw);
  I.x = mul(I.x, kG[g_env]);
  I.y = mul(I.y, kG[g_env]);
  I.z = mul(I.z, kG[g_env]);
  for (u32 k = 0; k < ngl; k++) {
    V *g_ = kG + g_glo + 8 * k;
    I = mad3(I, (V3){g_[4], g_[5], g_[6]}, mul(sub(o, mul(g_[3], g_[3])), vmax(dot3(N, (V3){g_[0], g_[1], g_[2]}), z)));
  }
  V tn = mul(S(2), nv);
  V3 Rf = env4((V3){sub(mul(tn, N.x), E.x), sub(mul(tn, N.y), E.y), sub(mul(tn, N.z), E.z)}, ro);
  V r0 = sub(o, ro), r1 = mad(ro, S(-.0275f), S(.0425f)), r2 = mad(ro, S(-.572f), S(1.04f)),
    r3 = mad(ro, S(.022f), S(-.04f));
  V a4 = mad(vmin(mul(r0, r0), exp2_4(mul(S(-9.28f), nv))), r0, r1);
  V ax = mad(S(-1.04f), a4, r2), ay = mul(mad(S(1.04f), a4, r3), kG[g_env]);
  ax = mul(ax, occ);
  ay = mul(ay, occ);
#define OUT(k) add(add(mul(A.k, add(add(Ld_.k, mul(I.k, occ)), em)), Ls.k), mul(Rf.k, mad(F0.k, ax, ay)))
  V3 C = {OUT(x), OUT(y), OUT(z)};
  if (G[g_fd] > 0) {
    V t = mul(mul(w, dl), kG[g_fd]);
    C = mix3(K3(g_fog), C, exp2_4(mul(S(-1.44269504f), mul(t, t))));
  }
  return fin4(C);
}
