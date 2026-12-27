// Fits every look and bakes the clips off the main thread.  in: {pack} | {season, seed}; out: {bake} | {season, looks, geos}
import { open, buildLook, bakeClips, makeProps } from './body.js';
import { wardrobe } from './looks.js';
import { rng } from '../../core/util.js';
let B, bake;
self.onmessage = ({ data: m }) => {
  if (m.pack) { B = open(m.pack); bake = bakeClips(B, m.combos); const { data, W, H, clip, own } = bake; self.postMessage({ bake: { data, W, H, clip, own } }, [data.buffer]); return; }
  const looks = wardrobe(B, m.season, rng(m.seed)), tr = [], geos = looks.map(l => {
    const props = []; if (l.hold) props.push(...makeProps(B, bake, l.id, `idle+${l.hold}`, l.hold)); if (l.pack) props.push(...makeProps(B, bake, l.id, 'idle', 'pack', 3));
    return buildLook(B, { ...l, props }).map(g => { if (!g) return null; const a = {}; for (const [k, v] of Object.entries(g.attributes)) { a[k] = [v.array, v.itemSize, v.normalized]; tr.push(v.array.buffer); } tr.push(g.index.array.buffer); return { a, index: g.index.array, lods: g.userData.lods }; });
  });
  self.postMessage({ season: m.season, looks, geos }, tr);
};
