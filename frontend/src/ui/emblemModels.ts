/**
 * The models of the 3D emblems (ui/emblem3d.ts): one raymarched shader for the eighteen of them, the
 * view each one is shown in and their names. Plain JavaScript, no import: tools/emblems.py reads this
 * file as it is, to draw the stills shown until the 3D is there (assets/emblems).
 */
/** The shader; the number of the model is defined before it (#define MODEL) */
export const EMBLEM_FS = [
  "precision highp float;",
  "uniform vec2 uRes; uniform float uTime; uniform vec2 uRot; uniform float uPop;",
  "float sdS(vec3 p,float r){return length(p)-r;}",
  "float sdC(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-r;}",
  "float sdB(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}",
  "float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}",
  "mat2 R(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}",
  "float sdArc(vec3 p,vec2 sc,float ra,float rb){p.x=abs(p.x);float k=(sc.y*p.x>sc.x*p.y)?dot(p.xy,sc):length(p.xy);return sqrt(max(dot(p,p)+ra*ra-2.*ra*k,0.))-rb;}",
  "float blades(vec3 q,float len,float r,float a){float d=1e5;for(int i=0;i<3;i++){float b=a+float(i)*2.0944;vec3 e=vec3(sin(b),cos(b),0.);d=min(d,sdC(q,e*.06,e*len,r*(1.)));}return d;}",
  // A square ring standing up: h from its middle to its tube, c its corners
  "float sq(vec3 p,float h,float c,float r){vec2 q=abs(p.xy)-h+c;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-c;return length(vec2(d,p.z))-r;}",
  "vec2 scene(vec3 p){",
  " float t=uTime; float w=1e5; float g=1e5; const int m=MODEL;",
  " if(m==0){", // Projets: the ball of the opening in its seven slices, one coming out now and then
  "  vec3 q=p/.96;",
  "  for(int i=0;i<7;i++){float j=float(i)-3.,y=j/3.5,o=pow(max(sin(t*.7-j*.45-1.4),0.),14.)*(mod(j,2.)<.5?.34:-.34);",
  "   vec2 d=vec2(length(q.xz-vec2(o,0.))-sqrt(1.03-y*y),abs(q.y-y)-.14)+.12; g=min(g,(length(max(d,0.))+min(max(d.x,d.y),0.)-.12)*.96);}",
  " } else if(m==1){", // Calcul: a ring, a bead runs on it
  "  vec3 q=p; q.yz*=R(1.15);",
  "  w=length(vec2(length(q.xz)-.6,q.y))-.17;",
  "  float a=t*1.4; g=sdS(q-vec3(cos(a)*.6,0.,sin(a)*.6),.2);",
  " } else if(m==2){", // Observations: a buoy, a mast, a light that calls
  "  vec3 q=p-vec3(0.,-.6,0.); q.y*=1.7; w=(length(q)-.5)/1.7;",
  "  w=smin(w,sdC(p,vec3(0.,-.5,0.),vec3(0.,.42,0.),.07),.08);",
  "  g=sdS(p-vec3(0.,.55,0.),.15);",
  "  for(int i=0;i<2;i++){float ph=fract(t*.45+float(i)*.5); vec3 r=p-vec3(0.,.55,0.); w=min(w,length(vec2(length(r.xy)-(.24+.5*ph),r.z))-.05*(1.-ph)-.004);}",
  " } else if(m==3){", // Vue d ensemble: four puffs, one lit
  "  w=sdS(p-vec3(-.36,.36,0.),.3); w=min(w,sdS(p-vec3(.36,.36,0.),.3)); w=min(w,sdS(p-vec3(-.36,-.36,0.),.3));",
  "  g=sdS(p-vec3(.36,-.36,0.),.27+.02*sin(t*2.));",
  " } else if(m==4){", // Periode et donnees: a calendar cushion
  "  w=sdB(p-vec3(0.,-.08,0.),vec3(.62,.56,.16),.15);",
  "  for(int i=0;i<2;i++){vec3 r=p-vec3(-.3+.6*float(i),.5,0.); w=min(w,length(vec2(length(r.yz)-.13,r.x))-.045);}",
  "  g=sdS(p-vec3(.26,-.26,.17),.13);",
  " } else if(m==5){", // Domaines: each one in the middle of its parent
  "  float b=.03*sin(t*.9);",
  "  w=min(sq(p-vec3(0.,0.,-.2-b),.78,.24,.085),sq(p-vec3(0.,0.,.02),.49,.17,.075));",
  "  g=sdB(p-vec3(0.,0.,.24+b),vec3(.21,.21,.075),.075);",
  " } else if(m==6){", // Types d eoliennes: one turbine, blades turn
  "  float tw=sdC(p,vec3(0.,-.98,0.),vec3(0.,.36,0.),.055+.045*clamp((.36-p.y)/1.34,0.,1.));",
  "  w=smin(tw,sdC(p,vec3(0.,.44,-.2),vec3(0.,.44,.08),.11),.05);",
  "  vec3 q=p-vec3(0.,.44,.2); w=smin(w,blades(q,.66,.065,t*1.3),.03);",
  "  g=sdS(q,.1);",
  " } else if(m==7){", // Parcs eoliens: a farm on its island
  "  w=sdB(p-vec3(0.,-.52,0.),vec3(.88,.07,.88),.07);",
  "  vec2 id=clamp(floor(p.xz/.72),-1.,0.)+.5; vec3 q=p; q.xz-=id*.72;",
  "  w=min(w,sdC(q,vec3(0.,-.46,0.),vec3(0.,.1,0.),.04));",
  "  vec3 h=q-vec3(0.,.15,.06); float hub=sdS(h,.06); w=min(w,blades(h,.32,.032,t*1.6+id.x*1.7+id.y*2.3));",
  "  if(id.x>0.&&id.y>0.){g=hub;}else{w=min(w,hub);}",
  " } else if(m==8){", // Physique: two sliders
  "  w=sdC(p,vec3(-.72,.28,0.),vec3(.72,.28,0.),.06); w=min(w,sdC(p,vec3(-.72,-.28,0.),vec3(.72,-.28,0.),.06));",
  "  w=min(w,sdS(p-vec3(.28+.22*sin(t*.9),.28,0.),.21));",
  "  g=sdS(p-vec3(-.25+.22*sin(t*.9+2.),-.28,0.),.21);",
  " } else if(m==9){", // Sorties: a series of beads
  "  vec3 a=vec3(-.72,-.42+.05*sin(t*1.5),0.),b=vec3(-.24,.14+.05*sin(t*1.5+1.),0.),c=vec3(.22,-.16+.05*sin(t*1.5+2.),0.),d=vec3(.72,.46+.05*sin(t*1.5+3.),0.);",
  "  w=sdC(p,a,b,.055); w=min(w,sdC(p,b,c,.055)); w=min(w,sdC(p,c,d,.055));",
  "  w=min(w,sdS(p-a,.15)); w=min(w,sdS(p-b,.15)); w=min(w,sdS(p-c,.15)); g=sdS(p-d,.17);",
  " } else if(m==10){", // Fichiers WRF: a page of lines
  "  w=sdB(p,vec3(.5,.66,.1),.1);",
  "  for(int i=0;i<3;i++){float y=.3-float(i)*.3; w=min(w,sdC(p,vec3(-.02,y,.11),vec3(i==2?.14:.3,y,.11),.045)); if(i==0){g=sdS(p-vec3(-.25,y,.12),.075);}else{w=min(w,sdS(p-vec3(-.25,y,.11),.065));} }",
  " } else if(m==11){", // Resultats: a gauge
  "  vec3 q=p-vec3(0.,-.12,0.); w=sdArc(q,vec2(sin(2.1),cos(2.1)),.66,.13);",
  "  float a=.35*sin(t*.8)+.5; w=min(w,sdC(q,vec3(0.,0.,.06),vec3(sin(a)*.4,cos(a)*.4,.06),.05));",
  "  g=sdS(q-vec3(0.,0.,.06),.15);",
  " } else if(m==12){", // Explorateur: layers of the atmosphere
  "  for(int i=0;i<3;i++){float y=-.44+float(i)*.34+.03*sin(t*1.2+float(i)); vec3 q=p-vec3(0.,y,0.); q.xz*=R(.785); w=min(w,sdB(q,vec3(.56,.035,.56),.03));}",
  "  g=sdS(p-vec3(0.,.47+.03*sin(t*1.2+2.6),0.),.11);",
  " } else if(m==13){", // Analyses du vent: a cloud and its gusts
  "  w=sdS(p-vec3(-.34,.12,0.),.3); w=smin(w,sdS(p-vec3(.04,.3,0.),.38),.12); w=smin(w,sdS(p-vec3(.42,.1,0.),.28),.12); w=smin(w,sdS(p-vec3(.02,.02,.04),.34),.12);",
  "  float s1=.12*sin(t*1.3); w=min(w,sdC(p,vec3(-.78+s1,-.42,.18),vec3(.22+s1,-.42,.18),.055));",
  "  float s2=.12*sin(t*1.3+1.6); w=min(w,sdC(p,vec3(-.42+s2,-.66,.1),vec3(.58+s2,-.66,.1),.055));",
  "  g=sdS(p-vec3(.33+s1,-.42,.18),.1);",
  " } else if(m==14){", // Exporter: a tray, an arrow that rises
  "  w=sdB(p-vec3(0.,-.6,0.),vec3(.66,.12,.46),.12);",
  "  float y=.07+.06*sin(t*2.); vec3 q=p-vec3(0.,y,0.);",
  "  w=min(w,sdC(q,vec3(0.,-.32,0.),vec3(0.,.5,0.),.09)); w=min(w,sdC(q,vec3(-.3,.22,0.),vec3(0.,.52,0.),.09)); w=min(w,sdC(q,vec3(.3,.22,0.),vec3(0.,.52,0.),.09));",
  "  g=sdS(p-vec3(.42,-.37,.22),.11);",
  " } else if(m==15){", // Videos et rapports: a screen that records
  "  w=sdB(p-vec3(0.,.1,0.),vec3(.72,.5,.13),.13);",
  "  w=smin(w,sdC(p,vec3(0.,-.4,-.02),vec3(0.,-.66,-.02),.08),.05); w=smin(w,sdB(p-vec3(0.,-.72,-.02),vec3(.3,.05,.18),.05),.04);",
  "  g=sdS(p-vec3(0.,.1,.35),.16+.015*sin(t*3.));",
  " } else if(m==16){", // Aide: a bubble that speaks
  "  w=sdB(p-vec3(0.,.12,0.),vec3(.72,.48,.22),.22);",
  "  w=smin(w,sdC(p,vec3(-.32,-.22,0.),vec3(-.52,-.62,0.),.1),.1);",
  "  for(int i=0;i<3;i++){float x=-.28+float(i)*.28; float y=.12+.05*max(sin(t*4.-float(i)*.9),0.); if(i==1){g=sdS(p-vec3(x,y,.22),.09);}else{w=min(w,sdS(p-vec3(x,y,.22),.085));} }",
  " } else {", // Parametres: a gear that turns
  "  vec3 q=p; q.xy*=R(t*.4);",
  "  vec2 dd=vec2(length(q.xy)-.5,abs(q.z)-.09); w=min(max(dd.x,dd.y),0.)+length(max(dd,0.))-.08;",
  "  float an=atan(q.y,q.x); float sec=.7854; an=mod(an+sec*.5,sec)-sec*.5; vec2 rq=length(q.xy)*vec2(cos(an),sin(an));",
  "  w=smin(w,sdB(vec3(rq.x-.64,rq.y,q.z),vec3(.11,.09,.14),.06),.06);",
  "  g=sdS(p-vec3(0.,0.,.12),.17);",
  " }",
  " return w<g?vec2(w,0.):vec2(g,1.);",
  "}",
  "vec2 map(vec3 p){p.xz*=R(uRot.x);p.yz*=R(uRot.y);float s=uPop;vec2 h=scene(p/s);h.x*=s;return h;}",
  "vec3 nor(vec3 p){vec2 e=vec2(.0015,0.);return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x));}",
  "float ao(vec3 p,vec3 n){float o=0.,s=1.;for(int i=1;i<6;i++){float h=.045*float(i);o+=(h-map(p+n*h).x)*s;s*=.72;}return clamp(1.-1.8*o,0.,1.);}",
  "float sh(vec3 p,vec3 l){float r=1.,t=.03;for(int i=0;i<28;i++){float h=map(p+l*t).x;r=min(r,8.*h/t);t+=clamp(h,.02,.18);if(r<.01||t>3.)break;}return clamp(r,0.,1.);}",
  "vec3 shade(vec3 p,vec3 rd,float mat){vec3 n=nor(p);vec3 L=normalize(vec3(-.5,.8,.6));float d=dot(n,L);float wrap=clamp((d+.4)/1.4,0.,1.);",
  " float s=sh(p+n*.006,L);float a=ao(p,n);",
  " vec3 alb=mat>.5?vec3(.13,.6,.34):vec3(.965,.965,.975);",
  " vec3 lit=mix(vec3(.6,.62,.72),vec3(1.03),wrap*mix(.6,1.,s));",
  " vec3 col=alb*lit*(.5+.5*a);",
  " float fr=pow(1.-clamp(dot(n,-rd),0.,1.),2.5);col+=fr*.16*vec3(.85,.9,1.);",
  " float sp=pow(clamp(dot(reflect(rd,n),L),0.,1.),18.);col+=sp*(mat>.5?.35:.22)*s;",
  " col*=.93+.07*n.y;return clamp(col,0.,1.);}",
  "void main(){vec2 uv=(gl_FragCoord.xy*2.-uRes)/uRes.y;",
  " vec3 ro=vec3(0.,0.,3.4);vec3 rd=normalize(vec3(uv,-2.6));",
  // The point the ray meets, or passes the closest to (the edge, smoothed): lit in one place, for
  // Direct3D copies the whole scene wherever it is called, and took a second or two per model
  " float t=0.;float dm=1e3;float tm=0.;float mat=0.;bool hit=false;",
  " for(int i=0;i<96;i++){vec2 h=map(ro+rd*t);if(h.x<dm){dm=h.x;tm=t;mat=h.y;}if(h.x<.001){hit=true;break;}t+=h.x;if(t>6.)break;}",
  " float al=hit?1.:1.-smoothstep(0.,2.2/uRes.y*tm/2.6,dm);if(al<=0.){gl_FragColor=vec4(0.);return;}",
  " gl_FragColor=vec4(shade(ro+rd*tm,rd,mat)*al,al);}",
].join("\n");

/** The base view of each model: yaw, pitch */
export const EMBLEM_VIEW = [
  [0, 0.36],
  [0.35, 0.15],
  [0.45, 0.18],
  [0.35, 0.12],
  [0.42, 0.2],
  [0.42, 0.16],
  [0.6, 0.12],
  [0.6, 0.42],
  [0.35, 0.15],
  [0.3, 0.12],
  [0.38, 0.14],
  [0.3, 0.1],
  [0.5, 0.38],
  [0.3, 0.12],
  [0.45, 0.2],
  [0.38, 0.14],
  [0.32, 0.12],
  [0.32, 0.16],
];
/** The models, by the key of their page, in the shader's order */
export const EMBLEM_MODELS = [
  "projects",
  "compute",
  "observations",
  "overview",
  "data",
  "domains",
  "turbines",
  "farms",
  "physics",
  "outputs",
  "run",
  "results",
  "explorer",
  "analyses",
  "export",
  "media",
  "help",
  "settings",
];
