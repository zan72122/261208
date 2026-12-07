/* ほおぶくろ — a golden hamster carries sunflower seeds home in its cheek pouches.
 * No text anywhere: everything is communicated with pictures, motion and sound.
 */
(() => {
'use strict';

const DATA = window.H01_DATA;
const HAM = DATA.ham, LAY = DATA.layout;
const LYR = HAM.layers, AN = HAM.anchors;
const W = 1600, H = 1000;          // design world
const HS = 24;                      // world units per centimetre (hamster scale)
const GROUND = LAY.ground;
const DEG = Math.PI / 180;

// ------------------------------------------------------------------ canvas
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
let DPR = 1, SC = 1, OX = 0, OY = 0, CW = 0, CH = 0;
let glassCanvas = null;
// Landscape screens show the whole cage. On tall (portrait) screens the cage
// would shrink to a thin strip, so the view zooms in and follows the hamster.
let NARROW = false, VW = W, CAMX = W / 2, camTarget = W / 2, camSnap = true;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2.5);
  CW = window.innerWidth; CH = window.innerHeight;
  cv.width = Math.round(CW * DPR); cv.height = Math.round(CH * DPR);
  NARROW = CW / CH < 1.15;
  SC = NARROW ? Math.min(CH / H, CW / 760) : Math.min(CW / W, CH / H);
  VW = CW / SC;
  if (!NARROW) CAMX = W / 2;
  camSnap = true;
  placeView();
}
function placeView() { OX = CW / 2 - CAMX * SC; OY = (CH - H * SC) / 2; }
window.addEventListener('resize', resize);
resize();

// 2D affine matrix in canvas convention [a b c d e f]
class Mat {
  constructor(a = 1, b = 0, c = 0, d = 1, e = 0, f = 0) { this.m = [a, b, c, d, e, f]; }
  mul(o) {
    const [a, b, c, d, e, f] = this.m, [A, B, C, D, E, F] = o.m;
    return new Mat(a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f);
  }
  t(x, y) { return this.mul(new Mat(1, 0, 0, 1, x, y)); }
  r(a) { const c = Math.cos(a), s = Math.sin(a); return this.mul(new Mat(c, s, -s, c, 0, 0)); }
  s(x, y = x) { return this.mul(new Mat(x, 0, 0, y, 0, 0)); }
  ap(x, y) { const [a, b, c, d, e, f] = this.m; return [a * x + c * y + e, b * x + d * y + f]; }
}
function worldMat() { return new Mat(DPR * SC, 0, 0, DPR * SC, DPR * OX, DPR * OY); }
let WM = worldMat();
function setM(M) { const m = M.m; ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); }

// ------------------------------------------------------------------ helpers
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const easeOut = t => 1 - (1 - t) * (1 - t);
function interp(pts, x) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) { const t = (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return lerp(pts[i - 1][1], pts[i][1], t); }
  }
  return pts[pts.length - 1][1];
}

// ------------------------------------------------------------------ assets
const IMG = {};
const DARK = {};
const toLoad = [];
function need(name, src) { toLoad.push([name, src]); }
need('bg', 'assets/bg.jpg');
need('lip', 'assets/lip.png');
need('fg', 'assets/fg.webp');
need('seeds', 'assets/seeds.png');
need('dish_back', 'assets/dish_back.png');
need('dish_front', 'assets/dish_front.png');
need('scoop_full', 'assets/scoop_full.png');
need('scoop_empty', 'assets/scoop_empty.png');
for (const k of Object.keys(LYR)) need(k, 'assets/ham/' + k + '.png');
let loaded = 0, ready = false;
function loadAll(done) {
  for (const [name, src] of toLoad) {
    const im = new Image();
    im.onload = () => { loaded++; if (loaded === toLoad.length) done(); };
    im.onerror = () => { loaded++; if (loaded === toLoad.length) done(); };
    im.src = src;
    IMG[name] = im;
  }
}
function makeDark(name, k) {
  const im = IMG[name];
  const c = document.createElement('canvas');
  c.width = im.width; c.height = im.height;
  const g = c.getContext('2d');
  g.drawImage(im, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = `rgba(40,25,15,${k})`;
  g.fillRect(0, 0, c.width, c.height);
  DARK[name] = c;
}
// seed sprites cut from the sheet
const SEEDV = [];
function cutSeeds() {
  const s = LAY.seeds;
  for (let i = 0; i < s.n; i++) {
    const c = document.createElement('canvas');
    c.width = s.w; c.height = s.h;
    c.getContext('2d').drawImage(IMG.seeds, i * s.w, 0, s.w, s.h, 0, 0, s.w, s.h);
    SEEDV.push(c);
  }
}
const SEED_SC = LAY.seeds.len_world / 72;   // sprite px -> world units
function drawSeed(g, x, y, rot, v, sc = 1, alpha = 1) {
  const im = SEEDV[v % SEEDV.length];
  g.save();
  g.translate(x, y); g.rotate(rot); g.scale(SEED_SC * sc, SEED_SC * sc);
  g.globalAlpha = alpha;
  g.drawImage(im, -im.width * 0.46, -im.height / 2);
  g.restore();
}

// ------------------------------------------------------------------ audio (all synthesized)
let AC = null, MASTER = null, NOISE = null;
function initAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    MASTER = AC.createGain(); MASTER.gain.value = 0.9;
    const comp = AC.createDynamicsCompressor();
    MASTER.connect(comp); comp.connect(AC.destination);
    const len = AC.sampleRate * 1;
    NOISE = AC.createBuffer(1, len, AC.sampleRate);
    const d = NOISE.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { AC = null; }
}
function tone(f, dur, { type = 'sine', vol = 0.15, at = 0.006, to = null, when = 0, pan = 0, vib = 0 } = {}) {
  if (!AC) return;
  const t0 = AC.currentTime + when;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  if (vib) {
    const l = AC.createOscillator(), lg = AC.createGain();
    l.frequency.value = 28; lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(t0); l.stop(t0 + dur + 0.05);
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + at);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  let node = g;
  if (AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); node = p; }
  o.connect(g); node.connect(MASTER);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
function noise(dur, { vol = 0.1, f = 2000, q = 1, type = 'bandpass', when = 0, pan = 0, at = 0.003 } = {}) {
  if (!AC) return;
  const t0 = AC.currentTime + when;
  const s = AC.createBufferSource(); s.buffer = NOISE;
  const fl = AC.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + at);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  let node = g;
  if (AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); node = p; }
  s.connect(fl); fl.connect(g); node.connect(MASTER);
  s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.05);
}
const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.7, 1318.5, 1568, 1760];
const panOf = x => clamp((x - 800) / 900, -0.8, 0.8);
const SFX = {
  pop(level, x) { const f = PENTA[clamp(level, 0, 9)]; tone(f * 0.8, 0.22, { vol: 0.2, to: f * 1.12, pan: panOf(x) }); tone(f * 2, 0.1, { type: 'triangle', vol: 0.04, when: 0.02, pan: panOf(x) }); },
  crunch(x) { for (let i = 0; i < 3; i++) noise(0.03, { vol: 0.09, f: 2600 + rnd(1400), q: 2.5, when: i * 0.045 + rnd(0.01), pan: panOf(x) }); },
  step(x, under) { noise(0.05, { vol: under ? 0.018 : 0.028, f: under ? 700 : 1300, q: 0.7, pan: panOf(x) }); },
  click(x, v = 0.05) { noise(0.018, { vol: v, f: 3500 + rnd(2500), q: 5, pan: panOf(x) }); tone(1800 + rnd(1600), 0.025, { vol: v * 0.35, pan: panOf(x) }); },
  clink(x, v = 0.05) { tone(2400 + rnd(1800), 0.09, { type: 'triangle', vol: v, pan: panOf(x) }); noise(0.02, { vol: v * 0.6, f: 5000, q: 4, pan: panOf(x) }); },
  squeak(x) { tone(2500, 0.08, { vol: 0.06, to: 3100, vib: 60, pan: panOf(x) }); tone(2900, 0.1, { vol: 0.05, to: 2400, when: 0.11, vib: 60, pan: panOf(x) }); },
  tap(x) { tone(900, 0.06, { vol: 0.035, to: 1300, pan: panOf(x) }); },
  chime() { [659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => { tone(f, 1.4, { vol: 0.07, when: i * 0.09, at: 0.01 }); tone(f * 2, 0.6, { vol: 0.015, when: i * 0.09 }); }); },
  swoosh(x) { noise(0.35, { vol: 0.05, f: 900, q: 0.6, at: 0.12, pan: panOf(x) }); },
  bird() { const n = 2 + (Math.random() * 4 | 0); const b = 3200 + rnd(1400); for (let i = 0; i < n; i++) tone(b + rnd(500), 0.07, { vol: 0.012, to: b * 1.35, when: i * 0.13 + rnd(0.03), pan: -0.7 }); },
  sniff(x) { noise(0.06, { vol: 0.018, f: 4200, q: 1.2, pan: panOf(x) }); },
};
let clickBudget = 0;

