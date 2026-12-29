// Builds one looping, tileable patch of wind sea by inverse FFT: `frames` slices of N x N texels, u axis = downwind.
// R,G = slope x,z  B = crestness  A = height, all normalised so that the total slope variance is 1 (see waves.js for the physical scaling).
const G = 9.81;
function fftPlan(N) {
  const bits = Math.log2(N), rev = new Uint16Array(N), c = new Float32Array(N / 2), s = new Float32Array(N / 2);
  for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  for (let i = 0; i < N / 2; i++) { c[i] = Math.cos(2 * Math.PI * i / N); s[i] = Math.sin(2 * Math.PI * i / N); }
  const re = new Float32Array(N), im = new Float32Array(N);
  return (R, I, off, st) => {          // inverse transform, in place
    for (let i = 0; i < N; i++) { const j = off + rev[i] * st; re[i] = R[j]; im[i] = I[j]; }
    for (let len = 2; len <= N; len <<= 1) { const h = len >> 1, step = N / len; for (let i = 0; i < N; i += len) for (let k = 0, w = 0; k < h; k++, w += step) { const a = i + k, b = a + h, x = re[b] * c[w] - im[b] * s[w], y = re[b] * s[w] + im[b] * c[w]; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
    for (let i = 0; i < N; i++) { R[off + i * st] = re[i]; I[off + i * st] = im[i]; }
  };
}
self.onmessage = ({ data: { N, frames, L, period } }) => {
  let seed = 1912; const rnd = () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const M = N * N, h0r = new Float32Array(M), h0i = new Float32Array(M), om = new Float32Array(M), KX = new Float32Array(M), KZ = new Float32Array(M), w0 = 2 * Math.PI / period, ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const kx = i < N / 2 ? i : i - N, kz = j < N / 2 ? j : j - N, n = Math.hypot(kx, kz), q = j * N + i; KX[q] = kx; KZ[q] = kz; if (n < 3 || n > N * 0.42) continue;
    const c = kx / n, spread = 0.06 + (c > 0 ? c ** (n < 9 ? 4 : 2.2) : 0), band = ss(3, 6.5, n) * (1 - ss(26, 52, n));       // slope variance flat per octave: k^-4
    const a = Math.sqrt(band * spread) / (n * n); h0r[q] = gauss() * a; h0i[q] = gauss() * a; om[q] = Math.max(1, Math.round(Math.sqrt(G * 2 * Math.PI * n / L) / w0)) * w0;
  }
  const fft = fftPlan(N), Ar = new Float32Array(M), Ai = new Float32Array(M), Br = new Float32Array(M), Bi = new Float32Array(M), out = new Uint8Array(M * 4 * frames), H = N / 2, hs = new Int8Array(H * H * frames), TAU = 2 * Math.PI;
  let sc = 0, hsc = 0; const vu = [], vv = [];
  for (let f = 0; f < frames; f++) {
    const t = f / frames * period;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const q = j * N + i, p = ((N - j) % N) * N + ((N - i) % N), a = om[q] * t, b = om[p] * t, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      // travelling downwind (+k): e^{-i w t}
      const hr = h0r[q] * ca + h0i[q] * sa + h0r[p] * cb + h0i[p] * sb, hi = h0i[q] * ca - h0r[q] * sa - h0i[p] * cb + h0r[p] * sb, kx = KX[q] * TAU, kz = KZ[q] * TAU;
      // A = sx + i sz, with sx^ = i kx h, sz^ = i kz h ; B = h + i * (-laplacian)
      Ar[q] = -kx * hi - kz * hr; Ai[q] = kx * hr - kz * hi; const k2 = kx * kx + kz * kz; Br[q] = hr - k2 * hi; Bi[q] = hi + k2 * hr;
    }
    for (const [R, I] of [[Ar, Ai], [Br, Bi]]) { for (let j = 0; j < N; j++) fft(R, I, j * N, 1); for (let i = 0; i < N; i++) fft(R, I, i, N); }
    if (!f) { let s = 0, h = 0, l = 0; for (let q = 0; q < M; q++) { s += Ar[q] ** 2 + Ai[q] ** 2; h += Br[q] ** 2; l += Bi[q] ** 2; } sc = 1 / Math.sqrt(s / M); hsc = Math.sqrt(h / M) * sc; self.lap = 1 / Math.sqrt(l / M);
      // share of the slope variance that survives a 2^lod box filter, for slopes along u and along v
      let a = Ar.slice(), b = Ai.slice(), n = N; const va = [], vb = []; while (n >= 1) { let x = 0, y = 0; for (let q = 0; q < n * n; q++) { x += a[q] ** 2; y += b[q] ** 2; } va.push(x / (n * n)); vb.push(y / (n * n)); const m = n >> 1; if (!m) break; const c = new Float32Array(m * m), d = new Float32Array(m * m); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const o = 2 * j * n + 2 * i; c[j * m + i] = (a[o] + a[o + 1] + a[o + n] + a[o + n + 1]) / 4; d[j * m + i] = (b[o] + b[o + 1] + b[o + n] + b[o + n + 1]) / 4; } a = c; b = d; n = m; }
      for (let i = 0; i < 9; i++) vu.push(((va[i] ?? 0) + (vb[i] ?? 0)) / (va[0] + vb[0])); }
    const o = f * M * 4, sh = 0.32 / hsc; // Stokes-like sharpening: steeper crests, flatter troughs
    for (let q = 0; q < M; q++) {
      const h = Br[q] * sc, k = Math.max(0.35, 1 + sh * h), e = o + q * 4, z = h + sh * 0.5 * (h * h - hsc * hsc);
      out[e] = Math.min(255, Math.max(0, 127.5 + Ar[q] * sc * k * 127.5 / 3.2)); out[e + 1] = Math.min(255, Math.max(0, 127.5 + Ai[q] * sc * k * 127.5 / 3.2));
      out[e + 2] = Math.min(255, Math.max(0, 80 + (Bi[q] * self.lap * 0.55 + h / hsc * 0.6) * 58)); out[e + 3] = Math.min(255, Math.max(0, 127.5 + z / hsc * 127.5 / 4));
    }
    for (let j = 0; j < H; j++) for (let i = 0; i < H; i++) { const a = o + (2 * j * N + 2 * i) * 4 + 3; hs[f * H * H + j * H + i] = (out[a] + out[a + 4] + out[a + N * 4] + out[a + N * 4 + 4]) / 4 - 127.5; }
  }
  self.postMessage({ out, hs, vu, hrms: hsc }, [out.buffer, hs.buffer]); self.close();
};
