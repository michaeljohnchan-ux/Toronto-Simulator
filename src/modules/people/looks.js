// Who wears what: looks for a season, colour palettes.
import * as THREE from 'three';
const C = (...h) => h.map(x => { const c = new THREE.Color(x); return [c.r, c.g, c.b]; });
const TOPS = C(0xe8e6e0, 0xd8d4c8, 0x23272e, 0x1a1a1c, 0x33425e, 0x5a6b86, 0x7b2d2d, 0x3e5a45, 0x8a8f94, 0xb9a98a, 0xc27b4a, 0x6f8fae, 0xa7b7c4, 0x94504e, 0x55504a, 0xd9b44a, 0x7a6a94, 0xcfd8dc), SUIT = C(0x1d2230, 0x22252b, 0x3a3e46, 0x2c3347, 0x4a4a4c, 0x15161a, 0x5b5148);
const PANTS = C(0x23252a, 0x2f3440, 0x6b604d, 0x8d8069, 0x3c4238, 0x17181a, 0x55565a), SHOE = C(0xd8d8d4, 0xeeeeea, 0x2a2a2c, 0x6a6e74, 0x3b4a66, 0x8b3a3a, 0x151516), DRESS = C(0x23262e, 0x7c2f3a, 0x2f4b66, 0x4f6b52, 0xc9b79c, 0xb4574a, 0xd5cfc2, 0x55446b, 0x9fb4c0), JOG = C(0x2f6fa8, 0x1c1d20, 0xc24f3a, 0x6c7378, 0xb7d04a, 0xe0e0dc, 0x9a4a7a);
const COAT = C(0x121316, 0x1b2130, 0x2d3328, 0x4b1d20, 0x3b3f45, 0x20232a, 0x5d5647, 0x16181c, 0x2b3f5c, 0x7d7f80), KNIT = C(0x8c2b2b, 0x23262c, 0x8b8d90, 0xc9c3b5, 0x2c3f5e, 0x9a7b3c, 0x3f5a48, 0x6b4a66, 0x151618), JEAN = [[.5, .5, .5], [.36, .37, .4], [.62, .62, .63], [.25, .25, .28], [.8, .8, .78]];
const HAIR = { w: C(0x3a2618, 0x553823, 0x1f150e, 0x8a6236, 0x6b4526, 0xa9834f), b: C(0x0c0a09, 0x120d0b), a: C(0x0b0a0b, 0x14100e, 0x24170f), s: C(0x0d0a09, 0x17100c), l: C(0x17100c, 0x2a1a11, 0x3a2618) }, GREY = C(0xb8b6b0, 0x8d8b87, 0xd6d4ce);
const pick = (a, r) => a[Math.floor(r() * a.length) % a.length];
/** -> [{id, tags:Set, items, shells, hold, pack}] */
export function wardrobe(B, season, r) {
  const L = [], cold = season === 'winter', mild = season !== 'summer';
  B.m.ids.forEach((p, id) => {
    const T = p.tags, m = !!p.sex, kid = T.includes('kid'), old = T.includes('old'), tag = ['w', 'b', 'a', 's', 'l'].find(x => T.includes(x)) || 'w', turban = T.includes('turban'), hijab = T.includes('hijab');
    const hairs = m ? (tag === 'b' ? ['h_afro', 'h_crop'] : ['h_crop', 'h_short', 'h_slick']) : tag === 'b' ? ['h_locs', 'h_afro', 'h_braid'] : old ? ['h_bob', 'h_fringe'] : ['h_long', 'h_pony', 'h_bun', 'h_bob', 'h_blunt', 'h_bangs', 'h_braid', 'h_fringe'];
    const hair = kid ? (m ? 'h_short' : 'h_pony') : hairs[id % hairs.length], hair2 = kid ? hair : hairs[(id * 3 + 1) % hairs.length], sn = () => (r() < .5 ? 's_sneak' : 's_run');
    const add = (tags, items, o = {}) => { const head = o.head || (hijab ? 'hijab' : turban ? 'turban' : null); const shells = [...(o.shells || [])]; if (head) shells.push(head); L.push({ id, tag, old, tags: new Set([...tags, kid ? 'kid' : 'adult']), items: [...items, 'lash', ...(head ? [] : [o.hair || hair])], shells, hold: o.hold, pack: o.pack }); };
    const tops = m ? ['t_shirt', 't_long', 't_tee', 't_wtee', 't_button'] : ['f_tee', 'f_blouse', 't_wtee', 'f_tee'], tp = (k) => mild && m ? ['t_long', 't_jacket', 't_button'][k % 3] : mild ? ['f_blazer', 'f_blouse'][k % 2] : tops[k % tops.length], jeans = m ? 'b_jeans' : 'f_jeans';
    if (cold) {
      const coat = () => (r() < .5 ? 'puffer' : 'parka'), hat = (k) => (hijab || turban ? undefined : k ? 'toque' : undefined);
      add(['casual'], [jeans, 's_boot'], { shells: [coat(), 'scarf'], head: hat(id % 2) }); add(['casual'], [m ? 'b_suit' : 'f_legg', 's_boot'], { shells: [coat()], head: hat(1 - id % 2), hold: kid ? null : id % 3 === 0 ? 'cup' : id % 3 === 1 ? 'phone' : null, hair: hair2, pack: id % 4 === 0 });
      if (!kid) add(['biz'], [m ? 'b_suit' : 'f_legg', m ? 's_black' : 's_boot'], { shells: ['parka', 'scarf'], hold: id % 3 ? null : 'cup' });
      return;
    }
    if (kid) { add(['casual'], [m ? 't_shirt' : 'f_tee', mild ? jeans : m ? 'b_shorts' : 'f_shorts', 's_run'], { pack: id % 2 === 0 }); return; }
    const covered = hijab || turban; add(['casual'], [covered && !m ? 'f_blouse' : tp(id), !mild && !old && !covered && id % 3 === 0 ? (m ? 'b_shorts' : 'f_shorts') : jeans, sn()], { pack: id % 4 === 1 && !old });
    add(['casual'], [covered && !m ? 'f_blazer' : tp(id + 1), id % 2 ? (m ? 'b_suit' : 'f_legg') : jeans, m ? pick(['s_brown', 's_sneak'], r) : 's_flat'], { hair: hair2, hold: old ? null : id % 2 ? 'phone' : 'cup' });
    if (!m && !covered && !mild && id % 2 === 0) add(['casual'], [pick(['d_midi', 'd_bodice', 'd_tier'], r), 's_flat'], { hair: hair2 });
    if (!old) add(['biz'], m ? [id % 2 ? 't_suit' : 't_button', 'b_suit', id % 2 ? 's_black' : 's_brown'] : [id % 3 ? 'f_blazer' : 'f_blouse', covered || id % 2 ? 'b_suit' : 'f_skirt', 's_flat'], { hold: id % 4 === 0 ? 'cup' : id % 4 === 1 ? 'phone' : null });
    if (!old && !covered && id % 3 !== 2) add(['jog'], m ? ['t_tee', 'b_shorts', 's_run'] : ['f_crop', 'f_legg', 's_run'], { hair: m ? hair : 'h_pony' });
    if (id % 5 === 0) add(['rain'], [tp(id + 2), jeans, sn()], { hold: 'umbrella' });
  });
  if (cold) B.m.ids.forEach((p, id) => { if (id % 6 === 0 && !p.tags.includes('kid')) L.push({ id, tag: p.tags[1], old: p.old > .8, tags: new Set(['rain', 'adult']), items: [p.sex ? 'b_jeans' : 'f_jeans', 's_boot', 'lash', p.sex ? 'h_crop' : 'h_bob'], shells: ['parka'], hold: 'umbrella' }); });
  // the player: always the same person, dressed for the season
  { const id = Math.max(0, B.m.ids.findIndex(p => p.id === 'm_me1')); L.push({ id, tag: 's', old: false, tags: new Set(['me', 'adult']), items: [cold ? 't_long' : mild ? 't_jacket' : 't_tee', 'b_jeans', cold ? 's_boot' : 's_sneak', 'lash', ...(cold ? [] : ['h_short'])], shells: cold ? ['puffer', 'toque'] : [], pack: true, tint: [[.50, .055, .035], cold ? [.02, .022, .03] : [.72, .71, .68], [.03, .045, .07], [.34, .36, .40], [.02, .013, .009]] }); }
  return L;
}
/** tints: [slot1 top/coat, slot2 shoes/knit, slot3 trousers/umbrella, slot4 denim, slot5 hair] */
export function colours(L, r) { if (L.tint) return L.tint;
  const coat = L.shells.some(s => s === 'puffer' || s === 'parka'), knit = L.shells.some(s => s !== 'puffer' && s !== 'parka'), biz = L.tags.has('biz'), dress = L.items.some(i => i[0] === 'd'), suit = pick(SUIT, r), formal = L.items.includes('t_suit') || L.items.includes('f_blazer');
  const top = coat ? pick(COAT, r) : L.tags.has('jog') ? pick(JOG, r) : dress ? pick(DRESS, r) : formal ? suit : L.items.includes('t_button') || L.items.includes('f_blouse') ? pick(C(0xf0f0ee, 0xdfe6ee, 0xb8cbe0, 0xe9dfd8, 0x2a2e38), r) : pick(TOPS, r);
  const j = pick(JEAN, r), hair = L.old ? pick(GREY, r) : pick(HAIR[L.tag] || HAIR.w, r), v = .85 + r() * .3; return [top.map(x => x * v), knit ? pick(KNIT, r) : pick(SHOE, r), L.hold === 'umbrella' ? pick(C(0x17181b, 0x17181b, 0x22304c, 0x6a2028, 0x2f4a40), r) : biz && formal ? suit : pick(PANTS, r), j, hair];
}
