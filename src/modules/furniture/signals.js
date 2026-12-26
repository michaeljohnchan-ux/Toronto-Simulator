/** Traffic-signal timing shared by furniture and traffic. sig = entry of public/data/furniture/signals.json. t = env.uniforms.uTime.value (s).
 *  phaseAt -> {phase:0|1, state:'g'|'y'|'r', left} for the running phase; armState(sig,arm,t) -> 'g'|'y'|'r'; pedState(sig,arm,t) -> {s:'walk'|'flash'|'stop', left} for the crosswalk over that arm. */
export const AMBER = 4, ALLRED = 2;
export function phaseAt(sig, t) {
  const c = sig.cycle, u = (((t + sig.offset) % c) + c) % c, a = sig.split * c, p = u < a ? 0 : 1, e = p ? c : a, left = e - u;      // time to the end of this phase incl. clearance
  return left > AMBER + ALLRED ? { phase: p, state: 'g', left: left - AMBER - ALLRED } : left > ALLRED ? { phase: p, state: 'y', left: left - ALLRED } : { phase: p, state: 'r', left };
}
export function armState(sig, arm, t, ph = phaseAt(sig, t)) { return sig.arms[arm]?.p === ph.phase ? ph.state : 'r'; }
/** pedestrians cross an arm while the other street moves; countdown = last part of that green. */
export function pedState(sig, arm, t, ph = phaseAt(sig, t)) {
  const a = sig.arms[arm]; if (!a || a.p === ph.phase || ph.state !== 'g') return { s: 'stop', left: 0 };
  const fdw = Math.min(20, Math.max(8, Math.round(a.w * 2 / 1.1))); return ph.left > fdw ? { s: 'walk', left: ph.left } : { s: 'flash', left: ph.left };
}
