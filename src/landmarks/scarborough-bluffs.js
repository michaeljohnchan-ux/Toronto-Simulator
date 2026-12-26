/* Scarborough Bluffs: bare till and sand cliffs from the 1 m lidar as a 2 m surface patch (the terrain grid is 8 m), layered and fluted in the shader,
   with eroded pinnacles on the sharpest crests above Bluffer's Park. Data: pipeline/build_landmarks_hoods_bluffs.py */
import { THREE, mulberry, terrainFor } from './_hoods_lib.js';
import HOLES from './_hoods_bluffs.js';
const X = 12640, Z = -8460;
export default {
  id: 'scarborough-bluffs', name: 'Scarborough Bluffs', x: X, z: Z, y: 0, near: 6000, far: 9000, hide: { ground: HOLES, tree: HOLES },
  info: { text: 'Cliffs of layered sand, silt and till up to 90 m above Lake Ontario, laid down during the last glaciation and still eroding.' },
  async build(lib, ctx) {
    const D = await ctx.loadPack('data/landmarks-hoods/bluffs.bin'), { x0, z0, s, n } = D.meta, P = []; for (let i = 0; i < n; i += 9) P.push([x0 + D.c[i] * s, z0 + D.r[i] * s]); await terrainFor(ctx, P);
    const pos = [], bare = [], idx = Array.from(D.q), q = []; for (let i = 0; i < n; i++) { const x = x0 + D.c[i] * s, z = z0 + D.r[i] * s, w = D.w[i] / 255, t = ctx.heightAt(x, z); pos.push(x - X, t + (D.h[i] / 50 - t) * w + (1 - w) * .12, z - Z); bare.push(D.b[i] / 255); }
    for (let i = 0; i < idx.length; i += 4) q.push(idx[i], idx[i + 1], idx[i + 2], idx[i], idx[i + 2], idx[i + 3]);
    const R = mulberry(21); for (let k = 0; k < D.pin.length; k += 4) { const cx = D.pin[k] + 12600 - X, cz = D.pin[k + 1] - 8500 - Z, top = D.pin[k + 2] / 10; for (let m = 0; m < 3; m++) { const a = R() * 6.28, d = m * (3 + R() * 4), px = cx + Math.cos(a) * d, pz = cz + Math.sin(a) * d, g = ctx.heightAt(px + X, pz + Z), h = (m ? .5 : .9) * (5 + R() * 7), b0 = Math.min(g, top) - 7, H = h + Math.max(0, top - b0) - (m ? 4 : 1), r0 = 2.6 + H * .2, base = pos.length / 3, N = 13, L = 9, ph = R() * 6; if (H < 3) continue;
      for (let j = 0; j <= L; j++) { const v = j / L, rr = r0 * Math.pow(1 - v, .75) * (1 + .13 * Math.sin(v * 21 + ph)) + .12; for (let i = 0; i < N; i++) { const t = i / N * 6.283, f = 1 + .22 * Math.sin(t * 4 + ph + v * 2) + .1 * Math.sin(t * 7 - ph); pos.push(px + Math.cos(t) * rr * f + Math.sin(v * 3 + ph) * .5, b0 + v * H, pz + Math.sin(t) * rr * f); bare.push(1); } } for (let j = 0; j < L; j++) for (let i = 0; i < N; i++) { const a0 = base + j * N + i, a1 = base + j * N + (i + 1) % N; q.push(a0, a0 + N, a1 + N, a0, a1 + N, a1); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aBare', new THREE.Float32BufferAttribute(bare, 1)); g.setIndex(q); g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ roughness: .95 }); m.name = 'bluffs';
    m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBare; varying float vBare; varying vec3 vBp,vBn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBare=aBare; vBp=position; vBn=normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying float vBare; varying vec3 vBp,vBn; float bh(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float bn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(bh(i),bh(i+vec3(1,0,0)),f.x),mix(bh(i+vec3(0,1,0)),bh(i+vec3(1,1,0)),f.x),f.y),mix(mix(bh(i+vec3(0,0,1)),bh(i+vec3(1,0,1)),f.x),mix(bh(i+vec3(0,1,1)),bh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float bhgt(vec3 p){ float fl=abs(bn(vec3(p.x*.42,p.y*.035,p.z*.42))-.5)*2.; float f2=abs(bn(vec3(p.x*1.5,p.y*.09,p.z*1.5)+9.)-.5)*2.; float y=p.y+bn(p*.05)*3.; float led=smoothstep(.35,.65,fract(y*.21))*.14+bn(vec3(p.x*.12,y*1.6,p.z*.12))*.18; return fl*2.1+f2*.5+led+bn(p*2.6)*.14; }`)
        .replace('#include <color_fragment>', `{ vec3 p=vBp; float y=p.y+bn(p*.04)*5.; float b1=bn(vec3(2.,y*.55,p.x*.01)),b2=bn(vec3(7.,y*2.6,p.z*.015)); vec3 sand=vec3(.40,.31,.195),pale=vec3(.44,.375,.27),till=vec3(.275,.24,.19),rust=vec3(.34,.225,.125);
 vec3 c=mix(till,sand,smoothstep(.3,.6,b1)); c=mix(c,pale,smoothstep(50.,68.,y)*.6); c=mix(c,rust,smoothstep(.72,.86,b2)*.5); c*=.82+.3*b2; float cr=abs(bn(vec3(p.x*.42,p.y*.035,p.z*.42))-.5)*2.; c*=mix(.66,1.05,smoothstep(0.,.35,cr));
 float flat_=smoothstep(.72,.9,normalize(vBn).y); float gr=clamp(max(1.-vBare*1.5,flat_*.8)+bn(p*.35)*.55-.32,0.,1.); vec3 gc=mix(vec3(.135,.12,.07),vec3(.16,.165,.075),bn(p*.8)); c=mix(c*.78,gc,smoothstep(.3,.6,gr)); diffuseColor.rgb=c; }`)
        .replace('#include <normal_fragment_maps>', `{ float d=length(vViewPosition),k=1.-smoothstep(500.,2200.,d),e=max(.06,d*.0012); vec3 p=vBp; float h0=bhgt(p); vec3 gd=vec3(bhgt(p+vec3(e,0,0))-h0,bhgt(p+vec3(0,e,0))-h0,bhgt(p+vec3(0,0,e))-h0)/e; vec3 nn=normalize(vBn); gd-=nn*dot(gd,nn); normal=normalize((viewMatrix*vec4(normalize(nn-clamp(gd,-2.,2.)*.3*k*smoothstep(.1,.6,vBare)),0.)).xyz); }`); };
    m.customProgramCacheKey = () => 'bluffs'; ctx.materials.register(m); const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; const G = new THREE.Group(); G.add(mesh); return G;
  },
};
