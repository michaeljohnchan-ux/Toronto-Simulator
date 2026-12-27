#!/usr/bin/env node
/* After build_transit.py and transit_timetable.mjs: keeps what the map (src/core/edge.js) needs of public/data/transit/net.bin.
     node pipeline/crop_transit.mjs [source net.bin]        default source: the committed full network, or the file itself
   Routes that never enter the map go. Of the others the whole timetable stays, so trains keep running to their real ends and come back on time, but the track outside is thinned to a few points:
   a leg becomes pieces (leg.cut = [[first point, x cm, z cm, s m], ...]) with nothing drawn or listed in between. */
import fs from 'fs'; import zlib from 'zlib'; import path from 'path'; import { loadNet } from '../src/modules/transit/net.js'; import { edgeDist } from '../src/core/edge.js';
const ROOT = path.resolve(import.meta.dirname, '..'), F = path.join(ROOT, 'public/data/transit/net.bin'), src = process.argv[2] || F; let b = fs.readFileSync(src); if (b[0] === 31) b = zlib.gunzipSync(b);
const TY = { u8: Uint8Array, i16: Int16Array }, n0 = b.readUInt32LE(0), h = JSON.parse(b.subarray(4, 4 + n0)), A = {}; for (const k in h.arrays) { const [t, o, c] = h.arrays[k], T = TY[t]; A[k] = new T(new Uint8Array(b.subarray(4 + n0 + o, 4 + n0 + o + c * T.BYTES_PER_ELEMENT)).buffer); }
if (h.meta.cropped) { console.error('already cropped: give the full network as source (rebuild it, or git show <commit>:public/data/transit/net.bin)'); process.exit(1); }
const full = await loadNet({ loadPack: async () => ({ meta: h.meta, ...A }) }), ROAD = new Set(['bus', 'streetcar']), D = [], Y = [], K = [], out = [], gone = []; let was = 0;
h.meta.routes.forEach((r, ri) => {
  const R = full[ri], T = R.type.length; let len = 0; for (const L of R.legs) { was += L.n; for (let i = 1; i < L.n; i++) if (edgeDist(L.x[i], L.z[i]) > 0) len += L.s[i] - L.s[i - 1]; } const stops = R.ev.filter(e => !e.pass && edgeDist(e.px, e.pz) > 60).length;
  if (len < 100 || (ROAD.has(r.mode) && (stops < 3 || len < 900))) { if (len > 0) gone.push(`${r.id} (${stops} stops, ${len | 0} m inside)`); return; }
  r.legs.forEach((l, k) => {
    const L = R.legs[k], n = L.n, keep = new Uint8Array(n), near = (i) => edgeDist(L.x[i], L.z[i]) > -(T + 80); keep[0] = keep[n - 1] = 1; for (let i = 0; i < n; i++) if (near(i) || (!L.closed && (L.s[i] < T + 80 || L.s[i] > L.len - T - 80))) { keep[i] = 1; if (i) keep[i - 1] = 1; if (i < n - 1) keep[i + 1] = 1; }
    const o = Y.length, cut = []; let p = -9, px = 0, pz = 0; for (let i = 0; i < n; i++) { if (!keep[i]) continue; const x = Math.round(L.x[i] * 100), z = Math.round(L.z[i] * 100); if (p !== i - 1) { cut.push([Y.length - o, x, z, +L.s[i].toFixed(2)]); D.push(0, 0); } else D.push(x - px, z - pz); px = x; pz = z; p = i; Y.push(Math.round(L.y[i] * 100)); K.push(L.f[i]); }
    l.o = o; l.n = Y.length - o; l.cut = cut; delete l.base; l.sig = (l.sig || []).filter(g => { const q = L.at(g[0], {}); return edgeDist(q.x, q.z) > -60; });
  }); delete r.stops; out.push(r);
});
const inn = (x, z) => edgeDist(x, z) > 60; h.meta.routes = out; h.meta.plats = h.meta.plats.filter(p => p.some(q => inn(...q))); h.meta.access = h.meta.access.filter(a => inn(a[2], a[3])); h.meta.cropped = true;
const body = [], arr = {}; let off = 0; for (const [k, t, a] of [['y', 'i16', Int16Array.from(Y)], ['d', 'i16', Int16Array.from(D)], ['f', 'u8', Uint8Array.from(K)]]) { const u = Buffer.from(a.buffer), pad = (4 - u.length % 4) % 4; arr[k] = [t, off, a.length]; body.push(u, Buffer.alloc(pad)); off += u.length + pad; }
if (D.some(v => Math.abs(v) > 32767)) throw new Error('step too long'); let j = Buffer.from(JSON.stringify({ meta: h.meta, arrays: arr })); j = Buffer.concat([j, Buffer.alloc((8 - (4 + j.length) % 8) % 8, 32)]); const n = Buffer.alloc(4); n.writeUInt32LE(j.length); const bin = zlib.gzipSync(Buffer.concat([n, j, ...body]), { level: 9 }); 
// the timetable must not have moved
const cr = await loadNet({ loadPack: async () => ({ meta: JSON.parse(JSON.stringify(h.meta)), y: Int16Array.from(Y), d: Int16Array.from(D), f: Uint8Array.from(K) }) }); let worst = 0; for (const q of cr) { const a = full.find(r => r.id === q.id); if (a.ev.length !== q.ev.length || a.n !== q.n) throw new Error(q.id + ': events differ'); worst = Math.max(worst, Math.abs(a.period - q.period)); q.ev.forEach((e, i) => { const f = a.ev[i]; worst = Math.max(worst, Math.abs(e.a - f.a), Math.abs(e.d - f.d), Math.abs(e.s - f.s)); if (!!e.turn !== !!f.turn) throw new Error(q.id + ': turn differs'); }); }
if (worst > 0.5) throw new Error('timetable moved by ' + worst); fs.writeFileSync(F, bin); console.log(`routes ${full.length} -> ${out.length}, points ${was} -> ${Y.length}, ${fs.statSync(F).size >> 10} KB, timetable moved ${worst.toFixed(2)} s at most\nkept: ${out.map(r => r.id).join(' ')}\nonly touched a corner, dropped: ${gone.join(', ')}`);
