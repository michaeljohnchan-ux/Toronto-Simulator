// Photo mode: a free camera with a real lens (focal length, aperture, focus), exposure, film looks and frames. Saves a large PNG;
// where the page is not allowed to download, the picture stays on screen to be saved by hand or copied.
import { h, ico, show, slider, choice, toggle } from './dom.js';
import { clamp } from '../../core/util.js';
const MM = (fov) => 12 / Math.tan(fov * Math.PI / 360), FOV = (mm) => Math.atan(12 / mm) * 360 / Math.PI;
/** offsets from the simulator's own grade: post service settings */
const LOOKS = [
  { id: 'natural', label: 'Natural', set: {} }, { id: 'warm', label: 'Warm print', set: { temperature: .26, saturation: 1.05, contrast: 1.1, grain: .02 } }, { id: 'slide', label: 'Slide', set: { saturation: 1.42, contrast: 1.32, temperature: -.04, vignette: .5 } },
  { id: 'tungsten', label: 'Tungsten', set: { temperature: -.4, tint: -.06, contrast: 1.2, saturation: 1.05, grain: .03 } }, { id: 'faded', label: 'Faded 1970s', set: { temperature: .32, tint: .1, saturation: .72, contrast: .92, grain: .035, vignette: .55 } },
  { id: 'silver', label: 'Silver', set: { saturation: 0, contrast: 1.18, grain: .035 } }, { id: 'press', label: 'Press', set: { saturation: 0, contrast: 1.55, grain: .07, vignette: .6 } },
];
const FRAMES = [['full', 'Full', 0], ['3:2', '3:2', 1.5], ['1:1', '1:1', 1], ['4:5', '4:5', .8], ['9:16', '9:16', 9 / 16], ['wide', 'Wide', 2.39]].map(([id, label, r]) => ({ id, label, r }));
const embedded = (() => { try { return window.self !== window.top; } catch { return true; } })();
const half = (v) => { const e = v >> 10 & 31, f = v & 1023; return (v & 32768 ? -1 : 1) * (e === 0 ? f * 2 ** -24 : e === 31 ? 65504 : 2 ** (e - 15) * (1 + f / 1024)); };

