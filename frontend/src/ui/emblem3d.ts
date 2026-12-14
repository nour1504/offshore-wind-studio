/**
 * The 3D emblems of the pages: one raymarched shader for the eighteen models, drawn with one WebGL1
 * context for the whole application (no library). The shader, the base views and the springs are
 * those of the mockup (maquette 4, Main.dc.html, lib()), copied as they are.
 *
 * The context draws on a canvas of its own, out of the page; each image is handed to the canvas
 * of the emblem shown without a copy (an image bitmap), or, where the browser cannot, copied.
 * So that it costs little on any machine:
 * - the loop runs only while that emblem is in view, the window shown and in front;
 * - at rest (the slow swing, its help open or not) it draws 30 images a second, whatever the
 *   screen; while it follows the pointer or pops in, at most 60;
 * - where WebGL is drawn by the processor (SwiftShader, llvmpipe, Microsoft Basic Render…) or an
 *   image takes too long several times running, it is drawn once, in its base view, when the page
 *   arrives (no pop, no following the pointer), and no more;
 * - with reduced motion, one still image.
 * The Projects model is not raymarched: a small wind turbine of glowing grains, the one of the
 * home page's background in miniature, denser (MODEL 0, drawn in nebula()).
 * Each model has a program of its own, where the model is a constant: compiled with the eighteen at
 * once (a model picked by a uniform), the shader took 42 s to link on Windows (Direct3D), the page
 * waiting all along. A model's program is compiled when its page is first shown, out of the page's
 * way where the browser can (KHR_parallel_shader_compile); until it is ready, the page's icon in its
 * disc. Not ready within 2 s, or not compiled: the disc stays.
 */
import { covered, COVERS, prefersReducedMotion } from "../motion";

