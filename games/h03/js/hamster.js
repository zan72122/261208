// The hamster: rendering (layered fur sprites + procedural life) and behaviour.
(function () {
  const G = window.G, B = G.B;
  const TAU = Math.PI * 2;
  const FS = 0.72;           // front (sitting-up) pose scale relative to side pose
  const CURL_S = 0.92;

  const H = G.ham = {
    x: 600, y: 0, dir: 1, tilt: 0, tiltT: 0, lift: 0,
    pose: 'side', prev: null, poseK: 1,
    loc: { surf: 600 },
    moving: false, walkPh: 0, speed: 0,
    breathPh: 0, blinkT: 2, blinkPh: -1,
    head: 0, headT: 0, headNext: 0, headY: 0,
    tiltSide: 0, tiltSideT: 0,
    ears: [0, 0], earNext: 3,
    whisk: 0, whiskPh: 0, whiskT: 0,
    food: [], bed: 0, fill: 0, wob: 0,
    paw: { up: 0, upT: 0, groom: 0, push: 0, hold: null, holdS: 1 },
    digging: false, digPh: 0, crouch: 0,
    sleeping: false, eyes: null,
    act: null, queue: [], overlay: null,
    energy: 1, thirst: 0.2, bladder: 0, hunger: 0.2,
    inWheel: false, tapCount: 0, earFold: 0,
  };

  // ================================================================ render
  function eyeSuffix() {
    if (H.eyes) return H.eyes;
    if (H.sleeping) return 'shut';
    if (H.blinkPh >= 0) { const p = H.blinkPh; return p < 0.3 ? 'half' : p < 0.7 ? 'shut' : 'half'; }
    return 'open';
  }
  const headName = (pose, e) => (pose === 'front' ? 'front_head' : 'side_head') + (e === 'open' ? '' : '_' + e);

  function whiskers(c, ox, oy, side, baseA, n, len, alpha) {
    c.save();
    c.lineCap = 'round';
    const w = Math.sin(H.whiskPh) * H.whisk;
    for (let i = 0; i < n; i++) {
      const a = baseA + (i - (n - 1) / 2) * 0.13 + w * (0.6 + i * 0.08);
      const L = len * (0.8 + 0.25 * Math.sin(i * 2.1 + 1));
      const ex = ox + Math.cos(a) * L * side, ey = oy + Math.sin(a) * L;
      const mx = ox + Math.cos(a) * L * 0.5 * side, my = oy + Math.sin(a) * L * 0.5 + L * 0.06;
      c.strokeStyle = `rgba(255,250,240,${alpha * (0.45 + (i % 2) * 0.15)})`;
      c.lineWidth = 0.55;
      c.beginPath(); c.moveTo(ox, oy); c.quadraticCurveTo(mx, my, ex, ey); c.stroke();
    }
    c.restore();
  }

  function drawSide(c, a) {
    const br = Math.sin(H.breathPh) * (H.sleeping ? 0.025 : 0.012);
    const bsx = 1 - br * 0.35, bsy = 1 + br;
    const ph = H.walkPh * TAU;
    const bob = H.moving ? -Math.abs(Math.sin(ph)) * 1.6 : 0;
    const crouch = H.crouch * 3;
    c.save();
    c.translate(0, bob + crouch);
    // legs
    const sh = G.anc('side_body', 'shF'), hp = G.anc('side_body', 'hipF');
    const leg = (name, x, y, off, front) => {
      let ang = 0, lift = 0;
      if (H.moving) {
        ang = -0.5 * Math.sin(ph + off * TAU);
        lift = Math.max(0, Math.cos(ph + off * TAU)) * 3;
      } else if (H.digging) {
        if (front) { ang = -0.9 + 0.75 * Math.sin(H.digPh + off * TAU); lift = 2 + 2 * Math.sin(H.digPh + off * TAU); }
        else ang = 0.25 + 0.2 * Math.sin(H.digPh * 0.5 + off * TAU);
      }
      G.spr(c, name, x, y - lift - (front ? 0 : crouch * 0.3), { anchor: 'pivot', rot: ang, alpha: a });
    };
    leg('leg_hind_far', hp[0] + 9, hp[1] - 1, 0.5, false);
    leg('leg_front_far', sh[0] + 7, sh[1] - 1, 0.0, true);
    // head transform (shared by ears/whiskers)
    const nk = G.anc('side_head', 'neck');
    const headTf = () => {
      c.translate(nk[0], nk[1] + H.headY);
      c.rotate(H.head + (H.digging ? 0.22 : 0));
      c.translate(-nk[0], -nk[1]);
    };
    // far ear (behind)
    c.save(); headTf();
    const ef = G.anc('side_head', 'earF');
    G.spr(c, 'ear_side_far', ef[0], ef[1], { anchor: 'pivot', rot: -0.45 + H.ears[1] - H.earFold * 0.75, alpha: a });
    c.restore();
    G.spr(c, 'side_body', 0, 0, { sx: bsx, sy: bsy, alpha: a });
    leg('leg_hind', hp[0], hp[1], 0.0, false);
    leg('leg_front', sh[0], sh[1], 0.5, true);
    // side cheek bulge
    if (H.fill > 0.03) {
      const ck = G.anc('side_body', 'cheek');
      const s = 0.45 + 0.9 * H.fill;
      G.spr(c, 'cheek_side', ck[0] + 4 + H.fill * 6, ck[1] + 4 + H.fill * 7, { anchor: 'pivot', sx: s * (1 + H.wob * 0.05), sy: s * (1 - H.wob * 0.05), alpha: a * Math.min(1, H.fill * 4) });
    }
    c.save(); headTf();
    G.spr(c, headName('side', eyeSuffix()), 0, 0, { alpha: a });
    const ea = G.anc('side_head', 'ear');
    G.spr(c, 'ear_side', ea[0], ea[1], { anchor: 'pivot', rot: -0.22 + H.ears[0] - H.earFold * 0.85, sy: 1 - H.earFold * 0.15, alpha: a });
    const wk = G.anc('side_head', 'whisk');
    whiskers(c, wk[0], wk[1], 1, 0.05, 7, 34, a);
    c.restore();
    c.restore();
  }

  function drawFront(c, a) {
    c.save();
    c.scale(FS, FS);
    const br = Math.sin(H.breathPh) * 0.014;
    const bsx = 1 - br * 0.3, bsy = 1 + br;
    const nk = G.anc('front_head', 'neck');
    const hd = H.paw.up < 0 ? -H.paw.up * 7 : 0;  // head dips when reaching down
    const headTf = () => {
      c.translate(nk[0], nk[1] + hd + H.headY);
      c.rotate(H.tiltSide);
      c.translate(-nk[0], -nk[1]);
    };
    // ears behind the head
    c.save(); headTf();
    const eL = G.anc('front_head', 'earL'), eR = G.anc('front_head', 'earR');
    G.spr(c, 'ear_side', eR[0], eR[1], { anchor: 'pivot', rot: 0.5 + H.ears[0], alpha: a });
    G.spr(c, 'ear_side', eL[0], eL[1], { anchor: 'pivot', rot: -0.5 - H.ears[1], sx: -1, alpha: a });
    c.restore();
    G.spr(c, 'front_body', 0, 0, { sx: bsx, sy: bsy, alpha: a });
    const fL = G.anc('front_body', 'footL'), fR = G.anc('front_body', 'footR');
    G.spr(c, 'foot_front', fL[0], fL[1], { anchor: 'pivot', sx: -1, alpha: a });
    G.spr(c, 'foot_front', fR[0], fR[1], { anchor: 'pivot', alpha: a });
    // head + cheeks
    c.save(); headTf();
    G.spr(c, headName('front', eyeSuffix()), 0, 0, { alpha: a });
    const cL = G.anc('front_head', 'cheekL'), cR = G.anc('front_head', 'cheekR');
    const f = H.fill, w = H.wob;
    const csx = 1 + 0.85 * f + w * 0.06, csy = 1 + 0.72 * f - w * 0.04;
    G.spr(c, 'cheek_front', cR[0], cR[1], { anchor: 'pivot', sx: csx, sy: csy, alpha: a });
    G.spr(c, 'cheek_front', cL[0], cL[1], { anchor: 'pivot', sx: -csx, sy: csy, alpha: a });
    const wL = G.anc('front_head', 'whiskL'), wR = G.anc('front_head', 'whiskR');
    whiskers(c, wR[0] + f * 4, wR[1], 1, 0.08, 6, 30, a);
    whiskers(c, wL[0] - f * 4, wL[1], -1, 0.08, 6, 30, a);
    c.restore();
    // paws
    const hL = G.anc('front_body', 'handL'), hR = G.anc('front_body', 'handR');
    const mo = G.anc('front_head', 'mouth');
    const P = H.paw;
    const pawPos = (side, rest) => {
      let x = rest[0], y = rest[1];
      if (P.up > 0) { x = G.lerp(x, mo[0] + side * 4.5, P.up); y = G.lerp(y, mo[1] + hd + 3, P.up); }
      else if (P.up < 0) { x = x + side * 2 * -P.up; y = y - P.up * 24; }
      if (P.push > 0) {
        const ck = side > 0 ? cR : cL;
        const k = (Math.sin(G.t * 16 + (side > 0 ? 0 : Math.PI)) * 0.5 + 0.5);
        x = G.lerp(x, ck[0] + side * (6 + f * 10) - side * k * 10, P.push);
        y = G.lerp(y, ck[1] + hd + 4 + k * 6, P.push);
      }
      if (P.groom > 0) {
        const e = G.anc('front_head', side > 0 ? 'eyeR' : 'eyeL');
        const ph = G.t * 9 + (side > 0 ? 0 : 1.2);
        x = G.lerp(x, e[0] - side * 5 + Math.cos(ph) * 5, P.groom);
        y = G.lerp(y, e[1] + 10 + hd + Math.sin(ph) * 8, P.groom);
      }
      return [x, y];
    };
    const pR = pawPos(1, hR), pL = pawPos(-1, hL);
    if (P.hold) {
      const mx = (pR[0] + pL[0]) / 2, my = (pR[1] + pL[1]) / 2 - 4;
      G.spr(c, P.hold, mx, my, { rot: -1.3 + Math.sin(G.t * 20) * 0.05 * (P.nib || 0), scale: (1 / FS) * 0.95 * P.holdS, alpha: a });
    }
    G.spr(c, 'paw_front', pR[0], pR[1], { anchor: 'pivot', alpha: a });
    G.spr(c, 'paw_front', pL[0], pL[1], { anchor: 'pivot', sx: -1, alpha: a });
    c.restore();
  }

  function drawCurl(c, a) {
    c.save();
    c.scale(CURL_S, CURL_S);
    const br = Math.sin(H.breathPh) * (1 + (H.sigh || 0) * 1.6);   // an occasional deep sleepy sigh
    G.spr(c, 'curl', 0, 0, { sx: 1 + br * 0.008, sy: 1 + br * 0.028, alpha: a });
    const e = G.anc('curl', 'ear');
    // ear folded flat against the head while asleep: only a soft dark crease shows
    c.save();
    c.globalAlpha *= a;
    c.translate(e[0] - 2, e[1] + 6 - br * 1.0);
    c.rotate(0.28 + H.ears[0] * 0.08);
    const eg = c.createRadialGradient(0, 0, 1, 0, 0, 11);
    eg.addColorStop(0, 'rgba(78,58,45,0.62)'); eg.addColorStop(0.6, 'rgba(90,66,48,0.35)'); eg.addColorStop(1, 'rgba(90,66,48,0)');
    c.fillStyle = eg;
    c.scale(1, 0.42);
    c.beginPath(); c.arc(0, 0, 11, 0, TAU); c.fill();
    c.restore();
    c.strokeStyle = `rgba(60,42,30,${0.45 * a})`; c.lineWidth = 1.1; c.lineCap = 'round';
    c.beginPath(); c.moveTo(e[0] - 9, e[1] + 4 - br); c.quadraticCurveTo(e[0] - 1, e[1] + 1 - br, e[0] + 7, e[1] + 7 - br); c.stroke();
    c.restore();
  }

  function drawPose(c, pose, a) {
    if (pose === 'side') drawSide(c, a);
    else if (pose === 'front') drawFront(c, a);
    else drawCurl(c, a);
  }

  G.drawHamster = function (c) {
    c.save();
    c.translate(H.x, H.y - H.lift);
    // contact shadow
    const sw = H.pose === 'front' ? 42 : H.pose === 'curl' ? 70 : 66;
    c.save();
    c.rotate(H.tilt);
    const g = c.createRadialGradient(0, 0, 2, 0, 0, sw * G.HS);
    g.addColorStop(0, 'rgba(15,8,2,0.42)'); g.addColorStop(1, 'rgba(15,8,2,0)');
    c.fillStyle = g;
    c.scale(1, 0.16);
    c.beginPath(); c.arc(0, 0, sw * G.HS, 0, TAU); c.fill();
    c.restore();
    c.rotate(H.tilt);
    c.scale(G.HS * H.dir, G.HS);
    if (H.prev && H.poseK < 1) {
      // the old pose fades out underneath; the new one is drawn opaque on top
      drawPose(c, H.prev, 1 - H.poseK);
      drawPose(c, H.pose, 1);
    } else drawPose(c, H.pose, 1);
    c.restore();
  };

  // hit test (world point)
  G.hamsterHit = function (x, y) {
    const cy = H.pose === 'front' ? H.y - 60 * G.HS : H.y - 38 * G.HS;
    const rx = H.pose === 'front' ? 45 : 80, ry = H.pose === 'front' ? 70 : 50;
    const u = (x - H.x) / rx, v = (y - cy) / ry;
    return u * u + v * v < 1.3;
  };
  G.hamsterMouth = function () {
    if (H.pose === 'front') {
      const m = G.anc('front_head', 'mouth');
      return [H.x + m[0] * FS * G.HS * H.dir, H.y + m[1] * FS * G.HS];
    }
    const m = G.anc('side_head', 'mouth');
    return [H.x + m[0] * G.HS * H.dir, H.y + m[1] * G.HS];
  };

  function setPose(p) {
    if (H.pose === p) return;
    H.prev = H.pose; H.pose = p; H.poseK = 0;
  }
  H.setPose = setPose;

  // ======================================================== life (always)
  function life(dt) {
    H.breathPh += dt * TAU * (H.sleeping ? 0.75 : 2.1);
    if (H.poseK < 1) H.poseK = Math.min(1, H.poseK + dt / 0.16);
    // blink
    if (!H.sleeping) {
      if (H.blinkPh >= 0) { H.blinkPh += dt / 0.17; if (H.blinkPh >= 1) H.blinkPh = -1; }
      else if ((H.blinkT -= dt) <= 0) { H.blinkPh = 0; H.blinkT = G.rand(2.2, 6.5); if (Math.random() < 0.15) H.blinkT = 0.25; }
    }
    // ear twitches
    if ((H.earNext -= dt) <= 0) {
      const i = Math.random() < 0.6 ? 0 : 1;
      H.ears[i] = (Math.random() < 0.5 ? -1 : 1) * G.rand(0.12, 0.22);
      H.earNext = H.sleeping ? G.rand(3, 9) : G.rand(1.8, 6);
    }
    H.ears[0] *= Math.pow(0.02, dt); H.ears[1] *= Math.pow(0.02, dt);
    // head micro saccades & whisking (awake)
    if (!H.sleeping) {
      if ((H.headNext -= dt) <= 0) {
        H.headT = G.rand(-0.12, 0.1) + (H.sniffUp ? -0.12 : 0);
        H.tiltSideT = G.rand(-0.1, 0.1);
        H.headNext = G.rand(0.5, 2.2);
        if (Math.random() < 0.5) H.whiskT = G.rand(0.5, 1.4);
      }
      H.head += (H.headT - H.head) * Math.min(1, dt * 9);
      H.tiltSide += (H.tiltSideT - H.tiltSide) * Math.min(1, dt * 6);
      if (H.whiskT > 0) { H.whiskT -= dt; H.whisk = Math.min(0.12, H.whisk + dt * 0.6); }
      else H.whisk = Math.max(0.015, H.whisk - dt * 0.3);
      H.whiskPh += dt * TAU * 11;
    } else {
      H.head += (0 - H.head) * Math.min(1, dt * 3);
      H.whisk = 0;
    }
    H.headY = Math.sin(H.breathPh) * 0.3;
    // inside a narrow tunnel the ears fold back
    let tun = H.y > G.surfY(H.x) + 12 && !H.inWheel;
    if (tun) for (const r of B.rooms) { if (r.prog > 0.5 && Math.abs(H.x - r.cx) < r.rx * 0.8 && H.y < r.cy + r.ry && H.y > r.cy - r.ry) { tun = false; break; } }
    H.earFold += ((tun ? 1 : 0) - H.earFold) * Math.min(1, dt * 6);
    // cheeks
    const n = H.food.length + H.bed * 3;
    const target = n > 0 ? Math.min(1.25, Math.sqrt(n / 58) + 0.08) : 0;
    H.fill += (target - H.fill) * Math.min(1, dt * 6);
    H.wob *= Math.pow(0.001, dt);
    // paws smooth
    H.paw.up += (H.paw.upT - H.paw.up) * Math.min(1, dt * 14);
    H.tilt += (H.tiltT - H.tilt) * Math.min(1, dt * 10);
    // needs
    if (!H.sleeping) {
      H.energy -= dt / 200; H.thirst += dt / 150; H.bladder += dt / 170; H.hunger += dt / 140;
    }
  }

  // ====================================================== movement helper
  function placeAt(loc) {
    if (loc.surf !== undefined) { H.x = loc.surf; H.y = B.walkY(loc.surf); }
    else if (loc.room !== undefined) { const r = B.rooms[loc.room]; H.x = loc.x; H.y = B.floorY(r, loc.x); }
    else { const n = B.nodes[loc.node]; H.x = n.x; H.y = n.y; }
    H.loc = loc;
  }
  H.placeAt = placeAt;

  function follow(st, dt, speed) {
    const P = st.path;
    let rem = speed * dt;
    let mdx = 0, mdy = 0;
    while (rem > 0 && st.i < P.length - 1) {
      const q = P[st.i + 1];
      const dx = q[0] - H.x, dy = q[1] - H.y, d = Math.hypot(dx, dy);
      if (d <= rem) { H.x = q[0]; H.y = q[1]; st.i++; rem -= d; mdx += dx; mdy += dy; }
      else { H.x += dx / d * rem; H.y += dy / d * rem; mdx += dx / d * rem; mdy += dy / d * rem; rem = 0; }
    }
    const moved = speed * dt - rem;
    H.walkPh += moved / 34;
    // look ahead for orientation
    const j = Math.min(P.length - 1, st.i + 3);
    const ax = P[j][0] - H.x, ay = P[j][1] - H.y;
    if (Math.abs(ax) > 2) H.dir = ax > 0 ? 1 : -1;
    if (Math.hypot(ax, ay) > 1) H.tiltT = G.clamp(H.dir * Math.atan2(ay, Math.abs(ax) + 0.001), -1.0, 1.0);
    return st.i >= P.length - 1;
  }

  // ============================================================== actions
  const A = H.A = {};
  A.walk = (dest, opt) => ({
    name: 'walk', dest, opt: opt || {},
    start() {
      this.path = B.path(H.loc, dest); this.i = 0;
      if (this.path) { H.x = this.path[0][0]; H.y = this.path[0][1]; } else H.queue.length = 0;
    },
    update(dt) {
      if (!this.path) return true;
      setPose('side');
      H.moving = true; H.digging = false;
      if (H.replan) {
        const onSurf = Math.abs(H.y - B.walkY(H.x)) < 3 && H.x > G.T.x0 + 30 && H.x < G.T.x1 - 30;
        const rm = !onSurf && B.rooms.find(r => r.prog >= 1 && Math.abs(H.x - r.cx) < r.rx * 0.7 && Math.abs(H.y - B.floorY(r, H.x)) < 3);
        if (onSurf || rm) {
          H.replan = false; H.moving = false; H.tiltT = 0; H.queue.length = 0;
          H.loc = onSurf ? { surf: H.x } : { room: rm.id, x: H.x };
          return true;
        }
      }
      const sp = (this.opt.run || H.fill > 0.4) ? 175 : 125;
      this.v = Math.min(sp, (this.v || 40) + dt * 400);
      const done = follow(this, dt, this.v);
      if (done) { H.moving = false; H.loc = dest; H.tiltT = 0; return true; }
      return false;
    },
    stop() { H.moving = false; },
  });
  A.walkPts = (pts, loc) => ({
    name: 'walk', path: pts, i: 0, opt: {},
    start() { H.x = pts[0][0]; H.y = pts[0][1]; },
    update(dt) {
      setPose('side'); H.moving = true;
      this.v = Math.min(140, (this.v || 40) + dt * 400);
      if (follow(this, dt, this.v)) { H.moving = false; H.loc = loc; H.tiltT = 0; return true; }
      return false;
    },
    stop() { H.moving = false; },
  });
  A.idle = (dur, mode) => ({
    name: 'idle', t: 0,
    start() { setPose('side'); H.moving = false; H.tiltT = 0; H.sniffUp = mode === 'sniff'; },
    update(dt) {
      this.t += dt;
      if (mode === 'sniff' && Math.random() < dt * 0.8) H.whiskT = 0.8;
      if (this.t > dur) { H.sniffUp = false; return true; }
    },
  });
  A.face = (d) => ({ name: 'face', start() { H.dir = d; }, update() { return true; } });
  A.sit = (dur, mode) => ({
    name: 'sit', t: 0,
    start() {
      setPose('front'); H.moving = false; H.tiltT = 0;
      if (mode === 'look') { H.ears = [-0.15, -0.15]; H.whiskT = 1.2; }
    },
    update(dt) {
      this.t += dt;
      if (mode === 'groom') {
        H.paw.groom = Math.min(1, H.paw.groom + dt * 4) * (this.t < dur - 0.3 ? 1 : 0.5);
        H.eyes = this.t > 0.3 && this.t < dur - 0.3 ? 'shut' : 'half';
        H.tiltSideT = Math.sin(this.t * 2.2) * 0.12;
      }
      if (mode === 'drink') {
        H.tiltSideT = 0; H.headY = -2;
        if (Math.random() < dt * 2.2) { G.bottleBubble(); SND.bloop(); }
        H.thirst = Math.max(0, H.thirst - dt / 3);
      }
      if (mode === 'pet') H.eyes = 'half';
      if (this.t > dur) { H.paw.groom = 0; H.eyes = null; return true; }
    },
    stop() { H.paw.groom = 0; H.eyes = null; },
  });

  // stuff cheeks from a source: {bowl:true} | {item} | {hay:true}
  A.stuff = (src, opt) => ({
    name: 'stuff', t: 0, ph: 0, opt: opt || {},
    start() { setPose('front'); H.moving = false; H.tiltT = 0; H.lift = src.bowl ? 7 : 0; },
    update(dt) {
      const P = this.opt.fast ? 0.42 : 0.6;
      const prev = this.ph;
      this.ph += dt / P;
      const k = this.ph % 1, kp = prev % 1;
      const cross = (x) => (Math.floor(prev) < Math.floor(this.ph) && x === 1) || (kp < x && k >= x);
      H.paw.upT = k < 0.32 ? -0.8 : k < 0.68 ? 1 : 0;
      if (cross(0.32)) {
        // pick up
        let got = [];
        if (src.bowl) {
          const n = this.opt.fast ? 8 : 2;
          for (let i = 0; i < n && G.BOWL.seeds.length; i++) got.push(G.BOWL.seeds.pop().k);
        } else if (src.item) {
          const it = src.item;
          if (G.items.includes(it)) {
            if (it.type === 'tissue') { it.size -= 0.34; got.push('bed'); G.dirt(it.x, it.y - 6, 0, -40, 3, 'shred'); SND.rustle(); if (it.size <= 0.05) G.items.splice(G.items.indexOf(it), 1); }
            else { G.items.splice(G.items.indexOf(it), 1); got.push(it.k); }
          }
        } else if (src.hay) {
          if (G.HAY.amount > 0) { G.HAY.amount = Math.max(0, G.HAY.amount - 0.12); got.push('bed'); SND.rustle(); }
        }
        if (!got.length) { this.done = true; }
        this.got = got;
        H.paw.hold = got.length && got[0] !== 'bed' ? got[0] : null;
      }
      if (cross(0.68) && this.got && this.got.length) {
        for (const g of this.got) { if (g === 'bed') H.bed++; else H.food.push(g); }
        this.got = null; H.paw.hold = null;
        H.wob = 1;
        SND.pop(Math.min(1, H.fill));
        const cap = this.opt.cap || 30;
        if (H.food.length + H.bed * 3 >= cap) this.done = true;
        if (src.item && !G.items.includes(src.item)) this.done = true;
      }
      if (this.done && k >= 0.68) { H.paw.upT = 0; H.lift = 0; return true; }
      if (this.ph > 120) return true;
    },
    stop() { H.paw.upT = 0; H.paw.hold = null; H.lift = 0; },
  });

  // empty the cheeks into a room
  A.unload = (room, opt) => ({
    name: 'unload', t: 0, acc: 0, opt: opt || {},
    start() { setPose('front'); H.moving = false; H.tiltT = 0; H.paw.upT = 0; },
    update(dt) {
      this.t += dt;
      H.paw.push = Math.min(1, H.paw.push + dt * 5);
      if (this.t < 0.35) return false;
      const rate = this.opt.fast ? 34 : 14;
      this.acc += dt * rate;
      const m = G.hamsterMouth();
      while (this.acc >= 1) {
        this.acc -= 1;
        if (H.food.length) {
          const k = H.food.pop();
          if (room.kind === 'pantry') {
            const tgt = B.heapAdd(room, k, H.x + G.rand(-70, 70));
            const s = room.heap[room.heap.length - 1]; s.vis = false;
            G.fly.push({ k, x0: m[0], y0: m[1], x1: tgt[0], y1: tgt[1], t: 0, dur: G.rand(0.28, 0.5), ref: s, rot: s.rot });
          } else {
            // food carried into a non-pantry room: drop on the floor nearby
            G.fly.push({ k, x0: m[0], y0: m[1], x1: H.x + G.rand(-40, 40), y1: B.floorY(room, H.x) - 3, t: 0, dur: 0.4, ref: null, rot: G.rand(0, 6) });
          }
          H.wob = 0.6;
        } else if (H.bed > 0) {
          H.bed--;
          for (let i = 0; i < 6; i++) G.dirt(m[0], m[1], G.rand(-60, 60), G.rand(-80, -20), 1, 'shred');
          if (room.kind === 'bed') { room.nest = Math.min(1.4, room.nest + 0.09); room.puff = 1; }
          SND.rustle();
          this.acc -= 2;
        } else {
          H.paw.push = 0;
          return true;
        }
      }
      if (Math.random() < dt * 10) SND.tick(0.6);
    },
    stop() { H.paw.push = 0; },
  });

  // dig along an edge (and then its room)
  A.dig = (plan) => ({
    name: 'dig', t: 0,
    start() {
      this.e = B.edges[plan.edge];
      this.r = plan.room !== undefined ? B.rooms[plan.room] : null;
      this.s = this.e.prog * this.e.len;
      setPose('side');
      H.moving = false;
      this.phase = this.s >= this.e.cum[this.e.stampEnd - 1] - 1 ? 'room' : 'tunnel';
      this.rt = this.r ? Math.max(0, (this.r.prog - 0.28) * 5) : 0;
      this.st = 0;
      // resuming an interrupted dig: first walk along the part already dug
      this.approachTo = this.phase === 'room' ? this.e.cum[this.e.stampEnd - 1] : this.s;
      this.as = this.approachTo > 12 ? 0 : this.approachTo;
    },
    update(dt) {
      const e = this.e;
      if (this.as < this.approachTo) {
        this.as = Math.min(this.approachTo, this.as + 125 * dt);
        const p = posAt(e, this.as), q = posAt(e, Math.min(e.len, this.as + 10));
        H.x = p[0]; H.y = p[1];
        const ax = q[0] - p[0], ay = q[1] - p[1];
        if (Math.abs(ax) > 0.5) H.dir = ax > 0 ? 1 : -1;
        H.tiltT = G.clamp(H.dir * Math.atan2(ay, Math.abs(ax) + 0.001), -1.0, 1.0);
        H.moving = true; H.digging = false; H.walkPh += 125 * dt / 34;
        return false;
      }
      H.moving = false;
      H.digging = true;
      H.digPh += dt * TAU * 6.5;
      this.t += dt;
      if ((this.st -= dt) <= 0) { SND.scratch(0.8 + Math.random() * 0.4); this.st = G.rand(0.08, 0.16); }
      if (this.phase === 'tunnel' && H.replan) {
        // the child offered something: back out along the dug part and go see
        H.replan = false; H.digging = false; H.queue.length = 0;
        const pts = [];
        const s0 = Math.max(0, this.s - 12);
        for (let s = s0; s > 0; s -= 6) pts.push(posAt(e, s));
        pts.push(e.pts[0]);
        H.queue.unshift(A.walkPts(pts, { node: e.a }));
        return true;
      }
      if (this.phase === 'tunnel') {
        const endS = e.cum[e.stampEnd - 1];
        this.s = Math.min(endS, this.s + dt * 44);
        // position: body behind the dig front
        const p = posAt(e, Math.max(0, this.s - 12)), q = posAt(e, Math.min(e.len, this.s + 6));
        H.x = p[0]; H.y = p[1];
        const ax = q[0] - p[0], ay = q[1] - p[1];
        if (Math.abs(ax) > 0.5) H.dir = ax > 0 ? 1 : -1;
        H.tiltT = G.clamp(H.dir * Math.atan2(ay, Math.abs(ax) + 0.001), -1.0, 1.0);
        B.digEdgeTo(e, this.s / e.len);
        if (Math.random() < dt * 18) {
          const fx = H.x + Math.cos(H.tilt) * 55 * H.dir, fy = H.y - 14 + Math.sin(H.tilt) * 55 * H.dir;
          G.dirt(fx, fy, -H.dir * G.rand(60, 160), -G.rand(40, 120), 2);
        }
        if (Math.random() < dt * 1.2) G.addMound(B.E.x - 70, 0.6, 40);
        if (this.s >= endS - 0.5) {
          if (this.r) this.phase = 'room';
          else { e.prog = 1; finish(this, null); return true; }
        }
        return false;
      }
      // room
      const r = this.r;
      this.rt += dt;
      const k = Math.min(1, 0.28 + this.rt / 5);
      B.digRoomTo(r, k);
      // wander inside growing room, digging walls left/right
      const span = r.rx * 0.55 * k;
      const cxk = G.lerp(r.ex, r.cx, G.ease(Math.min(1, k * 1.4)));
      const sw = Math.sin(this.rt * 1.4);
      H.x = cxk + sw * span;
      H.y = B.floorY(r, H.x);
      H.dir = Math.cos(this.rt * 1.4) > 0 ? 1 : -1;
      H.tiltT = 0;
      if (Math.random() < dt * 20) {
        const fx = H.x + 50 * H.dir, fy = H.y - 30;
        G.dirt(fx, fy, -H.dir * G.rand(60, 150), -G.rand(30, 120), 2);
      }
      if (k >= 1) {
        r.prog = 1; e.prog = 1;
        finish(this, r);
        H.loc = { room: r.id, x: H.x };
        return true;
      }
      return false;
    },
    stop() { H.digging = false; },
  });
  function finish(a, r) {
    H.digging = false;
    if (r) {
      SND.chime();
      G.sparkle(r.cx, r.cy, 26);
      if (r.kind === 'toilet') r.sandA = 1;
      G.onRoomDone && G.onRoomDone(r);
    } else {
      const n = B.nodes[B.edges[a.e.id].b];
      H.loc = { node: n.id };
    }
  }
  function posAt(e, s) {
    let i = 1;
    while (i < e.cum.length - 1 && e.cum[i] < s) i++;
    const s0 = e.cum[i - 1], s1 = e.cum[i];
    const k = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
    return [G.lerp(e.pts[i - 1][0], e.pts[i][0], k), G.lerp(e.pts[i - 1][1], e.pts[i][1], k)];
  }

  A.sleep = (room, dur) => ({
    name: 'sleep', t: 0,
    start() {
      setPose('curl'); H.sleeping = true; H.moving = false; H.tiltT = 0;
      H.lift = room && room.nest > 0.1 ? Math.min(1.3, room.nest) * room.ry * 0.1 : 0;
      H.tapCount = 0;
    },
    update(dt) {
      this.t += dt;
      H.energy = Math.min(1, H.energy + dt / dur);
      H.sigh = Math.max(0, (H.sigh || 0) - dt * 0.5);
      if (Math.random() < dt / 9) H.sigh = 1;
      if (H.tapCount >= 3 || this.t > dur) {
        H.sleeping = false; H.lift = 0; setPose('side'); H.blinkPh = 0;
        return true;
      }
    },
    stop() { H.sleeping = false; H.lift = 0; },
  });

  A.eat = (room) => ({
    name: 'eat', t: 0,
    start() {
      setPose('front'); H.moving = false; H.tiltT = 0;
      const s = B.heapTake(room);
      if (!s) { this.none = true; return; }
      H.paw.hold = s.k; H.paw.holdS = 1;
      this.dur = G.rand(3.5, 5);
    },
    update(dt) {
      if (this.none) return true;
      this.t += dt;
      H.paw.upT = 0.9; H.paw.nib = 1;
      H.paw.holdS = Math.max(0.45, 1 - this.t / this.dur * 0.55);
      if (Math.random() < dt * 5) SND.nibble();
      if (Math.random() < dt * 3) { const m = G.hamsterMouth(); G.dirt(m[0], m[1] + 6, G.rand(-20, 20), 10, 1, '#d9d2c2'); }
      H.hunger = Math.max(0, H.hunger - dt / 5);
      if (this.t > this.dur) { H.paw.hold = null; H.paw.upT = 0; H.paw.nib = 0; return true; }
    },
    stop() { H.paw.hold = null; H.paw.upT = 0; H.paw.nib = 0; },
  });

  A.toilet = (room) => ({
    name: 'toilet', t: 0,
    start() { setPose('side'); H.moving = false; H.tiltT = 0; },
    update(dt) {
      this.t += dt;
      H.crouch = Math.min(1, H.crouch + dt * 4);
      if (this.t > 2.4) {
        H.crouch = 0; H.bladder = 0;
        room.wet.push({ x: H.x - H.dir * 30, a: 1 });
        return true;
      }
    },
    stop() { H.crouch = 0; },
  });

  A.wheel = (dur) => ({
    name: 'wheel', t: 0,
    start() { setPose('side'); this.y0 = H.y; this.st = 0; H.dir = Math.random() < 0.5 ? 1 : -1; },
    update(dt) {
      this.t += dt;
      const W = G.WHEEL;
      const bottom = W.y + W.r - 9;
      if (H.replan && this.t < dur && this.t > 0.3) { dur = this.t; H.replan = false; H.queue.length = 0; }
      const hop = Math.min(1, this.t / 0.3), out = Math.max(0, (this.t - dur) / 0.3);
      H.inWheel = true;
      H.y = G.lerp(this.y0, bottom, G.ease(hop) * (1 - G.ease(out)));
      H.x = W.x;
      H.tiltT = 0;
      if (hop >= 1 && out <= 0) {
        H.moving = true;
        const sp = 220;
        H.walkPh += dt * sp / 34;
        G.wheelV = H.dir * sp / W.r;
        if ((this.st -= dt) <= 0) { SND.wheel(); this.st = 0.22; }
        H.energy -= dt / 120;
      } else H.moving = false;
      if (out >= 1) { H.moving = false; H.inWheel = false; H.y = this.y0; return true; }
    },
    stop() { H.moving = false; H.inWheel = false; },
  });

  // react to a tap: stand up and look at the child
  A.react = () => ({
    name: 'react', t: 0,
    start() {
      this.front = !inTunnel();
      if (this.front) setPose('front');
      H.moving = false;
      H.ears = [-0.25, -0.25];
      H.whiskT = 1.5;
      H.blinkPh = 0;
      SND.squeak();
    },
    update(dt) {
      this.t += dt;
      if (!this.front) H.headT = -0.15;
      H.tiltSideT = Math.sin(this.t * 3) * 0.12;
      return this.t > 1.7;
    },
  });
  A.pet = () => ({
    name: 'pet', t: 0,
    start() { this.front = !inTunnel(); if (this.front) setPose('front'); H.moving = false; },
    update(dt) {
      this.t += dt;
      H.eyes = 'half';
      H.tiltSideT = Math.sin(this.t * 2) * 0.1;
      if (G.petting) this.t = Math.min(this.t, 0.2);
      if (this.t > 0.9) { H.eyes = null; return true; }
    },
    stop() { H.eyes = null; },
  });
  function inTunnel() {
    if (H.inWheel) return false;
    if (H.loc && (H.loc.surf !== undefined || H.loc.room !== undefined) && (!H.act || H.act.name !== 'walk')) return false;
    if (H.y < G.surfY(H.x) + 4) return false;
    const d = B.isDug(H.x, H.y - 40);
    return !(d && d.room);
  }

  // =========================================================== scheduler
  H.queueUp = function (list) { H.queue.push(...list); };
  H.interrupt = function (ov) {
    if (H.sleeping) {
      H.tapCount++;
      H.ears = [0.3, 0.2];
      H.breathPh += 0.5;
      SND.squeak && Math.random() < 0.3 && SND.squeak();
      return;
    }
    if (H.overlay) return;
    if (H.act && H.act.name === 'wheel') return;
    H.overlay = ov; ov.start && ov.start();
  };
  H.clear = function () {
    if (H.act && H.act.stop) H.act.stop();
    H.act = null; H.queue = [];
  };

  H.update = function (dt) {
    life(dt);
    if (H.overlay) {
      const done = H.overlay.update(dt);
      if (done) {
        H.overlay.stop && H.overlay.stop();
        H.overlay = null;
        // return to the pose the interrupted action wants
        if (H.act && H.act.name === 'walk') setPose('side');
        else if (H.act && ['stuff', 'unload', 'eat', 'sit'].includes(H.act.name)) setPose('front');
        else if (H.act && H.act.name === 'sleep') setPose('curl');
        else setPose('side');
      }
      return;
    }
    let guard = 0;
    while (guard++ < 5) {
      if (!H.act) {
        if (!H.queue.length) G.think();
        H.act = H.queue.shift();
        if (!H.act) return;
        H.act.start && H.act.start();
      }
      const done = H.act.update(dt);
      if (done) { H.act.stop && H.act.stop(); H.act = null; dt = 0; } else break;
    }
  };

  // flying seeds (cheek -> pantry heap)
  G.updateFly = function (dt) {
    for (const f of G.fly) {
      f.t += dt / f.dur;
      if (f.t >= 1 && !f.landed) {
        f.landed = true;
        if (f.ref) f.ref.vis = true;
        else {
          const r = B.rooms.find(r => r.kind === 'pantry' && r.prog >= 1);
          if (r) B.heapAdd(r, f.k, f.x1);
        }
        if (Math.random() < 0.5) SND.tick(0.8);
      }
    }
    G.fly = G.fly.filter(f => !f.landed);
  };
  G.drawFly = function (c) {
    for (const f of G.fly) {
      const t = G.clamp(f.t, 0, 1);
      const x = G.lerp(f.x0, f.x1, t);
      const y = G.lerp(f.y0, f.y1, t) - Math.sin(t * Math.PI) * 40;
      G.spr(c, f.k, x, y, { rot: f.rot + t * 6, scale: G.SEED_S });
    }
  };
})();
