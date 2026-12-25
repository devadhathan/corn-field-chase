// Corn Field Chase: chase it, hold the signal, talk it down onto a road.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { height, bump, lakes, shore, RW, edge, roads, roadX, clearings, moveTracks, stamp, U, SUN, buildWorld, inWorld, rnd } from './world.js';
import { audio } from './audio.js';
import { makePost } from './post.js';
import { makePad } from './pad.js';
const $ = i => document.getElementById(i), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, ease = (r, dt) => 1 - Math.exp(-r * dt), wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
let wet = false; try { wet = localStorage.getItem('kite-rain') == '1' } catch { }
const JOBS = [
  { id: 'loop2', name: 'Lazy Loop', note: 'Old, slow to react, still quicker than you through corn.', bat: 175, v: 28, turn: .6, every: 2.5, juke: 7.2, need: 66 },
  { id: 'cross2', name: 'Crosswind', note: 'Gusts shove it sideways and it doubles back a lot.', bat: 170, v: 29.4, turn: .72, every: 2, juke: 5.6, need: 72 },
  { id: 'skit2', name: 'Spooked', note: 'It knows the truck. It runs, turns and hides behind barns.', bat: 165, v: 29.8, turn: .76, every: 1.75, juke: 4.5, need: 78 }];
let best = {}; try { best = JSON.parse(localStorage.getItem('kite-best')) || {} } catch { }
const touch = matchMedia('(pointer:coarse)').matches; if (touch) document.body.classList.add('touch');

// ---- renderer and the shared grade
const R = new T.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'default' }); R.outputColorSpace = T.LinearSRGBColorSpace;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(58, 1, .3, 5000);
R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; const post = makePost(R, U);
// Auto holds 60 fps by trading resolution first and effects last. Ultra never gives anything up.
const MODES = ['Auto', 'Ultra', 'Fast']; let mode = 'Auto', quality = .85, ceil = 1; try { mode = localStorage.getItem('kite-gfx') || 'Auto' } catch { } if (!MODES.includes(mode)) mode = 'Auto';
const q = () => mode == 'Ultra' ? 1 : mode == 'Fast' ? .5 : quality;
let pendingSize = true; function resize() { pendingSize = true }
function applySize() { pendingSize = false; const w = Math.max(1,innerWidth), h = Math.max(1,innerHeight), p = Math.min(devicePixelRatio, touch ? 1.5 : 2) * q(); R.setPixelRatio(p); R.setSize(w, h, false); post.size(Math.round(w * p), Math.round(h * p)); cam.aspect = w / h; cam.updateProjectionMatrix(); U.uNear.value = mode == 'Fast' || q() < .6 ? 20 : 28 } addEventListener('resize', resize); applySize();

// ---- loading with real progress (each model .json is a one-item array holding a base64 GLB)
const files = { truck: 'truck.json', drone: 'drone.json', corn: 'corn.json', props: 'props.json', laptop: 'laptop.json' }, imgs = { corn: 'corn.webp', row: 'cornrow.webp', ground: 'ground.webp', gravel: 'gravel.webp', graveln: 'graveln.webp', scare: 'scare.webp', tree: 'tree.webp', wood: 'wood.webp' }, TOTAL = 6185628; let got = 0;
const M = {}, tex = {};
async function grab(n) { const r = await fetch('assets/' + n); if (!r.ok) throw Error(n); const rd = r.body.getReader(), parts = []; for (; ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; $('lb').style.transform = `scaleX(${Math.min(1, got / TOTAL)})` } const s = atob(JSON.parse(await new Blob(parts).text())[0]); return Uint8Array.from(s, c => c.charCodeAt(0)).buffer }
async function load() {
  const L = new GLTFLoader(), TL = new T.TextureLoader();
  await Promise.all([...Object.entries(files).map(async ([k, n]) => { M[k] = (await L.parseAsync(await grab(n), '')).scene }), ...Object.entries(imgs).map(async ([k, n]) => { const t = tex[k] = await TL.loadAsync('assets/' + n); t.flipY = k == 'row'; t.colorSpace = k == 'graveln' ? T.NoColorSpace : T.SRGBColorSpace; t.anisotropy = k[0] == 'g' ? 12 : 4; if (k == 'row' || k[0] == 'g') t.wrapS = T.RepeatWrapping; if (k[0] == 'g') t.wrapT = T.RepeatWrapping })]);
}
const std = (color, rough, metal, paint, extra) => inWorld(new (extra?.clearcoat ? T.MeshPhysicalMaterial : T.MeshStandardMaterial)({ color, roughness: rough, metalness: metal, side: T.DoubleSide, ...extra }), paint);
const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o };
const rod = (a, b, r, m) => { const v = new T.Vector3().subVectors(b, a), o = new T.Mesh(new T.CylinderGeometry(r, r, v.length(), 8), m); o.position.copy(a).addScaledVector(v, .5); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize()); return o };
// a dead tire: vertices are turned into the axle's frame, pressed against the ground and pushed out sideways
const spin = { value: 0 }; function flatten(m) { const n = m.clone(), f = m.onBeforeCompile; n.onBeforeCompile = s => { f(s); s.uniforms.uSpin = spin; s.vertexShader = s.vertexShader.replace('varying vec3 vWp', 'uniform float uSpin;varying vec3 vWp').replace('#include <begin_vertex>', `#include <begin_vertex>
vec3 q=transformed-vec3(.88,.365,-1.865);float cs=cos(uSpin),sn=sin(uSpin);q.yz=vec2(q.y*cs-q.z*sn,q.y*sn+q.z*cs);float lo=-.288,k=max(0.,lo+.06-q.y);float sd=q.x>0.?1.:-1.;q.x+=(sd*.42+sin(atan(q.z,q.y)*7.+uSpin*3.)*.12)*k;q.z*=1.+k*.5;q.y=max(q.y,lo+.012*sin(q.z*30.));q.yz=vec2(q.y*cs+q.z*sn,-q.y*sn+q.z*cs);transformed=q+vec3(.88,.365,-1.865);`) }; n.customProgramCacheKey = () => m.customProgramCacheKey() + 'flat'; return n }
const V = (x, y, z) => new T.Vector3(x, y, z);
let pad, brake, hemi, envs, lamps = [], cones = [], sun, world, truck, body, gear, wheels = [], drone, prop, ring, solids = [], scares = [], blades = [];

