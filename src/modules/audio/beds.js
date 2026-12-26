// Diffuse ambience: looping beds whose levels (dB SPL) come from the acoustic map, clock, season and weather.
import { dB } from './engine.js';
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, lg = (x) => 10 * Math.log10(Math.max(x, 1e-9));
const curve = (p) => (h) => { h = ((h % 24) + 24) % 24; for (let i = 1; i < p.length; i++) if (h <= p[i][0]) { const [a, b] = p[i - 1], [c, d] = p[i]; return b + (d - b) * (h - a) / (c - a); } return p[p.length - 1][1]; };
export const trafficDb = curve([[0, -4.5], [2, -8], [3.5, -10], [5, -7.5], [6.5, -2], [8, 0], [10, -1], [15, -0.5], [17.5, 0.5], [19, -0.5], [21, -2], [24, -4.5]]);
export const footfall = curve([[0, 0.35], [2.5, 0.22], [3.5, 0.05], [5.5, 0.04], [7, 0.25], [8.5, 0.6], [12, 0.95], [18, 1], [21, 0.85], [24, 0.35]]);
/** name: [bus, copies, lowpass]; two copies run at slightly different speeds so the loop length disappears */
const BEDS = { city_near: ['ambience', 2], city_far: ['ambience', 2], hvac: ['ambience', 1], gardiner: ['ambience', 2], highway: ['ambience', 2], waves_wall: ['ambience', 2], waves_beach: ['ambience', 1], leaves: ['ambience', 2], wind: ['ambience', 2], crickets: ['ambience', 1], crowd: ['ambience', 2], rain_ground: ['ambience', 2], rain_roof: ['inner', 1], station: ['inner', 1], room: ['inner', 1, 900, 'hvac'], hall: ['inner', 1, 2600, 'crowd'], gale: ['inner', 1, 0, 'wind'] };
export const HOT = [ // places where people gather: x, z, radius, dB, open hour, close hour
  [491, -1513, 95, 68, 9, 25], [515, -314, 80, 63, 6, 24.5], [265, -1109, 90, 59, 9, 23], [2198, -902, 150, 58, 11, 24], [-1110, -1326, 200, 60, 10, 24], [-170, 133, 160, 62, 17.5, 23], [1233, -705, 70, 62, 8, 18], [-420, -2000, 120, 55, 8, 23], [120, 520, 160, 57, 10, 23]];

