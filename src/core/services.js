import { edgeDist } from './edge.js';
export class Events {
  constructor() { this.m = new Map(); }
  on(t, f) { if (!this.m.has(t)) this.m.set(t, new Set()); this.m.get(t).add(f); return () => this.m.get(t)?.delete(f); }
  emit(t, d) { this.m.get(t)?.forEach(f => { try { f(d); } catch (e) { console.error('event', t, e); } }); }
}
/** Cross-module APIs. provide('roads', api); const roads = await services.when('roads') (never resolves if the provider is absent) or services.get('roads') -> undefined. */
export class Services {
  constructor() { this.v = new Map(); this.w = new Map(); }
  provide(k, v) { this.v.set(k, v); this.w.get(k)?.forEach(f => f(v)); this.w.delete(k); }
  get(k) { return this.v.get(k); }
  when(k) { return this.v.has(k) ? Promise.resolve(this.v.get(k)) : new Promise(r => { if (!this.w.has(k)) this.w.set(k, []); this.w.get(k).push(r); }); }
}
/** Usable things in the world: press E / tap. add({id,x,y,z,radius,label,onUse(ctx)}) -> remove(). x,y,z may be a function returning [x,y,z] for moving things. */
export class Interact {
  constructor() { this.items = new Set(); }
  add(it) { this.items.add(it); return () => this.items.delete(it); }
  nearest(p) { let b = null, bd = 1e9; for (const it of this.items) { const [x, y, z] = typeof it.pos === 'function' ? it.pos() : [it.x, it.y, it.z]; const d = Math.hypot(x - p.x, (y - p.y) * 0.7, z - p.z); if (d < it.radius && d < bd) { b = it; bd = d; } } return b; }
}
/** Static collision, bucketed on a 32 m grid. Solids are vertical prisms {poly:[[x,z],...], y0, y1}. Walkable extra floors via addFloor.
 *  addSolids(key, solids) / removeKey(key) so tiles can stream in and out. The player module does the actual queries. */
export class Collision {
  constructor() { this.cell = 32; this.grid = new Map(); this.keys = new Map(); this.floors = new Map(); this.floorFns = new Set(); this.gates = new Map(); this.near = new Map(); }
  /** is everything solid around x,z in place? gates: name -> (x, z) => bool, set by modules that stream their solids in; nobody moves to where one of them says no */
  ready(x, z) { for (const g of this.gates.values()) if (!g(x, z)) return false; return true; }
  /** the same for the small things (near: name -> (x, z) => bool): worth waiting a moment for after a teleport */
  settled(x, z) { for (const g of this.near.values()) if (!g(x, z)) return false; return true; }
  _ins(map, key, s) {
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, z] of s.poly) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z); }
    s.bb = [a, c, b, d]; s.key = key;
    for (let i = Math.floor(a / this.cell); i <= Math.floor(b / this.cell); i++) for (let j = Math.floor(c / this.cell); j <= Math.floor(d / this.cell); j++) {
      const k = i * 65536 + j; if (!map.has(k)) map.set(k, new Set()); map.get(k).add(s); if (!this.keys.has(key)) this.keys.set(key, []); this.keys.get(key).push([map, k, s]); }
  }
  addSolids(key, solids) { for (const s of solids) this._ins(this.grid, key, s); }
  /** floors: {poly, y | yAt(x,z)} walkable surface above terrain (bridge decks, stairs, plazas, station platforms, observation decks). */
  addFloors(key, floors) { for (const s of floors) this._ins(this.floors, key, s); }
  removeKey(key) { this.keys.get(key)?.forEach(([m, k, s]) => m.get(k)?.delete(s)); this.keys.delete(key); }
  at(map, x, z) { return map.get(Math.floor(x / this.cell) * 65536 + Math.floor(z / this.cell)) || []; }
}
const NONE = [];
/** Areas where generic content must not appear because a landmark or other bespoke model replaces it.
 *  add({poly:[[x,z],...], kinds:['building','tree','furniture','sign','ground']}). Generators call has(kind,x,z). Loaded from src/landmarks/*.js footprints before modules start. */
export class Exclusions {
  constructor() { this.list = []; this.g = new Map(); this.seen = 0; }
  add(e) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, z] of e.poly) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z); } this.list.push({ kinds: ['building'], ...e, bb: [a, c, b, d] }); }
  /** areas by 256 m square, so that a query looks only at its neighbourhood */
  near(x, z) { for (; this.seen < this.list.length; this.seen++) { const e = this.list[this.seen], b = e.bb; for (let i = Math.floor(b[0] / 256); i <= Math.floor(b[2] / 256); i++) for (let j = Math.floor(b[1] / 256); j <= Math.floor(b[3] / 256); j++) { const k = (i + 512) * 1024 + j + 512; let a = this.g.get(k); if (!a) this.g.set(k, a = []); a.push(e); } } return this.g.get((Math.floor(x / 256) + 512) * 1024 + Math.floor(z / 256) + 512) || NONE; }
  has(kind, x, z) {
    if (kind !== 'ground' && kind !== 'water' && edgeDist(x, z) < -12) return true;        // beyond the edge of the map (core/edge.js)
    for (const e of this.near(x, z)) { const b = e.bb; if (x < b[0] || x > b[2] || z < b[1] || z > b[3] || !e.kinds.includes(kind)) continue;
      let c = false; const p = e.poly; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; if (c) return true; }
    return false;
  }
}
