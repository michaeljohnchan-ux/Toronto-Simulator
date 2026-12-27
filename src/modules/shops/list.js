// The places you can walk into. Plain data, no imports: read by this module, its worker, the storefronts module (which draws their fronts) and tools/test-shops.mjs.
/* x,z = middle of the front on the building line, n = outward normal, w = width of the unit, D = depth and H = height of the room, dw = clear door width, dx = door centre
   (x to the right for someone facing the shop). own: the unit stands in a landmark's bespoke row, so this module draws the front itself while the shop is open to you. */
const S = (id, name, address, kind, x, z, nx, nz, w, D, H, o) => { const l = Math.hypot(nx, nz); return { id, name, address, kind, x, z, nx: nx / l, nz: nz / l, w, D, H, dx: 0, dw: 1.3, ...o }; };
//                                                                                          front: 1 timber 2 tiled 3 black steel 4 metal/stone 0 aluminium; style: 0 lightbox 1 channel letters 2 painted board with lamps 3 printed panel 4 neon 5 halo
export const SHOPS = [
  S('sonic-boom', 'Sonic Boom', '215 Spadina Avenue', 'records', -813.68, -894.7, -.9541, .2994, 11.6, 16, 3.7, { front: { bg: '#e9e4d6', fg: '#1c1b1a', font: 'JosefinSans', style: 1, front: 4, paint: '#2b2c2f', interior: 8, type: 34 }, dx: 0, dw: 1.7, seed: 11 }),
  S('bmv-books', 'BMV Books', '10 Edward Street', 'books', 400.77, -1614.7, .3037, .9528, 6.63, 15, 3.6, { front: { bg: '#1d2b44', fg: '#f3ead0', font: 'AbrilFatface', style: 2, front: 1, paint: '#1d2b44', interior: 8, type: 17 }, dx: 1.55, seed: 12 }),
  S('mashion-bakery', 'Mashion Bakery', '345 Spadina Avenue', 'bakery', -966.13, -1389.35, -.9564, .2922, 6.5, 11, 3.4, { own: true, cut: 1.7, front: { bg: '#f4efdf', fg: '#b3151d', font: 'Fredoka', style: 0, front: 0, paint: '#b9bcbf', base: '#c9c4ba', interior: 1, type: 5, lang: 'zh', sub: '餅店' }, dx: -1.9, seed: 13 }),
  S('courage-my-love', 'Courage My Love', '14 Kensington Avenue', 'vintage', -1088.85, -1162.62, .9574, -.2889, 5.1, 13, 3.4, { own: true, cut: .8, front: { bg: '#4a2563', fg: '#f6d36b', font: 'Lobster', style: 2, front: 1, paint: '#4a2563', interior: 4, type: 8 }, dx: 1.5, seed: 14 }),
  S('cheese-magic', 'Cheese Magic', '182 Baldwin Street', 'cheese', -1141.63, -1336.93, .2742, .9617, 8.69, 10, 3.5, { front: { bg: '#f4f3ee', fg: '#1f4d9c', font: 'Poppins', style: 3, front: 2, paint: '#8d9093', base: '#d8d2c4', interior: 3, type: 7, awning: true }, dx: -.1, seed: 15 }),
  S('balzacs-distillery', "Balzac's Coffee", '1 Trinity Street, Distillery District', 'cafe', 2231.87, -843.45, -.9464, .3231, 12.6, 12.6, 5.0, { own: true, arch: true, y: 1.98, dw: 1.66, front: { bg: '#2a1c14', fg: '#f0e6d8', font: 'PlayfairDisplay', style: 2, front: 1, paint: '#2a1c14', interior: 1, type: 2 }, seed: 16 }),
  S('circle-k-queen', 'Circle K', '485 Queen Street West', 'convenience', -898.22, -621, -.2967, -.955, 8.94, 12, 3.3, { front: { bg: '#d0301c', fg: '#ffffff', font: 'ArchivoBlack', style: 0, front: 4, paint: '#d0301c', interior: 3, type: 6 }, dx: 0, dw: 1.6, seed: 17 }),
  S('north-of-brooklyn', 'North of Brooklyn Pizzeria', '650 Queen Street West', 'pizza', -1566.8, -442.02, .2851, .9585, 8.75, 12, 3.6, { front: { bg: '#17181a', fg: '#ffffff', font: 'Oswald', style: 1, front: 3, paint: '#17181a', interior: 9, type: 4 }, dx: 2.2, seed: 18 }),
  S('wheatsheaf-tavern', 'The Wheatsheaf Tavern', '667 King Street West', 'pub', -1281.7, -107.27, -.2775, -.9607, 5.55, 14, 3.5, { front: { bg: '#15110e', fg: '#e3bf6a', font: 'Cinzel', style: 2, front: 1, paint: '#22332a', interior: 2, type: 3 }, dx: -1.5, seed: 19 }),
  S('shoppers-yonge', 'Shoppers Drug Mart', '465 Yonge Street', 'drugstore', 275.53, -2142.5, -.9535, .3015, 9.68, 17, 3.5, { front: { bg: '#f2f0ea', fg: '#d0202a', font: 'Montserrat', style: 1, front: 4, paint: '#3a3c3f', interior: 6, type: 12 }, dx: 0, dw: 2.1, seed: 20 }),
];
/** ids whose room is standing right now: the storefronts module leaves out their traced window */
export const OPEN = new Set();
export const PROUD = .12;
for (const s of SHOPS) {
  const f = s.front, W = s.w, fr = f.front, top = 4.35, fh = .82, cor = fr === 1 ? .24 : fr === 2 ? .1 : .06, fb = top - cor - fh, pw = fr === 1 ? .26 : fr === 4 ? .32 : fr === 2 ? .3 : .12, x0 = -W / 2 + pw, x1 = W / 2 - pw;
  s.l = { W, top, fh, fb, cor, pw, x0, x1, side: 0, stall: fr === 1 ? .5 : fr === 2 ? .55 : fr === 0 ? .4 : fr === 3 ? .3 : .12, dw: s.dw + .07, dx: s.dx, rec: .1, transom: 2.4, panes: Math.max(2, Math.round((x1 - x0) / 1.75)), depth: Math.min(12, s.D) };
  s.d = { name: s.name, sub: f.sub || '', lang: f.lang || '', generic: false, bg: f.bg, fg: f.fg, font: f.font, style: f.style, front: fr, paint: f.paint, base: f.base || f.paint, chain: fr === 4, interior: f.interior, open: -1, close: 48, shutter: false, awning: !!f.awning, blade: false, day: .9, cool: ['convenience', 'drugstore'].includes(s.kind) ? .8 : .2 };
  s.yaw = (Math.atan2(-s.nx, s.nz) * 180 / Math.PI + 360) % 360;      // looking at the door
}
/** shop-local (x right for someone facing it, z out to the street) -> world */
export const world = (s, x, z) => [s.x + s.nz * x + s.nx * (z + PROUD), s.z - s.nx * x + s.nz * (z + PROUD)];
/** Floor level: clear of the terrain that runs on under the building, at most one step above the pavement. H = terrain height */
export function floorY(s, H) {
  if (s.y != null) return s.y; if (s._y != null) return s._y; let y = -1e9, w = 1e9; const a = (x, z) => H(...world(s, x, z));
  for (let i = 0; i <= 4; i++) { const x = (i / 4 - .5) * s.w; w = Math.min(w, a(x, .7)); for (let z = .2; z > -s.D; z -= 1.5) y = Math.max(y, a(x, z) + (z > -1.2 ? .085 : 0)); }
  s.sink = y + .025 > w + .4; return s._y = Math.min(Math.max(y + .025, w + .06), w + .4);
}
/** The storefronts module calls this with each unit of a tile: the entry for one of our fronts, or true for a unit that one of them replaces */
export function claims(x, z) { for (const s of SHOPS) { if (s.own) continue; const dx = x - s.x, dz = z - s.z; if (Math.abs(dx * s.nz - dz * s.nx) < s.w / 2 - .4 && Math.abs(dx * s.nx + dz * s.nz) < 2.5) return true; } return false; }
/** a slot as storefronts/types.js expects it */
export const slot = (s, H) => ({ x: s.x + s.nx * PROUD, y: floorY(s, H), z: s.z + s.nz * PROUD, a: Math.atan2(s.nz, s.nx), nx: s.nx, nz: s.nz, w: s.w, h: 8, type: s.front.type, flags: 9, walk: 3.5, name: s.name, lang: 0, seed: s.seed, shop: s.id });
