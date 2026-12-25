'use strict';
{
/* ───────── 小工具 ───────── */
const $ = s => document.querySelector(s);
const tag = $('#tag'), card = $('#card'), sayEl = $('#say'), acts = $('#acts'), sheet = $('#sheet');
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const cut = (s, n) => [...String(s || '').trim()].slice(0, n).join('');
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

/* ───────── 专属链接：?k=… 里装着 [送给谁, 你是谁, 想说的话] ───────── */
const who = { to: '', from: '', msg: '' };
try {
  const q = new URLSearchParams(location.search), k = q.get('k');
  if (k) {
    const bin = atob(k.replace(/-/g, '+').replace(/_/g, '/'));
    const a = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
    who.to = a[0]; who.from = a[1]; who.msg = a[2];
  } else { who.to = q.get('to'); who.from = q.get('from'); who.msg = q.get('m'); }
} catch { /* 链接被截断就当没写名字 */ }
who.to = cut(who.to, 12); who.from = cut(who.from, 12); who.msg = cut(who.msg, 40);
const framed = (() => { try { return self !== top; } catch { return true; } })();
const linkFor = w => {
  const bytes = new TextEncoder().encode(JSON.stringify([w.to, w.from, w.msg]));
  const k = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return location.origin + location.pathname + (w.to || w.from || w.msg ? '?k=' + k : '');
};

/* ───────── WebGL ───────── */
const canvas = $('#c');
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
if (!gl) document.body.classList.add('nogl');
else {

const program = (vs, fs) => {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, '#version 300 es\nprecision highp float;precision highp int;\n' + src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s), src.split('\n').map((l, i) => i + 3 + ' ' + l).join('\n'));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, name); }
  return { p, u };
};

/* 一股毛线的样子：三股拧在一起，带细绒 */
const WOOL = `
uniform sampler2D uFib;
vec3 wool(inout vec3 N, vec3 T, vec3 base, float s, float a){
  float q = s*.30 + a*.4775;
  float f = fract(q), e = f*2.-1.;
  float ridge = 1.-pow(abs(e),2.4);
  float fib = texture(uFib, vec2(s*.05 + floor(q)*.37, q*.9)).r;
  float fine = texture(uFib, vec2(s*.21 + .3, q*2.7 + a*.2)).r;
  vec3 B = cross(T,N);
  N = normalize(N + normalize(T*.30 + B*.4775)*(e*.62 + (fib-.5)*.7));
  return base*(.50+.50*ridge)*(.60+.62*fib+.22*fine);
}
vec3 tone(vec3 c){ return pow(1.-exp(-max(c,0.)*1.32), vec3(.4545)); }
vec3 indoor(vec3 col, vec3 base, vec3 N){
  float d = dot(N, normalize(vec3(-.52,.60,.62)));
  float w = clamp(d*.66+.34,0.,1.); w*=w*.5+.5;
  return col*(w*vec3(2.05,1.86,1.56)+vec3(.15,.19,.22)) + base*pow(1.-max(N.z,0.),3.)*.20;
}`;

/* ───────── 毛衣：每一针都是真的线圈 ───────── */
const KNIT_POS = `
uniform vec2 uRes, uSt, uOrg; uniform ivec2 uGrid; uniform int uC0;
uniform float uCut, uTime, uCalm; uniform vec4 uTug, uPoke[6];
uniform sampler2D uCol;
const float A=.235, H=.93, D=.30;
float order(int r,int c){
  if(r==0) return c<=uC0 ? float(uC0-c) : float(uC0+1+c);
  return float(uC0+1+(r-1)*uGrid.x + ((r&1)==1 ? c : uGrid.x-1-c));
}
/* 线圈中心线上的一点，y 向上，单位是屏幕像素 */
void place(int r,int c,float th,out vec3 P,out vec3 T,out float open,out float wave){
  vec3 p = vec3(th/6.2831853 + A*sin(2.*th), -H*cos(th), -D*cos(2.*th));
  vec3 d = vec3(.15915 + 2.*A*cos(2.*th), H*sin(th), 2.*D*sin(2.*th));
  P = vec3((float(c)+p.x)*uSt.x+uOrg.x, (-float(r)-.5+p.y)*uSt.y-uOrg.y, p.z*uSt.x);
  T = normalize(vec3(d.x*uSt.x, d.y*uSt.y, d.z*uSt.x));
  float age = r==0 ? 200. : uCut-order(r-1,c);
  open = 0.;
  if(age>0.){
    float e = exp(-age/(float(uGrid.x)*.42)), up = smoothstep(-.1,1.,-cos(th));
    open = up;
    P.y += up*uSt.y*(.30*sin(age*.55)*e*uCalm - .10);
    P.x += up*uSt.x*.22*sin(age*.41+float(c))*e*uCalm;
    P.z += up*uSt.x*(.25+.4*e);
  }
  P.x += sin(uTime*.7+P.y*.007)*1.2; P.y += sin(uTime*.55+P.x*.009)*1.0;
  vec2 v = P.xy-uTug.xy; float s = uSt.x*4.2;
  P.xy += uTug.zw*exp(-dot(v,v)/(2.*s*s));
  wave = 0.;
  for(int i=0;i<6;i++){
    float g = uTime-uPoke[i].z; if(g<0.||g>1.5) continue;
    vec2 k = P.xy-uPoke[i].xy; float l = length(k)+.001, x = (l-g*430.)/46.;
    float w = exp(-x*x)*exp(-g*2.6)*uPoke[i].w;
    wave += w; P.xy += k/l*w*uSt.x*.62; P.z += w*uSt.x*1.2;
  }
}`;
const knit = program(`
layout(location=0) in vec2 aTA;
${KNIT_POS}
out vec3 vN,vT,vC; out vec4 vD;
void main(){
  int c = gl_InstanceID%uGrid.x, r = gl_InstanceID/uGrid.x;
  float f = clamp(uCut-order(r,c),0.,1.);
  if(f>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec3 P,T; float open,wave; place(r,c,aTA.x*6.2831853,P,T,open,wave);
  float R = uSt.x*.262*(1.-.35*f);
  P.xy = mix(P.xy, uTug.xy, f*f*.8);
  vec3 S = normalize(cross(T,vec3(0,0,1))+vec3(1e-5,0,0)), F = cross(S,T);
  float a = aTA.y*1.72;
  vN = S*sin(a)+F*cos(a); vT = T;
  vec4 k = texelFetch(uCol, ivec2(c,r),0);
  vC = pow(k.rgb,vec3(2.2))*(.93+.14*k.a);
  float z = P.z/uSt.x;
  float ao = mix(.20,1.,smoothstep(-.30,.26,z+vN.z*.10+open*.3));
  float fold = 1.+.17*sin(P.x*.0105+sin(P.y*.0062+uTime*.10)*1.5)+.09*sin(P.x*.023-P.y*.011);
  vD = vec4((aTA.x+float(c))*11.2, a, ao*fold*(1.+wave*.5), 0.);
  P += vN*R;
  gl_Position = vec4(P.x/uRes.x*2.-1., 1.+P.y/uRes.y*2., -P.z/400., 1.);
}`, `
in vec3 vN,vT,vC; in vec4 vD; uniform vec2 uPx; out vec4 o;
${WOOL}
void main(){
  vec3 N=normalize(vN), T=normalize(vT);
  vec3 col = wool(N,T,vC,vD.x,vD.y);
  vec3 c = indoor(col,vC,N)*vD.z;
  vec2 q = gl_FragCoord.xy/uPx-.5; q.y-=.10;
  c *= 1.12-.62*dot(q,q)*1.6;
  o = vec4(tone(c),1.);
}`);
/* 绒毛：每针两根翘出来的细毛 */
const hair = program(`
layout(location=0) in vec2 aTA;
${KNIT_POS}
out vec3 vC; out float vA;
float h(float n){ return fract(sin(n*12.9898)*43758.5453); }
void main(){
  int k = gl_InstanceID/2, c = k%uGrid.x, r = k/uGrid.x; float id=float(gl_InstanceID);
  if(uCut-order(r,c)>0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  vec3 P,T; float open,wave; place(r,c,(.15+.7*h(id))*6.2831853,P,T,open,wave);
  float a = h(id+.31)*6.2831853, L = uSt.x*(.5+1.1*h(id+.77)), t = aTA.x;
  float b = a+(h(id+.13)-.5)*3.2*t;
  vec2 d = vec2(cos(b),sin(b));
  P.xy += d*L*t + vec2(-d.y,d.x)*aTA.y*max(.34,uSt.x*.022)*(1.-.6*t);
  vC = pow(texelFetch(uCol,ivec2(c,r),0).rgb,vec3(2.2)); vA = (1.-t*t)*.42;
  gl_Position = vec4(P.x/uRes.x*2.-1., 1.+P.y/uRes.y*2., -(P.z+uSt.x*.5)/400., 1.);
}`, `
in vec3 vC; in float vA; out vec4 o;
void main(){ o = vec4(pow(vC*1.35+.07,vec3(.4545)),vA); }`);

