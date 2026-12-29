// Fits every look and bakes the clips off the main thread.  in: {pack} | {season, seed}; out: {bake, back} | {season, looks, geos}
import { open, buildLook, bakeClips, makePack, backOf } from './body.js';
import { wardrobe } from './looks.js';
import { rng } from '../../core/util.js';
let B;
self.onmessage = ({ data: m }) => {
  if (m.pack) { B = open(m.pack); const { data, W, H, clip, own } = bakeClips(B, m.combos); self.postMessage({ bake: { data, W, H, clip, own }, back: B.m.ids.map((_, i) => backOf(B, i)) }, [data.buffer]); return; }
  const looks = wardrobe(B, m.season, rng(m.seed)), tr = [], geos = looks.map(l => {
    return buildLook(B, { ...l, props: l.pack ? makePack(B, l.id) : [] }).map(g => { if (!g) return null; const a = {}; for (const [k, v] of Object.entries(g.attributes)) { a[k] = [v.array, v.itemSize, v.normalized]; tr.push(v.array.buffer); } tr.push(g.index.array.buffer); return { a, index: g.index.array, lods: g.userData.lods }; });
  });
  self.postMessage({ season: m.season, looks, geos }, tr);
};
