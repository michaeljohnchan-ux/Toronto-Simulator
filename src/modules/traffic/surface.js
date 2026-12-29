// Height of the surface that is really drawn (ground mesh, bridge decks) under a wheel. Queries of the mesh are remembered on a 0.5 m grid, so a car costs a few array reads.
const N = 33, SPAN = 16, D = 2;      // D samples per metre
export class Surface {
  constructor(ctx) { this.ctx = ctx; this.m = new Map(); this.sig = -1; this.now = 0; this.soft = false; this.last = null; this.lastKey = -1; this.gen = 0; this.tiles = new Set(); this.tg = new Map(); this.n = 0; }
  /** call once a frame: forgets heights that were taken before the detailed ground or a bridge had loaded */
  tick(dt) {
    this.now += dt; const S = this.ctx.services, G = S.get('ground'), D = S.get('structures'), t = D?.decks?.t; if (!!G !== !!this.g || !!D !== !!this.d || this.n > 4000) { if (this.n <= 4000) this.gen++; this.m.clear(); this.n = 0; this.last = null; this.lastKey = -1; } this.g = G; this.d = D; if (!t) return;
    let on = 0; for (const k of t.keys()) if (this.tiles.has(k)) on++; if (on === t.size && on === this.tiles.size) return;
    for (const k of t.keys()) if (!this.tiles.has(k)) this.forget(k); for (const k of this.tiles) if (!t.has(k)) this.forget(k); this.tiles = new Set(t.keys());
  }
  /** a tile of bridges came or went: only heights around it are measured again */
  forget(k) { const [tx, tz] = k.split('_').map(Number); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) this.tg.set((tx + i) + '_' + (tz + j), this.genOf(tx + i, tz + j) - this.gen + 1); for (const [q, L] of this.m) { const x = ((q >> 12) - 2048) * SPAN, z = ((q & 4095) - 2048) * SPAN; if (x > tx * 1024 - 120 && x < tx * 1024 + 1144 && z > tz * 1024 - 120 && z < tz * 1024 + 1144) { this.m.delete(q); this.n -= L.length; } } this.last = null; this.lastKey = -1; }
  /** number that changes when heights in a tile may have changed */
  genOf(tx, tz) { return this.gen + (this.tg.get(tx + '_' + tz) || 0); }
  /** uncached. ref = height the road graph gives here, bridge = the graph says this is a bridge. Sets this.soft while only the coarse height is known */
  exact(x, z, ref, bridge) {
    const h = this.ctx.heightAt(x, z), g = this.g ? this.g.surfaceY(x, z) : h, soft = this.soft = g === h, d = this.d ? this.d.deckAt(x, z, ref - 0.8) : null; let y = soft && this.g ? h + 0.08 : g;       // distant ground tiles are drawn 8 cm higher
    // a deck near the road graph's height; higher ones are walls and slopes beside the road
    if (d !== null && d > ref - 1.2 && d > y && (bridge ? d < Math.max(ref, y) + 1.2 : d - ref < (d - y) * 0.5)) { y = d; this.soft = false; } else if (bridge && d === null && ref - g > 1) { y = ref; this.soft = true; }
    return y;
  }
  at(x, z, ref, bridge) {
    const cx = Math.floor(x / SPAN), cz = Math.floor(z / SPAN), lv = Math.max(0, Math.min(63, Math.round(ref / 4) + 4)), key = (cx + 2048) * 4096 + cz + 2048, sub = lv * 2 + (bridge ? 1 : 0); let c = this.last;
    if (key !== this.lastKey || c.sub !== sub) { let L = this.m.get(key); if (!L) this.m.set(key, L = []); c = null; for (let i = 0; i < L.length; i++) if (L[i].sub === sub) { c = L[i]; break; } if (!c) { L.push(c = { sub, h: new Float32Array(N * N).fill(NaN), until: 1e9, again: 1.5 }); this.n++; } this.last = c; this.lastKey = key; }
    if (c.until < this.now) { c.h.fill(NaN); c.until = 1e9; c.again = Math.min(30, c.again * 2); } const fx = (x - cx * SPAN) * D, fz = (z - cz * SPAN) * D, i = Math.min(N - 2, fx | 0), j = Math.min(N - 2, fz | 0), u = fx - i, v = fz - j, k = j * N + i, h = c.h; let a = h[k], b = h[k + 1], d = h[k + N], e = h[k + N + 1];
    if (a !== a) a = this._f(c, k, cx, cz, i, j, ref, bridge); if (b !== b) b = this._f(c, k + 1, cx, cz, i + 1, j, ref, bridge); if (d !== d) d = this._f(c, k + N, cx, cz, i, j + 1, ref, bridge); if (e !== e) e = this._f(c, k + N + 1, cx, cz, i + 1, j + 1, ref, bridge);
    return (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v;
  }
  _f(c, k, cx, cz, i, j, ref, bridge) { const y = c.h[k] = this.exact(cx * SPAN + i / D + 1e-3, cz * SPAN + j / D + 1e-3, ref, bridge); if (this.soft) c.until = Math.min(c.until, this.now + c.again); return y; }
}
