// Heads-up display: street plate, compass, clock, minimap, readout, dock, prompts, toasts, landmark card.
import { h, ico, setText, show, sized, clock, MONTHS } from './dom.js';
import { icon, weatherIcon, weatherName } from './icons.js';
import { spoken } from './mapdata.js';
import { clamp } from '../../core/util.js';
const PXD = 2.4, wrap = (d) => ((d % 360) + 540) % 360 - 180;
function strip() {
  let s = ''; const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -90; d <= 450; d += 15) { const x = (d + 90) * PXD, m = ((d % 360) + 360) % 360, n = names[m]; s += n ? `<text x="${x}" y="17" ${n.length > 1 ? 'class="s"' : ''}>${n}</text>` : `<path d="M${x} 7v7"/>`; }
  return `<svg width="${540 * PXD}" height="42" aria-hidden="true"><g>${s}</g></svg>`;
}
export const MODES = [{ id: 'walk', label: 'Walk', icon: 'walk' }, { id: 'drive', label: 'Drive', icon: 'drive' }, { id: 'bike', label: 'Bike', icon: 'bike' }, { id: 'fly', label: 'Fly', icon: 'fly' }, { id: 'ride', label: 'Transit', icon: 'ride' }];

export class Hud {
  constructor(U) {
    this.U = U; this.where = { idx: -1 }; const act = (name) => () => U.toggle(name);
    this.hood = h('small'); this.street = h('b'); this.plate = h('div.ts-plate', this.hood, this.street); this.at = h('div.ts-at.ts-over'); this.place = h('div.ts-place', { hidden: true }, this.plate, this.at);
    this.compass = h('div.ts-tc', { role: 'img', 'aria-label': 'Compass', html: strip() + '<i></i>' }); sized(this.compass); this.strip = this.compass.firstChild; this.tower = h('span.ts-mark', { html: icon('tower', 22), title: 'CN Tower' }); this.tower.classList.add('ts-ico'); this.dest = h('span.ts-mark.dest', { hidden: true }); this.compass.append(this.tower, this.dest);
    this.time = h('b'); this.wicon = h('span.ts-ico'); this.wtext = h('small'); this.clockBtn = h('button.ts-clock.ts-over', { 'aria-label': 'Time and weather', title: 'Time and weather (T)', onclick: act('time') }, this.wicon, this.time, this.wtext);
    this.menu = h('button.ts-tile.ts-menu', { 'aria-label': 'Menu', onclick: act('menu') }, ico('menu'));
    this.num = h('b'); this.unit = h('span'); this.read = h('div.ts-read.ts-over', { hidden: true }, this.num, this.unit);
    this.modeIcon = h('span.ts-ico'); this.modeText = h('span'); this.modeBtn = h('button.ts-tile', { 'aria-expanded': 'false', title: 'How you get around (1 to 5)', onclick: act('travel') }, this.modeIcon, this.modeText);
    const tile = (name, i, label, key) => h('button.ts-tile', { title: `${label} (${key})`, 'aria-label': label, data: { panel: name }, onclick: act(name) }, ico(i), h('span', { text: label }));
    this.dock = h('div.ts-strip.ts-dock', { role: 'toolbar', 'aria-label': 'Toronto Simulator' }, this.modeBtn, tile('goto', 'search', 'Go to', 'G'), tile('map', 'map', 'Map', 'M'), tile('time', 'time', 'Time', 'T'), tile('photo', 'camera', 'Photo', 'P'), tile('settings', 'settings', 'Settings', 'O'));
    this.card = h('div.ts-br'); this.live = h('div.ts-live', { role: 'status', 'aria-live': 'polite' });
    this.el = h('div.ts-hud', h('div.ts-tl', this.place), this.compass, h('div.ts-tr', this.clockBtn, this.menu), h('div.ts-bl', U.mini.el, this.read), h('div.ts-bc', this.dock), this.card); this.t = 0; this.dwell = 0;
  }
  setMode(m) { const q = MODES.find(x => x.id === m) || (m === 'tour' ? { icon: 'fly', label: 'Sky tour' } : MODES[0]); if (this.shownMode === q.label) return; this.shownMode = q.label; this.modeIcon.innerHTML = icon(q.icon); this.modeText.textContent = q.label; }
  setPanel(name) { for (const b of this.dock.querySelectorAll('[data-panel]')) b.setAttribute('aria-pressed', String(b.dataset.panel === name)); this.modeBtn.setAttribute('aria-expanded', String(name === 'travel')); }
  update(dt) {
    const U = this.U, p = U.pose; const W = this.compass.__w; if (W) { const yaw = ((p.yaw * 57.29578) % 360 + 360) % 360, k = Math.round(yaw * 10) + W * 4096; if (k !== this.ck) { this.ck = k; this.strip.style.transform = `translateX(${(W / 2 - (yaw + 90) * PXD).toFixed(1)}px)`; this.bear(this.tower, 0, 0, yaw); } if (U.route) this.bear(this.dest, U.route.to[0], U.route.to[1], yaw); show(this.dest, !!U.route && !this.dest.__out); }
    this.t += dt; if (this.t < .25) return; const step = this.t; this.t = 0; const e = U.ctx.env;
    setText(this.time, clock(e.time)); const w = weatherIcon(e.weather, e.night > .5); if (w !== this.wk) { this.wk = w; this.wicon.innerHTML = icon(w, 24); } setText(this.wtext, `${weatherName(e.weather)}, ${MONTHS[e.date.getMonth()]}`);
    this.setMode(p.mode); this.locate(p); this.gauge(p); this.landmark(step, p);
  }
  bear(el, x, z, yaw) { const p = this.U.pose, d = Math.hypot(x - p.x, z - p.z), b = Math.atan2(x - p.x, -(z - p.z)) * 57.29578, r = wrap(b - yaw), out = Math.abs(r) > 62 || d < 25; el.__out = out; if (el === this.tower) show(el, !out); if (!out) el.style.transform = `translateX(${(r * PXD).toFixed(1)}px)`; }
  locate(p) {
    const w = this.U.city.where(p.x, p.z, this.where); if (w.idx < 0 && w.hood === '' && !this.U.city.ok) return; this.where = w; const high = p.alt > 90 && p.mode !== 'drive', street = high ? '' : w.street;
    show(this.place, !!(street || w.hood)); if (street) { setText(this.street, street); setText(this.hood, w.hood); show(this.hood, !!w.hood); } else { setText(this.street, w.hood); show(this.hood, false); }
    const t = street && w.cross ? (w.near < 45 ? 'at ' : 'near ') + spoken(w.cross) : high ? '' : ''; setText(this.at, t); show(this.at, !!t); const key = street + '|' + w.hood; if (key !== this.pk) { this.pk = key; this.U.wake(4, true); }
  }
  gauge(p) {
    let n = '', u = ''; if (p.mode === 'fly' || p.mode === 'tour') { n = p.alt < 1000 ? Math.round(p.alt / (p.alt > 100 ? 10 : 1)) * (p.alt > 100 ? 10 : 1) + ' m' : (p.alt / 1000).toFixed(1) + ' km'; u = `above ground, ${Math.round(p.speed * 3.6 / 5) * 5} km/h`; } else if (p.mode === 'drive' || p.mode === 'bike' || p.mode === 'ride') { n = String(Math.round(p.speed * 3.6)); u = 'km/h'; } show(this.read, !!n); setText(this.num, n); setText(this.unit, u);
  }
  /** card for the landmark you are looking at or standing beside */
  landmark(dt, p) {
    const L = this.U.landmarks; let b = null, bs = 0; const fx = Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    for (const l of L) { if (!l.info) continue; const dx = l.x - p.x, dz = l.z - p.z, d = Math.hypot(dx, dz), H = parseFloat(l.info.height) || 40, reach = clamp(H * 5, 160, 1100); if (d > reach) continue; const c = d < 1 ? 1 : (dx * fx + dz * fz) / d, near = d < 55, tol = clamp(Math.atan2(Math.max(18, H * .16), d), .09, .5); if (!near && c < Math.cos(tol)) continue; const s = (near ? 1.5 : c) * (1 - d / reach * .6); if (s > bs) { bs = s; b = l; } }
    if (b === this.cand) this.dwell += dt; else { this.cand = b; this.dwell = 0; } this.off = b === this.shown ? 0 : (this.off || 0) + dt;
    if (this.shown && (this.off > 5 || this.dismissed === this.shown)) { this.shown = null; this.card.replaceChildren(); }
    if (b && b !== this.shown && b !== this.dismissed && this.dwell > .9 && p.speed < 45) this.showCard(b); if (!b && this.dwell > 8) this.dismissed = null;
  }
  showCard(l) {
    this.shown = l; this.off = 0; const i = l.info, facts = [i.built && `Built ${i.built}`, i.architect, i.height && (/[a-z]/i.test(String(i.height)) ? i.height : i.height + ' m')].filter(Boolean).join(', ');
    this.card.replaceChildren(h('div.ts-lm', h('h3', { text: l.name }), facts && h('p.facts', { text: facts }), i.text && h('p.about', { text: i.text }), h('div.ts-actions', h('button.ts-link', { onclick: () => { this.dismissed = l; this.shown = null; this.card.replaceChildren(); } }, 'Hide'))));
  }
  toast(text, { ms = 2800 } = {}) { const old = this.live.querySelectorAll('.ts-toast'); if (old.length > 1) old[0].remove(); for (const o of old) if (o.textContent === text) o.remove(); const t = h('div.ts-toast', { text }); this.live.prepend(t); setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 380); }, ms); return () => t.remove(); }
  prompt(text, { key = 'E', onUse } = {}) { this.pr?.remove(); this.pr = null; if (!text) return () => { }; const el = this.pr = h('button.ts-prompt', { onclick: () => onUse?.(), tabindex: '-1' }, h('kbd', { text: key }), h('span', { text })); this.live.append(el); return () => { el.remove(); if (this.pr === el) this.pr = null; }; }
}