function build() {
  world = buildWorld(scene, tex, Object.fromEntries(['hi', 'near', 'low'].map(n => [n, M.corn.getObjectByName(n).geometry])));
  hemi = new T.HemisphereLight(0xc6d6e8, 0x675f50, 1.15); scene.add(hemi); sun = new T.DirectionalLight(0xfff2da, 4.4); sun.castShadow = true; sun.shadow.mapSize.set(touch ? 1024 : 2048, touch ? 1024 : 2048); Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 120 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; scene.add(sun, sun.target); U.uSMat.value = sun.shadow.matrix;
  // reflections come from a tiny copy of the same sky
  const es = new T.Scene(), em = new T.ShaderMaterial({ side: T.BackSide, uniforms: { rn: { value: 0 } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `uniform float rn;varying vec3 d;void main(){vec3 v=normalize(d);float s=max(dot(v,vec3(${SUN.toArray().map(n => n.toFixed(3)).join()})),0.);vec3 c=v.y<0.?mix(vec3(.30,.27,.18),vec3(.09,.08,.06),min(-v.y*3.,1.)):mix(vec3(.64,.62,.52),vec3(.12,.26,.39),smoothstep(0.,.6,v.y));float an=atan(v.x,v.z),tp=.13+.017*sin(an*9.)+.008*sin(an*61.)+.005*sin(an*137.);
float streaks=sin(11.*an+v.y*31.)*.4+sin(5.*an-v.y*25.)*.6;
c+=vec3(.18,.16,.13)*smoothstep(.14,.65,streaks)*smoothstep(.12,.35,v.y);
c+=vec3(.29,.30,.28)*exp(-abs(v.y-tp)*16.)*(.4+s);c=mix(c,vec3(.10,.115,.045)*(.6+2.2*max(v.y,0.)),smoothstep(tp+.03,tp-.05,v.y)*step(-.03,v.y));if(rn>.5){c=v.y<tp?vec3(.05,.06,.045):mix(vec3(.46,.50,.51),vec3(.13,.16,.18),smoothstep(.1,.7,v.y));s=0.;}gl_FragColor=vec4(c+vec3(3.8,3.7,3.55)*pow(s,44.)+vec3(11.,11.,10.)*pow(s,900.),1.);}` });
  es.add(new T.Mesh(new T.SphereGeometry(10, 32, 16), em)); const pm = new T.PMREMGenerator(R); envs = [0, 1].map(k => { em.uniforms.rn.value = k; return pm.fromScene(es, .02).texture }); 

  // truck: your model in the county's rust and cream
  truck = new T.Group(); body = new T.Group(); truck.add(body); scene.add(truck);
  const dust = `vec3 fn_=abs(normalize(cross(dFdx(vL),dFdy(vL))));vec2 mp=fn_.z>max(fn_.x,fn_.y)?vL.xy+7.3:fn_.y>fn_.x?vL.zx+3.1:vL.zy;float wz=min(abs(vL.z-1.45),abs(vL.z+2.5));float lo=smoothstep(1.02,.42,vL.y+vn(mp*vec2(2.3,5.))*.22);float mf=vn(mp*vec2(9.,13.))*.5+vn(mp*vec2(27.,38.)+4.)*.3+vn(mp*vec2(83.,107.))*.2;float hgtm=smoothstep(1.12,.42,vL.y);float wh=smoothstep(1.1,.1,wz)*smoothstep(1.22,.6,vL.y);float need=.86-.62*hgtm-.22*wh;float spl=smoothstep(need-.07,need+.13,mf);float fine_=smoothstep(.80,.88,vn(mp*vec2(140.,170.)))*smoothstep(1.35,.7,vL.y)*.5;float wr=1.-.65*uRain;gDirt=wr*clamp(max(lo*.79,spl*.69)+fine_+.07+.10*vn(mp*3.1+1.7),0.,.93);float cb=step(abs(vL.x)+.378*max(vL.y,1.26),1.29)*step(dot(vL,vec3(0.,.86,.51)),2.075-.21*vL.x*vL.x)*step(vL.y,1.775)*step(.5,vL.y)*step(-.44,vL.z);gDirt*=1.-cb;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.265,.185)*(.8+.4*vn(mp*14.)),gDirt);if(cb>.5){float up=clamp(vL.y-.7,0.,1.);diffuseColor.rgb=mix(vec3(.050,.046,.042),vec3(.105,.095,.082),smoothstep(1.52,1.7,vL.y))*(.86+.28*vn(mp*90.));totalEmissiveRadiance+=diffuseColor.rgb*vec3(.34,.36,.37)*(.35+.65*up)*(1.+.5*uRain);}`;
  const mats = { paint: std(0x0b0d10, .31, .28, `float st=step(.885,vL.y)*step(vL.y,.905);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.17,.03),st*step(-2.85,vL.z)*step(vL.z,2.45));` + dust, { clearcoat: .82, clearcoatRoughness: .14 }), metal: std(0xa39a90, .26, .92, dust), black: std(0x15110f, .75, 0, dust), glass: std(0x11191e, .17, .12, 'diffuseColor.a=.88;', { transparent: true }), lamp: std(0xfff0cc, .3, 0, '', { emissive: 0xffd9a0, emissiveIntensity: 2.2 }), red: std(0x7a120b, .3, 0, '', { emissive: 0xff2a10, emissiveIntensity: .5 }), tire: std(0x191513, .95, 0, dust) };
  { // open up the bed: drop the cover that came with the model
    const b = M.truck.getObjectByName('black').geometry, P = b.attributes.position, I = b.index.array, keep = []; for (let i = 0; i < I.length; i += 3) { const c = k => (P.getComponent(I[i], k) + P.getComponent(I[i + 1], k) + P.getComponent(I[i + 2], k)) / 3; if (!(c(1) > .95 && c(2) < -.76 && c(2) > -2.86 && Math.abs(c(0)) < .9)) keep.push(I[i], I[i + 1], I[i + 2]) } b.setIndex(keep) }
  M.truck.updateMatrixWorld(true); const get = n => M.truck.getObjectByName(n).geometry;
  { // lift the steering wheel out of the dash so it can turn: find its loose pieces by where they sit
    const G0 = get('black'), P = G0.attributes.position, I = G0.index.array, ids = new Map(), par = [], f = x => { while (par[x] != x) x = par[x] = par[par[x]]; return x }, id = i => { const k = [0, 1, 2].map(c => Math.round(P.getComponent(i, c) * 2000)).join(); let v = ids.get(k); if (v === undefined) { v = par.length; par.push(v); ids.set(k, v) } return v }, vi = Array.from(I, id), bx = {}; for (let i = 0; i < I.length; i += 3) { par[f(vi[i])] = f(vi[i + 1]); par[f(vi[i + 1])] = f(vi[i + 2]) }
    for (let i = 0; i < I.length; i++) { const b = bx[f(vi[i])] ??= [9, 9, 9, -9, -9, -9]; for (let c = 0; c < 3; c++) { const v = P.getComponent(I[i], c); b[c] = Math.min(b[c], v); b[c + 3] = Math.max(b[c + 3], v) } } const on = i => { const b = bx[f(vi[i])]; return b[0] > .25 && b[3] < .62 && b[1] > 1.11 && b[4] < 1.47 && b[2] > 1.08 && b[5] < 1.25 }, A = [], B = []; for (let i = 0; i < I.length; i += 3) (on(i) ? B : A).push(I[i], I[i + 1], I[i + 2]);
    G0.setIndex(A); const w = G0.clone(); w.setIndex(B); const m = new T.Mesh(w, mats.black), c = V(.435, 1.29, 1.155), tl = Math.atan2(.08, .31); m.matrixAutoUpdate = false; body.add(m); const ax = V(0, -Math.sin(tl), Math.cos(tl)), q = new T.Quaternion(), t1 = new T.Matrix4().makeTranslation(-c.x, -c.y, -c.z); swheel = a => { m.matrix.makeRotationFromQuaternion(q.setFromAxisAngle(ax, a)).setPosition(c).multiply(t1); m.matrixWorldNeedsUpdate = true }; swheel(0) }
  for (const n of ['paint', 'metal', 'black', 'lamp', 'red', 'glass']) { const m = new T.Mesh(get(n), mats[n]); body.add(m); if (n == 'glass') panes = m }
  for (const a of ['F', 'R']) for (const s of [1, -1]) { const g = new T.Group(), sp = new T.Group(), z = a == 'F' ? 2.075 : -1.865; g.position.set(0, .365, z); g.scale.x = s; const x = a == 'F' ? .8 : .88; for (const k of ['tire', 'metal']) { const o = new T.Mesh(get(`wheel${a}_${k}`), mats[k]); o.position.set(-x, -.365, -z); sp.add(o) } const pv = new T.Group(); pv.position.x = x; pv.add(sp); g.add(pv); truck.add(g); const flat = a == 'R' && s < 0; if (flat) { sp.children[0].material = flatten(mats.tire) } wheels.push({ g, lx: s * x, lz: z, pv, sp, flat, front: a == 'F', s }) }
  const rig = std(0x141414, .5, .3), org = std(0x383c39, .7, 0);
  // working back end: open bed, tool chest and a square-tube rack of our own design
  const st = std(0x161718, .45, .6, 'gDirt=.18;'), al = std(0xb3aea4, .34, .85, 'float dp=step(.5,fract(vL.x*14.+vL.z*14.))*step(.5,fract(vL.x*14.-vL.z*14.));diffuseColor.rgb*=.72+.38*dp;gDirt=.25+.4*vn(vL.xz*6.);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.27,.19),gDirt*.6);'), bedm = std(0x2c2a27, .85, .2, 'diffuseColor.rgb*=.75+.35*step(.35,fract(vL.x*6.5));gDirt=.6;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.265,.185),.25+.6*vn(vL.xz*3.5+vL.y*4.));'), wood = std(0x8a6a44, .9, 0, 'diffuseColor.rgb*=.65+.5*vn(vec2(vL.x*30.,vL.z*3.+vL.y*24.));');
  const add = (...o) => body.add(...o), X = .87, top = 2.06;
  add(box(1.62, .05, 2.1, bedm, 0, .8, -1.82), box(1.66, .5, .05, bedm, 0, 1.0, -.76), box(1.6, .42, .05, bedm, 0, .99, -2.84)); for (const q of [1, -1]) add(box(.05, .44, 2.1, bedm, q * .8, 1.0, -1.82), box(.2, .24, .8, bedm, q * .72, .92, -1.86));
  add(box(1.56, .34, .46, al, 0, 1.13, -1.03), box(1.62, .05, .5, al, 0, 1.32, -1.03), box(.1, .07, .03, mats.black, .45, 1.27, -1.28), box(.1, .07, .03, mats.black, -.45, 1.27, -1.28));
  add(box(.5, .3, .42, wood, -.42, .98, -2.42), box(.2, .4, .3, org, .5, 1.03, -2.5), box(.07, .05, .12, mats.black, .5, 1.25, -2.5)); const coil = new T.Mesh(new T.TorusGeometry(.2, .05, 8, 22), std(0x56534a, .95, 0)); coil.rotation.x = Math.PI / 2; coil.position.set(.05, .88, -1.95); add(coil);
  // welded service rack: flat-ended main rails, a lower tie bar, gusset plates, clamps, bolted feet and tie-down rings
  const bolt = std(0x8c8a86, .35, .9), rust = std(0x3b2a20, .85, .3), plate = (pts, x, y, z) => { const o = new T.Mesh(new T.ExtrudeGeometry(new T.Shape(pts.map(q => new T.Vector2(...q))), { depth: .014, bevelEnabled: false }), st); o.rotation.y = -Math.PI / 2; o.position.set(x, y, z); return o };
  const ringG = new T.TorusGeometry(.035, .008, 6, 14), collar = new T.CylinderGeometry(.043, .043, .07, 14), nut = new T.CylinderGeometry(.013, .013, .02, 6);
  for (const q of [1, -1]) {
    add(rod(V(q * X, top, -2.98), V(q * X, top, 1.35), .034, st), rod(V(q * X, top - .27, -2.78), V(q * X, top - .27, -.86), .019, st)); for (const z of [-2.99, 1.36]) add(box(.075, .075, .02, bolt, q * X, top, z));
    for (const z of [-.86, -2.78]) { const d = z < -2 ? 1 : -1; add(rod(V(q * X, 1.22, z), V(q * X, top, z), .031, st), box(.17, .018, .2, st, q * X, 1.235, z), box(.1, .05, .1, rust, q * X, 1.27, z), plate([[0, 0], [d * .24, 0], [0, -.24]], q * X + .007, top - .03, z)); for (const a of [-1, 1]) for (const b of [-1, 1]) { const n = new T.Mesh(nut, bolt); n.position.set(q * X + a * .06, 1.252, z + b * .075); add(n) } const c1 = new T.Mesh(collar, bolt); c1.position.set(q * X, top - .27, z); add(c1) }
    for (const z of [-2.3, -1.82, -1.34]) add(rod(V(q * X, top - .27, z), V(q * X, top, z), .012, st)); for (const z of [-2.55, -1.6, -.1, .95]) { const t = new T.Mesh(ringG, bolt); t.position.set(q * (X + .045), top - .03, z); t.rotation.y = Math.PI / 2; add(t) }
  }
  for (const z of [-2.78, -1.82, -.86, .1, 1.1]) { add(rod(V(-X, top, z), V(X, top, z), .025, st)); for (const q of [1, -1]) { const c = new T.Mesh(collar, bolt); c.rotation.x = Math.PI / 2; c.position.set(q * X, top, z); add(c) } }
  add(rod(V(-X, 1.32, -.86), V(X, top - .3, -.86), .013, st), rod(V(X, 1.32, -.86), V(-X, top - .3, -.86), .013, st)); for (const x of [-.3, 0, .3]) add(rod(V(x, top, .1), V(x, top, 1.1), .012, st));
  const pl = box(1.02, .2, .05, rig, 0, 1.075, 3.0); pl.rotation.x = -.1; body.add(pl, box(.82, .05, .06, org, 0, 1.075, 3.005), box(.34, .2, .05, rig, 0, .98, -2.99));

  // drone: your model, unarmed, painted as a crop surveyor
  drone = new T.Group(); drone.rotation.order = 'YXZ'; const dp = std(0x0c0d0e, .42, .25, `float w=step(6.05,abs(vL.x))*step(abs(vL.x),6.4);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.17,.03),w);diffuseColor.rgb*=.85+.3*vn(vL.xz*3.);`), dk = std(0x1d1718, .5, .2); dp.emissive.set(0x050607);
  M.drone.children.forEach(o => { const m = new T.Mesh(o.geometry, o.name == 'dark' ? dk : dp); drone.add(m) }); drone.scale.setScalar(.5);
  prop = new T.Mesh(new T.CircleGeometry(1.05, 28), new T.MeshBasicMaterial({ color: 0x40302c, transparent: true, opacity: .28, side: T.DoubleSide, depthWrite: false })); prop.position.set(0, .1, -4.42); drone.add(prop);
  const bl = new T.Mesh(new T.SphereGeometry(.16, 8, 6), new T.MeshBasicMaterial({ color: new T.Color(6, 1.6, .5) })); bl.position.set(0, -.62, 0); drone.add(bl); drone.userData.blink = bl; scene.add(drone);
  // wheels it lowers to land
  gear = new T.Group(); for (const [x, z] of [[0, 2.5], [1.05, -.7], [-1.05, -.7]]) { const w = new T.Mesh(new T.CylinderGeometry(.2, .2, .13, 14), dk); w.rotation.z = Math.PI / 2; w.position.set(x, -1.2, z); gear.add(rod(V(x * .35, -.25, z), V(x, -1.2, z), .045, dk), w) } drone.add(gear);
  brake = mats.red; lights(); props(); makeFlying(); pad = makePad(M.laptop, std); scene.add(pad.rig); weather();
  scene.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) { o.castShadow = o.receiveShadow = true } }); [prop].forEach(o => o.traverse(c => c.castShadow = false));
}
// headlamps and tail lamps: glow you can see, beams that light the road and corn, shafts in the rain
function lights() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.18, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); const t = new T.CanvasTexture(c);
  for (const q of [1, -1]) { for (const f of [1, 0]) { const m = new T.Sprite(new T.SpriteMaterial({ map: t, color: f ? new T.Color(3.2, 2.9, 2.4) : new T.Color(2.4, .12, .06), blending: T.AdditiveBlending, transparent: true, depthWrite: false })); m.position.set(q * (f ? .74 : .86), f ? 1.0 : .93, f ? 3.02 : -3.0); m.userData.f = f; body.add(m); lamps.push(m) }
    const lens = new T.Mesh(new T.CircleGeometry(.075, 16), new T.MeshBasicMaterial({ color: new T.Color(7, 6.6, 5.6) })); lens.position.set(q * .74, 1.0, 2.985); body.add(lens);
    const g = new T.CylinderGeometry(.09, 1.9, 11, 24, 1, true); g.rotateX(-Math.PI / 2); g.translate(0, 0, 5.5); const cn = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { k: { value: 0 } }, vertexShader: 'varying float z;varying vec3 n,v;void main(){z=position.z/11.;n=normalMatrix*normal;vec4 p=modelViewMatrix*vec4(position,1.);v=-p.xyz;gl_Position=projectionMatrix*p;}', fragmentShader: 'uniform float k;varying float z;varying vec3 n,v;void main(){float f=abs(dot(normalize(n),normalize(v)));gl_FragColor=vec4(vec3(1.,.95,.84)*k*pow(max(0.,1.-z),2.6)*f*f*.045,1.);}' })); cn.position.set(q * .74, 1.0, 2.98); cn.rotation.x = .05; cn.renderOrder = 7; body.add(cn); cones.push(cn) }
}
function weather() { const k = wet ? 1 : 0; U.uRain.value = k; U.uLamp.value = wet ? 1.5 : 0; world.rain.visible = wet; sun.intensity = wet ? .5 : 4.4; hemi.intensity = wet ? 1.7 : 1.15; scene.environment = envs[k]; scene.environmentIntensity = wet ? .95 : 1; cones.forEach(c => { c.visible = wet; c.material.uniforms.k.value = k }); audio.rain(wet); $('wx').textContent = wet ? 'Weather: rain' : 'Weather: dry' }
$('wx').onclick = () => { wet = !wet; try { localStorage.setItem('kite-rain', wet ? '1' : '0') } catch { } weather(); $('wx').blur() };
function props() {
  const O = new T.Object3D(), inst = (g, m, list) => { const o = new T.InstancedMesh(g, m, list.length); list.forEach((p, i) => { O.position.set(p.x, height(p.x, p.z) + (p.y || 0), p.z); O.rotation.set(0, p.a || 0, 0); O.scale.set(p.s || 1, p.sy || p.s || 1, p.s || 1); O.updateMatrix(); o.setMatrixAt(i, O.matrix) }); o.frustumCulled = false; scene.add(o); return o };
  const bales = [], silo = [], barn = [], tree = [], turb = [];
  clearings.forEach((c, i) => { const p = (a, r) => ({ x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, a: rnd() * 6 }); for (let k = 0; k < 7; k++) bales.push(p(rnd() * 6.3, c.r * (.35 + rnd() * .55))); const n = 1 + i % 3; for (let k = 0; k < n; k++) silo.push({ ...p(i + k * .42, c.r * .78), s: .85 + rnd() * .35 }); barn.push({ ...p(i + 2.6, c.r * .62), a: i }); tree.push({ ...p(i + 4.2, c.r * .8), s: 1.7 + rnd() }) });
  roads.forEach(r => { for (let t = -900; t < 900; t += 95 + rnd() * 120) { const s = rnd() < .5 ? -1 : 1, e = roadX(r, t) + s * (r.w - .9); bales.push(r.v ? { x: e, z: t, a: rnd() * 6 } : { x: t, z: e, a: rnd() * 6 }) } });
  // Keep the opening approach clear of bales that line up with the cab.
  for (let i=bales.length-1;i>=0;i--) { const b=bales[i]; if (b.z > -355 && b.z < -185 && Math.abs(b.x-roadX(roads[5],b.z)) < 18) bales.splice(i,1) }
  const straw = std(0xb98a48, .95, 0, 'diffuseColor.rgb*=.7+.5*vn(vec2(atan(vL.y,vL.z)*9.,length(vL.yz)*22.));'); const bg = new T.CylinderGeometry(.75, .75, 1.25, 18); bg.rotateZ(Math.PI / 2); inst(bg, straw, bales.map(b => ({ ...b, y: .72 })));
  const steel = std(0xb9a48c, .5, .55, 'diffuseColor.rgb*=.8+.2*sin(vL.y*9.);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.45,.17,.07),smoothstep(.55,.9,vn(vec2(atan(vL.x,vL.z)*4.,vL.y*.6)))*.6);'); inst(new T.CylinderGeometry(3, 3, 13, 24), steel, silo.map(s => ({ ...s, y: 6.5 * s.s }))); inst(new T.ConeGeometry(3.15, 1.8, 24), steel, silo.map(s => ({ ...s, y: 13.9 * s.s })));
  const sh = new T.Shape([new T.Vector2(-5, 0), new T.Vector2(5, 0), new T.Vector2(5, 4), new T.Vector2(3.2, 6.6), new T.Vector2(0, 8), new T.Vector2(-3.2, 6.6), new T.Vector2(-5, 4)]), ba = new T.ExtrudeGeometry(sh, { depth: 13, bevelEnabled: false }); ba.translate(0, 0, -6.5); inst(ba, std(0x7c3420, .9, 0, 'float pl=vL.x*.0+vL.z+vL.x;diffuseColor.rgb*=.75+.25*step(.12,fract(pl*2.))+.2*vn(vec2(pl*3.,vL.y));if(vL.y>4.1&&abs(vL.z)<6.49)diffuseColor.rgb=vec3(.33,.27,.25);'), barn.map(b => ({ ...b, y: -.3 })));
  const plank = std(0x7d6b55, .92, 0, 'diffuseColor.rgb*=.55+.55*vn(vec2(vL.x*3.,vL.z*41.))+.15*step(.1,fract(vL.z*4.));'), rock = std(0x7a756a, .95, 0, 'diffuseColor.rgb*=.6+.7*vn(vL.xz*3.+vL.y*4.);'); const rocks = [];
  for (const [i, l] of lakes.entries()) { const a = 2.2 + i * 1.3, g = new T.Group(), dk = box(1.9, .12, 19, plank, 0, 0, 0); g.add(dk); for (let k = 0; k < 5; k++) for (const q of [-.85, .85]) g.add(rod(V(q, -2.6, -8.6 + k * 4.3), V(q, .75, -8.6 + k * 4.3), .09, plank)); g.position.set(l[0] + Math.cos(a) * (RW - 6), l[2] + .62, l[1] + Math.sin(a) * (RW - 6)); g.rotation.y = Math.atan2(Math.cos(a), Math.sin(a)); scene.add(g); for (let k = 0; k < 26; k++) { const b = rnd() * 6.283, x = l[0] + Math.cos(b) * 80, z = l[1] + Math.sin(b) * 80; let t = 1; while (shore(l[0] + (x - l[0]) * t, l[1] + (z - l[1]) * t) > rnd() * 1.6 - .8 && t > .3) t -= .01; rocks.push({ x: l[0] + (x - l[0]) * t, z: l[1] + (z - l[1]) * t, a: rnd() * 6, s: .25 + rnd() * .75 }) } }
  inst(new T.IcosahedronGeometry(.8, 1), rock, rocks.map(r => ({ ...r, sy: r.s * .6 })));
  const tg = M.props.getObjectByName('tree').geometry; tg.translate(-3, .35, -.1); inst(tg, std(0xffffff, .95, 0, '', { map: tex.tree }), tree);
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28 + rnd() * .2, r = 1010 + rnd() * 330; turb.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: 32, a }) } const wh = std(0xe8d3b4, .6, 0); inst(new T.CylinderGeometry(.9, 1.7, 64, 12), wh, turb);
  const b3 = []; for (let k = 0; k < 3; k++) { const g = new T.BoxGeometry(1.5, 27, .35); g.translate(0, 14, 0); g.rotateZ(k * 2.094); b3.push(g) } turb.forEach(t => { const g = new T.Group(); b3.forEach(q => g.add(new T.Mesh(q, wh))); g.position.set(t.x, height(t.x, t.z) + 64, t.z); g.rotation.y = Math.atan2(-t.x, -t.z); g.translateZ(2.4); g.userData.s = .5 + rnd() * .4; blades.push(g); scene.add(g) });
  const add = (l, r) => l.forEach(p => solids.push({ x: p.x, z: p.z, r: typeof r == 'function' ? r(p) : r })); add(bales, .85); add(silo, s => 3 * s.s); add(tree, 1.2); barn.forEach(b => { for (const k of [-4, 0, 4]) solids.push({ x: b.x + Math.sin(b.a) * k, z: b.z + Math.cos(b.a) * k, r: 5 }) });
  // scarecrows stand on the corn edges; knocking one down is allowed
  const sg = M.props.getObjectByName('scare').geometry, pg = M.props.getObjectByName('post').geometry; for (const g of [sg, pg]) g.translate(-1.78, .2, -.4); const sm = std(0xffffff, .95, 0, '', { map: tex.scare }), pm = std(0xffffff, .95, 0, '', { map: tex.wood });
  for (let i = 0; i < 26; i++) { const r = roads[i % 12], t = -760 + rnd() * 1520, s = rnd() < .5 ? -1 : 1, e = roadX(r, t) + s * (r.w + .1), g = new T.Group(); g.add(new T.Mesh(sg, sm), new T.Mesh(pg, pm)); g.scale.setScalar(1.25); const x = r.v ? e : t, z = r.v ? t : e; g.position.set(x, height(x, z), z); g.rotation.set(0, r.v ? s * -1.57 : (s > 0 ? 3.14 : 0), 0); g.userData = { a: g.rotation.y }; scene.add(g); scares.push({ g, x, z, down: 0, dir: 0 }) }
}

