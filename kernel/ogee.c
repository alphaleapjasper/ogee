#include "m.h"
#include "geo.h"
#define LODOF(r) ((r) < 21 ? 3 : (r) < 64 ? 2 : (r) < 188 ? 1 : 0)
// ===== scene =====
typedef struct {
  u32 op;
  f32 k;
} Ins;
typedef struct {
  f32 k;
  Ins *code;
  u32 dyn;
} Ch;
enum { F_DYN = 1, F_HOST = 2, F_NOSH = 4, F_GPU = 8, F_HID = 16, F_COL = 32, F_ALPHA = 64 };
typedef struct {
  Ch ch[13];
  f32 bs[3];
  u32 geo, mat, par, n, base, fl, i0, nn;
  f32 *host;
  V lo, hi;
  u32 lod;
} Node; // ch: pos3 rot3 scl3 rgb a
typedef struct {
  V r0, r1, r2, c;
} Inst; // 3x4 world rows; c=(rgb, mat*2+alpha)
typedef struct {
  f32 r, g, b, m, ro, e, pk, ps, p1, p2, p3, p4;
} Mat;
typedef struct {
  u16 x0, y0, x1, y1;
} Box;
enum {
  g_cam = 0,
  g_tgt = 3,
  g_fov = 6,
  g_roll = 7,
  g_sun = 8,
  g_sc = 11,
  g_shs = 14,
  g_shw = 15,
  g_top = 16,
  g_hor = 19,
  g_gnd = 22,
  g_env = 25,
  g_bga = 26,
  g_bgb = 29,
  g_bgm = 32,
  g_fog = 33,
  g_fd = 36,
  g_exp = 37,
  g_tone = 38,
  g_ngl = 39,
  g_nla = 40,
  g_hw = 41,
  g_glo = 44,
  g_lam = 76,
  g_N = 140
};
static f32 G[g_N], Gp[g_N], var[64];
static Ch gch[g_N];
static u32 gdyn;
static Mat mats[64];
static u32 nmat, ngeo, nnode, ninst, nvar, sdyn, nan_;
static V *bsq;
static Geo *geo;
static Node *node;
static Inst *inst;
static V *bsp;
static Box *box;
static u8 *chg;
static u16 *own;
static f32 T_;
static u8 *rp, *rend;
static u32 bad; // bad: the binary is malformed. Reads past the end return 0
static u32 r1(void) {
  if (rp >= rend) {
    bad = 1;
    return 0;
  }
  return *rp++;
}
static u32 rv(void) {
  u32 r = 0, s = 0, b;
  do {
    b = r1();
    if (s < 32) r |= (b & 127) << s;
    s += 7;
  } while (b & 128);
  return r;
}
static f32 rf(void) {
  f32 f = 0;
  if (rend - rp < 4) {
    bad = 1;
    rp = rend;
    return 0;
  }
  u32 b;
  __builtin_memcpy(&b, rp, 4);
  rp += 4;
  if ((b & 0x7fffffff) > 0x5d800000) bad = 1; // see HUGE_ in m.h
  if ((b >> 23 & 255) == 255) {
    bad = 1;
    return 0;
  }
  __builtin_memcpy(&f, &b, 4);
  return f;
}
// constants travel in thousandths; 7000 must decode to exactly 7, so no multiply by 1/1000 here
static f32 milli(u32 v) {
#pragma clang fp reciprocal(off) reassociate(off)
  return (f32)((i32)(v >> 1) ^ -(i32)(v & 1)) / 1000.f;
}
static f32 rn(void) {
  u32 v = rv();
  if (v & 1) return rf();
  v >>= 1;
  return milli(v);
}
enum {
  O_END,
  O_K,
  O_T,
  O_I,
  O_N,
  O_V,
  O_ADD,
  O_SUB,
  O_MUL,
  O_DIV,
  O_MOD,
  O_POW,
  O_MIN,
  O_MAX,
  O_LT,
  O_STEP,
  O_NEG,
  O_SIN,
  O_COS,
  O_ABS,
  O_FLR,
  O_FRC,
  O_SQRT,
  O_EXP,
  O_SGN,
  O_HASH,
  O_NOISE,
  O_CLAMP,
  O_MIX,
  O_SMO,
  O_SEL,
  O_KEY,
  O_ATAN,
  O_LOG,
  O_SET,
  O_GET,
  O_FDIV,
  O_NUM
};
static u32 tdyn; // does anything depend on time (as opposed to JS-set variables)?
#define RG 32
static u32 rdyn;           // which registers hold something that changes
static COLD Ch rch(void) { // value: tag 0 milli const, 1 f32 const, 2 code
  Ch c = {0, 0, 0};
  u32 v = rv();
  if (!(v & 3)) {
    v >>= 2;
    c.k = milli(v);
    return c;
  }
  if (v == 1) {
    c.k = rf();
    return c;
  }
  if ((v >> 2) > (u32)(rend - rp)) {
    bad = 1;
    return c;
  }
  u8 *e = rp + (v >> 2);
  static Ins t[4200];
  u32 n = 0;
  i32 sp = 0;
  // operands per opcode; every one leaves one result
  static const u8 ar[O_NUM] = {0, 0, 0, 0, 0, 0, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1,
                               1, 1, 1, 1, 1, 1, 1, 1, 3, 3, 3, 3, 1, 2, 1, 1, 0, 2};
  while (rp < e && !bad) {
    u32 o = r1();
    if (!o || o >= O_NUM || n > 4096 || (sp -= ar[o]) < 0 || ++sp > 24) {
      bad = 1;
      break;
    }
    t[n].op = o;
    t[n].k = 0;
    if (o == O_K)
      t[n].k = rn();
    else if (o == O_V) {
      t[n].k = r1() & 63;
      c.dyn = 1;
    } else if (o == O_T)
      c.dyn = tdyn = 1;
    else if (o == O_SET || o == O_GET) {
      u32 r = r1() & (RG - 1);
      t[n].k = r;
      if (o == O_GET)
        c.dyn |= rdyn >> r & 1;
      else
        rdyn = (rdyn & ~(1u << r)) | c.dyn << r;
    } else if (o == O_KEY) {
      u32 m = r1(), k = rv();
      if (k < 2 || k > 2000 || n + k > 4096) {
        bad = 1;
        break;
      }
      t[n].op |= m << 8 | k << 16;
      for (u32 i = 0; i < k; i++) {
        n++;
        f32 a = rn();
        __builtin_memcpy(&t[n].op, &a, 4);
        t[n].k = rn();
      }
    }
    n++;
  }
  if (sp != 1 || rp != e) bad = 1;
  if (bad) return c;
  t[n++].op = O_END;
  c.code = AL(Ins, n);
  cpy(c.code, t, n * sizeof(Ins));
  return c;
}
// ===== motion VM: vectorised stack machine, 64 instances per op =====
#define BV 16
static V st[24][BV], rg[RG][BV]; // registers carry shared subexpressions between the channels of one node
static V ease(V u, u32 m) {
  V o = S(1), i = sub(o, u);
  switch (m) {
  case 1:
    return mul(mul(mul(u, u), u), mad(u, mad(u, S(6), S(-15)), S(10)));
  case 2: {
    V q = mul(i, i);
    return sub(o, mul(q, q));
  }
  case 3:
    return add(o, mul(mul(i, i), sub(S(1.70158f), mul(S(2.70158f), i))));
  case 4:
    return sub(o, mul(mul(mul(i, i), i), cos4(mul(u, S(4.5f * PI)))));
  case 5:
    return vand(o, ge(u, o));
  case 6: {
    V q = mul(u, u);
    return mul(q, q);
  }
  }
  return u;
}
// scenes index with mod(i,k) and floor(i/k): both must be exact for whole numbers. fast-math would divide by
// multiplying with 1/b
static V xdiv(V a, V b) {
#pragma clang fp reciprocal(off) reassociate(off)
  return wasm_f32x4_div(a, b);
}
// floor(a/b), corrected by the remainder when the quotient rounded across a whole number
static NI V fdiv4(V a, V b) {
  V q = vflr(xdiv(a, b)), r = sub(a, mul(b, q)), p = gt(b, S(0));
  return add(q, sub(vand(S(1), vand(p, ge(r, b))), vand(S(1), vand(p, lt(r, S(0))))));
}
static NI V noise4(V x) {
  V i = vflr(x), f = sub(x, i);
  f = ss01(f);
  V a = hash4(i), b = hash4(add(i, S(1)));
  return sub(mul(mix4(a, b, f), S(2)), S(1));
}
static void ev(Ch *c, V *out, u32 i0, u32 nv, f32 N) {
  if (!c->code) {
    V k = S(c->k);
    for (u32 j = 0; j < nv; j++) out[j] = k;
    return;
  }
  u32 p = 0;
#define FR for (u32 j = 0; j < nv; j++)
#define PUSH(E)                                                                                                        \
  {                                                                                                                    \
    V *o_ = st[p++];                                                                                                   \
    FR o_[j] = E;                                                                                                      \
    break;                                                                                                             \
  }
#define U1(E)                                                                                                          \
  {                                                                                                                    \
    V *a = st[p - 1];                                                                                                  \
    FR a[j] = E;                                                                                                       \
    break;                                                                                                             \
  }
#define B2(E)                                                                                                          \
  {                                                                                                                    \
    p--;                                                                                                               \
    V *a = st[p - 1], *b = st[p];                                                                                      \
    FR a[j] = E;                                                                                                       \
    break;                                                                                                             \
  }
#define T3(E)                                                                                                          \
  {                                                                                                                    \
    p -= 2;                                                                                                            \
    V *a = st[p - 1], *b = st[p], *d = st[p + 1];                                                                      \
    FR a[j] = E;                                                                                                       \
    break;                                                                                                             \
  }
  for (Ins *q = c->code;; q++) switch (q->op & 255) {
    case O_END: {
      V *a = st[0];
      FR out[j] = a[j];
      return;
    }
    case O_K:
    PUSH(S(q->k)) case O_T:
    PUSH(S(T_)) case O_N:
    PUSH(S(N)) case O_V:
      PUSH(S(var[(u32)q->k & 63]))
    case O_I:
      PUSH(add(S((f32)(i0 + 4 * j)), F4(0, 1, 2, 3)))
    case O_ADD:
    B2(add(a[j], b[j])) case O_SUB:
    B2(sub(a[j], b[j])) case O_MUL:
    B2(mul(a[j], b[j])) case O_DIV:
      B2(xdiv(a[j], b[j]))
    case O_FDIV:
    B2(fdiv4(a[j], b[j])) case O_MOD:
    B2(sub(a[j], mul(b[j], fdiv4(a[j], b[j])))) case O_POW:
    B2(pow4(a[j], b[j])) case O_MIN:
    B2(vmin(a[j], b[j])) case O_MAX:
      B2(vmax(a[j], b[j]))
    case O_LT:
    B2(vand(S(1), lt(a[j], b[j]))) case O_STEP:
    B2(vand(S(1), ge(b[j], a[j]))) case O_ATAN:
      B2(atan4_(a[j], b[j]))
    case O_NEG:
    U1(vneg(a[j])) case O_SIN:
    U1(sin4(a[j])) case O_COS:
    U1(cos4(a[j])) case O_ABS:
    U1(vabs(a[j])) case O_FLR:
      U1(vflr(a[j]))
    case O_FRC:
    U1(sub(a[j], vflr(a[j]))) case O_SQRT:
    U1(vsqrt(vmax(a[j], S(0)))) case O_EXP:
    U1(exp2_4(mul(a[j], S(1.44269504f)))) case O_LOG:
      U1(mul(log2_4(a[j]), S(0.69314718f)))
    case O_SGN:
    U1(sub(vand(S(1), gt(a[j], S(0))), vand(S(1), lt(a[j], S(0))))) case O_HASH:
    U1(hash4(a[j])) case O_NOISE:
      U1(noise4(a[j]))
    case O_SET: {
      V *a = st[p - 1], *r = rg[(u32)q->k];
      FR r[j] = a[j];
      break;
    }
    case O_GET: {
      V *r = rg[(u32)q->k];
      PUSH(r[j])
    }
    case O_CLAMP:
    T3(clamp4(a[j], b[j], d[j])) case O_MIX:
    T3(mix4(a[j], b[j], d[j])) case O_SEL:
      T3(sel(b[j], d[j], gt(a[j], S(0))))
    case O_SMO:
      T3(ss01(sat(dvd(sub(d[j], a[j]), sub(b[j], a[j])))))
    case O_KEY: {
      u32 m = q->op >> 8 & 255, k = q->op >> 16;
      V *a = st[p - 1];
      Ins *K = q + 1;
      FR {
        V x = a[j], r = S(K[0].k);
        for (u32 i = 0; i + 1 < k; i++) {
          f32 t0 = *(f32 *)&K[i].op, t1 = *(f32 *)&K[i + 1].op;
          r = add(r, mul(S(K[i + 1].k - K[i].k), ease(sat(dvd(sub(x, S(t0)), S(fmx(t1 - t0, 1e-6f)))), m)));
        }
        a[j] = r;
      }
      q += k;
      break;
    }
    }
}
static void bsphere(u32 i, Geo *g) {
  Inst *p = inst + i;
  V a = mul(p->r0, g->cen), b = mul(p->r1, g->cen), c = mul(p->r2, g->cen), d = S(0);
  tr4(&a, &b, &c, &d);
  V o = add(add(a, b), add(c, d)); // rows·cen
  V q = mad(p->r0, p->r0, mad(p->r1, p->r1, mul(p->r2, p->r2)));
  f32 s = sqrtf(fmx(L0(q, 0), fmx(L0(q, 1), L0(q, 2))));
  bsp[i] = wasm_f32x4_replace_lane(o, 3, g->rad * s);
}
static void evalnode(Node *nd, u32 first) {
  static V c[13][BV];
  Node *pa = nd->par ? node + nd->par - 1 : 0;
  Mat *m = mats + nd->mat;
  u32 pk = pa ? nd->n / pa->n : 1;
  if (!pk) pk = 1;
  const V D = S(PI / 180);
  Geo *g = nd->geo ? geo + nd->geo - 1 : 0;
  u32 host = nd->fl & F_HOST,
      rot = host || nd->ch[3].code || nd->ch[4].code || nd->ch[5].code || nd->ch[3].k || nd->ch[4].k || nd->ch[5].k;
  for (u32 s = 0; s < nd->n; s += BV * 4) {
    u32 cnt = nd->n - s < BV * 4 ? nd->n - s : BV * 4, nv = (cnt + 3) >> 2;
    for (u32 k = 0; k < 13; k++) {
      if (host && k < 9) {
        f32 *h = nd->host + k * ((nd->n + 3) & ~3u) + s;
        for (u32 j = 0; j < nv; j++) c[k][j] = wasm_v128_load(h + 4 * j);
      } else if (k && nd->ch[k].code && nd->ch[k].code == nd->ch[k - 1].code)
        for (u32 j = 0; j < nv; j++) c[k][j] = c[k - 1][j];
      else
        ev(&nd->ch[k], c[k], nd->i0 + s, nv, (f32)nd->nn);
    }
    if (!(nd->fl & F_COL)) {
      V r = S(m->r), gg = S(m->g), b = S(m->b);
      for (u32 j = 0; j < nv; j++) {
        c[9][j] = r;
        c[10][j] = gg;
        c[11][j] = b;
      }
    }
    V mi = S(nd->mat * 2.f);
    for (u32 j = 0; j < nv; j++) {
      V a, b, d, e, f, gg, h, i, k, X = mul(c[6][j], S(nd->bs[0])), Y = mul(c[7][j], S(nd->bs[1])),
                                    Z = mul(c[8][j], S(nd->bs[2])), tx = c[0][j], ty = c[1][j], tz = c[2][j];
      if (rot) {
        V rx = mul(c[3][j], D), ry = mul(c[4][j], D), rz = mul(c[5][j], D), sx = sin4(rx), cx = cos4(rx), sy = sin4(ry),
          cy = cos4(ry), sz = sin4(rz), cz = cos4(rz); // yaw(y) · pitch(x) · roll(z)
        V sysx = mul(sy, sx), cysx = mul(cy, sx);
        a = mad(cy, cz, mul(sysx, sz));
        b = sub(mul(sysx, cz), mul(cy, sz));
        d = mul(sy, cx);
        e = mul(cx, sz);
        f = mul(cx, cz);
        gg = vneg(sx);
        h = sub(mul(cysx, sz), mul(sy, cz));
        i = mad(sy, sz, mul(cysx, cz));
        k = mul(cy, cx);
        a = mul(a, X);
        e = mul(e, X);
        h = mul(h, X);
        b = mul(b, Y);
        f = mul(f, Y);
        i = mul(i, Y);
        d = mul(d, Z);
        gg = mul(gg, Z);
        k = mul(k, Z);
      } else {
        a = X;
        f = Y;
        k = Z;
        b = d = e = gg = h = i = S(0);
      }
      V al_ = add(mi, sat(c[12][j]));
      V A[4] = {a, b, d, tx}, B[4] = {e, f, gg, ty}, C[4] = {h, i, k, tz},
        E[4] = {vmax(c[9][j], S(0)), vmax(c[10][j], S(0)), vmax(c[11][j], S(0)), al_};
      tr4(A, A + 1, A + 2, A + 3);
      tr4(B, B + 1, B + 2, B + 3);
      tr4(C, C + 1, C + 2, C + 3);
      tr4(E, E + 1, E + 2, E + 3);
      for (u32 l = 0; l < 4 && s + 4 * j + l < nd->n; l++) {
        u32 q = nd->base + s + 4 * j + l;
        Inst w = {A[l], B[l], C[l], E[l]};
        if (pa) {
          Inst *P = inst + pa->base + (s + 4 * j + l) / pk;
          V o3 = F4(0, 0, 0, 1);
          Inst x = w;
          if (pa->geo) {
            x.r0 = mul(w.r0, S(1 / pa->bs[0]));
            x.r1 = mul(w.r1, S(1 / pa->bs[1]));
            x.r2 = mul(w.r2, S(1 / pa->bs[2]));
          } // children inherit scl, not the parent's shape size

#define PM(R) add(add(mul(SPL(R, 0), x.r0), mul(SPL(R, 1), x.r1)), add(mul(SPL(R, 2), x.r2), mul(R, o3)))
          w.r0 = PM(P->r0);
          w.r1 = PM(P->r1);
          w.r2 = PM(P->r2);
        }
        if (any(vor(vor(HUGE_(w.r0), HUGE_(w.r1)), vor(HUGE_(w.r2), HUGE_(w.c))))) w.r0 = w.r1 = w.r2 = w.c = S(0);
        Inst *O = inst + q;
        V df = vor(vor(vxor(w.r0, O->r0), vxor(w.r1, O->r1)), vor(vxor(w.r2, O->r2), vxor(w.c, O->c)));
        if (first || any(df)) {
          *O = w;
          chg[q] = 1;
          if (g) {
            bsphere(q, g);
            if (any(HUGE_(bsp[q]))) O->r0 = O->r1 = O->r2 = bsp[q] = S(0);
          }
        }
      }
    }
  }
}
static COLD void mkgeo(u32 gi) {
  Geo *g = geo + gi;
  u32 kd = r1(), fl = r1(), cnt;
  g->kind = kd;
  g->fine = 1;
  g->nl = 4;
  g->flags = 0;
  if (kd == G_MESH) {
    u32 nv = rv(), nt = rv(), bits = rv();
    f32 b[6];
    for (u32 i = 0; i < 6; i++) b[i] = rn();
    if (bad || nv < 3 || nv > 65535 || !nt || nt > (u32)(rend - rp) / 3 || bits < 4 || bits > 16) {
      bad = 1;
      return;
    }
    mbeg(nv, nt * 3);
    i32 *q = AL(i32, nv * 3);
    u32 hw = 0;
    i32 last[3] = {0, 0, 0};
    V *sv = mb.P;
    for (u32 i = 0; i < nt; i++) {
      u32 v[3];
      for (u32 k = 0; k < 3; k++) {
        u32 c = rv();
        if (c > hw || (!c && hw >= nv)) {
          bad = 1;
          return;
        }
        if (c)
          v[k] = hw - c;
        else {
          v[k] = hw++;
          i32 *pq = q + 3 * v[k];
          if (k == 2)
            for (u32 a = 0; a < 3; a++) last[a] = (q[3 * v[0] + a] + q[3 * v[1] + a]) >> 1;
          for (u32 a = 0; a < 3; a++) {
            u32 z = rv();
            pq[a] = last[a] + ((i32)(z >> 1) ^ -(i32)(z & 1));
            last[a] = pq[a];
          }
        }
      }
      mb.ix[3 * i] = v[0];
      mb.ix[3 * i + 1] = v[1];
      mb.ix[3 * i + 2] = v[2];
    }
    mb.nv = nv;
    mb.ni = nt * 3;
    f32 sc = 1.f / ((1 << bits) - 1);
    for (u32 i = 0; i < nv; i++) {
      sv[i] = F4(b[0] + b[3] * q[3 * i] * sc, b[1] + b[4] * q[3 * i + 1] * sc, b[2] + b[5] * q[3 * i + 2] * sc, 0);
      mb.N[i] = F4(0, 0, 0, 1);
    }
    for (u32 i = 0; i < nt * 3; i += 3) {
      V a = sv[mb.ix[i]], u = sub(sv[mb.ix[i + 1]], a), v = sub(sv[mb.ix[i + 2]], a);
      V n = sub(mul(wasm_i32x4_shuffle(u, u, 1, 2, 0, 3), wasm_i32x4_shuffle(v, v, 2, 0, 1, 3)),
                mul(wasm_i32x4_shuffle(u, u, 2, 0, 1, 3), wasm_i32x4_shuffle(v, v, 1, 2, 0, 3)));
      n = wasm_f32x4_replace_lane(n, 3, 0);
      for (u32 k = 0; k < 3; k++) mb.N[mb.ix[i + k]] = add(mb.N[mb.ix[i + k]], n);
    }
    g->l[0] = mend();
    bounds(g);
    g->fine = 1.65f;
    g->flags = fl;
    const u32 gs[3] = {96, 28, 8};
    for (u32 l = 1; l < 4; l++) {
      cluster(&g->l[l - 1], L0(g->cen, 0), L0(g->cen, 1), L0(g->cen, 2), g->rad, gs[l - 1]);
      g->l[l] = mend();
    }
    return;
  }
  cnt = rv();
  static f32 a[4096], q[4096];
  static const u8 mn[10] = {4, 0, 5, 2, 1, 8, 8, 21, 0, 0};
  if (cnt > 4096 || kd > 9 || cnt < mn[kd]) {
    bad = 1;
    return;
  }
  const u32 c4 = cnt;
  for (u32 i = 0; i < cnt; i++) a[i] = rn();
  if (bad) return;
  for (u32 l = 0; l < 4; l++) {
    u32 seg = SEG[l];
    const u32 bk[4] = {6, 3, 2, 1};
    cpy(q, a, c4 * 4);
    if (kd == G_BOX) {
      gbox(a[0], a[1], a[2], a[3], bk[l]);
    } else if (kd == G_SPH) {
      npf = 0;
      for (u32 i = 0; i <= seg / 2; i++) {
        f32 t = PI * i / (seg / 2), s = i == 0 || i == seg / 2 ? 0 : sinf_(t), c = cosf_(t);
        pp(s, c, s, c);
      }
      revolve(pf, npf, seg);
      g->flags = 1;
    } else if (kd == G_LATHE) {
      profile(q + 1, (c4 - 1) / 2, a[0], fl & 1, l, 0);
      revolve(pf, npf, seg);
      g->flags = fl & 1;
    } else if (kd == G_CAP) {
      npf = 0;
      u32 k = seg / 4;
      for (u32 i = 0; i <= k; i++) {
        f32 t = PI / 2 * i / k, s = i ? sinf_(t) : 0, c = cosf_(t);
        pp(s * a[0], a[1] / 2 + c * a[0], s, c);
      }
      for (u32 i = 0; i <= k; i++) {
        f32 t = PI / 2 * i / k, s = i < k ? cosf_(t) : 0, c = -sinf_(t);
        pp(s * a[0], -a[1] / 2 + c * a[0], s, c);
      }
      revolve(pf, npf, seg);
      g->flags = 1;
    } else if (kd == G_TOR) {
      npf = 0;
      u32 k = seg / 2;
      for (u32 i = 0; i <= k; i++) {
        f32 t = -2 * PI * (i % k) / k, s = cosf_(t), c = sinf_(t);
        pp(1 + a[0] * s, a[0] * c, s, c);
      }
      revolve(pf, npf, seg);
      g->flags = 1;
    } else if (kd == G_TUBE) {
      gtube(q + 1, c4 - 1, a[0], l);
      g->flags = 1;
    } else if (kd == G_EXT)
      gext(q + 2, (c4 - 2) / 2, a[0], a[1], l);
    else if (kd == G_PLN) {
      mbeg(4, 6);
      vtx(-.5f, 0, -.5f, 0, 1, 0);
      vtx(-.5f, 0, .5f, 0, 1, 0);
      vtx(.5f, 0, .5f, 0, 1, 0);
      vtx(.5f, 0, -.5f, 0, 1, 0);
      quad(0, 1, 2, 3);
    } else if (kd == G_SDF) {
      npr = (c4 - 7) / 14;
      if (npr > 64) npr = 64;
      for (u32 i = 0; i < npr; i++) {
        f32 *s = a + 7 + 14 * i;
        Prim *p = pr + i;
        p->op = (u32)s[0];
        p->sh = (u32)s[1] & 15;
        p->mir = (u32)s[1] >> 4;
        p->a = s[2];
        p->b = s[3];
        p->c = s[4];
        p->k = s[5];
        p->rd = s[6];
        p->p[0] = s[7];
        p->p[1] = s[8];
        p->p[2] = s[9];
        f32 x = s[10] * PI / 180, y = s[11] * PI / 180, z = s[12] * PI / 180, sx = sinf_(x), cx = cosf_(x),
            sy = sinf_(y), cy = cosf_(y), sz = sinf_(z), cz = cosf_(z);
        f32 R[9] = {cy * cz + sy * sx * sz, sy * sx * cz - cy * sz, sy * cx, cx * sz, cx * cz, -sx,
                    cy * sx * sz - sy * cz, sy * sz + cy * sx * cz, cy * cx};
        cpy(p->R, R, 36);
      }
      u32 r = (u32)a[0] >> l;
      if (r < 8) r = 8;
      gsdf(a + 1, r);
      g->flags = 3;
      g->fine = 238.f / a[0];
    }
    g->l[l] = mend();
    if (!l) {
      bounds(g);
      if (kd == G_BOX) g->fine = 2.5f * a[3] / g->rad;
    }
    if (kd == G_PLN || (kd == G_BOX && a[3] <= 0)) {
      g->l[1] = g->l[2] = g->l[3] = g->l[0];
      break;
    }
  }
}
static u32 S_need;
static void aopick(void); // bit0 scene changed
EX(alloc) void *alloc(u32 n) { return al(n); }
EX(vars) f32 *vars_(void) { return var; }
EX(load) i32 load(u8 *p, u32 len) {
  rp = p;
  rend = p + len;
  if (len < 8 || p[0] != 'O' || p[1] != 'G') return -1;
  if (p[2] != 2) return -2;
  rp += 3;
  nvar = rv();
  if (nvar > 64) return -1;
  for (u32 i = 0; i < nvar; i++) {
    f32 v = rn();
    if (i < 64) var[i] = v;
  }
  static const f32 df[44] = {0, 2,    6,    0, 0,   0,    40,   0,    .5f,  1,   .6f, 3, 3,   3, 1,
                             1, .75f, .85f, 1, .9f, .92f, .95f, .35f, .32f, .3f, 1,   0, 0,   0, 0,
                             0, 0,    0,    1, 1,   1,    0,    1,    1,    0,   0,   1, .85f};
  for (u32 i = 0; i < 44; i++) gch[i].k = df[i];
  u32 n = rv();
  if (n > g_N) return -1;
  while (n--) {
    u32 i = r1();
    if (i >= g_N) return -1;
    gch[i] = rch();
    gdyn |= gch[i].dyn;
  }
  gch[g_ngl] = (Ch){fmn(4, fmx(0, gch[g_ngl].k)), 0, 0};
  gch[g_nla] = (Ch){fmn(8, fmx(0, gch[g_nla].k)), 0, 0}; // fixed-size tables
  nmat = rv();
  if (nmat > 64 || bad) return -1;
  for (u32 i = 0; i < nmat; i++) {
    f32 *m = (f32 *)(mats + i);
    for (u32 k = 0; k < 12; k++) m[k] = k >= 7 && !m[6] ? 0 : rn();
  }
  ngeo = rv();
  if (ngeo > 65535 || bad) return -1;
  geo = AL(Geo, ngeo + 1);
  for (u32 i = 0; i < ngeo && !bad; i++) mkgeo(i);
  nnode = rv();
  if (bad || !nnode || nnode > 65535) return -1;
  node = AL(Node, nnode + 1);
  zero(node, sizeof(Node) * (nnode + 1));
  ninst = 0;
  for (u32 i = 0; i < nnode; i++) {
    Node *d = node + i;
    d->geo = rv();
    d->mat = rv();
    d->par = rv();
    d->n = rv();
    d->i0 = rv();
    d->nn = rv();
    u32 f = rv();
    if (bad || d->geo > ngeo || d->mat >= nmat || d->par > i || !d->n || d->n > 1000000 || ninst + d->n > 2000000)
      return -1;
    d->fl = f & ~F_DYN;
    for (u32 k = 0; k < 3; k++) d->bs[k] = f & 256 ? rn() : 1;
    for (u32 k = 0; k < 13; k++) d->ch[k].k = (k >= 6 && k < 9) || k == 12;
    u32 m = rv();
    for (u32 k = 0; k < 13; k++)
      if (m >> k & 1) {
        d->ch[k] = rch();
        if (d->ch[k].dyn) d->fl |= F_DYN;
      }
    if (m >> 13 & 1) d->ch[7] = d->ch[8] = d->ch[6];
    if (bad) return -1;
    if (m & 0xe00) d->fl |= F_COL;
    if (m >> 12 & 1) d->fl |= F_ALPHA;
    if (d->par && node[d->par - 1].fl & F_DYN) d->fl |= F_DYN;
    if (d->fl & F_HOST)
      d->fl |= F_DYN;
    else if (d->fl & F_DYN)
      sdyn = 1;
    ninst += d->n;
  }
  inst = AL(Inst, ninst + 1);
  bsp = AL(V, ninst + 1);
  bsq = AL(V, ninst + 1);
  box = AL(Box, ninst + 1);
  chg = AL(u8, ninst + 4);
  own = AL(u16, ninst + 1);
  zero(box, sizeof(Box) * ninst);
  zero(bsp, 16 * ninst);
  u32 b = 0;
  for (u32 g = 0; g <= ngeo; g++)
    for (u32 i = 0; i < nnode; i++)
      if (node[i].geo == g) {
        node[i].base = b;
        for (u32 k = 0; k < node[i].n; k++) own[b++] = i;
      }
  for (u32 i = 0; i < nnode; i++) {
    Node *d = node + i;
    if (d->fl & F_HOST) {
      u32 s = (d->n + 3) & ~3u;
      d->host = AL(f32, s * 9);
      T_ = 0;
      static V o[BV];
      for (u32 j = 0; j < d->n; j += BV * 4)
        for (u32 k = 0; k < 9; k++) {
          ev(&d->ch[k], o, d->i0 + j, BV, d->nn);
          for (u32 l = 0; l < BV * 4 && j + l < s; l++) d->host[k * s + j + l] = ((f32 *)o)[l];
        }
    }
  }
  // motion bounds sampled over time (shadow fit for GPU-evaluated nodes)
  static const f32 ts[6] = {.4f, 1.1f, 2.3f, 4.1f, 7.7f, 0};
  for (u32 i = 0; i < nnode; i++) {
    node[i].lo = S(1e9f);
    node[i].hi = S(-1e9f);
  }
  for (u32 s = 0; s < 6; s++) {
    T_ = ts[s];
    for (u32 i = 0; i < nnode; i++) {
      Node *d = node + i;
      if (s && !(d->fl & F_DYN)) continue;
      evalnode(d, 1);
      if (d->geo)
        for (u32 k = 0; k < d->n; k++) {
          V q = bsp[d->base + k], r = SPL(q, 3);
          d->lo = vmin(d->lo, sub(q, r));
          d->hi = vmax(d->hi, add(q, r));
        }
    }
  }
  for (u32 i = 0; i < g_N; i++) G[i] = gch[i].k;
  aopick();
  S_need = 1;
  return (sdyn || gdyn) ? 1 : 0;
}
// ===== ambient occlusion: the 8 largest solid instances act as analytic ellipsoids =====
static f32 oc[8][12];
static u32 oi[8], noc;
static Box ob[8];
static u32 caster(Node *d);
static COLD void aopick(void) {
  f32 w[8];
  noc = 0;
  for (u32 k = 0; k < nnode; k++) {
    Node *d = node + k;
    if (!caster(d) || d->n > 8 || d->fl & F_GPU) continue;
    for (u32 i = d->base; i < d->base + d->n; i++) {
      f32 r = L0(bsp[i], 3);
      u32 j = noc < 8 ? noc++ : 8;
      if (j == 8) {
        j = 7;
        if (w[7] >= r) continue;
      }
      while (j && w[j - 1] < r) {
        w[j] = w[j - 1];
        oi[j] = oi[j - 1];
        j--;
      }
      w[j] = r;
      oi[j] = i;
    }
  }
}
static COLD void aoset(void) {
  for (u32 k = 0; k < noc; k++) {
    Inst *p = inst + oi[k];
    Geo *g = geo + node[own[oi[k]]].geo - 1;
    f32 m[3][4], c[4], e[4];
    wasm_v128_store(m[0], p->r0);
    wasm_v128_store(m[1], p->r1);
    wasm_v128_store(m[2], p->r2);
    wasm_v128_store(c, bsp[oi[k]]);
    wasm_v128_store(e, g->ext);
    for (u32 j = 0; j < 3; j++) {
      f32 l = m[0][j] * m[0][j] + m[1][j] * m[1][j] + m[2][j] * m[2][j] + 1e-12f, q = 1 / (l * e[j]),
          *o = oc[k] + 4 * j;
      for (u32 i = 0; i < 3; i++) o[i] = m[i][j] * q;
      o[3] = -(o[0] * c[0] + o[1] * c[1] + o[2] * c[2]);
    }
  }
}
// ===== camera, visibility =====
#define TS 32
static u32 Wd, Ht, TW, TH;
static u8 *fb;
static u8 *td;
static u32 hp0, all_;
static f32 cR[3], cU[3], cF[3], fx_;
static V C0, C1, C2, C3;
static f32 pl[4][3];
static u32 full;
static i32 drc[4];
static u32 stat_[8];
static f32 *sm, *sms, *smn, *smx;
static u32 SR, fitok, smsok;
EX(size) u8 *size(u32 w, u32 h) {
  if (!hp0) hp0 = hp;
  hp = hp0;
  sm = 0;
  smsok = fitok = 0;
  Wd = w;
  Ht = h;
  TW = (w + TS - 1) / TS;
  TH = (h + TS - 1) / TS;
  fb = al(w * h * 4 + 64);
  td = al(TW * TH + 16);
  full = 1;
  S_need |= 1;
  return fb;
}
static COLD void camera(void) {
  f32 f[3], l = 0;
  for (u32 i = 0; i < 3; i++) {
    f[i] = G[g_tgt + i] - G[g_cam + i];
    l += f[i] * f[i];
  }
  l = 1 / sqrtf(l + 1e-20f);
  for (u32 i = 0; i < 3; i++) cF[i] = f[i] * l;
  f32 rx = -cF[2], rz = cF[0], k = rx * rx + rz * rz;
  if (k < 1e-8f) {
    rx = 1;
    rz = 0;
    k = 1;
  }
  k = 1 / sqrtf(k);
  f32 R[3] = {rx * k, 0, rz * k},
      U[3] = {R[1] * cF[2] - R[2] * cF[1], R[2] * cF[0] - R[0] * cF[2], R[0] * cF[1] - R[1] * cF[0]};
  f32 a = G[g_roll] * PI / 180, c = cosf_(a), s = sinf_(a);
  for (u32 i = 0; i < 3; i++) {
    cR[i] = R[i] * c + U[i] * s;
    cU[i] = U[i] * c - R[i] * s;
  }
  f32 h = G[g_fov] * PI / 360;
  fx_ = (f32)(Wd < Ht ? Wd : Ht) * .5f * cosf_(h) / sinf_(h);
  f32 X = Wd * .5f, Y = Ht * .5f, r[3][4];
  for (u32 i = 0; i < 3; i++) {
    r[0][i] = fx_ * cR[i] + X * cF[i];
    r[1][i] = -fx_ * cU[i] + Y * cF[i];
    r[2][i] = cF[i];
  }
  for (u32 j = 0; j < 3; j++) r[j][3] = -(r[j][0] * G[0] + r[j][1] * G[1] + r[j][2] * G[2]);
  C0 = F4(r[0][0], r[1][0], r[2][0], 0);
  C1 = F4(r[0][1], r[1][1], r[2][1], 0);
  C2 = F4(r[0][2], r[1][2], r[2][2], 0);
  C3 = F4(r[0][3], r[1][3], r[2][3], 0);
  f32 lx = 1 / sqrtf(fx_ * fx_ + X * X), ly = 1 / sqrtf(fx_ * fx_ + Y * Y);
  for (u32 i = 0; i < 3; i++) {
    pl[0][i] = (fx_ * cR[i] + X * cF[i]) * lx;
    pl[1][i] = (-fx_ * cR[i] + X * cF[i]) * lx;
    pl[2][i] = (fx_ * cU[i] + Y * cF[i]) * ly;
    pl[3][i] = (-fx_ * cU[i] + Y * cF[i]) * ly;
  }
}
#define NEAR .02f
INL V xf(V p) { return add(add(mul(SPL(p, 0), C0), mul(SPL(p, 1), C1)), add(mul(SPL(p, 2), C2), C3)); }
// tile box of a sphere; 0 = culled. pr = projected radius in px
static u32 sbox(V s, Box *b, f32 *pr, f32 *pw) {
  f32 x = L0(s, 0) - G[0], y = L0(s, 1) - G[1], z = L0(s, 2) - G[2], r = L0(s, 3),
      w = x * cF[0] + y * cF[1] + z * cF[2];
  if (w + r < NEAR) return 0;
  for (u32 i = 0; i < 4; i++)
    if (x * pl[i][0] + y * pl[i][1] + z * pl[i][2] < -r) return 0;
  *pw = w;
  if (w - r < NEAR * 2) {
    *pr = fx_ * r / fmx(w, NEAR);
    *b = (Box){0, 0, TW - 1, TH - 1};
    return 2;
  }
  f32 cx = x * cR[0] + y * cR[1] + z * cR[2], cy = -(x * cU[0] + y * cU[1] + z * cU[2]);
  *pr = fx_ * r / w;
  f32 d = w * w - r * r; // exact sphere projection per axis
#define AX(c, H, a0, a1, mx)                                                                                           \
  {                                                                                                                    \
    f32 q = sqrtf(fmx(c * c + d, 0)) * r;                                                                              \
    f32 lo = (c * w - q) / d * fx_ + H, hi = (c * w + q) / d * fx_ + H;                                                \
    if (hi < 0 || lo >= mx) return 0;                                                                                  \
    a0 = (u16)(fmx(lo - 1, 0) / TS);                                                                                   \
    a1 = (u16)(fmn(hi + 1, mx - 1) / TS);                                                                              \
  }
  AX(cx, Wd * .5f, b->x0, b->x1, Wd) AX(cy, Ht * .5f, b->y0, b->y1, Ht) return 1;
}
static NI void mark(Box b) {
  for (u32 y = b.y0; y <= b.y1 && y < TH; y++)
    for (u32 x = b.x0; x <= b.x1 && x < TW; x++) td[y * TW + x] = 1;
}
// ===== sun shadow map: static layer cached, dynamic casters composited, min/max pyramid for O(1) lookups =====
static f32 fc[3], Lu[3], Lv[3], Ld[3]; // fc: centre u,v, half
static u32 shon(void) { return G[g_shs] > 0 && (G[g_sc] + G[g_sc + 1] + G[g_sc + 2]) > 0; }
static COLD void lbasis(void) {
  f32 l = 1 / sqrtf(G[8] * G[8] + G[9] * G[9] + G[10] * G[10] + 1e-20f);
  for (u32 i = 0; i < 3; i++) Ld[i] = G[8 + i] * l;
  f32 a[3] = {0, 1, 0};
  if (fabsf(Ld[1]) > .95f) {
    a[1] = 0;
    a[0] = 1;
  }
  Lu[0] = a[1] * Ld[2] - a[2] * Ld[1];
  Lu[1] = a[2] * Ld[0] - a[0] * Ld[2];
  Lu[2] = a[0] * Ld[1] - a[1] * Ld[0];
  l = 1 / sqrtf(Lu[0] * Lu[0] + Lu[1] * Lu[1] + Lu[2] * Lu[2]);
  for (u32 i = 0; i < 3; i++) Lu[i] *= l;
  Lv[0] = Ld[1] * Lu[2] - Ld[2] * Lu[1];
  Lv[1] = Ld[2] * Lu[0] - Ld[0] * Lu[2];
  Lv[2] = Ld[0] * Lu[1] - Ld[1] * Lu[0];
}
static u32 caster(Node *d) { return d->geo && !(d->fl & (F_NOSH | F_HID)) && geo[d->geo - 1].kind != G_PLN; }
static u32 fit(void) { // returns 1 if fit changed
  f32 a = 1e9f, b = 1e9f, c = -1e9f, d = -1e9f;
  f32 dx = G[3] - G[0], dy = G[4] - G[1], dz = G[5] - G[2], R = 2.5f * sqrtf(dx * dx + dy * dy + dz * dz), tu = 0,
      tv = 0;
  for (u32 i = 0; i < 3; i++) {
    tu += G[3 + i] * Lu[i];
    tv += G[3 + i] * Lv[i];
  }
  for (u32 k = 0; k < nnode; k++) {
    Node *nd = node + k;
    if (!caster(nd)) continue;
    if (nd->fl & F_GPU) {
      V m = mul(add(nd->lo, nd->hi), S(.5f)), e = sub(nd->hi, m);
      f32 u = 0, v = 0, eu = 0, ev_ = 0;
      f32 mm[4], ee[4];
      wasm_v128_store(mm, m);
      wasm_v128_store(ee, e);
      for (u32 i = 0; i < 3; i++) {
        u += mm[i] * Lu[i];
        v += mm[i] * Lv[i];
        eu += ee[i] * fabsf(Lu[i]);
        ev_ += ee[i] * fabsf(Lv[i]);
      }
      a = fmn(a, u - eu);
      c = fmx(c, u + eu);
      b = fmn(b, v - ev_);
      d = fmx(d, v + ev_);
      continue;
    }
    for (u32 i = nd->base; i < nd->base + nd->n; i++) {
      f32 q[4];
      wasm_v128_store(q, bsp[i]);
      if (q[3] <= 0) continue; // size 0: casts nothing
      f32 u = q[0] * Lu[0] + q[1] * Lu[1] + q[2] * Lu[2], v = q[0] * Lv[0] + q[1] * Lv[1] + q[2] * Lv[2];
      a = fmn(a, u - q[3]);
      c = fmx(c, u + q[3]);
      b = fmn(b, v - q[3]);
      d = fmx(d, v + q[3]);
    }
  }
  if (a > c) {
    a = b = -1;
    c = d = 1;
  }
  a = fmx(a, tu - R);
  c = fmn(c, tu + R);
  b = fmx(b, tv - R);
  d = fmn(d, tv + R);
  if (a > c || b > d) {
    a = tu - 1;
    c = tu + 1;
    b = tv - 1;
    d = tv + 1;
  }
  // never 0: with every caster shrunk to a point the loops below would not end
  f32 e = fmx(1e-3f, fmx(c - a, d - b) * .5f * 1.02f), u = (a + c) / 2, v = (b + d) / 2;
  if (fitok && fabsf(u - fc[0]) + (c - a) * .5f <= fc[2] && fabsf(v - fc[1]) + (d - b) * .5f <= fc[2] &&
      fc[2] < e * 1.7f)
    return 0;
  f32 s = 1;
  while (s < e * 1.07f) s *= 1.25f;
  while (s > e * 1.35f) s /= 1.25f;
  f32 g = s / 16;
  fc[0] = floorf(u / g + .5f) * g;
  fc[1] = floorf(v / g + .5f) * g;
  fc[2] = s;
  fitok = 1;
  return 1;
}
static void sraster(f32 *D, u32 i) { // orthographic depth, keeps max height along the light
  Inst *p = inst + i;
  Geo *g = geo + node[own[i]].geo - 1;
  f32 k = SR * .5f / fc[2], pr = L0(bsp[i], 3) * k * g->fine * .4f;
  Mesh *m = &g->l[LODOF(pr)];
  static V vb[65536];
  V U = F4(Lu[0] * k, Lv[0] * k, Ld[0], 0), Vv = F4(Lu[1] * k, Lv[1] * k, Ld[1], 0),
    Ww = F4(Lu[2] * k, Lv[2] * k, Ld[2], 0), o = F4(SR * .5f - fc[0] * k, SR * .5f - fc[1] * k, 0, 0);
#define COL(c) add(add(mul(U, SPL(p->r0, c)), mul(Vv, SPL(p->r1, c))), mul(Ww, SPL(p->r2, c)))
  V c0 = COL(0), c1 = COL(1), c2 = COL(2), c3 = add(COL(3), o);
  for (u32 j = 0; j < m->nv; j++) {
    V q = m->P[j];
    vb[j] = add(add(mul(SPL(q, 0), c0), mul(SPL(q, 1), c1)), add(mul(SPL(q, 2), c2), c3));
  }
  for (u32 t = 0; t < m->ni; t += 3) {
    f32 a[4], b[4], c[4];
    wasm_v128_store(a, vb[m->ix[t]]);
    wasm_v128_store(b, vb[m->ix[t + 1]]);
    wasm_v128_store(c, vb[m->ix[t + 2]]);
    f32 ar = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (ar <= 1e-6f) continue;
    i32 x0 = imx((i32)ceilf(fmn(a[0], fmn(b[0], c[0])) - .5f), 0),
        x1 = imn((i32)floorf(fmx(a[0], fmx(b[0], c[0])) - .5f), SR - 1),
        y0 = imx((i32)ceilf(fmn(a[1], fmn(b[1], c[1])) - .5f), 0),
        y1 = imn((i32)floorf(fmx(a[1], fmx(b[1], c[1])) - .5f), SR - 1);
    if (x0 > x1 || y0 > y1) continue;
    x0 &= ~3;
    f32 A0 = b[1] - c[1], B0 = c[0] - b[0], A1 = c[1] - a[1], B1 = a[0] - c[0], A2 = a[1] - b[1], B2_ = b[0] - a[0],
        ia = 1 / ar, zx = (A0 * a[2] + A1 * b[2] + A2 * c[2]) * ia, zy = (B0 * a[2] + B1 * b[2] + B2_ * c[2]) * ia;
    V rmp = F4(0, 1, 2, 3);
    // A triangle can be far larger than the map. For each row, walk only the texels that lie inside all three edges
    u32 big = (x1 - x0) * (y1 - y0) > 4096;
    const f32 ea[3] = {A0, A1, A2}, eb[3] = {B0, B1, B2_}, ex[3] = {b[0], c[0], a[0]}, ey[3] = {b[1], c[1], a[1]};
    const i32 bx0 = x0, bx1 = x1;
    for (i32 y = y0; y <= y1; y++) {
      if (big) {
        f32 lo = bx0, hi = bx1;
        for (u32 k = 0; k < 3; k++) {
          f32 q = eb[k] * (y + .5f - ey[k]);
          if (fabsf(ea[k]) < 1e-12f) continue;
          q = ex[k] - q / ea[k];
          f32 m = 2 + fabsf(q) * 1e-5f + fabsf(ex[k]) * 1e-5f; // rounding can only make the span wider
          if (ea[k] > 0)
            lo = fmx(lo, q - m);
          else
            hi = fmn(hi, q + m);
        }
        if (lo > hi) continue;
        x0 = (i32)lo & ~3;
        x1 = (i32)hi;
      }
      f32 X = x0 + .5f, Y = y + .5f;
      V e0 = mad(S(A0), rmp, S(A0 * (X - b[0]) + B0 * (Y - b[1]))),
        e1 = mad(S(A1), rmp, S(A1 * (X - c[0]) + B1 * (Y - c[1]))),
        e2 = mad(S(A2), rmp, S(A2 * (X - a[0]) + B2_ * (Y - a[1]))),
        z = mad(S(zx), rmp, S(a[2] + zx * (X - a[0]) + zy * (Y - a[1])));
      V d0 = S(4 * A0), d1 = S(4 * A1), d2 = S(4 * A2), dz = S(4 * zx);
      f32 *r = D + y * SR;
      for (i32 x = x0; x <= x1; x += 4) {
        V q = wasm_v128_load(r + x), mk = vand(vand(ge(e0, S(0)), ge(e1, S(0))), vand(ge(e2, S(0)), gt(z, q)));
        if (any(mk)) wasm_v128_store(r + x, sel(z, q, mk));
        e0 = add(e0, d0);
        e1 = add(e1, d1);
        e2 = add(e2, d2);
        z = add(z, dz);
      }
    }
  }
}
static NI void spyr(void) {
  u32 B = SR / 4; // min/max per 4x4 texels
  for (u32 y = 0; y < B; y++) {
    f32 *r = sm + y * 4 * SR;
    for (u32 x = 0; x < B; x += 4, r += 16) {
      V lo[4], hi[4];
      for (u32 k = 0; k < 4; k++) {
        V p = wasm_v128_load(r + 4 * k), q = wasm_v128_load(r + 4 * k + SR), s = wasm_v128_load(r + 4 * k + 2 * SR),
          w = wasm_v128_load(r + 4 * k + 3 * SR);
        lo[k] = vmin(vmin(p, q), vmin(s, w));
        hi[k] = vmax(vmax(p, q), vmax(s, w));
      }
      tr4(lo, lo + 1, lo + 2, lo + 3);
      tr4(hi, hi + 1, hi + 2, hi + 3);
      wasm_v128_store(smn + y * B + x, vmin(vmin(lo[0], lo[1]), vmin(lo[2], lo[3])));
      wasm_v128_store(smx + y * B + x, vmax(vmax(hi[0], hi[1]), vmax(hi[2], hi[3])));
    }
  }
}
static u32 ba, bb = 65535; // tile rows this kernel draws; several kernels can share one frame
static f32 sp_[5][3], slo; // view planes of the drawn band, lowest geometry
static COLD void splanes(void) {
  f32 X = Wd * .5f + 8, Y = Ht * .5f, t = Y - ba * TS + 8, b = (bb < TH ? bb * TS : Ht) - Y + 8;
  for (u32 i = 0; i < 3; i++) {
    sp_[0][i] = fx_ * cR[i] + X * cF[i];
    sp_[1][i] = -fx_ * cR[i] + X * cF[i];
    sp_[2][i] = -fx_ * cU[i] + t * cF[i];
    sp_[3][i] = fx_ * cU[i] + b * cF[i];
    sp_[4][i] = cF[i];
  }
  for (u32 k = 0; k < 5; k++) {
    f32 *n = sp_[k], l = 1 / sqrtf(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
    for (u32 i = 0; i < 3; i++) n[i] *= l;
  }
  slo = 1e9f;
  for (u32 k = 0; k < nnode; k++)
    if (node[k].geo) slo = fmn(slo, L0(node[k].lo, 1));
}
static NI u32 reaches(u32 i) { // can the shadow of this instance touch the view? sweep its sphere along the light down
                               // to the lowest geometry
  f32 c[4], e[3], far_ = 2.5f * fc[2];
  wasm_v128_store(c, bsp[i]);
  if (Ld[1] > .05f) far_ = fmn(far_, fmx((c[1] - slo) / Ld[1], 0) + c[3] * 2);
  for (u32 k = 0; k < 3; k++) {
    c[k] -= G[k];
    e[k] = c[k] - Ld[k] * far_;
  }
  for (u32 k = 0; k < 5; k++) {
    f32 *n = sp_[k];
    if (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] < -c[3] * 1.05f &&
        n[0] * e[0] + n[1] * e[1] + n[2] * e[2] < -c[3] * 1.05f)
      return 0;
  }
  return 1;
}
static COLD void shadow(u32 stc) {
  u32 r = Wd * Ht > 400 * 400 ? 1024 : 512;
  if (G[g_shw] > 1.5f) r >>= 1;
  if (SR != r) {
    SR = r;
    smsok = 0;
    fitok = 0;
  }
  if (fit() || stc) smsok = 0;
  u32 nd = 0;
  splanes();
  if (!smsok) {
    for (u32 i = 0; i < SR * SR; i += 4) wasm_v128_store(sms + i, S(-1e9f));
    for (u32 k = 0; k < nnode; k++)
      if (caster(node + k) && !(node[k].fl & F_DYN))
        for (u32 i = 0; i < node[k].n; i++) sraster(sms, node[k].base + i);
    smsok = 1;
  }
  cpy(sm, sms, SR * SR * 4);
  for (u32 k = 0; k < nnode; k++)
    if (caster(node + k) && node[k].fl & F_DYN)
      for (u32 i = 0; i < node[k].n; i++)
        if (reaches(node[k].base + i)) sraster(sm, node[k].base + i), nd++;
  spyr();
}
#include "shade.h"
#include "tile.h"
