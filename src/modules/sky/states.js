import { clamp, lerp, smoothstep } from '../../core/util.js';
/* Weather states. Every number is interpolated during a transition, so anything between two states is valid.
   cloud layer: base/thick m, cov 0..1, ext 1/m, strat 0..1 (cumulus -> sheet), ero detail erosion, topv (tops vary with coverage 0 .. flat 1), mix = weather map weights [cumulus, low freq, stratocu, nimbus]
   cir: cirrus fibres / ripples / veil      over: 0..1 sky fully covered      lum: brightness of the overcast base relative to clear-sky horizontal light
   mie: aerosol scattering 1/km             fog: grey extinction 1/m at the ground, fogH scale height m        layer: elevated fog bank [ext, centre m, half width m]
   rel: relief of the undersides of a closed deck, 0 = as it comes
   key: share of direct sun that survives the deck (individual cloud shadows come on top)   rel: 0, exp: recommended exposure */
export const STATES = {
  clear:    { base: 1500, thick: 800, cov: 0.27, ext: 0.035, strat: 0, ero: 0.55, topv: 0, mix: [1, 0, 0, 0], cir: [0.34, 0.05, 0.06], over: 0, lum: 0.5, mie: 0.009, fog: 0, fogH: 300, layer: [0, 300, 90], key: 1, wind: [4, 2], rain: 0, snowfall: 0, wet: 0, cloud: 0.15, rel: 0, exp: 1.4 },
  fair:     { base: 1250, thick: 1500, cov: 0.47, ext: 0.05, strat: 0, ero: 0.42, topv: 0, mix: [1, 0, 0, 0], cir: [0.30, 0.10, 0.05], over: 0, lum: 0.5, mie: 0.014, fog: 0, fogH: 300, layer: [0, 300, 90], key: 1, wind: [6, 3], rain: 0, snowfall: 0, wet: 0, cloud: 0.45, rel: 0, exp: 1.4 },
  overcast: { base: 850, thick: 750, cov: 0.985, ext: 0.03, strat: 1, ero: 0.35, topv: 0.6, mix: [0.1, 0.1, 0.62, 0.18], cir: [0, 0, 0.3], over: 0.92, lum: 0.34, mie: 0.02, fog: 0.00001, fogH: 900, layer: [0, 300, 90], key: 0.06, wind: [7, 2], rain: 0, snowfall: 0, wet: 0, cloud: 0.95, rel: 0.25, exp: 1.4 },
  fog:      { base: 900, thick: 500, cov: 0.75, ext: 0.02, strat: 1, ero: 0.3, topv: 0.6, mix: [0.1, 0.3, 0.4, 0.2], cir: [0, 0, 0.2], over: 0.9, lum: 0.5, mie: 0.03, fog: 0.0007, fogH: 200, layer: [0.015, 395, 88], key: 0.05, wind: [1.5, -1], rain: 0, snowfall: 0, wet: 0.35, cloud: 0.8, exp: 1.35 },
  rain:     { base: 620, thick: 1800, cov: 1, ext: 0.03, strat: 0.9, ero: 0.4, topv: 1, mix: [0, 0.25, 0.3, 0.45], cir: [0, 0, 0], over: 1, lum: 0.25, mie: 0.03, fog: 0.00042, fogH: 220, layer: [0.0007, 500, 120], key: 0.015, wind: [8, 3], rain: 0.65, snowfall: 0, wet: 1, cloud: 1, rel: 1.2, exp: 1.4 },
  storm:    { base: 560, thick: 4200, cov: 1, ext: 0.035, strat: 0.62, ero: 0.5, topv: 1, mix: [0.12, 0.33, 0.1, 0.45], cir: [0, 0, 0], over: 1, lum: 0.13, mie: 0.03, fog: 0.0005, fogH: 150, layer: [0.0003, 480, 110], key: 0.005, wind: [15, 5], rain: 1, snowfall: 0, wet: 1, cloud: 1, rel: 2.2, exp: 1.12 },
  snow:     { base: 700, thick: 1300, cov: 1, ext: 0.025, strat: 1, ero: 0.3, topv: 1, mix: [0, 0.3, 0.4, 0.3], cir: [0, 0, 0], over: 1, lum: 0.46, mie: 0.03, fog: 0.0011, fogH: 420, layer: [0.0012, 420, 140], key: 0.02, wind: [5, 4], rain: 0, snowfall: 1, wet: 0.25, cloud: 1, rel: 0.5, exp: 1.35 },
};
const copy = (a, b, t, o) => { const T = typeof t === 'function' ? t : () => t; for (const k in a) { if (Array.isArray(a[k])) { o[k] ||= []; for (let i = 0; i < a[k].length; i++) o[k][i] = lerp(a[k][i], b[k][i], T(k, b[k][0] > a[k][0])); } else o[k] = lerp(a[k], b[k], T(k, b[k] > a[k])); } return o; };
/** The order in which a change happens: the clouds build first, then the murk, then it falls; and it stops falling before the sky opens. */
const FALLS = { rain: 1, snowfall: 1, wet: 1 }, MURK = { fog: 1, layer: 1, mie: 1 };
const order = (t, worse) => (k, up) => FALLS[k] ? (up ? smoothstep(0.5, 1, t) : smoothstep(0, 0.45, t)) : MURK[k] ? (up ? smoothstep(0.3, 1, t) : smoothstep(0, 0.75, t)) : worse ? smoothstep(0, 0.75, t) : smoothstep(0.2, 1, t);

