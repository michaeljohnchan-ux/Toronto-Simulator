// Vehicle catalogue: dimensions in metres, fleet mix by road class and hour, Canadian colour mix.
import { VEHICLE_TYPES } from './vehicles.js';
const T = (o) => o;
export const TYPES = Object.assign(Object.create(null), VEHICLE_TYPES, {
  taxi: T({ ...VEHICLE_TYPES.sedan, base: 'sedan', livery: 1 }), taxi2: T({ ...VEHICLE_TYPES.sedan, base: 'sedan', livery: 2 }), police: T({ ...VEHICLE_TYPES.suvL, base: 'suvL', livery: 3, service: true }),
  boxtruck: T({ length: 7.6, width: 2.35, height: 3.3, wheelbase: 4.4, track: 1.9, wheelRadius: 0.42, service: true }), garbage: T({ length: 9.4, width: 2.5, height: 3.5, wheelbase: 5.0, track: 2.05, wheelRadius: 0.52, service: true }),
  ambulance: T({ length: 6.9, width: 2.3, height: 2.85, wheelbase: 4.0, track: 1.85, wheelRadius: 0.4, service: true }), fire: T({ length: 9.9, width: 2.5, height: 3.2, wheelbase: 5.4, track: 2.1, wheelRadius: 0.54, service: true }),
});
/** cumulative type shares: [type, city streets, highway] */
export const MIX = [['sedan', 24, 24], ['hatch', 10, 8], ['suv', 27, 26], ['suvL', 9, 10], ['pickup', 7, 11], ['minivan', 6, 6], ['van', 6, 6], ['taxi', 5, 0.8], ['taxi2', 2.2, 0.6], ['boxtruck', 2.6, 5.5], ['garbage', 0.5, 0.3], ['police', 0.7, 0.5], ['ambulance', 0.25, 0.2], ['fire', 0.12, 0.05]];
const SC = MIX.reduce((a, m) => a + m[1], 0), SH = MIX.reduce((a, m) => a + m[2], 0);
export function pickType(r, cls) { const k = cls <= 1 ? 2 : 1; r *= k === 2 ? SH : SC; for (const m of MIX) if ((r -= m[k]) <= 0) return cls >= 5 && (m[0] === 'fire' || m[0] === 'boxtruck') && r < -0.6 ? 'suv' : m[0]; return 'sedan'; }
/** parked cars: no service vehicles */
export function pickParked(r, tall) { return tall > 1.95 ? (r < 0.6 ? 'pickup' : r < 0.85 ? 'van' : 'suvL') : tall > 1.62 ? (r < 0.62 ? 'suv' : r < 0.8 ? 'suvL' : r < 0.93 ? 'minivan' : 'pickup') : tall > 0 ? (r < 0.62 ? 'sedan' : r < 0.86 ? 'hatch' : 'suv') : r < 0.34 ? 'sedan' : r < 0.5 ? 'hatch' : r < 0.8 ? 'suv' : r < 0.88 ? 'suvL' : r < 0.95 ? 'minivan' : 'pickup'; }
// sRGB paint, weight
const COL = [[0xe9ebea, 25], [0x0b0c0e, 21], [0x4a4e53, 13], [0x6f757b, 9], [0xa9aeb2, 11], [0x1c2a44, 5], [0x24457c, 5], [0x7c1016, 5], [0xa3161b, 2.5], [0x2d3a30, 1.6], [0x5a4a3c, 1.4], [0xb8ad98, 1.4], [0x2f6f8f, 1], [0xc4571b, 0.6], [0xd8b42a, 0.35], [0x39424a, 4]], CT = COL.reduce((a, c) => a + c[1], 0);
export function pickColor(type, r) { switch (type) { case 'taxi': return 0xe0560f; case 'taxi2': return r() < 0.5 ? 0xd9d9d6 : 0x1b1c1f; case 'police': return 0xeef0f0; case 'ambulance': return 0xf0f0ec; case 'fire': return 0xb00f12; case 'garbage': return r() < 0.6 ? 0xe8eae6 : 0x2f6a3a; case 'boxtruck': return r() < 0.75 ? 0xeceeec : 0x2b4c86; case 'van': if (r() < 0.62) return 0xeceeed; } let q = r() * CT; for (const c of COL) if ((q -= c[1]) <= 0) return c[0]; return 0xe9ebea; }
