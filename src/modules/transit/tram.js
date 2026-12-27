// How a streetcar stands on the rails (used by index.js, checked by tools/test-streetcar-tracks.mjs)
import * as THREE from 'three';
export const HALF_BASE = 0.92;       // half the wheelbase of a truck
const A = { x: 0, y: 0, z: 0, dx: 0, dz: -1, f: 0 }, B = { ...A }, X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), J1 = new THREE.Vector3(), J2 = new THREE.Vector3();
const frame = (q, x, y, z, p, f) => { X.set(0, 1, 0).cross(Z).normalize(); Y.copy(Z).cross(X); q.x = x; q.y = y; q.z = z; q.L = p.L; q.f = f; q.p = p; q.X = q.X || new THREE.Vector3(); q.m.makeBasis(X, Y, Z); q.m.setPosition(x, y, z); };
/** Section frames of a streetcar of type T whose front is at s on leg L. A section with one truck points along the rails under it, one with two sits on both, a section without
    wheels hangs between its neighbours: the wheels stay on the rails in the tightest curve and only the bodies swing out. surf(x, z, y, f) -> height of the rails; sec: frames, reused */
export function tramFrames(T, L, s, surf, sec, sway = 0) {
  const n = T.parts.length, y = (at, o) => { L.at(at, o); return surf(o.x, o.z, o.y, o.f); };
  for (let k = 0; k < n; k++) {
    const p = T.parts[k], q = sec[k] || (sec[k] = { m: new THREE.Matrix4(), L: 0, x: 0, y: 0, z: 0, f: 0 }), w = p.trucks; if (!w) continue; const c = s - T.off[k] - p.L / 2;
    if (w.length > 1) { const ya = y(c - w[0], A), yb = y(c - w[1], B); Z.set(B.x - A.x, yb - ya, B.z - A.z).normalize(); if (sway) Z.y += sway; frame(q, (A.x + B.x) / 2, (ya + yb) / 2, (A.z + B.z) / 2, p, A.f); continue; }
    const t = c - w[0], y1 = y(t + HALF_BASE, A), y2 = y(t - HALF_BASE, B), x0 = (A.x + B.x) / 2, z0 = (A.z + B.z) / 2, dx = B.x - A.x, dz = B.z - A.z, l = Math.hypot(dx, dz) || 1, f = A.f;
    const ya = y(t + 2.8, A), yb = y(t - 2.8, B); Z.set(dx / l, (yb - ya) / 5.6, dz / l).normalize(); frame(q, x0 - Z.x * w[0], (y1 + y2) / 2 - Z.y * w[0], z0 - Z.z * w[0], p, f);
  }
  for (let k = 1; k < n - 1; k++) {
    const p = T.parts[k], q = sec[k]; if (p.trucks) continue; const a = sec[k - 1], b = sec[k + 1], e = a.m.elements, g = b.m.elements, h = a.L / 2 + T.gap / 2, i = b.L / 2 + T.gap / 2;
    J1.set(a.x + e[8] * h, a.y + e[9] * h, a.z + e[10] * h); J2.set(b.x - g[8] * i, b.y - g[9] * i, b.z - g[10] * i); Z.copy(J2).sub(J1); if (Z.lengthSq() < 0.01) Z.set(e[8], e[9], e[10]); Z.normalize(); frame(q, (J1.x + J2.x) / 2, (J1.y + J2.y) / 2, (J1.z + J2.z) / 2, p, a.f);
  }
  sec.length = n; return sec;
}
