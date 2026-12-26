import { NC } from './consts.js';
/** cells sorted so each 2x2 block (256 m) is contiguous */
export const cellOrder = (() => { const o = []; for (let bz = 0; bz < NC / 2; bz++) for (let bx = 0; bx < NC / 2; bx++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) o.push((bz * 2 + j) * NC + bx * 2 + i); return o; })();