// Puffy 3D emblems: one raymarched shader, no library.
const EMBLEM_FS = [
  '#ifndef MODEL',
  '#define MODEL -1',
  '#endif',
  'precision highp float;',
  'uniform vec2 uRes; uniform float uTime; uniform float uModel; uniform vec2 uRot; uniform float uPop;',
  'float sdS(vec3 p,float r){return length(p)-r;}',
  'float sdC(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-r;}',
  'float sdB(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}',
  'float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}',
  'mat2 R(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}',
  'float sdArc(vec3 p,vec2 sc,float ra,float rb){p.x=abs(p.x);float k=(sc.y*p.x>sc.x*p.y)?dot(p.xy,sc):length(p.xy);return sqrt(max(dot(p,p)+ra*ra-2.*ra*k,0.))-rb;}',
  'float blades(vec3 q,float len,float r,float a){float d=1e5;for(int i=0;i<3;i++){float b=a+float(i)*2.0944;vec3 e=vec3(sin(b),cos(b),0.);d=min(d,sdC(q,e*.06,e*len,r*(1.)));}return d;}',
  'vec2 scene(vec3 p){',
  ' float t=uTime; float w=1e5; float g=1e5; int m=int(uModel+.5);',
  ' if(m==0){',  // Projets: drawn as grains, by nebula()
  ' } else if(m==1){',  // Calcul: a ring, a bead runs on it
  '  vec3 q=p; q.yz*=R(1.15);',
  '  w=length(vec2(length(q.xz)-.6,q.y))-.17;',
  '  float a=t*1.4; g=sdS(q-vec3(cos(a)*.6,0.,sin(a)*.6),.2);',
  ' } else if(m==2){',  // Observations: a buoy, a mast, a light that calls
  '  vec3 q=p-vec3(0.,-.6,0.); q.y*=1.7; w=(length(q)-.5)/1.7;',
  '  w=smin(w,sdC(p,vec3(0.,-.5,0.),vec3(0.,.42,0.),.07),.08);',
  '  g=sdS(p-vec3(0.,.55,0.),.15);',
  '  for(int i=0;i<2;i++){float ph=fract(t*.45+float(i)*.5); vec3 r=p-vec3(0.,.55,0.); w=min(w,length(vec2(length(r.xy)-(.24+.5*ph),r.z))-.05*(1.-ph)-.004);}',
  ' } else if(m==3){',  // Vue d ensemble: four puffs, one lit
  '  w=sdS(p-vec3(-.36,.36,0.),.3); w=min(w,sdS(p-vec3(.36,.36,0.),.3)); w=min(w,sdS(p-vec3(-.36,-.36,0.),.3));',
  '  g=sdS(p-vec3(.36,-.36,0.),.27+.02*sin(t*2.));',
  ' } else if(m==4){',  // Periode et donnees: a calendar cushion
  '  w=sdB(p-vec3(0.,-.08,0.),vec3(.62,.56,.16),.15);',
  '  for(int i=0;i<2;i++){vec3 r=p-vec3(-.3+.6*float(i),.5,0.); w=min(w,length(vec2(length(r.yz)-.13,r.x))-.045);}',
  '  g=sdS(p-vec3(.26,-.26,.17),.13);',
  ' } else if(m==5){',  // Domaines: a domain on a domain
  '  w=sdB(p-vec3(0.,-.22,0.),vec3(.72,.1,.72),.1);',
  '  w=smin(w,sdB(p-vec3(.16,.03,-.14),vec3(.36,.1,.36),.1),.03);',
  '  g=sdS(p-vec3(.16,.2,-.14),.11);',
  ' } else if(m==6){',  // Types d eoliennes: one turbine, blades turn
  '  float tw=sdC(p,vec3(0.,-.98,0.),vec3(0.,.36,0.),.055+.045*clamp((.36-p.y)/1.34,0.,1.));',
  '  w=smin(tw,sdC(p,vec3(0.,.44,-.2),vec3(0.,.44,.08),.11),.05);',
  '  vec3 q=p-vec3(0.,.44,.2); w=smin(w,blades(q,.66,.065,t*1.3),.03);',
  '  g=sdS(q,.1);',
  ' } else if(m==7){',  // Parcs eoliens: a farm on its island
  '  w=sdB(p-vec3(0.,-.52,0.),vec3(.88,.07,.88),.07);',
  '  vec2 id=clamp(floor(p.xz/.72),-1.,0.)+.5; vec3 q=p; q.xz-=id*.72;',
  '  w=min(w,sdC(q,vec3(0.,-.46,0.),vec3(0.,.1,0.),.04));',
  '  vec3 h=q-vec3(0.,.15,.06); float hub=sdS(h,.06); w=min(w,blades(h,.32,.032,t*1.6+id.x*1.7+id.y*2.3));',
  '  if(id.x>0.&&id.y>0.){g=hub;}else{w=min(w,hub);}',
  ' } else if(m==8){',  // Physique: two sliders
  '  w=sdC(p,vec3(-.72,.28,0.),vec3(.72,.28,0.),.06); w=min(w,sdC(p,vec3(-.72,-.28,0.),vec3(.72,-.28,0.),.06));',
  '  w=min(w,sdS(p-vec3(.28+.22*sin(t*.9),.28,0.),.21));',
  '  g=sdS(p-vec3(-.25+.22*sin(t*.9+2.),-.28,0.),.21);',
  ' } else if(m==9){',  // Sorties: a series of beads
  '  vec3 a=vec3(-.72,-.42+.05*sin(t*1.5),0.),b=vec3(-.24,.14+.05*sin(t*1.5+1.),0.),c=vec3(.22,-.16+.05*sin(t*1.5+2.),0.),d=vec3(.72,.46+.05*sin(t*1.5+3.),0.);',
  '  w=sdC(p,a,b,.055); w=min(w,sdC(p,b,c,.055)); w=min(w,sdC(p,c,d,.055));',
  '  w=min(w,sdS(p-a,.15)); w=min(w,sdS(p-b,.15)); w=min(w,sdS(p-c,.15)); g=sdS(p-d,.17);',
  ' } else if(m==10){',  // Fichiers WRF: a page of lines
  '  w=sdB(p,vec3(.5,.66,.1),.1);',
  '  for(int i=0;i<3;i++){float y=.3-float(i)*.3; w=min(w,sdC(p,vec3(-.02,y,.11),vec3(i==2?.14:.3,y,.11),.045)); if(i==0){g=sdS(p-vec3(-.25,y,.12),.075);}else{w=min(w,sdS(p-vec3(-.25,y,.11),.065));} }',
  ' } else if(m==11){',  // Resultats: a gauge
  '  vec3 q=p-vec3(0.,-.12,0.); w=sdArc(q,vec2(sin(2.1),cos(2.1)),.66,.13);',
  '  float a=.35*sin(t*.8)+.5; w=min(w,sdC(q,vec3(0.,0.,.06),vec3(sin(a)*.5,cos(a)*.5,.06),.06));',
  '  g=sdS(q-vec3(0.,0.,.06),.15);',
  ' } else if(m==12){',  // Explorateur: layers of the atmosphere
  '  for(int i=0;i<3;i++){float y=-.4+float(i)*.38+.035*sin(t*1.2+float(i)); vec3 q=p-vec3(0.,y,0.); q.xz*=R(.785); w=min(w,sdB(q,vec3(.52,.065,.52),.065));}',
  '  g=sdS(p-vec3(0.,.48+.035*sin(t*1.2+2.),0.),.1);',
  ' } else if(m==13){',  // Analyses du vent: a cloud and its gusts
  '  w=sdS(p-vec3(-.34,.12,0.),.3); w=smin(w,sdS(p-vec3(.04,.3,0.),.38),.12); w=smin(w,sdS(p-vec3(.42,.1,0.),.28),.12); w=smin(w,sdS(p-vec3(.02,.02,.04),.34),.12);',
  '  float s1=.12*sin(t*1.3); w=min(w,sdC(p,vec3(-.78+s1,-.42,.18),vec3(.22+s1,-.42,.18),.055));',
  '  float s2=.12*sin(t*1.3+1.6); w=min(w,sdC(p,vec3(-.42+s2,-.66,.1),vec3(.58+s2,-.66,.1),.055));',
  '  g=sdS(p-vec3(.33+s1,-.42,.18),.1);',
  ' } else if(m==14){',  // Exporter: a tray, an arrow that rises
  '  w=sdB(p-vec3(0.,-.6,0.),vec3(.66,.12,.46),.12);',
  '  float y=.08*sin(t*2.); vec3 q=p-vec3(0.,y,0.);',
  '  w=min(w,sdC(q,vec3(0.,-.32,0.),vec3(0.,.5,0.),.09)); w=min(w,sdC(q,vec3(-.3,.22,0.),vec3(0.,.52,0.),.09)); w=min(w,sdC(q,vec3(.3,.22,0.),vec3(0.,.52,0.),.09));',
  '  g=sdS(p-vec3(.42,-.52,.36),.1);',
  ' } else if(m==15){',  // Videos et rapports: a screen that records
  '  w=sdB(p-vec3(0.,.1,0.),vec3(.72,.5,.13),.13);',
  '  w=smin(w,sdC(p,vec3(0.,-.4,-.02),vec3(0.,-.66,-.02),.08),.05); w=smin(w,sdB(p-vec3(0.,-.72,-.02),vec3(.3,.05,.18),.05),.04);',
  '  g=sdS(p-vec3(0.,.1,.14),.16+.02*sin(t*3.));',
  ' } else if(m==16){',  // Aide: a bubble that speaks
  '  w=sdB(p-vec3(0.,.12,0.),vec3(.72,.48,.22),.22);',
  '  w=smin(w,sdC(p,vec3(-.32,-.22,0.),vec3(-.52,-.62,0.),.1),.1);',
  '  for(int i=0;i<3;i++){float x=-.28+float(i)*.28; float y=.12+.05*max(sin(t*4.-float(i)*.9),0.); if(i==1){g=sdS(p-vec3(x,y,.22),.09);}else{w=min(w,sdS(p-vec3(x,y,.22),.085));} }',
  ' } else {',  // Parametres: a gear that turns
  '  vec3 q=p; q.xy*=R(t*.4);',
  '  vec2 dd=vec2(length(q.xy)-.5,abs(q.z)-.09); w=min(max(dd.x,dd.y),0.)+length(max(dd,0.))-.08;',
  '  float an=atan(q.y,q.x); float sec=.7854; an=mod(an+sec*.5,sec)-sec*.5; vec2 rq=length(q.xy)*vec2(cos(an),sin(an));',
  '  w=smin(w,sdB(vec3(rq.x-.64,rq.y,q.z),vec3(.11,.09,.14),.06),.06);',
  '  g=sdS(p-vec3(0.,0.,.12),.17);',
  ' }',
  ' return w<g?vec2(w,0.):vec2(g,1.);',
  '}',
  'vec2 map(vec3 p){p.xz*=R(uRot.x);p.yz*=R(uRot.y);float s=uPop;vec2 h=scene(p/s);h.x*=s;return h;}',
  'vec3 nor(vec3 p){vec2 e=vec2(.0015,0.);return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x));}',
  'float ao(vec3 p,vec3 n){float o=0.,s=1.;for(int i=1;i<6;i++){float h=.045*float(i);o+=(h-map(p+n*h).x)*s;s*=.72;}return clamp(1.-1.8*o,0.,1.);}',
  'float sh(vec3 p,vec3 l){float r=1.,t=.03;for(int i=0;i<28;i++){float h=map(p+l*t).x;r=min(r,8.*h/t);t+=clamp(h,.02,.18);if(r<.01||t>3.)break;}return clamp(r,0.,1.);}',
  'vec3 shade(vec3 p,vec3 rd,float mat){vec3 n=nor(p);vec3 L=normalize(vec3(-.5,.8,.6));float d=dot(n,L);float wrap=clamp((d+.4)/1.4,0.,1.);',
  ' float s=sh(p+n*.006,L);float a=ao(p,n);',
  ' vec3 alb=mat>.5?vec3(.13,.6,.34):vec3(.965,.965,.975);',
  ' vec3 lit=mix(vec3(.6,.62,.72),vec3(1.03),wrap*mix(.6,1.,s));',
  ' vec3 col=alb*lit*(.5+.5*a);',
  ' float fr=pow(1.-clamp(dot(n,-rd),0.,1.),2.5);col+=fr*.16*vec3(.85,.9,1.);',
  ' float sp=pow(clamp(dot(reflect(rd,n),L),0.,1.),18.);col+=sp*(mat>.5?.35:.22)*s;',
  ' col*=.93+.07*n.y;return clamp(col,0.,1.);}',
  // Projets: a wind turbine of grains, the blades turning, a haze of green gas around it
  '#if MODEL==0',
  'float hs(float n){return fract(sin(n*12.9898+4.1414)*43758.5453);}',
  // A point of the model on the screen, turned, sized and seen as the other emblems; z its depth
  'vec3 toScreen(vec3 q){vec3 p=q*uPop*1.12;p.yz*=R(-uRot.y);p.xz*=R(-uRot.x);return vec3(p.xy*2.6/(3.4-p.z),p.z);}',
  'vec4 nebula(vec2 uv){',
  ' float t=uTime;float px=2./uRes.y;vec3 acc=vec3(0.);float al=0.;float haze=0.;',
  ' vec3 deep=vec3(.06,.4,.22),mid=vec3(.2,.77,.45),light=vec3(.65,.96,.78);',
  ' for(int i=0;i<150;i++){',
  '  float f=float(i);float r1=hs(f),r2=hs(f+31.7),r3=hs(f+63.1),r4=hs(f+97.3);vec3 q;float b=1.;',
  '  if(i<42){float y=-.98+1.34*(f+r1)/42.;float rad=.03+.035*clamp((.36-y)/1.34,0.,1.);float a=r2*6.2832;q=vec3(cos(a)*rad,y,sin(a)*rad)+(vec3(r3,r4,r1)-.5)*.025;}',  // tower
  '  else if(i<56){q=vec3(0.,.44,-.06)+(vec3(r1,r2,r3)-.5)*vec3(.17,.17,.34);}',  // nacelle
  '  else if(i<64){q=vec3(0.,.44,.2)+(vec3(r1,r2,r3)-.5)*.11;b=1.5;}',  // hub
  '  else if(i<130){float k=floor((f-64.)/22.);float u=(mod(f-64.,22.)+r1)/22.;float a=t*1.3+.35+k*2.0944;vec3 e=vec3(sin(a),cos(a),0.),sd=vec3(cos(a),-sin(a),0.);',
  '   q=vec3(0.,.44,.2)+e*(.08+.62*u)+sd*(r2-.5)*.06*(1.-.8*u)+vec3(0.,0.,(r3-.5)*.03);b=1.+.6*pow(max(0.,sin(t*1.7-u*6.+k*2.1)),8.);}',  // blades, a light running out along them
  '  else{float a=r1*6.2832;float rr=.2+.5*sqrt(r2);q=vec3(cos(a)*rr*.7,mix(-.95,.95,r3),sin(a)*rr*.45);b=.3;}',  // dust around
  '  vec3 s=toScreen(q);float d=length(uv-s.xy)/px;float sz=.9+1.1*r4;',
  '  float w=(exp(-d*d/(sz*sz))+.14*exp(-d*d/(sz*sz*6.)))*b*mix(.55,1.,clamp(.5+.6*s.z,0.,1.))*(.8+.2*sin(t*2.3+f*1.7));',
  '  acc+=mix(mid,light,r4*r4)*w;al+=w;haze+=exp(-d*d/196.)*b;',
  ' }',
  ' float ag=1.-exp(-al*1.6);vec3 cg=acc/max(al,1e-4);cg=mix(cg,vec3(.93,1.,.96),clamp((al-1.2)*.3,0.,.55))*ag;',
  ' float ah=.34*(1.-exp(-haze*.05));vec3 ch=deep*ah;',
  ' return vec4(cg+ch*(1.-ag),ag+ah*(1.-ag));',
  '}',
  '#endif',
  'void main(){vec2 uv=(gl_FragCoord.xy*2.-uRes)/uRes.y;',
  '#if MODEL==0',
  ' gl_FragColor=nebula(uv);}',
  '#else',
  ' vec3 ro=vec3(0.,0.,3.4);vec3 rd=normalize(vec3(uv,-2.6));',
  ' float t=0.;float dm=1e3;float tm=0.;vec2 h=vec2(1.,0.);bool hit=false;',
  ' for(int i=0;i<96;i++){vec3 p=ro+rd*t;h=map(p);if(h.x<dm){dm=h.x;tm=t;}if(h.x<.001){hit=true;break;}t+=h.x;if(t>6.)break;}',
  ' float px=2.2/uRes.y*tm/2.6;',
  ' if(hit){gl_FragColor=vec4(shade(ro+rd*t,rd,h.y),1.);return;}',
  ' float al=1.-smoothstep(0.,px,dm);if(al<=0.){gl_FragColor=vec4(0.);return;}',
  ' vec3 pp=ro+rd*tm;vec2 hh=map(pp);vec3 c=shade(pp,rd,hh.y);gl_FragColor=vec4(c*al,al);}',
  '#endif'
  ].join('\n');

