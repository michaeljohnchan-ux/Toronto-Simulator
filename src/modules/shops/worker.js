// Builds rooms off the main thread: geometry, solids, lamps, the front of units that stand in a landmark's row, and once the shared picture sheet.
import { SHOPS } from './list.js';
import { furnish } from './rooms.js';
import { paint, SIZE, cell } from './atlas.js';
import { FONT_FILES } from '../storefronts/draw.js';
import { build } from '../storefronts/geo.js';
import { design, layout } from '../storefronts/types.js';
let people = null, base = '';
const T = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array };
async function load(url) { const r = await fetch(url); let buf = await r.arrayBuffer(); const u = new Uint8Array(buf, 0, 2); if (u[0] === 0x1f && u[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), o = { meta: h.meta }; for (const k in h.arrays) { const [t, a, c] = h.arrays[k]; o[k] = new T[t](buf, 4 + n + a, c); } return o; }
async function atlas(scale) {
  await Promise.all(FONT_FILES.map(async f => { try { const q = new FontFace(f, `url(${base}data/storefronts/fonts/${f}.woff2)`); await q.load(); self.fonts.add(q); } catch { } }));
  const faces = await createImageBitmap(await (await fetch(base + 'data/shops/people.webp')).blob(), { premultiplyAlpha: 'none' }); return createImageBitmap(await paint(faces, scale), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}
async function room(id) {
  const s = SHOPS.find(q => q.id === id); people ||= load(base + 'data/shops/people.bin'); const P = await people, b = furnish(s); let nv = b.p.length / 3, ni = b.i.length; const F = b.figs.map(f => [f, P.meta.figs.find(q => q[0] === f.kind)]); for (const [, q] of F) { nv += q[2]; ni += q[4]; }
  const g = { p: new Float32Array(nv * 3), n: new Int8Array(nv * 4), u: new Float32Array(nv * 2), c: new Uint8Array(nv * 4), x: new Uint8Array(nv * 4), i: new Uint32Array(ni) }; g.p.set(b.p); g.u.set(b.u); g.i.set(b.i); for (const k of ['n', 'c', 'x']) for (let i = 0; i < b[k].length; i++) g[k][i] = k === 'n' ? Math.round(b.n[i]) : Math.min(255, Math.round(b[k][i]));
  let v = b.p.length / 3, w = b.i.length; const [ax, ay, bx, by] = cell('people'); F.forEach(([f, [, v0, n, i0, m]], k) => { const c = Math.cos(f.rot), s2 = Math.sin(f.rot), sit = f.kind.startsWith('sit'); for (let i = 0; i < n; i++) { const a = v0 + i, d = v + i, x = P.pos[a * 3] / 8000, y = P.pos[a * 3 + 1] / 8000, z = P.pos[a * 3 + 2] / 8000, nx = P.nor[a * 3], nz = P.nor[a * 3 + 2]; g.p[d * 3] = f.x + x * c + z * s2; g.p[d * 3 + 1] = f.y + y; g.p[d * 3 + 2] = f.z - x * s2 + z * c; g.n[d * 4] = Math.round(nx * c + nz * s2); g.n[d * 4 + 1] = P.nor[a * 3 + 1]; g.n[d * 4 + 2] = Math.round(-nx * s2 + nz * c); g.u[d * 2] = P.col[a * 4 + 3] ? P.pos[a * 3] / 8000 : ax + P.uv[a * 2] / 65535 * (bx - ax); g.u[d * 2 + 1] = P.col[a * 4 + 3] ? y : ay + P.uv[a * 2 + 1] / 65535 * (by - ay); g.c[d * 4] = P.col[a * 4]; g.c[d * 4 + 1] = P.col[a * 4 + 1]; g.c[d * 4 + 2] = P.col[a * 4 + 2]; g.c[d * 4 + 3] = 255; g.x[d * 4] = P.col[a * 4 + 3]; g.x[d * 4 + 1] = 20; g.x[d * 4 + 3] = sit ? 0 : 10 + k * 3 + s.seed % 7; } for (let i = 0; i < m; i++) g.i[w + i] = P.idx[i0 + i] - v0 + v; v += n; w += m; });
  const L = b.gl, gl = { p: new Float32Array(L.p), n: new Int8Array(L.n.map(Math.round)), c: new Uint8Array(L.c), i: new Uint32Array(L.i) }, out = { id, g, gl, solids: b.solids, lamps: b.lamps, win: b.win, doors: b.doors, goal: b.goal, goal2: b.goal2, path: b.path }; let sf = null;
  if (s.own && !s.arch) { const q = { x: 0, y: 0, z: 0, nx: 0, nz: 1, w: s.w, h: 8, type: s.front.type, flags: 1, walk: 3, name: s.name, lang: 0, seed: s.seed, shop: s.id }; sf = build([q], false); }
  if (s.own) out.sign = cell('sign-' + s.id); out.sf = sf; const tr = [...Object.values(g), ...Object.values(gl), ...(sf ? Object.values(sf) : [])].map(a => a.buffer); self.postMessage(out, tr);
}
self.onmessage = async ({ data: m }) => { try { if (m.base) { base = m.base; const bmp = await atlas(m.scale); self.postMessage({ atlas: bmp }, [bmp]); return; } await room(m.id); } catch (e) { self.postMessage({ id: m.id, error: String(e.stack || e) }); } };
void SIZE; void design; void layout;
