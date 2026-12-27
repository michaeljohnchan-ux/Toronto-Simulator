import * as THREE from 'three';
import { makeMaterials } from './materials.js';
import { LENS, PEDLENS } from './models_poles.js';
import { phaseAt } from './signals.js';
import { Pages } from '../../core/ranges.js';
/** Street furniture. public/data/furniture/<tile>.bin (placement, pipeline/build_furniture.py) -> worker.js merges models into cells:
 *  128 m cells (far, mid) -> 32 m (near); one solid material for everything + glass, netting, wires, signal lenses. */
export const order = 45;
const TILE = 1024, TAU = Math.PI * 2;
export default async function create(ctx) {
  const { scene, camera, env } = ctx, M = makeMaterials(ctx), group = new THREE.Group(); group.name = 'furniture'; scene.add(group);
  const types = await ctx.loadJSON('data/furniture/types.json'); if (!types) { console.warn('furniture: data missing'); return {}; }
  const T = Object.fromEntries(types.types.map((n, i) => [n, i])), SG = new Map(((await ctx.loadJSON('data/furniture/signals.json'))?.signals || []).map(s => [s.id, s]));
  const W = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), wait = new Map(); let rid = 0, inflight = 0; W.onmessage = ({ data }) => { inflight--; const f = wait.get(data.id); wait.delete(data.id); f?.(data.r); }; W.onerror = (e) => console.error('furniture worker', e.message); W.postMessage({ cmd: 'init', types: types.types });
  const ask = (m) => new Promise(r => { m.id = ++rid; inflight++; wait.set(m.id, r); W.postMessage(m); });
  const live = new Map(); let sigDirty = false, haloDirty = false;

  // ---- geometry upload
  // all cells share a few big buffers per material (core/ranges.js): one draw call each, every cell culled on its own
  const pool = { solid: new Pages(ctx, group, M.solid, { name: 'furn-solid', verts: 240000, indices: 420000, cast: true }), glass: new Pages(ctx, group, M.glass, { name: 'furn-glass', verts: 12000, indices: 20000, renderOrder: 4 }), mesh: new Pages(ctx, group, M.mesh, { name: 'furn-net', verts: 12000, indices: 20000, renderOrder: 4 }), wire: new Pages(ctx, group, M.wire, { name: 'furn-wire', verts: 30000, indices: 90000, receive: false, renderOrder: 5 }) };
  const piece = (k, g, x, z) => pool[k].add(k === 'wire' ? { position: [g.p, 3], normal: [g.t, 4, true], aT: [g.t, 4, true], aW: [g.a, 4, true] } : { position: [g.p, 3], normal: [g.n, 4, true], aC: [g.c, 4, true], aP: [g.a, 4, true], aU: [g.u, 2] }, g.i, { x, y: 0, z }, new THREE.Box3(new THREE.Vector3(x + g.x0, g.y0, z + g.z0), new THREE.Vector3(x + g.x1, g.y1, z + g.z1)), { main: false, shadow: false });
  /** a built cell: show(on) for the camera; shade 0 none, 1 all cascades, 2 only the far ones (its detailed children do the near ones) */
  const cell = (r, x, z, q) => { const L = []; if (r) for (const k in r) { const e = piece(k, r[k], x, z); e.solid = k === 'solid'; L.push(e); } return { L, set(on, shade) { for (const e of L) { e.main = on; e.shadow = e.solid && shade > 0; e.after = shade === 2 ? 30 : 0; e.reach = q < 2 ? 80 : 1e9; } }, free() { for (const e of L) pool[e.P.m.name === 'furn-solid' ? 'solid' : e.P.m.name === 'furn-glass' ? 'glass' : e.P.m.name === 'furn-net' ? 'mesh' : 'wire'].remove(e); L.length = 0; } }; };
  const kill = (o) => { o?.free(); };

  // ---- tiles
  const BIG = new Set(['tower', 'crane', 'mast', 'lamp_highmast'].map(n => T[n]));
  async function load(tx, tz, signal, lod) {
    const p = await ctx.loadPack(`data/furniture/${tx}_${tz}.bin`, signal); if (!p) return { k: null, nodes: [] };
    const big = lod === 1, n = p.t.length, G = p.g.length / 5, N = n + G, ox = tx * TILE, oz = tz * TILE, k = `${tx}_${tz}${big ? 'b' : ''}#${++rid}`; await ctx.terrain.load(tx, tz);
    if (G) { const need = new Set(); for (let i = 0; i < G; i++) need.add(Math.floor(tx + p.g[i * 5] / 16 / TILE) + ',' + Math.floor(tz + p.g[i * 5 + 1] / 16 / TILE)); await Promise.all([...need].map(q => ctx.terrain.load(...q.split(',').map(Number)))); }
    if (signal.aborted) return { k: null, nodes: [] };
    // poles (all items + ghosts) as flat arrays for the wires
    const ax = new Float32Array(N), ay = new Float32Array(N), az = new Float32Array(N), ar = new Float32Array(N), av = new Uint8Array(N), as = new Uint8Array(N), at = new Uint8Array(N), H = ctx.heightAt, hasEx = ctx.exclusions.list.length > 0; let last = 0; for (const a of p.wa) if (a < n && p.t[a] === T.tower) last = T.tower;
    for (let i = 0; i < n; i++) { const x = p.x[i] / 64, z = p.z[i] / 64, X = x + ox, Z = z + oz; ax[i] = x; az[i] = z; at[i] = p.t[i]; av[i] = p.v[i]; as[i] = p.s[i]; ar[i] = p.r[i] / 256 * TAU; ay[i] = big && !BIG.has(p.t[i]) || hasEx && ctx.exclusions.has('furniture', X, Z) ? -999 : H(X, Z) + p.d[i] * 0.1; }
    for (let i = 0; i < G; i++) { const j = n + i, x = p.g[i * 5] / 16, z = p.g[i * 5 + 1] / 16; ax[j] = x; az[j] = z; ar[j] = p.g[i * 5 + 2] / 256 * TAU; as[j] = p.g[i * 5 + 3]; at[j] = T.hydro_pole; ay[j] = H(x + ox, z + oz) + p.g[i * 5 + 4] * 0.1; }
    for (let i = 0; i < p.wa.length; i++) if (p.wb[i] >= n) { at[p.wb[i]] = at[p.wa[i]]; av[p.wb[i]] = av[p.wa[i]]; }
    const d = { t: p.t.slice(), v: p.v.slice(), s: p.s.slice(), r: ar.slice(0, n), x: ax.slice(0, n), y: ay.slice(0, n), z: az.slice(0, n), ax, ay, az, ar, av, as, at, wa: p.wa.slice(), wb: p.wb.slice(), pi: p.pi.slice(), pd: p.pd.slice(), w: p.w.slice(), wk: p.wk.slice(), ws: p.ws.slice(), heads: null, pn: null }, h = { k, tx, tz, big, ox, oz, nodes: [], wires: [], lens: null, sig: [], cx: ox + 512, cz: oz + 512, lk: 'furn:' + k };
    if (!big) {
      // signal heads
      const heads = [], L = []; let q = 0; for (let s = 0; s < p.si.length; s++) { const S = SG.get(p.si[s]); const e = { S, id: p.si[s], a: L.length, b: 0 }; for (let c = 0; c < p.sn[s]; c++, q++) { const i = p.hp[q]; if (ay[i] < -900) continue; const kd = p.hk[q], fr = p.hy[q] / 256 * TAU, arr = p.hr[q] / 256 * TAU, l = p.hl[q] / 10; heads.push({ x: ax[i], y: ay[i], z: az[i], k: kd, fr, ar: arr, l });
          const fx = Math.sin(fr), fz = Math.cos(fr); if (kd < 2) { const Lq = Math.max(0.5, Math.round(l * 2) / 2), x = ax[i] + Math.sin(arr) * Lq + ox, z = az[i] + Math.cos(arr) * Lq + oz; LENS.forEach(([y, r], m) => L.push([x + fx * 0.118, ay[i] + y, z + fz * 0.118, fr, m, r, p.ha[q]])); } else PEDLENS.forEach(([y, w], m) => L.push([ax[i] + ox + fx * 0.36, ay[i] + y, az[i] + oz + fz * 0.36, fr, 3 + m, w / 2, p.ha[q]])); } e.b = L.length; if (S) h.sig.push(e); }
      d.heads = heads; h.lens = L; sigDirty = true;
      // fences and walls -> 2.4 m panels at their own height
      const pn = []; let o = 0; for (let i = 0; i < p.lk.length; i++) { const m = p.ln[i]; for (let j = 0; j < m - 1; j++) { const a = (o + j) * 2, x0 = p.lp[a] / 16, z0 = p.lp[a + 1] / 16, x1 = p.lp[a + 2] / 16, z1 = p.lp[a + 3] / 16, l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.25) continue; const c = Math.max(1, Math.round(l / 2.4)), yaw = Math.atan2(-(z1 - z0), x1 - x0); for (let u = 0; u < c; u++) { const f = (u + 0.5) / c, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f; if (hasEx && ctx.exclusions.has('furniture', x + ox, z + oz)) continue; pn.push(x, H(x + ox, z + oz), z, yaw, l / c, p.lk[i], Math.max(4, p.lh[i]) / 10); } } o += m; } d.pn = new Float32Array(pn); for (let i = 6; i < pn.length; i += 7) d.pn[i] = Math.round(pn[i] * 5) / 5;
      lamps(h, p, n, ax, ay, az, ar); solids(h, p, n, ax, ay, az, ar);
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) h.nodes.push({ h, x0: i * 128, z0: j * 128, size: 128, far: N0(h, 2, i * 128, j * 128, 128), mid: null, sub: null }); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) h.wires.push({ x0: i * 256, z0: j * 256, size: 256, m: null, st: 0 });
    } else { let any = 0; for (let i = 0; i < n; i++) any |= BIG.has(p.t[i]); if (!any) return { k: null, nodes: [] }; h.nodes.push({ h, x0: 0, z0: 0, size: TILE, far: N0(h, 2, 0, 0, TILE), mid: null, sub: null }); }
    if (last) h.wires.push({ x0: 0, z0: 0, size: TILE, big: true, m: null, st: 0 });
    W.postMessage({ cmd: 'tile', k, d }, [d.t.buffer, d.v.buffer, d.s.buffer, d.r.buffer, d.x.buffer, d.y.buffer, d.z.buffer]); live.set(k, h); return h;
  }
  const N0 = (h, q, x0, z0, size) => ({ h, q, x0, z0, size, st: 0, o: null });
  const freeNode = (n) => { if (!n) return; n.dead = true; kill(n.o); n.o = null; }, freeSub = (c) => { c.sub?.forEach(s => { freeNode(s.near); freeNode(s.mid); }); c.sub = null; }, freeCell = (c) => { freeNode(c.far); freeNode(c.mid); freeSub(c); };
  function unload(h) { if (!h.k) return; live.delete(h.k); h.nodes.forEach(freeCell); h.wires.forEach(w => { w.dead = true; kill(w.m); }); W.postMessage({ cmd: 'drop', k: h.k }); ctx.services.get('lighting')?.removeKey?.(h.lk); ctx.collision.removeKey(h.lk); sigDirty = haloDirty = true; }

  // ---- lights for the lighting service (night downlights at the real heads)
  const LH = { lamp_cobra: [8.0, 2.3], lamp_cobra2: [10.8, 2.5], lamp_acorn: [3.8, 0, 1], lamp_twin: [4.1, 0, 1], lamp_led: [9.9, 2.6], lamp_quay: [9.0, 2.2], lamp_lot: [7.5, 0.7], lamp_path: [3.8, 0, 1], lamp_highmast: [29, 0], lamp_field: [17, 0.4], hydro_pole: [7.5, 2.3], sig_pole: [9.2, 2.6], tram_pole: [8.6, 2.4] }, LT = []; for (const n in LH) LT[T[n]] = [n, ...LH[n]];
  function lamps(h, p, n, ax, ay, az, ar) {
    const a = []; for (let i = 0; i < n; i++) { const e = LT[p.t[i]]; if (!e || ay[i] < -900) continue; const v = p.v[i], nm = e[0]; if ((nm === 'hydro_pole' || nm === 'sig_pole' || nm === 'tram_pole') && !(v & 1)) continue; const led = nm === 'hydro_pole' ? v & 4 : nm === 'sig_pole' || nm === 'tram_pole' ? v & 2 : nm === 'lamp_led' || nm === 'lamp_quay' || nm === 'lamp_highmast' || nm === 'lamp_field' || v & 1;
      const y = nm === 'lamp_cobra' && v & 2 ? 9.7 : e[1], I = nm === 'lamp_highmast' ? 1400 : nm === 'lamp_field' ? 500 : e[3] ? 30 : 150, R = nm === 'lamp_highmast' ? 85 : nm === 'lamp_field' ? 50 : e[3] ? 15 : 28; a.push(ax[i] + h.ox + Math.sin(ar[i]) * e[2], ay[i] + y - 0.15, az[i] + h.oz + Math.cos(ar[i]) * e[2], I, I * (led ? 0.8 : 0.52), I * (led ? 0.58 : 0.2), R, e[3] ? 0 : 2); }
    h.halo = a; haloDirty = true; if (a.length) ctx.services.when('lighting').then(s => { if (live.has(h.k)) s.addLights?.(h.lk, new Float32Array(a)); });
  }
  const SOL = { shelter: 0, cabinet: [0.65, 0.35, 1.3], news_corral: [1.2, 0.3, 1.25], foodtruck: [3.3, 1.1, 2.9], hotdog: [1, 0.45, 1.2], mailbox: [0.3, 0.27, 1.2], community_mail: [0.9, 0.3, 1.6], bin_astral: [0.52, 0.32, 1.35], poster_col: [0.36, 0.36, 2.2], info_totem: [0.4, 0.1, 2.4], planter: [0.6, 0.45, 0.65], tower: [0.6, 0.6, 30], crane: [3, 3, 40], picnic: [0.95, 0.8, 0.78], bikeshare: 1, vending: [0.46, 0.4, 1.85], paystation: [0.18, 0.15, 1.6], hydrant: [0.15, 0.15, 0.8], bench: (v) => [v ? 0.48 : 0.88, 0.26, 0.46], bench_park: [0.9, 0.3, 0.46], patio: [2.2, 0.85, 0.78], news_box: [0.26, 0.23, 1.1], dropbox: [0.32, 0.28, 1.35], bin_park: [0.33, 0.37, 1.05], bollard: [0.09, 0.09, 0.9], fountain: [0.2, 0.2, 0.9], tt_table: [0.78, 1.38, 0.78], bbq: [0.3, 0.3, 0.75], charger: [0.23, 0.16, 1.75], barrel: [0.26, 0.26, 1] }; for (const k of ['lamp_cobra', 'lamp_acorn', 'lamp_twin', 'lamp_led', 'lamp_quay', 'lamp_lot', 'hydro_pole', 'sig_pole', 'tram_pole', 'plain_pole']) SOL[k] = [0.15, 0.15, 8];
  const ST = []; for (const n in SOL) ST[T[n]] = SOL[n];
  function solids(h, p, n, ax, ay, az, ar) {
    const out = []; for (let i = 0; i < n; i++) { const s = ST[p.t[i]]; if (s === undefined || ay[i] < -900) continue; const c = Math.cos(ar[i]), e = Math.sin(ar[i]), X = ax[i] + h.ox, Z = az[i] + h.oz, y = ay[i], box = (x, z, a, b, H2) => out.push({ y0: y - 0.5, y1: y + H2, poly: [[-a, -b], [a, -b], [a, b], [-a, b]].map(([u, v]) => { u += x; v += z; return [X + u * c + v * e, Z - u * e + v * c]; }) });
      if (s === 0) { const L = p.s[i] / 20, D = p.v[i] & 2 ? 0.57 : 0.82; box(0, -D, L, 0.06, 2.6); box(-L, 0, 0.06, D, 2.6); box(L, 0, 0.09, D, 2.6); } else if (s === 1) box(0, 0, p.s[i] * 0.39, 0.4, 0.9); else { const b = typeof s === 'function' ? s(p.v[i]) : s; box(0, 0, b[0], b[1], b[2]); } }
    if (out.length) ctx.collision.addSolids(h.lk, out);
  }

  // ---- traffic-signal lenses: one instanced quad mesh, state refreshed 5 x per second
  const lg = new THREE.InstancedBufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); lg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); lg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); lg.setIndex([0, 1, 2, 0, 2, 3]); lg.instanceCount = 0; const lens = new THREE.Mesh(lg, M.lens); lens.frustumCulled = false; group.add(lens); let act = [], iS = null, lo = new THREE.Vector3();
  function rebuildLens() {
    sigDirty = false; act = []; const P = [], K = [], cx = camera.position.x, cz = camera.position.z; lo.set(Math.round(cx / 64) * 64, 0, Math.round(cz / 64) * 64); for (const h of live.values()) for (const e of h.sig) { if (e.S && Math.hypot(e.S.x - cx, e.S.z - cz) > 520) continue; const a = K.length / 3; for (let i = e.a; i < e.b; i++) { const l = h.lens[i]; P.push(l[0] - lo.x, l[1], l[2] - lo.z, l[3]); K.push(l[4], l[5], l[6]); } act.push({ e, a, b: K.length / 3 }); }
    lens.position.copy(lo); lens.updateMatrixWorld(); lg.dispose(); lg.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); lg.setAttribute('iK', new THREE.InstancedBufferAttribute(new Float32Array(K), 3)); iS = new THREE.InstancedBufferAttribute(new Float32Array(K.length / 3), 1); lg.setAttribute('iS', iS); lg.instanceCount = K.length / 3; lg._maxInstanceCount = undefined; lensState();
  }
  function lensState() {
    const t = env.uniforms.uTime.value, road = ctx.services.get('roads'), K = lg.attributes.iK?.array; if (!K) return; const blink = Math.floor(t * 2) % 2;
    for (const { e, a, b } of act) { const S = e.S, r = road?.signalState?.(e.id), ph = r && r.phase !== undefined ? r : phaseAt(S, t); for (let i = a; i < b; i++) { const k = K[i * 3], A = S.arms[K[i * 3 + 2]]; if (!A) continue; let v = 0; if (k < 2.5) { let s = r && r[K[i * 3 + 2]] !== undefined ? r[K[i * 3 + 2]] : A.p === ph.phase ? ph.state : 'r'; if (typeof s === 'number') s = 'ryg'[s]; v = s === 'ryg'[k] ? 1 : 0; } else { const walk = A.p !== ph.phase && ph.state === 'g', f = Math.min(20, Math.max(8, Math.round(A.w * 2 / 1.1))), fl = walk && ph.left <= f; v = k < 3.5 ? (walk && !fl ? 1 : fl ? (blink ? 2 : 0) : 2) : fl ? Math.max(1, Math.ceil(ph.left)) : 0; } iS.array[i] = v; } } iS.needsUpdate = true;
  }

  // ---- halos: lamp heads seen from any side, out to where the lighting module's city-wide lamp sprites fade in (450-800 m)
  let halo = null; const hu = { uFade: { value: 0 }, uH: { value: 540 } };
  function rebuildHalo() {
    haloDirty = false; const P = [], C = []; for (const h of live.values()) if (h.halo) for (let i = 0; i < h.halo.length; i += 8) { const a = h.halo; P.push(a[i], a[i + 1], a[i + 2], a[i + 7]); const m = a[i + 3], b = m > 400 ? 3.5 : m < 60 ? 0.75 : 1; C.push(b, b * a[i + 4] / m, b * a[i + 5] / m); }
    if (!halo) { const L = ctx.services.get('lighting'), fog = L?.glslFog?.includes('tsFogT') ? L.glslFog : 'float tsFogT(vec3 a,vec3 b){ return exp(-distance(a,b)*.0002); }'; halo = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ name: 'lampHalo', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...(L?.uniforms || {}), ...hu },
      vertexShader: `attribute vec4 aL; attribute vec3 aH; varying vec3 vC; uniform float uFade,uH; ${fog}
        void main(){ vec3 p=aL.xyz; vec3 t=cameraPosition-p; float d=length(t); p+=t/d*.4; vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; float px=uH*projectionMatrix[1][1]*.5/max(d,1.); float s=clamp(1.9*px,3.,uH*.16); float up=aL.w>.5?mix(1.,.4,smoothstep(-.05,.45,t.y/d)):1.; vC=aH*uFade*up*(1.-smoothstep(450.,800.,d))*mix(.5,1.1,smoothstep(12.,140.,d))*tsFogT(cameraPosition,p); gl_PointSize=s; if(vC.r<.003) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: 'varying vec3 vC; void main(){ float r=length(gl_PointCoord*2.-1.); if(r>1.) discard; float a=1.-r; gl_FragColor=vec4(vC*(.35*a*a+4.*exp(-r*r*70.)),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); halo.name = 'lampHalo'; halo.frustumCulled = false; halo.renderOrder = 1099; group.add(halo); }
    halo.geometry.dispose(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P.length / 4 * 3), 3)); g.setAttribute('aL', new THREE.BufferAttribute(new Float32Array(P), 4)); g.setAttribute('aH', new THREE.BufferAttribute(new Float32Array(C), 3)); halo.geometry = g;
  }

  // ---- level of detail
  const jobs = []; const dist = (h, n, x, z) => { const a = h.ox + n.x0, b = h.oz + n.z0; return Math.hypot(Math.max(a - x, 0, x - a - n.size), Math.max(b - z, 0, z - b - n.size)); };
  function request(n, d) { if (n.st) return; jobs.push([d, n]); }
  function start(n) { n.st = 1; const h = n.h; ask({ cmd: 'node', k: h.k, q: n.q, x0: n.x0, z0: n.z0, size: n.size, big: h.big }).then(r => { if (n.dead) return; pend.push(() => { if (!n.dead) { n.o = cell(r, h.ox + n.x0, h.oz + n.z0, h.big ? 3 : n.q); n.st = 2; } }); }); }
  const pend = [], need = (n, d) => { if (n.st === 2) return true; request(n, d); return false; };
  /** a 128 m cell: simple shapes from afar, everything at medium detail nearby, 32 m pieces in full detail around the camera. The simple shapes stay to cast the far shadows. */
  function visit(c, x, z, sc) {
    const h = c.h, d = dist(h, c, x, z), base = need(c.far, d - 30); let near = false, mid = false; if (h.big) { if (base) c.far.o.set(true, 0); return; }
    const R1 = 140 * sc, R0 = 34 * sc; if (d < R1 * (c.mid ? 1.12 : 1)) mid = need(c.mid ||= N0(h, 1, c.x0, c.z0, 128), d); else if (c.mid) { freeNode(c.mid); c.mid = null; }
    if (d < R0 * (c.sub ? 1.3 : 1)) { if (!c.sub) { c.sub = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) c.sub.push({ x0: c.x0 + i * 32, z0: c.z0 + j * 32, size: 32, near: null, mid: N0(h, 1, c.x0 + i * 32, c.z0 + j * 32, 32), on: false }); }
      near = true; for (const s of c.sub) { const e = dist(h, s, x, z), w = e < R0 * (s.on ? 1.15 : 1); if (w) { const ok = need(s.near ||= N0(h, 0, s.x0, s.z0, 32), e + 5); s.on = ok; if (!ok && !need(s.mid, e + 20)) near = false; } else { s.on = false; if (s.near && e > R0 * 1.6) { freeNode(s.near); s.near = null; } if (!need(s.mid, e + 20)) near = false; } } }
    else if (c.sub) freeSub(c);
    if (c.sub) for (const s of c.sub) { s.near?.o?.set(near && s.on, near && s.on ? 1 : 0); s.mid.o?.set(near && !s.on, near && !s.on ? 1 : 0); } c.mid?.o?.set(mid && !near, mid && !near ? 1 : 0); c.far.o?.set(!near && !mid, near || mid ? 2 : 1);
  }
  ctx.tiles.layer({ name: 'furniture', lods: [{ radius: 900, load }, { radius: 4500, load }], unload });
  const lp = new THREE.Vector3(1e9, 0, 0); let fr = 0, ls = 0; const born = performance.now(); const api = { busy: true, stats: () => ({ live: live.size, act: act.length, lens: lg.instanceCount, inflight }), update(dt) {
    fr++; const p = camera.position; M.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / ctx.renderer.domElement.height;
    for (let i = 0; i < 3 && pend.length; i++) pend.shift()(); hu.uFade.value = THREE.MathUtils.smoothstep(env.night, 0.3, 0.6); hu.uH.value = ctx.renderer.domElement.height; if (haloDirty && env.night > 0.25) rebuildHalo(); if (halo) halo.visible = env.night > 0.3;
    if (fr % (jobs.length ? 2 : 6) === 1) { const sc = Math.max(0.7, ctx.quality.viewScale), up = Math.max(0, p.y - ctx.heightAt(p.x, p.z) - 12); jobs.length = 0; for (const h of live.values()) { for (const n of h.nodes) visit(n, p.x, p.z, sc * Math.max(0.05, 1 - up / 260)); for (const w of h.wires) { const d = dist(h, w, p.x, p.z), R = w.big ? 3500 * sc : Math.max(0, 420 * sc - up); if (d < R && !w.st && inflight < 6) { w.st = 1; ask({ cmd: 'wires', k: h.k, x0: w.x0, z0: w.z0, size: w.size, big: w.big }).then(r => { if (!w.dead) { w.m = r ? cell({ wire: r }, h.ox + w.x0, h.oz + w.z0, 0) : null; w.st = 2; } }); } w.m?.set(d < R, 0); if (w.st === 2 && w.m && !w.big && d > R * 2.5 + 200) { kill(w.m); w.m = null; w.st = 0; } } }
      jobs.sort((a, b) => a[0] - b[0]); for (const j of jobs) { if (inflight >= 16) break; start(j[1]); } api.busy = jobs.length > 0 || inflight > 0 || pend.length > 0 || (!live.size && performance.now() - born < 15000); if (sigDirty || Math.hypot(p.x - lp.x, p.z - lp.z) > 90) { lp.copy(p); rebuildLens(); } }
    if ((ls += dt) > 0.2) { ls = 0; lensState(); }
  } }; ctx.events.on('teleport', () => { sigDirty = true; }); return api;
}