// ---- changeable: weather that drifts by itself through what Toronto gets in that month ----
/** how likely each kind is, by month (January first), relative to a normal day */
const MONTH = { clear: [5, 6, 7, 8, 9, 10, 11, 11, 10, 8, 5, 4], fair: [6, 7, 9, 10, 12, 13, 14, 14, 12, 10, 7, 6], overcast: [14, 13, 11, 9, 7, 5, 4, 4, 6, 8, 13, 15], rain: [2, 2, 5, 8, 7, 5, 4, 5, 6, 7, 8, 3], storm: [0, 0, 0.3, 1.5, 4, 8, 10, 9, 5, 1, 0, 0], fog: [1.5, 1.5, 2, 2, 1.5, 0.7, 0.4, 0.6, 1.2, 2, 2, 1.8], snow: [9, 8, 5, 0.7, 0, 0, 0, 0, 0, 0.1, 2.5, 7] };
/** what can follow what; the numbers are weights on top of the month */
const NEXT = { clear: { fair: 5, overcast: 0.4, fog: 0.5 }, fair: { clear: 3, overcast: 3, storm: 1.2, rain: 0.5, snow: 0.3 }, overcast: { fair: 3, rain: 4, snow: 5, fog: 1.2 }, rain: { overcast: 3, fair: 2, storm: 2, fog: 1 }, storm: { rain: 3, fair: 2, overcast: 1 }, fog: { overcast: 2, fair: 2, clear: 1 }, snow: { overcast: 3, fair: 1.2 } };
/** how long it lasts: minutes at the keyboard, and hours on the simulated clock; whichever is over first */
const LASTS = { clear: [6, 7], fair: [6, 6], overcast: [4.5, 5], rain: [4.5, 3.5], storm: [3.5, 1.4], fog: [4, 3.5], snow: [5.5, 5] };
const pick = (W) => { let s = 0; for (const k in W) s += W[k]; s *= Math.random(); let l; for (const k in W) { if (!W[k]) continue; l = k; if ((s -= W[k]) <= 0) break; } return l; };

/** Drives env.{cloud,fog,rain,snowfall,wet,snow,wind} and `cur` (sky parameters). Changing env.weather directly starts a 25 s transition.
    'changeable' switches the automatic weather on (env.weatherAuto); env.weather always names what the sky is doing now. */