/* ───────── 线：线头、线团、树、字，都是这一根 ───────── */
const CAM = `
uniform vec2 uRes,uC; uniform float uK,uD,uHc;
vec4 cam(vec3 P){
  float w=(uD-P.z)/uD;
  return vec4((2.*uC.x/uRes.x-1.)*w+2.*uK*P.x/uRes.x, (1.-2.*uC.y/uRes.y)*w+2.*uK*(P.y-uHc)/uRes.y, w*1.0202-.10101, w);
}`;
const yarn = program(`
layout(location=0) in vec2 aC;
layout(location=1) in vec4 p0; layout(location=2) in vec4 p1; layout(location=3) in vec4 p2; layout(location=4) in vec4 p3;
layout(location=5) in vec4 c1; layout(location=6) in vec4 c2; layout(location=7) in vec4 g1; layout(location=8) in vec4 g2;
uniform int uMode;
${CAM}
out vec3 vN,vT,vC,vG; out vec2 vS; out float vR;
void main(){
  vec4 P = mix(p1,p2,aC.x);
  vec3 T = normalize((aC.x<.5 ? p2.xyz-p0.xyz : p3.xyz-p1.xyz)+vec3(1e-6,2e-6,0.));
  vec3 V = uMode==0 ? normalize(vec3(0.,uHc,uD)-P.xyz) : vec3(0,0,1);
  vec3 S = normalize(cross(T,V)+vec3(1e-6,0.,1e-6)), F = cross(S,T);
  float a = aC.y*1.68;
  if(uMode==2){ P.w*=2.3; P.xyz += vec3(5.,-9.,0.); }
  vN = S*sin(a)+F*cos(a); vT = T; vS = vec2(mix(c1.w,c2.w,aC.x), uMode==2 ? aC.y : a);
  vC = mix(c1.rgb,c2.rgb,aC.x); vG = mix(g1.rgb,g2.rgb,aC.x); vR = mix(g1.w,g2.w,aC.x);
  vec3 W = P.xyz + (uMode==2 ? S*aC.y : vN)*P.w;
  gl_Position = uMode==0 ? cam(W) : vec4(W.x/uRes.x*2.-1., 1.+W.y/uRes.y*2., -W.z/400., 1.);
}`, `
in vec3 vN,vT,vC,vG; in vec2 vS; in float vR; uniform int uMode; uniform float uIn; out vec4 o;
${WOOL}
void main(){
  if(uMode==2){ o=vec4(.0,.02,.01,.46*pow(max(0.,1.-vS.y*vS.y),1.4)); return; }
  vec3 N=normalize(vN),T=normalize(vT);
  vec3 col = wool(N,T,vC,vS.x,vS.y);
  vec3 warm = indoor(col,vC,N);
  if(uMode==1){ o=vec4(tone(warm),1.); return; }
  float m = clamp(dot(N,normalize(vec3(-.45,.72,.50)))*.6+.4,0.,1.);
  vec3 night = col*(m*m*vec3(.62,.80,1.12)*.78 + vec3(.07,.10,.16)) + vC*vec3(.6,.8,1.1)*pow(1.-max(N.z,0.),2.5)*.10;
  night += col*vG*(.62+.5*max(N.z,0.)) + vC*vR;
  o = vec4(tone(mix(night,warm,uIn)),1.);
}`);

/* ───────── 雪夜 ───────── */
const night = program(`
void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }`, `
uniform vec2 uRes,uC,uPx; uniform float uK,uD,uHc,uLit,uTime; uniform vec4 uBall; out vec4 o;
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float pine(vec2 p,float s,float a){ // 一排松树：每层下宽上窄
  float m=0., i=floor(p.x);
  for(float k=-1.;k<2.;k++){ float j=i+k, e=h(vec2(j,s)); if(e<.22) continue;
    float y=p.y/(.60+.95*e), x=abs(p.x-j-.5-(h(vec2(j,s+3.))-.5)*.7);
    if(y<1.&&y>-.4) m=max(m,smoothstep(-a,a,(1.-y)*(.22+.12*e)*(.66+.50*(1.-fract(y*4.6+e)))-x)); }
  return m; }
vec4 house(vec2 p,float a){ // 远处亮着窗的小屋
  float body=smoothstep(a,-a,abs(p.x)-.40)*smoothstep(a,-a,p.y-.42)*step(-.2,p.y);
  float roof=smoothstep(a,-a,abs(p.x)-.58*(1.-(p.y-.36)/.46))*smoothstep(-a,a,p.y-.36);
  float win=smoothstep(a,-a,max(abs(abs(p.x)-.19)-.085,abs(p.y-.20)-.10));
  vec3 c=mix(vec3(.022,.032,.052),vec3(.20,.29,.42),roof); return vec4(mix(c,vec3(1.7,.78,.24),win*(1.-roof)),max(body,roof)); }
void main(){
  vec2 p = vec2(gl_FragCoord.x, uPx.y-gl_FragCoord.y)*uRes/uPx;
  float y = (uC.y-p.y)/uRes.y; vec3 c;
  float x = (p.x-uC.x)/uK;
  if(y>0.){
    c = mix(vec3(.050,.105,.185),vec3(.006,.017,.045),smoothstep(0.,.55,y));
    c += vec3(.05,.07,.09)*exp(-y*13.);
    vec2 g=p/38., i=floor(g); float s=h(i);
    vec2 q=fract(g)-vec2(h(i+3.),h(i+9.))*.8-.1;
    c += vec3(.75,.85,1.)*step(.62,s)*exp(-dot(q,q)*(900.-500.*s))*(.35+.65*sin(uTime*(.6+s)+s*40.)*.5+.35)*smoothstep(.06,.25,y);
    float px=1./uK, Y=(uC.y-p.y)/uK;
    float hill=.17+.11*sin(x*.9+.6)+.06*sin(x*2.1), low=.055+.05*sin(x*1.3+3.4)+.02*sin(x*3.1);
    float m=pine(vec2(x*7.+20.,(Y-hill+.02)*7.),1.,px*7.);
    c=mix(c,vec3(.034,.070,.115),m*.92);
    vec3 far=mix(vec3(.075,.125,.200),vec3(.125,.190,.285),smoothstep(-.16,.0,Y-hill));
    c=mix(c,far,smoothstep(-px,px,hill-Y));
    for(int i=0;i<5;i++){ float hx=float(i)*1.13-2.42+.22*sin(float(i)*5.), hy=.055+.05*sin(hx*1.3+3.4)+.02*sin(hx*3.1), w=.17+.05*sin(float(i)*3.);
      vec4 k=house(vec2(x-hx,Y-hy+.012)/w,px/w); c=mix(c,k.rgb,k.a); c+=vec3(1.,.48,.14)*.16*exp(-dot(vec2(x-hx,Y-hy-.03),vec2(x-hx,Y-hy-.03))*70.); }
    float nr=pine(vec2(x*3.1+5.3,(Y-low+.02)*3.1),2.,px*3.1)*smoothstep(.62,.80,abs(x-.05));
    c=mix(c,vec3(.012,.030,.052),nr);
    c=mix(c,mix(vec3(.105,.170,.265),vec3(.165,.245,.360),smoothstep(-.10,.0,Y-low)),smoothstep(-px,px,low-Y));
    c += vec3(1.,.55,.22)*uLit*.10*exp(-(x*x*.9+pow((p.y-uC.y+uK*.6)/uK,2.)*.7));
  } else {
    float sc = max((p.y-uC.y)/(uK*uHc),.02), Z = uD-uD/sc, X=(p.x-uC.x)/(uK*sc);
    vec2 w=vec2(X,Z);
    float e=.10, fd=1./(1.+max(-Z,0.)*.55), b=n(w*.62+3.)*.72+n(w*1.45)*.28;
    float bx=n((w+vec2(e,0.))*.62+3.)*.72+n((w+vec2(e,0.))*1.45)*.28, bz=n((w+vec2(0.,e))*.62+3.)*.72+n((w+vec2(0.,e))*1.45)*.28;
    vec3 N=normalize(vec3((b-bx)/e*.62*fd,1.,(b-bz)/e*.62*fd));
    float m=clamp(dot(N,normalize(vec3(-.62,.42,.30))),0.,1.);
    c = mix(vec3(.082,.135,.235),vec3(.285,.390,.555),smoothstep(.12,.82,m))*(.94+.10*n(w*vec2(46.,40.))*smoothstep(.9,2.2,sc));
    c = mix(c,vec3(.105,.170,.265),smoothstep(1.5,15.,-Z));
    float r=length(w*vec2(1.,1.15));
    vec3 L=normalize(vec3(-X,1.1,-Z));
    c += vec3(1.,.50,.20)*uLit*(.72*exp(-r*r*.42)+.16*exp(-r*.7))*(.35+.8*max(dot(N,L),0.));
    c *= 1.-.55*uLit*smoothstep(1.02,.35,r);
    float bd=length((w-uBall.xy)*vec2(1.,1.5))/max(uBall.z,.001);
    c *= 1.-.72*uBall.w*smoothstep(1.35,.25,bd);
    vec2 g=p/17., t=floor(g); float k=h(t+.5); vec2 q=(fract(g)-vec2(h(t+3.),h(t+8.))*.7-.15)*17.; // 雪面上的闪光
    c += (vec3(.7,.85,1.)+vec3(1.4,.7,.25)*uLit*exp(-r*r*.5))*step(.60,k)*exp(-dot(q,q)*1.6)*pow(.5+.5*sin(uTime*1.5+k*900.),10.)*1.3;
  }
  vec2 v=p/uRes-.5; c*=1.-.55*dot(v,v);
  c += (h(gl_FragCoord.xy)-.5)*.004;
  o=vec4(pow(1.-exp(-max(c,0.)*1.55),vec3(.4545)),1.);
}`);
const snow = program(`
layout(location=0) in vec4 aS; uniform float uTime,uDpr,uAmt; ${CAM}
out float vA;
void main(){
  float f=.34+.42*aS.w;
  vec3 P=vec3((aS.x-.5)*11., mod(aS.y*7.-uTime*f,7.)-.6, aS.z*10.-5.2);
  P.x+=sin(uTime*.6+aS.w*40.)*.16+sin(uTime*.23+aS.y*20.)*.3;
  vec4 c=cam(P); gl_Position=c;
  float s=uK*.030*(.45+.75*aS.w)/c.w; gl_PointSize=clamp(s,1.2,34.)*uDpr;
  vA=uAmt*step(aS.x*0.+fract(aS.w*7.3),uAmt)*clamp(5./s,.16,.88)*smoothstep(-.02,.2,P.y);
}`, `
in float vA; out vec4 o;
void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; o=vec4(.86,.92,1.,vA*smoothstep(1.,.15,r)); }`);
const bulb = program(`
layout(location=0) in vec2 aQ; layout(location=1) in vec4 aP; layout(location=2) in vec4 aK; ${CAM}
out vec2 vQ; out vec4 vK; out float vB;
void main(){ vB=step(aP.w,.4); vec3 V=normalize(vec3(0.,uHc,uD)-aP.xyz); vec4 c=cam(aP.xyz+V*.07);
  c.xy+=aQ*aP.w*uK*2./uRes; gl_Position=c; vQ=aQ; vK=aK; }`, `
in vec2 vQ; in vec4 vK; in float vB; out vec4 o;
void main(){ float r=length(vQ); if(r>1.) discard;
  float core=smoothstep(.17,.11,r)*vB, halo=pow(1.-r,3.2)*.42;
  vec3 c=vK.rgb*halo+mix(vK.rgb,vec3(1.,.95,.84),.72)*core*1.15;
  o=vec4(c*vK.w,core*vK.w); }`);

