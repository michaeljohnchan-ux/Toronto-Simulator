/* Keeps ordinary computers fluid without giving up sharpness. It watches the frame time (single hitches do not count) and the graphics card's own time (EXT_disjoint_timer_query_webgl2 where the browser has it).
   Every second of play gives one verdict. Slow twice in a row (once when far too slow): draw fewer points, along the ladder of core/quality.js, as many steps at once as the frame time asks for. Then it looks whether that helped:
   a browser held at 30 frames by a battery saver, or a page that waits for the processor, does not get faster with fewer points, so the picture goes back to where it was and stays there. Below one point per CSS pixel it goes only on
   'low' or on a level picked by hand; before that an automatic level goes down one, which is remembered for three days. Up again only with proof that the card has time to spare, and never again to a size that was too much.
   So a visit sees a handful of changes at most. Off in screenshots and with ?auto=0; ?scale=0.7 forces 0.7 points per CSS pixel. */
import { ladder, savedQuality } from '../../core/quality.js';
const NAMES = ['low', 'medium', 'high', 'ultra'], SLOW = 21.5, UNEVEN = 18.5, FAR = 34, GAIN = 0.9;      // SLOW is just above a 48 Hz screen; frames that come unevenly look worse, so there the limit is UNEVEN; GAIN: a drop must bring the frame time below this share of what it was
export class Governor {
  constructor(ctx) {
    this.ctx = ctx; const p = ctx.params; this.on = !p.has('shot') && p.get('auto') !== '0'; this.force = Math.max(0, Math.min(2, +p.get('scale') || 0)); this.auto = !p.has('q') && savedQuality()?.by !== 'user';
    this.gpu = 0; this.frame = 16; this.ring = new Float32Array(240); this.changes = 0; this.log = []; this.t = 0; this.hold = 3; this.fit(true);
    const gl = this.gl = ctx.renderer.getContext(); this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.q = null; this.open = this.stale = false;
    ctx.events.on('resize', () => this.fit()); ctx.events.on('teleport', () => { this.pause(1.5); });
    ctx.events.on('quality', () => { if (!this.mine) { this.auto = false; this.level = null; } this.key = null; this.fit(true); this.pause(2.5); });
  }
  /** the ladder for this window and quality; fresh: begin at its start, otherwise stay at the nearest size */
  fit(fresh) {
    const r = this.ctx.renderer, s = this.at || (this.at = new this.ctx.THREE.Vector2()); r.getSize(s); const css = Math.max(1, s.x * s.y), dpr = r.getPixelRatio(), q = this.ctx.quality.name, key = `${q} ${css} ${dpr}`; if (key === this.key) return; this.key = key;
    const old = this.L ? this.scale : 0, { L, start } = ladder(this.ctx.quality, css, dpr); this.L = L; this.start = this.i = start; if (!fresh && old) this.i = L.reduce((b, v, i) => Math.abs(v - old) < Math.abs(L[b] - old) ? i : b, 0);
    this.trial = null; this.ban = -1; this.known = 0; this.slow = this.good = 0; this.lastFail = -1e9; this.wait = 30; this.retried = false; this.clear();
  }
  get scale() { return this.force || this.L[this.i]; }
  clear() { this.k = 0; this.sum = 0; this.gpu = 0; this.stale = true; }
  pause(s) { this.hold = Math.max(this.hold, s); this.clear(); }
  go(i, why) { if (i === this.i) return; this.i = i; this.changes++; this.note(why); this.hold = 0.6; this.good = this.slow = 0; this.clear(); }
  note(why) { this.log.push([+this.t.toFixed(1), this.ctx.quality.name, +this.scale.toFixed(2), why]); if (this.log.length > 40) this.log.shift(); }
  begin() { if (!this.ext || this.q) return; this.q = this.gl.createQuery(); this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.q); this.open = true; this.stale = false; }
  end(dt) {
    const { gl, ext } = this; if (this.open) { gl.endQuery(ext.TIME_ELAPSED_EXT); this.open = false; }
    else if (this.q && gl.getQueryParameter(this.q, gl.QUERY_RESULT_AVAILABLE)) { if (!this.stale && !gl.getParameter(ext.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(this.q, gl.QUERY_RESULT) / 1e6; if (ms > 0.05) this.gpu = this.gpu ? this.gpu + (ms - this.gpu) * 0.15 : ms; } gl.deleteQuery(this.q); this.q = null; }      // stale: measured at another size
    this.judge(dt);
  }
  /** one frame of dt seconds has passed */
  judge(dt) {
    const e = this.ctx.engine; if (document.hidden) { this.pause(1.5); return; } if (this.k < 240) { this.ring[this.k++] = dt * 1000; this.sum += dt; }
    const ready = this.sum >= (this.trial || this.level ? 1.8 : 1) && this.k >= 12; if (ready) { const a = this.sorted = this.ring.slice(0, this.k).sort(), n = Math.max(1, Math.floor(a.length * 0.9)); this.frame = a[a.length >> 1]; let s = 0; for (let i = 0; i < n; i++) s += a[i]; this.mean = s / n; this.even = a[n - 1] - a[Math.floor(a.length * 0.1)] < 2.5; }
    if (!this.on || this.force || !e.loaded) { if (ready) this.k = this.sum = 0; return; } this.t += dt; if (this.hold > 0) { this.hold -= dt; if (this.hold <= 0) this.k = this.sum = 0; return; }
    if (ready) { this.k = this.sum = 0; this.verdict(this.mean); }
  }
  /** f: the mean frame time of the last second without its worst tenth, ms */
  verdict(f) {
    const L = this.L, name = this.ctx.quality.name, low = NAMES.indexOf(name), can = this.auto && low > 0 && !this.noLevel, one = L.findIndex(s => s <= 1.0001), last = can && one >= 0 ? one : L.length - 1, slow = f > (this.even ? SLOW : UNEVEN), T = this.trial;
    if (this.level && !T) {       // a whole level was given up: did that help?
      const l = this.level; this.level = null; if (f > l.f * GAIN) { this.noLevel = true; this.setLevel(l.from, 'level did not help'); this.known = Math.max(f, l.f); this.lastFail = this.t; return; }
    }
    if (T?.probe) {      // looked at the smallest size: if that is faster, a lower level at full size is the better way
      this.trial = null; if (f > T.f * GAIN) { this.fail(T, f); return; } this.i = T.from; this.setLevel(NAMES[low - 1], `slow, ${T.f.toFixed(0)} ms`, T.f); return;
    }
    if (T && (!slow || this.i >= last)) { this.trial = null; if (slow && f > T.f * GAIN) { this.fail(T, f); return; } }
    if (!slow) {
      this.slow = 0; this.good++; if (this.good > 10) this.known = 0;      // whatever held it back is gone
      if (this.i > this.ban + 1 && this.i > 0) {
        const g = this.gpu && this.gpu * (0.3 + 0.7 * (L[this.i - 1] / L[this.i]) ** 2), spare = g ? g < Math.min(10, f * 0.75) : this.i > this.start && !this.retried && f < 18;
        if (spare && this.good >= (g ? 6 : 60)) { if (!g) this.retried = true; this.climbed = this.t; this.go(this.i - 1, 'time to spare'); }
      } return;
    }
    this.good = 0; if (++this.slow < 2 && f < FAR && !this.trial) { this.before = f; return; } const F = this.slow === 2 && this.before ? (f + this.before) / 2 : f; if (this.climbed !== undefined && this.t - this.climbed < 20) { this.ban = this.i; this.climbed = undefined; }      // that size was too much
    if (this.known && f < this.known * 1.3 || this.t - this.lastFail < this.wait && this.lastFail > 0) return this.proc(f, can);
    if (this.gpu && this.gpu < Math.min(13.5, f * 0.55)) { this.known = f; if (T) { this.trial = null; this.go(T.from, 'the card is not the limit'); return; } return this.proc(f, can); }
    if (this.i < last) { const want = L[this.i] * Math.sqrt(Math.max(0.3, Math.min(0.85, this.gpu ? 13.5 / this.gpu : 16.5 / f))) * 1.08; let i = this.i + 1; while (i < last && L[i] > want) i++; this.trial ||= { from: this.i, f: F }; this.go(i, `slow, ${f.toFixed(0)} ms`); return; }
    if (can) { if (last < L.length - 1) { this.trial = { from: this.i, f: F, probe: true }; this.go(L.length - 1, `slow, ${f.toFixed(0)} ms, looking`); } else this.setLevel(NAMES[low - 1], `slow, ${f.toFixed(0)} ms`, f); }
  }
  fail(T, f) { this.known = Math.max(f, T.f); this.lastFail = this.t; this.wait = Math.min(600, this.wait * 2); this.go(T.from, 'fewer points did not help'); }
  /** slow, but not because of the points. A steady beat is a limit set by the browser or the screen: leave it. Otherwise the processor is late, and a lower level has less to do. */
  proc(f, can) { if (can && !this.even && f > 26 && !this.level) { const { known, lastFail, wait } = this; this.setLevel(NAMES[NAMES.indexOf(this.ctx.quality.name) - 1], `processor, ${f.toFixed(0)} ms`, f); Object.assign(this, { known, lastFail, wait }); } }
  setLevel(name, why, f) {
    const from = this.ctx.quality.name, s = this.scale; this.mine = true; try { this.ctx.engine.setQuality(name, 'auto'); } finally { this.mine = false; } this.i = Math.max(0, this.L.findIndex(v => v <= Math.max(s, 1) + 1e-6)); this.level = f ? { from, f } : null; this.changes++; this.note(why); this.hold = 3; console.info('graphics quality now', name + ':', why);
  }
}
