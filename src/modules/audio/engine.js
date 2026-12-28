// Mixer, voices and room acoustics. Knows nothing about the city or three.js, so tools/test-audio.mjs can render it in an OfflineAudioContext.
//
// Levels are physical: every sound has a sound pressure level (dB) at a reference distance; the listener's surroundings set an "exposure"
// (like a camera's) so a 38 dB ravine and a 78 dB underpass both sit comfortably in the mix while keeping their contrast.
import { Bank } from './bank.js';
export const dB = (x) => Math.pow(10, x / 20);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, C = 343, BUSES = ['ambience', 'world', 'player', 'ui'];

/** Room impulse responses, synthesised: image sources between facades + a diffuse tail that loses its highs. */
export const SPACES = {
  open:   { wet: 0.05, rt: 0.9, w: 60, wall: 0.25, tail: 0.5, fc: 3000, pre: 0.02 },
  street: { wet: 0.16, rt: 1.1, w: 24, wall: 0.62, tail: 0.6, fc: 4200, pre: 0.008 },
  canyon: { wet: 0.27, rt: 1.9, w: 20, wall: 0.80, tail: 0.9, fc: 3600, pre: 0.006 },
  under:  { wet: 0.34, rt: 1.6, w: 9,  wall: 0.84, tail: 1.0, fc: 2300, pre: 0.003 },
  tunnel: { wet: 0.42, rt: 2.3, w: 7,  wall: 0.90, tail: 1.2, fc: 3000, pre: 0.002 },
  hall:   { wet: 0.30, rt: 1.5, w: 14, wall: 0.70, tail: 1.2, fc: 3800, pre: 0.004 },
  cabin:  { wet: 0.03, rt: 0.12, w: 1.5, wall: 0.40, tail: 0.4, fc: 2500, pre: 0.001 },
};
export function impulse(ac, s, seed = 7) {
  const sr = ac.sampleRate, n = Math.ceil(sr * Math.min(s.rt * 1.1, 2.4)), b = ac.createBuffer(2, n, sr); let r = seed; const rnd = () => (r = (Math.imul(r, 1664525) + 1013904223) | 0) / 2147483648;
  let E = 0; const ch = [b.getChannelData(0), b.getChannelData(1)];
  for (let c = 0; c < 2; c++) {
    const d = ch[c], k = -6.91 / (s.rt * sr), p0 = Math.floor(s.pre * sr); let y = 0, y2 = 0;
    for (let i = p0; i < n; i++) { const t = i / n, a = Math.exp(-6.2832 * s.fc * (1 - 0.72 * Math.min(1, t * 1.6)) / sr), build = Math.min(1, (i - p0) / (0.03 * sr)); y += (rnd() - y) * (1 - a); y2 += (y - y2) * (1 - a); d[i] = y2 * Math.exp(k * i) * build * s.tail * 0.35; }
    for (let q = 1; q < 26; q++) {                                                        // flutter between two walls, alternating sides
      const t = (q * s.w * (1 + 0.06 * rnd())) / C, i0 = Math.floor((s.pre + t) * sr), g = Math.pow(s.wall, q) / Math.sqrt(q) * ((q + c) & 1 ? 1 : 0.55), m = Math.floor(sr * (0.0004 + 0.0005 * q)); if (i0 + m >= n) break; let f = 0; const lp = 1 / (1 + q * 0.35), h = g * 1.8 / Math.sqrt(m) * (rnd() > 0 ? 1 : -1);
      for (let i = 0; i < m; i++) { f += ((q < 2 && i === 0 ? 3 : rnd()) - f) * lp; d[i0 + i] += f * h * (1 - i / m); }
    }
    const fade = Math.floor(n * 0.12); for (let i = 0; i < fade; i++) d[n - 1 - i] *= i / fade; let e = 0; for (let i = 0; i < n; i++) e += d[i] * d[i]; E += e / 2;
  }
  const g = 1 / Math.sqrt(E); for (const d of ch) for (let i = 0; i < n; i++) d[i] *= g; return b;
}

