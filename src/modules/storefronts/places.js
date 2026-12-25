// ctx.services.places: search(q, limit), near(x, z, r, limit), all, streets.
const fold = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’.]/g, '');
const SUF = { street: 'st', avenue: 'ave', road: 'rd', boulevard: 'blvd', drive: 'dr', square: 'sq', west: 'w', east: 'e' }, short = (s) => fold(s).split(/\s+/).map(w => SUF[w] || w).join(' ');
export async function createPlaces(ctx) {
  const p = await ctx.loadPack('data/storefronts/index.bin'); if (!p) return null;
  const M = p.meta, names = M.names.split('\n'), st = M.streets.split('\n'), roads = M.roads.split('\n'), n = names.length; let low = null, rlow = null;
  const cat = (i) => M.cats[p.cat[i]].replace(/_/g, ' '), X = (i) => p.x[i] + M.x0, Z = (i) => p.z[i] + M.z0;
  const at = (i) => ({ name: names[i], cat: cat(i), x: X(i), z: Z(i), address: p.st[i] === 65535 ? '' : `${p.num[i]} ${st[p.st[i]]}` }), road = (i) => ({ name: roads[i], cat: 'street', x: p.rx[i] + M.x0, z: p.rz[i] + M.z0, address: '' });
  const api = {
    count: n, streets: roads,
    /** best matches first; nearer ones win ties. Understands "name", "category", "name street" and street names. */
    search(q, limit = 12) {
      q = short(q.trim()); if (!q) return []; if (!low) { low = names.map(short); rlow = roads.map(short); } const cam = ctx.camera.position, words = q.split(' '), R = [], cl = M.cats.map(c => fold(c.replace(/_/g, ' ')));
      const score = (s) => s === q ? 100 : s.startsWith(q) ? 80 - Math.min(20, s.length - q.length) * .5 : s.includes(' ' + q) ? 60 : s.includes(q) && q.length > 2 ? 40 : 0;
      for (let i = 0; i < n; i++) { let k = score(low[i]); if (!k && words.length > 1) { const sn = p.st[i] === 65535 ? '' : p.num[i] + ' ' + short(st[p.st[i]]); if (words.every(w => low[i].includes(w) || sn.includes(w))) k = 45; } if (!k && q.length > 3 && cl[p.cat[i]].startsWith(q)) k = 30; if (k) R.push([k - Math.min(25, Math.hypot(X(i) - cam.x, Z(i) - cam.z) / 600), i, 0]); }
      for (let i = 0; i < roads.length; i++) { const k = score(rlow[i]); if (k) R.push([k + 12 - Math.min(20, Math.hypot(p.rx[i] + M.x0 - cam.x, p.rz[i] + M.z0 - cam.z) / 1200), i, 1]); }
      return R.sort((a, b) => b[0] - a[0]).slice(0, limit).map(r => r[2] ? road(r[1]) : at(r[1]));
    },
    near(x, z, r = 60, limit = 50) { const R = [], ax = x - M.x0, az = z - M.z0; for (let i = 0; i < n; i++) { const dx = p.x[i] - ax; if (dx > r || dx < -r) continue; const dz = p.z[i] - az, d = dx * dx + dz * dz; if (d <= r * r) R.push([d, i]); } return R.sort((a, b) => a[0] - b[0]).slice(0, limit).map(k => ({ ...at(k[1]), dist: Math.sqrt(k[0]) })); },
    get all() { const v = Array.from({ length: n }, (_, i) => at(i)); Object.defineProperty(api, 'all', { value: v }); return v; },
  };
  return api;
}
