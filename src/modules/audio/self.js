// Sounds the player makes: steps, landings, the car (four rpm-matched engine loops), tyres, skids, horn, bicycle.
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, RPM = [800, 1800, 3200, 5200];
export function stepFor(surface, wet, snow, outside) {
  const k = String(surface || '').toLowerCase(); if (outside && snow > 0.35 && !/wood|metal|tile/.test(k)) return 'step_snow'; if (/snow|ice/.test(k)) return 'step_snow';
  if (/grass|dirt|soil|earth|lawn|^park$|woods|garden|mulch|leaves/.test(k)) return 'step_grass'; if (/gravel|ballast|rock|stone_loose|^rail$/.test(k)) return 'step_gravel'; if (/sand|beach/.test(k)) return 'step_sand'; if (/wood|board|dock|deck|plank/.test(k)) return 'step_wood'; if (/metal|grat|steel/.test(k)) return 'step_metal';
  return outside && wet > 0.45 ? 'step_wet' : 'step_concrete';
}
export class Self {
  constructor(eng, ctx) {
    this.e = eng; this.c = ctx; this.eng = null; this.loops = {}; this.car = null; this.rpm = 800; this.thr = 0; this.inside = true; this.last = 0; const on = (k, f) => ctx.events.on(k, (d) => { if (this.s) f(d || {}); });
    on('footstep', d => this.step(d)); on('jump', () => eng.play('jump', { spl: 58, bus: 'player' })); on('splash', d => eng.play('splash', { spl: 74, bus: 'player' }));
    on('land', d => { const v = clamp((d.speed || 3) / 9, 0.2, 1.2); if (d.vehicle || d.bike) return eng.play('car_door', { spl: 68 + 14 * v, pitch: 0.8, bus: 'player' }); eng.play('land', { spl: 60 + 12 * v, bus: 'player' }); this.step(d, 3); });
    on('crash', d => { const v = clamp((d.speed || 3) / 12, 0.1, 1.2); eng.play('car_door', { spl: 78 + 14 * v, pitch: 0.7, bus: 'player' }); eng.play('manhole', { spl: 66 + 18 * v, pitch: 1.35, bus: 'player' }); });
    on('engine', d => { const was = this.car; this.car = d.on ? d : null; if (d.on && !was) { this.rpm = 700; eng.play('engine_start', { spl: 70, bus: 'player' }); } if (!d.on && was && performance.now() - (this.doorAt || 0) > 4000 && !d.gently) eng.play('car_door', { spl: 74, bus: 'player' }); });
    on('cardoor', d => { this.doorAt = performance.now(); eng.play('car_door', d.open ? { spl: 60, pitch: 1.5, bus: 'player' } : { spl: 75, bus: 'player' }); });      // the latch, then the slam
    on('horn', d => { if (d.bike) { if (d.on) eng.play('gong_single', { spl: 74, pitch: 2.4, bus: 'player' }); return; } const h = this.loop('horn_sedan', { spl: 84, tc: 0.012 }); h.gain = d.on ? 1 : 0; });
  }
  loop(n, o) { return this.loops[n] ||= this.e.emitter(n, { flat: true, bus: 'player', gain: 0, prio: 30, ...o }); }
  step(d, extra = 0) { let sf = d.surface; const G = this.c.services.get('ground'); if ((!sf || sf === 'concrete') && G?.classAt && Number.isFinite(d.x) && Math.abs(d.y - (G.surfaceY?.(d.x, d.z) ?? d.y)) < 0.4) sf = G.classAt(d.x, d.z);
    const n = stepFor(sf, d.wet ?? this.s.wet, d.snow ?? this.s.snow, !this.s.inside), base = { step_snow: 62, step_gravel: 63, step_wood: 62, step_metal: 63, step_grass: 54, step_sand: 54, step_wet: 60 }[n] || 59; this.e.play(n, { spl: base + (d.run ? 6 : 0) + extra + Math.random() * 2 - 1, pitch: 0.95 + Math.random() * 0.1, pan: d.foot ? (d.foot === 'left' || d.foot < 0 || d.foot === 1 ? -0.14 : 0.14) : 0, rev: 1.6, bus: 'player' }); }
  update(dt, s) {
    this.s = s; const c = this.car, P = s.player, cab = s.cabin, v = Math.abs(c?.speed ?? 0), L = (n, o) => this.loop(n, o);
    if (c) { this.rpm += (Math.max(650, c.rpm > 0 && c.rpm < 12 ? c.rpm * 6000 : c.rpm || 800) - this.rpm) * Math.min(1, dt * 14); this.thr += (clamp(c.throttle || 0) - this.thr) * Math.min(1, dt * 9); }
    for (let i = 0; i < 4; i++) { const n = 'engine_' + RPM[i], e = this.loops[n]; if (!c && !e) continue; const x = Math.log2(this.rpm / 800) , k = Math.log2(RPM[i] / 800), a = i ? Math.log2(RPM[i - 1] / 800) : -9, b = i < 3 ? Math.log2(RPM[i + 1] / 800) : 99, w = !c ? 0 : x <= k ? (i ? clamp((x - a) / (k - a)) : 1) : clamp(1 - (x - k) / (b - k)); const q = L(n, { spl: 64 }); q.gain = Math.sin(w * Math.PI / 2) * (0.34 + 0.66 * this.thr) * Math.pow(this.rpm / 1800, 0.35) * (cab ? 0.75 : 1.2); if (q.gain < 0.01) q.gain = 0; q.pitch = this.rpm / RPM[i]; q.lp = cab ? 900 + 2600 * this.thr : 9000; }
    if (c || this.loops.tyre) { const wet = s.wet > 0.45, dirt = /grass|dirt|gravel|sand/.test(c?.surface || ''); for (const n of ['tyre', 'tyre_wet']) { const e = L(n, { spl: 69 }); e.gain = c && (n === 'tyre_wet') === wet && v > 0.4 ? Math.pow(v / 14, 1.25) * (cab ? 0.8 : 1.1) * (dirt ? 1.8 : 1) : 0; e.pitch = (dirt ? 0.6 : 0.8) + Math.min(v, 45) * 0.011; e.lp = cab ? 1500 : 12000; } const k = L('skid', { spl: 80 }); k.gain = c && !dirt ? clamp((c.skid || 0) - 0.12) * (wet ? 0.2 : 1) * clamp(v / 3) : 0; k.pitch = 0.88 + clamp(v / 40) * 0.25; }
    const bike = P?.mode === 'bike', bv = bike ? Math.abs(P.vehicle?.speed ?? P.vehicle?.v ?? P.speedKmh / 3.6) : 0; if (bike || this.loops.freewheel) { const V = P?.vehicle, ped = bike && ((V?.thr ?? V?.pedal ?? 0) > 0.05), r = L('bike_roll', { spl: 52 }), f = L('freewheel', { spl: 57 }); r.gain = bv > 0.3 ? Math.pow(bv / 5, 1.1) : 0; r.pitch = 0.8 + bv * 0.035; f.gain = bv > 1.2 && !ped ? 1 : 0; f.pitch = clamp(bv / 5.5, 0.35, 1.7); }
  }
}