// ---- dust and chaff
const PN = 1420, pt = { p: new Float32Array(PN * 3), c: new Float32Array(PN * 4), r: new Float32Array(PN), s: new Float32Array(PN), v: Array.from({ length: PN }, () => ({ x: 0, y: 0, z: 0, l: 0, m: 1, g: 0, a: 0, s: 1, w: 0 })), i: 0 };
const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(pt.p, 3)); pg.setAttribute('col', new T.BufferAttribute(pt.c, 4)); pg.setAttribute('rt', new T.BufferAttribute(pt.r, 1)); pg.setAttribute('sz', new T.BufferAttribute(pt.s, 1));
const smoke = (() => { // soft, lumpy cloud: four different puffs in one texture
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), h = n / 2; for (let k = 0; k < 4; k++) { const ox = k % 2 * h, oy = (k >> 1) * h; for (let i = 0; i < 90; i++) { const a = Math.random() * 6.3, d = Math.random() ** .7 * h * .27, r = h * (.05 + Math.random() * .15), px = ox + h / 2 + Math.cos(a) * d, py = oy + h / 2 + Math.sin(a) * d, g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2) } } const t = new T.CanvasTexture(c); return t })();
const pmesh = new T.Points(pg, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: 1 }, tS: { value: smoke }, uT: U.uTime }, vertexShader: 'attribute vec4 col;attribute float sz,rt;varying vec4 c;varying vec2 cs;varying float id,sm;uniform float k,uT;void main(){c=col;id=floor(fract(rt*7.)*4.);sm=step(.4,sz);float an=rt*6.+(1.-sm)*col.a*0.+(1.-sm)*uT*(6.+rt*9.);cs=vec2(cos(an),sin(an));vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=min(sz*k/max(-p.z,.5),640.);c.a*=mix(1.,smoothstep(1.4,6.,-p.z),sm);}', fragmentShader: 'uniform sampler2D tS;varying vec4 c;varying vec2 cs;varying float id,sm;void main(){vec2 q=gl_PointCoord-.5;float a;vec3 k=c.rgb;if(sm>.5){vec2 r=vec2(q.x*cs.x-q.y*cs.y,q.x*cs.y+q.y*cs.x);if(max(abs(r.x),abs(r.y))>.49)discard;float d=texture2D(tS,(r+.5+vec2(mod(id,2.),floor(id*.5)))*.5).a;a=c.a*d*1.7*smoothstep(.5,.25,length(q));k*=.72+.62*(.5-q.y)*(1.2-d*.5);}else{vec2 r=vec2(q.x*cs.x-q.y*cs.y,q.x*cs.y+q.y*cs.x);a=c.a*(1.-smoothstep(.36,.46,length(r*vec2(1.,3.1+id)+vec2(0.,r.x*r.x*2.))));k*=.8+.5*r.x;}if(a<.004)discard;gl_FragColor=vec4(k,a);}' })); pmesh.frustumCulled = false; pmesh.renderOrder = 6; scene.add(pmesh);
function puff(x, y, z, kind, heavy = .5) { const i = pt.i = (pt.i + 1) % PN, q = pt.v[i], r = Math.random; pt.p.set([x, y, z], i * 3); if (kind) { pt.r[i] = r(); Object.assign(q, { x: G.vx * .7 + (r() - .5) * 9, y: 1.2 + r() * 2.6, z: G.vz * .7 + (r() - .5) * 9, l: .9, m: .9, g: 9, a: 1, s: .07 + r() * .10, w: 0 }); pt.c.set(r() < .5 ? [.42, .37, .19, 1] : [.17, .21, .08, 1], i * 4) } else { const l = 2 + r() * 2, b = .8 + r() * .35; pt.r[i] = r(); Object.assign(q, { x: G.vx * .2 + (r() - .5) * 3, y: .35 + r() * .9, z: G.vz * .2 + (r() - .5) * 3, l, m: l, g: 0, a: heavy, s: 1, w: 1 }); if (wet) { q.l = q.m = l * .4; q.y += 1 } pt.c.set(wet ? [.36 * b, .40 * b, .41 * b, 0] : [.47 * b, .435 * b, .37 * b, 0], i * 4) } }
function parts(dt) { for (let i = 0; i < PN; i++) { const q = pt.v[i]; if (q.l <= 0) { pt.s[i] = 0; continue } q.l -= dt; q.y -= q.g * dt; const k = i * 3; pt.p[k] += q.x * dt; pt.p[k + 1] += q.y * dt; pt.p[k + 2] += q.z * dt; const f = Math.max(0, q.l / q.m); if (q.w) { q.x *= 1 - dt; q.z *= 1 - dt; pt.s[i] = q.s + (1 - f) ** .7 * 6.2; pt.p[k + 1] += dt * .55 * f; pt.c[i * 4 + 3] = q.a * f * Math.min(1, (1 - f) * 9) } else { pt.s[i] = q.s; pt.c[i * 4 + 3] = f > .3 ? 1 : f * 3 } } for (const n in pg.attributes) pg.attributes[n].needsUpdate = true; pmesh.material.uniforms.k.value = R.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360)) }

