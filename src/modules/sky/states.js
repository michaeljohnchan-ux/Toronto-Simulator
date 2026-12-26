import { clamp, lerp, smoothstep } from '../../core/util.js';
/* Weather states. Every number is interpolated during a transition, so anything between two states is valid.
   cloud layer: base/thick m, cov 0..1, ext 1/m, strat 0..1 (cumulus -> sheet), ero detail erosion, topv (tops vary with coverage 0 .. flat 1), mix = weather map weights [cumulus, low freq, stratocu, nimbus]
   cir: cirrus fibres / ripples / veil      over: 0..1 sky fully covered      lum: brightness of the overcast base relative to clear-sky horizontal light
   mie: aerosol scattering 1/km             fog: grey extinction 1/m at the ground, fogH scale height m        layer: elevated fog bank [ext, centre m, half width m]
   key: share of direct sun that survives the deck (individual cloud shadows come on top)   exp: recommended exposure */
export const STATES = {
  clear:    { base: 1500, thick: 900, cov: 0.30, ext: 0.035, strat: 0, ero: 0.55, topv: 0, mix: [1, 0, 0, 0], cir: [0.34, 0.05, 0.06], over: 0, lum: 0.5, mie: 0.009, fog: 0, fogH: 300, layer: [0, 300, 90], key: 1, wind: [4, 2], rain: 0, snowfall: 0, wet: 0, cloud: 0.15, exp: 1.4 },
  fair:     { base: 1250, thick: 1500, cov: 0.47, ext: 0.05, strat: 0, ero: 0.42, topv: 0, mix: [1, 0, 0, 0], cir: [0.30, 0.10, 0.05], over: 0, lum: 0.5, mie: 0.014, fog: 0, fogH: 300, layer: [0, 300, 90], key: 1, wind: [6, 3], rain: 0, snowfall: 0, wet: 0, cloud: 0.45, exp: 1.4 },
  overcast: { base: 850, thick: 750, cov: 0.985, ext: 0.03, strat: 1, ero: 0.35, topv: 0.6, mix: [0.1, 0.1, 0.62, 0.18], cir: [0, 0, 0.3], over: 0.92, lum: 0.34, mie: 0.02, fog: 0.00001, fogH: 900, layer: [0, 300, 90], key: 0.06, wind: [7, 2], rain: 0, snowfall: 0, wet: 0, cloud: 0.95, exp: 1.4 },
  fog:      { base: 900, thick: 500, cov: 0.75, ext: 0.02, strat: 1, ero: 0.3, topv: 0.6, mix: [0.1, 0.3, 0.4, 0.2], cir: [0, 0, 0.2], over: 0.9, lum: 0.5, mie: 0.03, fog: 0.0007, fogH: 200, layer: [0.015, 395, 88], key: 0.05, wind: [1.5, -1], rain: 0, snowfall: 0, wet: 0.35, cloud: 0.8, exp: 1.35 },
  rain:     { base: 620, thick: 1800, cov: 1, ext: 0.03, strat: 0.9, ero: 0.4, topv: 1, mix: [0, 0.25, 0.3, 0.45], cir: [0, 0, 0], over: 1, lum: 0.27, mie: 0.03, fog: 0.00042, fogH: 1500, layer: [0.0016, 480, 170], key: 0.015, wind: [8, 3], rain: 0.65, snowfall: 0, wet: 1, cloud: 1, exp: 1.5 },
  storm:    { base: 560, thick: 4200, cov: 1, ext: 0.035, strat: 0.62, ero: 0.5, topv: 1, mix: [0.12, 0.33, 0.1, 0.45], cir: [0, 0, 0], over: 1, lum: 0.15, mie: 0.03, fog: 0.0006, fogH: 1500, layer: [0.0016, 470, 160], key: 0.005, wind: [15, 5], rain: 1, snowfall: 0, wet: 1, cloud: 1, exp: 1.5 },
  snow:     { base: 700, thick: 1300, cov: 1, ext: 0.025, strat: 1, ero: 0.3, topv: 1, mix: [0, 0.3, 0.4, 0.3], cir: [0, 0, 0], over: 1, lum: 0.46, mie: 0.03, fog: 0.0011, fogH: 1500, layer: [0.002, 420, 160], key: 0.02, wind: [5, 4], rain: 0, snowfall: 1, wet: 0.25, cloud: 1, exp: 1.35 },
};
const copy = (a, b, t, o) => { for (const k in a) { if (Array.isArray(a[k])) { o[k] ||= []; for (let i = 0; i < a[k].length; i++) o[k][i] = lerp(a[k][i], b[k][i], t); } else o[k] = lerp(a[k], b[k], t); } return o; };

/** Drives env.{cloud,fog,rain,snowfall,wet,snow,wind} and `cur` (sky parameters). Changing env.weather directly starts a 25 s transition. */
export class WeatherMachine {
  constructor(ctx) {
    this.ctx = ctx; const e = ctx.env, n = STATES[e.weather] ? e.weather : 'clear';
    this.name = n; this.from = copy(STATES[n], STATES[n], 0, {}); this.cur = copy(STATES[n], STATES[n], 0, {}); this.t = 1; this.dur = 1; this.apply(1e6);
  }
  set(name, seconds = 25) {
    if (!STATES[name]) { console.warn('unknown weather', name); return; }
    copy(this.cur, this.cur, 0, this.from); this.name = this.ctx.env.weather = name; this.dur = Math.max(seconds, 1e-3); this.t = 0; if (seconds <= 0) { this.t = 1; copy(STATES[name], STATES[name], 0, this.cur); this.apply(1e6); }
    this.ctx.events.emit('weather', name);
  }
  /** seasonal ground snow with no snowfall */
  seasonSnow() { const m = this.ctx.env.date.getMonth(), d = this.ctx.env.date.getDate() / 31; const y = [0.6, 0.72, 0.35, 0, 0, 0, 0, 0, 0, 0, 0, 0], n = [0.72, 0.35, -0.2, 0, 0, 0, 0, 0, 0, 0, 0, 0.6]; return Math.max(0, lerp(y[m], n[m], d)); }
  update(dt) {
    if (this.ctx.env.weather !== this.name) this.set(this.ctx.env.weather);
    if (this.t < 1) { this.t = Math.min(1, this.t + dt / this.dur); copy(this.from, STATES[this.name], smoothstep(0, 1, this.t), this.cur); }
    this.apply(dt);
  }
  apply(dt) {
    const e = this.ctx.env, c = this.cur, k = (up, down, a, b) => a + (b - a) * (1 - Math.exp(-dt / (b > a ? up : down)));
    e.cloud = c.cloud; e.fog = clamp(c.fog * 700 + c.layer[0] * 12); e.rain = c.rain * (e.season === 'winter' && this.name !== 'rain' ? 0.6 : 1); e.snowfall = c.snowfall; e.wind.set(c.wind[0], c.wind[1]);
    e.wet = k(18, 90, e.wet, c.wet); const base = this.seasonSnow() * (c.rain > 0.3 ? 0.55 : 1); e.snow = k(40, 60, e.snow, Math.max(base, c.snowfall * 0.95));
  }
}
