// ===== binning, 4x MSAA visibility raster, deferred error-bounded shading, present =====
typedef struct {
  V a, b, c;
} Tri; // (x,y,1/w,aux) aux: visible index | triangle index | setup slot
typedef struct {
  u32 nx, n, id[30];
} Bin;
static Tri *tris;
static u32 ntri, ctri;
static Bin **hd, **tl;
static Set *sets;
static u32 nset;
static V *vbuf;
static u32 vbn;
static Mesh **vm;
static V *tm; // tm: 4 clip columns per visible instance
#ifndef HZN
#define HZN 6
#endif
static V zb[TS * TS], ib[TS * TS];
static f32 hz[16];
#define SMX F4(.375f, .875f, .125f, .625f)
#define SMY F4(.125f, .375f, .625f, .875f)
static void emit(V a, V b, V c, u32 vi, u32 ti) {
  V d1 = sub(b, a), d2 = sub(c, a);
  if (L0(d1, 0) * L0(d2, 1) - L0(d2, 0) * L0(d1, 1) >= 0) return; // back-facing (y is down)
  V lo = vmin(a, vmin(b, c)), hi = vmax(a, vmax(b, c));
  lo = wasm_f32x4_ceil(sub(lo, S(.875f)));
  hi = vflr(sub(hi, S(.125f))); // sample bounds
  f32 x0f = L0(lo, 0), y0f = L0(lo, 1), x1f = L0(hi, 0), y1f = L0(hi, 1);
  if (x0f > x1f || y0f > y1f || x1f < 0 || y1f < 0 || x0f >= Wd || y0f >= Ht) return;
  u32 x0 = x0f < 0 ? 0 : (u32)x0f / TS, y0 = y0f < 0 ? 0 : (u32)y0f / TS, x1 = x1f >= Wd ? TW - 1 : (u32)x1f / TS,
      y1 = y1f >= Ht ? TH - 1 : (u32)y1f / TS;
  if (x1 >= TW || y1 >= TH) return; // whatever the floats held, never index outside the tile tables
  u32 id = 0;
  f32 bg = (x1 - x0) * (y1 - y0) > 0;
  f32 X[3] = {L0(a, 0), L0(b, 0), L0(c, 0)}, Y[3] = {L0(a, 1), L0(b, 1), L0(c, 1)};
  for (u32 y = y0; y <= y1; y++)
    for (u32 x = x0; x <= x1; x++) {
      u32 t = y * TW + x;
      if (!td[t]) continue;
      if (bg) {
        u32 o = 0;
        for (u32 e = 0; e < 3 && !o; e++) {
          u32 n = e == 2 ? 0 : e + 1;
          f32 A = Y[n] - Y[e], B = X[e] - X[n];
          f32 cx = (A > 0 ? x * TS + TS : x * TS) - X[e], cy = (B > 0 ? y * TS + TS : y * TS) - Y[e];
          if (A * cx + B * cy < 0) o = 1;
        }
        if (o) continue;
      } // tile vs edge reject
      if (!id) {
        if (ntri >= ctri) return;
        Tri *r = tris + ntri++;
        r->a = wasm_i32x4_replace_lane(a, 3, vi);
        r->b = wasm_i32x4_replace_lane(b, 3, ti);
        r->c = wasm_i32x4_replace_lane(c, 3, 0);
        id = ntri;
      }
      Bin *b_ = tl[t];
      if (!b_ || b_->n == 30) {
        Bin *q = al(sizeof(Bin));
        q->nx = 0;
        q->n = 0;
        if (b_)
          b_->nx = (u32)q;
        else
          hd[t] = q;
        tl[t] = b_ = q;
      }
      b_->id[b_->n++] = id;
    }
}
static void geometry(void) { // all visible instances -> triangles -> tile bins, front to back
  u32 *vis = AL(u32, ninst + 1), *tmp = AL(u32, ninst + 1), *vl = AL(u32, ninst + 1);
  f32 *vw = AL(f32, ninst + 1);
  u32 n = 0;
  unsigned long long mt = 0;
  for (u32 k = 0; k < nnode; k++) {
    Node *d = node + k;
    if (!d->geo || d->fl & F_HID) continue;
    Geo *g = geo + d->geo - 1;
    for (u32 i = d->base; i < d->base + d->n; i++) {
      f32 pr, w;
      Box b;
      u32 q = sbox(bsp[i], &b, &pr, &w);
      if (!q || pr < .2f) continue;
      if (L0(inst[i].c, 3) - 2 * d->mat <= .03f) continue;
      if (!all_) {
        u32 h = 0;
        for (u32 y = b.y0; y <= b.y1 && !h; y++)
          for (u32 x = b.x0; x <= b.x1; x++)
            if (td[y * TW + x]) {
              h = 1;
              break;
            }
        if (!h) continue;
      }
      pr *= g->fine;
      u32 l = LODOF(pr);
      vis[n] = i;
      vl[n] = l | (q == 2) << 4;
      vw[n] = w;
      n++;
      mt += g->l[l].ni / 3;
    }
  }
  // more than 4 million triangles cannot help a picture: use coarser shapes, all by one level at a time
  for (u32 s = 0; s < 3 && mt > 4000000; s++) {
    mt = 0;
    for (u32 i = 0; i < n; i++) {
      if ((vl[i] & 15) < 3) vl[i]++;
      mt += geo[node[own[vis[i]]].geo - 1].l[vl[i] & 15].ni / 3;
    }
  }
  // radix sort by 16-bit log depth
  u32 *ky = AL(u32, n + 1), *k2 = AL(u32, n + 1);
  static u32 cn[256];
  for (u32 i = 0; i < n; i++) {
    f32 w = fmx(vw[i], NEAR);
    u32 b;
    __builtin_memcpy(&b, &w, 4);
    ky[i] = (b >> 13 & 0xffff);
    tmp[i] = i;
  }
  u32 *A = tmp, *B = AL(u32, n + 1);
  for (u32 s = 0; s < 16; s += 8) {
    zero(cn, sizeof cn);
    for (u32 i = 0; i < n; i++) cn[ky[i] >> s & 255]++;
    u32 c = 0;
    for (u32 i = 0; i < 256; i++) {
      u32 t = cn[i];
      cn[i] = c;
      c += t;
    }
    for (u32 i = 0; i < n; i++) {
      u32 p = cn[ky[i] >> s & 255]++;
      B[p] = A[i];
      k2[p] = ky[i];
    }
    u32 *t = A;
    A = B;
    B = t;
    t = ky;
    ky = k2;
    k2 = t;
  }
  // if even the coarsest shapes are too many, the farthest are dropped; without a cap the size overflows 32 bits
  ctri = mt < 4000000 ? mt + mt / 8 + 4096 : 4194304;
  tris = AL(Tri, ctri);
  ntri = 0;
  hd = AL(Bin *, TW * TH);
  tl = AL(Bin *, TW * TH);
  zero(hd, 4 * TW * TH);
  zero(tl, 4 * TW * TH);
  mis = AL(MI, n + 1);
  vm = AL(Mesh *, n + 1);
  tm = AL(V, 4 * n + 4);
  static V vb[65536], vc[65536];
  for (u32 j = 0; j < n; j++) {
    u32 q = A[j], i = vis[q], l = vl[q];
    Inst *p = inst + i;
    Geo *g = geo + node[own[i]].geo - 1;
    Mesh *m = vm[j] = &g->l[l & 15];
    Mat *mt_ = mats + node[own[i]].mat;
    f32 me = mt_->m;
    V c = wasm_f32x4_replace_lane(p->c, 3, 0);
    mis[j] = (MI){wasm_f32x4_replace_lane(mul(c, S(1 - me)), 3, mt_->ro),
                  wasm_f32x4_replace_lane(mad(c, S(me), S(.04f * (1 - me))), 3, mt_->e),
                  p,
                  node[own[i]].mat,
                  (u32)mt_->pk,
                  g->flags & 2};
    V *M = tm + 4 * j;
#define MC(k) add(add(mul(C0, SPL(p->r0, k)), mul(C1, SPL(p->r1, k))), mul(C2, SPL(p->r2, k)))
    M[0] = MC(0);
    M[1] = MC(1);
    M[2] = MC(2);
    M[3] = add(MC(3), C3);
    V o = F4(0, 0, 1, 1);
    V M0 = M[0], M1 = M[1], M2 = M[2], M3 = M[3];
    if (!(l & 16)) {
      for (u32 v = 0; v < m->nv; v++) {
        V P = m->P[v], h = add(add(mul(SPL(P, 0), M0), mul(SPL(P, 1), M1)), add(mul(SPL(P, 2), M2), M3));
        vb[v] = dvd(sel(h, o, wasm_i32x4_make(-1, -1, 0, 0)), SPL(h, 2));
      }
      for (u32 t = 0; t < m->ni; t += 3) emit(vb[m->ix[t]], vb[m->ix[t + 1]], vb[m->ix[t + 2]], j, t);
    } else {
      for (u32 v = 0; v < m->nv; v++) {
        V P = m->P[v];
        vc[v] = add(add(mul(SPL(P, 0), M0), mul(SPL(P, 1), M1)), add(mul(SPL(P, 2), M2), M3));
      } // near-plane clip in clip space
      for (u32 t = 0; t < m->ni; t += 3) {
        V in[3] = {vc[m->ix[t]], vc[m->ix[t + 1]], vc[m->ix[t + 2]]}, ou[4];
        u32 k = 0;
        for (u32 e = 0; e < 3; e++) {
          V a = in[e], b = in[(e + 1) % 3];
          f32 wa = L0(a, 2) - NEAR, wb = L0(b, 2) - NEAR;
          if (wa >= 0) ou[k++] = a;
          if ((wa >= 0) != (wb >= 0)) ou[k++] = mix4(a, b, S(wa / (wa - wb)));
        }
        for (u32 e = 0; e < k; e++) ou[e] = dvd(sel(ou[e], o, wasm_i32x4_make(-1, -1, 0, 0)), SPL(ou[e], 2));
        if (k > 2) emit(ou[0], ou[1], ou[2], j, t);
        if (k > 3) emit(ou[0], ou[2], ou[3], j, t);
      }
    }
  }
  stat_[0] = n;
  stat_[1] = ntri;
}
static u32 bk[16]; // id when the whole 8x8 block is known to be one triangle
static u8 bv[16];  // block touched this tile: untouched blocks are never cleared, first full cover skips the depth test
static V amsk(f32 a, u32 k) {
  static const u8 T[16] = {0, 8, 4, 12, 10, 2, 14, 6, 5, 13, 1, 9, 15, 7, 11, 3};
  const u8 *t = T + 4 * k;
  return lt(F4((t[0] + .5f) / 16, (t[1] + .5f) / 16, (t[2] + .5f) / 16, (t[3] + .5f) / 16), S(a));
}
static u8 bn[16]; // writes since hz was last measured
#define PUT                                                                                                            \
  {                                                                                                                    \
    V m_ = m;                                                                                                          \
    if (!op) m_ = vand(m_, am[(x & 1) | (y & 1) << 1]);                                                                \
    p[x] = sel(zc, p[x], m_);                                                                                          \
    q[x] = sel(idv, q[x], m_);                                                                                         \
  }
