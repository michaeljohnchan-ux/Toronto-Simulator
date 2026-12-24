import { createRaster } from './mapraster.js';
let paint = null;
onmessage = async ({ data }) => {
  if (data.base) { paint = createRaster(data.base, (w, h) => new OffscreenCanvas(w, h)); return; }
  try { const c = await paint(data.lv, data.X, data.Y, data.theme), bmp = c.transferToImageBitmap(); postMessage({ id: data.id, bmp }, [bmp]); } catch (e) { postMessage({ id: data.id, error: String(e) }); }
};
