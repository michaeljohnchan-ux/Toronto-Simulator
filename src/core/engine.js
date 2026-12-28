import * as THREE from 'three';
import { Env } from './env.js';
import { Terrain } from './terrain.js';
import { Tiles } from './tiles.js';
import { Materials } from './materials.js';
import { Assets, loadPack, loadBin, loadJSON, url } from './loader.js';
import { Events, Services, Interact, Collision, Exclusions } from './services.js';
import { makeQuality, detectQuality } from './quality.js';
import * as util from './util.js';
import { AREA, AREA_ID } from './area.js';
import { Options } from './options.js';
import { loadLandmarks } from './landmarks.js';

const mods = import.meta.glob('../modules/*/index.js');


export class Engine {
  constructor(canvas, ui) {
    const q = this.params = new URLSearchParams(location.search);
    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false;
    let saved = null; try { saved = localStorage.getItem('tosim.quality'); } catch { }
    this.quality = makeQuality(q.get('q') || saved || detectQuality(renderer.getContext()));
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(60, 1, 0.3, 60000); this.camera.rotation.order = 'YXZ'; this.scene.add(this.camera);
    this.clock = { t: performance.now(), getDelta() { const n = performance.now(), d = (n - this.t) / 1000; this.t = n; return d; } }; this.frame = 0; this.modules = new Map(); this.render = () => { renderer.setRenderTarget(null); renderer.render(this.scene, this.camera); };
    const engine = this;
    const ctx = this.ctx = {
      THREE, engine, renderer, scene: this.scene, camera: this.camera, canvas, ui, params: q, util, loadPack, loadBin, loadJSON, url,
      env: new Env(), terrain: new Terrain(), events: new Events(), services: new Services(), interact: new Interact(), collision: new Collision(), exclusions: new Exclusions(),
      area: AREA, areaId: AREA_ID, get quality() { return engine.quality; }, assets: new Assets(renderer), modules: this.modules,
    };
    ctx.options = new Options(q, ctx.events); ctx.tiles = new Tiles(ctx); ctx.materials = new Materials(ctx); ctx.heightAt = (x, z) => ctx.terrain.heightAt(x, z);
    addEventListener('resize', () => this.resize()); this.resize();
  }
  /** Post-processing module replaces the final draw: setRenderer((dt)=>void). */
  setRenderer(fn) { this.render = fn; }
  setQuality(name) { this.quality = makeQuality(name); try { localStorage.setItem('tosim.quality', name); } catch { } this.ctx.tiles.scale = this.quality.viewScale; this.resize(); this.ctx.events.emit('quality', this.quality); }
  resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * Math.min(1, this.quality.pixelRatio)); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.ctx.events.emit('resize', { w, h });
  }
  /** x,y,z metres; yaw deg (0 = north, 90 = east); pitch deg (+ up). y may be '+1.7' = above ground. */
  setCam(x, y, z, yaw = 0, pitch = 0) {
    this.camera.position.set(x, 0, z); this.camera.position.y = typeof y === 'string' && y.startsWith('+') ? this.ctx.heightAt(x, z) + parseFloat(y) : +y;
    this.camera.rotation.set(pitch * Math.PI / 180, -yaw * Math.PI / 180, 0); this.camera.updateMatrixWorld(); this.ctx.events.emit('teleport', this.camera.position);
  }
  async start() {
    const { ctx, params } = this, ev = ctx.events;
    ctx.tiles.scale = this.quality.viewScale; await Promise.all([ctx.terrain.init(), AREA.simple ? null : loadLandmarks(ctx)]);
    if (params.has('time')) ctx.env.time = +params.get('time'); if (params.has('month')) ctx.env.date = util.midMonth(+params.get('month') - 1); if (params.has('weather')) ctx.env.weather = params.get('weather');
    ctx.env.update(0);
    const c = (params.get('cam') || '').split(',');
    if (c.length >= 3) this.setCam(+c[0], c[1].trim().startsWith('+') || c[1].startsWith(' ') ? '+' + c[1].trim().replace('+', '') : +c[1], +c[2], +(c[3] || 0), +(c[4] || 0)); else this.setCam(-250, 260, 1500, 12, -4);
    const only = params.get('only')?.split(','), skip = params.get('skip')?.split(',') || [];
    const list = Object.keys(mods).map(p => [p.split('/').at(-2), mods[p]]).filter(([n]) => (!only || only.includes(n)) && !skip.includes(n) && !AREA.skip.includes(n) && (n !== 'traffic' || ctx.options.traffic));
    let done = 0; ev.emit('load', { done, total: list.length });
    this.loop();
    const add = async ([name, imp]) => {
      try { const m = await imp(), inst = (await m.default(ctx)) || {}; inst.order = m.order ?? inst.order ?? 50; this.modules.set(name, inst); this.sorted = [...this.modules.entries()].sort((a, b) => a[1].order - b[1].order); }
      catch (e) { console.error(`module ${name} failed:`, e); }
    };
    // traffic that is off is not even loaded; the first time it is switched on it is fetched, after that it switches itself (modules/traffic)
    let cars = list.some(([n]) => n === 'traffic'); ev.on('options', (o) => { if (!o.traffic || cars || skip.includes('traffic') || AREA.skip.includes('traffic')) return; cars = true; add(['traffic', mods['../modules/traffic/index.js']]); });
    await Promise.all(list.map(async (e) => { await add(e); ev.emit('load', { done: ++done, total: list.length, name: e[0] }); }));
    this.loaded = true; ev.emit('loaded');
  }
  loop() {
    const tick = () => { requestAnimationFrame(tick); if (!this.paused) this.step(Math.min(this.clock.getDelta(), 0.1)); }; tick();
  }
  step(dt) {
    const { ctx } = this; this.frame++; this.dt = dt; ctx.env.update(dt);
    for (const [n, m] of this.sorted || []) if (m.update && !m.broken) { try { m.update(dt, ctx); } catch (e) { const r = this.renderer; r.setRenderTarget(null); r.autoClear = true; r.shadowMap.enabled = true; /* a crash mid-draw must not leave shared state broken */ m.errs = (m.errs || 0) + 1; if (m.errs < 4) console.error(`module ${n} update:`, e); if (m.errs > 60) m.broken = true; } }
    const p = this.camera.position; ctx.env.uniforms.uCamPos.value.copy(p);
    // depth precision: push the near plane out as the camera climbs
    const g = Math.max(0, p.y - ctx.heightAt(p.x, p.z)), near = this.nearOverride ?? util.clamp(g * 0.012, 0.12, 12); if (Math.abs(near - this.camera.near) > near * 0.05) { this.camera.near = near; this.camera.updateProjectionMatrix(); }
    if (this.frame % 6 === 1) ctx.tiles.update(p);
    this.renderer.info.reset(); this.render(dt);
  }
  /** true once modules are loaded and streaming has settled (used by tools/shot.mjs). */
  get idle() { return !!this.loaded && !ctx_busy(this); }
}
const ctx_busy = (e) => e.ctx.tiles.busy > 0 || [...e.modules.values()].some(m => m.busy);
