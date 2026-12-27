#!/usr/bin/env node
/* Is a streetcar track on a raised way (15 cm, like the curb) or level with the street? One answer per stretch and for both rails, so that nothing hops.
   node pipeline/track_levels.mjs     needs RAW/tram_lines.json (tram_lines.py) and the ground tiles of a first build; writes RAW/track_levels.json: per track the raised stretches [from, to] in metres.
   Then build the ground tiles again (build_ground_tracks.finish lays the bed and its ramps accordingly). The raw samples are kept in RAW/track_levels_raw.json; --fresh takes them again. */
import fs from 'fs'; import path from 'path'; const ROOT = path.resolve(import.meta.dirname, '..'), RAW = process.env.TOSIM_RAW || fs.readFileSync(ROOT + '/pipeline/common.py', 'utf8').match(/"TOSIM_RAW", "([^"]+)"/)?.[1]; if (!RAW) throw Error('set TOSIM_RAW');
const LINES = JSON.parse(fs.readFileSync(RAW + '/tram_lines.json', 'utf8')), F = RAW + '/track_levels_raw.json', STEP = .5, MIN = 28, SIDE = 2.4, tag = LINES.length + ':' + LINES.reduce((a, l) => a + l.length, 0);
const at = (l) => { const L = [0]; for (let i = 1; i < l.length; i++) L.push(L[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); const n = Math.max(1, Math.round(L.at(-1) / STEP)), out = []; let j = 0; for (let k = 0; k <= n; k++) { const s = L.at(-1) * k / n; while (j < l.length - 2 && L[j + 1] < s) j++; const d = L[j + 1] - L[j] || 1, t = (s - L[j]) / d; out.push([l[j][0] + (l[j + 1][0] - l[j][0]) * t, l[j][1] + (l[j + 1][1] - l[j][1]) * t, (l[j + 1][0] - l[j][0]) / d, (l[j + 1][1] - l[j][1]) / d, s]); } return out; };
const P = LINES.map(at); let U = !process.argv.includes('--fresh') && fs.existsSync(F) ? JSON.parse(fs.readFileSync(F, 'utf8')) : null; if (U?.tag !== tag) U = null;
if (!U) {
  const { world } = await import('../tools/traffic-world.mjs'), W = await world({ drawn: true, only: 'ground' }); for (let a = -2; a <= 2; a++) for (let b = -4; b <= 0; b++) await W.tile(a, b);
  const OFF = [-1.1, -.55, 0, .55, 1.1]; U = { tag, up: P.map(l => l.map(p => { let n = 0; for (const o of OFF) if (W.code(p[0] - p[3] * o, p[1] + p[2] * o) === 36) n++; return n; }).join('')) }; fs.writeFileSync(F, JSON.stringify(U));
}
const up = P.map((l, i) => Uint8Array.from(U.up[i], c => +c === 5 ? 1 : 0)), key = (x, z) => Math.floor(x / 4) * 100003 + Math.floor(z / 4), G = new Map(); P.forEach((l, i) => l.forEach((p, j) => { const k = key(p[0], p[1]); if (!G.has(k)) G.set(k, []); G.get(k).push([i, j]); }));
const runs = (u, v) => { const r = []; let s = -1; for (let j = 0; j <= u.length; j++) { const on = j < u.length && u[j] === v; if (on && s < 0) s = j; if (!on && s >= 0) { r.push([s, j - 1]); s = -1; } } return r; };
let ch = 1, round = 0; while (ch && round++ < 60) { ch = 0;
  up.forEach((u, i) => { for (const [a, b] of runs(u, 1)) if ((b - a) * STEP < MIN) { u.fill(0, a, b + 1); ch++; } });
  P.forEach((l, i) => l.forEach((p, j) => { if (!up[i][j]) return; const X = Math.floor(p[0] / 4), Z = Math.floor(p[1] / 4); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [m, n] of G.get((X + a) * 100003 + Z + b) || []) if (m !== i && !up[m][n] && Math.hypot(P[m][n][0] - p[0], P[m][n][1] - p[1]) < SIDE) { up[i][j] = 0; ch++; return; } })); }
const out = P.map((l, i) => runs(up[i], 1).map(([a, b]) => [+l[a][4].toFixed(2), +l[b][4].toFixed(2)])); fs.writeFileSync(RAW + '/track_levels.json', JSON.stringify(out));
console.log('raised stretches', out.reduce((a, l) => a + l.length, 0), 'km', (out.flat().reduce((a, [x, y]) => a + y - x, 0) / 1000).toFixed(1), 'rounds', round);
