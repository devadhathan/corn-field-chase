let C, out, eng, en2, eg, ef, wind, corn, grit, wetN, wetL, raining = false, tone, tg, nb, on = true, el = null, url = null, ducked = false;
const noiseBuf = () => { const b = C.createBuffer(1, C.sampleRate * 2, C.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b };
const gain = v => { const g = C.createGain(); g.gain.value = v; return g }, set = (p, v, t = .08) => p.setTargetAtTime(v, C.currentTime, t);
const band = (f, q) => { const b = C.createBiquadFilter(), s = C.createBufferSource(); s.buffer = nb; s.loop = true; s.start(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const g = gain(0); s.connect(b).connect(g).connect(out); return { b, g } };
const hz = m => 440 * 2 ** ((m - 69) / 12);
function pluck(f, v, when = 0, len = 1.6, to = out) { const t = C.currentTime + when, o = C.createOscillator(), g = gain(0); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0004, t + len); o.connect(g).connect(to); o.start(t); o.stop(t + len) }
// Route the soundtrack and dialogue through the game's compressor.
const subtitle = document.getElementById('subtitle');
const captions = {
  approach: 'Lay her down right there at the edge of the reservoir.',
  drone: 'It’s an Indian Air Force drone.',
  start: 'Get in, let’s go!', third: 'Third…', go: 'Go, go, go!',
  aim: 'Right at it!', stay: 'Stay on it!', warning: 'Faster, Tom! I’m losing it!',
  almost: 'Almost got it. Don’t stop, don’t stop!', lock: 'Okay, here we go.',
  pad: 'Wanna give it a whirl?', win: 'Nicely done.', lost: 'We lost it.',
  wheel: 'Take the wheel, Tom.'
};
const conversation = [
  [0,'What’s going on, Murph?'],
  [1.98,'Why did you and Mom name me after something that’s bad?'],
  [5.2,'Well, we didn’t.'],
  [6.94,'Murphy’s Law.'],
  [9.51,'Murphy’s Law doesn’t mean that something bad will happen.'],
  [13.94,'What it means is that whatever can happen'],
  [16.5,'will happen. And that sounded just fine with us.']
];
const epilogue = [
  [0,'How long do you think it’s been up there?'],
  [2,'Delhi Mission Control went down, same as ours,'],
  [4.7,'ten years ago.'],
  [6.65,'It wasn’t hurting anybody.'],[9.05,''],
  [9.99,'This thing needs to learn how to adapt, Murph.'],
  [12.8,'Like the rest of us.']
];
let endingAt, droneAt, storyStart, driving = 0, bookmark = 0;
let captionEnd = 0, loop, buffer;
const soundtrack = fetch('audio/chase.mp3').then(r=>r.arrayBuffer()).catch(()=>null);
function stopLoop() {
  if (loop) { loop.stop(); loop.disconnect(); loop = null }
}
function playLoop() {
  if (!buffer || !active || el || loop || ducked) return;
  loop = C.createBufferSource();
  loop.buffer = buffer;
  loop.loop = true;
  loop.connect(music);
  loop.start();
}
let music, source, voice, active = false, phase, cooldown, run = 0;
const said = new Set(), clips = {};
const lines = 'start third go aim stay warning almost lock pad win lost wheel drone murph approach ending'.split(' ');
const loads = lines.map(name => fetch('audio/'+name+'.mp3').then(r=>r.arrayBuffer()).catch(()=>null));
function setupMix() {
  music = gain(0);
  music.connect(out);
  if (el) { source = C.createMediaElementSource(el); source.connect(music) }
  soundtrack.then(bytes=>C.decodeAudioData(bytes)).then(b=>{
    buffer = b;
    playLoop();
  }).catch(e=>console.warn('Score unavailable',e));
  loads.forEach(async (load,i) => {
    try { clips[lines[i]] = await C.decodeAudioData(await load) }
    catch (err) { console.warn('Dialogue unavailable', lines[i], err) }
  });
}
function balance() {
  if (music) set(music.gain, voice ? .14 : phase === 'done' ? .27 : .60, voice ? .045 : .38);
}
function vol() {
  if (!C) return;
  set(out.gain, on && !ducked ? .8 : 0, .02);
  balance();
  if (!active || el) stopLoop();
  if (!el) return playLoop();
  const track = el;
  if (!active || ducked) track.pause();
  else track.play().catch(e=>{ if(e.name!=='AbortError') console.warn(e) });
}
function silence() {
  endingAt = null;
  droneAt = null;
  if (storyStart != null) {
    bookmark = Math.max(0,C.currentTime-storyStart-.2);
    if (bookmark < 17) said.delete('murph');
    storyStart = null;
  }
  subtitle.textContent = '';
  captionEnd = 0;
  if (voice) { voice.onended = null; voice.stop(); voice = null }
  balance();
}
function say(name, priority=false) {
  if (!active || !clips[name] || said.has(name)) return;
  if (!priority && (voice || C.currentTime < cooldown)) return;
  silence();
  said.add(name);
  voice = C.createBufferSource();
  voice.buffer = clips[name];
  voice.connect(out);
  voice.onended = () => { voice = null; storyStart = null; balance() };
  if (name === 'murph') {
    storyStart = C.currentTime - bookmark;
    captionEnd = storyStart + voice.buffer.duration;
    cooldown = captionEnd + 2;
    subtitle.textContent = conversation[0][1];
    voice.start(0,bookmark);
    return;
  }
  cooldown = C.currentTime + voice.buffer.duration + 2.2;
  balance();
  if (name === 'ending') endingAt = C.currentTime;
  if (name === 'drone') droneAt = C.currentTime;
  subtitle.textContent = name === 'ending' ? epilogue[0][1] : captions[name];
  captionEnd = C.currentTime + Math.max(1.55, voice.buffer.duration);
  voice.start();
}
function dialogue(g,dt) {
  if (endingAt != null) {
    if (C.currentTime >= captionEnd) endingAt = null;
    else {
      const line = epilogue.filter(([at])=>at<=C.currentTime-endingAt).pop()?.[1];
      if (line && subtitle.textContent !== line) subtitle.textContent = line;
      if (line === '' && subtitle.textContent) subtitle.textContent = '';
    }
  }
  if (droneAt != null && C.currentTime-droneAt >= 1.86) {
    subtitle.textContent = 'Solar cells can power an entire farm.';
    droneAt = null;
  }
  if (storyStart != null) {
    const elapsed = C.currentTime-storyStart;
    const line = conversation.filter(([at])=>at<=elapsed).pop()?.[1];
    if (line && subtitle.textContent !== line) subtitle.textContent = line;
  }
  if (captionEnd && C.currentTime >= captionEnd) {
    subtitle.textContent = '';
    captionEnd = 0;
  }
  if (!active) return;
  if (phase !== g.mode) {
    phase = g.mode;
    if (phase === 'menu') { active = false; silence(); vol(); return }
    if (phase === 'done') { silence(); say(g.won ? 'win' : 'lost', true); return }
    if (phase === 'land') say('lock',true);
    if (phase === 'pad') say('pad',true);
  }
  if (phase === 'done' && g.won && g.end > 3.8) say('ending');
  if (phase === 'pad' && g.bat > 0) say('approach');
  if (phase !== 'track') return;
  if (Math.abs(g.sp)>6) driving += dt;
  if (g.out > .65) { say('warning',true); return }
  if (g.t < 1.4) say(run%2 ? 'start' : 'wheel');
  else if (g.link >= .84 && g.good) say('almost');
  else if (g.link >= .46 && g.link <= .80 && !said.has('drone')) say('drone');
  else if (driving >= 9 && g.good && g.link < .68 && !said.has('murph')) say('murph');
  else if (g.link >= .72 && g.good && !said.has('stay')) say('stay');
  else if (!g.good && g.dist < 65 && g.lost > 1) say('aim');
  else if (g.gear === 3) say('third');
  else if (g.boosting || driving > 4) say('go');
}
const tick2 = v => { const s = C.createBufferSource(), b = C.createBiquadFilter(), g = gain(v), t = C.currentTime; s.buffer = nb; b.type = 'bandpass'; b.frequency.value = 2400; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0005, t + .05); s.connect(b).connect(g).connect(out); s.start(t); s.stop(t + .06) };
let nextSnap = 0;
function rustle(delay, freq, q, volume, attack, decay) {
  const src=C.createBufferSource(), filter=C.createBiquadFilter(), env=gain(0);
  const t=C.currentTime+delay;
  src.buffer=nb;
  filter.type='bandpass'; filter.frequency.value=freq; filter.Q.value=q;
  filter.frequency.exponentialRampToValueAtTime(freq*.48,t+decay);
  env.gain.setValueAtTime(0,t);
  env.gain.linearRampToValueAtTime(volume,t+attack);
  env.gain.exponentialRampToValueAtTime(.0001,t+decay);
  src.connect(filter).connect(env).connect(out);
  src.start(t,Math.random()*1.5); src.stop(t+decay);
}
export const audio = {
  stalk(force,wet) {
    if (!C || !on || ducked || C.currentTime<nextSnap) return;
    const r=Math.random, level=(.38+.62*force)*(voice?.62:1);
    nextSnap=C.currentTime+.06+r()*.035;
    rustle(0,290+r()*250,1.5,.44*level,.006,.13);
    rustle(.008,1250+r()*1450,1.2,(wet?.09:.19)*level,.002,.049);
    rustle(.018+r()*.04,2700+r()*1800,.84,(wet?.052:.082)*level,.024,.25);
    if(r()<.55) rustle(.04+r()*.055,670+r()*880,1.1,.13*level,.003,.085);
  },
  init() { try { if (C) { C.resume(); vol(); return } C = new (self.AudioContext || self.webkitAudioContext)(); nb = noiseBuf(); out = gain(on ? .8 : 0); setupMix(); const k = C.createDynamicsCompressor(); out.connect(k).connect(C.destination); eng = C.createOscillator(); en2 = C.createOscillator(); eng.type = 'sawtooth'; en2.type = 'square'; ef = C.createBiquadFilter(); ef.type = 'lowpass'; eg = gain(0); eng.connect(ef); en2.connect(ef); ef.connect(eg).connect(out); eng.start(); en2.start(); wind = band(420, .5); corn = band(2600, .7); grit = band(900, .6); wetN = band(5200, .35); wetL = band(520, .4); audio.rain(raining); tone = C.createOscillator(); tg = gain(0); tone.connect(tg).connect(out); tone.start();  vol() } catch { C = null } },
  track(f) {
    el?.pause();
    source?.disconnect();
    if (url) URL.revokeObjectURL(url);
    el = url = source = null;
    if (f) {
      url = URL.createObjectURL(f);
      el = new Audio(url);
      el.loop = true;
      if (C) { source = C.createMediaElementSource(el); source.connect(music) }
    }
    vol();
  },
  hasTrack: () => !!el,
  restart() {
    silence(); driving = bookmark = 0; said.clear(); cooldown = 0; phase = ''; active = true; run++;
    stopLoop(); if (el) el.currentTime = 0;
    vol();
  },
  toggle() { on = !on;  vol(); return on },
  duck(v) {
    ducked = v;
    if (C) { if (v) C.suspend(); else C.resume() }
    vol();
  },
  squelch() { if (!C || !on) return; const s = C.createBufferSource(), b = C.createBiquadFilter(), g = gain(.07), t = C.currentTime; s.buffer = nb; b.type = 'bandpass'; b.frequency.value = 1900; b.Q.value = 1.4; g.gain.setValueAtTime(.07, t); g.gain.exponentialRampToValueAtTime(.0005, t + .11); s.connect(b).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + .12) },
  shift() { if (C) { tick2(.05); const o = C.createOscillator(), g = gain(.10), t = C.currentTime; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(60, t + .06); g.gain.exponentialRampToValueAtTime(.0008, t + .09); o.connect(g).connect(out); o.start(); o.stop(t + .1) } },
  thud(v) { if (!C) return; const o = C.createOscillator(), g = gain(Math.min(.7, v)); o.frequency.setValueAtTime(120, C.currentTime); o.frequency.exponentialRampToValueAtTime(34, C.currentTime + .22); g.gain.exponentialRampToValueAtTime(.001, C.currentTime + .32); o.connect(g).connect(out); o.start(); o.stop(C.currentTime + .35) },
  rain(v) { raining = v; if (C) { set(wetN.g.gain, v ? .085 : 0, .6); set(wetL.g.gain, v ? .10 : 0, .6) } },
  chime(n) { if (C) for (let i = 0; i < 2 + n; i++) pluck(hz(64 + [0, 3, 7, 10, 12, 15][i % 6]), .15, i * .09, 1.2) },
  update(G, dt) { if (!C) return; const v = Math.abs(G.sp), play = G.mode == 'track' || G.mode == 'land' || G.mode == 'pad', gear = v < 9 ? 0 : v < 18 ? 1 : v < 27 ? 2 : 3, r = G.rpm > 0 ? 30 + G.rpm * 52 + (G.boosting ? 6 : 0) : 34 + (v - [0, 7, 15, 23][gear]) * 3.6 + gear * 5 + (G.boosting ? 9 : 0); set(eng.frequency, r); set(en2.frequency, r * .502); set(ef.frequency, 150 + v * 8 + (G.boosting ? 120 : 0)); set(eg.gain, G.mode == 'menu' ? 0 : play ? .042 : .018, .2); set(wind.g.gain, v * .0024); set(wind.b.frequency, 300 + v * 22); set(corn.g.gain, (G.inCorn || 0) * .029,.045); set(corn.b.frequency, 950 + Math.min(v,32)*52,.07); set(grit.g.gain, G.inCorn ? 0 : Math.min(.05, v * .0014 + (G.slip || 0) * .005)); set(tone.frequency, 330 + (G.mode == 'land' ? 1 : G.link) * 330 + (G.good ? 0 : Math.sin(G.t * 31) * 18)); set(tg.gain, play ? (G.good ? .012 : .005) * (Math.sin(G.t * 11) > 0 ? 1 : .15) : 0, .03);
    dialogue(G,dt);
  }
};