// ------------------------------------------------------------------ path (surface -> tunnel -> chamber)
const PATH = (() => {
  const pts = [[24, GROUND], [420, GROUND]];
  for (const p of LAY.floor.slice(1)) pts.push(p);
  for (const p of LAY.chamber_floor) if (p[0] > 1130 && p[0] <= 1240) pts.push(p);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, len: cum[cum.length - 1] };
})();
function pathRaw(s) {
  s = clamp(s, 0, PATH.len);
  const { pts, cum } = PATH;
  let i = 1;
  while (i < pts.length - 1 && cum[i] < s) i++;
  const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  return [lerp(pts[i - 1][0], pts[i][0], t), lerp(pts[i - 1][1], pts[i][1], t)];
}
function pathAt(s) {
  const [x, y] = pathRaw(s);
  const a = pathRaw(s - 34), b = pathRaw(s + 34);
  return { x, y, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}
function sOfX(x) { // first s whose x matches (path is monotonic in x)
  let lo = 0, hi = PATH.len;
  for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (pathRaw(m)[0] < x) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
const S_DISH = sOfX(472);
const S_UNLOAD = sOfX(1186);
const S_START = sOfX(905);
const S_SURF = sOfX(572);
const onSurface = s => s < S_SURF;
const MOUTH = LAY.mouth;

// ------------------------------------------------------------------ dish & heap of seeds
const DISH = LAY.dish;
const heap = (() => {
  const slots = [];
  const cx = DISH.cx, ry = DISH.rim_y;
  let guard = 0;
  while (slots.length < 150 && guard++ < 20000) {
    const x = cx + rnd(-118, 118);
    const dx = (x - cx) / 121;
    const top = ry + 14 - 56 * Math.pow(Math.max(0, 1 - dx * dx), 0.7);
    const y = rnd(top, ry + 32);
    if (y < top) continue;
    slots.push({ x, y, rot: rnd(-0.6, 0.6) + (Math.random() < 0.5 ? Math.PI : 0), v: (Math.random() * 8) | 0, on: false });
  }
  slots.sort((a, b) => b.y - a.y);    // lowest first
  return { slots, count: 0, canvas: null, dirty: true };
})();
function heapFill(n) { for (const s of heap.slots) { if (n <= 0) break; if (!s.on) { s.on = true; heap.count++; n--; } } heap.dirty = true; }
heapFill(110);
function heapTake(mx, my, n) {
  // take n present seeds near the top & close to (mx,my)
  const on = heap.slots.filter(s => s.on);
  on.sort((a, b) => (a.y - b.y) * 0.6 + (Math.hypot(a.x - mx, a.y - my) - Math.hypot(b.x - mx, b.y - my)));
  const out = on.slice(0, n);
  for (const s of out) { s.on = false; heap.count--; }
  heap.dirty = true;
  return out;
}
function heapFreeSlots(n) {
  const out = [];
  for (const s of heap.slots) { if (out.length >= n) break; if (!s.on && !s.reserved) { s.reserved = true; out.push(s); } }
  return out;
}
const HEAP_BOX = { x0: DISH.cx - 170, y0: DISH.rim_y - 100, w: 340, h: 165, res: 2 };
function bakeHeap() {
  if (!heap.canvas) { heap.canvas = document.createElement('canvas'); heap.canvas.width = HEAP_BOX.w * HEAP_BOX.res; heap.canvas.height = HEAP_BOX.h * HEAP_BOX.res; }
  const g = heap.canvas.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, heap.canvas.width, heap.canvas.height);
  g.setTransform(HEAP_BOX.res, 0, 0, HEAP_BOX.res, -HEAP_BOX.x0 * HEAP_BOX.res, -HEAP_BOX.y0 * HEAP_BOX.res);
  for (const s of heap.slots) if (s.on) drawSeed(g, s.x, s.y, s.rot, s.v, 1, 1);
  heap.dirty = false;
}

// ------------------------------------------------------------------ pantry pile (chamber)
const CF = LAY.chamber_floor, CC = LAY.chamber_ceiling;
const PILE = { x0: 1130, x1: 1592, step: 4, h: [], canvas: null, box: { x0: 1090, y0: 560, w: 530, h: 440, res: 2 }, count: 0 };
for (let x = PILE.x0; x <= PILE.x1; x += PILE.step) PILE.h.push(0);
const pileFloor = x => interp(CF, x) + 8;
const pileCeil = x => interp(CC, x);
// heights are measured up from the local (curved) chamber floor, but the slope
// limit acts on the absolute surface, so the heap leans into the round corner
// of the room like a real pile of seeds
const PF = PILE.h.map((_, i) => pileFloor(PILE.x0 + i * PILE.step));
const PCAP = PILE.h.map((_, i) => {
  const x = PILE.x0 + i * PILE.step;
  const room = pileFloor(x) - pileCeil(x) - 24;
  const nearHam = Math.max(0, (x - 1128) * 0.95);   // taper into the tunnel mouth
  return Math.max(0, Math.min(room, nearHam));
});
const pileCap = i => PCAP[i];
const pileY = i => PF[i] - PILE.h[i];
const pileTopY = x => pileY(clamp(Math.round((x - PILE.x0) / PILE.step), 0, PILE.h.length - 1));
function pileRelax() {
  const H_ = PILE.h, max = 0.7 * PILE.step;
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 0; i < H_.length - 1; i++) {
      const d = pileY(i + 1) - pileY(i);          // > 0: column i stands higher
      if (d > max) {
        const m = Math.min((d - max) / 2, H_[i], PCAP[i + 1] - H_[i + 1]);
        if (m > 0) { H_[i] -= m; H_[i + 1] += m; }
      } else if (-d > max) {
        const m = Math.min((-d - max) / 2, H_[i + 1], PCAP[i] - H_[i]);
        if (m > 0) { H_[i + 1] -= m; H_[i] += m; }
      }
    }
  }
}
function pileLand(x) {
  // roll downhill (or off full columns), then deposit; returns resting position
  const H_ = PILE.h, n = H_.length;
  let i = clamp(Math.round((x - PILE.x0) / PILE.step), 0, n - 1);
  const room = j => j >= 0 && j < n && H_[j] < PCAP[j] - 1.5;
  for (let k = 0; k < 300; k++) {
    const l = i > 0 ? pileY(i - 1) : -Infinity, r = i < n - 1 ? pileY(i + 1) : -Infinity;
    if (!room(i)) {
      if (room(i + 1) && (r >= l || !room(i - 1))) i++;
      else if (room(i - 1)) i--;
      else if (i < n - 1) i++;
      else break;
      continue;
    }
    const y0 = pileY(i);
    if (room(i - 1) && l > y0 + 2.6 && l >= r) { i--; continue; }
    if (room(i + 1) && r > y0 + 2.6) { i++; continue; }
    break;
  }
  const xx = PILE.x0 + i * PILE.step + rnd(-2, 2);
  const restY = pileY(i) + rnd(-1, 3);
  const add = [5.2, 3.6, 2.2, 1.1];
  for (let k = -3; k <= 3; k++) {
    const j = i + k; if (j < 0 || j >= n) continue;
    H_[j] = Math.min(PCAP[j], H_[j] + add[Math.abs(k)] * 4.8);
  }
  pileRelax();
  PILE.count++;
  return [xx, restY];
}
function pileCanvas() {
  if (!PILE.canvas) {
    PILE.canvas = document.createElement('canvas');
    PILE.canvas.width = PILE.box.w * PILE.box.res; PILE.canvas.height = PILE.box.h * PILE.box.res;
    const g = PILE.canvas.getContext('2d');
    g.setTransform(PILE.box.res, 0, 0, PILE.box.res, -PILE.box.x0 * PILE.box.res, -PILE.box.y0 * PILE.box.res);
  }
  return PILE.canvas.getContext('2d');
}
function bakePileSeed(x, y, rot, v) {
  const g = pileCanvas();
  // soft contact shadow then the seed
  g.save();
  g.globalAlpha = 0.22; g.fillStyle = '#2a1c10';
  g.beginPath(); g.ellipse(x + 1, y + 3, 10, 4, rot, 0, Math.PI * 2); g.fill();
  g.restore();
  const shade = clamp(0.75 + (pileFloor(x) - y) / 300, 0.75, 1);
  // each landing seed stands for a loose handful: a couple more settle just under it
  for (let k = 0; k < 4; k++) {
    const fx = x + rnd(-14, 14), fy = y + rnd(4, 30);
    if (fy > pileFloor(fx) + 2) continue;
    drawSeed(g, fx, fy, (Math.random() < 0.5 ? 0 : Math.PI) + rnd(-0.7, 0.7), (Math.random() * 8) | 0, 1, 1);
    g.save(); g.globalAlpha = 0.18; g.fillStyle = '#1a1008'; g.beginPath(); g.ellipse(fx, fy, 12, 5, 0, 0, 6.29); g.fill(); g.restore();
  }
  drawSeed(g, x, y, rot, v, 1, 1);
  if (shade < 0.98) {
    g.save(); g.globalAlpha = (1 - shade) * 0.5; g.fillStyle = '#000';
    g.beginPath(); g.ellipse(x, y, 10, 4.5, rot, 0, Math.PI * 2); g.fill(); g.restore();
  }
}

