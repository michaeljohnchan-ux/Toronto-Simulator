// Where people can put their feet. One question, the player's own (player/world.js floorAt: ground mesh, curbs, decks, floors, low solids), asked twice:
//  survey(): once per walk while it is far away, a few samples a frame: the height all along it, how far left and right of its line one can walk, where it crosses a carriageway or rails, and whether it can be walked at all.
//  feet(): for each person whenever they have moved a hand's breadth or two.
// No height comes from the data files (the third number of a point only says which level is meant: under or on the bridge), so rebuilding the ground cannot sink anybody. Walks are surveyed again now and then, because things keep loading.
import { World } from '../player/world.js';
import { along } from './graph.js';
const T = 1024, STEP = 1.4, J = 7, o = [0, 0, 0, 0, 0], ok = new Uint8Array(J + 8), CAR = /^(road|lane|rail|track|ballast|bike)$/, now = () => performance.now();
export class Footing {
  constructor(ctx) { this.ctx = ctx; this.W = new World(ctx); this.job = null; this.queue = []; this.n = 0; this.car = null; this.hs = new Float32Array(J + 8); this.off = new Float32Array(J + 8); }
  /** 1 carriageway or rails, 2 water, 0 anything else (surface the feet are on, not what lies under a bridge) */
  cls(x, z, kind) {
    const G = this.G; if (!G?.codeAt) return 0; const c = G.codeAt(x, z); if (c < 0) return 0; let t = this.car; if (!t) { t = this.car = new Uint8Array(256); for (let i = 0; i < 60; i++) { const n = G.nameOf(i) || ''; t[i] = CAR.test(n) ? n === 'ballast' ? 3 : 1 : n === 'water' ? 2 : 0; } }
    const v = t[c]; if (v === 3) return Math.abs(x - 90) < 110 && Math.abs(z - 175) < 110 ? 0 : 1; return kind === 'terrain' ? v : 0;      // ballast below a deck is a railway too, except the museum tracks laid flush in Roundhouse Park
  }
  /** height under somebody at x,z whose feet were at y; this.kind = what it is */
  feet(x, z, y, up = .5) { const f = this.W.floorAt(x, z, y, up); this.kind = this.W.kind; return f; }
  clear(x, z, y, r = .26) { return !this.W.blocked(x, z, r, y + .24, y + 1.65); }
  /** no room to stand upright under a bridge (the slope of an abutment) */
  low(x, z, y) { const d = this.ctx.services.get('structures')?.deckAt?.(x, z, y - .15) ?? null; return d !== null && d > y + .6; }
  // ---------------------------------------------------------------- walks
  ready(e) {
    const S = this.ctx.services; this.G = S.get('ground'); const D = S.get('structures')?.decks; e.ask ??= now(); e.soft = now() - e.ask > 3500;      // slow to load: by what there is, and again soon
    if (this.G?.codeAt) { let n = 0; for (const k of [0, e.n >> 1, e.n - 1]) if (this.G.codeAt(e.p[k * 3], e.p[k * 3 + 1]) >= 0) n++; if (!n) return e.soft; }
    if (D) for (const k of [0, e.n - 1]) if (!D.t.has(Math.floor(e.p[k * 3] / T) + '_' + Math.floor(e.p[k * 3 + 1] / T))) return e.soft; e.soft = false; return true;
  }
  /** nearest walks first, then those surveyed longest ago */
  plan(edges, cx, cz, R) {
    const t = now(), q = this.queue; q.length = 0; this.left = this.softs = 0; for (const e of edges) { const d = Math.hypot(e.mx - cx, e.mz - cz) - e.L * .5; if (d > R || e.L < .3) continue; if (e.at === undefined) { this.left++; q.push([d, e]); } else if (t - e.at > (e.soft ? 800 : e.again ? 40000 : 6000)) q.push([e.soft ? d : 1000 + d + (e.again ? 1000 : 0), e]); if (e.soft) this.softs++; }
    q.sort((a, b) => b[0] - a[0]);
  }
  run(ms) { const t = now(); let done = 0; while (now() - t < ms) { if (!this.job) { const q = this.queue.pop(); if (!q) break; const e = q[1]; if (e.dead || !this.ready(e)) continue; this.job = this.begin(e); } if (this.step(this.job)) { this.job = null; done++; this.n++; } } return done; }
  begin(e) { const n = Math.max(2, Math.ceil(e.L / STEP) + 1); return { e, n, i: 0, y: 0, ds: e.L / (n - 1), hy: new Float32Array(n), lo: new Float32Array(n), hi: new Float32Array(n), road: new Uint8Array(n), shut: 0, gap: 0, H: Math.min(3, Math.max(1, e.w / 2 - .2)) }; }
  step(j) {
    const { e, i, H } = j; if (e.dead) return true; along(e, 1, i * j.ds, o); const X = o[0], Z = o[1], nx = -o[4], nz = o[3]; let y = j.y;
    if (i === 0) { const g = this.ctx.heightAt(X, Z), h = g + o[2]; y = e.deck ? this.feet(X, Z, h - .1, 1.4) : this.feet(X, Z, this.G?.surfaceY ? this.G.surfaceY(X, Z) : g, .6); if (Math.abs(y - h) > 2.6 && e.deck) j.gap++; }
    const at = (k, u) => { const x = X + nx * u, z = Z + nz * u, f = this.feet(x, z, y, .55 + .5 * j.ds * +(e.k === 4 || e.deck)), kind = this.kind; this.off[k] = u; this.hs[k] = f; if (Math.abs(f - y) > .62 + (e.k === 4 || e.deck ? 1 : .35) * j.ds || (kind === 'solid' && f - this.W.gy > .1) || !this.clear(x, z, f) || this.low(x, z, f)) return 0; const c = this.cls(x, z, kind); return c === 2 ? 0 : c === 1 ? 2 : 1; };
    let m = J, any = 0; for (let k = 0; k < J; k++) any |= ok[k] = at(k, H * (k / 3 - 1)); if (!any) { const s = Math.min(1.1, H); for (let k = 0; k < J; k++) ok[k] = at(k, 0); m = 0; for (let k = 0; k < 6; k++) { const u = (k < 3 ? k - 3 : k - 2) * .8; ok[m++] = at(k, u + Math.sign(u) * s); } for (let k = 0; k < m; k++) any |= ok[k]; }
    // the widest strip of pavement, near the line; on a crossing the carriageway will do
    const pick = (want) => { let bs = -1e9, a = -1, b = -1; for (let k = 0; k < m;) { if (!(ok[k] & want)) { k++; continue; } let l = k; while (l + 1 < m && ok[l + 1] & want && this.off[l + 1] - this.off[l] < 1.4) l++; const s = (this.off[l] - this.off[k]) - Math.max(0, this.off[k], -this.off[l]) * 1.5; if (s > bs) { bs = s; a = k; b = l; } k = l + 1; } return a < 0 ? null : [a, b]; };
    const r = e.k === 1 ? pick(3) : pick(1) || (j.road[i] = 1, pick(2)); if (!r) { j.shut++; j.hy[i] = y; j.road[i] = 0; if (e.deck && Math.abs(this.hs[0] - y) > 1) j.gap++; }
    else { const c = (r[0] + r[1]) >> 1; const w = Math.min(.15, (this.off[r[1]] - this.off[r[0]]) / 2); j.lo[i] = this.off[r[0]] + (r[0] && ok[r[0] - 1] === 2 ? w : 0); j.hi[i] = this.off[r[1]] - (r[1] < m - 1 && ok[r[1] + 1] === 2 ? w : 0); j.y = j.hy[i] = this.hs[c]; }
    if (++j.i < j.n) return false;
    // done: runs of carriageway [from, to] in metres along the walk
    const runs = []; let on = -1, long = 0; for (let k = 0; k <= j.n; k++) { const q = k < j.n && j.road[k]; if (q && on < 0) on = k; if (!q && on >= 0) { const a = on ? (on - .9) * j.ds : 0, b = Math.min(e.L, (k - .4) * j.ds); runs.push([a, b]); long = Math.max(long, b - a); on = -1; } }
    e.hy = j.hy; e.lo = j.lo; e.hi = j.hi; e.ds = j.ds; e.runs = runs.length ? runs : null; e.again = e.at !== undefined; e.at = now();
    const was = e.lost; e.lost = j.gap > 0 || (e.k === 1 ? j.shut > j.n * .4 : j.shut > 0 || long > 26 || (long > 7 && long > e.L * .7 && e.k === 0)); if (e.lost) { e.crowd = 0; e.why = j.gap ? 'gap' : j.shut ? 'shut' : 'road'; } if (was !== e.lost) this.changed = true; return true;
  }
  /** offset h (to the right of the way one goes) kept to the strip that can be walked */
  lane(e, dir, s, h) {
    if (!e.lo) return h; const u = Math.min(e.L, Math.max(0, dir > 0 ? s : e.L - s)) / e.ds, i = Math.min(e.lo.length - 1, Math.floor(u)), k = Math.min(e.lo.length - 1, i + 1), g = dir > 0 ? h : -h; let lo = Math.max(e.lo[i], e.lo[k]), hi = Math.min(e.hi[i], e.hi[k]); if (lo > hi) { const q = u - i < .5 ? i : k; lo = e.lo[q]; hi = e.hi[q]; }
    const v = g < lo ? lo : g > hi ? hi : g; return dir > 0 ? v : -v;
  }
  /** surveyed height of the walk */
  height(e, dir, s) { if (!e.hy) return NaN; const u = Math.min(e.L, Math.max(0, dir > 0 ? s : e.L - s)) / e.ds, i = Math.min(e.hy.length - 2, Math.floor(u)); return e.hy[i] + (e.hy[i + 1] - e.hy[i]) * (u - i); }
  /** carriageway on the walk ahead: metres to it (negative: on it), Infinity when there is none */
  ahead(e, dir, s) { if (!e.runs) return Infinity; let b = Infinity; for (const r of e.runs) { const a = dir > 0 ? r[0] : e.L - r[1], z = dir > 0 ? r[1] : e.L - r[0]; if (s > z) continue; if (a - s < b) { b = a - s; this.width = z - a; } } return b; }
  /** nobody would be run over by crossing here: from x,z along ux,uz, w metres wide */
  safe(x, z, ux, uz, w, cars) { const T = w / 1.25 + 1.3; for (const c of cars) { const px = c.x - x, pz = c.z - z, l = px * ux + pz * uz; if (l < -2.4 || l > w + 2.4) { if (Math.abs((c.dx || 0) * ux + (c.dz || 0) * uz) < .5) continue; } const s = px * -uz + pz * ux, v = (c.dx || 0) * -uz + (c.dz || 0) * ux, L = (c.len || 4.6) / 2 + 1; if (Math.abs(s) < L) return false; if (s * v < 0 && Math.abs(s) - L < Math.max(c.v, 2) * T * Math.abs(v)) return false; } return true; }
}
