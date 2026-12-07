/* h08 — ゴールデンハムスターの夜のぼうけん
 * No text is ever drawn. Tap / drag only. No failure states.
 * World units are centimetres. x → right, y → down (floor = 0, heights negative),
 * z → depth (LANE = the hamster's path). Oblique projection: deeper = right & up.
 */
'use strict';
(function () {

// ================================================================ canvas
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
let W = 1, H = 1, DPR = 1;
let quality = 1;            // lowered automatically on slow devices
function resize() {
  W = Math.max(1, window.innerWidth); H = Math.max(1, window.innerHeight);
  DPR = Math.max(1, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3.4e6 / (W * H))) * quality);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
}
resize();
window.addEventListener('resize', resize);

// ================================================================ utils
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const easeOut = t => 1 - Math.pow(1 - t, 3);
const rnd = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
function spring(t, f = 3, damp = 4) { return Math.exp(-damp * t) * Math.sin(t * Math.PI * 2 * f); }

// ================================================================ projection
const OX = 0.5, OY = 0.35, LANE = 15;
const WALL_Z = 55;
const WDX = (WALL_Z - LANE) * OX;      // 20  : wall plane x shift
const WDY = -(WALL_Z - LANE) * OY;     // -14 : wall base on screen
const ROOM_L = -62, ROOM_R = 772;
function P(x, y, z) { return [x + (z - LANE) * OX, y - (z - LANE) * OY]; }

// ================================================================ assets
const IMG = {};
const SRC = {
  body: 'ham_body.png', head: 'ham_head.png', cheek: 'ham_cheek.png', ear: 'ham_ear.png',
  earFar: 'ham_ear_far.png', footF: 'ham_foot_front.png', footH: 'ham_foot_hind.png',
  nose: 'ham_nose.png', floor: 'floor.jpg', bedding: 'bedding.png', seed0: 'seed0.png',
  seed1: 'seed1.png', seed2: 'seed2.png', moon: 'moon.png', fabric: 'fabric.jpg',
  rug: 'rug.jpg', wall: 'wall.jpg',
  sleek: 'ham_body_sleek.png', rimBF: 'ham_rim_body_f.png', rimBB: 'ham_rim_body_b.png',
  rimHF: 'ham_rim_head_f.png', rimHB: 'ham_rim_head_b.png'
};
function loadAll(cb) {
  const keys = Object.keys(SRC); let n = keys.length;
  keys.forEach(k => {
    const im = new Image();
    im.onload = im.onerror = () => { if (--n === 0) cb(); };
    im.src = 'assets/' + SRC[k];
    IMG[k] = im;
  });
}
function tinted(img, col) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'source-atop'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height);
  return c;
}

// ================================================================ hamster sprite constants
const SPX = 37.5;                       // sprite px per cm
const NOSE_SX = 668, RUMP_SX = 100, ANCH = 390, GROUND = 440;
const NOSE_OFF = (NOSE_SX - ANCH) / SPX; // 7.41 cm
const RUMP_OFF = (ANCH - RUMP_SX) / SPX; // 7.73 cm
const EYE = [560, 276, 22], NOSE = [664, 334], NECK = [455, 340];
const EAR = [410, 107], EAR_FAR = [446, 112], HIND = [196, 402], FRONT = [508, 404];
const CHEEK_POS = [392, 230], CHEEK_C = [522, 348];

// body slice deformation
const NS = 46, X0 = 60, X1 = 520, DXS = (X1 - X0) / NS;
const sdx = new Float32Array(NS + 1), sa = new Float32Array(NS), sb = new Float32Array(NS);
function wStretch(x) { return ss(115, 205, x) * (1 - ss(395, 470, x)); }
function torsoW(x) { return ss(140, 240, x) * (1 - ss(380, 450, x)); }
let WINT = 0; for (let i = 0; i < NS; i++) WINT += wStretch(X0 + (i + 0.5) * DXS) * DXS;
function noseOffFor(s) { return (NOSE_SX + (s - 1) * WINT - ANCH) / SPX; }

// ================================================================ world objects
const CAGE = { x0: 0, x1: 62, z0: -2, z1: 32, rim: -3.5, bed: -3, top: -36 };
const FRONT_BARS = []; for (let x = 0.8; x < 62; x += 1.6) FRONT_BARS.push(x);
const SIDE_BARS = []; for (let z = -1.8; z <= 32; z += 1.6) SIDE_BARS.push(z);
const WHEEL = { x: 35, y: -12.6, r: 8.6, zf: 24, zb: 30, ang: 0, spd: 0 };
const TUBE = { x0: 112, x1: 138, r: 2.4, rot: 0, rv: 0, off: 0, ov: 0 };
const SOFA = { x0: 360, x1: 520, z0: 5, z1: 55, leg: 15 };
const BOARD = { x0: 560, x1: 660, z0: 8, z1: 50, gap: 3.6, top: -40 };
const RUG = { x0: 175, x1: 330, z0: -35, z1: 45 };
const BAG = { x: 238, z: 37, tip: 0, tipping: 0, spills: 0, wob: 0, wv: 0 };
const BALL = { x: 300, z: 24, r: 3.6, vx: 0, rot: 0, bounce: 0 };
const CURT = { imp: 0, v: 0, t: 0 };
const MOON = { x: 300, y: -41, r: 6.2 };
const NIGHT = { x: 95, y: -36 };
const CLOCK = { x: 62, y: -148, r: 13 };

const seeds = [];
function addSeed(x, z, opts = {}) {
  seeds.push({ x, z, rot: rnd(-0.6, 0.6) + (Math.random() < 0.5 ? Math.PI : 0), v: (Math.random() * 3) | 0,
    taken: false, fly: opts.fly || 0, fx: opts.fx || x, fy: opts.fy || -10, glow: opts.glow || 0 });
}
[[82, 15.6, { glow: 1 }], [99, 16.5], [152, 14.5], [171, 16], [221, 15], [229, 17.5], [250, 14.2], [258, 16.8],
 [418, 15.5], [431, 17], [447, 14.6], [688, 15.5], [699, 17], [714, 14.8]].forEach(a => addSeed(a[0], a[1], a[2]));

const pile = [];         // hoarded seeds in the nest
function pilePos(k) {
  const r = Math.sin(k * 12.9898) * 43758.5453; const f = r - Math.floor(r);
  const r2 = Math.sin(k * 78.233) * 12345.678; const f2 = r2 - Math.floor(r2);
  const spread = 2.2 + Math.min(3, k * 0.04);
  const dx = (f - 0.5) * 2 * spread;
  const hgt = Math.min(4.2, 0.6 + k * 0.05) * Math.exp(-((dx / (spread * 0.8)) ** 2)) * (0.5 + 0.5 * f2);
  return { x: 12 + dx, z: 18.5 + (f2 - 0.5) * 2.2, y: CAGE.bed - 0.35 - hgt, rot: f * TAU, v: k % 3 };
}
function addPile(fromX, fromY) {
  const p = pilePos(pile.length); p.t = 0; p.fx = fromX; p.fy = fromY; pile.push(p);
}
for (let i = 0; i < 4; i++) { const p = pilePos(i); p.t = 1; pile.push(p); }

// particles: sparkles, puffs, dust
const parts = [];
function sparkle(x, y, n = 8, col = '255,240,200') {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, TAU), sp = rnd(6, 18);
    parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 6, life: rnd(0.5, 0.9), t: 0, s: rnd(0.25, 0.6), col, k: 'star' });
  }
}
const motes = [];
for (let i = 0; i < 46; i++) motes.push({ x: rnd(110, 360), y: rnd(-70, 8), p: rnd(0, TAU), s: rnd(0.08, 0.2), v: rnd(0.2, 0.7) });

// ================================================================ audio (all synthesized)
const AU = { c: null };
function audioInit() {
  if (AU.c) { if (AU.c.state === 'suspended') AU.c.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  const c = AU.c = new AC();
  AU.master = c.createGain(); AU.master.gain.value = 0.9; AU.master.connect(c.destination);
  const len = Math.floor(c.sampleRate * 2.4), ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  AU.verb = c.createConvolver(); AU.verb.buffer = ir;
  const vg = c.createGain(); vg.gain.value = 0.3; AU.verb.connect(vg); vg.connect(AU.master);
  AU.sfx = c.createGain(); AU.sfx.gain.value = 0.85; AU.sfx.connect(AU.master);
  const sv = c.createGain(); sv.gain.value = 0.25; AU.sfx.connect(sv); sv.connect(AU.verb);
  AU.mus = c.createGain(); AU.mus.gain.value = 0.15; AU.mus.connect(AU.master); AU.mus.connect(AU.verb);
  const nb = c.createBuffer(1, c.sampleRate, c.sampleRate); const nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  AU.noise = nb;
  AU.nextNote = c.currentTime + 0.3; AU.step = 0;
  setInterval(musicTick, 120);
}
function tone(f, t0, dur, { type = 'sine', g = 0.1, to = null, att = 0.005, dest = null, vib = 0 } = {}) {
  const c = AU.c; if (!c) return;
  const o = c.createOscillator(), gn = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  if (vib) {
    const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 7; lg.gain.value = vib;
    l.connect(lg); lg.connect(o.frequency); l.start(t0); l.stop(t0 + dur + 0.05);
  }
  gn.gain.setValueAtTime(0.0001, t0);
  gn.gain.exponentialRampToValueAtTime(g, t0 + att);
  gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(gn); gn.connect(dest || AU.sfx); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(t0, dur, { type = 'bandpass', f = 2000, q = 1, g = 0.1, att = 0.002 } = {}) {
  const c = AU.c; if (!c) return;
  const s = c.createBufferSource(); s.buffer = AU.noise; s.playbackRate.value = rnd(0.8, 1.2);
  const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t0);
  gn.gain.exponentialRampToValueAtTime(g, t0 + att); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(fl); fl.connect(gn); gn.connect(AU.sfx); s.start(t0, rnd(0, 0.5)); s.stop(t0 + dur + 0.02);
}
const now = () => AU.c ? AU.c.currentTime : 0;
const SFX = {
  tap() { const t = now(); tone(1250, t, 0.08, { g: 0.035, to: 1650 }); },
  shake() { const t = now(); for (let i = 0; i < 8; i++) noise(t + i * 0.1 + rnd(0, 0.02), 0.075, { f: rnd(2200, 3000), q: 0.6, g: 0.022 * (1 - i / 10) }); },
  sniff() { const t = now(); for (let i = 0; i < 3; i++) noise(t + i * 0.09, 0.05, { f: 4500, q: 1.5, g: 0.02 }); },
  stretch(d) { const t = now(); tone(240, t, d, { type: 'triangle', g: 0.05, to: 520, att: 0.2, vib: 14 }); },
  pop() { const t = now(); tone(880, t, 0.16, { g: 0.22, to: 260 }); tone(520, t + 0.07, 0.35, { g: 0.09, to: 700, vib: 30 }); noise(t, 0.03, { f: 1800, g: 0.05 }); },
  crunch() { const t = now(); for (let i = 0; i < 4; i++) noise(t + i * 0.11 + rnd(0, 0.03), 0.04, { f: rnd(2200, 3400), q: 2, g: 0.09 }); },
  stuff() { const t = now(); tone(420, t, 0.18, { g: 0.07, to: 820 }); },
  plop() { const t = now(); tone(560, t, 0.1, { g: 0.08, to: 300 }); noise(t, 0.03, { f: 3000, g: 0.03 }); },
  spill() { const t = now(); for (let i = 0; i < 16; i++) noise(t + rnd(0, 0.9), 0.03, { f: rnd(2500, 5000), q: 3, g: 0.06 }); tone(180, t, 0.3, { g: 0.05, to: 120 }); },
  bonk() { const t = now(); tone(190, t, 0.3, { g: 0.16, to: 130 }); tone(380, t, 0.12, { type: 'triangle', g: 0.05 }); },
  knock() { const t = now(); noise(t, 0.08, { f: 520, q: 9, g: 0.12 }); },
  squeak() { const t = now(); tone(2300, t, 0.09, { g: 0.03, to: 2900 }); tone(2600, t + 0.11, 0.07, { g: 0.02, to: 3100 }); },
  whoosh() { const t = now(); noise(t, 0.6, { type: 'lowpass', f: 900, g: 0.05, att: 0.2 }); },
  wheel() { const t = now(); noise(t, 0.04, { f: 1200, q: 5, g: 0.035 }); },
  wonder() { const t = now(); [72, 76, 79, 84, 88].forEach((m, i) => mbox(m, t + i * 0.12, 0.09)); },
  tick() { const t = now(); noise(t, 0.012, { type: 'highpass', f: 4000, g: 0.012 }); },
};
function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
function mbox(m, t, g = 0.06) {
  const f = mtof(m);
  tone(f, t, 1.6, { g, att: 0.004, dest: AU.mus ? AU.sfx : null });
  tone(f * 2, t, 0.6, { g: g * 0.25, att: 0.003 });
}
// original lullaby (C major, gentle), 32 steps of eighth notes, -1 = rest
const MEL = [72, -1, 76, 79, 77, -1, 76, 74, 72, -1, 74, 76, 74, -1, -1, -1,
             76, -1, 79, 81, 79, -1, 77, 76, 74, -1, 76, 74, 72, -1, -1, -1];
const BASS = [48, 53, 48, 55, 53, 48, 55, 48];
function musicTick() {
  const c = AU.c; if (!c || c.state !== 'running') return;
  const spb = 0.42;
  while (AU.nextNote < c.currentTime + 0.4) {
    const st = AU.step % 32, t = AU.nextNote;
    const m = MEL[st];
    if (m > 0) mtone(m, t, 0.07);
    if (st % 4 === 0) mtone(BASS[(st / 4) | 0] + 12, t, 0.035);
    AU.nextNote += spb; AU.step++;
  }
}
function mtone(m, t, g) {
  const c = AU.c, f = mtof(m);
  [[1, 1], [2, 0.22], [3.01, 0.06]].forEach(([k, a]) => {
    const o = c.createOscillator(), gn = c.createGain();
    o.frequency.value = f * k;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(g * a, t + 0.004);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + 1.8 / k);
    o.connect(gn); gn.connect(AU.mus); o.start(t); o.stop(t + 1.9);
  });
}

// ================================================================ hamster state
const HAM = {
  x: 46, y: CAGE.bed, z: LANE, dir: 1, inCage: true,
  speed: 0, phase: 0, walkAmt: 0, bob: 0,
  stretch: 1, flat: 1, pinch: 0, pinchW: 0,
  headRot: 0, headDX: 0, headDY: 0, lookUp: 0, headWob: 0,
  rear: 0, groom: 0, eat: 0, holdSeed: 0, sniff: 0, earBack: 0,
  cheek: 0, cheekVis: 0, cheekV: 0,
  eyeOpen: 1, blinkT: 2.2, earTw: 0, earT: 3, breath: 0, breathRate: 1.3, breathAmp: 0.03, exert: 0,
  hidden: 0, inTube: false, underBoard: false,
  // fur state: sleekMem = coat still combed flat after a squeeze, ruff = fur rubbed up (belly / back)
  sleekMem: 0, ruff: new Float32Array(22), ruffTop: new Float32Array(22),
  shake: 0, shakePh: 0, fluff: 0, whisk: 0, focus: 0, focusAmt: 0, stillT: 0,
  task: null, locked: false, pending: null, idleT: 0, nextAuto: 3, stepAcc: 0,
};
let DT = 0, T = 0, lastInput = -100, started = false, introDone = false, firstInput = false;
let introHintT = 3.5;

function* wait(t) { while (t > 0) { yield; t -= DT; } }
function* tween(dur, f) { let t = 0; f(0); while (t < dur) { yield; t += DT; f(Math.min(1, t / dur)); } }

function surfaceY(x) { return HAM.inCage ? CAGE.bed : 0; }
function noseX() { return HAM.x + HAM.dir * noseOffFor(HAM.stretch); }

function* turn(dir) {
  const h = HAM; if (h.dir === dir) return;
  yield* tween(0.12, t => { h.stretch = 1 - 0.2 * t; });
  h.dir = dir;
  yield* tween(0.14, t => { h.stretch = 0.8 + 0.2 * easeOut(t); });
}

function seedAhead() {
  const h = HAM; if (h.cheek >= 14) return null;
  const nx = h.x + h.dir * 6.2;
  for (const s of seeds) {
    if (s.taken || s.fly > 0) continue;
    if (Math.abs(s.x - nx) < 1.0 && Math.abs(s.z - LANE) < 4) return s;
  }
  return null;
}

function* walkTo(tx, opts = {}) {
  const h = HAM;
  while (true) {
    const d = tx - h.x;
    if (Math.abs(d) < 0.25) { h.x = tx; h.speed = 0; return; }
    const dir = Math.sign(d);
    if (dir !== h.dir) { h.speed = 0; yield* turn(dir); }
    const vmax = opts.slow ? 9 : (Math.abs(d) > 40 ? 26 : 17);
    const acc = 50;
    const stop = h.speed * h.speed / (2 * acc) + 0.15;
    if (Math.abs(d) <= stop) h.speed = Math.max(3, h.speed - acc * 1.6 * DT);
    else h.speed = Math.min(vmax, h.speed + acc * DT);
    const step = Math.min(Math.abs(d), h.speed * DT);
    h.x += dir * step;
    h.walkAmt = Math.min(1, h.walkAmt + DT * 8);
    gait(step);
    if (!opts.noEat) {
      const s = seedAhead();
      if (s) { h.speed = 0; yield* eatSeed(s); continue; }
    }
    yield;
  }
}
function gait(step) {
  // silent, soft-padded steps: only the legs move, no footstep sounds
  HAM.phase += step / 3.0 * Math.PI;
}

function* eatSeed(s) {
  const h = HAM; const wasLocked = h.locked; h.locked = true;
  yield* tween(0.22, t => { h.headRot = 0.25 * t; h.walkAmt *= 0.8; });
  s.taken = true; h.holdSeed = 1; s.v2 = s.v;
  yield* tween(0.3, t => { h.headRot = 0.25 - 0.27 * t; h.eat = t; });
  SFX.crunch();
  yield* tween(0.55, t => { h.eat = 1; h.headRot = -0.02 + Math.sin(t * Math.PI * 4) * 0.03; h.headDX = Math.sin(t * Math.PI * 8) * 2; });
  h.holdSeed = 0; h.cheek++; h.cheekV += 2.2; SFX.stuff();
  const i = seeds.indexOf(s); if (i >= 0) seeds.splice(i, 1);
  yield* tween(0.2, t => { h.eat = 1 - t; });
  h.locked = wasLocked;
}

