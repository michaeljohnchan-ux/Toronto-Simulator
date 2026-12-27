// The open ramps where streetcars dive into the tunnels at Queens Quay and Spadina (data: tools/build-portals.mjs): floor, rails, walls with a coping, the dark mouth. One mesh each.
import * as THREE from 'three';
const G = 0.7475, WALL = 0.32, UP = 0.95, HEAD = 4.05;
const CONC = [.4, .395, .375], FLOOR = [.25, .247, .238], WET = [.17, .17, .166], RAIL = [.3, .29, .28], DARK = [.006, .006, .007], EDGE = [.75, .6, .12];
export function createPortals(ctx, group, data) {
  const list = []; if (!data?.length) return { floor: () => null, list };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, metalness: 0 }); mat.name = 'transit-portal'; ctx.materials.register(mat);
  for (const [n, d] of data.entries()) {
    const S = d.st, ox = S[0][2], oz = S[0][3], M = d.mouth, pos = [], col = [], idx = [], u = new THREE.Vector3(), w = new THREE.Vector3(), nor = [];
    /** four corners, wound so that the face looks along (nx, ny, nz) */
    const quad = (a, b, c, e, nx, ny, nz, C, C2 = C) => { u.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); w.set(e[0] - a[0], e[1] - a[1], e[2] - a[2]); u.cross(w); if (u.lengthSq() < 1e-9) return; u.normalize(); const f = u.x * nx + u.y * ny + u.z * nz < 0; if (f) u.negate(); const i = pos.length / 3; for (const [q, K] of [[a, C], [b, C], [c, C2], [e, C2]]) { pos.push(q[0] - ox, q[1], q[2] - oz); nor.push(u.x, u.y, u.z); col.push(...K); } idx.push(...(f ? [i, i + 2, i + 1, i, i + 3, i + 2] : [i, i + 1, i + 2, i, i + 2, i + 3])); };
    const P = (s, k, y) => [s[k * 2], y, s[k * 2 + 1]], mix = (a, b, t, y) => [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t], out = (s, side, o) => { const a = side ? 4 : 2, b = side ? 6 : 0, dx = s[b] - s[a], dz = s[b + 1] - s[a + 1], l = Math.hypot(dx, dz); return [dx / l * o, dz / l * o]; };
    const last = S.length - 1, walls = [];
    for (let i = 0; i < last; i++) {
      const a = S[i], b = S[i + 1], ya = a[8], yb = b[8], c = i >= M ? DARK : FLOOR; if (i > M + 1) break;
      quad(P(a, 0, ya), P(a, 3, ya), P(b, 3, yb), P(b, 0, yb), 0, 1, 0, c);
      if (i < M) {
        for (const t of [0, 1]) { const A = P(a, 1 + t, ya + .012), B = P(b, 1 + t, yb + .012), l = Math.hypot(B[0] - A[0], B[2] - A[2]), rx = -(B[2] - A[2]) / l, rz = (B[0] - A[0]) / l, at = (p, o) => [p[0] + rx * o, p[1], p[2] + rz * o]; for (const g of [-G, G]) { quad(at(A, g - .11), at(A, g + .11), at(B, g + .11), at(B, g - .11), 0, 1, 0, WET); const h = (p) => [p[0], p[1] + .008, p[2]]; quad(h(at(A, g - .036)), h(at(A, g + .036)), h(at(B, g + .036)), h(at(B, g - .036)), 0, 1, 0, RAIL); } }
        for (const side of [0, 1]) {
          const k = side ? 3 : 0, ra = a[9 + side] + UP * Math.min(1, (i + .4) / 2), rb = b[9 + side] + UP * Math.min(1, (i + 1.4) / 2), [ax, az] = out(a, side, WALL), [bx, bz] = out(b, side, WALL), A = P(a, k, 0), B = P(b, k, 0), q = (p, y, x = 0, z = 0) => [p[0] + x, y, p[2] + z];
          quad(q(A, ya - .05), q(B, yb - .05), q(B, rb), q(A, ra), -ax, 0, -az, WET, CONC); quad(q(A, ra, ax, az), q(B, rb, bx, bz), q(B, rb), q(A, ra), 0, 1, 0, CONC); quad(q(A, a[9 + side] - .6, ax, az), q(B, b[9 + side] - .6, bx, bz), q(B, rb, bx, bz), q(A, ra, ax, az), ax, 0, az, CONC); if (!i) quad(q(A, ya - .3), q(A, ya - .3, ax, az), q(A, ra, ax, az), q(A, ra), S[0][0] - S[1][0], 0, S[0][1] - S[1][1], EDGE);
          walls.push({ poly: [[A[0], A[2]], [B[0], B[2]], [B[0] + bx, B[2] + bz], [A[0] + ax, A[2] + az]], y0: Math.min(ya, yb) - .5, y1: Math.min(ra, rb), noTop: true });
        }
      }
    }
    { // the mouth: a concrete head with a parapet, darkness behind the opening
      const m = S[M], p = S[M - 1], y = m[8], fx = p[0] + p[6] - m[0] - m[6], fz = p[1] + p[7] - m[1] - m[7], l = Math.hypot(fx, fz), tl = m[9] + UP, tr = m[10] + UP, L = (q, y1, o = 0) => { const v = P(m, q, y1); v[0] += fx / l * o; v[2] += fz / l * o; return v; }, lx = m[0] - m[6], lz = m[1] - m[7], ll = Math.hypot(lx, lz), W = (q, y1, o) => { const v = L(q, y1, o), s = q ? -WALL : WALL; v[0] += lx / ll * s; v[2] += lz / ll * s; return v; };
      quad(L(0, y - .05), L(3, y - .05), L(3, y + HEAD), L(0, y + HEAD), fx, 0, fz, DARK); quad(L(0, y + HEAD, .3), L(3, y + HEAD, .3), W(3, tr, .3), W(0, tl, .3), fx, 0, fz, CONC); quad(L(0, y + HEAD), L(3, y + HEAD), L(3, y + HEAD, .3), L(0, y + HEAD, .3), 0, -1, 0, WET); quad(W(0, tl, .3), W(3, tr, .3), W(3, tr, 0), W(0, tl, 0), 0, 1, 0, CONC); quad(W(0, m[9] - .6, 0), W(3, m[10] - .6, 0), W(3, tr, 0), W(0, tl, 0), -fx, 0, -fz, CONC);
      const c = (q, o) => { const v = L(q, 0, o); return [v[0], v[2]]; }; walls.push({ poly: [c(0, .3), c(3, .3), c(3, 0), c(0, 0)], y0: y - 1, y1: Math.min(tl, tr), noTop: true });
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat); mesh.position.set(ox, 0, oz); mesh.receiveShadow = true; mesh.castShadow = false; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.name = 'portal-' + d.name; group.add(mesh);
    const mx = S.map(s => [(s[2] + s[4]) / 2, (s[3] + s[5]) / 2]), len = [0]; for (let i = 1; i < mx.length; i++) len.push(len[i - 1] + Math.hypot(mx[i][0] - mx[i - 1][0], mx[i][1] - mx[i - 1][1]));
    const bb = [1e9, 1e9, -1e9, -1e9]; for (const s of S) for (const k of [0, 6]) { bb[0] = Math.min(bb[0], s[k]); bb[1] = Math.min(bb[1], s[k + 1]); bb[2] = Math.max(bb[2], s[k]); bb[3] = Math.max(bb[3], s[k + 1]); }
    /** height of the ramp at a point, null beside it */
    const at = (x, z) => { if (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3]) return null; let bd = 1e9, y = null; for (let i = 0; i < last; i++) { const a = mx[i], b = mx[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz, t = ((x - a[0]) * dx + (z - a[1]) * dz) / L2; if (t < -1e-3 && i === 0 || t > 1.001 && i === last - 1) continue; const c = Math.min(1, Math.max(0, t)), e = Math.hypot(x - a[0] - dx * c, z - a[1] - dz * c); if (e < bd) { bd = e; y = S[i][8] + (S[i + 1][8] - S[i][8]) * c; } } return bd < Math.hypot(S[0][0] - S[0][6], S[0][1] - S[0][7]) / 2 + .8 ? y : null; };
    list.push({ d, at, mesh }); ctx.collision?.addSolids?.('portal:' + n, walls); ctx.collision?.addFloors?.('portal:' + n, [{ poly: d.poly, yAt: (x, z) => at(x, z) ?? NaN, cut: true }]);
  }
  return { list, floor(x, z) { for (const p of list) { const y = p.at(x, z); if (y !== null) return y; } return null; } };
}
