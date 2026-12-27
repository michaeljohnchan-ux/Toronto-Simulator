import * as THREE from 'three';
import { smoothstep, clamp } from './util.js';
const RAD = Math.PI / 180, LAT = 43.6426 * RAD, LON = -79.3871;

/** Global time / sun / weather state. Everyone reads it; sky, weather and UI modules write targets into it. */
export class Env {
  constructor() {
    this.date = new Date(2026, 5, 21);      // only month/day matter
    this.time = 16.5;                       // local solar-ish clock hours 0..24 (EDT/EST handled)
    this.timeScale = 0;                     // simulated hours per real hour*3600; 0 = frozen, 60 = 1 min/s
    this.weather = 'clear';                 // clear | fair | overcast | fog | rain | storm | snow; set it to 'changeable' and the sky module picks (weatherAuto = true, weather = what it is now)
    this.weatherAuto = false;
    this.sunDir = new THREE.Vector3(0, 1, 0); this.moonDir = new THREE.Vector3(0, 1, 0);
    this.night = 0;                         // 0 day .. 1 night (street lights on at > 0.35)
    this.cloud = 0.25; this.fog = 0.1; this.rain = 0; this.snowfall = 0;
    this.wet = 0; this.snow = 0;            // surface wetness / snow cover 0..1
    this.wind = new THREE.Vector2(3, 1);    // m/s, x east z south
    this.season = 'summer';
    this.elapsed = 0;
    // Shared uniform objects. Put these exact objects into shader.uniforms so they update by reference.
    this.uniforms = {
      uTime: { value: 0 }, uSunDir: { value: this.sunDir }, uSunColor: { value: new THREE.Color(1, 1, 1) }, uNight: { value: 0 },
      uWet: { value: 0 }, uSnow: { value: 0 }, uRain: { value: 0 }, uWind: { value: this.wind }, uCamPos: { value: new THREE.Vector3() },
      uSkyColor: { value: new THREE.Color(0.45, 0.6, 0.85) }, uHorizonColor: { value: new THREE.Color(0.75, 0.82, 0.9) }, uFogDensity: { value: 0.00003 },
    };
    this.update(0);
  }
  get lightsOn() { return this.night > 0.35; }
  sunAt(hours) {
    const start = new Date(this.date.getFullYear(), 0, 0), day = Math.floor((this.date - start) / 864e5);
    const dst = this.date.getMonth() > 1 && this.date.getMonth() < 10 ? 1 : 0;
    const B = 2 * Math.PI * (day - 81) / 364, eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
    const decl = 23.45 * RAD * Math.sin(2 * Math.PI * (284 + day) / 365);
    const solar = hours - dst + (4 * (LON + 75) + eot) / 60, H = (solar - 12) * 15 * RAD;
    const sinAlt = Math.sin(LAT) * Math.sin(decl) + Math.cos(LAT) * Math.cos(decl) * Math.cos(H);
    const east = -Math.cos(decl) * Math.sin(H), north = Math.sin(decl) * Math.cos(LAT) - Math.cos(decl) * Math.sin(LAT) * Math.cos(H);
    return [east, sinAlt, -north];
  }
  update(dt) {
    this.elapsed += dt;
    if (this.timeScale) this.time = (this.time + dt * this.timeScale / 3600 + 24) % 24;
    this.sunDir.fromArray(this.sunAt(this.time)).normalize();
    this.moonDir.copy(this.sunDir).negate(); this.moonDir.y = Math.abs(this.moonDir.y) * 0.8 + 0.15; this.moonDir.normalize();
    this.night = 1 - smoothstep(-0.10, 0.06, this.sunDir.y);
    const m = this.date.getMonth(); this.season = m < 2 || m === 11 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'autumn';
    const u = this.uniforms;
    u.uTime.value = this.elapsed; u.uNight.value = this.night; u.uWet.value = clamp(this.wet); u.uSnow.value = clamp(this.snow); u.uRain.value = clamp(this.rain);
  }
}