export class WeatherMachine {
  constructor(ctx) {
    this.ctx = ctx; const e = ctx.env; this.auto = e.weather === 'changeable'; const n = this.auto ? pick(this.odds()) : STATES[e.weather] ? e.weather : 'clear'; if (this.auto) e.weather = n; e.weatherAuto = this.auto; this.left = 1; this.last = e.time;
    this.name = n; this.from = copy(STATES[n], STATES[n], 0, {}); this.cur = copy(STATES[n], STATES[n], 0, {}); this.t = 1; this.dur = 1; this.apply(1e6);
  }
  odds(from) { const m = this.ctx.env.date.getMonth(), h = this.ctx.env.time, o = {}, N = from && NEXT[from]; for (const k in N || MONTH) { o[k] = MONTH[k][m] * (N ? N[k] : 1); if (k === 'storm') o[k] *= h > 13 && h < 22 ? 1.6 : 0.4; if (k === 'fog') o[k] *= h > 3 && h < 10 ? 2.5 : 0.4; } return o; }
  set(name, seconds = 25) {
    if (name === 'changeable') { this.auto = this.ctx.env.weatherAuto = true; this.ctx.env.weather = this.name; this.left = 0.06; if (seconds <= 0) this.go(pick(this.odds()), 0); else this.ctx.events.emit('weather', this.name); return; }
    if (!STATES[name]) { console.warn('unknown weather', name); this.ctx.env.weather = this.name; return; }
    this.auto = this.ctx.env.weatherAuto = false; this.go(name, seconds);
  }
  go(name, seconds) {
    copy(this.cur, this.cur, 0, this.from); this.name = this.ctx.env.weather = name; this.dur = Math.max(seconds, 1e-3); this.t = 0; if (seconds <= 0) { this.t = 1; copy(STATES[name], STATES[name], 0, this.cur); this.apply(1e6); }
    this.ctx.events.emit('weather', name);
  }
  /** seasonal ground snow with no snowfall */
  seasonSnow() { const m = this.ctx.env.date.getMonth(), d = this.ctx.env.date.getDate() / 31; const y = [0.6, 0.72, 0.35, 0, 0, 0, 0, 0, 0, 0, 0, 0], n = [0.72, 0.35, -0.2, 0, 0, 0, 0, 0, 0, 0, 0, 0.6]; return Math.max(0, lerp(y[m], n[m], d)); }
  drift(dt) {
    const e = this.ctx.env, L = LASTS[this.name], h = Math.abs(e.time - this.last), hours = h > 12 ? 24 - h : h; this.last = e.time; if (this.t < 1) return;
    this.left -= dt / (L[0] * 60) + (e.timeScale ? hours / L[1] : 0); if (this.left > 0) return;
    const s = e.timeScale > 1 ? clamp(0.8 * 3600 / e.timeScale, 10, 80) : 80; this.go(pick(this.odds(this.name)), s); this.left = 0.7 + Math.random() * 0.7;
  }
  update(dt) {
    if (this.ctx.env.weather !== this.name) this.set(this.ctx.env.weather);
    if (this.auto) this.drift(dt);
    if (this.t < 1) { this.t = Math.min(1, this.t + dt / this.dur); const S = STATES[this.name]; copy(this.from, S, order(this.t, S.over > this.from.over + 0.05), this.cur); }
    this.apply(dt);
  }
  apply(dt) {
    const e = this.ctx.env, c = this.cur, T = e.elapsed, k = (up, down, a, b) => a + (b - a) * (1 - Math.exp(-dt / (b > a ? up : down)));
    // showers come and go, and the wind blows in gusts; only its strength changes, trees turn their phase with its direction
    const swell = Math.sin(T * 0.071) * 0.6 + Math.sin(T * 0.183 + 2) * 0.4, g = Math.sin(T * 0.37) * Math.sin(T * 0.113 + 1) + 0.45 * Math.sin(T * 0.9 + 0.6 * Math.sin(T * 0.21)), gust = 1 + clamp(0.1 + Math.hypot(c.wind[0], c.wind[1]) * 0.02, 0, 0.4) * g; this.gust = gust;
    e.cloud = c.cloud; e.fog = clamp(c.fog * 700 + c.layer[0] * 12); e.rain = c.rain * (e.season === 'winter' ? 0.75 : 1) * (1 + 0.2 * swell) * (1 + 0.25 * (gust - 1)); e.snowfall = c.snowfall * (0.88 + 0.12 * swell); e.wind.set(c.wind[0] * gust, c.wind[1] * gust);
    e.wet = k(18, 90, e.wet, c.wet); const base = this.seasonSnow() * (c.rain > 0.3 ? 0.55 : 1); e.snow = k(40, this.auto && c.rain < 0.1 ? 300 : 60, e.snow, Math.max(base, c.snowfall * 0.95));
  }
}
