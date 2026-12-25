// The camera: scene -> occlusion -> bloom and sun shafts -> motion blur, lens and grade.
import * as T from 'three';
import { SUN } from './world.js';
const VS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', RND = 'float h(vec2 p){uvec2 q=uvec2(ivec2(floor(p))+ivec2(65536))*uvec2(1597334677u,3812015801u);uint n=(q.x^q.y)*1597334677u;n^=n>>15;n*=2246822519u;n^=n>>13;return float(n>>8)/16777216.;}';
export function makePost(R, U) {
  const half = (d = {}) => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false, ...d });
  const main = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4, depthTexture: new T.DepthTexture(4, 4, T.UnsignedIntType) });
  const ao = half(), ray = half(), mips = [half(), half(), half(), half()], ups = [half(), half(), half()];
  const scene = new T.Scene(), quad = new T.Mesh(new T.PlaneGeometry(2, 2)), oc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; scene.add(quad);
  const L = { uDirt: { value: 0 }, uWet: { value: 0 }, uFlow: { value: 0 }, uLeaf: { value: 0 }, uCab: { value: 0 }, uWind: { value: 0 }, uB: { value: new T.Matrix4 } };
  const S = { inv: { value: new T.Matrix4 }, prev: { value: new T.Matrix4 }, tD: { value: main.depthTexture }, tC: { value: main.texture }, px: { value: new T.Vector2 }, sun: { value: new T.Vector3 }, asp: { value: 1 }, uTime: U.uTime, uCam: U.uCam, uTruck: U.uTruck, uDrone: U.uDrone, uRain: U.uRain };
  const mk = (f, u = {}) => new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { ...S, ...u }, vertexShader: VS, fragmentShader: `varying vec2 u;uniform mat4 inv,prev;uniform sampler2D tD,tC;uniform vec2 px;uniform vec3 sun,uCam,uDrone;uniform vec4 uTruck;uniform float asp,uTime,uRain;${RND}vec3 wp(vec2 q,float d){vec4 p=inv*vec4(vec3(q,d)*2.-1.,1.);return p.xyz/p.w;}` + f });
  const pass = (m, t) => { quad.material = m; R.setRenderTarget(t); R.render(scene, oc) };
  // contact shading from the depth buffer
  const mAO = mk(`vec2 sn(vec2 q){return (floor(q/px)+.5)*px;}void main(){vec2 u0=sn(u+px*.25);float d=texture2D(tD,u0).r;if(d>.99999){gl_FragColor=vec4(1.);return;}vec3 p=wp(u0,d);float l=distance(p,uCam);if(l>90.){gl_FragColor=vec4(1.,l,0.,1.);return;}vec3 a=wp(u0+vec2(px.x,0.),texture2D(tD,u0+vec2(px.x,0.)).r)-p,b=wp(u0+vec2(0.,px.y),texture2D(tD,u0+vec2(0.,px.y)).r)-p,a2=p-wp(u0-vec2(px.x,0.),texture2D(tD,u0-vec2(px.x,0.)).r),b2=p-wp(u0-vec2(0.,px.y),texture2D(tD,u0-vec2(0.,px.y)).r);if(dot(a2,a2)<dot(a,a))a=a2;if(dot(b2,b2)<dot(b,b))b=b2;vec3 n=normalize(cross(a,b));
float r=min(.62/l,.16),o=0.,j=h(floor(gl_FragCoord.xy))*6.283;for(int i=0;i<10;i++){float k=(float(i)+.5)/10.,t=j+float(i)*2.4;vec2 q=sn(clamp(u0+vec2(cos(t)/asp,sin(t))*r*k,0.,.999));vec3 v=wp(q,texture2D(tD,q).r)-p;float m=dot(v,v);o+=max(0.,dot(v,n)/sqrt(m+1e-4)-.12)*smoothstep(1.7,.2,m);}gl_FragColor=vec4(clamp(1.-o*.21,0.,1.),l,0.,1.);}`);
  const mPre = mk(`void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++)c+=min(texture2D(tC,u+(vec2(float(i&1),float(i>>1))*2.-1.)*px).rgb,vec3(12.));c*=.25;float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.95,2.2,l),1.);}`);
  const mDn = mk(`uniform sampler2D t;uniform vec2 p2;void main(){vec3 c=texture2D(t,u).rgb*.25;for(int i=0;i<4;i++){vec2 o=vec2(float(i&1),float(i>>1))*2.-1.;c+=texture2D(t,u+o*p2*1.5).rgb*.1875;}gl_FragColor=vec4(c,1.);}`, { t: { value: null }, p2: { value: new T.Vector2 } });
  const mUp = mk(`uniform sampler2D t,b;uniform vec2 p2;void main(){vec3 c=vec3(0.);for(int i=0;i<8;i++){float a=float(i)*.785;c+=texture2D(t,u+vec2(cos(a),sin(a))*p2*1.4).rgb*.125;}gl_FragColor=vec4(texture2D(b,u).rgb+c*.85,1.);}`, { t: { value: null }, b: { value: null }, p2: { value: new T.Vector2 } });
  // shafts: march from each pixel toward the sun and count open sky
  const mRay = mk(`void main(){if(sun.z<=0.){gl_FragColor=vec4(0.);return;}vec2 v=(sun.xy-u)/22.*.85;vec2 q=u+v*h(gl_FragCoord.xy);float s=0.,w=1.;for(int i=0;i<22;i++){s+=step(.99999,texture2D(tD,clamp(q,0.,1.)).r)*w;w*=.955;q+=v;}float f=length((u-sun.xy)*vec2(asp,1.));gl_FragColor=vec4(vec3(s/14.)*exp(-f*1.9)*sun.z,1.);}`);
  const mOut = mk(`uniform sampler2D tA,tB,tR;uniform float fx,mb,sp;uniform vec2 pa;
float own(vec3 w){vec2 t=w.xz-uTruck.xy;float ca=cos(uTruck.z),sa=sin(uTruck.z);t=abs(vec2(t.x*ca-t.y*sa,t.x*sa+t.y*ca));return step(t.x,1.35)*step(t.y,3.35)*step(uTruck.w+.3,w.y)*step(w.y,uTruck.w+3.2);}
float aoAt(float l){float s=0.,w=0.;for(int i=0;i<9;i++){vec2 o=vec2(float(i%3)-1.,float(i/3)-1.)*pa;vec4 a=texture2D(tA,u+o);float k=exp(-abs(a.g-l)*2.)+1e-3;s+=a.r*k;w+=k;}return s/w;}
// Film emulation. A soft, wide-latitude negative, then a contrasty print stock: each dye layer has its own S curve,
// so shadows settle cool, highlights go cream, and strong colours get denser instead of brighter.
vec3 film(vec3 c){c=max(c,0.);c=vec3(dot(c,vec3(.900,.065,.035)),dot(c,vec3(.050,.905,.045)),dot(c,vec3(.030,.085,.885)));
vec3 L=log2(c/.18+.010);L=L-.05*max(L-1.6,0.); // negative: highlights roll off early
vec3 k=vec3(.90,.875,.82),o=vec3(-.62,-.60,-.66);vec3 d=1./(1.+exp(-(L+o)*k)); // print: red, green, blue layers
d=mix(vec3(.010,.014,.021),vec3(.988,.979,.952),d);float y=dot(d,vec3(.28,.60,.12)),mx=max(d.r,max(d.g,d.b)),mn=min(d.r,min(d.g,d.b)),sa=mx-mn;
d=mix(vec3(y),d,1.02);d*=1.-.26*sa*(1.-y); // subtractive colour: saturation costs light
float gr=max(d.g-max(d.r,d.b),0.);d.r+=gr*.24;d.b+=gr*.10;return clamp(d,0.,1.);} // foliage leans olive and gold
uniform float uDirt,uWet,uFlow,uLeaf;float hh(vec2 i,float k){return h(i+k*37.);}
// beads that sit on the glass and dry
vec3 beads(vec2 q,float n,float k){vec2 g=q*n,i=floor(g),f=fract(g)-.5;float a=hh(i,k),b=hh(i,k+1.),c=hh(i,k+2.),t=uTime*(.10+.12*b)+a*9.;vec2 i2=vec2(floor(t),k);float on=step(hh(i+i2*3.,k+5.),uWet*.8),life=fract(t);f-=(vec2(a,b)-.5)*.55;f.y*=1.+.25*c;float r=(.08+.30*c*c)*smoothstep(0.,.05,life)*smoothstep(1.,.55,life),l=length(f);float m=smoothstep(r,r*.62,l)*on*step(.02,r);return vec3(f*m,m);}
float vn(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float blot(vec2 q,float n,float k,float amt){vec2 w=q*n;w+=(vec2(vn(w*3.1+k),vn(w*3.1+k+40.))-.5)*.34+(vec2(vn(w*9.+k),vn(w*9.+k+70.))-.5)*.10;vec2 i=floor(w),f=fract(w)-.5;float a=hh(i,k),b=hh(i,k+1.),c=hh(i,k+2.);f-=(vec2(b,c)-.5)*.42;float r=.03+.23*c*c*b;f.y*=f.y<0.?.62:1.12;return smoothstep(r,r*.55,length(f))*smoothstep(a,a+.10,amt);}
float shred(vec2 q,float n,float k,float amt){vec2 w=q*n,i=floor(w),f=fract(w)-.5;float a=hh(i,k),b=hh(i,k+1.),t=b*6.283;f=vec2(cos(t)*f.x+sin(t)*f.y,cos(t)*f.y-sin(t)*f.x);f.y+=f.x*f.x*(b-.5)*2.;float w2=.055*(1.-pow(abs(f.x)/.36,2.));return smoothstep(w2,w2*.45,abs(f.y)+.012*vn(w*30.))*step(abs(f.x),.36)*smoothstep(a,a+.1,amt);}
// runners: a head of water pushed along d, dragging a thin broken trail behind it
vec3 runs(vec2 q,vec2 d,vec2 n,float k,float fl,float amt){vec2 pr=vec2(d.y,-d.x),p=vec2(dot(q,pr),dot(q,d));p.x+=(vn(vec2(p.y*7.+k,floor(p.x*n.x)))-.5)*.35/n.x;vec2 g=p*n;float a=hh(vec2(floor(g.x),3.),k);g.y-=fl*(.45+.9*a)-a*7.;vec2 i=floor(g),f=fract(g)-.5;float b=hh(i,k+4.),c=hh(i,k+6.),on=step(b,amt);float x=(c-.5)*.5,y=.30+.12*sin(fl*1.7+c*20.),w=.10+.10*c;vec2 e=vec2(f.x-x,(f.y-y)*n.x/n.y);float m=smoothstep(w,w*.5,length(e*vec2(1.,e.y<0.?.45:1.)))*on;float bk=clamp((y-f.y)/(y+.5),0.,1.),br=smoothstep(.22,.5,vn(vec2(p.y*46.,k+i.x*3.))+(1.-bk)*.35);float tr=smoothstep(w*.62,w*.2,abs(f.x-x))*step(f.y,y)*(1.-bk*bk)*on*br;float ox=m>tr?e.x:(f.x-x)*1.3;return vec3(pr*ox/w*.22*max(m,tr)+d*e.y*m*.6,max(m,tr));}
// the cab, in truck space: windshield, side windows, roof
const vec3 WN=vec3(0.,.86,.51);bool ins(vec3 p){return dot(p,WN)<2.085-.21*p.x*p.x&&abs(p.x)+.378*max(p.y,1.26)<1.326&&p.y<1.80&&p.z>-.55;}
uniform float uCab,uWind;uniform mat4 uB;
void main(){vec2 lq=vec2(0.);vec3 wd=vec3(0.);float onG=0.;if(uCab>.5){vec3 e=(uB*vec4(wp(u,0.),1.)).xyz,b=(uB*vec4(wp(u,texture2D(tD,u).r),1.)).xyz;if(!ins(b)){onG=1.;vec3 r=normalize(b-e);float t1=(2.09-dot(WN,e))/dot(WN,r),sg=sign(r.x),t2=(1.306-sg*e.x-.378*e.y)/(sg*r.x+.378*r.y);if(t1<0.)t1=99.;if(t2<0.)t2=99.;vec2 fd;if(t1<t2){vec3 g=e+r*t1;lq=vec2(-g.x,.51*g.y-.86*g.z+.525);fd=normalize(vec2(1.,.20));}else{vec3 g=e+r*t2;lq=vec2(sg*g.z+sg*3.,g.y-1.5);fd=normalize(vec2(-sg,-.16));}
if(uWet>.01){vec2 z=lq*1.25;float lo=1.-smoothstep(.10,.38,uWind),hi=smoothstep(.12,.42,uWind);vec3 A=beads(z,9.,1.)*mix(1.,.8,hi),B=beads(z+3.7,21.,11.);wd=vec3(A.xy*.42+B.xy*.20,min(1.,A.z+B.z*.8));vec3 r1=vec3(0.);if(lo>0.)r1+=(runs(z,vec2(.05,-.9987),vec2(11.,2.2),21.,uFlow*.6,uWet*.6)+runs(z+1.7,vec2(-.04,-.9992),vec2(21.,3.4),27.,uFlow*.5,uWet*.5)*.7)*lo;if(hi>0.)r1+=(runs(z,fd,vec2(12.,1.5),31.,uFlow*1.5,uWet*.80)+runs(z+2.3,fd,vec2(23.,2.1),37.,uFlow*2.1,uWet*.85)*.7+runs(z+5.1,fd,vec2(44.,3.2),43.,uFlow*2.7,uWet*.75)*.42)*hi;wd=vec3(wd.xy+r1.xy*.55,min(1.,wd.z+r1.z));}}}
vec2 lens=u-wd.xy*vec2(1./asp,1.)*.62;lens=clamp(lens,.001,.999);if(wd.z>0.){vec3 a=wp(lens,texture2D(tD,lens).r);if(ins((uB*vec4(a,1.)).xyz)||(distance(a,uCam)<2.&&distance(wp(u,texture2D(tD,u).r),uCam)>2.))lens=u;}vec2 u=lens;vec2 q=u-.5;float d=texture2D(tD,u).r;vec3 w=wp(u,d);float l=distance(w,uCam);vec3 c=texture2D(tC,u).rgb;
if(mb>0.){vec4 pv=prev*vec4(w,1.);vec2 v=(u-(pv.xy/pv.w*.5+.5))*.50*mb;float m=length(v);v*=min(1.,0.062/max(m,1e-5));v*=(1.-own(w))*step(3.9,distance(w,uDrone));if(length(v)>.0006){float j=h(gl_FragCoord.xy+fract(uTime)*37.)-.5,n=1.;for(int i=0;i<8;i++){vec2 q2=clamp(u+v*((float(i)+.5+j)/8.-.5),.001,.999);float ok=1.-own(wp(q2,texture2D(tD,q2).r));c+=texture2D(tC,q2).rgb*ok;n+=ok;}c/=n;}}
if(fx>0.){vec3 bl=(texture2D(tC,u+vec2(px.x,0.)).rgb+texture2D(tC,u-vec2(px.x,0.)).rgb+texture2D(tC,u+vec2(0.,px.y)).rgb+texture2D(tC,u-vec2(0.,px.y)).rgb)*.25,c0=texture2D(tC,u).rgb;c=max(c+clamp(c0-bl,-.25,.25)*.32,0.);c*=mix(vec3(1.),vec3(.16,.19,.22)+vec3(.84,.81,.78)*aoAt(l),step(d,.99999)*(1.-smoothstep(45.,85.,l)));}
if(onG>.5&&uWet>.01){vec3 sf=texture2D(tB,u).rgb*.4;c=mix(c,c*1.06+sf*.12,wd.z*.6);c*=1.-.50*wd.z*smoothstep(.015,.10,length(wd.xy))*smoothstep(.03,-.05,wd.y);c+=(sf*.8+vec3(.42,.47,.49)*.62)*wd.z*smoothstep(.012,.075,wd.y);}
if(onG>.5&&(uDirt>.005||uLeaf>.005)){float ce=.25+.75*smoothstep(.05,.62,length((lq+vec2(.25,0.))*vec2(.70,1.7)));lq*=1.3;float am=uDirt*(.18+.82*ce);float cl=smoothstep(.30,.75,vn(lq*3.3+9.));float mud=max(max(blot(lq+1.3,5.,31.,am*.55)*.92,blot(lq,13.,41.,am*(.25+.75*cl))*.85),blot(lq+5.1,34.,51.,am*(.2+1.1*cl))*.7);float film=uDirt*(.25+.75*ce)*(.45+.55*blot(lq*1.3,3.,61.,1.)+.25*h(floor(gl_FragCoord.xy*.5)));float sg=max(0.,1.-length(((u-.5)*vec2(asp,1.)-(sun.xy-.5)*vec2(asp,1.))*.9))*step(.01,sun.z);c=mix(c,vec3(.36,.29,.20)*(.45+.9*sg),film*.26);c=mix(c,vec3(.115,.082,.052)*(1.+1.4*sg),mud*.86);float lf=shred(lq+.21,4.2,71.,uLeaf*(.15+.45*ce));c=mix(c,vec3(.055,.085,.022)*(1.+sg),lf*.85);}
vec3 bl_=texture2D(tB,u).rgb;c+=bl_*.064;c+=dot(bl_,vec3(.3,.5,.2))*vec3(.055,.032,.021); // lens bloom, then halation: light bouncing back through the red layer
c+=texture2D(tR,u).r*vec3(.25,.25,.245)*.68;c*=1.-.34*smoothstep(.36,1.0,length(q*vec2(asp*.60,1.)));
c=film(c*mix(vec3(1.,1.,1.03),vec3(.94,1.,1.04),uRain));float y=dot(c,vec3(.3,.59,.11));
// grain sits in the midtones, slightly soft, a little different in each layer
vec2 gp=gl_FragCoord.xy+floor(fract(uTime*1.37)*vec2(613.,419.));vec3 gn=vec3(h(gp),h(gp+71.),h(gp+139.))*.55+vec3(h(floor(gp*.5)+17.))*.45-.5;c+=gn*vec3(.9,.8,1.15)*(.011+.032*y*(1.-y)*2.2);
gl_FragColor=vec4(c,1.);}`, { tA: { value: ao.texture }, tB: { value: ups[0].texture }, tR: { value: ray.texture }, fx: { value: 1 }, mb: { value: 1 }, sp: { value: 0 }, pa: { value: new T.Vector2 }, ...L });
  const vp = new T.Matrix4, last = new T.Matrix4; let first = true; const v = new T.Vector3;
  return {
    lens: L,
    size(w, h) { main.setSize(w, h); S.px.value.set(1 / w, 1 / h); S.asp.value = w / h; const s = (t, k) => t.setSize(Math.max(2, Math.round(w / k)), Math.max(2, Math.round(h / k))); s(ao, 2); mOut.uniforms.pa.value.set(2 / w, 2 / h); s(ray, 4); mips.forEach((m, i) => s(m, 4 << i)); ups.forEach((m, i) => s(m, 4 << i)); first = true },
    cut() { first = true },
    draw(sc, cam, o) {
      R.setRenderTarget(main); R.render(sc, cam); const tris = R.info.render.triangles;
      vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); S.inv.value.copy(vp).invert(); S.prev.value.copy(first ? vp : last); last.copy(vp); first = false;
      cam.getWorldDirection(v); const f = Math.max(0, v.dot(SUN)); v.copy(SUN).multiplyScalar(1000).add(cam.position).project(cam); S.sun.value.set(v.x * .5 + .5, v.y * .5 + .5, !o.wet && f > .25 ? Math.min(1, (f - .25) * 2) : 0);
      if (o.fx) pass(mAO, ao); if (o.fx && S.sun.value.z > 0) pass(mRay, ray); else { R.setRenderTarget(ray); R.clear() }
      pass(mPre, mips[0]); for (let i = 1; i < 4; i++) { mDn.uniforms.t.value = mips[i - 1].texture; mDn.uniforms.p2.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height); pass(mDn, mips[i]) }
      let t = mips[3]; for (let i = 2; i >= 0; i--) { mUp.uniforms.t.value = t.texture; mUp.uniforms.b.value = mips[i].texture; mUp.uniforms.p2.value.set(1 / t.width, 1 / t.height); pass(mUp, ups[i]); t = ups[i] }
      mOut.uniforms.fx.value = o.fx ? 1 : 0; mOut.uniforms.mb.value = o.mb; pass(mOut, null); return tris;
    }
  };
}
