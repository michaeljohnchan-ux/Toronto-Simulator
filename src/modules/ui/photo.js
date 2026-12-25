// Photo mode (placeholder until the full version below lands in this file).
import { h } from './dom.js';
export class Photo { constructor(U) { this.U = U; this.el = U.panel('photo', 'Photo', 'ts-side', h('p', { text: 'Loading' })); } open() { } close() { } update() { } escape() { return false; } }