// ------------------------------------------------ gates
function* squeezeBars(dir) {
  const h = HAM; h.locked = true; h.speed = 0;
  const BX = CAGE.x1;
  SFX.sniff();
  yield* tween(0.8, t => { h.sniff = 1; h.headDX = Math.max(0, Math.sin(t * Math.PI * 3)) * 9; h.earBack = t; });
  {
    const y0 = h.y;
    yield* tween(0.32, t => { h.y = lerp(y0, CAGE.rim - 0.15, t) - Math.sin(t * Math.PI) * (dir < 0 ? 2.4 : 0.6); h.earBack = 1; });
  }
  h.pinchW = BX;
  SFX.stretch(1.7);
  yield* tween(1.7, t => {
    const e = ease(t);
    h.stretch = 1 + 1.6 * e;
    h.pinch = 0.3 * ss(0.05, 0.3, t);
    h.headWob = Math.sin(t * 40) * 0.03 * (1 - t);
    h.earBack = 1; h.sniff = 0.6; h.whisk = 1;
    h.walkAmt = 0.6; h.phase += DT * 9;
    if (t > 0.15) rub(h.ruff, BX, DT * 1.5);
  });
  const s0 = h.stretch, nose0 = noseX();
  yield* tween(1.35, t => {
    const e = ease(t);
    h.stretch = lerp(s0, 0.88, e);
    h.x = nose0 + dir * 3.6 * e - dir * noseOffFor(h.stretch);
    h.pinch = 0.3 * (1 - ss(0.78, 0.98, t));
    h.earBack = 1; h.walkAmt = 0.7; h.phase += DT * 11;
    rub(h.ruff, BX, DT * 2.8);
  });
  h.pinch = 0; h.sleekMem = 0.8; h.exert = 1;
  SFX.pop();
  const sp = P(BX + dir * 3, h.y - 4, LANE);
  sparkle(sp[0], sp[1], 10);
  if (dir < 0) h.inCage = true;
  yield* tween(0.6, t => { h.stretch = 1 - 0.12 * spring(t, 2.2, 5); h.flat = 1 + 0.1 * spring(t, 2.2, 5); h.earBack = 1 - t; });
  h.stretch = 1; h.flat = 1;
  if (dir > 0) {
    const x0 = h.x, y0 = h.y;
    yield* tween(0.42, t => { h.x = x0 + 2.6 * t; h.y = lerp(y0, 0, t) - Math.sin(t * Math.PI) * 2.6; });
    h.y = 0; h.inCage = false;
    yield* tween(0.25, t => { h.flat = 1 - 0.12 * Math.sin(t * Math.PI); });
  }
  h.locked = false;
  yield* shakeOff();
}

function* tubeThrough(dir) {
  const h = HAM; h.locked = true; h.speed = 0;
  const exitX = dir > 0 ? TUBE.x1 + RUMP_OFF + 0.8 : TUBE.x0 - RUMP_OFF - 0.8;
  SFX.sniff();
  yield* tween(0.5, t => { h.sniff = 1; h.headDX = Math.sin(t * Math.PI * 2) * 5; });
  yield* tween(0.4, t => { h.flat = lerp(1, 0.54, ease(t)); h.stretch = lerp(1, 1.4, ease(t)); h.earBack = t; h.x += dir * DT * 6; });
  h.inTube = true;
  let kn = 0;
  while ((exitX - h.x) * dir > 0) {
    h.flat = 0.54; h.stretch = 1.4; h.earBack = 1;
    const st = 13 * DT; h.x += dir * st; h.walkAmt = 1; h.phase += st / 2.4 * Math.PI;
    TUBE.rv += (Math.sin(T * 13) * 2.2 + rnd(-1, 1)) * DT * 6; TUBE.ov += dir * DT * 2.5;
    kn -= DT; if (kn <= 0) { SFX.knock(); kn = rnd(0.22, 0.38); }
    yield;
  }
  h.inTube = false; h.sleekMem = 0.65; h.exert = Math.max(h.exert, 0.7);
  SFX.pop();
  const sp = P(dir > 0 ? TUBE.x1 + 1 : TUBE.x0 - 1, -3, LANE); sparkle(sp[0], sp[1], 7);
  yield* tween(0.55, t => { const e = easeOut(t); h.flat = lerp(0.54, 1, e) + 0.1 * spring(t, 2, 5); h.stretch = lerp(1.4, 1, e) - 0.06 * spring(t, 2, 5); h.earBack = 1 - t; });
  h.flat = 1; h.stretch = 1;
  h.locked = false;
  yield* shakeOff();
}

function* underBoard(dir) {
  const h = HAM; h.locked = true; h.speed = 0;
  const exitX = dir > 0 ? BOARD.x1 + RUMP_OFF + 0.8 : BOARD.x0 - RUMP_OFF - 0.8;
  SFX.sniff();
  yield* tween(0.45, t => { h.sniff = 1; h.headRot = 0.12 * t; });
  yield* tween(0.4, t => { h.flat = lerp(1, 0.44, ease(t)); h.stretch = lerp(1, 1.5, ease(t)); h.earBack = t; h.x += dir * DT * 5; });
  h.underBoard = true;
  const edge = dir > 0 ? BOARD.x0 : BOARD.x1;
  while ((exitX - h.x) * dir > 0) {
    h.flat = 0.44; h.stretch = 1.5; h.earBack = 1; h.headRot = 0.05; h.whisk = 1;
    const st = 12 * DT; h.x += dir * st; h.walkAmt = 1; h.phase += st / 2.2 * Math.PI;
    rub(h.ruffTop, edge, DT * 6);
    yield;
  }
  h.underBoard = false; h.sleekMem = 0.7; h.exert = Math.max(h.exert, 0.8);
  SFX.pop();
  yield* tween(0.55, t => { const e = easeOut(t); h.flat = lerp(0.44, 1, e) + 0.1 * spring(t, 2, 5); h.stretch = lerp(1.5, 1, e); h.earBack = 1 - t; });
  h.flat = 1; h.stretch = 1;
  h.locked = false;
  yield* shakeOff();
}

// ------------------------------------------------ fur: rubbing and shaking it back into shape
const NB = 22, RB0 = 80, RBW = 20;           // ruff bins along the body (sprite x 80..520)
function bodyLocalAt(worldX) {
  // undeformed sprite x of the body point that is currently at world x
  const h = HAM, lx = ANCH + (worldX - h.x) * SPX * h.dir;
  if (lx <= sdx[0]) return lx;
  if (lx >= sdx[NS]) return X1 + (lx - sdx[NS]);
  let i = 0; while (i < NS - 1 && sdx[i + 1] < lx) i++;
  return X0 + (i + (lx - sdx[i]) / Math.max(1e-3, sdx[i + 1] - sdx[i])) * DXS;
}
function rub(arr, worldX, amt) {
  const b = (bodyLocalAt(worldX) - RB0) / RBW, j0 = Math.floor(b);
  for (let j = j0 - 1; j <= j0 + 1; j++) if (j >= 0 && j < NB) arr[j] = Math.min(1, arr[j] + amt * (j === j0 ? 1 : 0.45));
}
function* shakeOff() {
  const h = HAM; h.locked = true;
  yield* wait(0.12);
  SFX.shake();
  const r0 = Float32Array.from(h.ruff), t0 = Float32Array.from(h.ruffTop), s0 = h.sleekMem;
  yield* tween(0.95, t => {
    const env = Math.sin(Math.min(1, t * 5) * Math.PI / 2) * (1 - ss(0.6, 1, t));
    h.shake = env; h.shakePh += DT * TAU * 9.5;
    h.fluff = Math.sin(t * Math.PI);
    h.eyeOpen = Math.min(h.eyeOpen, 0.4); h.earBack = 0.5 * env;
    const k = 1 - ss(0.15, 0.85, t);
    for (let i = 0; i < NB; i++) { h.ruff[i] = r0[i] * k; h.ruffTop[i] = t0[i] * k; }
    h.sleekMem = s0 * k;
    if (Math.random() < DT * 9 * env) flingFluff();
  });
  h.shake = 0; h.fluff = 0; h.ruff.fill(0); h.ruffTop.fill(0); h.sleekMem = 0;
  h.locked = false;
  if (!h.pending) yield* groom(0.9);
}
function flingFluff() {
  // a loose hair / speck of bedding flicked off the coat
  const h = HAM, u = rnd(-6, 3);
  const [x, y] = P(h.x + u * h.dir, h.y - rnd(4.6, 5.4), h.z);
  parts.push({ x, y, vx: rnd(-10, 10), vy: rnd(-12, -6), t: 0, life: rnd(0.8, 1.3), s: rnd(0.16, 0.3), col: '230,200,150', kind: 'fluff', a: rnd(0, TAU) });
}

// next obstacle between the hamster and target (1-D path along the lane)
function nextGate(tx) {
  const h = HAM, x = h.x;
  if (h.inCage) return tx > CAGE.x1 - 2 ? { kind: 'bars', dir: 1, at: CAGE.x1 - NOSE_OFF - 0.2 } : null;
  const wantIn = tx < CAGE.x1 + 2;
  const eff = wantIn ? -1e9 : tx;
  if (eff > x) {
    if (x < TUBE.x0 && eff > TUBE.x0) return { kind: 'tube', dir: 1, at: TUBE.x0 - NOSE_OFF - 0.3 };
    if (x < BOARD.x0 && eff > BOARD.x0) return { kind: 'board', dir: 1, at: BOARD.x0 - NOSE_OFF - 0.3 };
  } else {
    if (x > BOARD.x1 && eff < BOARD.x1) return { kind: 'board', dir: -1, at: BOARD.x1 + NOSE_OFF + 0.3 };
    if (x > TUBE.x1 && eff < TUBE.x1) return { kind: 'tube', dir: -1, at: TUBE.x1 + NOSE_OFF + 0.3 };
    if (wantIn) return { kind: 'bars', dir: -1, at: CAGE.x1 + NOSE_OFF + 0.2 };
  }
  return null;
}
function fixTarget(tx) {
  // keep targets out of the narrow places; inside cage clamp to cage floor
  if (tx < CAGE.x1) return clamp(tx, 9, CAGE.x1 - NOSE_OFF - 0.4);
  tx = clamp(tx, CAGE.x1 + RUMP_OFF + 1.5, ROOM_R - 20);
  const pad = 9;
  if (tx > TUBE.x0 - pad && tx < TUBE.x1 + pad) tx = (tx < (TUBE.x0 + TUBE.x1) / 2) ? TUBE.x0 - pad : TUBE.x1 + pad;
  if (tx > BOARD.x0 - pad && tx < BOARD.x1 + pad) tx = (tx < (BOARD.x0 + BOARD.x1) / 2) ? BOARD.x0 - pad : BOARD.x1 + pad;
  return tx;
}
function* goTo(tx, opts = {}) {
  tx = fixTarget(tx);
  for (let guard = 0; guard < 8; guard++) {
    const g = nextGate(tx);
    if (!g) { yield* walkTo(tx, opts); return; }
    yield* walkTo(g.at, opts);
    if (HAM.dir !== g.dir) yield* turn(g.dir);
    if (g.kind === 'bars') yield* squeezeBars(g.dir);
    else if (g.kind === 'tube') yield* tubeThrough(g.dir);
    else yield* underBoard(g.dir);
    if (HAM.pending) return;
  }
}
function* faceDir(d) { if (HAM.dir !== d) yield* turn(d); }

// ------------------------------------------------ behaviours
function* sniffAround(d = 1.6) {
  const h = HAM; SFX.sniff();
  const up = rnd(0.05, 0.25);
  yield* tween(d, t => { h.sniff = 1; h.lookUp = up * Math.sin(t * Math.PI); h.headDX = Math.sin(t * Math.PI * 5) * 2; });
}
function* sniffBars() {
  // nose up to the cage wall: the whiskers touch the bars and bend
  const h = HAM;
  yield* walkTo(CAGE.x1 - NOSE_OFF - 1.1, { slow: true, noEat: true });
  yield* faceDir(1);
  SFX.sniff();
  yield* tween(1.6, t => { h.sniff = 1; h.whisk = 1; h.headDX = Math.max(0, Math.sin(t * Math.PI * 2.5)) * 10; h.lookUp = 0.08 * Math.sin(t * Math.PI); });
  yield* tween(0.6, t => { h.headDX = 0; h.sniff = 1 - t; });
}
function* rearUp() {
  const h = HAM; h.locked = true; SFX.squeak();
  yield* tween(0.35, t => { h.rear = easeOut(t); h.sniff = 1; });
  yield* tween(1.4, t => { h.rear = 1; h.sniff = 1; h.lookUp = Math.sin(t * Math.PI * 2) * 0.12; h.earTw = Math.sin(t * Math.PI) * 0.6; });
  yield* tween(0.35, t => { h.rear = 1 - ease(t); });
  h.rear = 0; h.locked = false;
}
function* groom(d = 2.2) {
  const h = HAM; h.locked = true;
  yield* tween(0.3, t => { h.groom = t; h.headRot = 0.1 * t; });
  yield* tween(d, t => { h.groom = 1; h.headRot = 0.1 + Math.sin(t * Math.PI * 7) * 0.05; h.eyeOpen = 0.35; });
  yield* tween(0.3, t => { h.groom = 1 - t; h.eyeOpen = 0.35 + 0.65 * t; });
  h.groom = 0; h.locked = false;
}
function* hoard() {
  const h = HAM;
  yield* goTo(21.5);
  if (HAM.pending) return;
  yield* faceDir(-1);
  h.locked = true;
  yield* tween(0.3, t => { h.headRot = 0.2 * t; });
  while (h.cheek > 0) {
    yield* tween(0.2, t => { h.groom = 0.6 * t; h.headRot = 0.2; });
    h.cheek--; h.cheekV -= 1.4;
    const mp = P(h.x + h.dir * 6.8, h.y - 1.2, h.z); addPile(mp[0], mp[1]); SFX.plop();
    yield* tween(0.16, t => { h.groom = 0.6 * (1 - t); h.headRot = 0.2; });
  }
  yield* tween(0.3, t => { h.headRot = 0.2 * (1 - t); });
  sparkle(P(12, -6, 18)[0], P(12, -6, 18)[1], 6, '255,230,160');
  h.locked = false;
  yield* groom(1.4);
}
function* runWheel(dur) {
  const h = HAM;
  yield* goTo(WHEEL.x);
  if (HAM.pending) return;
  yield* faceDir(1);
  h.locked = true;
  const y0 = h.y, yIn = WHEEL.y + WHEEL.r - 0.7;
  yield* tween(0.5, t => { h.z = lerp(LANE, (WHEEL.zf + WHEEL.zb) / 2, t); h.y = lerp(y0, yIn, t) - Math.sin(t * Math.PI) * 3; });
  h.inWheel = true;
  h.locked = false;
  let t = 0, clk = 0;
  while (t < dur && !h.pending) {
    t += DT;
    const v = Math.min(1, t * 1.5) * Math.min(1, (dur - t) * 1.5 + 0.2);
    WHEEL.spd = 2.6 * v;
    h.walkAmt = 1; h.phase += DT * 15 * v; h.bobExtra = 0;
    clk -= DT * v; if (clk <= 0) { SFX.wheel(); clk = 0.24; }
    yield;
  }
  h.locked = true;
  WHEEL.spd = 0;
  yield* tween(0.5, t2 => { h.z = lerp((WHEEL.zf + WHEEL.zb) / 2, LANE, t2); h.y = lerp(yIn, y0, t2) - Math.sin(t2 * Math.PI) * 3; });
  h.inWheel = false; h.z = LANE; h.y = y0; h.exert = 1;
  h.locked = false;
}
function* nudgeBall() {
  const h = HAM;
  const side = h.x < BALL.x ? -1 : 1;
  yield* goTo(BALL.x + side * (NOSE_OFF + 1.5));
  if (HAM.pending) return;
  yield* faceDir(-side);
  yield* tween(0.35, t => { h.headDX = Math.sin(t * Math.PI) * 14; h.sniff = 1; });
  BALL.vx = -side * rnd(26, 40); SFX.bonk();
  yield* wait(0.4);
}
function* visitBag() {
  const h = HAM;
  // the bag stands a little behind the path: stop with the nose at its side and face it
  const side = P(BAG.x, 0, BAG.z)[0] - 4;
  yield* goTo(side - NOSE_OFF - 0.6);
  if (HAM.pending) return;
  yield* faceDir(1);
  h.locked = true;
  yield* tween(0.8, t => { h.sniff = 1; h.lookUp = 0.3 * Math.sin(t * Math.PI); });
  yield* rearUpNoLock();
  spillBag();
  h.locked = false;
  yield* wait(0.6);
}
function* rearUpNoLock() {
  const h = HAM;
  yield* tween(0.3, t => { h.rear = 0.7 * easeOut(t); h.sniff = 1; });
  yield* tween(0.6, t => { h.rear = 0.7; h.sniff = 1; h.headDX = Math.sin(t * Math.PI * 3) * 6; });
  yield* tween(0.3, t => { h.rear = 0.7 * (1 - t); });
  h.rear = 0;
}
function spillBag() {
  BAG.wv += 3.2;
  if (BAG.tip < 1) BAG.tipping = 1;
  BAG.spills++;
  SFX.spill();
  const n = 6 + (Math.random() * 3 | 0);
  const mouth = BAG.tip > 0.5 || BAG.tipping ? P(BAG.x + 10, -5, BAG.z) : P(BAG.x, -19, BAG.z);
  for (let i = 0; i < n; i++) {
    const tx = BAG.x + rnd(-26, 24);
    addSeed(tx, LANE + rnd(-1.5, 2.5), { fly: 1, fx: mouth[0], fy: mouth[1] });
  }
}

// ------------------------------------------------ commands from input
function command(cmd) {
  lastInput = T;
  if (!introDone) { if (!HAM.task || !HAM.task.isIntro) startEscape(); return; }
  if (HAM.locked) { HAM.pending = cmd; return; }
  startCmd(cmd);
}
function startCmd(cmd) {
  HAM.pending = null;
  HAM.task = cmdTask(cmd);
}
function* cmdTask(cmd) {
  if (cmd.kind === 'go') yield* goTo(cmd.x, { run: cmd.drag });
  else if (cmd.kind === 'pet') yield* rearUp();
  else if (cmd.kind === 'wheel') yield* runWheel(7);
  else if (cmd.kind === 'ball') yield* nudgeBall();
  else if (cmd.kind === 'bag') yield* visitBag();
  else if (cmd.kind === 'seed') yield* goTo(cmd.x + (cmd.x > HAM.x ? -4 : 4));
  HAM.nextAuto = T + rnd(3, 6);
}

