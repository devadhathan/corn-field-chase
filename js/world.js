// The valley: height, roads, corn, sky. Everything repeats around the camera on the GPU, so the CPU never moves a plant.
import * as T from 'three';
export const WORLD = 2048, SUN = new T.Vector3(-.62, .43, .72).normalize();
const N = 1024;
// four fishing lakes, one in reach of anywhere. [x, z, water level]; the ground levels out around them
const hills = (x, z) => 5 * Math.sin(x * .0061 + 1.3) * Math.cos(z * .0053) + 2.2 * Math.sin(x * .017 + z * .013), sst = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v) };
export const RW = 48, lakes = [[-345, -335], [335, -350], [-330, 345], [350, 330]].map(([x, z]) => [x, z, hills(x, z)]);
export const shore = (x, z) => { let m = 999; for (const l of lakes) m = Math.min(m, Math.hypot(x - l[0], z - l[1]) + 3 * Math.sin(x * .09) + 2.5 * Math.sin(z * .11) - RW); return m }; // metres from the waterline
export const height = (x, z) => { let y = hills(x, z); for (const l of lakes) { const dx = x - l[0], dz = z - l[1]; if (dx * dx + dz * dz < 24000) { const q = Math.hypot(dx, dz) + 3 * Math.sin(x * .09) + 2.5 * Math.sin(z * .11) - RW; y += (l[2] + .75 - y) * (1 - sst(34, 100, q)); y -= 3.4 * (1 - sst(-11, 5, q)) } } return y };

// ground detail the tires feel: swells, potholes, washboard, the ditch beside the road, crop rows. The shader has the same formula.
export function bump(x, z, d) { const a = Math.sin(x * .41 + 1.3 * Math.sin(z * .17)) * Math.sin(z * .37 + 1.1 * Math.sin(x * .13)), b = Math.sin(x * 1.31 + 1.9 * Math.sin(z * .43)) * Math.sin(z * 1.17 + 1.7 * Math.sin(x * .57)), p = Math.max(0, Math.sin(x * .83 + 2.1 * Math.sin(z * .29)) * Math.sin(z * .71 + 2.3 * Math.sin(x * .31)) - .62), wb = Math.max(0, Math.sin(x * .061 + 1) * Math.sin(z * .053 + 2)), c = Math.max(0, Math.min(1, (d - .4) / .8)), q = (d - .2) / .75; return .07 * a + .034 * b - .34 * p * (1 - c) + .02 * wb * Math.sin((x + z) * 4.6) * (1 - c) - .13 * Math.exp(-q * q) + c * (.03 * Math.sin(x * 6.83) + .03 * b) }
// seeded random, so the valley is the same for everyone
let seed = 77; export const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 };

