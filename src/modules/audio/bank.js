// Sample bank: public/audio/index.json + mp3 loops and sprite sheets, decoded lazily, loops evicted when idle.
const MARK = 0.0612;                      // where the sheet's marker click crosses the threshold when a decoder adds no delay
export class Bank {
  constructor(ac, url) { this.ac = ac; this.url = url; this.man = null; this.buf = new Map(); this.wait = new Map(); this.used = new Map(); this.last = {}; this.bytes = 0; }
  async init() { const r = await fetch(this.url('audio/index.json')); this.man = r.ok ? await r.json() : null; return !!this.man; }
  file(name) { const m = this.man; return m?.loops[name] || m?.stereo[name] ? name : m?.sheets[name] ? 's_' + name : null; }
  has(name) { const m = this.man; return !!(m && (m.loops[name] || m.shots[name] || m.stereo[name])); }
  /** AudioBuffer or null (starts loading). */
  get(name) {
    this.used.set(name, this.ac.currentTime); const b = this.buf.get(name); if (b !== undefined) return b; this.load(name); return null;
  }
  load(name) {
    if (this.buf.get(name)) return Promise.resolve(this.buf.get(name)); if (this.wait.has(name)) return this.wait.get(name);
    const f = this.file(name); if (!f) return Promise.resolve(null);
    const p = fetch(this.url(`audio/${f}.mp3`)).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => this.ac.decodeAudioData(a)).then(b => {
      if (this.man.sheets[name]) { const d = b.getChannelData(0), n = Math.min(d.length, b.sampleRate * 0.3); let i = 0; while (i < n && Math.abs(d[i]) < 0.25) i++; b.shift = i < n ? i / b.sampleRate - MARK : 0; }
      b.bytes = b.length * b.numberOfChannels * 4; this.bytes += b.bytes; this.buf.set(name, b); this.used.set(name, this.ac.currentTime); return b;
    }).catch(e => { console.warn('audio: cannot load', name, e.message || e); this.buf.set(name, null); return null; }).finally(() => this.wait.delete(name));
    this.wait.set(name, p); return p;
  }
  /** loops not touched for `age` seconds give their memory back */
  evict(age = 90) { const t = this.ac.currentTime; for (const [k, b] of this.buf) if (b && this.man.loops[k] && b.bytes > 1.5e6 && t - (this.used.get(k) || 0) > age) { this.buf.delete(k); this.bytes -= b.bytes; } }
  touch(name) { this.used.set(name, this.ac.currentTime); }
  /** source description {b, off, dur, cal, loop, a, z} or null while loading. */
  pick(name, variant) {
    const m = this.man; if (!m) return null; let s;
    if ((s = m.loops[name])) { const b = this.get(name), a = m.pre + 0.03; return b && { b, off: a, dur: s[0], cal: s[1], loop: true, a, z: a + s[0] }; }
    if ((s = m.stereo[name])) { const b = this.get(name); return b && { b, off: 0, dur: Math.min(s[0], b.duration), cal: s[1], loop: false }; }
    if ((s = m.shots[name])) {
      let i = variant ?? Math.floor(Math.random() * s.length); if (variant == null && s.length > 1 && i === this.last[name]) i = (i + 1) % s.length; this.last[name] = i;
      const [sh, t, d, cal] = s[i % s.length], b = this.get(sh); return b && { b, off: Math.max(0, t + b.shift - 0.0015), dur: d + 0.012, cal, loop: false };
    }
    return null;
  }
}
