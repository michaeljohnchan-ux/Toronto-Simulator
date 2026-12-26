import { MODELS } from './species.js';
import { generate } from './treegen.js';
onmessage = (e) => { for (const i of e.data) { const g = generate(MODELS[i]), t = []; for (const l of [g.near, g.mid]) for (const k in l) if (l[k]?.buffer) t.push(l[k].buffer); postMessage({ i, g }, t); } };
