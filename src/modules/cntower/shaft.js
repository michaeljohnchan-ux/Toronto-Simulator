/* The concrete shaft, ground to main pod: three curved legs of nearly even thickness with chamfered ends, and in each valley between them a housing with a glazed lift shaft. Sizes from the photos (two views solved together, they agree to a few cm):
   rails every 1.372 m, bolts every third rail, glass 4.76 m wide in a 6.4 m front that stands 2 m out of the corner, glazing up to y 314.4, dark opening above it to the pod.
   The recess of the glass, the rails standing in front of it and what is behind are worked out in the shader of one flat face per valley: exact depth, and it fades cleanly with distance. */
import * as THREE from 'three';
import { boxAt, BOX, patched, uDull } from './materials.js';
export const Y = 60;
const C60 = .5, S60 = Math.sin(Math.PI / 3), F = (n) => n.toFixed(4);
/** end of a leg at height y: rt = reach of the flat nose, nw = its half width, bd = how far back the chamfer goes, tw = half width of the leg behind it, rr, rw = root of the leg in the corner beside the lift housing */
export function legAt(M, y) { const s = M.shaft(y), b = boxAt(y), t = Math.min(1, Math.max(0, (y - 4.4) / 326)), k = Math.pow(1 - t, 1.5); return { rt: s.rt, nw: 2.9 - .2 * k, bd: .5 + 1.3 * k, tw: 3.35 + .8 * k, rr: b.c * C60 + b.s * S60, rw: b.c * S60 - b.s * C60 }; }
/** outline of the shaft at height y: per leg 10 points [x, z], first the leg (root, chamfer, nose, nose, chamfer, root), then the lift housing beside it (front corner, glass, glass, front corner) */
export function section(M, y) {
  const P = [], l = legAt(M, y), b = boxAt(y);
  for (const d of M.LEG) {
    const put = (a, r, w) => P.push([Math.cos(a) * r - Math.sin(a) * w, Math.sin(a) * r + Math.cos(a) * w]), v = d + Math.PI / 3;
    put(d, l.rr, -l.rw); put(d, l.rt - l.bd, -l.tw); put(d, l.rt, -l.nw); put(d, l.rt, l.nw); put(d, l.rt - l.bd, l.tw); put(d, l.rr, l.rw);
    put(v, b.f, -b.w); put(v, b.f, -b.g); put(v, b.f, b.g); put(v, b.f, b.w);
  } return P;
}
const YS = [2, 4, 5.5, 7.5, 10, 13, 17, 22, 28, 35, 43, 52, 62, 73, 85, 98, 112, 127, 143, 160, 178, 197, 217, 238, 260, 283, 308, 333.5];
/** side walls through the rings: hard edges upright, smooth from ring to ring; uv = metres along the wall (own offset for every wall, so no two show the same stains), height */
function walls(b, M) {
  const R = YS.map(y => section(M, y)), N = R[0].length;
  for (let i = 0; i < N; i++) { const j = (i + 1) % N, glass = i % 10 === 7, g = b._g(glass ? 'lift' : 'concrete'), nf = []; let prev;
    for (let r = 0; r + 1 < YS.length; r++) { const a = R[r][i], c = R[r][j], e = R[r + 1][i], ux = c[0] - a[0], uz = c[1] - a[1], vx = e[0] - a[0], vy = YS[r + 1] - YS[r], vz = e[1] - a[1], n = [-uz * vy, uz * vx - ux * vz, ux * vy], s = (n[0] * uz - n[2] * ux) > 0 ? 1 : -1, l = Math.hypot(...n) * s; nf.push(n.map(q => q / l)); }
    for (let r = 0; r < YS.length; r++) { const a = R[r][i], c = R[r][j], n0 = nf[Math.max(0, r - 1)], n1 = nf[Math.min(nf.length - 1, r)], n = [n0[0] + n1[0], n0[1] + n1[1], n0[2] + n1[2]], h = Math.hypot(c[0] - a[0], c[1] - a[1]) / 2, leg = i % 10 === 0 ? 1 : i % 10 === 4 ? -1 : 0, o = glass ? 0 : i * 37.3;   // the flanks of a leg are measured from the root, the rest from the middle
      const u0 = leg === 1 ? 0 : leg === -1 ? -2 * h : -h, u1 = u0 + 2 * h, q = [b._v(g, a[0], YS[r], a[1], ...n, o + u0, YS[r]), b._v(g, c[0], YS[r], c[1], ...n, o + u1, YS[r])]; if (prev) g.i.push(prev[1], prev[0], q[0], prev[1], q[0], q[1]); prev = q; } }
}
const P = F(BOX.RAIL), G = F(BOX.g), RAIL = .1, D1 = .72, DR = .27;     // front height of a rail, its distance behind the front, its depth to the glass
const LIFT = {
  frag: `float lG,lI; vec3 lC;
// share of a screen point (width e) covered by a bar from a to b in every pitch
float lBar(float y,float a,float b,float e){vec2 q=vec2(y+e*.5,y-e*.5),k=floor(q/${P}),i=k*(b-a)+clamp(q-k*${P}-a,0.,b-a);return mix(clamp((i.x-i.y)/e,0.,1.),(b-a)/${P},smoothstep(.35,.8,e/${P}));}
float lRod(float d,float w,float e){return clamp((w+e*.5-abs(d))/e,0.,1.)*min(1.,2.*w/e);}
float lHash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}`,
  // looks along the ray into the recess: its side wall, or a rail (front, underside or top), or the glass and the shaft behind it
  color: `{ vec3 V=vO-vCam,d=normalize(vec3(vON.x,0.,vON.z)),t=vec3(-d.z,0.,d.x); float vd=max(-dot(V,d),.02*length(V)),sl=dot(V,t)/vd,sy=V.y/vd,l=vCu.x,y=vO.y-${F(BOX.rail0)},el=fwidth(l)+1e-4;
 float ts=(${G}-l*sign(sl))/max(abs(sl),1e-3),side=clamp((${F(D1 + .05)}-ts)/max(fwidth(ts),1e-3)+.5,0.,1.);
 float y1=y+sy*${F(D1)},l1=l+sl*${F(D1)},e=max(fwidth(y1)*1.2,1e-3),un=min(abs(sy)*${F(DR)},${F(BOX.RAIL - RAIL)}),fr=lBar(y1,0.,${F(RAIL)},e),ud=sy>0.?lBar(y1,${P}-un,${P},e):lBar(y1,${F(RAIL)},${F(RAIL)}+un,e);
 float y2=y+sy*${F(D1 + DR)},l2=l+sl*${F(D1 + DR)},open=smoothstep(${F(BOX.GLASS_TOP)},${F(BOX.GLASS_TOP + .3)},vO.y),nr=1.-smoothstep(.15,.7,e);
 float m1=lRod(abs(l2+sl*.5)-.62,.03,el),m2=lRod(l2+sl*1.4-.1,.16,el+.1),pane=lHash(vec2(floor(y2/${P}),7.)),ed=smoothstep(.12,.0,${G}-abs(l2));
 vec3 gl=mix(vec3(.030,.038,.046),vec3(.052,.062,.070),.5+.5*sin(l2*2.3+1.)*.6)*(.85+.3*pane)+vec3(.075,.085,.09)*m1; gl*=1.-.45*m2; gl=mix(gl,vec3(.022,.022,.023),open); gl*=1.-.5*ed;
 float ys=y+sy*ts,clip=lBar(ys,.10,.22,e)+lBar(ys,.55,.66,e)+lBar(ys,1.0,1.1,e); vec3 sw=mix(vec3(.115,.112,.105),vec3(.02),clip*step(.30,ts)*step(ts,.50)*nr); sw*=mix(1.,.35,smoothstep(.55,.62,ts)); sw*=1.+.5*lRod(ts-.54,.02,.03);
 float wg=max(0.,1.-fr-ud); vec3 c=vec3(.30,.295,.28)*fr+vec3(.042,.041,.040)*ud+gl*wg; c=mix(c,sw,side); lG=wg*(1.-side)*(1.-open); lI=(1.-side); lC=vec3(fr,ud,wg);
 diffuseColor.rgb=c; }`,
  rough: 'roughnessFactor=.07;',
  // each pane sits a hair off the others, so the mirrored clouds break from pane to pane
  normal: `{ float e=fwidth(vO.y),k=1.-smoothstep(.1,.5,e); vec2 h=vec2(lHash(vec2(floor((vO.y-${F(BOX.rail0)})/${P}),3.)),lHash(vec2(floor((vO.y-${F(BOX.rail0)})/${P}),11.)))-.5; vec3 d=normalize(vec3(vON.x,0.,vON.z)); normal=normalize(normal+(viewMatrix*vec4(vec3(-d.z,0.,d.x)*h.x+vec3(0.,1.,0.)*h.y,0.)).xyz*.012*k); }`,
  phys: 'material.specularColor=vec3(.165,.18,.195);',
  /* what the glass mirrors apart from the sky: the legs on either side, and high up the dark underside of the pod with its pale ring */
  end: `{ vec3 V=normalize(vO-vCam),d=normalize(vec3(vON.x,0.,vON.z)),t=vec3(-d.z,0.,d.x),R=reflect(V,d); float hh=clamp((vO.y-4.4)/326.,0.,1.),ra=dot(R,d),rb=dot(R,t),b0=vCu.x*sign(rb),a0=7.6-mix(${F(BOX.c[0])},${F(BOX.c[1])},hh),dn=ra*.8660254-abs(rb)*.5;
 float m=(-(a0*.8660254)+(b0-mix(${F(BOX.s[0])},${F(BOX.s[1])},hh))*.5)/min(dn,-1e-4); vec2 hit=vec2(a0+ra*m,b0-4.+abs(rb)*m); float k=length(hit),yh=vO.y+R.y*m,hq=clamp((yh-4.4)/331.,0.,1.),L=2.6+20.6*pow(1.-hq,1.62); float leg=dn<0.?1.-smoothstep(L-.4,L+.4,k):0.;
 vec3 amb=(reflectedLight.indirectDiffuse+reflectedLight.directDiffuse)/max(diffuseColor.rgb,vec3(.004)); vec3 fr=material.specularColor+(1.-material.specularColor)*pow(clamp(1.-ra,0.,1.),5.);
 reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,amb*vec3(.23,.205,.172)*fr,leg);
 if(R.y>.05){ float rp=length(vO.xz+R.xz*(333.-vO.y)/R.y); reflectedLight.indirectSpecular*=mix(1.,rp<14.5?.05:.32,(1.-smoothstep(20.5,22.5,rp))*(1.-leg)); }
 // seen through a dusty double pane the mirrored sky has lost most of its blue
 reflectedLight.indirectSpecular=mix(vec3(dot(reflectedLight.indirectSpecular,vec3(.2126,.7152,.0722))),reflectedLight.indirectSpecular,.18);
 reflectedLight.indirectSpecular*=lG*(1.+.10*sin(vCu.x*7.+2.*sin(vCu.x*2.3))); reflectedLight.directSpecular*=lG; reflectedLight.directDiffuse*=mix(1.,.25,lC.z); }`,
  emis: `if(uNight>.004){ float y=vO.y,a=atan(vO.z,vO.x),z=smoothstep(6.,14.,y)*(1.-smoothstep(${F(BOX.GLASS_TOP - .2)},${F(BOX.GLASS_TOP + .2)},y)); vec3 L=cnLed(y,a)*uNight*z; float l=vCu.x,run=.62+.38*smoothstep(2.4,.2,abs(abs(l)-1.)); totalEmissiveRadiance+=L*(lC.z*.5*run+lC.x*.03+lC.y*.07)*lI+L*.06*(1.-lI); }`,
};
export function build(kit) {
  const { MeshBuilder, M, mats, ctx } = kit, b = new MeshBuilder(); walls(b, M);
  const lift = patched(kit, { color: 0xffffff, roughness: .1 }, { key: 'lift', ...LIFT }), always = b.build({ ...mats, lift });
  // near: the bolts of the frame, the camera arm and the little lamps and brackets on the ends of the legs
  const n = new MeshBuilder(), stud = new THREE.CylinderGeometry(.085, .13, .15, 7, 1), cap = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const d of M.LEG) { const v = d + Math.PI / 3, o = new THREE.Vector3(Math.cos(v), 0, Math.sin(v)); q.setFromUnitVectors(up, o);
    for (let y = BOX.bolt0 + BOX.BOLT; y < 331; y += BOX.BOLT) for (const s of [-1, 1]) { const f = boxAt(y).f + .06, w = 2.80 * s; n.add('stud', stud, cap.compose(new THREE.Vector3(o.x * f - o.z * w, y, o.z * f + o.x * w), q, new THREE.Vector3(1, 1, 1))); } }
  const nose = (leg, y, l, out = 0) => { const r = M.shaft(y).rt + out, a = M.LEG[leg]; return [Math.cos(a) * r - Math.sin(a) * l, y, Math.sin(a) * r + Math.cos(a) * l]; };
  for (let leg = 0; leg < 3; leg++) for (const [y, l] of [[30.1, 2.1], [29.9, -2.3], [32.5, 2.1], [52.6, 2.4], [52.3, -2.1], [66.4, -1.2], [77.6, -1.3], [154, .6], [174.6, -1.8], [279, 0]]) { const p = nose(leg, y, l, .06); n.box('dark', p[0], y - .12, p[2], .13, .24, .13, -M.LEG[leg]); }
  { const a = nose(0, 30.8, 0, -.1), e = nose(0, 31.0, 0, 3.4), a2 = nose(0, 30.2, -.55, .28); n.beam('stud', a, e, .13); n.beam('stud', nose(0, 31.0, 0, 3.35), nose(0, 31.0, 0, 3.4), .5, .5); n.beam('stud', e, nose(0, 31.05, 0, 3.75), .05);
    const dome = (p) => { n.cyl('stud', p[0], p[1] - .12, p[2], .17, .15, .26, 10); n.add('dark', new THREE.SphereGeometry(.15, 10, 5, 0, 6.2832, Math.PI / 2, Math.PI / 2), new THREE.Matrix4().makeTranslation(p[0], p[1] - .12, p[2])); }; dome(nose(0, 30.85, 0, 3.8)); dome(a2); n.beam('stud', nose(0, 30.35, -.55, -.05), a2, .06);
    let p = nose(0, 30.1, 2.0, .03); for (let i = 1; i <= 6; i++) { const t = i / 6, c = nose(0, 30.1 + .1 * t - 1.1 * Math.sin(t * 2.2) * (1 - t * .55), 2.0 - 2.5 * t, .03); n.beam('dark', p, c, .045, .045, 4); p = c; } }
  const near = n.build({ dark: mats.dark, stud: ctx.materials.register(new THREE.MeshStandardMaterial({ color: 0xb4afa3, roughness: .6 })) }, { cast: false });
  return { always, near, update() { const c = ctx.env.cloud ?? 0, d = Math.min(1, Math.max(0, (c - .75) * 5)); if (d !== uDull.value) uDull.value = d; } };
}
