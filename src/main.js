import { Engine } from './core/engine.js';
const engine = new Engine(document.getElementById('view'), document.getElementById('ui'));
window.__sim = engine;
engine.start().catch(e => console.error('fatal', e));