// base views: yaw, pitch for each model
const EMBLEM_VIEW: number[][] = [[.5,.1],[.35,.15],[.45,.18],[.35,.12],[.42,.2],[.55,.5],[.6,.12],[.6,.42],[.35,.15],[.3,.12],[.38,.14],[.3,.1],[.5,.38],[.3,.12],[.45,.2],[.38,.14],[.32,.12],[.32,.16]];
export const EMBLEM_MODELS = ['projects','compute','observations','overview','data','domains','turbines','farms','physics','outputs','run','results','explorer','analyses','export','media','help','settings'];

interface Renderer {
  /** Where the program of `model` is (asked for at the first call); `mayWait`: where the browser
      cannot compile out of the page's way, whether the page may wait for it. */
  status: (model: number, mayWait: boolean) => "waiting" | "ready" | "failed";
  /** Draws `model`, whose program is ready. */
  draw: (model: number, time: number, yaw: number, pitch: number, pop: number) => void;
  /** Puts the image just drawn in the emblem's canvas. */
  put: (target: Target) => void;
  /** The kind of context the emblem's canvas takes. */
  kind: "bitmaprenderer" | "2d";
  /** Whether WebGL is drawn by the processor here. */
  software: boolean;
  /** How long the image just drawn took to be finished, in ms (a wait: for a few images only). */
  finish: () => number;
}
interface Target {
  canvas: HTMLCanvasElement;
  context: ImageBitmapRenderingContext | CanvasRenderingContext2D;
  seen: boolean;
  /** Its model's program is ready and its first image drawn. */
  ready: boolean;
}
interface Program {
  program: WebGLProgram;
  state: "waiting" | "ready" | "failed";
  u: Record<string, WebGLUniformLocation | null>;
}

