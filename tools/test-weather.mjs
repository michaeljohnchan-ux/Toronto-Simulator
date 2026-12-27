/* The changeable weather, without a browser: a few weeks of every month. node tools/test-weather.mjs
   Fails when it rains from an open sky, snows in summer, storms in January, stays the same for a day, or anything jumps between two frames. */
import { STATES, WeatherMachine } from '../src/modules/sky/states.js';
import { Env } from '../src/core/env.js';
let fails = 0; const bad = (m) => { fails++; if (fails < 20) console.log('FAIL', m); }, NAMES = Object.keys(STATES);
console.log('share of the time  ' + NAMES.map(n => n.padStart(9)).join(''));
for (let m = 0; m < 12; m++) {
  const env = new Env(), seen = {}; env.date = new Date(2026, m, 15); env.weather = 'changeable'; env.timeScale = 900; let changes = 0; const ctx = { env, events: { emit: (n) => { if (n === 'weather') changes++; } } }, wm = new WeatherMachine(ctx), dt = 1 / 10; let p = null; const days = 40, N = Math.round(days * 24 / (900 / 3600) / dt);
  for (let i = 0; i < N; i++) {
    env.update(dt); wm.update(dt); const c = wm.cur; seen[env.weather] = (seen[env.weather] || 0) + 1; if (!STATES[env.weather]) bad('unknown state ' + env.weather);
    if ((c.rain > 0.03 || c.snowfall > 0.03) && c.over < 0.5) bad(`${m + 1}: falls from an open sky (over ${c.over.toFixed(2)}, ${wm.name})`);
    const q = [c.cov, c.over, c.lum, c.rain, c.snowfall, c.fog * 700, c.layer[0] * 60, c.key, c.strat, env.rain, env.wet, env.snow]; if (q.some(v => !Number.isFinite(v))) bad('not a number'); if (p) q.forEach((v, k) => { if (Math.abs(v - p[k]) > 0.045) bad(`${m + 1}: value ${k} jumps ${p[k].toFixed(3)} -> ${v.toFixed(3)} (${wm.name})`); }); p = q;
  }
  const share = (n) => (seen[n] || 0) / N; if (m > 3 && m < 9 && share('snow') > 0) bad('snow in month ' + (m + 1)); if ((m < 2 || m > 10) && share('storm') > 0) bad('thunderstorm in month ' + (m + 1)); if (changes < days) bad(`only ${changes} changes in ${days} days`);
  console.log(String(m + 1).padStart(2) + `  (${(changes / days).toFixed(1)} changes a day) ` + NAMES.map(n => (share(n) * 100).toFixed(0).padStart(8) + '%').join(''));
}
{ const env = new Env(), wm = new WeatherMachine({ env, events: { emit() { } } }); env.weather = 'rain'; wm.update(0.1); if (wm.name !== 'rain' || wm.auto) bad('setting env.weather'); env.weather = 'changeable'; wm.update(0.1); if (!wm.auto || env.weather !== 'rain') bad('switching to changeable keeps the sky as it is'); wm.set('snow', 0); if (wm.auto || env.snow < 0.9) bad('choosing a weather ends the automatic one'); env.weather = 'nonsense'; wm.update(0.1); if (env.weather !== 'snow') bad('unknown names are refused'); }
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
