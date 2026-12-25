// Taxa (order = pipeline/build_vegetation.py TAXA) -> 3D models, foliage colours and phenology.
// leaf atlas cells: 0 maple 1 silver maple 2 honey locust 3 oak 4 ovate 5 pinnate 6 ginkgo 7 broad heart 8 willow 9 poplar 10 birch 11 spruce 12 pine 13 cedar 14 blossom 15 small shrub leaf
// bark layers: 0 furrowed 1 smooth/platy 2 conifer plates 3 birch
export const MODELS = [
  { id: 'mapleA', seed: 11, H: 13, R: 5.4, base: 2.6, shape: 'round', cell: 0, card: .98, near: 2300, mid: 620, trunk: .24, bark: 0, clump: .5 },
  { id: 'mapleB', seed: 23, H: 15, R: 5.2, base: 3.0, shape: 'oval', cell: 0, card: 1.0, near: 2350, mid: 640, trunk: .27, bark: 0, clump: .55 },
  { id: 'mapleY', seed: 31, H: 6.5, R: 2.1, base: 2.0, shape: 'oval', cell: 0, card: .74, near: 760, mid: 260, trunk: .075, bark: 1, clump: .25 },
  { id: 'silverA', seed: 47, H: 20, R: 8.2, base: 4.2, shape: 'vase', cell: 1, card: 1.18, near: 2550, mid: 720, trunk: .46, bark: 0, clump: .75, split: 3.2 },
  { id: 'silverB', seed: 59, H: 17, R: 6.8, base: 3.8, shape: 'vase', cell: 4, card: 1.1, near: 2450, mid: 680, trunk: .36, bark: 0, clump: .7, split: 3.0 },
  { id: 'locustA', seed: 61, H: 12, R: 5.2, base: 3.2, shape: 'flat', cell: 2, card: 1.12, near: 1700, mid: 520, trunk: .19, bark: 1, clump: .8, layer: 1 },
  { id: 'locustB', seed: 73, H: 9, R: 3.6, base: 2.7, shape: 'vase', cell: 2, card: 1.0, near: 1250, mid: 400, trunk: .12, bark: 1, clump: .7, layer: 1 },
  { id: 'oakA', seed: 83, H: 18, R: 7.8, base: 3.6, shape: 'wide', cell: 3, card: 1.12, near: 2500, mid: 700, trunk: .43, bark: 0, clump: .8 },
  { id: 'oakB', seed: 97, H: 14, R: 5.0, base: 3.0, shape: 'oval', cell: 3, card: 1.05, near: 2200, mid: 600, trunk: .26, bark: 0, clump: .65 },
  { id: 'lindenA', seed: 101, H: 13, R: 4.4, base: 2.4, shape: 'pyramid', cell: 4, card: .95, near: 2200, mid: 600, trunk: .22, bark: 0, clump: .4 },
  { id: 'broadB', seed: 113, H: 14, R: 5.0, base: 3.0, shape: 'round', cell: 7, card: 1.12, near: 1900, mid: 540, trunk: .27, bark: 1, clump: .6 },
  { id: 'ginkgo', seed: 127, H: 11, R: 3.0, base: 2.6, shape: 'pyramid', cell: 6, card: .92, near: 1500, mid: 440, trunk: .15, bark: 0, clump: .7 },
  { id: 'columnar', seed: 131, H: 12, R: 1.8, base: 1.6, shape: 'column', cell: 3, card: .8, near: 1500, mid: 420, trunk: .16, bark: 0, clump: .3, up: .8 },
  { id: 'willow', seed: 139, H: 14, R: 7.0, base: 3.4, shape: 'wide', cell: 8, card: 1.2, near: 1150, mid: 400, trunk: .42, bark: 0, clump: .6, kind: 'willow' },
  { id: 'poplar', seed: 149, H: 22, R: 6.4, base: 5.0, shape: 'oval', cell: 9, card: 1.15, near: 2450, mid: 680, trunk: .44, bark: 0, clump: .85 },
  { id: 'birch', seed: 151, H: 12, R: 3.3, base: 2.6, shape: 'oval', cell: 10, card: .95, near: 1500, mid: 440, trunk: .10, bark: 3, clump: .6, stems: 3, droop: .35 },
  { id: 'spruceA', seed: 163, H: 16, R: 3.2, base: .7, cell: 11, card: 1.05, near: 2500, mid: 640, trunk: .20, bark: 2, kind: 'conifer', whorl: .42, per: 7, pitch: -.12, sag: .45, power: .82 },
  { id: 'spruceB', seed: 173, H: 8, R: 2.3, base: .35, cell: 11, card: .8, near: 1900, mid: 520, trunk: .12, bark: 2, kind: 'conifer', whorl: .3, per: 8, pitch: .08, sag: .22, power: .95 },
  { id: 'cedar', seed: 179, H: 7, R: 1.5, base: .1, cell: 13, card: .72, near: 1500, mid: 420, trunk: .10, bark: 1, kind: 'shell' },
  { id: 'pine', seed: 181, H: 17, R: 4.0, base: 4.5, cell: 12, card: .95, near: 1900, mid: 540, trunk: .24, bark: 2, kind: 'conifer', whorl: .85, per: 5, pitch: .22, sag: -.12, power: .55, tuft: 1 },
  { id: 'cherry', seed: 191, H: 6, R: 3.4, base: 1.6, shape: 'flat', cell: 4, card: .74, near: 1650, mid: 460, trunk: .13, bark: 1, clump: .5, split: 1.5 },
  { id: 'crab', seed: 193, H: 5, R: 2.4, base: 1.4, shape: 'round', cell: 4, card: .66, near: 1300, mid: 380, trunk: .09, bark: 1, clump: .4, split: 1.3 },
  { id: 'shrub', seed: 197, H: 2.4, R: 1.5, base: .15, shape: 'round', cell: 15, card: .62, near: 420, mid: 130, trunk: .025, bark: 1, clump: .4, stems: 6 },
];
export const MI = Object.fromEntries(MODELS.map((m, i) => [m.id, i]));
const T = (name, models, summer, autA, autB, o = {}) => ({ name, models: models.map(k => MI[k]), summer, autA, autB, bark: o.bark ?? 0x6e655a, out: o.out ?? 128, turn: o.turn ?? 283, fall: o.fall ?? 304, ever: !!o.ever, hold: o.hold || 0, blossom: o.blossom || 0, bloomDay: o.bloomDay || 120, blend: o.blend ?? .5 });
// out/turn/fall = day of year of leaf-out, peak colour, half leaf drop (Toronto); hold = fraction of leaves kept through winter
export const TAXA = [
  T('norway', ['mapleA', 'mapleB', 'mapleY'], 0x44602b, 0xd0a92c, 0xb98a2c, { turn: 296, fall: 312 }),
  T('crimson', ['mapleA', 'mapleB', 'mapleY'], 0x45252a, 0x5a2a24, 0x7a3a24, { turn: 298, fall: 312 }),
  T('sugar', ['mapleB', 'mapleA', 'mapleY'], 0x486429, 0xdb7a1e, 0xc9401a, { turn: 285, fall: 303 }),
  T('redmaple', ['mapleB', 'mapleY'], 0x4c6830, 0xb8241a, 0xd6561d, { turn: 285, fall: 304, bark: 0x7b7771 }),
  T('silver', ['silverA', 'silverB', 'mapleY'], 0x5f7a45, 0xcdb44a, 0xbfa03f, { turn: 288, fall: 303, bark: 0x77716a }),
  T('manitoba', ['silverB', 'mapleA'], 0x5b7a33, 0xc9b548, 0xa89a45, { turn: 280, fall: 298 }),
  T('locust', ['locustA', 'locustB'], 0x6b8a36, 0xdfb92e, 0xc9a62c, { out: 134, turn: 284, fall: 298, bark: 0x5d5148 }),
  T('coffee', ['locustA', 'locustB', 'broadB'], 0x567437, 0xcfb43c, 0xb59a35, { out: 137, turn: 280, fall: 296 }),
  T('redoak', ['oakA', 'oakB'], 0x466430, 0x9a3a1c, 0xae6228, { turn: 296, fall: 318, hold: .16, bark: 0x5f584f }),
  T('whiteoak', ['oakA', 'oakB'], 0x4c6833, 0x94602e, 0xa9823c, { turn: 294, fall: 314, hold: .10, bark: 0x81796d }),
  T('linden', ['lindenA', 'broadB'], 0x4c6c31, 0xd2b93b, 0xab9d3d, { turn: 284, fall: 299 }),
  T('elm', ['silverB', 'lindenA'], 0x4c6a30, 0xc8ac39, 0xa99136, { turn: 286, fall: 303 }),
  T('ginkgo', ['ginkgo'], 0x6c8b3e, 0xe8bf18, 0xdcb627, { turn: 299, fall: 311 }),
  T('columnar', ['columnar'], 0x486529, 0xbd902b, 0x9e6029, { turn: 294, fall: 312, hold: .1 }),
  T('pear', ['lindenA', 'broadB'], 0x43642e, 0x8e2c2a, 0xc4702b, { turn: 298, fall: 314 }),
  T('chestnut', ['broadB', 'lindenA'], 0x4b6c2f, 0xb48f36, 0x926c31, { turn: 280, fall: 296 }),
  T('plane', ['oakB', 'silverB'], 0x5e7c3c, 0xb59d46, 0x937d3b, { turn: 290, fall: 308, bark: 0xa39c86 }),
  T('willow', ['willow'], 0x7b9349, 0xcfc156, 0xbaae51, { out: 118, turn: 300, fall: 318, bark: 0x6b6152 }),
  T('poplar', ['poplar'], 0x5f7e39, 0xd9ba37, 0xc7a734, { out: 126, turn: 284, fall: 300, bark: 0x7d776a }),
  T('birch', ['birch'], 0x618239, 0xe0bd3b, 0xd0aa34, { out: 124, turn: 282, fall: 298, bark: 0xe6e1d8 }),
  T('bluespruce', ['spruceB', 'spruceA'], 0x55716c, 0, 0, { ever: true, bark: 0x5f544a }),
  T('spruce', ['spruceA', 'spruceB'], 0x34502f, 0, 0, { ever: true, bark: 0x5f544a }),
  T('cedar', ['cedar'], 0x445f2f, 0, 0, { ever: true, bark: 0x75614e }),
  T('pine', ['pine'], 0x405a37, 0, 0, { ever: true, bark: 0x6a5444 }),
  T('whitepine', ['pine'], 0x4d6d49, 0, 0, { ever: true, bark: 0x5c5148 }),
  T('cherry', ['cherry'], 0x4d6b32, 0xc75d2b, 0xd2903b, { out: 129, turn: 286, fall: 300, blossom: 0xf6d3dc, bloomDay: 118, bark: 0x5b4640 }),
  T('crab', ['crab', 'cherry'], 0x516e37, 0xb8843b, 0xa35e31, { out: 130, turn: 288, fall: 304, blossom: 0xf0a9c0, bloomDay: 132, bark: 0x665a50 }),
  T('ornamental', ['crab', 'cherry'], 0x567237, 0xbd4e2b, 0xcc8f36, { turn: 288, fall: 304, blossom: 0xf4f0ea, bloomDay: 134, bark: 0x6a6056 }),
  T('sumac', ['shrub', 'crab'], 0x587c2f, 0xc62718, 0xdc5a20, { turn: 278, fall: 296 }),
  T('shrub', ['shrub'], 0x506e31, 0xa88e3b, 0x8d5e31, { out: 122, turn: 290, fall: 310 }),
  T('beech', ['lindenA', 'oakB'], 0x4b6b31, 0xbd8f3b, 0xa56a2d, { turn: 296, fall: 316, hold: .2, bark: 0x8d8a84 }),
  T('larch', ['spruceA'], 0x5f8242, 0xcda436, 0xbb8d31, { out: 122, turn: 304, fall: 318, bark: 0x6f5746 }),
];
export const TI = Object.fromEntries(TAXA.map((t, i) => [t.name, i]));
const W = (o) => { const a = Object.entries(o).map(([k, w]) => [TI[k], w]); let s = 0; for (const e of a) s += e[1]; let c = 0; return a.map(([k, w]) => [k, c += w / s]); };
// Context mixes for stems the inventory does not cover (private yards, parks, ravines). Order = C_* in the pipeline.
const YARD = { manitoba: 9, norway: 14, silver: 8, spruce: 6, bluespruce: 4, cedar: 12, elm: 8, ornamental: 9, cherry: 4, crab: 4, birch: 5, coffee: 5, poplar: 2, linden: 4, sugar: 5, pine: 3, shrub: 3 };
export const MIX = [YARD, { norway: 9, locust: 16, ginkgo: 5, linden: 8, elm: 8, coffee: 5, redoak: 4, columnar: 4, pear: 6, manitoba: 3, cedar: 2 }, { sugar: 9, redoak: 11, whiteoak: 5, norway: 11, silver: 7, linden: 8, elm: 7, pine: 6, whitepine: 4, spruce: 7, poplar: 4, chestnut: 5, birch: 4, cherry: 3, plane: 3 },
  { redoak: 44, whiteoak: 26, sugar: 7, redmaple: 5, cherry: 4, whitepine: 7, birch: 3, pine: 4 }, { willow: 32, poplar: 34, manitoba: 13, silver: 9, elm: 6, birch: 5 }, { manitoba: 22, elm: 26, norway: 10, poplar: 9, coffee: 12, locust: 8, spruce: 4, pine: 5 }, { sugar: 14, redoak: 12, norway: 12, spruce: 14, pine: 10, whitepine: 6, cedar: 6, beech: 6, linden: 6, cherry: 4 }].map(W);