/** The one context, made for the first emblem; null where WebGL is missing or lost. */
let renderer: Renderer | null | undefined;
const lost = new Set<() => void>();

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;
/** Where the shader picks its model; in each model's program, the model as a constant. */
const PICK = " int m=int(uModel+.5);";

function create(): Renderer | null {
  // A canvas out of the page (OffscreenCanvas, its images handed over without a copy), else an
  // ordinary one whose images are copied
  const bitmaps = typeof OffscreenCanvas !== "undefined" && "transferToImageBitmap" in OffscreenCanvas.prototype
    && typeof ImageBitmapRenderingContext !== "undefined";
  const make = () => {
    if (bitmaps) return new OffscreenCanvas(128, 128);
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    return c;
  };
  const options = { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: !bitmaps };
  // First without a "major performance caveat": refused where WebGL would be drawn by the processor
  let canvas = make();
  let gl = canvas.getContext("webgl", { ...options, failIfMajorPerformanceCaveat: true }) as WebGLRenderingContext | null;
  let software = false;
  if (!gl) {
    canvas = make();
    gl = canvas.getContext("webgl", options) as WebGLRenderingContext | null;
    software = true;
  }
  if (!gl) return null;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  if (SOFTWARE.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) software = true;
  const ctx = gl;
  const vertex = ctx.createShader(ctx.VERTEX_SHADER)!;
  ctx.shaderSource(vertex, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}");
  ctx.compileShader(vertex);
  const buf = ctx.createBuffer(); ctx.bindBuffer(ctx.ARRAY_BUFFER, buf);
  ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
  ctx.enableVertexAttribArray(0); ctx.vertexAttribPointer(0, 2, ctx.FLOAT, false, 0, 0);
  // Compiled out of the page's way where the browser can: the page never waits for a program
  const parallel = ctx.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
  const programs: Program[] = [];
  let used = -1;
  (canvas as EventTarget).addEventListener("webglcontextlost", () => {
    renderer = null;
    for (const tell of lost) tell();
  });
  let started = 0;
  return {
    kind: bitmaps ? "bitmaprenderer" : "2d",
    software,
    status(model, mayWait) {
      let p = programs[model];
      if (!p) {
        const fragment = ctx.createShader(ctx.FRAGMENT_SHADER)!;
        ctx.shaderSource(fragment, `#define MODEL ${model}\n` + EMBLEM_FS.replace(PICK, ` const int m=${model};`));
        ctx.compileShader(fragment);
        const program = ctx.createProgram()!;
        ctx.attachShader(program, vertex);
        ctx.attachShader(program, fragment);
        ctx.bindAttribLocation(program, 0, "a");
        ctx.linkProgram(program);
        p = programs[model] = { program, state: "waiting", u: {} };
      }
      if (p.state !== "waiting") return p.state;
      if (parallel ? !ctx.getProgramParameter(p.program, parallel.COMPLETION_STATUS_KHR) : !mayWait) return "waiting";
      if (!ctx.getProgramParameter(p.program, ctx.LINK_STATUS)) {
        p.state = "failed";
        return p.state;
      }
      for (const k of ["uRes", "uTime", "uRot", "uPop"]) p.u[k] = ctx.getUniformLocation(p.program, k);
      p.state = "ready";
      return p.state;
    },
    draw(model, time, yaw, pitch, pop) {
      started = performance.now();
      const { program, u } = programs[model];
      if (used !== model) { ctx.useProgram(program); used = model; }
      ctx.viewport(0, 0, canvas.width, canvas.height);
      const v = EMBLEM_VIEW[model];
      ctx.uniform2f(u.uRes, canvas.width, canvas.height);
      ctx.uniform1f(u.uTime, time);
      ctx.uniform2f(u.uRot, v[0] + yaw, v[1] + pitch);
      ctx.uniform1f(u.uPop, pop);
      ctx.drawArrays(ctx.TRIANGLES, 0, 3);
    },
    put(target) {
      if (canvas instanceof HTMLCanvasElement) {
        const c = target.context as CanvasRenderingContext2D;
        c.clearRect(0, 0, target.canvas.width, target.canvas.height);
        c.drawImage(canvas, 0, 0, target.canvas.width, target.canvas.height);
      } else {
        (target.context as ImageBitmapRenderingContext).transferFromImageBitmap(canvas.transferToImageBitmap());
      }
    },
    finish() {
      ctx.finish();
      return performance.now() - started;
    },
  };
}

