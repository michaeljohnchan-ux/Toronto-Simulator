/** Material registry. EVERY lit material that enters the scene must go through ctx.materials.register(mat, opts) once,
 *  AFTER you set your own onBeforeCompile. The lighting module adds cascaded shadows, clustered local lights, aerial
 *  perspective, wetness and snow through patches here, so nobody else has to know how those work.
 *  opts: {wet:true, snow:true, lights:true, shadows:true, fog:true}  (false opts a material out of a feature) */
export class Materials {
  constructor(ctx) { this.ctx = ctx; this.patches = []; this.all = new Set(); }
  /** lighting/post modules only: patch = {name, setup?(mat,opts), compile(shader,renderer,mat,opts)} */
  addPatch(patch) { this.patches.push(patch); for (const m of this.all) { patch.setup?.(m, m.userData.regOpts); m.needsUpdate = true; m.userData.regVersion = this.patches.length; } }
  register(mat, opts = {}) {
    if (Array.isArray(mat)) { mat.forEach(m => this.register(m, opts)); return mat; }
    if (!mat || this.all.has(mat)) return mat;
    const o = { wet: true, snow: true, lights: true, shadows: true, fog: true, ...opts }, own = mat.onBeforeCompile, ownKey = mat.customProgramCacheKey?.bind(mat);
    const src = own ? own.toString() : ''; let key = 0; for (let i = 0; i < src.length; i++) key = (Math.imul(key, 31) + src.charCodeAt(i)) | 0;
    mat.userData.regOpts = o; this.all.add(mat); mat.userData.plain ??= !Object.hasOwn(mat, 'onBeforeCompile');       // no shader of its own (landmarks/merge.js)
    mat.onBeforeCompile = (s, r) => { own?.call(mat, s, r); for (const p of this.patches) p.compile?.(s, r, mat, o); };
    const custom = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? ownKey : null;
    mat.customProgramCacheKey = () => `${custom ? custom() : key}|${this.patches.length}|${+o.wet}${+o.snow}${+o.lights}${+o.shadows}${+o.fog}`;
    for (const p of this.patches) p.setup?.(mat, o);
    mat.addEventListener('dispose', () => this.all.delete(mat));
    return mat;
  }
  /** Register every material under an Object3D. */
  registerAll(obj, opts) { obj.traverse(o => o.material && this.register(o.material, opts)); return obj; }
}