/* 毛的纹理：横向拉长的噪点 */
const fib = gl.createTexture();
{
  const S = 256, a = new Float32Array(S * S), out = new Uint8Array(S * S);
  for (let y = 0; y < S; y++) {
    const line = Array.from({ length: S }, rnd);
    let sum = 0; const w = 13;
    for (let i = 0; i < w; i++) sum += line[i];
    for (let x = 0; x < S; x++) { a[y * S + x] = sum / w * .72 + line[x] * .28; sum += line[(x + w) % S] - line[x]; }
  }
  for (let i = 0; i < a.length; i++) out[i] = clamp((a[i] - .5) * 2.5 + .5) * 255;
  gl.bindTexture(gl.TEXTURE_2D, fib);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, S, S, 0, gl.RED, gl.UNSIGNED_BYTE, out);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
}

/* 几何：半根管子（背面看不见，不画） */
const strip = (nt, na) => {
  const v = [], ix = [];
  for (let i = 0; i <= nt; i++) for (let j = 0; j <= na; j++) v.push(i / nt, j / na * 2 - 1);
  for (let i = 0; i < nt; i++) for (let j = 0; j < na; j++) { const k = i * (na + 1) + j; ix.push(k, k + 1, k + na + 1, k + 1, k + na + 2, k + na + 1); }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
  return { vao, n: ix.length };
};
const loopG = strip(16, 4), loopS = strip(12, 4), hairG = strip(4, 1), segG = strip(1, 6), quadG = strip(1, 1);
{ // 灯泡要的是 -1..1 的方片
  gl.bindVertexArray(quadG.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
}
const emptyV = gl.createVertexArray();
const FLAKES = 620, snowV = gl.createVertexArray();
gl.bindVertexArray(snowV);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: FLAKES * 4 }, rnd), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);

/* 一段一段的线：每点 12 个数 = xyz 粗细 | rgb 沿线距离 | 灯光 rgb 自发光 */
const PF = 12;
class Line {
  constructor(cap) { this.a = new Float32Array((cap + 2) * PF); this.n = 0; this.cap = cap; }
  clear() { this.n = 0; return this; }
  add(x, y, z, r, cr, cg, cb, s, gr = 0, gg = 0, gb = 0, e = 0) {
    if (this.n >= this.cap) return;
    const a = this.a, o = ++this.n * PF;
    a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = r; a[o + 4] = cr; a[o + 5] = cg; a[o + 6] = cb; a[o + 7] = s;
    a[o + 8] = gr; a[o + 9] = gg; a[o + 10] = gb; a[o + 11] = e;
  }
}
const segB = gl.createBuffer();
gl.bindVertexArray(segG.vao);
for (let i = 1; i < 9; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }
const drawLine = L => {
  if (L.n < 2) return;
  const a = L.a, P = PF, n = L.n;
  for (let k = 0; k < P; k++) { a[k] = a[P + k]; a[(n + 1) * P + k] = a[n * P + k]; }
  for (let k = 0; k < 3; k++) { a[k] = 2 * a[P + k] - a[2 * P + k]; a[(n + 1) * P + k] = 2 * a[n * P + k] - a[(n - 1) * P + k]; }
  gl.bindVertexArray(segG.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, segB);
  gl.bufferData(gl.ARRAY_BUFFER, a.subarray(0, (n + 2) * P), gl.DYNAMIC_DRAW);
  const st = P * 4, at = (i, pt, off) => gl.vertexAttribPointer(i, 4, gl.FLOAT, false, st, pt * st + off * 4);
  at(1, 0, 0); at(2, 1, 0); at(3, 2, 0); at(4, 3, 0); at(5, 1, 4); at(6, 2, 4); at(7, 1, 8); at(8, 2, 8);
  gl.drawElementsInstanced(gl.TRIANGLES, segG.n, gl.UNSIGNED_SHORT, 0, n - 1);
};

/* ───────── 花样 ───────── */
const PAL = { g: [27, 74, 55], d: [18, 52, 40], c: [241, 231, 207], r: [176, 34, 42], y: [222, 160, 44] };
const DEER = `
.........#...#....
.......#.#...#.#..
.......#.##.##.#..
.......###...###..
.........#...#....
.........##.##....
..........###.....
.........######...
..........######..
..........#####o..
.........#####....
.#......#####.....
.############.....
#############.....
.############.....
.############.....
.###########......
.###....####......
.##.#....#.##.....
.#..#....#..#.....
.#..#....#..#.....
.#..#....#..#.....
##.##...##.##.....`;
const FLAKE = `
......#......
......#......
....#.#.#....
.#...###...#.
..##..#..##..
..##..#..##..
....#.#.#....
.#...###...#.
#############
.#...###...#.
....#.#.#....
..##..#..##..
..##..#..##..
.#...###...#.
....#.#.#....
......#......
......#......`;
const TREE = `
.....y.....
.....#.....
....###....
....###....
...#####...
....###....
...#####...
..#######..
...#####...
..#######..
.#########.
..#######..
.#########.
###########
.....r.....
.....r.....`;
const HEART = `
.##.##.
#######
#######
.#####.
.#####.
..###..
...#...`;
const art = s => s.trim().split('\n');

let W = 1, H = 1, dpr = 1, cols = 36, rows = 80, sw = 10, sh = 8, c0 = 20, total = 1, orgX = 0;
let grid, colTex = gl.createTexture(), yarnCol;
const cellAt = o => {
  o = clamp(o, 0, total - .001);
  if (o < c0 + 1) return [0, c0 - o];
  const q = o - c0 - 1, r = 1 + Math.floor(q / cols), k = q - (r - 1) * cols;
  return [r, r & 1 ? k : cols - 1 - k];
};
const anchor = o => { const [r, c] = cellAt(o); return [(c + .5) * sw + orgX, (r + .1) * sh]; };

const FACE = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Noto Sans SC",sans-serif';
const han = c => c.charCodeAt(0) > 0x2e7f;
const pen = document.createElement('canvas').getContext('2d');
const emW = t => { pen.font = '600 100px ' + FACE; return pen.measureText(t).width / 100; };
const cells = t => [...t].reduce((n, c) => n + (han(c) ? 14 : 6.3), 4); // 一个汉字至少要 14 针宽才看得清
const nameLines = (s, fit) => {
  s = cut(s, 12); if (!s) return [];
  const a = [...s], sp = s.indexOf(' ');
  if (cells(s) <= fit || (sp < 0 && a.filter(han).length <= 3)) return [s];
  if (sp > 0) return [s.slice(0, sp), s.slice(sp + 1)];
  const m = Math.ceil(a.length / 2); return [a.slice(0, m).join(''), a.slice(m).join('')];
};
/* 把字变成针数：每一针占多少墨，就配多浓的线 */
const inkOf = (text, w, h, em) => {
  const S = 10, cv = document.createElement('canvas'); cv.width = w * S; cv.height = Math.round(h * S * sh / sw);
  const x = cv.getContext('2d', { willReadFrequently: true }); x.font = '600 ' + em * S + 'px ' + FACE;
  x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff';
  const m = x.measureText(text), up = m.actualBoundingBoxAscent, dn = m.actualBoundingBoxDescent;
  x.fillText(text, cv.width / 2, cv.height / 2 + (up - dn) / 2);
  const d = x.getImageData(0, 0, cv.width, cv.height).data, out = new Float32Array(w * h), ch = cv.height / h;
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    let s = 0, n = 0;
    for (let yy = Math.floor(r * ch); yy < (r + 1) * ch - .01; yy++) for (let xx = c * S; xx < (c + 1) * S; xx++) { s += d[(yy * cv.width + xx) * 4 + 3]; n++; }
    out[r * w + c] = smooth(.16, .74, s / n / 255);
  }
  return out;
};