// ------------------------------------------------------------------ flying seeds
const fly = [];     // {x,y,vx,vy,rot,vr,v,kind,...}
const floorSeeds = [];  // seeds lying on the surface
function spawnPour(x, y, dirx) {
  fly.push({ kind: 'pour', x, y, vx: dirx * rnd(170, 430), vy: rnd(-230, -40), rot: rnd(6.28), vr: rnd(-12, 12), v: (Math.random() * 8) | 0 });
}
function updateFly(dt) {
  for (let i = fly.length - 1; i >= 0; i--) {
    const f = fly[i];
    if (f.kind === 'pour' || f.kind === 'hop') {
      f.vy += 980 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.vr * dt;
      f.x = clamp(f.x, PILE.x0 + 4, PILE.x1 - 20);
      if (f.vy > 0 && f.y >= pileTopY(f.x) - 2) {
        const [rx, ry] = pileLand(f.x);
        bakePileSeed(rx, ry, (Math.random() < 0.5 ? 0 : Math.PI) + rnd(-0.55, 0.55), f.v);
        if (clickBudget > 0) { SFX.click(rx, 0.035 + rnd(0.03)); clickBudget--; }
        fly.splice(i, 1);
      }
    } else if (f.kind === 'toMouth') {
      f.t += dt / f.dur;
      const p = clamp(f.t, 0, 1);
      const m = ham.mouthWorld();
      const e = easeOut(p);
      f.x = lerp(f.sx, m[0], e); f.y = lerp(f.sy, m[1], e) - Math.sin(p * Math.PI) * 26;
      f.sc = 1 - 0.5 * p; f.rot += f.vr * dt;
      if (f.t >= 1) fly.splice(i, 1);
    } else if (f.kind === 'toDish') {
      f.vy += 900 * dt; f.x = lerp(f.x, f.slot.x, Math.min(1, dt * 3)); f.y += f.vy * dt; f.rot += f.vr * dt;
      if (f.y >= f.slot.y) {
        f.slot.on = true; f.slot.reserved = false; heap.count++; heap.dirty = true;
        if (clickBudget > 0) { SFX.clink(f.x, 0.025 + rnd(0.02)); clickBudget--; }
        fly.splice(i, 1);
      }
    } else if (f.kind === 'drop') {     // released by the player
      f.vy += 980 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.vr * dt; f.vx *= 0.99;
      if (f.y >= GROUND - 3 && f.vy > 0) {
        if (f.x > MOUTH[0] - MOUTH[2]) { f.kind = 'roll'; f.y = GROUND - 3; f.vy = 0; }
        else {
          if (Math.abs(f.vy) > 120) { f.vy *= -0.3; f.vx *= 0.5; SFX.click(f.x, 0.03); }
          else { floorSeeds.push({ x: f.x, y: GROUND - 2 + rnd(-2, 3), rot: f.rot, v: f.v }); fly.splice(i, 1); }
        }
      }
    } else if (f.kind === 'roll') {     // rolls to the burrow mouth and down the tunnel into the pile
      if (f.s === undefined) {
        f.vx = (MOUTH[0] - f.x) * 2.2;
        f.x += f.vx * dt; f.rot += f.vx * dt * 0.1;
        if (Math.abs(f.x - MOUTH[0]) < 6) { f.s = sOfX(MOUTH[0]); f.sp = 160; }
      } else {
        f.sp += 260 * dt; f.s += f.sp * dt;
        const p = pathAt(f.s); f.x = p.x; f.y = p.y - 4; f.rot += f.sp * dt * 0.08;
        if (f.s >= S_UNLOAD - 10) { f.kind = 'pour'; f.vx = 120; f.vy = -60; }
      }
    }
  }
}
function drawFly() {
  for (const f of fly) {
    if (f.kind === 'held') continue;
    drawSeed(ctx, f.x, f.y, f.rot, f.v, f.sc || 1);
  }
}

// ------------------------------------------------------------------ scoop (refill)
const scoop = { on: false, t: 0, x: 0, y: 0, rot: 0, full: true, poured: 0, cool: 0 };
function callScoop() { if (scoop.on || scoop.cool > 0) return; scoop.on = true; scoop.t = 0; scoop.full = true; scoop.poured = 0; SFX.swoosh(200); }
function updateScoop(dt) {
  scoop.cool = Math.max(0, scoop.cool - dt);
  if (!scoop.on) return;
  scoop.t += dt;
  const t = scoop.t;
  const hx = DISH.cx + 130, hy = DISH.rim_y - 150;
  if (t < 0.9) { const e = ease(t / 0.9); scoop.x = lerp(-60, hx, e); scoop.y = lerp(-160, hy, e); scoop.rot = 0; }
  else if (t < 1.5) { const e = ease((t - 0.9) / 0.6); scoop.x = hx; scoop.y = hy; scoop.rot = -e * 1.75; }
  else if (t < 3.0) {
    scoop.rot = -1.75 - Math.sin((t - 1.5) * 9) * 0.05;
    // pour from the lip
    const want = Math.floor((t - 1.5) / 1.5 * 95);
    while (scoop.poured < want) {
      scoop.poured++;
      const slot = heapFreeSlots(1)[0];
      if (!slot) break;
      const lip = scoopLip();
      fly.push({ kind: 'toDish', x: lip[0] + rnd(-6, 6), y: lip[1], vx: 0, vy: rnd(0, 60), rot: rnd(6.28), vr: rnd(-10, 10), v: slot.v, slot });
    }
    clickBudget = Math.min(clickBudget + 1, 6);
    if (t > 2.4) scoop.full = false;
  } else if (t < 3.5) { const e = ease((t - 3.0) / 0.5); scoop.rot = lerp(-1.75, 0, e); }
  else if (t < 4.4) { const e = ease((t - 3.5) / 0.9); scoop.x = lerp(hx, -80, e); scoop.y = lerp(hy, -180, e); }
  else { scoop.on = false; scoop.cool = 4; }
}
function scoopMat() { return WM.t(scoop.x, scoop.y).r(scoop.rot).t(-LAY.scoop.cupx, -70); }
function scoopLip() { const M = new Mat().t(scoop.x, scoop.y).r(scoop.rot).t(-LAY.scoop.cupx, -70); return M.ap(LAY.scoop.lipx, LAY.scoop.lipy); }
function drawScoop() {
  if (!scoop.on) return;
  setM(scoopMat());
  // the long wooden handle runs on out of the picture (someone off-screen holds it)
  ctx.save();
  ctx.translate(246, 11.6); ctx.rotate(-0.384);
  const gr = ctx.createLinearGradient(0, -7, 0, 7);
  gr.addColorStop(0, '#9c7a52'); gr.addColorStop(0.35, '#dcb47e'); gr.addColorStop(0.6, '#c99f6a'); gr.addColorStop(1, '#8a6844');
  ctx.fillStyle = gr;
  ctx.beginPath(); ctx.moveTo(-6, -7.1); ctx.lineTo(900, -6.2); ctx.lineTo(900, 6.2); ctx.lineTo(-6, 7.1); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.drawImage(scoop.full ? IMG.scoop_full : IMG.scoop_empty, 0, 0);
}

// ------------------------------------------------------------------ the hamster
const ham = {
  s: S_START, x: 0, y: 0, ang: 0, dir: -1, turn: 1,
  pose: 0,                 // 0 stand .. 1 sit
  headRot: 0, headRotT: 0, headTilt: 0,
  cheek: 0, cheekVis: 0, pop: 0,
  cheekCont: null,         // continuous pouch fullness while it is being emptied
  squeeze: 0,              // paws pressing the pouches (0..1)
  jig: { y: 0, v: 0 },     // pouch jiggle spring (fraction of stretch)
  stepKick: 0,             // a foot just landed
  headAng: 0, headAngV: 0, headAngA: 0,
  noseTw: 0, noseTwNext: 0.5, noseTwT: 0,
  walkAmt: 0, walkPh: 0, stepAcc: 0,
  breathPh: 0, breathRate: 1.6,
  blink: -1, blinkNext: 2, sleepy: 0,
  earN: 0, earF: 0, earNT: 0, earFT: 0, earNext: 3,
  sniff: 0, sniffT: 0, noseOff: 0, sniffNext: 1.5,
  pawLift: 0,              // stand: near front paw raised to the cheek
  hands: { nx: 2.35, ny: 5.35, nr: 18, fx: 2.05, fy: 5.55, fr: 8 },
  lean: 0, saccNext: 1, look: 0, lookT: 0,
  firstTrip: true, loadTarget: 8, trips: 0,
  script: null,
};
const HEAD_N = HAM.cheeks.length - 1;   // pouch sprite levels (0 .. HEAD_N)
const CHEEK_MAX = 8;                      // mouthfuls a pouch pair can hold
const load = () => clamp(ham.cheekVis / CHEEK_MAX, 0, 1);

