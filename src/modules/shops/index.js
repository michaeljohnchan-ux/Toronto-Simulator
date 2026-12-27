/* SHOPS you can walk into. A shop is only data until you are close: its front is a normal storefront. Within 45 m the worker builds the room, the traced window of that unit goes, the building's wall gets
   an opening (material.js holes) and collision lets you through the door; beyond 80 m everything is thrown away again. At most two rooms exist at a time.
   Service 'shops': {list:[{id,name,address,x,z,yaw,kind}], alive, inside}. ?shops=0 switches it off, ?shop=<id> puts you in front of one. */
import * as THREE from 'three';
import { SHOPS, OPEN, PROUD, floorY, world } from './list.js';
import { NL, NH, holes, holed, roomMaterial, glassMaterial, signMaterial } from './material.js';
import { trimMaterial } from '../storefronts/materials.js';
export const order = 60;
const NEAR = 45, FAR = 80, MAX = 2, WARM = 110;
export default async function create(ctx) {
  const list = SHOPS.map(s => ({ id: s.id, name: s.name, address: s.address, x: s.x, z: s.z, yaw: s.yaw, kind: s.kind })), api = { list, alive: [], inside: null, spec: SHOPS }; ctx.services.provide('shops', api); if (ctx.params.get('shops') === '0') return {};
  const { scene, collision, renderer, camera } = ctx, H = ctx.heightAt, group = new THREE.Group(); group.name = 'shops'; scene.add(group); collision.holes ||= [];
  const S = SHOPS.map(s => ({ s, state: 0, R: null })); let worker = null, atlas = null, atlasAsk = false, trim = null, jobs = 0, warm = false; const queue = [];
  function start() {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); worker.onerror = (e) => { console.error('shops worker', e.message); jobs = 0; };
    worker.onmessage = ({ data: m }) => { if (m.atlas) { atlas = new THREE.Texture(m.atlas); atlas.flipY = false; atlas.colorSpace = THREE.SRGBColorSpace; atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.anisotropy = 4; atlas.needsUpdate = true; queue.push(() => { renderer.initTexture(atlas); m.atlas.close?.(); atlas.source.data = { width: atlas.image.width, height: atlas.image.height }; }); return; }
      jobs--; const e = S.find(q => q.s.id === m.id); if (m.error) { console.error('shop', m.id, m.error); if (e) e.state = 9; return; } if (!e || e.state !== 1) return; e.data = m; };
    worker.postMessage({ base: ctx.url(''), scale: ctx.quality.textures > 512 ? 1 : .5 }); atlasAsk = true;
  }
  const attr = (g, n, a, k, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, k, norm));
  /** the steps of opening a shop, one a frame */
  function build(e) {
    const { s, data: m } = e, R = e.R = { mats: [], geos: [], open: 0, swapped: new Map(), y: floorY(s, H) }, g = R.group = new THREE.Group(); g.position.set(s.x + s.nx * PROUD, R.y, s.z + s.nz * PROUD); g.rotation.y = Math.atan2(s.nx, s.nz); g.updateMatrixWorld(true); R.doors = m.doors; R.lamps = m.lamps; R.goal = m.goal; R.goal2 = m.goal2; R.path = m.path; e.data = null; e.state = 2; g.visible = false; group.add(g);
    const ball = new THREE.Sphere(new THREE.Vector3(0, 2, -s.D / 2), Math.hypot(s.w / 2, s.D / 2, 3) + 1.5), put = (geo, mat, o = {}) => { geo.boundingSphere = ball; const q = new THREE.Mesh(geo, mat); q.matrixAutoUpdate = false; Object.assign(q, o); g.add(q); q.updateMatrixWorld(true); R.geos.push(geo); return q; };
    queue.push(() => {
      const mat = R.room = roomMaterial(ctx, atlas), u = mat.userData.u; R.mats.push(mat); u.uLn.value = Math.min(NL, m.lamps.length); m.lamps.slice(0, NL).forEach((l, i) => { u.uLP.value[i].set(l[0], l[1], l[2], 0); u.uLC.value[i].set(l[3], l[4], l[5], 0); }); u.uRoom.value.set(s.w / 2 - .16, s.D, s.H, 0); u.uWin.value.fromArray(m.win); let r = 0, gg = 0, bb = 0; for (const l of m.lamps) { r += l[3]; gg += l[4]; bb += l[5]; } const A = (s.w * s.D) * .05 + 1; u.uAmb.value.set(r / A * .5 + .12, gg / A * .5 + .12, bb / A * .5 + .12); m.doors.forEach((d, i) => u.uDoor.value[i].set(d.x, d.z, 0, 0));
      const q = new THREE.BufferGeometry(); attr(q, 'position', m.g.p, 3); attr(q, 'normal', m.g.n, 4, true); attr(q, 'uv', m.g.u, 2); attr(q, 'aC', m.g.c, 4, true); attr(q, 'aX', m.g.x, 4, true); q.setIndex(new THREE.BufferAttribute(m.g.i, 1)); R.main = put(q, mat);
    }, () => {
      const mat = glassMaterial(ctx, R.room), q = new THREE.BufferGeometry(); R.mats.push(mat); attr(q, 'position', m.gl.p, 3); attr(q, 'aN', m.gl.n, 4, true); attr(q, 'aC', m.gl.c, 4, true); q.setIndex(new THREE.BufferAttribute(m.gl.i, 1)); put(q, mat, { renderOrder: 4 });
      if (m.sf) { trim ||= trimMaterial(ctx); const t = new THREE.BufferGeometry(); attr(t, 'position', m.sf.position, 3); attr(t, 'normal', m.sf.normal, 4, true); attr(t, 'aCol', m.sf.color, 4, true); attr(t, 'uv', m.sf.uv, 2); t.setIndex(new THREE.BufferAttribute(m.sf.index, 1)); put(t, trim, { receiveShadow: true }); }
      if (m.sign) { const sm = R.sign = signMaterial(ctx, atlas), l = s.l, w = s.arch ? 5.4 : l.W - .1, h = s.arch ? .58 : l.fh * .94, y = s.arch ? 5.1 : l.fb + l.fh * .5, z = s.arch ? .1 : .34, t = new THREE.BoxGeometry(w, h, .05); const U = t.attributes.uv, [a, b, c, d] = m.sign; for (let i = 0; i < U.count; i++) { const f = i >= 16 && i < 20; U.setXY(i, f ? a + U.getX(i) * (c - a) : a + .002, f ? d + U.getY(i) * (b - d) : b + .002); } t.translate(0, y, z); R.mats.push(sm); put(t, sm, { receiveShadow: true }); }
    }, () => compile(g), () => { R.waits = 90; }, () => reveal(e, m));
  }
  /** programs are compiled for the picture's own render target, without waiting for them */
  let rt = null; function compile(o) { rt ||= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }); const old = renderer.getRenderTarget(), v = o.visible; o.visible = true; renderer.setRenderTarget(rt); const p = renderer.compileAsync(o, camera, scene).catch(() => { }); renderer.setRenderTarget(old); o.visible = v; if (o === group || o.parent === group) S.forEach(e => { if (e.R?.group === o) { e.R.wait = true; p.then(() => { if (e.R) e.R.wait = false; }); } }); return p; }
  const wc = new THREE.Vector3();
  /** openings: [x0,x1,y0,y1,z0,z1] in the shop's frame */
  function cuts(s) { const w = s.w / 2 - .03, top = Math.max(s.H, s.l.fb) + .04, o = [[-w, w, -.7, top, -s.D - .12, .6]]; if (s.arch) return s.arch === true ? arch(s) : o; if (s.cut) o.push([-s.w / 2, s.w / 2, -.3, 4.45, -.14, s.cut]); else o.push([-w, w, 3, 4.42, -.1, .6]); return o; }
  const arch = (s) => [[-s.w / 2, s.w / 2, -.7, s.H + .02, -s.D - .1, -.38], [-.94, .94, -.1, 3.25, -.5, .4], [-5.28, -3.78, .7, 3.7, -.5, .3], [3.78, 5.28, .7, 3.7, -.5, .3]];
  function setHoles() { let n = 0; for (const e of S) if (e.state === 3) { const s = e.s; for (const [x0, x1, y0, y1, z0, z1] of cuts(s)) { if (n >= NH) break; const [x, z] = world(s, (x0 + x1) / 2, (z0 + z1) / 2); holes.uHo.value[n * 2].set(x, e.R.y + (y0 + y1) / 2, z, s.nx); holes.uHo.value[n * 2 + 1].set((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, s.nz); n++; } } holes.uHn.value = n; }
  const swapped = new Map(), roots = () => ['buildings', 'landmarks'].map(n => scene.getObjectByName(n)).filter(Boolean); let RO = null;
  /** gives every mesh of buildings and landmarks around an open shop the material with the openings; the others get theirs back */
  function swap(warmFor) {
    const t0 = performance.now();
    RO = RO?.length > 1 ? RO : roots(); const on = S.filter(e => e.state === 3), GR = scene.getObjectByName('ground'); if (!on.length && !warmFor) { for (const [m, a] of swapped) if (m.material === a[1]) m.material = a[0]; swapped.clear(); return; }
    const P = warmFor ? [warmFor] : on.map(e => e.s), todo = []; const visit = (r, sunk) => r.traverse(m => { if (!m.isMesh || m.isInstancedMesh && !warmFor || !m.material || Array.isArray(m.material) || /shadow/.test(m.name) || m.material.colorWrite === false) return; let sp = m.geometry.boundingSphere; if (!sp) { if (performance.now() - t0 > 3) return; /* never drawn yet: the next round has time for it */ m.geometry.computeBoundingSphere(); sp = m.geometry.boundingSphere; } let hit = sp.radius > 5e5 && !m.rangeMesh && !sunk; if (!hit) for (const s of P) { if (sunk && !s.sink) continue; if (m.rangeMesh) { for (const a of m.ranges) if (Math.hypot(a.x - s.x, a.z - s.z) < a.r + s.D) { hit = true; break; } } else { wc.copy(sp.center).applyMatrix4(m.matrixWorld); if (Math.hypot(wc.x - s.x, wc.z - s.z) < sp.radius * 1.1 + s.D) hit = true; } if (hit) break; }
      const a = swapped.get(m); if (a && m.material !== a[1]) swapped.delete(m); if (hit) { if (warmFor) { const v = holed(ctx, m.material); if (v && !v.userData2) { v.userData2 = 1; todo.push([m, v]); } } else if (!swapped.has(m)) { const v = holed(ctx, m.material); if (v) { swapped.set(m, [m.material, v]); m.material = v; } } } else if (swapped.has(m)) { m.material = a[0]; swapped.delete(m); } }); for (const r of RO) visit(r, false); if (GR) visit(GR, true);      // the ground only where it rises above a shop's floor
    if (warmFor) for (const [m, v] of todo) queue.push(() => { const g = new THREE.Group(), q = new THREE.Mesh(m.geometry, v); q.receiveShadow = m.receiveShadow; q.frustumCulled = false; g.add(q); compile(g); });      // one program a frame
  }
  const quadAt = (s, x0, x1, z0, z1) => [world(s, x0, z0), world(s, x1, z0), world(s, x1, z1), world(s, x0, z1)];
  function reveal(e, m) {
    const { s, R } = e, key = 'shop:' + s.id, X = s.w / 2; e.state = 3; R.group.visible = true; OPEN.add(s.id); ctx.services.get('storefronts')?.refresh?.(); setHoles(); swap(); api.alive = S.filter(q => q.state === 3).map(q => q.s.id);
    collision.addSolids(key, m.solids.map(o => ({ poly: o.poly.map(([x, z]) => world(s, x, z)), y0: o.y0 + R.y, y1: o.y1 + R.y }))); collision.addFloors(key, [{ poly: quadAt(s, -X, X, -s.D, .3), y: R.y, cut: true, indoor: true, surface: ['records', 'convenience', 'drugstore', 'pizza', 'cheese', 'bakery'].includes(s.kind) ? 'concrete' : 'wood' }]); if (s.step) collision.addFloors(key, s.step.map(([x0, x1, z0, z1, y]) => ({ poly: quadAt(s, x0, x1, z0, z1), y: R.y + y })));
    R.hole = { has(x, y, z) { const dx = x - s.x - s.nx * PROUD, dz = z - s.z - s.nz * PROUD, a = dx * s.nz - dz * s.nx, o = dx * s.nx + dz * s.nz; return a > -X - .32 && a < X + .32 && o < (s.cut || .6) && o > -s.D - .35 && y > R.y - 1.5 && y < R.y + Math.max(s.H, 4.4) + .4; } }; collision.holes.push(R.hole);
    // lamps for whoever walks in (the room itself does not need them)
    const L = m.lamps.slice(0, 5), f = new Float32Array(L.length * 8); L.forEach((l, i) => { const [x, z] = world(s, l[0], l[2]); f.set([x, R.y + l[1] - .1, z, l[3] * 2.4, l[4] * 2.4, l[5] * 2.4, 9, 1], i * 8); }); ctx.services.get('lighting')?.addLights?.(key, f);
  }
  function close(e) { const { s, R } = e, key = 'shop:' + s.id; collision.removeKey(key); const i = collision.holes.indexOf(R.hole); if (i >= 0) collision.holes.splice(i, 1); ctx.services.get('lighting')?.removeKey?.(key); group.remove(R.group); for (const g of R.geos) g.dispose(); for (const m of R.mats) m.dispose(); OPEN.delete(s.id); e.state = 0; e.R = null; if (api.inside === s.id) api.inside = null; ctx.services.get('storefronts')?.refresh?.(); setHoles(); swap(); api.alive = S.filter(q => q.state === 3).map(q => q.s.id); }
  const eye = new THREE.Vector3(); let tick = 0; const day = new THREE.Vector3();
  const inst = {
    get busy() { return jobs > 0 || queue.length > 0 || (atlasAsk && !atlas) || S.some(e => e.state === 1 || e.state === 2); },
    update(dt) {
      const P = ctx.services.get('player'), pl = P?.position && P.mode !== 'fly' ? P.position : camera.position, c = camera.position, env = ctx.env; eye.copy(c); tick++;
      if (tick % 10 === 1) {
        let n = 0, near = 1e9; for (const e of S) { e.d = Math.hypot(e.s.x - c.x, e.s.z - c.z, Math.max(0, c.y - (e.R?.y ?? H(e.s.x, e.s.z)) - 6)); if (e.state) n++; near = Math.min(near, e.d); } if (near < 170 && !worker) start();
        for (const e of S) if (e.state === 3 && e.d > (e.s.own ? 95 : FAR)) { close(e); n--; } else if (e.state === 1 && e.d > 95) { e.state = 0; n--; e.data = null; }
        let b = null; for (const e of S) if (!e.state && e.d < (e.s.own ? 72 : NEAR) && (!b || e.d < b.d)) b = e; if (b && worker && atlas && !jobs && !queue.length && ctx.terrain.tiles.has(Math.floor(b.s.x / 1024) + '_' + Math.floor(b.s.z / 1024))) { if (n >= MAX) { let w = null; for (const e of S) if (e.state === 3 && (!w || e.d > w.d)) w = e; if (w && w.d > b.d + 8 && b.d < NEAR) { close(w); n--; } } if (n < MAX) { b.state = 1; jobs++; worker.postMessage({ id: b.s.id }); } }
        if (!warm && near < WARM && tick > 60) { warm = true; const q = S.reduce((a, e) => e.d < a.d ? e : a, { d: 1e9 }); queue.push(() => swap(q.s)); }
        if (tick % 20 === 1 && S.some(e => e.state === 3)) swap();
      }
      for (const e of S) if (e.state === 1 && e.data && !queue.length) build(e);
      if (queue.length) { const w = S.find(e => e.state === 2 && e.R?.waits > 0); if (w) { if (!w.R.wait || --w.R.waits <= 0) w.R.waits = 0; } else queue.shift()(); }
      let inside = null; for (const e of S) { if (e.state !== 3) continue; const { s, R } = e, u = R.room.userData.u, dx = pl.x - s.x - s.nx * PROUD, dz = pl.z - s.z - s.nz * PROUD, a = dx * s.nz - dz * s.nx - s.dx, o = dx * s.nx + dz * s.nz, h = pl.y - R.y; if (o < -.1 && o > -s.D && Math.abs(a + s.dx) < s.w / 2 && h > -1 && h < s.H) inside = s.id;
        const cx = c.x - s.x, cz = c.z - s.z, ca = cx * s.nz - cz * s.nx - s.dx, co = cx * s.nx + cz * s.nz, hold = R.open > .5 && Math.abs(ca) < s.dw + .4 && co > -s.dw - .5 && co < .6; /* the camera is still in the doorway */ const want = Math.abs(a) < s.dw / 2 + 1.1 && Math.abs(o) < 2.6 && h > -1.2 && h < 3 || hold ? 1 : 0; if (want && R.want === 0) chime(s, R); R.want = want; if (R.open !== want) { R.open = want ? Math.min(1, R.open + dt * 2.2) : Math.max(0, R.open - dt * 1.3); const t = R.open, k = t * t * (3 - 2 * t); R.doors.forEach((d, i) => { const v = u.uDoor.value[i]; if (d.slide != null) v.w = d.slide * k; else v.z = d.open * k; }); }
        u.uT.value = env.elapsed; u.uLv.value = .5 + .32 * env.night; const sk = env.uniforms.uSkyColor.value, sn = Math.max(0, env.sunDir.y); day.set(sk.r, sk.g, sk.b).multiplyScalar(.5).addScalar(.35 * (1 - env.night)).multiplyScalar((.12 + .9 * Math.min(1, sn * 2.5)) * (1 - env.night * .97)); u.uDay.value.copy(day); if (R.sign) R.sign.emissiveIntensity = env.night * .6;
      }
      if (inside !== api.inside) { api.inside = inside; ctx.events.emit('shop', { id: inside }); }
    },
  };
  function chime(s, R) { const A = ctx.services.get('audio'); if (!A?.play) return; const [x, z] = world(s, s.dx, -.2), slide = R.doors[0].slide != null; A.play(slide ? 'subway_chime' : 'bell_quarter', { x, y: R.y + 2.3, z, spl: slide ? 50 : 46, pitch: slide ? 1.25 : 3.2, dur: slide ? .5 : .7 }); }
  const want = ctx.params.get('shop'), go = list.find(q => q.id === want); if (go) ctx.events.on('loaded', () => { const s = SHOPS.find(q => q.id === want), [x, z] = world(s, s.dx, 5); ctx.services.get('player')?.teleport?.(x, z, s.yaw); });
  api._ = { S, floorY: (id) => floorY(SHOPS.find(s => s.id === id), H), world: (id, x, z) => world(SHOPS.find(s => s.id === id), x, z), swapped };
  return inst;
}
