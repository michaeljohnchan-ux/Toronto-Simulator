// Yorkville towers: Four Seasons Hotel and Residences (architectsAlliance, 204 m and 125 m class pair) and 11 Yorkville. From the City of Toronto 3D massing.
import { tower, S, rect, inset } from './_tower_kit.js';
const POD = [[-31, -35], [-31, 36], [-13.8, 38], [31.4, 38], [31.5, -21.6], [30.7, -36], [-22, -36]], W = [[-19.9, -3.1], [-19.3, 28.9], [-21.1, 28.9], [-21.1, 36.9], [0.9, 36.8], [0.9, 28.7], [-0.9, 28.7], [-0.5, -3.2]], E = [[7.4, -34.6], [7.4, -26.7], [9.3, -26.7], [8.9, 11.5], [28.3, 11.4], [27.7, -26.7], [29.5, -26.8], [29.5, -34.7]];
const PY = rect(-19.5, -23.8, 18.8, 22.8), Y1 = [[-15.2, -19.2], [-15, 15.9], [-13.3, 18.1], [10.8, 18], [12.5, 15.8], [12.4, -19.2], [10.6, -21.9], [-13.4, -21.8]], Y2 = [[-13.4, -16.2], [-13.3, 12.8], [-8.8, 15.6], [6.2, 15.5], [10.7, 12.7], [10.6, -16.2], [6.1, -19.9], [-8.9, -19.8]];
export default [tower({
  id: 'four-seasons', name: 'Four Seasons Hotel Toronto', x: -230, z: -3171, g: 15.2, foot: [POD], solid: [[POD, 20], [W, 168], [E, 238]],
  info: { built: '2012', architect: 'architectsAlliance', height: 238, text: 'Two crisp glass slabs on Bay Street in Yorkville: the hotel in the taller east tower, residences in both.' },
  make(T) {
    const g = S.skin({ fh: 3.3, bay: 1.5, gl: 'grey', fr: 'LGREY', rgb: 0xb4bcc0, win: [0, 0.14, 1, 1] }), d = S.curtain({ fh: 3.3, bay: 1.5, gl: 'dark', fr: 'BLACK', rgb: 0x33383b });
    T.podium(POD, 19, { up: S.curtain({ fh: 4.4, bay: 1.7, gl: 'grey', fr: 'GREY' }), c: 0x4d5154, layer: 'granite_grey' });
    for (const [P, h, mid] of [[W, 158, null], [E, 226, 166]]) { T.wall((i, e) => e.L > 20 ? g : d, P, 19, h, { cap: {} }).wall(S.louvre({ rgb: 0x565b5f }), inset(P, 2.2), h, h + 9, { cap: {} });
      for (const e of T.edges(P)) if (e.L > 20) for (const s of [0.4, e.L / 2, e.L - 0.4]) T.solid(0x2c3033).ebox(e, s - 0.35, s + 0.35, 19, h + 2, 0, 0.45, 0, 'kb'); T.bands(0xd8dcdd, P, [19.4, ...(mid ? [mid] : []), h - 0.2], 0.9, 0.35); }
    T.lamp(18, -12, 236).lamp(-10, 15, 168);
  },
}), tower({
  id: 'eleven-yorkville', name: '11 Yorkville', x: -163, z: -3203, g: 41, foot: [PY], solid: [[PY, 14], [Y1, 100], [Y2, 222]],
  info: { built: '2025', architect: 'Sweeny &Co', height: 222, text: 'A 65-storey tower whose pale frame gathers floors into tall stacked bays above Yorkville Avenue.' },
  make(T) {
    const g = S.condo({ fh: 3.05, bay: 1.5, gl: 'dark', fr: 'BLACK', rgb: 0x44484a }); T.podium(PY, 13, { c: 0xd9d6cf }); T.wall(g, Y1, 13, 100, { cap: {} }).wall(g, Y2, 100, 214, { cap: {} }).wall(S.louvre(), inset(Y2, 3), 214, 222, { cap: {} });
    const seg = (P, a, b) => { const n = Math.round((b - a) / 12.2); T.bands(0xeeece6, P, Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n - 0.4), 0.8, 0.75); if (!T.far) for (const e of T.edges(P)) if (e.L > 8) { const k = Math.max(2, Math.round(e.L / 7)); for (let i = 0; i <= k; i++) { const s = 0.4 + (e.L - 0.8) * i / k; T.solid(0xeeece6).ebox(e, s - 0.3, s + 0.3, a, b, 0, 0.7, 0, 'kb'); } } };
    seg(Y1, 13, 100); seg(Y2, 100, 214); T.lamp(-1, 0, 222);
  },
})];
