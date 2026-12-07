// ハムスターのおだんご (h05) — Djungarian hamsters gather and sleep in a pile.
// No text anywhere. Tap / drag only. No failure.
'use strict';
(function () {
  const DW = 1600, DH = 1000;
  const TK = { x0: 50, x1: 1550, top: 238, back: 600, front: 905, bot: 948 };
  const GL = { x0: 50, y0: 232, x1: 1550, y1: 948 };
  const WIN = { x0: 990, y0: 46, x1: 1430, y1: 452 };
  const GY0 = 622, GY1 = 890;
  const groundY = d => GY0 + (GY1 - GY0) * d;
  const dScale = d => 0.74 + 0.26 * d;
  const HB = 0.5;
  const DANGO = { x: 905, d: 0.6 };
  const HOUSE = { x: 170, y: 430, w: 300, h: 260, d: 0.2 };
  const BOTTLE = { x: 70, y: 200, w: 120, h: 430, spoutX: 130, spoutY: 625 };
  const DISH = { x: 330, y: 760, w: 220, h: 130, cx: 440, d: 0.9 };
  const WHEEL = { x: 1300, d: 0.1, R: 128 };
  WHEEL.gy = groundY(WHEEL.d); WHEEL.cy = WHEEL.gy - WHEEL.R - 26;

  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[(Math.random() * arr.length) | 0];
  const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

  // ---------------------------------------------------------------- canvas
  const cvs = document.getElementById('c');
  let ctx = cvs.getContext('2d');
  let VW = 0, VH = 0, DPR = 1, SC = 1, OX = 0, OY = 0, VX0 = 130, VX1 = 1470;
  function resize() {
    VW = window.innerWidth; VH = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    const maxPx = 2.6e6; if (VW * VH * DPR * DPR > maxPx) DPR = Math.sqrt(maxPx / (VW * VH));
    cvs.width = Math.round(VW * DPR); cvs.height = Math.round(VH * DPR);
    cvs.style.width = VW + 'px'; cvs.style.height = VH + 'px';
    // fit the whole tank; on narrow screens allow the sides to be cropped (focus on the dango)
    const sFull = Math.min(VW / DW, VH / DH);
    const sCrop = Math.min(VW / (VW < VH ? 900 : 1080), VH / DH);
    SC = Math.max(sFull, sCrop);
    const focusX = SC > sFull + 1e-6 ? 860 : DW / 2;
    OX = VW / 2 - focusX * SC; OY = (VH - DH * SC) / 2;
    OX = clamp(OX, VW - DW * SC, 0 > VW - DW * SC ? 0 : (VW - DW * SC) / 2);
    if (VW >= DW * SC) OX = (VW - DW * SC) / 2;
    VX0 = clamp(-OX / SC + 50, 130, 900); VX1 = clamp((VW - OX) / SC - 50, 910, 1470);
    setupFogCanvases();
    if (ready) buildCaches();
  }
  const toDesign = (cx, cy) => [(cx - OX) / SC, (cy - OY) / SC];

  // ---------------------------------------------------------------- assets
  const IMG = {}; let META = null;
  function loadImg(name, src) { return new Promise(res => { const im = new Image(); im.onload = () => { IMG[name] = im; res(); }; im.onerror = () => res(); im.src = src; }); }
  async function loadAll() {
    META = window.HAM_META || await (await fetch('assets/hamsters.json')).json();
    const jobs = [];
    for (const n of Object.keys(META.sprites)) jobs.push(loadImg(n, 'assets/' + n + '.webp'));
    for (const n of Object.keys(META.ears)) jobs.push(loadImg('ear_' + n, 'assets/ear_' + n + '.webp'));
    for (const n of ['paw_front', 'paw_hind', 'room', 'tank_back', 'tank_front', 'house', 'bottle', 'seed', 'dish', 'nest_back', 'nest_front']) jobs.push(loadImg(n, 'assets/' + n + '.webp'));
    let done = 0; jobs.forEach(j => j.then(() => { done++; loadProgress = done / jobs.length; }));
    await Promise.all(jobs);
  }
  let loadProgress = 0, ready = false;

  // pose information for warping (u = 0..1 across the sprite, sprites face left)
  const POSE = {
    walk: { bc: 0.62, bw: 0.28, head: [0.24, 0.42] },
    front: { bc: 0.5, bw: 0.4, head: null },
    sit: { bc: 0.55, bw: 0.35, head: null },
    sleepSide: { bc: 0.55, bw: 0.32, head: null },
    sleepBack: { bc: 0.5, bw: 0.36, head: null },
    sleepFront: { bc: 0.55, bw: 0.32, head: null },
  };
  const SLEEP_POSES = { sleepSide: 1, sleepBack: 1, sleepFront: 1 };

  // ---------------------------------------------------------------- dango slots (design px around the nest)
  // dir: +1 = head to the right. Two pairs lie head to head with their noses touching (4-5 and 7-8).
  // feet: hind feet that poke out of the gaps (N = near side, F = far side)
  const SLOTS = [
    { dx: -152, lift: 10, dd: -0.03, pose: 'sleepSide', dir: -1, row: 0, sup: [], feet: [] },
    { dx: -48, lift: 18, dd: 0.035, pose: 'sleepBack', dir: 1, row: 0, sup: [], feet: [] },
    { dx: 48, lift: 18, dd: 0.035, pose: 'sleepFront', dir: -1, row: 0, sup: [], feet: [] },
    { dx: 152, lift: 10, dd: -0.03, pose: 'sleepSide', dir: 1, row: 0, sup: [], feet: [] },
    { dx: -105, lift: 94, dd: -0.005, pose: 'sleepSide', dir: 1, row: 1, sup: [0, 1], feet: ['N'] },
    { dx: 12, lift: 96, dd: 0.01, pose: 'sleepSide', dir: -1, row: 1, sup: [1, 2], feet: ['N', 'F'] },
    { dx: 126, lift: 90, dd: -0.005, pose: 'sleepBack', dir: 1, row: 1, sup: [2, 3], feet: ['N'] },
    { dx: -58, lift: 164, dd: 0, pose: 'sleepSide', dir: 1, row: 2, sup: [4, 5], feet: ['N'] },
    { dx: 58, lift: 164, dd: 0.002, pose: 'sleepSide', dir: -1, row: 2, sup: [5, 6], feet: ['N', 'F'] },
    { dx: 0, lift: 230, dd: 0.004, pose: 'sleepFront', dir: -1, row: 3, sup: [7, 8], feet: ['N'] },
  ];
  const PAIRS = [[4, 5], [7, 8]];
  const SLOT_ORDER = [1, 2, 0, 3, 5, 4, 6, 7, 8, 9];
  SLOTS.forEach((s, i) => {
    s.rot = [0.06, -0.04, 0.05, -0.09, 0.03, -0.03, -0.11, 0.02, -0.02, 0.03][i];
    s.dx += [4, -2, 2, -6, 0, 0, -5, 0, 0, 2][i]; s.lift += [0, 0, 0, 0, 0, 0, -6, 0, 0, -2][i];
    // the breath travels through the pile like a slow wave (bottom left -> top right)
    s.wave = 0.006 * (s.dx + 160) + 0.005 * s.lift;
    s.pair = -1; for (const [a, b] of PAIRS) { if (a === i) s.pair = b; if (b === i) s.pair = a; }
    s.above = [];
  });
  SLOTS.forEach((s, i) => s.sup.forEach(j => SLOTS[j].above.push(i)));
  const slotOwner = new Array(SLOTS.length).fill(null);
  const slotLift = SLOTS.map(() => 0);
  // how the pile has shifted after roll-overs (current value eases toward the target)
  const slotDyn = SLOTS.map(() => ({ dx: 0, lift: 0, rot: 0, tdx: 0, tlift: 0, trot: 0 }));
  const slotLiftT = SLOTS.map(s => s.lift);
  const dangoZ = i => DANGO.d + 0.001 + SLOTS[i].row * 0.004 + SLOTS[i].dd * 0.1;
  const SLEEPING = { sleep: 1, poke: 1, roll: 1 };

  // ---------------------------------------------------------------- world
  const W = {
    t: 0, phase: 'night', phaseT: 0, cycle: 0, sky: 0, warm: 0,
    gatherNext: 0, wakeNext: 0, dangoPh: 0, dangoAmp: 0.03, sighK: 0, bloomT: -1, prevBreathSin: 0,
    fogStrength: 0, wheelA: 0, wheelV: 0, interacted: false, lastWipeT: -99, bloomDone: false, firstBloomAt: -1,
    earTwT: 3, rollT: 12, pairT: 0,
  };
  const hams = [], seeds = [], parts = [], ripples = [], drops = [], snow = [], motes = [], birds = [];

  // ten individuals: each has its own coat, pattern and size (see tools/hamsters.js INDIV)
  function makeHam(i) {
    const iv = (META.indiv && META.indiv[i]) || { size: 1 };
    const h = {
      id: i, pal: 'i' + i, size: iv.size, spose: 'sleepSide', sdir: 1, wsx: 1, wsy: 1, wsxT: 1, wsyT: 1, pawTw: 0, pawTwV: 0, earDouble: 0, rollSpin: 1, rollDone: false,
      deco: null, decoK: 0, decoSig: '', decoStable: 0,
      x: rand(200, 1400), d: rand(0.15, 0.9), lift: 0, dir: Math.random() < 0.5 ? -1 : 1,
      pose: 'walk', prevPose: null, poseK: 1,
      state: 'idle', st: 0, dur: rand(0.5, 2.5), sub: null,
      tx: 0, td: 0, moving: false, moveT: 0, pauseT: 0, speedMul: 1,
      walkPh: rand(0, 6), breathPh: rand(0, 6), breathRate: rand(1.6, 2.1), breathAmp: 0.018,
      blinkT: rand(1, 5), eye: 1, noseT: 0, nosePh: 0, noseTw: 0, earT: rand(1, 4), earFlick: 0, earFlickV: 0,
      headDy: 0, rot: 0, rotV: 0, sq: 0, sqV: 0, sx: 1, sy: 1,
      slot: -1, seed: null, mouth: 0, peek: 0, peekT: 0, twitchT: rand(3, 9), twitch: 0,
      held: false, hx: 0, hy: 0, swing: 0, swingV: 0, sleepy: false, fallV: 0,
      climb: null, alpha: 1, lookT: 0, sitMode: null, pawPh: 0, inWheel: false, lastRustle: 0,
    };
    return h;
  }

  // ---------------------------------------------------------------- helpers: sprite meta
  const SPR = (h, pose) => META.sprites['ham_' + (pose || h.pose) + '_' + h.pal];
  function hamScale(h) { return dScale(h.d) * HB * h.size * (inDango(h) ? 1.06 : 1) * (1 + (h.liftK || 0) * 0.1); }
  function footY(h) { return groundY(h.d) - h.lift; }
  function setPose(h, p) { if (h.pose === p) return; h.prevPose = h.pose; h.pose = p; h.poseK = 0; }
  function setState(h, s, dur) { h.state = s; h.st = 0; h.dur = dur == null ? 1 : dur; }

  // ---------------------------------------------------------------- hamster drawing
  function warpAt(h, pose, u) {
    const P = POSE[pose];
    const b = Math.exp(-Math.pow((u - P.bc) / P.bw, 2));
    let sy = 1 + h.breathAmp * Math.sin(h.breathPh) * b;
    let oy = 0;
    if (P.head) oy += h.headDy * (1 - sstep(P.head[0], P.head[1], u));
    if (h.moving && pose === 'walk') oy += -Math.abs(Math.sin(h.walkPh)) * 3.5;
    return [sy, oy];
  }
  function warpPt(h, pose, m, x, y) {
    const [sy, oy] = warpAt(h, pose, x / m.w);
    return [x, m.footY + (y - m.footY) * sy + oy];
  }
  function drawBody(h, pose, m, img, alpha) {
    const N = 12, sw = m.w / N;
    ctx.globalAlpha = alpha;
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N;
      const [sy, oy] = warpAt(h, pose, u);
      const dh = m.h * sy;
      ctx.drawImage(img, i * sw, 0, sw, m.h, i * sw - 0.4, m.footY - m.footY * sy + oy, sw + 0.8, dh);
    }
    ctx.globalAlpha = 1;
  }
  function drawEar(h, m, key, pose, extraRot) {
    const a = m.anchors[key]; if (!a) return;
    const em = META.ears[h.pal + '_' + (key === 'earN' ? 'n' : 'f')]; const img = IMG['ear_' + h.pal + '_' + (key === 'earN' ? 'n' : 'f')];
    if (!img) return;
    const [x, y] = warpPt(h, pose, m, a.x, a.y);
    let rot = Math.atan2(a.nx, -a.ny) * 0.75 + extraRot;
    ctx.save(); ctx.translate(x, y + 5); ctx.rotate(rot + h.earFlick * (key === 'earN' ? 1 : 0.6));
    const s = 1.12 / em.s; ctx.scale(s, s * (1 - h.earFlick * 0.15));
    ctx.drawImage(img, -em.bx, -em.by);
    ctx.restore();
  }
  function drawPaw(type, x, y, rot, s, alpha) {
    const pm = META.paws[type], img = IMG['paw_' + type]; if (!img) return;
    ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha; ctx.translate(x, y); ctx.rotate(rot || 0); const k = (s || 1) / pm.s; ctx.scale(k, k);
    ctx.drawImage(img, -pm.ax, -pm.ay); ctx.restore(); ctx.globalAlpha = 1;
  }
  // sleeping hamsters: ears, nose, whiskers and poking-out feet are separate so they can twitch
  // ears of a sleeping hamster: small flaps folded back, behind the eye along the line nose -> eye,
  // kept on the head (inside the outline, or just at its edge so the far one peeks out)
  function spriteIn(P, x, y) {
    let c = false; const n = P.length / 5;
    for (let i = 0, j = n - 1; i < n; j = i++) { const xi = P[i * 5], yi = P[i * 5 + 1], xj = P[j * 5], yj = P[j * 5 + 1]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c; }
    return c;
  }
  function sleepEarPos(m, key) {
    m._ears = m._ears || {};
    if (m._ears[key] !== undefined) return m._ears[key];
    const e = m.anchors[key === 'earN' ? 'eyeN' : 'eyeF'], n = m.anchors.nose;
    let r = null;
    if (e && n && m.poly) {
      const vx = e.x - n.x, vy = e.y - n.y;
      let k = 0.8, x = e.x + vx * k, y = e.y + vy * k;
      while (k > 0.1 && !spriteIn(m.poly, x - vx * 0.08, y - vy * 0.08)) { k -= 0.05; x = e.x + vx * k; y = e.y + vy * k; }
      r = Math.hypot(x - n.x, y - n.y) < 112 ? { x, y, ang: Math.atan2(vx, -vy) + 0.4, front: e.nz > 0.15 } : null;
    }
    return (m._ears[key] = r);
  }
  function sleepEar(h, pose, m, key, front) {
    const p = sleepEarPos(m, key); if (!p || p.front !== front) return;
    const iv = META.indiv[h.id] || {}, out = iv.earOut || [118, 100, 94], inn = iv.earIn || [196, 156, 152], rim = iv.earRim || [80, 66, 62], fur = iv.back || out;
    const [x, y] = warpPt(h, pose, m, p.x, p.y);
    const f = h.earFlick * (key === 'earN' ? 1 : 0.7);
    const L = 25 * (1 + Math.max(0, f) * 0.45 - Math.max(0, -f) * 0.15), w = 21;
    ctx.save(); ctx.translate(x, y); ctx.rotate(p.ang + f * 0.5);
    const flap = () => { ctx.beginPath(); ctx.moveTo(-w * 0.5, 2); ctx.bezierCurveTo(-w * 0.66, -L * 0.5, -w * 0.36, -L, w * 0.04, -L); ctx.bezierCurveTo(w * 0.5, -L * 0.98, w * 0.64, -L * 0.42, w * 0.5, 2); ctx.closePath(); };
    flap();
    const g = ctx.createLinearGradient(0, 2, 0, -L);
    g.addColorStop(0, css(mixC(out, [40, 30, 28], 0.3))); g.addColorStop(0.55, css(out)); g.addColorStop(1, css(mixC(out, [255, 228, 222], 0.3)));
    ctx.fillStyle = g; ctx.fill();
    // a sliver of the pink inside at the opening (near ear), thin dark rim
    if (key === 'earN') {
      ctx.save(); flap(); ctx.clip();
      ctx.fillStyle = css(inn, 0.75); ctx.beginPath(); ctx.ellipse(w * 0.3, -L * 0.5, w * 0.2, L * 0.42, 0.12, 0, TAU); ctx.fill();
      ctx.restore();
    }
    flap(); ctx.lineWidth = 1.3; ctx.strokeStyle = css(rim, 0.8); ctx.stroke();
    // fur growing over the base
    ctx.lineCap = 'round'; ctx.lineWidth = 1.1;
    for (let i = 0; i < 9; i++) { const xx = (i / 8 - 0.5) * w * 1.1; ctx.strokeStyle = css(mixC(fur, [255, 255, 255], (i % 3) * 0.12), 0.85); ctx.beginPath(); ctx.moveTo(xx, 5); ctx.lineTo(xx + (i % 2 ? 1.5 : -1.5), -3 - (i % 3) * 1.5); ctx.stroke(); }
    ctx.restore();
  }
  function sleepFoot(h, pose, m, key) {
    const a = m.anchors[key]; if (!a) return;
    const [x, y] = warpPt(h, pose, m, a.x, a.y);
    const dx = Math.sin(a.ang), dy = -Math.cos(a.ang);
    const out = key === 'pawHN' ? 9 : 5;
    drawPaw('hind', x + dx * out, y + dy * out, a.ang + Math.PI / 2 + h.pawTw * 0.35 * (key === 'pawHN' ? 1 : -0.6), key === 'pawHN' ? 0.9 : 0.78, key === 'pawHN' ? 1 : 0.85);
  }
  function drawSleepBehind(h, pose, m) {
    const feet = h.slot >= 0 && SLOTS[h.slot] ? SLOTS[h.slot].feet : [];
    if (feet.includes('F')) sleepFoot(h, pose, m, 'pawHF');
    if (feet.includes('N')) sleepFoot(h, pose, m, 'pawHN');
    sleepEar(h, pose, m, 'earF', false); sleepEar(h, pose, m, 'earN', false);
  }
  function drawSleepFront(h, pose, m) {
    sleepEar(h, pose, m, 'earF', true); sleepEar(h, pose, m, 'earN', true);
    const a = m.anchors.nose;
    const pairSide = pose === 'sleepSide' && h.slot >= 0 && SLOTS[h.slot] && SLOTS[h.slot].pair >= 0;
    if (a && (a.vis || pairSide)) {
      const [x, y] = warpPt(h, pose, m, a.x, a.y);
      const wph = h.nosePh * 2 + Math.sin(h.breathPh) * 0.4;
      HamDraw.drawWhiskers(ctx, x - 4, y - 4, -1, 50, wph, 0.35, 4);
      HamDraw.drawWhiskers(ctx, x + 4, y - 4, 1, 46, wph + 1, 0.3, 4);
      HamDraw.drawNose(ctx, x, y + h.noseTw * 0.6, 6.5, a.side || 0, h.noseTw);
    }
  }
  function lidColor(m) { const c = m.lid || [120, 110, 100]; return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }

  function drawHamPose(h, pose, alpha, withDetails) {
    const m = SPR(h, pose), img = IMG['ham_' + pose + '_' + h.pal];
    if (!m || !img) return;
    const A = m.anchors;
    const asleep = !!SLEEP_POSES[pose];
    if (withDetails && !asleep) {
      // parts behind the body
      if (pose === 'walk') {
        drawEar(h, m, 'earF', pose, 0.15);
        drawEar(h, m, 'earN', pose, 0.3);
        const run = h.moving ? 1 : 0, ph = h.walkPh;
        const st = (o) => run ? [Math.sin(ph + o) * 9, -Math.max(0, Math.cos(ph + o)) * 6] : [0, 0];
        let p;
        p = st(Math.PI); drawPaw('hind', A.pawHF.x + 6 + p[0], A.pawHF.y - 3 + p[1], 0, 0.85, 0.8);
        p = st(0); drawPaw('front', A.pawFF.x + p[0], A.pawFF.y - 3 + p[1], 0, 0.85, 0.8);
        p = st(0); drawPaw('hind', A.pawHN.x + 4 + p[0], A.pawHN.y - 1 + p[1], 0, 0.95);
        p = st(Math.PI); drawPaw('front', A.pawFN.x + p[0], A.pawFN.y - 1 + p[1], 0, 0.95);
      } else if (pose === 'sit') {
        drawEar(h, m, 'earF', pose, 0.1);
        drawEar(h, m, 'earN', pose, 0.25);
        drawPaw('hind', A.pawHF.x - 6, A.pawHF.y - 4, -0.2, 0.9, 0.8);
        drawPaw('hind', A.pawHN.x - 8, A.pawHN.y - 2, -0.2, 1);
      } else if (pose === 'front') {
        drawPaw('front', A.pawFF.x, A.pawFF.y - 4, 0, 0.9, 0.9);
        drawPaw('front', A.pawFN.x, A.pawFN.y - 4, 0, 0.9);
      }
    }
    if (withDetails && asleep) drawSleepBehind(h, pose, m);
    drawBody(h, pose, m, img, alpha);
    if (!withDetails) return;
    if (asleep) drawSleepFront(h, pose, m);
    if (pose === 'front') {
      // ears sit on top of the head, in front of the back
      const eN = A.eyeN, eF = A.eyeF, mx = (eN.x + eF.x) / 2;
      for (const [e, side] of [[eF, -1], [eN, 1]]) {
        const em = META.ears[h.pal + '_n'], img2 = IMG['ear_' + h.pal + '_n'];
        const p = warpPt(h, pose, m, e.x + (e.x - mx) * 0.3, e.y - e.r * 2.75);
        ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(side * 0.38 + h.earFlick * side); const k = 1.1 / em.s; ctx.scale(k * (side < 0 ? -1 : 1), k * 0.92);
        ctx.drawImage(img2, -em.bx, -em.by); ctx.restore();
      }
    }
    const blinkOpen = h.eye;
    if (!asleep) {
      // whiskers (far side first), eyes, nose
      const wph = h.nosePh * 2 + W.t * 1.3;
      const fs = (k) => { const a = A[k]; return warpPt(h, pose, m, a.x, a.y); };
      if (pose === 'front') {
        const n = fs('nose');
        HamDraw.drawWhiskers(ctx, n[0] - 8, n[1] + 6, -1, 92, wph, 0.55, 6);
        HamDraw.drawWhiskers(ctx, n[0] + 8, n[1] + 6, 1, 92, wph + 1, 0.55, 6);
        for (const k of ['eyeF', 'eyeN']) { const a = A[k]; const p = fs(k); HamDraw.drawEye(ctx, { x: p[0], y: p[1], r: a.r * 1.12, sx: Math.max(0.45, Math.abs(a.nz)), rot: Math.atan2(a.ny, a.nx) }, blinkOpen, lidColor(m)); }
        HamDraw.drawNose(ctx, n[0], n[1] + 2, 9, 0, h.noseTw);
        if (h.mouth > 0.05) drawMouth(n[0], n[1] + 13, h.mouth, 0);
      } else {
        const wf = fs('whiskF'), wn = fs('whiskN'), n = fs('nose');
        HamDraw.drawWhiskers(ctx, wf[0] - 2, wf[1], -1, 88, wph + 2, 0.35, 5);
        const a = A.eyeN; const p = fs('eyeN');
        HamDraw.drawEye(ctx, { x: p[0], y: p[1], r: a.r * 1.12, sx: Math.max(0.5, Math.abs(a.nz)), rot: Math.atan2(a.ny, a.nx) }, blinkOpen, lidColor(m));
        HamDraw.drawNose(ctx, n[0] + 3, n[1] + 1, 8.5, -1, h.noseTw);
        HamDraw.drawWhiskers(ctx, wn[0], wn[1], -1, 96, wph, 0.62, 6);
        if (h.mouth > 0.05) drawMouth(n[0] + 10, n[1] + 13, h.mouth, -1);
        if (pose === 'sit') {
          // front paws at the chest: holding food, grooming or just resting
          const pf = fs('pawFN'), pff = fs('pawFF');
          let ox = 0, oy = 0, ox2 = 0, oy2 = 0;
          if (h.sitMode === 'groom') {
            const k = 0.5 + 0.5 * Math.sin(h.pawPh);
            ox = lerp(0, n[0] - pf[0] + 14, k); oy = lerp(0, n[1] - pf[1] + 6, k);
            const k2 = 0.5 + 0.5 * Math.sin(h.pawPh + 2.2);
            ox2 = lerp(0, n[0] - pff[0] + 18, k2); oy2 = lerp(0, n[1] - pff[1] + 10, k2);
          } else if (h.sitMode === 'eat' || h.seed) {
            ox = (n[0] - pf[0]) * 0.55 + 10; oy = (n[1] - pf[1]) * 0.55 + 14 + Math.sin(h.pawPh * 3) * 1.5;
            ox2 = ox + 8; oy2 = oy + 3;
          }
          drawPaw('front', pff[0] + ox2, pff[1] + oy2, 0.9, 0.85, 0.85);
          if (h.seed) {
            const sx = pf[0] + ox - 6, sy = pf[1] + oy - 4;
            ctx.save(); ctx.translate(sx, sy); ctx.rotate(-0.9 + Math.sin(h.pawPh * 3) * 0.08); const k = 0.55 * (0.5 + 0.5 * h.seed.left);
            ctx.scale(k, k); ctx.drawImage(IMG.seed, -30, -30, 60, 60); ctx.restore();
          }
          drawPaw('front', pf[0] + ox, pf[1] + oy, 0.9, 0.95);
        }
      }
    } else if (h.peek > 0.05) {
      const a = A.eyeN;
      if (a && a.nz > 0.2 && m.lid) {
        const p = warpPt(h, pose, m, a.x, a.y);
        HamDraw.drawEye(ctx, { x: p[0], y: p[1], r: a.r * 0.95, sx: Math.max(0.5, Math.abs(a.nz)), rot: Math.atan2(a.ny, a.nx) }, h.peek * 0.7, lidColor(m));
      }
    }
  }
  function drawMouth(x, y, k, dir) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(120,50,55,0.9)';
    ctx.beginPath(); ctx.ellipse(0, k * 3, 4.5 + k * 2, 2 + k * 6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(230,140,145,0.9)';
    ctx.beginPath(); ctx.ellipse(0, k * 5, 3 + k, 1 + k * 2.5, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawHam(h) {
    const m = SPR(h); if (!m) return;
    const s = hamScale(h);
    const fx = (m.bbox[0] + m.bbox[2]) / 2;
    const fy = footY(h);
    // ground shadow (not for dango members: the nest gets one big shadow)
    if (!inDango(h)) {
      const gy = groundY(h.d); const hgt = Math.max(0, gy - fy);
      const sa = (h.held ? 0.22 : 0.28) * clamp(1 - hgt / 500, 0.35, 1) * h.alpha;
      const g = ctx.createRadialGradient(h.x, gy, 0, h.x, gy, 95 * s * 2);
      g.addColorStop(0, 'rgba(70,52,35,' + sa + ')'); g.addColorStop(1, 'rgba(70,52,35,0)');
      ctx.fillStyle = g; ctx.save(); ctx.translate(h.x, gy); ctx.scale(1, 0.28); ctx.translate(-h.x, -gy);
      ctx.beginPath(); ctx.arc(h.x, gy, 95 * s * 2, 0, TAU); ctx.fill(); ctx.restore();
    }
    ctx.save();
    ctx.translate(h.x, fy);
    ctx.rotate(h.rot);
    const sq = h.sq;
    ctx.scale(s * (h.dir > 0 ? -1 : 1) * (1 + sq * 0.6) * h.sx, s * (1 - sq) * h.sy);
    ctx.translate(-fx, -m.footY);
    // contact layer under the body: crease shadow and pressed fur on the ones below
    const deco = !DBG.noDeco && h.deco && h.deco.under && h.decoK > 0.01 && h.pose === h.deco.pose && h.poseK >= 1 ? h.deco : null;
    if (deco) { ctx.globalAlpha = h.decoK * h.alpha; ctx.drawImage(deco.under, deco.x0, deco.y0, deco.w, deco.h); ctx.globalAlpha = 1; }
    if (h.poseK < 1 && h.prevPose) {
      const pm = SPR(h, h.prevPose);
      ctx.save(); ctx.translate(fx - (pm.bbox[0] + pm.bbox[2]) / 2, m.footY - pm.footY);
      drawHamPose(h, h.prevPose, (1 - h.poseK) * h.alpha, false);
      ctx.restore();
      drawHamPose(h, h.pose, Math.min(1, h.poseK * 2) * h.alpha, h.poseK > 0.5);
    } else drawHamPose(h, h.pose, h.alpha, true);
    // contact layer over the body: shade where it touches and fur tufts lying over the neighbour
    if (deco) { ctx.globalAlpha = h.decoK * h.alpha; ctx.drawImage(deco.over, deco.x0, deco.y0, deco.w, deco.h); ctx.globalAlpha = 1; }
    ctx.restore();
  }

  // ---------------------------------------------------------------- hamster behaviour
  function inDango(h) { return h.slot >= 0 && (h.state === 'sleep' || h.state === 'settle' || h.state === 'poke' || h.state === 'wake' || h.state === 'roll'); }
  // breath of slot i: the same slow breath, delayed a little across the pile so it rolls through like a wave
  const slotBreath = i => W.dangoAmp * Math.sin(W.dangoPh - SLOTS[i].wave);
  function slotPos(i) {
    const s = SLOTS[i], q = slotDyn[i];
    const B = slotBreath(i);
    return { x: DANGO.x + (s.dx + q.dx) * (1 + B * 0.3), d: DANGO.d + s.dd, lift: (slotLift[i] + q.lift) * (1 + B * 1.2) + (s.row ? B * 14 : 0) };
  }
  function freeSlot(pref) {
    if (pref != null && pref >= 0 && !slotOwner[pref]) return pref;
    for (const i of SLOT_ORDER) if (!slotOwner[i]) return i;
    return -1;
  }
  function sleepPhase() { return W.phase === 'dawn' || W.phase === 'sigh' || W.phase === 'day'; }

  function pickWanderTarget(h) {
    for (let k = 0; k < 10; k++) {
      const d = rand(0.05, 0.95), x = rand(Math.max(150, VX0), Math.min(1450, VX1));
      if (x > HOUSE.x + 10 && x < HOUSE.x + 300 && d < 0.32) continue;
      if (x > DISH.x - 30 && x < DISH.x + 240 && d > 0.78) continue;
      if (Math.abs(x - h.x) < 120 && VX1 - VX0 > 600) continue;
      return [x, d];
    }
    return [rand(600, 1200), rand(0.3, 0.8)];
  }
  function goTo(h, x, d, next, speedMul) {
    h.tx = x; h.td = d; h.next = next; h.speedMul = speedMul || 1;
    setState(h, 'walk', 99); setPose(h, 'walk');
    h.moving = true; h.moveT = rand(0.8, 2.2);
  }

  function decide(h) {
    h.sitMode = null; h.mouth = 0;
    if (h.sleepy && sleepPhase()) { headToDango(h); return; }
    if (sleepPhase() && W.phase !== 'dawn') { h.sleepy = true; headToDango(h); return; }
    // free seed on the floor?
    const sd = seeds.find(s => s.state === 'ground' && !s.claimed);
    if (sd && Math.random() < 0.7) { sd.claimed = h; goTo(h, sd.x + (h.x < sd.x ? -40 : 40), sd.d, 'eatSeed'); h.target = sd; return; }
    const r = Math.random();
    if (r < 0.32) { const [x, d] = pickWanderTarget(h); goTo(h, x, d, 'idle'); }
    else if (r < 0.46 && DISH.cx > VX0 - 60) goTo(h, DISH.cx + rand(-150, 150), DISH.d - rand(0.02, 0.08), 'eatDish');
    else if (r < 0.6) { setPose(h, 'sit'); h.sitMode = 'groom'; setState(h, 'sitAct', rand(2.5, 4.5)); }
    else if (r < 0.68 && BOTTLE.spoutX > VX0 - 60) goTo(h, BOTTLE.spoutX + 28, 0.035, 'drink');
    else if (r < 0.8 && WHEEL.x < VX1 + 60 && !hams.some(o => o.inWheel || o.next === 'wheel')) goTo(h, WHEEL.x - 120, WHEEL.d + 0.05, 'wheel');
    else if (r < 0.9) { setPose(h, 'sit'); h.sitMode = 'sniff'; setState(h, 'sitAct', rand(1.5, 3)); }
    else { setPose(h, 'front'); setState(h, 'look', rand(1.5, 3)); }
  }
  function headToDango(h) {
    if (h.slot < 0 || slotOwner[h.slot] !== h) { const s = freeSlot(); if (s < 0) { setState(h, 'idle', 2); return; } h.slot = s; slotOwner[s] = h; }
    const sp = SLOTS[h.slot];
    const ax = DANGO.x + sp.dx * 1.15 + (sp.dx === 0 ? (h.x < DANGO.x ? -60 : 60) : 0);
    const ad = Math.min(0.97, DANGO.d + 0.16 + Math.abs(sp.dx) * 0.0002);
    goTo(h, ax, ad, 'climb', 1.25);
  }
  function startClimb(h) {
    const sp = slotPos(h.slot);
    h.climb = { x0: h.x, d0: h.d, l0: h.lift, t: 0, T: 0.55 + 0.25 * SLOTS[h.slot].row + (h.lift > 50 ? 0.2 : 0) };
    h.dir = sp.x < h.x ? -1 : 1;
    setPose(h, 'walk'); setState(h, 'climb', 99); h.moving = true;
    Snd.rustle(0.03, pan(h.x));
  }
  const pan = x => (x - 800) / 900;

  function updateHam(h, dt) {
    h.st += dt;
    h.poseK = Math.min(1, h.poseK + dt / 0.22);
    // breathing
    const asleep = h.state === 'sleep' || h.state === 'settle' || h.state === 'poke' || h.state === 'roll';
    const rate = asleep ? 1.0 : h.breathRate;
    h.breathPh += dt * rate * TAU;
    h.breathAmp = asleep ? 0.022 : (h.moving ? 0.012 : 0.02);
    // blink (awake)
    if (!asleep) {
      h.blinkT -= dt;
      if (h.blinkT < 0) { h.blinkT = rand(2, 6); h.blinkDur = 0.16; }
      if (h.blinkDur > 0) { h.blinkDur -= dt; h.eye = clamp(Math.abs(h.blinkDur - 0.08) / 0.08, 0.05, 1); } else h.eye = h.sleepy ? 0.55 + 0.15 * Math.sin(W.t * 0.7 + h.id) : 1;
    }
    // nose twitching in bursts
    h.noseT -= dt;
    if (h.noseT < 0) {
      h.noseT = asleep ? rand(3, 8) : rand(0.4, 2.2); h.noseBurst = asleep ? 0.4 : rand(0.3, 1.2);
      // nose to nose: the partner's nose answers a moment later
      if (asleep && h.slot >= 0 && SLOTS[h.slot].pair >= 0) { const o = slotOwner[SLOTS[h.slot].pair]; if (o && SLEEPING[o.state] && o.noseT > 0.5) o.noseT = rand(0.25, 0.45); }
    }
    if (h.noseBurst > 0) { h.noseBurst -= dt; h.nosePh += dt * 26; h.noseTw = Math.sin(h.nosePh) * 0.8; } else h.noseTw *= 0.8;
    // ear flick
    h.earT -= dt;
    if (h.earT < 0) { h.earT = rand(2, 7); h.earFlickV += rand(-6, 6); }
    if (h.earDouble > 0) { h.earDouble -= dt; if (h.earDouble <= 0) h.earFlickV += 6; }
    h.earFlickV += (-h.earFlick * 120 - h.earFlickV * 9) * dt; h.earFlick += h.earFlickV * dt;
    h.pawTwV += (-h.pawTw * 90 - h.pawTwV * 8) * dt; h.pawTw += h.pawTwV * dt;
    // squish spring
    h.sqV += (-h.sq * 160 - h.sqV * 11) * dt; h.sq += h.sqV * dt;
    // tilt spring toward 0 unless held/climbing
    if (!h.held && h.state !== 'climb' && h.state !== 'climbDown' && h.state !== 'settle') { const r0 = inDango(h) ? SLOTS[h.slot].rot + slotDyn[h.slot].rot : 0; h.rotV += (-(h.rot - r0) * 60 - h.rotV * 10) * dt; h.rot += h.rotV * dt; }
    h.headDy *= Math.pow(0.02, dt);
    if (h.state !== 'held' && h.liftK) h.liftK = Math.max(0, h.liftK - dt * 4);

    switch (h.state) {
      case 'idle': {
        h.moving = false; setPose(h, h.pose === 'front' && h.st < 0.3 ? 'front' : 'walk');
        if (h.noseBurst > 0) h.headDy = Math.sin(h.nosePh * 0.5) * 1.5;
        if (h.st > h.dur) decide(h);
        break;
      }
      case 'walk': {
        const dx = h.tx - h.x, dd = h.td - h.d;
        const distPx = Math.hypot(dx, dd * 420);
        if (distPx < 6) { h.moving = false; arrive(h); break; }
        // scurry rhythm: short runs with sniffing pauses
        if (h.pauseT > 0) { h.pauseT -= dt; h.moving = false; if (h.pauseT <= 0) h.moveT = rand(0.8, 2.2); break; }
        h.moveT -= dt; if (h.moveT < 0 && !h.sleepy && distPx > 120) { h.pauseT = rand(0.25, 0.7); h.noseBurst = h.pauseT; }
        h.moving = true;
        const sp = 150 * h.speedMul * (h.sleepy ? 0.9 : 1) * dScale(h.d);
        const step = Math.min(distPx, sp * dt);
        h.x += dx / distPx * step; h.d += dd * 420 / distPx * step / 420;
        if (Math.abs(dx) > 3) h.dir = dx < 0 ? -1 : 1;
        h.walkPh += step * 0.16;
        h.lastRustle += step; if (h.lastRustle > 60) { h.lastRustle = 0; if (Math.random() < 0.5) Snd.rustle(0.012, pan(h.x)); }
        break;
      }
      case 'sitAct': {
        h.moving = false; setPose(h, 'sit');
        h.pawPh += dt * (h.sitMode === 'groom' ? 9 : 5);
        if (h.sitMode === 'groom') h.headDy = Math.sin(h.pawPh) * 1.5;
        if (h.sitMode === 'sniff') { h.noseBurst = 0.2; h.headDy = Math.sin(W.t * 2 + h.id) * 2; }
        if (h.sitMode === 'eat') {
          h.headDy = Math.sin(h.pawPh * 3) * 0.8; h.noseBurst = 0.1;
          if (h.seed) { h.seed.left -= dt * 0.12; h.nibbleT = (h.nibbleT || 0) - dt; if (h.nibbleT < 0) { h.nibbleT = rand(0.5, 1.1); Snd.nibble(pan(h.x)); } if (h.seed.left <= 0) { h.seed = null; h.st = h.dur; } }
        }
        if (h.sitMode === 'drink') { h.headDy = -2 + Math.sin(W.t * 8) * 0.8; h.rot = -0.12; h.drinkT = (h.drinkT || 0) - dt; if (h.drinkT < 0) { h.drinkT = rand(0.8, 1.6); bottleBubble(); } }
        if (h.st > h.dur) { h.seed = null; h.rot = 0; if (sleepPhase() && !h.sleepy && W.phase !== 'dawn') h.sleepy = true; setState(h, 'idle', rand(0.3, 1.2)); setPose(h, 'walk'); }
        break;
      }
      case 'look': {
        h.moving = false; setPose(h, 'front');
        if (h.st > h.dur) { setState(h, 'idle', rand(0.2, 1)); setPose(h, 'walk'); }
        break;
      }
      case 'curious': {
        h.moving = false; setPose(h, 'front'); h.noseBurst = 0.2;
        if (h.st > h.dur) { setState(h, 'idle', 0.3); setPose(h, 'walk'); }
        break;
      }
      case 'yawn': {
        h.moving = false; setPose(h, 'walk');
        const k = sstep(0, 0.4, h.st) * (1 - sstep(0.9, 1.3, h.st));
        h.mouth = k; h.eye = 1 - k * 0.8; h.headDy = -k * 5; h.sx = 1 + k * 0.04;
        if (h.st > 1.4) { h.mouth = 0; h.sx = 1; if (sleepPhase()) headToDango(h); else { h.sleepy = false; setState(h, 'idle', 0.5); } }
        break;
      }
      case 'wheelRun': {
        h.moving = true; setPose(h, 'walk'); h.dir = -1;
        W.wheelV = lerp(W.wheelV, 3.2, dt * 2);
        h.walkPh += dt * 22; h.breathAmp = 0.01;
        h.x = WHEEL.x + Math.sin(W.t * 1.3) * 4; h.d = WHEEL.d; h.lift = groundY(WHEEL.d) - (WHEEL.cy + WHEEL.R - 14);
        h.wheelTickT = (h.wheelTickT || 0) - dt; if (h.wheelTickT < 0) { h.wheelTickT = 0.11; Snd.tick(pan(WHEEL.x), 0.02); }
        if (h.st > h.dur || (h.sleepy && sleepPhase())) { h.inWheel = false; h.lift = 0; h.x = WHEEL.x - 130; h.d = WHEEL.d + 0.06; setState(h, 'idle', 0.4); }
        break;
      }
      case 'climb': {
        const c = h.climb; c.t += dt / c.T;
        const sp = slotPos(h.slot);
        const k = ease(Math.min(1, c.t));
        h.x = lerp(c.x0, sp.x, k); h.d = lerp(c.d0, sp.d, k);
        h.lift = lerp(c.l0, sp.lift, k) + Math.sin(Math.PI * k) * (30 + sp.lift * 0.25);
        h.rot = Math.sin(Math.PI * k) * -0.25 * h.dir * -1 * (sp.lift > 10 ? 1 : 0.3);
        h.walkPh += dt * 16; h.moving = true;
        if (c.t >= 1) { h.rot = 0; h.moving = false; setState(h, 'settle', 1.3); h.spose = SLOTS[h.slot].pose; h.sdir = SLOTS[h.slot].dir; Snd.pof(pan(h.x)); for (const si of SLOTS[h.slot].sup) if (slotOwner[si]) slotOwner[si].sqV += 2.2; h.sqV += 3; }
        break;
      }
      case 'settle': {
        const sp = slotPos(h.slot); h.x = sp.x; h.d = sp.d; h.lift = sp.lift;
        if (h.st > 0.15 && h.st < 0.5) h.dir = h.sdir * (Math.sin(h.st * 30) > 0 ? 1 : -1);
        if (h.st > 0.45) { setPose(h, h.spose); h.dir = h.sdir; h.eye = 0; }
        h.rot = Math.sin(h.st * 14) * 0.05 * (1 - h.st / h.dur) + (SLOTS[h.slot].rot + slotDyn[h.slot].rot) * sstep(0.3, 1.2, h.st);
        if (h.st > h.dur) { setState(h, 'sleep', 99); h.sleepy = false; }
        break;
      }
      case 'sleep': case 'poke': {
        const sp = slotPos(h.slot); h.x = sp.x; h.d = sp.d; h.lift = sp.lift;
        // breathing (wave through the pile) on top of being squashed by the ones lying on top
        const B = slotBreath(h.slot);
        h.sy = h.wsy * (1 + B * 0.6); h.sx = h.wsx * (1 + B * 0.18);
        h.twitchT -= dt;
        if (h.twitchT < 0) {
          h.twitchT = rand(5, 13); const r = Math.random();
          if (r < 0.3) h.sqV += 1.2; else if (r < 0.5) h.rotV += rand(-0.8, 0.8); else if (r < 0.65) { h.peekT = 1.2; } else if (r < 0.85) h.pawTwV += rand(5, 8) * (Math.random() < 0.5 ? -1 : 1); else h.earFlickV += 4;
        }
        if (h.peekT > 0) { h.peekT -= dt; h.peek = Math.sin(clamp(1 - h.peekT / 1.2, 0, 1) * Math.PI) * (h.state === 'poke' ? 1 : 0.5); } else h.peek = 0;
        if (h.state === 'poke' && h.st > 1.6) setState(h, 'sleep', 99);
        break;
      }
      case 'roll': {
        // turning over in the pile: tense, lift and turn, then flop down in a new position
        const sp = slotPos(h.slot); const T = h.dur;
        const k = clamp(h.st / T, 0, 1);
        h.x = sp.x; h.d = sp.d; h.lift = sp.lift + Math.sin(sstep(0.05, 0.75, k) * Math.PI) * 13;
        const B = slotBreath(h.slot);
        const tense = Math.sin(sstep(0, 0.4, k) * Math.PI);
        h.sy = h.wsy * (1 + B * 0.6) * (1 - 0.05 * tense); h.sx = h.wsx * (1 + B * 0.18) * (1 + 0.06 * tense);
        if (!h.rollDone && k > 0.38) {
          h.rollDone = true;
          setPose(h, h.spose); h.dir = h.sdir; h.eye = 0;
          h.rotV += h.rollSpin * 2.2; h.sqV += 2.5; h.earFlickV += 5; h.pawTwV += 7;
          Snd.rustle(0.035, pan(h.x)); Snd.pof(pan(h.x));
          // the neighbours get jostled
          for (const o of hams) if (o !== h && SLEEPING[o.state] && o.slot >= 0 && Math.abs(slotPos(o.slot).x - sp.x) < 150 && Math.abs(slotPos(o.slot).lift - sp.lift) < 100) { o.sqV += rand(1, 2); o.rotV += rand(-0.6, 0.6); if (Math.random() < 0.5) o.earFlickV += 4; }
        }
        if (h.st > T) { setState(h, 'sleep', 99); h.rollDone = false; }
        break;
      }
      case 'wake': {
        const sp = slotPos(h.slot); h.x = sp.x; h.d = sp.d; h.lift = sp.lift;
        h.peek = sstep(0, 0.6, h.st); h.sx = 1 + 0.08 * Math.sin(clamp(h.st - 0.6, 0, 0.8) / 0.8 * Math.PI); h.sy = 1 - 0.05 * Math.sin(clamp(h.st - 0.6, 0, 0.8) / 0.8 * Math.PI);
        if (h.st > 1.5) {
          h.peek = 0; h.sx = 1; h.sy = 1; setPose(h, 'walk'); h.eye = 1;
          const sIdx = h.slot; slotOwner[sIdx] = null; h.slot = -1;
          const tx = DANGO.x + SLOTS[sIdx].dx * 1.4 + rand(-30, 30), td = clamp(DANGO.d + rand(0.12, 0.3), 0, 0.97);
          h.climb = { x0: h.x, d0: h.d, l0: h.lift, t: 0, T: 0.6 + h.lift / 400, tx, td };
          h.dir = tx < h.x ? -1 : 1; setState(h, 'climbDown', 99);
        }
        break;
      }
      case 'climbDown': {
        const c = h.climb; c.t += dt / c.T; const k = ease(Math.min(1, c.t));
        h.x = lerp(c.x0, c.tx, k); h.d = lerp(c.d0, c.td, k); h.lift = lerp(c.l0, 0, k) + Math.sin(Math.PI * k) * 30;
        h.moving = true; h.walkPh += dt * 16; h.rot = Math.sin(Math.PI * k) * 0.2 * h.dir;
        if (c.t >= 1) { h.lift = 0; h.rot = 0; h.moving = false; Snd.rustle(0.03, pan(h.x)); setState(h, 'idle', rand(0.5, 2)); }
        break;
      }
      case 'held': {
        h.moving = true; setPose(h, 'walk'); h.walkPh += dt * 20; h.eye = 1; h.liftK = Math.min(1, (h.liftK || 0) + dt * 5);
        // follow the finger, swing a little like a pendulum
        const tx = h.hx, ty = h.hy;
        const px = h.x;
        h.x = lerp(h.x, tx, 1 - Math.pow(0.0005, dt));
        const vx = (h.x - px) / Math.max(dt, 1e-3);
        h.swingV += (-h.swing * 50 - h.swingV * 5 - vx * 0.004) * dt; h.swing += h.swingV * dt;
        h.rot = clamp(h.swing, -0.5, 0.5);
        h.d = clamp((ty + 150 - GY0) / (GY1 - GY0), 0.03, 0.97);
        const fyT = ty + 55 * hamScale(h);
        h.lift = lerp(h.lift, groundY(h.d) - fyT, 1 - Math.pow(0.0005, dt));
        if (Math.abs(vx) > 30) h.dir = vx < 0 ? -1 : 1;
        break;
      }
      case 'fall': {
        h.fallV += 2600 * dt; h.lift -= h.fallV * dt; h.moving = false; h.rot *= 0.9;
        if (h.lift <= 0) {
          h.lift = 0;
          if (h.fallV > 300) { h.fallV = -h.fallV * 0.25; h.sqV += 4; Snd.land(pan(h.x)); kickBedding(h.x, h.d, 8); }
          else { h.fallV = 0; setState(h, 'idle', rand(0.6, 1.2)); if (sleepPhase()) h.sleepy = true; }
        }
        break;
      }
    }
    // keep inside the tank
    if (!h.held && h.state !== 'climb' && !inDango(h) && h.state !== 'climbDown' && h.state !== 'wheelRun') { h.x = clamp(h.x, 120, 1480); h.d = clamp(h.d, 0.02, 0.98); }
  }

  function arrive(h) {
    const n = h.next; h.next = null;
    if (n === 'climb') { if (sleepPhase() || h.sleepy) startClimb(h); else setState(h, 'idle', 1); return; }
    if (n === 'eatDish') { h.dir = DISH.cx < h.x ? -1 : 1; setPose(h, 'sit'); h.sitMode = 'eat'; h.seed = { left: 1 }; setState(h, 'sitAct', rand(4, 7)); return; }
    if (n === 'eatSeed') {
      const sd = h.target; h.target = null;
      if (sd && seeds.includes(sd) && sd.state === 'ground') { seeds.splice(seeds.indexOf(sd), 1); h.dir = sd.x < h.x ? -1 : 1; setPose(h, 'sit'); h.sitMode = 'eat'; h.seed = { left: 1 }; setState(h, 'sitAct', rand(4, 6)); Snd.squeak(1.1, 0.03, pan(h.x)); }
      else setState(h, 'idle', 0.5);
      return;
    }
    if (n === 'drink') { h.dir = -1; setPose(h, 'sit'); h.sitMode = 'drink'; setState(h, 'sitAct', rand(2.5, 4)); return; }
    if (n === 'wheel') { h.inWheel = true; setState(h, 'wheelRun', rand(6, 11)); return; }
    setState(h, 'idle', rand(0.6, 2.5));
  }

  // ---------------------------------------------------------------- dango: lifts, weight, breath, small events
  const HAM_H = 105; // height of one curled hamster in the pile (design px)
  function updateDango(dt) {
    const present = SLOTS.map((s, i) => { const o = slotOwner[i]; return !!(o && o.slot === i && (o.state === 'sleep' || o.state === 'settle' || o.state === 'poke' || o.state === 'wake' || o.state === 'roll')); });
    // each one rests on the ones actually under it: their size and how high they lie
    const delta = SLOTS.map(() => 0);
    const kk = 1 - Math.pow(0.08, dt);
    for (let row = 0; row < 4; row++) for (let i = 0; i < SLOTS.length; i++) {
      const s = SLOTS[i]; if (s.row !== row) continue;
      let target = s.lift;
      if (s.sup.length) {
        const sp = s.sup.filter(k => present[k]);
        if (sp.length === 0) target = s.row > 1 ? s.lift * 0.45 : 12;
        else {
          let dsum = 0; for (const k of sp) dsum += delta[k] + HAM_H * (slotOwner[k].size - 1) * slotOwner[k].wsyT + slotDyn[k].tlift;
          target = s.lift + dsum / sp.length;
          if (sp.length < s.sup.length) target *= 0.72;
        }
      }
      delta[i] = target - s.lift;
      slotLiftT[i] = Math.round(target);
      slotLift[i] += (target - slotLift[i]) * (1 - Math.pow(0.004, dt));
      const q = slotDyn[i];
      if (!present[i]) { q.tdx = 0; q.tlift = 0; q.trot = 0; }
      q.dx += (q.tdx - q.dx) * kk; q.lift += (q.tlift - q.lift) * kk; q.rot += (q.trot - q.rot) * kk;
    }
    // the ones underneath are squashed a little by the weight on top of them
    for (const h of hams) {
      let ty = 1, tx = 1;
      if (h.slot >= 0 && present[h.slot] && slotOwner[h.slot] === h) {
        let load = 0;
        for (const j of SLOTS[h.slot].above) if (present[j]) { load += 1; for (const k of SLOTS[j].above) if (present[k]) load += 0.35; }
        ty = 1 - 0.024 * load; tx = 1 + 0.018 * load;
      }
      h.wsyT = Math.round(ty * 1000) / 1000; h.wsxT = Math.round(tx * 1000) / 1000;
      const kw = 1 - Math.pow(0.05, dt);
      h.wsy += (h.wsyT - h.wsy) * kw; h.wsx += (h.wsxT - h.wsx) * kw;
    }
    // group breathing: slow and deep; a big sigh at the moment of the change
    const nSleep = present.filter(Boolean).length;
    const period = 4.3;
    W.dangoPh += dt * TAU / period;
    let amp = 0.012 + 0.0035 * nSleep;
    if (W.phase === 'sigh') amp = lerp(amp, 0.12, W.sighK);
    W.dangoAmp = lerp(W.dangoAmp, amp, 1 - Math.pow(0.1, dt));
    const sn = Math.sin(W.dangoPh);
    // exhale moment: breath fogs the glass in front of the dango (more hamsters -> more fog)
    if (W.prevBreathSin > 0 && sn <= 0 && nSleep > 0 && W.phase !== 'night') {
      const day = W.phase === 'day';
      const k = day ? lerp(0.3, 0.1, clamp(W.phaseT / 60, 0, 1)) : 0.06 + 0.035 * nSleep;
      fogPuff(DANGO.x + rand(-20, 20), groundY(DANGO.d) - 120, day ? 90 + 14 * nSleep : 110 + 22 * nSleep, Math.min(0.55, k * (W.phase === 'dusk' ? 0.4 : 1)));
    }
    W.prevBreathSin = sn;
    if (Snd.ready) {
      const br = nSleep > 0 ? (0.004 + 0.0028 * nSleep) * (0.55 + 0.45 * Math.max(0, Math.cos(W.dangoPh))) : 0;
      Snd.setBreath(W.phase === 'sigh' ? 0 : br, 0.5 + 0.5 * Math.cos(W.dangoPh));
    }
    // small events while they sleep: an ear twitches now and then, sometimes one turns over
    const sleepers = hams.filter(h => h.slot >= 0 && slotOwner[h.slot] === h && h.state === 'sleep' && h.st > 2.5);
    const rollers = sleepers.filter(h => SLOTS[h.slot].pair < 0);
    if (sleepPhase() && W.phase !== 'sigh') {
      W.earTwT -= dt;
      if (W.earTwT < 0) {
        W.earTwT = rand(2.2, 4.8);
        if (sleepers.length) { const h = pick(sleepers); h.earFlickV += rand(6, 8) * (Math.random() < 0.75 ? 1 : -1); if (Math.random() < 0.5) h.earDouble = rand(0.2, 0.3); }
      }
      W.rollT -= dt;
      if (W.rollT < 0) { W.rollT = rand(9, 16); if (sleepers.length >= 4 && rollers.length) startRoll(pick(rollers)); }
    }
    // nose to nose: keep the pairs' noses almost touching whatever their size
    W.pairT -= dt;
    if (W.pairT < 0) {
      W.pairT = 0.5;
      for (const [a, b] of PAIRS) {
        const ha = slotOwner[a], hb = slotOwner[b];
        if (!ha || !hb || ha.state !== 'sleep' || hb.state !== 'sleep' || ha.slot !== a || hb.slot !== b) continue;
        const na = noseRest(ha), nb = noseRest(hb); if (!na || !nb) continue;
        const err = (nb[0] - na[0]) - 6, ey = nb[1] - na[1];
        if (Math.abs(err) > 2.5) { slotDyn[a].tdx = clamp(Math.round(slotDyn[a].tdx + err * 0.5), -34, 34); slotDyn[b].tdx = clamp(Math.round(slotDyn[b].tdx - err * 0.5), -34, 34); }
        if (Math.abs(ey) > 2.5) { slotDyn[a].tlift = clamp(Math.round(slotDyn[a].tlift - ey * 0.5), -16, 16); slotDyn[b].tlift = clamp(Math.round(slotDyn[b].tlift + ey * 0.5), -16, 16); }
      }
    }
    updateDecos(dt);
    return nSleep;
  }
  function startRoll(h) {
    const i = h.slot, s = SLOTS[i];
    const opts = s.pair >= 0 ? ['sleepSide', 'sleepFront'] : ['sleepSide', 'sleepBack', 'sleepFront'];
    const choices = opts.filter(p => p !== h.spose);
    h.spose = pick(choices.length ? choices : opts);
    if (s.pair < 0 && Math.random() < 0.5) h.sdir = -h.sdir;
    h.rollSpin = Math.random() < 0.5 ? -1 : 1;
    const q = slotDyn[i];
    q.tdx = clamp(Math.round(q.tdx + rand(-12, 12)), -18, 18); q.trot = Math.round(rand(-0.14, 0.14) * 100) / 100; q.tlift = Math.round(rand(-6, 3));
    const near = new Set([...s.sup, ...s.above]);
    for (let j = 0; j < SLOTS.length; j++) if (j !== i && SLOTS[j].row === s.row && Math.abs(SLOTS[j].dx - s.dx) < 140) near.add(j);
    for (const j of near) { const qj = slotDyn[j]; qj.tdx = clamp(Math.round(qj.tdx + rand(-5, 5)), -18, 18); qj.trot = Math.round(clamp(qj.trot + rand(-0.05, 0.05), -0.16, 0.16) * 100) / 100; }
    h.rollDone = false;
    setState(h, 'roll', 1.5);
  }

  // ---------------------------------------------------------------- where the hamsters touch: crushed fur, crease shadow
  // 2D affine matrices [a b c d e f]: X = a x + c y + e, Y = b x + d y + f
  const mInv = M => { const [a, b, c, d, e, f] = M; const det = a * d - b * c; return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]; };
  const mMul = (M, N) => [M[0] * N[0] + M[2] * N[1], M[1] * N[0] + M[3] * N[1], M[0] * N[2] + M[2] * N[3], M[1] * N[2] + M[3] * N[3], M[0] * N[4] + M[2] * N[5] + M[4], M[1] * N[4] + M[3] * N[5] + M[5]];
  // sprite px -> design px for a hamster lying still in its slot (no breathing)
  function restMatrix(h) {
    const i = h.slot, s = SLOTS[i], q = slotDyn[i], m = SPR(h, h.spose);
    const d = DANGO.d + s.dd, x = DANGO.x + s.dx + q.tdx, fy = groundY(d) - (slotLiftT[i] + q.tlift);
    const rot = s.rot + q.trot, sc = dScale(d) * HB * h.size * 1.06, flip = h.sdir > 0 ? -1 : 1;
    const fx = (m.bbox[0] + m.bbox[2]) / 2, c = Math.cos(rot), sn = Math.sin(rot);
    const ax = sc * flip * h.wsxT, ay = sc * h.wsyT;
    const a = c * ax, b = sn * ax, cc = -sn * ay, dd = c * ay;
    return [a, b, cc, dd, x - a * fx - cc * m.footY, fy - b * fx - dd * m.footY];
  }
  function noseRest(h) {
    const m = SPR(h, h.spose), a = m && m.anchors.nose; if (!a || !(a.vis || h.spose === 'sleepSide')) return null;
    const M = restMatrix(h); return [M[0] * a.x + M[2] * a.y + M[4], M[1] * a.x + M[3] * a.y + M[5]];
  }
  function polyIn(h, M) {
    const P = SPR(h, h.spose).poly, n = P.length / 5;
    const xs = new Float32Array(n), ys = new Float32Array(n), cs = [];
    for (let i = 0; i < n; i++) { const x = P[i * 5], y = P[i * 5 + 1]; xs[i] = M[0] * x + M[2] * y + M[4]; ys[i] = M[1] * x + M[3] * y + M[5]; cs.push([P[i * 5 + 2], P[i * 5 + 3], P[i * 5 + 4]]); }
    return { xs, ys, cs, n };
  }
  function inPoly(P, x, y) {
    let c = false;
    for (let i = 0, j = P.n - 1; i < P.n; j = i++) if (((P.ys[i] > y) !== (P.ys[j] > y)) && (x < (P.xs[j] - P.xs[i]) * (y - P.ys[i]) / (P.ys[j] - P.ys[i]) + P.xs[i])) c = !c;
    return c;
  }
  function nearestCol(P, x, y) { let bi = 0, bd = 1e9; for (let i = 0; i < P.n; i++) { const d = (P.xs[i] - x) ** 2 + (P.ys[i] - y) ** 2; if (d < bd) { bd = d; bi = i; } } return P.cs[bi]; }
  function fillPoly(x, P) { x.beginPath(); x.moveTo(P.xs[0], P.ys[0]); for (let i = 1; i < P.n; i++) x.lineTo(P.xs[i], P.ys[i]); x.closePath(); x.fill(); }
  function colStr(c, k, add, a) { return 'rgba(' + (clamp(c[0] * k + add, 0, 255) | 0) + ',' + (clamp(c[1] * k + add, 0, 255) | 0) + ',' + (clamp(c[2] * k + add, 0, 255) | 0) + ',' + a.toFixed(3) + ')'; }
  const DECO_PAD = 40, DECO_RES = 0.75;
  function dangoMembers() { return hams.filter(h => h.slot >= 0 && slotOwner[h.slot] === h && SLEEPING[h.state]); }
  function slotKey(h) { return h.id + h.spose + h.sdir + ':' + restMatrix(h).map((v, k) => k < 4 ? Math.round(v * 400) : Math.round(v * 2)).join(','); }
  function updateDecos(dt) {
    const mem = dangoMembers(), keys = new Map();
    for (const h of mem) keys.set(h, slotKey(h));
    let cand = null;
    for (const h of hams) {
      if (!keys.has(h)) { h.decoK = Math.max(0, h.decoK - dt * 6); h.decoSig = ''; continue; }
      const sx = SLOTS[h.slot];
      let sig = keys.get(h);
      for (const o of mem) if (o !== h && Math.abs(SLOTS[o.slot].dx - sx.dx) < 280 && Math.abs(SLOTS[o.slot].lift - sx.lift) < 170) sig += '|' + keys.get(o);
      if (sig !== h.decoSig) { h.decoSig = sig; h.decoStable = 0; } else h.decoStable += dt;
      if (h.deco && h.deco.sig === sig) h.decoK = Math.min(1, h.decoK + dt * 1.4);
      else {
        h.decoK = Math.max(0, h.decoK - dt * 4);
        if (h.decoK <= 0 && h.decoStable > 0.7 && h.state !== 'roll' && (!cand || h.decoStable > cand.decoStable)) cand = h;
      }
    }
    if (cand) buildDeco(cand, mem);
  }
  function buildDeco(A, mem) {
    const t0 = performance.now();
    buildDeco2(A, mem);
    prof.deco = Math.max(prof.deco || 0, performance.now() - t0); prof.decoN = (prof.decoN || 0) + 1;
  }
  function buildDeco2(A, mem) {
    const m = SPR(A, A.spose);
    const deco = { sig: A.decoSig, pose: A.spose, under: null, over: null, x0: -DECO_PAD, y0: -DECO_PAD, w: m.w + DECO_PAD * 2, h: m.h + DECO_PAD * 2 };
    A.deco = deco;
    if (!m.poly) return;
    const MAi = mInv(restMatrix(A)), zA = dangoZ(A.slot);
    const own = polyIn(A, [1, 0, 0, 1, 0, 0]);
    const others = mem.filter(o => o !== A).map(o => ({ h: o, z: dangoZ(o.slot), P: polyIn(o, mMul(MAi, restMatrix(o))) }));
    const behind = others.filter(o => o.z < zA);
    const N = own.n;
    let cx = 0, cy = 0; for (let i = 0; i < N; i++) { cx += own.xs[i]; cy += own.ys[i]; } cx /= N; cy /= N;
    const nx = new Float32Array(N), ny = new Float32Array(N), tx = new Float32Array(N), ty = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const i0 = (i - 1 + N) % N, i1 = (i + 1) % N;
      let ux = own.xs[i1] - own.xs[i0], uy = own.ys[i1] - own.ys[i0]; const l = Math.hypot(ux, uy) || 1; ux /= l; uy /= l;
      let ax = uy, ay = -ux; if (ax * (own.xs[i] - cx) + ay * (own.ys[i] - cy) < 0) { ax = -ax; ay = -ay; }
      nx[i] = ax; ny[i] = ay; tx[i] = ux; ty[i] = uy;
    }
    // edge points of A that lie over a hamster behind it
    const hit = new Array(N).fill(null);
    for (let i = 0; i < N; i++) {
      const qx = own.xs[i] + nx[i] * 6, qy = own.ys[i] + ny[i] * 6;
      let best = null; for (const o of behind) if ((!best || o.z > best.z) && inPoly(o.P, qx, qy)) best = o;
      hit[i] = best;
    }
    // drop single stray points
    for (let i = 0; i < N; i++) if (hit[i] && !hit[(i + 1) % N] && !hit[(i - 1 + N) % N]) hit[i] = null;
    if (!hit.some(Boolean)) return;
    const mk = () => { const c = document.createElement('canvas'); c.width = Math.ceil(deco.w * DECO_RES); c.height = Math.ceil(deco.h * DECO_RES); const x = c.getContext('2d'); x.setTransform(DECO_RES, 0, 0, DECO_RES, DECO_PAD * DECO_RES, DECO_PAD * DECO_RES); x.lineCap = 'round'; x.lineJoin = 'round'; return [c, x]; };
    const blit = (dst, src) => { dst.save(); dst.setTransform(1, 0, 0, 1, 0, 0); dst.drawImage(src, 0, 0); dst.restore(); };
    const runsOf = (pred) => { const runs = []; let cur = null; let start = 0; while (start < N && pred(start)) start++; for (let k = 1; k <= N; k++) { const i = (start + k) % N; if (pred(i)) { if (!cur) { cur = []; runs.push(cur); } cur.push(i); } else cur = null; } return runs; };
    const strokeRun = (x, run, off) => { x.beginPath(); run.forEach((i, k) => { const px = own.xs[i] + nx[i] * off, py = own.ys[i] + ny[i] * off; k ? x.lineTo(px, py) : x.moveTo(px, py); }); x.stroke(); };
    const [under, ux] = mk(), [over, ox] = mk();
    const groups = new Map();
    for (let i = 0; i < N; i++) if (hit[i]) { if (!groups.has(hit[i])) groups.set(hit[i], []); groups.get(hit[i]).push(i); }
    for (const [o, idx] of groups) {
      const [tc, t] = mk();
      // B's fur pressed flat and combed along the contact: smoother, a little glossy
      for (const i of idx) {
        const col = nearestCol(o.P, own.xs[i], own.ys[i]);
        const sg = (i % 2 ? 1 : -1);
        for (let k = 0; k < 6; k++) {
          const off = rand(1.5, 17), al = rand(-4, 4), L = rand(8, 16) * (1 - off / 26);
          const x0 = own.xs[i] + nx[i] * off + tx[i] * al, y0 = own.ys[i] + ny[i] * off + ty[i] * al;
          const dx = tx[i] * sg + nx[i] * 0.25, dy = ty[i] * sg + ny[i] * 0.25;
          t.lineWidth = rand(1.0, 1.7);
          t.strokeStyle = k < 4 ? colStr(col, rand(1.08, 1.2), 12, 0.5) : colStr(col, 0.72, 0, 0.45);
          t.beginPath(); t.moveTo(x0, y0); t.quadraticCurveTo(x0 + dx * L * 0.5 - nx[i] * 1.2, y0 + dy * L * 0.5 - ny[i] * 1.2, x0 + dx * L, y0 + dy * L); t.stroke();
        }
      }
      // the crease: soft shadow where A presses into B
      for (const run of runsOf(i => hit[i] === o)) {
        for (const [w, a] of [[30, 0.07], [18, 0.12], [9, 0.2], [4, 0.32], [1.8, 0.45]]) { t.strokeStyle = 'rgba(36,24,16,' + a + ')'; t.lineWidth = w; strokeRun(t, run, 1); }
      }
      // only on B, and not on anything lying between B and A
      t.save(); t.globalCompositeOperation = 'destination-in'; t.fillStyle = '#000'; fillPoly(t, o.P); t.restore();
      t.save(); t.globalCompositeOperation = 'destination-out'; t.fillStyle = '#000'; for (const c of others) if (c.z > o.z && c.z < zA) fillPoly(t, c.P); t.restore();
      blit(ux, tc);
    }
    // A's own edge is shaded where it lies against the others
    {
      const [tc, t] = mk();
      for (const run of runsOf(i => !!hit[i])) for (const [w, a, inset] of [[30, 0.09, 12], [16, 0.13, 7], [7, 0.17, 3]]) { t.strokeStyle = 'rgba(36,24,16,' + a + ')'; t.lineWidth = w; strokeRun(t, run, -inset); }
      t.save(); t.globalCompositeOperation = 'destination-in'; t.fillStyle = '#000'; fillPoly(t, own); t.restore();
      blit(ox, tc);
    }
    // tufts of A's fur spilling over onto B and lying flat on it (clumped, thinning out at the ends)
    const runPos = new Float32Array(N).fill(0);
    for (const run of runsOf(i => !!hit[i])) run.forEach((i, k) => { runPos[i] = Math.min(1, Math.min(k + 1, run.length - k) / 4); });
    for (let i = 0; i < N; i++) {
      if (!hit[i]) continue;
      const col = own.cs[i];
      const clumpN = Math.round((4 + 9 * (0.5 + 0.5 * Math.sin(i * 1.7 + A.id * 2.3) * Math.sin(i * 0.53 + A.id))) * runPos[i]);
      for (let k = 0; k < clumpN; k++) {
        const sg = Math.random() < 0.5 ? -1 : 1, st = rand(1, 9), al = rand(-3.5, 3.5), L = rand(10, 21);
        const x0 = own.xs[i] - nx[i] * st + tx[i] * al, y0 = own.ys[i] - ny[i] * st + ty[i] * al;
        let dx = nx[i] * rand(0.5, 0.95) + tx[i] * sg * rand(0.25, 0.85), dy = ny[i] * rand(0.5, 0.95) + ty[i] * sg * rand(0.25, 0.85);
        const l = Math.hypot(dx, dy); dx /= l; dy /= l;
        const x1 = x0 + dx * L, y1 = y0 + dy * L, mx = x0 + dx * L * 0.5 + tx[i] * sg * 1.5, my = y0 + dy * L * 0.5 + ty[i] * sg * 1.5;
        ox.lineWidth = rand(1.2, 1.9);
        ox.strokeStyle = colStr(col, 0.8, 0, 0.9); ox.beginPath(); ox.moveTo(x0, y0); ox.quadraticCurveTo((x0 + mx) / 2, (y0 + my) / 2, mx, my); ox.stroke();
        ox.lineWidth *= 0.85;
        ox.strokeStyle = colStr(col, rand(1.0, 1.1), 6, 0.85); ox.beginPath(); ox.moveTo(mx, my); ox.quadraticCurveTo((mx + x1) / 2 + tx[i] * sg, (my + y1) / 2 + ty[i] * sg, x1, y1); ox.stroke();
      }
    }
    deco.under = under; deco.over = over;
  }

  // ---------------------------------------------------------------- day cycle
  function setPhase(p) { W.phase = p; W.phaseT = 0; }
  // at dusk/night nobody should still be heading for (or holding) a place in the pile
  function releaseStraySlots() {
    for (const h of hams) {
      if (inDango(h) || h.held) continue;
      if (h.sleepy) h.sleepy = false;
      if (h.slot >= 0) {
        if (slotOwner[h.slot] === h) slotOwner[h.slot] = null;
        h.slot = -1;
        if (h.state === 'climb') { h.lift = 0; h.rot = 0; }
        if (h.state === 'walk' || h.state === 'climb' || h.state === 'yawn') { h.next = null; h.mouth = 0; h.sx = 1; setState(h, 'idle', 0.5); }
      }
    }
    for (let i = 0; i < slotOwner.length; i++) { const o = slotOwner[i]; if (o && o.slot !== i) slotOwner[i] = null; }
  }
  function updatePhase(dt) {
    W.phaseT += dt;
    const nSleep = hams.filter(h => inDango(h) && h.state !== 'wake').length;
    switch (W.phase) {
      case 'night':
        W.sky = lerp(W.sky, 0, dt * 0.5); W.warm = lerp(W.warm, 0, dt * 0.5);
        releaseStraySlots();
        if (W.phaseT > (W.cycle === 0 ? 5 : 38)) { setPhase('dawn'); W.gatherNext = 1.0; }
        break;
      case 'dawn': {
        const k = clamp(W.phaseT / 24, 0, 1);
        W.sky = sstep(0, 1, k); W.warm = Math.sin(k * Math.PI) * 0.9;
        if (W.phaseT > W.gatherNext) {
          W.gatherNext += 2.4;
          const cand = hams.filter(h => !h.sleepy && h.slot < 0 && !h.held);
          if (cand.length) {
            // nearest to the nest first so the pile grows steadily
            cand.sort((a, b) => Math.abs(a.x - DANGO.x) - Math.abs(b.x - DANGO.x));
            const h = W.cycle === 0 && W.gatherNext < 6 ? cand[0] : pick(cand.slice(0, 3));
            h.sleepy = true; h.next = null;
            if (h.state === 'wheelRun') { h.inWheel = false; h.lift = 0; h.x = WHEEL.x - 130; h.d = WHEEL.d + 0.06; }
            h.seed = null; h.rot = 0; h.sitMode = null;
            setState(h, 'yawn', 1.4); setPose(h, 'walk'); Snd.yawn(pan(h.x));
          }
        }
        const total = hams.filter(h => !h.held).length;
        if ((nSleep >= total && nSleep >= 8) || (W.phaseT > 34 && nSleep >= 8) || W.phaseT > 44) { setPhase('sigh'); Snd.sigh(); }
        break;
      }
      case 'sigh': {
        W.sky = lerp(W.sky, 1, dt); W.warm = lerp(W.warm, 0.15, dt);
        // inhale for ~2 s (pile swells), then the big exhale fogs the whole glass
        W.sighK = sstep(0, 0.8, W.phaseT) * (1 - sstep(3.6, 4.6, W.phaseT));
        if (W.phaseT < 0.1) W.dangoPh = -Math.PI / 2 + 0.2;
        if (W.bloomT < 0 && W.phaseT > 2.15) { W.bloomT = 0; Snd.chime(); if (W.firstBloomAt < 0) W.firstBloomAt = W.t; }
        if (W.phaseT > 4.6) { setPhase('day'); W.sighK = 0; Snd.lullaby(); }
        break;
      }
      case 'day':
        W.sky = lerp(W.sky, 1, dt); W.warm = lerp(W.warm, 0, dt * 0.3);
        if (W.phaseT > 95) { setPhase('dusk'); W.wakeNext = 4; }
        break;
      case 'dusk': {
        const k = clamp(W.phaseT / 22, 0, 1);
        W.sky = 1 - sstep(0, 1, k); W.warm = Math.sin(k * Math.PI) * 0.95;
        if (W.phaseT > W.wakeNext) {
          W.wakeNext += 2.0;
          // top of the pile wakes first
          const cand = hams.filter(h => inDango(h) && h.state === 'sleep').sort((a, b) => SLOTS[b.slot].row - SLOTS[a.slot].row);
          const top = cand.filter(h => SLOTS[h.slot].row === (cand[0] ? SLOTS[cand[0].slot].row : 0));
          if (top.length) { const h = pick(top); setState(h, 'wake', 2); Snd.squeak(0.95, 0.03, pan(h.x)); }
        }
        releaseStraySlots();
        if (W.phaseT > 24 && !hams.some(h => inDango(h))) { setPhase('night'); W.cycle++; W.bloomT = -1; }
        break;
      }
    }
  }

  // ---------------------------------------------------------------- fog on the glass (CPU field -> alpha mask)
  const FW = 300, FH = 144; // cells over the glass rect
  const fog = new Float32Array(FW * FH), fogNoise = new Float32Array(FW * FH);
  for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) fogNoise[j * FW + i] = 0.75 + 0.25 * Math.sin(i * 0.21 + Math.sin(j * 0.13) * 2) * Math.sin(j * 0.17 + Math.sin(i * 0.07) * 3) + (Math.random() - 0.5) * 0.12;
  const cellW = (GL.x1 - GL.x0) / FW, cellH = (GL.y1 - GL.y0) / FH;
  let fogMaskC, fogMaskX, fogImg, fogCompC, fogCompX, blurC, blurX, blur2C, blur2X, speckC;
  let fogAny = 0;
  function setupFogCanvases() {
    if (!fogMaskC) {
      fogMaskC = document.createElement('canvas'); fogMaskC.width = FW; fogMaskC.height = FH; fogMaskX = fogMaskC.getContext('2d');
      fogImg = fogMaskX.createImageData(FW, FH);
      for (let i = 0; i < FW * FH; i++) { fogImg.data[i * 4] = 255; fogImg.data[i * 4 + 1] = 255; fogImg.data[i * 4 + 2] = 255; }
      fogCompC = document.createElement('canvas'); fogCompX = fogCompC.getContext('2d');
      blurC = document.createElement('canvas'); blurX = blurC.getContext('2d');
      blur2C = document.createElement('canvas'); blur2X = blur2C.getContext('2d');
      speckC = document.createElement('canvas');
    }
    const gw = (GL.x1 - GL.x0) * SC * DPR, gh = (GL.y1 - GL.y0) * SC * DPR;
    fogCompC.width = Math.max(64, Math.round(gw / 2.2)); fogCompC.height = Math.max(32, Math.round(gh / 2.2));
    blurC.width = Math.max(32, Math.round(gw / 6)); blurC.height = Math.max(16, Math.round(gh / 6));
    blur2C.width = Math.max(16, Math.round(gw / 16)); blur2C.height = Math.max(8, Math.round(gh / 16));
    speckC.width = fogCompC.width; speckC.height = fogCompC.height;
    const sx = speckC.getContext('2d');
    // very fine condensation grain + a few bigger beads
    for (let i = 0; i < speckC.width * speckC.height / 10; i++) {
      sx.fillStyle = 'rgba(255,255,255,' + (0.05 + Math.random() * 0.1).toFixed(3) + ')';
      sx.fillRect(Math.random() * speckC.width, Math.random() * speckC.height, 0.7, 0.7);
    }
    for (let i = 0; i < speckC.width * speckC.height / 900; i++) {
      const x = Math.random() * speckC.width, y = Math.random() * speckC.height, r = 0.6 + Math.random() * 1.1;
      sx.fillStyle = 'rgba(120,130,140,0.18)'; sx.beginPath(); sx.arc(x + 0.3, y + 0.4, r, 0, 7); sx.fill();
      sx.fillStyle = 'rgba(255,255,255,0.5)'; sx.beginPath(); sx.arc(x - 0.2, y - 0.2, r * 0.6, 0, 7); sx.fill();
    }
  }
  function fogCell(x, y) { return [Math.floor((x - GL.x0) / cellW), Math.floor((y - GL.y0) / cellH)]; }
  function fogAt(x, y) { const [i, j] = fogCell(x, y); if (i < 0 || j < 0 || i >= FW || j >= FH) return 0; return fog[j * FW + i]; }
  function fogPuff(x, y, r, a) {
    const [ci, cj] = fogCell(x, y); const ri = Math.ceil(r / cellW) + 1, rj = Math.ceil(r / cellH) + 1;
    for (let j = Math.max(0, cj - rj); j < Math.min(FH, cj + rj); j++) for (let i = Math.max(0, ci - ri); i < Math.min(FW, ci + ri); i++) {
      const dx = (i - ci) * cellW, dy = (j - cj) * cellH * 1.25; const dd = Math.hypot(dx, dy) / r;
      if (dd >= 1) continue;
      const k = (1 - dd * dd) * (1 - dd * dd) * a * fogNoise[j * FW + i];
      const v = fog[j * FW + i]; fog[j * FW + i] = Math.min(0.95, v + k * (1 - v));
    }
    fogAny = 1;
  }
  function fogWipe(x0, y0, x1, y1, r, strength) {
    const minx = Math.min(x0, x1) - r, maxx = Math.max(x0, x1) + r, miny = Math.min(y0, y1) - r, maxy = Math.max(y0, y1) + r;
    const [i0, j0] = fogCell(minx, miny), [i1, j1] = fogCell(maxx, maxy);
    const vx = x1 - x0, vy = y1 - y0, L2 = vx * vx + vy * vy || 1e-6;
    let removed = 0;
    for (let j = Math.max(0, j0); j <= Math.min(FH - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(FW - 1, i1); i++) {
      const px = GL.x0 + (i + 0.5) * cellW, py = GL.y0 + (j + 0.5) * cellH;
      let t = ((px - x0) * vx + (py - y0) * vy) / L2; t = clamp(t, 0, 1);
      const dd = Math.hypot(px - (x0 + vx * t), py - (y0 + vy * t)) / r;
      if (dd >= 1) continue;
      const k = idx => idx;
      const v = fog[j * FW + i]; const nv = v * lerp(1 - (strength || 1), 1, sstep(0.55, 1, dd));
      removed += v - nv; fog[j * FW + i] = nv;
    }
    return removed;
  }
  function updateFog(dt) {
    // bloom: the exhale front spreads over the whole glass
    if (W.bloomT >= 0 && W.bloomT < 6) {
      W.bloomT += dt;
      const R = 40 + 520 * W.bloomT * W.bloomT * 0.5 + 220 * W.bloomT;
      const cx = DANGO.x, cy = groundY(DANGO.d) - 130;
      for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
        const px = GL.x0 + (i + 0.5) * cellW, py = GL.y0 + (j + 0.5) * cellH;
        const n = fogNoise[j * FW + i];
        const dd = Math.hypot(px - cx, (py - cy) * 1.15) - R * (0.85 + 0.3 * n);
        if (dd < 0) { const v = fog[j * FW + i]; const target = 0.86 * (0.88 + 0.12 * n); fog[j * FW + i] = v + (target - v) * Math.min(1, dt * 5); }
        else if (dd < 90) { const v = fog[j * FW + i]; fog[j * FW + i] = v + (0.5 * (1 - dd / 90) - v) * Math.min(1, dt * 3) * (v < 0.5 ? 1 : 0); }
      }
      fogAny = 1;
      if (W.bloomT >= 6) W.bloomDone = true;
    }
    if (!fogAny) return;
    // evaporation: slow after the bloom, faster at dusk/night
    let rate = W.phase === 'day' ? lerp(0.012, 0.03, clamp(W.phaseT / 80, 0, 1)) : W.phase === 'sigh' ? 0.0 : W.phase === 'dusk' ? 0.12 : W.phase === 'night' ? 0.25 : 0.35;
    if (W.bloomT >= 0 && W.bloomT < 6) rate = 0;
    const mul = Math.exp(-rate * dt), sub = rate * dt * 0.02;
    let mx = 0;
    for (let i = 0; i < fog.length; i++) { let v = fog[i] * mul - sub; if (v < 0.002) v = 0; fog[i] = v; if (v > mx) mx = v; }
    fogAny = mx > 0.004 ? 1 : 0;
    // droplets form where the fog is thick, then slide down leaving clear trails
    if (W.phase === 'day' && Math.random() < dt * 0.4) {
      const x = rand(GL.x0 + 30, GL.x1 - 30), y = rand(GL.y0 + 30, GL.y1 - 200);
      if (fogAt(x, y) > 0.6) drops.push({ x, y, r: rand(2.5, 5), wait: rand(0.5, 2.5), vy: 0, life: 0 });
    }
  }
  function updateDrops(dt) {
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i]; d.life += dt;
      if (d.wait > 0) { d.wait -= dt; d.vy = 0; if (d.wait <= 0) d.slide = rand(0.15, 0.6); }
      else { d.slide -= dt; d.vy = lerp(d.vy, 90 + d.r * 25, dt * 6); const y0 = d.y; d.y += d.vy * dt; d.x += Math.sin(d.y * 0.05) * 0.2; fogWipe(d.x, y0, d.x, d.y, d.r * 2.2, 0.95); if (d.slide < 0) d.wait = rand(0.3, 2.2); }
      if (d.y > GL.y1 - 10 || d.life > 30) drops.splice(i, 1);
    }
    if (drops.length > 40) drops.splice(0, drops.length - 40);
  }
  function drawFog() {
    if (!fogAny) return;
    // upload mask
    const D = fogImg.data;
    for (let i = 0; i < fog.length; i++) D[i * 4 + 3] = fog[i] * 255;
    fogMaskX.putImageData(fogImg, 0, 0);
    // blurred copy of the scene behind the glass
    const gx = (OX + GL.x0 * SC) * DPR, gy = (OY + GL.y0 * SC) * DPR, gw = (GL.x1 - GL.x0) * SC * DPR, gh = (GL.y1 - GL.y0) * SC * DPR;
    blurX.imageSmoothingQuality = 'high'; blurX.drawImage(cvs, gx, gy, gw, gh, 0, 0, blurC.width, blurC.height);
    blur2X.imageSmoothingQuality = 'high'; blur2X.drawImage(blurC, 0, 0, blur2C.width, blur2C.height);
    const fx = fogCompX; const w = fogCompC.width, h = fogCompC.height;
    fx.globalCompositeOperation = 'copy'; fx.imageSmoothingQuality = 'high';
    fx.drawImage(blur2C, 0, 0, w, h);
    fx.globalCompositeOperation = 'source-over';
    fx.fillStyle = 'rgba(238,241,243,0.56)'; fx.fillRect(0, 0, w, h);
    fx.drawImage(speckC, 0, 0);
    fx.globalCompositeOperation = 'destination-in';
    fx.drawImage(fogMaskC, 0, 0, w, h);
    fx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(fogCompC, gx, gy, gw, gh);
    ctx.restore();
  }
  function drawDrops() {
    for (const d of drops) {
      const g = ctx.createRadialGradient(d.x - d.r * 0.3, d.y - d.r * 0.4, 0, d.x, d.y, d.r * 1.2);
      g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(0.35, 'rgba(230,240,245,0.25)'); g.addColorStop(0.8, 'rgba(60,70,80,0.25)'); g.addColorStop(1, 'rgba(60,70,80,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r, d.r * 1.15, 0, 0, TAU); ctx.fill();
    }
  }

  // ---------------------------------------------------------------- misc world objects
  function bottleBubble() { parts.push({ type: 'bubble', x: BOTTLE.x + 60 + rand(-8, 8), y: BOTTLE.y + 270, vy: -rand(60, 110), r: rand(2.5, 6), life: 0 }); Snd.blup(pan(BOTTLE.x)); }
  function kickBedding(x, d, n) {
    const gy = groundY(d);
    for (let i = 0; i < n; i++) parts.push({ type: 'bit', x: x + rand(-25, 25), y: gy - 2, vx: rand(-120, 120), vy: -rand(80, 260), r: rand(2, 4.5), life: 0, gy, rot: rand(0, 6), c: pick(['#f4eee0', '#ebe1cc', '#f8f4ea']) });
  }
  function dropSeed(x, d) {
    if (seeds.length >= 6) seeds.shift();
    seeds.push({ x, d, lift: groundY(d) - 40 < 0 ? 300 : 260, vy: 0, state: 'fall', rot: rand(0, 6), claimed: null, t: 0 });
  }
  function updateMisc(dt) {
    // wheel
    W.wheelV *= Math.pow(hams.some(h => h.state === 'wheelRun') ? 1 : 0.4, dt);
    W.wheelA += W.wheelV * dt;
    // seeds
    for (const s of seeds) {
      s.t += dt;
      if (s.state === 'fall') { s.vy += 2200 * dt; s.lift -= s.vy * dt; s.rot += dt * 8; if (s.lift <= 0) { s.lift = 0; if (s.vy > 250) { s.vy = -s.vy * 0.3; Snd.seed(pan(s.x)); } else { s.state = 'ground'; s.vy = 0; } } }
      if (s.claimed && !hams.includes(s.claimed)) s.claimed = null;
      if (s.claimed && s.claimed.target !== s) s.claimed = null;
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life += dt;
      if (p.type === 'bubble') { p.y += p.vy * dt; p.x += Math.sin(p.life * 12) * 0.3; if (p.y < BOTTLE.y + 112) parts.splice(i, 1); }
      else if (p.type === 'bit') { p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += dt * 5; if (p.y > p.gy) { p.y = p.gy; p.vx *= 0.5; p.vy = -p.vy * 0.2; if (Math.abs(p.vy) < 30) p.dead = true; } if (p.dead || p.life > 3) parts.splice(i, 1); }
    }
    for (let i = ripples.length - 1; i >= 0; i--) { ripples[i].t += dt; if (ripples[i].t > 0.6) ripples.splice(i, 1); }
    // snow outside the window
    if (snow.length < 70) snow.push({ x: rand(WIN.x0 - 40, WIN.x1), y: WIN.y0 - 10, vy: rand(18, 40), sway: rand(0, 6), r: rand(1.2, 3.2) });
    for (let i = snow.length - 1; i >= 0; i--) { const s = snow[i]; s.y += s.vy * dt; s.sway += dt; s.x += Math.sin(s.sway) * 10 * dt + 6 * dt; if (s.y > WIN.y1 + 5) snow.splice(i, 1); }
    // dust motes in the sunbeam
    const beam = sunBeamK();
    if (beam > 0.05 && motes.length < 60) motes.push({ x: rand(500, 1300), y: rand(150, 850), vx: rand(-6, 6), vy: rand(-4, 4), ph: rand(0, 6), r: rand(0.8, 2) });
    for (let i = motes.length - 1; i >= 0; i--) { const m = motes[i]; m.ph += dt; m.x += (m.vx + Math.sin(m.ph * 0.7) * 4) * dt; m.y += (m.vy + Math.cos(m.ph * 0.5) * 3) * dt; if (beam < 0.05 && Math.random() < dt) motes.splice(i, 1); }
    // birds passing outside (day)
    if (W.sky > 0.6 && Math.random() < dt * 0.06) { birds.push({ x: WIN.x0 - 30, y: rand(WIN.y0 + 40, WIN.y0 + 250), vx: rand(110, 170), ph: 0 }); Snd.bird(0.6); }
    for (let i = birds.length - 1; i >= 0; i--) { const b = birds[i]; b.x += b.vx * dt; b.ph += dt * 14; b.y += Math.sin(b.ph * 0.3) * 0.4; if (b.x > WIN.x1 + 40) birds.splice(i, 1); }
    if (W.sky > 0.3 && W.sky < 0.98 && W.phase === 'dawn' && Math.random() < dt * 0.4) Snd.bird(0.5);
    if (W.phase === 'day' && Math.random() < dt * 0.12) Snd.bird(0.5);
    Snd.setRoom && Snd.setRoom(0.012 + 0.01 * (1 - W.sky));
  }

  // ---------------------------------------------------------------- drawing: scenery
  function mixC(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  const css = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a == null ? 1 : a) + ')';
  function drawSky() {
    const s = W.sky, w = W.warm;
    const top = mixC(mixC([14, 24, 52], [120, 176, 226], s), [104, 120, 176], w * 0.6);
    const bot = mixC(mixC([34, 52, 92], [210, 232, 247], s), [250, 176, 132], w);
    ctx.save(); ctx.beginPath(); ctx.rect(WIN.x0, WIN.y0, WIN.x1 - WIN.x0, WIN.y1 - WIN.y0); ctx.clip();
    let g = ctx.createLinearGradient(0, WIN.y0, 0, WIN.y1); g.addColorStop(0, css(top)); g.addColorStop(1, css(bot));
    ctx.fillStyle = g; ctx.fillRect(WIN.x0, WIN.y0, WIN.x1 - WIN.x0, WIN.y1 - WIN.y0);
    // stars + moon at night
    if (s < 0.6) {
      const a = 1 - s / 0.6;
      for (let i = 0; i < 26; i++) { const x = WIN.x0 + ((i * 97) % 430), y = WIN.y0 + ((i * 53) % 220); ctx.fillStyle = 'rgba(255,255,240,' + (a * (0.4 + 0.4 * Math.sin(W.t * 2 + i))).toFixed(3) + ')'; ctx.fillRect(x, y, 2, 2); }
      ctx.fillStyle = 'rgba(255,250,225,' + a + ')'; ctx.beginPath(); ctx.arc(WIN.x0 + 110, WIN.y0 + 90, 26, 0, TAU); ctx.fill();
      ctx.fillStyle = css(top, a); ctx.beginPath(); ctx.arc(WIN.x0 + 122, WIN.y0 + 82, 24, 0, TAU); ctx.fill();
    }
    // sunrise glow
    if (w > 0.02) { g = ctx.createRadialGradient(WIN.x1 - 60, WIN.y1 - 40, 0, WIN.x1 - 60, WIN.y1 - 40, 260); g.addColorStop(0, 'rgba(255,220,160,' + (w * 0.9) + ')'); g.addColorStop(1, 'rgba(255,200,150,0)'); ctx.fillStyle = g; ctx.fillRect(WIN.x0, WIN.y0, 440, 410); }
    // neighbourhood under snow: roofs and a bare tree
    const hill = mixC([40, 48, 70], [236, 240, 246], s);
    const roofC = mixC([30, 34, 50], [140, 120, 120], s);
    ctx.fillStyle = css(mixC([50, 56, 80], [190, 200, 214], s));
    ctx.beginPath(); ctx.moveTo(WIN.x0, WIN.y1 - 95); ctx.lineTo(WIN.x0 + 70, WIN.y1 - 150); ctx.lineTo(WIN.x0 + 150, WIN.y1 - 100); ctx.lineTo(WIN.x0 + 150, WIN.y1); ctx.lineTo(WIN.x0, WIN.y1); ctx.fill();
    ctx.fillStyle = css(roofC); ctx.beginPath(); ctx.moveTo(WIN.x0 + 230, WIN.y1 - 120); ctx.lineTo(WIN.x0 + 300, WIN.y1 - 170); ctx.lineTo(WIN.x0 + 380, WIN.y1 - 120); ctx.closePath(); ctx.fill();
    ctx.fillStyle = css(mixC([60, 60, 80], [228, 222, 214], s)); ctx.fillRect(WIN.x0 + 240, WIN.y1 - 122, 130, 122);
    ctx.fillStyle = css(mixC([200, 210, 230], [255, 255, 255], s)); ctx.beginPath(); ctx.moveTo(WIN.x0 + 226, WIN.y1 - 118); ctx.lineTo(WIN.x0 + 300, WIN.y1 - 172); ctx.lineTo(WIN.x0 + 384, WIN.y1 - 118); ctx.lineTo(WIN.x0 + 372, WIN.y1 - 112); ctx.lineTo(WIN.x0 + 300, WIN.y1 - 160); ctx.lineTo(WIN.x0 + 238, WIN.y1 - 112); ctx.closePath(); ctx.fill();
    // lit window of the neighbour at night
    ctx.fillStyle = css(mixC([255, 214, 140], [150, 170, 190], s)); ctx.fillRect(WIN.x0 + 270, WIN.y1 - 95, 26, 22); ctx.fillRect(WIN.x0 + 318, WIN.y1 - 95, 26, 22);
    ctx.fillStyle = css(hill); ctx.beginPath(); ctx.moveTo(WIN.x0, WIN.y1 - 40); ctx.quadraticCurveTo(WIN.x0 + 220, WIN.y1 - 75, WIN.x1, WIN.y1 - 45); ctx.lineTo(WIN.x1, WIN.y1); ctx.lineTo(WIN.x0, WIN.y1); ctx.fill();
    ctx.strokeStyle = css(mixC([25, 28, 40], [110, 95, 85], s)); ctx.lineCap = 'round';
    const tree = (x, y, a, L, wdt, dpt) => { if (dpt > 5) return; const x2 = x + Math.sin(a) * L, y2 = y - Math.cos(a) * L; ctx.lineWidth = wdt; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke(); tree(x2, y2, a - 0.45, L * 0.72, wdt * 0.65, dpt + 1); tree(x2, y2, a + 0.38, L * 0.7, wdt * 0.65, dpt + 1); };
    tree(WIN.x0 + 405, WIN.y1 - 40, 0.05, 70, 9, 0);
    // birds
    ctx.strokeStyle = css(mixC([30, 30, 40], [70, 70, 80], s)); ctx.lineWidth = 2;
    for (const b of birds) { const f = Math.sin(b.ph) * 5; ctx.beginPath(); ctx.moveTo(b.x - 9, b.y - f); ctx.quadraticCurveTo(b.x - 4, b.y - 3, b.x, b.y); ctx.quadraticCurveTo(b.x + 4, b.y - 3, b.x + 9, b.y - f); ctx.stroke(); }
    // snow
    ctx.fillStyle = css(mixC([200, 210, 235], [255, 255, 255], s), 0.9);
    for (const f of snow) { ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  const LAMP = { x: 494, y: 300 };
  function drawLamp() {
    // mushroom-shaped night light on the shelf; glows when the room is dark
    const on = clamp(1 - W.sky * 1.15, 0, 1);
    const x = LAMP.x, y = LAMP.y;
    ctx.save();
    let g = ctx.createLinearGradient(x - 14, 0, x + 14, 0); g.addColorStop(0, '#e9dcc4'); g.addColorStop(0.5, '#fbf4e6'); g.addColorStop(1, '#d6c5a8');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 13, y); ctx.lineTo(x - 10, y - 34); ctx.lineTo(x + 10, y - 34); ctx.lineTo(x + 13, y); ctx.closePath(); ctx.fill();
    const lit = [255, 226, 170], off = [238, 214, 200];
    const c = mixC(off, lit, on);
    g = ctx.createRadialGradient(x - 8, y - 62, 4, x, y - 44, 46);
    g.addColorStop(0, css(mixC(c, [255, 252, 235], on * 0.8))); g.addColorStop(1, css(mixC([214, 170, 160], [255, 190, 120], on)));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 44, y - 32); ctx.bezierCurveTo(x - 46, y - 82, x + 46, y - 82, x + 44, y - 32); ctx.quadraticCurveTo(x, y - 24, x - 44, y - 32); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,' + (0.35 + 0.2 * (1 - on)) + ')';
    for (const [dx, dy, r] of [[-20, -56, 6], [4, -66, 5], [22, -50, 4.5], [-4, -46, 3.5]]) { ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  function sunBeamK() { return W.phase === 'day' ? sstep(0, 8, W.phaseT) * (1 - sstep(80, 95, W.phaseT)) : W.phase === 'sigh' ? 0.3 * W.sky : (W.phase === 'dawn' ? sstep(16, 26, W.phaseT) * 0.6 : W.phase === 'dusk' ? (1 - sstep(0, 10, W.phaseT)) * 0.5 : 0); }
  function drawWheel(part) {
    const cx = WHEEL.x, cy = WHEEL.cy, R = WHEEL.R;
    if (part === 'back') {
      // stand
      ctx.fillStyle = '#b9c7c9';
      ctx.beginPath(); ctx.moveTo(cx - 70, WHEEL.gy); ctx.lineTo(cx - 12, cy); ctx.lineTo(cx + 12, cy); ctx.lineTo(cx + 70, WHEEL.gy); ctx.lineTo(cx + 54, WHEEL.gy); ctx.lineTo(cx, cy + 30); ctx.lineTo(cx - 54, WHEEL.gy); ctx.closePath(); ctx.fill();
      const sg = ctx.createRadialGradient(cx, WHEEL.gy, 0, cx, WHEEL.gy, 120); sg.addColorStop(0, 'rgba(70,52,35,0.25)'); sg.addColorStop(1, 'rgba(70,52,35,0)');
      ctx.save(); ctx.translate(cx, WHEEL.gy); ctx.scale(1, 0.22); ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(0, 0, 120, 0, TAU); ctx.fill(); ctx.restore();
      // back plate (pale mint plastic) with ribs that turn
      let g = ctx.createRadialGradient(cx - 30, cy - 40, 10, cx, cy, R);
      g.addColorStop(0, '#d9f0e8'); g.addColorStop(1, '#a9d3c6');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy - 8, R, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(120,170,155,0.55)'; ctx.lineWidth = 5;
      for (let i = 0; i < 8; i++) { const a = W.wheelA + i / 8 * TAU; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 22, cy - 8 + Math.sin(a) * 22); ctx.lineTo(cx + Math.cos(a) * (R - 10), cy - 8 + Math.sin(a) * (R - 10)); ctx.stroke(); }
      ctx.fillStyle = '#e8f6f1'; ctx.beginPath(); ctx.arc(cx, cy - 8, 20, 0, TAU); ctx.fill();
      // running surface crescent (inside bottom)
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy + 8, R + 2, 0, TAU); ctx.arc(cx, cy - 8, R, 0, TAU, true); ctx.clip();
      ctx.fillStyle = '#8fbfb0'; ctx.fillRect(cx - R - 10, cy - R - 20, 2 * R + 20, 2 * R + 40);
      ctx.strokeStyle = 'rgba(80,130,115,0.5)'; ctx.lineWidth = 2;
      for (let i = 0; i < 40; i++) { const a = W.wheelA + i / 40 * TAU; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (R - 6), cy - 8 + Math.sin(a) * (R - 6)); ctx.lineTo(cx + Math.cos(a) * (R + 4), cy + 8 + Math.sin(a) * (R + 4)); ctx.stroke(); }
      ctx.restore();
    } else {
      // front rim
      ctx.strokeStyle = 'rgba(160,210,195,0.95)'; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.arc(cx, cy + 8, R + 2, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(cx, cy + 8, R + 4, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
    }
  }
  function drawSeedObj(s) {
    const sc = dScale(s.d) * 0.62, y = groundY(s.d) - s.lift;
    if (s.lift < 60) { ctx.fillStyle = 'rgba(70,52,35,0.22)'; ctx.beginPath(); ctx.ellipse(s.x, groundY(s.d) + 2, 12 * sc, 4 * sc, 0, 0, TAU); ctx.fill(); }
    ctx.save(); ctx.translate(s.x, y - 6 * sc); ctx.rotate(s.state === 'ground' ? 1.25 + (s.rot % 0.6) : s.rot); ctx.scale(sc, sc); ctx.drawImage(IMG.seed, -20, -20, 40, 40); ctx.restore();
  }

  // static layers pre-composed at screen resolution (rebuilt on resize)
  let bgCache = null, fgCache = null;
  function buildCaches() {
    if (!IMG.room) return;
    const mk = (draw) => { const c = document.createElement('canvas'); c.width = cvs.width; c.height = cvs.height; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.setTransform(DPR * SC, 0, 0, DPR * SC, DPR * OX, DPR * OY); draw(x); return c; };
    bgCache = mk(x => { x.drawImage(IMG.room, 0, 0, DW, DH); x.drawImage(IMG.tank_back, 0, 0, DW, DH); });
    fgCache = mk(x => { x.drawImage(IMG.tank_front, 0, 0, DW, DH); });
  }
  function blitCache(c) { if (!c) return; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(c, 0, 0); ctx.restore(); }
  function drawScene() {
    ctx.fillStyle = '#e9ddc8'; ctx.fillRect(-2000, -2000, DW + 4000, DH + 4000);
    ctx.fillStyle = '#b8966b'; ctx.fillRect(-2000, 950, DW + 4000, 2000);
    drawSky();
    blitCache(bgCache);
    drawLamp();
    // bottle (hangs at the back left)
    ctx.drawImage(IMG.bottle, BOTTLE.x, BOTTLE.y, BOTTLE.w, BOTTLE.h);
    for (const p of parts) if (p.type === 'bubble') { ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.stroke(); }
    // nest shadow + back of the nest
    // sun patch with the window cross on the bedding (under everything standing on it)
    const sb = sunBeamK();
    if (sb > 0.01) {
      ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.translate(640, 700); ctx.transform(1, 0, -0.6, 0.36, 0, 0);
      ctx.fillStyle = 'rgba(255,236,196,' + 0.2 * sb + ')';
      ctx.fillRect(0, 0, 200, 180); ctx.fillRect(214, 0, 200, 180); ctx.fillRect(0, 194, 200, 180); ctx.fillRect(214, 194, 200, 180);
      ctx.restore();
    }
    const ny = groundY(DANGO.d);
    const g = ctx.createRadialGradient(DANGO.x, ny + 10, 0, DANGO.x, ny + 10, 330);
    g.addColorStop(0, 'rgba(90,70,50,0.22)'); g.addColorStop(1, 'rgba(90,70,50,0)');
    ctx.save(); ctx.translate(DANGO.x, ny + 10); ctx.scale(1, 0.3); ctx.translate(-DANGO.x, -(ny + 10)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(DANGO.x, ny + 10, 330, 0, TAU); ctx.fill(); ctx.restore();
    ctx.drawImage(IMG.nest_back, DANGO.x - 350, ny - 200, 700, 220);
    // depth-sorted objects
    const list = [];
    list.push({ k: HOUSE.d, f: () => ctx.drawImage(IMG.house, HOUSE.x, HOUSE.y, HOUSE.w, HOUSE.h) });
    list.push({ k: WHEEL.d - 0.001, f: () => drawWheel('back') });
    list.push({ k: WHEEL.d + 0.002, f: () => drawWheel('front') });
    list.push({ k: DISH.d, f: () => ctx.drawImage(IMG.dish, DISH.x, DISH.y, DISH.w, DISH.h) });
    list.push({ k: DANGO.d + 0.045, f: () => ctx.drawImage(IMG.nest_front, DANGO.x - 350, ny - 150, 700, 220) });
    for (const s of seeds) list.push({ k: s.d - 0.0005, f: () => drawSeedObj(s) });
    for (const h of hams) {
      let k = h.d;
      if (h.held) k = 9;
      else if (h.state === 'wheelRun') k = WHEEL.d + 0.001;
      else if (h.slot >= 0 && (inDango(h) || h.state === 'climb')) k = DANGO.d + 0.001 + SLOTS[h.slot].row * 0.004 + SLOTS[h.slot].dd * 0.1 + (h.state === 'climb' ? 0.02 : 0);
      list.push({ k, f: () => drawHam(h) });
    }
    for (const p of parts) if (p.type === 'bit') list.push({ k: 2, f: () => { ctx.fillStyle = p.c; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.r, -p.r * 0.5, p.r * 2, p.r); ctx.restore(); } });
    list.sort((a, b) => a.k - b.k);
    for (const o of list) { if (o.k >= 9) continue; o.f(); }
    blitCache(fgCache);
    for (const o of list) if (o.k >= 9) o.f();
  }

  function drawLighting() {
    // time-of-day grading over everything
    const s = W.sky, w = W.warm;
    const tint = mixC(mixC([132, 128, 162], [255, 253, 249], s), [255, 214, 186], w * 0.55);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = css(tint); ctx.fillRect(0, 0, cvs.width, cvs.height);
    ctx.restore();
    ctx.save();
    // warm night lamp light from the left (off screen)
    if (s < 0.95) {
      ctx.globalCompositeOperation = 'screen';
      const g = ctx.createRadialGradient(LAMP.x, LAMP.y - 50, 10, LAMP.x, LAMP.y - 50, 1250);
      g.addColorStop(0, 'rgba(255,200,130,' + (0.75 * (1 - s)) + ')'); g.addColorStop(0.18, 'rgba(255,185,115,' + (0.36 * (1 - s)) + ')'); g.addColorStop(0.6, 'rgba(255,170,100,' + (0.14 * (1 - s)) + ')'); g.addColorStop(1, 'rgba(255,170,100,0)');
      ctx.fillStyle = g; ctx.fillRect(-2000, -2000, DW + 4000, DH + 4000);
    }
    // sunbeam through the window onto the bedding
    const b = sunBeamK();
    if (b > 0.01) {
      ctx.globalCompositeOperation = 'screen';
      const vx = -560, vy = 640;
      // the shaft of light: several nested layers so its edges are soft, not a hard line across the hamsters
      for (let k = 0; k < 4; k++) {
        const ins = k * 16;
        ctx.beginPath(); ctx.moveTo(WIN.x0 + 20 + ins, WIN.y0 + 30); ctx.lineTo(WIN.x1 - 10 - ins, WIN.y0 + 30); ctx.lineTo(WIN.x1 - 10 + vx - ins * 1.6, WIN.y1 + vy * 0.55); ctx.lineTo(WIN.x0 + 20 + vx + ins * 1.6, WIN.y1 + vy * 0.62); ctx.closePath();
        const g = ctx.createLinearGradient(WIN.x1, WIN.y0, WIN.x0 + vx, WIN.y1 + vy * 0.6);
        g.addColorStop(0, 'rgba(255,240,205,' + 0.065 * b + ')'); g.addColorStop(0.75, 'rgba(255,236,200,' + 0.03 * b + ')'); g.addColorStop(1, 'rgba(255,236,200,0)');
        ctx.fillStyle = g; ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      for (const m of motes) { const a = b * (0.35 + 0.35 * Math.sin(m.ph * 2)); ctx.fillStyle = 'rgba(255,250,230,' + a.toFixed(3) + ')'; ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, TAU); ctx.fill(); }
    }
    ctx.restore();
    // vignette
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    const vg = ctx.createRadialGradient(cvs.width / 2, cvs.height * 0.55, Math.min(cvs.width, cvs.height) * 0.45, cvs.width / 2, cvs.height * 0.55, Math.max(cvs.width, cvs.height) * 0.75);
    vg.addColorStop(0, 'rgba(40,25,10,0)'); vg.addColorStop(1, 'rgba(40,25,10,0.28)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, cvs.width, cvs.height); ctx.restore();
  }
  function drawGlass() {
    // faint reflections on the front glass
    ctx.save();
    ctx.beginPath(); ctx.rect(GL.x0, GL.y0, GL.x1 - GL.x0, GL.y1 - GL.y0); ctx.clip();
    ctx.globalCompositeOperation = 'screen';
    const streak = (x, w, a) => { const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,' + a + ')'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x + 120, GL.y0); ctx.lineTo(x + 120 + w, GL.y0); ctx.lineTo(x + w - 60, GL.y1); ctx.lineTo(x - 60, GL.y1); ctx.closePath(); ctx.fill(); };
    streak(170, 70, 0.06); streak(260, 26, 0.05); streak(1180, 110, 0.04);
    ctx.restore();
  }
  function drawUI() {
    for (const r of ripples) {
      const k = r.t / 0.6;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.5 * (1 - k)) + ')'; ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.beginPath(); ctx.arc(r.x, r.y, 14 + k * 46, 0, TAU); ctx.stroke();
    }
  }

  // ---------------------------------------------------------------- input
  const ptrs = new Map();
  function hitHam(x, y) {
    let best = null, bk = -1;
    for (const h of hams) {
      const m = SPR(h); if (!m) continue;
      const s = hamScale(h); const fy = footY(h);
      const hw = (m.bbox[2] - m.bbox[0]) * s * 0.5 + 18, hh = (m.footY - m.bbox[1]) * s;
      const cx = h.x, cy = fy - hh * 0.5;
      const dx = (x - cx) / hw, dy = (y - cy) / (hh * 0.5 + 18);
      if (dx * dx + dy * dy <= 1) {
        const k = inDango(h) ? DANGO.d + SLOTS[h.slot].row * 0.004 : h.d;
        if (k > bk) { bk = k; best = h; }
      }
    }
    return best;
  }
  function onDown(e) {
    e.preventDefault();
    Snd.init(); W.interacted = true;
    const [x, y] = toDesign(e.clientX, e.clientY);
    const p = { id: e.pointerId, x0: x, y0: y, x, y, t0: performance.now(), mode: null, ham: null, lastX: x, lastY: y };
    if (fogAt(x, y) > 0.3 && x > GL.x0 && x < GL.x1 && y > GL.y0 && y < GL.y1) { p.mode = 'fog'; p.ham = hitHam(x, y); fogWipe(x, y, x, y, 36, 0.85); W.lastWipeT = W.t; Snd.setWipe(0.012); setTimeout(() => Snd.setWipe(0), 90); }
    else { const h = hitHam(x, y); if (h && !h.held) { p.mode = 'ham'; p.ham = h; } else p.mode = 'tap'; }
    ptrs.set(e.pointerId, p);
    ripples.push({ x, y, t: 0 });
  }
  function grab(h, p) {
    if (h.held) return;
    if (h.slot >= 0 && inDango(h)) { /* leave the pile: slot stays reserved */ h.peek = 0; }
    if (h.state === 'climb' || h.state === 'settle' || h.state === 'sleep' || h.state === 'poke' || h.state === 'wake' || h.state === 'roll') { if (h.slot >= 0 && !sleepPhase()) { slotOwner[h.slot] = null; h.slot = -1; } }
    h.rollDone = false; h.wsx = h.wsy = 1;
    if (h.inWheel) h.inWheel = false;
    if (h.target) { h.target.claimed = null; h.target = null; }
    h.held = true; h.seed = null; h.sitMode = null; h.mouth = 0; h.sx = 1; h.sy = 1; h.peek = 0;
    h.hx = p.x; h.hy = p.y; h.swing = 0; h.swingV = 0;
    setPose(h, 'walk'); setState(h, 'held', 99);
    Snd.pickup(pan(h.x));
  }
  function release(h, p) {
    h.held = false;
    const ny = groundY(DANGO.d);
    const nearDango = Math.abs(p.x - DANGO.x) < 300 && p.y > ny - 380 && p.y < ny + 90;
    if (nearDango && sleepPhase()) {
      const s = freeSlot(h.slot >= 0 && slotOwner[h.slot] === h ? h.slot : (h.slot >= 0 && !slotOwner[h.slot] ? h.slot : null));
      if (h.slot >= 0 && slotOwner[h.slot] === h) { /* keep */ }
      else if (s >= 0) { h.slot = s; slotOwner[s] = h; }
      if (h.slot >= 0) { h.sleepy = true; startClimb(h); h.climb.T = 0.5; return; }
    }
    if (h.slot >= 0 && slotOwner[h.slot] === h && !sleepPhase()) { slotOwner[h.slot] = null; h.slot = -1; }
    h.fallV = 0; setState(h, 'fall', 99);
  }
  function onMove(e) {
    const p = ptrs.get(e.pointerId); if (!p) return;
    e.preventDefault();
    const [x, y] = toDesign(e.clientX, e.clientY);
    const dist = Math.hypot(x - p.x0, y - p.y0);
    if (p.mode === 'fog' && dist > 10) { p.mode = 'wipe'; p.ham = null; }
    if (p.mode === 'wipe') {
      const seg = Math.hypot(x - p.lastX, y - p.lastY);
      fogWipe(p.lastX, p.lastY, x, y, 44, 0.92); W.lastWipeT = W.t;
      Snd.setWipe(Math.min(0.05, seg * 0.0016));
      if (seg > 6 && Math.random() < 0.25) drops.push({ x: x + rand(-30, 30), y: y + 40, r: rand(2, 4), wait: rand(0.1, 1), vy: 0, life: 0 });
      p.wipeStopT = performance.now();
    } else if (p.mode === 'ham') {
      if (!p.ham.held && dist > 14) grab(p.ham, p);
      if (p.ham.held) { p.ham.hx = x; p.ham.hy = y; }
    }
    p.x = x; p.y = y; p.lastX = x; p.lastY = y;
  }
  function onUp(e) {
    const p = ptrs.get(e.pointerId); if (!p) return;
    ptrs.delete(e.pointerId);
    Snd.setWipe(0);
    if (p.mode === 'ham') {
      const h = p.ham;
      if (h.held) { release(h, p); return; }
      tapHam(h); return;
    }
    if (p.mode === 'fog') { if (p.ham) tapHam(p.ham); return; }
    if (p.mode === 'tap') {
      const x = p.x, y = p.y;
      if (Math.hypot(x - WHEEL.x, y - (WHEEL.cy)) < WHEEL.R + 10) { W.wheelV += 2.5; Snd.tick(pan(WHEEL.x), 0.05); Snd.tick(pan(WHEEL.x), 0.04); return; }
      if (x > BOTTLE.x + 20 && x < BOTTLE.x + 100 && y > BOTTLE.y + 30 && y < BOTTLE.y + 420) { bottleBubble(); setTimeout(bottleBubble, 140); return; }
      if (y > GY0 - 10 && y < GY1 + 40 && x > TK.x0 + 40 && x < TK.x1 - 40) {
        const d = clamp((y - GY0) / (GY1 - GY0), 0.02, 0.98);
        dropSeed(x, d); Snd.pop(pan(x));
        return;
      }
    }
  }
  function tapHam(h) {
    if (inDango(h)) {
      if (h.state === 'sleep' || h.state === 'poke') { setState(h, 'poke', 99); h.peekT = 1.4; h.sqV += 3; h.earFlickV += 5; Snd.squeak(0.85, 0.03, pan(h.x)); for (const o of hams) if (inDango(o) && o !== h && Math.abs(o.x - h.x) < 150) o.sqV += 1; }
      return;
    }
    if (h.state === 'climb' || h.state === 'climbDown' || h.state === 'fall') return;
    if (h.state === 'wheelRun') { h.inWheel = false; h.lift = 0; h.x = WHEEL.x - 130; h.d = WHEEL.d + 0.06; }
    h.seed = null; h.sitMode = null; h.mouth = 0; h.rot = 0; h.sx = 1;
    if (h.target) { h.target.claimed = null; h.target = null; }
    setState(h, 'curious', 2.2); setPose(h, 'front'); h.sqV += 2; h.eye = 1; h.blinkT = 0.6;
    Snd.squeak(1 + Math.random() * 0.15, 0.05, pan(h.x));
  }
  cvs.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  document.addEventListener('contextmenu', e => e.preventDefault());
  // iOS needs an unlock inside touchend/click as well
  for (const ev of ['touchend', 'click', 'pointerup']) window.addEventListener(ev, () => Snd.init(), { passive: true });
  document.addEventListener('gesturestart', e => e.preventDefault());

  // ---------------------------------------------------------------- loop
  function initWorld() {
    for (let i = 0; i < 10; i++) hams.push(makeHam(i));
    // a lively night: one runs in the wheel, one eats, one grooms, one drinks
    const [a, b, c, d] = hams;
    a.x = WHEEL.x; a.d = WHEEL.d; a.inWheel = true; setState(a, 'wheelRun', 9);
    b.x = DISH.cx - 150; b.d = DISH.d - 0.05; b.dir = 1; setPose(b, 'sit'); b.poseK = 1; b.sitMode = 'eat'; b.seed = { left: 1 }; setState(b, 'sitAct', 6);
    c.x = 560; c.d = 0.35; setPose(c, 'sit'); c.poseK = 1; c.sitMode = 'groom'; setState(c, 'sitAct', 4);
    d.x = BOTTLE.spoutX + 28; d.d = 0.035; d.dir = -1; setPose(d, 'sit'); d.poseK = 1; d.sitMode = 'drink'; setState(d, 'sitAct', 3);
    const spots = [[760, 0.78], [1050, 0.45], [1180, 0.82], [880, 0.25], [640, 0.6], [1380, 0.62]];
    hams.slice(4).forEach((h, i) => { h.x = spots[i][0]; h.d = spots[i][1]; setState(h, 'idle', rand(0.2, 2)); });
    hams.forEach(h => { h.poseK = 1; h.prevPose = null; });
  }
  let last = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.25, (ts - last) / 1000 || 0.016); last = ts;
    perf.n++; perf.acc += dt; if (perf.acc > 1) { perf.fps = perf.n / perf.acc; perf.n = 0; perf.acc = 0; }
    if (!ready) { drawLoading(ts); return; }
    const steps = Math.max(1, Math.ceil(dt * speedK / 0.034));
    for (let k = 0; k < steps; k++) {
      const sdt = dt * speedK / steps;
      W.t += sdt;
      updatePhase(sdt);
      updateDango(sdt);
      for (const h of hams) updateHam(h, sdt);
      updateMisc(sdt);
      updateFog(sdt);
      updateDrops(sdt);
    }
    // render
    ctx.setTransform(DPR * SC, 0, 0, DPR * SC, DPR * OX, DPR * OY);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    let tp = performance.now(); const pr = (k) => { const n = performance.now(); prof[k] = (prof[k] || 0) * 0.9 + (n - tp) * 0.1; tp = n; };
    drawScene(); pr('scene');
    drawFog(); pr('fog');
    ctx.setTransform(DPR * SC, 0, 0, DPR * SC, DPR * OX, DPR * OY);
    drawDrops();
    drawGlass(); pr('glass');
    drawLighting(); pr('light');
    ctx.setTransform(DPR * SC, 0, 0, DPR * SC, DPR * OX, DPR * OY);
    drawUI();
    if (DBG.marks) for (const h of hams) if (h.slot >= 0 && SLEEPING[h.state]) {
      const n = noseRest(h); ctx.fillStyle = 'rgba(255,0,0,0.8)'; if (n) { ctx.beginPath(); ctx.arc(n[0], n[1], 3, 0, TAU); ctx.fill(); }
    }
  }
  function drawLoading(ts) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#efe5d3'; ctx.fillRect(0, 0, VW, VH);
    // three seeds bouncing (no text)
    for (let i = 0; i < 3; i++) {
      const x = VW / 2 + (i - 1) * 40, y = VH / 2 - Math.abs(Math.sin(ts / 300 + i * 0.6)) * 20;
      ctx.fillStyle = i / 3 < loadProgress ? '#6b5a4a' : '#c9bba7';
      ctx.beginPath(); ctx.ellipse(x, y, 8, 13, 0.3, 0, TAU); ctx.fill();
    }
  }

  // debug / test hooks (no visible UI)
  const perf = { n: 0, acc: 0, fps: 0 }; const prof = {}; const DBG = { noDeco: false };
  window.__h05 = { hamClient: (i) => { const h = hams[i]; const m = SPR(h); const s = hamScale(h); const y = footY(h) - (m.footY - m.bbox[1]) * s * 0.45; return [h.x * SC + OX, y * SC + OY]; }, toClient: (x, y) => [x * SC + OX, y * SC + OY], prof, perf, W, hams, fog, slotOwner, slotDyn, SLOTS, setSpeed: (k) => { speedK = k; }, fogAt, DBG, sheet: () => {
    const c = document.createElement('canvas'); c.width = 1500; c.height = 1300; const x = c.getContext('2d'); x.fillStyle = '#eadfcd'; x.fillRect(0, 0, c.width, c.height);
    const keep = ctx; ctx = x;
    hams.forEach((h, i) => ['sleepSide', 'sleepBack', 'sleepFront'].forEach((p, j) => {
      const fake = Object.assign({}, h, { pose: p, prevPose: null, poseK: 1, slot: -1, earFlick: 0, pawTw: 0, noseTw: 0, peek: 0, alpha: 1, breathAmp: 0, headDy: 0, moving: false });
      const m = SPR(fake, p); x.save(); x.translate(20 + (i % 5) * 295, 20 + ((i / 5) | 0) * 640 + j * 210); x.scale(0.62, 0.62); drawHamPose(fake, p, 1, true); x.restore();
    }));
    ctx = keep; return c.toDataURL('image/png');
  }, roll: (i) => { const h = slotOwner[i]; if (h && h.state === 'sleep') startRoll(h); } };
  let speedK = +(new URLSearchParams(location.search).get('speed') || 1) || 1;

  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
  loadAll().then(() => { initWorld(); ready = true; buildCaches(); });
})();
