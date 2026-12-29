// Time and weather: the real sun path for the chosen date, a month strip of daylight hours, clock speed and weather.
import { h, ico, clock, MONTHS, choice } from './dom.js';
import { WEATHER } from './icons.js';
import { clamp, midMonth } from '../../core/util.js';
const W = 640, H = 196, L = 14, R = 14, Y0 = 134, UP = 1.42, DN = .5, X = (t) => L + t / 24 * (W - L - R), Y = (deg) => Y0 - (deg > 0 ? deg * UP : deg * DN);
const SPEED = [{ id: 0, label: 'Stopped' }, { id: 1, label: 'Real time' }, { id: 60, label: '1 min a second' }, { id: 900, label: '15 min a second' }];
export const altAt = (env, t) => Math.asin(clamp(env.sunAt(t)[1], -1, 1)) * 57.29578;
/** hours when the sun crosses `deg` going up / down (null in none) */
export function crossings(env, deg = -0.833) { let up = null, down = null, p = altAt(env, 0); for (let t = 0; t < 24; t += .25) { const n = altAt(env, t + .25), k = t + .25 * (deg - p) / (n - p || 1); if (p < deg && n >= deg) up = k; if (p >= deg && n < deg) down = k; p = n; } return [up, down]; }

export class TimePanel {
  constructor(U) {
    this.U = U; const e = this.env = U.ctx.env; this.svg = h('div', { html: `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs><linearGradient id="ts-day" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5f9ecb" stop-opacity=".55"/><stop offset="1" stop-color="#f0a868" stop-opacity=".5"/></linearGradient><clipPath id="ts-up"><rect x="0" y="-20" width="${W}" height="${Y0 + 20}"/></clipPath></defs><path class="fill" clip-path="url(#ts-up)" fill="url(#ts-day)"/><path class="arc" fill="none" stroke="currentColor" stroke-width="2"/><path d="M${L} ${Y0}H${W - R}" stroke="currentColor" stroke-width="2"/><g class="hrs"></g><text class="rise"/><text class="set"/><circle class="sun" r="11"/><text class="now"/></svg>` });
    const s = this.svg.firstChild; this.q = (c) => s.querySelector('.' + c); s.querySelector('.hrs').innerHTML = [0, 6, 12, 18, 24].map(t => `<path d="M${X(t)} ${H - 22}v5" stroke="currentColor"/><text x="${X(t)}" y="${H - 7}" style="text-anchor:${t ? t > 23 ? 'end' : 'middle' : 'start'}">${t === 12 ? 'noon' : t % 24 ? clock(t).replace(':00', '') : 'midnight'}</text>`).join('');
    this.dial = h('div.ts-dial', { role: 'slider', tabindex: '0', 'aria-label': 'Time of day', 'aria-valuemin': '0', 'aria-valuemax': '24' }, this.svg.firstChild);
    const at = (ev) => { const r = this.dial.getBoundingClientRect(), t = ((ev.clientX - r.left) / r.width * W - L) / (W - L - R) * 24; this.set(clamp(t, 0, 23.999)); };
    this.dial.addEventListener('pointerdown', ev => { this.dial.setPointerCapture(ev.pointerId); this.drag = true; at(ev); }); this.dial.addEventListener('pointermove', ev => this.drag && at(ev)); for (const n of ['pointerup', 'pointercancel']) this.dial.addEventListener(n, () => this.drag = false);
    this.dial.addEventListener('keydown', ev => { const d = { ArrowRight: 1 / 6, ArrowUp: 1 / 6, ArrowLeft: -1 / 6, ArrowDown: -1 / 6, PageUp: 1, PageDown: -1 }[ev.key]; if (d) this.set(e.time + d); else if (ev.key === 'Home') this.set(0); else if (ev.key === 'End') this.set(23.98); else return; ev.preventDefault(); ev.stopPropagation(); });
    const [deg, asc] = [null, null]; const when = [['Sunrise', () => crossings(e, .6)[0]], ['Midday', () => 12 + (e.date.getMonth() > 1 && e.date.getMonth() < 10 ? 1.3 : .3)], ['Golden hour', () => crossings(e, 7)[1]], ['Dusk', () => crossings(e, -4.5)[1]], ['Night', () => Math.min(23.4, (crossings(e, -14)[1] || 23) + .4)]];
    this.when = h('div.ts-when', when.map(([n, f]) => h('button', { onclick: () => this.glide(f() ?? 12) }, n)));
    this.months = h('div.ts-months', { role: 'radiogroup', 'aria-label': 'Month' }, MONTHS.map((m, i) => { const d = new Date(2026, i, 21), k = { sunAt: (t) => e.sunAt.call({ date: d }, t) }, [a, b] = crossings(k); return h('button', { role: 'radio', title: `${m}, ${(b - a).toFixed(1)} hours of daylight`, 'aria-label': m, onclick: () => this.month(i) }, h('i', { style: { height: Math.round((b - a - 7.5) * 6) + 'px' } }), h('span', { text: innerWidth < 720 ? m[0] : m.slice(0, 3) })); }));
    this.months.addEventListener('keydown', ev => { const d = { ArrowRight: 1, ArrowLeft: -1 }[ev.key]; if (!d) return; ev.preventDefault(); ev.stopPropagation(); this.month((e.date.getMonth() + d + 12) % 12); this.months.children[e.date.getMonth()].focus(); });
    this.speed = choice({ label: 'Clock speed', items: SPEED, value: e.timeScale, onchange: v => { e.timeScale = v; } }); this.weather = choice({ cls: 'ts-weather', label: 'Weather', items: WEATHER.map(([id, label]) => ({ id, label, icon: id })), value: e.weatherAuto ? 'changeable' : e.weather, onchange: v => U.setWeather(v, 6) });
    this.el = U.panel('time', 'Time and weather', 'ts-low', this.dial, this.when, h('h3', { text: 'Weather' }), this.weather, h('div.ts-two', h('div', h('h3', { text: 'Month' }), this.months), h('div', h('h3', { text: 'Clock' }), this.speed)));
  }
  set(t) { this.anim = null; this.env.time = (t + 24) % 24; this.sync(); }
  glide(t) { if (this.U.reduced) return this.set(t); this.anim = { a: this.env.time, b: t, k: 0 }; }
  month(i) { this.env.date = midMonth(i); this.U.ctx.events.emit('season', this.env.date); this.key = ''; this.sync(); }
  open() { this.key = ''; this.speed.set(SPEED.reduce((a, b) => Math.abs(b.id - this.env.timeScale) < Math.abs(a.id - this.env.timeScale) ? b : a).id); this.sync(); this.dial.focus({ preventScroll: true }); }
  update(dt) { if (this.anim) { const a = this.anim; a.k = Math.min(1, a.k + dt / 1.6); const s = a.k * a.k * (3 - 2 * a.k); this.env.time = a.a + (a.b - a.a) * s; if (a.k >= 1) this.anim = null; } if (!this.el.hidden) this.sync(); }
  sync() {
    const e = this.env, k = e.date.getMonth() + '|' + e.time.toFixed(3) + '|' + e.weather + e.weatherAuto; if (k === this.key) return; this.key = k; const m = e.date.getMonth();
    if (m !== this.m) { this.m = m; let d = ''; for (let t = 0; t <= 24; t += .25) d += (t ? 'L' : 'M') + X(t).toFixed(1) + ' ' + Y(altAt(e, t)).toFixed(1); this.q('arc').setAttribute('d', d); this.q('fill').setAttribute('d', d + `L${X(24)} ${Y0}L${X(0)} ${Y0}Z`); const [a, b] = crossings(e); this.rise = a; this.sets = b; for (const [n, t, off] of [['rise', a, -1], ['set', b, 1]]) { const el = this.q(n); el.setAttribute('x', X(t) + off * 44); el.setAttribute('y', Y0 - 9); el.textContent = clock(t); } [...this.months.children].forEach((b, i) => { b.setAttribute('aria-checked', String(i === m)); b.tabIndex = i === m ? 0 : -1; }); }
    const x = X(e.time), y = Y(altAt(e, e.time)), sun = this.q('sun'), now = this.q('now'); sun.setAttribute('cx', x); sun.setAttribute('cy', y); now.setAttribute('x', clamp(x, 58, W - 58)); now.setAttribute('y', y > Y0 - 34 && y < Y0 + 6 ? y - 24 : y > Y0 ? Y0 - 34 : y - 22 < 22 ? y + 40 : y - 22); now.textContent = clock(e.time); this.dial.setAttribute('aria-valuenow', e.time.toFixed(2)); this.dial.setAttribute('aria-valuetext', clock(e.time)); this.weather.set(e.weatherAuto ? 'changeable' : e.weather);
  }
}
