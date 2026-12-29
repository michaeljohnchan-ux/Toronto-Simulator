// City index: street names, intersections, neighbourhoods, stations, parks, public art, map labels, plus "where am I" queries.
import { decode, K } from './mapraster.js';
import { pointInPoly, inRange } from '../../core/util.js';
import { inside } from '../../core/edge.js';
const SHORT = { street: 'st', avenue: 'ave', av: 'ave', road: 'rd', boulevard: 'blvd', drive: 'dr', crescent: 'cres', court: 'ct', place: 'pl', parkway: 'pkwy', square: 'sq', terrace: 'terr', gardens: 'gdns', circle: 'circ', expressway: 'expy', heights: 'hts', west: 'w', east: 'e', north: 'n', south: 's', saint: 'st', mount: 'mt', and: '&', at: '&' };
/** search form of a name: lower case, no accents or punctuation, sign abbreviations */
export const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f.'’]/g, '').replace(/[\/+]/g, ' & ').replace(/[^a-z0-9& ]+/g, ' ').trim().split(/\s+/).map(w => SHORT[w] || w).join(' ');
const TYPE = / (St|Ave|Rd|Blvd|Dr|Cres|Ct|Pl|Pkwy|Lane|Sq|Terr|Trail|Gdns|Circ|Expy|Hts|Way|Gate)( [NESW])?$/;
/** the way people say a cross street: "Spadina", "University" but "Avenue Rd", "Queens Quay W" */
export const spoken = (n) => { const s = n.replace(TYPE, ''); return s === 'Avenue' || /^(The |Highway|\d)/.test(n) || s.length < 3 ? n : s; };

