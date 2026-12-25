// Headlight beams of the player's vehicle through the `lighting` service (no-op without it).
export class Beams {
  constructor(P) { this.P = P; this.m = new Map(); this.o = { x: 0, y: 0, z: 0, dir: [0, 0, -1] }; }
  set(car, level) {
    const L = this.P.ctx.services.get('lighting'), old = this.m.get(car); if (old) { old.forEach(h => h?.remove?.()); this.m.delete(car); } if (!level || !L?.addLight) { car._beamWant = level; return; } const bike = !!car.isBike, k = level > 1 ? 1.7 : 1, out = [];
    for (const s of bike ? [0] : [-1, 1]) { try { out.push(L.addLight({ x: car.x, y: car.y + 0.7, z: car.z, color: bike ? 0xfff6e6 : 0xfff1dc, intensity: (bike ? 90 : 500) * k, range: (bike ? 20 : 45) * k, nightOnly: false, dir: [Math.sin(car.yaw), -0.08, -Math.cos(car.yaw)], cone: bike ? 0.42 : 0.4 })); } catch (e) { console.warn('headlight', e); } } out.side = bike ? 0 : 1; this.m.set(car, out); car._beamWant = level; this.place(car, out);
  }
  place(car, h) {
    const s = Math.sin(car.yaw), c = -Math.cos(car.yaw), d = car.dims, y = car.y + (h.side ? d.height * 0.45 : 0.75), pitch = Math.sin(car.pT || 0) - (car.lights > 1 ? 0.03 : 0.085), o = this.o; o.dir[0] = s; o.dir[1] = pitch; o.dir[2] = c; const f = d.length / 2 + 0.05;
    for (let i = 0; i < h.length; i++) { const r = h.side ? (i ? 1 : -1) * d.width * 0.36 : 0; o.x = car.x + s * f - c * r; o.y = y; o.z = car.z + c * f + s * r; h[i]?.set?.(o); }
  }
  update() { for (const [car, h] of this.m) this.place(car, h); }
}