function hamBase() {
  // world-space frame of the hamster (y down; model y must be negated)
  const sx = ham.dir * ham.turn * HS;
  return new Mat().t(ham.x, ham.y).r(ham.ang).s(sx, HS);
}
function neckPos() {
  const ns = AN.neck_stand, nt = AN.neck_sit;
  const p = ease(ham.pose);
  return [lerp(ns[0], nt[0], p), lerp(ns[1], nt[1], p)];
}
function bodyFrame(base) {
  // waddle: the heavier the pouches, the more the body rocks over each
  // stepping foot and shifts its weight
  const ph = ham.walkPh, wa = ham.walkAmt, L = load();
  const bob = (1 - Math.cos(2 * ph)) * 0.5 * (0.13 + 0.06 * L) * wa;
  const roll = Math.sin(ph) * (1.1 + 3.4 * L) * wa * DEG;
  const shift = Math.sin(ph) * 0.12 * L * wa;
  return base.t(shift, -bob).r(-roll);
}
function headLag() {
  // heavy cheeks swing a beat behind the body
  const L = load();
  return -Math.sin(ham.walkPh - 0.9) * (0.6 + 2.6 * L) * ham.walkAmt;
}
function headFrame(base) {
  const b = breath();
  const [nx, ny] = neckPos();
  const rot = (lerp(0, AN.sit_head_rot, ease(ham.pose)) + ham.headRot + ham.headTilt + headLag()) * DEG;
  const sq = 1 + 0.07 * ham.pop;
  return bodyFrame(base).t(nx * (1 + b * 0.2), -ny * (1 + b * 0.5)).r(-rot).s(sq, 1 + 0.04 * ham.pop);
}
function breath() { return Math.sin(ham.breathPh) * 0.012 * (1 - 0.5 * ham.walkAmt); }

// ---- local warps: breathing flanks, breathing / jiggling / squeezed pouches
// A layer is redrawn into an offscreen canvas in thin strips, each strip
// stretched a little about a pivot line (no seams: strips are pixel aligned),
// then the result is drawn with the layer's usual transform.
const WARP_N = 22, warpPool = {};
function drawWarp(slot, name, M, alpha, spec) {
  if (alpha <= 0.003) return;
  const info = LYR[name], img = IMG[name];
  const pw = img.width, ph = img.height, ppu = pw / info.w;
  const vert = spec.axis === 'v';
  const pad = Math.ceil((vert ? ph : pw) * 0.12);
  const cw = vert ? pw : pw + 2 * pad, chh = vert ? ph + 2 * pad : ph;
  let c = warpPool[slot];
  if (!c) c = warpPool[slot] = document.createElement('canvas');
  if (c.width !== cw || c.height !== chh) { c.width = cw; c.height = chh; }
  const g = c.getContext('2d');
  g.clearRect(0, 0, cw, chh);
  const scaleAt = m => { let k = 1; for (const [cx, sg, a] of spec.bumps) k += a * Math.exp(-(((m - cx) / sg) ** 2)); return k; };
  if (vert) {
    const pr = (info.y - spec.piv) * ppu;           // pivot row in image pixels
    for (let k = 0; k < WARP_N; k++) {
      const x0 = Math.round(k * pw / WARP_N), x1 = Math.round((k + 1) * pw / WARP_N);
      const sc = scaleAt(info.x + (x0 + x1) / 2 / ppu);
      g.drawImage(img, x0, 0, x1 - x0, ph, x0, pad + pr * (1 - sc), x1 - x0, ph * sc);
    }
    setM(WM.mul(M)); ctx.globalAlpha = alpha;
    ctx.drawImage(c, info.x, -(info.y + pad / ppu), info.w, chh / ppu);
  } else {
    const pc = (spec.piv - info.x) * ppu;           // pivot column in image pixels
    for (let k = 0; k < WARP_N; k++) {
      const y0 = Math.round(k * ph / WARP_N), y1 = Math.round((k + 1) * ph / WARP_N);
      const sc = scaleAt(info.y - (y0 + y1) / 2 / ppu);
      g.drawImage(img, 0, y0, pw, y1 - y0, pad + pc * (1 - sc), y0, pw * sc, y1 - y0);
    }
    setM(WM.mul(M)); ctx.globalAlpha = alpha;
    ctx.drawImage(c, info.x - pad / ppu, -info.y, cw / ppu, info.h);
  }
  ctx.globalAlpha = 1;
}
function flankSpec(sit) {
  // ribs and belly rise and fall; mostly the belly line moves
  const b = Math.sin(ham.breathPh) * (0.024 - 0.01 * ham.walkAmt);
  return sit ? { axis: 'h', piv: -2.6, bumps: [[4.2, 2.0, b * 1.2]] }
             : { axis: 'v', piv: 6.5, bumps: [[0.2, 2.4, b]] };
}
function pouchSpec(level) {
  const a = AN.cheek[level];
  const L = load();
  const br = Math.sin(ham.breathPh + 0.7) * (0.012 + 0.012 * L) * (1 - 0.4 * ham.walkAmt);
  const amp = br + ham.jig.y - 0.09 * ham.squeeze * (0.3 + 0.7 * L);
  return { axis: 'v', piv: a[1] + a[3] * 0.55, bumps: [[a[0], a[2] * 0.85, amp]] };
}
ham.mouthWorld = function () { return headFrame(hamBase()).ap(AN.mouth[0], -AN.mouth[1]); };
ham.headWorld = function () { return headFrame(hamBase()).ap(1.0, -0.2); };

