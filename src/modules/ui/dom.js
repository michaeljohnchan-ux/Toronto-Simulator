// Tiny DOM helpers and formatting shared by every screen.
import { icon } from './icons.js';
/** h('div.a.b#id', {attr, onclick, text, html, style, data}, ...children) */
export function h(sel, props, ...kids) {
  const [head, id] = sel.split('#'), [tag, ...cls] = head.split('.'), el = document.createElement(tag || 'div');
  if (cls.length) el.className = cls.join(' '); if (id) el.id = id; if (tag === 'button') el.type = 'button';
  if (props && (props.nodeType || typeof props !== 'object' || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const k in props || {}) { const v = props[k]; if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'text') el.textContent = v; else if (k === 'html') el.innerHTML = v; else if (k === 'style') for (const s in v) s.startsWith('--') ? el.style.setProperty(s, v[s]) : el.style[s] = v[s];
    else if (k === 'data') Object.assign(el.dataset, v); else if (k in el && typeof v !== 'string' && k !== 'list') el[k] = v; else el.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(3)) if (c != null && c !== false) el.append(c.nodeType ? c : String(c)); return el;
}
export const ico = (name, size) => { const s = document.createElement('span'); s.className = 'ts-ico'; s.setAttribute('aria-hidden', 'true'); s.innerHTML = icon(name, size); return s; };
export const setText = (el, t) => { if (el.__t !== t) { el.__t = t; el.textContent = t; } };
/** el.__w = its width, 0 while it is not shown. Asking the page itself (offsetParent, clientWidth) in every frame makes the browser work out the layout then and there. */
export const sized = (el) => { el.__w = 0; new ResizeObserver(() => { el.__w = el.clientWidth; }).observe(el); return el; };
export const show = (el, v) => { v = !!v; if (el.__v !== v) { el.__v = v; el.hidden = !v; } };
export const clock = (t) => { t = ((t % 24) + 24) % 24; let H = Math.floor(t), m = Math.floor((t - H) * 60 + 1e-6); return `${H % 12 || 12}:${String(m).padStart(2, '0')} ${H < 12 ? 'am' : 'pm'}`; };
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const distance = (m) => m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(m < 9950 ? 1 : 0)} km`;
export const store = {
  get(k, d) { try { const v = localStorage.getItem('tosim.ui.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tosim.ui.' + k, JSON.stringify(v)); } catch { } },
};
/** <label> range row */
export function slider({ label, min, max, step = 0.01, value, fmt = (v) => v, oninput, id }) {
  const out = h('output.ts-val', { text: fmt(value) }), inp = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), id, 'aria-label': label });
  const paint = () => inp.style.setProperty('--p', (inp.value - min) / (max - min)); paint();
  inp.addEventListener('input', () => { paint(); out.textContent = fmt(+inp.value); oninput(+inp.value); });
  const row = h('label.ts-range', h('span', { text: label }), out, inp); row.set = (v) => { inp.value = v; paint(); out.textContent = fmt(+v); }; row.input = inp; return row;
}
export function toggle({ label, note, value, onchange }) {
  const b = h('button.ts-switch', { role: 'switch', 'aria-checked': String(!!value), 'aria-label': label, onclick: () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); onchange(v); } }, h('i'));
  const row = h('div.ts-row', h('div', h('span', { text: label }), note && h('small', { text: note })), b); row.addEventListener('click', e => { if (!b.contains(e.target)) b.click(); }); row.set = (v) => b.setAttribute('aria-checked', String(!!v)); return row;
}
/** one-of-many tile strip; items [{id,label,icon}] */
export function choice({ label, items, value, onchange, cls = '' }) {
  const g = h('div.ts-choice' + (cls ? '.' + cls : ''), { role: 'radiogroup', 'aria-label': label });
  const btn = items.map(it => h('button', { role: 'radio', data: { id: it.id }, title: it.title, onclick: () => pick(it.id, true) }, it.icon && ico(it.icon, 24), h('span', { text: it.label })));
  const pick = (id, fire) => { btn.forEach((b, i) => { const on = items[i].id === id; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }); if (!btn.some(b => b.tabIndex === 0)) btn[0].tabIndex = 0; if (fire) onchange(id); };
  g.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = btn.indexOf(document.activeElement), n = (i + d + btn.length) % btn.length; btn[n].focus(); pick(items[n].id, true); });
  g.append(...btn); g.set = (id) => pick(id, false); g.buttons = btn; pick(value, false); return g;
}
/** keep Tab inside a dialog */
export function trapTab(e, root) {
  if (e.key !== 'Tab') return; const f = [...root.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.tabIndex >= 0 && x.offsetParent !== null); if (!f.length) return;
  const a = document.activeElement, i = f.indexOf(a); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
}
