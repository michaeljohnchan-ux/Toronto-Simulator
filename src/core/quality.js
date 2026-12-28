// One place for every performance knob. Modules read ctx.quality.<key> at create time and on the 'quality' event.
// pixelRatio: most picture points drawn per CSS pixel and direction (the screen's own density is the other limit), start: where a visit begins, budget: most picture points in all. See ladder().
import { AREA } from './area.js';
const P = {
  low:    { pixelRatio: 1.5,  start: 1, budget: 2.1e6, viewScale: 0.6, shadowMap: 1024, cascades: 2, shadowFar: 220, ao: false, taa: false, bloom: true,  clouds: 0, ssr: false, grass: 0,   trees: 0.5, people: 60,  cars: 60,  localLights: 32,  interior: false, reflections: 0, textures: 512 },
  medium: { pixelRatio: 2,    start: 2, budget: 2.6e6, viewScale: 0.8, shadowMap: 2048, cascades: 3, shadowFar: 400, ao: true,  taa: true , bloom: true,  clouds: 1, ssr: false, grass: 0.4, trees: 0.8, people: 140, cars: 120, localLights: 96,  interior: true,  reflections: 1, textures: 1024 },
  high:   { pixelRatio: 2,    start: 2, budget: 4.2e6, viewScale: 1,   shadowMap: 2048, cascades: 4, shadowFar: 700, ao: true,  taa: true,  bloom: true,  clouds: 1, ssr: false, grass: 0.8, trees: 1,   people: 260, cars: 200, localLights: 192, interior: true,  reflections: 1, textures: 1024 },
  ultra:  { pixelRatio: 2,    start: 2, budget: 8.4e6, viewScale: 1.3, shadowMap: 4096, cascades: 4, shadowFar: 1000, ao: true, taa: true,  bloom: true,  clouds: 2, ssr: true,  grass: 1,   trees: 1,   people: 450, cars: 320, localLights: 256, interior: true,  reflections: 2, textures: 2048 },
};
// The simple area is flat faces with hard edges: 4 samples per point (msaa) draw those exactly and stand still, where blending over time (taa) softens them and trails behind the character. The detailed area has leaves and fine textures, there taa stays.
if (AREA.simple) for (const k in P) Object.assign(P[k], { taa: false, msaa: 4 });
export const QUALITY_NAMES = Object.keys(P);
export const makeQuality = (name) => ({ name: P[name] ? name : 'high', ...(P[name] || P.high) });

/** The sizes the picture may be drawn at, largest first, in points per CSS pixel; start: index a visit begins with. Never below 3/4 of the CSS pixels, except on windows of more than 6 million of them (4K without scaling). */
export function ladder(q, cssPixels, dpr) {
  const floor = Math.min(dpr, cssPixels > 6e6 ? 0.55 : 0.75), fit = Math.sqrt(q.budget / cssPixels), top = Math.max(floor, Math.min(dpr, q.pixelRatio, fit)), L = [top];
  const down = (a, b) => { const n = Math.max(1, Math.round(Math.log(a / b) / 0.16)); for (let i = 1; i <= n; i++) L.push(a * (b / a) ** (i / n)); };
  if (top > 1.04 && floor < 1) { down(top, 1); L[L.length - 1] = 1; } if (L.at(-1) > floor * 1.04) down(L.at(-1), floor);
  let start = L.findIndex(s => s <= q.start + 1e-6); if (start < 0) start = L.length - 1; return { L, start };
}

/* What is remembered between visits: a level picked by hand for good; one the governor chose only for three days, so that a computer that was busy once is not stuck there.
   Until December 2026 both went into 'tosim.quality' ('.auto' marked the second kind, which often was a mistake: a 30 fps limit looked like a slow graphics card). Only picks by hand are carried over. */
const KEY = 'tosim.graphics', OLD = 'tosim.quality', KEEP = 3 * 864e5;
export function savedQuality() {
  try {
    const old = localStorage.getItem(OLD); if (old !== null) { if (!localStorage.getItem(KEY) && P[old] && localStorage.getItem(OLD + '.auto') !== '1') saveQuality(old, 'user'); localStorage.removeItem(OLD); localStorage.removeItem(OLD + '.auto'); }
    const s = JSON.parse(localStorage.getItem(KEY)); if (s && P[s.name] && (s.by === 'user' || Math.abs(Date.now() - s.t) < KEEP)) return s;
  } catch { } return null;
}
export function saveQuality(name, by) { try { localStorage.setItem(KEY, JSON.stringify({ name, by, t: Date.now() })); } catch { } }

const rawName = (gl) => { const ext = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''); };
/** "ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x46A6) Direct3D11 vs_5_0 ps_5_0, D3D11)" -> "Intel Iris Xe Graphics" */
export const cardName = (gl) => (typeof gl === 'string' ? gl : rawName(gl)).replace(/^ANGLE \([^,]*, (.*?)(, [^,]*)?\)$/, '$1').replace(/ANGLE Metal Renderer: |^Mesa |, or similar$| OpenGL Engine| Direct3D.*$|\((R|TM|C)\)/gi, '').replace(/\s*\((0x|KBL|CFL|TGL|ADL|RPL|LLVM)[^)]*\)/gi, '').replace(/\s+/g, ' ').trim().slice(0, 60);
export function detectQuality(gl) {
  const mob = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches, g = rawName(gl);
  if (/swiftshader|llvmpipe|software|basic render/i.test(g)) return 'low'; if (mob) return /Apple GPU|Adreno \(TM\) [78]/.test(g) ? 'medium' : 'low';
  if (/Arc\W.*A\d{3}|Radeon\W*(\(TM\))? [678][0-9]0M|Arc\W*(\(TM\))? (1\d\d[TV]|Graphics)/i.test(g)) return 'medium'; if (/GeForce (MX|GT )|Radeon\W*(\(TM\))? (Graphics|Vega|R[57])|Mali|Adreno/i.test(g)) return 'low'; // newest integrated; entry-level and older integrated
  if (/RTX|RX [679]\d{3}|Arc\W.*B\d{3}|Apple M\d+ (Pro|Max|Ultra)|Apple M([3-9]|\d\d)/i.test(g)) return 'high'; if (/Intel|UHD|Iris/i.test(g)) return 'low'; return 'medium';
}
