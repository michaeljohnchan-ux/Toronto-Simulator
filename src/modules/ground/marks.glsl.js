/** Everything painted, worn or cast into the ground. s,t = metres along / right of the reference line (vST), P = its 16 parameters. */
export const MarkShader = /* glsl */`
struct Ground { vec3 c; float r; float m; vec3 n; float snow; };          // snow: how much of the fallen snow stays (ploughed lanes, shovelled walks)
float gh(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float gline(float d,float hw,float fw){ return clamp((hw-abs(d))/fw+.5,0.,1.)*min(1.,2.*hw/fw); }          // analytic AA stripe
float gband(float x,float a,float b,float fw){ return clamp((x-a)/fw+.5,0.,1.)*clamp((b-x)/fw+.5,0.,1.); }
float gbox(vec2 p,vec2 h){ vec2 d=abs(p)-h; return length(max(d,0.))+min(max(d.x,d.y),0.); }
float gseg(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.)); }
float gcrk(float d,float w,float px){ return clamp((w-d)/max(px,.006)+.5,0.,1.)*min(1.,2.*w/px); }          // thin dark line: fades out instead of flickering once it is narrower than a pixel
vec4 gref(int i,int k){ int o=i*4+k; return texelFetch(gP,ivec2(o&1023,o>>10),0); }
/* arrow: p.y forward (m), p.x right; kind bits 1 straight 2 left 4 right. returns signed distance */
float garrow(vec2 p,int kd){ float d=1e3; d=gbox(p-vec2(0.,-.55),vec2(.075,1.25));
  if((kd&1)!=0){ vec2 q=vec2(abs(p.x),p.y); d=min(d,max(q.y-1.9+q.x*2.6,.9-q.y)); d=min(d,gbox(p-vec2(0.,.4),vec2(.075,.6))); }
  if((kd&6)!=0){ float s=(kd&2)!=0?-1.:1.; vec2 q=vec2(p.x*s,p.y); d=min(d,gseg(q,vec2(0.,.35),vec2(.42,.75))-.075); vec2 a=q-vec2(.42,.75); a=mat2(.8,.6,-.6,.8)*a; d=min(d,max(a.x-.62+abs(a.y)*1.5,-a.x)); } return d; }
float gbike(vec2 p){ float d=min(abs(length(p-vec2(-.42,-.25))-.27),abs(length(p-vec2(.42,-.25))-.27)); d=min(d,min(gseg(p,vec2(-.42,-.25),vec2(-.12,.22)),gseg(p,vec2(-.12,.22),vec2(.3,.22)))); d=min(d,min(gseg(p,vec2(.42,-.25),vec2(.28,.36)),gseg(p,vec2(-.12,.22),vec2(0.,-.25)))); return min(d,gseg(p,vec2(0.,-.25),vec2(.3,.22)))-.035; }
void gtex(float l,vec2 uv,vec2 dx,vec2 dy,float k,out vec4 a,out vec4 nn){       // two offset samples blended by low frequency noise: no visible tiling
  float f=k*7.; float i=floor(f); f=smoothstep(.25,.75,fract(f)); vec2 oa=sin(vec2(3.,7.)*i),ob=sin(vec2(3.,7.)*(i+1.));
  a=mix(textureGrad(gA,vec3(uv+oa,l),dx,dy),textureGrad(gA,vec3(uv+ob,l),dx,dy),f); nn=mix(textureGrad(gN,vec3(uv+oa,l),dx,dy),textureGrad(gN,vec3(uv+ob,l),dx,dy),f); }
Ground groundShade(){
  Ground g; int c=int(vMat&255u),v=int((vMat>>8)&63u),ri=int(vMat>>14)-1; vec2 w=vGW.xz,st=vST; float dist=length(cameraPosition-vGW); vec3 N0=normalize(vGN);
  vec2 dsx=dFdx(st),dsy=dFdy(st),dwx=dFdx(w),dwy=dFdy(w); float fs=max(length(vec2(dsx.x,dsy.x)),1e-4),ft=max(length(vec2(dsx.y,dsy.y)),1e-4),px=max(length(dwx),length(dwy));
  float det=dsx.x*dsy.y-dsy.x*dsx.y; vec2 Ts=abs(det)>1e-12?(dwx*dsy.y-dwy*dsx.y)/det:vec2(1.,0.); float tl=length(Ts); Ts=tl>1e-4?Ts/tl:vec2(1.,0.); vec2 Tt=vec2(-Ts.y,Ts.x);
  vec4 P0=vec4(0.),P1=vec4(0.),P2=vec4(0.),P3=vec4(0.); if(ri>=0){ P0=gref(ri,0); P1=gref(ri,1); P2=gref(ri,2); P3=gref(ri,3); }
  bool hasR=ri>=0; float seed=hasR?fract(P3.z*.0137):gh(floor(w/64.));
  vec4 W1=texture(gW,w/16.),W2=texture(gW,w.yx/61.+.37),W3=texture(gW,w/347.+.11); float macro=(W2.b-.5)*.9+(W3.b-.5)*.9; float nearK=1.-smoothstep(60.,220.,dist),midK=1.-smoothstep(250.,900.,dist);
  vec3 alb=gTA[c].rgb; float rs=gTA[c].a,ns=gTB[c].y,layer=gTB[c].x; vec2 uv=w; bool al=false;
  if(c==12){ al=true; if(v==1){ layer=2.; alb=vec3(.33,.318,.292); } else if(v==2){ layer=7.; alb=vec3(.23,.1,.07); } else if(v==3){ layer=5.; alb=vec3(.19,.187,.184); } }
  if(c==5){ if(v==1){ layer=3.; alb=vec3(.3,.29,.265); } else if(v==2){ layer=4.; alb=vec3(.24,.17,.13); al=true; } }
  if(c==6&&v==2){ layer=2.; alb=vec3(.17,.165,.155); } if(c==6&&v==1) alb*=1.12; if(c==27&&v==1) al=true; if(c==30||c==8||c==38) al=true;
  if(c==13){ if(v==2) alb=vec3(.105,.105,.04); else if(v==4) alb=vec3(.05,.105,.025); else if(v==6) alb=vec3(.045,.085,.03); } if(c==21&&v==1) alb=vec3(.08,.09,.035);
  if(c==39){ if(v==1) { alb=vec3(.2,.19,.17); } else if(v==2){ layer=9.; alb=vec3(.09,.075,.05); } uv=vec2(st.x,st.y); ns=0.; } if(c==0&&v==1){ layer=2.; alb=vec3(.32,.5,.55); }
  float bz=0.; if(c==8&&hasR&&P3.y>1.5&&P3.y<3.5&&st.x>1.5&&st.x<P0.y-1.5){ float z=abs(st.y)-P0.x-.17,k=fract(seed*5.7); if(z<1.22&&k<.62){ if(k<.2){ bz=1.; layer=4.; alb=k<.1?vec3(.19,.125,.1):vec3(.155,.15,.145); } else { bz=2.; alb*=.86; } } }     // boulevard strip along the curb of the main streets: unit pavers or small-scored concrete
  if(c==28&&v>0) al=true; if(c==39&&v==5) alb=vec3(.5,.5,.48);
  if(al) uv=st; float im=gM[int(layer)]; bool asph=c==1||c==2||c==25||c==26||c==4||c==6||c==7||c==3||c==22||c==35; float fine=asph?mix(.8,.4,smoothstep(2.,16.,dist)):mix(1.,.55,smoothstep(12.,90.,dist)); // stone-sized contrast fades before a stone is a pixel wide: no grain, no shimmer
  vec2 gx=dFdx(uv)*im*1.4,gy=dFdy(uv)*im*1.4; vec4 a,nn; gtex(layer,uv*im,gx,gy,texture(gW,w/29.).b,a,nn);
  vec3 tex=2.*a.rgb*a.rgb; float ao=nn.z; tex=mix(vec3(1.),tex,fine); vec3 col=alb*tex; float rough=clamp(a.a*rs,.05,1.),metal=0.; vec2 nxy=(nn.xy*2.-1.)*ns*min(fine,mix(.25,1.,nearK)); float groove=0.; vec2 gN2=vec2(0.);
  float s=st.x,t=st.y;
  if(asph&&!(c==6&&v==2)){
    float age=c==1?seed:c==2||c==25?.5:gh(floor(w/90.)),wv=age+macro*.5; col*=mix(.8,1.2,age)*(1.+macro*.3);
    float cr=W1.r*smoothstep(.3,.8,wv)*midK,tar=W1.g*smoothstep(.35,.65,wv)*midK; col*=1.-.55*cr; col=mix(col,vec3(.022),tar*.8); rough=mix(rough,.5,tar*.7); nxy*=1.-tar*.8;
    col*=1.-.22*smoothstep(.62,.8,W1.b)*nearK; }
  vec3 paint=vec3(0.); float pa=0.; vec3 WHITE=vec3(.53,.53,.505),YEL=vec3(.52,.29,.03),GRN=vec3(.03,.19,.075);
  float chips=W1.a*.42+W2.a*.3+a.g*.42+(W1.b-.5)*.35,wa=hasR?fract(seed*7.31):.4,wearN=smoothstep(mix(.4,.57,wa),mix(.6,.78,wa),chips)*(1.-.6*W1.r*nearK);   // thermoplastic: chipped off the stones, cracked with the road, by its own age
  float iron=0.,seed_=seed; g.snow=c==2||c==25?.1+.35*W2.b:c==24||c==36?.3:c==31?.08:c==26&&v==1?.3:c==8||c==9||c==27?mix(.12,.6,smoothstep(.35,.65,W2.b)):c==39&&v>3?.4:1.;
  // utility work: long trenches along a lane, service cuts from the curb, small squares; then sealed or open cracks across the street and along the lane joints. Junctions use the street grid instead of a centreline
  if((c==1&&hasR||c==2&&v==0)&&dist<500.){ float s=st.x,t=st.y,hw=P0.x,seed=seed_,ln=0.,lw=3.3,inT=0.; bool fast=P3.y>3.5; if(c==2){ float r=floor(t/18.); t-=(r+.5)*18.; hw=9.; seed=.25+.6*gh(vec2(r,floor(s/70.))); fast=false; } else if(P3.y>.5){ float tL=-hw+P2.y+P1.w,tR=hw-P2.x-P1.z; lw=(tR-tL)/max(1.,P1.x+P1.y+mod(floor(P3.w/2.),2.)); ln=(t-tL)/lw; inT=step(tL,t)*step(t,tR); }
    float wob=(W1.a-.5)*.05,am=0.,tone=1.,sm=0.; {
      float k=floor(s/71.),h=gh(vec2(k,seed*173.)); if(h>.42){ float h2=gh(vec2(k+9.,seed*61.)),d=gbox(vec2(s-(k+.5)*71.,t-(h2-.5)*1.5*(hw-1.)),vec2(7.+h2*25.,.36+.3*fract(h*37.)))+wob; am=clamp(-d/max(px,.02)+.5,0.,1.); tone=fract(h*53.)>.4?.7:1.22; sm=(fract(h*91.)>.45?gcrk(abs(d),.035,px):.6*gcrk(abs(d),.012,px)); } }
      { float k=floor(s/43.),h=gh(vec2(k,seed*29.+5.)); if(h>.5&&!fast){ float sd=fract(h*71.)>.5?1.:-1.,d=gbox(vec2(s-(k+.5)*43.-(fract(h*19.)-.5)*24.,t*sd-hw*.55),vec2(.4+.7*fract(h*43.),hw*.5))+wob; float m=clamp(-d/max(px,.02)+.5,0.,1.); tone=mix(tone,h>.74?.76:1.18,step(am,m)*step(.01,m)); am=max(am,m); sm=max(sm,.8*gcrk(abs(d),.025,px)); } }
      { vec2 cl=vec2(floor(s/13.),floor((t+40.)/3.4)); float h=gh(cl+seed*97.); if(h>.88){ vec2 h2=vec2(gh(cl+3.1),gh(cl+7.7)),q=vec2(fract(s/13.)*13.-6.5,fract((t+40.)/3.4)*3.4-1.7); float d=gbox(q-(h2-.5)*vec2(5.,.8),vec2(.5+h2.x*1.3,.4+h2.y*.6))+wob,m=clamp(-d/max(px,.02)+.5,0.,1.); tone=mix(tone,h>.95?.66:.8,step(.01,m)); am=max(am,m); sm=max(sm,.6*gcrk(abs(d),.018,px)); } }
      col*=mix(1.,tone,am); col=mix(col,vec3(.024),sm*.75*midK); rough=mix(rough,.5,sm*.6);
      if(seed>.22){ float k=floor(s/12.),h=gh(vec2(k,seed*211.)),w2=(W2.a-.5)*.5+(W1.b-.5)*.7,d=abs(s-(k+.5)*12.-(h-.5)*7.-w2),ex=step((fract(h*17.)-.6)*2.*hw,t*(fract(h*61.)>.5?1.:-1.)),j=abs(abs(ln-floor(ln+.5))*lw+(W1.a-.5)*.1+(W1.b-.5)*.12); bool seal=seed<.72;
        float ck=step(.35,h)*ex*gcrk(d,seal?.035:.011,px),lj=inT*smoothstep(.42,.5,W2.b+(seed-.5)*.3)*gcrk(j,seal?.03:.01,px); ck=max(ck,lj)*midK*(1.-am*.8); col=mix(col,vec3(seal?.021:.018),ck*(seal?.8:.75)); if(seal){ rough=mix(rough,.42,ck*.8); nxy*=1.-ck*.8; } }
    // maintenance holes in a squared collar, water-valve boxes
    if(dist<160.){ float k=floor(s/31.),h=gh(vec2(k,seed*311.)); vec2 q=vec2(fract(s/31.)*31.-15.5+(h-.5)*14.,t-(floor(h*37.)-18.)/18.*max(hw-2.,0.)*.6); float d=length(q)-.34; if(d<.7&&h>.25){ float cb=gbox(q,vec2(.62)); if(h>.5){ col*=mix(1.,h>.75?.72:1.25,clamp(-cb/max(px,.01)+.5,0.,1.)); col*=1.-.5*gcrk(abs(cb),.012,px); } float m=clamp(-d/max(px,.004)+.5,0.,1.); vec2 pg=abs(fract(q*9.)-.5); float pt=smoothstep(.2,.3,max(pg.x,pg.y))*nearK; col=mix(col,vec3(.07,.061,.054)*(1.35-.6*pt),m); col*=1.-.65*gcrk(abs(d),.014,px); iron=max(iron,m*.7); rough=mix(rough,.5,m); nxy*=1.-m*.6; }
      if(dist<50.){ float k3=floor(s/17.),h3=gh(vec2(k3,seed*47.+1.)); if(h3>.45){ float d3=length(vec2(s-(k3+.5)*17.-(h3-.7)*20.,t-(fract(h3*31.)-.5)*1.5*hw))-.085; if(d3<.1){ float m=clamp(-d3/max(px,.003)+.5,0.,1.); col=mix(col,vec3(.055,.048,.042),m); col*=1.-.6*gcrk(abs(d3),.01,px); iron=max(iron,m*.6); } } } } }
  if(c==1&&hasR){
    float hw=P0.x,S=P0.y,s0=P0.z,s1=P0.w,nF=P1.x,nB=P1.y,pR=P1.z,pL=P1.w,bR=P2.x,bL=P2.y,e0=P2.z,e1=P2.w,cs=P3.x,ty=P3.y,fl=P3.w; float ctl=mod(floor(fl/2.),2.); float tL=-hw+bL+pL,tR=hw-bR-pR,lw=(tR-tL)/max(1.,nF+nB+ctl),tc=tL+nB*lw,tc2=tc+ctl*lw; bool two=nB>0.;
    float at=abs(t); bool fast=ty>3.5;
    // wheel tracks, oil drip line, gutter dirt
    float ln=(t-tL)/lw,lf=(fract(ln)-.5)*lw; float inT=step(tL,t)*step(t,tR); float wt=exp(-pow((abs(lf)-.82)/.27,2.))*inT; float useK=ty<.5?.45:1.; if(ty<.5){ lf=at-hw*.45; wt=exp(-pow((abs(lf)-.8)/.35,2.)); }
    col*=1.-.17*wt*useK*(.6+W2.b*.8); rough-=.1*wt*useK; float oil=exp(-pow(lf/.3,2.))*inT; float nearStop=max(e1>0.?1.-smoothstep(0.,22.,s1-s):0.,e0>0.?1.-smoothstep(0.,22.,s-s0):0.); col*=1.-(.1+.28*nearStop)*oil*useK*(.4+W1.b);
    float gut=smoothstep(hw-.75,hw-.05,at)*(1.-smoothstep(hw+.2,hw+.8,at)); col=mix(col,vec3(.062,.059,.053),gut*.5*(.3+W1.b)*(fast?.3:1.));
    { float bl=.2+.4*smoothstep(lw*.3,lw*.5,abs(lf)); g.snow=mix(ty<.5?.85:bl,ty<.5?.2:.03,min(1.,wt*1.3)); g.snow=mix(g.snow,1.,smoothstep(hw-(ty<.5?1.7:1.),hw-.5,at+(W2.b-.5)*.8)*(fast?.6:1.)); }          // ploughed: bare wheel tracks, slush between, the windrow along the curb
    // --- paint
    float onS=step(s0,s)*step(s,s1); float y=0.,wh=0.;
    if(two){ if(cs==1.) y=gline(t-tc,.055,ft); else if(cs==2.&&ctl<.5) y=max(gline(t-tc-.11,.05,ft),gline(t-tc+.11,.05,ft)); else if(cs==2.){ float dsh=step(fract(s/9.),.34); y=max(max(gline(t-tc,.05,ft),gline(t-tc2,.05,ft)),dsh*max(gline(t-tc-.22,.05,ft),gline(t-tc2+.22,.05,ft))); } }
    if(ty>.5||nF>1.){ float dash=fast?clamp((3.-mod(s,12.))/fs+.5,0.,1.)*min(1.,1.):clamp((3.-mod(s,9.))/fs+.5,0.,1.); float solid=max(e1>0.?step(s1-18.,s):0.,0.); float solid0=e0>0.?step(s,s0+18.):0.;
      if(t>tc2+.3&&nF>1.){ float k=floor((t-tc2)/lw+.5); if(k>.5&&k<nF-.5) wh=gline(t-tc2-k*lw,.055,ft)*max(dash,solid); }
      if(t<tc-.3&&nB>1.){ float k=floor((tc-t)/lw+.5); if(k>.5&&k<nB-.5) wh=max(wh,gline(tc-t-k*lw,.055,ft)*max(dash,solid0)); } }
    if(fast){ wh=max(wh,gline(t-tR+1.4,.07,ft)); y=max(y,gline(t-tL-.7,.07,ft)); }
    // bike lanes: buffer line + symbols + green at the ends, parking lane line
    if(bR>.5){ float e=hw-bR; wh=max(wh,gline(t-e,.06,ft)); if(bR>2.1){ wh=max(wh,gline(t-e-.55,.05,ft)); wh=max(wh,gband(t,e,e+.55,ft)*gline(mod(s+(t-e)*1.2,2.4)-1.2,.09,fs)); } float cx=hw-(bR>2.1?(bR-.55):bR)*.5; float gk=max(step(s1-9.,s),step(s,s0+9.))*gband(t,cx-.75,cx+.75,ft)*(.45+.55*wearN); paint=mix(paint,GRN,gk); pa=max(pa,gk*.9); if(dist<150.) wh=max(wh,clamp(-gbike(vec2(t-cx,mod(s,38.)-19.)*1.15)/max(ft,.01)+.5,0.,1.)); }
    if(bL>.5){ float e=-hw+bL; wh=max(wh,gline(t-e,.06,ft)); float cx=-hw+bL*.5; float gk=max(step(s1-9.,s),step(s,s0+9.))*gband(t,cx-.75,cx+.75,ft); paint=mix(paint,GRN,gk); pa=max(pa,gk*.85); if(dist<150.) wh=max(wh,clamp(-gbike(-vec2(t-cx,mod(s,38.)-19.)*1.15)/max(ft,.01)+.5,0.,1.)); }
    if(pR>.5) wh=max(wh,gline(t-tR,.05,ft)*step(fract(s/3.),.5)); if(pL>.5) wh=max(wh,gline(t-tL,.05,ft)*step(fract(s/3.),.5));
    if(ty>.5&&ty<2.5&&two&&nF<2.5&&bR+bL<.5&&seed>.45&&dist<150.){ float sx=sign(t),l0=mod(s*sx,84.)-42.; vec2 q=vec2((t-sx*(hw-1.95))*sx,l0); if(abs(q.x)<.7&&abs(q.y)<2.2) wh=max(wh,clamp(-min(gbike(q*1.1+vec2(0.,.5)),min(abs(q.y-.95+abs(q.x)*.7),abs(q.y-1.4+abs(q.x)*.7))+step(.55,abs(q.x))-.07)/max(px,.01)+.5,0.,1.)); }     // sharrows
    y*=onS; wh*=onS;
    // stop bars, turn arrows
    if(e1>0.) wh=max(wh,gband(s,s1-.02,s1+.5,fs)*gband(t,two?tc2+.12:tL+.1,hw-.35,ft)); if(e0>0.) wh=max(wh,gband(s,s0-.5,s0+.02,fs)*gband(t,-hw+.35,tc-.12,ft));
    if(dist<220.&&nF>1.5&&!fast&&e1>1.5&&S>30.){ float k=floor((t-tc2)/lw); if(k>=0.&&k<nF){ int kd=k<.5?(two?2:3):k>nF-1.5?5:1; vec2 q=vec2(t-tc2-(k+.5)*lw,s-s1+6.); if(abs(q.y)<3.) wh=max(wh,clamp(-garrow(q,kd)/max(px,.01)+.5,0.,1.)); } }
    float wear=mix(1.,wearN,.85)*(1.-.4*wt*useK); y*=wear; wh*=wear; paint=mix(paint,YEL,y); pa=max(pa,y); paint=mix(paint,WHITE,wh/max(max(pa,wh),1e-3)); pa=max(pa,wh);
  }
  if(c==25){ float hw=P0.x,S=P0.y; float fsx=fs,wh=0.; if(v==2){ wh=gband(abs(mod(s+.3,1.2)-.6),-1.,.3,fsx)*gband(abs(t),-1.,hw-.05,ft); wh=mix(.5*step(abs(t),hw),wh,1.-smoothstep(.5,1.1,fs)); } else if(v==1) wh=gline(abs(t)-hw+.1,.08,ft); else { col=mix(col,vec3(.24,.09,.06)*tex,.85); wh=gline(abs(t)-hw+.1,.08,ft); }
    float wp=exp(-pow((abs(mod(s,3.3)-1.65)-.8)/.32,2.)); col*=1.-.12*wp; wh*=mix(1.,wearN,.9)*(1.-.38*wp*(.3+W2.a)); paint=WHITE; pa=wh; }
  if(c==26){ if(v==1){ paint=GRN; pa=.0; float wh=gline(abs(t)-P0.x+.06,.05,ft)*step(fract(s/2.),.5); paint=mix(GRN,WHITE,wh); pa=max(.78*mix(1.,wearN,.5)*step(8.,60.),wh); if(P0.y>40.&&s>10.&&s<P0.y-10.) pa=wh; } else if(P0.z<.5){ paint=YEL; pa=gline(t,.05,ft)*step(fract(s/4.),.4)*wearN; } }
  if(c==3&&hasR){ float at=abs(t+(W2.b-.5)*.3),k=fract(seed*3.7); if(k<.45){ float m=clamp((.42-at)/max(px,.01)+.5,0.,1.); col=mix(col,vec3(.19,.183,.17)*tex*(.8+.4*W1.b),m); col*=1.-.55*gcrk(abs(at-.42),.012,px); col*=1.-.4*m*gcrk(abs(mod(s,3.)-1.5),.006,px); } float kk=floor(s/38.); vec2 q=vec2(s-(kk+.5)*38.,t); float d=gbox(q,vec2(.3)); if(d<.1){ float m=clamp(-d/max(px,.004)+.5,0.,1.); col=mix(col,mix(vec3(.075,.066,.056),vec3(.006),step(.45,fract(q.x*9.))*nearK),m); iron=m*.5; }
    vec2 cl=vec2(floor(s/7.),step(0.,t)); float h=gh(cl+seed*41.); if(h>.6){ float b=gbox(vec2(s-(cl.x+.5)*7.,abs(t)-1.5),vec2(.8+2.4*fract(h*31.),.6+.5*fract(h*47.)))+(W1.a-.5)*.06,m=clamp(-b/max(px,.02)+.5,0.,1.); col*=mix(1.,h>.8?.66:1.2,m); col*=1.-.5*gcrk(abs(b),.015,px)*midK; } }
  if(c==7&&hasR){ float at=abs(t); float ln=max(gline(mod(s+P0.w,2.7)-1.35,.05,fs)*gband(at,3.15,8.35,ft),0.); ln*=gband(s,2.,P0.y-2.,1.); paint=WHITE*.9; pa=ln*wearN*.85; float oil=exp(-dot(vec2(mod(s+P0.w,2.7)<1.35?mod(s+P0.w,2.7):mod(s+P0.w,2.7)-2.7,at-5.),vec2(mod(s+P0.w,2.7)<1.35?mod(s+P0.w,2.7):mod(s+P0.w,2.7)-2.7,at-5.))*2.5); col*=1.-.35*oil*W1.b*midK; }
  if(c==35&&hasR){ float hw=P0.x; if(P0.z>.5){ paint=WHITE; pa=max(gline(t,.45,ft)*step(fract(s/50.),.6),gline(abs(t)-hw+1.,.45,ft)); float th=min(s,P0.y-s); pa=max(pa,gband(th,6.,40.,fs)*gband(mod(abs(t),3.6),.9,2.7,ft)*step(abs(t),hw-2.)); } else { paint=YEL; pa=gline(t,.12,ft); } }
  if(c==22&&hasR) col*=1.-.12*smoothstep(P0.x-.3,P0.x,abs(t));
  // --- concrete: scored slabs, tone per slab, patches, gum, stains
  if(c==8||c==38||c==27||c==11||c==9||c==29||(c==12&&v==1)||c==24||c==36){
    float tw=0.,bs=1.52,bt=1.6; vec2 q=st; if(c==8&&hasR) q.y=abs(t)-P0.x-.17; if(c==9||c==11){ bs=1.52; bt=1.52; } if(c==12){ bs=3.; bt=3.; } if(c==24||c==36){ bs=6.; bt=50.; if(v==1){ bs=3.; bt=3.; } } if(bz>1.5) bs=bt=.61; if(bz>.5&&bz<1.5){ bs=50.; bt=1.22; } if(c==38){ bs=1.2; bt=50.; q.y=t+25.; }
    vec2 cl=floor(q/vec2(bs,bt)),f=q-cl*vec2(bs,bt); vec2 e=min(f,vec2(bs,bt)-f); float d=min(e.x,e.y),h=gh(cl+seed*53.); float fw=max(px,.004);
    float hk=1.-smoothstep(60.,260.,dist); if(bz<.5||bz>1.5) col*=1.+(h-.5)*.12*midK; if(bz<.5){ if(h>.985&&c==8) col=mix(col,vec3(.11)*tex,.75*hk); else if(h>.93) col*=1.+.09*hk; else if(h<.05) col*=1.-.1*hk;
      if(c==8&&dist<120.){ vec2 cb=floor(q/vec2(6.08,3.2)); float hb=gh(cb+seed*19.); if(hb>.8){ vec2 qb=q-(cb+.5)*vec2(6.08,3.2)-(vec2(fract(hb*31.),fract(hb*57.))-.5)*vec2(3.,.9); bool rd=hb>.93; vec2 hx=hb>.87?vec2(.31,.23):vec2(.12,.12); float db=rd?length(qb)-.33:gbox(qb,hx),m=clamp(-db/max(px,.004)+.5,0.,1.); col=mix(col,hb>.9?vec3(.075,.066,.058)*(.8+.5*step(.5,fract((qb.x+qb.y)*14.))*nearK):vec3(.2,.195,.185),m); col*=1.-.55*gcrk(abs(db),.01,px); if(hb>.9) iron=max(iron,m*.6); } } }   // hydro, water and telecom covers
    float ej=mod(cl.x+(f.x<bs*.5?0.:1.),4.)<.5&&e.x<e.y?1.6:1.,j=(1.-smoothstep(.004*ej,.008*ej+fw,d))*min(1.,.012*ej/fw+.06); col*=1.-.5*j*min(ej,1.3); groove=j; if(d<.02) gN2=(e.x<e.y?vec2(f.x<bs*.5?-1.:1.,0.):vec2(0.,f.y<bt*.5?-1.:1.))*(1.-d/.02)*.5*nearK;
    col*=1.+macro*.22; float cr=W1.r*step(c==24?.4:.72,h)*nearK; col*=1.-.5*cr; col*=1.-.2*smoothstep(.45,.8,W1.b)*midK; col*=1.-.12*smoothstep(.5,.75,W2.b);
    if(dist<45.&&(c==8||c==9)){ vec2 gq=st*2.2,gi=floor(gq); float gg=gh(gi+11.); if(gg>.86) col*=1.-.5*(1.-smoothstep(.02,.035,length(fract(gq)-.25-.5*vec2(gh(gi+2.),gh(gi+5.)))*.45)); } }
  if(c==10&&v>0){ if(v==1){ float d=abs(mod(s,3.)-1.5); col*=(.6+.32*W1.b)*(1.+macro*.3); col=mix(col,vec3(.06,.057,.05),(.55*(1.-smoothstep(.0,.13,t))+.3*W2.a*smoothstep(.4,.7,W2.b))*.9); col*=1.-.45*gcrk(1.5-d,.006,px); col*=1.-.6*gcrk(abs(t-.355),.012,px); col*=1.-.4*W1.r*nearK; }
    else { float fr=max(abs(s)-.27,abs(t-.2)-.165),sl=step(.45,fract(s*9.2+.2))*step(fr,0.)*step(.02,abs(t-.2)); sl*=1.-smoothstep(.02,.07,px); col=mix(vec3(.085,.072,.06)*(.8+.4*W1.a),vec3(.004),sl); col=mix(col,vec3(.035,.031,.027),smoothstep(.02,.07,px)*step(fr,0.)); iron=.5*(1.-sl); rough=.55; nxy=vec2(0.); } }
  else if(c==10){ float d=abs(mod(st.x,3.)-1.5); col*=1.-.4*(1.-smoothstep(.006,.012+px,1.5-d))*nearK; col*=.86+.3*W1.b; col=mix(col,vec3(.12,.11,.1),.35*W2.a); }
  if(c==39){ if(v==0){ col*=.62+.3*W1.b; col=mix(col,vec3(.06,.055,.05),smoothstep(.05,.15,t)*.55); float d=abs(mod(s,3.)-1.5); col*=1.-.4*(1.-smoothstep(.006,.012+px,1.5-d)); } else if(v==4){ col*=.8+.35*W1.b; col=mix(col,vec3(.05),.5*(1.-smoothstep(0.,.05,t))); } else if(v==5){ col=mix(col,vec3(.66,.66,.64),gband(t,.5,.72,.01)); col=mix(col,vec3(.05),1.-smoothstep(.02,.06,t)); rough=.45; }
    else if(v==1){ col*=.8+.4*W1.b; col=mix(col,vec3(.03,.035,.02),smoothstep(-.35,.1,.15-vGW.y)*.8); col*=1.-.4*(1.-smoothstep(.02,.03+px,abs(mod(s,6.)-3.))); } }
  if(c==27&&v==1&&hasR){ vec2 q=fract(vec2(s,t)*16.)-.5; float bump=1.-smoothstep(.2,.3,length(q)); col=mix(vec3(.13,.075,.05),vec3(.2,.13,.09),W1.b)*(1.+.35*bump*nearK); rough=.7; iron=.35; }
  if((c==24||c==36)&&v!=1){ float at=abs(t),q=abs(at-.7475);      // streetcar track: steel dust and rust beside the rails, rubber boots, drain slots across the bed, tyre marks where cars cross
    col*=1.-.42*exp(-pow(q/.2,2.)); col=mix(col,vec3(.05,.048,.045),.35*exp(-pow(t/.35,2.))*W1.b); col=mix(col,vec3(.018),.8*gline(q-.115,.022,ft)*midK); col*=1.-.35*gcrk(abs(at-1.28),.007,px);
    if(dist<140.){ float k=floor(s/46.),y=s-(k+.5)*46.-(gh(vec2(k,seed*83.))-.5)*20.,d=gbox(vec2(y,t),vec2(.13,.62)); if(d<.1){ float m=clamp(-d/max(px,.004)+.5,0.,1.),sl=step(.42,fract(t*11.))*step(abs(y),.09); sl=mix(sl,.5,smoothstep(.02,.06,px)); col=mix(col,mix(vec3(.08,.07,.06),vec3(.004),sl),m); col*=1.-.5*gcrk(abs(d),.012,px); iron=max(iron,m*(1.-sl)*.6); rough=mix(rough,.55,m); } }
    if(c==24) col=mix(col,vec3(.03),.42*smoothstep(.5,.74,W2.a*.7+W1.b*.4)*midK); }
  if(c==31){ float d=v==3?t-.7475:t+.7475; metal=1.; if(v==0||v==3){ float in_=v==3?-d:d; float hd=smoothstep(-.03,-.022,-abs(d+.0))*1.; col=vec3(.55,.54,.52)*(.75+.4*W1.a); rough=.28; float head=gband(d,-.035,.035,ft); float gr=v==3?gband(d,-.08,-.035,ft):gband(d,.035,.08,ft); float fk=smoothstep(.02,.1,px); metal=mix(head,.3,fk); col=mix(vec3(.13,.125,.115),col,head); col=mix(col,vec3(.008),gr); rough=mix(mix(.9,.44,head),.46,fk); col=mix(col,vec3(.075,.071,.066),fk); } else if(v==1){ col=vec3(.5,.49,.47); rough=.3; } else { col=vec3(.12,.06,.035); metal=.2; rough=.85; } nxy=vec2(0.); }
  if(c==32){ float f=mod(s,.61); float m=gband(f,.17,.42,fs)*step(abs(t),1.29); if(px>.25) m=.4; float wood=gh(vec2(floor(s/61.),3.)); vec3 tc=mix(vec3(.3,.285,.26),vec3(.085,.06,.045),step(.55,wood)); col=mix(col,tc*(.8+.4*W1.a),m); nxy*=1.-m*.7; col=mix(col,vec3(.13,.075,.045),.35*exp(-pow((abs(t)-.7175)/.2,2.))); }
  // --- planting
  if(c==13||c==14||c==15||(c==21&&v==1)){
    vec4 G2=texture(gW,w/7.3); float patchy=(W2.b-.5)*1.5+(G2.b-.5)*.8+(W3.b-.5); float art=(c==15&&v>7)||v==6?1.:0.;
    vec3 dry=vec3(.125,.105,.045); float dk=clamp(gSeason.x+patchy*.35,0.,1.)*(1.-art); if(c==14){ vec2 lot=floor(vec2(st.x/8.,st.y/60.)); float lh=gh(lot); dk=clamp(dk+(lh-.6)*.5,0.,1.); col*=.82+.4*lh; }
    col=mix(col,dry*tex,dk); col*=1.+patchy*.28*(1.-art); float bare=smoothstep(.72,.86,W1.b*.6+W2.b*.5)*(1.-art); col=mix(col,vec3(.14,.105,.07)*tex,bare*.6*midK); col=mix(col,vec3(.2,.085,.02)*tex,gSeason.y*smoothstep(.45,.62,W1.a*.7+W2.b*.4)*(1.-art)*.7);
    if(c==13&&v==3||c==15) { float sg=c==15?s:dot(w,vec2(.5,.866)); col*=1.+.09*(step(.5,fract(sg/(c==15?10.:9.)))*2.-1.); }
    if(c==15&&hasR){ float hw=P0.x,S=P0.y; int k=int(P0.z+.5); float wh=0.; float at=abs(t),cx=s-S*.5; if(k==1||k==0&&hw>18.){ float m=1.5; wh=max(gline(at-hw+m,.06,ft)*step(m,s)*step(s,S-m),max(gline(abs(cx)-S*.5+m,.06,fs)*step(at,hw-m),gline(cx,.06,fs)*step(at,hw-m))); wh=max(wh,gline(length(vec2(cx,t))-min(9.15,hw*.3),.06,px)); float gx_=S*.5-m-abs(cx),bh=min(20.,hw*.6),bd=min(16.5,S*.16); wh=max(wh,max(gline(gx_-bd,.06,fs)*step(at,bh),gline(at-bh,.06,ft)*step(gx_,bd)*step(0.,gx_))); } else if(k==2){ wh=max(gline(mod(s-S*.5+500.,4.57)-2.28,.05,fs)*step(at,hw-1.5),gline(at-hw+1.5,.06,ft)); }
      if(k==3){ float r1=length(vec2(s-S*.12,t)),r2=length(vec2(s-S*.12-17.,t)); col=mix(col,vec3(.27,.17,.1)*tex,max(1.-smoothstep(17.,17.6,r1)*1.,0.)*step(r2,24.)*(1.-(1.-smoothstep(9.4,9.8,length(vec2(s-S*.12-15.,t))))*.95)); } paint=WHITE; pa=wh*.75*(.5+.5*W1.a); }
  }
  if(c==16&&hasR){ float hw=P0.x,S=P0.y,at=abs(t),cx=abs(s-S*.5); int k=int(P0.z+.5); vec3 cc=k==1?vec3(.04,.11,.2):k==2?vec3(.05,.13,.22):vec3(.11,.11,.108); float wh=0.; if(k==1){ float nC=max(1.,floor(2.*hw/15.+.3)),cw=2.*hw/nC,tt=mod(t+hw,cw)-cw*.5; at=abs(tt); float L2=11.885; float inn=step(at,5.5)*step(cx,L2); col=mix(vec3(.05,.12,.06)*tex,cc*tex,inn); wh=max(max(gline(at-5.48,.03,ft),gline(at-4.11,.03,ft))*step(cx,L2),max(gline(cx-L2,.04,fs)*step(at,5.5),max(gline(cx-6.4,.03,fs)*step(at,4.11),gline(tt,.03,ft)*step(cx,6.4)))); } else { col=cc*tex; if(k==3){ wh=max(gline(at-hw+.6,.03,ft),max(gline(cx-S*.5+.6,.03,fs),gline(s-S*.5,.03,fs))); float e=S*.5-.6-cx; wh=max(wh,max(gline(length(vec2(cx,t))-1.8,.03,px),max(gline(at-2.45,.03,ft)*step(e,5.8),gline(e-5.8,.03,fs)*step(at,2.45)))); wh=max(wh,gline(length(vec2(e-1.6,t))-min(6.75,hw-1.),.03,px)); } } paint=WHITE; pa=wh; }
  if(c==37){ float d=mod(st.y+st.x*0.,1.22); col*=1.+macro*.2; }
  if(c==33){ vec3 pc=v==0?vec3(.2,.06,.045):v==1?vec3(.05,.12,.2):v==2?vec3(.06,.14,.07):vec3(.22,.16,.1); col=pc*tex; if(v==3) rough=1.; }
  if(c==28&&v>0){ float q=max(abs(s),abs(t)),rim=clamp((q-.55)/max(px,.004)+.5,0.,1.),rr=length(st); if(v==2){ float hole=clamp((.2-rr)/max(px,.004)+.5,0.,1.),sl=step(.5,fract(rr*13.))*step(.12,abs(fract(atan(t,s)*1.27324)-.5))*(1.-smoothstep(.015,.05,px)); vec3 ir=vec3(.085,.066,.052)*(.8+.5*W1.a); ir=mix(ir,vec3(.012),sl); ir=mix(ir,vec3(.045),smoothstep(.015,.05,px)); col=mix(ir,col,hole); iron=.5*(1.-hole)*(1.-sl); rough=mix(.6,rough,hole); }
    else { col*=.8+.5*W1.b; col=mix(col,vec3(.05,.07,.022)*tex,.7*smoothstep(.55,.75,W1.a*.5+W2.b*.5)*(1.-gSeason.z)); col=mix(col,vec3(.13,.1,.07),.5*smoothstep(.66,.74,W1.a)); } col=mix(col,vec3(.235,.226,.21)*(.8+.35*W1.b),rim); iron*=1.-rim; col*=1.-.45*gcrk(abs(q-.55),.01,px); }
  else if(c==28){ col=mix(col,mix(vec3(.05,.085,.025),vec3(.09,.05,.05),step(.7,W1.a))*tex,smoothstep(.42,.62,texture(gW,w/3.7).b)*(1.-gSeason.z)); }
  if(c==21||c==20||c==19||c==18||c==17||c==23) col*=1.+macro*.4; if(c==21){ col=mix(col,vec3(.16,.08,.025)*tex,gSeason.y*.6); }
  // autumn leaves in the gutters and on walks
  if(gSeason.y>.01&&(c==1||c==8||c==9)){ float k=smoothstep(.62,.75,W1.a*.8+W2.a*.3)*gSeason.y; if(c==1) k*=smoothstep(P0.x-1.6,P0.x-.1,abs(t)); col=mix(col,vec3(.24,.11,.025),k*.8); }
  col=mix(col,paint,pa); rough=mix(rough,.62,pa*.7); nxy*=1.-.5*pa; metal=max(metal,iron);
  // satellite tint: real green/dry variation, converging with the horizon splat
  if(c==13||c==14||c==21){ vec3 sat=texture(gFar,(w-gFarT.xy)*gFarT.zw).rgb*.5; float gr=clamp((sat.g-sat.r)*14.+.2,0.,1.); col*=mix(vec3(1.25,1.08,1.),vec3(.88,1.,.9),gr); }
  col*=mix(1.,ao,.55*nearK); g.c=max(col,vec3(.002)); g.r=clamp(rough,.08,1.); g.m=metal;
  vec2 nw=al?(nxy.x*Ts-nxy.y*Tt):vec2(nxy.x,-nxy.y); nw+=gN2.x*Ts+gN2.y*Tt; g.n=c==39||c==31?N0:normalize(N0+vec3(nw.x,0.,nw.y)); return g; }
`;