// the opening: out through the bars, then the camera reveals the room
function startEscape() {
  const g = (function* () {
    yield* goTo(74);
    introDone = true;
    camReveal();
    yield* wait(0.6);
    // the first seed (eaten on the way)
    yield* walkTo(80, { slow: true });
    yield* wait(1.2);
    yield* sniffAround(1.2);
    HAM.nextAuto = T + 2;
  })();
  g.isIntro = true;
  HAM.task = g;
}

function autonomy() {
  const h = HAM;
  if (!introDone) {
    if (T > 13 && !h.task) { startEscape(); return; }
    if (!h.task && T > h.nextAuto) {
      // before the escape: go to the bars and feel them with the whiskers, then sniff about
      const first = !h.feltBars; h.feltBars = true;
      h.task = first ? sniffBars() : (function* () { yield* sniffAround(1.3); yield* tween(0.5, t => { h.headDX = Math.sin(t * Math.PI) * 6; }); })();
      h.nextAuto = T + rnd(2.2, 3.5);
    }
    return;
  }
  if (h.task || T < h.nextAuto || T - lastInput < 4) return;
  const free = seeds.filter(s => !s.taken && s.fly <= 0);
  const r = Math.random();
  let g;
  if (h.cheek >= 6 || (h.cheek >= 3 && r < 0.25)) g = hoard();
  else if (r < 0.14) g = groom(rnd(1.2, 2.2));
  else if (r < 0.24) g = sniffAround(rnd(1, 2));
  else if (r < 0.31) g = rearUp();
  else if (r < 0.40 && h.inCage) g = runWheel(rnd(5, 8));
  else if (r < 0.45 && h.inCage) g = sniffBars();
  else if (r < 0.47) g = nudgeBall();
  else if (free.length === 0 || (r < 0.55 && free.length < 4)) g = visitBag();
  else if (r < 0.86 && free.length) {
    const s = free[(Math.random() * free.length) | 0];
    g = goTo(s.x + (s.x > h.x ? -5.5 : 5.5) * 1);
  } else {
    const spots = [20, 90, 165, 300, 440, 610, 700, 520];
    g = goTo(spots[(Math.random() * spots.length) | 0] + rnd(-10, 10));
  }
  h.task = g;
  h.nextAuto = T + rnd(1.2, 3.2);
}

// ------------------------------------------------ per-frame hamster update
function updateHamster() {
  const h = HAM;
  // relax pose values toward neutral (tasks re-assert them every frame)
  const k = 1 - Math.exp(-DT * 7);
  h.headRot += (0 - h.headRot) * k * 0.6; h.headDX += (0 - h.headDX) * k; h.headDY += (0 - h.headDY) * k;
  h.lookUp += (0 - h.lookUp) * k * 0.5; h.headWob *= 0.8;
  h.sniff += (0 - h.sniff) * k * 0.35; h.earBack += (0 - h.earBack) * k * 0.6;
  h.walkAmt += (0 - h.walkAmt) * k * 1.4;
  if (!h.locked) { h.groom += (0 - h.groom) * k; h.eat += (0 - h.eat) * k; h.rear += (0 - h.rear) * k; }

  if (h.task) {
    const r = h.task.next();
    if (r.done) { h.task = null; h.nextAuto = Math.max(h.nextAuto, T + rnd(0.8, 2.5)); }
  }
  if (!h.locked && h.pending) startCmd(h.pending);
  if (!h.task) autonomy();

  // surface height when idle on the ground
  if (!h.locked && !h.inWheel && !h.task) h.y += (surfaceY(h.x) - h.y) * k;

  // idle life: breathing (the flank rises and falls; fast and deep after effort), blinking, ears, sniffing
  h.exert = Math.max(0, h.exert - DT / 9);
  const busy = h.walkAmt > 0.3 ? 1 : 0;
  const rate = lerp(lerp(1.25, 2.2, busy), 3.6, h.exert);
  h.breathRate += (rate - h.breathRate) * (1 - Math.exp(-DT * 1.5));
  h.breathAmp += (lerp(0.032, 0.055, h.exert) - h.breathAmp) * (1 - Math.exp(-DT * 1.5));
  h.breath += DT * h.breathRate * TAU;
  // the coat slowly settles by itself (a shake does it at once)
  for (let i = 0; i < NB; i++) { h.ruff[i] = Math.max(0, h.ruff[i] - DT * 0.03); h.ruffTop[i] = Math.max(0, h.ruffTop[i] - DT * 0.03); }
  h.sleekMem = Math.max(0, h.sleekMem - DT * 0.04);
  // whisking: whiskers sweep while exploring and sniffing
  h.whisk += (Math.max(h.sniff, h.walkAmt * 0.7) - h.whisk) * (1 - Math.exp(-DT * 4));
  // camera interest: come closer when the hamster is busy with something small, back off when it runs
  if (h.speed > 6 && !h.locked) h.stillT = 0; else h.stillT += DT;
  const close = (h.locked || h.inTube || h.underBoard || h.pinch > 0.02 || h.shake > 0) ? 1 : (h.stillT > 0.9 ? 0.7 : 0);
  h.focus = (h.inWheel || !introDone) ? 0 : close;
  h.focusAmt += (h.focus - h.focusAmt) * (1 - Math.exp(-DT * (h.focus > h.focusAmt ? 0.9 : 1.4)));
  h.blinkT -= DT;
  if (h.blinkT <= 0) { h.blinkT = rnd(2, 5.5); h.blinkPh = 0; }
  if (h.blinkPh !== undefined) { h.blinkPh += DT / 0.2; if (h.blinkPh >= 1) h.blinkPh = undefined; }
  h.earT -= DT;
  if (h.earT <= 0) { h.earT = rnd(2.5, 7); h.earPh = 0; }
  if (h.earPh !== undefined) { h.earPh += DT / 0.35; if (h.earPh >= 1) h.earPh = undefined; }
  if (!h.task && Math.random() < DT * 0.25) h.sniffBurst = rnd(0.4, 1.0);
  if (h.sniffBurst > 0) { h.sniffBurst -= DT; h.sniff = Math.max(h.sniff, 0.8); }
  // cheeks: springy
  const target = Math.min(1.25, h.cheek / 8);
  h.cheekV += (target - h.cheekVis) * DT * 60; h.cheekV *= Math.exp(-DT * 7);
  h.cheekVis += h.cheekV * DT; h.cheekVis = Math.max(0, h.cheekVis);
  // hidden (under the sofa)
  const under = !h.inCage && h.x > SOFA.x0 - 2 && h.x < SOFA.x1 + 2 ? 1 : 0;
  h.hidden += (under - h.hidden) * DT * 3;
  h.bob = -Math.abs(Math.sin(h.phase)) * 0.12 * h.walkAmt;
  if (h.inWheel) h.z = (WHEEL.zf + WHEEL.zb) / 2;
}

// ================================================================ camera
const cam = { x: 60, y: -11, w: 50, k: 4, mode: 'intro', tw: null };
const PLAY_W = 112, PLAY_Y = -15;
function zoom() {
  const base = Math.min(W / cam.w, H / (cam.w * 0.5625));
  return Math.max(base, H / (cam.w * 0.5625 * cam.k), H / 262);
}
function camReveal() {
  SFX.whoosh(); setTimeout(() => SFX.wonder(), 900);
  cam.mode = 'tween';
  // on narrow (portrait) screens keep the hamster in the left part of the wide view
  const zEnd = Math.max(Math.min(W / 340, H / (340 * 0.5625)), H / (340 * 0.5625 * 1.8), H / 262);
  const hp = P(HAM.x, HAM.y, HAM.z), rx = Math.min(150, hp[0] + (W / zEnd) * 0.28);
  cam.tw = { t: 0, keys: [
    { d: 0, x: cam.x, y: cam.y, w: cam.w, k: cam.k },
    { d: 2.8, x: rx, y: -64, w: 340, k: 1.8 },
    { d: 5.4, x: rx, y: -64, w: 340, k: 1.8 },
  ] };
}
function updateCamera() {
  const z = zoom(), visW = W / z, visH = H / z;
  if (cam.mode === 'tween') {
    const tw = cam.tw; tw.t += DT;
    const ks = tw.keys; let i = 0;
    while (i < ks.length - 1 && tw.t > ks[i + 1].d) i++;
    if (i >= ks.length - 1) { cam.mode = 'follow'; cam.relax = 0; }
    else {
      const a = ks[i], b = ks[i + 1], u = ease((tw.t - a.d) / (b.d - a.d));
      cam.x = lerp(a.x, b.x, u); cam.y = lerp(a.y, b.y, u); cam.w = lerp(a.w, b.w, u); cam.k = lerp(a.k, b.k, u);
    }
    if (T - lastInput < 0.05 && tw.t > 1.5) { cam.mode = 'follow'; cam.relax = 0; }
  } else if (cam.mode === 'follow') {
    cam.relax = Math.min(1, (cam.relax || 0) + DT * 0.5);
    const hp = P(HAM.x, HAM.y, HAM.z);
    const tx = hp[0] + HAM.dir * 7;
    const k = 1 - Math.exp(-DT * lerp(0.9, 2.4, cam.relax));
    cam.x += (tx - cam.x) * k;
    const fa = HAM.focusAmt, tw = lerp(PLAY_W, 66, fa), ty = lerp(PLAY_Y, -10, fa);
    cam.w += (tw - cam.w) * (1 - Math.exp(-DT * lerp(0.9, 2.2, cam.relax)));
    cam.k += (1.8 - cam.k) * (1 - Math.exp(-DT * 2));
    cam.y += (ty - cam.y) * (1 - Math.exp(-DT * lerp(0.9, 2.2, cam.relax)));
  }
  // keep the floor's near edge near the bottom on tall screens
  const z2 = zoom(), vw = W / z2, vh = H / z2;
  if (cam.mode !== 'intro') {
    const maxY = 24 - vh / 2; if (cam.y > maxY) cam.y = maxY;
    const minY = BK.y0 + 4 + vh / 2; if (cam.y < minY) cam.y = Math.min(minY, maxY);
    const lo = ROOM_L + vw / 2, hi = ROOM_R - vw / 2;
    cam.x = lo < hi ? clamp(cam.x, lo, hi) : (ROOM_L + ROOM_R) / 2;
  } else {
    const maxY = 8 - vh / 2; if (cam.y > maxY) cam.y = Math.max(-40, maxY);
  }
}
function applyCam(g) {
  const z = zoom() * DPR;
  g.setTransform(z, 0, 0, z, W / 2 * DPR - cam.x * z, H / 2 * DPR - cam.y * z);
}
function toWorld(sx, sy) { const z = zoom(); return [(sx - W / 2) / z + cam.x, (sy - H / 2) / z + cam.y]; }
function toScreen(wx, wy) { const z = zoom(); return [(wx - cam.x) * z + W / 2, (wy - cam.y) * z + H / 2]; }

// ================================================================ drawing helpers
function poly(g, pts) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); }
function quad(g, x0, x1, y0, y1, z) { // vertical face at depth z (front-facing)
  const a = P(x0, y0, z), b = P(x1, y0, z), c = P(x1, y1, z), d = P(x0, y1, z); poly(g, [a, b, c, d]);
}
function sideFace(g, x, y0, y1, z0, z1) { poly(g, [P(x, y0, z0), P(x, y0, z1), P(x, y1, z1), P(x, y1, z0)]); }
function topFace(g, x0, x1, y, z0, z1) { poly(g, [P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)]); }
function lgrad(g, x0, y0, x1, y1, stops) { const gr = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(s => gr.addColorStop(s[0], s[1])); return gr; }
function rgrad(g, x, y, r0, r1, stops, x1, y1) { const gr = g.createRadialGradient(x, y, r0, x1 === undefined ? x : x1, y1 === undefined ? y : y1, r1); stops.forEach(s => gr.addColorStop(s[0], s[1])); return gr; }
function shadowBlob(g, x, y, rx, ry, a) {
  g.save(); g.translate(x, y); g.scale(1, ry / rx);
  g.fillStyle = rgrad(g, 0, 0, 0, rx, [[0, `rgba(10,8,20,${a})`], [0.6, `rgba(10,8,20,${a * 0.45})`], [1, 'rgba(10,8,20,0)']]);
  g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore();
}
function box(g, x0, x1, y0, y1, z0, z1, cFront, cSide, cTop) {
  // y0 = top (negative), y1 = bottom
  g.fillStyle = cSide; sideFace(g, x1, y0, y1, z0, z1); g.fill();
  g.fillStyle = cTop; topFace(g, x0, x1, y0, z0, z1); g.fill();
  g.fillStyle = cFront; quad(g, x0, x1, y0, y1, z0); g.fill();
}

