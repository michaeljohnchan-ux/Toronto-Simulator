// Keyboard, mouse (pointer lock with drag-look fallback), gamepad. Touch feeds the same state from touch.js.
import { clamp } from '../../core/util.js';

const KEYS = { KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', KeyD: 'right', ArrowLeft: 'turnL', ArrowRight: 'turnR', ShiftLeft: 'run', ShiftRight: 'run', Space: 'jump', KeyC: 'crouch', KeyV: 'camera', KeyF: 'fly', KeyE: 'use', KeyB: 'horn', KeyL: 'lights', KeyR: 'reset', KeyZ: 'zoom', KeyQ: 'down', PageUp: 'lookU', PageDown: 'lookD', Comma: 'sigL', Period: 'sigR' };
const TEXT = /^(text|search|email|number|password|tel|url|date|time|month|week|datetime-local)$/;
const UIKEY = /^(Arrow|Page|Space|Enter|Home|End)/;
export const typing = (el = document.activeElement) => { while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement; return !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && TEXT.test(el.type || 'text'))); };

export class Input {
  constructor(ctx, settings) {
    this.ctx = ctx; this.s = settings; this.canvas = ctx.canvas; this.enabled = true; this.held = new Map(); this.edge = new Set();
    this.touch = { x: 0, y: 0, run: false, jump: false, crouch: false, horn: false, up: false, down: false, throttle: 0, brake: 0, steer: null, pinch: 0 };
    this.pad = { x: 0, y: 0, lx: 0, ly: 0, run: false, up: false, down: false, throttle: 0, brake: 0, horn: false, hand: false, active: false, prev: [] };
    this.dx = this.dy = 0; this.wheel = 0; this.any = false; this.locked = false; this.lockFails = 0; this.dragging = false; this.zoomBtn = false; this.lastLook = -1e9; this.usingTouch = false;
    // merged, read by the controllers
    this.mx = 0; this.mz = 0; this.turn = 0; this.lookX = 0; this.lookY = 0; this.steer = 0; this.throttle = 0; this.brake = 0; this.hand = false;
    this.off = []; const on = (t, e, f, o) => { t.addEventListener(e, f, o); this.off.push(() => t.removeEventListener(e, f, o)); };
    on(window, 'keydown', e => this._key(e, true)); on(window, 'keyup', e => this._key(e, false));
    on(window, 'blur', () => this.releaseAll()); on(document, 'visibilitychange', () => document.hidden && this.releaseAll()); on(document, 'focusin', e => typing(e.target) && this.releaseAll());
    const c = this.canvas; on(c, 'contextmenu', e => e.preventDefault());
    on(c, 'pointerdown', e => this._down(e)); on(window, 'pointermove', e => this._move(e)); on(window, 'pointerup', e => this._up(e)); on(window, 'pointercancel', e => this._up(e, true));
    on(c, 'wheel', e => { if (!this.enabled) return; e.preventDefault(); this.wheel += clamp(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) / 100; }, { passive: false });
    on(document, 'pointerlockchange', () => { this.locked = document.pointerLockElement === c; this.skipMove = 2; if (!this.locked) { this.dragging = false; this.zoomBtn = false; } });
    on(document, 'pointerlockerror', () => { this.lockFails++; });
  }
  _key(e, down) {
    if (e.key === 'Meta' && !down) return this.releaseAll();
    const a = KEYS[e.code]; if (!down) { if (a) this._set(a, e.code, false); return; }
    if (e.key === 'Escape') { this.escape = true; }
    if (typing() || !this.enabled) return;
    // a keyboard-focused control in the UI keeps its own keys; one that merely kept focus after a mouse click does not
    const el = document.activeElement; if (el && el !== this.canvas && el !== document.body && UIKEY.test(e.code)) { if (el.tagName === 'INPUT' || el.matches(':focus-visible')) return; el.blur?.(); }
    if (!e.repeat) this.any = true;
    if (!a || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code.startsWith('Arrow') || e.code.startsWith('Page') || e.code === 'Space') e.preventDefault();
    if (!e.repeat) this.edge.add(a); this._set(a, e.code, true);
  }
  _set(a, code, v) { let s = this.held.get(a); if (!s) this.held.set(a, s = new Set()); v ? s.add(code) : s.delete(code); }
  is(a) { return (this.held.get(a)?.size || 0) > 0; }
  /** press an action from code (touch buttons, UI) */
  tap(a) { if (this.enabled) { this.edge.add(a); this.any = true; } }
  hit(a) { return this.edge.has(a); }
  _down(e) {
    this.canvas.focus?.({ preventScroll: true }); if (!this.enabled) return; this.any = true;
    if (e.pointerType === 'touch') return;
    if (e.button === 2) { this.zoomBtn = true; } if (this.locked) return;
    if (e.button === 0) { this.dragging = true; this.dragId = e.pointerId; this.dragDist = 0; this.dragT = performance.now(); this.lx = e.clientX; this.ly = e.clientY; try { this.canvas.setPointerCapture(e.pointerId); } catch { } }
  }
  _move(e) {
    if (e.pointerType === 'touch' || !this.enabled) return; let x = 0, y = 0;
    if (this.locked) { if (this.skipMove > 0) { this.skipMove--; return; } x = e.movementX; y = e.movementY; if (Math.abs(x) > 400 || Math.abs(y) > 400) return; }
    else if (this.dragging && e.pointerId === this.dragId) { x = (e.clientX - this.lx) * 1.35; y = (e.clientY - this.ly) * 1.35; this.lx = e.clientX; this.ly = e.clientY; this.dragDist += Math.abs(x) + Math.abs(y); }
    else return;
    this.dx += x; this.dy += y; if (x || y) this.lastLook = performance.now();
  }
  _up(e, cancel) {
    if (e.pointerType === 'touch') return; if (e.button === 2) this.zoomBtn = false; if (!this.dragging || e.button !== 0 && !cancel) return; this.dragging = false;
    if (!cancel && e.target === this.canvas && this.dragDist < 6 && performance.now() - this.dragT < 450) this.requestLock();
  }
  /** Only from a real click. Sandboxed iframes may refuse: drag-look keeps working. */
  requestLock() {
    if (!this.enabled || !this.s.pointerLock || this.lockFails > 2 || this.locked || !this.canvas.requestPointerLock) return;
    const fail = () => { this.lockFails++; };
    try { const p = this.canvas.requestPointerLock({ unadjustedMovement: false }); p?.catch?.(fail); } catch { fail(); }
  }
  unlock() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch { } }
  setEnabled(v) { this.enabled = v; if (!v) { this.releaseAll(); this.unlock(); } }
  releaseAll() { this.held.clear(); this.dragging = false; this.zoomBtn = false; this.dx = this.dy = 0; const t = this.touch; t.x = t.y = 0; t.run = t.jump = t.crouch = t.horn = t.up = t.down = false; t.throttle = t.brake = 0; t.steer = null; this.onRelease?.(); }
  _pad(dt) {
    const p = this.pad; let g = null; try { for (const q of navigator.getGamepads?.() || []) if (q?.connected && q.mapping === 'standard') { g = q; break; } } catch { }
    p.x = p.y = p.lx = p.ly = p.throttle = p.brake = 0; p.run = p.up = p.down = p.horn = p.hand = p.zoom = false; if (!g || !this.enabled) return;
    const dz = (v) => { const a = Math.abs(v); return a < 0.14 ? 0 : Math.sign(v) * ((a - 0.14) / 0.86) ** 1.5; }, b = (i) => !!g.buttons[i]?.pressed, v = (i) => g.buttons[i]?.value || 0;
    p.x = dz(g.axes[0]); p.y = -dz(g.axes[1]); p.lx = dz(g.axes[2]); p.ly = dz(g.axes[3]); p.throttle = v(7); p.brake = v(6);
    p.run = b(4) || b(10) || v(7) > 0.5; p.up = b(0) || b(5); p.down = b(1) || v(6) > 0.5; p.hand = b(0) || b(5); p.horn = b(10); p.zoom = b(11);
    const map = { 0: 'jump', 2: 'use', 3: 'camera', 9: 'fly', 8: 'reset', 12: 'lights', 14: 'sigL', 15: 'sigR' };
    for (let i = 0; i < 17; i++) { const n = b(i); if (n && !p.prev[i]) { this.any = true; if (map[i]) this.edge.add(map[i]); } p.prev[i] = n; }
    if (p.x || p.y) this.any = true; const k = 2.7 * dt * this.s.sensitivity; this.dx += p.lx * k / 0.0022 / this.s.sensitivity; this.dy += p.ly * k * 0.7 / 0.0022 / this.s.sensitivity; if (p.lx || p.ly) this.lastLook = performance.now();
  }
  /** merge devices; call once per frame before the controllers */
  poll(dt, zoom = 1) {
    this._pad(dt); const t = this.touch, p = this.pad, f = this.is('fwd') - this.is('back'), r = this.is('right') - this.is('left'), tr = this.is('turnR') - this.is('turnL');
    let x = r + t.x + p.x, z = f + t.y + p.y; const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; } this.mx = x; this.mz = z;
    this.turn = tr; const k = 0.0022 * this.s.sensitivity * zoom, inv = this.s.invertY ? -1 : 1;
    this.lookX = this.dx * k + tr * 1.9 * dt * zoom; this.lookY = -this.dy * k * inv + (this.is('lookU') - this.is('lookD')) * 1.2 * dt; this.dx = this.dy = 0;
    this.run = this.is('run') || t.run || p.run; this.jump = this.is('jump') || t.jump || p.up; this.crouch = this.is('crouch') || t.crouch || p.down;
    this.up = this.is('jump') || t.up || p.up; this.down = this.is('crouch') || this.is('down') || t.down || p.down; this.horn = this.is('horn') || t.horn || p.horn; this.zoom = this.zoomBtn || this.is('zoom') || p.zoom;
    this.steer = clamp(r + tr + p.x + (t.steer ?? t.x), -1, 1); this.throttle = clamp(Math.max(f > 0 ? 1 : 0, p.throttle, t.throttle, t.steer == null || t.y > 0.6 ? t.y : 0)); this.brake = clamp(Math.max(f < 0 ? 1 : 0, p.brake, t.brake, t.steer == null || t.y < -0.8 ? -t.y : 0)); this.hand = this.is('jump') || t.jump || p.hand;
    this.moving = !!(this.mx || this.mz || this.up || this.down);
  }
  /** clear one-frame state */
  end() { this.edge.clear(); this.wheel = 0; this.any = false; this.escape = false; this.touch.pinch = 0; }
  dispose() { this.off.forEach(f => f()); this.unlock(); }
}
