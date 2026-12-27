// Fits clothes and hair to an identity (MakeHuman .mhclo binding) and welds them into one geometry per look; bakes clips to bone matrices.
import * as THREE from 'three';
const NB = 26;
export function open(P) {
  const m = P.meta, U = m.nU, undelta = (a, o) => { const r = new Float32Array(U * 3); for (let c = 0; c < 3; c++) { let v = 0; for (let i = 0; i < U; i++) { v = ((v + a[o + c * U + i]) << 16) >> 16; r[i * 3 + c] = v * 1e-4; } } return r; };
  const ref = undelta(P.ref, 0), B = { P, m, U, ref, item: Object.fromEntries(m.items.map((x, i) => [x.name, x])), clip: Object.fromEntries(m.clips.map(c => [c.name, c])), bone: Object.fromEntries(m.bones.map((b, i) => [b, i])), V: [] };
  B.verts = (id) => B.V[id] ||= (() => { const d = undelta(P.body, id * U * 3); for (let i = 0; i < d.length; i++) d[i] += ref[i]; return d; })();
  B.J = (id, b, k) => P.joints[(id * NB + b) * 3 + k];
  return B;
}
const S3 = [0, 0, 0];
function fitVerts(refs, w, off, r0, n, V, sc, out) {
  for (let i = 0; i < n; i++) { const o = (r0 + i) * 3, a = refs[o] * 3, b = refs[o + 1] * 3, c = refs[o + 2] * 3, x = w[o] / 8192, y = w[o + 1] / 8192, z = w[o + 2] / 8192; for (let k = 0; k < 3; k++) out[i * 3 + k] = V[a + k] * x + V[b + k] * y + V[c + k] * z + off[o + k] / 8192 * sc[k]; }
}
function geoNormals(p, idx, s, c, n) {
  const N = new Float32Array(n * 3); for (let t = s; t < s + c; t += 3) { const a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3, x1 = p[b] - p[a], y1 = p[b + 1] - p[a + 1], z1 = p[b + 2] - p[a + 2], x2 = p[d] - p[a], y2 = p[d + 1] - p[a + 1], z2 = p[d + 2] - p[a + 2], x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2; for (const v of [a, b, d]) { N[v] += x; N[v + 1] += y; N[v + 2] += z; } }
  for (let i = 0; i < n * 3; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } return N;
}
const scaleOf = (B, id) => { const s = B.P.scales, o = id * 3; return [s[o], s[o + 1], s[o + 2]]; };
/** one item fitted to identity id -> {pos,nrm,uv,aux,bi,bw,lods} ; reference-shape normals are corrected by the change of the geometric normal */
function fitItem(B, it, id) {
  const P = B.P, [v0, n] = it.v, pos = new Float32Array(n * 3), rp = new Float32Array(n * 3), [i0, c0] = it.lods[0];
  fitVerts(P.iref, P.iw, P.ioff, v0, n, B.verts(id), scaleOf(B, id), pos); fitVerts(P.iref, P.iw, P.ioff, v0, n, B.ref, scaleOf(B, B.m.ids.length), rp);
  const a = geoNormals(pos, P.iidx, i0, c0, n), b = geoNormals(rp, P.iidx, i0, c0, n), nrm = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) nrm[i] = P.inrm[v0 * 3 + i] / 127 + a[i] - b[i];
  return { pos, nrm, n, v0, it };
}
/** Garments made from the body itself: coat (puffer/parka torso and sleeves), scarf, toque, turban, hijab. sel = usable vertex, top = really inside (the rest is clamped to the hem), hide = skin underneath can go */
function shell(B, id, kind) {
  const P = B.P, n = B.m.body.n, V = B.verts(id), pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), sel = new Uint8Array(n), top = new Uint8Array(n), hide = new Uint8Array(n), b = B.bone, H = B.J(id, b.head, 1), K = H / 1.63, N = B.J(id, b.neck, 1), hem = B.J(id, b.thighL, 1) - (kind === 'parka' ? .13 : .06) * K, W = new Float32Array(26);
  let crown = 0, face = -9, back = 9, half = 0; for (let i = 0; i < n; i++) { const r = P.bsrc[i] * 3, y = V[r + 1]; if (y > crown) crown = y; } for (let i = 0; i < n; i++) { const r = P.bsrc[i] * 3, y = V[r + 1]; if (y > crown - .10 * K && y < crown - .05 * K) { face = Math.max(face, V[r + 2]); back = Math.min(back, V[r + 2]); half = Math.max(half, Math.abs(V[r])); } }
  const hc = [0, crown - .105 * K, (face + back) / 2], hr = [Math.min(half, .082 * K), .105 * K, (face - back) / 2], coat = kind === 'puffer' || kind === 'parka', t = { puffer: .034, parka: .03, scarf: .036, toque: .013, turban: .046, hijab: .014 }[kind] * K, brow = crown - (kind === 'turban' ? .085 : .078) * K;
  for (let i = 0; i < n; i++) {
    const r = P.bsrc[i] * 3; W.fill(0); for (let k = 0; k < 4; k++) W[P.bbi[i * 4 + k]] += P.bbw[i * 4 + k] / 255; let x = V[r], y = V[r + 1], z = V[r + 2]; const o = i * 3, nx = P.bn[(id * n + i) * 3] / 127, ny = P.bn[(id * n + i) * 3 + 1] / 127, nz = P.bn[(id * n + i) * 3 + 2] / 127; let d = t, X = nx, Y = ny, Z = nz;
    const hand = W[b.handL] + W[b.handR] + W[b.fingL] + W[b.fingR], headW = W[b.head] + W[b.lids] + W[b.jaw];
    const ell = () => { const dx = (x - hc[0]) / hr[0], dy = Math.max(y - hc[1], -.03 * K) / hr[1], dz = (z - hc[2]) / hr[2], l = Math.hypot(dx, dy, dz) || 1, R = 1.02; x = hc[0] + dx / l * hr[0] * R; z = hc[2] + dz / l * hr[2] * R; y = y > hc[1] ? hc[1] + dy / l * hr[1] * R : y; X = dx / hr[0]; Y = dy / hr[1]; Z = dz / hr[2]; const q = Math.hypot(X, Y, Z) || 1; X /= q; Y /= q; Z /= q; };
    if (coat) { const c = N + .045 * K; sel[i] = hand < .6 && headW < .85 && y > hem - .14 * K && y < c + .07 * K ? 1 : 0; top[i] = y > hem && y < c ? 1 : 0; hide[i] = sel[i] && y > hem + .03 && y < c - .04 * K && hand < .3 ? 1 : 0; if (y < hem) y = hem; if (y > c) { y = c; d *= .8; } if (hand > .1) d *= .55; const leg = Math.max(0, 1 - (y - hem) / (.16 * K)); d += leg * .012; if (Math.abs(x) < .06 * K && y < hem + .05 * K) d *= .5; }
    else if (kind === 'scarf') { const a = N - .035 * K, c = N + .075 * K; sel[i] = hand < .01 && y > a - .05 * K && y < c + .05 * K && Math.abs(x) < .13 * K && W[b.armL] + W[b.armR] < .2 ? 1 : 0; top[i] = y > a && y < c ? 1 : 0; y = Math.min(c, Math.max(a, y)); d *= .55 + .7 * Math.sin(Math.PI * (y - a) / (c - a)) ** .5; }
    else if (kind === 'hijab') { const fr = y < crown - .062 * K && z > hc[2] + .042 * K && y > crown - .225 * K && Math.abs(x) < .061 * K, a = N - .05 * K; sel[i] = !fr && hand < .01 && y > a - .05 * K && Math.abs(x) < .16 * K && W[b.armL] + W[b.armR] < .25 ? 1 : 0; top[i] = y > a ? 1 : 0; hide[i] = 0; if (y > crown - .15 * K) ell(); y = Math.max(a, y); if (headW < .5) d = .026 * K; }
    else { sel[i] = y > brow - .04 * K && headW > .5 ? 1 : 0; top[i] = y > brow ? 1 : 0; if (y < brow) y = brow; if (sel[i]) ell(); if (kind === 'turban') d = t * (.42 + .25 * Math.sin(Math.PI * Math.min(1, (y - brow) / (.1 * K))) + .75 * Math.max(0, Y)); else if (y < brow + .028 * K) d += .006 * K; }
    pos[o] = x + X * d; pos[o + 1] = y + Y * d * (coat && top[i] === 0 ? 0 : 1); pos[o + 2] = z + Z * d; nrm[o] = X; nrm[o + 1] = Y; nrm[o + 2] = Z;
  }
  return { pos, nrm, sel, top, hide, slot: kind === 'puffer' ? 12 : kind === 'parka' ? 13 : kind === 'turban' ? 15 : 14 };
}
/** solid primitives for props. mat: slot (8 dark plastic, 9 white card, 1-3 dyed), bone, transform M (rest space) */
function prim(geo, M, slot, bone) { const g = geo.applyMatrix4(M), p = g.attributes.position; return { pos: p.array, nrm: g.attributes.normal.array, n: p.count, idx: g.index.array, slot, bone }; }
export function buildLook(B, spec) {
  const { id, items, props = [], shells = [] } = spec, P = B.P, m = B.m, out = [];
  const its = items.map(n => B.item[n]).filter(Boolean), cov = [0, 0]; for (const it of its) if (it.cov >= 0) cov[it.cov >> 5] |= 1 << (it.cov & 31);
  const SH = shells.map(k => shell(B, id, k)), under = new Uint8Array(m.body.n); for (const q of SH) for (let i = 0; i < m.body.n; i++) if (q.hide[i]) under[i] = 1;
  const hid = (v) => under[v] ||  (P.bcov[v * 2] & cov[0]) || (P.bcov[v * 2 + 1] & cov[1]);
  const V = B.verts(id), tu = (id & 7) & 3, tv = (id & 7) >> 2, sk = id >> 3;
  for (const hairPass of [0, 1]) {
    const parts = [];
    if (!hairPass) {
      const n = m.body.n, pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const r = P.bsrc[i] * 3; for (let k = 0; k < 3; k++) { pos[i * 3 + k] = V[r + k]; nrm[i * 3 + k] = P.bn[(id * n + i) * 3 + k] / 127; } if (hid(i)) for (let k = 0; k < 3; k++) pos[i * 3 + k] -= nrm[i * 3 + k] * .008; }
      const lods = [0, 1, 2, 2].map(l => { const [s, c] = m.body.lods[l], o = []; for (let t = s; t < s + c; t += 3) { const a = P.bidx[t], b = P.bidx[t + 1], d = P.bidx[t + 2]; if (!(hid(a) && hid(b) && hid(d))) o.push(a, b, d); } return o; });
      parts.push({ skin: 1, n, pos, nrm, lods, uv: (i) => [(tu + P.buv[i * 2] / 65535) / 4, (tv + P.buv[i * 2 + 1] / 65535) / 2], aux: (i) => [sk, 6, P.bao[i]], bi: P.bbi, bw: P.bbw, bo: 0 });
      const en = m.eye.n, ep = new Float32Array(en * 3); fitVerts(P.eref, P.ew, P.eoff, 0, en, V, scaleOf(B, id), ep); const el = [...P.eidx];
      parts.push({ n: en, pos: ep, nrm: geoNormals(ep, P.eidx, 0, P.eidx.length, en), lods: [el, el, [], []], uv: (i) => [(tu + P.euv[i * 2] / 65535) / 4, (tv + P.euv[i * 2 + 1] / 65535) / 2], aux: () => [sk, 7, 235], bone: B.bone.head });
    }
    for (const it of its) {
      if ((it.kind === 'hair' || it.kind === 'lash') !== !!hairPass) continue;
      const f = fitItem(B, it, id), o = f.v0; let last = null;
      const lods = it.lods.map(([s, c], l) => { if (it.kind === 'lash' && l > 1) return []; const a = c ? Array.from(P.iidx.subarray(s, s + c)) : last || []; last = a; return a; });
      parts.push({ n: f.n, pos: f.pos, nrm: f.nrm, lods, uv: (i) => [P.iuv[(o + i) * 2] / 65535, P.iuv[(o + i) * 2 + 1] / 65535], aux: (i) => [it.layer, it.kind === 'lash' ? 10 : it.kind === 'hair' ? 5 : P.islot[o + i], P.iao[o + i]], bi: P.ibi, bw: P.ibw, bo: o });
    }
    if (!hairPass) for (const p of props) { const a = Array.from(p.idx); parts.push({ n: p.n, pos: p.pos, nrm: p.nrm, lods: [a, a, p.far ? a : [], p.far ? a : []], uv: () => [0, 0], aux: () => [0, p.slot, 255], bone: p.bone }); }
    if (!hairPass) for (const q of SH) parts.push({ skin: 1, n: m.body.n, pos: q.pos, nrm: q.nrm, lods: [0, 1, 2, 2].map(l => { const [s, c] = m.body.lods[l], o = []; for (let t = s; t < s + c; t += 3) { const a = P.bidx[t], b = P.bidx[t + 1], d = P.bidx[t + 2]; if (q.sel[a] && q.sel[b] && q.sel[d] && q.top[a] + q.top[b] + q.top[d] > 0) o.push(a, b, d); } return o; }), uv: () => [0, 0], aux: (i) => [0, q.slot, 235], bi: P.bbi, bw: P.bbw, bo: 0 });
    // weld: keep only vertices some LOD uses
    let nv = 0; const maps = parts.map(p => { const M = new Int32Array(p.n).fill(-1); for (const l of p.lods) for (const i of l) if (M[i] < 0) M[i] = nv++; return M; });
    if (!nv) { out.push(null); continue; }
    const pos = new Float32Array(nv * 3), nrm = new Int8Array(nv * 4), uv = new Uint16Array(nv * 2), aux = new Uint8Array(nv * 4), bi = new Uint8Array(nv * 4), bw = new Uint8Array(nv * 4), lods = [[], [], [], [], []];
    parts.forEach((p, q) => { const M = maps[q]; for (let i = 0; i < p.n; i++) { const o = M[i]; if (o < 0) continue; const x = p.nrm[i * 3], y = p.nrm[i * 3 + 1], z = p.nrm[i * 3 + 2], l = 127 / (Math.hypot(x, y, z) || 1); pos.set([p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]], o * 3); nrm.set([x * l, y * l, z * l, 0], o * 4); const t = p.uv(i); uv[o * 2] = t[0] * 65535; uv[o * 2 + 1] = t[1] * 65535; aux.set(p.aux(i), o * 4);
        if (p.bone !== undefined) { bi[o * 4] = p.bone; bw[o * 4] = 255; } else for (let k = 0; k < 4; k++) { bi[o * 4 + k] = p.bi[(p.bo + i) * 4 + k]; bw[o * 4 + k] = p.bw[(p.bo + i) * 4 + k]; } }
      [p.lods[0], p.lods[p.skin ? 1 : 0], p.lods[1], p.lods[2], p.lods[3]].forEach((l, j) => { const L = lods[j]; for (const i of l) L.push(M[i]); }); });
    const g = new THREE.BufferGeometry(), total = lods.reduce((a, l) => a + l.length, 0), index = new Uint32Array(total), r = []; let o = 0; for (const l of lods) { index.set(l, o); r.push([o, l.length]); o += l.length; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 4, true)); g.setAttribute('pUv', new THREE.BufferAttribute(uv, 2, true)); g.setAttribute('pAux', new THREE.BufferAttribute(aux, 4)); g.setAttribute('pBi', new THREE.BufferAttribute(bi, 4)); g.setAttribute('pBw', new THREE.BufferAttribute(bw, 4, true)); g.setIndex(new THREE.BufferAttribute(index, 1)); g.userData.lods = r; out.push(g);
  }
  return out;
}

