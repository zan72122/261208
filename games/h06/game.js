/* ハムスターのすづくり — games/h06
 * No text anywhere on screen. Tap / drag only. No failure.
 * Scene units: 1600 x 900 logical. Sprites are 2x (hamster/props) or 1.5x.
 */
'use strict';
(() => {
  const MF = window.MANIFEST;
  const MH = MF.ham;
  const MS = MF.scene;
  const W = 1600, H = 900;
  const TAU = Math.PI * 2;
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');

  // ------------------------------------------------------------ utils
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const ease = (t) => t * t * (3 - 2 * t);
  const approach = (v, t, rate, dt) => v + (t - v) * (1 - Math.exp(-rate * dt));
  const DEG = 180 / Math.PI;
  function* wait(t) { while (t > 0) t -= yield; }
  function* during(t, fn) { let e = 0; while (e < t) { const dt = yield; e += dt; fn(Math.min(e / t, 1), dt); } }

  // perspective: ground y -> size factor
  const FLOOR_BACK = 592, FLOOR_FRONT = 748;
  const depthK = (y) => 0.62 + 0.38 * clamp((y - FLOOR_BACK) / (FLOOR_FRONT - FLOOR_BACK), 0, 1.15);
  const HAM_SCALE = 1.14;
  const NEST_SCALE = 1.2, PROP = 1.2;
  const TANK = { x0: 30, x1: 1342, top: 250 };
  const GROUND = { y0: 694, y1: 744, x0: 120, x1: 1262 };
  const NEST = { x: 282, y: 690 };
  const BOWL = { x: 1150, y: 704 };
  const BOTTLE = { x: 640, y: 430, drinkX: 760 };
  const BOX = { x: 1352, y: 840 };

  // ------------------------------------------------------------ view
  let dpr = 1;
  let VIEW = new DOMMatrix();
  const PORTRAIT_W = 1000;
  const view = { s: 1, bs: 1, ox: 0, oy: 0, vx0: 0, vy0: 0, vw: W, vh: H, bvx0: 0, bvy0: 0, bvw: W, bvh: H,
    portrait: false, camX: NEST.x, zoom: 1, zx: NEST.x, zy: 600 };
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = window.innerWidth, ch = window.innerHeight;
    cv.width = Math.round(cw * dpr);
    cv.height = Math.round(ch * dpr);
    cv.style.width = cw + 'px';
    cv.style.height = ch + 'px';
    view.portrait = ch > cw * 1.05;
    // portrait phones: show ~1000 units of the cage and follow the hamster
    view.bs = view.portrait ? Math.min(cw / PORTRAIT_W, ch / H) * dpr : Math.min(cw / W, ch / H) * dpr;
    applyCam();
  }
  function applyCam() {
    // base framing (whole cage; portrait: follows the hamster), then an optional gentle close-up inside it
    const bs = view.bs;
    let ox, oy;
    if (view.portrait) {
      const half = cv.width / bs / 2;
      view.camX = clamp(view.camX, Math.min(W / 2, half), Math.max(W / 2, W - half));
      ox = cv.width / 2 - view.camX * bs;
      oy = cv.height / 2 - 600 * bs;
    } else {
      ox = (cv.width - W * bs) / 2;
      oy = (cv.height - H * bs) / 2;
    }
    view.bvx0 = -ox / bs; view.bvy0 = -oy / bs; view.bvw = cv.width / bs; view.bvh = cv.height / bs;
    const z = view.zoom;
    if (z > 1.001) {
      const s = bs * z, hw = view.bvw / (2 * z), hh = view.bvh / (2 * z);
      const cx = clamp(view.zx, view.bvx0 + hw, view.bvx0 + view.bvw - hw);
      const cy = clamp(view.zy, view.bvy0 + hh, view.bvy0 + view.bvh - hh);
      view.s = s; view.ox = cv.width / 2 - cx * s; view.oy = cv.height / 2 - cy * s;
    } else {
      view.s = bs; view.ox = ox; view.oy = oy;
    }
    view.vx0 = -view.ox / view.s;
    view.vy0 = -view.oy / view.s;
    view.vw = cv.width / view.s;
    view.vh = cv.height / view.s;
  }
  window.addEventListener('resize', resize);
  resize();

  // ------------------------------------------------------------ images
  const IMG = {};
  const imgList = [];
  for (const k of Object.keys(MH)) imgList.push(['ham_' + k, 'assets/ham_' + k + '.png']);
  for (const k of ['bottle', 'bowl', 'seed', 'tissue_box', 'tissue_pop', 'tissue_flat0', 'tissue_flat1',
    'tissue_air', 'nest_dome', 'nest_flat', 'nest_inner',
    'shred0', 'shred1', 'shred2', 'shred3', 'shred4', 'shred5', 'shred6', 'shred7',
    'wad', 'wad_flap', 'cradle', 'lint0', 'lint1', 'lint2', 'lint3', 'lint4', 'lint5', 'hair0', 'hair1', 'hair2']) imgList.push([k, 'assets/' + k + '.png']);
  for (const k of ['room_day', 'room_night', 'table', 'bedding']) imgList.push([k, 'assets/' + k + '.jpg']);
  let loaded = 0;
  const loadAll = Promise.all(imgList.map(([k, src]) => new Promise((res) => {
    const im = new Image();
    im.onload = () => { loaded++; res(); };
    im.onerror = () => { loaded++; res(); };
    im.src = src;
    IMG[k] = im;
  })));

  function mkCanvas(w, h, fn) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    fn(c.getContext('2d'), w, h);
    return c;
  }
  const SHADOW = mkCanvas(128, 40, (g, w, h) => {
    const gr = g.createRadialGradient(64, 20, 2, 64, 20, 62);
    gr.addColorStop(0, 'rgba(60,40,25,0.55)');
    gr.addColorStop(0.5, 'rgba(60,40,25,0.28)');
    gr.addColorStop(1, 'rgba(60,40,25,0)');
    g.fillStyle = gr;
    g.save(); g.scale(1, 20 / 62); g.beginPath(); g.arc(64, 62, 62, 0, TAU); g.fill(); g.restore();
  });
  const SOFT = mkCanvas(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.4, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });

  // ------------------------------------------------------------ audio
  const AU = { ctx: null, master: null, noise: null, ok: false };
  function audioInit() {
    if (AU.ctx) { if (AU.ctx.state === 'suspended') AU.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const a = new AC();
    AU.ctx = a;
    AU.master = a.createGain();
    AU.master.gain.value = 0.9;
    const comp = a.createDynamicsCompressor();
    AU.master.connect(comp); comp.connect(a.destination);
    const len = a.sampleRate * 1.5;
    const b = a.createBuffer(1, len, a.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    AU.noise = b;
    AU.ok = true;
    // unlock iOS
    const o = a.createOscillator(); const gg = a.createGain(); gg.gain.value = 0;
    o.connect(gg); gg.connect(a.destination); o.start(); o.stop(a.currentTime + 0.02);
  }
  function nz({ t = 0, dur = 0.1, f = 3000, f2 = null, q = 1, type = 'bandpass', g = 0.2, atk = 0.005, pan = 0 }) {
    if (!AU.ok) return;
    const a = AU.ctx, now = a.currentTime + t;
    const s = a.createBufferSource(); s.buffer = AU.noise;
    const fl = a.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, now); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, now + dur);
    const gn = a.createGain();
    gn.gain.setValueAtTime(0.0001, now);
    gn.gain.exponentialRampToValueAtTime(g, now + atk);
    gn.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    let node = gn;
    if (a.createStereoPanner) { const p = a.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); gn.connect(p); node = p; }
    s.connect(fl); fl.connect(gn); node.connect(AU.master);
    s.start(now, Math.random() * 1.0); s.stop(now + dur + 0.05);
  }
  function tone({ t = 0, dur = 0.2, f = 880, f2 = null, type = 'sine', g = 0.15, atk = 0.005, pan = 0 }) {
    if (!AU.ok) return;
    const a = AU.ctx, now = a.currentTime + t;
    const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, now);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, now + dur);
    const gn = a.createGain();
    gn.gain.setValueAtTime(0.0001, now);
    gn.gain.exponentialRampToValueAtTime(g, now + atk);
    gn.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    let node = gn;
    if (a.createStereoPanner) { const p = a.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); gn.connect(p); node = p; }
    o.connect(gn); node.connect(AU.master);
    o.start(now); o.stop(now + dur + 0.05);
  }
  const panX = (x) => clamp((x - 800) / 800, -0.8, 0.8);
  const SFX = {
    rustle(x = 800, k = 1) {
      const n = 4 + ((Math.random() * 4) | 0);
      for (let i = 0; i < n; i++) nz({ t: i * rand(0.02, 0.06), dur: rand(0.03, 0.08), f: rand(2500, 6000), q: 1.2, g: 0.10 * k, pan: panX(x) });
    },
    pop(x = 1450) {
      nz({ dur: 0.22, f: 900, f2: 4200, q: 0.8, g: 0.22, pan: panX(x) });
      SFX.rustle(x, 0.8);
    },
    tear(x) {
      for (let i = 0; i < 6; i++) nz({ t: i * 0.028, dur: 0.035, f: rand(3500, 7000), q: 2, g: 0.09, pan: panX(x) });
    },
    stuff(x) {
      nz({ dur: 0.16, f: 700, q: 0.7, type: 'lowpass', g: 0.16, pan: panX(x) });
      nz({ t: 0.05, dur: 0.06, f: 4000, q: 2, g: 0.05, pan: panX(x) });
    },
    munch(x) {
      for (let i = 0; i < 7; i++) nz({ t: i * 0.075, dur: 0.025, f: rand(3000, 5000), q: 3, g: 0.07, pan: panX(x) });
    },
    step(x) { nz({ dur: 0.04, f: rand(1800, 3200), q: 1.5, g: 0.025, pan: panX(x) }); },
    land(x) { nz({ dur: 0.18, f: 1200, q: 0.6, type: 'lowpass', g: 0.10, pan: panX(x) }); SFX.rustle(x, 0.5); },
    puff(x, big = 0) {
      nz({ dur: 0.35 + big * 0.4, f: 400, f2: 1600, q: 0.6, type: 'lowpass', g: 0.22 + big * 0.18, pan: panX(x) });
      tone({ dur: 0.25 + big * 0.3, f: 150, f2: 70, g: 0.18 + big * 0.2, pan: panX(x) });
    },
    chime() {
      const notes = [784, 988, 1175, 1568, 1976];
      notes.forEach((f, i) => { tone({ t: 0.08 + i * 0.09, dur: 1.3, f, g: 0.07, type: 'sine' }); tone({ t: 0.08 + i * 0.09, dur: 0.6, f: f * 2, g: 0.02, type: 'sine' }); });
    },
    squeak(x) { tone({ dur: 0.09, f: 2600, f2: 3300, type: 'triangle', g: 0.05, pan: panX(x) }); },
    sniff(x) { for (let i = 0; i < 3; i++) nz({ t: i * 0.09, dur: 0.05, f: 5000, q: 1, type: 'highpass', g: 0.03, pan: panX(x) }); },
    drink(x) { nz({ dur: 0.03, f: 5000, q: 3, g: 0.05, pan: panX(x) }); tone({ t: 0.05, dur: 0.07, f: rand(500, 700), f2: rand(1000, 1400), g: 0.06, pan: panX(x) }); },
    seed(x) { tone({ dur: 0.05, f: rand(1800, 2600), type: 'triangle', g: 0.05, pan: panX(x) }); },
    glass(x) { tone({ dur: 0.35, f: 2200, g: 0.05, pan: panX(x) }); tone({ dur: 0.25, f: 3300, g: 0.025, pan: panX(x) }); },
    bird() { const t0 = 0; for (let i = 0; i < 3; i++) tone({ t: t0 + i * 0.12, dur: 0.09, f: rand(3200, 4200), f2: rand(4500, 5200), g: 0.018, pan: 0.6 }); },
    cricket() { for (let i = 0; i < 4; i++) tone({ t: i * 0.05, dur: 0.035, f: 4400, type: 'triangle', g: 0.008, pan: 0.7 }); },
    yawn(x) { nz({ dur: 0.6, f: 900, f2: 500, q: 1, type: 'bandpass', g: 0.03, atk: 0.2, pan: panX(x) }); },
    wiggle() { nz({ dur: 0.12, f: 1500, q: 1, g: 0.08, pan: 0.6 }); },
  };

  // ------------------------------------------------------------ world state
  const world = {
    t: 0, tissues: [], seeds: [], parts: [], ripples: [], motes: [],
    lastInput: -999, boxTapped: false, gimmick: false, bump: 0, started: false,
    night: 0, warm: 0.55, sleepy: false,
  };
  const pointers = new Map();

  // ------------------------------------------------------------ nest
  const nest = {
    x: NEST.x, y: NEST.y, stage: 'flat', flatScale: 1, flatAlpha: 1,
    dome: 0, domeV: 0, domeTarget: 1, wob: 0, wobT: 0, loose: [], material: 0, pouffT: -1, hairs: [],
    get k() { return depthK(this.y) * NEST_SCALE; },
    holeWorld() {
      const k = this.k * this.dome, h = MS.nest_dome.hole;
      return { x: this.x + h[0] * k, y: this.y + h[1] * k, rx: MS.nest_dome.holeR[0] * k, ry: MS.nest_dome.holeR[1] * k };
    },
    surfacePoint() {
      if (this.stage === 'flat') {
        const k = this.k * this.flatScale;
        return { x: this.x + rand(-95, 95) * k, y: this.y + rand(-34, -12) * k };
      }
      const k = this.k * this.domeTarget;
      for (let i = 0; i < 20; i++) {
        const a = rand(Math.PI * 1.08, Math.PI * 1.92), r = rand(0.75, 0.98);
        const px = Math.cos(a) * 195 * r, py = -8 + Math.sin(a) * 228 * r;
        const hx = px - MS.nest_dome.hole[0], hy = py - MS.nest_dome.hole[1];
        if ((hx / 80) ** 2 + (hy / 70) ** 2 < 1) continue;
        return { x: this.x + px * k, y: this.y + py * k, lx: px, ly: py };
      }
      return { x: this.x, y: this.y - 150 * k, lx: 0, ly: -150 };
    },
    receive(n = 1) {
      this.material += n;
      if (this.stage === 'flat') this.flatScale = Math.min(1.5, this.flatScale + 0.006 * n);
      this.wob = Math.min(1, this.wob + 0.05);
    },
    addHair() {
      // the hamster's own shed hairs end up woven into the tissue
      if (this.hairs.length > 34) this.hairs.shift();
      const h = { rot: rand(0, 360), sp: (Math.random() * 3) | 0, s: rand(0.75, 1.05), a: 0 };
      if (this.stage === 'dome') {
        const c = MS.nest_dome.hole, r = MS.nest_dome.holeR;
        const a = rand(0, TAU), inner = Math.random() < 0.55;
        const q = inner ? rand(0.15, 0.85) : rand(1.0, 1.4);
        Object.assign(h, { lx: c[0] + Math.cos(a) * r[0] * q, ly: c[1] + Math.sin(a) * r[1] * q * (inner ? 0.8 : 1), inner });
      } else {
        Object.assign(h, { lx: rand(-110, 120), ly: rand(-28, -4), flat: true });
      }
      this.hairs.push(h);
    },
    drawHairs(g, M, which) {
      for (const h of this.hairs) {
        if (which === 'inner' ? !h.inner : which === 'flat' ? !h.flat : (h.inner || h.flat)) continue;
        h.a = Math.min(1, h.a + 0.03);
        const m = MS['hair' + h.sp];
        setT(g, M.translate(h.lx, h.ly).rotate(h.rot).scale(h.s));
        g.globalAlpha = h.a * (h.flat ? this.flatAlpha : 1);
        g.drawImage(IMG['hair' + h.sp], m.x, m.y, m.w, m.h);
      }
      g.globalAlpha = 1;
    },
    addLoose(lx, ly) {
      if (this.loose.length > 60) this.loose.shift();
      this.loose.push({ lx, ly, rot: rand(-1.2, 1.2), sp: (Math.random() * 8) | 0, s: rand(0.75, 1.1) });
    },
    pouf() {
      this.stage = 'dome'; this.dome = 0.22; this.domeV = 2.5; this.domeTarget = 1.0; this.pouffT = 0;
      world.bump = 1;
      SFX.puff(this.x, 1); SFX.chime();
      const k = this.k;
      for (let i = 0; i < 46; i++) {
        const a = rand(Math.PI * 1.05, Math.PI * 1.95);
        const sp = rand(220, 520);
        spawnShred(this.x + rand(-60, 60) * k, this.y - 40 * k, Math.cos(a) * sp, Math.sin(a) * sp, { life: rand(1.2, 2.0), grav: 700, toNest: Math.random() < 0.6 });
      }
      for (let i = 0; i < 16; i++) {
        const a = rand(0, TAU);
        world.parts.push({ type: 'puff', x: this.x + Math.cos(a) * 140 * k, y: this.y - 90 * k + Math.sin(a) * 90 * k, vx: Math.cos(a) * 80, vy: Math.sin(a) * 50 - 20, r: rand(30, 60), life: 1.4, t: 0 });
      }
    },
    grow() {
      this.domeTarget = Math.min(1.2, this.domeTarget + 0.04);
      this.wob = 1;
    },
    update(dt) {
      if (this.stage === 'dome') {
        // spring
        const f = (this.domeTarget - this.dome) * 90 - this.domeV * 8;
        this.domeV += f * dt; this.dome += this.domeV * dt;
        if (this.pouffT >= 0) { this.pouffT += dt; this.flatAlpha = Math.max(0, 1 - this.pouffT * 2.2); this.flatScale += dt * 0.8; }
      }
      this.wob = Math.max(0, this.wob - dt * 1.4);
      this.wobT += dt * 9;
    },
    drawBack(g) {
      if (this.stage !== 'dome' || this.dome < 0.3) return;
      const k = this.k * this.dome, m = MS.nest_inner;
      const w = this.wob * 0.035 * Math.sin(this.wobT);
      const M = new DOMMatrix().translate(this.x, this.y).scale(k * (1 + w), k * (1 - w));
      setT(g, M);
      g.drawImage(IMG.nest_inner, m.x, m.y, m.w, m.h);
      this.drawHairs(g, M, 'inner');
    },
    drawFront(g) {
      const k0 = this.k;
      // soft contact shadow
      setT(g, new DOMMatrix().translate(this.x, this.y + 4).scale(k0 * (this.stage === 'dome' ? this.dome * 3.4 : 2.8), k0 * 1.4));
      g.globalAlpha = 0.5;
      g.drawImage(SHADOW, -64, -20);
      g.globalAlpha = 1;
      if (this.flatAlpha > 0.01) {
        const m = MS.nest_flat, k = k0 * this.flatScale;
        const w = this.wob * 0.05 * Math.sin(this.wobT);
        setT(g, new DOMMatrix().translate(this.x, this.y).scale(k * (1 + w), k * (1 - w)));
        g.globalAlpha = this.flatAlpha;
        g.drawImage(IMG.nest_flat, m.x, m.y, m.w, m.h);
        g.globalAlpha = 1;
        this.drawHairs(g, new DOMMatrix().translate(this.x, this.y).scale(k * (1 + w), k * (1 - w)), 'flat');
      }
      if (this.stage === 'dome') {
        const k = k0 * Math.max(0.05, this.dome), m = MS.nest_dome;
        const w = this.wob * 0.035 * Math.sin(this.wobT);
        const M = new DOMMatrix().translate(this.x, this.y).scale(k * (1 + w), k * (1 - w));
        setT(g, M);
        g.drawImage(IMG.nest_dome, m.x, m.y, m.w, m.h);
        for (const l of this.loose) {
          setT(g, M.translate(l.lx, l.ly).rotate(l.rot * DEG).scale(l.s));
          const im = IMG['shred' + l.sp], mm = MS['shred' + l.sp];
          g.drawImage(im, -mm.w / 2, -mm.h / 2, mm.w, mm.h);
        }
        this.drawHairs(g, M, 'rim');
      }
    },
    hit(x, y) {
      if (this.stage === 'dome') {
        const k = this.k * this.dome;
        return ((x - this.x) / (200 * k)) ** 2 + ((y - (this.y - 110 * k)) / (130 * k)) ** 2 < 1;
      }
      const k = this.k * this.flatScale;
      return ((x - this.x) / (160 * k)) ** 2 + ((y - (this.y - 18 * k)) / (45 * k)) ** 2 < 1;
    },
  };

  function setT(g, M) { g.setTransform(VIEW.multiply(M)); }

  // ------------------------------------------------------------ particles
  function spawnShred(x, y, vx, vy, o = {}) {
    world.parts.push(Object.assign({
      type: 'shred', x, y, vx, vy, rot: rand(0, TAU), vr: rand(-8, 8), sp: (Math.random() * 8) | 0,
      life: 1.2, t: 0, grav: 600, s: rand(0.55, 0.9), floor: y + rand(8, 30),
    }, o));
  }
  function flyShred(x0, y0, x1, y1, dur, o = {}) {
    world.parts.push(Object.assign({
      type: 'fly', x0, y0, x1, y1, x: x0, y: y0, dur, t: 0, rot: rand(0, TAU), vr: rand(-10, 10),
      sp: (Math.random() * 8) | 0, s: rand(0.5, 0.8), arc: rand(40, 110), life: dur,
    }, o));
  }
  function spawnFluff(x, y, floor, o = {}) {
    world.parts.push(Object.assign({
      type: 'fluff', x, y, vx: rand(-40, 40), vy: rand(-60, -10), rot: rand(0, 360), vr: rand(-90, 90),
      sp: (Math.random() * 6) | 0, s: rand(0.7, 1.0), t: 0, life: rand(2.5, 4), ph: rand(0, TAU), floor,
    }, o));
  }
  function kickBits(x, y, n = 4) {
    for (let i = 0; i < n; i++) world.parts.push({ type: 'bit', x: x + rand(-10, 10), y, vx: rand(-60, 60), vy: rand(-120, -50), t: 0, life: 0.6, floor: y + rand(-2, 4), s: rand(2, 4), c: pick(['#efe6d6', '#f8f4ec', '#e2d4bd']) });
  }
  function updateParts(dt) {
    const P = world.parts;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.t += dt;
      if (p.type === 'shred') {
        p.vy += p.grav * dt; p.vx *= 1 - dt * 1.2; p.vy *= 1 - dt * 0.8;
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        if (p.y > p.floor && p.vy > 0) { p.y = p.floor; p.vy *= -0.2; p.vx *= 0.5; p.vr *= 0.4; }
        if (p.t > p.life) {
          if (p.toNest && nest.stage === 'dome') { const sp = nest.surfacePoint(); nest.addLoose(sp.lx, sp.ly); }
          P.splice(i, 1);
        }
      } else if (p.type === 'fly') {
        const u = Math.min(p.t / p.dur, 1);
        const e = u;
        p.x = lerp(p.x0, p.x1, e);
        p.y = lerp(p.y0, p.y1, e) - Math.sin(u * Math.PI) * p.arc;
        p.rot += p.vr * dt;
        if (u >= 1) {
          if (p.onLand) p.onLand(p);
          P.splice(i, 1);
        }
      } else if (p.type === 'bit') {
        p.vy += 700 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.y > p.floor) { p.y = p.floor; p.vx = 0; p.vy = 0; }
        if (p.t > p.life) P.splice(i, 1);
      } else if (p.type === 'puff') {
        p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 2; p.vy *= 1 - dt * 2;
        if (p.t > p.life) P.splice(i, 1);
      } else if (p.type === 'shell' || p.type === 'drop') {
        p.vy += 600 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot = (p.rot || 0) + 6 * dt;
        if (p.y > p.floor) { p.y = p.floor; p.vx = 0; p.vy = 0; }
        if (p.t > p.life) P.splice(i, 1);
      } else if (p.type === 'fluff') {
        // a wisp of tissue fibre drifting down slowly
        p.vy = Math.min(p.vy + 90 * dt, 38); p.vx *= 1 - dt * 1.5;
        p.x += (p.vx + Math.sin(p.t * 3 + p.ph) * 14) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        if (p.y > p.floor) { p.y = p.floor; p.vx = 0; p.vy = 0; p.vr = 0; }
        if (p.t > p.life) P.splice(i, 1);
      } else if (p.type === 'bubble') {
        p.y -= (30 + p.t * 60) * dt; p.x += Math.sin(p.t * 9 + p.ph) * 6 * dt;
        if (p.y < p.top) P.splice(i, 1);
      } else if (p.t > p.life) P.splice(i, 1);
    }
  }
  function drawParts(g, front) {
    for (const p of world.parts) {
      const isFront = p.type === 'puff' || p.type === 'fly' || (p.type === 'shred' && p.vy < 0) || (p.type === 'fluff' && p.y < p.floor - 4);
      if (front !== isFront && p.type !== 'bubble') continue;
      if (p.type === 'bubble') continue;
      const k = depthK(clamp(p.floor || p.y, 600, 760)) * PROP;
      if (p.type === 'fluff') {
        const im = IMG['lint' + p.sp], m = MS['lint' + p.sp];
        setT(g, new DOMMatrix().translate(p.x, p.y).rotate(p.rot * DEG).scale(p.s));
        g.globalAlpha = clamp((p.life - p.t) * 2, 0, 1);
        g.drawImage(im, m.x, m.y, m.w, m.h);
        g.globalAlpha = 1;
      } else if (p.type === 'fly' && p.wad) {
        const m = MS.wad;
        setT(g, new DOMMatrix().translate(p.x, p.y).rotate(p.rot * 0.3 * DEG).scale(p.s));
        g.drawImage(IMG.wad, m.x, m.y, m.w, m.h);
      } else if (p.type === 'fly' && p.seed) {
        setT(g, new DOMMatrix().translate(p.x, p.y).rotate(p.rot * DEG).scale(k * 0.9));
        g.drawImage(IMG.seed, -11, -6, 22, 12);
      } else if (p.type === 'shred' || p.type === 'fly') {
        const im = IMG['shred' + p.sp], m = MS['shred' + p.sp];
        setT(g, new DOMMatrix().translate(p.x, p.y).rotate(p.rot * DEG).scale(p.s * k));
        g.globalAlpha = p.type === 'shred' ? clamp((p.life - p.t) * 3, 0, 1) : 1;
        g.drawImage(im, -m.w / 2, -m.h / 2, m.w, m.h);
        g.globalAlpha = 1;
      } else if (p.type === 'bit') {
        setT(g, new DOMMatrix());
        g.fillStyle = p.c;
        g.beginPath(); g.ellipse(p.x, p.y, p.s * 1.4, p.s, 0, 0, TAU); g.fill();
      } else if (p.type === 'puff') {
        setT(g, new DOMMatrix());
        const u = p.t / p.life;
        g.globalAlpha = 0.55 * (1 - u);
        const r = p.r * (0.6 + u * 0.9);
        g.drawImage(SOFT, p.x - r, p.y - r, r * 2, r * 2);
        g.globalAlpha = 1;
      } else if (p.type === 'shell') {
        setT(g, new DOMMatrix().translate(p.x, p.y).rotate(p.rot * DEG));
        g.fillStyle = p.c || '#3a3330';
        g.beginPath(); g.ellipse(0, 0, 3, 1.5, 0, 0, TAU); g.fill();
      }
    }
  }

  // ------------------------------------------------------------ tissues
  let tissueId = 0;
  class Tissue {
    constructor(x, y) {
      this.id = ++tissueId;
      this.x = x; this.y = y; this.z = 0; this.state = 'floor';
      this.amount = 1; this.var = (Math.random() * 2) | 0; this.flip = Math.random() < 0.5 ? -1 : 1;
      this.rot = rand(-0.12, 0.12); this.tug = 0; this.tugDir = 1; this.spin = 0; this.t = 0;
      this.path = null; this.sway = rand(0, TAU); this.landT = 9;
    }
    launch(sx, sy, tx, ty) {
      this.state = 'air';
      this.path = { sx, sy, tx, ty, t: 0, dur: 1.05, cx: (sx + tx) / 2 + 60, cy: Math.min(sy, ty) - 330 };
      this.x = sx; this.y = ty; this.z = ty - sy; this.gx = tx; this.gy = ty;
    }
    drop(px, py) {
      // released by the finger at screen point px,py
      const tx = clamp(px, GROUND.x0 + 30, GROUND.x1 - 20);
      const ty = clamp(py > 690 ? py : lerp(700, 742, Math.random()), 700, 742);
      if (px > TANK.x1 - 10) { this.launch(px, py, rand(760, 1010), rand(712, 740)); return; }
      this.state = 'fall'; this.x = tx; this.y = ty; this.z = Math.max(0, ty - py); this.vz = 0;
    }
    update(dt) {
      this.t += dt;
      this.sway += dt * 3;
      if (this.state === 'air') {
        const p = this.path;
        p.t += dt;
        const u = Math.min(p.t / p.dur, 1);
        const a = 1 - u;
        const ax = a * a * p.sx + 2 * a * u * p.cx + u * u * p.tx;
        const ay = a * a * p.sy + 2 * a * u * p.cy + u * u * (p.ty - 140);
        this.x = ax; this.y = p.ty; this.z = p.ty - ay;
        this.spin += dt * 4;
        if (u >= 1) { this.state = 'fall'; this.vz = 0; }
      } else if (this.state === 'fall') {
        this.vz = Math.min(this.vz + 500 * dt, 170);
        this.z -= this.vz * dt;
        this.x += Math.sin(this.sway) * 30 * dt;
        this.x = clamp(this.x, GROUND.x0 + 20, GROUND.x1 - 10);
        if (this.z <= 0) { this.z = 0; this.state = 'floor'; this.landT = 0; SFX.land(this.x); kickBits(this.x, this.y, 6); }
      }
      if (this.state === 'floor') this.landT += dt;
      this.tug = approach(this.tug, 0, 6, dt);
    }
    hit(x, y) {
      const k = depthK(this.y) * PROP;
      if (this.state === 'floor') return Math.abs(x - this.x) < 85 * k && y > this.y - 70 * k && y < this.y + 30 * k;
      return Math.abs(x - this.x) < 80 && Math.abs(y - (this.y - this.z)) < 80;
    }
    draw(g) {
      const k = depthK(this.y);
      if (this.state === 'floor') {
        const s = k * 0.92 * PROP * (0.4 + 0.6 * this.amount);
        const sq = this.landT < 0.35 ? 1 + Math.sin(this.landT / 0.35 * Math.PI) * 0.12 : 1;
        setT(g, new DOMMatrix().translate(this.x, this.y + 6).scale(s * 1.6, s));
        g.globalAlpha = 0.35; g.drawImage(SHADOW, -64, -20); g.globalAlpha = 1;
        const im = IMG['tissue_flat' + this.var], m = MS['tissue_flat' + this.var];
        setT(g, new DOMMatrix().translate(this.x + this.tug * 14 * this.tugDir, this.y).rotate(this.rot * DEG)
          .scale(s * this.flip * (1 + this.tug * 0.1) * sq, s * (1 - this.tug * 0.08) / sq));
        g.drawImage(im, -m.w / 2, -m.h + 8, m.w, m.h);
      } else {
        // in the air / held: fluttering sheet
        const sx = Math.cos(this.spin * 1.3 + this.sway) * 0.35 + 0.65;
        const fall = (this.state === 'held' ? 1 : k) * PROP;
        const yy = this.y - this.z;
        if (this.state !== 'held') {
          setT(g, new DOMMatrix().translate(this.x, this.y + 4).scale(k * 1.3 * clamp(1 - this.z / 400, 0.3, 1), k));
          g.globalAlpha = 0.25 * clamp(1 - this.z / 300, 0, 1); g.drawImage(SHADOW, -64, -20); g.globalAlpha = 1;
        }
        const im = IMG.tissue_air, m = MS.tissue_air;
        setT(g, new DOMMatrix().translate(this.x, yy).rotate((Math.sin(this.sway) * 0.35) * DEG * 1.0 + this.spin * 20)
          .scale(fall * 0.95 * sx, fall * 0.95));
        g.drawImage(im, -m.w / 2, -m.h / 2, m.w, m.h);
      }
    }
  }

  // ------------------------------------------------------------ seeds
  class Seed {
    constructor(x, y, vx, vy, floor) { this.x = x; this.y = y; this.vx = vx; this.vy = vy; this.floor = floor; this.rot = rand(0, TAU); this.rest = false; this.reserved = false; }
    update(dt) {
      if (this.rest) return;
      this.vy += 900 * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.rot += this.vx * dt * 0.05;
      if (this.y > this.floor) { this.y = this.floor; if (Math.abs(this.vy) > 120) { this.vy *= -0.35; this.vx *= 0.6; SFX.seed(this.x); } else { this.rest = true; } }
    }
    draw(g) {
      const k = depthK(this.floor);
      setT(g, new DOMMatrix().translate(this.x, this.y - 3 * k).rotate(this.rot * DEG).scale(k * 1.1));
      g.drawImage(IMG.seed, -11, -6, 22, 12);
    }
  }

  // ------------------------------------------------------------ hamster
  const NECK = MH.head.pivot; // [-80,-82]
  const MOUTH_S = MH.pull.mouth; // mouth corner, side head frame
  // where tissue fluff can catch in the coat (body frame / side head frame / front head frame)
  const BODY_LINT = [[-44, -120], [-8, -134], [30, -136], [70, -122], [104, -92], [66, -62], [14, -74], [-30, -84],
    [-66, -112], [22, -110], [84, -104], [-12, -104], [48, -96]];
  const HEAD_LINT = [[-108, -134], [-136, -62], [-98, -70], [-150, -96], [-90, -118], [-118, -128]];
  const FRONT_LINT = [[-40, -52], [28, -58], [-58, 8], [52, 16], [2, -66], [-22, 52], [36, 48]];
  const MESS_KEYS = ['h', 'b0', 'b1', 'b2', 'b3'];
  const HIP = [70, -10];
  const FHC = [-106, -92], FS = 0.8; // front head placement in head frame
  const POSE0 = {
    lift: 0, lean: 0, headRot: 0, headX: 0, headY: 0, stretch: 0, squash: 0, earFold: 0, eyeLid: 0,
    sniff: 0.3, mouth: 0, look: 0, pawUp: 0, sleep: 0, wide: 0,
  };
  const RATES = {
    lift: 7, lean: 9, headRot: 9, headX: 9, headY: 9, stretch: 5, squash: 5, earFold: 6, eyeLid: 14,
    sniff: 5, mouth: 7, look: 8, pawUp: 9, sleep: 3, wide: 8,
  };

  class Hamster {
    constructor() {
      this.x = NEST.x + 10; this.y = NEST.y + 10; this.dir = 1; this.fx = -1;
      this.p = Object.assign({}, POSE0); this.tg = Object.assign({}, POSE0);
      this.front = false; this.turnT = 1; // head turn animation (1 = done)
      this.wantFront = false;
      this.pouch = 0; this.pouchVis = 0; this.cargo = [];
      this.moving = false; this.walkPh = 0; this.speedNow = 0;
      this.breathPh = 0; this.sniffPh = 0; this.blinkT = 2; this.blink = 0;
      this.earTw = 0; this.earTwT = 3; this.hopY = 0; this.hopV = 0;
      this.paw = 'walk'; this.pawPh = 0; this.idleT = 0; this.microT = 0; this.micro = { lean: 0, head: 0 };
      this.inNest = false; this.pet = 0; this.stack = []; this.reactCool = 0; this.lookAt = null;
      this.M = {}; this.firstLoad = true; this.task = 'sleep'; this.deliveries = 0; this.stepT = 0; this.drinkCount = 0;
      // coat & material: bed-head after a night in the nest, fluff caught in the fur
      this.mess = { h: 0.3, b0: 0.6, b1: 0.8, b2: 0.7, b3: 0.45 };
      this.lint = [];
      for (let i = 0; i < 6; i++) this.addLint('body');
      this.addLint('head');
      for (const l of this.lint) l.a = 1;
      this.pull = 0; this.pullVis = 0; this.lumps = []; this.asym = 0; this.stuffBit = null;
      this.wad = 0; this.wadVis = 0; this.flapA = 1.0; this.flapV = 0; this.flapCover = 0; this.rubT = 0; this.blindT = 1.4;
      this.sink = 0; this.sinkT = 0; this.gloss = 0; this.mixT = 0; this.shakeT = 0;
      this.stack.push(this.startSleep());
    }
    // --------------------------------------------- pose helpers
    set(o) { Object.assign(this.tg, o); }
    addLint(part) {
      if (this.lint.filter((l) => l.part === part).length >= (part === 'body' ? 12 : 6)) return;
      const [x, y] = pick(part === 'body' ? BODY_LINT : HEAD_LINT);
      const f = pick(FRONT_LINT);
      this.lint.push({ part, x: x + rand(-6, 6), y: y + rand(-5, 5), fx: f[0] + rand(-6, 6), fy: f[1] + rand(-6, 6),
        rot: rand(0, 360), sp: (Math.random() * 6) | 0, s: rand(0.6, 0.95), a: 0 });
    }
    removeLint(part) {
      const i = this.lint.findIndex((l) => !part || l.part === part);
      if (i < 0) return false;
      const l = this.lint[i];
      const M = l.part === 'body' ? this.M.bodyShape : this.M.head;
      if (M) {
        const pt = M.transformPoint(new DOMPoint(l.x, l.y));
        spawnFluff(pt.x, pt.y, this.y + rand(-4, 8), { vx: rand(-90, 90), vy: rand(-110, -40), sp: l.sp, s: l.s * this.k });
      }
      this.lint.splice(i, 1);
      return true;
    }
    messMax() { return Math.max(...MESS_KEYS.map((k) => this.mess[k])); }
    ruffle(key, amt) { this.mess[key] = clamp(this.mess[key] + amt, 0, 1); }
    addLump() {
      // tissue corners bunched in the pouch push small bumps out of the upper/back outline
      if (this.lumps.length >= 5) return;
      const a = rand(-2.7, -0.2);
      this.lumps.push({ x: Math.cos(a) * rand(40, 52), y: Math.sin(a) * rand(34, 44), s: rand(0.24, 0.32), r: rand(-25, 25), g: 0 });
    }
    closeupWant() {
      if (this.inNest && this.p.sleep < 0.5) return false;
      return this.paw === 'stuff' || this.paw === 'groom' || this.paw === 'comb' || this.paw === 'body' ||
        this.wadVis > 0.5 || this.task === 'gather' || this.task === 'groom' || (this.sink > 0.3 && !world.sleepy) || this.shakeT > 0;
    }
    get k() { return depthK(this.y) * HAM_SCALE; }
    face(dir) { if (dir !== this.dir) { this.dir = dir; } }
    mouthWorld() {
      const m = this.M.head;
      if (!m) return { x: this.x, y: this.y - 60 };
      const pt = this.front ? m.transformPoint(new DOMPoint(FHC[0], FHC[1] + 30 * FS)) : m.transformPoint(new DOMPoint(-168, -70));
      return { x: pt.x, y: pt.y };
    }
    noseWorld() {
      const m = this.M.head;
      const pt = m.transformPoint(new DOMPoint(-176, -82));
      return { x: pt.x, y: pt.y };
    }
    hit(x, y) {
      const k = this.k;
      const cx = this.x - this.dir * 20 * k, cy = this.y - 75 * k - this.p.lift * 50 * k;
      return ((x - cx) / (175 * k)) ** 2 + ((y - cy) / (100 * k)) ** 2 < 1;
    }
    // --------------------------------------------- brain
    run(gen) { this.stack = [gen]; }
    interrupt(gen) { this.stack.push(gen); }
    update(dt) {
      // brain
      if (!this.stack.length) this.stack.push(this.decide());
      const g = this.stack[this.stack.length - 1];
      const r = g.next(dt);
      if (r.done) this.stack.pop();
      this.reactCool -= dt;
      // pose smoothing
      for (const key in this.tg) this.p[key] = approach(this.p[key], this.tg[key], RATES[key] || 8, dt);
      // facing flip
      const fxT = -this.dir;
      if (this.fx !== fxT) {
        const s = Math.sign(fxT - this.fx);
        this.fx += s * dt * 6.5;
        if ((s > 0 && this.fx > fxT) || (s < 0 && this.fx < fxT)) this.fx = fxT;
      }
      // head turn (side <-> front)
      if (this.glanceT > 0) this.glanceT -= dt;
      this.petGlow = Math.max(0, (this.petGlow || 0) - dt * 1.5);
      const wantF = this.wantFront || (this.glanceT > 0 && this.p.pawUp < 0.5) || Math.abs(this.fx) < 0.55;
      if (wantF !== this.front && this.turnT >= 1) { this.turnT = 0; this.turnFront = wantF; }
      if (this.turnT < 1) {
        this.turnT = Math.min(1, this.turnT + dt * 7);
        if (this.turnT >= 0.5 && this.front !== this.turnFront) this.front = this.turnFront;
      }
      // pouch
      this.pouchVis = approach(this.pouchVis, this.pouch, 5, dt);
      // fur pulled into the mouth, tissue wad, sinking into the bedding, gloss of a tidy coat
      this.pullVis = approach(this.pullVis, this.pull, 9, dt);
      this.wadVis = approach(this.wadVis, this.wad, 7, dt);
      this.sink = approach(this.sink, this.sinkT, this.sinkT > this.sink ? 0.9 : 2.2, dt);
      const avgMess = MESS_KEYS.reduce((a, k) => a + this.mess[k], 0) / 5;
      this.gloss = approach(this.gloss, clamp(1 - avgMess * 2.4, 0, 1) * (1 - this.sink), 0.8, dt);
      for (const l of this.lint) l.a = Math.min(1, l.a + dt * 3);
      for (const l of this.lumps) l.g = Math.min(1, l.g + dt * 4);
      if (this.pouch < 0.02 && this.pouchVis < 0.05) this.lumps.length = 0;
      if (this.stuffBit) { this.stuffBit.t += dt; if (this.stuffBit.t > 0.75) this.stuffBit = null; }
      if (this.wadVis > 0.05) {
        // the flap of tissue in the mouth flops about and keeps getting in the eye
        const tgt = 1.0 + (this.moving ? Math.sin(this.walkPh * 0.9) * 0.3 : Math.sin(this.breathPh * 0.5) * 0.08);
        this.flapV += ((tgt - this.flapA) * 60 - this.flapV * 5) * dt;
        this.flapA += this.flapV * dt;
        this.flapCover = clamp(1 - Math.abs(this.flapA - 1.0) / 0.32, 0, 1) * this.wadVis;
        if (this.moving) {
          // nose and cheek fur rub against the tissue
          this.ruffle('h', dt * 0.05);
          this.rubT -= dt;
          if (this.rubT < 0) {
            this.rubT = rand(0.9, 1.6);
            const m = this.mouthWorld();
            spawnFluff(m.x + rand(-10, 10), m.y - rand(0, 20), this.y + rand(-4, 6), { s: rand(0.6, 0.9) * this.k });
            if (Math.random() < 0.55) this.addLint(Math.random() < 0.7 ? 'head' : 'body');
            this.flapV += rand(-3, 3);
          }
        }
      } else this.flapCover = 0;
      if (this.inNest || this.sink > 0.5) {
        // in the nest its own fur and the tissue fluff get mixed together
        this.mixT -= dt;
        for (const k of ['b0', 'b1', 'b2', 'b3']) this.ruffle(k, dt * (this.p.sleep > 0.5 ? 0.05 : 0.1));
        this.ruffle('h', dt * 0.035);
        if (this.mixT < 0) {
          this.mixT = rand(0.9, 1.8);
          if (Math.random() < 0.7) this.addLint(Math.random() < 0.8 ? 'body' : 'head');
          nest.addHair();
        }
      }
      if (this.shakeT > 0) {
        this.shakeT -= dt;
        if (Math.random() < dt * 14) this.removeLint();
      }
      // breath / sniff / blink / ears / micro-motion
      const sleeping = this.p.sleep > 0.5;
      this.breathPh += dt * TAU * (sleeping ? 0.75 : this.moving ? 2.6 : 1.7);
      this.sniffPh += dt * TAU * (sleeping ? 1.2 : 8.5);
      if (!sleeping) {
        this.blinkT -= dt;
        if (this.blinkT < 0) { this.blink = 0.22; this.blinkT = rand(1.8, 5.5); if (Math.random() < 0.15) this.blinkT = 0.35; }
      }
      this.blink = Math.max(0, this.blink - dt);
      this.earTwT -= dt;
      if (this.earTwT < 0) { this.earTw = rand(-1, 1); this.earTwT = rand(1.5, 5); }
      this.earTw = approach(this.earTw, 0, 5, dt);
      this.microT -= dt;
      if (this.microT < 0) { this.micro.lean = rand(-3, 3); this.micro.head = rand(-0.06, 0.06); this.microT = rand(0.8, 2.6); }
      // hop physics
      if (this.hopY < 0 || this.hopV !== 0) {
        this.hopV += 2200 * dt; this.hopY += this.hopV * dt;
        if (this.hopY > 0) { this.hopY = 0; this.hopV = 0; kickBits(this.x, this.y, 3); }
      }
      // walk cycle
      if (this.moving) {
        this.walkPh += dt * (6 + this.speedNow / 22);
        this.stepT -= dt;
        if (this.stepT < 0) { SFX.step(this.x); this.stepT = 0.12; }
      }
      this.pawPh += dt;
      this.computeMatrices();
    }
    hop(v = 520) { this.hopV = -v; this.hopY = -0.01; }
    computeMatrices() {
      const p = this.p, k = this.k;
      const br = Math.sin(this.breathPh);
      const bob = this.moving ? -Math.abs(Math.sin(this.walkPh)) * 4 * (this.pouch > 1 ? 1.6 : 1) : 0;
      const sway = this.moving && this.pouch > 0.9 ? Math.sin(this.walkPh * 0.5) * 0.04 : 0;
      const fxv = Math.abs(this.fx) < 0.35 ? Math.sign(this.fx || 1) * 0.35 : this.fx;
      const root = new DOMMatrix().translate(this.x, this.y + this.hopY + bob + this.sink * 13 * k).scale(fxv * k, k);
      const lean = p.lean + (this.moving ? 0 : this.micro.lean * (1 - p.sleep));
      const shk = this.shakeT > 0 ? Math.sin(this.shakeT * 75) * 0.05 * Math.min(1, this.shakeT * 5) : 0;
      const body = root.translate(HIP[0], HIP[1]).rotate((p.lift * 1.0 + sway + shk) * DEG).translate(-HIP[0], -HIP[1]).translate(lean, 0);
      const bsx = 1 + p.stretch + br * 0.009 + p.sleep * 0.04;
      const bsy = 1 - p.squash + br * (0.018 + p.sleep * 0.01) - p.sleep * 0.1;
      const bodyShape = body.translate(0, -5).scale(bsx, bsy).translate(0, 5);
      const hx = p.headX - p.stretch * 70 + p.sleep * 4;
      const hy = p.headY - br * 0.8 + p.sleep * 16 + p.squash * 30;
      const hr = p.headRot - p.lift * 0.82 + (this.moving ? Math.sin(this.walkPh) * 0.02 : this.micro.head * (1 - p.sleep)) + p.sleep * 0.22 - shk * 2;
      const head = body.translate(NECK[0] + hx, NECK[1] + hy).rotate(hr * DEG).translate(-NECK[0], -NECK[1]);
      this.M = { root, body, bodyShape, head, br };
    }
    // --------------------------------------------- drawing
    draw(g) {
      const p = this.p, M = this.M, k = this.k;
      // ground shadow
      if (!this.inNest) {
        setT(g, new DOMMatrix().translate(this.x - this.dir * 0 * k, this.y + 2).scale(k * 2.3 * (1 - p.lift * 0.3), k * 0.95 * (1 + this.hopY / 300)));
        g.globalAlpha = 0.85 * (1 - this.sink * 0.7); g.drawImage(SHADOW, -64, -20); g.globalAlpha = 1;
      }
      const pawHold = p.pawUp > 0.5;
      // far paws + hind feet (behind body)
      this.drawFeet(g, false, pawHold);
      // far ear (behind head) when side view
      if (!this.front) this.drawEar(g, 'ear_far', 0.9);
      setT(g, M.bodyShape);
      this.part(g, 'body');
      this.drawCoat(g);
      if (pawHold) this.drawHeldPaws(g, true);
      // head
      this.drawHead(g);
      if (pawHold) this.drawHeldPaws(g, false);
    }
    drawCoat(g) {
      // ruffled patches, the sheen of a tidy coat, tissue fluff caught in the fur
      const M = this.M.bodyShape;
      setT(g, M);
      for (let i = 0; i < 4; i++) { const a = this.mess['b' + i]; if (a > 0.02) this.part(g, 'mess_b' + i, Math.min(1, a * 1.15)); }
      if (this.gloss > 0.03) this.part(g, 'sheen', this.gloss * 0.9);
      for (const l of this.lint) if (l.part === 'body') this.drawLint(g, M, l.x, l.y, l);
      if (this.sink > 0.05) {
        // asleep in the bedding: scraps of tissue drawn up over the back and rump
        g.globalAlpha = clamp((this.sink - 0.05) * 1.4, 0, 1);
        for (const [x, y, r, sp, sc] of [[-12, -128, -12, 2, 1.05], [44, -130, 18, 5, 1.0], [94, -104, 52, 7, 0.95], [128, -64, 80, 1, 0.9], [-52, -112, -30, 3, 0.8]]) {
          const m = MS['shred' + sp];
          setT(g, M.translate(x, y + (1 - this.sink) * 30).rotate(r).scale(sc));
          g.drawImage(IMG['shred' + sp], -m.w / 2, -m.h / 2, m.w, m.h);
        }
        g.globalAlpha = 1;
      }
    }
    drawLint(g, M, x, y, l) {
      const m = MS['lint' + l.sp];
      setT(g, M.translate(x, y).rotate(l.rot).scale(l.s));
      g.globalAlpha = l.a;
      g.drawImage(IMG['lint' + l.sp], m.x, m.y, m.w, m.h);
      g.globalAlpha = 1;
    }
    drawCradle(g) {
      // the soft tissue the sleeping hamster sinks into (in front of its lower body)
      const k = this.k, m = MS.cradle;
      const br = Math.sin(this.breathPh) * 0.012 * this.sink;
      setT(g, new DOMMatrix().translate(this.x + this.fx * 6 * k, this.y + 9 * k)
        .scale(k * 0.92 * (1 + br), k * (0.4 + 0.6 * this.sink) * 0.82));
      g.globalAlpha = clamp(this.sink * 1.6, 0, 1);
      g.drawImage(IMG.cradle, m.x, m.y, m.w, m.h);
      g.globalAlpha = 1;
    }
    drawWad(g, H, front) {
      const a = this.wadVis, m = MS.wad, f = MS.wad_flap;
      const bob = Math.sin(this.walkPh * 2) * (this.moving ? 2 : 0.5);
      g.globalAlpha = Math.min(1, a * 1.5);
      if (!front) {
        setT(g, H.translate(MOUTH_S[0] - 6, MOUTH_S[1] + 6 + bob).rotate(-12).scale(0.8 * (0.6 + 0.4 * a)));
        g.drawImage(IMG.wad, m.x, m.y, m.w, m.h);
        setT(g, H.translate(MOUTH_S[0] + 2, MOUTH_S[1] - 8 + bob).rotate(this.flapA * DEG).scale(0.8, 0.8 * (0.6 + 0.4 * a)));
        g.drawImage(IMG.wad_flap, f.x, f.y, f.w, f.h);
      } else {
        setT(g, H.translate(0, 46 + bob).rotate(6).scale(0.95 * (0.6 + 0.4 * a)));
        g.drawImage(IMG.wad, m.x, m.y, m.w, m.h);
        setT(g, H.translate(8, 28 + bob).rotate((this.flapA - 0.32) * DEG).scale(0.85, 0.85 * (0.6 + 0.4 * a)));
        g.drawImage(IMG.wad_flap, f.x, f.y, f.w, f.h);
      }
      g.globalAlpha = 1;
    }
    drawLumps(g, Pm, pv) {
      // tissue bunched up inside the pouch pushes out uneven bumps
      const c = MH.pouch.center;
      for (const l of this.lumps) {
        const ss = l.s * l.g * clamp(pv, 0, 1.2);
        if (ss < 0.03) continue;
        setT(g, Pm.translate(c[0] + l.x, c[1] + l.y).rotate(l.r).scale(ss).translate(-c[0], -c[1]));
        this.part(g, 'pouch');
      }
    }
    drawStuffBit(g, H) {
      // a bunched corner of tissue being pushed into the mouth
      const b = this.stuffBit;
      if (!b) return;
      const u = clamp(b.t / 0.6, 0, 1), m = MS.wad;
      setT(g, H.translate(MOUTH_S[0] - 14 * (1 - u), MOUTH_S[1] + 5 * (1 - u)).rotate(b.r + u * 30).scale(0.34 * (1 - u * 0.75), 0.3 * (1 - u * 0.75)));
      g.drawImage(IMG.wad, m.x, m.y, m.w, m.h);
    }
    part(g, name, alpha = 1) {
      const m = MH[name], im = IMG['ham_' + name];
      if (alpha !== 1) g.globalAlpha = alpha;
      g.drawImage(im, m.x, m.y, m.w, m.h);
      if (alpha !== 1) g.globalAlpha = 1;
    }
    drawFeet(g, near, pawHold) {
      const p = this.p, M = this.M;
      const ph = this.walkPh, mv = this.moving ? 1 : 0;
      const feet = [
        ['foot_far', Math.sin(ph + Math.PI) * 7 * mv, Math.min(0, Math.cos(ph + Math.PI)) * 3 * mv],
        ['foot_near', Math.sin(ph) * 7 * mv, Math.min(0, Math.cos(ph)) * 3 * mv],
      ];
      if (!pawHold) {
        feet.unshift(['paw_far', Math.sin(ph + Math.PI / 2) * 8 * mv, Math.min(0, Math.cos(ph + Math.PI / 2)) * 3.5 * mv]);
        feet.push(['paw_near', Math.sin(ph - Math.PI / 2) * 8 * mv, Math.min(0, Math.cos(ph - Math.PI / 2)) * 3.5 * mv]);
      }
      for (const [n, dx, dy] of feet) {
        if (p.sleep > 0.6 && n.startsWith('paw')) continue;
        // hind feet stay planted when rearing: counter the body rotation partially
        let m = M.body.translate(dx, dy);
        if (n.startsWith('foot') && p.lift > 0.05) {
          const pv = MH[n].pivot;
          m = m.translate(pv[0], pv[1] + 6).rotate(-p.lift * DEG * 0.9).translate(-pv[0], -pv[1] - 6);
        }
        setT(g, m);
        this.part(g, n, n.endsWith('far') ? 0.92 : 1);
      }
    }
    drawHeldPaws(g, far) {
      const p = this.p, M = this.M;
      const t = this.pawPh;
      let pos;
      if (this.paw === 'push') {
        const u = (t * 1.4) % 1;
        pos = far ? [-110 - u * 40, -56 - u * 8] : [-100 - u * 52, -50 - u * 12];
      } else if (this.paw === 'groom') {
        const a = t * 9;
        pos = far ? [-142 + Math.cos(a) * 6, -92 + Math.sin(a) * 9] : [-136 + Math.cos(a + 1) * 8, -86 + Math.sin(a + 1) * 11];
      } else if (this.paw === 'comb') {
        // from behind the ears forward over the cheeks
        const u = (t * 1.8) % 1, e = u < 0.6 ? u / 0.6 : 1 - (u - 0.6) / 0.4;
        pos = far ? [lerp(-90, -146, e) + 6, lerp(-130, -88, e) - 4] : [lerp(-96, -154, e), lerp(-124, -82, e)];
      } else if (this.paw === 'body') {
        // working down through the chest and belly fur under the bowed head
        const u = (t * 2.2) % 1, e = Math.sin(u * Math.PI);
        pos = far ? [-112 + e * 6, -40 + e * 24] : [-122 + e * 8, -34 + e * 30];
      } else if (this.paw === 'glass') {
        pos = far ? [-170, -112] : [-176, -98];
      } else { // hold / stuff
        const s = this.paw === 'stuff' ? Math.sin(t * 13) * 5 : 0;
        pos = far ? [-150 + s, -56] : [-158 + s, -50];
      }
      const onBody = this.paw === 'glass';
      const m = (onBody ? M.body : M.head).translate(pos[0], pos[1]).rotate((this.paw === 'glass' ? -1.9 : this.paw === 'body' ? -0.9 : -1.25) * DEG);
      const name = far ? 'paw_far' : 'paw_near';
      const pv = MH[name].pivot;
      if (!far && this.heldSeed && this.paw === 'hold') {
        setT(g, M.head.translate(-160, -62).rotate(-70));
        g.drawImage(IMG.seed, -11, -6, 22, 12);
      }
      setT(g, m.translate(-pv[0], -pv[1]));
      this.part(g, name, far ? 0.9 : 1);
    }
    eyeState() {
      const p = this.p;
      let lid = Math.max(p.eyeLid, Math.min(1, this.petGlow || 0) * 0.55, this.flapCover * 0.6, clamp(this.pouchVis - 1.1, 0, 1) * 0.8);
      if (this.blink > 0) lid = Math.max(lid, this.blink > 0.15 || this.blink < 0.06 ? 0.55 : 1);
      if (lid > 0.75) return 'closed';
      if (lid > 0.3) return 'half';
      return 'open';
    }
    drawEar(g, name, alpha) {
      const p = this.p, M = this.M;
      const pv = MH[name].pivot;
      const fold = p.earFold, tw = this.earTw * 0.25 + Math.sin(this.breathPh) * 0.01;
      setT(g, M.head.translate(pv[0], pv[1]).rotate((fold * 0.9 + tw) * DEG).scale(1, 1 - fold * 0.35).translate(-pv[0], -pv[1]));
      this.part(g, name, alpha);
    }
    drawHead(g) {
      const p = this.p, M = this.M;
      // turn squash
      const tq = this.turnT < 1 ? Math.abs(Math.cos(this.turnT * Math.PI)) * 0.45 + 0.55 : 1;
      if (!this.front) {
        const hc = [-110, -92];
        const Hm = M.head.translate(hc[0], hc[1]).scale(tq, 1).translate(-hc[0], -hc[1]);
        const pv = this.pouchVis;
        const pp = MH.pouch.pivot;
        const ps = pv <= 1 ? 0.3 + 0.6 * pv : 0.9 + (pv - 1) * 0.75;
        setT(g, Hm);
        this.part(g, 'head');
        if (this.mess.h > 0.02) this.part(g, 'mess_h', Math.min(1, this.mess.h * 1.15));
        // pouch: smooth when half full, lumpy and lopsided when crammed
        if (pv > 0.03) {
          const Pm = Hm.translate(pp[0], pp[1]).rotate(this.asym * 4).scale(ps * (1 + Math.sin(this.breathPh) * 0.01), ps * (1 - Math.max(0, pv - 1) * 0.12)).translate(-pp[0], -pp[1]);
          this.drawLumps(g, Pm, pv);
          setT(g, Pm);
          this.part(g, 'pouch', clamp(pv * 6, 0, 1));
          const lumpy = clamp((pv - 0.45) * 1.6, 0, 1);
          if (lumpy > 0.02) this.part(g, 'pouch_lumpy', lumpy);
        }
        if (this.pullVis > 0.02) { setT(g, Hm); this.part(g, 'pull', Math.min(1, this.pullVis)); }
        this.drawStuffBit(g, Hm);
        setT(g, Hm);
        this.part(g, 'eye_' + this.eyeState());
        if (p.wide > 0.3 && this.eyeState() === 'open') {
          // tiny extra catch-light when surprised
          g.fillStyle = 'rgba(255,255,255,0.7)';
          g.beginPath(); g.arc(-121, -99, 1.8, 0, TAU); g.fill();
        }
        // near ear
        const pvE = MH.ear_near.pivot;
        const fold = p.earFold, tw = this.earTw * 0.3;
        setT(g, Hm.translate(pvE[0], pvE[1]).rotate((fold * 0.8 + tw) * DEG).scale(1, 1 - fold * 0.35).translate(-pvE[0], -pvE[1]));
        this.part(g, 'ear_near');
        // nose wiggle + whiskers
        setT(g, Hm);
        this.drawSideWhiskers(g);
        for (const l of this.lint) if (l.part === 'head') this.drawLint(g, Hm, l.x, l.y, l);
        if (this.wadVis > 0.02) this.drawWad(g, Hm, false);
      } else {
        const Fm = M.head.translate(FHC[0], FHC[1]).scale(FS * tq, FS);
        // ears
        for (const s of [-1, 1]) {
          const pv = MH.ear_near.pivot;
          const fold = p.earFold, tw = this.earTw * 0.3 * s;
          setT(g, Fm.translate(s * 50, -62).scale(-s, 1).rotate((-0.38 + fold * 0.9 + tw) * DEG).scale(1, 1 - fold * 0.3).translate(-pv[0], -pv[1]));
          this.part(g, 'ear_near');
        }
        setT(g, Fm);
        this.part(g, 'headF');
        if (this.mess.h > 0.02) this.part(g, 'mess_hF', Math.min(1, this.mess.h * 1.15));
        const pv = this.pouchVis;
        if (pv > 0.03) {
          const s = pv <= 1 ? 0.3 + 0.6 * pv : 0.9 + (pv - 1) * 0.6;
          const lumpy = clamp((pv - 0.45) * 1.6, 0, 1);
          const as = this.asym * clamp(pv, 0, 1);
          for (const sx of [1, -1]) {
            // lopsided: one cheek is crammed fuller than the other
            const big = sx > 0 ? 1 : -1;
            const ss = s * (1 + big * 0.2 * as);
            const pp = MH.pouchF.pivot;
            setT(g, Fm.scale(sx, 1).translate(pp[0], pp[1]).rotate(big * as * 5).scale(ss, ss * (1 + big * 0.06 * as)).translate(-pp[0], -pp[1]));
            this.part(g, 'pouchF', clamp(pv * 6, 0, 1));
            if (lumpy > 0.02) this.part(g, 'pouchF_lumpy', lumpy);
          }
        }
        if (this.pullVis > 0.02) { setT(g, Fm); this.part(g, 'pullF', Math.min(1, this.pullVis)); }
        const es = this.eyeState();
        setT(g, Fm); this.part(g, 'eyeF_' + es);
        setT(g, Fm.scale(-1, 1)); this.part(g, 'eyeF_' + es);
        if (p.mouth > 0.05) {
          setT(g, Fm.translate(0, 30).scale(0.4 + 0.6 * p.mouth, p.mouth).translate(0, -30));
          this.part(g, 'mouth');
        }
        setT(g, Fm);
        this.drawFrontWhiskers(g);
        for (const l of this.lint) if (l.part === 'head') this.drawLint(g, Fm, l.fx, l.fy, l);
        if (this.wadVis > 0.02) this.drawWad(g, Fm, true);
      }
    }
    drawSideWhiskers(g) {
      const p = this.p;
      const wv = this.wadVis;
      const sn = (0.25 + p.sniff + wv * 0.8) * (1 - p.sleep * 0.8);
      const tw = Math.sin(this.sniffPh) * 0.06 * sn;
      // nose highlight twitch
      g.fillStyle = 'rgba(255,215,220,0.85)';
      g.beginPath(); g.ellipse(-174, -84 + Math.sin(this.sniffPh) * 0.9 * sn, 2.6, 1.8, 0, 0, TAU); g.fill();
      g.lineCap = 'round';
      const roots = [[-160, -76], [-158, -73], [-161, -79], [-157, -70]];
      for (let i = 0; i < 9; i++) {
        const r = roots[i % roots.length];
        const a = -0.55 + i * 0.13 + tw + Math.sin(this.sniffPh * 0.5 + i) * 0.02 * sn +
          wv * ((i < 4 ? -0.5 : 0.45) + Math.sin(this.sniffPh * 1.7 + i) * 0.07);
        const L = (46 + ((i * 37) % 19)) * (1 - wv * 0.22);
        const ex = r[0] - Math.cos(a) * L, ey = r[1] + Math.sin(a) * L;
        const mx = r[0] - Math.cos(a) * L * 0.5, my = r[1] + Math.sin(a) * L * 0.5 + L * 0.06;
        g.strokeStyle = i % 4 === 3 ? 'rgba(70,50,40,0.45)' : 'rgba(255,255,255,0.75)';
        g.lineWidth = 0.9;
        g.beginPath(); g.moveTo(r[0], r[1]); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
      }
    }
    drawFrontWhiskers(g) {
      const p = this.p;
      const wv = this.wadVis;
      const sn = (0.25 + p.sniff + wv * 0.8) * (1 - p.sleep * 0.8);
      g.fillStyle = 'rgba(255,215,220,0.8)';
      g.beginPath(); g.ellipse(0, 20 + Math.sin(this.sniffPh) * 0.8 * sn, 3.2, 2, 0, 0, TAU); g.fill();
      g.lineCap = 'round';
      for (const s of [-1, 1]) {
        for (let i = 0; i < 7; i++) {
          const a = -0.42 + i * 0.13 + Math.sin(this.sniffPh + i) * 0.05 * sn + wv * (i < 3 ? -0.4 : 0.35);
          const L = (58 + ((i * 29) % 17)) * (1 - wv * 0.2);
          const rx = s * 13, ry = 28 + (i % 3) * 2;
          const ex = rx + s * Math.cos(a) * L, ey = ry + Math.sin(a) * L;
          g.strokeStyle = i % 4 === 3 ? 'rgba(70,50,40,0.45)' : 'rgba(255,255,255,0.8)';
          g.lineWidth = 1.1;
          g.beginPath(); g.moveTo(rx, ry); g.quadraticCurveTo(rx + s * Math.cos(a) * L * 0.5, ry + Math.sin(a) * L * 0.5 + 4, ex, ey); g.stroke();
        }
      }
    }
    // --------------------------------------------- behaviours (generators)
    *walkTo(tx, ty, speed = 150, opts = {}) {
      tx = clamp(tx, GROUND.x0, GROUND.x1);
      ty = clamp(ty, opts.minY || GROUND.y0, GROUND.y1);
      this.set({ lift: 0, lean: 0, headRot: 0, headY: 0, squash: 0, stretch: 0, pawUp: 0, sleep: 0, eyeLid: 0, mouth: 0 });
      this.wantFront = false;
      this.paw = 'walk';
      let stuck = 0;
      while (true) {
        const dt = yield;
        const dx = tx - this.x, dy = ty - this.y;
        const d = Math.hypot(dx, dy * 1.6);
        if (d < 5) break;
        if (Math.abs(dx) > 14) this.face(Math.sign(dx));
        const turning = Math.abs(this.fx + this.dir) > 0.3;
        if (turning) { this.moving = false; continue; }
        const heavy = this.pouch > 1.05 ? 0.55 : this.pouch > 0.5 ? 0.8 : 1;
        const hurry = !world.gimmick && world.t > 40 ? 1.4 : 1;
        const blind = this.wadVis > 0.5;
        const sp = speed * heavy * hurry * (opts.slowEnd && d < 60 ? 0.6 : 1) * (blind ? 0.78 : 1);
        this.speedNow = sp;
        const st = Math.min(d, sp * dt);
        this.x += (dx / d) * st;
        this.y += (dy / d) * st * 0.7;
        this.moving = true;
        this.set({ sniff: 0.6 });
        if (blind) {
          // can't see past the tissue: a wobbly line, and every so often stop to peer round it
          this.y = clamp(this.y + Math.sin(this.walkPh * 0.45) * 26 * dt, GROUND.y0, GROUND.y1);
          this.blindT -= dt;
          if (this.blindT < 0 && d > 40) { this.blindT = rand(1.5, 2.4); this.moving = false; yield* this.peerAround(); }
        }
        if (opts.check && !opts.check()) break;
        stuck += dt;
        if (stuck > 24) break;
      }
      this.moving = false;
    }
    *peerAround() {
      // lift the head to look over the tissue, shake it out of the eyes
      this.set({ headRot: -0.34, headY: -8, sniff: 1, lift: 0.22 });
      this.flapV += 5;
      SFX.sniff(this.x);
      yield* wait(0.35);
      for (let i = 0; i < 3; i++) {
        this.set({ headRot: -0.12 + (i % 2 ? 0.16 : -0.16) });
        this.flapV += i % 2 ? -5 : 5;
        yield* wait(0.12);
      }
      this.ruffle('h', 0.05);
      const m = this.mouthWorld();
      spawnFluff(m.x, m.y - 10, this.y + rand(0, 6), { s: 0.8 * this.k });
      this.set({ headRot: 0, headY: 0, lift: 0 });
      yield* wait(0.15);
    }
    *turnTo(dir) {
      this.face(dir);
      while (Math.abs(this.fx + this.dir) > 0.05) yield;
    }
    *lookAtViewer(t = 1.6) {
      this.wantFront = true;
      yield* wait(t);
      this.wantFront = false;
      yield* wait(0.15);
    }
    *sniffAround(t = 2) {
      this.set({ sniff: 1 });
      let e = 0, nxt = 0;
      while (e < t) {
        const dt = yield; e += dt; nxt -= dt;
        if (nxt < 0) {
          this.set({ headRot: rand(-0.25, 0.12), headY: rand(-4, 2) });
          nxt = rand(0.4, 0.9);
          if (Math.random() < 0.3) SFX.sniff(this.x);
        }
      }
      this.set({ headRot: 0, headY: 0, sniff: 0.3 });
    }
    *startSleep() {
      // the first scene: asleep on the little flat nest
      this.x = NEST.x + 18; this.y = NEST.y + 12; this.dir = 1; this.fx = -1;
      Object.assign(this.p, { sleep: 1, eyeLid: 1, earFold: 1 });
      this.set({ sleep: 1, eyeLid: 1, earFold: 1, sniff: 0 });
      this.sink = 1; this.sinkT = 1;
      let t = 0;
      while (t < 3.4 && !this.woken) t += yield;
      this.woken = false;
      yield* this.wakeUp();
      // bed-head: a quick wash of the face first
      yield* this.groom(true);
    }
    *wakeUp() {
      this.set({ sleep: 0.6, eyeLid: 0.55, earFold: 0.5 });
      if (this.sinkT > 0) {
        // climbing up out of the soft hollow: a little fluff comes up with it
        this.sinkT = 0;
        const k = this.k;
        for (let i = 0; i < 4; i++) spawnFluff(this.x + rand(-90, 90) * k, this.y - rand(20, 60) * k, this.y + rand(-2, 10), { s: rand(0.6, 0.9) * k });
      }
      yield* wait(0.7);
      this.set({ eyeLid: 0.9 });
      yield* wait(0.25);
      this.set({ eyeLid: 0.5, sleep: 0.2, earFold: 0.2 });
      yield* wait(0.4);
      // yawn towards the viewer
      this.wantFront = true;
      yield* wait(0.35);
      this.set({ mouth: 1, eyeLid: 0.85, headY: -4, earFold: 0.4 });
      SFX.yawn(this.x);
      yield* wait(1.0);
      this.set({ mouth: 0, eyeLid: 0.2, headY: 0, earFold: 0 });
      yield* wait(0.35);
      this.wantFront = false;
      this.set({ sleep: 0, eyeLid: 0 });
      yield* wait(0.25);
      // stretch
      this.set({ stretch: 0.13, squash: 0.06, headRot: -0.12 });
      yield* wait(0.7);
      this.set({ stretch: 0, squash: 0, headRot: 0 });
      yield* wait(0.3);
      yield* this.sniffAround(0.9);
    }
    nearestTissue() {
      let best = null, bd = 1e9;
      for (const t of world.tissues) {
        if (t.state !== 'floor' || t.amount <= 0.05) continue;
        const d = Math.abs(t.x - this.x) + Math.abs(t.y - this.y) * 2;
        if (d < bd) { bd = d; best = t; }
      }
      return best;
    }
    nearestSeed() {
      let best = null, bd = 1e9;
      for (const s of world.seeds) {
        if (!s.rest) continue;
        const d = Math.abs(s.x - this.x);
        if (d < bd) { bd = d; best = s; }
      }
      return best;
    }
    decide() {
      this.task = 'idle';
      if (!world.gimmick && world.t > 48 && this.pouch > 0.2) { this.task = 'deliver'; return this.deliver(); }
      if (world.sleepy && this.pouch < 0.2 && !world.tissues.some((t) => t.state === 'floor')) return this.goSleep();
      const cap = world.gimmick ? 1.0 : 1.6;
      const t = this.nearestTissue();
      if (t && this.pouch < cap - 0.05) { this.task = 'gather'; return this.gather(t); }
      if (this.pouch > 0.05 || this.wad) { this.task = 'deliver'; return this.deliver(); }
      const s = this.nearestSeed();
      if (s && Math.random() < 0.7) return this.collectSeed(s);
      const opts = [
        [this.idleLook(), 3], [this.wander(), 3], [this.groom(), 1 + 9 * this.messMax() + this.lint.length * 0.4], [this.drink(), 1.2], [this.eatBowl(), 1.4],
        [this.toGlass(rand(400, 1100)), 1], [this.arrange(), world.gimmick ? 1.4 : 0.3], [this.restInNest(), world.gimmick ? 0.8 : 0],
      ];
      let sum = 0; for (const o of opts) sum += o[1];
      let r = Math.random() * sum;
      for (const o of opts) { r -= o[1]; if (r <= 0) return o[0]; }
      return this.idleLook();
    }
    *idleLook() {
      yield* this.sniffAround(rand(1.2, 2.2));
      if (Math.random() < 0.45) yield* this.lookAtViewer(rand(1.2, 2.0));
      if (Math.random() < 0.3) {
        // rear up to look around
        this.set({ lift: 0.75, headRot: -0.1, sniff: 1, pawUp: 0 });
        yield* wait(1.3);
        this.set({ lift: 0, headRot: 0 });
        yield* wait(0.4);
      }
    }
    *wander() {
      const tx = clamp(this.x + rand(-420, 420), GROUND.x0 + 40, GROUND.x1 - 60);
      yield* this.walkTo(tx, rand(GROUND.y0 + 6, GROUND.y1), rand(120, 170));
      yield* this.sniffAround(rand(0.6, 1.4));
    }
    *groom(quick = false) {
      this.task = 'groom';
      this.set({ lift: 0.72, headRot: 0.12, pawUp: 1, sniff: 0.2 });
      this.paw = 'groom'; this.pawPh = 0;
      yield* wait(0.35);
      this.set({ eyeLid: 0.6 });
      // 1) wash the face: every pass of the paws smooths the head fur a little
      const washes = quick ? 3 : 5;
      for (let i = 0; i < washes; i++) {
        yield* wait(0.32);
        this.mess.h = Math.max(0, this.mess.h - 0.12);
        if (Math.random() < 0.5) this.removeLint('head');
        if (i % 2) SFX.rustle(this.x, 0.12);
      }
      if (!quick) {
        // 2) comb from behind the ears forward
        this.paw = 'comb'; this.pawPh = 0;
        this.set({ eyeLid: 0.8, headRot: 0.2 });
        for (let i = 0; i < 3; i++) {
          this.set({ earFold: 0.7 }); yield* wait(0.3);
          this.set({ earFold: 0 }); yield* wait(0.25);
          this.mess.h = Math.max(0, this.mess.h - 0.2);
          this.removeLint('head');
        }
        // 3) chest and flanks, patch by patch
        if (Math.max(this.mess.b0, this.mess.b1, this.mess.b2, this.mess.b3) > 0.06 || this.lint.length) {
          this.paw = 'body'; this.pawPh = 0;
          this.set({ lift: 0.55, headRot: -0.85, headY: 10, headX: 16, eyeLid: 0.7, earFold: 0.2 });
          for (const key of ['b0', 'b3', 'b1', 'b2']) {
            let n = 0;
            while (this.mess[key] > 0.05 && n < 4) {
              n++;
              this.set({ headY: 16, headRot: -0.95 }); yield* wait(0.22);
              this.set({ headY: 8, headRot: -0.78 }); yield* wait(0.22);
              this.mess[key] = Math.max(0, this.mess[key] - (key === 'b1' || key === 'b2' ? 0.17 : 0.24));
              if (Math.random() < 0.7) this.removeLint('body');
              if (n % 2) SFX.rustle(this.x, 0.1);
            }
          }
          // 4) a good shake: the last fluff flies off and the coat settles
          this.paw = 'walk';
          this.set({ lift: 0, pawUp: 0, headRot: 0, headY: 0, headX: 0, eyeLid: 0.5, earFold: 0 });
          yield* wait(0.3);
          yield* this.shake();
        }
      }
      this.set({ eyeLid: 0, headRot: 0.3, earFold: 0 });
      yield* wait(0.45);
      this.paw = 'walk';
      this.set({ lift: 0, pawUp: 0, headRot: 0, headY: 0, headX: 0 });
      yield* wait(0.4);
    }
    *shake() {
      this.shakeT = 0.6;
      SFX.rustle(this.x, 0.35);
      while (this.shakeT > 0) yield;
      this.shakeT = 0;
      for (const k of ['b1', 'b2', 'b0', 'b3']) this.mess[k] = Math.max(0, this.mess[k] - 0.32);
      while (this.removeLint()) { /* everything left flies off */ }
    }
    *drink() {
      const gy = GROUND.y0;
      yield* this.walkTo(BOTTLE.drinkX + 50, gy, 150);
      yield* this.turnTo(-1);
      yield* this.walkTo(BOTTLE.drinkX, gy, 80);
      yield* this.turnTo(-1);
      this.set({ lift: 0.95, headRot: -0.35, sniff: 0.8, headY: -6 });
      yield* wait(0.6);
      for (let i = 0; i < 6; i++) {
        this.set({ headY: -9 });
        yield* wait(0.18);
        this.set({ headY: -5 });
        SFX.drink(this.x);
        world.parts.push({ type: 'bubble', x: BOTTLE.x + rand(-14, 14), y: BOTTLE.y - 105, top: BOTTLE.y - 208, t: 0, ph: rand(0, 6), r: rand(2, 4.5) });
        yield* wait(0.2);
      }
      this.set({ lift: 0, headRot: 0, headY: 0 });
      yield* wait(0.5);
    }
    *eatBowl() {
      const k = depthK(BOWL.y) * HAM_SCALE;
      const fromLeft = this.x < BOWL.x;
      const tx = BOWL.x + (fromLeft ? -1 : 1) * 180 * k;
      yield* this.walkTo(tx, BOWL.y + 8, 150);
      yield* this.turnTo(fromLeft ? 1 : -1);
      this.set({ headRot: 0.3, sniff: 1, lean: -6 });
      yield* wait(0.6);
      SFX.seed(this.x);
      this.set({ headRot: 0, lean: 0, lift: 0.6, pawUp: 1 });
      this.paw = 'hold';
      yield* this.nibble(rand(2.4, 3.6));
      this.paw = 'walk';
      this.set({ lift: 0, pawUp: 0 });
      yield* wait(0.4);
    }
    *nibble(t) {
      let e = 0, nxt = 0;
      this.heldSeed = true;
      while (e < t) {
        const dt = yield; e += dt; nxt -= dt;
        this.set({ headRot: 0.05 + Math.sin(e * 22) * 0.03 });
        if (nxt < 0) {
          SFX.munch(this.x); nxt = 0.6;
          const m = this.mouthWorld();
          for (let i = 0; i < 2; i++) world.parts.push({ type: 'shell', x: m.x, y: m.y + 8, vx: rand(-40, 40), vy: rand(-80, -20), floor: this.y + rand(-2, 6), t: 0, life: 2.5, c: pick(['#3a3330', '#e9e6df']) });
        }
      }
      this.heldSeed = false;
      this.set({ headRot: 0 });
    }
    *collectSeed(s) {
      s.reserved = true;
      const fromLeft = this.x < s.x;
      const k = this.k;
      yield* this.walkTo(s.x - (fromLeft ? 1 : -1) * 160 * k, s.floor, 160, { check: () => world.seeds.includes(s) });
      if (!world.seeds.includes(s)) return;
      yield* this.turnTo(fromLeft ? 1 : -1);
      this.set({ headRot: 0.32, lean: -6 });
      yield* wait(0.4);
      world.seeds.splice(world.seeds.indexOf(s), 1);
      SFX.stuff(this.x);
      this.set({ headRot: 0, lean: 0, lift: 0.35, pawUp: 1 });
      this.paw = 'stuff';
      this.pawPh = 0;
      this.pouch = Math.min(1.0, this.pouch + 0.12);
      this.cargo.push('seed');
      yield* wait(0.6);
      this.paw = 'walk';
      this.set({ lift: 0, pawUp: 0 });
      yield* wait(0.2);
    }
    *gather(t) {
      t.reserved = true;
      const alive = () => world.tissues.includes(t) && t.state === 'floor' && t.amount > 0.05;
      const tk = depthK(t.y);
      const approachX = () => {
        const fromLeft = this.x < t.x;
        return t.x - (fromLeft ? 1 : -1) * (55 * tk + 168 * depthK(t.y) * HAM_SCALE);
      };
      yield* this.walkTo(approachX(), t.y + 3, 165, { check: alive, slowEnd: true });
      if (!alive()) return;
      const dir = this.x < t.x ? 1 : -1;
      yield* this.turnTo(dir);
      yield* this.sniffAround(0.6);
      const cap = world.gimmick ? 1.0 : 1.62;
      let step = world.gimmick ? 0.34 : 0.41;
      if (!world.gimmick && world.t > 44) step = 0.55;
      while (alive() && this.pouch < cap - 0.02) {
        if (Math.abs(this.x - approachX()) > 30) { yield* this.walkTo(approachX(), t.y + 3, 120, { check: alive }); yield* this.turnTo(this.x < t.x ? 1 : -1); }
        // bite + tug
        this.set({ headRot: 0.38, lean: -10, headY: 4, sniff: 1 });
        yield* wait(0.3);
        SFX.tear(this.x);
        t.tug = 1; t.tugDir = -this.dir;
        this.set({ headRot: -0.05, lean: 8, headY: -2 });
        yield* wait(0.18);
        this.set({ headRot: 0.3, lean: -8 });
        yield* wait(0.18);
        t.tug = 1;
        SFX.tear(this.x);
        this.set({ headRot: -0.08, lean: 10 });
        const m = this.mouthWorld();
        for (let i = 0; i < 4; i++) flyShred(t.x + rand(-30, 30) * tk, t.y - 12 * tk, m.x, m.y, rand(0.25, 0.4), { arc: rand(10, 40), s: rand(0.45, 0.6) });
        t.amount = Math.max(0, t.amount - step / (world.gimmick ? 1.25 : 2.0));
        yield* wait(0.3);
        // stuff into cheeks: the paws push the tissue in, the fur round the mouth is dragged along
        this.set({ lift: 0.42, pawUp: 1, headRot: 0.05, lean: 0, headY: 0 });
        this.paw = 'stuff'; this.pawPh = 0;
        this.pull = 1;
        this.stuffBit = { t: 0, sp: (Math.random() * 8) | 0, r: rand(-30, 30) };
        yield* wait(0.25);
        SFX.stuff(this.x);
        if (this.pouch < 0.05) { this.asym = rand(0.55, 1) * (Math.random() < 0.65 ? 1 : -1); this.lumps = []; }
        this.pouch = Math.min(cap, this.pouch + step);
        this.addLump();
        if (this.pouch > 0.9) this.addLump();
        this.ruffle('h', 0.08);
        if (Math.random() < 0.45) this.addLint('head');
        this.cargo.push('tissue');
        yield* wait(0.45);
        this.pull = this.pouch > 0.9 ? 0.45 : 0.2;
        this.paw = 'walk';
        this.set({ lift: 0, pawUp: 0 });
        yield* wait(0.25);
      }
      if (alive() && this.pouch >= cap - 0.05 && !this.wad) {
        // cheeks are full: one more big bunch goes crosswise in the mouth
        this.set({ headRot: 0.42, lean: -12, headY: 6, sniff: 1 });
        yield* wait(0.3);
        SFX.tear(this.x); t.tug = 1; t.tugDir = -this.dir;
        this.set({ headRot: -0.1, lean: 10, headY: -3 });
        yield* wait(0.22);
        SFX.tear(this.x); t.tug = 1;
        this.set({ headRot: 0.3, lean: -8 });
        yield* wait(0.2);
        this.set({ headRot: -0.12, lean: 6, headY: -2 });
        this.wad = 1; this.pull = 0.8; t.amount = 0; this.flapV = 4; this.blindT = rand(0.8, 1.2);
        SFX.rustle(this.x, 0.5);
        yield* wait(0.35);
        this.set({ headRot: 0, lean: 0, headY: 0 });
      }
      if (world.tissues.includes(t) && t.amount <= 0.05) {
        world.tissues.splice(world.tissues.indexOf(t), 1);
        kickBits(t.x, t.y, 5);
      }
      if (t) t.reserved = false;
      if (this.pouch > 1.2) {
        // proud look with huge cheeks
        yield* this.lookAtViewer(1.2);
      }
    }
    *deliver() {
      const k = depthK(NEST.y + 14) * HAM_SCALE;
      const fx = NEST.x + (nest.stage === 'dome' ? 205 : 150) * depthK(NEST.y) + 150 * k;
      yield* this.walkTo(fx, NEST.y + 14, 150);
      yield* this.turnTo(-1);
      const first = !world.gimmick;
      if (this.wad) yield* this.dropWad();
      this.set({ lift: 0.62, headRot: -0.05, pawUp: 1, sniff: 0.4 });
      this.paw = 'push'; this.pawPh = 0;
      this.pull = 0.6;
      this.ruffle('h', 0.1);
      yield* wait(0.35);
      const total = this.pouch;
      const pushes = first ? 4 : 3;
      for (let i = 0; i < pushes; i++) {
        this.pawPh = 0;
        let e = 0, emit = 0;
        SFX.stuff(this.x);
        while (e < 0.72) {
          const dt = yield; e += dt; emit -= dt;
          this.pouch = Math.max(0, this.pouch - (total / pushes) * dt / 0.72);
          if (emit < 0) {
            emit = first ? 0.03 : 0.05;
            const m = this.mouthWorld();
            const sp = nest.surfacePoint();
            const seedy = this.cargo.includes('seed') && Math.random() < 0.3;
            flyShred(m.x, m.y, sp.x, sp.y, rand(0.35, 0.6), {
              arc: rand(30, 90), s: rand(0.6, 0.95), seed: seedy,
              onLand: (p) => { nest.receive(1); if (nest.stage === 'dome' && Math.random() < 0.35) nest.addLoose(sp.lx, sp.ly); },
            });
          }
        }
        if (i % 2 === 0) SFX.rustle(nest.x, 0.6);
        yield* wait(0.12);
      }
      this.pouch = 0; this.cargo = []; this.pull = 0;
      this.paw = 'walk';
      this.set({ lift: 0, pawUp: 0, headRot: 0 });
      if (first) {
        yield* wait(0.25);
        nest.pouf();
        world.gimmick = true;
        world.gimmickT = world.t;
        // startled hop back, wide eyes
        this.set({ wide: 1, earFold: -0.15 });
        this.hop(560);
        const start = this.x;
        yield* during(0.35, (u) => { this.x = start + 60 * ease(u); });
        yield* wait(0.5);
        yield* this.lookAtViewer(1.6);
        this.set({ wide: 0, earFold: 0 });
        yield* this.sniffAround(0.8);
        yield* this.enterNest(3.2, true);
      } else {
        nest.grow();
        this.deliveries++;
        yield* this.arrange(true);
      }
    }
    *dropWad() {
      // put the bunch down on the nest and nose it into place
      this.set({ headRot: 0.4, lean: -14, headY: 8, sniff: 1 });
      yield* wait(0.35);
      const m = this.mouthWorld();
      const sp = nest.surfacePoint();
      const k = this.k;
      this.wad = 0; this.wadVis = 0; this.pull = 0.2;
      flyShred(m.x, m.y, sp.x, sp.y, 0.45, {
        wad: true, arc: 50, s: 0.8 * k,
        onLand: () => {
          nest.receive(6); nest.wob = 1; SFX.rustle(nest.x, 0.8);
          for (let i = 0; i < 3; i++) spawnFluff(sp.x + rand(-20, 20), sp.y - 10, NEST.y + rand(0, 14));
        },
      });
      for (let i = 0; i < 2; i++) {
        this.set({ headRot: 0.32, lean: -10, headY: 6 }); yield* wait(0.22);
        this.set({ headRot: 0.05, lean: -2, headY: 0 }); yield* wait(0.22);
        this.ruffle('h', 0.06);
        if (Math.random() < 0.6) this.addLint('head');
      }
      this.set({ headRot: 0, lean: 0, headY: 0 });
      yield* wait(0.15);
    }
    *arrange(short) {
      if (nest.stage !== 'dome') { yield* this.sniffAround(1); return; }
      const fx = NEST.x + 205 * depthK(NEST.y) + 140 * this.k;
      if (!short) yield* this.walkTo(fx, NEST.y + 14, 140);
      yield* this.turnTo(-1);
      for (let i = 0; i < 3; i++) {
        this.set({ headRot: 0.35, lean: -14, headY: 6 });
        yield* wait(0.28);
        nest.wob = Math.min(1, nest.wob + 0.5);
        SFX.rustle(nest.x, 0.5);
        this.set({ headRot: -0.1, lean: 4, headY: -2 });
        yield* wait(0.32);
      }
      this.set({ headRot: 0, lean: 0, headY: 0 });
      yield* wait(0.3);
    }
    *enterNest(stay = 3, peekAtViewer = true) {
      if (nest.stage !== 'dome') return;
      const hw = nest.holeWorld();
      yield* this.walkTo(hw.x + 150 * this.k, NEST.y + 14, 130);
      yield* this.turnTo(-1);
      // squeeze into the hole
      this.inNest = true;
      const sx = this.x, sy = this.y;
      yield* during(0.7, (u) => { this.x = lerp(sx, hw.x + 10, ease(u)); this.y = lerp(sy, NEST.y + 2, ease(u)); this.moving = true; });
      this.moving = false;
      yield* wait(0.5);
      // turn round & peek out
      yield* this.turnTo(1);
      this.x = hw.x - 104 * this.k;
      if (peekAtViewer) this.wantFront = true;
      this.set({ sniff: 0.8 });
      yield* wait(stay);
      this.wantFront = false;
      yield* this.exitNest();
    }
    *exitNest() {
      const hw = nest.holeWorld();
      yield* this.turnTo(1);
      const sx = this.x;
      yield* during(0.6, (u) => { this.x = lerp(sx, hw.x + 120 * this.k, ease(u)); this.y = lerp(NEST.y + 2, NEST.y + 16, ease(u)); this.moving = true; });
      this.moving = false;
      this.inNest = false;
      kickBits(this.x, this.y, 4);
    }
    *restInNest() {
      yield* this.enterNest(rand(2.5, 4), Math.random() < 0.7);
    }
    *goSleep() {
      if (nest.stage === 'dome') {
        const hw = nest.holeWorld();
        yield* this.walkTo(hw.x + 150 * this.k, NEST.y + 14, 120);
        yield* this.turnTo(-1);
        this.inNest = true;
        const sx = this.x;
        yield* during(0.7, (u) => { this.x = lerp(sx, hw.x + 10, ease(u)); this.y = lerp(NEST.y + 14, NEST.y + 2, ease(u)); this.moving = true; });
        this.moving = false;
        yield* this.turnTo(1);
        this.x = hw.x - 96 * this.k;
      } else {
        yield* this.walkTo(NEST.x + 18, NEST.y + 12, 120);
        yield* this.turnTo(1);
      }
      yield* this.groom();
      this.set({ sleep: 1, eyeLid: 1, earFold: 1, sniff: 0, lift: 0, headRot: 0 });
      this.sinkT = 1;
      this.wakeTaps = 0;
      while (world.sleepy && !this.woken) yield;
      this.woken = false;
      yield* this.wakeUp();
      if (this.inNest) yield* this.exitNest();
    }
    *toGlass(gx) {
      yield* this.walkTo(gx, GROUND.y1, 160);
      this.set({ lift: 0.92, pawUp: 1, headRot: -0.15, sniff: 1 });
      this.paw = 'glass';
      yield* wait(0.5);
      this.wantFront = true;
      yield* wait(rand(1.8, 2.8));
      this.wantFront = false;
      this.paw = 'walk';
      this.set({ lift: 0, pawUp: 0, headRot: 0 });
      yield* wait(0.4);
    }
    // --------------------------------------------- reactions to the child
    tapped() {
      if (this.p.sleep > 0.5) {
        this.woken = true;
        if (!world.sleepy || this.inNest) { /* handled by sleeping loop */ }
        return;
      }
      const busy = !world.gimmick && (world.t > 20 || this.task === 'deliver' || this.task === 'gather');
      if (this.reactCool > 0 || busy) {
        this.earTw = rand(-1.5, 1.5);
        if (busy && this.reactCool <= 0) { SFX.squeak(this.x); this.reactCool = 0.9; this.glanceT = 0.7; }
        return;
      }
      this.reactCool = 1.2;
      SFX.squeak(this.x);
      this.interrupt(this.reactTap());
    }
    *reactTap() {
      const was = { moving: this.moving };
      this.moving = false;
      this.set({ wide: 1, earFold: -0.2, sniff: 1 });
      this.earTw = 1.5;
      if (Math.random() < 0.5 && this.p.pawUp < 0.5) this.hop(300);
      this.wantFront = true;
      yield* wait(1.3);
      this.wantFront = false;
      this.set({ wide: 0, earFold: 0 });
      yield* wait(0.15);
    }
    *petted() {
      this.moving = false;
      this.set({ eyeLid: 0.6, squash: 0.05, earFold: 0.35, sniff: 0.2 });
      while (this.pet > 0) {
        const dt = yield;
        this.pet -= dt;
        // stroking along the coat smooths it a little
        for (const k of ['b0', 'b1', 'b2']) this.mess[k] = Math.max(0, this.mess[k] - dt * 0.12);
        if (Math.random() < dt * 0.8) this.removeLint('body');
      }
      this.set({ eyeLid: 0, squash: 0, earFold: 0 });
      yield* wait(0.3);
    }
    attention(x, y) {
      // look towards a tap point
      if (this.p.sleep > 0.5 || this.reactCool > 0) return;
      const dx = x - this.x;
      this.earTw = Math.sign(dx) * 1.2;
      if (this.stack.length === 1 && this.task === 'idle' && !this.inNest && this.p.pawUp < 0.5 && Math.random() < 0.55) {
        this.reactCool = 0.8;
        if (y > 560 && Math.abs(dx) < 700) this.run(this.toGlass(clamp(x, GROUND.x0 + 60, GROUND.x1 - 60)));
        else this.interrupt(this.glance(Math.sign(dx)));
      }
    }
    *glance(dir) {
      this.set({ headRot: -0.15 });
      if (dir !== this.dir && Math.random() < 0.6) yield* this.turnTo(dir);
      yield* wait(0.6);
      this.set({ headRot: 0 });
    }
  }

  // ------------------------------------------------------------ scene drawing
  function drawRoom(g) {
    // cover the whole visible area with the (blurred) room
    const sx = Math.max(view.bvw / W, view.bvh / H, 1);
    const rw = W * sx, rh = H * sx;
    const rx = 800 - rw / 2 + (view.vw > W ? 0 : 0), ry = Math.min(0, 450 - rh / 2);
    setT(g, new DOMMatrix());
    g.globalAlpha = 1;
    g.drawImage(IMG.room_day, rx, ry, rw, rh);
    if (world.night > 0.01) {
      g.globalAlpha = world.night;
      g.drawImage(IMG.room_night, rx, ry, rw, rh);
      g.globalAlpha = 1;
    }
  }
  function drawTable(g) {
    setT(g, new DOMMatrix());
    const x0 = Math.min(0, view.vx0), x1 = Math.max(W, view.vx0 + view.vw);
    g.drawImage(IMG.table, x0, 570, x1 - x0, 330);
    const yb = Math.max(H, view.vy0 + view.vh);
    if (yb > 900) {
      const gr = g.createLinearGradient(0, 900, 0, yb);
      gr.addColorStop(0, '#9c744c'); gr.addColorStop(1, '#6e5038');
      g.fillStyle = gr; g.fillRect(x0, 899, x1 - x0, yb - 899);
    }
    // tank shadow on table, right side
    const gr = g.createLinearGradient(1342, 0, 1420, 0);
    gr.addColorStop(0, 'rgba(70,45,25,0.28)'); gr.addColorStop(1, 'rgba(70,45,25,0)');
    g.fillStyle = gr; g.fillRect(1342, 610, 80, 252);
  }
  function drawBackGlass(g) {
    setT(g, new DOMMatrix());
    const gr = g.createLinearGradient(0, TANK.top, 0, 600);
    gr.addColorStop(0, 'rgba(225,245,240,0.10)');
    gr.addColorStop(1, 'rgba(225,245,240,0.16)');
    g.fillStyle = gr;
    g.fillRect(TANK.x0, TANK.top - 14, TANK.x1 - TANK.x0, 600 - TANK.top + 14);
    // back top rim
    g.fillStyle = 'rgba(190,225,215,0.55)';
    g.fillRect(TANK.x0 + 8, TANK.top - 16, TANK.x1 - TANK.x0 - 16, 3);
  }
  function drawBottle(g) {
    const m = MS.bottle, k = 0.92;
    setT(g, new DOMMatrix().translate(BOTTLE.x, BOTTLE.y).scale(k));
    // water slosh line + bubbles inside
    g.drawImage(IMG.bottle, m.x, m.y, m.w, m.h);
    for (const p of world.parts) {
      if (p.type !== 'bubble') continue;
      const lx = (p.x - BOTTLE.x) / k, ly = (p.y - BOTTLE.y) / k;
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.beginPath(); g.arc(lx, ly, p.r, 0, TAU); g.fill();
    }
  }
  function drawBedding(g) {
    setT(g, new DOMMatrix());
    const m = MS.bedding;
    g.drawImage(IMG.bedding, m.x, m.y, m.w, m.h);
  }
  function drawBowl(g) {
    const m = MS.bowl, k = depthK(BOWL.y) * 1.12;
    setT(g, new DOMMatrix().translate(BOWL.x, BOWL.y + 3).scale(k * 1.6, k * 0.9));
    g.globalAlpha = 0.6; g.drawImage(SHADOW, -64, -20); g.globalAlpha = 1;
    setT(g, new DOMMatrix().translate(BOWL.x, BOWL.y).scale(k * (1 + bowlWob * 0.05 * Math.sin(world.t * 30)), k));
    g.drawImage(IMG.bowl, m.x, m.y, m.w, m.h);
  }
  let bowlWob = 0;
  function drawFrontGlass(g) {
    setT(g, new DOMMatrix());
    // soft reflections
    g.save();
    g.beginPath(); g.rect(TANK.x0, TANK.top, TANK.x1 - TANK.x0, 862 - TANK.top); g.clip();
    const refl = [[180, 140, 0.07], [520, 60, 0.05], [1040, 210, 0.06]];
    for (const [x, w, a] of refl) {
      const gr = g.createLinearGradient(x, 0, x + w, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.5, `rgba(255,255,255,${a * (1 - world.night * 0.6)})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(x + 160, TANK.top); g.lineTo(x + 160 + w, TANK.top); g.lineTo(x + w - 120, 862); g.lineTo(x - 120, 862); g.closePath(); g.fill();
    }
    g.restore();
    // glass edges
    const edge = (x) => {
      const gr = g.createLinearGradient(x - 7, 0, x + 7, 0);
      gr.addColorStop(0, 'rgba(150,200,185,0.15)'); gr.addColorStop(0.45, 'rgba(200,240,228,0.75)');
      gr.addColorStop(0.6, 'rgba(120,175,160,0.55)'); gr.addColorStop(1, 'rgba(150,200,185,0.1)');
      g.fillStyle = gr; g.fillRect(x - 7, TANK.top - 2, 14, 862 - TANK.top + 2);
    };
    edge(TANK.x0); edge(TANK.x1);
    g.fillStyle = 'rgba(205,240,230,0.75)';
    g.fillRect(TANK.x0 - 6, TANK.top - 3, TANK.x1 - TANK.x0 + 12, 4);
    g.fillStyle = 'rgba(120,170,155,0.45)';
    g.fillRect(TANK.x0 - 6, TANK.top + 1, TANK.x1 - TANK.x0 + 12, 2);
  }
  // tissue box
  const box = { pop: 1, popV: 0, wig: 0, t: 0 };
  function boxSlot() { const m = MS.tissue_box; return { x: BOX.x + m.slot[0], y: BOX.y + m.slot[1] }; }
  function drawBox(g) {
    const m = MS.tissue_box;
    const w = box.wig * Math.sin(world.t * 40) * 0.03;
    setT(g, new DOMMatrix().translate(BOX.x + 120, BOX.y + 4).scale(2.2, 1));
    g.globalAlpha = 0.5; g.drawImage(SHADOW, -64, -20); g.globalAlpha = 1;
    setT(g, new DOMMatrix().translate(BOX.x + 105, BOX.y).rotate(w * DEG).scale(1 + w, 1 - w).translate(-105, 0));
    g.drawImage(IMG.tissue_box, m.x, m.y, m.w, m.h);
    const s = boxSlot();
    const pm = MS.tissue_pop;
    const sway = Math.sin(world.t * 1.7) * 0.06 + Math.sin(world.t * 4.3) * 0.02;
    setT(g, new DOMMatrix().translate(s.x, s.y + 2).rotate(sway * DEG * 0.6 * DEG / DEG).skewX(sway * 20).scale(1, Math.max(0.01, box.pop)));
    g.drawImage(IMG.tissue_pop, pm.x, pm.y, pm.w, pm.h);
  }
  function hitBox(x, y) { return x > BOX.x - 20 && x < BOX.x + 270 && y > BOX.y - 260 && y < BOX.y + 20; }

  // ------------------------------------------------------------ hint hand (no text: a picture)
  const hint = { t: -1, target: null, kind: 'tap' };
  function drawHand(g, x, y, press, alpha) {
    setT(g, new DOMMatrix().translate(x, y).rotate(-18).scale(1 - press * 0.1));
    g.globalAlpha = alpha;
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.beginPath(); g.ellipse(8, 70, 34, 12, 0, 0, TAU); g.fill();
    g.fillStyle = '#fff6ee';
    g.strokeStyle = 'rgba(120,90,80,0.8)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-6, 0);
    g.arc(0, 0, 9, Math.PI, 0);
    g.lineTo(9, 34);
    g.arcTo(36, 30, 40, 60, 12);
    g.lineTo(38, 76);
    g.quadraticCurveTo(30, 104, 2, 104);
    g.quadraticCurveTo(-26, 104, -30, 80);
    g.lineTo(-34, 52);
    g.quadraticCurveTo(-36, 40, -26, 42);
    g.lineTo(-9, 56);
    g.lineTo(-9, 0);
    g.closePath();
    g.fill(); g.stroke();
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------ main objects
  let ham = null;
  function initWorld() {
    // place the bottle so that the spout meets the nose of a hamster standing up to drink
    const d = new Hamster();
    d.x = 0; d.y = GROUND.y0; d.dir = -1; d.fx = 1; d.moving = false; d.micro = { lean: 0, head: 0 };
    Object.assign(d.p, POSE0, { lift: 0.95, headRot: -0.35, headY: -6 });
    d.breathPh = 0; d.computeMatrices();
    const n = d.noseWorld();
    BOTTLE.y = n.y - 6; BOTTLE.drinkX = BOTTLE.x - n.x + 4;
    ham = new Hamster();
    const t = new Tissue(930, 730);
    t.var = 0; t.rot = -0.06;
    world.tissues.push(t);
    for (let i = 0; i < 26; i++) world.motes.push({ x: rand(700, 1350), y: rand(80, 620), vx: rand(-4, 4), vy: rand(-3, 3), ph: rand(0, TAU), r: rand(1.2, 2.6) });
  }

  // ------------------------------------------------------------ input
  function toScene(e) {
    const r = cv.getBoundingClientRect();
    const px = (e.clientX - r.left) * dpr, py = (e.clientY - r.top) * dpr;
    return { x: (px - view.ox) / view.s, y: (py - view.oy) / view.s };
  }
  function popTissue(heldAt) {
    const floorCount = world.tissues.length;
    if (floorCount >= 6) { box.wig = 1; SFX.wiggle(); return null; }
    const s = boxSlot();
    const t = new Tissue(s.x, s.y);
    box.pop = 0.05; box.popV = 0;
    SFX.pop(s.x);
    world.tissues.push(t);
    if (heldAt) { t.state = 'held'; t.x = heldAt.x; t.y = heldAt.y; t.z = 0; }
    else {
      // land somewhere in the middle of the cage, away from the nest
      const tx = rand(560, 1010), ty = rand(708, 742);
      t.launch(s.x, s.y - 40, tx, ty);
    }
    return t;
  }
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audioInit();
    world.lastInput = world.t;
    hint.t = -1;
    const p = toScene(e);
    const ptr = { id: e.pointerId, x0: p.x, y0: p.y, x: p.x, y: p.y, t0: world.t, kind: null, obj: null, moved: 0 };
    // hit tests (topmost first)
    const air = world.tissues.find((t) => (t.state === 'air' || t.state === 'fall') && t.hit(p.x, p.y));
    if (air) { ptr.kind = 'tissue'; ptr.obj = air; air.state = 'held'; air.x = p.x; air.y = p.y; air.z = 0; SFX.rustle(p.x, 0.6); }
    else if (hitBox(p.x, p.y)) { ptr.kind = 'box'; box.wig = 0.4; world.boxTapped = true; }
    else if (ham.hit(p.x, p.y)) { ptr.kind = 'ham'; }
    else {
      const ft = world.tissues.filter((t) => t.state === 'floor' && t.hit(p.x, p.y)).sort((a, b) => b.y - a.y)[0];
      if (ft) { ptr.kind = 'ftissue'; ptr.obj = ft; ft.tug = 1; SFX.rustle(p.x, 0.5); }
      else if (Math.abs(p.x - BOWL.x) < 90 && Math.abs(p.y - (BOWL.y - 25)) < 55) ptr.kind = 'bowl';
      else if (nest.hit(p.x, p.y)) ptr.kind = 'nest';
      else if (Math.abs(p.x - BOTTLE.x) < 50 && p.y > BOTTLE.y - 290 && p.y < BOTTLE.y + 14) ptr.kind = 'bottle';
      else ptr.kind = 'bg';
    }
    pointers.set(e.pointerId, ptr);
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  });
  cv.addEventListener('pointermove', (e) => {
    const ptr = pointers.get(e.pointerId);
    if (!ptr) return;
    e.preventDefault();
    const p = toScene(e);
    const dx = p.x - ptr.x, dy = p.y - ptr.y;
    ptr.moved += Math.hypot(dx, dy);
    ptr.x = p.x; ptr.y = p.y;
    world.lastInput = world.t;
    if (ptr.kind === 'box' && ptr.moved > 18) {
      const t = popTissue(p);
      if (t) { ptr.kind = 'tissue'; ptr.obj = t; } else ptr.kind = 'none';
    } else if (ptr.kind === 'tissue') {
      ptr.obj.x = p.x; ptr.obj.y = p.y;
      if (Math.random() < 0.05) SFX.rustle(p.x, 0.3);
    } else if (ptr.kind === 'ftissue' && ptr.moved > 14) {
      const t = ptr.obj;
      if (world.tissues.includes(t)) { t.state = 'held'; t.x = p.x; t.y = p.y; t.z = 0; ptr.kind = 'tissue'; }
    } else if (ptr.kind === 'ham' && ptr.moved > 16) {
      // stroking the hamster
      if (ham.hit(p.x, p.y)) {
        const wasPet = ham.pet > 0;
        ham.pet = 0.6;
        const busy = !world.gimmick || ham.task !== 'idle';
        ham.petGlow = 1;
        if (!wasPet && ham.p.sleep < 0.5 && !busy) ham.interrupt(ham.petted());
        if (Math.random() < 0.08) nz({ dur: 0.12, f: 2500, q: 0.6, g: 0.03 });
      }
    }
  });
  function endPointer(e) {
    const ptr = pointers.get(e.pointerId);
    if (!ptr) return;
    pointers.delete(e.pointerId);
    const tap = ptr.moved < 18 && world.t - ptr.t0 < 0.8;
    const p = { x: ptr.x, y: ptr.y };
    switch (ptr.kind) {
      case 'box': if (tap) { popTissue(null); } break;
      case 'tissue': if (ptr.obj && world.tissues.includes(ptr.obj)) { ptr.obj.drop(p.x, p.y); SFX.rustle(p.x, 0.5); } break;
      case 'ham': if (tap) ham.tapped(); break;
      case 'ftissue': if (tap) { ptr.obj.tug = 1; ptr.obj.tugDir = Math.random() < 0.5 ? 1 : -1; } break;
      case 'bowl':
        if (tap) {
          bowlWob = 1;
          SFX.seed(BOWL.x);
          if (world.seeds.length < 9) {
            for (let i = 0; i < 3; i++) {
              const sd = new Seed(BOWL.x + rand(-30, 30), BOWL.y - 50, rand(-260, 260), rand(-420, -260), rand(712, 742));
              world.seeds.push(sd);
            }
          }
        }
        break;
      case 'nest':
        if (tap) {
          nest.wob = 1; SFX.rustle(nest.x, 0.8);
          if (ham.inNest || ham.p.sleep > 0.5) { ham.woken = ham.p.sleep > 0.5 ? (ham.wakeTaps = (ham.wakeTaps || 0) + 1) >= 2 : false; }
          for (let i = 0; i < 4; i++) spawnShred(p.x + rand(-20, 20), p.y, rand(-120, 120), rand(-260, -120), { life: 1.0, grav: 500, floor: nest.y + rand(0, 16) });
        }
        break;
      case 'bottle':
        if (tap) { for (let i = 0; i < 5; i++) world.parts.push({ type: 'bubble', x: BOTTLE.x + rand(-12, 12), y: BOTTLE.y - 105 - i * 6, top: BOTTLE.y - 208, t: 0, ph: rand(0, 6), r: rand(2, 4.5) }); SFX.drink(BOTTLE.x); if (ham.stack.length === 1 && ham.task === 'idle' && ham.pouch < 0.1 && ham.p.sleep < 0.5 && !ham.inNest) ham.run(ham.drink()); }
        break;
      case 'bg':
        if (tap) {
          world.ripples.push({ x: p.x, y: p.y, t: 0 });
          if (p.x > TANK.x0 && p.x < TANK.x1 && p.y > TANK.top) SFX.glass(p.x);
          ham.attention(p.x, p.y);
        }
        break;
      default: break;
    }
    if (ptr.kind === 'ham' && !tap) ham.pet = Math.min(ham.pet, 0.3);
  }
  cv.addEventListener('pointerup', endPointer);
  cv.addEventListener('pointercancel', endPointer);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  // ------------------------------------------------------------ day / night
  const DAY = [ // [t, night, warm]
    [0, 0, 0.55], [65, 0, 0.62], [100, 1, 0.12], [185, 1, 0.1], [212, 0, 0.0], [255, 0, 0.12], [290, 0, 0.55],
  ];
  const CYCLE = 290;
  function dayState(t) {
    const c = t % CYCLE;
    for (let i = 0; i < DAY.length - 1; i++) {
      const a = DAY[i], b = DAY[i + 1];
      if (c >= a[0] && c <= b[0]) {
        const u = ease((c - a[0]) / (b[0] - a[0]));
        return { night: lerp(a[1], b[1], u), warm: lerp(a[2], b[2], u), c };
      }
    }
    return { night: 0, warm: 0.55, c };
  }

  // ------------------------------------------------------------ update
  let ambT = 4;
  function update(dt) {
    world.t += dt;
    const ds = dayState(world.t);
    world.night = ds.night; world.warm = ds.warm;
    // daytime nap (after the first big change has happened)
    world.sleepy = world.gimmick && world.t > 120 && ds.c > 214 && ds.c < 252;
    if (!world.gimmick && world.t > 46 && ham.pouch < 0.2 && !world.tissues.some((t) => t.state !== 'held') && !world.autoPopT) {
      world.autoPopT = world.t; box.wig = 1; popTissue(null);
    }
    ham.update(dt);
    nest.update(dt);
    if (!pointers.size) {
      if (view.portrait) {
        // follow the hamster (or the hint) while no finger is on the screen
        let fx = hint.t >= 0 && hint.target ? hint.target.x : ham.x;
        // keep the nest in view around the big moment
        if (world.gimmick && world.t - world.gimmickT < 10) fx = Math.min(fx, NEST.x + 260);
        view.camX += (fx - view.camX) * Math.min(1, dt * 1.4);
      }
      // a gentle close-up while the hamster does something small (stuffing, carrying, grooming,
      // waking in the bedding) and nobody is touching; pulls back for the big change and for the hand hint
      const near = ham.closeupWant() && world.t - world.lastInput > 2.5 && hint.t < 0 &&
        !(world.gimmick && world.t - world.gimmickT < 7) && !(ham.task === 'deliver' && !world.gimmick && ham.wadVis < 0.5);
      const zt = near ? (view.portrait ? 1.2 : 1.3) : 1;
      view.zoom += (zt - view.zoom) * Math.min(1, dt * (zt > view.zoom ? 0.6 : 1.4));
      const k = ham.k;
      const fx = ham.x + ham.dir * 50 * k, fy = ham.y - 95 * k;
      view.zx += (fx - view.zx) * Math.min(1, dt * 1.6);
      view.zy += (fy - view.zy) * Math.min(1, dt * 1.6);
    }
    applyCam();
    for (const t of world.tissues) t.update(dt);
    for (const s of world.seeds) s.update(dt);
    updateParts(dt);
    for (let i = world.ripples.length - 1; i >= 0; i--) { world.ripples[i].t += dt; if (world.ripples[i].t > 0.8) world.ripples.splice(i, 1); }
    // box tissue re-appears
    box.popV += ((1 - box.pop) * 160 - box.popV * 12) * dt; box.pop += box.popV * dt;
    box.wig = Math.max(0, box.wig - dt * 2.5);
    bowlWob = Math.max(0, bowlWob - dt * 3);
    world.bump = Math.max(0, world.bump - dt * 1.6);
    for (const m of world.motes) {
      m.ph += dt; m.x += (m.vx + Math.sin(m.ph * 0.7) * 5) * dt; m.y += (m.vy + Math.cos(m.ph * 0.5) * 4) * dt;
      if (m.x < 650) m.x = 1350; if (m.x > 1360) m.x = 660; if (m.y < 60) m.y = 620; if (m.y > 630) m.y = 70;
    }
    // ambient sounds
    ambT -= dt;
    if (ambT < 0) {
      ambT = rand(5, 11);
      if (world.night > 0.6) { for (let i = 0; i < 3; i++) setTimeout(SFX.cricket, i * 420); } else if (world.night < 0.3) SFX.bird();
    }
    // hint: a hand that taps the tissue box when the child has not touched for a while
    const idle = world.t - world.lastInput;
    const quiet = !world.gimmick ? world.t > 14 : (world.t - (world.gimmickT || 0)) < 8;
    if (hint.t < 0 && idle > 9 && world.t > 6 && !quiet) {
      hint.t = 0;
      if (!world.boxTapped || Math.random() < 0.5) { const s = boxSlot(); hint.target = { x: s.x + 10, y: s.y + 20 }; hint.kind = 'tap'; }
      else { hint.target = { x: ham.x, y: ham.y - 90 * ham.k }; hint.kind = 'stroke'; }
    }
    if (hint.t >= 0) {
      hint.t += dt;
      if (hint.t > 3.6) { hint.t = -1; world.lastInput = world.t - 2; }
    }
  }

  // ------------------------------------------------------------ render
  function render() {
    // view matrix with a little "bump" zoom at the big moment
    const bz = 1 + Math.sin(world.bump * Math.PI) * 0.012 * (world.bump > 0 ? 1 : 0);
    VIEW = new DOMMatrix().translate(view.ox, view.oy).scale(view.s)
      .translate(nest.x, nest.y - 100).scale(bz).translate(-nest.x, -(nest.y - 100));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#e9d6c5';
    ctx.fillRect(0, 0, cv.width, cv.height);
    drawRoom(ctx);
    drawTable(ctx);
    drawBackGlass(ctx);
    drawBottle(ctx);
    drawBedding(ctx);
    // depth-sorted things on the floor
    const items = [];
    items.push({ y: nest.y - 0.5, d: (g) => { nest.drawBack(g); if (ham.inNest) drawHamInNest(g); nest.drawFront(g); } });
    items.push({ y: BOWL.y, d: drawBowl });
    for (const t of world.tissues) if (t.state === 'floor') items.push({ y: t.y, d: (g) => t.draw(g) });
    for (const s of world.seeds) items.push({ y: s.floor - 0.1, d: (g) => s.draw(g) });
    if (!ham.inNest) items.push({ y: ham.y + 0.2, d: (g) => ham.draw(g) });
    if (!ham.inNest && ham.sink > 0.02) items.push({ y: ham.y + 0.3, d: (g) => ham.drawCradle(g) });
    items.sort((a, b) => a.y - b.y);
    drawParts(ctx, false);
    for (const it of items) it.d(ctx);
    drawParts(ctx, true);
    drawFrontGlass(ctx);
    drawBox(ctx);
    for (const t of world.tissues) if (t.state !== 'floor') t.draw(ctx);
    // light: sunbeam / dusk / night
    drawLight(ctx);
    // ripples (finger feedback on the glass)
    setT(ctx, new DOMMatrix());
    for (const r of world.ripples) {
      const u = r.t / 0.8;
      ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - u)})`;
      ctx.lineWidth = 4 * (1 - u) + 1;
      ctx.beginPath(); ctx.arc(r.x, r.y, 12 + u * 60, 0, TAU); ctx.stroke();
    }
    if (hint.t >= 0 && hint.target) {
      const u = hint.t;
      const a = clamp(u * 3, 0, 1) * clamp((3.6 - u) * 3, 0, 1);
      let hx = hint.target.x, hy = hint.target.y;
      let press = 0;
      if (hint.kind === 'tap') { const c = (u * 1.6) % 1; press = c < 0.25 ? Math.sin(c / 0.25 * Math.PI) : 0; hy += 10 - press * 10; }
      else { hx += Math.sin(u * 3) * 60; press = 0.5; }
      drawHand(ctx, hx + 20, hy + 6, press, a * 0.92);
      if (hint.kind === 'tap' && press > 0.5) {
        setT(ctx, new DOMMatrix());
        ctx.strokeStyle = `rgba(255,255,255,${0.7 * a})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(hint.target.x + 6, hint.target.y - 10, 20 + press * 10, 0, TAU); ctx.stroke();
      }
    }
    if (view.portrait) drawRotateIcon(ctx);
  }
  function drawHamInNest(g) {
    const hw = nest.holeWorld();
    g.save();
    setT(g, new DOMMatrix());
    g.beginPath(); g.ellipse(hw.x, hw.y + 4, hw.rx * 1.02, hw.ry * 1.02, 0, 0, TAU); g.clip();
    ham.draw(g);
    if (ham.sink > 0.02) ham.drawCradle(g);
    g.restore();
  }
  function drawLight(g) {
    setT(g, new DOMMatrix());
    const x0 = view.vx0, y0 = view.vy0, w = view.vw, h = view.vh;
    const n = world.night, wm = world.warm;
    // multiply tint
    const r = lerp(1, 0.56, n) * lerp(1, 1.0, wm), gg = lerp(1, 0.58, n) * lerp(1, 0.88, wm), b = lerp(1, 0.80, n) * lerp(1, 0.76, wm);
    if (n > 0.01 || wm > 0.01) {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = `rgb(${(r * 255) | 0},${(gg * 255) | 0},${(b * 255) | 0})`;
      g.fillRect(x0, y0, w, h);
      g.globalCompositeOperation = 'source-over';
    }
    // night lamp warmth over the cage (so the hamster stays visible)
    if (n > 0.01) {
      g.globalCompositeOperation = 'screen';
      const gr = g.createRadialGradient(560, 380, 30, 560, 520, 900);
      gr.addColorStop(0, `rgba(255,175,100,${0.36 * n})`);
      gr.addColorStop(1, 'rgba(255,170,90,0)');
      g.fillStyle = gr; g.fillRect(x0, y0, w, h);
      g.globalCompositeOperation = 'source-over';
    }
    // window light & dust motes (day)
    const dayA = (1 - n);
    if (dayA > 0.02) {
      g.globalCompositeOperation = 'screen';
      const gr = g.createLinearGradient(1300, 0, 700, 900);
      gr.addColorStop(0, `rgba(255,236,200,${0.16 * dayA})`);
      gr.addColorStop(1, 'rgba(255,236,200,0)');
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(1000, 0); g.lineTo(1500, 0); g.lineTo(1150, 900); g.lineTo(520, 900); g.closePath(); g.fill();
      g.globalCompositeOperation = 'source-over';
    }
    for (const m of world.motes) {
      const a = (0.25 + 0.25 * Math.sin(m.ph * 2)) * (dayA * 0.9 + 0.15);
      g.globalAlpha = a;
      g.drawImage(SOFT, m.x - m.r * 2, m.y - m.r * 2, m.r * 4, m.r * 4);
    }
    g.globalAlpha = 1;
  }
  function drawRotateIcon(g) {
    setT(g, new DOMMatrix());
    const cx = view.portrait ? view.vx0 + view.vw / 2 : 800, cy = Math.max(120, view.vy0 + 120);
    const a = Math.sin(world.t * 2) * 0.6 - 0.6;
    g.save(); g.translate(cx, cy); g.rotate(a);
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.strokeStyle = 'rgba(110,90,80,0.8)'; g.lineWidth = 6;
    g.beginPath(); g.roundRect ? g.roundRect(-45, -75, 90, 150, 14) : g.rect(-45, -75, 90, 150); g.fill(); g.stroke();
    g.restore();
  }

  // ------------------------------------------------------------ loop
  let last = 0, running = false;
  function frame(ts) {
    const dt = Math.min(0.05, (ts - last) / 1000 || 0.016);
    last = ts;
    if (running) {
      if (!window.__h06.paused) update(dt);
      render();
    } else {
      drawLoading();
    }
    requestAnimationFrame(frame);
  }
  function drawLoading() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#f1e4d6'; ctx.fillRect(0, 0, cv.width, cv.height);
    const cx = cv.width / 2, cy = cv.height / 2, r = Math.min(cv.width, cv.height) * 0.06;
    const n = imgList.length, t = performance.now() / 1000;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = ['#e7a35a', '#f6efe4', '#c98544'][i];
      ctx.beginPath(); ctx.arc(cx + (i - 1) * r * 1.4, cy - Math.abs(Math.sin(t * 4 + i)) * r * 0.6, r * 0.45, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(201,133,68,0.5)';
    ctx.fillRect(cx - r * 2, cy + r * 1.2, r * 4 * (loaded / n), r * 0.18);
  }
  // debug hooks for automated screenshots (no visible effect)
  window.__h06 = {
    world, nest, view, get ham() { return ham; },
    skip(t) { const step = 1 / 60; for (let i = 0; i < t / step; i++) update(step); },
    tapBox() { popTissue(null); }, render,
  };
  loadAll.then(() => { initWorld(); running = true; });
  requestAnimationFrame(frame);
})();