// ================================================================ baked far background (wall, door, shelf ...)
const BK = { px: 6, x0: -100, x1: 800, y0: -252, y1: WDY };
let bake = null, curtainImg = null, fabricPat = null, rugPat = null;
function makeBake() {
  const c = document.createElement('canvas');
  c.width = Math.round((BK.x1 - BK.x0) * BK.px); c.height = Math.round((BK.y1 - BK.y0) * BK.px);
  const g = c.getContext('2d');
  g.setTransform(BK.px, 0, 0, BK.px, -BK.x0 * BK.px, -BK.y0 * BK.px);
  drawWall(g);
  drawDoor(g);
  drawBookshelf(g);
  drawClockFace(g);
  drawPicture(g);
  drawOutlet(g);
  drawToyCorner(g);
  bake = c;
}
function drawWall(g) {
  g.fillStyle = '#b9ab97'; g.fillRect(BK.x0, BK.y0, BK.x1 - BK.x0, BK.y1 - BK.y0);
  if (IMG.wall.width) {
    const p = g.createPattern(IMG.wall, 'repeat');
    if (p.setTransform) p.setTransform(new DOMMatrix().scale(70 / 512));
    g.globalCompositeOperation = 'multiply'; g.fillStyle = p;
    g.fillRect(BK.x0, BK.y0, BK.x1 - BK.x0, BK.y1 - BK.y0); g.globalCompositeOperation = 'source-over';
  }
  g.fillStyle = lgrad(g, 0, BK.y0, 0, BK.y1, [[0, 'rgba(20,18,30,0.35)'], [0.7, 'rgba(20,18,30,0.05)'], [1, 'rgba(20,18,30,0)']]);
  g.fillRect(BK.x0, BK.y0, BK.x1 - BK.x0, BK.y1 - BK.y0);
  // side walls (room corners)
  const lx = ROOM_L + WDX, rx = ROOM_R + WDX;
  g.fillStyle = '#b7a891'; g.fillRect(BK.x0, BK.y0, lx - BK.x0, BK.y1 - BK.y0);
  g.fillStyle = lgrad(g, lx - 20, 0, lx, 0, [[0, 'rgba(0,0,0,0.25)'], [1, 'rgba(0,0,0,0.05)']]); g.fillRect(lx - 40, BK.y0, 40, BK.y1 - BK.y0);
  g.fillStyle = '#bcae98'; g.fillRect(rx, BK.y0, BK.x1 - rx, BK.y1 - BK.y0);
  // baseboard
  g.fillStyle = '#d9d0c0'; g.fillRect(BK.x0, WDY - 7, BK.x1 - BK.x0, 7);
  g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(BK.x0, WDY - 7, BK.x1 - BK.x0, 0.5);
  g.fillStyle = 'rgba(90,70,50,0.25)'; g.fillRect(BK.x0, WDY - 1, BK.x1 - BK.x0, 1);
  g.fillStyle = 'rgba(60,40,30,0.2)'; g.fillRect(BK.x0, WDY - 8, BK.x1 - BK.x0, 1);
}
function drawDoor(g) {
  const x0 = 140 + WDX, x1 = 330 + WDX, yb = WDY - 2, yt = WDY - 205;
  // frame
  g.fillStyle = '#b9b2a6'; g.fillRect(x0 - 4, yt - 4, x1 - x0 + 8, yb - yt + 6);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x0 - 1, yt - 1, x1 - x0 + 2, yb - yt + 2);
  // outside view
  g.save(); g.beginPath(); g.rect(x0, yt, x1 - x0, yb - yt); g.clip();
  const hz = WDY - 9;
  g.fillStyle = lgrad(g, 0, yt, 0, hz, [[0, '#0a1230'], [0.55, '#16245a'], [0.85, '#2b3f78'], [1, '#3d5590']]);
  g.fillRect(x0, yt, x1 - x0, hz - yt);
  // stars
  for (let i = 0; i < 90; i++) {
    const sx = rnd(x0, x1), sy = rnd(yt, hz - 25), r = rnd(0.12, 0.45);
    g.fillStyle = `rgba(255,250,235,${rnd(0.4, 1)})`; g.beginPath(); g.arc(sx, sy, r, 0, TAU); g.fill();
  }
  // distant rooftops + trees
  g.fillStyle = '#0f1530';
  let x = x0 - 5;
  while (x < x1 + 5) {
    const w = rnd(14, 30), hgt = rnd(10, 24), roof = rnd(4, 9);
    g.beginPath(); g.moveTo(x, hz + 1); g.lineTo(x, hz - hgt); g.lineTo(x + w / 2, hz - hgt - roof); g.lineTo(x + w, hz - hgt); g.lineTo(x + w, hz + 1); g.fill();
    if (Math.random() < 0.7) { g.fillStyle = `rgba(255,${rnd(190, 220) | 0},120,${rnd(0.5, 0.9)})`; g.fillRect(x + rnd(2, w - 5), hz - hgt + rnd(2, hgt - 5), 1.6, 1.4); g.fillStyle = '#0f1530'; }
    x += w + rnd(-2, 4);
  }
  g.fillStyle = '#0b1026';
  for (let i = 0; i < 9; i++) { const tx = rnd(x0, x1), tr = rnd(5, 10); g.beginPath(); g.arc(tx, hz - rnd(10, 20), tr, 0, TAU); g.fill(); g.fillRect(tx - 0.6, hz - 12, 1.2, 12); }
  // balcony parapet
  g.fillStyle = lgrad(g, 0, hz - 6, 0, yb, [[0, '#2b3146'], [1, '#1c2030']]); g.fillRect(x0, hz - 6, x1 - x0, yb - hz + 6);
  g.fillStyle = 'rgba(150,170,220,0.15)'; g.fillRect(x0, hz - 6, x1 - x0, 0.6);
  // glass reflections
  g.globalCompositeOperation = 'screen';
  for (let i = 0; i < 6; i++) {
    const rx = x0 + i * 36 + rnd(-6, 6);
    g.fillStyle = lgrad(g, rx, yt, rx + 30, yb, [[0, 'rgba(160,180,230,0)'], [0.5, 'rgba(160,180,230,0.07)'], [1, 'rgba(160,180,230,0)']]);
    g.beginPath(); g.moveTo(rx, yt); g.lineTo(rx + 14, yt); g.lineTo(rx + 70, yb); g.lineTo(rx + 56, yb); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  g.restore();
  // sashes (two panes) and rails
  const mid = (x0 + x1) / 2;
  const sash = (a, b) => {
    g.fillStyle = '#c6c0b3';
    g.fillRect(a, yt, 3.2, yb - yt); g.fillRect(b - 3.2, yt, 3.2, yb - yt);
    g.fillRect(a, yt, b - a, 3); g.fillRect(a, yb - 4, b - a, 4);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(a + 0.4, yt, 0.6, yb - yt); g.fillRect(b - 2.8, yt, 0.6, yb - yt);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(b - 0.8, yt, 0.8, yb - yt);
  };
  sash(x0, mid + 2); sash(mid - 2, x1);
  g.fillStyle = '#8f897e'; g.fillRect(mid - 3.4, WDY - 95, 2, 6);   // lock
  // sill
  g.fillStyle = '#a9a295'; g.fillRect(x0 - 4, yb, x1 - x0 + 8, 2);
}
function drawBookshelf(g) {
  const x0 = -58, x1 = 14, z0 = 35, z1 = 54, hgt = -88;
  box(g, x0, x1, hgt, 0, z0, z1, '#8a6748', '#6f523a', '#a07d5c');
  // compartments
  const shelves = [0, -29, -58, -86];
  const [fx0] = P(x0, 0, z0), [fx1] = P(x1, 0, z0);
  const dy = -(z0 - LANE) * OY;
  for (let s = 0; s < 3; s++) {
    const yb = shelves[s] - 2 + dy, yt = shelves[s + 1] + 1 + dy;
    g.fillStyle = '#3e2c20'; g.fillRect(fx0 + 2, yt, fx1 - fx0 - 4, yb - yt);
    // books
    let bx = fx0 + 3;
    const cols = ['#7b3b3b', '#3e5a7a', '#c9a24a', '#556b4f', '#8c6f9e', '#d7cfc0', '#a0522d', '#2f4858', '#b56576', '#6d597a'];
    while (bx < fx1 - 6) {
      const bw = rnd(1.6, 4.2), bh = (yb - yt) * rnd(0.62, 0.95);
      if (Math.random() < 0.12) { bx += rnd(2, 5); continue; }
      const c = cols[(Math.random() * cols.length) | 0];
      g.fillStyle = c; g.fillRect(bx, yb - bh, bw, bh);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(bx, yb - bh * 0.8, bw, 0.7);
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(bx + bw - 0.4, yb - bh, 0.4, bh);
      bx += bw + 0.2;
    }
  }
  // plant on top
  const [px, py] = P(-20, hgt, 44);
  g.fillStyle = '#c86f4b'; g.beginPath(); g.moveTo(px - 6, py); g.lineTo(px + 6, py); g.lineTo(px + 4.5, py - 9); g.lineTo(px - 4.5, py - 9); g.fill();
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + rnd(-1.1, 1.1), l = rnd(9, 17);
    g.strokeStyle = ['#4f7a4a', '#5d8a54', '#3f6a3e'][i % 3]; g.lineWidth = rnd(2.4, 3.6); g.lineCap = 'round';
    g.beginPath(); g.moveTo(px, py - 9); g.quadraticCurveTo(px + Math.cos(a) * l * 0.5, py - 9 + Math.sin(a) * l * 0.7, px + Math.cos(a) * l, py - 9 + Math.sin(a) * l * 0.8); g.stroke();
  }
}
function drawClockFace(g) {
  const { x, y, r } = CLOCK;
  shadowBlob(g, x + 1.5, y + 2, r + 2, r + 2, 0.25);
  g.fillStyle = '#9a7652'; g.beginPath(); g.arc(x, y, r + 1.6, 0, TAU); g.fill();
  g.fillStyle = rgrad(g, x - 3, y - 4, 1, r, [[0, '#fffdf6'], [1, '#e8e0d0']]); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = '#4a4038'; g.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU, l = i % 3 === 0 ? 2.2 : 1.1;
    g.lineWidth = i % 3 === 0 ? 0.7 : 0.4;
    g.beginPath(); g.moveTo(x + Math.cos(a) * (r - 1), y + Math.sin(a) * (r - 1)); g.lineTo(x + Math.cos(a) * (r - 1 - l), y + Math.sin(a) * (r - 1 - l)); g.stroke();
  }
}
function drawPicture(g) {
  const x = 418 + WDX - 20, y = WDY - 118, w = 44, h = 32;
  shadowBlob(g, x + w / 2 + 1, y + h / 2 + 1.5, w * 0.6, h * 0.6, 0.2);
  g.fillStyle = '#b08a5c'; g.fillRect(x - 2.2, y - 2.2, w + 4.4, h + 4.4);
  g.fillStyle = '#fbf7ee'; g.fillRect(x, y, w, h);
  g.lineCap = 'round'; g.lineJoin = 'round';
  // crayon sun
  g.strokeStyle = '#f2b52c'; g.lineWidth = 1.2;
  g.beginPath(); g.arc(x + 9, y + 8, 4, 0, TAU); g.stroke();
  g.fillStyle = 'rgba(242,181,44,0.6)'; g.fill();
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; g.beginPath(); g.moveTo(x + 9 + Math.cos(a) * 5.5, y + 8 + Math.sin(a) * 5.5); g.lineTo(x + 9 + Math.cos(a) * 8, y + 8 + Math.sin(a) * 8); g.stroke(); }
  // grass
  g.strokeStyle = '#5aa24a'; g.lineWidth = 1;
  for (let i = 0; i < 22; i++) { const gx = x + 2 + i * 1.9; g.beginPath(); g.moveTo(gx, y + h - 2); g.lineTo(gx + rnd(-1, 1), y + h - rnd(4, 6)); g.stroke(); }
  // flower
  g.strokeStyle = '#3f8f3a'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 30, y + h - 3); g.lineTo(x + 30, y + 15); g.stroke();
  g.fillStyle = '#e8578a'; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.beginPath(); g.arc(x + 30 + Math.cos(a) * 2.8, y + 13 + Math.sin(a) * 2.8, 2, 0, TAU); g.fill(); }
  g.fillStyle = '#f5d142'; g.beginPath(); g.arc(x + 30, y + 13, 1.8, 0, TAU); g.fill();
  // a little hamster drawn by the child
  g.fillStyle = '#e7a256'; g.beginPath(); g.ellipse(x + 17, y + h - 6, 5, 3.4, 0, 0, TAU); g.fill();
  g.fillStyle = '#222'; g.beginPath(); g.arc(x + 20, y + h - 7, 0.5, 0, TAU); g.fill();
}
function drawOutlet(g) {
  const x = NIGHT.x, y = NIGHT.y;
  g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(x - 3.2, y - 6.8, 7, 14);
  g.fillStyle = '#f4f1ea'; g.fillRect(x - 3.5, y - 7, 7, 14);
  g.fillStyle = '#7d776d'; g.fillRect(x - 1.2, y - 4.8, 0.4, 1.4); g.fillRect(x + 0.8, y - 4.8, 0.4, 1.4);
  // the night light plug (body; the glow is live)
  g.fillStyle = rgrad(g, x - 0.5, y + 1, 0.3, 3.2, [[0, '#fff6dc'], [1, '#f1d7a0']]);
  g.beginPath(); g.ellipse(x, y + 2.2, 2.8, 3.2, 0, 0, TAU); g.fill();
}
function drawToyCorner(g) {
  // woven toy basket
  const x0 = 668, x1 = 718, z0 = 33, z1 = 53, hb = -22;
  box(g, x0, x1, hb, 0, z0, z1, '#c79a63', '#a77d4c', '#3a2a1c');
  const [ax, ay] = P(x0, hb, z0), [bx] = P(x1, hb, z0);
  g.strokeStyle = 'rgba(90,60,30,0.45)'; g.lineWidth = 0.5;
  for (let yy = ay + 2; yy < ay - hb; yy += 2.2) { g.beginPath(); g.moveTo(ax, yy); g.lineTo(bx, yy); g.stroke(); }
  for (let xx = ax + 2; xx < bx; xx += 3) { g.beginPath(); g.moveTo(xx, ay); g.lineTo(xx, ay - hb); g.stroke(); }
  // toys peeking out
  g.fillStyle = '#e0594f'; g.beginPath(); g.arc(ax + 12, ay - 1, 5, Math.PI, TAU); g.fill();
  g.fillStyle = '#4f8fd8'; g.fillRect(ax + 22, ay - 7, 6, 7);
  g.fillStyle = '#f3c74a'; g.fillRect(ax + 30, ay - 5, 5, 5);
  // teddy bear sitting beside it
  const [tx, ty] = P(740, 0, 42);
  const fur = (cx, cy, rx, ry, c1, c2) => { g.fillStyle = rgrad(g, cx - rx * 0.3, cy - ry * 0.35, 0.5, Math.max(rx, ry) * 1.1, [[0, c1], [1, c2]]); g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU); g.fill(); };
  fur(tx - 6, ty - 3, 4.5, 3.2, '#b88350', '#7d5230');
  fur(tx + 6, ty - 3, 4.5, 3.2, '#b88350', '#7d5230');
  fur(tx, ty - 11, 9, 10, '#c08b55', '#7a4f2c');
  fur(tx - 9, ty - 13, 3, 6, '#b88350', '#7d5230');
  fur(tx + 9, ty - 13, 3, 6, '#b88350', '#7d5230');
  fur(tx, ty - 27, 8, 7.4, '#c99460', '#81552f');
  fur(tx - 6.5, ty - 33, 2.8, 2.8, '#b98551', '#7a4f2c'); fur(tx + 6.5, ty - 33, 2.8, 2.8, '#b98551', '#7a4f2c');
  fur(tx, ty - 24.5, 3.6, 2.8, '#ead2b0', '#c9a67c');
  g.fillStyle = '#1b1210'; g.beginPath(); g.arc(tx - 3, ty - 28.5, 0.9, 0, TAU); g.arc(tx + 3, ty - 28.5, 0.9, 0, TAU); g.fill();
  g.beginPath(); g.ellipse(tx, ty - 25.6, 1.2, 0.8, 0, 0, TAU); g.fill();
  fur(tx - 6, ty - 1.5, 2.2, 1.6, '#ead2b0', '#c9a67c'); fur(tx + 6, ty - 1.5, 2.2, 1.6, '#ead2b0', '#c9a67c');
}

