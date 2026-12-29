// Go to: one search over landmarks, neighbourhoods, streets, corners, stations, stops, parks, public art and shops, plus the Places to see gallery.
import { h, ico, show, distance } from './dom.js';
import { norm, CityData } from './mapdata.js';
import { weatherName } from './icons.js';
import { llToLocal, clamp } from '../../core/util.js';
import { inside } from '../../core/edge.js';
const ICON = { landmark: 'tower', hood: 'hood', station: 'subway', street: 'street', cross: 'cross', park: 'park', water: 'water', art: 'art', place: 'shop', stop: 'bus', view: 'camera' };
/** painted sky for cards without a photograph: sun height, weather */
function sky(env, v) {
  const d = new Date(2026, (v.month || 6) - 1, 21), alt = Math.asin(clamp(env.sunAt.call({ date: d }, v.time ?? 15)[1], -1, 1)) * 57.3, w = v.weather || 'clear', stops = alt > 14 ? ['#4d87b8', '#a9cbe0'] : alt > 1 ? ['#5f8fb4', '#f3c48c'] : alt > -5 ? ['#33507c', '#e58f62'] : alt > -10 ? ['#1b2b4d', '#7a6a86'] : ['#0b1220', '#27324a'], grey = { overcast: ['#8c979d', '#c3caca'], fog: ['#a7b0b2', '#d3d8d7'], rain: ['#5a666d', '#8f9a9d'], storm: ['#39444c', '#7b8689'], snow: ['#a9b4ba', '#e6eaea'] }[w], c = grey ? (alt < -4 ? grey.map(q => `color-mix(in srgb, ${q} 34%, #0d1422)`) : grey) : stops; return `linear-gradient(${c[0]}, ${c[1]})`;
}
export const hourName = (t) => t < 5 ? 'Night' : t < 7.5 ? 'Early morning' : t < 11 ? 'Morning' : t < 14 ? 'Midday' : t < 17.5 ? 'Afternoon' : t < 20 ? 'Evening' : t < 21.6 ? 'Dusk' : 'Night';