// ---- uprooted corn: small plants knocked loose by the bumper, tumbling over the hood and landing behind
const FN = 72, fl = { m: null, i: 0, v: Array.from({ length: FN }, () => ({ l: 0, p: new T.Vector3, v: new T.Vector3, q: new T.Quaternion, w: new T.Vector3, s: 0, down: 0 })) };
function makeFlying() {
  // Torn leaf strips with a raised midrib, varying width and a curled tip.
  const g = new T.BufferGeometry(), pts = [], idx = [], rgb = [];
  for (let row=0;row<=6;row++) {
    const t=row/6, width=.104*(1-.91*t*t)*(.85+.15*Math.sin(t*9));
    for (let col=-1;col<=1;col++) {
      pts.push(col*width+.14*t*t, (t-.5)*1.65, .18*Math.sin(4*t)+col*.11*t+(col===0?.033:0));
      const k=col===0?1.16:.76;
      rgb.push(k*(.10+.12*t), k*(.16+.12*t), k*(.038+.045*t));
      const i=row*3+col+1;
      if (row && col<1) idx.push(i-3,i-2,i,i,i-2,i+1);
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.setIndex(idx); g.computeVertexNormals();
  fl.m = new T.InstancedMesh(g, std(0xffffff,.82,0,'',{vertexColors:true}),FN);
  fl.m.frustumCulled = false; fl.m.instanceMatrix.setUsage(T.DynamicDrawUsage); for (let i = 0; i < FN; i++) fl.m.setMatrixAt(i, new T.Matrix4().makeScale(0, 0, 0)); scene.add(fl.m) }
// no two leave the same way: most get shoved low and sideways, some roll up the hood, a rare one goes high
function fling(n) { const fx = Math.sin(G.a), fz = Math.cos(G.a), r = Math.random, sp = Math.abs(G.sp), lean = (r() - .5) * 1.4; for (; n > 0; n--) { const o = fl.v[fl.i = (fl.i + 1) % FN], kind = r(), side = clamp(lean + (r() - .5) * 1.5, -1, 1), sg = Math.sign(side) || 1; o.l = 2.4 + r() * 1.6; o.down = 0; o.wait = r() * .035; const z = .14 + r() ** 1.7 * .40; o.s = z; o.sx = .7 + r() * .7; o.sy = kind < .55 ? .45 + r() * .45 : .85 + r() * .35; o.drag = .35 + r() * 1.7 + (.5 - z) * 1.2;
  o.p.set(G.x + fx * (2.5 + r() * .8) + fz * side, height(G.x, G.z) + .35 + r() * 1.1, G.z + fz * (2.5 + r() * .8) - fx * side); let up, out, k; if (kind < .62) { up = .6 + r() * 2.4; out = sg * (2.5 + r() * 5.5); k = .25 + r() * .5 } else if (kind < .92) { up = 2.6 + r() * 2.6; out = side * (1 + r() * 2.5); k = .55 + r() * .4 } else { up = 4.6 + r() * 1.8; out = (r() - .5) * 6; k = .7 + r() * .35 }
  o.v.set(G.vx * k + fz * out, up * (.6 + sp / 45), G.vz * k - fx * out); o.q.setFromEuler(new T.Euler(r() * 6.3, r() * 6.3, r() * 6.3)); const w = 2 + r() ** 2 * 17; o.w.set(r() - .5, (r() - .5) * .5, r() - .5).normalize().multiplyScalar(w) } }
// hits come in clumps with gaps between them, thicker or thinner depending on the patch of field
let nextHit = 0;
const fq = new T.Quaternion, fm = new T.Matrix4, fs = new T.Vector3; function flying(dt) { let on = 0; fl.v.forEach((o, i) => { if (o.l <= 0 && !o.s) return; on = 1; if (o.wait > 0) { o.wait -= dt; return } o.l -= dt; if (o.l <= 0) o.s = 0; if (!o.down) { o.v.y -= 9.8 * dt; o.v.multiplyScalar(1 - o.drag * dt); o.p.addScaledVector(o.v, dt); const w = o.w.length(); if (w > .01) o.q.premultiply(fq.setFromAxisAngle(fs.copy(o.w).divideScalar(w), w * dt)); const y = height(o.p.x, o.p.z) + .08; if (o.p.y < y) { o.p.y = y; if (o.v.y < -4) { o.v.set(o.v.x * .4, -o.v.y * .22, o.v.z * .4); o.w.multiplyScalar(.4) } else { o.down = 1; o.l = Math.min(o.l, 1.4) } } } const s = o.s * Math.min(1, o.l * 2.5); { const m = Math.max(0, s); fm.compose(o.p, o.q, fs.set(m * o.sx, m * o.sy, m * o.sx)) } fl.m.setMatrixAt(i, fm) }); if (on) fl.m.instanceMatrix.needsUpdate = true }

// ---- state
const G = { mode: 'menu', job: JOBS[0], x: 0, z: 0, a: 0, vx: 0, vz: 0, sp: 0, steer: 0, boost: 1, bat: 0, link: 0, seg: 0, hold: 0, crushed: 0, felled: 0, t: 0, end: 0, shake: 0, pitch: 0, roll: 0, py: 0, bump: 0, paused: false };
const D = { x: 0, z: 0, y: 20, a: 0, v: 20, tr: 0, want: 0, next: 0, bank: 0, alt: 20, rush: 0 };
const keys = {}, down = n => !!keys[n]; const KM = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'b', ShiftRight: 'b', Space: 'h' };
addEventListener('keydown', e => { const k = KM[e.code]; if (k && G.mode != 'menu' && G.mode != 'done') { keys[k] = 1; e.preventDefault() } if (e.repeat) return; if ($('guide').open) return; if (e.code == 'Escape' && !$('panel').hidden) return panel(false); if (live() && (e.code == 'KeyP' || e.code == 'Escape')) pause(); if (e.code == 'KeyM') $('snd').click(); if (e.code == 'KeyE') shift(1); if (e.code == 'KeyQ') shift(-1); if (e.code == 'KeyC' && live()) setView(VIEWS[(VIEWS.indexOf(view) + 1) % 6]); if (e.code == 'KeyV' && live()) setView(view == 5 ? 0 : 5) });
addEventListener('keyup', e => { const k = KM[e.code]; if (k) keys[k] = 0 }); addEventListener('blur', () => { for (const k in keys) keys[k] = 0 });
// phones: hold the left or right side to steer, both to brake, flick up to boost. Nothing is drawn.
const fing = new Map(), feel = () => { const a = [...fing.values()], L = a.some(f => f.s < 0), Q = a.some(f => f.s > 0); keys.l = L && !Q ? 1 : 0; keys.r = Q && !L ? 1 : 0; keys.d = L && Q ? 1 : 0; keys.b = a.some(f => f.up) ? 1 : 0; if (G.mode == 'pad') { keys.d = a.some(f => f.dn) ? 1 : 0; keys.u = keys.b; keys.b = 0; if (keys.u || keys.d) keys.l = keys.r = 0 } };
$('c').addEventListener('pointerdown', e => { if (!live() || G.paused) return;
  if (G.mode === 'pad' && e.pointerType === 'mouse') {
    $('c').setPointerCapture(e.pointerId);
    pad.begin(e); return;
  }
  if (e.pointerType == 'mouse') { orb.on = 1; return } if (fing.size == 2) return pause(true); fing.set(e.pointerId, { s: e.clientX < innerWidth / 2 ? -1 : 1, y: e.clientY }); feel() });
addEventListener('pointermove', e => { if (G.mode === 'pad' && !G.paused && pad.drag) { pad.move(e); return } if (orb.on && e.pointerType == 'mouse') { orb.x -= e.movementX * .005; orb.y = clamp(orb.y + e.movementY * .004, -.25, .7); return } const f = fing.get(e.pointerId); if (f) { f.up = f.y - e.clientY > 45; f.dn = e.clientY - f.y > 45; feel() } });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { orb.on = 0; pad?.release(e); if (fing.delete(e.pointerId)) feel() });
$('c').addEventListener('wheel',e=>{
  if(G.mode !== 'pad' || G.paused) return;
  e.preventDefault();
  pad.scroll(e.deltaX,e.deltaY,e.deltaMode);
},{passive:false});
const orb = { on: 0, x: 0, y: 0 }; // C walks this order; 5 is the driver's seat
const VIEWS = [0, 5, 1, 2, 3, 4]; let view = 0, seat = false; try { seat = localStorage.getItem('kite-seat') == '1' } catch { } if (seat) view = 5;
const cabin = () => view == 5 && !G.pad && G.mode != 'menu' && !(G.mode == 'done' && G.won), setView = v => { view = v; camSnap = true }, seatUI = () => $('vb').textContent = seat ? "View: driver's seat" : 'View: outside'; $('vb').onclick = () => { seat = !seat; try { localStorage.setItem('kite-seat', seat ? '1' : '0') } catch { } setView(seat ? 5 : 0); seatUI(); $('vb').blur() }; seatUI();
function pause(v = !G.paused) { if (!live()) v = false; G.paused = v; pad?.resetInput(); orb.on = 0; panel(false); $('pause').hidden = !v; $('tools').hidden = !v; audio.duck(v); for (const k in keys) keys[k] = 0; if (v) $('res').focus() }
const live = () => G.mode == 'track' || G.mode == 'land' || G.mode == 'pad';
$('res').onclick = () => { pause(false); document.activeElement?.blur() }; $('quit').onclick = () => { pause(false); menu() }; document.addEventListener('visibilitychange', () => document.hidden && pause(true));
$('snd').onclick = () => { const on = audio.toggle(); $('snd').textContent = on ? 'Sound on' : 'Sound off'; $('snd').setAttribute('aria-pressed', on); $('snd').blur() };
$('tune').onclick = () => { $('tune').blur(); if (audio.hasTrack()) { audio.track(null); keep(null); tuneUI() } else $('file').click() };
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { audio.init(); audio.track(f); keep(f); tuneUI() } };
const tuneUI = () => { $('tune').textContent = audio.hasTrack() ? 'Use game music' : 'Play my own song' };
// the song stays in this browser: remembered locally, never uploaded
const db = () => new Promise((ok, no) => { const q = indexedDB.open('kite', 2); q.onupgradeneeded = () => { if (!q.result.objectStoreNames.contains('f')) q.result.createObjectStore('f') }; q.onerror = () => no(q.error); q.onsuccess = () => ok(q.result) });
const keep = async f => { try { const b = f && { type: f.type, bytes: await f.arrayBuffer() }, o = (await db()).transaction('f', 'readwrite').objectStore('f'); f ? o.put(b, 'song') : o.delete('song') } catch { } };
db().then(d => { const q = d.transaction('f').objectStore('f').get('song'); q.onsuccess = () => { if (q.result?.bytes) { audio.track(new Blob([q.result.bytes], { type: q.result.type })); tuneUI() } } }).catch(() => { });
// a song can also be dropped straight onto the game
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); const f = [...e.dataTransfer.files].find(f => f.type.startsWith('audio/')); if (f) { audio.init(); audio.track(f); keep(f); tuneUI() } });
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function jobsUI() {
  $('jobs').innerHTML = JOBS.map((j,i)=>`
    <button data-i="${i}">
      <span>0${i+1} &nbsp; · &nbsp; ${['Easy','Medium','Hard'][i]}</span>
      <b>${j.name}</b>
      <small>${['A steady, winding flight','Sharp turns in gusty winds','Fast, evasive manoeuvres'][i]}${best[j.id] ? ' · Best '+clock(best[j.id]) : ''}</small>
    </button>`).join('')
}
function panel(open) {
  $('panel').hidden = !open;
  $('settings').setAttribute('aria-expanded',String(open));
}
$('settings').onclick = ()=>panel($('panel').hidden);
document.addEventListener('pointerdown',e=>{if (!$('tools').contains(e.target)) panel(false)});
$('help').onclick = ()=>$('guide').showModal();
$('cc').onclick = ()=>{
  const enabled = $('subtitle').hidden;
  $('subtitle').hidden = !enabled;
  $('cc').setAttribute('aria-pressed',String(enabled));
  $('cc').textContent = enabled ? 'Subtitles on' : 'Subtitles off';
};
$('jobs').onclick = e => { const b = e.target.closest('button'); if (b) start(JOBS[b.dataset.i]) };
function place() { G.wasIn=false; G.inCorn=0; nextHit=0; pad.rig.visible = false; const r = roads[5], z = -330; G.x = roadX(r, z); G.z = z; G.a = Math.atan2(roadX(r, z + 4) - G.x, 4); Object.assign(G, { vx: 0, vz: 0, sp: 0, steer: 0, boost: 1, link: 0, seg: 0, hold: 0, crushed: 0, felled: 0, t: 0, end: 0, shake: 0, won: 0, pad: 0, wreck: 0, inspect: 0, sus: {}, pf: 0, yr: 0, kick: 0, gear: 1, clutch: 0, rpm: 0, dirt: 0, leaf: 0, out: 0 }); Object.assign(D, { x: G.x + Math.sin(G.a) * 46 + 5, z: G.z + Math.cos(G.a) * 46, y: 17, a: G.a, v: 15, tr: 0, want: 0, next: 4, alt: 17, rush: 0, bank: 0, juke: 9, jk: 0, strip: null, stage: 0, gear: 0 }); scares.forEach(s => { s.down = 0; s.g.rotation.set(0, s.g.userData.a, 0) }); G.py = height(G.x, G.z) }
function start(j) { panel(false); document.activeElement?.blur(); audio.init(); G.job = j; audio.restart(); place(); G.bat = j.bat; G.mode = 'track'; G.paused = false; D.juke = j.juke; orb.x = orb.y = 0; for (const k in keys) keys[k] = 0; $('menu').hidden = $('end').hidden = $('tools').hidden = true; $('hud').hidden = false; camSnap = true }
function finish(win) { if (win) { pad.rig.visible = false; camSnap = true } G.mode = 'done'; G.end = 0; G.won = win ? 1 : 0; $('hud').hidden = true; const left = Math.max(0, G.bat); if (win && left > (best[G.job.id] || 0)) { best[G.job.id] = left; try { localStorage.setItem('kite-best', JSON.stringify(best)) } catch { } } $('et').textContent = win ? 'Drone parked' : G.why; jobsUI(); clearTimeout(finish.t); finish.t = setTimeout(() => { if (G.mode != 'done') return; $('end').hidden = false; if (!touch) $('again').focus({ preventScroll: true }) }, win ? 3800 : 1400) }
$('again').onclick = () => start(G.job); $('back').onclick = () => { $('end').hidden = true; menu() };
function menu() { G.mode = 'menu'; $('hud').hidden = true; $('tools').hidden = false; place(); audio.update(G,0); D.a = G.a; D.x = G.x + Math.sin(G.a) * 6; D.z = G.z + Math.cos(G.a) * 6; jobsUI(); $('menu').hidden = false; camSnap = true }