function drawL(name, M, alpha = 1, dark = false) {
  const info = LYR[name];
  if (alpha <= 0.003) return;
  setM(WM.mul(M));
  ctx.globalAlpha = alpha;
  ctx.drawImage(dark ? DARK[name] : IMG[name], info.x, -info.y, info.w, info.h);
  ctx.globalAlpha = 1;
}
function drawHamster() {
  const base = hamBase();
  const p = ease(ham.pose);
  const b = breath();
  // soft contact shadow
  setM(WM.mul(new Mat().t(ham.x, ham.y).r(ham.ang)));
  const sw = (5.6 - p * 1.6 + load() * 1.9) * HS, sh = 1.0 * HS;
  const gr = ctx.createRadialGradient(0, 0, 1, 0, 0, sw);
  gr.addColorStop(0, 'rgba(40,24,10,0.34)'); gr.addColorStop(1, 'rgba(40,24,10,0)');
  ctx.save(); ctx.scale(1, sh / sw); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(ham.dir * (0.4 + p * 0.3) * HS, 0, sw, 0, 6.29); ctx.fill(); ctx.restore();

  const body = bodyFrame(base);
  const bodyS = body.s(1 + b * 0.15, 1 + b * 0.3);
  const fs = AN.feet_stand;
  const ph = ham.walkPh, wa = ham.walkAmt;
  const footM = (a, off, raise = 0) => {
    const phi = ph + off;
    const dx = -Math.cos(phi) * 0.62 * wa;
    const lift = Math.max(0, Math.sin(phi)) * 0.42 * wa + raise;
    return base.t(a[0] + dx, -(a[1] + lift)).r(Math.max(0, Math.sin(phi)) * 0.25 * wa);
  };
  const standA = 1 - p, sitA = p;
  // far side limbs
  drawL('foot_f', footM(fs.ff, Math.PI), standA, true);
  drawL('foot_h', footM(fs.hf, 0), standA, true);
  drawL('foot_h', base.t(0.55, -1.62), sitA, true);
  const hf = headFrame(base);
  // far ear
  drawL('ear_f', hf.t(LYR.ear_f.px, -LYR.ear_f.py).r(-ham.earF * DEG).t(-LYR.ear_f.px, LYR.ear_f.py), 1);
  // bodies (cross-fade without see-through)
  if (p < 0.5) { drawWarp('b0', 'body_stand', bodyS, 1, flankSpec(false)); drawWarp('b1', 'body_sit', bodyS, p * 2, flankSpec(true)); }
  else { drawWarp('b0', 'body_sit', bodyS, 1, flankSpec(true)); drawWarp('b1', 'body_stand', bodyS, (1 - p) * 2, flankSpec(false)); }
  // near feet
  const paw = ham.pawLift;
  if (standA > 0.01) {
    drawL('foot_h', footM(fs.hn, Math.PI), standA);
    const fM = paw > 0.01 ? base.t(fs.fn[0] + 0.5 * paw, -(fs.fn[1] + 1.9 * paw)).r(-0.9 * paw) : footM(fs.fn, 0);
    drawL('foot_f', fM, standA);
  }
  drawL('foot_h', base.t(0.95, -1.62), sitA);
  // head group
  const chv = clamp(ham.cheekVis / CHEEK_MAX * HEAD_N, 0, HEAD_N);
  const i0 = Math.floor(chv), fr = chv - i0;
  drawWarp('h0', 'head_' + i0, hf, 1, pouchSpec(i0));
  if (fr > 0.03 && i0 < HEAD_N) drawWarp('h1', 'head_' + (i0 + 1), hf, fr, pouchSpec(i0 + 1));
  if (ham.blink >= 0) drawL('lid_' + ham.blink, hf, 1);
  else if (ham.sleepy > 0.05) drawL('lid_' + (ham.sleepy > 0.75 ? 2 : ham.sleepy > 0.4 ? 1 : 0), hf, 1);
  drawWhiskers(hf);
  const nz = AN.nose, flare = 1 + ham.noseOff * 1.6;
  drawL('nose', hf.t(nz[0], -nz[1] - ham.noseOff).s(flare, 1 + ham.noseOff * 0.8).t(-nz[0], nz[1]), 1);
  drawL('ear_n', hf.t(LYR.ear_n.px, -LYR.ear_n.py).r(-ham.earN * DEG).t(-LYR.ear_n.px, LYR.ear_n.py), 1);
  // hands (sit)
  if (sitA > 0.02) {
    const hd = ham.hands;
    const bf = bodyFrame(base);
    drawL('hand', bf.t(hd.fx, -hd.fy).r(-hd.fr * DEG), sitA, true);
    drawL('hand', bf.t(hd.nx, -hd.ny).r(-hd.nr * DEG), sitA);
  }
}
// Whiskers are springy: every footstep and head turn sets them swinging,
// the tips trail behind the roots, and while sniffing they whisk back and
// forth together the way rodents sweep them.
const WHISK = [];
for (let i = 0; i < 7; i++) WHISK.push({ r: i % 3, a: -26 + i * 9 + rnd(-3, 3), L: rnd(2.6, 3.9), c: Math.random() < 0.3 ? 'rgba(70,55,45,0.45)' : 'rgba(255,250,240,0.6)', ph: rnd(6), th: 0, v: 0, k: rnd(0.75, 1.25) });
function updateWhiskers(dt) {
  const L = load();
  const kick = ham.stepKick; ham.stepKick = 0;
  for (const w of WHISK) {
    const om = 2 * Math.PI * 6.5 * (1.15 - w.L * 0.08), z = 0.14;
    if (kick) w.v += kick * (3.2 + 4.5 * L) * w.k * (0.7 + 0.6 * Math.random());
    const acc = -om * om * w.th - 2 * z * om * w.v - ham.headAngA * 0.5 * w.k;
    w.v += acc * dt; w.th += w.v * dt;
    w.th = clamp(w.th, -0.5, 0.5);
  }
}
function drawWhiskers(hf) {
  setM(WM.mul(hf));
  ctx.lineCap = 'round';
  const t = TIME;
  const whisk = Math.sin(t * 2 * Math.PI * 8) * 9 * ham.sniff;     // active whisking
  for (const w of WHISK) {
    const r = AN.whisk[w.r];
    const idle = Math.sin(t * 1.7 + w.ph) * 1.4;
    const a = (w.a + whisk * (0.8 + 0.1 * w.r) + idle) * DEG - w.th;
    // the whisker pad rides on the twitching nose
    const x0 = r[0] - 0.15 + ham.noseOff * 0.4, y0 = -r[1] - ham.noseOff * 0.7;
    const bend = -w.v * 0.045;                                     // tip lags the swing
    const ex = x0 + Math.cos(a + bend) * w.L, ey = y0 - Math.sin(a + bend) * w.L;
    const cx = x0 + Math.cos(a) * w.L * 0.5, cy = y0 - Math.sin(a) * w.L * 0.5 - 0.25;
    ctx.strokeStyle = w.c;
    ctx.lineWidth = 0.045;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, ex, ey + 0.35); ctx.stroke();
  }
}

// procedural life: breathing, blinking, ears, nose, small head moves
function updateHamLife(dt) {
  const h = ham;
  h.breathPh += dt * Math.PI * 2 * h.breathRate;
  // blink
  h.blinkNext -= dt;
  if (h.blink >= 0) {
    h.blinkT += dt;
    const seq = [0, 1, 2, 2, 1, 0];
    const k = Math.floor(h.blinkT / 0.028);
    h.blink = k < seq.length ? seq[k] : -1;
  } else if (h.blinkNext <= 0) {
    h.blink = 0; h.blinkT = 0; h.blinkNext = rnd(1.8, 5.5);
    if (Math.random() < 0.18) h.blinkNext = 0.35;   // double blink
  }
  // ears
  h.earNext -= dt;
  if (h.earNext <= 0) {
    h.earNext = rnd(2, 6);
    if (Math.random() < 0.5) h.earNT = rnd(-12, 10); else h.earFT = rnd(-12, 10);
    setTimeout(() => { h.earNT = 0; h.earFT = 0; }, 260 + rnd(300));
  }
  h.earN += (h.earNT - h.earN) * Math.min(1, dt * 18);
  h.earF += (h.earFT - h.earF) * Math.min(1, dt * 18);
  // nose sniff bursts
  h.sniffNext -= dt;
  if (h.sniffNext <= 0) { h.sniffT = rnd(0.6, 1.6); h.sniffNext = rnd(1.2, 4); }
  if (h.sniffT > 0) { h.sniffT -= dt; h.sniff = Math.min(1, h.sniff + dt * 8); if (Math.random() < dt * 3) SFX.sniff(h.x); }
  else h.sniff = Math.max(0, h.sniff - dt * 5);
  // even at rest the nose never stops: little runs of quick twitches
  h.noseTwNext -= dt;
  if (h.noseTwNext <= 0) { h.noseTwT = rnd(0.25, 0.6); h.noseTwNext = rnd(0.5, 1.6); }
  h.noseTwT -= dt;
  h.noseTw += ((h.noseTwT > 0 ? 1 : 0.25) - h.noseTw) * Math.min(1, dt * 10);
  const tw = Math.max(0, Math.sin(TIME * 2 * Math.PI * 6.5)) ** 2;
  h.noseOff = tw * (0.05 * h.noseTw + 0.075 * h.sniff);
  // head micro saccades
  h.saccNext -= dt;
  if (h.saccNext <= 0) { h.saccNext = rnd(0.7, 2.6); h.headTiltT = rnd(-3.5, 4); }
  h.headTilt += ((h.headTiltT || 0) - h.headTilt) * Math.min(1, dt * 6);
  // pouch fullness: follows the mouthful count, or the continuous value while emptying
  const target = h.cheekCont !== null ? h.cheekCont : h.cheek;
  h.cheekVis += (target - h.cheekVis) * Math.min(1, dt * (h.cheekCont !== null ? 14 : 9));
  h.pop = Math.max(0, h.pop - dt * 4);
  // pouch jiggle: a soft spring that every footfall (and every new mouthful) sets going
  {
    const L = load(), om = 2 * Math.PI * 4.2, z = 0.22;
    if (h.stepKick) h.jig.v += 0.95 * L;
    h.jig.v += (-om * om * h.jig.y - 2 * z * om * h.jig.v) * dt;
    h.jig.y = clamp(h.jig.y + h.jig.v * dt, -0.08, 0.08);
  }
  h.headRot += (h.headRotT - h.headRot) * Math.min(1, dt * 14);
  // head angular acceleration (drives the whiskers' inertia)
  if (dt > 0) {
    const ang = (h.headRot + h.headTilt + headLag()) * DEG;
    const v = (ang - h.headAng) / dt;
    h.headAngA = clamp((v - h.headAngV) / dt, -400, 400);
    h.headAngV = v; h.headAng = ang;
  }
  updateWhiskers(dt);
  h.turn += ((h.turnT === undefined ? 1 : h.turnT) - h.turn) * Math.min(1, dt * 14);
  // position from path
  const pa = pathAt(h.s);
  h.x = pa.x; h.y = pa.y;
  const surf = onSurface(h.s) || h.s > S_UNLOAD - 25;
  const targetAng = surf ? (h.s > S_UNLOAD - 25 ? pa.ang * 0.5 : 0) : pa.ang;
  h.ang += (targetAng - h.ang) * Math.min(1, dt * 8);
}

