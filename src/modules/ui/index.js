// Interface. Service `ui`: toast(text,{ms}), prompt(text|null,{key,onUse}) -> remove(), openPanel(name,opts), closePanel(), panel, blocking, travelTo({x,z,yaw,pitch,y,name}), setHidden(v).
// Panels: goto map time travel settings help credits menu photo. Events: 'ui:panel' {name}, 'ui:photo' {on}, 'ui:settings' {...}, 'ui:reveal'.
import './ui.css';
import { h, ico, show, store, trapTab, distance } from './dom.js';
import { CityData } from './mapdata.js';
import { TileStore, Minimap, CityMap } from './map.js';
import { Hud, MODES } from './hud.js';
import { TimePanel } from './time.js';
import { GoTo } from './goto.js';
import { Settings } from './settings.js';
import { Photo } from './photo.js';
import { clamp, midMonth } from '../../core/util.js';
import { inside } from '../../core/edge.js';
export const order = 900;                 // last: sees the final camera of the frame
const MODAL = new Set(['goto', 'map', 'settings', 'help', 'credits', 'menu', 'photo']), FULL = new Set(['goto', 'map', 'photo']);
const sleep = (ms) => new Promise(r => setTimeout(r, ms)), mq = (q) => { try { return matchMedia(q).matches; } catch { return false; } };