const design = name => {
  const px = new Uint8Array(cols * rows * 4);
  const set = (r, c, k, m = 1) => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return;
    const o = (r * cols + c) * 4, v = typeof k === 'string' ? PAL[k] : k;
    for (let i = 0; i < 3; i++) px[o + i] = Math.round(lerp(px[o + i], v[i], m));
  };
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { set(r, c, 'g'); px[(r * cols + c) * 4 + 3] = rnd() * 255; }
  const mid = (cols - 1) / 2;
  const row = (r, k) => { for (let c = 0; c < cols; c++) set(r, c, k); };
  const dots = (r, k, p = 4, o = 0) => { for (let c = 0; c < cols; c++) if (((Math.round(c - mid + 400) + o) % p) === 0) set(r, c, k); };
  const zig = (r, k, p = 6) => { for (let c = 0; c < cols; c++) set(r + Math.abs((Math.round(c - mid + 600) % p) - p / 2), c, k); };
  const stamp = (src, r, cx, k, flip) => {
    const a = art(src), w = a.reduce((m, l) => Math.max(m, l.length), 0);
    a.forEach((l, i) => { for (let j = 0; j < w; j++) { const h = l[flip ? w - 1 - j : j]; if (h && h !== '.') set(r + i, Math.round(cx - w / 2 + .5) + j, h === '#' ? k : h === 'o' ? 'r' : h); } });
  };
  const repeat = (src, r, gap, k, off = 0) => { for (let i = -12; i <= 12; i++) stamp(src, r, mid + (i + off) * gap, k); };

  const lines = nameLines(name, cols), em = lines.length ? Math.min(16.5, (cols - 3) / Math.max(...lines.map(emW))) : 0;
  const lh = Math.round(em * (lines.some(l => [...l].some(han)) ? .99 : .90) / .79), inner = lines.length ? lines.length * lh + (lines.length - 1) * 2 + 4 : 0;
  const nameH = lines.length ? inner + 6 : 0, deer = rows > 24 + nameH, deerH = deer ? 23 : -3, core = deerH + 4 + (nameH || 21);
  const top = Math.max(2, Math.round((rows - core) * .46));
  design.hang = deer ? (top + 13.5) * sh : H * .36; // 吊牌正好垂在两只鹿中间
  // 一对驯鹿
  if (deer) for (let i = -6; i <= 6; i++) { const cx = mid + (i + .5) * 18; stamp(DEER, top, cx, 'c', i >= 0 ? i % 2 === 0 : i % 2 !== 0 ? false : true); }
  let r = top + deerH + 3;
  if (lines.length) {
    row(r, 'c'); dots(r + 1, 'y', 2); r += 3;
    for (let i = 0; i < inner; i++) row(r + i, 'r');
    lines.forEach((t, n) => {
      const w = cols - 2, ink = inkOf(t, w, lh, em), x0 = Math.round((cols - w) / 2), y0 = r + 2 + n * (lh + 2);
      for (let i = 0; i < lh; i++) for (let j = 0; j < w; j++) set(y0 + i, x0 + j, 'c', ink[i * w + j]);
    });
    design.at = r + inner / 2;
    r += inner; dots(r + 1, 'y', 2); row(r + 2, 'c'); r += 3;
  } else { row(r, 'r'); repeat(TREE, r + 2, 14, 'c'); row(r + 19, 'r'); design.at = r + 10; r += 20; }
  // 往下铺
  const down = [q => (zig(q + 2, 'c'), zig(q + 4, 'r'), 10), q => (repeat(FLAKE, q, 18, 'c'), repeat(HEART, q + 5, 18, 'r', .5), 19), q => (dots(q, 'c'), dots(q + 2, 'c', 4, 2), dots(q + 4, 'c'), 7),
    q => (repeat(TREE, q, 14, 'c', .5), 18), q => (zig(q, 'y'), 6), q => (repeat(FLAKE, q, 18, 'c', .5), 19)];
  for (let i = 0, q = r + 1; q < rows; i++) q += down[i % down.length](q);
  // 往上铺
  const up = [q => (zig(q - 5, 'r'), zig(q - 7, 'c'), 9), q => (repeat(FLAKE, q - 17, 18, 'c'), repeat(HEART, q - 12, 18, 'r', .5), 19), q => (dots(q - 1, 'c'), dots(q - 3, 'c', 4, 2), dots(q - 5, 'c'), 7),
    q => (repeat(TREE, q - 16, 14, 'c'), 18), q => (zig(q - 4, 'y'), 6)];
  for (let i = 0, q = top - 1; q > 0; i++) q -= up[i % up.length](q);
  // 下摆几行金线，最后会变成树顶的星
  row(rows - 1, 'y'); row(0, 'r'); row(1, 'r');
  grid = px;
  gl.bindTexture(gl.TEXTURE_2D, colTex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  yarnCol = new Float32Array(total * 3);
  for (let i = 0; i < total; i++) {
    const [a, b] = cellAt(i), o = (a * cols + Math.round(b)) * 4;
    for (let k = 0; k < 3; k++) yarnCol[i * 3 + k] = Math.pow(px[o + k] / 255, 2.2);
  }
};

/* ───────── 树、线团、星、字 ───────── */
const TR = { h: 2.35, r: .95, y0: .10, turns: 33 };
const cam = { cx: 0, cy: 0, k: 100, d: 7, hc: .7 };
const LAMPS = 104;
let treeA, ballA, lampPos, lampCol, lampOf, wordPts = [], starAt = [0, 0, 0];
const treeR = u => {
  const k = 4.2, f = (u * k + .2) % 1, base = Math.pow(1 - u, .90);
  return TR.r * base * lerp(lerp(1.13, .74, f), 1.13, smooth(.90, 1, f)) + .012;
};
const toWorld = (px, py, z = 0) => { const s = cam.d / (cam.d - z); return [(px - cam.cx) / (cam.k * s), cam.hc - (py - cam.cy) / (cam.k * s), z]; };
const toPx = (x, y, z) => { const s = cam.d / (cam.d - z); return [cam.cx + cam.k * x * s, cam.cy - cam.k * (y - cam.hc) * s]; };

/* 四个字的笔画（每字 100×100），一根线写到底 */
const WORDS = [
  [[[22, 17], [48, 15], [73, 12], [63, 28], [45, 46], [17, 60]], [[33, 27], [48, 41], [66, 52], [88, 59]], [[31, 73], [50, 71], [70, 69]], [[51, 57], [51, 74], [51, 91]], [[12, 95], [50, 92], [90, 91]]],
  [[[13, 11], [19, 17], [24, 24]], [[5, 41], [22, 38], [22, 58], [21, 79], [34, 67]], [[84, 9], [70, 17], [53, 22]], [[69, 18], [69, 38], [69, 59]], [[69, 38], [89, 36]], [[53, 35], [52, 60], [70, 60], [92, 59]], [[33, 30], [48, 27], [37, 49], [49, 48], [43, 70], [27, 92]], [[31, 64], [45, 79], [66, 89], [97, 92]]],
  [[[13, 34], [11, 45], [7, 55]], [[30, 30], [34, 36], [37, 43]], [[22, 8], [22, 50], [22, 95]], [[46, 29], [64, 27], [82, 25], [80, 53]], [[38, 56], [66, 54], [96, 52]], [[63, 8], [63, 36], [58, 66], [36, 95]], [[64, 57], [75, 76], [96, 93]]],
  [[[76, 8], [56, 15], [31, 19]], [[31, 20], [27, 35], [22, 49], [50, 48], [84, 46]], [[53, 28], [53, 60], [53, 92], [41, 83]], [[32, 61], [25, 72], [13, 84]], [[70, 60], [80, 70], [90, 82]]]
];
const walk = (pts, step) => { // 折线 → 等距点，再磨圆
  const out = []; let left = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], L = Math.hypot(bx - ax, by - ay);
    for (let t = left; t < L; t += step) { out.push([lerp(ax, bx, t / L), lerp(ay, by, t / L)]); left = t + step - L; }
  }
  out.push(pts[pts.length - 1]);
  let a = out;
  for (let k = 0; k < 3; k++) a = a.map((p, i) => { const m = Math.min(3, i, a.length - 1 - i); let x = 0, y = 0; for (let j = -m; j <= m; j++) { x += a[i + j][0]; y += a[i + j][1]; } return [x / (2 * m + 1), y / (2 * m + 1)]; });
  return a;
};

const shape = () => {
  const n = total;
  treeA = new Float32Array(n * 5); ballA = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const s = i / (n - 1), u = 1 - Math.sqrt(1 - s * .9985), a = u * TR.turns * TAU;
    const r = treeR(u) * (1 + .022 * Math.sin(a * .31 + 1) + .014 * Math.sin(a * 1.7));
    const y = TR.y0 + u * TR.h + .020 * Math.sin(a + a * .013) + .012 * Math.sin(a * .53);
    treeA.set([Math.cos(a) * r, y, Math.sin(a) * r, a, u], i * 5);
  }
  // 线团：一把一把换着方向绕
  const G = 15;
  for (let g = 0; g < G; g++) {
    let ax = rnd() - .5, ay = rnd() - .5, az = rnd() - .5, l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
    let bx = -az, by = .3, bz = ax; const d = ax * bx + ay * by + az * bz; bx -= d * ax; by -= d * ay; bz -= d * az; l = Math.hypot(bx, by, bz); bx /= l; by /= l; bz /= l;
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, i0 = Math.floor(g * n / G), i1 = Math.floor((g + 1) * n / G);
    for (let i = i0; i < i1; i++) {
      const q = (i - i0) / (i1 - i0), f = q * 7.5 * TAU, lat = (q - .5) * 1.7, R = .84 + .16 * g / (G - 1), c = Math.cos(lat) * R, s = Math.sin(lat) * R, x = Math.cos(f) * c, y = Math.sin(f) * c;
      ballA.set([bx * x + cx * y + ax * s, by * x + cy * y + ay * s, bz * x + cz * y + az * s], i * 3);
    }
  }
  // 灯
  lampPos = new Float32Array(LAMPS * 3); lampCol = [];
  for (let j = 0; j < LAMPS; j++) {
    const s = (j + .5) / LAMPS, u = (1 - Math.sqrt(1 - s)) * .97, a = -u * 7.6 * TAU + 1, r = treeR(u) + .035;
    lampPos.set([Math.cos(a) * r, TR.y0 + u * TR.h + .02, Math.sin(a) * r], j * 3);
    const k = j % 7; lampCol.push(k === 2 ? [1, .16, .08] : k === 5 ? [1, .46, .07] : [1, .66, .30]);
  }
  lampOf = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = treeA[i * 5], y = treeA[i * 5 + 1], z = treeA[i * 5 + 2]; let a = -1, b = -1, da = 1e9, db = 1e9;
    for (let j = 0; j < LAMPS; j++) { const d = (x - lampPos[j * 3]) ** 2 + (y - lampPos[j * 3 + 1]) ** 2 + (z - lampPos[j * 3 + 2]) ** 2; if (d < da) { db = da; b = a; da = d; a = j; } else if (d < db) { db = d; b = j; } }
    lampOf.set([a, 1.9 / (1 + da / .012) ** 1.25, b, 1.9 / (1 + db / .012) ** 1.25], i * 4);
  }
};
let side = false;
const cardAt = () => side ? [W * .70, H * .17] : [W / 2, H - parseFloat(getComputedStyle(acts).bottom) - 43 - card.offsetHeight];
const compose = () => { // 取景：屏幕怎么摆，树、字、星都跟着
  const st = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--st')) || 0;
  const usable = H - st;
  side = W > H * 1.45 && H < 560; // 横着拿手机：树在左，吊牌在右
  const base = side ? H * .88 : Math.min(st + usable * .69, cardAt()[1] - 22);
  const tall = side ? H * .56 : Math.min(usable * .465, W * 1.02, (base - st) * .69);
  cam.k = tall / TR.h; cam.cx = side ? W * .34 : W / 2;
  cam.hc = .80; cam.cy = base - cam.k * (cam.hc - TR.y0);
  starAt = [0, TR.y0 + TR.h + .165, 0];
  const size = Math.min(W * .80, 460, side ? 2 * (W * .70 - card.offsetWidth / 2 - 14 - cam.cx) : 1e9, (toPx(0, starAt[1] + .25, 0)[1] - st - 34) * 4.6) / 436;
  const x0 = cam.cx - 218 * size, y0 = st + Math.max(22, (toPx(0, starAt[1] + .22, 0)[1] - st - 100 * size) * .52);
  wordPts = [];
  const R = 4.7 * size / cam.k, put = (x, y, z, r, b) => { const p = toWorld(x0 + x * size, y0 + y * size); wordPts.push([p[0], p[1], z, r, b]); };
  // 五角星本来就是一笔画
  const spin = [0, 2, 4, 1, 3];
  for (let t = 0; t < 7; t++) for (let e = 0; e < 5; e++) for (let i = 0; i < 9; i++) {
    const a = spin[e] * TAU / 5 + Math.PI / 2, b = spin[(e + 1) % 5] * TAU / 5 + Math.PI / 2, q = i / 9, rr = .22 - t * .029;
    wordPts.push([Math.cos(a) * rr * (1 - q) + Math.cos(b) * rr * q, starAt[1] + Math.sin(a) * rr * (1 - q) + Math.sin(b) * rr * q, .05 * Math.sin(q * Math.PI) * (e % 2 ? 1 : -1) - t * .006, .026, 2]);
  }
  wordPts.star = wordPts.length;
  let last = null;
  WORDS.forEach((ch, ci) => ch.forEach(st => {
    const pts = walk(st.map(([x, y]) => [x + ci * 112, y]), 2.2);
    if (last) { const [ax, ay] = last, [bx, by] = pts[0], L = Math.hypot(bx - ax, by - ay), m = Math.max(3, Math.round(L / 5)); for (let i = 1; i < m; i++) { const q = i / m; put(lerp(ax, bx, q), lerp(ay, by, q) + Math.sin(q * Math.PI) * L * .10, -.05 * Math.sin(q * Math.PI), R * .24, 0); } }
    else { const s = wordPts[wordPts.length - 1], e = toWorld(x0 + pts[0][0] * size, y0 + pts[0][1] * size); for (let i = 1; i < 40; i++) { const q = i / 40, k = 1 - q; wordPts.push([k * k * s[0] + 2 * k * q * (e[0] - .10) + q * q * e[0], k * k * s[1] + 2 * k * q * (s[1] + .05) + q * q * e[1], -.05, R * .24, 0]); } }
    pts.forEach(([x, y], i) => put(x, y, 0, R * (.86 + .2 * Math.sin(i / pts.length * Math.PI)), 1));
    last = pts[pts.length - 1];
  }));
};

