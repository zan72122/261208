// Djungarian hamster (Phodopus sungorus) poses and coat colours for FurGen.
'use strict';
(function (global) {
  const { render, norm, add, sub, mul, len, dot, clamp, lerp, mix3, sstep, mulberry32 } = global.FurGen;
  const D = Math.PI / 180;

  // Coat colours (tip = visible hair colour, root = undercoat).
  const PAL = {
    normal: {
      back: [140, 126, 109], side: [162, 148, 128], backRoot: [92, 88, 86],
      stripe: [44, 37, 33], stripeRoot: [40, 35, 33], edge: [96, 84, 73],
      belly: [242, 238, 230], bellyRoot: [206, 201, 197], guard: [52, 44, 38], guardP: 0.13,
      eyeRing: [70, 60, 54], earOut: [118, 100, 94], earIn: [196, 156, 152], earRim: [80, 66, 62],
    },
    pearl: {
      back: [236, 234, 230], side: [241, 239, 235], backRoot: [212, 210, 211],
      stripe: [138, 136, 140], stripeRoot: [170, 168, 171], edge: [222, 219, 216],
      belly: [249, 247, 243], bellyRoot: [226, 223, 221], guard: [118, 116, 121], guardP: 0.17,
      eyeRing: [170, 166, 166], earOut: [196, 178, 178], earIn: [226, 186, 186], earRim: [160, 140, 142],
    },
    sapphire: {
      back: [146, 147, 158], side: [162, 162, 171], backRoot: [108, 108, 120],
      stripe: [74, 74, 88], stripeRoot: [78, 78, 92], edge: [118, 118, 128],
      belly: [241, 239, 239], bellyRoot: [210, 207, 209], guard: [86, 86, 100], guardP: 0.11,
      eyeRing: [100, 100, 112], earOut: [150, 140, 150], earIn: [206, 170, 176], earRim: [110, 100, 112],
    },
    pudding: {
      back: [222, 178, 118], side: [232, 194, 140], backRoot: [210, 164, 112],
      stripe: [190, 138, 88], stripeRoot: [198, 148, 98], edge: [214, 170, 120],
      belly: [249, 242, 228], bellyRoot: [234, 224, 208], guard: [196, 142, 86], guardP: 0.09,
      eyeRing: [190, 140, 100], earOut: [214, 166, 140], earIn: [236, 186, 172], earRim: [190, 140, 118],
    },
  };

  // ---------- ten individuals: coat colour, pattern and build differ a little for each ----------
  // base: coat; light/tint: colour shift; stripeW/stripeK: dorsal stripe width/darkness; arch: height of the
  // three belly arches; belly: white belly line shift; crown: dark patch on the head; cheek: size of white cheek;
  // winter: patches of white winter coat (Djungarians whiten in winter); tick: grey guard hairs (pearl ticking);
  // fat/head: body build; size: overall size used in the game.
  const INDIV = [
    { base: 'normal', light: 1.0, tint: [1, 1, 1], stripeW: 1.35, stripeK: 1.0, arch: 1.0, belly: 0, crown: 0.55, cheek: 0, winter: 0, fat: 1.04, head: 1.0, size: 1.04 },
    { base: 'pearl', light: 1.0, tint: [1, 1, 1], stripeW: 0.85, stripeK: 0.7, arch: 0.8, belly: 0, crown: 0.1, cheek: 0, winter: 0, tick: 0.13, fat: 0.98, head: 1.02, size: 0.94 },
    { base: 'normal', light: 1.1, tint: [1.07, 1.0, 0.9], stripeW: 0.8, stripeK: 0.85, arch: 1.35, belly: 0.05, crown: 0.2, cheek: 0.05, winter: 0, fat: 1.12, head: 0.98, size: 1.09 },
    { base: 'sapphire', light: 0.95, tint: [0.98, 0.98, 1.03], stripeW: 1.1, stripeK: 1.0, arch: 1.0, belly: -0.03, crown: 0.4, cheek: 0, winter: 0, fat: 1.0, head: 1.0, size: 0.99 },
    { base: 'pudding', light: 0.97, tint: [1.02, 0.97, 0.9], stripeW: 1.0, stripeK: 0.9, arch: 1.1, belly: 0, crown: 0.25, cheek: 0, winter: 0, fat: 1.08, head: 1.0, size: 1.03 },
    { base: 'normal', light: 0.82, tint: [0.97, 0.98, 1.0], stripeW: 1.6, stripeK: 1.0, arch: 0.75, belly: -0.06, crown: 0.9, cheek: -0.04, winter: 0, fat: 0.95, head: 1.05, size: 0.87 },
    { base: 'pearl', light: 0.97, tint: [0.97, 0.98, 1.02], stripeW: 1.2, stripeK: 1.0, arch: 1.0, belly: 0, crown: 0.35, cheek: 0, winter: 0, tick: 0.36, fat: 1.02, head: 0.98, size: 1.0 },
    { base: 'sapphire', light: 1.1, tint: [1.02, 0.99, 1.04], stripeW: 0.75, stripeK: 0.7, arch: 1.4, belly: 0.06, crown: 0.0, cheek: 0.06, winter: 0, fat: 1.06, head: 0.97, size: 1.06 },
    { base: 'pudding', light: 1.12, tint: [1.0, 1.02, 1.06], stripeW: 0.7, stripeK: 0.55, arch: 0.9, belly: 0.03, crown: 0.0, cheek: 0.04, winter: 0, fat: 0.97, head: 1.03, size: 0.91 },
    { base: 'normal', light: 1.04, tint: [1, 1, 1.02], stripeW: 1.0, stripeK: 0.95, arch: 1.15, belly: 0.02, crown: 0.3, cheek: 0.02, winter: 0.75, fat: 1.0, head: 1.0, size: 1.0 },
  ];
  const cl = v => Math.max(0, Math.min(255, v));
  function makePal(ind) {
    const b = PAL[ind.base], P = {};
    for (const k in b) P[k] = Array.isArray(b[k]) ? b[k].slice() : b[k];
    const coat = ['back', 'side', 'backRoot', 'edge', 'eyeRing', 'earOut', 'earRim'];
    for (const k of coat) P[k] = P[k].map((v, i) => cl(v * ind.light * ind.tint[i]));
    P.stripe = P.stripe.map((v, i) => cl(lerp(P.side[i], v, ind.stripeK)));
    P.stripeRoot = P.stripeRoot.map((v, i) => cl(lerp(P.backRoot[i], v, ind.stripeK)));
    if (ind.tick != null) P.guardP = ind.tick;
    return P;
  }
  // body build: scale the body and head ellipsoids
  function buildBalls(balls, ind) {
    return balls.map((b, i) => {
      const body = i >= 4, k = body ? ind.fat : ind.head;
      const r = body ? [b.r[0] * Math.sqrt(k), b.r[1] * k, b.r[2] * k] : b.r.map(v => v * k);
      const c = body ? [b.c[0], b.c[1] - (k - 1) * 0.25, b.c[2]] : b.c.slice();
      return Object.assign({}, b, { r, c });
    });
  }

  // Region (colour/length) function shared by all poses. Positions are in arc-length units from the nose.
  function makeRegion(pal, pose, ind) {
    ind = ind || { stripeW: 1, arch: 1, belly: 0, crown: 0, cheek: 0, winter: 0 };
    const ar = pose.arches; const aNeck = pose.aNeck, aTail = pose.aTail; const wseed = (ind.seed || 5) * 7 + 3;
    return function (info, cx) {
      const a = info.a, d = info.dorsal;
      const A = cx.anchors;
      // eyes
      let eyeK = 0, skip = false;
      for (const e of ['eyeN', 'eyeF']) {
        if (!A[e]) continue;
        const dist = len(sub(info.p, A[e].p)) / (pose.eyeR || 0.1);
        if (dist < 0.92 && pose.eyesOpen) skip = true;
        eyeK = Math.max(eyeK, 1 - sstep(0.85, 1.75, dist));
      }
      const headness = 1 - sstep(aNeck - 0.2, aNeck + 0.08, a);
      const muzzle = 1 - sstep(0.16 + (ind.cheek || 0), 0.36 + (ind.cheek || 0), a);
      let arch = 0; for (const ai of ar) arch += Math.exp(-Math.pow((a - ai) / 0.16, 2));
      let thr = -0.16 + 0.2 * arch * ind.arch + (pose.bellyShift || 0) + (ind.belly || 0);
      thr = lerp(thr, 0.1, headness);
      thr = lerp(thr, 0.55, muzzle);
      if (a > aTail - 0.35) thr = lerp(thr, 0.25, sstep(aTail - 0.35, aTail - 0.05, a));
      const belly = 1 - sstep(thr - 0.06, thr + 0.1, d);
      const edgeK = Math.exp(-Math.pow((d - (thr + 0.14)) / 0.07, 2)) * (1 - headness) * (1 - muzzle);
      const stripeOn = sstep(pose.aStripe0 + 0.1, pose.aStripe0 + 0.45, a) * (1 - sstep(aTail - 0.3, aTail - 0.08, a));
      const sw = 1 - (1 - lerp(0.992, 0.978, sstep(aNeck - 0.1, aNeck + 0.3, a))) * ind.stripeW;
      const stripe = sstep(sw - 0.008, sw + 0.003, d) * stripeOn;
      const topK = sstep(0.15, 0.9, d) * (1 - 0.5 * sstep(0.88, 0.94, d));
      let tip = mix3(pal.side, pal.back, topK);
      let root = pal.backRoot;
      tip = mix3(tip, pal.edge, edgeK * 0.75);
      tip = mix3(tip, pal.stripe, stripe);
      root = mix3(root, pal.stripeRoot, stripe);
      // darker crown on the head that runs into the stripe
      const crown = (ind.crown || 0) * headness * (1 - muzzle) * sstep(0.45, 0.92, d) * (1 - eyeK);
      tip = mix3(tip, pal.stripe, crown * 0.6);
      // white winter coat coming in, in soft patches
      if (ind.winter) {
        const wn = FurGen.noise3(info.p[0] * 3.2, info.p[1] * 3.2, info.p[2] * 3.2, wseed) + 0.5 * FurGen.noise3(info.p[0] * 7, info.p[1] * 7, info.p[2] * 7, wseed + 1);
        const patch = sstep(-0.1, 0.3, wn) * ind.winter * (1 - stripe * 0.75) * (1 - headness * 0.4);
        tip = mix3(tip, [238, 236, 231], patch); root = mix3(root, [214, 211, 208], patch * 0.8);
      }
      tip = mix3(tip, pal.eyeRing, eyeK * 0.65 * (1 - belly));
      tip = mix3(tip, pal.belly, belly);
      root = mix3(root, pal.bellyRoot, belly);
      if (skip) { tip = [20, 16, 15]; root = [15, 12, 12]; }
      let L = lerp(0.1, 0.055, headness);
      L = lerp(L, 0.032, muzzle);
      L *= lerp(1, 0.55, eyeK);
      if (belly > 0.5) L *= 0.9;
      const r = {
        tip, root, guard: belly > 0.5 ? [228, 224, 216] : mix3(pal.guard, tip, 0.35), guardP: belly > 0.5 ? 0.03 : pal.guardP * 0.7 * (1 - headness * 0.6),
        len: L, lift: lerp(0.32, 0.22, headness), sweep: lerp(0.35, 0.15, headness), skip,
        width: lerp(0.8, 0.7, headness),
      };
      if (eyeK > 0.2) {
        // hair flows around the eye
        const away = norm(sub(info.p, A.eyeN ? A.eyeN.p : info.p));
        r.dir = add(info.t, mul(away, 1.2 * eyeK));
      }
      return r;
    };
  }

  // ---------- poses (all defined in side orientation, head toward -x) ----------
  const WALK_BALLS = [
    { c: [-0.78, -0.16, 0], r: [0.47, 0.43, 0.44] },
    { c: [-1.12, -0.02, 0], r: [0.27, 0.21, 0.22] },
    { c: [-0.84, 0.06, 0.19], r: [0.32, 0.28, 0.24] },
    { c: [-0.84, 0.06, -0.19], r: [0.32, 0.28, 0.24] },
    { c: [-0.38, 0.05, 0], r: [0.52, 0.5, 0.53] },
    { c: [0.06, -0.04, 0], r: [0.6, 0.6, 0.62] },
    { c: [0.42, 0.05, 0], r: [0.53, 0.54, 0.57] },
    { c: [0.9, 0.16, 0], r: [0.08, 0.07, 0.07] },
  ];
  const WALK_SPINE = [[-1.4, 0.0, 0], [-1.05, -0.12, 0], [-0.75, -0.16, 0], [-0.45, -0.12, 0], [0, -0.08, 0], [0.45, 0.0, 0], [0.97, 0.15, 0]];
  const WALK_ANCH = {
    eyeN: { c: [-0.78, -0.16, 0], dir: [-0.5, -0.3, 0.78], r: 0.105 },
    eyeF: { c: [-0.78, -0.16, 0], dir: [-0.5, -0.3, -0.78], r: 0.105 },
    nose: { c: [-1.12, -0.02, 0], dir: [-1, -0.05, 0] },
    whiskN: { c: [-1.05, 0.0, 0], dir: [-0.6, 0.2, 0.75] },
    whiskF: { c: [-1.05, 0.0, 0], dir: [-0.6, 0.2, -0.75] },
    earN: { c: [-0.66, -0.3, 0.1], dir: [0.15, -0.9, 0.45] },
    earF: { c: [-0.66, -0.3, -0.1], dir: [0.15, -0.9, -0.45] },
    pawFN: { c: [-0.5, 0.3, 0.2], dir: [0, 1, 0.3] },
    pawFF: { c: [-0.5, 0.3, -0.2], dir: [0, 1, -0.3] },
    pawHN: { c: [0.4, 0.3, 0.25], dir: [0, 1, 0.3] },
    pawHF: { c: [0.4, 0.3, -0.25], dir: [0, 1, -0.3] },
  };
  const HEADUP = (b, i) => (i <= 3 ? { c: [b.c[0] + 0.03, b.c[1] - 0.1 - (i === 1 ? 0.08 : 0), b.c[2]], r: b.r } : b);
  const SIT_BALLS = [
    { c: [-0.2, -0.72, 0], r: [0.46, 0.42, 0.44] },
    { c: [-0.56, -0.6, 0], r: [0.26, 0.2, 0.22] },
    { c: [-0.3, -0.5, 0.19], r: [0.32, 0.28, 0.25] },
    { c: [-0.3, -0.5, -0.19], r: [0.32, 0.28, 0.25] },
    { c: [0.02, -0.15, 0], r: [0.52, 0.5, 0.56] },
    { c: [0.12, 0.3, 0], r: [0.7, 0.55, 0.7] },
    { c: [0.74, 0.66, 0], r: [0.08, 0.07, 0.07] },
  ];
  const CURL_BALLS = [
    { c: [-0.5, 0.22, 0], r: [0.44, 0.4, 0.42] },
    { c: [-0.64, 0.5, 0], r: [0.22, 0.22, 0.2] },
    { c: [-0.44, 0.38, 0.18], r: [0.3, 0.26, 0.24] },
    { c: [-0.44, 0.38, -0.18], r: [0.3, 0.26, 0.24] },
    { c: [0.05, -0.05, 0], r: [0.8, 0.66, 0.68] },
    { c: [0.38, 0.14, 0], r: [0.58, 0.54, 0.62] },
  ];
  const CURL_SPINE = [[-0.68, 0.68, 0], [-0.68, 0.38, 0], [-0.52, 0.06, 0], [-0.25, -0.26, 0], [0.15, -0.4, 0], [0.52, -0.22, 0], [0.7, 0.18, 0], [0.62, 0.55, 0]];
  const CURL_ANCH = {
    eyeN: { c: [-0.5, 0.22, 0], dir: [-0.45, -0.15, 0.85], r: 0.1 },
    eyeF: { c: [-0.5, 0.22, 0], dir: [-0.45, -0.15, -0.85], r: 0.1 },
    nose: { c: [-0.64, 0.5, 0], dir: [-0.6, 0.75, 0] },
    earN: { c: [-0.38, 0.05, 0.12], dir: [0.1, -0.75, 0.6] },
    earF: { c: [-0.38, 0.05, -0.12], dir: [0.1, -0.75, -0.6] },
    pawFN: { c: [-0.6, 0.55, 0.1], dir: [-0.3, 0.6, 0.7] },
    pawFF: { c: [-0.6, 0.55, -0.1], dir: [-0.3, 0.6, -0.7] },
    pawHN: { c: [0.45, 0.3, 0.22], dir: [0.45, 0.75, 0.5] },
    pawHF: { c: [0.45, 0.3, -0.22], dir: [0.45, 0.75, -0.5] },
  };
  const CURL_COMMON = { bellyShift: -0.2, k: 3.2, balls: CURL_BALLS, spine: CURL_SPINE, aNeck: 0.8, aTail: 2.55, aStripe0: 0.45, arches: [1.2, 1.6, 2.0], eyesOpen: false, eyeR: 0.1, anchors: CURL_ANCH, asleep: true };

  const POSES = {
    walk: {
      W: 470, H: 350, scale: 150, ox: 245, oy: 185, yaw: 22 * D, pitch: -30 * D, roll: 0,
      k: 3.2, balls: WALK_BALLS, spine: WALK_SPINE,
      aNeck: 0.85, aTail: 2.42, aStripe0: 0.45, arches: [1.12, 1.5, 1.88],
      eyesOpen: true, eyeR: 0.105, anchors: WALK_ANCH,
    },
    front: {
      W: 400, H: 380, scale: 150, ox: 200, oy: 205, yaw: 80 * D, pitch: -24 * D, roll: 0,
      k: 2.7, balls: WALK_BALLS.map(HEADUP), spine: WALK_SPINE.map((p, i) => i <= 2 ? [p[0] + 0.03, p[1] - 0.12, 0] : p),
      aNeck: 0.85, aTail: 2.42, aStripe0: 0.75, arches: [1.12, 1.5, 1.88],
      eyesOpen: true, eyeR: 0.105,
      anchors: Object.assign({}, WALK_ANCH, {
        eyeN: { c: [-0.75, -0.26, 0], dir: [-0.55, -0.3, 0.78], r: 0.105 },
        eyeF: { c: [-0.75, -0.26, 0], dir: [-0.55, -0.3, -0.78], r: 0.105 },
        nose: { c: [-1.09, -0.2, 0], dir: [-1, -0.05, 0] },
        whiskN: { c: [-1.02, -0.16, 0], dir: [-0.6, 0.2, 0.75] },
        whiskF: { c: [-1.02, -0.16, 0], dir: [-0.6, 0.2, -0.75] },
        earN: { c: [-0.63, -0.4, 0.12], dir: [0.15, -0.9, 0.5] },
        earF: { c: [-0.63, -0.4, -0.12], dir: [0.15, -0.9, -0.5] },
      }),
    },
    sit: {
      W: 400, H: 400, scale: 150, ox: 200, oy: 225, yaw: 30 * D, pitch: -22 * D, roll: 0,
      k: 3.2, balls: SIT_BALLS,
      spine: [[-0.82, -0.58, 0], [-0.5, -0.74, 0], [-0.18, -0.76, 0], [0.1, -0.48, 0], [0.22, -0.05, 0], [0.32, 0.38, 0], [0.74, 0.66, 0]],
      aNeck: 0.85, aTail: 2.4, aStripe0: 0.45, arches: [1.2, 1.55, 1.9],
      eyesOpen: true, eyeR: 0.105,
      anchors: {
        eyeN: { c: [-0.2, -0.72, 0], dir: [-0.5, -0.3, 0.78], r: 0.105 },
        eyeF: { c: [-0.2, -0.72, 0], dir: [-0.5, -0.3, -0.78], r: 0.105 },
        nose: { c: [-0.56, -0.6, 0], dir: [-1, -0.05, 0] },
        whiskN: { c: [-0.5, -0.58, 0], dir: [-0.6, 0.2, 0.75] },
        whiskF: { c: [-0.5, -0.58, 0], dir: [-0.6, 0.2, -0.75] },
        earN: { c: [-0.08, -0.86, 0.1], dir: [0.25, -0.85, 0.5] },
        earF: { c: [-0.08, -0.86, -0.1], dir: [0.25, -0.85, -0.5] },
        pawFN: { c: [-0.3, -0.22, 0.16], dir: [-0.9, 0.0, 0.4] },
        pawFF: { c: [-0.3, -0.22, -0.16], dir: [-0.9, 0.0, -0.4] },
        pawHN: { c: [-0.1, 0.55, 0.3], dir: [-0.5, 0.8, 0.3] },
        pawHF: { c: [-0.1, 0.55, -0.3], dir: [-0.5, 0.8, -0.3] },
      },
    },
    sleepSide: Object.assign({ W: 430, H: 360, scale: 150, ox: 215, oy: 175, yaw: 18 * D, pitch: -30 * D, roll: 0 }, CURL_COMMON),
    sleepBack: Object.assign({ W: 430, H: 380, scale: 150, ox: 215, oy: 185, yaw: -150 * D, pitch: -38 * D, roll: 0 }, CURL_COMMON),
    sleepFront: Object.assign({ W: 430, H: 380, scale: 150, ox: 215, oy: 175, yaw: 70 * D, pitch: -26 * D, roll: 0 }, CURL_COMMON, {
      balls: [
        { c: [-0.62, 0.16, 0], r: [0.44, 0.4, 0.43] },
        { c: [-0.88, 0.36, 0], r: [0.24, 0.2, 0.21] },
        { c: [-0.62, 0.32, 0.19], r: [0.31, 0.26, 0.25] },
        { c: [-0.62, 0.32, -0.19], r: [0.31, 0.26, 0.25] },
        { c: [0.0, -0.02, 0], r: [0.78, 0.62, 0.68] },
        { c: [0.36, 0.14, 0], r: [0.58, 0.52, 0.62] },
      ],
      spine: [[-1.05, 0.4, 0], [-0.82, 0.18, 0], [-0.56, 0.0, 0], [-0.25, -0.22, 0], [0.15, -0.34, 0], [0.52, -0.2, 0], [0.7, 0.18, 0], [0.62, 0.55, 0]],
      anchors: {
        eyeN: { c: [-0.62, 0.16, 0], dir: [-0.6, -0.1, 0.8], r: 0.1 },
        eyeF: { c: [-0.62, 0.16, 0], dir: [-0.6, -0.1, -0.8], r: 0.1 },
        nose: { c: [-0.88, 0.36, 0], dir: [-0.85, 0.5, 0] },
        earN: { c: [-0.5, -0.05, 0.13], dir: [0.15, -0.8, 0.55] },
        earF: { c: [-0.5, -0.05, -0.13], dir: [0.15, -0.8, -0.55] },
        pawFN: { c: [-0.8, 0.45, 0.12], dir: [-0.5, 0.6, 0.6] },
        pawFF: { c: [-0.8, 0.45, -0.12], dir: [-0.5, 0.6, -0.6] },
        pawHN: { c: [0.45, 0.3, 0.22], dir: [0.45, 0.75, 0.5] },
        pawHF: { c: [0.45, 0.3, -0.22], dir: [0.45, 0.75, -0.5] },
      },
    }),
  };

  function visible(a, cx, tol) {
    if (!a || a.nv[2] < 0.05) return false;
    const z = cx.depthAt(a.x, a.y);
    return z > -8 && a.z > z - (tol || 0.05);
  }
  function earDir2(a, cx) {
    const q = cx.spine.query(a.p);
    const d = norm(add(mul(q.t, 0.75), mul(a.n, 0.65)));
    const v = FurGen.mv(cx.VR, d);
    return Math.atan2(v[0], -v[1]);
  }

  // ind: an entry of INDIV (or a palette name for the plain coats)
  function renderPose(poseName, ind, seed) {
    if (typeof ind === 'string') ind = { base: ind, light: 1, tint: [1, 1, 1], stripeW: 1, stripeK: 1, arch: 1, belly: 0, crown: 0, cheek: 0, winter: 0, fat: 1, head: 1 };
    const pose = POSES[poseName], pal = makePal(ind);
    const spec = Object.assign({}, pose, { balls: buildBalls(pose.balls, ind), region: makeRegion(pal, pose, ind), seed: seed || 7, density: 2.2 });
    const extra = {};
    if (pose.asleep) {
      // ears, nose and whiskers are drawn at runtime (so they can twitch); bake closed eyes and tucked hands
      spec.overlay = (ctx, SS, cx) => {
        const A = cx.anchors;
        for (const k of ['pawFF', 'pawFN']) {
          const a = A[k]; if (!visible(a, cx, 0.12)) continue;
          const paw = Extras.renderPaw('front', pal, k === 'pawFN' ? 9 : 10);
          ctx.save(); ctx.translate(a.x * SS, a.y * SS); ctx.rotate(earDir2(a, cx) + Math.PI); ctx.scale(SS / paw.scale * 0.8, SS / paw.scale * 0.8);
          ctx.drawImage(paw.canvas, -paw.ax, -paw.ay); ctx.restore();
        }
        for (const k of ['eyeN', 'eyeF']) {
          const a = A[k]; if (!visible(a, cx, 0.06) || a.nv[2] < 0.2) continue;
          const q = cx.spine.query(a.p); const tv = FurGen.mv(cx.VR, q.t);
          let ang = Math.atan2(tv[1], tv[0]);
          if (Math.cos(ang) < 0) ang += Math.PI;
          const r = a.r * SS * 0.95, fs = 0.4 + 0.6 * a.nv[2];
          ctx.save(); ctx.translate(a.x * SS, a.y * SS); ctx.rotate(ang); ctx.scale(fs, 1);
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(60,48,42,0.35)'; ctx.lineWidth = r * 0.45;
          ctx.beginPath(); ctx.moveTo(-r, -r * 0.05); ctx.quadraticCurveTo(0, r * 0.4, r, -r * 0.05); ctx.stroke();
          ctx.strokeStyle = 'rgba(28,22,20,0.9)'; ctx.lineWidth = r * 0.17;
          ctx.beginPath(); ctx.moveTo(-r * 0.9, -r * 0.02); ctx.quadraticCurveTo(0, r * 0.36, r * 0.9, -r * 0.02); ctx.stroke();
          ctx.restore();
        }
        // runtime hints: ear direction, which parts are visible
        for (const k of ['earF', 'earN']) { const a = A[k]; if (a) extra[k] = { ang: +earDir2(a, cx).toFixed(3), vis: a.nv[2] >= -0.25 ? 1 : 0 }; }
        extra.nose = { vis: visible(A.nose, cx, 0.12) ? 1 : 0, side: A.nose && A.nose.nv[0] < -0.6 ? -1 : 0 };
        for (const k of ['pawHN', 'pawHF']) { const a = A[k]; if (a) extra[k] = { ang: +earDir2(a, cx).toFixed(3), vis: visible(a, cx, 0.2) ? 1 : 0 }; }
      };
    }
    const res = render(spec);
    res.pose = poseName; res.pal = pal; res.extra = extra;
    return res;
  }

  global.Hams = { PAL, POSES, INDIV, makePal, renderPose, makeRegion };
})(window);
