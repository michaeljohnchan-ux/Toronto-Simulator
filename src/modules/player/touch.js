// On-screen controls for touch devices: floating left stick, look area on the right, context buttons, pinch.
const CSS = `
.pl-t{position:fixed;inset:0;pointer-events:none;z-index:20;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;font:600 12px/1 system-ui,sans-serif;color:#fff}
.pl-t[hidden]{display:none}
.pl-stick{position:absolute;width:128px;height:128px;margin:-64px 0 0 -64px;border-radius:50%;background:rgba(12,18,24,.28);border:1.5px solid rgba(255,255,255,.35);opacity:.55;transition:opacity .15s;left:calc(96px + env(safe-area-inset-left));bottom:calc(34px + env(safe-area-inset-bottom));margin:0 0 0 -64px}
.pl-stick.on{opacity:1}.pl-stick i{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:rgba(255,255,255,.82);box-shadow:0 2px 8px rgba(0,0,0,.35)}
.pl-stick.run{border-color:#ffd24a;box-shadow:0 0 0 3px rgba(255,210,74,.35)}
.pl-btns{position:absolute;right:calc(14px + env(safe-area-inset-right));bottom:calc(26px + env(safe-area-inset-bottom));display:grid;grid-template-columns:repeat(3,58px);gap:10px;direction:rtl}
.pl-b{pointer-events:auto;touch-action:none;width:58px;height:58px;border-radius:50%;border:1.5px solid rgba(255,255,255,.4);background:rgba(12,18,24,.45);color:#fff;font:inherit;direction:ltr;padding:0;display:flex;align-items:center;justify-content:center;text-align:center}
.pl-b.on{background:rgba(255,255,255,.85);color:#111}.pl-b[hidden]{display:none}.pl-b.big{width:74px;height:74px;margin:-8px}
@media (max-height:430px){.pl-b{width:50px;height:50px}.pl-btns{grid-template-columns:repeat(3,50px);gap:8px;bottom:12px}.pl-stick{bottom:14px}}`;
export class Touch {
  constructor(P) {
    this.P = P; this.I = P.input; this.ids = new Map(); this.on = false; this.base = [0, 0]; this.pinch = 0; const c = P.ctx.canvas, opt = { passive: false };
    c.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') this.down(e); }, opt); addEventListener('pointermove', e => { if (e.pointerType === 'touch') this.move(e); }, opt); addEventListener('pointerup', e => this.up(e)); addEventListener('pointercancel', e => this.up(e));
    this.I.onRelease = () => { this.ids.clear(); this.stickId = null; this.I.touch.looking = false; this.knob?.(0, 0, false); }; try { if (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0) this.show(); } catch { }
  }
  show() {
    if (this.on) return; this.on = true; this.I.usingTouch = true; const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); const r = this.root = document.createElement('div'); r.className = 'pl-t'; r.innerHTML = '<div class="pl-stick"><i></i></div><div class="pl-btns" role="group" aria-label="Actions"></div>'; (this.P.ctx.ui || document.body).append(r);
    this.stick = r.querySelector('.pl-stick'); this.k = r.querySelector('i'); const g = r.querySelector('.pl-btns'); this.b = {}; const T = this.I.touch;
    const add = (id, label, aria, hold, tap) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'pl-b'; b.textContent = label; b.setAttribute('aria-label', aria); b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); b.classList.add('on'); this.I.any = true; tap && this.I.tap(tap); hold?.(true); try { b.setPointerCapture(e.pointerId); } catch { } }); const off = () => { b.classList.remove('on'); hold?.(false); }; b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off); g.append(b); this.b[id] = b; };
    add('gas', 'GO', 'Accelerate', v => T.throttle = +v); add('brake', 'BRAKE', 'Brake or reverse', v => T.brake = +v); add('up', 'UP', 'Climb', v => T.up = v); add('down', 'DOWN', 'Descend', v => T.down = v); add('jump', 'JUMP', 'Jump', v => T.jump = v); add('crouch', 'DUCK', 'Crouch', v => T.crouch = v); add('hand', 'SLIDE', 'Handbrake', v => T.jump = v); add('use', 'USE', 'Use or enter', null, 'use'); add('sit', 'SIT', 'Sit down or stand up', null, 'crouch'); add('fly', 'FLY', 'Toggle flying', null, 'fly'); add('camera', 'VIEW', 'Change camera', null, 'camera'); add('horn', 'HORN', 'Horn', v => T.horn = v); this.mode(this.P.mode);
  }
  mode(m) {
    if (!this.on) return; const car = m === 'drive' || m === 'bike', S = { walk: 'jump crouch fly camera', fly: 'up down fly', tour: 'fly', drive: 'gas brake hand use camera horn', bike: 'gas brake use horn', ride: 'use camera sit' }[m] || ''; this.set = S.split(' '); for (const k in this.b) if (k !== 'use') this.b[k].hidden = !this.set.includes(k); this.b.use.hidden = !car && m !== 'ride'; this.b.use.textContent = car || m === 'ride' ? 'EXIT' : 'USE'; this.b.gas.classList.toggle('big', car); this.I.touch.steer = null; if (this.P.input.touch) { this.I.touch.x = this.I.touch.y = 0; }
  }
  use(label) { if (this.on && !this.set?.includes('use') && this.b) this.b.use.hidden = !label; }
  down(e) {
    e.preventDefault(); this.show(); if (!this.I.enabled) return; const left = e.clientX < innerWidth * 0.42; if (left && this.stickId == null) { this.stickId = e.pointerId; this.base = [e.clientX, e.clientY]; const s = this.stick.style; s.left = e.clientX + 'px'; s.bottom = innerHeight - e.clientY - 64 + 'px'; this.stick.classList.add('on'); this.ids.set(e.pointerId, { r: 'stick' }); } else { this.ids.set(e.pointerId, { r: 'look', x: e.clientX, y: e.clientY }); this.I.touch.looking = true; this.gap = 0; }
    try { this.P.ctx.canvas.setPointerCapture(e.pointerId); } catch { }
  }
  move(e) {
    const q = this.ids.get(e.pointerId); if (!q) return; if (q.r === 'stick') { const R = 56; let x = (e.clientX - this.base[0]) / R, y = (e.clientY - this.base[1]) / R; const l = Math.hypot(x, y); if (l > 1.5) { this.base[0] += (x - x / l * 1.5) * R; this.base[1] += (y - y / l * 1.5) * R; } if (l > 1) { x /= l; y /= l; } this.knob(x, y, l > 1.28); return; }
    const looks = [...this.ids.values()].filter(k => k.r === 'look'), dx = e.clientX - q.x, dy = e.clientY - q.y; q.x = e.clientX; q.y = e.clientY; if (looks.length > 1) { const g = Math.hypot(looks[0].x - looks[1].x, looks[0].y - looks[1].y); if (this.gap) this.I.touch.pinch = (this.I.touch.pinch || 1) * g / this.gap; this.gap = g; return; } this.I.dx += dx * 2.1; this.I.dy += dy * 1.8; this.I.lastLook = performance.now();
  }
  knob(x, y, run) { const T = this.I.touch, dz = (v) => Math.abs(v) < 0.12 ? 0 : v; T.x = dz(x); T.y = dz(-y); T.run = run; const m = this.P.mode; T.steer = m === 'drive' || m === 'bike' ? T.x : null; if (this.k) { this.k.style.transform = `translate(${x * 46}px,${y * 46}px)`; this.stick.classList.toggle('run', run); } }
  up(e) { const q = this.ids.get(e.pointerId); if (!q) return; this.ids.delete(e.pointerId); if (q.r === 'stick') { this.stickId = null; this.knob(0, 0, false); this.I.touch.steer = null; this.stick.classList.remove('on'); const s = this.stick.style; s.left = s.bottom = ''; } this.gap = 0; this.I.touch.looking = [...this.ids.values()].some(k => k.r === 'look'); }
}
/** Minimal prompt used only while the `ui` module is absent. */
export class MiniHud {
  constructor(root) { const d = this.d = document.createElement('div'); d.style.cssText = 'position:fixed;left:50%;bottom:17%;transform:translateX(-50%);padding:9px 16px;border-radius:10px;background:rgba(10,14,20,.62);color:#fff;font:600 15px/1.2 system-ui,sans-serif;pointer-events:auto;cursor:pointer;display:none;z-index:15;white-space:nowrap'; (root || document.body).append(d); this.t = 0; }
  prompt(text, use) { this.use = use; if (this.text === text) return; this.text = text; this.d.onclick = () => this.use?.(); this.d.style.display = text ? 'block' : 'none'; this.d.textContent = text ? 'E  ' + text : ''; }
  toast(text, ms = 2600) { if (!this.b) { this.b = this.d.cloneNode(); this.b.style.bottom = 'auto'; this.b.style.top = '12%'; this.b.style.pointerEvents = 'none'; this.d.after(this.b); } this.b.textContent = text; this.b.style.display = 'block'; clearTimeout(this.h); this.h = setTimeout(() => this.b.style.display = 'none', ms); }
}