/* ───────── 声音：八音盒 ───────── */
const au = { x: null, on: true };
const tuneUp = () => { // 先备好，免得第一下碰到线头时卡一下
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  if (!au.x) {
    const x = au.x = new C(); au.out = x.createGain(); au.out.gain.value = au.on ? .8 : 0;
    const cp = x.createDynamicsCompressor(); au.out.connect(cp); cp.connect(x.destination);
    const len = x.sampleRate * 1.9, ir = x.createBuffer(2, len, x.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
    au.rev = x.createConvolver(); au.rev.buffer = ir; const g = x.createGain(); g.gain.value = .34; au.rev.connect(g); g.connect(au.out);
    au.nz = x.createBuffer(1, x.sampleRate, x.sampleRate); const d = au.nz.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
};
const wake = () => { tuneUp(); if (au.x && au.x.state !== 'running') au.x.resume().catch(() => {}); }; // 手指碰过屏幕，浏览器才许出声
const live = () => au.x && au.x.state === 'running' && au.on;
const ding = (m, v = .3, at = 0, dur = 1.5) => {
  if (!live()) return;
  const x = au.x, t = x.currentTime + at, f = 440 * 2 ** ((m - 69) / 12);
  for (const [k, a, d] of [[1, 1, dur], [2.005, .34, dur * .55], [4.02, .20, dur * .22], [6.9, .09, .09]]) {
    if (f * k > 12000) continue;
    const o = x.createOscillator(), g = x.createGain(); o.frequency.value = f * k;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a, t + .003); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g); g.connect(au.out); g.connect(au.rev); o.start(t); o.stop(t + d + .02);
  }
};
const pop = (v = .12, at = 0) => { // 一针脱开的“啵”
  if (!live()) return;
  const x = au.x, t = x.currentTime + at, o = x.createOscillator(), g = x.createGain(), f = 260 + Math.random() * 240;
  o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2.3, t + .035);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + .055); o.connect(g); g.connect(au.out); o.start(t); o.stop(t + .06);
};
const hush = (v, f, d, at = 0, q = 1) => { // 风声、铃铛、布料
  if (!live()) return;
  const x = au.x, t = x.currentTime + at, s = x.createBufferSource(), b = x.createBiquadFilter(), g = x.createGain();
  s.buffer = au.nz; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + Math.min(.02, d * .2)); g.gain.exponentialRampToValueAtTime(.0001, t + d);
  s.connect(b); b.connect(g); g.connect(au.out); g.connect(au.rev); s.start(t, Math.random() * .5); s.stop(t + d + .02);
};
const seq = a => { let b = 0; return a.map(([m, d]) => { const o = [b, m]; b += d; return o; }); };
const JINGLE = seq([[76, 1], [76, 1], [76, 2], [76, 1], [76, 1], [76, 2], [76, 1], [79, 1], [72, 1.5], [74, .5], [76, 4],
  [77, 1], [77, 1], [77, 1.5], [77, .5], [77, 1], [76, 1], [76, 1], [76, .5], [76, .5], [79, 1], [79, 1], [77, 1], [74, 1], [72, 4]]);
const JBASS = [48, 48, 48, 48, 53, 48, 43, 48];
const WISH = seq([[67, 1], [72, 1], [72, .5], [74, .5], [72, .5], [71, .5], [69, 1], [69, 1], [69, 1], [74, 1], [74, .5], [76, .5], [74, .5], [72, .5], [71, 1], [67, 1], [67, 1],
  [76, 1], [76, .5], [77, .5], [76, .5], [74, .5], [72, 1], [69, 1], [67, .5], [67, .5], [69, 1], [74, 1], [71, 1], [72, 3]]);
const WBASS = [[1, 48], [4, 53], [7, 50], [10, 55], [13, 52], [16, 57], [19, 55], [22, 48]];
const SILENT = [67, 69, 67, 64, 67, 69, 67, 64, 74, 74, 71, 72, 72, 67, 69, 69, 72, 71, 69, 67, 69, 67, 64, 69, 69, 72, 71, 69, 67, 69, 67, 64, 74, 74, 77, 74, 71, 72, 76, 72, 67, 64, 67, 65, 62, 60];

/* ───────── 状态 ───────── */
const S = { phase: 'idle', t: 0, clock: 0, cut: 0, cut0: 0, beat: 0, ni: 0, pulls: 0, touched: 0, ball: 0, wind: 0, lit: 0, word: 0, tune: -1, inn: 1, rot: 0, rotV: 0, song: 0, flash: 0, pop: 0, shift: 0, shiftTo: 0 };
const pokes = new Float32Array(24).fill(-99); let pk = 0;
const poke = (x, y, s = 1) => { pokes.set([x, -y, S.clock, s], pk * 4); pk = (pk + 1) % 6; };
let half = 50; const fitTag = () => { half = tag.firstElementChild.offsetWidth / 2 + 6; };
const say = t => { if (sayEl.textContent === t) return; sayEl.textContent = t; tag.classList.remove('bump'); void tag.offsetWidth; tag.classList.add('bump'); fitTag(); };
const go = p => { S.phase = p; S.t = 0; };

/* 线头：一串小珠子，会垂、会晃 */
const CN = 30, X = new Float32Array(CN), Y = new Float32Array(CN), PX = new Float32Array(CN), PY = new Float32Array(CN);
let len = 200, base = 200, drag = null, tagA = 0, tagX = 0, tagY = 0, tailT = 0;
const hangInit = () => {
  fitTag(); base = clamp(design.hang, 96, 340); len = base; const [ax, ay] = anchor(S.cut);
  for (let i = 0; i < CN; i++) { X[i] = PX[i] = ax + Math.sin(i / CN * 3) * 5; Y[i] = PY[i] = ay + len * i / (CN - 1); }
};
const chain = (dt, ax, ay, end, L) => {
  const n = Math.max(1, Math.round(dt * 120)), h = dt / n, seg = L / (CN - 1);
  for (let s = 0; s < n; s++) {
    for (let i = 1; i < CN; i++) {
      const vx = (X[i] - PX[i]) * .988, vy = (Y[i] - PY[i]) * .988; PX[i] = X[i]; PY[i] = Y[i];
      X[i] += clamp(vx, -40, 40); Y[i] += clamp(vy, -40, 40) + 2100 * h * h * (i === CN - 1 ? 1.6 : 1);
    }
    for (let k = 0; k < 14; k++) {
      X[0] = ax; Y[0] = ay; if (end) { X[CN - 1] = end[0]; Y[CN - 1] = end[1]; } else X[CN - 1] += clamp(clamp(X[CN - 1], half, W - half) - X[CN - 1], -1.2, 1.2); // 吊牌不出屏幕
      for (let i = 0; i < CN - 1; i++) {
        const dx = X[i + 1] - X[i], dy = Y[i + 1] - Y[i], d = Math.hypot(dx, dy) || 1e-4, e = (d - seg) / d;
        const wa = i === 0 ? 0 : .5, wb = i === CN - 2 ? (end ? 0 : .28) : .5, q = wa + wb || 1;
        X[i] += dx * e * wa / q; Y[i] += dy * e * wa / q; X[i + 1] -= dx * e * wb / q; Y[i + 1] -= dy * e * wb / q;
      }
    }
    X[0] = ax; Y[0] = ay; if (end) { X[CN - 1] = end[0]; Y[CN - 1] = end[1]; }
  }
};

/* 线团在哪、多大 */
const ball = { x: 0, y: 0, z: 1.25, r: 0, a: 0, b: 0 };
const ballR = () => .43 * Math.min(1, W / 2.35 / cam.k / .66);