export class Photo {
  constructor(U) {
    this.U = U; const T = U.ctx.THREE; this.pos = new T.Vector3(); this.vel = new T.Vector3(); this.keys = new Set(); this.ptr = new Map(); this.s = { mm: 28, roll: 0, look: 'natural', frame: 'full', ev: 0, dof: false, f: 2.8, big: true, grid: false };
    const s = this.s, post = (k, v) => U.ctx.services.get('post')?.set(k, v);
    this.pad = h('div.ts-pad'); this.box = h('div.ts-frame'); this.ret = h('div.ts-reticle', { style: { opacity: '0' } });
    this.mm = slider({ label: 'Focal length', min: Math.log(12), max: Math.log(300), step: .005, value: Math.log(28), fmt: v => Math.round(Math.exp(v)) + ' mm', oninput: v => { s.mm = Math.exp(v); } }); this.roll = slider({ label: 'Tilt', min: -30, max: 30, step: .5, value: 0, fmt: v => v + '°', oninput: v => { s.roll = Math.abs(v) < 1 ? 0 : v; } });
    this.ev = slider({ label: 'Exposure', min: -3, max: 3, step: .05, value: 0, fmt: v => (v > 0 ? '+' : '') + (+v).toFixed(1), oninput: v => { s.ev = v; post('exposure', v); } }); this.dof = toggle({ label: 'Shallow focus', note: 'Tap the picture to choose what is sharp', value: false, onchange: v => { s.dof = v; post('dof', +v); show(this.ap, v); if (v) this.focus(innerWidth / 2, innerHeight / 2); } });
    this.ap = slider({ label: 'Aperture', min: 1.2, max: 16, step: .1, value: 2.8, fmt: v => 'f/' + (+v).toFixed(1), oninput: v => { s.f = v; post('aperture', v); } }); this.ap.hidden = true;
    this.look = choice({ label: 'Film look', items: LOOKS, value: 'natural', onchange: v => this.setLook(v) }); this.look.style.cssText = 'grid-auto-flow:row;grid-template-columns:repeat(3,1fr)'; this.frame = choice({ label: 'Frame', items: FRAMES, value: 'full', onchange: v => { s.frame = v; this.layFrame(); } });
    this.lens = h('div', this.ev, this.dof, this.ap, h('h3', { text: 'Film' }), this.look); this.shoot = h('button.ts-primary.ts-shoot', { onclick: () => this.capture() }, ico('camera'), h('span', { text: 'Take the photo' }));
    this.form = U.panel('photoform', 'Photo', 'ts-side', this.shoot, this.mm, this.roll, this.lens, h('h3', { text: 'Frame' }), this.frame, toggle({ label: 'Thirds', value: false, onchange: v => { v ? this.box.dataset.grid = '' : delete this.box.dataset.grid; } }), toggle({ label: 'High resolution', note: 'About twice the screen size, takes a moment', value: true, onchange: v => { s.big = v; } }), h('p.ts-note', { text: U.coarse ? 'One finger looks. Two fingers move, pinch to go forward or back.' : 'Drag to look, W A S D to move, Q and E for down and up, wheel to zoom, Enter to shoot.' }));
    this.form.hidden = false; this.el = h('div.ts-photo', { hidden: true, role: 'dialog', 'aria-label': 'Photo mode' }, this.pad, this.box, this.ret, this.form); U.root.append(this.el); const p = this.pad;
    p.addEventListener('pointerdown', e => { p.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, [e.clientX, e.clientY]); this.moved = this.ptr.size > 1 ? 99 : 0; if (document.activeElement !== document.body) document.activeElement?.blur?.(); });
    p.addEventListener('pointermove', e => { const q = this.ptr.get(e.pointerId); if (!q) return; const dx = e.clientX - q[0], dy = e.clientY - q[1], k = FOV(s.mm) / innerHeight * Math.PI / 180; this.moved += Math.abs(dx) + Math.abs(dy);
      if (this.ptr.size === 1) { if (this.moved > 4) { this.yaw -= dx * k; this.pitch = clamp(this.pitch + dy * k, -1.55, 1.55); } } else { const o = [...this.ptr].find(a => a[0] !== e.pointerId)[1], g = Math.hypot(e.clientX - o[0], e.clientY - o[1]) - Math.hypot(q[0] - o[0], q[1] - o[1]), m = this.reach() * .006; this.shift(-dx * m * .5, dy * m * .5, g * m); } q[0] = e.clientX; q[1] = e.clientY; });
    const up = (e) => { if (this.ptr.delete(e.pointerId) && e.type === 'pointerup' && this.moved <= 4 && s.dof) this.focus(e.clientX, e.clientY); }; p.addEventListener('pointerup', up); p.addEventListener('pointercancel', up); p.addEventListener('wheel', e => { e.preventDefault(); s.mm = clamp(s.mm * Math.exp(-clamp(e.deltaY, -120, 120) * .0016), 12, 300); this.mm.set(Math.log(s.mm)); }, { passive: false });
    addEventListener('keydown', e => { if (U.name !== 'photo' || e.ctrlKey || e.metaKey || e.altKey) return; const inUI = this.form.contains(document.activeElement) && document.activeElement !== this.form.querySelector('h2'); if (this.shotEl) return; if (e.code === 'KeyP') { e.preventDefault(); e.stopImmediatePropagation(); U.closePanel(); } else if (e.code === 'Enter' && !inUI) { e.preventDefault(); this.capture(); } else if (/^(Key[WASDQEC]|Space|Shift(Left|Right)|Arrow\w+)$/.test(e.code) && !(inUI && /^(Arrow|Space)/.test(e.code))) { this.keys.add(e.code); e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    addEventListener('keyup', e => this.keys.delete(e.code), true); addEventListener('blur', () => this.keys.clear()); addEventListener('resize', () => this.layFrame());
  }
  get P() { return this.U.ctx.services.get('player')?._; }
  reach() { return clamp(this.U.pose.alt * .9, 4, 160); }
  open() {
    const { ctx } = this.U, c = ctx.camera, post = ctx.services.get('post'), P = this.P; this.on = true; this.pos.copy(c.position); this.home = this.pos.clone(); this.vel.set(0, 0, 0); this.yaw = c.rotation.y; this.pitch = c.rotation.x; this.keep = { fov: c.fov, roll: c.rotation.z, passive: P?.passive, post: post ? Object.fromEntries(post.list().map(q => [q.name, q.value])) : null };
    if (P) P.passive = true; if (post) { post.photo = true; if (this.s.dof) post.set('dof', 1); post.set('aperture', this.s.f); post.set('exposure', this.s.ev); this.setLook(this.s.look); } show(this.lens, !!post); this.s.mm = MM(c.fov); this.mm.set(Math.log(this.s.mm)); this.s.roll = 0; this.roll.set(0); this.layFrame(); this.U.root.dataset.photo = ''; this.form.querySelector('h2').focus({ preventScroll: true }); ctx.events.emit('ui:photo', { on: true });
  }
  close() {
    if (!this.on) return; this.on = false; const { ctx } = this.U, c = ctx.camera, post = ctx.services.get('post'), k = this.keep, P = this.P; this.keys.clear(); this.ptr.clear(); this.closeShot(); if (post && k.post) { for (const n in k.post) if (n !== 'fov') post.set(n, k.post[n]); post.photo = false; } if (P) P.passive = k.passive; c.fov = k.fov; c.position.copy(this.home); c.rotation.z = k.roll; c.updateProjectionMatrix(); delete this.U.root.dataset.photo; ctx.events.emit('ui:photo', { on: false });
  }
  escape() { if (this.shotEl) { this.closeShot(); return true; } return false; }
  setLook(id) { this.s.look = id; const post = this.U.ctx.services.get('post'), b = this.keep?.post; if (!post || !b) return; const L = LOOKS.find(q => q.id === id).set; for (const k of ['contrast', 'saturation', 'temperature', 'tint', 'grain', 'vignette']) post.set(k, L[k] ?? b[k]); }
  rect(W, H) { const r = FRAMES.find(f => f.id === this.s.frame).r; if (!r) return [0, 0, W, H]; const w = Math.min(W, H * r), hh = w / r; return [(W - w) / 2, (H - hh) / 2, w, hh].map(Math.round); }
  layFrame() { const [x, y, w, hh] = this.rect(innerWidth, innerHeight); Object.assign(this.box.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px' }); }
  /** focus on whatever is under a screen point, from the renderer's own depth */
  focus(px, py) {
    const post = this.U.ctx.services.get('post'), t = post?.texture, rt = t?.renderTarget; this.ret.style.left = px + 'px'; this.ret.style.top = py + 'px'; this.ret.style.opacity = '1'; clearTimeout(this.rt); this.rt = setTimeout(() => this.ret.style.opacity = '0', 900); if (!rt) return;
    try { const b = new Uint16Array(4); this.U.ctx.renderer.readRenderTargetPixels(rt, clamp(Math.floor(px / innerWidth * rt.width), 0, rt.width - 1), clamp(Math.floor((1 - py / innerHeight) * rt.height), 0, rt.height - 1), 1, 1, b); const d = half(b[3]); if (d > .05) post.focusAt(Math.min(d, 5000)); } catch (e) { console.warn('focus', e); }
  }
  shift(x, y, z) { const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch); this.pos.x += cs * x - sn * cp * z; this.pos.z += -sn * x - cs * cp * z; this.pos.y += y + sp * z; }
  update(dt) {
    const { ctx } = this.U, c = ctx.camera, K = this.keys, on = (...a) => +a.some(k => K.has(k)), v = this.reach() * (on('ShiftLeft', 'ShiftRight') ? 2.4 : .7), k = 1 - Math.exp(-dt * 7); this.vel.x += ((on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft')) * v - this.vel.x) * k; this.vel.y += ((on('KeyE', 'Space') - on('KeyQ', 'KeyC')) * v - this.vel.y) * k; this.vel.z += ((on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown')) * v - this.vel.z) * k;
    this.shift(this.vel.x * dt, this.vel.y * dt, this.vel.z * dt); this.pos.y = clamp(this.pos.y, Math.max(0, ctx.heightAt(this.pos.x, this.pos.z)) + .25, 6000); c.position.copy(this.pos); c.rotation.set(this.pitch, this.yaw, this.s.roll * Math.PI / 180); const f = FOV(this.s.mm); if (Math.abs(c.fov - f) > .01) { c.fov = f; c.updateProjectionMatrix(); } c.updateMatrixWorld();
  }
  async capture() {
    if (this.busy) return; this.busy = true; const { ctx } = this.U, E = ctx.engine, R = ctx.renderer, label = this.shoot.lastChild; label.textContent = 'Developing'; this.shoot.disabled = true; let out = null; const frame = () => new Promise(r => requestAnimationFrame(r));
    const grab = async (scale) => {
      const max = Math.min(R.capabilities.maxTextureSize, 8192), base = R.getPixelRatio(), pr = Math.min(base * scale, max / Math.max(innerWidth, innerHeight), Math.sqrt(26e6 / (innerWidth * innerHeight))); if (scale > 1) { R.setPixelRatio(pr); R.setSize(innerWidth, innerHeight, false); ctx.events.emit('resize', { w: innerWidth, h: innerHeight }); }
      const n = ctx.quality.taa ? 20 : 3, t0 = performance.now(); for (let i = 0; i < n && (i < 2 || performance.now() - t0 < 5000); i++) { await frame(); this.update(0); R.info.reset(); E.render(1 / 60); } const cv = ctx.canvas, [x, y, w, hh] = this.rect(cv.width, cv.height), o = h('canvas'); o.width = w; o.height = hh; o.getContext('2d').drawImage(cv, x, y, w, hh, 0, 0, w, hh); return o;      // same task as the draw: the buffer is still valid
    };
    try { await frame(); E.paused = true; out = await grab(this.s.big ? 2 : 1); } catch (e) { console.warn('photo at full size failed', e); try { E.resize(); out = await grab(1); } catch (e2) { console.error('photo', e2); } } finally { E.resize(); E.clock.getDelta(); E.paused = false; }
    const blob = out && await new Promise(r => { try { out.toBlob(r, 'image/png'); } catch { r(null); } }); label.textContent = 'Take the photo'; this.shoot.disabled = false; this.busy = false; if (!blob) { this.U.toast('The photo didn’t come out. Turn off High resolution and try again'); return; } if (this.on) this.reveal(blob, out);
  }
  reveal(blob, cv) {
    this.closeShot(); const w = this.U.city.where(this.pos.x, this.pos.z), name = `Toronto ${(w.street || w.hood || '').replace(/[^\w ]/g, '')}`.trim() + '.png', src = this.src = URL.createObjectURL(blob), touch = this.U.coarse, hand = touch ? 'touch and hold the picture' : 'right-click the picture and choose Save image'; const note = h('p', { role: 'status', text: embedded ? `To keep it, ${hand}.` : `${cv.width} by ${cv.height} pixels` });
    const img = h('img', { src, alt: 'Your photo of Toronto', onerror: () => { if (!img.__d) { img.__d = 1; img.src = cv.toDataURL('image/png'); } } }), save = () => { try { const a = h('a', { href: src, download: name }); document.body.append(a); a.click(); a.remove(); note.textContent = embedded ? `If no file appeared, this window doesn’t allow downloads: ${hand}.` : `Saved as ${name}`; } catch { note.textContent = `Downloads are blocked here. To keep the photo, ${hand}.`; } };
    const copy = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); note.textContent = 'Copied. Paste it anywhere that takes pictures.'; } catch { note.textContent = `Copying is blocked here. To keep the photo, ${hand}.`; } }, first = h('button.ts-primary', { onclick: save }, 'Download');
    this.shotEl = h('div.ts-shot', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Your photo' }, img, note, h('div.ts-actions', first, typeof ClipboardItem !== 'undefined' && h('button.ts-tile', { onclick: copy }, ico('copy'), h('span', { text: 'Copy' })), h('button.ts-tile', { onclick: () => this.closeShot() }, ico('back'), h('span', { text: 'Take another' })))); this.el.append(this.shotEl); first.focus();
  }
  closeShot() { if (!this.shotEl) return; this.shotEl.remove(); this.shotEl = null; URL.revokeObjectURL(this.src); }
}
