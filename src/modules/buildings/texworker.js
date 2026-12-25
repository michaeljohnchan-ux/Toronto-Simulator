// Packs the shared PBR sets into two texture arrays: colour+roughness (sRGB) and normal.xy+AO+metal.
onmessage = async ({ data: { base, layers, size } }) => {
  const N = layers.length, C = new Uint8Array(size * size * 4 * N), M = new Uint8Array(size * size * 4 * N), mean = new Float32Array(N * 3), cv = new OffscreenCanvas(size, size), g = cv.getContext('2d', { willReadFrequently: true }); const lin = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
  const get = async (n, f) => { try { const r = await fetch(`${base}${n}/${f}.jpg`); if (!r.ok || !(r.headers.get('content-type') || '').includes('image')) return null; const b = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY' }); g.globalCompositeOperation = 'copy'; g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, size, size); b.close(); return g.getImageData(0, 0, size, size).data; } catch { return null; } };
  for (let i = 0; i < N; i++) {
    const [c, n, a] = [await get(layers[i], 'color'), null, null], o = i * size * size * 4, m = [0, 0, 0]; if (c) for (let k = 0; k < c.length; k += 4) { C[o + k] = c[k]; C[o + k + 1] = c[k + 1]; C[o + k + 2] = c[k + 2]; m[0] += lin[c[k]]; m[1] += lin[c[k + 1]]; m[2] += lin[c[k + 2]]; } else C.fill(180, o, o + size * size * 4);
    const nn = await get(layers[i], 'normal'); for (let k = 0; k < size * size * 4; k += 4) { M[o + k] = nn ? nn[k] : 128; M[o + k + 1] = nn ? nn[k + 1] : 128; } const ar = await get(layers[i], 'arm'); for (let k = 0; k < size * size * 4; k += 4) { C[o + k + 3] = ar ? ar[k + 1] : 200; M[o + k + 2] = ar ? ar[k] : 255; M[o + k + 3] = ar ? ar[k + 2] : 0; }
    for (let j = 0; j < 3; j++) mean[i * 3 + j] = c ? Math.max(0.01, m[j] / (size * size)) : 0.45;
  }
  postMessage({ C, M, mean, size }, [C.buffer, M.buffer, mean.buffer]);
};
