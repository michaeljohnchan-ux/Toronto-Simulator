import { llToLocal, inRange, tileOf } from './util.js';
const files = import.meta.glob('../landmarks/*.js');
/** All landmark definitions (filled before modules start). Shape documented in modules/landmarks/index.js. */
export const LANDMARKS = [];
export async function loadLandmarks(ctx) {
  const lm = ctx.params.get('lm')?.split(',');       // ?lm=cn-tower,city-hall loads only those files (fast testing)
  const list = Object.entries(files).filter(([p]) => !p.split('/').at(-1).startsWith('_') && (!lm || lm.includes(p.split('/').at(-1).replace('.js', ''))));
  const defs = await Promise.all(list.map(([p, f]) => f().then(m => m.default).catch(e => { console.error('landmark file', p, e); return null; })));
  for (const l of defs.flat()) {
    if (!l) continue; if (l.x == null) [l.x, l.z] = llToLocal(l.lon, l.lat); if (!inRange(...tileOf(l.x, l.z))) continue; LANDMARKS.push(l);
    if (l.footprint) ctx.exclusions.add({ poly: l.footprint, kinds: ['building', 'tree', 'sign'], id: l.id });
    for (const k in l.hide || {}) for (const poly of l.hide[k]) ctx.exclusions.add({ poly, kinds: [k], id: l.id });
  }
}
