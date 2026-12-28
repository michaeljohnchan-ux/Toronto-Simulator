import { TILE, inRange } from './util.js';
/** Ring-streamed layers. layer({name, lods:[{radius, load(tx,tz,signal,lod)->handle|null}], unload(handle)}).
 *  radius = metres from camera to nearest tile edge; lods sorted near->far; one lod is shown per tile. */
export class Tiles {
  constructor(ctx) { this.ctx = ctx; this.layers = []; this.maxConcurrent = 6; this.active = 0; this.scale = 1; /** things the start page also has to wait for: () => true while busy */ this.holds = []; }
  layer(def) { const L = { hyst: 1.12, ...def, tiles: new Map() }; this.layers.push(L); return L; }
  static dist(tx, tz, x, z) { const dx = Math.max(tx * TILE - x, 0, x - (tx + 1) * TILE), dz = Math.max(tz * TILE - z, 0, z - (tz + 1) * TILE); return Math.hypot(dx, dz); }
  get busy() { return this.holds.reduce((a, f) => a + (f() ? 1 : 0), 0) + this.active + this.layers.reduce((a, L) => a + (L.queued || 0), 0); }
  update(cam) {
    const x = cam.x, z = cam.z, jobs = [];
    for (const L of this.layers) {
      const R = L.lods[L.lods.length - 1].radius * this.scale, r = Math.ceil(R / TILE), cx = Math.floor(x / TILE), cz = Math.floor(z / TILE);
      for (let tz = cz - r; tz <= cz + r; tz++) for (let tx = cx - r; tx <= cx + r; tx++) {
        if (!inRange(tx, tz)) continue;
        const d = Tiles.dist(tx, tz, x, z); if (d > R) continue;
        const k = tx + '_' + tz; let t = L.tiles.get(k);
        if (!t) L.tiles.set(k, t = { tx, tz, lod: -1, want: -1, handle: null, busy: false });
        let w = L.lods.findIndex(l => d <= l.radius * this.scale);
        if (t.lod >= 0 && w > t.lod && d <= L.lods[t.lod].radius * this.scale * L.hyst) w = t.lod;
        t.want = w; if (w !== t.lod && !t.busy) jobs.push([d + w * 200 + (L.priority || 0), L, t]);
      }
      for (const [k, t] of L.tiles) {
        const d = Tiles.dist(t.tx, t.tz, x, z);
        if (d > R * L.hyst + 64) { t.ctl?.abort(); if (t.handle != null) L.unload(t.handle, t); L.tiles.delete(k); t.dead = true; }
      }
    }
    jobs.sort((a, b) => a[0] - b[0]);
    for (const L of this.layers) L.queued = 0;
    for (const [, L, t] of jobs) { if (this.active >= this.maxConcurrent) { L.queued++; continue; } this._start(L, t); }
  }
  async _start(L, t) {
    t.busy = true; this.active++; const lod = t.want; t.ctl = new AbortController(); let h = null;
    try { h = await L.lods[lod].load(t.tx, t.tz, t.ctl.signal, lod); } catch (e) { if (e.name !== 'AbortError') console.error(`tile ${L.name} ${t.tx}_${t.tz} lod${lod}:`, e); }
    this.active--; t.busy = false;
    if (t.dead) { if (h != null) L.unload(h, t); return; }
    const old = t.handle; t.handle = h; t.lod = lod; if (old != null) L.unload(old, t);
  }
}
