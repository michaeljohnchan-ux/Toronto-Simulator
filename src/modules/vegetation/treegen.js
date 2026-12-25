// Botanical tree generator (pure JS: runs in the worker and in node). Broadleaf crowns grow by space colonisation inside a species envelope whose attractors
// are clumped, so foliage forms real masses with gaps; branch radii follow the pipe model; leaf clusters sit on the live tips. Shading normals are the gradient of
// the leaf-density field (soft, lobed light) and AO is ray-marched through it. generate(model) -> {near, mid, R, cy} with quantised attributes.
export const Q = 32;                                   // int16 position range, metres
const rng = (a) => () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const V = { add: (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] };
const SHAPE = {        // crown radius factor against height fraction in the crown
  round: t => Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - .92) / 1.08, 2.3))), oval: t => Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, t * .97 + .03), .82)), .62), wide: t => Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 1.75 - .7) / 1.05, 2.2))),
  vase: t => t < .62 ? .38 + 1.0 * t : Math.sqrt(Math.max(0, 1 - Math.pow((t - .62) / .38, 2.2))), flat: t => t < .5 ? .3 + 1.35 * t : Math.sqrt(Math.max(0, 1 - Math.pow((t - .5) / .5, 3))) * .98, pyramid: t => Math.pow(1 - t, .62) * Math.min(1, .45 + t * 4), column: t => Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, t * .94 + .06), .7)), .5) };
function noise3(seed) { const h = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(seed, 2147483629); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }, s = t => t * t * (3 - 2 * t);
  return (x, y, z) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = s(x - i), v = s(y - j), w = s(z - k), L = (a, b, t) => a + (b - a) * t; return L(L(L(h(i, j, k), h(i + 1, j, k), u), L(h(i, j + 1, k), h(i + 1, j + 1, k), u), v), L(L(h(i, j, k + 1), h(i + 1, j, k + 1), u), L(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v), w); }; }

