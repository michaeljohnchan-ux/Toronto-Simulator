/* Keeps ordinary GPUs fluid: measures real GPU time (EXT_disjoint_timer_query_webgl2, else frame time), first lowers the internal resolution (100 -> 85 -> 72 -> 60 %),
   then, only when the quality level was picked automatically, steps the level down and remembers it. Off in screenshots and with ?auto=0; ?scale=0.7 forces a scale. */
const STEPS = [1, 0.85, 0.72, 0.6], NAMES = ['low', 'medium', 'high', 'ultra'], KEY = 'tosim.quality', AUTO = 'tosim.quality.auto';
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { } } };
export class Governor {
  constructor(ctx) {
    this.ctx = ctx; const p = ctx.params; this.on = !p.has('shot') && p.get('auto') !== '0'; this.level = 0; this.force = Math.min(1, +p.get('scale') || 0); this.auto = !p.has('q') && (!store.get(KEY) || store.get(AUTO) === '1'); this.gpu = 0; this.frame = 16; this.hold = 6; this.bad = this.good = 0;
    const gl = this.gl = ctx.renderer.getContext(); this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.q = null; this.open = false;
    ctx.events.on('quality', () => { this.level = 0; this.hold = 6; this.bad = 0; if (!this.mine) { this.auto = false; store.set(AUTO, null); } }); ctx.events.on('teleport', () => { this.hold = Math.max(this.hold, 3); });
  }
  get scale() { return this.force || ( this.on ? STEPS[this.level] : 1); }
  begin() { if (!this.ext || this.q) return; this.q = this.gl.createQuery(); this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.q); this.open = true; }
  end(dt) {
    const { gl, ext } = this; if (this.open) { gl.endQuery(ext.TIME_ELAPSED_EXT); this.open = false; }
    else if (this.q && gl.getQueryParameter(this.q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(this.q, gl.QUERY_RESULT) / 1e6; this.gpu = this.gpu ? this.gpu + (ms - this.gpu) * 0.15 : ms; } gl.deleteQuery(this.q); this.q = null; }
    const e = this.ctx.engine; this.frame += (dt * 1000 - this.frame) * 0.06; if (!this.on || this.force || document.hidden || !e.loaded) return;
    if (!e.idle) { this.hold = Math.max(this.hold, 1.5); return; } if ((this.hold -= dt) > 0) return;
    const slow = this.frame > 20.5, gpuBound = !this.gpu || this.gpu > 13.5; this.bad = slow ? this.bad + dt : Math.max(0, this.bad - dt * 2); this.good = this.gpu && this.gpu < 8 && !slow && this.level ? this.good + dt : 0;
    if (this.good > 8) { this.good = 0; this.level--; this.hold = 3; }
    if (this.bad < 2.5) return; this.bad = 0; this.hold = 3; const i = NAMES.indexOf(this.ctx.quality.name), canDrop = this.auto && i > 0;
    if (gpuBound && this.level < (canDrop ? 2 : 3)) { this.level++; return; }
    if (canDrop) { this.mine = true; e.setQuality(NAMES[i - 1]); this.mine = false; store.set(AUTO, '1'); console.info('quality lowered to', NAMES[i - 1], `(${this.frame.toFixed(0)} ms, GPU ${this.gpu.toFixed(0)} ms)`); }
  }
}