// ---- simulation
// ---- gears. Index is gear + 1, so reverse sits at 0
const GEAR = [{ top: 8, acc: 8 }, { top: 1, acc: 0 }, { top: 10, acc: 14.5 }, { top: 18, acc: 11.5 }, { top: 26, acc: 9 }, { top: 34, acc: 7 }, { top: 44, acc: 5.6 }]; let manual = false; try { manual = localStorage.getItem('kite-gears') == '1' } catch { }
function shift(n) { if (!manual || touch || !live() || G.mode == 'pad' || G.paused) return; let g = G.gear + n; if (g == 0) g += n; if (g < 0 && Math.abs(G.sp) > 2) return; if (n < 0 && g > 0 && Math.abs(G.sp) > GEAR[g + 1].top * 1.25) { audio.thud(.12); return } g = clamp(g, -1, 5); if (g != G.gear) { G.gear = g; G.clutch = .24; audio.shift() } }
const gearUI = () => { $('gb').textContent = manual ? 'Gears: manual' : 'Gears: automatic'; $('gkeys').hidden = !manual }; $('gb').onclick = () => { manual = !manual; try { localStorage.setItem('kite-gears', manual ? '1' : '0') } catch { } gearUI(); $('gb').blur() }; gearUI(); if (touch) $('gb').hidden = true;
function truckStep(dt) {
  const play = G.mode == 'track' || G.mode == 'land', auto = G.mode == 'done'; const e = edge(G.x, G.z), inCorn = e > .7, fx = Math.sin(G.a), fz = Math.cos(G.a); let f = G.vx * fx + G.vz * fz, s = G.vx * fz - G.vz * fx;
  const gas = play && (down('u') || (touch && !down('d'))), br = play && down('d'), hb = play && down('h'), st = play ? (down('l') ? 1 : 0) - (down('r') ? 1 : 0) : 0; let bo = play && down('b') && G.boost > .02 && f > 4; G.boosting = bo; G.boost = clamp(G.boost + (bo ? -.32 : .065) * dt, 0, 1);
  const top = (inCorn ? 23.5 : e > -1 ? 30 : wet ? 32.5 : 34) + (bo ? 8 : 0); const man = manual && !touch; if (man) { // manual box: each gear only pulls inside its own band
    G.clutch = Math.max(0, G.clutch - dt); const g = GEAR[G.gear + 1], sp = Math.abs(f), over = sp / g.top, pull = G.clutch > 0 ? 0 : over > 1 ? -.35 : over < .34 && G.gear > 1 ? .22 : .55 + .6 * Math.sin(clamp((over - .2) / .75, 0, 1) * Math.PI * .8); G.rpm += (clamp(over, .12, 1.06) * (G.clutch > 0 ? .6 : 1) + (gas && sp < 1 ? .15 : 0) - G.rpm) * ease(9, dt); if (gas) f += (G.gear < 0 ? -1 : 1) * g.acc * pull * (bo ? 1.35 : 1) * (sp > top ? 0 : 1) * dt; if (G.clutch <= 0 && over > 1.04) f -= Math.sign(f) * 9 * (over - 1) * dt * 4 }
  if (man && br) { f -= Math.sign(f) * Math.min(Math.abs(f), 22 * dt) } else if (man && gas) { } else if (gas) f += (f < top ? (bo ? 17 : 11.5) * (1 - .55 * f / top) : -5) * dt; else if (br) f -= (f > .5 ? 22 : 7 * +(f > -8)) * dt; else f -= f * (auto ? 1.1 : .28) * dt; if (f > top) f -= (f - top) * 2.2 * dt; if (hb) f -= f * .75 * dt;
  G.steer += (st - G.steer) * ease(st ? 5 : 9, dt); const grip = (hb ? 1.6 : inCorn ? 7 : 5.2) * (wet ? .5 : 1) * (1 - .5 * clamp(Math.abs(G.steer) * (Math.abs(f) - 13) / 17, 0, 1)), turn = clamp(Math.abs(f) / 7, 0, 1) * Math.sign(f) * Math.min(1.55, 25 / Math.max(8, Math.abs(f))) * (hb ? 1.45 : 1); { // tail heavy and lopsided: yaw has momentum, slides feed themselves, the dead tire drags right and rough ground kicks the nose
    const v = clamp(Math.abs(f) / 24, 0, 1.3), kick = play ? (G.kick || 0) * v : 0, drag = play ? -.085 * v - .05 * v * (br ? 1 : 0) : 0; G.yr += (G.steer * turn * 1.08 + drag - G.yr) * ease(hb ? 5 : 3.1, dt); G.yr += (-s * .20 * v + kick) * dt; G.yr = clamp(G.yr, -2.3, 2.3) * (Math.abs(f) < .4 ? .8 : 1); G.a += G.yr * dt } s *= Math.exp(-grip * dt); s = clamp(s, -14, 14);
  // keep world velocity while the nose turns, so it slides a little
  G.vx = fx * f + fz * s; G.vz = fz * f - fx * s; G.x += G.vx * dt; G.z += G.vz * dt; G.sp = f; G.slip = Math.abs(s);
  for (const o of solids) { const dx = G.x - o.x, dz = G.z - o.z, r = o.r + 1.25, q = dx * dx + dz * dz; if (q < r * r) { const l = Math.sqrt(q) || 1, nx = dx / l, nz = dz / l, vn = G.vx * nx + G.vz * nz; G.x = o.x + nx * r; G.z = o.z + nz * r; if (vn < 0) { G.vx -= nx * vn * 1.35; G.vz -= nz * vn * 1.35; G.vx *= .8; G.vz *= .8; if (vn < -5) { G.dirt = Math.min(.95, G.dirt + .16); G.hits = (G.hits || 0) + 1; G.shake = 1; audio.thud(-vn / 25); for (let k = 0; k < 8; k++) puff(G.x - nx, height(G.x, G.z) + 1, G.z - nz, 1) } } } }
  { const q = shore(G.x, G.z); if (q < 3) { const l = lakes.reduce((a, b) => Math.hypot(G.x - a[0], G.z - a[1]) < Math.hypot(G.x - b[0], G.z - b[1]) ? a : b), dx = G.x - l[0], dz = G.z - l[1], m = Math.hypot(dx, dz) || 1, vn = (G.vx * dx + G.vz * dz) / m; G.x += dx / m * (3 - q); G.z += dz / m * (3 - q); if (vn < 0) { G.vx -= dx / m * vn; G.vz -= dz / m * vn; G.vx *= 1 - 1.5 * dt; G.vz *= 1 - 1.5 * dt } } }
  for (const o of scares) { if (!o.down && Math.hypot(G.x + fx * 1.5 - o.x, G.z + fz * 1.5 - o.z) < 1.7 && Math.abs(f) > 3) { o.down = .01; o.dir = G.a; G.felled++; audio.thud(.3); for (let k = 0; k < 10; k++) puff(o.x, height(o.x, o.z) + 1.6, o.z, 1) } if (o.down && o.down < 1) { o.down = Math.min(1, o.down + dt * 2.6); o.g.rotation.set(0, 0, 0); o.g.rotateOnWorldAxis(V(0, 1, 0), o.g.userData.a); o.g.rotateOnWorldAxis(V(Math.cos(o.dir), 0, -Math.sin(o.dir)), 1.5 * o.down * o.down) } }
  moveTracks(G.x, G.z); if (inCorn || edge(G.x + fx * 2.5, G.z + fz * 2.5) > .5) { let n = 0; for (const [k, a, b] of [[3.27, .96, .22], [2.65, 1.03, .69], [1.7, 1.06, .96], [.65, 1.02, 1], [-.45, 1, 1], [-1.8, 1, 1]]) n += stamp(G.x + fx * k, G.z + fz * k, a, b, fx * Math.sign(f || 1), fz * Math.sign(f || 1)); if (play) G.crushed += Math.round(n / 4);
    const speed = Math.abs(f);
    G.inCorn = play ? Math.min(1,speed/14)*(n ? 1 : .14) : 0;
    if (play && speed>3 && n>0) {
      if (!G.wasIn) { G.leaf = Math.min(.8,G.leaf+.085); nextHit=0 }
      G.wasIn=true;
      nextHit -= n;
      if (nextHit<=0) {
        const force = clamp(speed/26,.15,1.2);
        fling(2 + Math.floor(Math.random()*4));
        audio.stalk(force,wet);
        G.shake = Math.max(G.shake,.14*force);
        nextHit=12+Math.random()*20;
      }
    }
  } else { G.inCorn = 0; G.wasIn = false }
  if (Math.random() < dt * (gas ? (bo ? 26 : 11) : 3)) { puff(G.x - fx * 2.95 - fz * .7, height(G.x, G.z) + .45, G.z - fz * 2.95 + fx * .7, 0, bo ? .34 : .16); const b = bo ? .13 : .3; pt.c.set([b, b * 1.02, b * 1.05, 0], pt.i * 4); const w = pt.v[pt.i]; w.s = .3; w.l = w.m = 1.1; w.y = 1.2 } // exhaust
  { const v = Math.abs(f) + G.slip * 3, gy0 = height(G.x, G.z); if (v > 4) for (const q of [-.9, .9]) { const n = v * dt * (q < 0 ? 1.25 : .85) * (wet ? .85 : (inCorn ? 1.35 : 2.63) * (bo ? 1.2 : 1)); for (let c = n + Math.random() | 0; c > 0; c--) { puff(G.x - fx * 2.55 + fz * q, gy0 + .27, G.z - fz * 2.55 - fx * q, 0, inCorn ? (wet ? .12 : .44) : wet ? .2 : .90);
      if (!wet) {
        const dust = pt.v[pt.i], spread = q * Math.min(1.7, v * .06);
        dust.x += fz * spread;
        dust.z -= fx * spread;
        dust.s = 1.25;
        dust.y += .25;
      }
    } if (!inCorn && !wet && v > 12 && Math.random() < v * dt * .5) { puff(G.x - fx * 2.3 + fz * q, gy0 + .1, G.z - fz * 2.3 - fx * q, 1); pt.c.set([.32, .27, .2, 1], pt.i * 4); const w = pt.v[pt.i]; w.x = G.vx * .35 + (Math.random() - .5) * 4; w.z = G.vz * .35 + (Math.random() - .5) * 4; w.s = .045 } } if (play && G.dist0 !== G.t && v > 8 && !inCorn && !wet && Math.random() < dt * 14) puff(G.x + fx * 2.1 + fz * (Math.random() < .5 ? 1 : -1), gy0 + .25, G.z + fz * 2.1, 0, .25) }
  // suspension: each tire reads the ground under it, four springs carry the body
  const acc = clamp((f - (G.pf ?? f)) / dt, -30, 20); G.pf = f; G.py = height(G.x, G.z);
  const S = G.sus, c = Math.cos(G.a), sn = Math.sin(G.a); wheels.forEach((w, i) => { const x = G.x + w.lx * c + w.lz * sn, z = G.z - w.lx * sn + w.lz * c, gr = u => { const a = x + fx * u, b = z + fz * u; return height(a, b) + bump(a, b, edge(a, b)) }, h = (gr(-.22) + gr(0) + gr(.22)) / 3 - (w.flat ? .085 : 0); w.v = S.on ? clamp((h - w.h) / dt, -3.5, 3.5) : 0; w.h0 = S.on ? w.h : h; w.h = h });
  if (!S.on) { S.on = 1; S.y = wheels.reduce((a, w) => a + w.h / 4, 0); S.p = S.r = S.vy = S.vp = S.vr = 0 }
  for (let k = 1, n = 5, d = dt / n; k <= n; k++) { let F = 0, P = 0, Q = 0; for (const w of wheels) { const at = S.y + w.lz * S.p + w.lx * S.r, vt = S.vy + w.lz * S.vp + w.lx * S.vr, q = clamp(105 * (mix(w.h0, w.h, k / n) - at) + (w.v > vt ? 5.2 : 8.4) * (w.v - vt), -9.8, 60); F += q / 4; P += q * w.lz / 4; Q += q * w.lx / 4 } S.vy += F * d; S.vp += (P / 2.9 + acc * .12) * d; S.vr += (Q / .92 - G.yr * f * -.155) * d; S.y += S.vy * d; S.p += S.vp * d; S.r += S.vr * d }
  { const L = wheels.filter(w => w.lx > 0), Z = wheels.filter(w => w.lx < 0); G.kick = clamp((L.reduce((a, w) => a + w.v, 0) - Z.reduce((a, w) => a + w.v, 0)) * -.42, -1.6, 1.6) }
  S.p = clamp(S.p, -.32, .32); S.r = clamp(S.r, -.3, .3); S.y = clamp(S.y, G.py - .5, G.py + 1.2); G.jolt = clamp(S.vy, -2, 2);
  truck.position.set(G.x, G.py, G.z); truck.rotation.set(0, G.a, 0); body.position.y = S.y - G.py - .035; body.rotation.set(-S.p, 0, S.r);
  for (const w of wheels) { const at = S.y + w.lz * S.p + w.lx * S.r; w.g.position.y = clamp(w.h, at - .2, at + .17) - G.py + .365 + (w.flat ? .01 : 0) }
  { const on = br || hb; brake.emissiveIntensity = on ? 3.4 : 1; const cx = cam.position.x - G.x, cz = cam.position.z - G.z, l = Math.hypot(cx, cz) || 1, face = (cx * fx + cz * fz) / l; for (const c of cones) c.visible = wet && view != 3 && !cabin() && !G.pad; for (const m of lamps) { const v = clamp((m.userData.f ? face : -face) * 1.6 - .1, 0, 1); m.visible = !G.pad && ((view != 3 && view != 5) || !live()); m.material.opacity = v * (m.userData.f ? (wet ? .9 : .6) : on ? .8 : wet ? .35 : .12); m.scale.setScalar(m.userData.f ? (wet ? 2.2 : 1.1) : on ? 1 : .6) } } swheel(-G.steer * 1.9 - G.yr * .25); panes.visible = !cabin(); wheels.forEach(w => { w.sp.rotation.x += f * dt / (w.flat ? .3 : .365); w.pv.rotation.y = w.front ? G.steer * .42 * w.s : 0; if (w.flat) spin.value = w.sp.rotation.x });
}
const nearLake = (x, z) => lakes.reduce((a, b) => Math.hypot(x - a[0], z - a[1]) < Math.hypot(x - b[0], z - b[1]) ? a : b);
function droneStep(dt) {
  if (G.mode == 'pad' || (G.mode == 'done' && G.pad)) return padStep(dt);
  const j = G.job, dx = G.x - D.x, dz = G.z - D.z, dist = Math.hypot(dx, dz); G.dist = dist; G.off = wrapA(Math.atan2(-dx, -dz) - G.a); D.next -= dt; D.rush = Math.max(0, D.rush - dt); D.jk = Math.max(0, D.jk - dt); let want = 0, v, alt, rate = 1.9;
  if (G.mode == 'menu') { D.a += .16 * dt; v = 13; alt = 15; want = .16 }
  else if (G.mode == 'land') { const L = D.lake, b = Math.atan2(D.z - L[1], D.x - L[0]) + .55; want = clamp(wrapA(Math.atan2(L[0] + Math.cos(b) * 46 - D.x, L[1] + Math.sin(b) * 46 - D.z) - D.a) * 1.3, -.7, .7); v = 19; alt = 20;
  } else {
    D.juke -= dt; if (D.juke < 0 && dist < 75) { D.juke = j.juke * (.7 + Math.random() * .7); D.jk = 1.5 + Math.random() * 1.1; D.js = Math.random() < .5 ? -1 : 1; D.fake = Math.random() < .5 ? D.jk - .45 : 0 }
    if (D.next < 0) { D.next = j.every * (.6 + Math.random() * .8); D.want = (Math.random() < .5 ? -1 : 1) * j.turn * (.4 + Math.random() * .8) } want = D.jk > 0 ? (D.fake && D.jk > D.fake ? -D.js * 1.0 : D.js * 1.3) : D.want * (D.rush > 0 ? 1.5 : 1);
    v = j.v + (D.rush > 0 ? 7 : 0) + clamp((46 - dist) * .16, dist > 120 ? -9 : -4.2, 8); alt = 15 + 4 * Math.sin(G.t * .43) + (D.rush > 0 ? 7 : 0) - (D.jk > 0 ? 5 : 0); const rr = Math.hypot(D.x, D.z); if (rr > 680) { const home = wrapA(Math.atan2(-D.x, -D.z) - D.a); if (Math.abs(home) > .7) want = Math.sign(home) * .6 }
    if (j.id != 'loop2') { const g = Math.sin(G.t * .7) * Math.sin(G.t * .23) * 4; D.x += Math.cos(D.a) * g * dt; D.z -= Math.sin(D.a) * g * dt } if (G.mode == 'done') { v = 22; alt = 30; want = .05 } }
  D.tr += (want - D.tr) * ease(rate, dt); if (G.mode != 'menu') D.a += D.tr * dt; D.v += (v - D.v) * ease(.95, dt); D.x += Math.sin(D.a) * D.v * dt; D.z += Math.cos(D.a) * D.v * dt;
  const was = D.alt; D.alt += (alt - D.alt) * ease(D.stage == 1 ? 2.6 : 1.4, dt); D.y = height(D.x, D.z) + D.alt + (D.alt < 2.7 ? bump(D.x, D.z, edge(D.x, D.z)) * clamp((2.7 - D.alt) / 2, 0, 1) : 0); const air = clamp((D.alt - 1) / 6, 0, 1), vy = (D.alt - was) / dt; drone.position.set(D.x, D.y + Math.sin(G.t * 1.9) * .15 * air, D.z); drone.rotation.set(clamp(-vy * .035, -.3, .3) * (air + .1), D.a, clamp(-D.tr * 1.15, -1.05, 1.05) * air); gear.scale.set(1, .15 + .85 * D.gear, 1); gear.visible = D.gear > .03; prop.material.opacity = .28 * clamp(D.stage < 3 ? 1 : 1 - (G.end || 0) * .4, 0, 1);
}
// the laptop has the controls
function padStep(dt) {
  G.dist = Math.hypot(G.x - D.x, G.z - D.z); G.off = 0;
  if (G.mode == 'pad') { G.bat -= dt * .5; const r = pad.step(dt, keys, D, G.t); if (r == 'down') { audio.thud(.25); for (let i = 0; i < 16; i++) puff(D.x + (Math.random() - .5) * 3, D.y - .4, D.z + (Math.random() - .5) * 3, 0) } else if (r == 'around') { G.bat -= 10; audio.thud(.1) } else if (r == 'parked') { audio.chime(4); G.pad = 2; return finish(true) } else if (r) { G.why = r; audio.thud(.7); G.wreck = 1; for (let i = 0; i < 40; i++) puff(D.x + (Math.random() - .5) * 5, D.y + Math.random(), D.z + (Math.random() - .5) * 5, 0); return finish(false) } }
  const air = clamp((D.alt - 1) / 5, 0, 1); D.gear += (1 - D.gear) * ease(1.6, dt); drone.position.set(D.x, D.y + (D.alt < 2.7 ? bump(D.x, D.z, edge(D.x, D.z)) * clamp((2.7 - D.alt) / 2, 0, 1) : 0) + Math.sin(G.t * 1.9) * .12 * air, D.z); drone.rotation.set(G.wreck ? .32 : clamp(-pad.vy * .03 - .07, -.2, .2) * air, D.a, G.wreck ? .5 : clamp(-pad.vl * .075, -.6, .6) * air); gear.scale.set(1, .15 + .85 * D.gear, 1); gear.visible = true; prop.material.opacity = .28 * (G.mode == 'done' ? Math.max(0, 1 - G.end * .5) : 1);
}
const FIELD = 74, GRACE = 4; // leave the drone's signal field for this long and it is gone
function rules(dt) {
  if (G.mode == 'track') { G.out = G.dist > FIELD ? G.out + dt : Math.max(0, G.out - dt * 2); if (G.out > GRACE) { G.why = 'You lost the drone'; return finish(false) } }
  if (G.mode == 'track') { G.bat -= dt; const good = G.good = G.dist < 69 && Math.abs(G.off) < .36; if (good) G.link += dt / G.job.need * mix(1.6, .6, clamp((G.dist - 21) / 48, 0, 1)); G.lost = good ? 0 : (G.lost || 0) + dt; if (!good) G.link = Math.max(G.seg / 3, G.link - dt * .014 * clamp((G.lost - 1.5) / 2, 0, 1)); const s = Math.floor(G.link * 3 + 1e-6); if (s > G.seg && s < 3) { G.seg = s; D.rush = 4.5; D.jk = 1.8; D.js = Math.random() < .5 ? -1 : 1; audio.chime(s) } if (G.link >= 1) { G.link = 1; G.seg = 3; G.mode = 'land'; G.out = 0; D.lake = nearLake(D.x, D.z); D.jk = D.rush = 0; audio.chime(3) } }
  else if (G.mode == 'land') { G.bat -= dt * .4; G.good = true; const L = D.lake; // pull up at the water and the laptop comes out
    if (shore(G.x, G.z) < 35 && nearLake(G.x, G.z) == L && Math.abs(G.sp) < 3 && Math.hypot(D.x - L[0], D.z - L[1]) < 130) { G.vx = G.vz = 0; for (const k in keys) keys[k] = 0; G.mode = 'pad'; G.pad = 1; orb.on = 0; fing.clear(); pad.open(G, D, L, JOBS.indexOf(G.job), wet); camSnap = true; audio.chime(1) } }
  if (G.bat <= 0 && live() && !(G.mode == 'pad' && pad.phase == 'roll')) { G.bat = 0; G.why = 'Its battery died'; finish(false) }
}