// ---- roads and clearings baked to a distance field (metres to the nearest corn edge, negative = open ground)
const roads = []; for (let i = 0; i < 6; i++) for (const v of [0, 1]) roads.push({ v, c: -850 + i * 340 + (rnd() - .5) * 90, a: 14 + rnd() * 26, f: .004 + rnd() * .006, p: rnd() * 6, w: i % 3 == 1 ? 8.4 : i % 2 ? 4.6 : 5.6, mown: i % 3 == 1 });
export const roadX = (r, t) => r.c + r.a * Math.sin(t * r.f + r.p);
export const clearings = []; for (let i = 0; i < 16; i++) { const a = roads[(i * 2) % 12], b = roads[(i * 2 + 5) % 12]; const h = [a, b].find(r => !r.v), v = [a, b].find(r => r.v); if (!h || !v) continue; let x = v.c, z = h.c; for (let k = 0; k < 6; k++) { x = roadX(v, z); z = roadX(h, x) } if (clearings.some(c => Math.hypot(c.x - x - 14, c.z - z - 14) < 90)) continue; clearings.push({ x: x + 14, z: z + 14, r: 24 + rnd() * 14 }) }
export { roads };
const lanes = lakes.map(l => { const v = roads.filter(r => r.v).map(r => roadX(r, l[1])).sort((a, b) => Math.abs(a - l[0]) - Math.abs(b - l[0]))[0]; return [Math.min(v, l[0]), Math.max(v, l[0]), l[1]] }); // a mown lane leads to each lake
const sdfData = new Float32Array(N * N), mown = new Uint8Array(N * N), sdfF = new Uint16Array(N * N * 2);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = (i + .5) / N * WORLD - WORLD / 2, z = (j + .5) / N * WORLD - WORLD / 2; let d = 32, mw = 0;
  for (const r of roads) { const q = Math.abs(r.v ? x - roadX(r, z) : z - roadX(r, x)) - r.w; if (q < d) { d = q; mw = r.mown ? 1 : 0 } }
  for (const l of lanes) if (x > l[0] && x < l[1]) { const q = Math.abs(z - l[2] - 5 * Math.sin(x * .03)) - 5.5; if (q < d) { d = q; mw = 1 } }
  for (const l of lakes) { const q = Math.hypot(x - l[0], z - l[1]) - RW - 38; if (q < d) { d = q; mw = 0 } }
  for (const c of clearings) { const q = Math.hypot(x - c.x, z - c.z) - c.r; if (q < d) { d = q; mw = 0 } }
  sdfData[j * N + i] = Math.max(0, Math.min(255, (d + 16) / 48 * 255)); mown[j * N + i] = mw; sdfF[(j * N + i) * 2 + 1] = T.DataUtils.toHalfFloat(mw); sdfF[(j * N + i) * 2] = T.DataUtils.toHalfFloat(Math.max(0, Math.min(1, (d + 16) / 48)));
}
export function edge(x, z) { // same lookup in JS
  const u = Math.max(0, Math.min(N - 1.001, (x + WORLD / 2) / WORLD * N - .5)), v = Math.max(0, Math.min(N - 1.001, (z + WORLD / 2) / WORLD * N - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i;
  return ((sdfData[k] * (1 - a) + sdfData[k + 1] * a) * (1 - b) + (sdfData[k + N] * (1 - a) + sdfData[k + N + 1] * a) * b) / 255 * 48 - 16;
}
export const isMown = (x, z) => mown[Math.max(0, Math.min(N - 1, Math.floor((z / WORLD + .5) * N))) * N + Math.max(0, Math.min(N - 1, Math.floor((x / WORLD + .5) * N)))];
const r8 = (d, n, wrap) => { const t = new T.DataTexture(d, n, n, T.RedFormat); t.magFilter = t.minFilter = T.LinearFilter; t.wrapS = t.wrapT = wrap; t.unpackAlignment = 1; t.needsUpdate = true; return t };
// ---- flattened corn: a 128 m window that wraps around the truck
const K = 256, trk = new Uint8Array(K * K * 4); let li = null, lj = null;
export const trackTex = (() => { const t = new T.DataTexture(trk, K, K, T.RGBAFormat); t.magFilter = t.minFilter = T.LinearFilter; t.wrapS = t.wrapT = T.RepeatWrapping; t.needsUpdate = true; return t })();
const md = v => ((v % K) + K) % K;
export function moveTracks(x, z) {
  const i = Math.floor(x * 2), j = Math.floor(z * 2), h = K / 2 - 2;
  if (li === null || Math.abs(i - li) > 60 || Math.abs(j - lj) > 60) { trk.fill(0); trackTex.needsUpdate = true }
  else { for (let a = Math.min(i, li); a <= Math.max(i, li); a++) for (const s of [-1, 1]) { const c = md(a + s * h); for (let q = 0; q < K; q++) trk.fill(0, (q * K + c) * 4, (q * K + c) * 4 + 4) } for (let a = Math.min(j, lj); a <= Math.max(j, lj); a++) for (const s of [-1, 1]) { const c = md(a + s * h) * K * 4; trk.fill(0, c, c + K * 4) } }
  li = i; lj = j;
}
export function stamp(x, z, r, peak, dx, dz) { let fresh = 0; const R = Math.ceil(r * 2) + 1, i = Math.floor(x * 2), j = Math.floor(z * 2); for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const ox = (i + a + .5) / 2 - x, oz = (j + b + .5) / 2 - z, d = Math.hypot(ox, oz), v = Math.max(0, Math.min(255 * peak, (r + .3 - d) * 420 * peak)), k = (md(j + b) * K + md(i + a)) * 4; if (v > trk[k]) { if (trk[k] < 150 && v >= 150) fresh++; if (trk[k] < 40) { const ex = dx + ox * .45, ez = dz + oz * .45, l = Math.hypot(ex, ez) || 1; trk[k + 1] = 128 + ex / l * 127; trk[k + 2] = 128 + ez / l * 127 } trk[k] = v } } trackTex.needsUpdate = true; return fresh }

export const U = { uTime: { value: 0 }, uCam: { value: new T.Vector3 }, uCtr: { value: new T.Vector2 }, uTruck: { value: new T.Vector4 }, uDrone: { value: new T.Vector3 }, uSpd: { value: 0 }, uRain: { value: 0 }, uLamp: { value: .35 }, uClear: { value: 0 }, uSM: { value: null }, uSMat: { value: new T.Matrix4 }, uSun: { value: SUN }, uSdf: { value: (() => { const t = new T.DataTexture(sdfF, N, N, T.RGFormat, T.HalfFloatType); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; return t })() }, uTrk: { value: trackTex }, uNear: { value: 28 } };
export const COMMON = /* glsl */`
uniform float uTime,uNear,uSpd,uRain,uLamp;uniform vec3 uCam,uSun,uDrone;uniform vec2 uCtr;uniform vec4 uTruck;uniform sampler2D uSdf,uTrk;
${lakes.map((l, i) => `const vec3 LK${i}=vec3(${l.map(v => v.toFixed(3)).join()});`).join('')}
vec2 lk1(vec2 p,vec3 l,vec2 b){float q=length(p-l.xy);return q<b.x?vec2(q,l.z):b;}
vec2 lakeAt(vec2 p){vec2 b=vec2(999.,0.);b=lk1(p,LK0,b);b=lk1(p,LK1,b);b=lk1(p,LK2,b);b=lk1(p,LK3,b);b.x+=3.*sin(p.x*.09)+2.5*sin(p.y*.11)-${RW.toFixed(1)};return b;}
float hgt(vec2 p){float y=5.*sin(p.x*.0061+1.3)*cos(p.y*.0053)+2.2*sin(p.x*.017+p.y*.013);vec2 l=lakeAt(p);if(l.x<101.){y=mix(y,l.y+.75,1.-smoothstep(34.,100.,l.x));y-=3.4*(1.-smoothstep(-11.,5.,l.x));}return y;}
float bmp(vec2 w,float d){float x=w.x,z=w.y;float a=sin(x*.41+1.3*sin(z*.17))*sin(z*.37+1.1*sin(x*.13)),b=sin(x*1.31+1.9*sin(z*.43))*sin(z*1.17+1.7*sin(x*.57)),p=max(0.,sin(x*.83+2.1*sin(z*.29))*sin(z*.71+2.3*sin(x*.31))-.62),wb=max(0.,sin(x*.061+1.)*sin(z*.053+2.)),c=clamp((d-.4)/.8,0.,1.),q=(d-.2)/.75;return .07*a+.034*b-.34*p*(1.-c)+.02*wb*sin((x+z)*4.6)*(1.-c)-.13*exp(-q*q)+c*(.03*sin(x*6.83)+.03*b);}
float edgeD(vec2 p){return texture2D(uSdf,p/${WORLD}.+.5).r*48.-16.;}
float flat_(vec2 p){vec2 d=abs(p-uTruck.xy);return max(d.x,d.y)>61.?0.:texture2D(uTrk,p/128.).r;}
float h21(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
// gusts drift across the valley; everything that bends reads the same field, so waves line up from stalk to horizon
float gust(vec2 p){vec2 q=p-vec2(.8,.6)*uTime*7.5;return smoothstep(.24,.82,vn(q*.042)*.62+vn(q*.12+3.)*.38+uRain*.10);}
vec3 sky(vec3 d){float h=max(d.y,0.);float s=max(dot(d,uSun),0.);vec3 c=mix(vec3(.72,.71,.63),vec3(.255,.385,.495),smoothstep(0.,.24,h));c=mix(c,vec3(.084,.194,.336),smoothstep(.14,.70,h));
float az=.5+.5*dot(normalize(d.xz+1e-4),normalize(uSun.xz));c*=mix(vec3(.86,.94,1.),vec3(1.15,1.12,1.07),az);c+=vec3(1.,.96,.84)*(pow(s,6.)*.17+pow(s,40.)*.5);return mix(c,mix(vec3(.40,.435,.44),vec3(.13,.16,.18),smoothstep(0.,.55,h))*(.85+.3*az),uRain);}
vec3 haze(vec3 c,vec3 w){vec3 v=w-uCam;float l=length(v);v/=l;v.y=max(v.y,.015);return mix(c,sky(v),1.-exp(-l*(.00085+.00395*uRain)-pow(l*.00105,2.)));}
vec3 cornTint(vec3 t,vec2 w,float y){t*=.86+.42*gust(w)*smoothstep(.8,2.4,y);float g=dot(t,vec3(.3,.6,.1));float r=vn(w*.035)*.6+vn(w*.4)*.4;float patchMask=smoothstep(.555,.685,vn(w*.14+7.)*.76+vn(w*1.9)*.24);
vec3 green=t*vec3(.225,.345,.255)*(.91+.18*r);
return mix(green,vec3(.91,.68,.18)*g,patchMask*smoothstep(1.76,2.38,y)*.76);}
`;
export const FRAG = /* glsl */`
#include <packing>
uniform sampler2D uSM;uniform mat4 uSMat;
float px(vec2 p){uvec2 q=uvec2(ivec2(floor(p))+ivec2(65536))*uvec2(1597334677u,3812015801u);uint n=(q.x^q.y)*1597334677u;n^=n>>15;n*=2246822519u;n^=n>>13;return float(n>>8)/16777216.;}
float shadowAt(vec3 w){vec3 c=(uSMat*vec4(w,1.)).xyz;if(c.x<.003||c.y<.003||c.x>.997||c.y>.997||c.z>1.)return 1.;float r=px(gl_FragCoord.xy)*6.283,k=0.;for(int i=0;i<6;i++){float a=r+float(i)*2.4,q=sqrt(float(i)+.5)*.00042;k+=step(c.z-.0016,unpackRGBAToDepth(texture2D(uSM,c.xy+vec2(cos(a),sin(a))*q)));}
vec2 e=abs(c.xy-.5);return mix(k/6.,1.,smoothstep(.42,.49,max(e.x,e.y)));}
#define SUNC (vec3(1.91,1.80,1.57)*(1.-.90*uRain))
#define AMB mix(vec3(.29,.355,.41),vec3(.52,.575,.60),uRain)
vec3 beam(vec3 w,vec3 n){if(uLamp<=0.)return vec3(0.);vec2 f=vec2(sin(uTruck.z),cos(uTruck.z)),r=vec2(f.y,-f.x);float k=0.;for(int i=0;i<2;i++){vec2 o=uTruck.xy+f*2.8+r*(float(i)*1.5-.75);vec2 t=w.xz-o;float q=length(t)+.01;vec3 L=normalize(vec3(o.x,uTruck.w+1.,o.y)-w);k+=smoothstep(.86,.985,dot(t,f)/q)/(1.+q*q*.006)*smoothstep(55.,18.,q)*smoothstep(.5,7.,q)*(.3+.9*max(dot(n,L),0.));}return vec3(1.,.93,.80)*k*uLamp;}
vec3 cornLit(vec3 a,vec3 n,vec3 w,float y,vec3 v,float sh){float nl=dot(n,uSun);float wrap=clamp(nl*.65+.35,0.,1.);float back=pow(max(dot(-v,uSun),0.),3.);float deep=mix(.22,1.,smoothstep(.6,2.2,y));float ao=mix(.09,1.,smoothstep(.05,2.1,y));
float sp=pow(max(dot(n,normalize(uSun+v)),0.),32.)*.27;return (a*(SUNC*wrap*deep*sh+AMB*(.75+.25*n.y))+a*vec3(1.03,1.19,.96)*back*(1.-.84*uRain)*deep*sh+SUNC*sp*.42*deep*sh)*ao*(1.-.25*uRain)+a*beam(w,n)*1.3+AMB*uRain*pow(1.-max(dot(n,v),0.),3.)*.16*smoothstep(.8,2.2,y);}
`;
const EDGE = /* glsl */`float edgeS(vec2 p){vec2 q=(p/${WORLD}.+.5)*1024.-.5,i=floor(q),f=q-i;f=f*f*(3.-2.*f)*.35+f*.65;float a=texture2D(uSdf,(i+.5)/1024.).r,b=texture2D(uSdf,(i+vec2(1.5,.5))/1024.).r,c=texture2D(uSdf,(i+vec2(.5,1.5))/1024.).r,d=texture2D(uSdf,(i+1.5)/1024.).r;return mix(mix(a,b,f.x),mix(c,d,f.x),f.y)*48.-16.;}`;
const mat = (o) => new T.ShaderMaterial({ uniforms: { ...U, ...(o.u || {}) }, vertexShader: COMMON + o.v, fragmentShader: COMMON + FRAG + EDGE + o.f, side: o.side ?? T.FrontSide, alphaToCoverage: !!o.a2c });

export function buildWorld(scene, tex, cornGeo) {
  const noCull = m => { m.frustumCulled = false; scene.add(m); return m };
  // sky
  noCull(new T.Mesh(new T.SphereGeometry(3000, 48, 24), mat({ side: T.BackSide, v: `varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position+uCam,1.);}`, f: `varying vec3 d;float fb(vec2 p){float s=0.,a=.51;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.;a*=.5;}return s;}void main(){vec3 v=normalize(d);vec3 c=sky(v);if(v.y>.012){vec2 p=v.xz/(v.y+.14);p.y+=uTime*.006;vec2 q=vec2(fb(p*vec2(.7,1.9)),fb(p*vec2(.8,1.7)+5.2));float a=fb(p*vec2(.8,2.6)+q*1.5);float k=smoothstep(.42,.77,a)*smoothstep(.012,.13,v.y);float lit=smoothstep(.85,.4,fb(p*vec2(.8,2.6)+q*1.5+normalize(uSun.xz)*.22));float s=max(dot(v,uSun),0.);vec3 cl=mix(vec3(.30,.365,.44),vec3(.81,.815,.79),lit)*(1.+pow(s,8.)*.7);cl=mix(cl,mix(vec3(.10,.125,.14),vec3(.36,.39,.395),lit),uRain);c=mix(c,cl,mix(k*.64,smoothstep(.0,.2,v.y)*.8,uRain));}
float s=max(dot(v,uSun),0.);c+=(1.-uRain)*vec3(8.,7.95,7.6)*smoothstep(.9993,.99975,s);gl_FragColor=vec4(c,1.);}` }))).renderOrder = 5;
  // ground and far canopy share one disc that rides under the camera
  const g = new T.BufferGeometry(), P = [], I = [], S = 144, R = 84; for (let r = 0; r <= R; r++) { const q = r / R, d = q * 12 + Math.pow(q, 4.2) * 2300; for (let s = 0; s <= S; s++) { const a = s / S * Math.PI * 2; P.push(Math.cos(a) * d, 0, Math.sin(a) * d); if (r < R && s < S) { const k = r * (S + 1) + s; I.push(k, k + 1, k + S + 1, k + 1, k + S + 2, k + S + 1) } } }
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I);
  const disc = lift => `varying vec3 w;void main(){w=vec3(position.x+uCam.x,0.,position.z+uCam.z);w.y=hgt(w.xz)+${lift}+bmp(w.xz,edgeD(w.xz))*smoothstep(34.,15.,length(position.xz))*step(${lift},1.);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`;
  const ground = noCull(new T.Mesh(g, mat({ side: T.DoubleSide, u: { uG: { value: tex.ground }, uV: { value: tex.gravel }, uN: { value: tex.graveln } }, v: disc('0.'), f: `uniform sampler2D uG,uV,uN;varying vec3 w;void main(){vec2 lk=lakeAt(w.xz);if(lk.x<8.&&hgt(w.xz)<lk.y-.02)discard;float d=edgeS(w.xz);float l=length(w-uCam);vec3 t=texture2D(uG,w.xz*.23).rgb*.6+texture2D(uG,w.zx*.057).rgb*.4;float g=dot(t,vec3(.33));float n=vn(w.xz*.9),m=vn(w.xz*.12);
float near=smoothstep(70.,14.,l);vec2 ga=w.xz/2.3,gb=w.zx*vec2(-1.,1.)/2.9+.37;float mx=smoothstep(.35,.65,vn(w.xz*.55));vec3 al=mix(texture2D(uV,ga).rgb,texture2D(uV,gb).rgb,mx);vec3 na=texture2D(uN,ga).rgb*2.-1.,nb=texture2D(uN,gb).rgb*2.-1.;vec2 nn=mix(na.xy,vec2(-nb.y,nb.x),mx)*near;float hh=mix(na.z,nb.z,mx)*.5+.5;
float str=vn(vec2(d*8.5+m*2.5,dot(w.xz,vec2(.17,.13))))*.6+vn(vec2(d*23.,dot(w.xz,vec2(.31,.23))))*.4;float lane=smoothstep(.2,-1.2,d);float trk=smoothstep(.46,.68,str)*lane;float rut=smoothstep(1.1,.0,abs(d+3.1+m*.5));nn*=1.-.55*rut;nn+=(vn(w.zx*1.3)-.5)*.3*near;
float fb=smoothstep(60.,20.,l),b0=bmp(w.xz,d);vec2 bg=vec2(bmp(w.xz+vec2(.12,0.),d)-b0,bmp(w.xz+vec2(0.,.12),d)-b0)/.12*fb;nn+=bg*1.5;vec3 N=normalize(vec3(-nn.x*.95,1.,-nn.y*.95));vec3 dirt=al*mix(vec3(1.41,1.38,1.30),vec3(1.78,1.70,1.58),m);vec3 pack=vec3(.30,.235,.165)*(.75+.5*vn(w.xz*17.));dirt=mix(dirt,pack,clamp(rut*.55+smoothstep(.5,.2,hh)*.25,0.,.8));dirt*=1.-.42*trk*(.5+.5*rut);dirt*=.86+.28*vn(w.xz*.31);dirt*=1.+clamp(b0*2.6,-.42,.2)*fb;
float mwn=smoothstep(.35,.65,texture2D(uSdf,w.xz/2048.+.5).g)*smoothstep(1.,-.6,d);if(mwn>.01){vec2 a1=w.xz*mat2(.8,.6,-.6,.8),a2=w.xz*mat2(.95,-.31,.31,.95),a3=w.xz*mat2(.3,.95,-.95,.3);float s1=vn(a1*vec2(34.,4.)),s2=vn(a2*vec2(5.,41.)),s3=vn(a3*vec2(27.,3.3)),st=max(max(s1,s2),s3);float gy=vn(w.xz*.35)*.6+vn(w.xz*2.1)*.4;vec3 lit_=mix(vec3(.66,.55,.31),vec3(.37,.38,.17),smoothstep(.42,.74,gy))*(.30+1.05*smoothstep(.45,.95,st));lit_=mix(lit_,vec3(.20,.15,.09),smoothstep(.5,.2,st)*.7);dirt=mix(dirt,lit_,mwn*.93);nn=mix(nn,vec2(s1-s2,s3-s1)*1.6*near,mwn*.8);N=normalize(vec3(-nn.x*.95,1.,-nn.y*.95));}
if(lk.x<44.){float me=vn(w.xz*.3)*.6+vn(w.xz*3.)*.4;vec3 md=mix(vec3(.15,.19,.065),vec3(.34,.30,.13),smoothstep(.3,.75,me))*(.55+.45*vn(w.xz*vec2(23.,27.))+.3*vn(w.xz*7.));float up=hgt(w.xz)-lk.y;vec3 sand=vec3(.40,.345,.25)*(.75+.4*vn(w.xz*11.));md=mix(sand*mix(.5,1.,smoothstep(.0,.22,up)),md,smoothstep(.35,.72,up+(me-.5)*.3));dirt=mix(dirt,md,smoothstep(44.,34.,lk.x)*(1.-mwn));}
vec3 soil=vec3(.13,.098,.07)*(.6+g*1.5);vec3 grass=mix(vec3(.155,.17,.075),vec3(.33,.285,.15),n)*(.45+.5*vn(w.xz*5.)+.5*vn(w.xz*vec2(29.,31.)));vec3 c=mix(dirt,grass,smoothstep(-1.5+n,-.1+n*.7,d+hh*.5-.3)*.9);c=mix(c,soil,smoothstep(.5,1.4,d));
float sh=0.;vec2 sd=normalize(uSun.xz);float far=smoothstep(16.,26.,length(w.xz-uTruck.xy));for(int i=1;i<5;i++)sh=max(sh,smoothstep(.2,1.3,edgeD(w.xz+sd*float(i)*1.25+(n-.5)*1.2))*(1.-float(i)*.07));sh=max(sh,smoothstep(.3,1.2,d));
float sun=(1.-sh*.88*mix(.55,1.,far))*shadowAt(w);float nl=max(dot(N,uSun),0.)*1.42;sun*=mix(1.,smoothstep(.12,.5,hh),.45*near);vec3 lit=SUNC*nl*sun+AMB*mix(1.,.55,smoothstep(.2,1.4,d));vec3 V=normalize(uCam-w);vec3 o=c*mix(1.,.52,uRain)*(lit+beam(w,N))+SUNC*sun*pow(max(dot(N,normalize(uSun+V)),0.),22.)*.05*near;
if(uRain>0.){float road=smoothstep(.6,-.6,d);float pud=smoothstep(.0,-.05,b0+(vn(w.xz*.8)-.5)*.07-.012+.03*rut*0.)*road*fb;vec2 rp=vec2(0.);if(l<30.)for(int i=0;i<2;i++){vec2 g0=w.xz*(2.6+float(i)*1.3)+float(i)*7.3,ic=floor(g0),fc=fract(g0)-.5;float ph=fract(uTime*(1.1+float(i)*.3)+h21(ic));float rr=length(fc);rp+=fc/max(rr,.05)*sin((rr-ph*.5)*50.)*smoothstep(.10,.0,abs(rr-ph*.5))*(1.-ph);}
vec3 Nw=normalize(mix(vec3(N.x*.55,1.,N.z*.55),vec3(rp.x*.12,1.,rp.y*.12),pud));vec3 rf=reflect(-V,Nw);rf.y=abs(rf.y);float fr=.03+.97*pow(1.-max(dot(Nw,V),0.),5.);vec3 sk=sky(rf);float corn=smoothstep(.42,.12,rf.y)*smoothstep(-9.,-1.,d);sk=mix(sk,vec3(.07,.085,.045),corn*.8);o=mix(o,o*.35,pud*.8);o+=sk*fr*mix(.40,1.,pud)*mix(.5,1.,road)*uRain;vec2 lf=vec2(sin(uTruck.z),cos(uTruck.z));}
// Soft underbody and tyre contact shadows in the existing road pass.
vec2 rel=w.xz-uTruck.xy;
if(dot(rel,rel)<20.) {
  vec2 axis=vec2(sin(uTruck.z),cos(uTruck.z));
  vec2 localP=vec2(abs(dot(rel,vec2(axis.y,-axis.x))),dot(rel,axis));
  vec2 boxD=max(abs(localP)-vec2(.54,2.05),0.);
  vec2 tyreD=vec2(localP.x-.93,min(abs(localP.y-1.45),abs(localP.y+2.5)));
  o*=1.-.49*(1.-smoothstep(.0,1.38,dot(boxD,boxD)));
  o*=1.-.63*(1.-smoothstep(.0,.24,dot(tyreD,tyreD)));
}
gl_FragColor=vec4(haze(o,w),1.);}` })));
  ground.renderOrder = 4; const canopy = noCull(new T.Mesh(g, mat({ side: T.DoubleSide, v: disc('2.05'), f: `varying vec3 w;void main(){float c0=length(w.xz-uCam.xz);if(c0<62.+px(gl_FragCoord.xy)*12.||edgeD(w.xz)<1.1)discard;float l=length(w-uCam);float n=vn(w.xz*1.7),r=vn(w.xz*vec2(3.4,.8));float row=mix(.5+.5*sin(w.x*3.14159),.5,smoothstep(60.,240.,l));vec3 a=cornTint(vec3(.25,.33,.09)*(.60+.35*n+.25*r+.16*row),w.xz,2.25);vec3 v=normalize(w-uCam);gl_FragColor=vec4(haze(cornLit(a,normalize(vec3(uSun.x*.5,1.,uSun.z*.5)),w,1.72,-v,1.),w),1.);}` })));
  // near corn: your plant at three levels of detail. Only plants inside the view are sent to the GPU, nearest first.
  const wrap = t => `vec2 wr(vec2 p){return p+floor((uCtr-p)/${t.toFixed(1)}+.5)*${t.toFixed(1)};}`;
  const cornV = `attribute vec4 ip;varying vec2 vU;varying vec3 w,n;varying float y;void main(){vU=uv;vec2 c=ip.xy;float ly=step(2.,ip.z);float gr=step(ip.z,0.);float s=abs(ip.z)-2.*ly;vec3 tk=texture2D(uTrk,c/128.).rgb;float f=max(tk.r,ly);vec2 sa=uTruck.xy-uCam.xz,sb=c-uCam.xz;float st=clamp(dot(sb,sa)/max(dot(sa,sa),.1),0.,.93);s*=dot(sa,sa)<240.?mix(.74,1.,smoothstep(.6,1.4,length(sb-sa*st))):1.;float a=ip.w*43.;mat2 R=mat2(cos(a),-sin(a),sin(a),cos(a));vec3 p=position*s;p.xz=R*p.xz;n=normal;n.xz=R*n.xz;n=normalize(n+vec3(0.,.4,0.));y=gr>.5?1.05+position.y*1.5:position.y;
float g=gust(c),ph=ip.w*6.283;vec2 W=vec2(.8,.6),X=vec2(-.6,.8);
vec2 lean=W*(.05+.42*g+(.035+.13*g)*sin(uTime*(4.6+ip.w*1.5)+ph+dot(c,W)*.4))+X*(.03+.07*g)*sin(uTime*(3.4+ip.w)+ph*2.);
vec2 t=c-uTruck.xy,fw=vec2(sin(uTruck.z),cos(uTruck.z)),rt=vec2(fw.y,-fw.x);float bk=-dot(t,fw),lat=dot(t,rt),sg=lat<0.?-1.:1.,al=abs(lat),tm=max(bk-1.,0.)/max(uSpd,4.),v01=min(uSpd/16.,1.);
float hit=(1.-smoothstep(.94,2.35,al))*smoothstep(-3.85,-2.15,bk)*v01;
float rebound=exp(-tm*3.1);
lean+=hit*rebound*(rt*sg*(.64+.33*cos(tm*12.+ph*.22))+fw*.28*cos(tm*10.));
vec2 dd=c-uDrone.xz;float dw=exp(-dot(dd,dd)*.05)*smoothstep(9.,2.5,uDrone.y-hgt(c));lean+=normalize(dd+.01)*dw*(.5+.3*sin(uTime*13.+ph));
float yy=position.y*s,rl=length(position.xz)*s,an=atan(position.z,position.x);vec2 od=rl>.02?p.xz/rl:vec2(0.);float fl=sin(uTime*(6.5+ip.w*3.)+position.y*7.+an*2.+ph),stir=.18+g+hit*exp(-tm*1.2)*1.6+dw*2.;
p.y+=fl*rl*.085*stir;p.xz+=(W*g*.20+vec2(-od.y,od.x)*cos(uTime*(5.2+ip.w*2.)+position.y*5.+an+ph)*.09*stir)*rl;
p.xz+=lean*yy*yy*.27;p.y-=dot(lean,lean)*yy*yy*.10;tk.gb=mix(tk.gb,vec2(cos(ip.w*71.),sin(ip.w*71.))*.5+.5,ly);float fold=f*(.73+.27*smoothstep(.0,1.45,yy));
vec2 push=tk.gb*2.-1.;
p.xz+=push*yy*fold*(1.43-.48*fold);
n=normalize(n+vec3(push.x*.35,.56,push.y*.35)*fold);p.y+=ly*ip.w*.05;if(ly>.5)y=1.95+ip.w*.65;p.xz+=vec2(cos(a),sin(a))*yy*f*.16;
p.y*=mix(1.,mix(.065+.15*ip.w*ip.w,.055+.05*ip.w,ly),fold*fold);y*=mix(1.,.45,f);
w=vec3(c.x+p.x,hgt(c)+p.y,c.y+p.z);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`;
  const cm = mat({ side: T.DoubleSide, a2c: true, u: { uM: { value: tex.corn } }, v: cornV, f: `uniform sampler2D uM;varying vec2 vU;varying vec3 w,n;varying float y;void main(){vec4 t=texture2D(uM,vU);if(t.a<.35)discard;vec3 v=normalize(w-uCam);vec3 N=normalize(n);if(!gl_FrontFacing)N=normalize(vec3(-N.x,N.y,-N.z));float g=dot(t.rgb,vec3(.3,.6,.1));vec3 al=cornTint(t.rgb,w.xz,y)*(.75+g*.7);vec3 c=cornLit(al,N,w,y,-v,shadowAt(w));gl_FragColor=vec4(haze(c,w),1.);}` });
  const mk = (g, max, m) => { const q = new T.InstancedBufferGeometry().copy(g), a = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(T.DynamicDrawUsage); q.setAttribute('ip', a); q.instanceCount = 0; const o = noCull(new T.Mesh(q, m)); return { q, a, n: 0, max, o } };
  const lods = [mk(cornGeo.hi, 700, cm), mk(cornGeo.near, 1800, cm), mk(cornGeo.low, 5200, cm)];
  const gg = new T.BufferGeometry(), gp = [], gu = [], gi = [], gq = []; for (let b = 0; b < 15; b++) { const a = b * 2.4, r0 = .02 + (b % 5) * .035, L = .34 + (b * 7 % 11) * .032, bend = .08 + (b * 5 % 7) * .045, ca = Math.cos(a), sa = Math.sin(a), k = gp.length / 3; for (let i = 0; i <= 3; i++) { const t = i / 3, o = r0 + bend * t * t, h = L * t * (1 - .25 * t * bend * 3), wd = .011 * (1 - t * .92); for (const s of [-1, 1]) { gp.push(ca * o - sa * wd * s, h, sa * o + ca * wd * s); gq.push(ca * .5, .8, sa * .5); gu.push((.40 + s * .06) / 3, .25 + t * .5) } if (i < 3) gi.push(k + i * 2, k + i * 2 + 1, k + i * 2 + 2, k + i * 2 + 1, k + i * 2 + 3, k + i * 2 + 2) } }
  gg.setAttribute('position', new T.Float32BufferAttribute(gp, 3)); gg.setAttribute('normal', new T.Float32BufferAttribute(gq, 3)); gg.setAttribute('uv', new T.Float32BufferAttribute(gu, 2)); gg.setIndex(gi); const tuft = mk(gg, 3600, cm);
  // a small ring around the truck also casts real leaf shadows
  const caster = mk(cornGeo.low, 2600, new T.ShaderMaterial({ vertexShader: 'void main(){gl_Position=vec4(2.);}', fragmentShader: 'void main(){discard;}' })); caster.o.castShadow = true; caster.o.customDepthMaterial = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ...U, uM: { value: tex.corn } }, vertexShader: COMMON + cornV, fragmentShader: '#include <packing>\nuniform sampler2D uM;varying vec2 vU;void main(){if(texture2D(uM,vU).a<.35)discard;gl_FragColor=packDepthToRGBA(gl_FragCoord.z);}' });
  caster.o.onBeforeShadow = () => { caster.q.instanceCount = caster.n }; caster.o.onAfterShadow = () => { caster.q.instanceCount = 0 };
  const DX = .92, DZ = .5, BK = 16, bk = Array.from({ length: BK }, () => ({ d: new Float32Array(4 * 900), n: 0 }));
  const hash = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296 };
  const plant = (i, j, r) => { const r2 = hash(i + 911, j - 77), x = (i + .5) * DX + (r2 - .5) * .24, z = (j + .5) * DZ + (r - .5) * .34, e = edge(x, z); return [x, z, e > .5 + r * .8 ? .84 + .3 * r2 : e < -.2 && r2 > .52 && isMown(x, z) ? 2.6 + .4 * r : 0] };
  const flush = l => { l.a.clearUpdateRanges(); l.a.addUpdateRange(0, l.n * 4); l.a.needsUpdate = true };
  function select(cam, dir, tx, tz, detail) { // detail 0..1
    const R = U.uNear.value + 2, cx = cam.position.x, cz = cam.position.z, half = Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) + .14, cs = Math.cos(Math.min(3.1, half)), l = Math.hypot(dir.x, dir.z) || 1, fx = dir.x / l, fz = dir.z / l; bk.forEach(b => b.n = 0);
    for (let i = Math.floor((cx - R) / DX); i <= (cx + R) / DX; i++) for (let j = Math.floor((cz - R) / DZ); j <= (cz + R) / DZ; j++) { const dx = (i + .5) * DX - cx, dz = (j + .5) * DZ - cz, d = Math.hypot(dx, dz); if (d < 1.5 || d > R || (d > 4 && dx * fx + dz * fz < d * cs)) continue; const r = hash(i, j); if (d > R - 3 + r * 3) continue; const p = plant(i, j, r); if (!p[2]) continue; const b = bk[Math.min(BK - 1, d / R * BK | 0)]; if (b.n < 900) { b.d.set([p[0], p[1], p[2], r], b.n * 4); b.n++ } }
    lods.forEach(o => o.n = 0); const h = 4.5 + 4.5 * detail, m = 10 + 7 * detail; bk.forEach((b, k) => { const d = (k + .5) / BK * R, o = lods[d < h ? 0 : d < m ? 1 : 2], c = Math.min(b.n, o.max - o.n); o.a.array.set(b.d.subarray(0, c * 4), o.n * 4); o.n += c }); lods.forEach(o => { o.q.instanceCount = o.n; flush(o) });
    tuft.n = 0; const Gs = 12 + 14 * detail, S = .42; for (let i = Math.floor((cx - Gs) / S); i <= (cx + Gs) / S; i++) for (let j = Math.floor((cz - Gs) / S); j <= (cz + Gs) / S; j++) { const dx = i * S - cx, dz = j * S - cz, d = Math.hypot(dx, dz); if (d > Gs || d < U.uClear.value || (d > 3 && dx * fx + dz * fz < d * cs) || tuft.n >= tuft.max) continue; const r = hash(i + 5, j + 9), r2 = hash(i - 31, j + 17), x = (i + r) * S, z = (j + r2) * S, e = edge(x, z); const sh = e < -1 ? shore(x, z) : 99; let big = 1; if (sh < 38) { if (sh < 1.5 + r * 3 || r2 < (sh < 9 ? .2 : .58 + .4 * Math.sin(x * .7 + Math.sin(z * .5) * 2) * Math.sin(z * .63 + 1))) continue; big = sh < 7 ? 2.1 : .8 } else if (e < -1.35 + r * .9 || e > .95 || r2 < .22) continue; tuft.a.array.set([x, z, -(.55 + r * .75) * (sh < 38 ? big : e < -.6 ? .6 : 1) * Math.min(1, (Gs - d) / 4), r], tuft.n * 4); tuft.n++ } tuft.q.instanceCount = tuft.n; flush(tuft);
    caster.n = 0; const Q = 17; for (let i = Math.floor((tx - Q) / DX); i <= (tx + Q) / DX; i++) for (let j = Math.floor((tz - Q) / DZ); j <= (tz + Q) / DZ; j++) { const dx = (i + .5) * DX - tx, dz = (j + .5) * DZ - tz; if (dx * dx + dz * dz > Q * Q || caster.n >= caster.max) continue; const r = hash(i, j), p = plant(i, j, r); if (p[2]) { caster.a.array.set([p[0], p[1], p[2], r], caster.n * 4); caster.n++ } } flush(caster);
  }
  // mid corn: crossed rows of the baked sprite
  const T2 = 148.5, W = 5.4, step = 2.25, q = new T.InstancedBufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); q.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); q.setIndex([0, 1, 2, 0, 2, 3]);
  const c = []; for (const dir of [0, 1]) for (let i = 0; i < T2 / step; i++) for (let j = 0; j < Math.floor(T2 / W); j++) { const a = (i + .5) * step + (rnd() - .5) * .5, b = (j + .5) * T2 / Math.floor(T2 / W); c.push(dir ? a : b, dir ? b : a, dir, rnd()) }
  q.setAttribute('ip', new T.InstancedBufferAttribute(new Float32Array(c), 4)); q.instanceCount = c.length / 4;
  canopy.renderOrder = 3; noCull(new T.Mesh(q, mat({ side: T.DoubleSide, a2c: true, u: { uM: { value: tex.row } }, v: `attribute vec4 ip;varying vec2 vU;varying vec3 w;varying float y;${wrap(T2)}void main(){vec2 c=wr(ip.xy);vU=vec2(uv.x+ip.w,uv.y);float s=.92+.2*fract(ip.w*7.);y=uv.y*2.7;vec2 e=ip.z>.5?vec2(0.,1.):vec2(1.,0.);c+=e*position.x*5.5;float g=gust(ip.xy+floor((uCtr-ip.xy)/148.5+.5)*148.5);c+=vec2(.8,.6)*uv.y*uv.y*(.08+.62*g+(.05+.17*g)*sin(uTime*(4.6+ip.w*1.5)+ip.w*6.+dot(c,vec2(.8,.6))*.4));w=vec3(c.x,hgt(c)+uv.y*2.7*s,c.y);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    f: `uniform sampler2D uM;varying vec2 vU;varying vec3 w;varying float y;void main(){if(length(w.xz-uCam.xz)<uNear-.5+vn(w.xz*2.)*2.)discard;if(edgeD(w.xz)<1.)discard;if(flat_(w.xz)>.6&&y>.25)discard;vec4 t=texture2D(uM,vU);float l=length(w-uCam);if(t.a<mix(.42,.2,smoothstep(12.,60.,l)))discard;vec3 v=normalize(w-uCam);vec3 N=normalize(vec3(uSun.x*.35,.9,uSun.z*.35)-v*vec3(.35,0.,.35));vec3 c=cornLit(cornTint(t.rgb,w.xz,y),N,w,y,-v,1.);gl_FragColor=vec4(haze(c,w),1.);}` }))).renderOrder = 2;
  // lake water: sky and shoreline reflections, wind ripples that follow the gusts, sun glitter
  const wg = new T.CircleGeometry(RW + 12, 64); wg.rotateX(-Math.PI / 2); const wm = mat({ v: `varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`, f: `varying vec3 w;float wv(vec2 p){float t=uTime;return vn(p*.55+vec2(t*.5,t*.35))*.55+vn(p*mat2(.8,.6,-.6,.8)*1.7+vec2(-t*.6,t*.9))*.28+vn(p*mat2(.6,-.8,.8,.6)*4.9+vec2(t*1.4,-t*.8))*.12;}void main(){float dp=w.y-hgt(w.xz);if(dp<0.)discard;float l=length(w-uCam),g=gust(w.xz),e=.10+l*.012;float a=wv(w.xz);vec2 n2=vec2(wv(w.xz+vec2(e,0.))-a,wv(w.xz+vec2(0.,e))-a)/e*(.022+.045*g+.03*uRain)*(.12+.88*smoothstep(95.,8.,l));
if(uRain>0.&&l<40.)for(int i=0;i<2;i++){vec2 g0=w.xz*(1.9+float(i)*.8)+float(i)*7.3,ic=floor(g0),fc=fract(g0)-.5;float ph=fract(uTime*(1.+float(i)*.3)+h21(ic)),rr=length(fc);n2+=fc/max(rr,.05)*sin((rr-ph*.5)*44.)*smoothstep(.1,0.,abs(rr-ph*.5))*(1.-ph)*.10;}
vec3 N=normalize(vec3(-n2.x,1.,-n2.y)),V=normalize(uCam-w),r=reflect(-V,N);r.y=abs(r.y);float fr=.03+.97*pow(1.-max(dot(N,V),0.),5.);vec3 sk=sky(r);sk=mix(sk,vec3(.075,.105,.035),smoothstep(.10,.03,r.y)*.85);vec3 deep=mix(vec3(.15,.175,.12),vec3(.030,.112,.150),smoothstep(0.,1.3,dp))*mix(1.,.6,uRain);vec3 c=mix(deep*(1.2+g*.3),sk,clamp(fr*.62,0.,.50));c+=(1.-uRain)*vec3(5.,4.2,2.9)*pow(max(dot(r,uSun),0.),420.);c=mix(c,vec3(.42,.42,.36)*mix(1.,.6,uRain),smoothstep(.10,.0,dp+(a-.5)*.09)*.5);gl_FragColor=vec4(haze(c,w),1.);}` });
  for (const l of lakes) { const m = new T.Mesh(wg, wm); m.position.set(l[0], l[2], l[1]); m.renderOrder = 4; scene.add(m) }
  // rain: streaks that wrap around the camera and slant with speed
  const rn = 5200, rp = [], rk = []; for (let i = 0; i < rn; i++) { const x = rnd() * 36, y = rnd() * 20, z = rnd() * 36, q = rnd(); for (const e of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { rp.push(x, y, z); rk.push(e[0], e[1], q) } }
  const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.Float32BufferAttribute(rp, 3)); rg.setAttribute('k', new T.Float32BufferAttribute(rk, 3));
  const rain = noCull(new T.Mesh(rg, new T.ShaderMaterial({ uniforms: { ...U, uCv: { value: new T.Vector3 } }, transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: COMMON + 'uniform vec3 uCv;attribute vec3 k;varying float al;varying vec2 q;void main(){vec3 b=vec3(36.,20.,36.);vec3 vel=vec3(3.4,-17.-5.*k.z,2.6);vec3 p=mod(position+vel*uTime-uCam,b)-b*.5+uCam;vec3 rel=vel-uCv;vec3 d=normalize(rel);float L=min(length(rel)*.026,1.1);vec3 V=normalize(p-uCam);vec3 s=normalize(cross(d,V));float l=length(p-uCam);p+=-d*L*k.y+s*k.x*(.0035+.00075*l);q=vec2(k.x,k.y);al=smoothstep(1.2,4.,l)*smoothstep(18.,9.,l)*(.5+.5*k.z);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}', fragmentShader: 'varying float al;varying vec2 q;void main(){gl_FragColor=vec4(vec3(.72,.78,.80),al*.34*(1.-q.x*q.x)*(1.-q.y*.7));}' }))); rain.renderOrder = 8; rain.visible = false;
  return { select, lods, rain };
}
// lets ordinary lit materials (truck, drone, barns) sit in the same haze, with optional paint code using local position vL
export function inWorld(m, paint = '') { m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vWp,vL;void main() {').replace('#include <project_vertex>', `#include <project_vertex>
vec4 wq=vec4(transformed,1.);
#ifdef USE_INSTANCING
wq=instanceMatrix*wq;
#endif
vWp=(modelMatrix*wq).xyz;vL=position;`); s.fragmentShader = s.fragmentShader.replace('void main() {', COMMON + 'varying vec3 vWp,vL;float gDirt=0.;void main() {').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.95,gDirt);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=1.-gDirt;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat*=1.-gDirt;\n#endif').replace('#include <color_fragment>', '#include <color_fragment>\n' + paint).replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb=haze(gl_FragColor.rgb,vWp);') }; m.customProgramCacheKey = () => paint; return m }