/* ───────── 每一帧 ───────── */
const NOTE = 5;
const pull = n => { // 拆 n 针
  const a = S.cut; S.cut = Math.min(total, S.cut + n);
  S.pop += n; while (S.pop > 1) { S.pop -= 1; pop(.10); if (S.pop > 5) S.pop = 1; }
  const i = Math.floor(S.cut / NOTE); if (i !== Math.floor(a / NOTE)) ding([76, 76, 76, 76, 76, 76, 76, 79, 72, 74, 76][i % 11], .22);
};
const release = () => {
  go('auto'); S.cut0 = S.cut; S.beat = 0; S.ni = 0; S.bb = 0; say('停不下来了！');
  if (navigator.vibrate) try { navigator.vibrate([30, 40, 60]); } catch { /* 不支持就算了 */ }
};
const tick = dt => {
  S.clock += dt; S.t += dt;
  const t = S.t;
  S.shift = lerp(S.shift, S.shiftTo, 1 - Math.exp(-dt * 7));
  if (S.phase === 'idle') {
    const [ax, ay] = anchor(S.cut);
    if (drag) {
      const d = Math.hypot(drag.x - ax, drag.y - ay);
      if (d > len) { pull(Math.min((d - len) / (sw * 2.1), dt * 150)); len = lerp(len, d, .9); }
      else len = Math.max(base * .8, d, len - 1400 * dt);
      if (d > base * 1.22) pull(dt * 34);
    } else {
      len += (base - len) * (1 - Math.exp(-dt * 3));
      if (!S.touched && t > 5 && !calm) { S.t = 0; X[CN - 1] += 16; }
    }
    chain(dt, ax, ay, drag && [drag.x, drag.y], len);
    if (S.cut > 2) say(S.cut < 15 ? '说了别拉' : S.cut < 34 ? '还拉？' : '我织了\n三个月！');
    if ((S.cut > 54 && S.pulls > 1) || S.cut > 96) release();
  } else if (S.phase === 'auto') {
    const x0 = S.beat; S.beat = Math.min(32, S.beat + dt * lerp(2.5, 4.9, S.beat / 32));
    const x = S.beat / 32, k = 1.7; S.cut = S.cut0 + (total - S.cut0) * (Math.exp(k * x) - 1) / (Math.exp(k) - 1);
    while (S.ni < JINGLE.length && JINGLE[S.ni][0] <= S.beat) ding(JINGLE[S.ni++][1], .30);
    for (let b = Math.ceil(x0); b < S.beat; b++) { if (b === x0) continue; ding(b % 2 ? JBASS[b >> 2] + 12 + (b % 4 === 1 ? 4 : 7) : JBASS[b >> 2], b % 2 ? .08 : .17, 0, .7); hush(.05, 8200, .09, 0, 2); }
    if (!calm || (S.pop += dt) > .1) { pop(.05); pop(.04, .008); S.pop = 0; }
    ball.r = ballR() * Math.cbrt(clamp((S.cut - S.cut0 * .5) / total)); placeBall(0); ball.a += dt * (5 + 9 * x); ball.b += dt * 2.1;
    const [bx, by] = toPx(ball.x, ball.y + ball.r * .6, ball.z), q = smooth(0, .8, t);
    const end = [lerp(drag ? drag.x : X[CN - 1], bx, q), lerp(drag ? drag.y : Y[CN - 1], by, q)];
    const [ax, ay] = anchor(S.cut); chain(dt, ax, ay, end, Math.hypot(ax - end[0], ay - end[1]) * 1.05 + 8);
    if (S.cut > total * .48) say('完了完了');
    S.inn = 1 - smooth(.55, 1, S.cut / total);
    if (S.beat >= 32) { S.cut = total; go('gone'); tailT = 0; hush(.10, 420, 1.5, 0, .7); }
  } else if (S.phase === 'gone') {
    S.inn = 0; tailT = Math.min(1, t / .32); ball.r = ballR(); placeBall(0);
    ball.a += dt * 6 * Math.exp(-t * 2.2);
    if (t > .75) say('毛衣没了。');
    if (t > 2.7) say('不过……');
    const h = t - 3.0; if (h > 0) { ball.y += Math.abs(Math.sin(h * Math.PI / .42)) * .26 * (h < .84); if (!S.hop) { S.hop = 1; pop(.3); ding(67, .2); ding(72, .2, .42); } ball.a += dt * 5; }
    if (t > 3.9) { go('wind'); S.hop = 0; }
  } else if (S.phase === 'wind') {
    const x = clamp(t / (calm ? 3 : 5.6)); S.wind = x < .5 ? 2 * x * x : 1 - 2 * (1 - x) ** 2;
    const u = smooth(0, .09, x); ball.r = ballR() * Math.cbrt(Math.max(0, 1 - S.wind)); placeBall(u); ball.a += dt * 16; ball.b += dt * 3;
    if ((S.pop += dt) > .085) { S.pop = 0; ding([60, 62, 64, 67, 69][Math.floor(t * 11.7) % 5] + 12 * Math.floor(x * 2.4), .05 + .05 * x, 0, .8); }
    if (x >= 1) { S.wind = 1; go('lit'); S.tune = 0; S.ni = 0; S.bb = 0; ding(84, .3); ding(91, .2, .08); }
  } else if (S.phase === 'lit') {
    S.lit = smooth(.9, 2.7, t); S.word = Math.min(wordPts.length, t < .9 ? t / .9 * wordPts.star : wordPts.star + smooth(1.2, calm ? 2.5 : 6.6, t) ** .85 * (wordPts.length - wordPts.star));
    if (t > 1.0 && S.tune >= 0) {
      const b = (t - 1) * 2.35;
      while (S.ni < WISH.length && WISH[S.ni][0] <= b) ding(WISH[S.ni++][1], .30, 0, 1.9);
      while (S.bb < WBASS.length && WBASS[S.bb][0] <= b) { const m = WBASS[S.bb++][1]; ding(m, .16, 0, 1.6); ding(m + 7, .08, .42, 1); ding(m + 12, .08, .84, 1); }
      if (S.ni >= WISH.length) S.tune = -1;
    }
    if (t > 7.2 && !sheet.classList.contains('on')) acts.classList.add('on');
  }
  if (S.phase === 'lit' || S.phase === 'wind') {
    if (!drag) { S.rotV += ((calm ? 0 : Math.sin(S.clock * .35) * .16) - S.rot) * dt * 2.2; S.rotV *= Math.exp(-dt * 1.7); S.rot += S.rotV * dt; }
    S.flash *= Math.exp(-dt * 2.4);
  }
  layTag(dt);
};
const placeBall = side => { const w = W / 2 / cam.k * .80; ball.x = side * Math.min(.72, w - ball.r * 1.1); ball.z = lerp(1.25, 1.5, side); ball.y = ball.r; };

const tagRest = () => { const [x, y] = toPx(0, 0, 1.25); return [x, y + 30]; };
const layTag = dt => {
  let x, y, a = 0, sx = 1;
  if (S.phase === 'idle') { x = X[CN - 1]; y = Y[CN - 1]; const lean = drag ? 0 : Math.abs(clamp(X[0], half, W - half) - X[0]); a = clamp(Math.atan2(X[CN - 4] - x, y - Y[CN - 4]), -1.1, 1.1) * lerp(1, .2, clamp(lean / 24)); } // 靠边时线是斜的，吊牌还是竖着垂
  else if (S.phase === 'auto') { [x, y] = tagRest(); a = Math.sin(S.clock * 17) * .05; }
  else if (S.phase === 'gone') { [x, y] = tagRest(); a = -.05; }
  else { const [tx, ty] = cardAt(); x = tx; y = ty; }
  if (S.phase === 'idle') { tagX = x; tagY = y; } else { const k = 1 - Math.exp(-dt * 6); tagX = lerp(tagX, x, k); tagY = lerp(tagY, y, k); }
  tagA = lerp(tagA, a, 1 - Math.exp(-dt * 14));
  let flip = 0;
  if (S.phase === 'lit') flip = smooth(1.5, 2.1, S.t);
  sx = flip < .5 ? 1 - flip * 2 : 0;
  const hide = S.shiftTo > 0 || sx <= 0;
  tag.style.visibility = hide ? 'hidden' : 'visible';
  tag.style.transform = `translate(${tagX}px,${tagY - 15}px) rotate(${tagA}rad) scaleX(${Math.max(.001, sx)})`;
  const cs = flip > .5 ? flip * 2 - 1 : 0;
  card.style.visibility = cs > 0 && S.shiftTo === 0 ? 'visible' : 'hidden';
  card.style.transform = `translate(${tagX}px,${tagY - 15}px) rotate(${Math.sin(S.clock * 1.1) * .012}rad) scaleX(${Math.max(.001, cs)})`;
};

/* ───────── 画 ───────── */
const Ltree = new Line(9000), Lball = new Line(9000), Lfree = new Line(120), Lword = new Line(1500), Ltail = new Line(120), Lthread = new Line(260);
const lampB = gl.createBuffer(), lampD = new Float32Array((LAMPS + 1) * 8);
gl.bindVertexArray(quadG.vao); gl.bindBuffer(gl.ARRAY_BUFFER, lampB); gl.bufferData(gl.ARRAY_BUFFER, lampD.byteLength, gl.DYNAMIC_DRAW);
for (let i = 1; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, (i - 1) * 16); gl.vertexAttribDivisor(i, 1); }

const useCam = u => { gl.uniform2f(u.uRes, W, H); gl.uniform2f(u.uC, cam.cx, cam.cy); gl.uniform1f(u.uK, cam.k); gl.uniform1f(u.uD, cam.d); gl.uniform1f(u.uHc, cam.hc); };
const lampOn = new Float32Array(LAMPS);