static NI void wipe(V *p, V *q) {
  for (u32 y = 0; y < 8; y++, p += TS, q += TS)
    for (u32 x = 0; x < 8; x++) p[x] = q[x] = S(0);
}
// hz: the farthest depth stored in a block. Measured from the depth buffer itself, so blocks filled by many small
// triangles reject hidden ones too
static NI void remeasure(u32 bi) {
  bn[bi] = 0;
  V *p = zb + (bi >> 2) * 8 * TS + (bi & 3) * 8, m = p[0];
  for (u32 y = 0; y < 8; y++, p += TS) {
    for (u32 x = 0; x < 8; x++) m = vmin(m, p[x]);
    if (any(wasm_f32x4_eq(m, S(0)))) return;
  }
  m = vmin(m, wasm_i32x4_shuffle(m, m, 2, 3, 0, 1));
  m = vmin(m, wasm_i32x4_shuffle(m, m, 1, 0, 3, 2));
  hz[bi] = fmx(hz[bi], L0(m, 0));
}
// triangles up to 8 px across: test every sample in the bounding box, no span setup
static void micro(V va, V vb, V vc, Tri *t, u32 id, i32 x0, i32 y0, i32 x1, i32 y1) {
  V X = wasm_i32x4_shuffle(wasm_i32x4_shuffle(va, vb, 0, 4, 0, 4), vc, 0, 1, 4, 4),
    Y = wasm_i32x4_shuffle(wasm_i32x4_shuffle(va, vb, 1, 5, 1, 5), vc, 0, 1, 5, 5),
    Z = wasm_i32x4_shuffle(wasm_i32x4_shuffle(va, vb, 2, 6, 2, 6), vc, 0, 1, 6, 6);
  V Xa = wasm_i32x4_shuffle(X, X, 1, 2, 0, 3), Ya = wasm_i32x4_shuffle(Y, Y, 1, 2, 0, 3),
    A = sub(Ya, wasm_i32x4_shuffle(Y, Y, 2, 0, 1, 3)), B = sub(wasm_i32x4_shuffle(X, X, 2, 0, 1, 3), Xa);
  f32 ar = (L0(X, 1) - L0(X, 0)) * (L0(Y, 2) - L0(Y, 0)) - (L0(X, 2) - L0(X, 0)) * (L0(Y, 1) - L0(Y, 0));
  if (!(ar > 0)) return;
  f32 ia = 1 / ar;
  V C = add(sub(S(0), mad(A, Xa, mul(B, Ya))), mul(add(vabs(A), vabs(B)), S(1e-3f))), az = mul(A, Z), bz = mul(B, Z);
  f32 zx = (L0(az, 0) + L0(az, 1) + L0(az, 2)) * ia, zy = (L0(bz, 0) + L0(bz, 1) + L0(bz, 2)) * ia,
      z0 = L0(Z, 0) - zx * L0(X, 0) - zy * L0(Y, 0);
  MI *mi = mis + LI(t->a, 3);
  f32 al_ = L0(mi->in->c, 3) - 2 * mi->mat;
  u32 op = al_ > .97f;
  V am[4];
  if (!op)
    for (u32 k = 0; k < 4; k++) am[k] = amsk(al_, k);
  V fx = add(S(x0), SMX), fy = add(S(y0), SMY), a0 = SPL(A, 0), a1 = SPL(A, 1), a2 = SPL(A, 2), b0 = SPL(B, 0),
    b1 = SPL(B, 1), b2 = SPL(B, 2), e0 = mad(a0, fx, mad(b0, fy, SPL(C, 0))), e1 = mad(a1, fx, mad(b1, fy, SPL(C, 1))),
    e2 = mad(a2, fx, mad(b2, fy, SPL(C, 2))), zr = mad(S(zx), fx, mad(S(zy), fy, S(z0))), zxv = S(zx), zyv = S(zy),
    idv = SI(id);
  for (i32 by = y0 >> 3; by <= y1 >> 3; by++)
    for (i32 bx = x0 >> 3; bx <= x1 >> 3; bx++) {
      u32 bi = by * 4 + bx;
      if (!bv[bi]) {
        bv[bi] = 1;
        hz[bi] = 0;
        bn[bi] = 0;
        wipe(zb + by * 8 * TS + bx * 8, ib + by * 8 * TS + bx * 8);
      }
      bk[bi] = 0;
    }
  for (i32 y = y0; y <= y1; y++) {
    V *p = zb + y * TS, *q = ib + y * TS, g0 = e0, g1 = e1, g2 = e2, zc = zr;
    for (i32 x = x0; x <= x1; x++) {
      V m = vand(ge(vmin(vmin(g0, g1), g2), S(0)), gt(zc, p[x]));
      PUT g0 = add(g0, a0);
      g1 = add(g1, a1);
      g2 = add(g2, a2);
      zc = add(zc, zxv);
    }
    e0 = add(e0, b0);
    e1 = add(e1, b1);
    e2 = add(e2, b2);
    zr = add(zr, zyv);
  }
  for (i32 by = y0 >> 3; by <= y1 >> 3; by++)
    for (i32 bx = x0 >> 3; bx <= x1 >> 3; bx++)
      if (++bn[by * 4 + bx] >= HZN) remeasure(by * 4 + bx);
}
static i32 oA[TS], oB[TS], nA[TS], nB[TS]; // per row: outer span (any sample), inner span (all samples)
static NI void rast(Tri *t, u32 id, f32 ox, f32 oy, u32 W, u32 H) {
  V o_ = F4(ox, oy, 0, 0), va = sub(t->a, o_), vb = sub(t->c, o_), vc = sub(t->b, o_); // positive area order
  V vl = vmin(va, vmin(vb, vc)), vh = vmax(va, vmax(vb, vc));
  f32 lx = L0(vl, 0), ly = L0(vl, 1), hx = L0(vh, 0), hy = L0(vh, 1);
  i32 x0 = lx < .875f ? 0 : (i32)(lx + .125f), x1 = imn((i32)(hx - .125f), W - 1),
      y0 = ly < .875f ? 0 : (i32)(ly + .125f), y1 = imn((i32)(hy - .125f), H - 1);
  if (hx < .125f || hy < .125f || x0 > x1 || y0 > y1) return;
  {
    f32 zM = L0(vh, 2);
    u32 see = 0;
    for (i32 by = y0 >> 3; by <= y1 >> 3; by++)
      for (i32 bx = x0 >> 3; bx <= x1 >> 3; bx++) see |= !bv[by * 4 + bx] || zM > hz[by * 4 + bx];
    if (!see) return;
  }
  if (x1 - x0 < 8 && y1 - y0 < 8) {
    micro(va, vb, vc, t, id, x0, y0, x1, y1);
    return;
  }
  f32 X[3] = {L0(va, 0), L0(vb, 0), L0(vc, 0)}, Y[3] = {L0(va, 1), L0(vb, 1), L0(vc, 1)},
      Z[3] = {L0(t->a, 2), L0(t->c, 2), L0(t->b, 2)};
  f32 A[3], B[3], C[3];
  for (u32 i = 0; i < 3; i++) {
    u32 a = i == 2 ? 0 : i + 1, b = a == 2 ? 0 : a + 1;
    A[i] = Y[a] - Y[b];
    B[i] = X[b] - X[a];
    C[i] = -(A[i] * X[a] + B[i] * Y[a]) + (fabsf(A[i]) + fabsf(B[i])) * 1e-3f;
  } // 1/1000 px conservative: no cracks; overlaps are harmless with a depth test
  f32 ar = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
  if (!(ar > 0)) return;
  f32 ia = 1 / ar, zx = (A[0] * Z[0] + A[1] * Z[1] + A[2] * Z[2]) * ia,
      zy = (B[0] * Z[0] + B[1] * Z[1] + B[2] * Z[2]) * ia, z0 = Z[0] - zx * X[0] - zy * Y[0], zM = L0(vh, 2),
      zm = L0(vl, 2);
  V zxv = S(zx), zyv = S(zy), idv = SI(id), zz = add(S(z0), mad(zxv, SMX, mul(zyv, SMY))), a_[3], b_[3], e_[3];
  i32 yb0 = y0 & ~7, yb1 = y1 | 7;
  {
    V lo[8], hi[8], li[8], ni[8];
    u32 nq = (yb1 - yb0 + 1) >> 2;
    V fx0 = S(x0), fx1 = S(x1);
    for (u32 q = 0; q < nq; q++) {
      lo[q] = li[q] = fx0;
      hi[q] = ni[q] = fx1;
    }
    for (u32 i = 0; i < 3; i++) {
      V sv = mad(a_[i] = S(A[i]), SMX, mul(b_[i] = S(B[i]), SMY));
      e_[i] = add(S(C[i]), sv);
      f32 s4[4];
      wasm_v128_store(s4, sv);
      f32 mx = fmx(fmx(s4[0], s4[1]), fmx(s4[2], s4[3])), mn = fmn(fmn(s4[0], s4[1]), fmn(s4[2], s4[3]));
      V yv = add(S(yb0), F4(0, 1, 2, 3)), st4 = S(4 * B[i]), D = mad(yv, S(B[i]), S(C[i]));
      if (A[i] != 0) {
        V k = S(-1 / A[i]), mo = S(mx), mi = S(mn);
        if (A[i] > 0)
          for (u32 q = 0; q < nq; q++, D = add(D, st4)) {
            lo[q] = vmax(lo[q], wasm_f32x4_ceil(mul(add(D, mo), k)));
            li[q] = vmax(li[q], wasm_f32x4_ceil(mul(add(D, mi), k)));
          }
        else
          for (u32 q = 0; q < nq; q++, D = add(D, st4)) {
            hi[q] = vmin(hi[q], vflr(mul(add(D, mo), k)));
            ni[q] = vmin(ni[q], vflr(mul(add(D, mi), k)));
          }
      } else
        for (u32 q = 0; q < nq; q++, D = add(D, st4)) {
          hi[q] = sel(S(-1), hi[q], lt(add(D, S(mx)), S(0)));
          ni[q] = sel(S(-1), ni[q], lt(add(D, S(mn)), S(0)));
        }
    }
    V yv = add(S(yb0), F4(0, 1, 2, 3));
    for (u32 q = 0; q < nq; q++, yv = add(yv, S(4))) {
      V out = vor(lt(yv, S(y0)), gt(yv, S(y1)));
      wasm_v128_store(oA + yb0 + 4 * q, wasm_i32x4_trunc_sat_f32x4(lo[q]));
      wasm_v128_store(oB + yb0 + 4 * q, wasm_i32x4_trunc_sat_f32x4(sel(S(-1), hi[q], out)));
      wasm_v128_store(nA + yb0 + 4 * q, wasm_i32x4_trunc_sat_f32x4(li[q]));
      wasm_v128_store(nB + yb0 + 4 * q, wasm_i32x4_trunc_sat_f32x4(sel(S(-1), ni[q], out)));
    }
  }
  MI *mi = mis + LI(t->a, 3);
  f32 al_ = L0(mi->in->c, 3) - 2 * mi->mat;
  u32 op = al_ > .97f;
  V am[4];
  if (!op)
    for (u32 k = 0; k < 4; k++) am[k] = amsk(al_, k);
  for (i32 by = y0 >> 3; by <= y1 >> 3; by++)
    for (i32 bx = x0 >> 3; bx <= x1 >> 3; bx++) {
      u32 bi = by * 4 + bx;
      i32 xa = bx * 8, xb = xa + 7, Y0 = by * 8;
      f32 zf = z0 + zx * (zx > 0 ? xa + 8 : xa) + zy * (zy > 0 ? Y0 + 8 : Y0);
      if (bv[bi] && fmn(zf, zM) <= hz[bi]) continue;
      V va_ = SI(xa), vb_ = SI(xb), *OA = (V *)(oA + Y0), *OB = (V *)(oB + Y0), *NA = (V *)(nA + Y0),
        *NB = (V *)(nB + Y0);
      if (!any(vor(
              vand(wasm_i32x4_le(OA[0], vb_), wasm_i32x4_ge(wasm_i32x4_min(OB[0], vb_), wasm_i32x4_max(OA[0], va_))),
              vand(wasm_i32x4_le(OA[1], vb_), wasm_i32x4_ge(wasm_i32x4_min(OB[1], vb_), wasm_i32x4_max(OA[1], va_))))))
        continue;
      u32 cv = all(vand(vand(wasm_i32x4_le(NA[0], va_), wasm_i32x4_ge(NB[0], vb_)),
                        vand(wasm_i32x4_le(NA[1], va_), wasm_i32x4_ge(NB[1], vb_))));
      V *p0 = zb + Y0 * TS, *q0 = ib + Y0 * TS;
      u32 fresh = !bv[bi];
      if (fresh) {
        bv[bi] = 1;
        hz[bi] = 0;
        bn[bi] = 0;
        if (!cv || !op)
          for (u32 y = 0; y < 8; y++)
            for (i32 x = xa; x <= xb; x++) p0[y * TS + x] = q0[y * TS + x] = S(0);
      }
      if (cv) {
        f32 zl = fmx(zm, z0 + zx * (zx > 0 ? xa : xa + 8) + zy * (zy > 0 ? Y0 : Y0 + 8));
        V zr = add(zz, mad(zyv, S(Y0), mul(zxv, S(xa))));
        if (fresh && op) {
          bk[bi] = id;
          for (i32 y = 0; y < 8; y++, zr = add(zr, zyv)) {
            V *p = p0 + y * TS, *q = q0 + y * TS, zc = zr;
            for (i32 x = xa; x <= xb; x++, zc = add(zc, zxv)) {
              p[x] = zc;
              q[x] = idv;
            }
          }
          hz[bi] = zl;
        } else {
          bk[bi] = 0;
          for (i32 y = 0; y < 8; y++, zr = add(zr, zyv)) {
            V *p = p0 + y * TS, *q = q0 + y * TS, zc = zr;
            for (i32 x = xa; x <= xb; x++, zc = add(zc, zxv)) {
              V m = gt(zc, p[x]);
              PUT
            }
          }
          if (op) hz[bi] = fmx(hz[bi], zl);
        }
      } else {
        bk[bi] = 0;
        for (i32 y = imx(y0 - Y0, 0); y < 8 && Y0 + y <= y1; y++) {
          i32 R = Y0 + y, xs = imx(oA[R], xa), xe = imn(oB[R], xb);
          if (xs > xe) continue;
          i32 ia_ = nA[R], ib_ = nB[R];
          V *p = p0 + y * TS, *q = q0 + y * TS, yv = S(R), zc = add(zz, mad(zyv, yv, mul(zxv, S(xs))));
          i32 x = xs;
          if (xs < ia_ || xe > ib_) {
            V r0 = mad(b_[0], yv, e_[0]), r1 = mad(b_[1], yv, e_[1]), r2 = mad(b_[2], yv, e_[2]);
#define EDG                                                                                                            \
  {                                                                                                                    \
    V xv = S(x), m = ge(vmin(vmin(mad(a_[0], xv, r0), mad(a_[1], xv, r1)), mad(a_[2], xv, r2)), S(0));                 \
    m = vand(m, gt(zc, p[x]));                                                                                         \
    PUT zc = add(zc, zxv);                                                                                             \
  }
            for (; x <= xe && x < ia_; x++) EDG for (; x <= xe && x <= ib_; x++) {
                V m = gt(zc, p[x]);
                PUT zc = add(zc, zxv);
              }
            for (; x <= xe; x++) EDG
          } else
            for (; x <= xe; x++) {
              V m = gt(zc, p[x]);
              PUT zc = add(zc, zxv);
            }
        }
        if (++bn[bi] >= HZN) remeasure(bi);
      }
    }
}
static __attribute__((noinline)) u32 setup(u32 id) { // lazily, only for triangles that survived visibility
  Tri *t = tris + id - 1;
  u32 vi = LI(t->a, 3), ti = LI(t->b, 3);
  Set *s = sets + nset;
  MI *mi = mis + vi;
  Mesh *m = vm[vi];
  u16 *ix = m->ix + ti;
  V *M = tm + 4 * vi;
  Inst *p = mi->in;
  f32 x0 = L0(t->a, 0), y0 = L0(t->a, 1);
  V r0 = p->r0, r1 = p->r1, r2 = p->r2;
  V c0 = wasm_i32x4_shuffle(wasm_i32x4_shuffle(r0, r1, 0, 4, 0, 4), r2, 0, 1, 4, 7),
    c1 = wasm_i32x4_shuffle(wasm_i32x4_shuffle(r0, r1, 1, 5, 1, 5), r2, 0, 1, 5, 7),
    c2 = wasm_i32x4_shuffle(wasm_i32x4_shuffle(r0, r1, 2, 6, 2, 6), r2, 0, 1, 6, 7);
#define YZX(a)   wasm_i32x4_shuffle(a, a, 1, 2, 0, 3)
#define CR(a, b) YZX(sub(mul(a, YZX(b)), mul(YZX(a), b)))
  V k0 = CR(c1, c2), k1 = CR(c2, c0), k2 = CR(c0, c1);
  V h[3], n[3], mk = wasm_i32x4_make(-1, -1, -1, 0);
  for (u32 i = 0; i < 3; i++) {
    V P = m->P[ix[i]], N = m->N[ix[i]],
      c = add(add(mul(SPL(P, 0), M[0]), mul(SPL(P, 1), M[1])), add(mul(SPL(P, 2), M[2]), M[3]));
    c = sub(c, mul(SPL(c, 2), F4(x0, y0, 0, 0)));
    h[i] = c;
    V q = vand(add(add(mul(SPL(N, 0), k0), mul(SPL(N, 1), k1)), mul(SPL(N, 2), k2)), mk), d = mul(q, q);
    f32 l = 1 / sqrtf(L0(d, 0) + L0(d, 1) + L0(d, 2) + 1e-30f);
    n[i] = wasm_f32x4_replace_lane(mul(q, S(l * L0(N, 3))), 3, 1);
  }
  V e0 = CR(h[1], h[2]), e1 = CR(h[2], h[0]), e2 = CR(h[0], h[1]), d = mul(h[0], e0);
  f32 dt = L0(d, 0) + L0(d, 1) + L0(d, 2);
  V id_ = S(fabsf(dt) > 1e-30f ? 1 / dt : 0);
  s->qx = mul(id_, add(add(mul(n[0], SPL(e0, 0)), mul(n[1], SPL(e1, 0))), mul(n[2], SPL(e2, 0))));
  s->qy = mul(id_, add(add(mul(n[0], SPL(e0, 1)), mul(n[1], SPL(e1, 1))), mul(n[2], SPL(e2, 1))));
  s->q0 = mul(id_, add(add(mul(n[0], SPL(e0, 2)), mul(n[1], SPL(e1, 2))), mul(n[2], SPL(e2, 2))));
  s->x0 = x0;
  s->y0 = y0;
  s->vi = vi;
  s->mi = node[own[p - inst]].geo - 1;
  t->c = wasm_i32x4_replace_lane(t->c, 3, ++nset);
  s->fast = 0;
  { // error-bounded triangle shading: 3 vertices + centroid in one call; if the plane through the vertices predicts the
    // centroid, every pixel is an interpolation
    f32 x1 = L0(t->b, 0), y1 = L0(t->b, 1), x2 = L0(t->c, 0), y2 = L0(t->c, 1), dx1 = x1 - x0, dy1 = y1 - y0,
        dx2 = x2 - x0, dy2 = y2 - y0, ar = dx1 * dy2 - dx2 * dy1,
        sp =
            fmx(fmx(fabsf(dx1), fabsf(dx2)), fmx(fmx(fabsf(dy1), fabsf(dy2)), fmx(fabsf(dx1 - dx2), fabsf(dy1 - dy2))));
    if (!mi->pk && ar < -10.f && sp < 26) {
      Set *q[4] = {s, s, s, s};
      shu = 0;
      u32 sn = nta, sv[8];
      cpy(sv, ta, 32);
      aoall();
      V3 c = shade4(F4(x0, x1, x2, (x0 + x1 + x2) * (1.f / 3)), F4(y0, y1, y2, (y0 + y1 + y2) * (1.f / 3)), q);
      nta = sn;
      cpy(ta, sv, 32);
      V a = c.x, b = c.y, d_ = c.z, w = S(255);
      tr4(&a, &b, &d_, &w);
      stat_[3] += 4;
      V e = vabs(sub(mul(add(add(a, b), d_), S(1.f / 3)), w));
      if (!shu && fmx(L0(e, 0), fmx(L0(e, 1), L0(e, 2))) < 1.8f) {
        V u = sub(b, a), v = sub(d_, a), ia = S(1 / ar);
        s->cx = mul(sub(mul(u, S(dy2)), mul(v, S(dy1))), ia);
        s->cy = mul(sub(mul(v, S(dx1)), mul(u, S(dx2))), ia);
        s->c0 = a;
        s->fast = 1;
      }
    }
  }
  return nset;
}
INL u32 slot(u32 id) {
  u32 s = LI(tris[id - 1].c, 3);
  return s ? s : setup(id);
}
static f32 fX[TS * TS * 4 + 8], fY[TS * TS * 4 + 8], fW[TS * TS * 4 + 8];
static u32 fS[TS * TS * 4 + 8];
static u16 fP[TS * TS * 4 + 8];
static V acc[TS * TS], acc2[TS * TS];
static const f32 sx_[4] = {.375f, .875f, .125f, .625f}, sy_[4] = {.125f, .375f, .625f, .875f};
static V dith[4][4];
static void raster_tile(u32 t, u32 W, u32 H) {
  f32 ox = t % TW * TS, oy = t / TW * TS;
  zero(bv, 16);
  zero(bk, 64);
  for (Bin *b = hd[t]; b; b = (Bin *)b->nx)
    for (u32 i = 0; i < b->n; i++) rast(tris + b->id[i] - 1, b->id[i], ox, oy, W, H);
  for (u32 i = 0; i < 16; i++)
    if (!bv[i])
      for (u32 y = 0; y < 8; y++) zero(ib + (i >> 2) * 8 * TS + (i & 3) * 8 + y * TS, 128);
}
#define ERR 1.4f
static V kbA, kbB;
static u8 bd[16];                                  // block already written to the framebuffer
static NI void grad(u32 *o, u32 n, V *r, u32 oy) { // 3x3 colour grid -> n*n pixels, 10.6 fixed point, ordered dither
  f32 sp = (n - 1) * .5f;
  u32 h = n / 2;
  V k = S(64);
  for (u32 y = 0; y < n; y++, o += Wd) {
    f32 v = y / sp;
    u32 q = v >= 1;
    v -= q;
    V vv = S(v), *D = dith[(y + oy) & 3], a = mix4(r[3 * q], r[3 * q + 3], vv),
      b = mix4(r[3 * q + 1], r[3 * q + 4], vv), c = mix4(r[3 * q + 2], r[3 * q + 5], vv),
      d1 = mul(sub(b, a), S(1 / sp)), d2 = mul(sub(c, b), S(1 / sp));
    b = add(b, mul(d2, S(h - sp)));
    for (u32 z = 0; z < 2; z++) {
      V u = z ? b : a, d = z ? d2 : d1;
      V p[4];
      for (u32 i = 0; i < 4; i++) p[i] = wasm_i32x4_trunc_sat_f32x4(mul(add(add(u, mul(d, S(i))), D[i]), k));
      V A = wasm_i16x8_narrow_i32x4(p[0], p[1]), B = wasm_i16x8_narrow_i32x4(p[2], p[3]),
        st_ = wasm_i32x4_trunc_sat_f32x4(mul(d, S(256)));
      st_ = wasm_i16x8_narrow_i32x4(st_, st_);
      u32 *w = o + z * h;
      for (u32 x = 0; x < h; x += 4) {
        wasm_v128_store(w + x, wasm_u8x16_narrow_i16x8(wasm_i16x8_shr(A, 6), wasm_i16x8_shr(B, 6)));
        A = wasm_i16x8_add(A, st_);
        B = wasm_i16x8_add(B, st_);
      }
    }
  }
}
static f32 dev(f32 R[3][12]) {
  f32 e = 0;
  for (u32 c = 0; c < 3; c++) {
    f32 *r = R[c];
    e = fmx(e, fabsf((r[0] + r[2] + r[6] + r[8]) * .25f - r[4]));
    e = fmx(e, fabsf((r[0] + r[2]) * .5f - r[1]));
    e = fmx(e, fabsf((r[6] + r[8]) * .5f - r[7]));
    e = fmx(e, fabsf((r[0] + r[6]) * .5f - r[3]));
    e = fmx(e, fabsf((r[2] + r[8]) * .5f - r[5]));
    e = fmx(e, 1.5f * fabsf((r[0] + r[1] + r[3] + r[4]) * .25f - r[9]));
    e = fmx(e, 1.5f * fabsf((r[4] + r[5] + r[7] + r[8]) * .25f - r[10]));
    e = fmx(e, 1.5f * fabsf((r[1] + r[2] + r[4] + r[5]) * .25f - r[11]));
  }
  return e;
}
static u32
lit_rect(f32 X0, f32 Y0,
         Set *e) { // is the shadow map uniform over this planar 32x32 tile? conservative via the min/max pyramid
  Set *s[4] = {e, e, e, e};
  Frag F;
  frag(&F, F4(X0, X0 + 31, X0, X0 + 31), F4(Y0, Y0, Y0 + 31, Y0 + 31), s);
  f32 k = SR * .5f / fc[2], a = 1e9f, b = 1e9f, c = -1e9f, d = -1e9f, h0 = 1e9f, h1 = -1e9f;
  f32 p[3][4];
  wasm_v128_store(p[0], F.P.x);
  wasm_v128_store(p[1], F.P.y);
  wasm_v128_store(p[2], F.P.z);
  for (u32 i = 0; i < 4; i++) {
    f32 u = 0, v = 0, h = 0;
    for (u32 j = 0; j < 3; j++) {
      u += p[j][i] * Lu[j];
      v += p[j][i] * Lv[j];
      h += p[j][i] * Ld[j];
    }
    u = (u - fc[0]) * k + SR * .5f;
    v = (v - fc[1]) * k + SR * .5f;
    a = fmn(a, u);
    c = fmx(c, u);
    b = fmn(b, v);
    d = fmx(d, v);
    h0 = fmn(h0, h);
    h1 = fmx(h1, h);
  }
  f32 m = SR;
  if (c < 0 || d < 0 || a >= m || b >= m) return 1;
  if (c - a > 400 || d - b > 400) return 0;
  u32 x0 = fmx(a - 3, 0) / 4, y0 = fmx(b - 3, 0) / 4, x1 = fmn(c + 3, m - 1) / 4, y1 = fmn(d + 3, m - 1) / 4,
      B = SR / 4, L = 1, D = a >= 8 && b >= 8 && c < m - 8 && d < m - 8;
  for (u32 y = y0; y <= y1; y++)
    for (u32 x = x0; x <= x1; x++) {
      if (smx[y * B + x] > h0) L = 0;
      if (smn[y * B + x] <= h1 + 8 * fc[2] / SR) D = 0;
      if (!L && !D) return 0;
    }
  return 1;
}
static NI void tile(u32 t) {
  u32 tx = t % TW * TS, ty = t / TW * TS, W = imn(TS, Wd - tx), H = imn(TS, Ht - ty), nf = 0, bgm = (u32)G[g_bgm];
  u32 *fo = (u32 *)fb + ty * Wd + tx;
  stat_[2]++;
  static const f32 tg[2][12] = {{0, 15.5f, 31, 0, 15.5f, 31, 0, 15.5f, 31, 7.75f, 23.25f, 23.25f},
                                {0, 0, 0, 15.5f, 15.5f, 15.5f, 31, 31, 31, 7.75f, 23.25f, 7.75f}};
#define NINE(GX, GY, EXPR)                                                                                             \
  for (u32 i = 0; i < 12; i += 4) {                                                                                    \
    V fx = add(S(tx + .5f), wasm_v128_load(GX + i)), fy = add(S(ty + .5f), wasm_v128_load(GY + i));                    \
    V3 c = EXPR;                                                                                                       \
    wasm_v128_store(R[0] + i, c.x);                                                                                    \
    wasm_v128_store(R[1] + i, c.y);                                                                                    \
    wasm_v128_store(R[2] + i, c.z);                                                                                    \
  }
  if (!hd[t]) {
    if (bgm == 3) {
      for (u32 y = 0; y < H; y++) zero(fo + y * Wd, W * 4);
      return;
    }
    if (bgm == 1) {
      V3 c = bg4(S(0), S(0));
      u32 v = (u32)(L0(c.x, 0) + .5f) | (u32)(L0(c.y, 0) + .5f) << 8 | (u32)(L0(c.z, 0) + .5f) << 16 | 255u << 24;
      for (u32 y = 0; y < H; y++)
        for (u32 x = 0; x < W; x++) fo[y * Wd + x] = v;
      return;
    }
    if (W == TS && H == TS) {
      f32 R[3][12];
      NINE(tg[0], tg[1], bg4(fx, fy)) if (dev(R) < 1.f) {
        V r[9];
        for (u32 i = 0; i < 9; i++) r[i] = F4(R[0][i], R[1][i], R[2][i], 255);
        grad(fo, TS, r, 0);
        return;
      }
    }
  }
  raster_tile(t, W, H);
  zero(bd, 16);
  nta = 0;
  if (G[42] > 0)
    for (u32 k = 0; k < noc; k++) {
      Box b = ob[k];
      u32 x = t % TW, y = t / TW;
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) ta[nta++] = k;
    }
  if (bk[0] && W == TS && H == TS) {
    u32 one = 1;
    for (u32 i = 1; i < 16; i++)
      if (bk[i] != bk[0]) {
        one = 0;
        break;
      }
    if (one) {
      Set *e = sets + slot(bk[0]) - 1;
      if (!mis[e->vi].pk && (!shen || lit_rect(tx + .5f, ty + .5f, e))) {
        Set *s[4] = {e, e, e, e};
        f32 R[3][12];
        shu = 0;
        NINE(tg[0], tg[1], shade4(fx, fy, s)) stat_[3] += 12;
        if (!shu && dev(R) < 1.2f) {
          V r[9];
          for (u32 i = 0; i < 9; i++) r[i] = F4(R[0][i], R[1][i], R[2][i], 255);
          grad(fo, TS, r, 0);
          return;
        }
      }
    }
  }
  for (u32 by = 0; by * 8 < H; by++)
    for (u32 bx = 0; bx * 8 < W; bx++) {
      u32 k0 = by * 8 * TS + bx * 8, f0 = LI(ib[k0], 0);
      u32 one = 1, X1 = imn(8, W - bx * 8), Y1 = imn(8, H - by * 8);
      f32 X0 = tx + bx * 8 + .5f, Y0 = ty + by * 8 + .5f;
      if (X1 == 8 && Y1 == 8) {
        u32 cur = f0, gi = 0, vi = 0, sm_ = 0, flat = 0;
        if (f0) {
          Set *s = sets + slot(f0) - 1;
          vi = s->vi;
          gi = s->mi;
          sm_ = geo[gi].flags & 1;
          flat = mis[vi].pk;
        }
        {
          V cv = SI(cur);
          if (!bk[by * 4 + bx])
            for (u32 y = 0; y < 8 && one; y++)
              for (u32 x = 0; x < 8; x++) {
                V q = ib[k0 + y * TS + x];
                if (all(wasm_i32x4_eq(q, cv))) continue;
                if (!sm_) {
                  one = 0;
                  break;
                }
                u32 a[4];
                wasm_v128_store(a, q);
                for (u32 i = 0; i < 4; i++)
                  if (a[i] != cur) {
                    if (!a[i] || LI(tris[a[i] - 1].a, 3) != vi) {
                      one = 0;
                      break;
                    }
                  }
                if (!one) break;
                cur = a[0];
                cv = SI(cur);
              }
          if (one) { // whole 8x8 block is one smooth surface: shade 9 points + 3 checks, interpolate; fall through to
                     // full shading if the error bound fails
            static const f32 gx[12] = {0, 3.5f, 7, 0, 3.5f, 7, 0, 3.5f, 7, 1.75f, 5.25f, 5.25f},
                             gy[12] = {0, 0, 0, 3.5f, 3.5f, 3.5f, 7, 7, 7, 1.75f, 5.25f, 1.75f};
            f32 R[3][12];
            V r2[2][9];
            f32 e = 0, A = bgm == 3 && !f0 ? 0 : 255;
            for (u32 pp = 0; pp < (flat ? 2 : 1) && e < ERR; pp++) {
              patm = flat ? pp + 1 : 0;
              for (u32 i = 0; i < 12; i += 4) {
                V fx = add(S(X0), wasm_v128_load(gx + i)), fy = add(S(Y0), wasm_v128_load(gy + i));
                V3 c;
                if (!f0)
                  c = bg4(fx, fy);
                else {
                  Set *s[4];
                  for (u32 j = 0; j < 4; j++) {
                    u32 id = LI(ib[k0 + (u32)(gy[i + j] + .5f) * TS + (u32)(gx[i + j] + .5f)], 0);
                    s[j] = sets + slot(id) - 1;
                  }
                  c = shade4(fx, fy, s);
                }
                wasm_v128_store(R[0] + i, c.x);
                wasm_v128_store(R[1] + i, c.y);
                wasm_v128_store(R[2] + i, c.z);
              }
              stat_[3] += 12;
              e = fmx(e, dev(R));
              for (u32 i = 0; i < 9; i++) r2[pp][i] = F4(R[0][i], R[1][i], R[2][i], A);
            }
            patm = 0;
            if (e < ERR) {
              if (!flat) {
                grad(fo + by * 8 * Wd + bx * 8, 8, r2[0], 0);
                bd[by * 4 + bx] = 1;
                stat_[4]++;
                continue;
              }
              for (u32 pp = 0; pp < 2; pp++) {
                V *r = r2[pp], *O = pp ? acc2 : acc;
                for (u32 y = 0; y < 8; y++) {
                  f32 v = y / 3.5f;
                  u32 q = v >= 1;
                  v -= q;
                  V vv = S(v);
                  V a = mix4(r[3 * q], r[3 * q + 3], vv), b = mix4(r[3 * q + 1], r[3 * q + 4], vv),
                    c = mix4(r[3 * q + 2], r[3 * q + 5], vv);
                  V d1 = mul(sub(b, a), S(1 / 3.5f)), d2 = mul(sub(c, b), S(1 / 3.5f));
                  V u = a;
                  V *o = O + k0 + y * TS;
                  for (u32 x = 0; x < 4; x++) {
                    o[x] = u;
                    u = add(u, d1);
                  }
                  u = add(b, mul(d2, S(.5f)));
                  for (u32 x = 4; x < 8; x++) {
                    o[x] = u;
                    u = add(u, d2);
                  }
                }
              }
              for (u32 y = 0; y < 8; y++)
                for (u32 x = 0; x < 8; x += 4) {
                  Set *s[4];
                  u32 k = k0 + y * TS + x;
                  for (u32 j = 0; j < 4; j++) s[j] = sets + slot(LI(ib[k + j], 0)) - 1;
                  V t = pat4(add(S(X0 + x), F4(0, 1, 2, 3)), S(Y0 + y), s);
                  acc[k] = mix4(acc[k], acc2[k], SPL(t, 0));
                  acc[k + 1] = mix4(acc[k + 1], acc2[k + 1], SPL(t, 1));
                  acc[k + 2] = mix4(acc[k + 2], acc2[k + 2], SPL(t, 2));
                  acc[k + 3] = mix4(acc[k + 3], acc2[k + 3], SPL(t, 3));
                }
              stat_[4]++;
              continue;
            }
          }
        }
      }
      for (u32 y = 0; y < Y1; y++) {
        V bgc = bgm == 3 ? S(0) : bgm == 2 ? mix4(kbA, kbB, S((Y0 + y) * (1.f / Ht))) : kbA;
        u32 pid = ~0u;
        Set *ps = 0;
        for (u32 x = 0; x < X1; x++) {
          u32 k = k0 + y * TS + x;
          V q = ib[k];
          u32 a0 = LI(q, 0);
          if (all(wasm_i32x4_eq(q, SPL(q, 0)))) {
            if (a0 == pid && ps) {
              acc[k] = add(acc[k - 1], ps->cx);
              continue;
            }
            pid = a0;
            ps = 0;
            if (!a0) {
              if (bgm) {
                acc[k] = bgc;
                continue;
              }
            } else {
              Set *s = sets + slot(a0) - 1;
              if (s->fast) {
                ps = s;
                acc[k] = add(s->c0, mad(s->cx, S(X0 + x - s->x0), mul(s->cy, S(Y0 + y - s->y0))));
                continue;
              }
            }
            acc[k] = S(0);
            fX[nf] = X0 + x;
            fY[nf] = Y0 + y;
            fW[nf] = 1;
            fS[nf] = a0 ? slot(a0) : 0;
            fP[nf++] = k;
            continue;
          }
          pid = ~0u;
          acc[k] = S(0);
          u32 a[4];
          wasm_v128_store(a, q);
          u32 u[4];
          for (u32 i = 0; i < 4; i++) u[i] = a[i] ? slot(a[i]) : 0;
          u32 dn = 0;
          for (u32 i = 0; i < 4; i++) {
            if (dn >> i & 1) continue;
            f32 sx = 0, sy = 0;
            u32 c = 0;
            for (u32 j = i; j < 4; j++)
              if (!(dn >> j & 1) && (u[j] == u[i] || (u[i] && u[j] && sets[u[i] - 1].vi == sets[u[j] - 1].vi &&
                                                      geo[sets[u[i] - 1].mi].flags & 1))) {
                dn |= 1 << j;
                if (u[j] == u[i]) {}
                c++;
                sx += sx_[j];
                sy += sy_[j];
              }
            if (!u[i] && bgm) {
              acc[k] = mad(bgc, S(c * .25f), acc[k]);
              continue;
            }
            if (u[i] && sets[u[i] - 1].fast) {
              Set *s = sets + u[i] - 1;
              acc[k] = add(acc[k], mul(S(c * .25f), add(s->c0, add(mul(s->cx, S(X0 - .5f + x + sx / c - s->x0)),
                                                                   mul(s->cy, S(Y0 - .5f + y + sy / c - s->y0))))));
              continue;
            }
            fX[nf] = X0 - .5f + x + sx / c;
            fY[nf] = Y0 - .5f + y + sy / c;
            fW[nf] = c * .25f;
            fS[nf] = u[i];
            fP[nf++] = k;
          }
        }
      }
    }
  // batch-shade the remaining fragments: surfaces first pass, background second
  u32 ord = 0;
  static u32 S1[TS * TS * 4 + 8], S2[TS * TS * 4 + 8];
  u32 n1 = 0, n2 = 0;
  for (u32 i = 0; i < nf; i++)
    if (fS[i])
      S1[n1++] = i;
    else
      S2[n2++] = i;
  stat_[3] += nf;
  (void)ord;
  for (u32 pass = 0; pass < 2; pass++) {
    u32 *L = pass ? S2 : S1, n = pass ? n2 : n1;
    if (!n) continue;
    while (n & 3) {
      L[n] = L[n - 1];
      n++;
    }
    u32 real = pass ? n2 : n1;
    for (u32 i = 0; i < n; i += 4) {
      u32 *l = L + i;
      V fx = F4(fX[l[0]], fX[l[1]], fX[l[2]], fX[l[3]]), fy = F4(fY[l[0]], fY[l[1]], fY[l[2]], fY[l[3]]);
      V3 c;
      if (pass)
        c = bg4(fx, fy);
      else {
        Set *s[4] = {sets + fS[l[0]] - 1, sets + fS[l[1]] - 1, sets + fS[l[2]] - 1, sets + fS[l[3]] - 1};
        c = shade4(fx, fy, s);
      }
      V q[4] = {c.x, c.y, c.z, S(pass && bgm == 3 ? 0 : 255)};
      tr4(q, q + 1, q + 2, q + 3);
      for (u32 j = 0; j < 4 && i + j < real; j++) acc[fP[l[j]]] = add(acc[fP[l[j]]], mul(q[j], S(fW[l[j]])));
    }
  }
  for (u32 b = 0; b < 16; b++) {
    u32 bx = (b & 3) * 8, by = (b >> 2) * 8;
    if (bd[b] || bx >= W || by >= H) continue;
    u32 w = imn(8, W - bx), h = imn(8, H - by);
    for (u32 y = by; y < by + h; y++) {
      u32 *o = fo + y * Wd + bx;
      V *A = acc + y * TS + bx, *D = dith[y & 3];
      for (u32 x = 0; x < w; x += 4) {
        V p[4];
        for (u32 i = 0; i < 4; i++) {
          V c = A[x + i];
          if (bgm == 3) {
            f32 al = L0(c, 3);
            if (al > 0 && al < 254) c = wasm_f32x4_replace_lane(mul(c, S(255 / al)), 3, al);
          }
          p[i] = wasm_i32x4_trunc_sat_f32x4(add(c, D[i]));
        }
        V r = wasm_u8x16_narrow_i16x8(wasm_i16x8_narrow_i32x4(p[0], p[1]), wasm_i16x8_narrow_i32x4(p[2], p[3]));
        if (x + 4 <= w)
          wasm_v128_store(o + x, r);
        else {
          u32 z[4];
          wasm_v128_store(z, r);
          for (u32 i = 0; x + i < w; i++) o[x + i] = z[i];
        }
      }
    }
  }
}
// ===== frame =====
static u32 geq(u32 a, u32 b) {
  for (u32 i = a; i < b; i++)
    if (G[i] != Gp[i]) return 0;
  return 1;
}
EX(band) void band(u32 a, u32 b) {
  if (a != ba || b != bb) {
    ba = a;
    bb = b;
    full = 1;
    S_need |= 1;
  }
}
EX(tick) u32 tick(f32 t) { // advance motion; returns 1 if anything visible may have changed
  static f32 lt_ = -1, lv[64];
  u32 mv = tdyn && t != lt_;
  for (u32 i = 0; i < nvar && i < 64; i++) {
    if (lv[i] != var[i]) mv = 1;
    lv[i] = var[i];
  }
  lt_ = t;
  T_ = t;
  f32 *g = G;
  for (u32 i = 0; i < g_N; i++) {
    if (gch[i].code) {
      static V o[BV];
      ev(gch + i, o, 0, 1, 1);
      g[i] = L0(o[0], 0);
    } else
      g[i] = gch[i].k;
    u32 b; // infinite, NaN or beyond 1e18: use 0, as for instances
    __builtin_memcpy(&b, g + i, 4);
    if ((b & 0x7fffffff) > 0x5d800000) g[i] = 0;
  }
  u32 r = S_need;
  if (!geq(0, g_N)) {
    r = 1;
    full = 1;
    if (!geq(8, 11)) fitok = smsok = 0;
    cpy(Gp, G, sizeof G);
  }
  if (r) camera(), lbasis();
  for (u32 i = 0; i < nnode; i++) {
    Node *d = node + i;
    if (d->fl & F_DYN && !(d->fl & F_GPU)) {
      evalnode(d, 0);
      for (u32 k = d->base; k < d->base + d->n && !r; k++) r |= chg[k];
    } else if (d->fl & F_GPU)
      r |= mv;
  }
  if (r && G[42] > 0) aoset();
  return r;
}
static Box o1;
static COLD void smark(u32 i) { // tiles touched by an instance and the shadow volume behind it
  f32 pr, w;
  Box b;
  if (sbox(bsp[i], &b, &pr, &w)) { mark(b); }
  if (G[42] > 0)
    for (u32 k = 0; k < noc; k++)
      if (oi[k] == i) {
        V q = wasm_f32x4_replace_lane(bsp[i], 3, L0(bsp[i], 3) * 3.05f);
        if (sbox(q, &b, &pr, &w)) mark(b);
      }
  if (!shon() || !caster(node + own[i])) return;
  V s = bsp[i];
  f32 far_ = 2.5f * fc[2];
  Box c = {65535, 65535, 0, 0};
  u32 h = 0;
  f32 ty = L0(s, 1);
  if (Ld[1] > .05f) {
    f32 lo = node[0].lo[1];
    for (u32 k = 0; k < nnode; k++)
      if (node[k].geo) lo = fmn(lo, L0(node[k].lo, 1));
    far_ = fmn(far_, fmx((ty - lo) / Ld[1], 0) + L0(s, 3) * 2);
  } // shadow ends at the lowest geometry
  for (u32 k = 0; k <= 8; k++) {
    V q = sub(s, mul(F4(Ld[0], Ld[1], Ld[2], 0), S(far_ * k / 8)));
    q = wasm_f32x4_replace_lane(q, 3, L0(s, 3) * 1.15f + far_ / 16 + 4 * fc[2] / SR);
    u32 z = sbox(q, &b, &pr, &w);
    if (!z) continue;
    h = 1;
    mark(b);
  }
  (void)c;
  (void)h;
  (void)o1;
}
EX(draw) i32 *draw(void) { // software path. returns dirty rect [x0,y0,x1,y1)
  u32 stc = S_need & 1, any_ = 0;
  shen = shon();
  if (shen && !sm) full = 1;
  u32 fch = 0;
  for (u32 i = 0; i < 5; i++) stat_[i] = 0;
  if (shen && !sm) {
    sm = al(1024 * 1024 * 4);
    sms = al(1024 * 1024 * 4);
    smn = al(256 * 256 * 4);
    smx = al(256 * 256 * 4);
  }
  u32 base = hp;
  if (!dith[0][0][3] && !L0(dith[0][1], 0)) {
    static const u8 B[16] = {0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5};
    for (u32 y = 0; y < 4; y++)
      for (u32 x = 0; x < 4; x++) dith[y][x] = S(.5f + (B[y * 4 + x] - 7.5f) / 20);
  }
  if (!full) {
    zero(td, TW * TH);
    static V ob;
    (void)ob;
    for (u32 i = 0; i < ninst; i++)
      if (chg[i] == 1) { any_ = 1; }
    // previous positions were marked into pd by last frame's instances
    if (any_) {
      V *cur = bsp;
      bsp = bsq;
      for (u32 i = 0; i < ninst; i++)
        if (chg[i]) smark(i);
      bsp = cur;
      for (u32 i = 0; i < ninst; i++)
        if (chg[i]) smark(i);
    }
  }
  if (full) any_ = 1;
  if (!any_ && !stc) {
    drc[0] = drc[1] = drc[2] = drc[3] = 0;
    return drc;
  }
  if (shen) {
    f32 of[3] = {fc[0], fc[1], fc[2]};
    u32 cast = full || stc || !smsok;
    for (u32 k = 0; k < nnode && !cast; k++)
      if (caster(node + k) && node[k].fl & F_DYN)
        for (u32 i = 0; i < node[k].n; i++)
          if (chg[node[k].base + i]) {
            cast = 1;
            break;
          }
    if (cast) shadow(stc);
    fch = of[0] != fc[0] || of[1] != fc[1] || of[2] != fc[2];
  }
  all_ = full || stc || fch;
  if (all_) __builtin_memset(td, 1, TW * TH);
  if (ba || bb < TH) {
    all_ = 0;
    for (u32 y = 0; y < TH; y++)
      if (y < ba || y >= bb) zero(td + y * TW, TW);
  }
  kset();
  for (u32 k = 0; k < noc; k++) {
    f32 pr, w;
    V q = bsp[oi[k]];
    q = wasm_f32x4_replace_lane(q, 3, L0(q, 3) * 3.05f);
    if (!sbox(q, &ob[k], &pr, &w)) ob[k] = (Box){1, 1, 0, 0};
  }
  {
    V3 c = sr4(K3(g_bga)), d = sr4(K3(g_bgb));
    kbA = F4(L0(c.x, 0), L0(c.y, 0), L0(c.z, 0), 255);
    kbB = F4(L0(d.x, 0), L0(d.y, 0), L0(d.z, 0), 255);
  }
  geometry();
  sets = AL(Set, ntri + 1);
  nset = 0;
  i32 a = TW, b = TH, c = -1, d = -1;
  for (u32 t = 0; t < TW * TH; t++)
    if (td[t]) {
      tile(t);
      i32 x = t % TW, y = t / TW;
      a = imn(a, x);
      b = imn(b, y);
      c = imx(c, x);
      d = imx(d, y);
    }
  for (u32 i = 0; i < ninst; i++)
    if (chg[i] || full) {
      bsq[i] = bsp[i];
      chg[i] = 0;
    }
  drc[0] = a * TS;
  drc[1] = b * TS;
  drc[2] = imn((c + 1) * TS, Wd);
  drc[3] = imn((d + 1) * TS, Ht);
  if (c < 0) zero(drc, 16);
  full = 0;
  S_need = 0;
  hp = base;
  stat_[5] = __builtin_wasm_memory_size(0);
  return drc;
}
EX(ids)
u32 *ids(i32 px, i32 py) { // instance id +1 per pixel; px<0: whole frame, else only that pixel's tile. No GPU readback.
  u32 base = hp;
  camera();
  if (px >= 0) {
    zero(td, TW * TH);
    td[py / TS * TW + px / TS] = 1;
    all_ = 0;
  } else {
    __builtin_memset(td, 1, TW * TH);
    all_ = 1;
  }
  u32 one = px >= 0;
  static u32 r1;
  u32 *o = one ? &r1 : AL(u32, Wd * Ht);
  r1 = 0;
  geometry();
  for (u32 t = 0; t < TW * TH; t++)
    if (td[t]) {
      u32 tx = t % TW * TS, ty = t / TW * TS, W = imn(TS, Wd - tx), H = imn(TS, Ht - ty);
      raster_tile(t, W, H);
      for (u32 y = 0; y < H; y++)
        for (u32 x = 0; x < W; x++) {
          if (one && (tx + x != px || ty + y != py)) continue;
          u32 k = LI(ib[y * TS + x], 0);
          k = k ? (mis[LI(tris[k - 1].a, 3)].in - inst) + 1 : 0;
          if (one)
            r1 = k;
          else
            o[(ty + y) * Wd + tx + x] = k;
        }
    }
  hp = base;
  full = 1;
  return o;
}
// ===== GPU path: batches of (geometry, lod, first instance, count), merged across nodes =====
static u32 *rl;
EX(runs) u32 *runs(u32 sh) { // sh=1: shadow casters
  static u32 cap;
  if (cap < nnode + 1) {
    cap = nnode + 1;
    rl = AL(u32, cap * 4 + 4);
  }
  u32 n = 0, pe = ~0u;
  if (sh) fit();
  u32 lg = ~0u, ll = 0;
  for (u32 g = 0; g < ngeo; g++)
    for (u32 k = 0; k < nnode; k++) {
      Node *d = node + k;
      if (d->geo != g + 1 || d->fl & F_HID) continue;
      if (sh && !caster(d)) continue;
      f32 mp = 0;
      u32 v = 0;
      Box b;
      f32 pr, w;
      if (d->fl & F_GPU && !sh) {
        v = 1;
        for (u32 i = 0; i < d->n; i += d->n > 4096 ? d->n >> 12 : 1)
          if (sbox(bsp[d->base + i], &b, &pr, &w)) mp = fmx(mp, pr);
        mp *= 1.2f;
      } else if (sh) {
        v = 1;
        mp = 20 / geo[g].fine;
        for (u32 i = d->base; i < d->base + d->n; i++) mp = fmx(mp, L0(bsp[i], 3) * 512 / fc[2] * .6f);
      } else
        for (u32 i = d->base; i < d->base + d->n; i++)
          if (sbox(bsp[i], &b, &pr, &w)) {
            v = 1;
            mp = fmx(mp, pr);
          }
      if (!v) continue;
      mp *= geo[g].fine;
      u32 l = LODOF(mp);
      if (pe == d->base && lg == g && ll == l) {
        rl[4 * n] += d->n;
        pe += d->n;
        continue;
      }
      n++;
      rl[4 * n - 3] = g;
      rl[4 * n - 2] = l;
      rl[4 * n - 1] = d->base;
      rl[4 * n] = d->n;
      pe = d->base + d->n;
      lg = g;
      ll = l;
    }
  rl[0] = n;
  return rl;
}
EX(clr) void clr(void) {
  zero(chg, ninst);
  S_need = 0;
  full = 0;
}
EX(info) u32 info(u32 k) {
  switch (k) {
  case 0:
    return (u32)G;
  case 1:
    return (u32)node;
  case 2:
    return (u32)inst;
  case 3:
    return (u32)geo;
  case 4:
    return (u32)mats;
  case 5:
    return ninst;
  case 6:
    return nnode;
  case 7:
    return ngeo;
  case 8:
    return nmat;
  case 9:
    return (u32)stat_;
  case 10:
    return (u32)chg;
  case 11:
    return (u32)own;
  case 12:
    return sizeof(Node);
  case 13:
    return sizeof(Geo);
  case 14:
    return (u32)fc;
  case 15:
    return (u32)Lu;
  case 16:
    return (u32)Lv;
  case 17:
    return (u32)Ld;
  case 18:
    return tdyn;
  case 19:
    return (u32)bsp;
  case 20:
    return (u32)cR;
  case 21:
    return (u32)cU;
  case 22:
    return (u32)cF;
  case 23:
    return (u32)&fx_;
  case 24:
    return (u32)rp;
  case 25:
    return (u32)gch;
  case 26:
    return (u32)oc;
  case 27:
    return noc;
  }
  return 0;
}
EX(dirty) void dirty(void) {
  full = 1;
  S_need |= 1;
}
