// One place for every performance knob. Modules read ctx.quality.<key> at create time and on the 'quality' event.
const P = {
  low:    { pixelRatio: 0.75, viewScale: 0.6, shadowMap: 1024, cascades: 2, shadowFar: 220, ao: false, taa: false, bloom: true,  clouds: 0, ssr: false, grass: 0,   trees: 0.5, people: 60,  cars: 60,  localLights: 32,  interior: false, reflections: 0, textures: 512 },
  medium: { pixelRatio: 1,    viewScale: 0.8, shadowMap: 2048, cascades: 3, shadowFar: 400, ao: true,  taa: false, bloom: true,  clouds: 1, ssr: false, grass: 0.4, trees: 0.8, people: 140, cars: 120, localLights: 96,  interior: true,  reflections: 1, textures: 1024 },
  high:   { pixelRatio: 1,    viewScale: 1,   shadowMap: 2048, cascades: 4, shadowFar: 700, ao: true,  taa: true,  bloom: true,  clouds: 1, ssr: false, grass: 0.8, trees: 1,   people: 260, cars: 200, localLights: 192, interior: true,  reflections: 1, textures: 1024 },
  ultra:  { pixelRatio: 1.5,  viewScale: 1.3, shadowMap: 4096, cascades: 4, shadowFar: 1000, ao: true, taa: true,  bloom: true,  clouds: 2, ssr: true,  grass: 1,   trees: 1,   people: 450, cars: 320, localLights: 256, interior: true,  reflections: 2, textures: 2048 },
};
export const QUALITY_NAMES = Object.keys(P);
export const makeQuality = (name) => ({ name: P[name] ? name : 'high', ...(P[name] || P.high) });
export function detectQuality(gl) {
  const mob = matchMedia('(pointer: coarse)').matches, ext = gl.getExtension('WEBGL_debug_renderer_info'), g = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  if (/swiftshader|llvmpipe|software/i.test(g)) return 'low'; if (mob) return /Apple GPU|Adreno \(TM\) [78]/.test(g) ? 'medium' : 'low';
  if (/Arc\W.*A\d{3}/i.test(g)) return 'medium'; if (/GeForce (MX|GT )|Radeon\W*(\(TM\))? (Graphics|Vega|R[57])|Mali|Adreno/i.test(g)) return 'low'; // entry-level and integrated
  if (/RTX|RX [679]\d{3}|Arc\W.*B\d{3}|Apple M\d (Pro|Max|Ultra)|Apple M[3-9]/i.test(g)) return 'high'; if (/Intel|UHD|Iris/i.test(g)) return 'low'; return 'medium';
}
