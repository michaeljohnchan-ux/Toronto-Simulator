/* The concrete shaft, ground to main pod: three curved legs of nearly even thickness with chamfered ends, and in each valley between them a housing with a glazed lift shaft. Sizes from the photos (two views solved together, they agree to a few cm):
   rails every 1.256 m, bolts every third rail, glass 4.4 m wide in a 5.9 m front that stands out of the corner, glazing up to y 311, louvres above it to the pod. The shaft goes on up inside the pod to y 345.
   The recess of the glass, the rails standing in front of it and what is behind are worked out in the shader of one flat face per valley: exact depth, and it fades cleanly with distance. */
import * as THREE from 'three';
import { boxAt, BOX, HEAD, patched, uDull } from './materials.js';
export const Y = 60, NEAR = 130;      // the bolts beside the glazing are 15 cm: from further off they are less than a point on the screen
const C60 = .5, S60 = Math.sin(Math.PI / 3), F = (n) => n.toFixed(4);
/** end of a leg at height y: rt = reach of the flat nose, nw = its half width, bd = how far back the chamfer goes, tw = half width of the leg behind it, rr, rw = root of the leg in the corner beside the lift housing */
export function legAt(M, y) { const s = M.shaft(y), b = boxAt(y), t = Math.min(1, Math.max(0, (y - 4.4) / 326)), k = Math.pow(1 - t, 1.5); return { rt: s.rt, nw: 2.95 + .4 * k, bd: .45 + 1.35 * (1 - Math.pow(t, 2.2)), tw: 3.5 + .42 * k, rr: b.c * C60 + b.s * S60, rw: b.c * S60 - b.s * C60 }; }
/** outline of the shaft at height y: per leg 10 points [x, z], first the leg (root, chamfer, nose, nose, chamfer, root), then the lift housing beside it (front corner, glass, glass, front corner). pour: number of the pour, whose form stood a few cm off the one below */
export function section(M, y, pour) {
  const P = [], l0 = legAt(M, y), b = boxAt(y), jog = (n) => pour === undefined ? 0 : ((Math.sin(pour * 12.99 + n * 78.23) * 43758.5) % 1) * .085;
  M.LEG.forEach((d, n) => { const l = { ...l0, nw: l0.nw + jog(n), tw: l0.tw + jog(n + 5) * .6, bd: l0.bd + jog(n + 9) * 1.4 };
    const put = (a, r, w) => P.push([Math.cos(a) * r - Math.sin(a) * w, Math.sin(a) * r + Math.cos(a) * w]), v = d + Math.PI / 3;
    put(d, l.rr, -l.rw); put(d, l.rt - l.bd, -l.tw); put(d, l.rt, -l.nw); put(d, l.rt, l.nw); put(d, l.rt - l.bd, l.tw); put(d, l.rr, l.rw);
    put(v, b.f, -b.w); put(v, b.f, -b.g); put(v, b.f, b.g); put(v, b.f, b.w);
  }); return P;
}
const YS = [[2], [4], [6.1]], POUR = 6.1; for (let i = 1; i < 17; i++) YS.push([i * POUR + .03, i], [(i + 1) * POUR, i]); for (const y of [119, 135, 152, 170, 189, 209, 230, 252, 275, 300, 322, 333, 345]) YS.push([y]);
/** side walls through the rings: hard edges upright, smooth from ring to ring; uv = metres along the wall (own offset for every wall, so no two show the same stains), height */
function walls(b, M) {
  const R = YS.map(y => section(M, ...y)), N = R[0].length;
  for (let i = 0; i < N; i++) { const j = (i + 1) % N, glass = i % 10 === 7, g = b._g(glass ? 'lift' : 'concrete'), nf = []; let prev;
    for (let r = 0; r + 1 < YS.length; r++) { const a = R[r][i], c = R[r][j], e = R[r + 1][i], ux = c[0] - a[0], uz = c[1] - a[1], vx = e[0] - a[0], vy = YS[r + 1][0] - YS[r][0], vz = e[1] - a[1], n = [-uz * vy, uz * vx - ux * vz, ux * vy], s = (n[0] * uz - n[2] * ux) > 0 ? 1 : -1, l = Math.hypot(...n) * s; nf.push(vy < .1 && r ? nf[r - 1] : n.map(q => q / l)); }
    for (let r = 0; r < YS.length; r++) { const a = R[r][i], c = R[r][j], n0 = nf[Math.max(0, r - 1)], n1 = nf[Math.min(nf.length - 1, r)], n = [n0[0] + n1[0], n0[1] + n1[1], n0[2] + n1[2]], h = Math.hypot(c[0] - a[0], c[1] - a[1]) / 2, leg = i % 10 === 0 ? 1 : i % 10 === 4 ? -1 : 0, o = glass ? 0 : i * 37.3;   // the flanks of a leg are measured from the root, the rest from the middle
      const u0 = leg === 1 ? 0 : leg === -1 ? -2 * h : -h, u1 = u0 + 2 * h, y = YS[r][0], q = [b._v(g, a[0], y, a[1], ...n, o + u0, y), b._v(g, c[0], y, c[1], ...n, o + u1, y)]; if (prev) g.i.push(prev[1], prev[0], q[0], prev[1], q[0], q[1]); prev = q; } }
}
const P = F(BOX.RAIL), G = F(BOX.g), RAIL = .1, D1 = .72, DR = .27;     // front height of a rail, its distance behind the front, its depth to the glass
const LIFT = {
  frag: `float lG,lI; vec3 lC;
// share of a screen point (width e) covered by a bar from a to b in every pitch
float lBar(float y,float a,float b,float e){vec2 q=vec2(y+e*.5,y-e*.5),k=floor(q/${P}),i=k*(b-a)+clamp(q-k*${P}-a,0.,b-a);return mix(clamp((i.x-i.y)/e,0.,1.),(b-a)/${P},smoothstep(.30,.72,e/${P}));}
float lRod(float d,float w,float e){return clamp((w+e*.5-abs(d))/e,0.,1.)*min(1.,2.*w/e);}
float lHash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}`,
  // looks along the ray into the recess: its side wall, or a rail (front, underside or top), or the glass and the shaft behind it
  color: `{ vec3 V=vO-vCam,d=normalize(vec3(vON.x,0.,vON.z)),t=vec3(-d.z,0.,d.x); float vd=max(-dot(V,d),.02*length(V)),sl=dot(V,t)/vd,sy=V.y/vd,l=vCu.x,y=vO.y-${F(BOX.rail0)},el=fwidth(l)+1e-4;
 float ts=(${G}-l*sign(sl))/max(abs(sl),1e-3),side=clamp((${F(D1 + .05)}-ts)/max(fwidth(ts),1e-3)+.5,0.,1.);
 float y1=y+sy*${F(D1)},l1=l+sl*${F(D1)},e=max(length(vec2(dFdx(y1),dFdy(y1)))*1.45,1e-3),un=min(abs(sy)*${F(DR)},${F(BOX.RAIL - RAIL)}),fr=lBar(y1,0.,${F(RAIL)},e),ud=sy>0.?lBar(y1,${P}-un,${P},e):lBar(y1,${F(RAIL)},${F(RAIL)}+un,e);
 float y2=y+sy*${F(D1 + DR)},l2=l+sl*${F(D1 + DR)},open=smoothstep(${F(BOX.GLASS_TOP)},${F(BOX.GLASS_TOP + .3)},vO.y),nr=1.-smoothstep(.15,.7,e);
 float m1=lRod(abs(l2+sl*.5)-.62,.03,el),m2=lRod(l2+sl*1.4-.1,.16,el+.1),pane=lHash(vec2(floor(y2/${P}),7.)),ed=smoothstep(.12,.0,${G}-abs(l2));
 vec3 gl=mix(vec3(.030,.038,.046),vec3(.052,.062,.070),.5+.5*sin(l2*2.3+1.)*.6)*(.85+.3*pane)+vec3(.075,.085,.09)*m1; gl*=1.-.45*m2; gl*=vec3(.72,.86,.96); vec3 lou=vec3(.140,.160,.196)*mix(mix(.45,1.25,step(.5,fract(y2/.314))),.85,smoothstep(.08,.22,e)); gl=mix(gl,lou*(1.+uDull*.7*smoothstep(200.,450.,length(V))),open); gl*=1.-.5*ed;
 float ys=y+sy*ts,clip=lBar(ys,.10,.22,e)+lBar(ys,.55,.66,e)+lBar(ys,1.0,1.1,e); vec3 sw=mix(vec3(.115,.112,.105),vec3(.02),clip*step(.30,ts)*step(ts,.50)*nr); sw*=mix(1.,.35,smoothstep(.55,.62,ts)); sw*=1.+.5*lRod(ts-.54,.02,.03);
 float wg=max(0.,1.-fr-ud); vec3 c=vec3(.40,.40,.39)*fr+mix(vec3(.042,.041,.040),vec3(.135,.15,.178),smoothstep(1.8,5.,sy))*ud+gl*wg; c=mix(c,sw,side); lG=wg*(1.-side)*(1.-open); lI=(1.-side); lC=vec3(fr,ud,wg);
 diffuseColor.rgb=c; }`,
  rough: 'roughnessFactor=.07;',
  // each pane sits a hair off the others, so the mirrored clouds break from pane to pane
  normal: `{ float e=fwidth(vO.y),k=1.-smoothstep(.1,.5,e); vec2 h=vec2(lHash(vec2(floor((vO.y-${F(BOX.rail0)})/${P}),3.)),lHash(vec2(floor((vO.y-${F(BOX.rail0)})/${P}),11.)))-.5; vec3 d=normalize(vec3(vON.x,0.,vON.z)); normal=normalize(normal+(viewMatrix*vec4(vec3(-d.z,0.,d.x)*h.x+vec3(0.,1.,0.)*h.y,0.)).xyz*.012*k); }`,
  phys: 'material.specularColor=vec3(.165,.18,.195);',
  /* what the glass mirrors apart from the sky: the legs on either side, and high up the dark underside of the pod with its pale ring */
  end: `{ vec3 V=normalize(vO-vCam),d=normalize(vec3(vON.x,0.,vON.z)),t=vec3(-d.z,0.,d.x),R=reflect(V,d); float hh=clamp((vO.y-4.4)/326.,0.,1.),ra=dot(R,d),rb=dot(R,t),b0=vCu.x*sign(rb),a0=7.0-mix(${F(BOX.c[0])},${F(BOX.c[1])},hh),dn=ra*.8660254-abs(rb)*.5;
 float m=(-(a0*.8660254)+(b0-mix(${F(BOX.s[0])},${F(BOX.s[1])},hh))*.5)/min(dn,-1e-4); vec2 hit=vec2(a0+ra*m,b0-4.+abs(rb)*m); float k=length(hit),yh=vO.y+R.y*m,hq=clamp((yh-4.4)/331.,0.,1.),L=6.5-5.76*hh+15.19*pow(1.-hq,1.88); float leg=dn<0.?1.-smoothstep(L-.4,L+.4,k):0.;
 vec3 amb=(reflectedLight.indirectDiffuse+reflectedLight.directDiffuse)/max(diffuseColor.rgb,vec3(.004)); vec3 fr=material.specularColor+(1.-material.specularColor)*pow(clamp(1.-ra,0.,1.),5.);
 reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,amb*vec3(.23,.205,.172)*fr,leg);
 if(R.y>.05){ float rp=length(vO.xz+R.xz*(333.-vO.y)/R.y); reflectedLight.indirectSpecular*=mix(1.,rp<14.5?.05:.32,(1.-smoothstep(20.5,22.5,rp))*(1.-leg)); }
 // tinted panes: a third darker than clear glass, teal to slate blue whatever the sky
 reflectedLight.indirectSpecular=dot(reflectedLight.indirectSpecular,vec3(.2126,.7152,.0722))*vec3(.50,.55,.60)*mix(1.,2.8,smoothstep(.5,.18,ra))*(1.+uDull*1.1*smoothstep(150.,450.,length(vO-vCam)));
 reflectedLight.indirectSpecular*=lG*smoothstep(.0,.14,ra)*(1.+.03*sin(vCu.x*7.+2.*sin(vCu.x*2.3))); reflectedLight.directSpecular*=lG; reflectedLight.directDiffuse*=mix(1.,.25,lC.z); ${HEAD} }`,
  emis: `if(uNight>.004){ float y=vO.y,a=atan(vO.z,vO.x),z=smoothstep(6.,14.,y)*(1.-smoothstep(327.,333.,y)); vec3 L=cnLed(y,a)*uNight*z; float l=vCu.x,run=.62+.38*smoothstep(2.4,.2,abs(abs(l)-1.)); totalEmissiveRadiance+=L*(lC.z*.5*run*mix(1.,.72,step(${F(BOX.GLASS_TOP)},y))+lC.x*.03+lC.y*.07)*lI+L*.06*(1.-lI); }`,
};
export function build(kit) {
  const { MeshBuilder, M, mats, ctx } = kit, b = new MeshBuilder(); walls(b, M);
  const lift = patched(kit, { color: 0xffffff, roughness: .1 }, { key: 'lift', ...LIFT }), always = b.build({ ...mats, lift });
  // near: the bolts of the frame, the camera arm and the little lamps and brackets on the ends of the legs
  const n = new MeshBuilder(), stud = new THREE.CylinderGeometry(.085, .13, .15, 7, 1), cap = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const d of M.LEG) { const v = d + Math.PI / 3, o = new THREE.Vector3(Math.cos(v), 0, Math.sin(v)); q.setFromUnitVectors(up, o);
    for (let y = BOX.bolt0 + BOX.BOLT; y < 331; y += BOX.BOLT) for (const s of [-1, 1]) { const f = boxAt(y).f + .06, w = 2.58 * s; n.add('stud', stud, cap.compose(new THREE.Vector3(o.x * f - o.z * w, y, o.z * f + o.x * w), q, new THREE.Vector3(1, 1, 1))); } }
  const nose = (leg, y, l, out = 0) => { const r = M.shaft(y).rt + out, a = M.LEG[leg]; return [Math.cos(a) * r - Math.sin(a) * l, y, Math.sin(a) * r + Math.cos(a) * l]; };
  for (let leg = 0; leg < 3; leg++) for (const [y, l] of [[30.6, 2.6], [30.9, -3], [32.8, 2.2], [51.8, 2.5], [52.4, -3.1], [69.3, -1.1], [79.7, -1.1], [152, .95], [172, -1.25], [276, 1]]) { const p = nose(leg, y, l, .06); n.box('dark', p[0], y - .12, p[2], .13, .24, .13, -M.LEG[leg]); }
  { const a = nose(0, 30.8, 0, -.1), e = nose(0, 31.0, 0, 3.4), a2 = nose(0, 30.2, -.55, .28); n.beam('stud', a, e, .13); n.beam('stud', nose(0, 31.0, 0, 3.35), nose(0, 31.0, 0, 3.4), .5, .5); n.beam('stud', e, nose(0, 31.05, 0, 3.75), .05);
    const dome = (p) => { n.cyl('stud', p[0], p[1] - .12, p[2], .17, .15, .26, 10); n.add('dark', new THREE.SphereGeometry(.15, 10, 5, 0, 6.2832, Math.PI / 2, Math.PI / 2), new THREE.Matrix4().makeTranslation(p[0], p[1] - .12, p[2])); }; dome(nose(0, 30.85, 0, 3.8)); dome(a2); n.beam('stud', nose(0, 30.35, -.55, -.05), a2, .06);
    let p = nose(0, 30.1, 2.0, .03); for (let i = 1; i <= 6; i++) { const t = i / 6, c = nose(0, 30.1 + .1 * t - 1.1 * Math.sin(t * 2.2) * (1 - t * .55), 2.0 - 2.5 * t, .03); n.beam('dark', p, c, .045, .045, 4); p = c; } }
  const near = n.build({ dark: mats.dark, stud: ctx.materials.register(new THREE.MeshStandardMaterial({ color: 0xb4afa3, roughness: .6 })) }, { cast: false });
  return { always, near, update() { const c = ctx.env.cloud ?? 0, d = Math.min(1, Math.max(0, (c - .75) * 5)); if (d !== uDull.value) uDull.value = d; } };
}
