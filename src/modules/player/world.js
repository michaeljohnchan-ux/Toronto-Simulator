// Collision queries for everything the player controls. Allocation-free in the hot paths.
import { TILE, clamp, inRange } from '../../core/util.js';

export const inside = (x, z, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const num = (v) => typeof v === 'number' && Number.isFinite(v);

export class World {
  constructor(ctx) {
    this.ctx = ctx; this.wd = null; this.qid = 0; this.tmp = [];
    // results of the last call
    this.gy = 0; this.wy = NaN; this.bed = 0;                 // ground(): dry surface, water surface (NaN = dry), solid bottom
    this.kind = 'terrain'; this.ref = null;                   // floorAt()
    this.px = 0; this.pz = 0; this.nx = 0; this.nz = 0; this.depth = 0; this.deep = false; this.hitRef = null;   // push()
    this.rnx = 0; this.rny = 0; this.rnz = 0;                 // raycast() normal
    this.okx = this.okz = NaN; this.waits = this.asked = 0;
  }
  async init() {
    this.wd = await this.ctx.loadPack('data/player/world.bin').catch(() => null);
    this.ctx.services.when('landmarks').then(() => this.ctx.loadPack('data/player/walls.bin')).then(d => { if (!d) return; const k = d.meta.scale, out = []; let v = 0, x = 0, z = 0; for (let i = 0; i < d.n.length; i++) { const poly = []; for (let j = 0; j < d.n[i]; j++, v++) { x += d.xz[v * 2]; z += d.xz[v * 2 + 1]; poly.push([x / k + d.meta.x0, z / k + d.meta.z0]); } out.push({ poly, y0: d.y[i * 2] / k, y1: d.y[i * 2 + 1] / k }); } this.ctx.collision.addSolids('lm+', out); }).catch(e => console.warn('player: walls of the landmarks', e));      // tools/build-wall-solids.mjs
  }
  /** raw 4 m water mask */
  wet(x, z) {
    const d = this.wd; if (!d) return this.ctx.terrain.heightAt(x, z) < 0.02;
    const m = d.meta, tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), n = TILE / m.cell;
    if (!inRange(tx, tz)) return tz > 3 || (tx > 21 && tz > -3) || (tx < -21 && tz > 2);
    const t = d.idx[(tz - m.tz0) * m.w + tx - m.tx0]; if (t === 0xFFFF) return false; if (t === 0xFFFE) return true;
    const i = Math.floor((x - tx * TILE) / m.cell), j = Math.floor((z - tz * TILE) / m.cell), k = j * n + i;
    return (d.bits[t * (n * n >> 3) + (k >> 3)] >> (k & 7) & 1) === 1;
  }
  /** fills gy (dry surface), wy (water surface or NaN), bed (what your feet would touch) */
  ground(x, z) {
    const s = this.ctx.services, t = this.ctx.terrain.heightAt(x, z), g = s.get('ground'); let y = t;
    if (g?.surfaceY) { const v = g.surfaceY(x, z); if (num(v)) y = v; }
    this.gy = y; this.wy = NaN; this.bed = y;
    const W = s.get('water');
    if (W?.surfaceY) {      // the water module knows the exact shoreline, waves and depth
      const v = W.surfaceY(x, z); if (num(v)) { const land = (g?.surfaceY ? y : t) > v + 1 && !(W.lakeSDF?.(x, z) > 4); if (!land) { const d = W.depthAt ? W.depthAt(x, z) : 5; this.wy = v; this.bed = v - Math.max(0.3, d); this.gy = this.bed; } }
    } else if (this.wet(x, z) && y < 90) {
      if (t < 1.0) { this.wy = 0; this.bed = -5; } else if (Math.abs(y - t) < 1.2) { this.wy = t; this.bed = t - 1.7; }
      this.gy = this.bed;
    }
    return this.bed;
  }
  /** Highest walkable surface not above y+up: terrain, floors, decks, tops of low solids. A floor with cut:true replaces the terrain under it (sunken plazas, stairs going down). */
  floorAt(x, z, y, up = 0.45) {
    const c = this.ctx.collision, lim = y + up; let best = -Infinity, cut = false; this.kind = 'terrain'; this.ref = null;
    for (const f of c.at(c.floors, x, z)) {
      const b = f.bb; if (x < b[0] || x > b[2] || z < b[1] || z > b[3] || !inside(x, z, f.poly)) continue;
      const v = f.yAt ? f.yAt(x, z) : f.y; if (!num(v)) continue; if (f.cut && v > y - 6) cut = true;
      if (v <= lim && v > best) { best = v; this.kind = 'floor'; this.ref = f; }
    }
    for (const s of c.at(c.grid, x, z)) {
      if (s.y1 > lim || s.y1 <= best || s.noTop) continue; const b = s.bb; if (x < b[0] || x > b[2] || z < b[1] || z > b[3] || !inside(x, z, s.poly)) continue;
      best = s.y1; this.kind = 'solid'; this.ref = s;
    }
    const D = this.ctx.services.get('structures')?.deckAt; if (D) { const v = D.call(this.ctx.services.get('structures'), x, z, y + 0.1); if (num(v) && v <= lim && v > best) { best = v; this.kind = 'deck'; this.ref = null; } }
    const g = this.ground(x, z);
    if (cut && best > -Infinity) return best;
    if (g <= lim) { if (g >= best) { best = g; this.kind = 'terrain'; this.ref = null; } }
    else if (best < y - 5 || best === -Infinity) { best = g; this.kind = 'terrain'; this.ref = null; }   // below the terrain without a floor: come back up
    return best;
  }
  _gather(map, x0, z0, x1, z1, out) {
    const c = this.ctx.collision, S = c.cell, q = ++this.qid; let n = 0;
    for (let i = Math.floor(x0 / S), I = Math.floor(x1 / S); i <= I; i++) for (let j = Math.floor(z0 / S), J = Math.floor(z1 / S); j <= J; j++) {
      const set = map.get(i * 65536 + j); if (!set) continue;
      for (const s of set) { if (s._q === q) continue; s._q = q; const b = s.bb; if (b[2] < x0 || b[0] > x1 || b[3] < z0 || b[1] > z1) continue; out[n++] = s; }
    }
    return n;
  }
  /** Circle (x,z,r) spanning heights y0..y1 against solids. Returns true when it had to move; result in px,pz, contact normal nx,nz; deep = its centre was inside a solid. */
  push(x, z, r, y0, y1, iter = 4, skip = null) {
    const out = this.tmp, n = this._gather(this.ctx.collision.grid, x - r, z - r, x + r, z + r, out); let hit = false; this.deep = false; this.nx = this.nz = this.depth = 0; this.clear = true;
    for (let it = 0; it < iter; it++) {
      let D = 1e-4, bx = 0, bz = 0, ref = null;
      for (let k = 0; k < n; k++) {
        const s = out[k]; if (s.y1 <= y0 || s.y0 >= y1 || s.key === skip) continue; const b = s.bb; if (x + r < b[0] || x - r > b[2] || z + r < b[1] || z - r > b[3]) continue;
        const p = s.poly; let m = 1e18, mx = 0, mz = 0, c = false, ex = 0, ez = 0;
        for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
          const ax = p[j][0], az = p[j][1], ux = p[i][0] - ax, uz = p[i][1] - az;
          if ((p[i][1] > z) !== (az > z) && x < (ax - p[i][0]) * (z - p[i][1]) / (az - p[i][1]) + p[i][0]) c = !c;
          const L = ux * ux + uz * uz, t = L > 0 ? clamp(((x - ax) * ux + (z - az) * uz) / L) : 0, qx = ax + ux * t, qz = az + uz * t, d = (x - qx) ** 2 + (z - qz) ** 2; if (d < m) { m = d; mx = qx; mz = qz; ex = uz; ez = -ux; }
        }
        const d = Math.sqrt(m), pen = c ? d + r : r - d; if (pen <= D || this.passage(s, c || d < 1e-4 ? x : mx + (mx - x) / d * 0.8, c || d < 1e-4 ? z : mz + (mz - z) / d * 0.8, y0)) continue;
        D = pen; ref = s; if (d > 1e-5) { const k2 = (c ? -1 : 1) / d; bx = (x - mx) * k2; bz = (z - mz) * k2; } else { const l = Math.hypot(ex, ez) || 1; bx = ex / l; bz = ez / l; } if (c && d > r * 0.5) this.deep = true;
      }
      if (!ref) { this.clear = true; break; }
      hit = true; x += bx * (D + 1e-3); z += bz * (D + 1e-3); this.hitRef = ref; if (D > this.depth) this.depth = D; this.nx = bx; this.nz = bz; this.clear = false; this.contacts?.(bx, bz, D, ref);
    }
    this.px = x; this.pz = z; return hit;
  }
  /** A building that is drawn open over the street that runs through below it (buildings/under.js): the carriageway and its sidewalks stay open, nothing else does. */
  passage(s, x, z, y) {
    if (this.open(s, x, z, y)) return true;
    if (!s.under || y > s.y0 - 0.9) return false; for (const [ax, az, bx, bz, hw] of s.under) { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)); if ((ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2 < hw * hw) return true; } return false;
  }
  /** Rooms you can walk into (src/modules/shops) stand inside a building's solid: collision.holes lists where only the room's own solids ('shop:...') count. */
  open(s, x, z, y) { const H = this.ctx.collision.holes; if (!H?.length || typeof s.key === 'string' && s.key.startsWith('shop:')) return false; for (const h of H) if (h.has(x, y, z)) return true; return false; }
  /** lowest solid underside above y0 and below y1 over the circle centre, or Infinity */
  ceiling(x, z, y0, y1) { const c = this.ctx.collision; let m = Infinity; for (const s of c.at(c.grid, x, z)) if (s.y0 >= y0 && s.y0 < y1 && s.y0 < m && inside(x, z, s.poly) && !this.open(s, x, z, s.y0)) m = s.y0; return m; }
  blocked(x, z, r, y0, y1) { return this.push(x, z, r, y0, y1, 1); }
  /** the solid whose inside holds the point x,z anywhere between y0 and y1, or null */
  within(x, z, y0, y1, skip = null) { const c = this.ctx.collision; for (const s of c.at(c.grid, x, z)) { if (s.y1 <= y0 || s.y0 >= y1 || s.key === skip) continue; const b = s.bb; if (x < b[0] || x > b[2] || z < b[1] || z > b[3] || !inside(x, z, s.poly) || this.passage(s, x, z, y0)) continue; return s; } return null; }
  /** is there a wall between two places, for a body from y0 to y1? vehicles do not count when `cars` is false */
  crosses(ax, az, bx, bz, y0, y1, cars = true) {
    const out = this.tmp2 ||= [], n = this._gather(this.ctx.collision.grid, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), out), dx = bx - ax, dz = bz - az;
    for (let k = 0; k < n; k++) { const s = out[k]; if (s.y1 <= y0 || s.y0 >= y1 || !cars && typeof s.key === 'string' && (s.key.startsWith('parked:') || s.key.startsWith('player:'))) continue; const p = s.poly;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const ux = p[i][0] - p[j][0], uz = p[i][1] - p[j][1], D = dx * uz - dz * ux; if (Math.abs(D) < 1e-12) continue; const wx = p[j][0] - ax, wz = p[j][1] - az, T = (wx * uz - wz * ux) / D, U = (wx * dz - wz * dx) / D; if (T >= 0 && T <= 1 && U >= 0 && U <= 1 && !this.passage(s, ax + dx * T, az + dz * T, y0)) return true; } }
    return false;
  }
  /** keep a camera out of the walls it brushes along (what is thinner than a metre may stay between) */
  eye(p, r = 0.2) {
    const out = this.tmp2 ||= [], n = this._gather(this.ctx.collision.grid, p.x - r, p.z - r, p.x + r, p.z + r, out);
    for (let it = 0; it < 3; it++) { let D = 1e-3, bx = 0, bz = 0; for (let k = 0; k < n; k++) { const s = out[k], b = s.bb; if (s.y1 <= p.y - 0.12 || s.y0 >= p.y + 0.12 || b[2] - b[0] < 1 && b[3] - b[1] < 1 || p.x + r < b[0] || p.x - r > b[2] || p.z + r < b[1] || p.z - r > b[3] || this.passage(s, p.x, p.z, p.y)) continue; const q = s.poly; let m = 1e18, mx = 0, mz = 0, c = false;
        for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const ax = q[j][0], az = q[j][1], ux = q[i][0] - ax, uz = q[i][1] - az; if ((q[i][1] > p.z) !== (az > p.z) && p.x < (ax - q[i][0]) * (p.z - q[i][1]) / (az - q[i][1]) + q[i][0]) c = !c; const L = ux * ux + uz * uz, t = L > 0 ? clamp(((p.x - ax) * ux + (p.z - az) * uz) / L) : 0, x = ax + ux * t, z = az + uz * t, d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < m) { m = d; mx = x; mz = z; } }
        const d = Math.sqrt(m), pen = c ? d + r : r - d; if (pen > D && d > 1e-5) { D = pen; bx = (p.x - mx) * (c ? -1 : 1) / d; bz = (p.z - mz) * (c ? -1 : 1) / d; } }
      if (D <= 1e-3) return; p.x += bx * D; p.z += bz * D; }
  }
  /** 3D ray against solids (walls, tops, undersides) -> distance or max. Direction must be unit length. wide: what is narrower than this (metres: poles, columns, kiosks) does not count */
  raycast(ox, oy, oz, dx, dy, dz, max, skip = null, wide = 0) {
    const col = this.ctx.collision, S = col.cell, q = ++this.qid, h = Math.hypot(dx, dz); let best = max, i = Math.floor(ox / S), j = Math.floor(oz / S);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ix = Math.abs(dx) > 1e-9 ? 1 / Math.abs(dx) : 1e18, iz = Math.abs(dz) > 1e-9 ? 1 / Math.abs(dz) : 1e18;
    let tx = (dx > 0 ? (i + 1) * S - ox : ox - i * S) * ix, tz = (dz > 0 ? (j + 1) * S - oz : oz - j * S) * iz, t = 0;
    for (let guard = 0; guard < 400 && t <= best; guard++) {
      const set = col.grid.get(i * 65536 + j);
      if (set) for (const s of set) {
        if (s._q === q || s.key === skip) continue; s._q = q; const p = s.poly; if (wide && s.bb[2] - s.bb[0] < wide && s.bb[3] - s.bb[1] < wide) continue;
        if (h > 1e-6) for (let a = 0, b = p.length - 1; a < p.length; b = a++) {
          const ax = p[b][0], az = p[b][1], ux = p[a][0] - ax, uz = p[a][1] - az, D = dx * uz - dz * ux; if (Math.abs(D) < 1e-12) continue;
          const wx = ax - ox, wz = az - oz, T = (wx * uz - wz * ux) / D, U = (wx * dz - wz * dx) / D; if (T < 0 || T >= best || U < 0 || U > 1) continue;
          const y = oy + dy * T; if (y < s.y0 || y > s.y1 || this.open(s, ox + dx * T, oz + dz * T, y)) continue; best = T; const l = Math.hypot(ux, uz), g = D > 0 ? -1 : 1; this.rnx = uz / l * g; this.rnz = -ux / l * g; this.rny = 0;
        }
        const top = dy < 0 ? s.y1 : s.y0, T = Math.abs(dy) > 1e-6 ? (top - oy) / dy : -1; if (T >= 0 && T < best && inside(ox + dx * T, oz + dz * T, p) && !this.open(s, ox + dx * T, oz + dz * T, top)) { best = T; this.rnx = this.rnz = 0; this.rny = dy < 0 ? 1 : -1; }
      }
      if (h < 1e-6) break; if (tx < tz) { t = tx; tx += S * ix; i += sx; } else { t = tz; tz += S * iz; j += sz; }
    }
    return best;
  }
  /** ground and walls around x,z are in place: nobody moves to where they are not. Looked up again only 6 m on; after 25 s without an answer (a file that does not load) the way is free */
  ready(x, z) {
    if (Math.abs(x - this.okx) < 6 && Math.abs(z - this.okz) < 6) return true; const ok = this.solidGround(x, z) && this.ctx.collision.ready(x, z), now = performance.now(); if (!ok) { if (!this.waits || now - this.asked > 2000) this.waits = now; this.asked = now; if (now - this.waits < 25000) return false; }
    this.waits = 0; this.okx = x; this.okz = z; return true;
  }
  /** Terrain for the tile is decoded (or the tile does not exist). Starts loading it when it is not. */
  solidGround(x, z) { const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), T = this.ctx.terrain; if (!inRange(tx, tz) || T.tiles.has(tx + '_' + tz)) return true; T.load(tx, tz); return false; }
  prefetch(x, z) { const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), T = this.ctx.terrain; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (inRange(tx + i, tz + j) && !T.tiles.has((tx + i) + '_' + (tz + j))) T.load(tx + i, tz + j); }
  /** nearest spot (spiral) where a body of radius r, height h stands clear of solids and out of the water. Returns [x,z] or null */
  /** a free spot next to a vehicle at x,z that no wall separates from it: [x, y, z] */
  beside(x, z, y) {
    for (let R = 1; R <= 9; R += 0.7) for (let i = 0; i < 16; i++) { const a = i / 16 * 6.2832, qx = x + Math.cos(a) * R, qz = z + Math.sin(a) * R, g = this.floorAt(qx, qz, y, 0.8); if (Math.abs(g - y) < 1.5 && !(this.wy > g) && !this.blocked(qx, qz, 0.35, g + 0.45, g + 1.78) && !this.crosses(x, z, qx, qz, g + 0.6, g + 1.6, false)) return [qx, g, qz]; }
    const q = this.findFree(x, z, y, 0.4, 1.8, 40) || [x, z]; return [q[0], this.floorAt(q[0], q[1], y, 1.2), q[1]];
  }
  findFree(x, z, y, r = 0.45, h = 1.8, far = 90, dry = true) {
    for (let R = 0; R <= far; R += R < 10 ? 1 : 2.5) { const n = R ? Math.max(8, Math.ceil(R * 1.6)) : 1;
      for (let i = 0; i < n; i++) { const a = i / n * 6.2832, qx = x + Math.cos(a) * R, qz = z + Math.sin(a) * R, g = y == null ? this.ground(qx, qz) : this.floorAt(qx, qz, y, 1.2); if (y != null && this.kind === 'solid' && g > y + 0.46) continue;      /* not onto a garage or a canopy */ if (dry && !Number.isNaN(this.wy) && g <= this.wy) continue; if (!this.blocked(qx, qz, r, g + 0.45, g + h)) return [qx, qz]; } }
    return null;
  }
}