/** Whether emblems can be drawn here (the context is made at the first call). */
export function emblemsDrawn(): boolean {
  if (renderer === undefined) {
    try {
      renderer = create();
    } catch {
      renderer = null;
    }
  }
  return renderer !== null;
}

// One state for the emblem shown, kept from page to page: a new model pops in (as in the mockup)
const st = { model: 0, yaw: 0, pitch: 0, vy: 0, vp: 0, tx: 0, ty: 0, inside: false, pop: 1, vpop: 0, t0: performance.now(), raf: 0, timer: 0 };
let target: Target | null = null;
let last = performance.now();
/** The time of the next image. */
let due = 0;
/** Slow machine: WebGL drawn by the processor, or images too long several times running. */
let slow = false;
let drawn = 0;
let late = 0;
let focused = document.hasFocus();

const REST = 1000 / 30;
const MOVING = 1000 / 60;
/** An image that takes longer than this to be finished is too long (several running: slow). */
const TOO_LONG = 10;
/** A program not ready after this (in ms, the window shown): the page's icon stays. */
const WAIT = 2000;

function copy(time: number) {
  if (!renderer || !target) return;
  renderer.draw(st.model, time, st.yaw, st.pitch, st.pop);
  // The time an image takes, measured on the first ones then now and then (it waits for the image)
  if (!slow && (drawn < 6 || drawn % 240 === 0)) {
    late = renderer.finish() > TOO_LONG ? late + 1 : 0;
    if (late >= 3) slow = true;
  }
  drawn++;
  renderer.put(target);
}