export class GoTo {
  constructor(U) {
    this.U = U; this.sel = 0; this.res = []; this.input = h('input', { type: 'search', placeholder: 'Street, corner, landmark, station, shop', 'aria-label': 'Search Toronto', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'ts-results' });
    this.clear = h('button.ts-x', { 'aria-label': 'Clear search', hidden: true, style: { width: '44px', height: '44px', display: 'grid', placeItems: 'center' }, onclick: () => { this.input.value = ''; this.run(); this.input.focus(); } }, ico('close', 20));
    this.list = h('ul.ts-results#ts-results', { role: 'listbox', 'aria-label': 'Results' }); this.none = h('p.ts-none', { hidden: true }); this.gallery = h('div'); this.out = h('div', { hidden: true }, this.list, this.none);
    this.el = U.panel('goto', 'Go to', 'ts-over-all', this.gallery, this.out); this.el.querySelector('.ts-head').after(h('div.ts-find', ico('search'), this.input, this.clear)); this.body = this.el.querySelector('.ts-body');
    let t = 0; this.input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => this.run(), 60); });
    this.input.addEventListener('keydown', e => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d && this.res.length) { e.preventDefault(); this.select(clamp(this.sel + d, 0, this.res.length - 1), true); } else if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); if (this.dirty()) this.run(); const r = this.res[this.sel]; if (r) this.go(r); } });
    this.views = U.ctx.loadJSON('data/ui/places-to-see.json').then(d => { this.data = d?.places || []; for (const v of this.data) if (v.ll) [v.x, v.z] = llToLocal(v.ll[0], v.ll[1]); this.data = this.data.filter(v => inside(v.x, v.z, 60)); this.paint(d?.groups || []); return this.data; });
  }
  dirty() { return this.last !== this.input.value; }
  paint(groups) {
    const U = this.U, card = (v) => h('button.ts-card', { onclick: () => this.see(v) }, h('span.ts-pic', { style: { backgroundImage: sky(U.ctx.env, v) } }, v.thumb && h('img', { src: U.ctx.url(`textures/ui/places/${v.id}.jpg`), alt: '', loading: 'lazy', decoding: 'async', onerror: (e) => e.target.remove() })), h('b', { text: v.name }), h('small', { text: v.note || `${hourName(v.time ?? 15)}, ${weatherName(v.weather || 'clear').toLowerCase()}` }));
    this.gallery.replaceChildren(...groups.flatMap(g => { const L = this.data.filter(v => v.group === g.id); return L.length ? [h('h3', { text: g.name }), h('div.ts-grid', L.map(card))] : []; }));
  }
  open(o = {}) { this.from = o.from; this.input.value = o.query || ''; this.run(); this.body.scrollTop = 0; if (!this.U.coarse || o.focus) this.input.focus({ preventScroll: true }); else this.el.querySelector('h2').focus?.(); }
  see(v) { this.U.travelTo({ ...v, y: v.y, sub: v.place || '', preset: true }); }
  async run() {
    const text = this.input.value; this.last = text; const q = norm(text), id = this.rid = (this.rid || 0) + 1; show(this.clear, !!text); show(this.gallery, !q); show(this.out, !!q); this.input.setAttribute('aria-expanded', String(!!q)); if (!q) { this.res = []; return; }
    const U = this.U, words = q.split(' ').filter(w => w !== '&'), q1 = words.join(' '), out = U.city.search(text, 26), put = (kind, name, sub, x, z, w, extra) => { const s = CityData.score(norm(name), q1, words); if (s > 0) out.push({ kind, name, sub, x, z, score: s + w, ...extra }); };
    for (const l of U.landmarks) put('landmark', l.name, l.info?.kind || 'Landmark', l.x, l.z, 44, { landmark: l }); for (const v of this.data || []) put('view', v.name, 'View, ' + hourName(v.time ?? 15).toLowerCase(), v.x, v.z, 30, { view: v });
    const tr = U.ctx.services.get('transit')?.stops; if (tr) { let n = 0; for (const s of tr.values?.() || tr) { if (!s?.name) continue; const sc = CityData.score(norm(s.name), q1, words); if (sc > 40 && n++ < 8) out.push({ kind: 'stop', name: s.name, sub: 'Transit stop', x: s.x, z: s.z, score: sc - 14 }); } }
    this.render(out, text); const P = U.ctx.services.get('places'); if (P?.search && q.length > 1) { let r = []; try { r = await P.search(text); } catch { } if (id !== this.rid) return; const more = out.slice(); for (const s of (r || []).slice(0, 40)) { const sc = CityData.score(norm(s.name || ''), q1, words); more.push({ kind: 'place', name: s.name, sub: s.cat ? String(s.cat).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : 'Shop or service', x: s.x, z: s.z, score: (sc || 20) + 4 - Math.min(10, Math.hypot(s.x - U.pose.x, s.z - U.pose.z) / 2500), hoodSub: true }); } this.render(more, text, true); }
  }
  render(list, text, keep) {
    const seen = new Set(), U = this.U, cur = keep && this.res[this.sel]; list.sort((a, b) => b.score - a.score); const res = []; for (const r of list) { if (!inside(r.x, r.z, 60)) continue; const k = norm(r.name) + '|' + Math.round(r.x / 250) + '|' + Math.round(r.z / 250); if (seen.has(k)) continue; seen.add(k); res.push(r); if (res.length >= 40) break; } this.res = res;
    this.list.replaceChildren(...res.map((r, i) => { const hood = r.hoodSub || !r.sub || r.kind === 'cross' || r.kind === 'street' || r.kind === 'park' ? U.city.hoodAt(r.x, r.z) : '', sub = [r.kind === 'street' ? 'Street' : r.kind === 'cross' ? '' : r.kind === 'park' ? 'Park' : r.kind === 'water' ? 'Water' : r.sub, hood !== r.name && hood].filter(Boolean).join(', '); return h('li', { role: 'option', id: 'ts-r' + i, onclick: (e) => { if (!e.target.closest('button')) this.go(r); }, onpointermove: () => this.sel !== i && this.select(i) }, ico(ICON[r.kind] || 'pin'), h('div', h('b', { text: r.name }), sub && h('small', { text: sub })), h('span.d', { text: distance(Math.hypot(r.x - U.pose.x, r.z - U.pose.z)) }), h('button', { 'aria-label': `Show ${r.name} on the map`, title: 'Show on the map', tabindex: '-1', onclick: () => U.openPanel('map', { x: r.x, z: r.z, name: r.name, s: r.kind === 'hood' ? .5 : 1.4 }) }, ico('map', 20))); }));
    show(this.none, !res.length); this.none.textContent = `Nothing in Toronto matches “${text.trim()}”. Try a street, a corner such as “Queen and Spadina”, or a landmark.`; this.select(cur ? Math.max(0, res.indexOf(cur)) : 0);
  }
  select(i, scroll) { this.list.children[this.sel]?.setAttribute('aria-selected', 'false'); this.sel = i; const el = this.list.children[i]; el?.setAttribute('aria-selected', 'true'); if (el) this.input.setAttribute('aria-activedescendant', el.id); else this.input.removeAttribute('aria-activedescendant'); if (scroll) el?.scrollIntoView({ block: 'nearest' }); }
  go(r) { if (r.view) return this.see(r.view); this.U.travelTo({ x: r.x, z: r.z, name: r.name, landmark: r.landmark, kind: r.kind }); }
}
