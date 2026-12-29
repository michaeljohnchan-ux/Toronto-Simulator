// Storefront worker: sign faces with mip chains, static sheets, near geometry.
import { FONT_FILES, fascia, blade, street, sheet } from './draw.js';
import { build } from './geo.js';
let fonts = null, K = null, C = null;
const mk = (w, h) => new OffscreenCanvas(w, h);
function load(base) { return Promise.all(FONT_FILES.map(async f => { try { const ff = new FontFace(f, `url(${base}${f}.woff2)`); await ff.load(); self.fonts.add(ff); } catch (e) { console.warn('font', f, String(e)); } })); }
/** RGBA (a = emission) + box-filtered mips, concatenated */
function pack(col, mask, w, h, levels, alpha) {
  let px = new Uint8Array(w * h * 4); for (let i = 0; i < px.length; i += 4) { px[i] = col[i]; px[i + 1] = col[i + 1]; px[i + 2] = col[i + 2]; px[i + 3] = alpha ? col[i + 3] : mask[i]; }
  let n = 0; for (let l = 0; l < levels; l++) n += Math.max(1, w >> l) * Math.max(1, h >> l) * 4; const out = new Uint8Array(n); let o = 0; for (let l = 0; ; l++) { out.set(px, o); o += px.length; if (l === levels - 1) break; const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), q = new Uint8Array(W * H * 4), sx = w > 1 ? 1 : 0, sy = h > 1 ? w : 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = (y * (h > 1 ? 2 : 1) * w + x * (w > 1 ? 2 : 1)) * 4, b = a + sx * 4, c = a + sy * 4, d = c + sx * 4, t = (y * W + x) * 4; if (alpha) { const wa = px[a + 3] + .01, wb = px[b + 3] + .01, wc = px[c + 3] + .01, wd = px[d + 3] + .01, s = wa + wb + wc + wd; for (let k = 0; k < 3; k++) q[t + k] = (px[a + k] * wa + px[b + k] * wb + px[c + k] * wc + px[d + k] * wd) / s; q[t + 3] = s / 4; } else for (let k = 0; k < 4; k++) q[t + k] = (px[a + k] + px[b + k] + px[c + k] + px[d + k] + 2) >> 2; } px = q; w = W; h = H; }
  return out;
}
self.onmessage = async ({ data: m }) => {
  if (m.t === 'init') { fonts = load(m.fonts); return; }
  if (m.t === 'geo') { const g = build(m.slots, m.summer); self.postMessage({ t: 'geo', key: m.key, g }, Object.values(g).map(a => a.buffer)); return; }
  await fonts;
  if (m.t === 'sign') { const { w, h, j } = m, fn = j.kind === 'street' ? street : j.kind === 'blade' ? blade : fascia; if (!C || C.width < w || C.height < h) { C = mk(1024, 256); K = [C.getContext('2d', { willReadFrequently: true })]; } const c = K[0], r = []; for (let mode = 0; mode < 2; mode++) { c.setTransform(1, 0, 0, 1, 0, 0); c.shadowBlur = 0; c.globalAlpha = 1; c.save(); c.beginPath(); c.rect(0, 0, w, h); c.clip(); c.setTransform(w / (j.a * 100), 0, 0, h / 100, 0, 0); try { fn(c, j.a, j, mode); } catch (e) { console.error('sign', j.name, e); } c.restore(); r.push(c.getImageData(0, 0, w, h).data); } const px = pack(r[0], r[1], w, h, 5); self.postMessage({ t: 'sign', id: m.id, px }, [px.buffer]); }
  if (m.t === 'sheet') { const c0 = mk(1024, 1024), a = c0.getContext('2d', { willReadFrequently: true }); sheet(a, m.layer, 0); let cv = c0, S = m.size; if (S < 1024) { cv = mk(S, S); cv.getContext('2d').drawImage(c0, 0, 0, S, S); } const d = cv.getContext('2d').getImageData(0, 0, S, S).data, px = pack(d, null, S, S, 5, true); self.postMessage({ t: 'sheet', layer: m.layer, px }, [px.buffer]); }
};