export class AudioEngine {
  constructor(ac, { url, max = 48, hrtf = 12, volumes = {}, muted = false } = {}) {
    this.ac = ac; this.max = max; this.maxH = hrtf; this.bank = new Bank(ac, url); this.muted = muted; this.volumes = { master: 0.85, ambience: 1, world: 1, player: 1, ui: 0.7, ...volumes };
    const G = (v = 1) => { const g = ac.createGain(); g.gain.value = v; return g; }, B = (t, f, q = 0.5) => { const b = ac.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = q; return b; };
    // sum -> rumble filter -> limiter (Chrome adds make-up gain, undone here) -> soft clip -> mute -> out
    this.sum = G(); const hp = B('highpass', 24), lim = this.limiter = ac.createDynamicsCompressor(); lim.threshold.value = -7; lim.knee.value = 4; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.16;
    this.trim = G(0.66); const clip = ac.createWaveShaper(), cv = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1) * 2, a = Math.abs(x); cv[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); } clip.curve = cv; const pre = G(0.5);   // curve covers +-2
    this.out = G(muted ? 0 : 1); this.master = G(this.volumes.master); this.sum.connect(hp).connect(this.master).connect(lim).connect(this.trim).connect(pre).connect(clip).connect(this.out).connect(ac.destination);
    // everything outdoors passes one "wall" (car body, building, tunnel mouth, water); inner things do not
    this.wall = B('lowpass', 20000, 0.3); this.wallG = G(); this.wall.connect(this.wallG).connect(this.sum); this.bus = {};
    for (const b of BUSES) { this.bus[b] = G(this.volumes[b]); this.bus[b].connect(b === 'ambience' || b === 'world' ? this.wall : this.sum); } this.bus.inner = G(this.volumes.ambience); this.bus.inner.connect(this.sum);
    // one convolver per kind of space, made once: giving a convolver its room costs 5-12 ms, too much for every change from a street to an open place. A change crossfades; the others are unplugged and cost nothing
    this.send = G(); this.G = G; this.rooms = {}; this.cur = null; this.space = ''; this.wet = 0;
    this.freeH = []; this.freeS = []; this.voices = new Set(); this.emitters = new Set(); this.order = []; this.nH = 0; this.amb = 60; this.E = -25 - 63; this.k = 0; this.occluder = null; this.occT = 0; this.beat = 0; this.stats = { voices: 0, emitters: 0, ms: 0 };
    this.L = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, m: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]) }; this.cam = [0, 0, 0];
  }
  setVolume(b, v) { v = clamp(+v || 0, 0, 1.5); this.volumes[b] = v; const n = b === 'master' ? this.master : this.bus[b]; if (n) n.gain.setTargetAtTime(v, this.ac.currentTime, 0.05); if (b === 'ambience') this.bus.inner.gain.setTargetAtTime(v, this.ac.currentTime, 0.05); }
  setMuted(m) { this.muted = !!m; this.out.gain.setTargetAtTime(m ? 0 : 1, this.ac.currentTime, 0.04); }
  setWall(hz, db) { if (Math.abs(hz - this.wHz) < 20 && Math.abs(db - this.wDb) < 0.2) return; this.wHz = hz; this.wDb = db; const t = this.ac.currentTime; this.wall.frequency.setTargetAtTime(clamp(hz, 80, 20000), t, 0.18); this.wallG.gain.setTargetAtTime(dB(db), t, 0.18); }
  /** the room, or null while it is being made, in two short steps */
  room(name) {
    const r = this.rooms[name]; if (r) return r.on === undefined ? null : r; const q = this.rooms[name] = {}; setTimeout(() => { const b = impulse(this.ac, SPACES[name]); setTimeout(() => { const c = this.ac.createConvolver(), g = this.G(0); c.normalize = false; c.buffer = b; c.connect(g); g.connect(this.sum); q.c = c; q.g = g; q.on = false; }, 40); }, 0); return null;
  }
  setSpace(name, wet = SPACES[name]?.wet ?? 0) {
    const t = this.ac.currentTime; if (name !== this.space && SPACES[name] && t >= (this.revT || 0)) {
      const n = this.room(name); if (n) { this.revT = t + 1.6; this.space = name; this.cur?.g.gain.setTargetAtTime(0, t, 0.25); this.cur = n; if (!n.on) this.send.connect(n.c); n.on = true; this.wet = -1; } }
    if (Math.abs(wet - this.wet) > 0.004) { this.wet = wet; this.cur?.g.gain.setTargetAtTime(wet, t, 0.25); }
    if (t > (this.revT || 0) + 1.5) for (const k in this.rooms) { const r = this.rooms[k]; if (r.on && r !== this.cur) { this.send.disconnect(r.c); r.on = false; } }
  }
  /** Surrounding level in dB; the exposure follows it at about 55 %, like ears do. */
  setAmbient(db, dt = 0.1) { this.amb = db; const e = -25 - (68 + 0.55 * (clamp(db, 30, 86) - 68)), k = 1 - Math.exp(-dt / (e < this.E ? 1.2 : 3.5)); this.E += (e - this.E) * (this.warm ? k : 1); this.warm = true; }

  // ---- voices
  _chain(h) {
    const c = (h ? this.freeH : this.freeS).pop(); if (c) return c; const ac = this.ac, lp = ac.createBiquadFilter(), g = ac.createGain(), s = ac.createGain(); lp.type = 'lowpass'; lp.Q.value = 0.3; g.gain.value = 0; let p;
    if (h) { p = ac.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'linear'; p.rolloffFactor = 0; p.refDistance = 1; } else p = ac.createStereoPanner(); lp.connect(g); g.connect(p); g.connect(s); return { lp, g, s, p, h };
  }
  /** Starts a source. o: {e (emitter), x,y,z, bus, spl, ref, gain, pitch, pan, near, when, at, dur, atk, rel} */
  _voice(src, o) {
    const ac = this.ac, h = !o.flat && this.nH < this.maxH && o.hr !== false, c = this._chain(h), t = Math.max(ac.currentTime, o.when || 0), v = { c, o, src: ac.createBufferSource(), cal: src.cal, t0: t, end: 0, level: -99, fc: 0, gn: -1, sn: -1, rt: 0, occ: o.occK || 0, occN: o.occK || 0, loop: src.loop, dead: false };
    if (h) this.nH++; const s = v.src; s.buffer = src.b; if (src.loop) { s.loop = true; s.loopStart = src.a; s.loopEnd = src.z; } s.connect(c.lp); c.p.connect(this.bus[o.bus || 'world']); c.s.connect(this.send); this.voices.add(v);
    this._place(v, t, true); const at = o.atk ?? (src.loop ? 0.08 : 0); const G = c.g.gain; G.cancelScheduledValues(0); if (at) { G.setValueAtTime(0, t); G.setTargetAtTime(v.gn, t, at / 3); } else G.setValueAtTime(v.gn, t);
    if (src.loop) s.start(t, src.a + (o.at ?? Math.random() * src.dur) % src.dur); else s.start(t, src.off, src.dur); if (o.dur) this._stop(v, t + o.dur, o.rel ?? 0.02); s.onended = () => this._free(v); return v;
  }
  _stop(v, t, rel = 0.05) { if (v.dead || v.stopping) return; v.stopping = true; v.end = t; const G = v.c.g.gain; G.setTargetAtTime(0, t, rel / 3); try { v.src.stop(t + rel * 2.4); } catch { } }
  _free(v) { if (v.dead) return; v.dead = true; this.voices.delete(v); const c = v.c; if (c.h) this.nH--; v.src.disconnect(); c.p.disconnect(); c.s.disconnect(); if (v.o.e) { if (v.o.e.voice === v) v.o.e.voice = null; } (c.h ? this.freeH : this.freeS).push(c); }
  /** level at the listener in dB (before exposure) for something at o.x,y,z */
  _level(o, occ = 0) {
    const L = this.L; let d = 0; if (!o.flat) { const x = o.x - L.x, y = o.y - L.y, z = o.z - L.z; d = Math.sqrt(x * x + y * y + z * z); } const r = o.ref || 1; o.d = d;
    return (o.spl ?? 70) + (o.gain > 0 ? 8.6859 * Math.log(o.gain) : o.gain === 0 ? -200 : 0) - (d > r ? (o.roll || 20) * Math.log10(d / r) : 0) - (o.air || 0.004) * d - occ * 9;
  }
  _place(v, t, first) {
    const o = v.o, L = this.L, c = v.c, lvl = v.level = this._level(o, v.occ), d = o.d, g = Math.min(4, dB(lvl + this.E - v.cal + (o.trim || 0)));
    let fc = o.flat ? (o.lp || 20000) : Math.min(o.lp || 20000, 20500 / (1 + d / 130)); if (v.occ > 0.02) fc = Math.min(fc, 20000 * Math.pow(0.045, v.occ)); fc = clamp(fc, 120, 20000);
    const send = (o.rev ?? 1) * (o.flat ? 1 : 0.35 + 0.9 * Math.min(1, d / 70) + v.occ * 0.6); let rt = o.pitch || 1;
    if (!o.flat && d > 0.5 && (o.vx || o.vz || L.vx || L.vz)) { const nx = (L.x - o.x) / d, ny = (L.y - o.y) / d, nz = (L.z - o.z) / d; rt *= clamp((C - (L.vx * nx + L.vy * ny + L.vz * nz)) / Math.max(60, C - ((o.vx || 0) * nx + (o.vy || 0) * ny + (o.vz || 0) * nz)), 0.6, 1.6); }
    if (first) { c.lp.frequency.cancelScheduledValues(0); c.lp.frequency.setValueAtTime(fc, t); c.s.gain.cancelScheduledValues(0); c.s.gain.setValueAtTime(send, t); v.src.playbackRate.setValueAtTime(rt, t); v.gn = g; v.fc = fc; v.sn = send; v.rt = rt; }
    else {
      const T = 0.045; if (!v.stopping && Math.abs(g - v.gn) > v.gn * 0.015 + 1e-6) { v.gn = g; c.g.gain.setTargetAtTime(g, t, o.tc || T); } if (Math.abs(fc - v.fc) > v.fc * 0.03) { v.fc = fc; c.lp.frequency.setTargetAtTime(fc, t, T); }
      if (Math.abs(rt - v.rt) > 0.0015) { v.rt = rt; v.src.playbackRate.setTargetAtTime(rt, t, T); } if (Math.abs(send - v.sn) > 0.05) { v.sn = send; c.s.gain.setTargetAtTime(send, t, 0.1); }
    }
    // direction in head space (right, up, back)
    if (o.flat) { if (first) c.p.pan.setValueAtTime(o.pan || 0, t); return; } const m = L.m, x = o.x - L.x, y = o.y - L.y, z = o.z - L.z, q = 1 / Math.max(d, 1e-3), cx = (x * m[0] + y * m[1] + z * m[2]) * q, cy = (x * m[3] + y * m[4] + z * m[5]) * q, cz = (x * m[6] + y * m[7] + z * m[8]) * q, near = Math.min(1, d / (o.size || 1.5));
    if (c.h) { const P = c.p; P.positionX.value = cx * near; P.positionY.value = cy * near; P.positionZ.value = cz * near - (1 - near) * 0.3; }
    else { const p = clamp(cx * near * 0.92, -1, 1); if (first) { c.p.pan.cancelScheduledValues(0); c.p.pan.setValueAtTime(p, t); v.pn = p; } else if (Math.abs(p - v.pn) > 0.012) { v.pn = p; c.p.pan.setTargetAtTime(p, t, 0.03); } }
  }
  audible(l) { return l > this.amb - 17 && l > 14; }

  /** One-shot (or `dur` seconds of a loop). Returns the voice or null when it could not be heard, is still loading, or lost to louder voices. */
  play(name, o = {}) {
    const B = this.bank; if (!B.man || this.muted) return null; o.flat ??= o.x === undefined; const l = this._level(o); if (!o.force && !o.flat && !this.audible(l)) return null;
    const s = B.pick(name, o.variant); if (!s) return null; if (s.loop && !o.dur) o.dur = s.dur;
    if (this.voices.size >= this.max) { let w = null; for (const v of this.voices) if (!v.stopping && (!w || v.level < w.level)) w = v; if (!w || (w.level > l && !o.force)) return null; w.src.onended = null; this._cut(w); }
    if (!o.flat && !o.sync && o.d > 45) o.when = (o.when || this.ac.currentTime) + o.d / C; return this._voice(s, o);
  }
  _cut(v) { const e = v.o.e; if (e) { e.voice = null; v.o = { ...v.o, e: null }; } v.src.onended = () => this._free(v); this._stop(v, this.ac.currentTime, 0.03); }
  /** Looping source that moves. Keeps existing when silent; the engine lends real voices to the loudest. Set x,y,z,vx,vz,gain,pitch,on; call remove(). */
  emitter(name, o = {}) { const e = { name, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, gain: 1, pitch: 1, on: true, voice: null, level: -99, bus: 'world', ...o }; e.e = e; e.remove = () => { e.on = false; if (e.voice) this._cut(e.voice); this.emitters.delete(e); }; this.emitters.add(e); return e; }
  _assign() {
    const A = this.order; A.length = 0; for (const e of this.emitters) { if (!e.on || e.gain <= 0) { if (e.voice) this._cut(e.voice); continue; } if (e.voice) e.occK = e.voice.occ; else if (e.occK) e.occK = Math.max(0, e.occK - 0.008);   /* a muted source remembers its wall for a while */ e.level = this._level(e, e.occK || 0) + (e.voice ? 3 : 0) + (e.prio || 0); if (e.flat ? e.level > 8 : this.audible(e.level)) A.push(e); else if (e.voice) this._cut(e.voice); }
    A.sort((a, b) => b.level - a.level); let shots = 0; for (const v of this.voices) if (!v.o.e) shots++; const K = Math.max(8, this.max - 4 - Math.min(shots, 18));
    for (let i = K; i < A.length; i++) if (A[i].voice) this._cut(A[i].voice);
    for (let i = 0, n = 0; i < Math.min(K, A.length) && n < 3 && this.voices.size < this.max; i++) { const e = A[i]; if (e.voice && !e.voice.dead) { this.bank.touch(e.name); continue; } const s = this.bank.pick(e.name); if (s) { e.voice = this._voice(s, e); n++; } }
  }
  /** once per frame. L = {x,y,z,vx,vy,vz, m:[right, up, back]} already written by the caller */
  update(dt) {
    const t = this.ac.currentTime; this.k++; this.beat += dt; if (this.beat > 0.12) { this.beat = 0; this._assign(); }
    const n = this.voices.size, step = n > 20 ? 2 : 1; let i = 0; for (const v of this.voices) { if ((i++ + this.k) % step) continue; if (t < v.t0 - 0.05 || v.o.fixed) continue; if (v.occN !== v.occ) { v.occ += (v.occN - v.occ) * Math.min(1, dt * step * 5); if (Math.abs(v.occN - v.occ) < 0.01) v.occ = v.occN; } this._place(v, t, false); }
    if (this.occluder && n && this.k % 8 === 0) { let q = this.occT++ % n; for (const v of this.voices) if (q-- === 0) { if (!v.o.flat && v.o.d > 6 && v.o.occ !== false) v.occN = this.occluder(v.o.x, v.o.y, v.o.z, v.o.d); break; } }
    this.stats.voices = n; this.stats.emitters = this.emitters.size; if (this.k % 1800 === 0) this.bank.evict();
  }
}
