// Low-precision ephemeris: moon position / phase and the star-field rotation for Toronto. Frame: x east, y up, z south.
const R = Math.PI / 180, LAT = 43.6426 * R, LON = -79.3871, s = Math.sin, c = Math.cos;
/** days since J2000 (UT) for the simulator's date + local clock */
export function dayNumber(date, hours) {
  const dst = date.getMonth() > 1 && date.getMonth() < 10 ? 4 : 5;
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5 - 10957.5 + (hours + dst) / 24;
}
export const siderealAngle = (d) => ((280.46062 + 360.98564737 * d + LON) % 360) * R;
/** equatorial unit vector -> local horizontal */
export function toLocal(x, y, z, lst, out) { const xr = x * c(lst) + y * s(lst), yr = -x * s(lst) + y * c(lst); return out.set(yr, s(LAT) * z + c(LAT) * xr, -(c(LAT) * z - s(LAT) * xr)); }
/** Column-major 3x3 as used by a shader mat3: equatorial -> local */
export function starMatrix(lst, m3) { const C = c(lst), S = s(lst), sl = s(LAT), cl = c(LAT); return m3.set(-S, C, 0, cl * C, cl * S, sl, sl * C, sl * S, -cl); }
export function moonAt(d, out) {
  const L = (218.316 + 13.176396 * d) * R, M = (134.963 + 13.064993 * d) * R, F = (93.272 + 13.22935 * d) * R, D = (297.85 + 12.190749 * d) * R, Ms = (357.529 + 0.98560028 * d) * R;
  const lo = L + (6.289 * s(M) + 1.274 * s(2 * D - M) + 0.658 * s(2 * D) + 0.214 * s(2 * M) - 0.186 * s(Ms) - 0.114 * s(2 * F)) * R, la = (5.128 * s(F) + 0.281 * s(M + F) + 0.278 * s(M - F) + 0.173 * s(2 * D - F)) * R, e = 23.439 * R;
  toLocal(c(la) * c(lo), c(e) * c(la) * s(lo) - s(e) * s(la), s(e) * c(la) * s(lo) + c(e) * s(la), siderealAngle(d), out); return out;
}