const buildWorld = () => {
  const n = total, wi = Math.floor(S.wind * n), end = Math.min(n, Math.floor(S.cut));
  const fin = .55; // 线从右前方绕上去
  const cur = wi > 0 && wi < n ? treeA[wi * 5 + 3] : TR.turns * TAU;
  const rot = fin - cur, tw = S.rot;
  for (let j = 0; j < LAMPS; j++) { const on = smooth(0, .12, S.lit * 1.12 - j / LAMPS); lampOn[j] = on * (.80 + .20 * Math.sin(S.clock * (1.3 + j % 5 * .3) + j * 2.4)) * (1 + S.flash * 1.3); }
  Ltree.clear();
  const pitchR = TR.h / TR.turns * .66;
  for (let i = 0; i < wi; i++) {
    const o = i * 5, u = treeA[o + 4], a = rot + tw * smooth(0, .05, u), c = Math.cos(a), s = Math.sin(a), x = treeA[o], z = treeA[o + 2], q = i * 4;
    const A = lampOf[q], B = lampOf[q + 2], ka = lampOn[A] * lampOf[q + 1], kb = lampOn[B] * lampOf[q + 3], ca = lampCol[A], cb = lampCol[B];
    Ltree.add(x * c - z * s, treeA[o + 1], x * s + z * c, pitchR * (1 - .25 * u), yarnCol[i * 3], yarnCol[i * 3 + 1], yarnCol[i * 3 + 2], i * 1.55,
      ca[0] * ka + cb[0] * kb, ca[1] * ka + cb[1] * kb, ca[2] * ka + cb[2] * kb);
  }
  Lball.clear(); Lfree.clear();
  if (wi < n && ball.r > .02 && end > 0) {
    const yr = ball.r * .098 + .004, sa = Math.sin(ball.a), ca = Math.cos(ball.a), sb = Math.sin(ball.b * .6), cb = Math.cos(ball.b * .6);
    for (let i = wi; i < end; i++) {
      const o = i * 3, x = ballA[o], y0 = ballA[o + 1], z0 = ballA[o + 2], y = y0 * ca - z0 * sa, z1 = y0 * sa + z0 * ca, x2 = x * cb + z1 * sb, z2 = -x * sb + z1 * cb;
      const R = ball.r - yr;
      Lball.add(ball.x + x2 * R, ball.y + y * R, ball.z + z2 * R, yr, yarnCol[o], yarnCol[o + 1], yarnCol[o + 2], i * .9);
    }
    if (wi > 2) {
      const L = Ltree.a, e = Ltree.n * PF, tx = L[e], ty = L[e + 1], tz = L[e + 2], bx = ball.x, by = ball.y + ball.r * .7, bz = ball.z;
      for (let i = 0; i <= 40; i++) { const q = i / 40, k = 1 - q, mx = (tx + bx) / 2 + .25, my = (ty + by) / 2 - .16, mz = (tz + bz) / 2 + .1, c = Math.min(n - 1, wi + i) * 3; Lfree.add(k * k * tx + 2 * k * q * mx + q * q * bx, k * k * ty + 2 * k * q * my + q * q * by + Math.sin(q * 20 - S.clock * 40) * .012, k * k * tz + 2 * k * q * mz + q * q * bz, .024, yarnCol[c], yarnCol[c + 1], yarnCol[c + 2], i * 2); }
    }
  }
  Lword.clear();
  if (S.phase === 'lit') {
    const m = Math.floor(S.word), gy = Math.pow(222 / 255, 2.2), gg = Math.pow(160 / 255, 2.2), gb = Math.pow(44 / 255, 2.2);
    for (let i = 0; i < m; i++) {
      const p = wordPts[i], b = p[4], bob = i > wordPts.star ? Math.sin(S.clock * .9 + p[0] * 2.2) * .010 : 0;
      const fresh = smooth(60, 0, m - i) * (m < wordPts.length ? 1 : 0);
      if (b === 2) Lword.add(p[0], p[1], p[2], p[3], gy, gg, gb, i * 1.5, 0, 0, 0, .40 + S.lit * .75);
      else Lword.add(p[0], p[1] + bob, p[2], p[3], .92, .78, .55, i * 1.1, 0, 0, 0, b ? .95 + fresh * .7 : .05);
    }
  }
  Ltail.clear();
  const lit = S.phase === 'lit', g = lit ? smooth(.1, 1.3, S.t) : S.phase === 'auto' ? smooth(.5, .9, S.t) : S.phase === 'gone' ? 1 : 0;
  if (g > 0) {
    const a = Ltree.a, o = PF, z = lit ? 2.2 : 1.9, h = toWorld(tagX, tagY + 1, z);
    const p0 = lit ? [a[o], a[o + 1], a[o + 2]] : [ball.x + .06, ball.y * .5, ball.z + ball.r * .8];
    const p1 = lit ? [p0[0] + .34, .03, p0[2] + .55] : [p0[0] + .22, .02, p0[2] + .25], p2 = lit ? [h[0] + .42, .03, 2.1] : [h[0] + .16, .02, z];
    for (let i = 0; i <= 60 * g; i++) {
      const q = i / 60, k = 1 - q, f = j => k * k * k * p0[j] + 3 * k * k * q * p1[j] + 3 * k * q * q * p2[j] + q * q * q * h[j];
      const w = (1 - smooth(1.1, 2.3, Math.hypot(f(0), f(2)))) * S.lit;
      Ltail.add(f(0) + Math.sin(q * 9) * .04 * k, f(1), f(2), .026, yarnCol[3], yarnCol[4], yarnCol[5], -i * 2, .7 * w, .36 * w, .15 * w, .02);
    }
  }
};
const buildThread = () => {
  const L = Lthread.clear(), M = 200, n0 = S.cut, r = sw * .235;
  if (S.phase === 'auto' || S.phase === 'idle') {
    for (let i = 0; i <= M; i++) {
      const f = i / M * (CN - 1), k = Math.min(CN - 2, Math.floor(f)), q = f - k, a = Math.max(0, k - 1), b = Math.min(CN - 1, k + 2);
      const cr = (A) => .5 * (2 * A[k] + (A[k + 1] - A[a]) * q + (2 * A[a] - 5 * A[k] + 4 * A[k + 1] - A[b]) * q * q + (3 * A[k] - A[a] - 3 * A[k + 1] + A[b]) * q * q * q);
      const dx = X[k + 1] - X[k], dy = Y[k + 1] - Y[k], d = Math.hypot(dx, dy) || 1, D = Math.hypot(X[CN - 1] - X[0], Y[CN - 1] - Y[0]), taut = clamp((len / Math.max(D, 1) - 1) * 6, .12, 1), s = i / M * len;
      const w = Math.sin(s / sw * 2.4) * sw * .20 * taut * Math.min(1, i / 8, (M - i) / 14); // 拆下来的线是弯的
      const c = Math.max(0, Math.floor(n0 - i * .6)) * 3;
      L.add(cr(X) - dy / d * w, -(cr(Y) + dx / d * w), sw * (1.3 + .25 * Math.sin(s / sw * 2.4 + 1.6) * taut), r, yarnCol[c], yarnCol[c + 1], yarnCol[c + 2], s / r * .5);
    }
  }
};