class UI {
  constructor(ctx) {
    this.ctx = ctx; this.pose = { x: ctx.camera.position.x, y: 0, z: ctx.camera.position.z, yaw: 0, pitch: 0, alt: 0, speed: 0, mode: 'walk' }; this.panels = new Map(); this.name = null; this.vehicles = []; this.vehiclesTick = 0; this.route = null; this.theme = ctx.env.night > .6 ? 'night' : 'day'; this.coarse = mq('(pointer: coarse)'); this.prefs = { calm: false, view: 1, volume: 1, ...store.get('prefs', {}) }; this.awake = 8; this.vt = 0; this.rt = 0;
    this.city = new CityData(ctx); this.tiles = new TileStore(ctx); this.root = h('div.ts', { data: { theme: this.theme } }); (ctx.ui || document.body).append(this.root);
    this.mini = new Minimap(this); this.hud = new Hud(this); this.root.append(this.hud.el); this.map = new CityMap(this); this.panels.set('map', this.map); this.root.append(this.map.el);
    this.time = new TimePanel(this); this.panels.set('time', this.time); this.goto = new GoTo(this); this.panels.set('goto', this.goto); this.settings = new Settings(this); this.photo = new Photo(this); this.panels.set('photo', this.photo); this.makeTravel(); this.root.append(this.hud.live); this.layout(); this.applyPrefs();
    addEventListener('resize', () => this.layout()); addEventListener('keydown', e => this.key(e)); for (const t of ['pointermove', 'pointerdown', 'wheel']) addEventListener(t, () => { if (!document.pointerLockElement) this.wake(7); }, { passive: true, capture: true }); addEventListener('focusin', () => this.wake(7));
    ctx.canvas.addEventListener('pointerdown', () => { if (this.name && !FULL.has(this.name)) this.closePanel(); }); document.addEventListener('pointerlockchange', () => { this.lockT = document.pointerLockElement ? 2.5 : 0; this.wake(7); });
    ctx.events.on('mode', () => this.wake(6)); ctx.events.on('weather', () => { this.time.key = ''; }); ctx.events.on('quality', () => this.applyPrefs()); ctx.events.on('ui:reveal', () => this.wake(10));
  }
  get landmarks() { return this.ctx.services.get('landmarks')?.list || []; }
  get reduced() { return this.prefs.calm || mq('(prefers-reduced-motion: reduce)'); }
  get blocking() { return MODAL.has(this.name) || !!this.travelling; }
  panel(name, title, cls, ...body) { const id = 'ts-h-' + name, el = h('section.ts-panel.' + cls, { hidden: true, role: 'dialog', 'aria-labelledby': id, 'aria-modal': String(MODAL.has(name)) }, h('header.ts-head', h('h2#' + id, { text: title, tabindex: '-1' }), h('button.ts-x', { 'aria-label': 'Close', onclick: () => this.closePanel() }, ico('close'))), h('div.ts-body', ...body)); el.addEventListener('keydown', e => MODAL.has(name) && trapTab(e, el)); this.root.append(el); return el; }
  simple(name, title, cls, body, open) { const p = { el: this.panel(name, title, cls, ...body), open: open || (() => { }) }; this.panels.set(name, p); return p; }
  makeTravel() {
    const go = (m) => { this.closePanel(); this.setMode(m); }, items = () => MODES.map((m, i) => h('button.ts-tile', { onclick: () => go(m.id), title: `${m.label} (${i + 1})`, data: { mode: m.id } }, ico(m.icon), h('span', { text: m.label })));
    const el = h('div.ts-strip.ts-modes', { hidden: true, role: 'group', 'aria-label': 'How you get around' }, items()); this.hud.dock.parentNode.append(el); const mark = (root) => { for (const b of root.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === this.pose.mode)); }; this.panels.set('travel', { el, open: () => { mark(el); el.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true }); } });
    const big = (i, t, f) => h('button', { onclick: f }, ico(i, 28), h('span', { text: t })), to = (n) => () => this.openPanel(n), modes = h('div.ts-choice', MODES.map(m => h('button', { onclick: () => go(m.id), data: { mode: m.id }, role: 'radio' }, ico(m.icon), h('span', { text: m.label }))));
    this.simple('menu', 'Toronto', 'ts-side', [h('div.ts-big', big('search', 'Go to', to('goto')), big('map', 'Map', to('map')), big('time', 'Time', to('time')), big('camera', 'Photo', to('photo')), big('settings', 'Settings', to('settings')), big('hide', 'Hide all', () => { this.closePanel(); this.setHidden(true); })), h('h3', { text: 'Get around' }), modes], () => { for (const b of modes.children) b.setAttribute('aria-checked', String(b.dataset.mode === this.pose.mode)); });
  }
  layout() { const c = innerWidth < 720 || (this.coarse && Math.min(innerWidth, innerHeight) < 600); this.compact = c; c ? this.root.dataset.compact = '' : delete this.root.dataset.compact; this.map.dirty = true; }
  applyPrefs(save) { const p = this.prefs, t = this.ctx.tiles; if (save) store.set('prefs', p); t.scale = this.ctx.quality.viewScale * p.view; p.calm ? this.root.dataset.calm = '' : delete this.root.dataset.calm; const a = this.ctx.services.get('audio'); try { a?.setVolume ? a.setVolume(p.volume) : a && 'volume' in a && (a.volume = p.volume); } catch { } this.ctx.events.emit('ui:settings', { ...p }); }
  // --- panels -----------------------------------------------------------------------------------------------------
  toggle(name, o) { this.name === name ? this.closePanel() : this.openPanel(name, o); }
  openPanel(name, o = {}) {
    if (name === 'travel' && this.compact) name = 'menu';
    const P = this.panels.get(name); if (!P) return false; if (this.hidden) this.setHidden(false); const prev = this.name; if (prev && prev !== name) this.shut(prev); if (!prev) this.focusBack = document.activeElement; this.name = name; try { document.pointerLockElement && document.exitPointerLock(); } catch { }
    P.el && show(P.el, true); FULL.has(name) ? this.root.dataset.full = '' : delete this.root.dataset.full; P.open?.(o); if (MODAL.has(name) && !P.el?.contains(document.activeElement)) P.el?.querySelector('h2')?.focus({ preventScroll: true }); this.hud.setPanel(name); this.wake(7); this.ctx.events.emit('ui:panel', { name }); return true;
  }
  shut(name) { const P = this.panels.get(name); P.close?.(); P.el && show(P.el, false); }
  closePanel() { if (!this.name) return; this.shut(this.name); this.name = null; delete this.root.dataset.full; this.hud.setPanel(null); const f = this.focusBack; if (f && f !== document.body && f.isConnected && f !== this.ctx.canvas && f.offsetParent) f.focus({ preventScroll: true }); else this.ctx.canvas.focus({ preventScroll: true }); this.ctx.events.emit('ui:panel', { name: null }); }
  setHidden(v) { this.hidden = !!v; if (v) { this.closePanel(); this.root.dataset.hidden = ''; if (this.compact) { this.unhide ||= h('button', { 'aria-label': 'Show the interface', style: { position: 'absolute', right: '0', top: '0', width: '72px', height: '72px', pointerEvents: 'auto' }, onclick: () => this.setHidden(false) }); this.root.append(this.unhide); } } else { delete this.root.dataset.hidden; this.unhide?.remove(); this.wake(7); } }
  wake(s = 6, soft) { this.awake = Math.max(this.awake, s); if (!soft) this.lockT = Math.max(this.lockT || 0, document.pointerLockElement ? 0 : 4); }
  key(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK' && !e.defaultPrevented) { e.preventDefault(); this.toggle('goto', { focus: true }); } return; }
    if (e.key === 'Escape') { if (this.photo.escape?.()) return; if (this.name) { e.preventDefault(); this.closePanel(); } else if (this.hidden) this.setHidden(false); return; } const a = document.activeElement; if (e.repeat || /^(text|search|number)$/.test(a?.type || '') || a?.isContentEditable) return; if (this.name === 'photo') return;
    const k = e.key === '?' ? 'help' : { KeyM: 'map', KeyG: 'goto', Slash: 'goto', KeyT: 'time', KeyP: 'photo', KeyO: 'settings' }[e.code]; if (k) { e.preventDefault(); this.toggle(k, { focus: true }); } else if (e.code === 'KeyH') this.setHidden(!this.hidden); else if (/^Digit[1-5]$/.test(e.code) && !this.blocking) this.setMode(MODES[+e.code[5] - 1].id);
  }
  // --- world ------------------------------------------------------------------------------------------------------
  toast(text, o) { return this.hud.toast(String(text), o); }
  prompt(text, o) { return this.hud.prompt(text, o); }
  setMode(m) { const p = this.ctx.services.get('player'); if (!p) return this.toast('Movement is still loading'); try { p.setMode(m); } catch (e) { console.error(e); } }
  setWeather(w, s = 6) { const k = this.ctx.services.get('sky'); if (k?.setWeather) k.setWeather(w, s); else { this.ctx.env.weather = w; this.ctx.events.emit('weather', w); } this.time.key = ''; }
  setRoute(x, z, name) {
    const p = this.pose, from = [p.x, p.z], to = [x, z]; let r = null; const R = this.ctx.services.get('roads'); try { r = R?.route?.(from, to); } catch (e) { console.warn('route', e); }
    Promise.resolve(r).then(r => { let pts = Array.isArray(r) ? r : r?.points || r?.pts || r?.path; if (pts?.length) pts = pts.map(q => Array.isArray(q) ? (q.length > 2 ? [q[0], q[2]] : q) : [q.x, q.z]); const real = pts?.length > 1; if (!real) pts = [from, to]; let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); this.route = { pts, to, name, v: Date.now(), length: L, real }; this.toast(`${name}: ${distance(L)}${real ? '' : ' in a straight line'}. Follow the red line`); if (this.name === 'map') this.closePanel(); });
  }
  clearRoute() { this.route = null; this.mini.key = ''; this.map.dirty = true; }
  /** a good place to stand when all we know is a point: on the street in front, facing it */
  approach(t) {
    const L = t.landmark, H = parseFloat(L?.info?.height) || 0; if (L?.view) return { ...L.view }; if (!L && !['place', 'art', 'stop', 'station'].includes(t.kind)) { const s = this.city.street(t.x, t.z, 60); return { x: t.x, z: t.z, yaw: s && Math.abs(s.ax) + Math.abs(s.az) ? Math.atan2(s.ax * (s.az > 0 ? -1 : 1), Math.abs(s.az)) * 57.2958 : undefined }; }
    const D = L ? clamp(H * .75, 55, 230) : 16; let b = null, bs = 1e9; for (let i = 0; i < 24; i++) { const a = i / 24 * 6.2832, d = L ? D : 10 + (i % 3) * 8, x = t.x + Math.sin(a) * d, z = t.z - Math.cos(a) * d, s = this.city.street(x, z, 60), q = (s ? Math.max(0, s.dist - 4) : 70) + (this.ctx.services.get('buildings')?.at?.(x, z) ? 300 : 0) + (L ? Math.abs(Math.cos(a) + 1) * 8 : 0); if (q < bs) { bs = q; b = [x, z]; } }
    return { x: b[0], z: b[1], yaw: Math.atan2(t.x - b[0], -(t.z - b[1])) * 57.2958, pitch: L ? clamp(Math.atan2(H * .42, Math.hypot(t.x - b[0], t.z - b[1])) * 57.2958, 0, 48) : 2 };
  }
  async travelTo(t) {
    if (this.travelling || !Number.isFinite(t.x)) return; if (!inside(t.x, t.z, 40)) { this.toast(`${t.name || 'That place'} is beyond the edge of the map`); return; } this.travelling = true; const { ctx } = this, wall = window.tosimWall, near = Math.hypot(t.x - this.pose.x, t.z - this.pose.z) < 250 && !t.weather, P = ctx.services.get('player');
    try {
      this.closePanel(); const w = this.city.where(t.x, t.z), name = t.name || w.street || w.hood || 'Toronto', hood = t.sub ?? (w.hood !== name ? w.hood : ''); if (wall && !near) { wall.arrive(name, hood, t.time != null ? t.time > 20.6 || t.time < 6 : ctx.env.night > .5); await sleep(300); }
      if (t.time != null) ctx.env.time = t.time; if (t.month) { ctx.env.date = midMonth(t.month - 1); ctx.events.emit('season', ctx.env.date); } if (t.preset || t.weather) this.setWeather(t.weather || 'clear', 0);
      const v = t.yaw == null && !t.preset ? { ...t, ...this.approach(t) } : t, fly = v.y != null; if (P?.setMode) { const now = P.mode; if (fly && now !== 'fly') P.setMode('fly'); else if (!fly && (t.preset || !['fly', 'walk', 'drive', 'bike'].includes(now))) now !== 'walk' && P.setMode('walk'); await ctx.terrain.load(Math.floor(v.x / 1024), Math.floor(v.z / 1024)); P.teleport(v.x, v.z, v.yaw, fly ? (typeof v.y === 'string' ? ctx.heightAt(v.x, v.z) + parseFloat(v.y) : v.y) : undefined); if (v.pitch != null) P.look?.(v.yaw ?? P.yaw, v.pitch); }
      else { await ctx.terrain.load(Math.floor(v.x / 1024), Math.floor(v.z / 1024)); ctx.engine.setCam(v.x, v.y ?? '+1.7', v.z, v.yaw || 0, v.pitch || 0); }
      if (this.route && Math.hypot(this.route.to[0] - t.x, this.route.to[1] - t.z) < 60) this.clearRoute();
      if (wall && !near) { const t0 = performance.now(); let calm = 0; await sleep(650); while (performance.now() - t0 < 8000 && calm < 3) { calm = ctx.tiles.busy === 0 && !P?._?.hold ? calm + 1 : 0; await sleep(140); } if (v.pitch != null && P?.look && P.mode !== 'drive') P.look(v.yaw ?? P.yaw, v.pitch); }
    } catch (e) { console.error('travelTo', e); } finally { this.travelling = false; if (wall?.up) wall.leave(); this.wake(9); this.ctx.canvas.focus({ preventScroll: true }); }
  }
  readVehicles() {
    const V = this.ctx.services.get('transit')?.vehicles; if (!V) { if (this.vehicles.length) { this.vehicles = []; this.vehiclesTick++; } return; } const out = []; for (const v of V.values?.() || V) { const p = v.position || v.pos || v; const x = p.x ?? p[0], z = p.z ?? p[2] ?? p[1]; if (!Number.isFinite(x) || !Number.isFinite(z) || !inside(x, z, 20)) continue; const r = v.route ?? v.line ?? '', rn = typeof r === 'object' ? r.short || r.ref || r.name || '' : String(r); const c = v.colour ?? v.color ?? r?.colour ?? r?.color; out.push({ x, z, id: v.id, short: rn.length < 5 ? rn : '', name: v.name || [rn, r?.name !== rn && r?.name].filter(Boolean).join(' ') || 'Transit vehicle', sub: v.headsign || v.destination || v.kind || v.type || '', colour: typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : c }); } this.vehicles = out; this.vehiclesTick++;
  }
  update(dt) {
    const { ctx, pose } = this, c = ctx.camera, P = ctx.services.get('player'), m = c.matrixWorld.elements, x = c.position.x, z = c.position.z; pose.yaw = Math.atan2(-m[8], m[10]) ; if (Math.abs(m[9]) > .995) pose.yaw = -c.rotation.y; pose.pitch = Math.asin(clamp(-m[9], -1, 1)); const v = P?.speedKmh != null ? P.speedKmh / 3.6 : dt > 0 ? Math.min(400, Math.hypot(x - pose.x, z - pose.z) / dt) : 0; pose.speed += (v - pose.speed) * Math.min(1, dt * 8); pose.x = x; pose.z = z; pose.y = c.position.y; pose.alt = c.position.y - Math.max(0, ctx.heightAt(x, z)); pose.mode = P?.mode === 'intro' ? 'fly' : P?.mode || 'fly';
    const th = ctx.env.night > (this.theme === 'night' ? .45 : .62) ? 'night' : 'day'; if (th !== this.theme) { this.theme = th; this.root.dataset.theme = th; this.map.dirty = true; this.mini.key = ''; }
    if (!ctx.params.has('shot')) this.awake -= dt; if (this.lockT > 0) this.lockT -= dt; const locked = !!document.pointerLockElement, idle = this.awake <= 0 && !this.name, quiet = locked && !(this.lockT > 0); if (idle !== this.isIdle) { this.isIdle = idle; idle ? this.root.dataset.idle = '' : delete this.root.dataset.idle; } if (quiet !== this.isQuiet) { this.isQuiet = quiet; quiet ? this.root.dataset.quiet = '' : delete this.root.dataset.quiet; } if (locked && pose.speed > .5) this.awake = Math.max(this.awake, 2);
    this.vt -= dt; if (this.vt <= 0) { this.vt = this.name === 'map' ? .2 : .5; this.readVehicles(); } this.rt -= dt; if (this.route && this.rt <= 0) { this.rt = .5; this.trimRoute(); }
    this.settings.update(dt); this.time.update(dt); if (this.name === 'photo') { this.photo.update(dt); return; } if (!this.hidden && !(this.name && FULL.has(this.name))) { this.hud.update(dt); if (!idle) this.mini.update(dt, pose); } if (this.name === 'map') this.map.update(dt);
  }
  /** drop the part of the route already travelled; arrival clears it; wander off and it is planned again */
  trimRoute() { const r = this.route, p = this.pose; if (Math.hypot(r.to[0] - p.x, r.to[1] - p.z) < 32) { this.toast(`You’re at ${r.name}`); this.clearRoute(); return; } let b = 0, bd = 1e9; for (let i = 0; i < r.pts.length; i++) { const d = Math.hypot(r.pts[i][0] - p.x, r.pts[i][1] - p.z); if (d < bd) { bd = d; b = i; } } if (!r.real) { r.pts[0] = [p.x, p.z]; r.v++; } else if (b > 0 && bd < 40) { r.pts.splice(0, b); r.v++; } }
}

export default async function create(ctx) {
  if (ctx.params.has('shot') && ctx.params.get('ui') !== '1') { const off = () => { }; ctx.services.provide('ui', { toast: () => off, prompt: () => off, openPanel: () => false, closePanel: off, panel: null, blocking: false, setHidden: off, travelTo: off, off: true }); return {}; }
  const U = new UI(ctx);
  ctx.services.provide('ui', { toast: (t, o) => U.toast(t, o), prompt: (t, o) => U.prompt(t, o), openPanel: (n, o) => U.openPanel(n, o), closePanel: () => U.closePanel(), get panel() { return U.name; }, get blocking() { return U.blocking; }, setHidden: (v) => U.setHidden(v), get hidden() { return !!U.hidden; }, travelTo: (t) => U.travelTo(t), setRoute: (x, z, n) => U.setRoute(x, z, n), clearRoute: () => U.clearRoute(), where: (x, z) => U.city.where(x, z), city: U.city, get compact() { return U.compact; }, _: U });
  ctx.services.when('audio').then(() => U.applyPrefs()); return { order, update: (dt) => U.update(dt), ui: U };
}