// ------------------------------------------------------------------ behaviour scripts (generators)
let DT = 0, TIME = 0;
let TIME_SCALE = 1;           // only changed by automated playtests (slow motion capture)
let intent = null;            // set by the player
let lastInput = -100;
function* wait(sec) { let t = 0; while (t < sec) { t += DT; yield; } }
function* tween(obj, key, to, dur, fn = ease) {
  const from = obj[key]; let t = 0;
  while (t < dur) { t += DT; obj[key] = lerp(from, to, fn(Math.min(1, t / dur))); yield; }
  obj[key] = to;
}
function* toPose(p, dur = 0.28) { if (Math.abs(ham.pose - p) < 0.01) return; yield* tween(ham, 'pose', p, dur, x => x); }
function* turnTo(dir) {
  if (ham.dir === dir) return;
  ham.turnT = 0.15; yield* wait(0.09);
  ham.dir = dir; ham.turn = 0.15; ham.turnT = 1; yield* wait(0.1);
}
function speedNow() { return (onSurface(ham.s) ? 165 : 150) * (1 - 0.04 * ham.cheek); }
function* walkTo(sT, { interruptible = true } = {}) {
  yield* toPose(0, 0.22);
  const dir = Math.sign(sT - ham.s) || ham.dir;
  if (Math.abs(sT - ham.s) > 2) yield* turnTo(dir);
  while (Math.abs(sT - ham.s) > 1) {
    if (intent && intent.type === 'pet') { intent = null; ham.walkAmt = 0; yield* react(); yield* turnTo(dir); }
    if (interruptible && intent && intent.type !== 'pet' && intent.interrupts) return false;
    const sp = speedNow();
    const step = Math.min(sp * DT, Math.abs(sT - ham.s));
    ham.s += step * dir;
    ham.walkAmt = Math.min(1, ham.walkAmt + DT * 6);
    const prev = ham.walkPh;
    ham.walkPh += step / 58 * Math.PI * 2;
    if (Math.floor(prev / Math.PI) !== Math.floor(ham.walkPh / Math.PI)) { SFX.step(ham.x, !onSurface(ham.s)); ham.stepKick = 1; }
    yield;
  }
  while (ham.walkAmt > 0.01) { ham.walkAmt = Math.max(0, ham.walkAmt - DT * 6); yield; }
  ham.walkAmt = 0;
  return true;
}
function* sniffAround(dur = 1.2) {
  ham.sniffT = dur; ham.headRotT = 12;
  yield* wait(dur * 0.5);
  ham.headRotT = 5;
  yield* wait(dur * 0.5);
  ham.headRotT = 0;
}
function* react() {
  SFX.squeak(ham.x);
  const wasPose = ham.pose;
  ham.earNT = -14; ham.earFT = -14;
  if (onSurface(ham.s) || ham.s > S_UNLOAD - 30) yield* toPose(1, 0.22);
  ham.headRotT = 14; ham.sniffT = 1.0;
  ham.blink = 0; ham.blinkT = 0;
  yield* wait(0.5);
  ham.headRotT = 6; ham.headTiltT = 8;
  yield* wait(0.6);
  ham.earNT = 0; ham.earFT = 0; ham.headRotT = 0;
  if (wasPose < 0.5) yield* toPose(0, 0.25);
}
function* groom() {
  yield* toPose(1, 0.26);
  const h = ham.hands, rest = { ...h };
  ham.headRotT = -6;
  let t = 0;
  const dur = rnd(2.2, 3.2);
  while (t < dur) {
    t += DT;
    const k = Math.min(1, t / 0.3) * Math.min(1, (dur - t) / 0.3);
    const w = t * 9;
    h.nx = lerp(rest.nx, 3.55 + Math.cos(w) * 0.35, k); h.ny = lerp(rest.ny, 7.25 + Math.sin(w) * 0.32, k); h.nr = lerp(rest.nr, 40 + Math.sin(w) * 10, k);
    h.fx = lerp(rest.fx, 3.25 + Math.cos(w + 2.6) * 0.3, k); h.fy = lerp(rest.fy, 7.35 + Math.sin(w + 2.6) * 0.3, k); h.fr = lerp(rest.fr, 34, k);
    ham.sleepy = 0.55 * k;
    ham.headRotT = -6 + Math.sin(w * 0.5) * 4;
    if (Math.random() < DT * 4) noise(0.05, { vol: 0.012, f: 2500, q: 0.8 });
    yield;
  }
  Object.assign(h, rest); ham.sleepy = 0; ham.headRotT = 0;
  yield* wait(0.2);
  yield* toPose(0, 0.26);
}
function nearestFloorSeed() {
  let best = null, bd = 1e9;
  for (const f of floorSeeds) { const d = Math.abs(f.x - ham.x); if (d < bd) { bd = d; best = f; } }
  return best;
}
function* dip() {
  // dive into the dish (or a dropped seed), grab seeds, stuff them into the pouch
  ham.headRotT = -24; ham.sniffT = 0.5;
  yield* wait(0.26);
  const m = ham.mouthWorld();
  let got = 0;
  const fs = nearestFloorSeed();
  if (fs && Math.abs(fs.x - m[0]) < 70) {
    floorSeeds.splice(floorSeeds.indexOf(fs), 1);
    fly.push({ kind: 'toMouth', sx: fs.x, sy: fs.y, x: fs.x, y: fs.y, t: 0, dur: 0.2, rot: fs.rot, vr: 8, v: fs.v });
    got = 1;
  } else {
    const taken = heapTake(m[0] - 26 * ham.dir, m[1] + 10, 5);
    taken.forEach((s, k) => fly.push({ kind: 'toMouth', sx: s.x, sy: s.y, x: s.x, y: s.y, t: -k * 0.05, dur: 0.22, rot: s.rot, vr: rnd(-9, 9), v: s.v }));
    got = taken.length;
  }
  if (got) SFX.crunch(ham.x);
  yield* wait(0.24);
  ham.headRotT = 6;
  if (got) {
    ham.cheek = Math.min(CHEEK_MAX, ham.cheek + 1);
    ham.pop = 1; ham.jig.v += 0.5;
    SFX.pop(ham.cheek, ham.x);
  }
  // paw tucks the seeds in
  yield* tween(ham, 'pawLift', 1, 0.14);
  for (let k = 0; k < 3; k++) { ham.headTilt = (k % 2 ? 3 : -3); yield* wait(0.07); }
  yield* tween(ham, 'pawLift', 0, 0.14);
  ham.headRotT = 0;
  yield* wait(0.1);
  return got > 0;
}
function* goEat() {
  const fs = nearestFloorSeed();
  if (fs && (heap.count === 0 || Math.abs(fs.x - ham.x) < Math.abs(472 - ham.x))) {
    const tx = clamp(fs.x + (ham.x > fs.x ? 1 : -1) * 6.4 * HS, 30, 560);
    const done = yield* walkTo(sOfX(tx));
    if (!done) return;
    yield* turnTo(fs.x < ham.x ? -1 : 1);
    yield* dip();
    return;
  }
  if (Math.abs(ham.s - S_DISH) > 4) {
    const done = yield* walkTo(S_DISH);
    if (!done) return;
  }
  yield* turnTo(-1);
  const ok = yield* dip();
  if (!ok) yield* wait(0.3);
}
function* goHomeAndUnload() {
  const done = yield* walkTo(S_UNLOAD, { interruptible: false });
  if (!done) return;
  yield* turnTo(1);
  yield* unload();
  ham.trips++;
  ham.firstTrip = false;
  ham.loadTarget = 5 + ((Math.random() * 3) | 0);
}
function* unload() {
  yield* toPose(1, 0.3);
  const start = ham.cheek;
  if (start <= 0) { yield* wait(0.4); yield* toPose(0); return; }
  const big = ham.firstTrip;
  const total = big ? 200 : start * 12;
  const rate = big ? 54 : 30;
  if (big) SFX.chime();
  const h = ham.hands, rest = { ...h };
  ham.headRotT = -10;
  let poured = 0, t = 0, acc = 0;
  ham.cheekCont = start;
  while (poured < total) {
    t += DT;
    const k = Math.min(1, t / 0.25);
    const w = t * 10;
    const push = (Math.sin(w) + 1) / 2;
    ham.squeeze = push * k;               // paws press the pouches forward
    h.nx = lerp(rest.nx, 2.0 + push * 1.25, k); h.ny = lerp(rest.ny, 5.9 + push * 0.35, k); h.nr = lerp(rest.nr, 62 - push * 30, k);
    h.fx = lerp(rest.fx, 1.8 + (1 - push) * 1.1, k); h.fy = lerp(rest.fy, 6.0 + (1 - push) * 0.3, k); h.fr = lerp(rest.fr, 55 - (1 - push) * 25, k);
    ham.headRotT = -10 + push * 3;
    if (t > 0.3) {
      acc += rate * DT * (0.35 + 1.3 * push);   // seeds come out in spurts with each push
      while (acc >= 1 && poured < total) {
        acc -= 1; poured++;
        const m = ham.mouthWorld();
        spawnPour(m[0] + rnd(-3, 3), m[1] + rnd(-2, 4), 1);
      }
      clickBudget = Math.min(clickBudget + DT * 40, 10);
      // the pouches shrink smoothly as they empty
      ham.cheekCont = start * (1 - poured / total);
      ham.cheek = Math.max(0, Math.ceil(ham.cheekCont - 0.001));
    }
    yield;
  }
  ham.cheek = 0; ham.cheekCont = 0;
  for (let q = 0; q < 12; q++) { ham.squeeze *= 0.75; yield; }
  ham.squeeze = 0; ham.cheekCont = null;
  Object.assign(h, rest);
  ham.headRotT = 0;
  yield* wait(0.6);
  if (big) { yield* groom(); }
  yield* toPose(0, 0.3);
}
function* idleBit() {
  const r = Math.random();
  if (onSurface(ham.s) && r < 0.35) yield* groom();
  else if (r < 0.7) yield* sniffAround(rnd(0.9, 1.6));
  else yield* wait(rnd(0.6, 1.4));
}
function* brain() {
  // start: walking up the tunnel to the surface
  ham.dir = -1;
  yield* walkTo(sOfX(545), { interruptible: false });
  yield* sniffAround(1.0);
  while (true) {
    if (intent) {
      const it = intent; intent = null;
      if (it.type === 'pet') { yield* react(); continue; }
      if (it.type === 'eat') {
        if (heap.count === 0 && floorSeeds.length === 0) callScoop();
        if (ham.cheek < CHEEK_MAX && (heap.count > 0 || floorSeeds.length)) { yield* goEat(); continue; }
        if (ham.cheek > 0) { yield* goHomeAndUnload(); continue; }
      }
      if (it.type === 'home') { if (ham.cheek > 0) { yield* goHomeAndUnload(); continue; } yield* walkTo(S_UNLOAD); yield* sniffAround(1); continue; }
      if (it.type === 'walk') { yield* walkTo(sOfX(clamp(it.x, 30, 560))); yield* sniffAround(0.8); continue; }
    }
    if (ham.cheek >= ham.loadTarget || (ham.cheek > 0 && heap.count === 0 && floorSeeds.length === 0 && !scoop.on)) {
      yield* goHomeAndUnload(); continue;
    }
    if (heap.count > 0 || floorSeeds.length) {
      // little pauses between mouthfuls feel natural (but not on the first trip)
      if (!ham.firstTrip && ham.cheek > 0 && Math.random() < 0.12) yield* sniffAround(0.8);
      yield* goEat(); continue;
    }
    if (!scoop.on) callScoop();
    if (!onSurface(ham.s)) { yield* walkTo(S_DISH); continue; }
    yield* idleBit();
  }
}
ham.script = brain();