const draw = () => {
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fib);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, colTex);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  const sweater = S.cut < total, open = S.cut > c0 * .2 || S.shift > 1;
  if (open) {
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    let u = night.u; gl.useProgram(night.p); useCam(u); gl.uniform2f(u.uPx, canvas.width, canvas.height);
    gl.uniform1f(u.uLit, S.lit * (1 + S.flash * .5)); gl.uniform1f(u.uTime, S.clock); gl.uniform4f(u.uBall, ball.x, ball.z, ball.r * (S.wind < 1 ? 1 : 0), 1 / (1 + (ball.y - ball.r) * 5));
    gl.bindVertexArray(emptyV); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const flakes = amt => {
    gl.useProgram(snow.p); useCam(snow.u); gl.uniform1f(snow.u.uTime, S.clock); gl.uniform1f(snow.u.uDpr, dpr); gl.uniform1f(snow.u.uAmt, amt);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.bindVertexArray(snowV); gl.drawArrays(gl.POINTS, 0, FLAKES); gl.depthMask(true); gl.disable(gl.BLEND);
  };
  if (sweater && open) flakes(.8);
  if (sweater) {
    const send = u => {
      gl.uniform2f(u.uRes, W, H); gl.uniform2f(u.uSt, sw, sh); gl.uniform2f(u.uOrg, orgX, -S.shift); gl.uniform2i(u.uGrid, cols, rows); gl.uniform1i(u.uC0, c0);
      gl.uniform1f(u.uCut, S.cut); gl.uniform1f(u.uTime, S.clock); gl.uniform1f(u.uCalm, calm ? .3 : 1); gl.uniform4fv(u.uPoke, pokes); gl.uniform1i(u.uCol, 1);
      const [ax, ay] = anchor(S.cut), dx = X[3] - X[0], dy = Y[3] - Y[0], d = Math.hypot(dx, dy) || 1, D = Math.hypot(X[CN - 1] - X[0], Y[CN - 1] - Y[0]);
      const f = S.shiftTo > 0 ? 0 : drag || S.phase === 'auto' ? sw * .95 * clamp(D / len * 1.6 - .6) : sw * .16; gl.uniform4f(u.uTug, ax, -ay, dx / d * f, -dy / d * f);
    };
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(knit.p); send(knit.u); gl.uniform1i(knit.u.uFib, 0); gl.uniform2f(knit.u.uPx, canvas.width, canvas.height);
    const G = sw < 12 ? loopS : loopG; gl.bindVertexArray(G.vao); gl.drawElementsInstanced(gl.TRIANGLES, G.n, gl.UNSIGNED_SHORT, 0, cols * rows);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.useProgram(hair.p); send(hair.u);
    gl.bindVertexArray(hairG.vao); gl.drawElementsInstanced(gl.TRIANGLES, hairG.n, gl.UNSIGNED_SHORT, 0, cols * rows * 2);
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  gl.useProgram(yarn.p); useCam(yarn.u); gl.uniform1i(yarn.u.uFib, 0); gl.uniform1f(yarn.u.uIn, S.inn);
  if (sweater && S.shiftTo === 0) {
    buildThread();
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.uniform1i(yarn.u.uMode, 2); drawLine(Lthread);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniform1i(yarn.u.uMode, 1); drawLine(Lthread);
  }
  if (S.phase !== 'idle') {
    gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniform1i(yarn.u.uMode, 0);
    buildWorld(); drawLine(Lball); drawLine(Ltree); drawLine(Lfree); drawLine(Ltail); drawLine(Lword);
    if (S.lit > 0) {
      const a = TR.turns, rot = .55 - a * TAU + S.rot, c = Math.cos(rot), s = Math.sin(rot);
      for (let j = 0; j < LAMPS; j++) { const x = lampPos[j * 3], z = lampPos[j * 3 + 2], k = lampCol[j]; lampD.set([x * c - z * s, lampPos[j * 3 + 1], x * s + z * c, .155 + .05 * S.flash, k[0], k[1], k[2], lampOn[j] * .92], j * 8); }
      lampD.set([starAt[0], starAt[1], .05, .62, .62, .36, .09, S.lit * .55 * (1 + S.flash)], LAMPS * 8);
      gl.useProgram(bulb.p); useCam(bulb.u); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      gl.bindVertexArray(quadG.vao); gl.bindBuffer(gl.ARRAY_BUFFER, lampB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, lampD);
      gl.drawElementsInstanced(gl.TRIANGLES, quadG.n, gl.UNSIGNED_SHORT, 0, LAMPS + 1); gl.depthMask(true); gl.disable(gl.BLEND);
    }
    if (!sweater) flakes(1);
  }
};

/* ───────── 屏幕 ───────── */
const fitCanvas = () => { // 尺寸没变就别碰：一设宽高，画面会先被清空
  const w = Math.round(W * dpr), h = Math.round(H * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
};
const setup = (keep, name = who.to) => {
  const oldCut = S.cut / total; W = innerWidth; H = innerHeight;
  fitCanvas(); canvas.style.height = H + 'px'; // 写死高度，键盘弹起来也不会压扁
  sw = Math.max(clamp(W / 36, 9.2, 15.5), Math.sqrt(W * H / (.79 * 6800)));
  const need = Math.max(0, ...nameLines(name, W / sw).map(cells)); if (W / sw < need) sw = Math.max(7.4, W / need);
  cols = Math.ceil(W / sw) + 1; if (cols % 2) cols++;
  sh = sw * .79; rows = Math.ceil(H / sh) + 2; orgX = (W - cols * sw) / 2;
  c0 = cols >> 1; total = c0 + 1 + (rows - 1) * cols;
  S.cut = keep ? (S.phase === 'idle' ? Math.min(S.cut, total) : oldCut * total) : 0;
  design(name); shape(); compose(); hangInit(); tagX = X[CN - 1]; tagY = Y[CN - 1]; draw();
};
const words = () => {
  $('#cTo').textContent = who.to ? who.to + '：' : ''; $('#cMsg').textContent = who.msg || '线的这头是你，\n那头是我。'; $('#cFrom').textContent = who.from;
};
const restart = () => {
  acts.classList.remove('on'); sheet.classList.remove('on'); sheet.style.bottom = ''; S.shiftTo = 0;
  Object.assign(S, { cut: 0, cut0: 0, beat: 0, pulls: 0, touched: 0, wind: 0, lit: 0, word: 0, tune: -1, inn: 1, rot: 0, rotV: 0, song: 0, flash: 0, hop: 0 });
  ball.r = 0; drag = null; go('idle'); sayEl.textContent = '别拉'; words(); compose(); hangInit();
  poke(W / 2, H * .45, 1.3);
};

/* ───────── 手 ───────── */
const near = (x, y) => { let m = 1e9; for (let i = 0; i < CN; i++) m = Math.min(m, Math.hypot(X[i] - x, Y[i] - y)); return m; };
let down = null;
const press = e => {
  if (e.button) return; wake();
  if (S.phase === 'idle' && S.shiftTo === 0 && (e.currentTarget === tag || near(e.clientX, e.clientY) < 34)) {
    drag = { x: X[CN - 1], y: Y[CN - 1], ox: X[CN - 1] - e.clientX, oy: Y[CN - 1] - e.clientY }; S.touched = 1; S.pulls++;
  } else if (S.phase === 'idle') poke(e.clientX, e.clientY + S.shift), hush(.05, 900, .16, 0, .8);
  else if (S.phase === 'lit') { drag = { tree: 1, lx: e.clientX }; }
  down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, far: 0 };
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 合成事件没有指针 */ }
};
const move = e => {
  if (!down || e.pointerId !== down.id) return;
  down.far = Math.max(down.far, Math.hypot(e.clientX - down.x, e.clientY - down.y));
  if (drag && drag.tree) { const d = (e.clientX - drag.lx) / cam.k; drag.lx = e.clientX; S.rot = clamp(S.rot - d * .9, -2.4, 2.4); S.rotV = -d * 18; }
  else if (drag) { drag.x = e.clientX + drag.ox; drag.y = clamp(e.clientY + drag.oy, 0, H + 40); }
  else if (S.phase === 'idle' && down.far > 26) { down.far = 0; down.x = e.clientX; down.y = e.clientY; poke(e.clientX, e.clientY + S.shift, .55); }
};
const lift = e => {
  if (!down || e.pointerId !== down.id) return; wake();
  if (S.phase === 'idle' && drag && down.far < 9) { pull(11); PY[CN - 1] -= 9; PX[CN - 1] += 7; }
  if (S.phase === 'lit' && down.far < 9 && S.lit > .5) { ding(SILENT[S.song++ % SILENT.length], .34, 0, 2.2); S.flash = 1; if (S.tune >= 0) S.tune = -1; }
  drag = null; down = null;
};
for (const el of [canvas, tag]) { el.addEventListener('pointerdown', press); el.addEventListener('pointermove', move); el.addEventListener('pointerup', lift); el.addEventListener('pointercancel', lift); }
addEventListener('touchend', wake, { passive: true });
/* 往下拉线头时，别让微信、浏览器跟着回弹或刷新 */
document.addEventListener('touchmove', e => { if (e.cancelable && !e.target.closest('#sheet')) e.preventDefault(); }, { passive: false });
tag.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && S.phase === 'idle') { e.preventDefault(); wake(); S.touched = 1; S.pulls++; pull(24); PX[CN - 1] += 9; } });
document.addEventListener('contextmenu', e => { if (!e.target.closest('#sheet')) e.preventDefault(); });
$('#snd').addEventListener('click', e => { au.on = !au.on; wake(); if (au.out) au.out.gain.value = au.on ? .8 : 0; e.currentTarget.setAttribute('aria-pressed', au.on); });
$('#again').addEventListener('click', () => { wake(); restart(); });

/* ───────── 织一件送人 ───────── */
const fTo = $('#fTo'), fFrom = $('#fFrom'), fMsg = $('#fMsg'), out = $('#out');
const nameY = () => (design.at + .5) * sh;
/* 单子贴着键盘，名字留在上面看得见的那块 */
const showName = () => {
  const v = window.visualViewport, full = document.documentElement.clientHeight, top = v ? v.offsetTop : 0, h = v ? v.height : full;
  sheet.style.bottom = Math.max(0, full - top - h) + 'px';
  S.shiftTo = Math.max(1, nameY() - top - (h - sheet.offsetHeight) / 2);
};
if (window.visualViewport) for (const n of ['resize', 'scroll']) visualViewport.addEventListener(n, () => { if (sheet.classList.contains('on')) showName(); });
$('#make').addEventListener('click', () => {
  wake(); restart(); sheet.classList.add('on'); fTo.value = ''; fFrom.value = who.from; fMsg.value = ''; out.textContent = '';
  setup(false, ''); showName(); setTimeout(() => fTo.focus({ preventScroll: true }), 380);
});
let typing = 0;
fTo.addEventListener('input', e => {
  out.textContent = ''; clearTimeout(typing);
  typing = setTimeout(() => { setup(false, fTo.value); showName(); poke(W / 2, nameY(), 1.5); ding(72 + [0, 4, 7, 12][[...fTo.value].length % 4], .2); }, e.isComposing ? 260 : 90);
});
for (const f of [fFrom, fMsg]) f.addEventListener('input', () => { out.textContent = ''; });
$('#cancel').addEventListener('click', () => { document.activeElement.blur(); setup(false); restart(); });
sheet.addEventListener('submit', async e => {
  e.preventDefault();
  const w = { to: cut(fTo.value, 12), from: cut(fFrom.value, 12), msg: cut(fMsg.value, 40) };
  if (framed) { Object.assign(who, w); document.activeElement.blur(); words(); setup(false); restart(); return; }
  const url = linkFor(w), b = $('#copy');
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch {
    const a = document.createElement('textarea'); a.value = url; a.style.cssText = 'position:fixed;opacity:0;font-size:16px'; document.body.append(a); a.focus(); a.select(); a.setSelectionRange(0, url.length);
    try { ok = document.execCommand('copy'); } catch { /* 下面给出链接，让人长按复制 */ } a.remove();
  }
  out.textContent = url; b.textContent = ok ? '复制好了' : '长按下方复制'; ding(76, .25); ding(84, .25, .12);
  showName();
  setTimeout(() => { b.textContent = '复制链接'; }, 2600);
});

/* ───────── 开始 ───────── */
document.documentElement.style.setProperty('--st', getComputedStyle(document.documentElement).getPropertyValue('--safe-t'));
dpr = Math.min(devicePixelRatio || 1, 2);
if (framed) $('#copy').textContent = '织好看看';
words(); setup(false);
let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (sheet.classList.contains('on') && innerWidth === W) { if (innerHeight > H) setup(false, fTo.value); return showName(); } if (innerWidth !== W || Math.abs(innerHeight - H) > 1) setup(true); }, 120); });
let last = 0, slow = 0, seen = 0;
const frame = ts => {
  if (!frame.hold) {
    const raw = (ts - last) / 1000; last = ts; const dt = clamp(raw, .001, .05);
    if (raw < .12 && ++seen > 40) { slow = lerp(slow, raw, .03); if (slow > .026 && dpr > 1.05) { dpr = Math.max(1, dpr * .8); fitCanvas(); slow = .016; seen = -20; } }
    tick(dt); draw();
  }
  requestAnimationFrame(frame);
};
canvas.addEventListener('webglcontextlost', e => { // 切到后台太久，画面可能被手机收走：重开一次，还不行就显示文字版
  e.preventDefault(); let again = true;
  try { again = sessionStorage.getItem('lost') === '1'; sessionStorage.setItem('lost', '1'); } catch { /* 隐私模式 */ }
  if (again) document.body.classList.add('nogl'); else location.reload();
});
setTimeout(() => { try { sessionStorage.removeItem('lost'); } catch { /* 隐私模式 */ } }, 20000);
document.addEventListener('visibilitychange', () => { if (au.x) (document.hidden ? au.x.suspend() : au.x.resume()).catch(() => {}); });
setTimeout(tuneUp, 600);
requestAnimationFrame(frame);
/* 自测用：停住时钟，一帧一帧推 */
window.__x = { S, go, tick, draw, frame, setup, poke, get total() { return total; }, ball, run(sec) { for (let i = 0; i < sec * 60; i++) tick(1 / 60); draw(); }, release, pull, info: () => ({ cols, rows, total, sw, W, H, dpr, k: cam.k, slow }) };
}
}
