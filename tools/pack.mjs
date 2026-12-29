// Pack a `vite build` output for static hosts that limit file counts: node tools/pack.mjs <distDir> [packMB=2]
// Small data files under data/, audio/ and models/ are merged into data/packs/<folder>-N.bin in map order. A fetch() shim, added to index.html and to every worker, serves them from the packs, so no module has to know.
import fs from 'node:fs'; import path from 'node:path';
const D = path.resolve(process.argv[2] || 'dist'), MAX = (+process.argv[3] || 2) * 1048576, SMALL = 420000;
if (!fs.existsSync(path.join(D, 'index.html'))) throw new Error('not a build: ' + D);
if (fs.existsSync(path.join(D, 'data/packs.json'))) throw new Error('already packed');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const DIRS = ['data', 'audio', 'models'].filter(d => fs.existsSync(path.join(D, d)));
const all = DIRS.flatMap(d => walk(path.join(D, d))).map(f => ({ f, k: path.relative(D, f).split(path.sep).join('/'), n: fs.statSync(f).size }));
const spread = (v) => { v += 512; let r = 0; for (let i = 0; i < 11; i++) r |= (v >> i & 1) << (2 * i); return r; };
for (const a of all) { const m = /(-?\d+)_(-?\d+)\.\w+$/.exec(a.k); a.dir = path.posix.dirname(a.k); a.top = a.k.split('/').slice(0, a.k.startsWith('data/') ? 2 : 1).join('/'); a.o = m ? spread(+m[1]) * 2 + spread(+m[2]) : -1; }
// Images and sounds stay files of their own (hosts check media by content, and <img> bypasses the shim): only data is packed
const pack = all.filter(a => a.n < SMALL && /\.(bin|json)$/.test(a.k)), loose = all.filter(a => !pack.includes(a));
pack.sort((a, b) => a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : a.o - b.o || (a.k < b.k ? -1 : 1));
fs.mkdirSync(path.join(D, 'data/packs')); const groups = []; let cur = null;
for (const a of pack) { if (!cur || cur.dir !== a.top || cur.n + a.n > MAX) { const i = groups.filter(g => g.dir === a.top).length; groups.push(cur = { n: 0, l: [], dir: a.top, name: a.top.replace(/^data\//, '').replaceAll('/', '-') + '-' + i }); } cur.l.push(a); cur.n += a.n; }
const index = { names: groups.map(g => g.name), packs: groups.map((g) => { fs.writeFileSync(path.join(D, `data/packs/${g.name}.bin`), Buffer.concat(g.l.map(a => fs.readFileSync(a.f)))); const o = {}; for (const a of g.l) (o[path.posix.dirname(a.k)] ??= []).push(path.posix.basename(a.k), a.n); return o; }), loose: loose.map(a => a.k) };
fs.writeFileSync(path.join(D, 'data/packs.json'), JSON.stringify(index)); for (const a of pack) fs.unlinkSync(a.f);
const prune = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) prune(path.join(d, e.name)); if (!fs.readdirSync(d).length) fs.rmdirSync(d); }; for (const d of DIRS) prune(path.join(D, d));
const shim = `(()=>{const F=self.fetch.bind(self),C=new Map(),T={json:'application/json',webp:'image/webp',png:'image/png',jpg:'image/jpeg',mp3:'audio/mpeg',wav:'audio/wav'},CAP=(self.document?96:40)*1048576;let I,N,sz=0;
const idx=r=>I||(I=F(r+'data/packs.json').then(q=>{if(!q.ok)throw new Error('packs.json '+q.status);return q.json()}).then(j=>{N=j.names;const m=new Map();j.packs.forEach((p,i)=>{let o=0;for(const d in p){const l=p[d];for(let k=0;k<l.length;k+=2){m.set(d+'/'+l[k],[i,o,l[k+1]]);o+=l[k+1]}}});for(const f of j.loose)m.set(f,null);return m}).catch(e=>{I=null;throw e}));
const get=(r,i)=>{let e=C.get(i);if(e){C.delete(i);C.set(i,e);return e}e=F(r+'data/packs/'+N[i]+'.bin').then(q=>{if(!q.ok)throw new Error('pack '+i+' '+q.status);return q.arrayBuffer()});C.set(i,e);e.then(b=>{e.n=b.byteLength;sz+=e.n;for(const[k,v]of C){if(sz<=CAP)break;if(k!==i&&v.n){C.delete(k);sz-=v.n}}},()=>C.delete(i));return e};
self.fetch=async(u,o)=>{const s=typeof u==='string'?u:u.url||String(u),a=s.startsWith('blob:')||s.startsWith('data:')?-1:s.search(/\\/(data|audio|models)\\//);if(a<0)return F(u,o);const r=s.slice(0,a+1),k=decodeURIComponent(s.slice(a+1).split(/[?#]/)[0]),e=(await idx(r)).get(k);if(e===undefined)return new Response(null,{status:404});if(!e)return F(u,o);const b=await get(r,e[0]);if(o?.signal?.aborted)throw new DOMException('Aborted','AbortError');return new Response(b.slice(e[1],e[1]+e[2]),{headers:{'content-type':T[k.split('.').pop()]||'application/octet-stream'}})}})();`;
// In a sandboxed frame without an origin, `new Worker(file)` is refused: start the same script from a blob: URL instead (bundled workers have no imports).
const wk = `(()=>{const W=self.Worker;self.Worker=class extends W{constructor(u,o){try{super(u,o)}catch(e){if(e.name!=='SecurityError')throw e;const x=new XMLHttpRequest();x.open('GET',u,false);x.send();super(URL.createObjectURL(new Blob([x.responseText],{type:'text/javascript'})),{name:o?.name})}}}})();`;
const H = path.join(D, 'index.html'); fs.writeFileSync(H, fs.readFileSync(H, 'utf8').replace(/<script\b/, m => `<script>${shim}${wk}</script>\n${m}`));
const js = fs.readdirSync(path.join(D, 'assets')).filter(f => f.endsWith('.js')), W = new Set(); for (const f of js) for (const m of fs.readFileSync(path.join(D, 'assets', f), 'utf8').matchAll(/new Worker\(\s*new URL\(\s*[^)]*?([\w.-]+\.js)/g)) W.add(m[1]);
for (const f of W) { const p = path.join(D, 'assets', f); if (!fs.existsSync(p)) throw new Error('worker not found: ' + f); fs.writeFileSync(p, shim + '\n' + fs.readFileSync(p, 'utf8')); }
const out = walk(D); console.log(`${pack.length} files in ${groups.length} packs, ${loose.length} loose data files, ${W.size} workers patched, ${out.length} files in total, ${Math.round(out.reduce((s, f) => s + fs.statSync(f).size, 0) / 1048576)} MB`);
