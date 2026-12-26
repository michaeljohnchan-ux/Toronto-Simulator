/* Keeps ordinary GPUs fluid. Watches the typical frame time (single hitches do not count) and real GPU time (EXT_disjoint_timer_query_webgl2 where the browser has it).
   Too slow: first the internal resolution goes down (100 -> 85 -> 72 -> 60 -> 50 %), then, only when the quality level was picked automatically, the level, which is remembered. It works while the city streams in too:
   that is when people move. Fast enough for a while: back up one step, and not again for a minute if that turned out too much. A visit starts at 72 % and climbs quickly, so that a slow computer gets through loading. Off in screenshots and with ?auto=0; ?scale=0.7 forces a scale. */
const STEPS = [1, 0.85, 0.72, 0.6, 0.5], NAMES = ['low', 'medium', 'high', 'ultra'], KEY = 'tosim.quality', AUTO = 'tosim.quality.auto', SLOW = 20.5, N = 24;
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { } } };
export class Governor {
  constructor(ctx) {
    this.ctx = ctx; const p = ctx.params; this.on = !p.has('shot') && p.get('auto') !== '0'; this.level = this.on ? 2 : 0; this.force = Math.min(1, +p.get('scale') || 0); this.auto = !p.has('q') && (!store.get(KEY) || store.get(AUTO) === '1'); this.gpu = 0; this.frame = 16; this.hold = 3; this.bad = this.good = 0; this.raised = 1e9; this.cap = 0; this.ring = new Float32Array(N).fill(16); this.sorted = new Float32Array(N); this.k = 0; this.t = 0;
    const gl = this.gl = ctx.renderer.getContext(); this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.q = null; this.open = false;
    ctx.events.on('quality', () => { this.level = 0; this.hold = 2.5; this.bad = this.good = 0; this.gpu = 0; if (!this.mine) { this.auto = false; store.set(AUTO, null); } }); ctx.events.on('teleport', () => { this.hold = Math.max(this.hold, 1.5); });
  }
  get scale() { return this.force || (this.on ? STEPS[this.level] : 1); }
  begin() { if (!this.ext || this.q) return; this.q = this.gl.createQuery(); this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.q); this.open = true; }
  end(dt) {
    const { gl, ext } = this; if (this.open) { gl.endQuery(ext.TIME_ELAPSED_EXT); this.open = false; }
    else if (this.q && gl.getQueryParameter(this.q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(this.q, gl.QUERY_RESULT) / 1e6; this.gpu = this.gpu ? this.gpu + (ms - this.gpu) * 0.15 : ms; } gl.deleteQuery(this.q); this.q = null; }
    this.judge(dt);
  }
  /** one frame of dt seconds has passed */
  judge(dt) {
    const e = this.ctx.engine; this.ring[this.k++ % N] = dt * 1000; if (this.k % 6 === 0) { this.sorted.set(this.ring); this.frame = this.sorted.sort()[N >> 1]; } if (!this.on || this.force || document.hidden || !e.loaded) return; this.t += dt; this.raised += dt;
    if ((this.hold -= dt) > 0) return; const f = this.frame, slow = f > SLOW, i = NAMES.indexOf(this.ctx.quality.name), canDrop = this.auto && i > 0;
    this.bad = slow ? this.bad + dt : Math.max(0, this.bad - dt * 2); this.good = this.level && this.t > this.cap && (this.gpu ? this.gpu < 8 && !slow : f < 17.6) ? this.good + dt : 0;
    if (this.good > (this.t < 60 && !this.cap ? 2.5 : this.gpu ? 8 : 15)) { this.good = 0; this.level--; this.hold = 1.5; this.raised = 0; return; }
    if (this.bad < (f > 34 ? 0.8 : 1.6)) return; this.bad = 0; this.hold = 1.2; if (this.raised < 12) this.cap = this.t + 60;
    const gpuBound = !this.gpu || this.gpu > 13.5, last = canDrop ? 2 : STEPS.length - 1; if (gpuBound && this.level < last) { this.level = Math.min(last, this.level + (f > 34 ? 2 : 1)); return; }      // far too slow: two steps at once
    if (canDrop) { this.mine = true; e.setQuality(NAMES[i - 1]); this.mine = false; store.set(AUTO, '1'); console.info('quality lowered to', NAMES[i - 1], `(${f.toFixed(0)} ms, GPU ${this.gpu.toFixed(0)} ms)`); }
  }
}
