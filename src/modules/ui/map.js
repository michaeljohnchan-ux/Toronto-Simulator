// Minimap (rotating) and the full-screen city map. Both draw cached raster tiles; labels and live things go on top.
import { h, ico, show, setText, sized, distance, clock } from './dom.js';
import { PX, LMIN, LMAX, LINE_COLOUR, createRaster } from './mapraster.js';
import { clamp, TILE } from '../../core/util.js';
import { EDGE, MIST, edgeDist, inside } from '../../core/edge.js';
const BOUND = { x0: EDGE.x0, z0: EDGE.z0, x1: EDGE.x1, z1: EDGE.z1 };
const INK = { day: { land: '#e3e7e6', water: '#b4cdd6', ink: '#1b2123', soft: '#5b686b', halo: 'rgba(233,237,236,.92)', waterInk: '#47707f', park: '#4b6b48', red: '#da251d', tile: '#f1f4f3' }, night: { land: '#171c1f', water: '#0c2430', ink: '#e4eae9', soft: '#93a1a4', halo: 'rgba(18,23,26,.92)', waterInk: '#6fa0b3', park: '#86ab86', red: '#ff5a4a', tile: '#20272a' } };

export class TileStore {
  constructor(ctx) {
    this.map = new Map(); this.wait = new Map(); this.id = 0; this.subs = new Set(); this.max = 110; const base = ctx.url('data/ui/'); this.queue = []; this.busy = 0;
    const fallback = () => { this.worker = null; this.paint ||= createRaster(base, (w, hh) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; return c; }); };
    try {
      if (typeof OffscreenCanvas === 'undefined') throw 0; const w = this.worker = new Worker(new URL('./mapworker.js', import.meta.url), { type: 'module' }); w.postMessage({ base });
      w.onmessage = ({ data }) => { const k = this.wait.get(data.id); this.wait.delete(data.id); this.busy--; if (data.bmp) this.put(k, data.bmp); else this.map.delete(k); this.pump(); };
      w.onerror = () => { fallback(); this.busy = 0; for (const k of this.wait.values()) this.map.delete(k); this.wait.clear(); this.pump(); };
    } catch { fallback(); }
  }
  put(k, img) { const e = this.map.get(k); if (e) e.img = img; else img.close?.(); for (const f of this.subs) f(); }
  get(lv, X, Y, theme) {
    const k = `${theme}${lv}_${X}_${Y}`; let e = this.map.get(k); if (e) { this.map.delete(k); this.map.set(k, e); return e.img; }
    this.map.set(k, e = { img: null }); this.queue.push([k, lv, X, Y, theme]); if (this.queue.length > 60) { const q = this.queue.shift(); this.map.delete(q[0]); } this.pump();
    if (this.map.size > this.max) for (const [q, v] of this.map) { if (this.map.size <= this.max) break; if (v.img) { v.img.close?.(); this.map.delete(q); } } return null;
  }
  pump() { while (this.queue.length && this.busy < 3) { const [k, lv, X, Y, theme] = this.queue.pop(); if (!this.map.has(k)) continue; this.busy++;
    if (this.worker) { const id = ++this.id; this.wait.set(id, k); this.worker.postMessage({ id, lv, X, Y, theme }); } else this.paint(lv, X, Y, theme).then(c => this.put(k, c)).catch(() => this.map.delete(k)).finally(() => { this.busy--; setTimeout(() => this.pump(), 0); }); } }
  /** draw all tiles covering the view. g is already in "device px, view centre at 0,0" space. s = device px per metre */
  paintView(g, cx, cz, s, halfW, halfH, theme) {
    const lv = clamp(Math.ceil(Math.log2(s) - 0.35), LMIN, LMAX), one = (l, ask) => { const S = PX / 2 ** l, d = S * s; for (let Y = Math.floor((cz - halfH / s) / S); Y * S < cz + halfH / s; Y++) for (let X = Math.floor((cx - halfW / s) / S); X * S < cx + halfW / s; X++) {
      if ((X + 1) * S <= BOUND.x0 || X * S >= BOUND.x1 || (Y + 1) * S <= BOUND.z0 || Y * S >= BOUND.z1) continue; const img = this.get(l, X, Y, theme); if (img) g.drawImage(img, (X * S - cx) * s, (Y * S - cz) * s, d + .6, d + .6); else if (ask) this.under(g, l, X, Y, theme, cx, cz, s); } };
    one(lv, true); return lv;
  }
  /** nearest coarser tile already in memory stands in while the sharp one is drawn */
  under(g, lv, X, Y, theme, cx, cz, s) {
    for (let l = lv - 1, f = 2; l >= LMIN; l--, f *= 2) { const x = Math.floor(X / f), y = Math.floor(Y / f), e = this.map.get(`${theme}${l}_${x}_${y}`); if (!e?.img) continue; const S = PX / 2 ** lv, w = PX / f; g.drawImage(e.img, (X - x * f) * w, (Y - y * f) * w, w, w, (X * S - cx) * s, (Y * S - cz) * s, S * s + .6, S * s + .6); return; }
  }
}
const fitCanvas = (c, w, hh, dpr) => { const W = Math.round(w * dpr), H = Math.round(hh * dpr); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } };
function arrow(g, r, theme) { g.beginPath(); g.moveTo(0, -r * 1.25); g.lineTo(r * .86, r); g.lineTo(0, r * .52); g.lineTo(-r * .86, r); g.closePath(); g.fillStyle = INK[theme].red; g.strokeStyle = '#fff'; g.lineWidth = r * .32; g.lineJoin = 'round'; g.stroke(); g.fill(); }
function routeLine(g, pts, cx, cz, s, w, theme) { if (!pts?.length) return; g.beginPath(); for (let i = 0; i < pts.length; i++) { const x = (pts[i][0] - cx) * s, y = (pts[i][1] - cz) * s; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.lineJoin = g.lineCap = 'round'; g.strokeStyle = theme === 'day' ? '#fff' : '#12171a'; g.lineWidth = w * 1.7; g.stroke(); g.strokeStyle = INK[theme].red; g.lineWidth = w; g.stroke(); }
/** route kinds, colour for live vehicles */
const vehColour = (v) => v.color || v.colour || LINE_COLOUR[v.line] || (/sub|metro/i.test(v.type || v.kind || '') ? '#f2b705' : null);

export class Minimap {
  constructor(U) {
    this.U = U; this.zoom = 1; this.c = h('canvas', { 'aria-hidden': 'true' }); this.n = h('i.ts-north', { 'aria-hidden': 'true' }, ico('north', 12));
    this.el = h('button.ts-mini', { 'aria-label': 'Open the map', title: 'Map (M)', onclick: () => U.openPanel('map') }, this.c, this.n); this.g = this.c.getContext('2d'); this.key = ''; this.scale = 0.55; U.tiles.subs.add(() => { this.key = ''; }); sized(this.el);
  }
  update(dt, pose) {
    const r = this.el.__w; if (!r) return; this.t = (this.t || 0) + dt; if (this.t < 1 / 30) return; this.t = 0;
    const U = this.U, dpr = Math.min(devicePixelRatio || 1, 2), alt = Math.max(0, pose.alt), want = clamp(pose.mode === 'fly' ? 0.42 / (1 + alt / 260) : pose.speed > 7 ? 0.36 : 0.62, 0.028, 0.7); this.scale += (want - this.scale) * 0.06; if (Math.abs(want - this.scale) < 0.002) this.scale = want;
    const th = U.theme, key = `${pose.x.toFixed(1)}|${pose.z.toFixed(1)}|${pose.yaw.toFixed(3)}|${this.scale.toFixed(4)}|${th}|${r}|${U.route?.v || 0}|${U.vehiclesTick}`; if (key === this.key) return; this.key = key;
    fitCanvas(this.c, r, r, dpr); const g = this.g, w = this.c.width, s = this.scale * dpr; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = INK[th].land; g.fillRect(0, 0, w, w); const off = w * 0.12;
    g.translate(w / 2, w / 2 + off); g.rotate(-pose.yaw); const R = w * 0.86; U.tiles.paintView(g, pose.x, pose.z, s, R, R, th); this.outside(g, pose.x, pose.z, s, R, th); routeLine(g, U.route?.pts, pose.x, pose.z, s, 4 * dpr, th);
    for (const v of U.vehicles) { const x = (v.x - pose.x) * s, y = (v.z - pose.z) * s; if (Math.hypot(x, y) > R) continue; g.beginPath(); g.arc(x, y, 3 * dpr, 0, 7); g.fillStyle = v.colour || INK[th].ink; g.fill(); g.lineWidth = dpr; g.strokeStyle = INK[th].tile; g.stroke(); }
    if (U.route?.to) { let x = (U.route.to[0] - pose.x) * s, y = (U.route.to[1] - pose.z) * s; g.beginPath(); g.arc(x, y, 5 * dpr, 0, 7); g.fillStyle = INK[th].red; g.fill(); g.lineWidth = 2 * dpr; g.strokeStyle = '#fff'; g.stroke(); }
    g.setTransform(1, 0, 0, 1, w / 2, w / 2 + off); arrow(g, 6.5 * dpr, th);
    // north mark rides the frame
    const a = -pose.yaw - Math.PI / 2, m = r / 2 - 11, dx = Math.cos(a), dy = Math.sin(a), k = m / Math.max(Math.abs(dx), Math.abs(dy)); this.n.style.transform = `translate(${(r / 2 + dx * k - 10).toFixed(1)}px,${(r / 2 + dy * k - 10).toFixed(1)}px)`; this.n.firstChild.style.transform = `rotate(${(-pose.yaw * 57.2958).toFixed(1)}deg)`;
  }
  /** the map ends in mist, like the city */
  outside(g, cx, cz, s, R, th) {      // one small picture of the whole edge, worked out once and blown up (the mist is soft anyway); beyond it there is nothing but mist
    const Q = R * 1.45, C = this.fog?.th === th ? this.fog : this.fog = this.edgeMist(th), m = C.m, x = (BOUND.x0 - m - cx) * s, y = (BOUND.z0 - m - cz) * s, w = C.w * s, hh = C.h * s;
    g.save(); g.imageSmoothingEnabled = true; g.drawImage(C.c, x, y, w, hh); if (x > -Q || y > -Q || x + w < Q || y + hh < Q) { g.fillStyle = C.fill; g.beginPath(); g.rect(-Q, -Q, 2 * Q, 2 * Q); g.rect(x + .5, y + .5, w - 1, hh - 1); g.fill('evenodd'); } g.restore();
  }
  edgeMist(th) {
    const m = 24, w = BOUND.x1 - BOUND.x0 + 2 * m, hh = BOUND.z1 - BOUND.z0 + 2 * m, st = Math.max(w, hh) / 144, nx = Math.ceil(w / st), ny = Math.ceil(hh / st), rgb = th === 'day' ? [238, 241, 241] : [30, 37, 41], c = Object.assign(document.createElement('canvas'), { width: nx, height: ny }), k = c.getContext('2d'), I = k.createImageData(nx, ny), D = I.data;
    for (let j = 0, o = 0; j < ny; j++) for (let i = 0; i < nx; i++, o += 4) { const d = edgeDist(BOUND.x0 - m + (i + .5) * w / nx, BOUND.z0 - m + (j + .5) * hh / ny) / MIST, a = d >= 1 ? 0 : d <= 0 ? 1 : d > .45 ? (1 - d) : .55 + (.45 - d); D[o] = rgb[0]; D[o + 1] = rgb[1]; D[o + 2] = rgb[2]; D[o + 3] = a * 255; }
    k.putImageData(I, 0, 0); return { c, th, m, w, h: hh, fill: `rgb(${rgb})` };
  }
}

export class CityMap {
  constructor(U) {
    this.U = U; this.x = 300; this.z = -900; this.s = 0.25; this.ptr = new Map(); this.inertia = [0, 0]; this.dirty = true; this.pin = null;
    this.c = h('canvas.ts-mapc', { tabindex: '0', 'aria-label': 'Map of Toronto. Arrow keys pan, plus and minus zoom, Enter picks the centre.', role: 'application' }); this.g = this.c.getContext('2d', { alpha: false });
    this.card = h('div.ts-mapcard', { hidden: true }); this.legend = h('div.ts-legend', ...[['1', 'Line 1']].map(([n, t]) => h('span', h('i', { style: { background: LINE_COLOUR[n] } }), t)));
    const btn = (i, t, f) => h('button.ts-tile', { 'aria-label': t, title: t, onclick: f }, ico(i));
    this.scaleBar = h('div.ts-scale', h('span'));
    this.el = h('section.ts-map', { hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Map' }, this.c,
      h('div.ts-mapbar', h('button.ts-tile.ts-mapsearch', { onclick: () => U.openPanel('goto', { from: 'map' }) }, ico('search'), h('span', { text: 'Find a street, place or landmark' })), btn('close', 'Close map', () => U.closePanel())),
      h('div.ts-mapzoom.ts-strip', btn('plus', 'Zoom in', () => this.zoomBy(2)), btn('minus', 'Zoom out', () => this.zoomBy(.5)), btn('locate', 'Where I am', () => this.home(true))), h('div.ts-mapfoot', this.legend, this.scaleBar), this.card);
    const c = this.c; U.tiles.subs.add(() => { this.dirty = true; });
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, [e.clientX, e.clientY]); this.moved = this.ptr.size > 1 ? 99 : 0; this.anim = null; this.inertia = [0, 0]; });
    c.addEventListener('pointermove', e => { const p = this.ptr.get(e.pointerId); if (!p) { this.hover(e); return; } const dx = e.clientX - p[0], dy = e.clientY - p[1];
      if (this.ptr.size === 1) { this.moved += Math.abs(dx) + Math.abs(dy); if (this.moved > 5) { this.x -= dx / this.s; this.z -= dy / this.s; this.inertia = [dx, dy]; } }
      else { const [a, b] = [...this.ptr.entries()].filter(q => q[0] !== e.pointerId).map(q => q[1]).concat([p]), o = a, d0 = Math.hypot(p[0] - o[0], p[1] - o[1]), d1 = Math.hypot(e.clientX - o[0], e.clientY - o[1]); if (d0 > 8) this.zoomAt((e.clientX + o[0]) / 2, (e.clientY + o[1]) / 2, d1 / d0); this.x -= dx / 2 / this.s; this.z -= dy / 2 / this.s; }
      p[0] = e.clientX; p[1] = e.clientY; this.clampView(); });
    const up = (e) => { if (!this.ptr.delete(e.pointerId)) return; if (e.type === 'pointerup' && this.moved <= 5) this.pick(e.clientX, e.clientY); };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('dblclick', e => { const [x, z] = this.world(e.clientX, e.clientY); U.travelTo({ x, z, name: this.pin?.title }); });
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoomAt(e.clientX, e.clientY, Math.exp(-clamp(e.deltaY * (e.deltaMode ? 24 : 1), -160, 160) * (e.ctrlKey ? .012 : .0028))); }, { passive: false });
    c.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { this.x += d[0] * 90 / this.s; this.z += d[1] * 90 / this.s; this.clampView(); } else if (e.key === '+' || e.key === '=') this.zoomBy(1.6); else if (e.key === '-') this.zoomBy(1 / 1.6); else if (e.key === 'Enter') this.pick(innerWidth / 2, innerHeight / 2); else return; e.preventDefault(); e.stopPropagation(); });
  }
  world(px, py) { return [this.x + (px - innerWidth / 2) / this.s, this.z + (py - innerHeight / 2) / this.s]; }
  screen(x, z) { return [(x - this.x) * this.s + innerWidth / 2, (z - this.z) * this.s + innerHeight / 2]; }
  clampView() { const lo = Math.max(innerWidth / (BOUND.x1 - BOUND.x0), innerHeight / (BOUND.z1 - BOUND.z0)) * .8; this.s = clamp(this.s, Math.max(lo, 0.012), 5); this.x = clamp(this.x, BOUND.x0, BOUND.x1); this.z = clamp(this.z, BOUND.z0, BOUND.z1); this.dirty = true; }
  zoomAt(px, py, f) { const [x, z] = this.world(px, py); this.s *= f; this.clampView(); const [a, b] = this.world(px, py); this.x += x - a; this.z += z - b; this.clampView(); }
  zoomBy(f) { this.fly(this.x, this.z, this.s * f, 220); }
  fly(x, z, s, ms = 500) { if (this.U.reduced) { this.x = x; this.z = z; this.s = s; this.clampView(); return; } this.anim = { t: 0, ms, from: [this.x, this.z, Math.log(this.s)], to: [x, z, Math.log(s)] }; }
  home(anim) { const p = this.U.pose, s = clamp(this.s, .35, 2); anim ? this.fly(p.x, p.z, s) : (this.x = p.x, this.z = p.z); this.dirty = true; }
  open(o = {}) { show(this.el, true); if (o.x != null) { this.x = o.x; this.z = o.z; this.s = o.s || 1; this.drop(o.x, o.z, o.name); } else { this.home(false); const a = this.U.pose.alt; this.s = clamp(this.s, .12, 1.2); if (!this.opened) this.s = a > 150 ? .11 : innerWidth < 600 ? .35 : .5; this.unpin(); } this.opened = true; this.clampView(); this.c.focus({ preventScroll: true }); this.data ||= this.U.city.labels().then(l => { this.lab = l; this.dirty = true; }); }
  close() { show(this.el, false); this.ptr.clear(); }
  unpin() { this.pin = null; show(this.card, false); this.dirty = true; }
  hover(e) { if (e.pointerType === 'touch') return; const hit = this.hitThing(e.clientX, e.clientY); this.c.style.cursor = hit ? 'pointer' : ''; }
  hitThing(px, py) { let b = null, bd = 16; for (const q of this.things || []) { const d = Math.hypot(q.px - px, q.py - py); if (d < bd) { bd = d; b = q; } } return b; }
  pick(px, py) { const t = this.hitThing(px, py); if (t) return this.drop(t.x, t.z, t.name, t); const [x, z] = this.world(px, py); if (!inside(x, z, 60)) return; this.drop(x, z); }
  drop(x, z, name, thing) {
    const U = this.U, w = U.city.where(x, z), title = name || (w.street ? (w.cross && w.near < 60 ? `${w.street} at ${w.cross}` : w.street) : w.hood || 'Here'); this.pin = { x, z, title }; this.dirty = true;
    if (!w.street) setTimeout(() => { if (this.pin?.x === x && !name) { const q = U.city.where(x, z); if (q.street) this.drop(x, z); } }, 500);      // tile still loading
    const sub = [thing?.sub, name && w.street, w.hood !== title && w.hood, distance(Math.hypot(x - U.pose.x, z - U.pose.z)) + ' away'].filter(Boolean).join(', ');
    this.card.replaceChildren(h('div.ts-cardtext', h('h3', { text: title }), h('p', { text: sub })), h('div.ts-actions', h('button.ts-primary', { onclick: () => U.travelTo({ x, z, name: title, thing }) }, 'Go here'), h('button.ts-tile', { onclick: () => U.setRoute(x, z, title) }, ico('route'), h('span', { text: 'Directions' })), U.route && h('button.ts-tile', { onclick: () => { U.clearRoute(); this.drop(x, z, name, thing); } }, ico('close'), h('span', { text: 'Clear route' })))); show(this.card, true);
  }
  update(dt) {
    if (this.el.hidden) return; const U = this.U;
    if (this.anim) { const a = this.anim; a.t += dt * 1000; const k = clamp(a.t / a.ms), e = 1 - (1 - k) ** 3; this.x = a.from[0] + (a.to[0] - a.from[0]) * e; this.z = a.from[1] + (a.to[1] - a.from[1]) * e; this.s = Math.exp(a.from[2] + (a.to[2] - a.from[2]) * e); if (k >= 1) this.anim = null; this.clampView(); }
    else if (!this.ptr.size && (Math.abs(this.inertia[0]) + Math.abs(this.inertia[1]) > .4) && !U.reduced) { this.x -= this.inertia[0] / this.s; this.z -= this.inertia[1] / this.s; const k = Math.exp(-dt * 6); this.inertia[0] *= k; this.inertia[1] *= k; this.clampView(); }
    const tick = U.vehiclesTick + '|' + U.pose.x.toFixed(0) + '|' + U.pose.z.toFixed(0) + '|' + (U.route?.v || 0) + U.theme + innerWidth + 'x' + innerHeight; if (tick !== this.tick) { this.tick = tick; this.dirty = true; } if (!this.dirty) return; this.dirty = false; this.paint();
  }
  paint() {
    const U = this.U, th = U.theme, C = INK[th], dpr = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight, g = this.g, s = this.s; fitCanvas(this.c, W, H, dpr);
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = C.land; g.fillRect(0, 0, this.c.width, this.c.height); g.setTransform(1, 0, 0, 1, this.c.width / 2, this.c.height / 2);
    g.imageSmoothingQuality = 'high'; U.tiles.paintView(g, this.x, this.z, s * dpr, this.c.width / 2, this.c.height / 2, th); U.mini.outside(g, this.x, this.z, s * dpr, Math.max(this.c.width, this.c.height) / 2 + 2, th);
    routeLine(g, U.route?.pts, this.x, this.z, s * dpr, 5 * dpr, th); g.setTransform(dpr, 0, 0, dpr, 0, 0); this.things = []; const taken = [];
    this.labels(g, C, W, H, taken); this.landmarks(g, C, W, H, taken); this.shops(g, C, W, H);
    for (const v of U.vehicles) { const [x, y] = this.screen(v.x, v.z); if (x < -9 || y < -9 || x > W + 9 || y > H + 9) continue; const r = s > .5 ? 6.5 : s > .12 ? 4 : 2.5; g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = v.colour || C.red; g.fill(); g.strokeStyle = C.tile; g.lineWidth = 1.5; g.stroke(); if (s > .12) this.things.push({ px: x, py: y, x: v.x, z: v.z, name: v.name, sub: v.sub, vehicle: v.id }); if (s > 1.1 && v.short) { g.font = '600 10px "TS Text",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = C.halo; g.strokeText(v.short, x, y - 13); g.fillStyle = C.ink; g.fillText(v.short, x, y - 13); } }
    if (this.pin) { const [x, y] = this.screen(this.pin.x, this.pin.z); g.beginPath(); g.moveTo(x, y); g.lineTo(x - 7.5, y - 12); g.arc(x, y - 18, 10, Math.PI - .7, .7); g.closePath(); g.fillStyle = C.red; g.fill(); g.beginPath(); g.arc(x, y - 18, 3.6, 0, 7); g.fillStyle = '#fff'; g.fill(); }
    { const [x, y] = this.screen(U.pose.x, U.pose.z); g.save(); g.translate(x, y); g.rotate(U.pose.yaw); const f = g.createRadialGradient(0, 0, 4, 0, 0, 46); f.addColorStop(0, th === 'day' ? 'rgba(218,37,29,.3)' : 'rgba(255,90,74,.34)'); f.addColorStop(1, 'rgba(218,37,29,0)'); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 46, -Math.PI / 2 - .5, -Math.PI / 2 + .5); g.fillStyle = f; g.fill(); arrow(g, 8, th); g.restore(); }
    const nice = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000].find(m => m * s > 62) || 10000; this.scaleBar.style.width = nice * s + 'px'; setText(this.scaleBar.firstChild, nice < 1000 ? nice + ' m' : nice / 1000 + ' km'); show(this.legend, s < 1.2);
  }
  labels(g, C, W, H, taken) {
    const L = this.lab; if (!L) return; const m = L.meta, s = this.s, lv = Math.log2(s) + .2, [x0, z0] = this.world(-60, -30), [x1, z1] = this.world(W + 60, H + 30); let n = 0; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const font = { 0: '500 15px "TS Display",sans-serif', 1: '500 13px "TS Display",sans-serif', 2: '600 11.5px "TS Text",sans-serif', 3: '500 italic 12px "TS Display",sans-serif', 4: '500 11.5px "TS Text",sans-serif', 5: '600 11.5px "TS Text",sans-serif', 6: '500 11px "TS Text",sans-serif' }; let last = '';
    for (let tz = Math.max(0, Math.floor(z0 / TILE) - m.tz0); tz <= Math.floor(z1 / TILE) - m.tz0; tz++) for (let tx = Math.max(0, Math.floor(x0 / TILE) - m.tx0); tx <= Math.min(m.w - 1, Math.floor(x1 / TILE) - m.tx0); tx++) { const k = tz * m.w + tx; if (k + 1 >= L.start.length) continue;
      for (let i = L.start[k]; i < L.start[k + 1]; i++) { const l = L.lv[i], kd = L.kind[i]; if (l > lv || (kd === 0 && s > .25) || (kd === 1 && s > 1.6)) continue; const x = L.x[i], z = L.z[i]; if (x < x0 || x > x1 || z < z0 || z > z1 || !inside(x, z, 100)) continue; if (++n > 700) return;
        const px = (x - this.x) * s + W / 2, py = (z - this.z) * s + H / 2, t = m.strs[L.t[i]], q = kd < 5 ? kd : kd <= 8 ? 5 : 6, f = font[q]; if (f !== last) { g.font = f; last = f; }
        g.globalAlpha = clamp((lv - l) * 5, 0, 1); g.lineWidth = 3.2; g.strokeStyle = C.halo; g.fillStyle = kd === 3 ? C.waterInk : kd === 4 ? C.park : kd === 1 ? C.soft : kd > 8 ? C.soft : C.ink;
        if (kd >= 5) { const a = L.a[i] / 250 * Math.PI, c = Math.cos(a), sn = Math.sin(a), d = Math.min(devicePixelRatio || 1, 2); g.setTransform(c * d, sn * d, -sn * d, c * d, px * d, py * d); g.strokeText(t, 0, 0); g.fillText(t, 0, 0); g.setTransform(d, 0, 0, d, 0, 0); }
        else if (kd === 2) { g.strokeText(t, px, py + 13); g.fillText(t, px, py + 13); g.beginPath(); g.arc(px, py, 4, 0, 7); g.fillStyle = C.tile; g.fill(); g.lineWidth = 2; g.strokeStyle = C.ink; g.stroke(); this.things.push({ px, py, x, z, name: t + ' station' }); taken.push([px, py]); }
        else { g.strokeText(t, px, py); g.fillText(t, px, py); } } } g.globalAlpha = 1;
  }
  /** stores you can walk into (src/modules/shops): an open door */
  shops(g, C, W, H) {
    const s = this.s, L = s > .12 && this.U.ctx.services.get('shops')?.list; if (!L) return; g.font = '600 11.5px "TS Text",sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    for (const p of L) { const [x, y] = this.screen(p.x, p.z); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue; const r = s > .5 ? 7 : 5; g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = C.red; g.fill(); g.lineWidth = 1.5; g.strokeStyle = C.tile; g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x - r * .4, y - r * .55); g.lineTo(x + r * .3, y - r * .32); g.lineTo(x + r * .3, y + r * .62); g.lineTo(x - r * .4, y + r * .5); g.fill();
      this.things.push({ px: x, py: y, x: p.x, z: p.z, name: p.name, sub: 'Go inside, ' + p.address }); if (s > .8) { g.lineWidth = 3.4; g.strokeStyle = C.halo; g.strokeText(p.name, x + r + 4, y + .5); g.fillStyle = C.ink; g.fillText(p.name, x + r + 4, y + .5); } }
  }
  landmarks(g, C, W, H, taken) {
    const s = this.s; if (s < .05) return; g.font = '500 13px "TS Display",sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; const boxes = [];
    for (const l of this.U.landmarks) { const [x, y] = this.screen(l.x, l.z); if (x < -40 || y < -20 || x > W + 40 || y > H + 20) continue; const r = 5;
      g.beginPath(); g.rect(x - r, y - r, r * 2, r * 2); g.fillStyle = C.ink; g.fill(); g.lineWidth = 1.5; g.strokeStyle = C.tile; g.stroke(); this.things.push({ px: x, py: y, x: l.x, z: l.z, name: l.name, landmark: l });
      const w = g.measureText(l.name).width; if (s < .09 && !(l.priority > 0) || boxes.some(b => x + 9 < b[2] && x + 11 + w > b[0] && y - 9 < b[3] && y + 9 > b[1])) continue; boxes.push([x + 9, y - 9, x + 11 + w, y + 9]); g.lineWidth = 3.4; g.strokeStyle = C.halo; g.strokeText(l.name, x + 10, y + .5); g.fillStyle = C.ink; g.fillText(l.name, x + 10, y + .5); }
  }
}