// ---- camera
let camSnap = true; const cp = V(0, 0, 0), look = V(0, 0, 0); let ca = 0, cd = 8, ch = 2.4, tilt = 0, lean = 0, jy = 0;
let swheel, panes, hy = 0, hp = 0; const UP = V(0, 1, 0);
function camera(dt) {
  const k = r => camSnap ? 1 : ease(r, dt); let p, l, fov = 58; const gy = height(G.x, G.z);
  if (G.mode == 'menu') {
    const a = G.a + Math.PI + .72 + Math.sin(G.t * .13) * .13;
    const aspect = innerWidth / innerHeight;
    const radius = Math.max(8.5, 7.6/aspect);
    p = V(G.x + Math.sin(a)*radius, gy+1.55, G.z + Math.cos(a)*radius);
    l = V(G.x, gy+1.55 + .055*radius, G.z);
    fov = 48;
  }
  else if (G.mode == 'done' && G.won) { const L = D.lake, a = Math.atan2(D.x - L[0], D.z - L[1]) + .55 - G.end * .025; p = V(D.x + Math.sin(a) * 9, 0, D.z + Math.cos(a) * 9); p.y = Math.max(height(p.x, p.z), G.py) + 3.1; l = V(D.x, D.y + .7, D.z); fov = 54 }
  else if (G.pad) { // over the laptop, eyes on the drone
    const b = pad.view, radius = Math.max(.39, .57/cam.aspect);
    p = V(pad.x - Math.sin(b)*radius, pad.rig.position.y + .99, pad.z - Math.cos(b)*radius);
    l = V(pad.x + Math.sin(b)*.16, pad.rig.position.y + .88, pad.z + Math.cos(b)*.16);
    fov = 44;
  }
  else { // low chase camera: truck in the lower third, sky for the drone, eyes drawn toward it
    // chase, low three-quarter, alongside, hood, wide
    const c = [[6.3, 1.85, 52, 0, 0], [5.6, 1.15, 47, .62, 4.5], [7.2, 1.25, 46, 1.26, -1.5], [0, 0, 62, 0, 0], [11.5, 4.2, 48, 0, 0], [0, 0, 70, 0, 0]][view], sp = clamp(G.sp / 40, 0, 1), near = clamp(1.25 - G.dist / 110, .25, 1), pull = Math.abs(G.off) < 1.5 ? G.off * .42 * near : clamp(G.off, -1, 1) * .25; ca += wrapA(G.a + (c[3] ? 0 : pull - G.steer * .16) - ca) * k(c[3] ? 2.6 : 3.2); cd += (c[0] + sp * (c[3] ? .7 : 1.3) + (G.boosting ? .8 : 0) - cd) * k(2.4); ch += (c[1] + (G.inCorn > .2 ? (c[3] ? 1.7 : 1.1) : 0) - ch) * k(1.7); if (!orb.on) { orb.x *= Math.exp(-2.2 * dt); orb.y *= Math.exp(-2.2 * dt) }
    if (view == 5) { // eyes at the driver's head, bolted to the cab; the head turns a little toward the drone and up through the glass
      body.updateWorldMatrix(true, false); const el = Math.atan2(D.y - gy - 1.5, Math.max(14, G.dist)); hy += (clamp(G.off, -1.25, 1.25) * .34 + G.steer * .10 - hy) * k(3.2); hp += (clamp(el * .42, 0, .2) * +(Math.abs(G.off) < 1) - hp) * k(2.4); const a = hy + orb.x, e = hp - .035 - orb.y; p = body.localToWorld(V(.41 - G.yr * .012, 1.425 - jy * .25, .77)); l = body.localToWorld(V(.41 + Math.sin(a) * Math.cos(e) * 10, 1.425 + Math.sin(e) * 10, .77 + Math.cos(a) * Math.cos(e) * 10)); fov = (innerHeight > innerWidth ? 84 : c[2]) + sp * 5; cam.up.set(0, 1, 0).transformDirection(body.matrixWorld).lerp(UP, .35).normalize() }
    else if (view == 3) { body.updateWorldMatrix(true, false); p = body.localToWorld(V(0, 1.56, 1.75)); l = p.clone().add(V(Math.sin(G.a + orb.x) * 20, 1.2 + clamp((D.y - p.y) / Math.max(15, G.dist), 0, .22) * 20, Math.cos(G.a + orb.x) * 20)); fov = c[2] + sp * 10 }
    else if (c[3]) { const a = ca + c[3] + orb.x; p = V(G.x - Math.sin(a) * cd, 0, G.z - Math.cos(a) * cd); p.y = Math.max(gy, height(p.x, p.z)) + ch + orb.y * 5; l = V(G.x + Math.sin(G.a) * c[4], gy + 1.25, G.z + Math.cos(G.a) * c[4]); fov = c[2] + sp * 7 }
    else {
    const a = ca + orb.x, el = Math.atan2(D.y - gy - ch, Math.max(12, G.dist + cd)), want = clamp(el - .27, .015, .22) * +(Math.abs(G.off) < .9); tilt += (want - tilt) * k(2.2); p = V(G.x - Math.sin(a) * cd, 0, G.z - Math.cos(a) * cd); p.y = Math.max(gy, height(p.x, p.z)) + ch + orb.y * 6; const sd = .55; p.x += Math.cos(a) * sd; p.z -= Math.sin(a) * sd; l = V(p.x + Math.sin(a) * 20, p.y - 1.1 + tilt * 20 - orb.y * 7, p.z + Math.cos(a) * 20); fov = c[2] + sp * 12 + (G.boosting ? 5 : 0) } }
  const cb = cabin(); if (!cb) cam.up.copy(UP); if (camSnap || cb) { cp.copy(p); look.copy(l) } else { const r = G.mode == 'done' ? 1.7 : G.pad ? 3.2 : 60; cp.lerp(p, ease(r, dt)); look.lerp(l, ease(r, dt)) } if (camSnap) post.cut(); camSnap = false; cam.fov += (fov - cam.fov) * (G.pad ? 1 : k(3.5)); cam.near = cb ? .07 : G.pad ? .1 : .3; cam.updateProjectionMatrix(); G.shake = Math.max(0, G.shake - dt * 2.2); const s = G.shake ** 2 * (cb ? .03 : .35); cam.position.copy(cp); cam.position.x += Math.sin(G.t * 41) * s; cam.position.y += Math.sin(G.t * 53) * s + (jy += ((live() ? G.jolt : 0) * .028 - jy) * ease(14, dt)) * (cb ? 0 : 1); cam.lookAt(look); lean += ((live() ? -G.steer * clamp(G.sp / 30, 0, 1) * .035 : 0) - lean) * ease(3, dt); cam.rotateZ(cb ? 0 : lean); cam.updateMatrixWorld();
}
// the only thing on screen while driving: an arrow to the drone that fills as the hack goes through
let camV; const tv2 = V(0, 0, 0), tv = V(0, 0, 0); function hud() {
  $('ptr').hidden = !!G.pad;
  if (live()) {
    const label = G.mode === 'pad' ? (pad.phase === 'roll' ? 'Park the drone' : 'Land the drone') : G.mode === 'land' ? 'Stop by the lake' : G.out > .2 ? 'Out of range · '+Math.ceil(GRACE-G.out)+'s' : 'Track the drone';
    if ($('task').textContent !== label) $('task').textContent = label;
    $('mission').classList.toggle('alert',G.out > .2);
    const pct = clamp(Math.ceil(100*G.bat/G.job.bat),0,100);
    if ($('battery').textContent !== pct+'%') {
      $('battery').textContent = pct+'%';
      $('charge').style.width = pct+'%';
      $('power').classList.toggle('low',pct<=20);
    }
  }
 { const on = manual && !touch && (G.mode == 'track' || G.mode == 'land'); $('gear').hidden = !on; if (on) { const t = G.gear < 0 ? 'R' : String(G.gear); if (G.gt !== t) $('gn').textContent = G.gt = t; $('rp').style.transform = `scaleX(${clamp(G.rpm, 0, 1).toFixed(3)})`; $('gear').style.opacity = G.rpm > .97 ? (Math.sin(G.t * 34) > 0 ? 1 : .35) : 1 } } if (!live() || G.mode == 'pad') return; tv.set(D.x, D.y, D.z).project(cam); const beh = tv.z > 1; let x = tv.x, y = tv.y; if (beh) { x = -x; y = -Math.abs(y) - .3 } const W = innerWidth, H = innerHeight, out = beh || Math.abs(x) > .93 || Math.abs(y) > .88; let a; if (out) { const m = Math.max(Math.abs(x) / .9, Math.abs(y) / .84); a = Math.atan2(-y * H, x * W); x /= m; y /= m } 
  $('ptr').style.transform = `translate(${((x * .5 + .5) * W).toFixed(1)}px,${((-y * .5 + .5) * H).toFixed(1)}px)`; $('tip').style.display = out ? '' : 'none'; if (out) $('tip').setAttribute('transform', `rotate(${(a * 57.3).toFixed(1)})`);
  const f = G.mode == 'land' ? 1 : G.link, n = Math.round(f * 100); if (G.pf2 !== n) { G.pf2 = n; $('arc').setAttribute('stroke-dasharray', `${(f * 188.5).toFixed(1)} 200`); $('pct').textContent = n + '%' } if (G.hint !== G.mode) { G.hint = G.mode; $('pct').textContent = G.mode == 'land' ? 'Stop by the lake' : n + '%' } $('ptr').style.opacity = G.out > 0 ? (Math.sin(G.t * (8 + G.out * 4)) > 0 ? 1 : .15) : G.good ? 1 : .6 }
