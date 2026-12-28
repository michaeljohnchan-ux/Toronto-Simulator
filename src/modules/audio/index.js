// Toronto's soundscape. Everything is synthesised (pipeline/build_audio.py); nothing starts before the first click, tap or key.
// Service `audio`: play(name, {x,y,z,gain,pitch,spl,ref,dur}) -> voice|null   (no x = plays in the head; names: public/audio/index.json)
//                  emitter(name, {x,y,z,spl,ref}) -> {x,y,z,vx,vz,gain,pitch,on,remove()}  looping source you move yourself
//                  setVolume(v) or setVolume(bus, v), buses {master, ambience, world, player, ui}, muted (get/set), ready, stats
// Events heard: footstep jump land splash crash engine horn (player), thunder {x,z}|{distance}, player:camera {view}.
import { AudioEngine, SPACES, dB } from './engine.js';
import { Field } from './field.js';
import { Beds } from './beds.js';
import { Director } from './director.js';
import { Self } from './self.js';
export const order = 95;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const LEAF = [0.06, 0.06, 0.08, 0.2, 0.75, 1, 1, 1, 0.95, 0.8, 0.25, 0.08], BUG = [0, 0, 0, 0, 0, 0.35, 0.8, 1, 0.9, 0.3, 0, 0];

export default async function create(ctx) {
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('tosim.audio')) || {}; } catch { } const vols = { master: 0.85, ambience: 1, world: 1, player: 1, ui: 0.7, ...saved.vol }; let muted = !!saved.muted, E = null, field = null, beds, dir, self, starting = null, view = null, enc = 0.3, wallDb = 0, ms = 0;
  const save = () => { try { localStorage.setItem('tosim.audio', JSON.stringify({ vol: vols, muted })); } catch { } }, env = ctx.env, S = { x: 0, y: 0, z: 0, f: null, deck: { d: 1e9, y: 0 }, groundAt: ctx.heightAt, gust: 0 }, prev = { x: NaN, y: 0, z: 0 }, api = {
    play: (n, o) => E?.bank.man ? E.play(n, { ...(o || {}), ...(n.startsWith('ui_') ? { bus: 'ui', spl: o?.spl ?? 62 } : null) }) : null, emitter: (n, o) => E ? E.emitter(n, o) : null, preload: (n) => E?.bank.load(n),
    setVolume(b, v) { if (typeof b === 'number') { v = b; b = 'master'; } if (!(b in vols)) return; vols[b] = clamp(+v || 0, 0, 1.5); E?.setVolume(b, vols[b]); save(); }, buses: vols, get volume() { return vols.master; }, set volume(v) { api.setVolume('master', v); },
    get muted() { return muted; }, set muted(m) { muted = !!m; E?.setMuted(muted); save(); }, get ready() { return !!beds; }, get context() { return E?.ac || null; }, get engine() { return E; }, get stats() { return E ? { ...E.stats, ms, amb: E.amb, exposure: E.E, space: E.space, beds: beds ? Object.fromEntries(Object.entries(beds.b).filter(([, b]) => b.g).map(([k, b]) => [k, +b.spl.toFixed(1)])) : {}, MB: E.bank.bytes / 1e6 } : null; }, start,
  };
  async function start() {
    if (E) { if (E.ac.state !== 'running' && !document.hidden) E.ac.resume().catch(() => { }); return starting; } const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return;
    return starting = (async () => {
      const ac = new AC({ latencyHint: 'interactive' }), lite = ctx.quality.name === 'low'; E = new AudioEngine(ac, { url: ctx.url, max: lite ? 28 : 48, hrtf: lite ? 4 : 12, volumes: vols, muted }); ac.resume?.().catch(() => { }); if (!await E.bank.init()) return;
      try { const p = await ctx.loadPack('audio/map.bin'); if (p) field = new Field(p); } catch (e) { console.warn('audio map', e); } beds = new Beds(E); dir = new Director(E, ctx, field); self = new Self(E, ctx); E.occluder = occlude;
      for (const n of ['steps', 'ui', 'transit', 'signals', 'city', 'birds']) await E.bank.load(n);
      for (const k in SPACES) { await new Promise(r => setTimeout(r, 150)); E.room(k); }       // build the rooms now, one at a time, not on first use
    })();
  }
  const gesture = () => { start(); if (E?.ac.state === 'running') for (const k of ['pointerdown', 'keydown', 'touchend']) removeEventListener(k, gesture, true); };
  const arm = () => { for (const k of ['pointerdown', 'keydown', 'touchend']) addEventListener(k, gesture, true); }; arm(); document.addEventListener('visibilitychange', () => { if (!E) return; if (document.hidden) E.ac.suspend(); else E.ac.resume().catch(arm); });
  ctx.events.on('player:camera', d => { view = d.view; });

  const ro = { x: 0, y: 0, z: 0 }, rd = { x: 0, y: 0, z: 0 }; let rays = 0, hitN = 0, hitD = 0;
  const cast = (dx, dy, dz, max) => { const B = ctx.services.get('buildings'); if (!B?.raycast) return null; ro.x = S.x; ro.y = S.y; ro.z = S.z; rd.x = dx; rd.y = dy; rd.z = dz; let h = null; try { h = B.raycast(ro, rd, max); } catch { } return h == null ? null : typeof h === 'number' ? h : h.t ?? h.distance ?? h.dist ?? null; };
  function occlude(x, y, z, d) { if (d > 150 || S.inside) return S.inside ? 0 : 0.35 * Math.min(1, S.f.mass / 8); const k = 1 / d, t = cast((x - S.x) * k, (y - S.y) * k, (z - S.z) * k, d); return t !== null && t > 0.5 && t < d - 4 ? 0.85 : 0; }

  /** gather everything about where the listener is */
  function sense(dt) {
    const p = ctx.camera.position, m = env.date.getMonth(), P = S.player = ctx.services.get('player'); S.x = p.x; S.y = p.y; S.z = p.z; S.ground = Math.max(0, ctx.heightAt(p.x, p.z)); S.h = p.y - S.ground - 1.7;
    S.hour = env.time; S.running = env.timeScale > 0; S.month = m; S.weekday = env.date.getDay(); S.season = env.season; S.summer = env.season === 'summer'; S.night = env.night; S.sunY = env.sunDir.y; S.rain = env.rain; S.wet = env.wet; S.snow = env.snow; S.wind = Math.min(22, env.wind.length() * 0.75); S.stormy = env.weather === 'storm' ? 1 : 0; S.leaf = LEAF[m]; S.insects = BUG[m] * ss(0.35, 0.9, env.night) * (S.wind > 11 ? 0.4 : 1);
    const t = env.elapsed; S.gust = Math.sin(t * 0.21) * 0.5 + Math.sin(t * 0.083 + 1) * 0.35 + Math.sin(t * 0.47 + 2) * 0.25;
    S.f = field ? field.at(p.x, p.z) : { road: 55, hwy: 40, canopy: 0.15, mass: 6, shore: 1000, beach: 400, brook: 250, shops: 1 }; if (field) { field.deck(p.x, p.z, S.deck); S.farRoad = Math.max(field.raw('road', p.x + 350, p.z), field.raw('road', p.x - 350, p.z), field.raw('road', p.x, p.z + 350), field.raw('road', p.x, p.z - 350)) - 4; } else S.farRoad = 50;
    const sd = ctx.services.get('water')?.lakeSDF?.(p.x, p.z); if (Number.isFinite(sd) && Math.abs(sd) < 120) S.f.shore = -sd;      // exact shoreline from the water module
    const mode = P?.mode; S.inside = (P && P.isOutside === false && mode === 'walk') || false; S.cabin = (mode === 'drive' && !/chase|third|far|hood|cine|orbit|out/i.test(view || P.view || '')) || mode === 'ride'; S.below = p.y < S.ground - 3; S.shelter = S.deck.d < 14 && S.y < S.deck.y - 1.5;
    const below = S.below; S.space = S.cabin ? 'cabin' : below ? 'tunnel' : S.inside ? 'hall' : S.deck.d < 22 && S.y < S.deck.y - 1.5 ? 'under' : S.h > 45 ? 'open' : enc > 0.66 && S.f.mass > 12 ? 'canyon' : enc > 0.3 ? 'street' : 'open'; if (below) S.inside = true;
    if (S.cabin) { wallDb = mode === 'ride' ? -10 : -13; E.setWall(mode === 'ride' ? 1700 : 1100, wallDb); } else if (below) { wallDb = -34; E.setWall(300, -34); } else if (S.inside) { wallDb = -17; E.setWall(650, -17); } else if (P?.swimming && p.y < 0) { wallDb = -14; E.setWall(420, -14); } else { wallDb = 0; E.setWall(20000 - 11000 * S.snow, 0); }
    const base = SPACES[S.space]; E.setSpace(S.space, base.wet * (S.space === 'street' || S.space === 'canyon' ? 0.55 + 0.6 * enc : 1) * (1 - 0.6 * S.snow * (S.inside ? 0 : 1)));
    // beds lean towards their source: gradient of the map
    if (field && beds) { const q = 90, lean = (k, sg = 1) => { const gx = field.raw(k, p.x + q, p.z) - field.raw(k, p.x - q, p.z), gz = field.raw(k, p.x, p.z + q) - field.raw(k, p.x, p.z - q), l = Math.hypot(gx, gz); if (l < 0.5) return 0; const M = E.L.m; return clamp(sg * (gx * M[0] + gz * M[2]) / l * Math.min(1, l / 8), -1, 1) * 0.55; }; const a = lean('shore', -1), off = S.f.shore < 0 ? 0 : 1; beds.pan.highway = lean('hwy'); beds.pan.city_near = lean('road') * 0.6; beds.pan.waves_wall = beds.pan.waves_beach = a * off; }
  }
  function listen(dt) {
    const L = E.L, p = ctx.camera.position, e = ctx.camera.matrixWorld.elements, m = L.m; m[0] = e[0]; m[1] = e[1]; m[2] = e[2]; m[3] = e[4]; m[4] = e[5]; m[5] = e[6]; m[6] = e[8]; m[7] = e[9]; m[8] = e[10];
    if (prev.x === prev.x && dt > 0) { const k = Math.min(1, dt * 8); let vx = (p.x - prev.x) / dt, vy = (p.y - prev.y) / dt, vz = (p.z - prev.z) / dt; if (vx * vx + vy * vy + vz * vz > 32400) vx = vy = vz = 0; L.vx += (vx - L.vx) * k; L.vy += (vy - L.vy) * k; L.vz += (vz - L.vz) * k; } prev.x = L.x = p.x; prev.y = L.y = p.y; prev.z = L.z = p.z; S.speed = Math.hypot(L.vx, L.vy, L.vz);
  }
  let n = 0, acc = 0; const inst = {
    busy: false, update(dt) {
      if (!beds || E.ac.state !== 'running' || muted) return; const t0 = performance.now(); listen(dt); acc += dt;
      if (n % 6 === 0 || !S.f) { sense(acc); beds.target(S); let near = 0; for (const v of E.voices) if (!v.dead && v.o.bus !== 'player' && v.o.bus !== 'ui') near += 10 ** (v.level / 10); const T = 10 * Math.log10(10 ** (beds.total(wallDb) / 10) + 0.35 * near + (self.car ? 10 ** 6.4 : 0)); E.setAmbient(T, acc); beds.update(acc); acc = 0; }
      if (n % 9 === 4 && !S.inside && S.h < 60) { const a = rays * 2.39996, d = cast(Math.cos(a), 0.12, Math.sin(a), 42); hitN += ((d !== null ? 1 : 0) - hitN) * 0.12; if (d !== null) hitD += (d - hitD) * 0.2; rays++; enc = ctx.services.get('buildings')?.raycast ? hitN : clamp(S.f.mass / 22); }
      dir.update(dt, S); self.update(dt, S); E.update(dt); n++; ms += (performance.now() - t0 - ms) * 0.03;
    },
  };
  ctx.services.provide('audio', api); return inst;
}
