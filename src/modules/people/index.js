// People. MakeHuman (CC0) bodies and clothes, CMU motion capture; see docs/credits/people.json. Debug: ?people=lineup|items|itemwalk[&row=x,z,heading] | off
import * as THREE from 'three';
import { open } from './body.js';
import { makeMaterials, textureArray, Crowd, FXF, FXV, BIAS } from './render.js';
import { COMBOS, Items, itemMaterials, choose, equip } from './items.js';
import { colours } from './looks.js';
import { Graph } from './graph.js';
import { Sim } from './sim.js';
import { Rig, split } from './avatar.js';
export const order = 50;
const KITS = [{ R: 'paper' }, { L: 'plastic' }, { R: 'grocery' }, { R: 'cup', L: 'paper' }, { armR: 'tote' }, { armL: 'handbag' }, { R: 'briefcase' }, { L: 'phone' }, { R: 'umbrella', L: 'plastic' }, { R: 'suitcase' }, { R: 'pizza' }, { R: 'board', back: 'pack' }, { R: 'paper', L: 'paper' }, { L: 'cup', armR: 'tote' }];     // for the line-up
const CAP = 460, LOD = [2.6, 9, 24, 62];
export default async function create(ctx) {
  const mode = ctx.params.get('people'); if (mode === 'off') return {};
  const G = new Graph(ctx), P = await ctx.loadPack('models/people/people.bin'); if (!P) { console.warn('people: no asset pack'); return {}; }
  const still = mode === 'lineup' || mode === 'items' || mode === 'itemwalk'; let walks = still; const paths = () => { if (walks || !ctx.options.npcs) return; walks = true; ctx.tiles.layer({ name: 'people', priority: -390, lods: [{ radius: 260, load: (tx, tz, s) => G.load(tx, tz, s) }], unload: (t) => t && G.unload(t) }); }; paths();      // where they walk is only fetched once somebody does
  const B = open(P), rnd = ctx.util.rng(20260621), ly = B.m.layers, hi = ctx.quality.people > 200;
  const W = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), ask = (m) => new Promise((ok, no) => { W.onmessage = (e) => ok(e.data); W.onerror = (e) => no(new Error('people worker: ' + e.message)); W.postMessage(m); });
  const first = ask({ pack: P, combos: COMBOS }).then(async ({ bake, back }) => [bake, back, await ask({ season: ctx.env.season, seed: 77 })]);
  const [cloth, weave, hair, skin] = await Promise.all([textureArray(ctx, 'cloth', ly.cloth, 1024, 1024, true, hi ? 1 : .5), textureArray(ctx, 'weave', ly.cloth, 512, 512, false, hi ? 1 : .5), textureArray(ctx, 'hair', ly.hair, 1024, 1024, true, hi ? 1 : .5), textureArray(ctx, 'skin', ly.skin, 2048, 1024, true)]);
  const [bake, back, look0] = await first; { const t = bake.tex = new THREE.DataTexture(bake.data, bake.W, bake.H, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; ctx.renderer.initTexture(t); /* whole, before the avatar asks for its one row: three would upload only that row, and everybody else would be invisible */ }
  const mats = makeMaterials(ctx, { cloth, weave, hair, skin }, bake), frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 1.2);
  const IM = itemMaterials(ctx, { uDith: mats.uni.uDith, uBones: mats.uni.uBones, uInst: mats.uni.uInst, uBoneSize: mats.uni.uBoneSize }, FXF, FXV, BIAS);
  let av = null, crowd = null, items = null, looks = [], season = null, building = false, slots = [];
  async function dress(s, made) {
    building = true; const m = made || await ask({ season: s, seed: 77 });
    const geos = m.geos.map(l => l.map(g => { if (!g) return null; const G = new THREE.BufferGeometry(); for (const k in g.a) G.setAttribute(k, new THREE.BufferAttribute(...g.a[k])); G.setIndex(new THREE.BufferAttribute(g.index, 1)); G.userData.lods = g.lods; return G; }));
    while (sim.list.length) sim.kill(sim.list.length - 1); items?.dispose(); crowd?.dispose(); looks = m.looks; crowd = new Crowd(ctx, mats, geos, CAP); items = new Items(ctx, crowd, IM, B, back); slots = Array.from({ length: CAP }, (_, i) => CAP - 1 - i); sim.warm = 40; season = s; if (av) av.a = null; building = false;
  }
  const api = {
    cap: CAP, get limit() { return !ctx.options.npcs && !still ? 0 : Math.min(CAP - 4, ctx.quality.people || 140); }, get R() { const n = ctx.quality.people || 140; return n < 100 ? 65 : n < 200 ? 85 : n < 300 ? 110 : 140; },
    visible: (x, y, z) => { sph.center.set(x, y, z); return frustum.intersectsSphere(sph); },
    /** kind: casual | biz | jog | kid | rain. from: kind of shop they come out of. rail: a traveller. bare: nothing in the hands (avatar, line-up) */
    make(kind, from, rail, bare) {
      if (!slots.length) return null; const rain = kind === 'rain'; if (rain) kind = 'casual'; const pool = []; looks.forEach((l, i) => { if (kind === 'kid' ? l.tags.has('kid') : l.tags.has(kind) && !l.tags.has('kid')) pool.push(i); }); if (!pool.length) looks.forEach((l, i) => { if (l.tags.has('casual') && !l.tags.has('kid')) pool.push(i); });
      const k = pool[Math.floor(rnd() * pool.length)], l = looks[k], i = slots.pop(), sc = .965 + rnd() * .07, coat = ctx.env.season === 'winter', c = ctx.camera.position;
      crowd.static(i, l.id, .92 + rnd() * .14, colours(l, rnd)); const a = { i, look: l, k, sc, hip: B.J(l.id, 0, 1) * sc, ph: rnd(), pv: 0, w: 0, lod: -2, cn: null, x: 0, y: 0, z: 0, h: 0, v: 0, vx: 0, vz: 0, dist: 0 };
      const h = bare ? '' : api.carry(a, choose(rnd, { kind, old: l.old, kid: kind === 'kid', female: !B.m.ids[l.id].sex, rain, from, rail: rail || Math.hypot(c.x - 515, c.z + 314) < 230 }));
      a.full = !!h && !/tote|strap/.test(h); if (!h) { a.gait = coat && rnd() < .35 ? 'walk+pocket' : rnd() < .75 ? 'walk' : 'walk2'; a.rest = coat && rnd() < .5 ? 'idle+pocket' : rnd() < .5 ? 'idle' : 'idle2'; } return a;
    },
    carry(a, k) { const h = equip(items, bake, a, k, rnd); if (h) { a.gait = 'walk+' + h; a.rest = 'idle+' + h; } return h; },
    fx(a, f, b = 0) { crowd.fx(a.i, f, b); },
    gone(a) { items.clear(a.i); crowd.show(a.i, a.k, -1); slots.push(a.i); },
    clip(a, name, now) { if (a.cn === name) return; const C = bake.clip[name]; if (!C) return; if (a.c && !now) { a.pv = a.c.row + a.ph * a.c.n; a.w = 1; } const walks = a.c?.travel && C.travel; a.c = C; a.cn = name; if (!walks) a.ph = C.travel ? 0 : rnd(); },
    draw(a, dt) {
      const C = a.c; a.ph = (a.ph + (C.travel ? a.v * dt / (C.travel * a.hip) : dt / C.dur)) % 1; if (a.w > 0) a.w = Math.max(0, a.w - dt * 3.2);
      const d = Math.hypot(a.dist, ctx.camera.position.y - a.y) / (ctx.quality.viewScale || 1), t = a.lod; let l = 0; while (l < 4 && d >= LOD[l]) l++; if (t >= 0 && l > t && d < LOD[t] * 1.12) l = t; if (l !== t) { a.lod = l; crowd.show(a.i, a.k, l); } items.show(a.i, d); if (a.pull) { const t = +(a.v > .25), n = a.tl + Math.max(-dt * 2, Math.min(dt * 2, t - a.tl)); if (n !== a.tl) items.tilt(a.i, a.tl = n); }
      crowd.pose(a.i, a.x, a.y, a.z, a.h, a.sc, (C.row + a.ph * C.n + .5) / bake.H, (a.pv + .5) / bake.H, a.w * a.w * (3 - 2 * a.w), a.sl);
    },
  };
  const sim = new Sim(ctx, G, rnd, api);
  ctx.events.on('teleport', () => { while (sim.list.length) sim.kill(sim.list.length - 1); sim.at = [1e9, 0]; sim.life.reset(); });
  // off in Settings: the streets are empty, only the player's own body stays
  ctx.events.on('options', (o) => { paths(); if (o.npcs) sim.warm = 40; else while (sim.list.length) sim.kill(sim.list.length - 1); });
  ctx.services.when('roads').then((R) => R.addObstacles?.((add) => { for (const a of sim.list) if ((a.e?.k === 1 || a.eyes === 2) && a.st !== 'go' && a.dist < 150) add(a.x, a.z, .4, a.vx, a.vz); }));
  await dress(look0.season, look0);
  let line = null; const lineup = () => { const [x0, z0, h] = (ctx.params.get('row') || '491,-1513,180').split(',').map(Number), a = h * Math.PI / 180, n = mode === "lineup" ? 12 : 7; line = looks.map((l, k) => { const p = api.make('casual', null, false, true); if (!p) return null; const c = k % n, r = Math.floor(k / n), u = (c - (n - 1) / 2) * .85, w = r * 1.5; crowd.static(p.i, l.id, 1, colours(l, rnd)); p.look = l; p.k = k; p.hip = B.J(l.id, 0, 1) * p.sc; p.x = x0 + Math.cos(a) * u - Math.sin(a) * w; p.z = z0 - Math.sin(a) * u - Math.cos(a) * w; p.h = a; p.c = null; if (mode !== 'lineup') { const K = KITS[k % KITS.length]; if (k >= KITS.length * 2) { api.gone(p); return null; } const g = api.carry(p, K); api.clip(p, (mode === 'items' ? 'idle' : 'walk') + (g ? '+' + g : ''), true); p.ph = k * .13 % 1; p.v = mode === 'items' ? 0 : 1.3; return p; } api.clip(p, l.tags.has('jog') ? 'run' : ['idle', 'idle2', 'walk', 'talk'][k % 4], true); p.v = 0; return p; }).filter(Boolean); };
  // ---- the player's own body (third person). object: empty group the player module moves (faces -z); the body itself lives in the crowd batch
  const tilt = new THREE.Quaternion(); let rig = null;
  const createAvatar = () => av ||= { object: Object.assign(new THREE.Group(), { name: 'avatar', visible: false }), a: null, get ready() { return !!crowd && !building; }, get rig() { return rig; }, update(dt, s = {}) {
    if (!crowd || building) return; if (!this.a) { const k = Math.max(0, looks.findIndex(l => l.tags.has('me'))), l = looks[k], a = api.make('casual', null, false, true); if (!a) return; Object.assign(a, { look: l, k, sc: 1 }); crowd.static(a.i, l.id, 1, colours(l, ctx.util.rng(11))); this.a = a; if (rig?.id !== l.id) rig = new Rig(B, bake, l.id); }
    const a = this.a, o = this.object, c = ctx.camera.position, d = Math.hypot(o.position.x - c.x, o.position.y + 1 - c.y, o.position.z - c.z), l = d < 7 ? 0 : d < 14 ? 1 : d < 30 ? 2 : 3; if (l !== a.lod) { a.lod = l; crowd.show(a.i, a.k, l); }
    const h = split(o.quaternion, tilt), P = ctx.services.get('player'); if (P?.mode === 'walk' && s.grounded !== false && !s.pose && !s.swim && o.visible) { const c = Math.cos(h), n = Math.sin(h), y = o.position.y; s.plant = (x, z) => { const d = sim.F.feet(o.position.x + x * c + z * n, o.position.z - x * n + z * c, y, .3) - y; return Math.abs(d) < .32 ? d : 0; }; } rig.solve(dt, s).write(bake.own, tilt); const v = (bake.own + .5) / bake.H; crowd.pose(a.i, o.position.x, o.position.y, o.position.z, h, 1, v, v, 0);
  } };
  ctx.services.provide('people', { createAvatar, get count() { return sim.list.length; }, get list() { return sim.list; }, near: (x, z, r) => sim.list.filter(a => (a.x - x) ** 2 + (a.z - z) ** 2 < r * r), graph: G, sim });
  return {
    get busy() { return building; },
    update(dt) {
      if (!crowd) return; if (av?.a && !av.object.visible && av.a.lod >= 0) { crowd.show(av.a.i, av.a.k, -1); av.a.lod = -2; } if (ctx.env.season !== season && !building) { line = null; dress(ctx.env.season); } dt = Math.min(dt, .1); const cam = ctx.camera; cam.updateMatrixWorld(); pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
      if (building) return; if (still) { if (!line) lineup(); for (const p of line) { p.dist = Math.hypot(p.x - cam.position.x, p.z - cam.position.z); const g = ctx.services.get('ground'); p.y = g?.surfaceY ? g.surfaceY(p.x, p.z) : ctx.heightAt(p.x, p.z); api.draw(p, dt); } } else if (ctx.options.npcs) sim.update(dt); else sim.F.run(.05);
      if (ctx.quality.taa) mats.uni.uDith.value = (mats.uni.uDith.value + .618034) % 1;      // the temporal filter turns the pattern into a veil
    },
  };
}