export class CityData {
  constructor(ctx) { this.ctx = ctx; this.tiles = new Map(); this.ready = this.load().catch(e => { console.warn('ui index', e); }); }
  async load() {
    const p = await this.ctx.loadPack('data/ui/index.bin'); if (!p) return; const m = p.meta; this.names = m.names; this.p = p; this.parks = m.parks; this.stations = m.stations; this.art = m.art || [];
    const N = m.names.length, cnt = new Uint32Array(N + 1); for (const a of [p.ix_a, p.ix_b]) for (let i = 0; i < a.length; i++) cnt[a[i] + 1]++; for (let i = 0; i < N; i++) cnt[i + 1] += cnt[i];
    const at = cnt.slice(), list = new Uint32Array(cnt[N]); for (let i = 0; i < p.ix_a.length; i++) { list[at[p.ix_a[i]]++] = i; list[at[p.ix_b[i]]++] = i; } this.ixStart = cnt; this.ixList = list; this.byName = new Map(m.names.map((n, i) => [n, i]));
    let v = 0, r = 0; this.hoods = m.hoods.map((name, i) => { const rings = []; let bb = [1e9, 1e9, -1e9, -1e9]; for (let k = 0; k < p.hood_rings[i]; k++, r++) { const a = []; for (let j = 0; j < p.hood_n[r]; j++, v += 2) { const x = p.hood_xz[v], z = p.hood_xz[v + 1]; a.push([x, z]); bb = [Math.min(bb[0], x), Math.min(bb[1], z), Math.max(bb[2], x), Math.max(bb[3], z)]; } rings.push(a); } return { name, rings, bb, x: p.hood_c[i * 2], z: p.hood_c[i * 2 + 1] }; });
    this.ok = true;
  }
  labels() { return this._labels ||= this.ctx.loadPack('data/ui/labels.bin').catch(() => null); }
  hoodAt(x, z) { if (!this.ok) return ''; for (const h of this.hoods) { const b = h.bb; if (x < b[0] || z < b[1] || x > b[2] || z > b[3]) continue; for (const r of h.rings) if (pointInPoly(x, z, r)) return h.name; } return z > 1200 || x > 14000 ? 'Lake Ontario' : ''; }
  tile(tx, tz) {
    const k = tx + '_' + tz; if (![0, 1, 2, 3].some(i => inRange(tx * 2 + (i & 1), tz * 2 + (i >> 1)))) return null; const e = this.tiles.get(k); if (e !== undefined) return e;
    this.tiles.set(k, null); this.ctx.loadBin(`data/ui/map/2/${k}.bin`).then(b => { this.tiles.set(k, b ? decode(b) : null); if (this.tiles.size > 12) for (const q of this.tiles.keys()) { if (this.tiles.size <= 8) break; if (q !== k) this.tiles.delete(q); } }).catch(() => { }); return null;
  }
  /** nearest named street from the map tiles: {name, idx, dist, k, ax, az (unit direction)} */
  street(x, z, max = 90, keep = -1) {
    if (!this.ok) return null; const t = this.tile(Math.floor(x / 2048), Math.floor(z / 2048)); if (!t?.l) return null;
    const L = t.l, p = L.p; let at = 0, best = null, bd = max;
    for (let i = 0; i < L.k.length; at += L.n[i], i++) { const k = L.k[i], nm = L.m[i]; if (!nm || k > K.PED || k === K.RAMP) continue;
      const bonus = nm - 1 === keep ? 6 : 0, half = k === K.MOTORWAY ? 12 : k <= K.SECONDARY ? 8 : k <= K.TERTIARY ? 5 : 3;
      for (let j = at; j < at + L.n[i] - 1; j++) { const ax = p[j * 2], az = p[j * 2 + 1], ux = p[j * 2 + 2] - ax, uz = p[j * 2 + 3] - az, l = ux * ux + uz * uz; if (!l) continue;
        const q = Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / l)), d = Math.hypot(ax + ux * q - x, az + uz * q - z) - half - bonus; if (d < bd) { bd = d; const s = Math.sqrt(l); best = { idx: nm - 1, k, ax: ux / s, az: uz / s, dist: d + bonus + half }; } } }
    if (best) best.name = this.names[best.idx]; return best;
  }
  /** nearest intersection along street idx: {name, dist, x, z} */
  cross(idx, x, z) {
    if (!this.ok || idx < 0) return null; const p = this.p; let b = null, bd = 1e9;
    for (let i = this.ixStart[idx]; i < this.ixStart[idx + 1]; i++) { const j = this.ixList[i], o = p.ix_a[j] === idx ? p.ix_b[j] : p.ix_a[j], d = Math.hypot(p.ix_x[j] - x, p.ix_z[j] - z), w = d - Math.max(0, 6 - p.ix_k[j]) * 9; if (w < bd) { bd = w; b = { name: this.names[o], dist: d, x: p.ix_x[j], z: p.ix_z[j] }; } }
    return b;
  }
  where(x, z, prev) {
    const s = this.street(x, z, 90, prev?.idx ?? -1), hood = this.hoodAt(x, z); if (!s) return { street: '', cross: '', hood, idx: -1 };
    const c = this.cross(s.idx, x, z); return { street: s.name, idx: s.idx, cross: c && c.dist < 400 ? c.name : '', near: c ? c.dist : 1e9, hood };
  }
  // --- search ---------------------------------------------------------------------------------------------------------
  entries() {
    if (this._e) return this._e; if (!this.ok) return []; const E = [], p = this.p, add = (kind, name, sub, x, z, w, extra) => inside(x, z, 100) && E.push({ kind, name, sub, x, z, w, n: norm(name), ...extra });
    this.hoods.forEach((h, i) => add('hood', h.name, 'Neighbourhood', h.x, h.z, i < 30 ? 34 : h.name.includes('-') ? 20 : 27));
    for (const s of this.stations) { const go = s[3][0] === 'GO'; add('station', s[0] + (go ? ' GO' : ''), go ? 'GO train station' : `Line ${s[3].join(' and ')} station`, s[1], s[2], go ? 24 : 32, { lines: s[3] }); }
    for (const q of this.parks) add(q[4] ? 'water' : 'park', q[0], '', q[1], q[2], Math.min(26, 8 + Math.log2(q[3] / 4000) * 2.2));
    for (const a of this.art) add('art', a[0], [a[3], a[4]].filter(Boolean).join(', ') || 'Public art', a[1], a[2], 11);
    for (let i = 0; i < this.names.length; i++) { const k = p.street_k[i]; if ((k & 31) > 7) continue; let x = p.street_x[i], z = p.street_z[i], bd = 1e9; if (!inside(x, z, 100)) for (let j = this.ixStart[i]; j < this.ixStart[i + 1]; j++) { const c = this.ixList[j], d = Math.hypot(p.ix_x[c] - 350, p.ix_z[c] + 900); if (d < bd && inside(p.ix_x[c], p.ix_z[c], 100)) { bd = d; x = p.ix_x[c]; z = p.ix_z[c]; } }       // long streets: a corner that is on the map
      add('street', this.names[i], '', x, z, (k & 32 ? 0 : 9) + Math.max(0, 6 - (k & 31)) * 2.6 + Math.min(4, p.street_len[i] / 4000), { idx: i }); }
    for (const e of E) if (!e.sub) e.place = true; return this._e = E;
  }
  subOf(e) { return e.sub || (e.sub = this.hoodAt(e.x, e.z) || 'Toronto'); }
  static score(n, q, words) {
    if (n === q) return 100; if (n.startsWith(q)) return 78 - Math.min(18, (n.length - q.length) * 0.6); const i = n.indexOf(' ' + q); if (i >= 0) return 60 - Math.min(14, i * 0.5);
    let s = 0; for (const w of words) { if (n.startsWith(w)) s += 1; else if (n.includes(' ' + w)) s += 0.85; else if (w.length > 3 && n.includes(w)) s += 0.4; else return 0; } return 26 + 20 * s / words.length - Math.min(8, n.length * 0.12);
  }
  search(text, max = 24) {
    const q = norm(text); if (!q || !this.ok) return []; const out = [];
    if (q.includes('&')) { const [a, b] = q.split('&').map(s => s.trim()); if (a) out.push(...this.intersections(a, b || '')); }
    const words = q.split(' ').filter(w => w !== '&'), q1 = words.join(' '); for (const e of this.entries()) { const s = CityData.score(e.n, q1, words); if (s > 0) out.push({ ...e, score: s + e.w }); }
    return out.sort((a, b) => b.score - a.score).slice(0, max);
  }
  intersections(a, b) {
    const N = this.names, p = this.p, m = (this._nn ||= N.map(norm)), cand = []; for (let i = 0; i < N.length; i++) if (m[i].startsWith(a)) cand.push(i); if (cand.length > 60) cand.length = 60; const out = [];
    for (const i of cand) for (let j = this.ixStart[i]; j < this.ixStart[i + 1]; j++) { const x = this.ixList[j], o = p.ix_a[x] === i ? p.ix_b[x] : p.ix_a[x]; if (!m[o].startsWith(b) || !inside(p.ix_x[x], p.ix_z[x], 100)) continue; const d = Math.hypot(p.ix_x[x], p.ix_z[x]); out.push({ kind: 'cross', name: `${N[i]} at ${N[o]}`, sub: '', x: p.ix_x[x], z: p.ix_z[x], score: 118 - p.ix_k[x] * 3 - Math.min(12, d / 1500) - (m[i].length - a.length) * 0.4 }); }
    return out.sort((q, r) => r.score - q.score).slice(0, 14);
  }
}
