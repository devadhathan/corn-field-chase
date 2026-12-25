// The finale: a laptop  by the water, a live feed from the drone, and you land it by hand.
import * as T from 'three';
import { height, shore, edge, lakes, RW, U } from './world.js';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (r, dt) => 1 - Math.exp(-r * dt), wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
export const SLOPE = .125, SPEED = 17.5;
export function makePad(model, std) {
  const rig = new T.Group(), lap = new T.Group(), mats = { shell: std(0x26282a, .55, .35), plates: std(0x17181a, .6, .2), keys: std(0x0b0c0d, .55, .05), legend: new T.MeshBasicMaterial({ color: 0xb8bcc0 }), bezel: std(0x070808, .35, .1) };
  for (const n in mats) lap.add(new T.Mesh(model.getObjectByName(n).geometry, mats[n]));
  lap.position.y = .702; lap.scale.setScalar(1.42); rig.add(lap);
  // screen: the feed underneath, the flight display drawn on top
  const feed = new T.WebGLRenderTarget(768, 432, { type: T.HalfFloatType, samples: 2 }), cv = document.createElement('canvas'); cv.width = 1024; cv.height = 576; const x = cv.getContext('2d'), tex = new T.CanvasTexture(cv);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-.155, .0285, -.0935, .156, .0285, -.0935, .156, .2035, -.1370, -.155, .2035, -.1370], 3)); g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const sm = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { f: { value: feed.texture }, h: { value: tex }, n: { value: 0 }, t: U.uTime }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform sampler2D f,h;uniform float n,t;varying vec2 u;float r(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23))+t*7.)*43758.5);}void main(){vec2 q=u;q.x+=(r(vec2(floor(u.y*90.),1.))-.5)*n*.12;vec3 c=texture2D(f,q).rgb;float l=dot(c,vec3(.3,.6,.1));c=mix(vec3(l),c,.55)*.92;c=mix(c,vec3(r(floor(u*vec2(320.,180.)))*.7),n*.85);c*=.93+.07*sin(u.y*900.);vec4 o=texture2D(h,u);c=mix(c*(1.-.35*o.a*0.),vec3(1.25),o.a);gl_FragColor=vec4(c,1.);}' });
  lap.add(new T.Mesh(g, sm)); rig.visible = false;
  const fcam = new T.PerspectiveCamera(58, 16 / 9, .4, 5000), v = new T.Vector3, sv = new T.Vector3;
  const P = { rig, phase: '', la: 0, vl: 0, rem: 0, vy: 0, alt: 0, v: SPEED, view: 0, wind: 0, noise: 0, tries: 0 };
  P.resetInput = () => {
    P.drag = null;
    P.turn = P.pitch = P.inertia = 0;
    P.brake = false;
  };
  P.begin = e => {
    P.drag = { id:e.pointerId,x:e.clientX,y:e.clientY };
    if (P.phase === 'roll') P.brake = true;
  };
  P.move = e => {
    if (P.drag?.id !== e.pointerId) return;
    P.turn = clamp((P.drag.x-e.clientX)/85,-1,1);
    P.pitch = clamp((P.drag.y-e.clientY)/75,-1,1);
  };
  P.release = e => {
    if (P.drag?.id !== e.pointerId) return;
    P.drag = null; P.turn = P.pitch = 0;
  };
  P.scroll = (x,y,mode) => {
    const scale = mode === 1 ? .15 : mode === 2 ? 1 : .012;
    P.turn = clamp(P.turn-x*scale,-1,1);
    P.pitch = clamp(P.pitch-y*scale,-1,1);
    if (P.phase === 'roll' && y>0) P.brake = true;
  };
  // choose the landing line so the drone comes in ahead of the player, along the near shore
  P.open = (G, D, L, job, wet) => {
    const a0 = Math.atan2(G.z - L[1], G.x - L[0]), dA = wrapA(Math.atan2(D.z - L[1], D.x - L[0]) - a0), s = dA > 0 ? 1 : -1, a = a0 + s * .9, tx = Math.sin(a) * s, tz = -Math.cos(a) * s; // travel back toward the player's side
    P.o = [L[0] + Math.cos(a) * (RW + 19) - tx * 22, L[1] + Math.sin(a) * (RW + 19) - tz * 22]; P.tx = tx; P.tz = tz; P.h = Math.atan2(tx, tz); P.l = L; P.k = 2 + job * 1; P.wet = wet;
    const b0 = Math.atan2(P.o[0] - G.x, P.o[1] - G.z), b1 = Math.atan2(P.o[0] - tx * 150 - G.x, P.o[1] - tz * 150 - G.z); P.view = b0 + wrapA(b1 - b0) * .45; const sx = Math.sin(P.view), cx = Math.cos(P.view);
    let best = 1e9; for (const q of [1, -1]) { const X = G.x + cx * q * 3.6 - sx * .8, Z = G.z - sx * q * 3.6 - cx * .8, k = shore(X, Z), c = Math.abs(k - 14) + (k < 4 || edge(X, Z) > -1 ? 500 : 0); if (c < best) { best = c; P.x = X; P.z = Z } }
    rig.position.set(P.x, height(P.x, P.z), P.z); rig.rotation.y = P.view + Math.PI; rig.visible = true; P.tries = 0; P.again(D)
  };
  P.again = D => { P.resetInput(); P.fed = 0; P.phase = 'fly'; P.t = 0; P.rem = 195; P.la = (Math.random() < .5 ? -1 : 1) * (9 + Math.random() * 7); P.vl = P.vy = 0; P.alt = 195 * SLOPE + 2; P.v = SPEED; P.noise = 1; P.seed = Math.random() * 50; place(D) };
  const place = D => { D.x = P.o[0] - P.tx * P.rem + P.tz * P.la; D.z = P.o[1] - P.tz * P.rem - P.tx * P.la; D.alt = P.alt; D.y = height(D.x, D.z) + P.alt; D.a = P.h + Math.atan2(P.vl,Math.max(4,P.v)); D.v = P.v };
  // one step of flying. keys: l r u d. Returns '' or the outcome
  P.step = (dt, keys, D, t) => {
    P.t += dt; P.noise = Math.max(0, P.noise - dt * 1.6); const lat = clamp((keys.l ? 1 : 0) - (keys.r ? 1 : 0) + P.turn,-1,1);
    const pitch = keys.u ? 1 : keys.d ? -1 : P.pitch;
    if (!P.drag) { P.turn *= Math.exp(-dt*3.6); P.pitch *= Math.exp(-dt*3.6) }
    if (P.phase == 'fly' || P.phase == 'around') {
      const T0 = t + P.seed; P.wind = (Math.sin(T0 * .83) * .6 + Math.sin(T0 * .37 + 1) * .8 + Math.sin(T0 * 2.1) * .25) * P.k * (P.wet ? 1.45 : 1) * clamp(P.alt / 5, .35, 1);
      const glide = clamp(-SLOPE*P.v + (P.rem*SLOPE+.68-P.alt)*.55,-3.3,-1.4);
      const climb = P.phase === 'around' ? 6 : glide + pitch*(pitch>0 ? 4.3 : 2.7); P.vy += (climb - P.vy) * ease(1.9, dt); P.vl += (lat * 6.8 - P.vl) * ease(2, dt); P.la += (P.vl + P.wind) * dt; P.rem -= P.v * dt; P.alt += P.vy * dt; place(D);
      const e = edge(D.x, D.z), s = shore(D.x, D.z);
      if (P.phase == 'fly' && P.rem < -46 && P.alt > 1.4) { P.phase = 'around'; P.t = 0; P.tries++; return 'around' }
      if (P.phase == 'around' && P.t > 3.6) { P.again(D); return '' }
      if (e > .5 && P.alt < 2.4) return 'It came down in the corn'; if (s < 0 && P.alt < .9) return 'It went into the lake';
      if (P.alt <= .68) { P.alt = .68; if (Math.abs(P.la) > 9.5) { place(D); return 'Too far off the line. It flipped' } if (P.vy < -2.75) { place(D); return 'Too hard. It broke up on landing' } P.phase = 'roll'; P.vy = 0; place(D); return 'down' }
    } else if (P.phase == 'roll') { if (keys.h || keys.d) P.brake = true; P.v = Math.max(0, P.v - (P.brake ? 7.5 : 3.8) * dt); P.rem -= P.v * dt; P.vl += (lat * Math.min(2, P.v * .3) - P.vl) * ease(3, dt); P.la += P.vl * dt; P.alt = .68; place(D); if (shore(D.x, D.z) < .5) return 'It rolled into the lake'; if (P.v <= .05) { P.phase = 'parked'; return 'parked' } }
    return '';
  };
  // draw what the drone sees, with the world's shaders pointed at its camera for a moment
  P.renderFeed = (R, scene, drone, D, rain) => {
    fcam.position.copy(drone.position).add(v.set(Math.sin(D.a) * 2.3, -.25, Math.cos(D.a) * 2.3)); fcam.rotation.set(-.15 + clamp(P.vy * .012, -.08, .05), D.a + Math.PI, clamp(P.vl * .035, -.25, .25), 'YXZ'); fcam.updateMatrixWorld(); fcam.matrixWorldInverse.copy(fcam.matrixWorld).invert();
    const c0 = U.uCam.value.clone(), t0 = U.uCtr.value.clone(), n0 = U.uNear.value, r0 = rain.visible, a0 = R.shadowMap.autoUpdate; U.uCam.value.copy(fcam.position); U.uCtr.value.set(fcam.position.x + Math.sin(D.a) * 40, fcam.position.z + Math.cos(D.a) * 40); U.uNear.value = 0; const prev = R.getRenderTarget(), shown = rig.visible; rig.visible = drone.visible = rain.visible = false; R.shadowMap.autoUpdate = false;
    R.setRenderTarget(feed); R.render(scene, fcam); R.setRenderTarget(prev); rig.visible = shown; U.uCam.value.copy(c0); U.uCtr.value.copy(t0); U.uNear.value = n0; drone.visible = true; rain.visible = r0; R.shadowMap.autoUpdate = a0;
  };
  const at = (rem, la, alt) => { const X = P.o[0] - P.tx * rem + P.tz * la, Z = P.o[1] - P.tz * rem - P.tx * la; sv.set(X, height(X, Z) + alt, Z).project(fcam); return sv.z < 1 ? [(sv.x * .5 + .5) * 1024, (.5 - sv.y * .5) * 576] : null };
  P.drawHud = (G, touch) => {
    x.clearRect(0, 0, 1024, 576); x.strokeStyle = x.fillStyle = '#fff'; x.lineJoin = 'round'; x.textBaseline = 'middle'; const line = (...p) => { if (p.some(q => !q)) return; x.beginPath(); p.forEach((q, i) => i ? x.lineTo(...q) : x.moveTo(...q)); x.stroke() }, F = (s, w = 600) => { x.font = `${w} ${s}px Barlow, sans-serif` };
    if (P.phase == 'fly') { // gates along the glide path, then the landing strip itself
      for (let i = 0; i < 6; i++) { const r = Math.floor((P.rem - 14) / 30) * 30 - i * 30; if (r < 8) break; const h = r * SLOPE + .7, s = 5; x.globalAlpha = 1 - i * .15; x.lineWidth = i ? 3 : 5; line(at(r, s, h - 2.4), at(r, -s, h - 2.4), at(r, -s, h + 2.4), at(r, s, h + 2.4), at(r, s, h - 2.4)) }
      x.globalAlpha = .95; x.lineWidth = 4; line(at(4, 5.5, 0), at(-40, 5.5, 0)); line(at(4, -5.5, 0), at(-40, -5.5, 0)); line(at(4, 5.5, 0), at(4, -5.5, 0)); x.globalAlpha = 1;
      const m = at(P.rem - 45, P.la + (P.vl + P.wind) * 2.4, P.alt + P.vy * 2.57); if (m) { x.lineWidth = 4.5; x.beginPath(); x.arc(m[0], m[1], 13, 0, 7); x.moveTo(m[0] - 32, m[1]); x.lineTo(m[0] - 13, m[1]); x.moveTo(m[0] + 13, m[1]); x.lineTo(m[0] + 32, m[1]); x.moveTo(m[0], m[1] - 13); x.lineTo(m[0], m[1] - 25); x.stroke() }
    }
    x.textAlign = 'left'; F(30, 500); x.fillText('Height', 36, 40); x.textAlign = 'right'; x.fillText(P.phase == 'fly' && P.rem > 0 ? 'To shore' : 'Speed', 988, 40); F(64, 700); x.textAlign = 'left'; x.fillText(`${Math.max(0, P.alt - .68).toFixed(P.alt < 10 ? 1 : 0)} m`, 36, 96); x.textAlign = 'right'; x.fillText(P.phase == 'fly' && P.rem > 0 ? `${Math.round(P.rem)} m` : `${Math.round(P.v * 3.6)} km/h`, 988, 96);
    x.textAlign = 'center'; const err = P.alt - Math.max(.7, P.rem * SLOPE + .7), w = P.wind; F(30, 500); x.fillText('Wind', 512, 40); x.lineWidth = 5; const n = clamp(-w * 26, -110, 110); x.beginPath(); x.moveTo(512 - n / 2, 84); x.lineTo(512 + n / 2, 84); const d = Math.sign(n) * 10; x.lineTo(512 + n / 2 - d, 74); x.moveTo(512 + n / 2, 84); x.lineTo(512 + n / 2 - d, 94); x.stroke();
    let msg = ''; if (P.phase == 'fly') { if (P.alt < 4.5 && P.vy < -1.9) msg = 'Pull up'; else if (P.la > 6) msg = 'Go right'; else if (P.la < -6) msg = 'Go left'; else if (err > 4) msg = 'Too high'; else if (err < -3) msg = 'Too low' } else if (P.phase == 'around') msg = 'Missed it. Going around'; else if (P.phase == 'roll') msg = P.brake ? 'Braking' : 'Touchdown'; else if (P.phase == 'parked') msg = 'Parked';
    F(66, 700); if (msg) x.fillText(msg, 512, 466); F(30, 600); x.fillText(P.phase === 'roll' ? 'Click or press Space to brake and park' : touch ? 'Hold left or right to steer, slide up or down for height' : 'Drag or scroll   ↔  turn    ↕  height       /       WASD', 512, 538); tex.needsUpdate = true; sm.uniforms.n.value = P.noise;
  };
  return P;
}