function skeleton(m, r) {
  const P = [], par = [], n3 = noise3(m.seed), f = SHAPE[m.shape], Hc = m.H - m.base, stems = m.stems || 1, A = [], scale = Math.max(.45, m.R / 5), step = .30 * scale;
  let tries = 0; const want = Math.round(1500 * Math.min(1.35, .6 + m.R / 8)), fr = 1.15 / (scale * 1.25);
  while (A.length < want * 3 && tries++ < 90000) { const t = r(), y = m.base + t * Hc, a = r() * 6.2832, R = m.R * f(t) * (.86 + .28 * n3(Math.cos(a) * 1.6 + 5, t * 3, Math.sin(a) * 1.6 + 5)), q = Math.pow(r(), .42), x = Math.cos(a) * R * q, z = Math.sin(a) * R * q;
    const k = n3(x * fr + 40, y * fr * (m.layer ? 2.1 : 1.25), z * fr + 40); if (k < .30 + .24 * m.clump + (r() - .5) * .1) continue; A.push(x, y, z); }
  const na = A.length / 3, near = new Int32Array(na).fill(-1), nd = new Float32Array(na).fill(1e9), live = new Uint8Array(na).fill(1);
  const add = (p, q) => { P.push(p); par.push(q); const i = P.length - 1; for (let a = 0; a < na; a++) if (live[a]) { const d = (A[a * 3] - p[0]) ** 2 + (A[a * 3 + 1] - p[1]) ** 2 + (A[a * 3 + 2] - p[2]) ** 2; if (d < nd[a]) { nd[a] = d; near[a] = i; } } return i; };
  const root = add([0, -.25, 0], -1);
  for (let s = 0; s < stems; s++) { const a = s / stems * 6.28 + r(), lean = stems > 1 ? (m.H < 4 ? .5 : .13) : .03; let d = V.norm([Math.cos(a) * lean, 1, Math.sin(a) * lean]), p = stems > 1 ? [Math.cos(a) * .12, -.1, Math.sin(a) * .12] : [0, 0, 0], q = root; const top = m.split || m.base + Hc * (m.shape === 'pyramid' || m.shape === 'column' ? .6 : .22);
    while (p[1] < top) { q = add(p, q); d = V.norm([d[0] + (r() - .5) * .09, d[1] + .1, d[2] + (r() - .5) * .09]); p = V.add(p, d, step); } add(p, q); }
  const inf = (3.4 * scale) ** 2, kill = (.62 * scale) ** 2, up = m.up ?? (m.droop ? .02 : .12);
  for (let it = 0; it < 150; it++) { const acc = new Map(); let any = 0; const reach = it < 25 ? 1e9 : inf;
    for (let a = 0; a < na; a++) if (live[a]) { if (nd[a] < kill) { live[a] = 0; continue; } if (nd[a] > reach) continue; const i = near[a], p = P[i], l = Math.sqrt(nd[a]) || 1; let e = acc.get(i); if (!e) acc.set(i, e = [0, 0, 0, 0]); e[0] += (A[a * 3] - p[0]) / l; e[1] += (A[a * 3 + 1] - p[1]) / l; e[2] += (A[a * 3 + 2] - p[2]) / l; e[3]++; any = 1; }
    if (!any || P.length > 5200) break; let grown = 0;
    for (const [i, e] of acc) { const g = par[i] >= 0 ? V.norm(V.sub(P[i], P[par[i]])) : [0, 1, 0], d = V.norm([e[0] / e[3] + g[0] * .45 + (r() - .5) * .3, e[1] / e[3] + g[1] * .45 + up + (r() - .5) * .3, e[2] / e[3] + g[2] * .45 + (r() - .5) * .3]), p = V.add(P[i], d, step);
      e[4] = (P[i].kids = (P[i].kids || 0) + 1); if (e[4] > 4) { for (let a = 0; a < na; a++) if (near[a] === i && live[a] && nd[a] < (step * 3) ** 2) live[a] = 0; continue; } add(p, i); grown++; }
    if (!grown) break; }
  return { P, par };
}
function finish(m, S) {       // smoothing, pipe-model radii, flexibility
  const { P, par } = S, n = P.length, kids = Array.from({ length: n }, () => []); for (let i = 1; i < n; i++) kids[par[i]].push(i);
  const e = 2.35, r0 = .0055, acc = new Float64Array(n), cnt = new Int32Array(n); for (let i = n - 1; i >= 0; i--) { if (!kids[i].length) { acc[i] = r0 ** e; cnt[i] = 1; } if (par[i] >= 0) { acc[par[i]] += acc[i]; cnt[par[i]] += cnt[i]; } }
  const main = kids.map(k => k.reduce((a, b) => a < 0 || acc[b] > acc[a] ? b : a, -1));
  for (let it = 0; it < 3; it++) for (let i = 1; i < n; i++) if (main[i] >= 0 && P[i][1] > .6) { const a = P[par[i]], b = P[main[i]], p = P[i]; P[i] = [p[0] * .5 + (a[0] + b[0]) * .25, p[1] * .5 + (a[1] + b[1]) * .25, p[2] * .5 + (a[2] + b[2]) * .25]; }
  const rt = Math.pow(acc[0], 1 / e), k = Math.log(m.trunk / r0) / Math.log(Math.max(1.5, rt / r0)), rad = new Float32Array(n); for (let i = 0; i < n; i++) rad[i] = r0 * Math.pow(Math.pow(acc[i], 1 / e) / r0, k);
  const flex = new Float32Array(n); for (let i = 1; i < n; i++) flex[i] = Math.min(1, flex[par[i]] + .02 * V.len(V.sub(P[i], P[par[i]])) / Math.pow(rad[i] / .02 + .25, .8) * .5);
  return { P, par, kids, main, rad, flex, cnt };
}
class Out {
  constructor() { this.p = []; this.c = []; this.n = []; this.u = []; this.m = []; this.i = []; }
  v(p, c, n, ao, u, v, cell, rnd, flex, ph) { const k = Q; this.p.push(p[0] / k, p[1] / k, p[2] / k, 0); this.c.push(c[0] / k, c[1] / k, c[2] / k, ph); this.n.push(n[0], n[1], n[2], 0); this.u.push(u, v); this.m.push(cell, rnd * 255, Math.min(1, flex) * 255, Math.max(0, Math.min(1, ao)) * 255); return this.p.length / 4 - 1; }
  pack() { const s16 = a => Int16Array.from(a, x => Math.max(-32767, Math.min(32767, Math.round(x * 32767)))), nv = this.p.length / 4;
    return { position: s16(this.p), aCen: s16(this.c), normal: Int8Array.from(this.n, x => Math.max(-127, Math.min(127, Math.round(x * 127)))), uv: Uint16Array.from(this.u, x => Math.round(Math.max(0, Math.min(1, x)) * 65535)), aMisc: Uint8Array.from(this.m), index: nv > 65535 ? Uint32Array.from(this.i) : Uint16Array.from(this.i), nv, tris: this.i.length / 3 }; }
}
function branches(o, m, T, budget, r, minR) {
  const { P, par, main, rad, flex } = T, heads = []; for (let i = 0; i < P.length; i++) if (i === 0 || main[par[i]] !== i) heads.push(i); heads.sort((a, b) => rad[b] - rad[a]); let tris = 0;
  for (const h of heads) { if (tris > budget || rad[h] < minR) break; let ch = h === 0 ? [] : [par[h]]; for (let i = h; i >= 0; i = main[i]) { ch.push(i); if (rad[i] < minR * .8) break; } if (ch.length < 2) continue;
    // decimate: keep points where direction or radius changes enough
    const keep = [ch[0]]; for (let j = 1; j < ch.length - 1; j++) { const a = P[keep[keep.length - 1]], b = P[ch[j]], c = P[ch[j + 1]], u = V.norm(V.sub(b, a)), w = V.norm(V.sub(c, b)), L = V.len(V.sub(b, a)); if (V.dot(u, w) < 1 - .0009 / Math.min(.2, rad[ch[j]] + .02) * 1.4 || L > 1.6 || (P[ch[j]][1] < 1.3 && L > .35)) keep.push(ch[j]); } keep.push(ch[ch.length - 1]);
    const r0 = rad[h], sd = r0 > .14 ? 10 : r0 > .06 ? 7 : r0 > .028 ? 5 : r0 > .015 ? 4 : 3; let fr = null, L = r() * 3, prev = null; const rep = Math.max(1, Math.round(r0 * 6.283 / .55)) ;
    keep.forEach((id, j) => { const p = P[id], q = P[keep[Math.min(j + 1, keep.length - 1)]], pp = P[keep[Math.max(0, j - 1)]], t = V.norm(V.sub(q, pp)); if (!fr) { const a = Math.abs(t[1]) > .9 ? [1, 0, 0] : [0, 1, 0]; fr = V.norm(V.cross(t, a)); } else fr = V.norm(V.add(fr, t, -V.dot(fr, t))); const b = V.cross(t, fr); if (j) L += V.len(V.sub(p, pp));
      let R = j === 0 && h !== 0 ? Math.min(rad[h] * 1.25, rad[id]) : rad[id]; if (h === 0 || rad[h] > m.trunk * .6) R *= 1 + .55 * Math.exp(-Math.max(0, p[1] + .1) / .32); const ring = [];
      for (let s = 0; s <= sd; s++) { const a = s / sd * 6.28318, c = Math.cos(a), d = Math.sin(a), n = [fr[0] * c + b[0] * d, fr[1] * c + b[1] * d, fr[2] * c + b[2] * d], fl = p[1] < .5 && rad[h] > .1 ? 1 + .13 * Math.sin(a * 5 + m.seed) * Math.exp(-Math.max(0, p[1]) / .3) : 1; const w = V.add(p, n, R * fl); ring.push(o.v(w, w, n, 1, s / sd * rep / 16, L / 32, 200 + m.bark, .5, flex[id], (h * .137) % 1)); }
      if (prev) for (let s = 0; s < sd; s++) { o.i.push(prev[s], ring[s], prev[s + 1], prev[s + 1], ring[s], ring[s + 1]); tris += 2; } prev = ring; }); }
  return tris;
}
/** cards: {p base, a axis, s side, w, l, node flex, ph, rnd} */
function cardsBroad(m, T, r) {
  const { P, par, cnt, flex } = T, C = [], cand = [], ctr = [0, m.base + (m.H - m.base) * .42, 0]; for (let i = 1; i < P.length; i++) if (cnt[i] <= 5 && P[i][1] > m.base * (m.H < 4 ? .4 : 1.02)) cand.push(i);
  for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; } cand.sort((a, b) => (cnt[a] > 2) - (cnt[b] > 2));
  for (let k = 0; k < m.near; k++) { const i = cand[k % cand.length], p = P[i], d = V.norm(V.sub(p, P[par[i]])), o = V.norm([p[0], (p[1] - ctr[1]) * .8, p[2]]), j = () => (r() - .5);
    const a = V.norm([d[0] * .55 + o[0] * .5 + j() * 1.15, d[1] * .55 + o[1] * .35 + (m.droop ? -m.droop : P[i][1] < m.base + 1.2 ? .55 : .14) + j() * 1.0, d[2] * .55 + o[2] * .5 + j() * 1.15]); const nn = V.norm([o[0] * .55 + j() * 1.5, .75 + o[1] * .3 + j() * 1.2, o[2] * .55 + j() * 1.5]), s = V.norm(V.cross(a, nn)), sz = m.card * (.72 + .5 * r());
    C.push({ p: V.add(p, a, -sz * .12), a, s, w: sz, l: sz, f: flex[i], ph: r(), rnd: r(), seg: 1 }); } return C;
}
function cardsWillow(m, T, r) {
  const { P, cnt, flex } = T, C = [], cand = []; for (let i = 1; i < P.length; i++) if (cnt[i] <= 6 && Math.hypot(P[i][0], P[i][2]) > m.R * .22 && P[i][1] > m.base + 1) cand.push(i);
  for (let k = 0; k < m.near; k++) { const i = cand[Math.floor(r() * cand.length)], p = P[i], o = V.norm([p[0], 0, p[2]]), rr = Math.hypot(p[0], p[2]) / m.R; const top = k % 4 === 0; const L = top ? 1.3 : Math.min(p[1] - .9, (1.6 + 2.2 * r()) * (.55 + .6 * rr)); if (L < .8) continue; const a = top ? V.norm([o[0] * .8 + r() - .5, .55, o[2] * .8 + r() - .5]) : V.norm([o[0] * .22 + (r() - .5) * .25, -1, o[2] * .22 + (r() - .5) * .25]), t = (r() - .5) * 2.4, s = V.norm([-o[2] * Math.cos(t) + o[0] * Math.sin(t), 0, o[0] * Math.cos(t) + o[2] * Math.sin(t)]);
    C.push({ p, a, s, w: top ? 1.1 : .75 + .4 * r(), l: L, f: flex[i], ph: r(), rnd: r(), seg: top ? 1 : 2, hang: top ? 0 : 1, o }); } return C;
}
function conifer(m, r) {        // explicit whorled architecture
  const P = [[0, -.2, 0]], par = [-1], C = [], n = Math.ceil(m.H / .5), tr = [0], rad = [m.trunk * 1.05], flex = [0], cnt = [99]; for (let i = 1; i <= n; i++) { P.push([Math.sin(i * .7 + m.seed) * .015 * i * .3, i / n * m.H, Math.cos(i * .9 + m.seed) * .015 * i * .3]); par.push(tr[i - 1]); tr.push(P.length - 1); rad.push(Math.max(.008, m.trunk * Math.pow(1 - i / n, .85))); flex.push(.25 * Math.pow(i / n, 2)); cnt.push(99); }
  const B = []; for (let y = m.base; y < m.H - .25; y += m.whorl * (.75 + .5 * r())) { const t = (y - m.base) / (m.H - m.base), Lw = m.R * Math.pow(1 - t, m.power) * (m.tuft ? Math.min(1, .55 + t * 2.4) : Math.min(1, .8 + t * 1.5)); const k = Math.max(3, Math.round(m.per * (.7 + .3 * (1 - t)))), a0 = r() * 6.28; for (let i = 0; i < k; i++) { if (m.tuft && r() < .22) continue; B.push([y + (r() - .5) * m.whorl * .7, a0 + i / k * 6.283 + (r() - .5) * .5, Math.max(.22, Lw * (m.tuft ? .6 + .55 * r() : .8 + .3 * r())), t]); } }
  const cards = []; for (const [y, a, L, t] of B) { const s = Math.min(n, Math.max(1, Math.round(y / m.H * n))), pn = P[s], pit = m.pitch + .75 * t * t + (r() - .5) * .16; let q = s, p = [pn[0], y, pn[2]]; const k = Math.max(2, Math.ceil(L / .55)), ph = r(); for (let j = 1; j <= k; j++) { const u = j / k, d = V.norm([Math.cos(a), Math.sin(pit) - m.sag * u + m.sag * 1.5 * u * u * u, Math.sin(a)]); p = V.add(p, d, L / k); P.push(p); par.push(q); q = P.length - 1; rad.push(Math.max(.005, .011 * L * (1 - u * .8))); flex.push(.12 + .5 * u * L / m.R); cnt.push(1);
      const side = V.norm(V.cross(d, [0, 1, 0])); if (m.tuft) { if (u > .3) for (let c = 0; c < 3; c++) cards.push({ p: V.add(p, d, -.25), a: V.norm([d[0] + (r() - .5) * 1.5, d[1] + .45 + (r() - .5) * .7, d[2] + (r() - .5) * 1.5]), u, d, ph, q }); }
      else { cards.push({ p: V.add(p, d, -.45), a: V.norm(V.add(d, [0, -.12, 0])), u, d, ph, q, main: 1 }); for (const sg of [-1, 1]) if (u < .97) cards.push({ p, a: V.norm([d[0] * .75 + side[0] * sg * .8, d[1] - .22 + (r() - .5) * .2, d[2] * .75 + side[2] * sg * .8]), u, d, ph, q }); } } }
  while (cards.length > m.near) cards.splice(Math.floor(r() * cards.length), 1);
  const grow = Math.min(1.25, Math.sqrt(m.near / cards.length)), extra = Math.max(0, m.near - cards.length); for (let i = 0; i < extra; i++) { const c = cards[Math.floor(r() * cards.length)]; cards.push({ ...c, p: V.add(c.p, [r() - .5, (r() - .5) * .5, r() - .5], .55), a: V.norm(V.add(c.a, [r() - .5, r() - .6, r() - .5], .7)) }); }
  for (const c of cards) { const t = Math.min(1, c.p[1] / m.H), sz = m.card * (.75 + .45 * r()) * (1 - .42 * t) * (1 + .12 * (grow - 1)), nn = m.tuft ? V.norm([r() - .5, .6 + r() * .4, r() - .5]) : V.norm([(r() - .5) * 1.1, 1, (r() - .5) * 1.1]); C.push({ p: c.p, a: c.a, s: V.norm(V.cross(c.a, nn)), w: sz * (m.tuft ? 1 : .92), l: sz, f: flex[c.q], ph: c.ph, rnd: r(), seg: 1 }); }
  const kids = P.map(() => []); for (let i = 1; i < P.length; i++) kids[par[i]].push(i); const main = kids.map((k, i) => k.length ? (i <= n && i < n ? k.find(x => x === i + 1) ?? k[0] : k[0]) : -1); return { T: { P, par, kids, main, rad, flex, cnt }, C };
}
function shell(m, r) {        // cedar / columnar evergreen: dense upright sprays on a flame-shaped surface
  const n = 14, P = [], par = [], rad = [], flex = [], cnt = []; for (let i = 0; i <= n; i++) { P.push([0, -.1 + i / n * m.H * .95, 0]); par.push(i - 1); rad.push(m.trunk * (1 - i / n * .9)); flex.push(.3 * (i / n) ** 2); cnt.push(9); } const kids = P.map((_, i) => i < n ? [i + 1] : []), main = kids.map(k => k[0] ?? -1), C = [], n3 = noise3(m.seed);
  for (let k = 0; k < m.near; k++) { const t = 1 - Math.sqrt(1 - r() * .985), a = r() * 6.283, R = m.R * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, t * .9 + .1), .55)), .75) * (.82 + .36 * n3(Math.cos(a) * 2 + 9, t * 7, Math.sin(a) * 2 + 9)) * (k % 5 ? .80 + .2 * r() : .55), c = Math.cos(a), s = Math.sin(a), sz = m.card * (.7 + .5 * r()) * (1 - .35 * t), ax = V.norm([c * .55 + (r() - .5) * .5, 1, s * .55 + (r() - .5) * .5]), tw = (r() - .5) * 1.8; C.push({ p: [c * R * .82, t * m.H * .97 - sz * .35, s * R * .82], a: ax, s: V.norm([-s * Math.cos(tw) + c * Math.sin(tw), 0, c * Math.cos(tw) + s * Math.sin(tw)]), w: sz, l: sz, f: .1 + .3 * t, ph: r(), rnd: r(), seg: 1 }); }
  return { T: { P, par, kids, main, rad, flex, cnt }, C };
}
function field(C, m) {        // leaf density grid -> normal + AO
  const h = Math.max(.28, m.R / 11), nx = Math.ceil(m.R * 2.9 / h) + 6, ny = Math.ceil((m.H + 3) / h) + 6, ox = -nx * h / 2, oy = -1.5; let g = new Float32Array(nx * nx * ny); const id = (x, y, z) => x + nx * (z + nx * y);
  for (const c of C) for (const f of [.3, .75]) { const p = V.add(c.p, c.a, c.l * f), i = Math.floor((p[0] - ox) / h), j = Math.floor((p[1] - oy) / h), k = Math.floor((p[2] - ox) / h); if (i > 0 && j > 0 && k > 0 && i < nx - 1 && j < ny - 1 && k < nx - 1) g[id(i, j, k)] += c.w * c.l * .5; }
  for (let pass = 0; pass < 2; pass++) for (const st of [1, nx, nx * nx]) { const o = new Float32Array(g.length); for (let i = st; i < g.length - st; i++) o[i] = g[i] * .5 + (g[i - st] + g[i + st]) * .25; g = o; }
  const s = (x, y, z) => { x = (x - ox) / h - .5; y = (y - oy) / h - .5; z = (z - ox) / h - .5; const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nx - 1) return 0; const u = x - i, v = y - j, w = z - k, a = id(i, j, k), Y = nx * nx; return ((g[a] * (1 - u) + g[a + 1] * u) * (1 - w) + (g[a + nx] * (1 - u) + g[a + nx + 1] * u) * w) * (1 - v) + ((g[a + Y] * (1 - u) + g[a + Y + 1] * u) * (1 - w) + (g[a + Y + nx] * (1 - u) + g[a + Y + nx + 1] * u) * w) * v; };
  let mx = 0, sum = 0, c = 0; for (const v of g) if (v > 1e-3) { sum += v; c++; mx = Math.max(mx, v); } const avg = sum / Math.max(1, c), e = h * 1.6, D = [[0, 1, 0], [.7, .7, 0], [-.7, .7, 0], [0, .7, .7], [0, .7, -.7], [.95, .2, .2], [-.95, .2, -.2], [.2, .2, -.95], [-.2, .2, .95]];
  return { normal: (p) => V.norm([s(p[0] - e, p[1], p[2]) - s(p[0] + e, p[1], p[2]), s(p[0], p[1] - e, p[2]) - s(p[0], p[1] + e, p[2]) + avg * .12, s(p[0], p[1], p[2] - e) - s(p[0], p[1], p[2] + e)]),
    ao: (p) => { let t = 0; for (const d of D) { let a = 0; for (let k = 1; k < 8; k++) a += s(p[0] + d[0] * k * h * 1.15, p[1] + d[1] * k * h * 1.15, p[2] + d[2] * k * h * 1.15); t += Math.exp(-a / avg * .24); } return Math.min(1, .12 + .98 * t / D.length); } };
}
function emitCards(o, C, m, F, grow) {
  const ctr = [0, m.base + (m.H - m.base) * .45, 0];
  for (const c of C) { const w = c.w * grow, l = c.l * (c.hang ? 1 : grow), rows = [], mid = V.add(c.p, c.a, l * .5);
    const ao = F.ao(mid); for (let k = 0; k <= c.seg; k++) { const v = k / c.seg; let p = V.add(c.p, c.a, l * v); if (c.hang) p = V.add(p, c.o, Math.sin(v * Math.PI) * .16 * l); const row = []; for (const sg of [-.5, .5]) { const q = V.add(p, c.s, sg * w), g = F.normal(q), s = V.norm([q[0] / m.R, (q[1] - ctr[1]) / (m.H * .5), q[2] / m.R]), n = V.norm([g[0] * .62 + s[0] * .42, g[1] * .62 + s[1] * .42 + .1, g[2] * .62 + s[2] * .42]); row.push(o.v(q, c.p, n, ao, sg + .5, c.hang ? v : v, m.cell, c.rnd, Math.min(1, c.f + .10 * v), c.ph)); } rows.push(row); }
    for (let k = 0; k < c.seg; k++) { const [a, b] = rows[k], [d, e] = rows[k + 1]; o.i.push(a, b, d, b, e, d); } }
}
export function generate(m) {
  const r = rng(m.seed * 7919); let T, C; if (m.kind === 'conifer') ({ T, C } = conifer(m, r)); else if (m.kind === 'shell') ({ T, C } = shell(m, r)); else { T = finish(m, skeleton(m, r)); C = m.kind === 'willow' ? cardsWillow(m, T, r) : cardsBroad(m, T, r); }
  const F = field(C, m), near = new Out(), mid = new Out(), q = C.length / Math.min(C.length, m.mid), sub = []; for (let i = 0; i < m.mid && i * q < C.length; i++) sub.push(C[Math.floor(i * q)]);
  branches(near, m, T, m.kind === 'conifer' ? 2300 : 2700, r, .0065); branches(mid, m, T, m.kind === 'conifer' ? 260 : 420, r, m.trunk * .07); const g = Math.min(1.75, Math.sqrt(q) * .92);
  emitCards(near, C, m, F, 1); emitCards(mid, sub, m, F, g);
  let R = 0, y0 = 0, y1 = 0; for (const o of [near, mid]) for (let i = 0; i < o.p.length; i += 4) { y1 = Math.max(y1, o.p[i + 1] * Q); R = Math.max(R, Math.hypot(o.p[i], o.p[i + 2]) * Q); } const cy = y1 / 2; let rb = 0; for (let i = 0; i < near.p.length; i += 4) rb = Math.max(rb, Math.hypot(near.p[i] * Q, near.p[i + 1] * Q - cy, near.p[i + 2] * Q));
  return { near: near.pack(), mid: mid.pack(), cy, rb: Math.min(rb * 1.01, 31), top: y1, wide: R, nodes: T.P.length, cards: C.length };
}