function schedule() {
  // Woken a little before the time, the image comes with the screen's next refresh
  const wait = due - performance.now() - 2;
  if (wait > 4) st.timer = window.setTimeout(() => { st.timer = 0; st.raf = requestAnimationFrame(frame); }, wait);
  else st.raf = requestAnimationFrame(frame);
}

/** A slow machine: the base view, one image, and no more. */
function still(time: number) {
  st.yaw = 0; st.pitch = 0; st.vy = 0; st.vp = 0; st.pop = 1; st.vpop = 0;
  copy(time);
}

function frame(now: number) {
  st.raf = 0;
  // Found slow while it moved (images too long): it stops in its base view
  if (slow) { still((now - st.t0) / 1000); return; }
  if (now < due - 3) { schedule(); return; }
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  const time = (now - st.t0) / 1000;
  // At rest the model swings slowly
  const idleYaw = st.inside ? 0 : .14 * Math.sin(time * .55), idlePitch = st.inside ? 0 : .05 * Math.sin(time * .4);
  const gy = st.inside ? st.tx * .75 : idleYaw, gp = st.inside ? -st.ty * .4 : idlePitch;
  // springs (stiff, well damped)
  st.vy += ((gy - st.yaw) * 90 - st.vy * 14) * dt; st.yaw += st.vy * dt;
  st.vp += ((gp - st.pitch) * 90 - st.vp * 14) * dt; st.pitch += st.vp * dt;
  st.vpop += ((1 - st.pop) * 160 - st.vpop * 12) * dt; st.pop += st.vpop * dt;
  const popping = Math.abs(1 - st.pop) > .002 || Math.abs(st.vpop) > .02;
  const moving = st.inside || popping || Math.abs(gy - st.yaw) > .02 || Math.abs(gp - st.pitch) > .02;
  copy(time);
  due = now + (moving ? MOVING : REST);
  schedule();
}