export const FOREST = [W({ sugar: 20, norway: 14, redoak: 15, manitoba: 12, linden: 8, elm: 8, poplar: 8, birch: 6, whitepine: 5, beech: 4, silver: 5, pear: 5 }), W({ redoak: 48, whiteoak: 28, sugar: 7, redmaple: 5, whitepine: 6, birch: 3, cherry: 3 }), W({ poplar: 33, willow: 24, manitoba: 24, silver: 9, elm: 8 })];
export const pickMix = (mix, u) => { for (const [k, c] of mix) if (u <= c) return k; return mix[mix.length - 1][0]; };
export function pickModel(taxon, h, seed) {        // young / mature forms by height
  const m = TAXA[taxon].models; if (m.length === 1) return m[0];
  let best = m[0], bd = 1e9; for (let i = 0; i < m.length; i++) { const d = Math.abs(Math.log(h / MODELS[m[i]].H)) + ((seed * 997 * (i + 1)) % 1) * .35; if (d < bd) { bd = d; best = m[i]; } } return best;
}
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** day of year -> per-taxon [leaves 0..1, autumn 0..1.3, leaf drop 0..1, blossom 0..1] */
export function phenology(day, out) {
  TAXA.forEach((t, i) => { let leaf = 1, aut = 0, drop = 0, bl = 0;
    if (!t.ever) { leaf = ss(t.out - 9, t.out + 13, day); aut = ss(t.turn - 24, t.turn + 6, day) + .3 * ss(t.fall - 6, t.fall + 14, day); drop = day < 60 ? 1 - t.hold : ss(t.fall - 15, t.fall + 11, day) * (1 - t.hold); if (day < 60) { leaf = t.hold ? 1 : 0; aut = 1.3; } if (day >= 60 && day < t.out - 9) leaf = 0; }
    if (t.blossom) bl = ss(t.bloomDay - 10, t.bloomDay - 5, day) * (1 - ss(t.bloomDay + 6, t.bloomDay + 13, day));
    out[i * 4] = leaf; out[i * 4 + 1] = aut; out[i * 4 + 2] = drop; out[i * 4 + 3] = bl; }); return out;
}
