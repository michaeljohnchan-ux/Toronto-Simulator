// Checks that every lane in the core keeps vehicles on its mapped path: node tools/test-lanes.mjs
import fs from 'fs'; import zlib from 'zlib';
const { Network } = await import('../src/modules/traffic/network.js');
const T = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, i32: Int32Array, f32: Float32Array };
const D = new URL('../public/', import.meta.url).pathname; const read=p=>{let b;try{b=fs.readFileSync(D+p)}catch{return null} if(b[0]===0x1f)b=zlib.gunzipSync(b); const ab=b.buffer.slice(b.byteOffset,b.byteOffset+b.length),n=new DataView(ab).getUint32(0,true),h=JSON.parse(new TextDecoder().decode(new Uint8Array(ab,4,n))),o={meta:h.meta}; for(const k in h.arrays){const[t,f,c]=h.arrays[k];o[k]=new T[t](ab,4+n+f,c)} return o};
const net=new Network({loadJSON:async p=>JSON.parse(fs.readFileSync(D+p)),loadPack:async p=>read(p),terrain:{load:async()=>{}}}); await net.init?.();
for(let x=-3;x<3;x++)for(let z=-4;z<2;z++) await net.load(x,z);
let lanes=0,bad=0,worst=0,conns=0; const o=[0,0,0,0,0];
const dist=(l,x,z)=>{let m=1e9;const p=l.p;for(let i=0;i+5<p.length;i+=3){const ax=p[i],az=p[i+1],dx=p[i+3]-ax,dz=p[i+4]-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));m=Math.min(m,Math.hypot(ax+dx*t-x,az+dz*t-z))}return m};
for(const t of net.tiles.values())for(const e of t.edges)for(let d=0;d<2;d++)for(let i=0;i<(d?e.lb:e.lf);i++){const l=net.lane(e,d,i);lanes++;let w=0;for(let k=0;k<=10;k++){l.h=0;l.at(l.L*k/10,o);w=Math.max(w,dist(l,o[0],o[1]))}if(w>.5)bad++;worst=Math.max(worst,w);for(const q of net.next(l)){conns++;}}
console.log({lanes,conns,bad,worst:worst.toFixed(2)});
process.exit(bad || !lanes ? 1 : 0);
