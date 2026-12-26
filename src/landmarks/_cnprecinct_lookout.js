// Inside the CN Tower pod: LookOut (y 345.2) and the Glass Floor level with its open terrace (y 341.3). Local coordinates of the tower (axis at 0,0; y = world).
import * as THREE from 'three';
import { rev, circle, D2R } from './_cnprecinct_lib.js';
export const Y1 = 341.3, Y2 = 345.2;
const CORE = 8.4, GF = [105 * D2R, 165 * D2R];                              // glass floor sector (south-west, over the plaza)
const ring = (r0, r1, a0, a1, n) => { const P = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; P.push([Math.cos(a) * r1, Math.sin(a) * r1]); } for (let i = n; i >= 0; i--) { const a = a0 + (a1 - a0) * i / n; P.push([Math.cos(a) * r0, Math.sin(a) * r0]); } return P; };
export function interior(lib) {
  const b = new lib.MeshBuilder(), S = 72, T = Math.PI * 2, { mat } = lib;
  const inward = (k, p, o) => rev(b, k, p.slice().reverse(), S, o);
  // floors and ceilings
  rev(b, 'floor', [[22.75, Y2], [CORE, Y2]], S); rev(b, 'wood', [[11.2, Y2 + 0.015], [CORE, Y2 + 0.015]], S); rev(b, 'ceil', [[CORE, 348.75], [22.95, 348.75]], S);
  rev(b, 'floor', [[14, Y1], [CORE, Y1]], S); rev(b, 'floor', [[22.1, Y1], [14, Y1]], S, { a0: GF[1], a1: GF[0] + T }); rev(b, 'floor', [[22.1, Y1], [20.6, Y1]], 24, { a0: GF[0], a1: GF[1] }); rev(b, 'ceil', [[CORE, 343.95], [22.2, 343.95]], S);
  for (const y of [343.9, 348.7]) for (const r of [11.5, 16.2, 20.6]) rev(b, 'lamp', [[r, y], [r + 0.14, y]], S);
  // core: panelled wall, elevator doors, screens
  for (const [y, h] of [[Y1, 2.65], [Y2, 3.55]]) {
    rev(b, 'wall', [[CORE, y], [CORE, y + h]], 36); rev(b, 'dark', [[CORE + 0.05, y], [CORE + 0.05, y + 0.18]], 36);
    for (let i = 0; i < 6; i++) { const a = (i * 60 + 15.4) * D2R, c = Math.cos(a), s = Math.sin(a); b.at(c * (CORE + 0.02), y, s * (CORE + 0.02), Math.PI / 2 - a, 1, () => { b.box('steel', 0, 0, 0, 2.5, 2.35, 0.16); b.box('dark', -0.56, 0, 0.05, 1.06, 2.15, 0.16); b.box('dark', 0.56, 0, 0.05, 1.06, 2.15, 0.16); b.box('lamp', 0, 2.4, 0.04, 0.8, 0.12, 0.1); }); }
    for (let i = 0; i < 6; i++) { const a = (i * 60 + 45) * D2R; b.at(Math.cos(a) * (CORE + 0.05), y + 1.1, Math.sin(a) * (CORE + 0.05), Math.PI / 2 - a, 1, () => b.box('screen', 0, 0, 0, 2.2, 1.1, 0.14)); }
  }
  // LookOut windows: sill, head, slim mullions leaning with the glass, leaning rail
  inward('dark', [[22.62, Y2], [22.62, Y2 + 0.22]]); rev(b, 'dark', [[22.9, Y2 + 0.22], [22.62, Y2 + 0.22]], S); inward('wall', [[22.95, 348.35], [22.95, 348.75]]);
  for (let i = 0; i < 72; i++) { const a = (i + 0.5) / 72 * T, c = Math.cos(a), s = Math.sin(a); b.beam('dark', [22.72 * c, Y2 + 0.2, 22.72 * s], [22.98 * c, 348.5, 22.98 * s], i % 6 ? 0.07 : 0.16);
    if (!(i % 2)) b.beam('steel', [21.75 * c, Y2, 21.75 * s], [21.9 * c, Y2 + 1.05, 21.9 * s], 0.05); }
  rev(b, 'wood', [[21.98, Y2 + 1.04], [21.98, Y2 + 1.1], [21.82, Y2 + 1.1], [21.82, Y2 + 1.04], [21.98, Y2 + 1.04]], S); for (const h of [0.35, 0.7]) rev(b, 'steel', [[21.86, Y2 + h], [21.86, Y2 + h + 0.03], [21.83, Y2 + h + 0.03], [21.83, Y2 + h]], S);
  for (let i = 0; i < 8; i++) { const a = (i * 45 + 20) * D2R; b.at(Math.cos(a) * 21.2, Y2, Math.sin(a) * 21.2, -a, 1, () => { b.cyl('steel', 0, 0, 0, 0.17, 0.07, 1.15, 10); b.box('steel', 0, 1.12, 0, 0.5, 0.26, 0.22); }); b.box('wood', Math.cos(a + 0.35) * 13.6, Y2, Math.sin(a + 0.35) * 13.6, 0.6, 0.45, 2.6, -a - 0.35); }
  // lower level: glass floor grid, open terrace behind a steel screen
  b.cap('pane', ring(14, 20.6, ...GF, 24), Y1); for (let i = 0; i <= 14; i++) { const a = GF[0] + (GF[1] - GF[0]) * i / 14; b.beam('steel', [Math.cos(a) * 14, Y1 - 0.03, Math.sin(a) * 14], [Math.cos(a) * 20.6, Y1 - 0.03, Math.sin(a) * 20.6], 0.1, 0.14); }
  for (let r = 14; r < 20.7; r += 1.1) rev(b, 'steel', [[r + 0.05, Y1 + 0.004], [r - 0.05, Y1 + 0.004]], 24, { a0: GF[0], a1: GF[1] });
  for (let i = 0; i < 72; i++) { const a = i / 72 * T, c = Math.cos(a), s = Math.sin(a); b.beam('steel', [22.0 * c, Y1, 22.0 * s], [22.1 * c, 343.95, 22.1 * s], i % 6 ? 0.045 : 0.14); }
  for (let y = Y1 + 0.25; y < 343.9; y += 0.44) rev(b, 'steel', [[22.06, y], [22.06, y + 0.03], [22.03, y + 0.03], [22.03, y]], S);
  const g = b.build({ floor: mat({ color: 0x3c3f42, roughness: 0.55, emissive: 0x0b0b0c }), wood: mat({ color: 0x8a5f3a, roughness: 0.5, emissive: 0x140d07 }), ceil: mat({ color: 0xd6d6d2, roughness: 0.9, emissive: 0x24221f }), wall: mat({ color: 0xc4c1ba, roughness: 0.6, emissive: 0x24211d }), dark: mat({ color: 0x1b1d1f, roughness: 0.4, metalness: 0.4 }), steel: mat({ color: 0x9ca1a4, roughness: 0.35, metalness: 0.7, emissive: 0x060606 }),
    lamp: mat({ color: 0xffffff, emissive: 0xffdfb0, emissiveIntensity: 0.9 }), screen: mat({ color: 0x050505, roughness: 0.2, emissive: 0x1a4a78, emissiveIntensity: 0.8 }), pane: mat({ color: 0x9fc0c4, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.3 }) }, { cast: false });
  g.name = 'lookout'; g.traverse(o => { if (o.material?.transparent) o.renderOrder = 3; }); return g;
}
/** collision in world metres: deck floors, core and window line. noTop keeps wall tops from being walkable. */
export function decks(ax, az) {
  const w = (P) => P.map(p => [p[0] + ax, p[1] + az]), solids = [], N = 24;
  for (const [r, y0, y1] of [[21.95, Y1 - 0.4, 344], [22.6, Y2 - 0.2, 349]]) for (let i = 0; i < N; i++) solids.push({ poly: w(ring(r - 0.05, r + 0.9, i / N * Math.PI * 2, (i + 1.02) / N * Math.PI * 2, 2)), y0, y1, noTop: true });
  solids.push({ poly: w(circle(CORE, 24)), y0: 338, y1: 349, noTop: true });
  return { solids, floors: [{ poly: w(circle(22.7, 48)), y: Y1, indoor: true }, { poly: w(circle(22.7, 48)), y: Y2, indoor: true }] };
}
let done = false;
export function interactions(ctx, ax, az, groundY) {
  if (done) return; done = true;
  const P = (r, d) => [ax + Math.cos(d * D2R) * r, az + Math.sin(d * D2R) * r], say = (t) => ctx.services.get('ui')?.toast?.(t);
  const go = (r, d, y, yaw, text) => { const pl = ctx.services.get('player'), [x, z] = P(r, d); if (!pl) return; pl.setMode?.('walk'); pl.teleport(x, z, yaw, y); say(text); };
  const add = (id, r, d, y, radius, label, onUse) => { const [x, z] = P(r, d); ctx.interact.add({ id, x, y: y + 1, z, radius, label, onUse }); };
  const up = () => go(19.5, 80, Y2, 180, 'LookOut level, 346 m. 58 seconds from the ground.'), down = () => go(19, 135.4, groundY(...P(19, 135.4)), 225, 'Back at the base of the tower.');
  add('cn-up', 12.5, 135.4, groundY(...P(12.5, 135.4)), 6, 'Ride to the LookOut', up); add('cn-up-e', 12.5, 15.4, groundY(...P(12.5, 15.4)), 4, 'Ride to the LookOut', up);
  for (const d of [15.4, 135.4, 255.4]) { add('cn-down' + d, 9.6, d, Y2, 2.6, 'Ride down to the plaza', down); add('cn-stair' + d, 9.6, d + 60, Y2, 2.6, 'Stairs to the Glass Floor and terrace', () => go(12, 135, Y1, 225, 'Glass Floor, 342 m. Look down.'));
    add('cn-back' + d, 9.6, d + 60, Y1, 2.6, 'Stairs up to the LookOut', () => go(12, 80, Y2, 180, 'LookOut level, 346 m.')); add('cn-down2' + d, 9.6, d, Y1, 2.6, 'Ride down to the plaza', down); }
}