function step(dt) {
  G.t += dt; truckStep(dt); droneStep(dt); if (G.mode == 'done') G.end += dt; rules(dt); parts(dt); flying(dt); camera(dt); { const L = post.lens, v = Math.abs(G.sp) / 30, on = live(), dusty = !wet && !G.inCorn ? .020 * v : wet ? .012 * v : .012 * v; if (on && G.mode != 'pad') G.dirt = Math.min(.95, G.dirt + dusty * dt * (1 + Math.min(2, G.slip * .3))); G.dirt = Math.max(0, G.dirt - dt * (wet ? .035 * G.dirt + .004 : .004)); if (on && G.inCorn > .4) G.leaf = Math.min(.8, G.leaf + dt * .045 * v); G.leaf = Math.max(0, G.leaf - dt * (wet ? .05 : .022));
    const k = G.mode == 'pad' ? .3 : on || G.mode == 'done' ? 1 : .25; L.uDirt.value += (G.dirt * k - L.uDirt.value) * ease(5, dt); L.uLeaf.value += (G.leaf * k - L.uLeaf.value) * ease(5, dt); L.uWet.value += ((wet ? .55 + .45 * Math.min(1, v) : 0) * (G.mode == 'pad' ? .5 : 1) - L.uWet.value) * ease(1.5, dt); L.uFlow.value += dt * (.5 + v * 1.1); L.uWind.value += (Math.min(1, v) - L.uWind.value) * ease(2, dt) } blades.forEach(b => b.rotateZ(b.userData.s * dt)); drone.userData.blink.visible = Math.sin(G.t * (live() ? mix(18, 5, clamp(G.bat / 90, 0, 1)) : 5)) > .3;
  U.uClear.value = G.pad ? 2.2 : 0; U.uTime.value = G.t; U.uCam.value.copy(cam.position); const f = cam.getWorldDirection(tv); const l = Math.hypot(f.x, f.z) || 1; U.uCtr.value.set(cam.position.x + f.x / l * 9.5, cam.position.z + f.z / l * 9.5); U.uTruck.value.set(G.x, G.z, G.a, G.py); { const c = world.rain.material.uniforms.uCv.value; if (camV) c.lerp(tv2.copy(cam.position).sub(camV).divideScalar(dt).clampLength(0, 45), .3); (camV ??= new T.Vector3).copy(cam.position) } U.uSpd.value += (Math.abs(G.sp) - U.uSpd.value) * ease(2.5, dt); if (sun) { const m = 48 / sun.shadow.mapSize.x, sx = Math.round(G.x / m) * m, sz = Math.round(G.z / m) * m; sun.target.position.set(sx, G.py, sz); sun.position.copy(SUN).multiplyScalar(60).add(sun.target.position) } world.select(cam, f, G.x, G.z, touch || mode == 'Fast' ? .2 : clamp((q() - .5) * 2, .2, 1)); audio.update(G, dt); hud();
}
let odd = 0; function draw() { if (pad.rig.visible && G.pad == 1) { if (++odd % 2 || !pad.fed) { pad.fed = 1; pad.renderFeed(R, scene, drone, D, world.rain) } pad.drawHud(G, touch) } if (!U.uSM.value && sun.shadow.map) U.uSM.value = sun.shadow.map.texture; U.uDrone.value.copy(drone.position); { const L = post.lens; if (L.uCab.value = +cabin()) { body.updateWorldMatrix(true, false); L.uB.value.copy(body.matrixWorld).invert() } } G.tris = post.draw(scene, cam, { fx: mode != 'Fast' && q() > .46, mb: live() && !G.pad ? cabin() ? .7 : 1 : 0, wet }); if (!U.uSM.value && sun.shadow.map) U.uSM.value = sun.shadow.map.texture }
// ---- loop: runs at 60 on 120 Hz screens too, so laptops stay cool
let last = 0, sum = 0, frames = 0, good = 0, fps = 0; const gfx = () => { $('gfx').textContent = `${fps ? fps + ' fps, ' : ''}${mode}` };
$('gfx').onclick = () => { mode = MODES[(MODES.indexOf(mode) + 1) % 3]; quality = .85; ceil = 1; try { localStorage.setItem('kite-gfx', mode) } catch { } resize(); gfx(); $('gfx').blur() };
function loop(n) { requestAnimationFrame(loop); const idle = G.mode === 'menu' || (G.mode === 'done' && G.end > 3);
  const d = n - last;
  if (document.hidden || d < (idle ? 32 : 14.5)) return; last = n; if (pendingSize) { applySize(); if (G.paused) draw() } if (G.paused) return; step(Math.min(.04, d / 1000)); draw(); if (idle || d > 250) { sum = frames = 0; return } sum += d; if (++frames < 45) return; const a = sum / frames; sum = frames = 0; fps = Math.round(1000 / a); gfx(); if (mode != 'Auto') return;
  if (a > 18.2 && quality > .42) { ceil = quality - .04; quality = Math.max(.42, quality * clamp(Math.sqrt(16.4 / a), .72, .95)); good = 0; resize() } else if (a < 17.2 && ++good > 5 && quality < ceil - .03) { quality = Math.min(ceil, quality + .06); good = 0; resize() } }
load().then(() => { build(); menu(); step(.016); draw(); draw(); $('tools').hidden = false; gfx(); $('load').style.opacity = 0; setTimeout(() => $('load').remove(), 650); if (location.hash != '#still') requestAnimationFrame(loop); globalThis.kite = { shift, man(v) { manual = v; gearUI() }, lens: post.lens, pad, cam, scene, road: z => roadX(roads[5], z), G, D, keys, step, draw, start, JOBS, snap() { camSnap = true }, info: () => R.info.render } }).catch(e => { console.error(e); $('lt').textContent = 'The valley did not load. Check the connection and reload the page.' });