function makeCurtain() {
  // a soft drape (rendered once, swayed by horizontal slicing)
  const pw = 8, wcm = 46, hcm = 212;
  const c = document.createElement('canvas'); c.width = wcm * pw; c.height = hcm * pw;
  const g = c.getContext('2d'); g.scale(pw, pw);
  for (let x = 0; x < wcm; x += 0.25) {
    const f = Math.sin(x / wcm * Math.PI * 7.5);
    const l = 0.72 + 0.22 * f + 0.06 * Math.sin(x * 3.1);
    const r = 214 * l, gg = 196 * l, b = 168 * l;
    g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`; g.fillRect(x, 0, 0.3, hcm);
  }
  // hem + rail shadow
  g.fillStyle = lgrad(g, 0, 0, 0, 10, [[0, 'rgba(0,0,0,0.35)'], [1, 'rgba(0,0,0,0)']]); g.fillRect(0, 0, wcm, 10);
  g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, hcm - 4, wcm, 1);
  g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(0, hcm - 2.5, wcm, 2.5);
  curtainImg = c; curtainImg.wcm = wcm; curtainImg.hcm = hcm;
}

// ================================================================ live scene drawing
function drawCurtains(g) {
  const C = curtainImg; if (!C) return;
  const top = WDY - 212, rows = 36, rh = C.hcm / rows;
  [[118 + WDX, 1], [324 + WDX, -1]].forEach(([x, side], ci) => {
    for (let i = 0; i < rows; i++) {
      const f = i / rows;
      const sway = (Math.sin(T * 0.7 + ci * 2 + f * 2.2) * 0.8 + CURT.imp * Math.sin(T * 3.2 + f * 3) * 6 * (ci === 0 ? 1 : 0.8)) * f * f;
      g.drawImage(C, 0, i * rh * 8, C.wcm * 8, rh * 8 + 1, x + sway, top + i * rh, C.wcm, rh + 0.15);
    }
  });
  // rail
  g.fillStyle = '#9d8f7a'; g.fillRect(110 + WDX, WDY - 214, 270, 2.2);
}
function drawClockHands(g) {
  const d = new Date(); const s = d.getSeconds(), m = d.getMinutes() + s / 60, hr = (d.getHours() % 12) + m / 60;
  const { x, y, r } = CLOCK;
  const hand = (a, l, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - Math.sin(a) * l * -0.15, y + Math.cos(a) * l * 0.15); g.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l); g.stroke(); };
  hand(hr / 12 * TAU, r * 0.5, 1.1, '#2e2722');
  hand(m / 60 * TAU, r * 0.75, 0.8, '#2e2722');
  hand(s / 60 * TAU, r * 0.82, 0.3, '#c0392b');
  g.fillStyle = '#2e2722'; g.beginPath(); g.arc(x, y, 0.8, 0, TAU); g.fill();
  if (s !== drawClockHands.last) { drawClockHands.last = s; if (introDone) SFX.tick(); }
}
function drawFloor(g, vx0, vx1) {
  const tw = 2048 / 14, th = 42, y0 = WDY;
  const start = Math.floor((vx0 - 1) / tw) * tw;
  for (let x = start; x < vx1 + 1; x += tw) g.drawImage(IMG.floor, x, y0, tw + 0.08, th);
  g.fillStyle = '#5a3d27'; g.fillRect(vx0 - 2, y0 + th - 0.1, vx1 - vx0 + 4, 60);
  // depth shading
  g.fillStyle = lgrad(g, 0, y0, 0, y0 + 40, [[0, 'rgba(15,10,25,0.5)'], [0.25, 'rgba(15,10,25,0.12)'], [0.6, 'rgba(15,10,25,0)'], [1, 'rgba(15,10,25,0.35)']]);
  g.fillRect(vx0 - 2, y0, vx1 - vx0 + 4, 60);
  g.fillStyle = lgrad(g, 0, y0, 0, y0 + 3, [[0, 'rgba(20,10,10,0.4)'], [1, 'rgba(20,10,10,0)']]);
  g.fillRect(vx0 - 2, y0, vx1 - vx0 + 4, 3);
  // room side walls on the floor plane
  g.fillStyle = '#2a2230';
  poly(g, [P(ROOM_L, 0, WALL_Z), P(ROOM_L - 200, 0, WALL_Z), P(ROOM_L - 200, 0, -80), P(ROOM_L, 0, -80)]); g.fill();
  poly(g, [P(ROOM_R, 0, WALL_Z), P(ROOM_R + 200, 0, WALL_Z), P(ROOM_R + 200, 0, -80), P(ROOM_R, 0, -80)]); g.fill();
}
function drawRug(g) {
  const { x0, x1, z0, z1 } = RUG;
  shadowBlob(g, (P(x0, 0, z0)[0] + P(x1, 0, z1)[0]) / 2, 2, 95, 22, 0.18);
  topFace(g, x0, x1, -0.5, z0, z1);
  g.fillStyle = '#d9cbb4'; g.fill();
  if (rugPat) { g.save(); g.clip(); g.globalCompositeOperation = 'multiply'; g.fillStyle = rugPat; g.fillRect(P(x0, 0, z0)[0] - 30, P(0, -1, z1)[1], 230, 40); g.restore(); }
  // border stripes
  g.strokeStyle = 'rgba(80,100,140,0.55)'; g.lineWidth = 0.9;
  poly(g, [P(x0 + 6, -0.5, z0 + 5), P(x1 - 6, -0.5, z0 + 5), P(x1 - 6, -0.5, z1 - 5), P(x0 + 6, -0.5, z1 - 5)]); g.stroke();
  g.strokeStyle = 'rgba(190,120,90,0.5)'; g.lineWidth = 0.5;
  poly(g, [P(x0 + 9, -0.5, z0 + 8), P(x1 - 9, -0.5, z0 + 8), P(x1 - 9, -0.5, z1 - 8), P(x0 + 9, -0.5, z1 - 8)]); g.stroke();
  // front edge thickness
  g.fillStyle = '#b7a68b'; poly(g, [P(x0, -0.5, z0), P(x1, -0.5, z0), P(x1, 0, z0), P(x0, 0, z0)]); g.fill();
  // fringe
  g.strokeStyle = 'rgba(235,225,205,0.8)'; g.lineWidth = 0.18;
  for (let z = z0 + 1; z < z1; z += 0.9) {
    const a = P(x0, -0.4, z), b = P(x0 - 2.2, 0, z), c = P(x1, -0.4, z), d = P(x1 + 2.2, 0, z);
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.moveTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.stroke();
  }
}
function drawSeed(g, x, y, rot, v, s = 1) {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s);
  g.drawImage(IMG['seed' + v], -1.1, -0.58, 2.2, 1.16); g.restore();
}
function drawSeeds(g) {
  for (const s of seeds) {
    if (s.taken) continue;
    const [x, y] = P(s.x, 0, s.z);
    if (s.fly > 0) {
      const u = 1 - s.fly;
      const fx = lerp(s.fx, x, u), fy = lerp(s.fy, y - 0.3, u) - Math.sin(u * Math.PI) * 7;
      drawSeed(g, fx, fy, s.rot + u * 8, s.v);
      continue;
    }
    shadowBlob(g, x, y + 0.05, 1.0, 0.3, 0.35);
    drawSeed(g, x, y - 0.32, s.rot * 0.15 + (s.rot > 2 ? Math.PI : 0), s.v);
  }
}
function drawPile(g) {
  if (!pile.length) return;
  const c = P(12, CAGE.bed, 18.5); shadowBlob(g, c[0], c[1] + 0.2, 4 + Math.min(4, pile.length * 0.06), 1, 0.3);
  for (const p of pile) {
    const [x, y] = P(p.x, p.y, p.z);
    if (p.t < 1) {
      const u = easeOut(p.t);
      drawSeed(g, lerp(p.fx, x, u), lerp(p.fy, y, u) - Math.sin(u * Math.PI) * 3, p.rot + u * 6, p.v);
    } else drawSeed(g, x, y, p.rot, p.v);
  }
}

// ---------------- cage
function barStroke(g, w, a = 1) {
  g.lineCap = 'round';
}
function drawBarsVertical(g, pts, w, col, hl) {
  g.strokeStyle = col; g.lineWidth = w; g.beginPath();
  for (const [a, b] of pts) { g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
  g.stroke();
  if (hl) { g.strokeStyle = hl; g.lineWidth = w * 0.35; g.beginPath(); for (const [a, b] of pts) { g.moveTo(a[0] - w * 0.18, a[1]); g.lineTo(b[0] - w * 0.18, b[1]); } g.stroke(); }
}
function drawCageBack(g) {
  const C = CAGE;
  // contact shadow
  const sc = P(31, 0, 15); shadowBlob(g, sc[0] + 2, sc[1] - 1, 48, 12, 0.35);
  // back & left bars
  const back = FRONT_BARS.map(x => [P(x, C.rim, C.z1), P(x, C.top, C.z1)]);
  drawBarsVertical(g, back, 0.22, 'rgba(205,205,200,0.75)');
  const left = SIDE_BARS.map(z => [P(0, C.rim, z), P(0, C.top, z)]);
  drawBarsVertical(g, left, 0.22, 'rgba(205,205,200,0.75)');
  // tray (inner walls)
  g.fillStyle = '#8fc2b4'; sideFace(g, 0, C.rim, 0, C.z0, C.z1); g.fill();
  g.fillStyle = '#9fd0c1'; quad(g, 0, C.x1, C.rim, 0, C.z1); g.fill();
  // bedding surface (textured top)
  const a = P(0, C.bed, C.z1), b = P(C.x1, C.bed, C.z1), d = P(0, C.bed, C.z0);
  g.save(); poly(g, [a, b, P(C.x1, C.bed, C.z0), d]); g.clip();
  g.fillStyle = '#d8c6a2'; g.fill();
  const im = IMG.bedding;
  if (im.width) {
    g.save();
    g.transform((b[0] - a[0]) / im.width, 0, (d[0] - a[0]) / im.height, (d[1] - a[1]) / im.height, a[0], a[1]);
    g.drawImage(im, 0, -6); g.restore();
  }
  g.fillStyle = lgrad(g, 0, a[1], 0, d[1], [[0, 'rgba(20,15,10,0.35)'], [1, 'rgba(20,15,10,0)']]); g.fillRect(d[0] - 2, a[1], 80, d[1] - a[1]);
  g.restore();
  // water bottle on the back bars
  const [wx, wy] = P(27, -31, C.z1 - 0.5);
  g.fillStyle = 'rgba(190,220,240,0.35)'; g.beginPath(); g.roundRect ? g.roundRect(wx - 2.6, wy, 5.2, 15, 2) : g.rect(wx - 2.6, wy, 5.2, 15); g.fill();
  g.fillStyle = 'rgba(120,170,220,0.45)'; g.fillRect(wx - 2.3, wy + 5, 4.6, 9.6);
  g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(wx - 1.8, wy + 1, 0.6, 13);
  g.fillStyle = '#9aa1a8'; g.fillRect(wx - 0.5, wy + 15, 1, 6.5);
  g.fillStyle = '#5b6d84'; g.fillRect(wx - 2, wy - 1.2, 4, 1.6);
  // wooden house
  drawHouse(g);
}
function drawHouse(g) {
  const x0 = 2.5, x1 = 22, z0 = 19, z1 = 31.5, y0 = -14, yb = CAGE.bed;
  const wood = '#c79b6b', woodS = '#a37a50', woodT = '#d9b285';
  shadowBlob(g, P(12, yb, 22)[0], P(12, yb, 22)[1], 13, 3, 0.35);
  box(g, x0, x1, y0, yb, z0, z1, wood, woodS, woodT);
  // roof (slanted top boards)
  const r0 = P(x0 - 1, y0, z0 - 1), r1 = P(x1 + 1, y0, z0 - 1), r2 = P(x1 + 1, y0 - 2.8, (z0 + z1) / 2), r3 = P(x0 - 1, y0 - 2.8, (z0 + z1) / 2);
  g.fillStyle = '#b8895a'; poly(g, [r0, r1, r2, r3]); g.fill();
  const r4 = P(x1 + 1, y0, z1 + 1), r5 = P(x0 - 1, y0, z1 + 1);
  g.fillStyle = '#9c7048'; poly(g, [r3, r2, r4, r5]); g.fill();
  g.fillStyle = '#8a6240'; poly(g, [r1, r2, r4, P(x1 + 1, y0, z1)]); g.fill();
  // wood grain lines
  g.strokeStyle = 'rgba(110,70,40,0.25)'; g.lineWidth = 0.15;
  for (let k = 0; k < 6; k++) { const a = P(x0, y0 + 1.5 + k * 1.8, z0), b = P(x1, y0 + 1.5 + k * 1.8, z0); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
  // entrance hole
  const [hx, hy] = P(11.5, yb - 4.4, z0);
  g.fillStyle = rgrad(g, hx, hy, 0.5, 4.2, [[0, '#120b07'], [1, '#3a2515']]);
  g.beginPath(); g.ellipse(hx, hy, 3.6, 4.2, 0, Math.PI, 0); g.lineTo(hx + 3.6, yb + (hy - (yb - 4.4))); g.lineTo(hx - 3.6, yb + (hy - (yb - 4.4))); g.fill();
  // bedding tufts at the door
  g.fillStyle = 'rgba(230,214,180,0.9)';
  for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(hx - 3 + i, P(0, yb, z0)[1] - 0.2, 1, 0.5, rnd(-0.5, 0.5), 0, TAU); g.fill(); }
}
function drawWheel(g, part) {
  const Wl = WHEEL;
  const cf = P(Wl.x, Wl.y, Wl.zf), cb = P(Wl.x, Wl.y, Wl.zb);
  if (part === 'back') {
    // stand
    const sb = P(Wl.x, CAGE.bed, Wl.zb + 0.5);
    g.fillStyle = '#9ab7cf'; g.fillRect(sb[0] - 0.8, cb[1], 1.6, sb[1] - cb[1]);
    g.fillStyle = '#86a6c0'; g.fillRect(sb[0] - 4.5, sb[1] - 1, 9, 1.2);
    // back plate
    g.fillStyle = rgrad(g, cb[0] - 3, cb[1] - 3, 1, Wl.r, [[0, 'rgba(190,215,235,0.55)'], [1, 'rgba(150,185,215,0.6)']]);
    g.beginPath(); g.arc(cb[0], cb[1], Wl.r + 0.3, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 0.3;
    for (let i = 0; i < 6; i++) { const a = Wl.ang + i / 6 * TAU; g.beginPath(); g.moveTo(cb[0], cb[1]); g.lineTo(cb[0] + Math.cos(a) * Wl.r, cb[1] + Math.sin(a) * Wl.r); g.stroke(); }
    // rungs
    g.lineCap = 'butt';
    for (let i = 0; i < 40; i++) {
      const a = Wl.ang + i / 40 * TAU, ca = Math.cos(a) * Wl.r, sa_ = Math.sin(a) * Wl.r;
      g.strokeStyle = sa_ > 0 ? 'rgba(120,150,185,0.85)' : 'rgba(170,195,220,0.8)'; g.lineWidth = 0.45;
      g.beginPath(); g.moveTo(cb[0] + ca, cb[1] + sa_); g.lineTo(cf[0] + ca, cf[1] + sa_); g.stroke();
    }
  } else {
    g.strokeStyle = 'rgba(175,205,230,0.95)'; g.lineWidth = 0.8;
    g.beginPath(); g.arc(cf[0], cf[1], Wl.r, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 0.25;
    g.beginPath(); g.arc(cf[0], cf[1], Wl.r - 0.2, Math.PI * 1.05, Math.PI * 1.6); g.stroke();
  }
}
function drawCageSideBars(g, near, hz) {
  const C = CAGE;
  const pts = [];
  for (const z of SIDE_BARS) if (near ? z < hz : z >= hz) pts.push([P(C.x1, C.rim, z), P(C.x1, C.top, z)]);
  drawBarsVertical(g, pts, 0.24, 'rgba(232,232,226,0.95)', 'rgba(255,255,255,0.6)');
  if (!near) {
    g.strokeStyle = 'rgba(236,236,230,0.95)'; g.lineWidth = 0.38; g.lineCap = 'round';
    const z0 = clamp(hz, C.z0, C.z1);
    for (const y of [C.rim, C.top, (C.rim + C.top) / 2]) { const a = P(C.x1, y, z0), b = P(C.x1, y, C.z1); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
  }
  // tray right side
  g.fillStyle = near ? '#8cc0b2' : '#84b6a8';
  if (near) sideFace(g, C.x1, C.rim, 0, C.z0, Math.min(hz, C.z1)); else sideFace(g, C.x1, C.rim, 0, Math.max(hz, C.z0), C.z1);
  g.fill();
}
function drawCageFront(g) {
  const C = CAGE;
  // tray front (opaque plastic)
  g.fillStyle = lgrad(g, 0, P(0, C.rim, C.z0)[1], 0, P(0, 0, C.z0)[1], [[0, '#c7eadf'], [0.3, '#a8d6c8'], [1, '#86b9aa']]);
  quad(g, 0, C.x1, C.rim, 0, C.z0); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.5)'; { const a = P(0, C.rim, C.z0), b = P(C.x1, C.rim, C.z0); g.fillRect(a[0], a[1], b[0] - a[0], 0.3); }
  // front bars: close to the camera -> slightly soft
  const z = zoom();
  const soft = clamp((z - 12) / 18, 0, 1);
  const fb = FRONT_BARS.map(x => [P(x, C.rim, C.z0), P(x, C.top, C.z0)]);
  if (soft > 0) drawBarsVertical(g, fb, 0.55, `rgba(235,235,230,${0.12 * soft})`);
  drawBarsVertical(g, fb, 0.22, `rgba(236,236,230,${0.9 - 0.45 * soft})`, `rgba(255,255,255,${0.55 - 0.3 * soft})`);
  // rims and top grid
  g.strokeStyle = 'rgba(236,236,230,0.95)'; g.lineWidth = 0.38; g.lineCap = 'round';
  const hz = clamp(HAM.z, C.z0, C.z1);
  const rim = (y) => { const a = P(0, y, C.z0), b = P(C.x1, y, C.z0), c = P(C.x1, y, hz), d = P(0, y, C.z1); g.beginPath(); g.moveTo(d[0], d[1]); g.lineTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.stroke(); };
  rim(C.rim); rim(C.top); rim((C.rim + C.top) / 2);
  g.lineWidth = 0.18; g.strokeStyle = 'rgba(225,225,220,0.7)';
  g.beginPath();
  for (const x of FRONT_BARS) { const a = P(x, C.top, C.z0), b = P(x, C.top, C.z1); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
  for (const zz of SIDE_BARS) { const a = P(0, C.top, zz), b = P(C.x1, C.top, zz); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
  g.stroke();
  // carry handle
  const h0 = P(24, C.top, 15), h1 = P(38, C.top, 15);
  g.strokeStyle = '#7bb3a3'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(h0[0], h0[1]); g.quadraticCurveTo((h0[0] + h1[0]) / 2, h0[1] - 6, h1[0], h1[1]); g.stroke();
}

// ---------------- paper tube
function tubeGeo() {
  const r = TUBE.r, yc = -r, phi = Math.atan(OY);
  const pt = (x, th) => [x + r * Math.cos(th) * OX, yc + r * Math.sin(th) - r * Math.cos(th) * OY];
  return { r, yc, pt, top: phi - Math.PI / 2, bot: phi + Math.PI / 2 };
}
function tubeXf(g) {
  const cx = (TUBE.x0 + TUBE.x1) / 2;
  g.translate(cx + TUBE.off, 0); g.rotate(TUBE.rot * 0.02); g.translate(-cx, 0);
}
function drawTubeBack(g) {
  const G = tubeGeo();
  shadowBlob(g, (TUBE.x0 + TUBE.x1) / 2 + TUBE.off, 0.3, 16, 2, 0.4);
  g.save(); tubeXf(g);
  // inside of the right opening (visible)
  g.beginPath();
  for (let i = 0; i <= 40; i++) { const p = G.pt(TUBE.x1, i / 40 * TAU); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }
  g.closePath();
  const c = G.pt(TUBE.x1, 0);
  g.fillStyle = rgrad(g, c[0] - 1.6, G.yc, 0.2, G.r * 1.3, [[0, '#100905'], [0.7, '#2e1f12'], [1, '#5a4028']]); g.fill();
  g.restore();
}
function drawTubeFront(g) {
  const G = tubeGeo();
  g.save(); tubeXf(g);
  g.beginPath();
  const N = 24;
  for (let i = 0; i <= N; i++) { const th = G.top - i / N * Math.PI; const p = G.pt(TUBE.x1, th); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }
  for (let i = 0; i <= N; i++) { const th = G.bot + i / N * Math.PI; const p = G.pt(TUBE.x0, th); g.lineTo(p[0], p[1]); }
  g.closePath();
  const yt = G.yc - G.r * 1.06, yb2 = G.yc + G.r * 1.06;
  g.fillStyle = lgrad(g, 0, yt, 0, yb2, [[0, '#c9a678'], [0.25, '#e2c398'], [0.55, '#c29a68'], [1, '#7d5c3a']]);
  g.fill();
  g.save(); g.clip();
  g.strokeStyle = 'rgba(110,80,45,0.4)'; g.lineWidth = 0.12;
  for (let x = TUBE.x0 - 6; x < TUBE.x1 + 4; x += 4.2) { g.beginPath(); g.moveTo(x, yt); g.lineTo(x + 3.2, yb2); g.stroke(); }
  g.restore();
  // rim of the opening
  g.strokeStyle = '#e8cfa6'; g.lineWidth = 0.25;
  g.beginPath(); for (let i = 0; i <= 40; i++) { const p = G.pt(TUBE.x1, i / 40 * TAU); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } g.stroke();
  g.restore();
}

// ---------------- sofa
function drawSofaBack(g) {
  const S = SOFA;
  // dark floor under the sofa
  g.fillStyle = 'rgba(10,8,18,0.45)';
  poly(g, [P(S.x0, 0, S.z0), P(S.x1, 0, S.z0), P(S.x1, 0, S.z1), P(S.x0, 0, S.z1)]); g.fill();
  shadowBlob(g, P((S.x0 + S.x1) / 2, 0, 30)[0], P(0, 0, 30)[1], 95, 14, 0.4);
  legs(g, S.z1 - 2.5);
}
function legs(g, z) {
  const S = SOFA;
  for (const x of [S.x0 + 5, S.x1 - 5]) {
    const a = P(x - 1.3, -S.leg, z), b = P(x + 1.3, -S.leg, z), c = P(x + 0.7, 0, z), d = P(x - 0.7, 0, z);
    g.fillStyle = lgrad(g, a[0], 0, b[0], 0, [[0, '#6e4a2c'], [0.4, '#a77b50'], [1, '#5a3b22']]); poly(g, [a, b, c, d]); g.fill();
  }
}
function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f) | 0, g2 = Math.min(255, ((n >> 8) & 255) * f) | 0, b = Math.min(255, (n & 255) * f) | 0;
  return `rgb(${r},${g2},${b})`;
}
function fabricFront(g, x0, x1, y0, y1, z, col) {
  const a = P(x0, y0, z), b = P(x0, y1, z);
  g.fillStyle = lgrad(g, 0, a[1], 0, b[1], [[0, shadeHex(col, 1.18)], [0.12, shadeHex(col, 1.02)], [0.75, col], [1, shadeHex(col, 0.72)]]);
  quad(g, x0, x1, y0, y1, z); g.fill();
  // rounded vertical edges
  const xa = a[0], xb = P(x1, y0, z)[0];
  g.fillStyle = lgrad(g, xa, 0, xb, 0, [[0, 'rgba(0,0,0,0.25)'], [Math.min(0.5, 2.5 / (xb - xa)), 'rgba(0,0,0,0)'], [Math.max(0.5, 1 - 2.5 / (xb - xa)), 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.3)']]);
  quad(g, x0, x1, y0, y1, z); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 0.35;
  const c = P(x1, y0, z); g.beginPath(); g.moveTo(a[0] + 0.6, a[1] + 0.3); g.lineTo(c[0] - 0.6, c[1] + 0.3); g.stroke();
}
function fabricTop(g, x0, x1, y, z0, z1, col) {
  topFace(g, x0, x1, y, z0, z1);
  const a = P(x0, y, z0), b = P(x0, y, z1);
  g.fillStyle = lgrad(g, 0, a[1], 0, b[1], [[0, shadeHex(col, 1.12)], [1, shadeHex(col, 0.9)]]); g.fill();
}
function fabricSide(g, x, y0, y1, z0, z1, col) {
  sideFace(g, x, y0, y1, z0, z1);
  const a = P(x, y0, z0), b = P(x, y0, z1);
  g.fillStyle = lgrad(g, a[0], 0, b[0], 0, [[0, shadeHex(col, 0.85)], [1, shadeHex(col, 0.62)]]); g.fill();
}
function drawSofaFront(g) {
  const S = SOFA, L = -S.leg;
  // shade over whatever is under the sofa
  const a = P(S.x0, 0, S.z0), b = P(S.x1, L, S.z0);
  g.fillStyle = lgrad(g, a[0], 0, b[0], 0, [[0, 'rgba(8,6,16,0)'], [0.06, 'rgba(8,6,16,0.38)'], [0.94, 'rgba(8,6,16,0.38)'], [1, 'rgba(8,6,16,0)']]);
  g.fillRect(a[0] - 1, b[1], b[0] - a[0] + 2, a[1] - b[1] + 1);
  legs(g, S.z0 + 2);
  const fab = '#7d8c6f';
  // back cushion
  fabricSide(g, S.x1 - 14, -80, -38, 40, S.z1, '#87967a');
  fabricTop(g, S.x0 + 14, S.x1 - 14, -80, 40, S.z1, '#97a68a');
  fabricFront(g, S.x0 + 14, S.x1 - 14, -80, -38, 40, '#87967a');
  // base frame / seat box
  fabricSide(g, S.x1, -38, L, S.z0, S.z1, fab);
  fabricFront(g, S.x0, S.x1, -38, L, S.z0, fab);
  g.fillStyle = 'rgba(0,0,0,0.3)'; quad(g, S.x0, S.x1, L - 1.2, L, S.z0); g.fill();
  g.strokeStyle = 'rgba(30,35,25,0.35)'; g.lineWidth = 0.3;
  for (const x of [S.x0 + 15, (S.x0 + S.x1) / 2, S.x1 - 15]) { const p0 = P(x, -37.5, S.z0), p1 = P(x, L - 1.2, S.z0); g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke(); }
  g.strokeStyle = 'rgba(255,255,240,0.12)'; g.lineWidth = 0.4;
  { const p0 = P(S.x0 + 1, L - 2.2, S.z0), p1 = P(S.x1 - 1, L - 2.2, S.z0); g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke(); }
  // seat cushions
  for (const [c0, c1] of [[S.x0 + 15, (S.x0 + S.x1) / 2], [(S.x0 + S.x1) / 2, S.x1 - 15]]) {
    fabricTop(g, c0 + 0.3, c1 - 0.3, -46, S.z0 - 1, 41, '#95a488');
    fabricFront(g, c0 + 0.3, c1 - 0.3, -46, -38, S.z0 - 1, '#88977b');
  }
  // arms
  for (const ax of [S.x0, S.x1 - 15]) {
    fabricSide(g, ax + 15, -58, -38, S.z0, S.z1, '#738263');
    fabricTop(g, ax, ax + 15, -58, S.z0, S.z1, '#8a997c');
    fabricFront(g, ax, ax + 15, -58, -38, S.z0, '#738263');
  }
  // fabric texture
  if (fabricPat) {
    g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = fabricPat;
    poly(g, [P(S.x0, -80, S.z0), P(S.x1, -80, S.z0), P(S.x1 + 30, -80, S.z1), P(S.x1 + 30, L, S.z1), P(S.x1, L, S.z0), P(S.x0, L, S.z0)]);
    g.fill(); g.restore();
  }
}

// ---------------- TV board
function drawBoardBack(g) {
  const B = BOARD;
  shadowBlob(g, P((B.x0 + B.x1) / 2, 0, 30)[0], P(0, 0, 30)[1], 60, 12, 0.45);
  g.fillStyle = 'rgba(8,6,14,0.55)';
  poly(g, [P(B.x0, 0, B.z0), P(B.x1, 0, B.z0), P(B.x1, 0, B.z1), P(B.x0, 0, B.z1)]); g.fill();
}
function drawBoardFront(g) {
  const B = BOARD, gap = -B.gap;
  // darkness in the gap (over the hamster)
  const fa = P(B.x0, 0, B.z0), fb = P(B.x1, gap, B.z0);
  g.fillStyle = 'rgba(6,4,12,0.5)'; g.fillRect(fa[0], fb[1], fb[0] - fa[0], fa[1] - fb[1]);
  // feet
  for (const x of [B.x0 + 2, B.x1 - 4]) box(g, x, x + 2, gap, 0, B.z0 + 1, B.z0 + 3, '#2d2018', '#241a13', '#3a2a1f');
  // cabinet body
  box(g, B.x0, B.x1, B.top, gap, B.z0, B.z1, '#6b4a31', '#523823', '#80593b');
  // grain
  g.strokeStyle = 'rgba(40,25,15,0.25)'; g.lineWidth = 0.15;
  for (let k = 1; k < 12; k++) { const y = lerp(B.top, gap, k / 12); const a = P(B.x0, y + rnd(-0.2, 0.2), B.z0), b = P(B.x1, y, B.z0); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
  // doors and handles
  g.strokeStyle = 'rgba(30,18,10,0.6)'; g.lineWidth = 0.25;
  for (const [d0, d1] of [[B.x0 + 1.5, (B.x0 + B.x1) / 2 - 0.4], [(B.x0 + B.x1) / 2 + 0.4, B.x1 - 1.5]]) {
    quad(g, d0, d1, B.top + 1.5, gap - 1.5, B.z0); g.stroke();
  }
  g.fillStyle = '#c9b38a';
  for (const x of [(B.x0 + B.x1) / 2 - 4, (B.x0 + B.x1) / 2 + 3]) { const p = P(x, (B.top + gap) / 2, B.z0); g.fillRect(p[0], p[1] - 3, 1, 6); }
  g.fillStyle = 'rgba(255,255,255,0.12)'; { const a = P(B.x0, B.top, B.z0), b = P(B.x1, B.top, B.z0); g.fillRect(a[0], a[1], b[0] - a[0], 0.4); }
  // TV
  const tx0 = 576, tx1 = 644, tz = 34;
  box(g, 598, 622, B.top - 1.5, B.top, 28, 40, '#26262b', '#1b1b1f', '#33333a');
  box(g, 607, 613, B.top - 7, B.top - 1.5, 33, 35, '#222226', '#18181b', '#2c2c31');
  const a = P(tx0, B.top - 46, tz), b = P(tx1, B.top - 6, tz);
  g.fillStyle = '#16161a'; g.fillRect(a[0] - 0.8, a[1] - 0.8, b[0] - a[0] + 1.6, b[1] - a[1] + 1.6);
  g.fillStyle = lgrad(g, a[0], a[1], b[0], b[1], [[0, '#1d2230'], [0.45, '#0b0c12'], [1, '#14161e']]); g.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
  g.fillStyle = 'rgba(150,170,220,0.08)'; g.beginPath(); g.moveTo(a[0] + 6, a[1]); g.lineTo(a[0] + 22, a[1]); g.lineTo(a[0] + 8, b[1]); g.lineTo(a[0] - 8 < a[0] ? a[0] : a[0], b[1]); g.fill();
}

// ---------------- bag of hamster food
function drawBag(g) {
  const [bx, by] = P(BAG.x, 0, BAG.z);
  shadowBlob(g, bx + BAG.tip * 6, by + 0.3, 9 + BAG.tip * 6, 2, 0.4);
  g.save(); g.translate(bx + 6, by);
  g.rotate(BAG.tip * 1.42 + BAG.wob * 0.04);
  g.translate(-6, 0);
  // bag body (paper)
  const w = 12, h = 19;
  g.fillStyle = lgrad(g, 0, 0, w, 0, [[0, '#b38a55'], [0.3, '#d7b07a'], [0.8, '#c99f68'], [1, '#9c7444']]);
  g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w - 0.4, -h); g.lineTo(0.4, -h); g.closePath(); g.fill();
  // folded top
  g.fillStyle = '#b8915c'; g.beginPath(); g.moveTo(0.4, -h); g.lineTo(w - 0.4, -h); g.lineTo(w - 1, -h - 2.2); g.lineTo(1, -h - 2.2); g.fill();
  g.fillStyle = '#3a2a19'; g.beginPath(); g.ellipse(w / 2, -h - 2.2, 4.6, 0.7, 0, 0, TAU); g.fill();
  // printed sunflower label (no letters)
  const lx = w / 2, ly = -h * 0.52;
  g.fillStyle = '#f7efd8'; g.beginPath(); g.ellipse(lx, ly, 4.4, 5, 0, 0, TAU); g.fill();
  g.fillStyle = '#f2b52c';
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; g.beginPath(); g.ellipse(lx + Math.cos(a) * 2.4, ly + Math.sin(a) * 2.4, 1.3, 0.6, a, 0, TAU); g.fill(); }
  g.fillStyle = '#5a3a1a'; g.beginPath(); g.arc(lx, ly, 1.5, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(2, -h + 1, 1, h - 2);
  g.restore();
}

// ---------------- ball
function drawBall(g) {
  const [x, y] = P(BALL.x, 0, BALL.z);
  const r = BALL.r;
  shadowBlob(g, x + 0.8, y + 0.2, r * 1.2, r * 0.32, 0.45);
  const cy = y - r - BALL.bounce;
  g.save(); g.translate(x, cy);
  g.beginPath(); g.arc(0, 0, r, 0, TAU); g.save(); g.clip();
  g.fillStyle = '#d9483b'; g.fillRect(-r, -r, 2 * r, 2 * r);
  g.rotate(BALL.rot);
  g.fillStyle = '#f4c542'; g.fillRect(-r, -0.9, 2 * r, 1.8);
  g.fillStyle = '#3d7fd0'; g.fillRect(-0.8, -r, 1.6, 2 * r);
  g.restore();
  g.fillStyle = rgrad(g, -r * 0.35, -r * 0.4, r * 0.05, r * 1.15, [[0, 'rgba(255,255,255,0.45)'], [0.35, 'rgba(255,255,255,0)'], [0.75, 'rgba(0,0,0,0.1)'], [1, 'rgba(0,0,0,0.45)']]);
  g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
  g.restore();
}

// ================================================================ hamster rendering
let farFootH = null, farFootF = null, farEar = null;
const slk = new Float32Array(NS);           // per-slice amount of "combed flat" coat
const saB = new Float32Array(NS + 1), sbB = new Float32Array(NS + 1);   // deformation at slice boundaries
function breathWave(p) { return (Math.sin(p) + 0.25 * Math.sin(2 * p - 0.6)) / 1.1; }
function flankW(x) { return Math.exp(-(((x - 315) / 105) ** 2)); }
function coatMask(x) { return ss(95, 165, x) * (1 - ss(390, 468, x)); }
function buildMap(h, pinchLocal) {
  const s = h.stretch, fl = h.flat;
  sdx[0] = X0;
  const bw = breathWave(h.breath), ba = h.breathAmp;
  const sh = h.shake, shp = h.shakePh, puff = 0.06 * h.fluff;
  for (let i = 0; i < NS; i++) {
    const xm = X0 + (i + 0.5) * DXS;
    const dens = 1 + (s - 1) * wStretch(xm);
    sdx[i + 1] = sdx[i] + DXS * dens;
    const thin = Math.pow(Math.max(0.3, dens), -0.5);
    // breathing: the flank (ribs / belly) rises and falls, the rest of the torso a little
    let k = thin * fl * (1 + ba * bw * flankW(xm) + 0.006 * bw * torsoW(xm)) * (1 + puff * torsoW(xm));
    // shaking: a fast twisting ripple runs along the body
    const tw = sh * torsoW(xm + 40);
    if (sh > 0) k *= 1 + 0.08 * tw * Math.sin(shp - xm * 0.013);
    const dm = (sdx[i] + sdx[i + 1]) / 2;
    const pz = Math.exp(-(((dm - pinchLocal) / 44) ** 2));
    const p = 1 - h.pinch * pz;
    const c = GROUND - 150 * k;
    sa[i] = k * p; sb[i] = c + (GROUND * (1 - k) - c) * p;
    if (sh > 0) sb[i] += tw * 7 * Math.sin(shp + 1.3 - xm * 0.013);
    // the coat is pulled flat where the body is stretched, squashed or pinched
    const cm = coatMask(xm);
    slk[i] = clamp(Math.max((dens - 1) / 0.6, (1 - fl) / 0.4, h.pinch * 3.3 * Math.exp(-(((dm - pinchLocal) / 80) ** 2)), h.sleekMem) * cm, 0, 1);
  }
  for (let j = 0; j <= NS; j++) {
    const l = Math.max(0, j - 1), r = Math.min(NS - 1, j);
    saB[j] = (sa[l] + sa[r]) / 2; sbB[j] = (sb[l] + sb[r]) / 2;
  }
}
function drawSlices(g, img, base, alphaOf, ov = 1.2, stride = 1) {
  // draws the body layer slice by slice through the deformation (base = transform of body space).
  // Each slice is sheared so that the line of the back meets its neighbours exactly.
  const A = base.a, B = base.b, C = base.c, D = base.d, E = base.e, F = base.f;
  const ga = g.globalAlpha;
  for (let i = 0; i < NS; i += stride) {
    const a = alphaOf(i);
    if (a < 0.02) continue;
    const j = Math.min(NS, i + stride), wS = (j - i) * DXS;
    const xa = X0 + i * DXS, sx = (sdx[j] - sdx[i]) / wS;
    const yr = topY(xa + wS / 2), sc = (saB[i] + saB[j]) / 2;
    const yl = saB[i] * yr + sbB[i], yrr = saB[j] * yr + sbB[j];
    const sh = (yrr - yl) / wS, off = yl - sc * yr;
    const e = sdx[i] - xa * sx, f = off - sh * xa;
    g.setTransform(A * sx + C * sh, B * sx + D * sh, C * sc, D * sc, A * e + C * f + E, B * e + D * f + F);
    g.globalAlpha = Math.min(1, a);
    const o = typeof ov === 'function' ? ov(i) : ov;
    g.drawImage(img, xa, 0, wS + o, 480, xa, 0, wS + o, 480);
  }
  g.globalAlpha = ga; g.setTransform(base);
}
function mapX(x) {
  if (x <= X0) return x;
  if (x >= X1) return sdx[NS] + (x - X1);
  const f = (x - X0) / DXS, i = Math.floor(f);
  return sdx[i] + (sdx[i + 1] - sdx[i]) * (f - i);
}
function mapA(x) { return sa[clamp(Math.floor((x - X0) / DXS), 0, NS - 1)]; }
function mapY(x, y) { const i = clamp(Math.floor((x - X0) / DXS), 0, NS - 1); return sa[i] * y + sb[i]; }

// ruffled tufts: fixed random strands per bin; they lie flat (ruff 0) or stand up (ruff 1)
function topY(x) {
  const xs = [80, 120, 170, 250, 345, 420, 470, 520], ys = [330, 238, 190, 158, 153, 180, 196, 205];
  let i = 0; while (i < xs.length - 2 && x > xs[i + 1]) i++;
  return lerp(ys[i], ys[i + 1], clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1));
}
const TUFT = [], TUFT_T = [];
(function () {
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let b = 0; b < 22; b++) {
    const A = [], B = [];
    for (let k = 0; k < 20; k++) {
      const x = 80 + b * 20 + r() * 20, y = 388 + r() * 42;
      const gold = y < 396 && r() < 0.7;
      // standing angle: mostly forward / outward against the grain, less so near the floor
      const a = y > 418 ? -0.9 + r() * 1.2 : -2.4 + r() * 2.6;
      A.push({ x, y, a, len: (gold ? 6 : 8) + r() * (y > 418 ? 7 : 11), w: gold ? 2.2 + r() * 1.2 : 1.5 + r() * 1.3,
        col: gold ? (r() < 0.5 ? '#b06c30' : '#c98843') : (r() < 0.5 ? '#f4ece1' : '#ddd0bd'), bend: (r() - 0.5) * 0.8 });
    }
    for (let k = 0; k < 12; k++) {
      // on the line of the back: hairs that stick up out of the outline
      const x = 80 + b * 20 + r() * 20, y = topY(x) + 3 + r() * 7;
      B.push({ x, y, a: -2.3 + r() * 1.5, len: 7 + r() * 9, w: 1.2 + r() * 0.9, col: r() < 0.5 ? '#d9a05a' : '#eab872', bend: (r() - 0.5) * 0.8 });
    }
    TUFT.push(A); TUFT_T.push(B);
  }
})();
function drawTufts(g, bins, set, flatA) {
  g.lineCap = 'round';
  for (let b = 0; b < NB; b++) {
    const r = bins[b]; if (r < 0.02) continue;
    const e = Math.min(1, r * 1.4);
    g.globalAlpha = Math.min(1, r * 2.5);
    for (const t of set[b]) {
      const a = lerp(flatA, t.a, e), L = t.len * (0.45 + 0.55 * e);
      const x0 = mapX(t.x), y0 = mapY(t.x, t.y), sy = mapA(t.x);
      const dx = Math.cos(a) * L, dy = Math.sin(a) * L * Math.max(0.6, sy);
      g.strokeStyle = t.col; g.lineWidth = t.w;
      g.beginPath(); g.moveTo(x0, y0);
      g.quadraticCurveTo(x0 + dx * 0.5 - dy * t.bend * 0.3, y0 + dy * 0.5 + dx * t.bend * 0.3, x0 + dx, y0 + dy); g.stroke();
    }
  }
  g.globalAlpha = 1;
}

function drawPaw(g, x, y, rot, img, a = 1, s = 1) {
  g.save(); g.globalAlpha *= a; g.translate(x, y); g.rotate(rot); g.scale(s, s); g.drawImage(img, -35, -23); g.restore();
}
function drawHamster(g) {
  const h = HAM;
  if (!IMG.body.width) return;
  const pinchLocal = ANCH + (h.pinchW - h.x) * SPX * h.dir;
  buildMap(h, pinchLocal);
  const [sx, sy] = P(h.x, h.y, h.z);
  g.save();
  g.translate(sx, sy + h.bob);
  g.scale(h.dir / SPX, 1 / SPX);
  g.translate(-ANCH, -GROUND);
  const wa = h.walkAmt, ph = h.phase;
  // ground shadow
  {
    const cx = mapX(330), rx = (mapX(640) - 120) * 0.55 * (1 - 0.35 * h.rear);
    const lift = (h.y < -0.05 && !h.inCage && !h.inWheel) ? clamp(1 + h.y / 4, 0.3, 1) : 1;
    g.save(); g.translate(cx, GROUND - h.bob * SPX + 4); g.scale(1, 0.12);
    g.fillStyle = rgrad(g, 0, 0, 0, rx, [[0, `rgba(10,6,12,${0.55 * lift})`], [0.55, `rgba(10,6,12,${0.3 * lift})`], [1, 'rgba(10,6,12,0)']]);
    g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore();
  }
  // hind feet (stay on the ground even when rearing)
  const lift = (p) => Math.max(0, Math.cos(p)) * 9 * wa;
  const hx = mapX(256) - 256;
  g.drawImage(farFootH, HIND[0] + hx + 30 + Math.sin(ph + Math.PI) * 15 * wa, HIND[1] - 10 - lift(ph + Math.PI));
  g.drawImage(IMG.footH, HIND[0] + hx + Math.sin(ph) * 15 * wa, HIND[1] - lift(ph));
  if (h.rear > 0.001) { g.translate(250, GROUND); g.rotate(-h.rear * 1.05); g.translate(-250, -GROUND); }
  // front feet
  const pawUp = clamp(Math.max(h.groom, h.eat, h.rear * 1.4), 0, 1);
  const fxo = mapX(543) - 543;
  g.globalAlpha = 1 - pawUp;
  g.drawImage(farFootF, FRONT[0] + fxo + 26 + Math.sin(ph) * 12 * wa, FRONT[1] - 9 - lift(ph));
  g.drawImage(IMG.footF, FRONT[0] + fxo + Math.sin(ph + Math.PI) * 12 * wa, FRONT[1] - lift(ph + Math.PI));
  g.globalAlpha = 1;
  // body slices: fluffy coat, cross-faded to the combed-flat coat where it is pulled
  const bodyM = h._bodyM = g.getTransform();
  // opaque combed coat underneath where needed, the fluffy coat over it fading out
  // (the half-transparent fluffy slices do not overlap, or the overlap would show as stripes)
  if (IMG.sleek.width) { drawSlices(g, IMG.sleek, bodyM, i => slk[i] > 0.02 ? 1 : 0); drawSlices(g, IMG.body, bodyM, i => 1 - slk[i], i => slk[i] > 0.02 ? 0 : 1.2); }
  else drawSlices(g, IMG.body, bodyM, () => 1);
  // fur rubbed the wrong way (belly on the bars, back under the cabinet)
  drawTufts(g, h.ruff, TUFT, Math.PI - 0.3);
  drawTufts(g, h.ruffTop, TUFT_T, Math.PI + 0.12);
  // dangling paws when rearing (in front of the chest)
  if (h.rear > 0.05) {
    const px = mapX(500), py = mapY(500, 395);
    drawPaw(g, px + 18, py - 6, 1.15 * h.rear + 0.2, farFootF, h.rear);
    drawPaw(g, px + 4, py, 1.05 * h.rear + 0.2, IMG.footF, h.rear);
  }
  // ---- head (rigid, rotates about the neck)
  const nx = mapX(NECK[0]), ny = mapY(NECK[0], NECK[1]);
  const headCx = mapX(560);
  const hp = 1 - h.pinch * 0.55 * Math.exp(-(((headCx - pinchLocal) / 80) ** 2));
  const hsy = lerp(1, h.flat, 0.62) * hp * (1 + 0.01 * breathWave(h.breath));
  const hsx = 1 + (1 - hp) * 0.25;
  g.save();
  g.translate(nx + h.headDX, ny + h.headDY);
  const hr = h.headRot - h.lookUp + h.rear * 0.62 + h.headWob + 0.025 * Math.sin(T * 0.9) * (1 - wa)
    + h.shake * 0.16 * Math.sin(h.shakePh + Math.PI);
  g.rotate(hr);
  g.scale(hsx, hsy);
  g.translate(-NECK[0], -NECK[1]);
  // ears
  const earRot = -0.55 * h.earBack + (h.earPh !== undefined ? -Math.sin(h.earPh * Math.PI) * 0.35 : 0) + h.shake * 0.25 * Math.sin(h.shakePh * 1.3);
  const earS = clamp((h.flat - 0.42) / 0.45, 0.12, 1);
  g.save(); g.translate(EAR_FAR[0] + 60, EAR_FAR[1] + 116); g.rotate(earRot * 0.8); g.scale(1, earS); g.drawImage(farEar, -60, -116); g.restore();
  const tw = h.sniff * Math.sin(T * 46);
  // whiskers on the far side of the face (behind the head)
  drawWhiskers(g, tw, true);
  h._headM = g.getTransform();
  g.drawImage(IMG.head, 0, 0);
  // cheek pouch
  if (h.cheekVis > 0.01) {
    const cf = Math.min(1.3, h.cheekVis);
    const sc = 0.84 + 0.36 * cf;
    g.save(); g.globalAlpha = clamp(h.cheekVis * 4, 0, 1);
    g.translate(CHEEK_C[0] - 6 * cf, CHEEK_C[1] + 6 * cf); g.scale(sc * (1 + 0.04 * Math.sin(T * 8) * Math.min(1, Math.abs(h.cheekV))), sc);
    g.drawImage(IMG.cheek, CHEEK_POS[0] - CHEEK_C[0], CHEEK_POS[1] - CHEEK_C[1]); g.restore();
  }
  g.save(); g.translate(EAR[0] + 60, EAR[1] + 118); g.rotate(earRot); g.scale(1, earS); h._earM = g.getTransform(); g.drawImage(IMG.ear, -60, -118); g.restore();
  // nose (twitching)
  g.save(); g.translate(NOSE[0], NOSE[1]); g.translate(0, tw * 1.4); g.scale(1 + tw * 0.04, 1 - tw * 0.06);
  g.drawImage(IMG.nose, -22, -16); g.restore();
  // eye
  let open = h.eyeOpen;
  if (h.blinkPh !== undefined) open *= 1 - Math.sin(h.blinkPh * Math.PI) * 0.94;
  h.eyeOpen += (1 - h.eyeOpen) * DT * 2;
  h._eyeOpen = open;
  drawEye(g, open);
  // whiskers (near side)
  drawWhiskers(g, tw, false);
  // paws at the face (grooming / eating)
  const pg = h.groom, pe = h.eat;
  if (pg > 0.02 || pe > 0.02) {
    const gw = Math.sin(T * 14);
    const bx = lerp(600, 628, pe), by = lerp(392, 378, pe);
    const gx = bx + pg * (8 + gw * 10), gy = by - pg * (26 + gw * 14);
    if (h.holdSeed) { g.save(); g.translate(650, 362); g.rotate(1.2); g.drawImage(IMG.seed0, -32, -17, 64, 34); g.restore(); }
    drawPaw(g, gx + 14, gy - 4, -1.25 + pg * 0.3, farFootF, Math.max(pg, pe));
    drawPaw(g, gx, gy + 2 + pe * Math.sin(T * 20) * 3, -1.1 - pg * gw * 0.25, IMG.footF, Math.max(pg, pe));
  }
  g.restore(); // head
  g.restore();
}
function drawEye(g, open) {
  const [ex, ey, er] = EYE;
  g.save(); g.translate(ex, ey);
  HAM._eyeM = g.getTransform();
  // lid shadow ring
  g.fillStyle = 'rgba(60,35,20,0.35)'; g.beginPath(); g.ellipse(0, 0, er + 3, er + 2.5, 0, 0, TAU); g.fill();
  if (open > 0.08) {
    g.save(); g.scale(1, open);
    g.fillStyle = rgrad(g, -er * 0.3, -er * 0.35, 1, er * 1.05, [[0, '#3b2620'], [0.45, '#140b08'], [1, '#020101']], 0, 0);
    g.beginPath(); g.arc(0, 0, er, 0, TAU); g.fill();
    // moist surface: a soft reflection band along the top of the eyeball
    g.strokeStyle = 'rgba(200,215,255,0.18)'; g.lineWidth = 2.2;
    g.beginPath(); g.arc(0, 0, er * 0.78, -2.6, -0.6); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.ellipse(-er * 0.36, -er * 0.38, er * 0.22, er * 0.16, -0.4, 0, TAU); g.fill();
    g.fillStyle = 'rgba(200,220,255,0.35)'; g.beginPath(); g.ellipse(er * 0.38, er * 0.4, er * 0.12, er * 0.08, 0.3, 0, TAU); g.fill();
    g.restore();
  }
  if (open < 0.95) {
    g.strokeStyle = 'rgba(45,25,15,0.85)'; g.lineWidth = 2.4;
    g.beginPath(); g.ellipse(0, 0, er * 0.98, er * Math.max(0.08, open), 0, 0.05 * Math.PI, 0.95 * Math.PI); g.stroke();
  }
  g.restore();
}

// ---------------------------------------------------------------- whiskers that touch things
// [angle, length, droop] in head sprite space; near side and far side of the face
const WHISK = [[-0.42, 120, 0.25], [-0.27, 132, 0.3], [-0.12, 128, 0.35], [0.02, 118, 0.4], [0.16, 104, 0.45], [0.3, 92, 0.5], [0.45, 80, 0.55]];
const WHISK_FAR = [[-0.5, 104, 0.2], [-0.3, 112, 0.28], [-0.1, 108, 0.32], [0.1, 98, 0.4], [0.28, 86, 0.46]];
let OBST = [], OBST_L = [];
function buildObstacles() {
  // things the whiskers can touch, as 2-D shapes in world space at the hamster's depth
  const h = HAM, z = h.z, O = [];
  const seg = (x0, y0, x1, y1, bars) => O.push({ k: 0, a: P(x0, y0, z), b: P(x1, y1, z), bars });
  if (h.inWheel) { OBST = O; return; }
  const ys = h.inCage ? CAGE.bed : 0;
  seg(h.x - 40, ys + 0.05, h.x + 40, ys + 0.05);                                     // floor / bedding
  if (h.x < CAGE.x1 + 25) {                                                          // cage side walls
    seg(CAGE.x1, CAGE.top, CAGE.x1, CAGE.rim + 0.3, true);
    seg(CAGE.x0, CAGE.top, CAGE.x0, CAGE.rim + 0.3, true);
  }
  if (h.x > TUBE.x0 - 25 && h.x < TUBE.x1 + 25) seg(TUBE.x0 + TUBE.off, -2 * TUBE.r, TUBE.x1 + TUBE.off, -2 * TUBE.r);
  if (h.x > BOARD.x0 - 25 && h.x < BOARD.x1 + 25) seg(BOARD.x0, -BOARD.gap, BOARD.x1, -BOARD.gap);
  if (h.x > SOFA.x0 - 25 && h.x < SOFA.x1 + 25) seg(SOFA.x0, -SOFA.leg, SOFA.x1, -SOFA.leg);
  if (Math.abs(h.x - BALL.x) < 25) O.push({ k: 1, c: P(BALL.x, -BALL.r - BALL.bounce * 0.5, BALL.z), r: BALL.r });
  if (Math.abs(h.x - BAG.x) < 25) { const b = P(BAG.x, 0, BAG.z); O.push({ k: 0, a: [b[0] - 4, b[1] - 22], b: [b[0] - 4, b[1]] }); }
  OBST = O;
}
function segHit(px, py, qx, qy, ax, ay, bx, by) {
  const rx = qx - px, ry = qy - py, sx = bx - ax, sy = by - ay;
  const den = rx * sy - ry * sx; if (Math.abs(den) < 1e-9) return -1;
  const t = ((ax - px) * sy - (ay - py) * sx) / den, u = ((ax - px) * ry - (ay - py) * rx) / den;
  return (t >= 0 && t <= 1 && u >= 0 && u <= 1) ? t : -1;
}
function circHit(px, py, qx, qy, cx, cy, r) {
  const dx = qx - px, dy = qy - py, fx = px - cx, fy = py - cy;
  const a = dx * dx + dy * dy, b = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - r * r;
  if (c < 0) return 0;               // already inside
  const d = b * b - 4 * a * c; if (d < 0) return -1;
  const t = (-b - Math.sqrt(d)) / (2 * a);
  return (t >= 0 && t <= 1) ? t : -1;
}
function camMatrix() { const z = zoom() * DPR; return new DOMMatrix([z, 0, 0, z, W / 2 * DPR - cam.x * z, H / 2 * DPR - cam.y * z]); }
function drawWhiskers(g, tw, far) {
  const h = HAM;
  // obstacles into the head's local sprite space
  const M = g.getTransform().inverse().multiply(camMatrix());
  const sc = Math.sqrt(Math.abs(M.a * M.d - M.b * M.c));
  const tp = p => { const q = M.transformPoint(new DOMPoint(p[0], p[1])); return [q.x, q.y]; };
  const L = OBST.map(o => o.k === 0 ? { k: 0, a: tp(o.a), b: tp(o.b), bars: o.bars } : { k: 1, c: tp(o.c), r: o.r * sc });
  const set = far ? WHISK_FAR : WHISK;
  const sweep = h.whisk * 0.13;
  g.lineCap = 'round';
  for (let i = 0; i < set.length; i++) {
    const [a0, len, droop] = set[i];
    // whisking: a quick forward/back sweep while exploring
    const a = a0 + tw * 0.08 + Math.sin(T * 1.3 + i) * 0.025 + sweep * Math.sin(T * TAU * 6.5 + (far ? 0.6 : 0)) - sweep * 0.5;
    const x0 = far ? 650 - i * 1.2 : 642 - i * 1.5, y0 = far ? 333 + i * 2 : 340 + i * 2.2;
    const ex = x0 + Math.cos(a) * len, ey = y0 + Math.sin(a) * len + droop * 30;
    const mx = x0 + Math.cos(a) * len * 0.55, my = y0 + Math.sin(a) * len * 0.55 - 6;
    // walk along the whisker; first contact bends it
    let px = x0, py = y0, hit = null;
    for (let j = 1; j <= 8 && !hit; j++) {
      const t = j / 8, u = 1 - t;
      const qx = u * u * x0 + 2 * u * t * mx + t * t * ex, qy = u * u * y0 + 2 * u * t * my + t * t * ey;
      for (const o of L) {
        if (o.k === 0) {
          if (o.bars && (i % 2 === 1)) continue;               // slips between two bars
          const f = segHit(px, py, qx, qy, o.a[0], o.a[1], o.b[0], o.b[1]);
          if (f >= 0) { hit = { x: px + (qx - px) * f, y: py + (qy - py) * f, s: (j - 1 + f) / 8, tx: o.b[0] - o.a[0], ty: o.b[1] - o.a[1], dx: qx - px, dy: qy - py }; break; }
        } else {
          const f = circHit(px, py, qx, qy, o.c[0], o.c[1], o.r);
          if (f >= 0) { const hx = px + (qx - px) * f, hy = py + (qy - py) * f; hit = { x: hx, y: hy, s: (j - 1 + f) / 8, tx: -(hy - o.c[1]), ty: hx - o.c[0], dx: qx - px, dy: qy - py }; break; }
        }
      }
      px = qx; py = qy;
    }
    g.strokeStyle = far ? 'rgba(225,218,205,0.26)' : `rgba(250,246,238,${0.5 - i * 0.03})`;
    g.lineWidth = far ? 1.3 : 1.6;
    g.beginPath(); g.moveTo(x0, y0);
    if (!hit) g.quadraticCurveTo(mx, my, ex, ey);
    else {
      // the part past the contact slides along the surface: a smooth bow
      const tl = Math.hypot(hit.tx, hit.ty) || 1, dl = Math.hypot(hit.dx, hit.dy) || 1;
      let tx = hit.tx / tl, ty = hit.ty / tl;
      let along = (tx * hit.dx + ty * hit.dy) / dl;
      if (Math.abs(along) < 0.08) {
        // head-on: upper whiskers bend up, lower ones down (or forward on a floor / ceiling)
        const want = Math.abs(ty) > Math.abs(tx) ? (a0 < 0 ? -1 : 1) * Math.sign(ty) : Math.sign(tx);
        if (want < 0) { tx = -tx; ty = -ty; }
        along = 0.08;
      } else if (along < 0) { tx = -tx; ty = -ty; along = -along; }
      const rem = (1 - hit.s) * len, slide = rem * (0.32 + 0.38 * along);
      const d0 = Math.hypot(hit.x - x0, hit.y - y0);
      g.bezierCurveTo(x0 + Math.cos(a) * d0 * 0.55, y0 + Math.sin(a) * d0 * 0.55 - 3,
        hit.x - tx * slide * 0.12, hit.y - ty * slide * 0.12, hit.x + tx * slide, hit.y + ty * slide);
    }
    g.stroke();
  }
}

// ================================================================ the hamster in the night light
function hamLight() {
  // how much light reaches the hamster, and from which side (+1 = in front of its nose)
  const h = HAM;
  const dn = NIGHT.x - h.x;
  const night = 0.95 / (1 + (dn / 34) ** 2);                                // warm night light on the wall
  const moon = 0.8 * ss(102, 118, h.x) * (1 - ss(288, 304, h.x));           // moonlight through the glass door
  const sN = Math.sign(dn) * h.dir, sM = h.dir;                             // moonlight comes from +x (the door)
  let occ = h.inTube ? 0 : h.underBoard ? 0.12 : 1 - 0.7 * h.hidden;
  if (h.inWheel) occ *= 0.7;
  return {
    wF: night * (0.3 + 0.7 * Math.max(0, sN)), wB: night * (0.3 + 0.7 * Math.max(0, -sN)),
    cF: moon * (0.3 + 0.7 * Math.max(0, sM)) + 0.12, cB: moon * (0.3 + 0.7 * Math.max(0, -sM)) + 0.1,
    night, moon, occ,
  };
}
const RIMC = {};
function drawHamsterLight(g) {
  const h = HAM;
  if (!h._bodyM || !IMG.rimBF.width || !RIMC.bf) return;
  const L = hamLight(); if (L.occ < 0.02) return;
  g.globalCompositeOperation = 'lighter';
  // rim light from the front and from behind; warm (night light) or cool (moon), whichever is stronger
  const o = L.occ, br = 1 + 0.04 * breathWave(h.breath);
  const slow = quality < 0.7;                       // slow device: coarser and only the stronger rim
  const rim = (warmB, warmH, coolB, coolH, w, c) => {
    const a = (w * 0.9 + c) * o; if (a < (slow ? 0.25 : 0.03)) return;
    const useW = w * 0.9 > c, bi = useW ? warmB : coolB, hi = useW ? warmH : coolH;
    drawSlices(g, bi, h._bodyM, () => a * br, 0, slow ? 4 : 2);
    g.setTransform(h._headM); g.globalAlpha = Math.min(1, a); g.drawImage(hi, 0, 0);
  };
  rim(IMG.rimBF, IMG.rimHF, RIMC.bf, RIMC.hf, L.wF, L.cF);
  rim(IMG.rimBB, IMG.rimHB, RIMC.bb, RIMC.hb, L.wB, L.cB);
  // thin ears glow when the light is behind them
  const back = (L.wB + L.cB * 0.6) * o;
  if (h._earM && back > 0.05) { g.setTransform(h._earM); g.globalAlpha = Math.min(0.22, back * 0.3); g.drawImage(IMG.ear, -60, -118); }
  // the eye gathers the light: a bright catch-light, a soft glow and a faint warm eyeshine
  const open = h._eyeOpen === undefined ? 1 : h._eyeOpen;
  if (h._eyeM && open > 0.15) {
    const er = EYE[2];
    const I = clamp(L.wF + L.wB * 0.5 + L.cF + L.cB * 0.4, 0, 1.3) * o;
    const front = clamp(L.wF + L.cF * 0.6, 0, 1) * o;
    g.setTransform(h._eyeM); g.globalAlpha = 1;
    g.fillStyle = rgrad(g, 0, 0, er * 0.3, er * 2.8, [[0, `rgba(255,236,205,${0.2 * I})`], [1, 'rgba(255,236,205,0)']]);
    g.fillRect(-er * 2.8, -er * 2.8, er * 5.6, er * 5.6);
    g.save(); g.scale(1, open);
    g.fillStyle = rgrad(g, er * 0.1, er * 0.15, 0, er * 0.9, [[0, `rgba(255,150,70,${0.2 * front})`], [1, 'rgba(255,120,50,0)']]);
    g.beginPath(); g.arc(0, 0, er, 0, TAU); g.fill();
    const cx = -er * 0.34, cy = -er * 0.36, warm = L.night > L.moon;
    g.fillStyle = warm ? `rgba(255,225,170,${0.5 + 0.5 * I})` : `rgba(225,235,255,${0.5 + 0.5 * I})`;
    if (warm) { g.beginPath(); g.ellipse(cx, cy, er * 0.2, er * 0.16, -0.4, 0, TAU); g.fill(); }
    else {
      // the glass door reflected in the eye: two small rounded panes
      for (const ox of [-0.12, 0.1]) { g.beginPath(); g.ellipse(cx + er * ox, cy, er * 0.08, er * 0.15, -0.2, 0, TAU); g.fill(); }
    }
    // a tiny twinkle when the light is strong
    const tk = I * (0.75 + 0.25 * Math.sin(T * 2.3));
    if (tk > 0.25) {
      g.strokeStyle = `rgba(255,250,235,${0.55 * tk})`; g.lineWidth = 1.2; g.lineCap = 'round';
      const R = er * 0.7 * tk;
      g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R * 0.8 / open); g.lineTo(cx, cy + R * 0.8 / open); g.stroke();
    }
    g.restore();
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  applyCam(g);
}

// ================================================================ lights / grade / particles / hints
function drawGrade(g) {
  // night colour grade: multiply, lighter around the hamster
  const [hx, hy] = toScreen(...P(HAM.x, HAM.y - 4, HAM.z));
  const R = Math.max(W, H);
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = rgrad(g, hx, hy, R * 0.04, R * 0.7, [[0, 'rgb(214,212,232)'], [0.3, 'rgb(158,160,200)'], [0.65, 'rgb(112,116,160)'], [1, 'rgb(74,78,118)']]);
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
}
function drawMoonPatch(g) {
  // moonlight through the glass door, lying on the floor (things standing on it are drawn over it)
  g.globalCompositeOperation = 'screen';
  const pt = (x, z) => P(x, 0, z);
  const patch = (xa, xb) => {
    const a = pt(xa + 2, WALL_Z), b = pt(xb - 2, WALL_Z), c = pt(xb - 60, -20), d = pt(xa - 60, -20);
    const gr = lgrad(g, 0, a[1], 0, c[1], [[0, 'rgba(150,180,240,0.42)'], [0.6, 'rgba(150,180,240,0.18)'], [1, 'rgba(150,180,240,0)']]);
    g.fillStyle = gr; poly(g, [a, b, c, d]); g.fill();
  };
  patch(140, 233); patch(237, 330);
  g.globalCompositeOperation = 'source-over';
}
function drawLights(g) {
  applyCam(g);
  // moon + glow
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 0.97; g.drawImage(IMG.moon, MOON.x - MOON.r * 1.09, MOON.y - MOON.r * 1.09, MOON.r * 2.18, MOON.r * 2.18); g.globalAlpha = 1;
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = rgrad(g, MOON.x, MOON.y, MOON.r * 0.9, MOON.r * 6, [[0, 'rgba(255,240,205,0.28)'], [0.3, 'rgba(200,210,255,0.08)'], [1, 'rgba(200,210,255,0)']]);
  g.fillRect(MOON.x - MOON.r * 6, MOON.y - MOON.r * 6, MOON.r * 12, MOON.r * 12);
  // night light
  const fl = 0.92 + 0.04 * Math.sin(T * 1.7) + 0.02 * Math.sin(T * 5.3);
  g.fillStyle = rgrad(g, NIGHT.x, NIGHT.y + 2, 0.5, 34, [[0, `rgba(255,200,120,${0.55 * fl})`], [0.15, `rgba(255,170,90,${0.22 * fl})`], [1, 'rgba(255,160,80,0)']]);
  g.fillRect(NIGHT.x - 40, NIGHT.y - 40, 80, 80);
  g.save(); g.translate(NIGHT.x - 6, WDY + 6); g.scale(1, 0.25);
  g.fillStyle = rgrad(g, 0, 0, 1, 50, [[0, `rgba(255,180,100,${0.3 * fl})`], [1, 'rgba(255,160,80,0)']]);
  g.beginPath(); g.arc(0, 0, 50, 0, TAU); g.fill(); g.restore();
  // dust motes drifting in the moonbeam
  for (const m of motes) {
    const tw = 0.5 + 0.5 * Math.sin(T * m.v * 3 + m.p);
    g.fillStyle = `rgba(220,230,255,${0.25 * tw})`;
    g.beginPath(); g.arc(m.x + Math.sin(T * 0.2 + m.p) * 3, m.y + Math.sin(T * 0.13 + m.p * 2) * 2, m.s, 0, TAU); g.fill();
  }
  // seeds glint now and then so they are easy to spot
  for (const sd of seeds) {
    if (sd.taken || sd.fly > 0) continue;
    const gl = Math.pow(Math.max(0, Math.sin(T * 1.1 + sd.x * 0.37)), 40);
    if (gl < 0.02) continue;
    const [gx, gy] = P(sd.x + 0.4, -0.7, sd.z);
    g.fillStyle = rgrad(g, gx, gy, 0, 1.6, [[0, `rgba(255,250,225,${0.9 * gl})`], [1, 'rgba(255,250,225,0)']]);
    g.fillRect(gx - 1.6, gy - 1.6, 3.2, 3.2);
    g.strokeStyle = `rgba(255,250,230,${0.8 * gl})`; g.lineWidth = 0.12;
    g.beginPath(); g.moveTo(gx - 1.4, gy); g.lineTo(gx + 1.4, gy); g.moveTo(gx, gy - 1.4); g.lineTo(gx, gy + 1.4); g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
  drawHamsterLight(g);
  // sparkles and loose hairs
  for (const p of parts) {
    const a = 1 - p.t / p.life;
    if (p.kind === 'fluff') {
      g.strokeStyle = `rgba(${p.col},${0.45 * a})`; g.lineWidth = 0.06; g.lineCap = 'round';
      g.beginPath(); g.moveTo(p.x - Math.cos(p.a) * p.s, p.y - Math.sin(p.a) * p.s);
      g.quadraticCurveTo(p.x + Math.sin(p.a) * p.s * 0.4, p.y - Math.cos(p.a) * p.s * 0.4, p.x + Math.cos(p.a) * p.s, p.y + Math.sin(p.a) * p.s); g.stroke();
      continue;
    }
    g.fillStyle = `rgba(${p.col},${a})`;
    g.save(); g.translate(p.x, p.y); g.rotate(p.t * 4);
    const s = p.s * (0.6 + a * 0.6);
    g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? s * 0.35 : s; const an = i / 8 * TAU; g.lineTo(Math.cos(an) * r, Math.sin(an) * r); } g.fill();
    g.restore();
  }
}
const ripples = [];
function drawUI(g) {
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  const m = Math.min(W, H);
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i]; r.t += DT;
    if (r.t > 0.7) { ripples.splice(i, 1); continue; }
    const u = r.t / 0.7;
    g.strokeStyle = `rgba(255,250,230,${0.6 * (1 - u)})`; g.lineWidth = 3 * (1 - u) + 1;
    g.beginPath(); g.arc(r.x, r.y, m * (0.02 + 0.07 * easeOut(u)), 0, TAU); g.stroke();
  }
  // first-time hint: glowing ring on the seed outside the cage + a tapping hand
  if (!firstInput && !introDone && T > introHintT) {
    const s = seeds.find(q => q.glow); if (!s) return;
    const [sx, sy] = toScreen(...P(s.x, -0.4, s.z));
    const u = ((T - introHintT) % 1.6) / 1.6;
    const R = m * 0.045;
    for (let k = 0; k < 2; k++) {
      const v = (u + k * 0.5) % 1;
      g.strokeStyle = `rgba(255,236,170,${0.7 * (1 - v)})`; g.lineWidth = 3;
      g.beginPath(); g.arc(sx, sy, R * (0.4 + v * 1.4), 0, TAU); g.stroke();
    }
    drawHand(g, sx + R * 0.5, sy + R * 0.5 - Math.max(0, Math.sin(u * TAU)) * R * 0.5, m * 0.075, 0.85);
  }
}
function drawHand(g, x, y, s, a) {
  // simple pointing hand (no text)
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.globalAlpha = a;
  g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 12;
  g.fillStyle = '#fff7ea'; g.strokeStyle = 'rgba(120,90,60,0.6)'; g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(-8, -2, -12, 6, -12, 14);
  g.lineTo(-12, 52);
  g.bezierCurveTo(-22, 46, -34, 50, -30, 62);
  g.bezierCurveTo(-18, 80, -4, 100, 20, 104);
  g.bezierCurveTo(48, 106, 62, 90, 62, 66);
  g.lineTo(62, 44);
  g.bezierCurveTo(62, 34, 48, 32, 46, 42);
  g.bezierCurveTo(46, 30, 32, 28, 30, 40);
  g.bezierCurveTo(30, 28, 14, 26, 13, 40);
  g.lineTo(13, 12);
  g.bezierCurveTo(13, 4, 8, 0, 0, 0);
  g.closePath(); g.fill(); g.shadowBlur = 0; g.stroke();
  g.restore();
}

// ================================================================ world update
function updateWorld() {
  // seeds flying out of the bag
  for (const s of seeds) if (s.fly > 0) { s.fly -= DT * 1.6; if (s.fly <= 0) { s.fly = 0; SFX.plop(); } }
  for (const p of pile) if (p.t < 1) p.t = Math.min(1, p.t + DT * 3);
  // bag tipping
  if (BAG.tipping) { BAG.tip = Math.min(1, BAG.tip + DT * 2.4); if (BAG.tip >= 1) BAG.tipping = 0; }
  BAG.wv += -BAG.wob * DT * 60; BAG.wv *= Math.exp(-DT * 4); BAG.wob += BAG.wv * DT * 10;
  // tube wiggle springs
  TUBE.rv += -TUBE.rot * DT * 90; TUBE.rv *= Math.exp(-DT * 5); TUBE.rot += TUBE.rv * DT * 6;
  TUBE.ov += -TUBE.off * DT * 20; TUBE.ov *= Math.exp(-DT * 6); TUBE.off += TUBE.ov * DT;
  // ball rolling
  if (Math.abs(BALL.vx) > 0.05) {
    BALL.x += BALL.vx * DT; BALL.rot += BALL.vx * DT / BALL.r; BALL.vx *= Math.exp(-DT * 0.9);
    const lo = TUBE.x1 + 8, hi = BOARD.x0 - 6;
    if (BALL.x < lo) { BALL.x = lo; BALL.vx = Math.abs(BALL.vx) * 0.6; SFX.bonk(); }
    if (BALL.x > hi) { BALL.x = hi; BALL.vx = -Math.abs(BALL.vx) * 0.6; SFX.bonk(); }
  } else BALL.vx = 0;
  BALL.bounce = Math.max(0, BALL.bounce - DT * 10);
  // wheel
  WHEEL.ang += WHEEL.spd * DT * -1;
  if (!HAM.inWheel) WHEEL.spd *= Math.exp(-DT * 1.5);
  // curtain
  CURT.imp *= Math.exp(-DT * 0.8);
  // particles
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.t += DT; if (p.t > p.life) { parts.splice(i, 1); continue; }
    p.x += p.vx * DT; p.y += p.vy * DT;
    if (p.kind === 'fluff') { p.vy += 9 * DT; p.vy *= Math.exp(-DT * 2.5); p.vx *= Math.exp(-DT * 2.5); p.a += DT * 3; }
    else { p.vy += 25 * DT; p.vx *= 0.96; }
  }
  for (const m of motes) { m.y -= m.v * DT * 0.6; if (m.y < -75) m.y = 8; }
}

// ================================================================ render
function render() {
  const g = ctx;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#2b2635'; g.fillRect(0, 0, cv.width, cv.height);
  applyCam(g);
  const z = zoom(), vx0 = cam.x - W / 2 / z, vx1 = cam.x + W / 2 / z;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  // far: baked wall etc
  if (bake) g.drawImage(bake, BK.x0, BK.y0, BK.x1 - BK.x0, BK.y1 - BK.y0);
  drawClockHands(g);
  drawCurtains(g);
  drawFloor(g, vx0, vx1);
  drawRug(g);
  drawMoonPatch(g);
  // things behind the lane
  drawBag(g);
  drawBall(g);
  drawSofaBack(g);
  drawBoardBack(g);
  drawCageBack(g);
  drawWheel(g, 'back');
  const h = HAM;
  buildObstacles();
  if (h.inWheel) { drawPile(g); drawHamster(g); drawWheel(g, 'front'); }
  else drawWheel(g, 'front');
  drawCageSideBars(g, false, h.z);
  drawTubeBack(g);
  if (!h.inWheel) drawPile(g);
  drawSeeds(g);
  // furniture the hamster has already come out of (to its right side) stays behind it
  const past = X => !h.inWheel && h.x - RUMP_OFF * 0.9 > X;
  const sofaBehind = past(SOFA.x1), boardBehind = past(BOARD.x1);
  if (sofaBehind) drawSofaFront(g);
  if (boardBehind) drawBoardFront(g);
  if (!h.inWheel) drawHamster(g);
  drawCageSideBars(g, true, h.z);
  drawCageFront(g);
  drawTubeFront(g);
  if (!sofaBehind) drawSofaFront(g);
  if (!boardBehind) drawBoardFront(g);
  drawGrade(g);
  drawLights(g);
  drawUI(g);
}

// ================================================================ input
let ptr = null;
function hitTest(wx, wy) {
  const h = HAM;
  const [hx, hy] = P(h.x, h.y, h.z);
  const ext = 7 + (h.stretch - 1) * 6;
  if (Math.abs(wx - hx) < ext + 3 && wy > hy - 11 && wy < hy + 3) return { kind: 'pet' };
  // wheel
  const wc = P(WHEEL.x, WHEEL.y, (WHEEL.zf + WHEEL.zb) / 2);
  if (Math.hypot(wx - wc[0], wy - wc[1]) < WHEEL.r + 2) return { kind: 'wheel' };
  // ball
  const bc = P(BALL.x, -BALL.r, BALL.z);
  if (Math.hypot(wx - bc[0], wy - bc[1]) < BALL.r + 4) return { kind: 'ball' };
  // bag
  const bg = P(BAG.x, 0, BAG.z);
  if (wx > bg[0] - 4 && wx < bg[0] + 18 && wy > bg[1] - 24 && wy < bg[1] + 3) return { kind: 'bag' };
  // seeds
  for (const s of seeds) { if (s.taken || s.fly > 0) continue; const p = P(s.x, 0, s.z); if (Math.hypot(wx - p[0], wy - p[1]) < 3.5) return { kind: 'seed', x: s.x }; }
  // curtains
  if (wy < WDY - 4 && ((wx > 118 + WDX && wx < 164 + WDX) || (wx > 324 + WDX && wx < 370 + WDX))) return { kind: 'curtain' };
  return null;
}
function floorX(wx, wy) {
  // convert a tap to a position along the lane (taps on the floor in depth map to the lane)
  return wx;
}
cv.addEventListener('pointerdown', e => {
  e.preventDefault();
  audioInit();
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  const [wx, wy] = toWorld(e.clientX, e.clientY);
  ptr = { id: e.pointerId, sx: e.clientX, sy: e.clientY, drag: false, lastX: wx, lastT: T };
  ripples.push({ x: e.clientX, y: e.clientY, t: 0 });
  SFX.tap();
  firstInput = true;
  const hit = hitTest(wx, wy);
  if (hit && hit.kind === 'curtain') { CURT.imp = 1; SFX.whoosh(); lastInput = T; return; }
  if (hit && hit.kind === 'pet') ptr.onHam = true;
  if (hit && hit.kind !== 'curtain') command(hit);
  else command({ kind: 'go', x: floorX(wx, wy) });
}, { passive: false });
cv.addEventListener('pointermove', e => {
  if (!ptr || e.pointerId !== ptr.id) return;
  const d = Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy);
  if (!ptr.drag && d > 14) ptr.drag = true;
  if (ptr.drag) {
    const [wx] = toWorld(e.clientX, e.clientY);
    if (Math.abs(wx - ptr.lastX) > 2.5 && T - ptr.lastT > 0.12) {
      ptr.lastX = wx; ptr.lastT = T;
      command({ kind: 'go', x: wx, drag: true });
    }
  }
}, { passive: true });
const endPtr = e => { if (ptr && e.pointerId === ptr.id) ptr = null; };
cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr);
cv.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (AU.c) { if (document.hidden) AU.c.suspend(); else AU.c.resume(); } });

// ================================================================ main loop
let lastTS = 0;
let slowT = 0, frameEMA = 16;
function frame(ts) {
  const raw = lastTS ? (ts - lastTS) : 16;
  const dt = Math.min(0.05, raw / 1000);
  lastTS = ts;
  frameEMA += (Math.min(raw, 200) - frameEMA) * 0.05;
  if (frameEMA > 30 && quality > 0.55 && DPR > 1.01) { slowT += dt; if (slowT > 2) { quality *= 0.82; slowT = 0; frameEMA = 20; resize(); } }
  else slowT = 0;
  if (!window.__h8 || !window.__h8.paused) step(dt);   // paused only by the test harness
  render();
  requestAnimationFrame(frame);
}
function step(dt) {
  DT = dt; T += dt;
  updateHamster();
  updateWorld();
  updateCamera();
}

loadAll(() => {
  farFootH = tinted(IMG.footH, 'rgba(60,35,30,0.38)');
  farFootF = tinted(IMG.footF, 'rgba(60,35,30,0.38)');
  farEar = IMG.earFar;
  const cool = 'rgba(170,195,255,0.72)';
  RIMC.bf = tinted(IMG.rimBF, cool); RIMC.bb = tinted(IMG.rimBB, cool);
  RIMC.hf = tinted(IMG.rimHF, cool); RIMC.hb = tinted(IMG.rimHB, cool);
  makeBake();
  makeCurtain();
  fabricPat = ctx.createPattern(IMG.fabric, 'repeat'); if (fabricPat.setTransform) fabricPat.setTransform(new DOMMatrix().scale(30 / 256));
  rugPat = ctx.createPattern(IMG.rug, 'repeat'); if (rugPat.setTransform) rugPat.setTransform(new DOMMatrix().scale(40 / 512));
  started = true;
  requestAnimationFrame(frame);
});

// test hooks (no UI)
window.__h8 = { HAM, cam, seeds, pile, step: (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) step(dt); render(); },
  tap: (x, y) => cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, pointerId: 1, bubbles: true })),
  get T() { return T; }, get introDone() { return introDone; }, toScreen, P, cmd: c => command(c), BALL, BAG, TUBE,
  fx: { hamLight, run: (name, ...a) => { HAM.task = ({ shakeOff, goTo, groom, rearUp, nudgeBall })[name](...a); } } };
})();
