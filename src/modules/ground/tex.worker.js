/* Packs the PBR sets into two array textures: A = sqrt(albedo / (2*mean)) rgb + roughness, N = normal xy, AO, height-ish luminance. Also builds the procedural wear map (cracks, tar seals, blotches, spots). */
const lin = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }
async function img(url, n) { const r = await fetch(url); if (!r.ok) throw new Error('missing ' + url); const b = await createImageBitmap(await r.blob(), { resizeWidth: n, resizeHeight: n, resizeQuality: 'high' }), c = new OffscreenCanvas(n, n), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); b.close(); return g.getImageData(0, 0, n, n).data; }
onmessage = async (e) => {
  const { base, names, n } = e.data, L = n * n * 4, A = new Uint8Array(L * names.length), N = new Uint8Array(L * names.length), avg = [];
  for (let k = 0; k < names.length; k++) {
    try {
      const [c, m, a] = await Promise.all(['color', 'normal', 'arm'].map(f => img(`${base}${names[k]}/${f}.jpg`, n))); const s = [0, 0, 0]; for (let i = 0; i < L; i += 4) { s[0] += lin[c[i]]; s[1] += lin[c[i + 1]]; s[2] += lin[c[i + 2]]; } for (let j = 0; j < 3; j++) s[j] = Math.max(s[j] / (n * n), .004); avg.push(s);
      for (let i = 0, o = L * k; i < L; i += 4, o += 4) { for (let j = 0; j < 3; j++) A[o + j] = Math.min(255, Math.sqrt(lin[c[i + j]] / (2 * s[j])) * 255); A[o + 3] = a[i + 1]; N[o] = m[i]; N[o + 1] = m[i + 1]; N[o + 2] = a[i]; N[o + 3] = Math.min(255, Math.sqrt((lin[c[i]] + lin[c[i + 1]]) / (2 * (s[0] + s[1]))) * 255); }
    } catch (x) { A.fill(180, L * k, L * (k + 1)); N.fill(128, L * k, L * (k + 1)); avg.push([.2, .2, .2]); }
  }
  const W = wear(512); postMessage({ A, N, W, avg }, [A.buffer, N.buffer, W.buffer]);
};
/** 512 px tile = 16 m. R cracks, G tar seal strips, B soft blotches, A fine speckle/spots */
function wear(n) {
  let s = 12345; const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9E3779B9 | 0) >>> 0) / 4294967296, grid = (m) => { const g = new Float32Array(m * m); for (let i = 0; i < g.length; i++) g[i] = rnd(); return (u, v) => { u *= m; v *= m; const i = Math.floor(u), j = Math.floor(v); let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const q = (x, y) => g[((y % m + m) % m) * m + ((x % m + m) % m)]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; }; };
  const g4 = grid(4), g8 = grid(8), g16 = grid(16), g32 = grid(32), g64 = grid(64), g128 = grid(128), m = 7, P = []; for (let i = 0; i < m * m; i++) P.push([rnd(), rnd()]);
  const out = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, wx = (g16(u, v) - .5) * .05 + (g64(u, v) - .5) * .018, wy = (g16(v, u) - .5) * .05 + (g64(v, u) - .5) * .018, p = (u + wx + 1) % 1 * m, q = (v + wy + 1) % 1 * m, ci = Math.floor(p), cj = Math.floor(q); let d1 = 9, d2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const c = P[((cj + j + m) % m) * m + (ci + i + m) % m], d = Math.hypot(ci + i + c[0] - p, cj + j + c[1] - q); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    const e = (d2 - d1) * 16 / m, k = g8(u + .3, v), cr = Math.max(0, 1 - e / .035) * Math.min(1, Math.max(0, (k - .42) * 6)), tr = Math.max(0, 1 - e / .075) * Math.min(1, Math.max(0, (.4 - k) * 8));
    const bl = g4(u, v) * .4 + g8(v, u) * .3 + g16(u, v) * .2 + g32(u, v) * .1, sp = g128(u, v) * .6 + g64(v, u) * .4, o = (y * n + x) * 4; out[o] = cr * 255; out[o + 1] = Math.min(1, tr * 1.6) * 255; out[o + 2] = bl * 255; out[o + 3] = sp * 255;
  }
  return out;
}
