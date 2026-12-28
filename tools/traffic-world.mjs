// Runs the real terrain, ground, structures and traffic code in node (no rendering): fetch() reads public/, workers become plain calls.
//   const W = await world(); await W.around(x, z, r);  W.drawn(x, z) -> all upward surfaces under a point, as the game draws them near the camera
import fs from 'fs'; import { pathToFileURL } from 'url'; import path from 'path';
const ROOT = path.resolve(import.meta.dirname, '..'), PUB = ROOT + '/public/';
globalThis.document ??= { baseURI: pathToFileURL(PUB).href };
globalThis.fetch = async (u) => { const p = decodeURIComponent(new URL(u).pathname); if (!fs.existsSync(p)) return new Response(null, { status: 404 }); return new Response(fs.readFileSync(p)); };
const SRC = process.env.TRAFFIC_SRC || ROOT + '/src/', src = (p) => import(SRC + p);      // TRAFFIC_SRC: compare with another copy of src/
const { Terrain } = await src('core/terrain.js'), { loadPack, loadJSON } = await src('core/loader.js'), { Collision, Exclusions, Services } = await src('core/services.js'), { TILE } = await src('core/util.js');
/** worker module -> f(message) */
const loaded = new Map();
async function worker(p) { if (loaded.has(p)) return loaded.get(p); globalThis.onmessage = null; let got = null; const post = (d) => { got = d; }; globalThis.postMessage = post; await src(p); const on = globalThis.onmessage; const f = (data) => { globalThis.postMessage = post; on({ data }); return got; }; loaded.set(p, f); return f; }
/** triangles bucketed on an 8 m grid; only faces that look up */
class Tris {
  constructor() { this.g = new Map(); }
  add(pos, idx, ox, oz, tag) { const n = idx.length; for (let i = 0; i < n; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ax = pos[a] + ox, az = pos[a + 2] + oz, bx = pos[b] + ox, bz = pos[b + 2] + oz, cx = pos[c] + ox, cz = pos[c + 2] + oz, d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (d > -1e-5) continue; const t = [ax, pos[a + 1], az, bx, pos[b + 1], bz, cx, pos[c + 1], cz, d, tag];
    for (let x = Math.floor(Math.min(ax, bx, cx) / 8); x <= Math.floor(Math.max(ax, bx, cx) / 8); x++) for (let z = Math.floor(Math.min(az, bz, cz) / 8); z <= Math.floor(Math.max(az, bz, cz) / 8); z++) { const k = x * 65536 + z; let l = this.g.get(k); if (!l) this.g.set(k, l = []); l.push(t); } } }
  at(x, z, out = []) { const l = this.g.get(Math.floor(x / 8) * 65536 + Math.floor(z / 8)); if (l) for (const t of l) { const u = ((x - t[0]) * (t[8] - t[2]) - (t[6] - t[0]) * (z - t[2])) / t[9], v = ((t[3] - t[0]) * (z - t[2]) - (x - t[0]) * (t[5] - t[2])) / t[9]; if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0002) out.push([t[1] + u * (t[4] - t[1]) + v * (t[7] - t[1]), t[10]]); } return out; }
}
const { barTop } = await import('../src/modules/ground/bars.js');
export async function world({ time = 17, drawn = true, lod = 0, only = '', excl = () => [] } = {}) {
  const ctx = { env: { time }, terrain: new Terrain(), collision: new Collision(), exclusions: new Exclusions(), services: new Services(), loadPack, loadJSON }; ctx.heightAt = (x, z) => ctx.terrain.heightAt(x, z); await ctx.terrain.init();
  const { Network } = await src('modules/traffic/network.js'), { Sim } = await src('modules/traffic/sim.js'), net = new Network(ctx); await net.init(); const sim = new Sim(net, ctx);
  const G = drawn && await worker('modules/ground/mesh.worker.js'), St = drawn && await worker('modules/structures/build.worker.js'), { Decks } = await src('modules/structures/decks.js'), decks = new Decks(), T = new Tris(), gq = new Map(), done = new Set();
  const W = { ctx, net, sim, tris: T, decks, ground: gq, src,
    async tile(tx, tz) {
      const k = tx + '_' + tz; if (done.has(k)) return; done.add(k); const H = await ctx.terrain.load(tx, tz); await net.load(tx, tz); if (!drawn) return;
      const g = await loadPack(`data/ground/${lod ? 'l1/' : ''}${k}.bin`), s = await loadPack(`data/structures/${k}.bin`), ox = tx * TILE, oz = tz * TILE;
      if (g && H) { const r = G({ id: 1, pack: g, tx, tz, lod, terrain: { n: H.n, step: H.step, h: H.h.slice(), w: H.w }, refBase: 0, excl: excl(tx, tz) }); if (r.error) throw Error(r.error); if (!only) T.add(r.pos, r.idx, ox, oz, 'ground'); if (!lod) gq.set(k, r); }
      if (s && !only) { decks.add(tx, tz, s); const r = St({ id: 1, type: 'tile', pack: s, full: true, ox, oz }); if (r.err) throw Error(r.err); for (const m of ['road', 'conc', 'ball', 'plain']) if (r.out[m]) T.add(r.out[m].p, r.out[m].i, ox, oz, m); }
    },
    code: (x, z) => query(x, z) ? out.c : -1,
    async around(x, z, r) { for (let i = Math.floor((x - r) / TILE); i <= Math.floor((x + r) / TILE); i++) for (let j = Math.floor((z - r) / TILE); j <= Math.floor((z + r) / TILE); j++) await W.tile(i, j); },
    drop(k) { done.delete(k); gq.delete(k); const t = net.tiles.get(k); if (t) net.unload(t); },
    drawn: (x, z) => T.at(x, z) };
  // the ground module's own query, for code that asks the service (same algorithm as src/modules/ground/index.js)
  const out = { y: 0, c: -1 }, query = (x, z) => { const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), e = gq.get(tx + '_' + tz); out.c = -1; if (!e) return false; const { pos, idx, cs, mat: M } = e, a = x - tx * TILE, b = z - tz * TILE, c = Math.min(127, a >> 3) + 128 * Math.min(127, b >> 3); let y = -1e9;
    for (let i = cs[c] * 3, n = cs[c + 1] * 3; i < n; i += 3) { const A = idx[i] * 3, B = idx[i + 1] * 3, C = idx[i + 2] * 3, ax = pos[A], az = pos[A + 2], px = pos[B] - ax, pz = pos[B + 2] - az, qx = pos[C] - ax, qz = pos[C + 2] - az, d = px * qz - qx * pz; if (d < 1e-6 && d > -1e-6) continue; const rx = a - ax, rz = b - az, u = (rx * qz - qx * rz) / d, v = (px * rz - rx * pz) / d; if (u < -1e-3 || v < -1e-3 || u + v > 1.002) continue; const h = pos[A + 1] + u * (pos[B + 1] - pos[A + 1]) + v * (pos[C + 1] - pos[A + 1]); if (h > y) { y = h; out.c = M[idx[i]] & 255; } } out.y = barTop(e, c, a, b, y); return out.c >= 0; };
  ctx.services.provide('ground', { codeAt: (x, z) => query(x, z) ? out.c : -1, surfaceY: (x, z) => query(x, z) ? out.y + 1e-5 : ctx.heightAt(x, z) }); ctx.services.provide('structures', { deckAt: (x, z, y) => decks.deckAt(x, z, y), decks });
  W.surface = async () => { const { Surface } = await src('modules/traffic/surface.js').catch(() => ({})); if (!Surface) return null; const S = W.surf = new Surface(ctx); S.tick(0); sim.surface = (x, z, r, b) => S.at(x, z, r, b); return S; };
  return W;
}
export const AREAS = [['King & Bay', 535, -687], ['Queen & Spadina', -764, -672], ['Yonge & Dundas', 466, -1539], ['University & Queen', 18, -920], ['Dundas & University', -90, -1330], ['Lake Shore & York', 494, 94], ['Spadina & College', -1086, -1690], ['Gardiner ramps', 1151, -307]];
