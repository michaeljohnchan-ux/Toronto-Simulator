/** What the visitor switches on and off in Settings. Both start off and are remembered. ?traffic=1 and ?npcs=1 set them for one visit (tools). Event 'options' with {traffic, npcs} after each change. */
const KEY = 'tosim.options', DEFAULTS = { traffic: false, npcs: false };
export class Options {
  constructor(params, events) {
    Object.assign(this, DEFAULTS); Object.defineProperty(this, 'events', { value: events });
    try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const k in DEFAULTS) if (typeof s[k] === 'boolean') this[k] = s[k]; } catch { }
    for (const k in DEFAULTS) if (params.has(k)) this[k] = params.get(k) !== '0';
  }
  set(k, v) { if (!(k in DEFAULTS) || this[k] === !!v) return; this[k] = !!v; try { localStorage.setItem(KEY, JSON.stringify(this)); } catch { } this.events.emit('options', { ...this }); }
}