// auto refill when the dish runs low
let lowTimer = 0;
function updateDish(dt) {
  if (heap.count < 12 && !scoop.on) { lowTimer += dt; if (lowTimer > 2.5) { callScoop(); lowTimer = 0; } }
  else lowTimer = 0;
}

// ------------------------------------------------------------------ input
const ripples = [];
let held = null, downAt = null;
function toWorld(e) {
  const r = cv.getBoundingClientRect();
  return [(e.clientX - r.left - OX) / SC, (e.clientY - r.top - OY) / SC];
}
function hamHit(x, y) {
  const c = new Mat().t(ham.x, ham.y).r(ham.ang).s(ham.dir * HS, HS).ap(1.2, -3.2);
  return Math.hypot(x - c[0], (y - c[1]) * 1.2) < 6.2 * HS;
}
function dishHit(x, y) { return x > DISH.cx - 175 && x < DISH.cx + 175 && y > DISH.rim_y - 120 && y < DISH.rim_y + 95; }
cv.addEventListener('pointerdown', e => {
  e.preventDefault();
  initAudio();
  lastInput = TIME;
  const [x, y] = toWorld(e);
  downAt = { x, y, t: TIME, id: e.pointerId };
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  ripples.push({ x, y, t: 0 });
  // grab a seed out of the dish to hand-feed
  if (dishHit(x, y) && heap.count > 0 && !hamHit(x, y)) {
    const s = heapTake(x, y, 1)[0];
    if (s) {
      held = { kind: 'held', x: s.x, y: s.y, tx: x, ty: y, rot: s.rot, vr: 0, v: s.v, px: x, py: y, vx: 0, vy: 0 };
      fly.push(held);
      SFX.click(x, 0.05);
    }
  }
});
cv.addEventListener('pointermove', e => {
  if (!held) return;
  const [x, y] = toWorld(e);
  held.vx = (x - held.tx) / Math.max(DT, 0.016); held.vy = (y - held.ty) / Math.max(DT, 0.016);
  held.tx = x; held.ty = y;
});
function endPointer(e) {
  if (!downAt) return;
  const [x, y] = toWorld(e);
  const moved = Math.hypot(x - downAt.x, y - downAt.y);
  if (held) {
    const m = ham.mouthWorld();
    const i = fly.indexOf(held);
    if (Math.hypot(held.x - m[0], held.y - m[1]) < 110 && ham.cheek < CHEEK_MAX && ham.pose < 0.5) {
      // hand-fed!
      held.kind = 'toMouth'; held.sx = held.x; held.sy = held.y; held.t = 0; held.dur = 0.18; held.vr = 8;
      ham.cheek = Math.min(CHEEK_MAX, ham.cheek + 1); ham.pop = 1; ham.jig.v += 0.5;
      setTimeout(() => { SFX.crunch(ham.x); SFX.pop(ham.cheek, ham.x); }, 120);
      ham.headRotT = -8; setTimeout(() => { ham.headRotT = 0; }, 260);
    } else if (moved < 18) {
      // a simple tap on the dish: put the seed back and call the hamster over
      if (i >= 0) fly.splice(i, 1);
      heapFill(1);
      if (heap.count < 25) callScoop();
      intent = { type: 'eat', interrupts: true };
    } else {
      held.kind = 'drop'; held.vx = clamp(held.vx * 0.4, -300, 300); held.vy = clamp(held.vy * 0.4, -400, 200);
      held.vr = rnd(-10, 10);
    }
    held = null;
  } else if (moved < 40) {
    onTap(x, y);
  }
  downAt = null;
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
function onTap(x, y) {
  SFX.tap(x);
  if (hamHit(x, y)) { intent = { type: 'pet' }; return; }
  if (dishHit(x, y)) {
    if (heap.count < 25) callScoop();
    intent = { type: 'eat', interrupts: true }; return;
  }
  // the pantry pile: seeds tumble
  if (x > 1180 && y > pileCeil(x) && y < 1000 && PILE.count > 0 && Math.abs(y - pileTopY(x)) < 80) {
    for (let k = 0; k < 3; k++) fly.push({ kind: 'hop', x: x + rnd(-14, 14), y: pileTopY(x) - 4, vx: rnd(-90, 90), vy: rnd(-260, -160), rot: rnd(6.28), vr: rnd(-14, 14), v: (Math.random() * 8) | 0 });
    clickBudget += 3;
  }
  // burrow / pantry: go home
  if (x > 590 && y > GROUND - 30) { intent = { type: 'home', interrupts: true }; return; }
  // surface: walk there
  if (y > GROUND - 300 && y < GROUND + 60 && x < 590) { intent = { type: 'walk', x, interrupts: true }; return; }
  // anywhere else: the hamster notices
  ham.earNT = -10; ham.headRotT = 10; ham.sniffT = 0.8;
  setTimeout(() => { ham.earNT = 0; ham.headRotT = 0; }, 500);
}

// ------------------------------------------------------------------ ambience
const motes = [];
for (let i = 0; i < 28; i++) motes.push({ x: rnd(-200, 1200), y: rnd(-80, 520), r: rnd(0.8, 2.2), vx: rnd(-4, 6), vy: rnd(-3, 3), ph: rnd(6) });
let birdNext = 6;
function buildGlass() {
  // built once in world space at half resolution (it is all soft gradients)
  const B = LAY.bg, r = 0.5;
  glassCanvas = document.createElement('canvas');
  glassCanvas.width = Math.round((B.x1 - B.x0) * r); glassCanvas.height = Math.round((B.y1 - B.y0) * r);
  const g = glassCanvas.getContext('2d');
  g.setTransform(r, 0, 0, r, -B.x0 * r, -B.y0 * r);
  // soft diagonal reflections on the front glass
  const bands = [[-200, 0.05, 160], [140, 0.035, 60], [900, 0.03, 220], [1300, 0.025, 70]];
  for (const [bx, a, w] of bands) {
    g.save(); g.translate(bx, -150); g.rotate(0.38);
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, 1700); g.restore();
  }
}
let vignette = null;
function drawVignette() {
  // gentle darkening towards the screen edges
  if (!vignette || vignette.w !== CW || vignette.h !== CH) {
    const R = Math.hypot(CW, CH) / 2;
    const gr = ctx.createRadialGradient(CW / 2, CH * 0.52, R * 0.45, CW / 2, CH * 0.52, R * 1.05);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(30,18,8,0.22)');
    vignette = { w: CW, h: CH, gr };
  }
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = vignette.gr; ctx.fillRect(0, 0, CW, CH);
}
function drawAmbient(dt) {
  // dust motes floating in the window light
  for (const m of motes) {
    m.x += (m.vx + Math.sin(TIME * 0.4 + m.ph) * 4) * dt; m.y += (m.vy + Math.cos(TIME * 0.3 + m.ph) * 3) * dt;
    if (m.x > 1300) m.x = -250; if (m.x < -260) m.x = 1290; if (m.y < -100) m.y = 520; if (m.y > 530) m.y = -90;
    const tw = 0.35 + 0.35 * Math.sin(TIME * 1.3 + m.ph * 3);
    ctx.fillStyle = `rgba(255,248,230,${tw * 0.55})`;
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, 6.29); ctx.fill();
  }
  // slowly shifting light on the wall (curtain breeze)
  const a = 0.05 + 0.04 * Math.sin(TIME * 0.21);
  const gx = 300 + Math.sin(TIME * 0.13) * 140;
  const gr = ctx.createRadialGradient(gx, 120, 30, gx, 120, 520);
  gr.addColorStop(0, `rgba(255,246,220,${a})`); gr.addColorStop(1, 'rgba(255,246,220,0)');
  ctx.fillStyle = gr; ctx.fillRect(-330, -130, 1400, 600);
  birdNext -= dt;
  if (birdNext <= 0) { SFX.bird(); birdNext = rnd(9, 22); }
}
function drawRipples(dt) {
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i]; r.t += dt;
    if (r.t > 0.6) { ripples.splice(i, 1); continue; }
    const k = r.t / 0.6;
    ctx.strokeStyle = `rgba(255,255,255,${0.55 * (1 - k)})`;
    ctx.lineWidth = 4 * (1 - k) + 1;
    ctx.beginPath(); ctx.arc(r.x, r.y, 14 + k * 46, 0, 6.29); ctx.stroke();
  }
}
// gentle "tap here" pulse after a while without input
function drawHint() {
  const idle = TIME - lastInput;
  if (idle < 9 || TIME < 6) return;
  if (!(onSurface(ham.s) && ham.cheek < CHEEK_MAX && heap.count > 0 && ham.pose < 0.5)) return;
  const tx = DISH.cx, ty = DISH.rim_y - 30;
  const ph = (TIME * 0.8) % 1;
  for (let k = 0; k < 2; k++) {
    const q = (ph + k * 0.5) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - q)})`;
    ctx.lineWidth = 6 * (1 - q) + 1.5;
    ctx.beginPath(); ctx.arc(tx, ty, 30 + q * 80, 0, 6.29); ctx.stroke();
  }
}

// ------------------------------------------------------------------ main loop
let lastT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const t = now / 1000;
  DT = Math.min(0.05, Math.max(0, t - (lastT || t))) * TIME_SCALE;
  lastT = t;
  if (ready && NARROW) {
    const lo = VW / 2 - 140, hi = W + 140 - VW / 2;
    camTarget = clamp(ham.x + ham.dir * 80, lo, hi);
    if (camSnap) { CAMX = camTarget; camSnap = false; }
    else if (!held) CAMX += (camTarget - CAMX) * Math.min(1, DT * 1.6);
    placeView();
  }
  WM = worldMat();
  if (!ready) { drawLoading(t); return; }
  TIME += DT;
  // simulate
  ham.script.next();
  updateHamLife(DT);
  updateFly(DT);
  updateScoop(DT);
  updateDish(DT);
  if (held) {
    held.x += (held.tx - held.x) * Math.min(1, DT * 20); held.y += (held.ty - held.y) * Math.min(1, DT * 20); held.rot += DT * 2;
    // a seed dangled near the nose: it sniffs and its ears perk up
    const m = ham.mouthWorld();
    if (Math.hypot(held.x - m[0], held.y - m[1]) < 200) { ham.sniffT = Math.max(ham.sniffT, 0.2); ham.earNT = -8; ham.earFT = -8; }
  }
  if (heap.dirty) bakeHeap();
  // draw
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#2a241e'; ctx.fillRect(0, 0, cv.width, cv.height);
  setM(WM);
  const B = LAY.bg, BW = B.x1 - B.x0, BH = B.y1 - B.y0;
  ctx.drawImage(IMG.bg, B.x0, B.y0, BW, BH);
  // beyond the painted room (very tall or very wide screens): stretch its soft edges
  const iw = IMG.bg.width, ih = IMG.bg.height;
  ctx.drawImage(IMG.bg, 0, 0, iw, 2, B.x0, B.y0 - 3000, BW, 3001);
  ctx.drawImage(IMG.bg, 0, 0, 2, ih, B.x0 - 3000, B.y0 - 3000, 3001, BH + 6000);
  ctx.drawImage(IMG.bg, iw - 2, 0, 2, ih, B.x1 - 1, B.y0 - 3000, 3001, BH + 6000);
  drawAmbient(DT);
  // pantry pile
  if (PILE.canvas) ctx.drawImage(PILE.canvas, PILE.box.x0, PILE.box.y0, PILE.box.w, PILE.box.h);
  // dish (back), heap, seeds lying around
  const di = LAY.dish_img;
  ctx.drawImage(IMG.dish_back, DISH.cx + di.x, DISH.rim_y + di.y, di.w, di.h);
  if (heap.canvas) ctx.drawImage(heap.canvas, HEAP_BOX.x0, HEAP_BOX.y0, HEAP_BOX.w, HEAP_BOX.h);
  for (const f of floorSeeds) drawSeed(ctx, f.x, f.y, f.rot, f.v);
  drawHamster();
  setM(WM);
  ctx.drawImage(IMG.dish_front, DISH.cx + di.x, DISH.rim_y + di.y, di.w, di.h);
  drawFly();
  // shavings pressed against the glass, with the burrow cut out
  setM(WM);
  const fg = LAY.fg;
  ctx.drawImage(IMG.fg, fg.x, fg.y, fg.w, fg.h);
  if (NARROW) {   // more bedding below the cage floor, mirrored so it tiles seamlessly
    const band = 120, sh = band / fg.h * IMG.fg.height;
    for (let k = 0; k < 6; k++) {
      const y0 = fg.y + fg.h + k * band;
      ctx.save();
      if (k % 2 === 0) { ctx.translate(0, y0 + band); ctx.scale(1, -1); ctx.drawImage(IMG.fg, 0, IMG.fg.height - sh, IMG.fg.width, sh, fg.x, 0, fg.w, band); }
      else ctx.drawImage(IMG.fg, 0, IMG.fg.height - sh, IMG.fg.width, sh, fg.x, y0, fg.w, band);
      ctx.restore();
    }
    const yb = fg.y + fg.h, deep = ctx.createLinearGradient(0, yb - 40, 0, yb + 500);
    deep.addColorStop(0, 'rgba(60,44,28,0)'); deep.addColorStop(1, 'rgba(60,44,28,0.75)');
    ctx.fillStyle = deep; ctx.fillRect(fg.x, yb - 40, fg.w, 760);
  }
  // loose shavings in front of the feet on the surface
  const lp = LAY.lip;
  ctx.drawImage(IMG.lip, lp.x, lp.y, lp.w, lp.h);
  drawScoop();
  setM(WM);
  drawRipples(DT);
  drawHint();
  if (held) {
    setM(WM);
    ctx.save(); ctx.globalAlpha = 0.25; ctx.fillStyle = '#fff8e0';
    ctx.beginPath(); ctx.arc(held.x, held.y, 26, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    drawSeed(ctx, held.x, held.y, held.rot, held.v, 1.7);
  }
  // glass
  if (!glassCanvas) buildGlass();
  setM(WM);
  ctx.drawImage(glassCanvas, B.x0, B.y0, BW, BH);
  drawVignette();
}
function drawLoading(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#2a241e'; ctx.fillRect(0, 0, cv.width, cv.height);
  setM(WM);
  const k = loaded / toLoad.length;
  for (let i = 0; i < 8; i++) {
    const a = t * 3 + i / 8 * Math.PI * 2;
    ctx.fillStyle = `rgba(240,220,180,${i / 8 <= k ? 0.9 : 0.25})`;
    ctx.beginPath(); ctx.ellipse(800 + Math.cos(i / 8 * 6.283) * 60, 500 + Math.sin(i / 8 * 6.283) * 60, 7, 13, i / 8 * 6.283 + Math.PI / 2, 0, 6.29); ctx.fill();
  }
  ctx.fillStyle = 'rgba(240,220,180,0.9)';
  ctx.beginPath(); ctx.arc(800, 500, 16 + Math.sin(t * 4) * 3, 0, 6.29); ctx.fill();
}
loadAll(() => {
  for (const k of ['foot_f', 'foot_h', 'hand']) makeDark(k, 0.32);
  for (const k of Object.keys(LYR)) if (!DARK[k]) DARK[k] = IMG[k];
  cutSeeds();
  bakeHeap();
  pileCanvas();
  ready = true;
});
requestAnimationFrame(frame);
document.addEventListener('visibilitychange', () => { if (AC) { if (document.hidden) AC.suspend(); else AC.resume(); } });

// test hooks (harmless in normal play)
window.__h01 = {   // read-only hook for automated playtests
  ham, heap, PILE, fly, floorSeeds, LAY, pileTopY,
  get time() { return TIME; },
  set timeScale(v) { TIME_SCALE = v; },
  toScreen: (x, y) => [OX + x * SC, OY + y * SC],
};
})();