// ---- clips
const qmul = (a, b, o) => { const [x, y, z, w] = a, [X, Y, Z, W] = b; o[0] = w * X + x * W + y * Z - z * Y; o[1] = w * Y - x * Z + y * W + z * X; o[2] = w * Z + x * Y - y * X + z * W; o[3] = w * W - x * X - y * Y - z * Z; return o; };
const rot = (q, x, y, z) => { const [a, b, c, w] = q, tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx]; };
/** combos: [[name, base, over?], ...] -> {tex, H, W, clip:{name:{row,n,dur,travel}}} ; travel is metres per hip height per cycle.
    over: {R, L, head, step}. R / L: what that arm does: {pose: a one-frame clip (all of them are right arms; mirrored for the left), swing: how much of the base clip's own arm movement stays, fing: clip whose fingers close round the thing, rx, rz: the
    upper arm turned back / away from the body, radians}. head: clip for neck and head. step: keep every n-th frame. */
const ARM = { R: [13, 14, 15, 16, 17], L: [8, 9, 10, 11, 12] }, MIR = (q) => { q[1] = -q[1]; q[2] = -q[2]; return q; }, nrm4 = (q) => { const l = 1 / (Math.hypot(q[0], q[1], q[2], q[3]) || 1); for (let i = 0; i < 4; i++) q[i] *= l; return q; };
export function bakeClips(B, combos) {
  const P = B.P, m = B.m, N = m.ids.length, W = N * NB * 3, clip = {}; let H = 0; for (const [name, base, ov] of combos) { const c = B.clip[base], n = c.n / (ov?.step || 1); clip[name] = { row: H, n, dur: c.dur, travel: c.travel }; H += n + 1; } const own = H; H += 1;     // one row for the player's own body (avatar.js)
  const D = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat, wq = Array.from({ length: NB }, () => [0, 0, 0, 1]), wp = Array.from({ length: NB }, () => [0, 0, 0]), lq = [0, 0, 0, 1];
  const quats = new Float32Array(NB * 4), cq = (row, b) => { const o = (row * NB + b) * 4; return nrm4([P.cq[o], P.cq[o + 1], P.cq[o + 2], P.cq[o + 3]]); };
  const fixed = (over) => { const F = []; for (const sd of ['R', 'L']) { const o = over?.[sd]; if (!o) continue; for (let k = 0; k < 5; k++) { let q = cq(B.clip[k === 4 && o.fing ? o.fing : o.pose].row, ARM.R[k]); if (k === 1 && (o.rx || o.rz)) q = qmul([0, 0, Math.sin(-(o.rz || 0) / 2), Math.cos((o.rz || 0) / 2)], qmul([Math.sin((o.rx || 0) / 2), 0, 0, Math.cos((o.rx || 0) / 2)], q, [0, 0, 0, 1]), [0, 0, 0, 1]); if (sd === 'L') MIR(q); F.push([ARM[sd][k], q, k === 4 ? 0 : o.swing || 0]); } }
    if (over?.head) for (const b of [4, 5]) { const q = cq(B.clip[over.head].row, b); if (!over.R) MIR(q); F.push([b, q, 0]); } return F; };
  for (const [name, base, over] of combos) {
    const c = B.clip[base], C = clip[name], F = fixed(over), step = over?.step || 1;
    for (let f = 0; f <= C.n; f++) {
      const r = c.row + f * step % c.n, y = C.row + f; for (let b = 0; b < NB; b++) { const q = cq(r, b); for (let k = 0; k < 4; k++) quats[b * 4 + k] = q[k]; }
      for (const [b, q, w] of F) { const o = b * 4, d = q[0] * quats[o] + q[1] * quats[o + 1] + q[2] * quats[o + 2] + q[3] * quats[o + 3] < 0 ? -1 : 1, v = nrm4([0, 1, 2, 3].map(k => q[k] * (1 - w) + quats[o + k] * w * d)); for (let k = 0; k < 4; k++) quats[o + k] = v[k]; }
      const rx = P.croot[r * (P.croot.length / m.rows)] / 20000, st = P.croot.length / m.rows, ry = P.croot[r * st + 1] / 20000, rz = P.croot[r * st + 2] / 20000;
      for (let b = 0; b < NB; b++) { const p = m.parent[b]; lq[0] = quats[b * 4]; lq[1] = quats[b * 4 + 1]; lq[2] = quats[b * 4 + 2]; lq[3] = quats[b * 4 + 3]; if (p < 0) { wq[b][0] = lq[0]; wq[b][1] = lq[1]; wq[b][2] = lq[2]; wq[b][3] = lq[3]; } else qmul(wq[p], lq, wq[b]); }
      for (let id = 0; id < N; id++) {
        const hip = B.J(id, 0, 1);
        for (let b = 0; b < NB; b++) {
          const p = m.parent[b], q = wq[b], jx = B.J(id, b, 0), jy = B.J(id, b, 1), jz = B.J(id, b, 2), w = wp[b];
          if (p < 0) { w[0] = jx + rx * hip; w[1] = jy + ry * hip; w[2] = jz + rz * hip; } else { const v = rot(wq[p], jx - B.J(id, p, 0), jy - B.J(id, p, 1), jz - B.J(id, p, 2)); w[0] = wp[p][0] + v[0]; w[1] = wp[p][1] + v[1]; w[2] = wp[p][2] + v[2]; }
          const [a, d, e, g] = q, o = (y * W + (id * NB + b) * 3) * 4, R = [1 - 2 * (d * d + e * e), 2 * (a * d - e * g), 2 * (a * e + d * g), 2 * (a * d + e * g), 1 - 2 * (a * a + e * e), 2 * (d * e - a * g), 2 * (a * e - d * g), 2 * (d * e + a * g), 1 - 2 * (a * a + d * d)];
          for (let k = 0; k < 3; k++) { D[o + k * 4] = half(R[k * 3]); D[o + k * 4 + 1] = half(R[k * 3 + 1]); D[o + k * 4 + 2] = half(R[k * 3 + 2]); D[o + k * 4 + 3] = half(w[k] - R[k * 3] * jx - R[k * 3 + 1] * jy - R[k * 3 + 2] * jz); }
        }
      }
      if (f === 0) C.q0 = wq.map(q => q.slice());
    }
  }
  return { data: D, W, H, clip, own };
}
/** depth of the back at the chest: where a backpack sits */
export function backOf(B, id) { const V = B.verts(id), y = B.J(id, B.bone.chest, 1); let back = 0; for (let i = 0; i < V.length; i += 3) if (Math.abs(V[i]) < .12 && Math.abs(V[i + 1] - y) < .06) back = Math.min(back, V[i + 2]); return back; }
/** the player's backpack, welded into the look (other people's things: items.js) */
export function makePack(B, id, tint = 3) {
  const g = new THREE.SphereGeometry(1, 14, 10), p = g.attributes.position; for (let i = 0; i < p.count; i++) for (let k = 0; k < 3; k++) { const v = p.getComponent(i, k); p.setComponent(i, k, Math.sign(v) * Math.pow(Math.abs(v), .55)); } g.computeVertexNormals();
  const y = B.J(id, B.bone.chest, 1), h = B.J(id, B.bone.head, 1) / 1.55, M = new THREE.Matrix4().compose(new THREE.Vector3(0, y - .06 * h, backOf(B, id) - .085 * h), new THREE.Quaternion(), new THREE.Vector3(.15 * h, .22 * h, .085 * h)), u = prim(g, M, tint, B.bone.chest); u.far = true; return [u];
}