export class Beds {
  constructor(eng) { this.e = eng; this.b = {}; for (const k in BEDS) this.b[k] = { bus: BEDS[k][0], n: BEDS[k][1], lp: BEDS[k][2] || 20000, src: BEDS[k][3] || k, spl: -99, lv: -99, g: null, idle: 0, pan: 0 }; this.pan = {}; }
  /** s = everything about the listener, see index.js sense() */
  target(s) {
    const T = this.b, f = s.f, h = Math.max(0, s.h), tod = trafficDb(s.hour), snow = s.snow, hush = -5 * snow, wetUp = 2.5 * s.wet * (1 - snow), up = -lg(1 + h / 45), S = (k, v) => { T[k].spl = v; };
    const slantHwy = -lg(1 + h / 160), Lr = f.road + tod + hush + wetUp + up, Lh = f.hwy + tod + hush * 0.6 + wetUp + slantHwy, night = s.night, ped = footfall(s.hour) * (1 - 0.55 * s.rain) * (1 - 0.35 * snow);
    S('city_near', Lr > 44 ? Lr + 12 * (ss(44, 62, Lr) - 1) - (s.liveTraffic ? 3 : 0) : -99);
    S('city_far', lg(10 ** ((Math.max(Lr, s.farRoad + tod + hush) - 7) / 10) + 10 ** ((Lh - 6) / 10) + 10 ** (3.0 + 0.3 * (1 - night))) - (h > 60 ? lg(h / 60) * 0.55 : 0));
    const under = s.deck.d < 60 && s.y < s.deck.y - 1.5 ? 1 - ss(14, 58, s.deck.d) : 0; S('gardiner', under > 0.02 ? 75 + tod + hush * 0.5 + lg(under) * 1.4 : -99); S('highway', Lh > 47 ? Lh - 8 * under - 10 * (1 - ss(47, 60, Lh)) : -99);
    S('hvac', f.mass > 0.6 ? 36 + 7.5 * Math.log2(1 + f.mass / 3) + (s.summer ? 2 : 0) - 3 * night + 2 * hush / 5 - lg(1 + h / 90) : -99);
    // water: line source at the shoreline; swell grows with wind
    const w = s.wind, off = Math.max(0, f.shore - 8), sea = 8 * Math.log10(1 + w), dW = Math.hypot(off, h), beach = 1 - ss(50, 170, f.beach), wv = -lg(1 + dW / 7) * 1.15 - 0.012 * dW; S('waves_wall', f.shore < 500 ? 52 + sea + wv - 14 * beach - (f.shore < -150 ? 6 * ss(150, 700, -f.shore) : 0) : -99); S('waves_beach', beach > 0.03 && f.shore < 500 ? 59 + sea + wv + lg(beach) - 4 * ss(120, 500, -f.shore) : -99);
    const leaf = s.leaf, gr = f.canopy; S('leaves', leaf * gr > 0.004 ? 33 + 26 * Math.log10(0.4 + w * (1 + s.gust * 0.25)) + 0.8 * lg(leaf * gr * 2.2) - lg(1 + Math.max(0, h - 20) / 12) * 1.6 : -99);
    const shelter = 1 - 0.55 * Math.min(1, f.mass / 14) * (1 - ss(20, 90, h)), air = w * (1 + 0.33 * Math.log(1 + h / 8)) * shelter; S('wind', 18 + 32 * Math.log10(0.5 + Math.hypot(air, Math.min(s.speed, 90) * (s.inside ? 0 : 0.55))));
    const green = Math.min(1, gr * 1.8 + 0.25 * (1 - ss(0, 8, f.mass))) * (1 - ss(5, 14, f.mass)); S('crickets', s.insects > 0.02 && green > 0.02 ? 55 + lg(green) + lg(s.insects) + lg(1 - 0.97 * s.rain) - lg(1 + h / 14) * 1.5 : -99);
    let c = f.shops > 0.4 ? 44 + 13 * Math.min(1, Math.sqrt(f.shops / 18)) : -99; for (const [x, z, r, l, a, b] of HOT) { const d = Math.hypot(s.x - x, s.z - z); if (d < r * 5) { const o = s.hour < a && b > 24 ? s.hour + 24 : s.hour, open = ss(a, a + 1, o) * (1 - ss(b - 1.2, b, o)); c = Math.max(c, l + lg(open) * 0.9 - lg(1 + (d / r) ** 2) * 1.5); } } const live = s.people == null ? 0 : clamp(10 * Math.log10(0.25 + s.people / 14), -6, 4); S('crowd', c > 0 ? c + live + lg(ped) - lg(1 + h / 12) * 1.5 - (s.season === 'winter' ? 2 : 0) : -99);
    const rn = s.rain; S('rain_ground', rn > 0.01 ? 47 + 15 * Math.log10(0.15 + 9 * rn) - lg(1 + Math.max(0, h - 4) / 14) * 0.8 - 7 * under : -99); S('rain_roof', rn > 0.01 && (s.cabin || s.shelter) ? 52 + 15 * Math.log10(0.15 + 9 * rn) : -99);
    S('station', s.space === 'tunnel' ? 58 : -99); S('room', s.space === 'hall' || s.space === 'cabin' ? 43 : -99); S('hall', s.space === 'hall' || s.space === 'tunnel' ? 40 + 14 * ped : -99); S('gale', s.cabin && s.speed > 6 ? 20 + 26 * Math.log10(s.speed) : -99);
  }
  /** loudness of the surroundings (dB): what the exposure adapts to */
  total(wallDb) { let p = 1e3; for (const k in this.b) { const b = this.b[k]; if (b.spl > 0) p += 10 ** ((b.spl + (b.bus === 'inner' ? 0 : wallDb) - (k === 'wind' || k === 'gale' ? 5 : 0)) / 10); } return lg(p); }
  update(dt) {
    const E = this.e, ac = E.ac, t = ac.currentTime; for (const k in this.b) {
      const b = this.b[k], want = b.spl > 8 && b.spl + E.E > -66; if (!b.g) { if (want && E.bank.pick(b.src)) this._start(b, k); else continue; }
      if (!want) { if (b.idle === 0) b.g.gain.setTargetAtTime(0, t, 0.6); b.idle += dt; if (b.idle > 6) this._kill(b); b.lv = -99; continue; } b.idle = 0; E.bank.touch(b.src);
      const lv = b.spl + E.E - b.cal; if (Math.abs(lv - b.lv) > 0.12) { b.lv = lv; b.g.gain.setTargetAtTime(Math.min(4, dB(lv)), t, 0.45); }
      const p = this.pan[k] || 0; if (Math.abs(p - b.pan) > 0.02) { b.pan = p; b.p.pan.setTargetAtTime(p, t, 0.12); }
    }
  }
  _start(b, k) {
    const E = this.e, ac = E.ac, s = E.bank.pick(b.src), t = ac.currentTime; b.cal = s.cal; b.g = ac.createGain(); b.g.gain.value = 0; b.p = ac.createStereoPanner(); let to = b.g; if (b.lp < 19000) { b.f = ac.createBiquadFilter(); b.f.type = 'lowpass'; b.f.frequency.value = b.lp; b.f.connect(b.g); to = b.f; } b.g.connect(b.p); b.p.connect(E.bus[b.bus]); b.lv = -99; b.pan = 0; b.on = [];
    for (let i = 0; i < b.n; i++) { const q = ac.createBufferSource(), g = ac.createGain(); q.buffer = s.b; q.loop = true; q.loopStart = s.a; q.loopEnd = s.z; q.playbackRate.value = b.n > 1 ? (i ? 0.943 : 1.017) : 1; g.gain.value = b.n > 1 ? 0.707 : 1; q.connect(g); g.connect(to); q.start(t, s.a + ((k.length * 0.37 + i * 0.53) % 1) * s.dur); b.on.push(q, g); }
  }
  _kill(b) { for (const q of b.on) { q.stop?.(); q.disconnect(); } b.f?.disconnect(); b.g.disconnect(); b.p.disconnect(); b.g = b.p = b.f = null; b.idle = 0; }
}