/** The loop turns only for an emblem in view, in a window shown and in front, nothing open over it,
    without reduced motion, on a machine that is not slow. */
function run() {
  const go = !!renderer && !!target?.seen && target.ready && !document.hidden && focused && !covered() && !prefersReducedMotion() && !slow;
  if (go && !st.raf && !st.timer) {
    last = performance.now();
    due = 0;
    st.raf = requestAnimationFrame(frame);
  } else if (!go) {
    cancelAnimationFrame(st.raf);
    clearTimeout(st.timer);
    st.raf = 0;
    st.timer = 0;
  }
}
document.addEventListener("visibilitychange", run);
new MutationObserver(run).observe(document.documentElement, { attributes: true, attributeFilter: COVERS });
window.addEventListener("focus", () => { focused = true; run(); });
window.addEventListener("blur", () => { focused = false; run(); });

/** Shows the emblem of `model` in `canvas` (the latest one shown wins); `onLost` is told if the
    context goes, `onReady` when its first image is drawn (`atOnce`: at this call, its program was
    ready). Returns what follows the pointer and what lets the canvas go. */
export function showEmblem(canvas: HTMLCanvasElement, model: string, onLost: () => void, onReady: (atOnce: boolean) => void) {
  const context = !emblemsDrawn() ? null : renderer!.kind === "2d" ? canvas.getContext("2d") : canvas.getContext("bitmaprenderer");
  if (!renderer || !context) {
    onLost();
    return { pointer: () => undefined, release: () => undefined };
  }
  if (renderer.software) slow = true;
  let i = EMBLEM_MODELS.indexOf(model); if (i < 0) i = 0;
  const mine: Target = { canvas, context, seen: false, ready: false };
  target = mine;
  lost.add(onLost);
  // Its first image, once its model's program is ready
  const begin = (atOnce: boolean) => {
    mine.ready = true;
    if (i !== st.model) { st.model = i; st.pop = slow ? 1 : .72; st.vpop = 0; }
    if (prefersReducedMotion() || slow) {
      // One still image: the base view, no swing, no pop
      still(0);
    } else {
      // The first image at once, before the loop's first frame
      copy((performance.now() - st.t0) / 1000);
    }
    onReady(atOnce);
    run();
  };
  // Until then, asked again every 32 ms, for 2 s at most while the window is shown
  let poll = 0;
  let waited = 0;
  let before = performance.now();
  const wait = () => {
    poll = 0;
    if (target !== mine || !renderer) return;
    const now = performance.now();
    if (!document.hidden) waited += now - before;
    before = now;
    const state = renderer.status(i, true);
    if (state === "ready") begin(false);
    else if (state === "waiting" && waited < WAIT) poll = window.setTimeout(wait, 32);
  };
  if (renderer.status(i, false) === "ready") begin(true);
  else poll = window.setTimeout(wait, 32);
  const watch = new IntersectionObserver((entries) => {
    mine.seen = entries[entries.length - 1].isIntersecting;
    if (target === mine) run();
  });
  watch.observe(canvas);
  return {
    pointer(x: number, y: number, inside: boolean) {
      st.tx = x; st.ty = y; st.inside = inside;
      if (target === mine) run();
    },
    release() {
      clearTimeout(poll);
      watch.disconnect();
      lost.delete(onLost);
      if (target === mine) {
        target = null;
        st.inside = false;
        run();
      }
    },
  };
}
