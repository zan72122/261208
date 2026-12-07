'use strict';
// World simulation, the night→dawn director, input and the render loop.
(function (G) {
  const S = G.Scene;
  const L = S.L;
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, dpr = 1;
  const cam = { x: 800, y: 520, s: 1 };
  let view = { x0: 0, y0: 0, x1: G.VW, y1: G.VH };
  let H = null;

  // ------------------------------------------------------------- world ----
  const world = G.world = {
    time: 0, dt: 0, skyT: 0.04,
    wheel: { angle: 0, omega: 0, omegaMax: 2.2 * G.TAU, target: 0, rock: 0, rockV: 0, chips: [] },
    particles: [], ripples: [], bubbles: [], sparks: [],
    bowlJiggle: 0, bottleWobble: 0, houseShake: 0,
    fling: false, flingDone: false, flingT: 0,
    sleepy: 0, boost: 0, runAccum: 0, surge: 0,
    slow: 0, timeScale: 1, climaxT: 0,          // slow-motion close-up at the top speed
    meteor: null, bird: null,
    lastInput: -10, hintT: 0, hint: null,
    emitAcc: 0,
  };
  for (let i = 0; i < 7; i++) world.wheel.chips.push({ a: G.rand(0, G.TAU), z: G.rand(-14, 14), k: (Math.random() * 16) | 0, r: G.rand(0, 6), s: G.rand(0.4, 0.6) });

  world.kick = function (x, y, dir, power) {
    world.particles.push({
      x, y, vx: dir * G.rand(60, 240) * power, vy: -G.rand(140, 360) * power,
      rot: G.rand(0, 6.3), vr: G.rand(-12, 12), k: (Math.random() * 16) | 0, s: G.rand(0.3, 0.5), area: 0, dz: G.rand(-10, 16),
    });
  };
  world.tunnelPuff = function (x) {
    for (let i = 0; i < 2; i++) world.kick(x + G.rand(-12, 12), S.yM(x) - 4, G.rand(-0.6, 0.6), 0.55);
    if (Math.random() < 0.3) G.Audio.rustle(0.02, 0.08);
  };
  world.bubble = function () {
    world.bubbles.push({ x: L.bottle.tipX + G.rand(-12, 12), y: S.bottleTipY() - 118, r: G.rand(3, 6), t: 0 });
  };
  world.rockWheel = function (a) { world.wheel.rockV += a * 6; };
  world.onAsleep = function () { G.Audio.lullaby(); };

  // ---------------------------------------------------------- director ----
  const D = { phase: 'load', t: 0 };
  function setPhase(p) { D.phase = p; D.t = 0; }
  G.D = D;

  function* introSeq() {
    H.visible = false; H.mode = 'house';
    yield* H.wait(1.0);
    world.houseShake = 0.7; G.Audio.rustle(0.05, 0.2);
    yield* H.wait(0.8);
    yield* H.peekOut();
    setPhase('night1');
  }

  function* wheelSession(stopFn) {
    if (H.mode === 'house' || H.mode === 'door') yield* H.peekOut();
    if (H.mode !== 'wheel') yield* H.hopIntoWheel();
    yield* H.runWheel(stopFn);
    if (D.phase === 'night1' || D.phase === 'night2' || D.phase === 'fling') {
      // out of breath after a hard run: she stands and pants before hopping out
      if (H.exert > 0.3) yield* H.catchBreath(G.lerp(2.2, 4.0, H.exert));
      else yield* H.wait(0.3);
      yield* H.hopOutOfWheel();
    }
  }

  function* afterFling() {
    // she hops out and climbs the brand-new heap of bedding
    yield* H.climbMound();
    yield* H.idleAround(1.2);
    yield* H.burrow(S.moundInfo().x + G.rand(-60, 60));
  }

  function* lookAtYou() {
    G.Audio.sparkle();
    yield* H.standLook(1.5);
  }

  function* stirSeq() {
    yield* H.stir();
    while (true) yield;
  }

  function* dawnSeq() {
    if (H.mode === 'house' || H.mode === 'door') yield* H.peekOut();
    if (H.sink > 0 || H.mode === 'burrow') yield* H.popUp(H.x);
    if (H.mode === 'air') H.mode = 'floor';
    if (H.mode !== 'wheel') yield* H.hopIntoWheel();
    yield* H.runWheel(() => D.t > 17);
    yield* H.settleToSleep();
  }

  function* wakeSeq() {
    yield* H.wakeUp();
    yield* H.hopOutOfWheel();
    const m = S.moundInfo();
    if (m.height > 40) yield* H.spreadMound(8.5);
    yield* H.idleAround(0.6);
    world.flingDone = false;
    world.runAccum = 0;
    world.boost = 0;
    setPhase('night1');
  }

  function night2Choice() {
    const m = S.moundInfo();
    const opts = [
      ['explore', 2.2], ['groom', 1.4], ['eat', 1.3], ['drink', 1.0], ['wheel', 2.0],
      ['burrow', m.height > 50 ? 1.8 : 0], ['climb', m.height > 50 ? 1.2 : 0], ['home', 0.5],
    ];
    let tot = 0;
    for (const o of opts) tot += o[1];
    let r = Math.random() * tot;
    for (const o of opts) { r -= o[1]; if (r <= 0) return o[0]; }
    return 'explore';
  }

  function* activity(kind) {
    if (H.mode === 'wheel') yield* H.hopOutOfWheel();
    if (H.mode === 'house' || H.mode === 'door') yield* H.peekOut();
    switch (kind) {
      case 'explore': {
        yield* H.walkTo(G.rand(L.floorMin + 40, L.floorMax - 20));
        yield* H.idleAround(G.rand(1.2, 3));
        if (Math.random() < 0.5) yield* H.standLook(G.rand(0.8, 1.6));
        break;
      }
      case 'groom': yield* H.idleAround(0.5); yield* H.groom(G.rand(2.5, 4)); break;
      case 'eat': yield* H.eat(G.rand(3, 5)); break;
      case 'drink': yield* H.drink(G.rand(2.5, 4)); break;
      case 'burrow': yield* H.burrow(S.moundInfo().x + G.rand(-90, 90)); break;
      case 'climb': yield* H.climbMound(); break;
      case 'home': yield* H.goHome(G.rand(2.5, 4)); break;
      case 'wheel': {
        const end = world.time + G.rand(8, 14);
        yield* wheelSession(() => world.time > end || D.phase !== 'night2');
        break;
      }
    }
  }

  function updateDirector(dt) {
    D.t += dt;
    const w = world.wheel;
    switch (D.phase) {
      case 'intro':
        world.skyT = 0.04;
        break;
      case 'night1': {
        world.skyT = G.lerp(world.skyT, 0.04 + Math.min(0.25, D.t * 0.006), 0.05);
        if (world.skyT > 3.5) world.skyT = 0.02;
        if (H.running) world.runAccum += dt;
        world.sleepy = 0;
        // the drum gets faster and faster all by itself; taps make it faster still
        const auto = 0.22 + Math.min(1, world.runAccum / 21) * 0.80;
        w.target = Math.min(1.0, auto + world.boost);
        if (H.idle()) H.run(wheelSession(() => D.phase !== 'night1' && D.phase !== 'climax' && D.phase !== 'fling'), 'wheel');
        if (H.running && Math.abs(w.omega) >= w.omegaMax * 0.965 && !world.flingDone) startClimax();
        break;
      }
      case 'climax':
        w.target = 1.0;
        break;
      case 'fling': {
        world.flingT += dt;
        w.target = 1.0;
        if (world.flingT > 6.5) {
          world.fling = false;
          world.flingDone = true;
          setPhase('night2');
          D.night2Len = 56;
          D.afterFling = true;
        }
        break;
      }
      case 'night2': {
        world.skyT = G.lerp(0.3, 0.58, G.clamp(D.t / D.night2Len, 0, 1));
        w.target = Math.min(0.82, 0.48 + world.boost);
        if (H.idle()) {
          if (D.afterFling) { D.afterFling = false; H.run(afterFling(), 'after'); }
          else H.run(activity(night2Choice()), 'act');
        }
        if (D.t > D.night2Len && H.mode !== 'air' && H.mode !== 'door') {
          setPhase('dawn');
          H.run(dawnSeq(), 'dawn');
        }
        break;
      }
      case 'dawn': {
        world.skyT = G.lerp(0.58, 1.62, G.clamp(D.t / 34, 0, 1));
        world.sleepy = G.smooth(2, 9, D.t);
        w.target = G.lerp(0.55, 0.14, G.clamp(D.t / 17, 0, 1));
        if (D.t > 34) setPhase('sleep');
        break;
      }
      case 'sleep': {
        world.skyT = G.lerp(1.62, 2.15, G.clamp(D.t / 36, 0, 1));
        if (D.t > 36) setPhase('daylapse');
        break;
      }
      case 'daylapse': {
        world.skyT = Math.min(3.97, G.lerp(2.15, 3.97, G.easeInOut(G.clamp(D.t / 20, 0, 1))));
        if (D.t > 13 && !D.waking) { D.waking = true; H.run(wakeSeq(), 'wake'); }
        break;
      }
    }
    if (D.phase !== 'daylapse') D.waking = false;
    world.boost = Math.max(0, world.boost - dt * 0.035);
  }

  // top speed: time slows down and the camera moves in on her (fur streaming, ears flat,
  // paws gripping the tread) for a few seconds, then the bedding fountain bursts out
  function startClimax() {
    setPhase('climax');
    world.climaxT = 0;
    G.Audio.whoosh();
  }
  function updateClimax(rdt) {
    if (D.phase === 'climax') {
      world.climaxT += rdt;
      world.slow = G.approach(world.slow, 1, 4.5, rdt);
      if (world.climaxT > 3.6) startFling();
    } else {
      world.slow = G.approach(world.slow, 0, 3.5, rdt);
      if (world.slow < 0.002) world.slow = 0;
    }
    world.timeScale = G.lerp(1, 0.16, world.slow);
  }

  function startFling() {
    setPhase('fling');
    world.fling = true;
    world.flingT = 0;
    G.Audio.rustle(0.1, 0.3);
  }

  // -------------------------------------------------------- simulation ----
  function updateWheel(dt) {
    const w = world.wheel;
    const W = L.wheel;
    if (H.mode === 'wheel' && H.running) {
      const tgt = w.target * w.omegaMax * H.dir;
      w.omega = G.approach(w.omega, tgt, 1.5, dt);
    } else {
      w.omega *= Math.exp(-(H.mode === 'wheel' ? 1.2 : 0.35) * dt);
      if (Math.abs(w.omega) < 0.01) w.omega = 0;
    }
    // cradle rocking with her weight at the bottom
    w.rockV += (-9 * w.rock - 1.1 * w.rockV) * dt;
    w.rock += w.rockV * dt;
    w.angle += (w.omega + w.rockV) * dt;
    if (H.mode === 'wheel') {
      const s = Math.abs(w.omega) / w.omegaMax;
      let phiT;
      if (H.running) phiT = H.dir * (0.05 + 0.16 * s) + world.surge * H.dir;
      else phiT = G.clamp(-w.omega * 0.045, -0.5, 0.5) + w.rock;
      H.wheelPhi = G.approach(H.wheelPhi || 0, phiT, H.running ? 5 : 8, dt);
      const Rt = W.R - 9;
      H.x = W.cx + Math.sin(H.wheelPhi) * Rt;
      H.y = W.cy + Math.cos(H.wheelPhi) * Rt;
      H.rot = -H.wheelPhi;
    }
    world.surge = Math.max(0, (world.surge || 0) - dt * 0.5);
  }

  function updateParticles(dt) {
    const w = world.wheel;
    const s = Math.abs(w.omega) / w.omegaMax;
    // shavings kicked out behind her: a few near top speed, a fountain during the fling
    let rate = 0;
    if (H.mode === 'wheel' && H.running && s > 0.62) rate = (s - 0.62) * 22;
    if (world.fling) rate = 150 * G.smooth(0, 0.6, world.flingT) * (1 - G.smooth(5.6, 6.5, world.flingT));
    world.emitAcc += rate * dt;
    while (world.emitAcc >= 1) {
      world.emitAcc -= 1;
      const big = world.fling;
      world.particles.push({
        x: H.x - H.dir * G.rand(40, 75), y: H.y - G.rand(8, 26),
        vx: -H.dir * (big ? G.rand(380, 780) : G.rand(150, 380)), vy: -(big ? G.rand(600, 1050) : G.rand(250, 520)),
        rot: G.rand(0, 6.3), vr: G.rand(-14, 14), k: (Math.random() * 16) | 0, s: G.rand(0.4, 0.7),
        area: big ? 92 : 20, dz: G.rand(-22, 20),
      });
      if (big) S.deposit(G.rand(1010, 1460), -26, 22);
    }
    const g = 2000;
    for (let i = world.particles.length - 1; i >= 0; i--) {
      const p = world.particles[i];
      p.vy += g * dt;
      p.vx *= Math.exp(-0.25 * dt);
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.x < L.tank.x0 + 14) { p.x = L.tank.x0 + 14; p.vx = -p.vx * 0.3; }
      if (p.x > L.tank.x1 - 14) { p.x = L.tank.x1 - 14; p.vx = -p.vx * 0.3; }
      if (p.vy > 0 && p.y >= S.yM(p.x) + p.dz) {
        if (p.area) S.deposit(p.x, p.area, 14);
        world.particles.splice(i, 1);
      }
    }
    if (world.fling || world.particles.length) S.relaxBed(3, 0.9);
    // the drum sweeps bedding away from under itself
    for (let x = 1000; x <= 1470; x += 8) {
      const hcur = S.bedH(x);
      if (hcur > 22) S.deposit(x, -(hcur - 22) * 8, 4);
    }
  }

  function updateEffects(dt) {
    world.bowlJiggle = Math.max(0, world.bowlJiggle - dt * 1.5);
    world.bottleWobble = Math.max(0, world.bottleWobble - dt * 1.2);
    world.houseShake = Math.max(0, world.houseShake - dt * 1.2);
    for (let i = world.ripples.length - 1; i >= 0; i--) {
      world.ripples[i].t += dt;
      if (world.ripples[i].t > 0.8) world.ripples.splice(i, 1);
    }
    for (let i = world.sparks.length - 1; i >= 0; i--) {
      const sp = world.sparks[i];
      sp.t += dt; sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.vy += 60 * dt;
      if (sp.t > sp.life) world.sparks.splice(i, 1);
    }
    for (let i = world.bubbles.length - 1; i >= 0; i--) {
      const b = world.bubbles[i];
      b.t += dt; b.y -= (60 + b.t * 60) * dt;
      if (b.y < S.bottleTipY() - 260) world.bubbles.splice(i, 1);
    }
    if (world.meteor) { world.meteor.t += dt; if (world.meteor.t > world.meteor.dur) world.meteor = null; }
    if (world.bird) { world.bird.t += dt; if (world.bird.t > world.bird.dur) world.bird = null; }
    // occasional shooting star / passing bird on its own
    if (!world.meteor && S.nightness(world.skyT) > 0.8 && Math.random() < dt * 0.02) spawnMeteor();
    if (!world.bird && S.dayness(world.skyT) > 0.6 && Math.random() < dt * 0.05) spawnBird();
    // hints: a soft pulsing ring on something to touch
    const idle = world.time - world.lastInput;
    world.hintT += dt;
    if (world.hint) { world.hint.t += dt; if (world.hint.t > 2.6) world.hint = null; }
    if (!world.hint && idle > 7 && world.hintT > 6) {
      world.hintT = 0;
      if (D.phase === 'night1' && H.mode === 'wheel') world.hint = { x: L.wheel.cx, y: L.wheel.cy + 60, r: 120, t: 0 };
      else if (D.phase === 'night2') {
        const c = G.pick([[L.bowl.x + L.bowl.w / 2, S.bowlTop(), 70], [L.bottle.tipX, S.bottleTipY() - 120, 60],
          [L.wheel.cx, L.wheel.cy, 150], [S.moundInfo().x, S.yM(S.moundInfo().x) - 40, 90]]);
        world.hint = { x: c[0], y: c[1], r: c[2], t: 0 };
      }
    }
  }

  function spawnMeteor() {
    const W = L.window;
    const x0 = G.rand(W.x0 + 100, W.x1 - 200), y0 = G.rand(10, 160);
    world.meteor = { x0, y0, x1: x0 + G.rand(200, 340), y1: y0 + G.rand(90, 160), t: 0, dur: 0.9 };
  }
  function spawnBird() {
    const W = L.window;
    const ltr = Math.random() < 0.5;
    world.bird = { x0: ltr ? W.x0 - 40 : W.x1 + 40, x1: ltr ? W.x1 + 40 : W.x0 - 40, y: G.rand(120, 360), t: 0, dur: G.rand(3, 5) };
  }

  // ------------------------------------------------------------- input ----
  const pointer = { down: false, id: null, x: 0, y: 0, target: null, lastAng: 0, lastT: 0, moved: 0 };
  function toWorld(e) {
    const px = e.clientX * dpr, py = e.clientY * dpr;
    return [(px - (cw / 2 - cam.x * cam.s)) / cam.s, (py - (ch / 2 - cam.y * cam.s)) / cam.s];
  }
  function ripple(x, y, big) {
    world.ripples.push({ x, y, t: 0, big: !!big });
  }
  function sparkle(x, y, n) {
    for (let i = 0; i < (n || 8); i++) {
      const a = G.rand(0, G.TAU), v = G.rand(60, 180);
      world.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, t: 0, life: G.rand(0.5, 0.9) });
    }
  }
  const asleep = () => D.phase === 'sleep' || (D.phase === 'dawn' && H.sleeping) || (D.phase === 'daylapse' && !D.waking);
  const locked = () => D.phase === 'intro' || D.phase === 'climax' || D.phase === 'dawn' || D.phase === 'sleep' || D.phase === 'daylapse' || D.phase === 'fling' || H.mode === 'air';

  function onTap(x, y) {
    world.lastInput = world.time;
    world.hint = null;
    if (D.phase === 'climax') { ripple(x, y); G.Audio.pop(); return; }
    const W = L.wheel;
    const B = L.bowl, Bo = L.bottle, Ho = L.house, Wi = L.window;
    // the hamster herself
    if (H.hit(x, y)) {
      ripple(x, y);
      if (asleep() || H.sleeping) { if (H.sleeping) { H.run(stirSeq(), 'stir'); G.Audio.pop(0); } return; }
      if (H.mode === 'wheel' && H.running) {
        world.boost = Math.min(0.7, world.boost + 0.16); world.surge = 0.22;
        world.wheel.omega += world.wheel.omegaMax * 0.06 * H.dir;
        G.Audio.pop(3 + (world.boost * 6 | 0)); sparkle(x, y, 6);
        return;
      }
      if (H.mode === 'floor' && !locked()) { H.run(lookAtYou(), 'look'); sparkle(x, y - 40, 10); return; }
      G.Audio.pop();
      return;
    }
    // the wheel
    const dx = x - W.cx, dy = y - W.cy;
    if (dx * dx + dy * dy < (W.R + 30) * (W.R + 30)) {
      ripple(x, y);
      const w = world.wheel;
      if (H.sleeping) { world.rockWheel(0.06); G.Audio.pop(1); return; }
      if (H.mode === 'wheel' && H.running) {
        world.boost = Math.min(0.7, world.boost + 0.14); world.surge = 0.18;
        w.omega += w.omegaMax * 0.05 * H.dir;
        G.Audio.pop(2 + (Math.min(1, Math.abs(w.omega) / w.omegaMax) * 5 | 0));
        return;
      }
      if (H.mode !== 'wheel') w.omega += w.omegaMax * 0.25;
      G.Audio.pop(2);
      if ((D.phase === 'night2') && H.mode !== 'air') {
        const end = world.time + G.rand(10, 15);
        H.run(wheelSession(() => world.time > end || D.phase !== 'night2'), 'wheel');
      } else if (D.phase === 'night1' && H.taskName !== 'wheel' && H.mode !== 'air') {
        H.run(wheelSession(() => D.phase !== 'night1' && D.phase !== 'climax' && D.phase !== 'fling'), 'wheel');
      }
      return;
    }
    // window: shooting star at night, a bird by day
    if (x > Wi.x0 && x < Wi.x1 && y > 0 && y < Math.min(Wi.y1, L.tank.top + 380) && !(Math.abs(x - Bo.tipX) < 70)) {
      if (S.nightness(world.skyT) > 0.4) { spawnMeteor(); G.Audio.shimmer(); }
      else { spawnBird(); G.Audio.chirp(0.05); }
      ripple(x, y);
      return;
    }
    // bottle
    const tipY = S.bottleTipY();
    if (Math.abs(x - Bo.tipX) < 70 && y > tipY - 390 && y < tipY + 20) {
      ripple(x, y); world.bottleWobble = 1; G.Audio.plip(); world.bubble(); world.bubble();
      if (!locked() && !asleep()) H.run(activity('drink'), 'drink');
      return;
    }
    // bowl
    if (x > B.x - 10 && x < B.x + B.w + 10 && y > S.bowlTop() - 50 && y < S.yF(B.x + B.w / 2) + 20) {
      ripple(x, y); world.bowlJiggle = 1; G.Audio.crunch();
      if (!locked() && !asleep()) H.run(activity('eat'), 'eat');
      return;
    }
    // house
    const hb = S.houseBase();
    if (x > Ho.x && x < Ho.x + Ho.w && y > hb - Ho.h && y < hb) {
      ripple(x, y); world.houseShake = 0.5; G.Audio.pop(4);
      if (!locked() && !asleep() && H.mode !== 'house' && H.mode !== 'door') H.run(activity('home'), 'home');
      return;
    }
    // bedding
    if (y > S.yB(x) - 70 && y < L.tank.bottom && x > L.tank.x0 && x < L.tank.x1) {
      ripple(x, y);
      G.Audio.rustle(0.04, 0.1);
      for (let i = 0; i < 4; i++) world.kick(x + G.rand(-10, 10), Math.min(y, S.yM(x)), G.rand(-1, 1), 0.6);
      if (locked() || asleep()) return;
      const mh = S.bedH(x) - 30;
      const tx = G.clamp(x, L.floorMin, L.floorMax);
      const prep = function* () {
        if (H.mode === 'wheel') yield* H.hopOutOfWheel();
        if (H.mode === 'house' || H.mode === 'door') yield* H.peekOut();
      };
      if (mh > 45 && Math.abs(x - S.moundInfo().x) < 260) H.run((function* () { yield* prep(); yield* H.burrow(tx); })(), 'burrow');
      else H.run((function* () { yield* prep(); yield* H.walkTo(tx); yield* H.idleAround(1.2); })(), 'go');
      return;
    }
    ripple(x, y);
    G.Audio.pop();
  }

  function onDrag(x, y, dt) {
    const W = L.wheel;
    if (pointer.target === 'wheel') {
      const ang = Math.atan2(y - W.cy, x - W.cx);
      let d = ang - pointer.lastAng;
      if (d > Math.PI) d -= G.TAU;
      if (d < -Math.PI) d += G.TAU;
      pointer.lastAng = ang;
      const w = world.wheel;
      if (D.phase === 'climax') return;
      if (H.sleeping) { world.rockWheel(G.clamp(d, -0.05, 0.05)); return; }
      w.omega = G.lerp(w.omega, G.clamp(d / Math.max(dt, 0.008), -w.omegaMax, w.omegaMax), 0.3);
      if (H.mode === 'wheel' && H.running) world.boost = Math.min(0.7, world.boost + Math.abs(d) * 0.04);
    } else if (pointer.target === 'floor' && !locked() && !asleep() && (H.mode === 'floor') && H.taskName !== 'burrow') {
      const tx = G.clamp(x, L.floorMin, L.floorMax);
      if (Math.abs(tx - (pointer.follow || -999)) > 30) {
        pointer.follow = tx;
        H.run((function* () { yield* H.walkTo(tx, { noStop: true }); yield* H.idleAround(1.5); })(), 'follow');
      }
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    G.Audio.init();
    if (pointer.down) return;
    pointer.down = true; pointer.id = e.pointerId;
    const [x, y] = toWorld(e);
    pointer.x = x; pointer.y = y; pointer.moved = 0; pointer.lastT = performance.now();
    const W = L.wheel;
    const dx = x - W.cx, dy = y - W.cy;
    pointer.target = dx * dx + dy * dy < (W.R + 30) ** 2 ? 'wheel' : (y > S.yB(x) - 70 && y < L.tank.bottom ? 'floor' : null);
    pointer.lastAng = Math.atan2(dy, dx);
    pointer.follow = null;
    onTap(x, y);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointer.down || e.pointerId !== pointer.id) return;
    e.preventDefault();
    const [x, y] = toWorld(e);
    const now = performance.now();
    const dt = (now - pointer.lastT) / 1000;
    pointer.lastT = now;
    pointer.moved += Math.hypot(x - pointer.x, y - pointer.y);
    pointer.x = x; pointer.y = y;
    if (pointer.moved > 25) { world.lastInput = world.time; onDrag(x, y, dt); }
  });
  const up = (e) => { if (e.pointerId === pointer.id) { pointer.down = false; pointer.target = null; } };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  // ------------------------------------------------------------ render ----
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = Math.max(1, Math.round(window.innerWidth * dpr));
    ch = Math.max(1, Math.round(window.innerHeight * dpr));
    canvas.width = cw; canvas.height = ch;
  }
  window.addEventListener('resize', resize);

  function updateCamera(dt) {
    const portrait = cw < ch * 1.1;
    const FW = portrait ? 780 : 1440, FH = 940;
    // gentle close-up on her heavy eyelids and sleeping face in the morning
    const sleepy = H && (H.sleeping || H.lid >= 0) && (D.phase === 'sleep' || D.phase === 'dawn' || (D.phase === 'daylapse' && D.t < 2.5));
    // and a quick push-in during the slow-motion climax
    const climax = D.phase === 'climax' || world.slow > 0.05;
    const zoomT = climax ? 1 + 1.9 * (D.phase === 'climax' ? 1 : world.slow) : sleepy ? 1.55 : 1;
    const rate = climax ? 3.2 : (cam.z || 1) > 1.6 ? 2.5 : 0.45;
    cam.z = dt > 0 ? G.approach(cam.z || 1, zoomT, rate, dt) : zoomT;
    const zf = G.clamp((cam.z - 1) / 0.55, 0, 1);
    cam.s = Math.min(cw / FW, ch / FH) * cam.z;
    let tx = 800, ty = 530;
    if (portrait) {
      tx = G.clamp(H ? H.x : 800, FW / 2 + 20, G.VW - FW / 2 - 20);
      ty = Math.max(600, ch / (2 * Math.min(cw / FW, ch / FH)) - 20);   // keep the room's top edge on screen
    }
    if (H) {
      const fx = climax || cam.z > 1.6 ? H.x + H.dir * 10 : H.x - 40, fy = climax || cam.z > 1.6 ? H.y - 45 : H.y - 80;
      tx = G.lerp(tx, fx, zf); ty = G.lerp(ty, fy, zf);
    }
    const pr = climax ? 4 : 1.5;
    cam.x = dt > 0 ? G.approach(cam.x, tx, pr, dt) : tx;
    cam.y = dt > 0 ? G.approach(cam.y, ty, pr, dt) : ty;
    view = { x0: cam.x - cw / 2 / cam.s, x1: cam.x + cw / 2 / cam.s, y0: cam.y - ch / 2 / cam.s, y1: cam.y + ch / 2 / cam.s };
  }

  function drawEffects() {
    for (const r of world.ripples) {
      const p = r.t / 0.8;
      ctx.strokeStyle = `rgba(255,255,255,${0.55 * (1 - p)})`;
      ctx.lineWidth = 5 * (1 - p) + 1;
      ctx.beginPath(); ctx.arc(r.x, r.y, 20 + 60 * G.easeOut(p), 0, G.TAU); ctx.stroke();
    }
    for (const sp of world.sparks) {
      const a = 1 - sp.t / sp.life;
      ctx.fillStyle = `rgba(255,248,215,${a})`;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 4 * a + 1, 0, G.TAU); ctx.fill();
    }
    if (world.hint) {
      const h = world.hint;
      for (let i = 0; i < 2; i++) {
        const p = ((h.t * 0.8 + i * 0.5) % 1);
        const a = Math.sin(Math.min(1, h.t / 0.6) * Math.PI / 2) * (1 - Math.min(1, Math.max(0, h.t - 2) / 0.6));
        ctx.strokeStyle = `rgba(255,250,230,${0.5 * (1 - p) * a})`;
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(h.x, h.y, h.r * (0.5 + 0.6 * p), 0, G.TAU); ctx.stroke();
      }
    }
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, cw, ch);
    ctx.setTransform(cam.s, 0, 0, cam.s, cw / 2 - cam.x * cam.s, ch / 2 - cam.y * cam.s);
    const t = world.skyT, time = world.time;
    const Wi = L.window;
    // wall around the painted room (leaving the window open)
    ctx.beginPath();
    ctx.rect(view.x0 - 5, view.y0 - 5, view.x1 - view.x0 + 10, view.y1 - view.y0 + 10);
    ctx.rect(Wi.x0, Wi.y0, Wi.x1 - Wi.x0, Wi.y1 - Wi.y0);
    ctx.fillStyle = 'rgb(214,203,186)';
    ctx.fill('evenodd');
    ctx.drawImage(S.roomCanvas, 0, 0, G.VW, G.VH);
    S.drawTank(ctx, view);
    // back of the cage
    S.drawBottle(ctx, world.bottleWobble);
    for (const b of world.bubbles) {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(b.x + Math.sin(b.t * 9) * 2, b.y, b.r, 0, G.TAU); ctx.stroke();
    }
    S.drawBedTop(ctx);
    ctx.save();
    if (world.houseShake > 0) ctx.translate(Math.sin(time * 50) * 3 * world.houseShake, 0);
    S.drawHouse(ctx);
    ctx.restore();
    if (H.mode === 'door') H.draw(ctx);
    const wv = world.timeScale < 0.999 ? Object.assign({}, world.wheel, { omega: world.wheel.omega * world.timeScale }) : world.wheel;
    S.drawWheelBack(ctx, wv);
    if (H.mode === 'wheel') { H.drawShadow(ctx); H.draw(ctx); }
    S.drawWheelFront(ctx, wv);
    if (H.mode === 'floor' || H.mode === 'air') { H.drawShadow(ctx); H.draw(ctx); }
    S.drawBowl(ctx, world.bowlJiggle);
    for (const p of world.particles) S.drawChip(ctx, p.k, p.x, p.y, p.rot, p.s);
    S.drawBedFront(ctx);
    S.drawTankFront(ctx, view, time);
    // light and shade (only on what is drawn), then the sky behind the window
    S.drawLighting(ctx, view, t, time, { dt: world.dt });
    const sky = S.renderSkyCanvas(Math.min(2, cam.s), t, time, { dt: world.dt, meteor: world.meteor, bird: world.bird });
    ctx.globalCompositeOperation = 'destination-over';
    ctx.drawImage(sky, Wi.x0, Wi.y0, Wi.x1 - Wi.x0, Wi.y1 - Wi.y0);
    ctx.globalCompositeOperation = 'source-over';
    S.drawMotes(ctx, time, world.dt);
    const light = S.rimLight(t);
    light.dark = G.clamp(S.darkAmount(t) * 1.6, 0, 1);
    H.drawLit(ctx, light);
    drawEffects();
  }

  // -------------------------------------------------------------- loop ----
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000 || 0));
    last = now;
    step(dt);
    render();
  }
  // world -> css pixel position (used by automated checks)
  G.camToCss = (x, y) => [((x - cam.x) * cam.s + cw / 2) / dpr, ((y - cam.y) * cam.s + ch / 2) / dpr];
  // for automated checks: run the simulation ahead without drawing
  G.fastForward = function (sec) {
    const n = Math.round(sec * 30);
    for (let i = 0; i < n; i++) step(1 / 30);
  };
  function step(rdt) {
    updateClimax(rdt);
    const dt = rdt * world.timeScale;      // simulation time (slowed during the climax)
    world.dt = dt;
    world.time += dt;
    updateDirector(dt);
    H.update(dt, world);
    updateWheel(dt);
    updateParticles(dt);
    updateEffects(dt);
    updateCamera(rdt);
    G.Audio.update(rdt, {
      wheelSpeed: Math.abs(world.wheel.omega) / world.wheel.omegaMax * world.timeScale,
      wheelRevs: world.wheel.omega * dt / G.TAU,
      running: H.mode === 'wheel' && H.running && world.slow < 0.3,
      slow: world.slow,
      stepRate: (4 + 14 * Math.abs(world.wheel.omega) / world.wheel.omegaMax) * world.timeScale,
      fling: world.fling,
      night: S.nightness(world.skyT),
      day: S.dayness(world.skyT),
    });
  }

  async function start() {
    resize();
    await S.load();
    const rimImg = S.img.hamster_rim;
    H = new G.Hamster(window.HAMSTER_META, S.img.hamster, {
      warm: G.tinted(rimImg, 'rgb(255,196,128)'),
      cool: G.tinted(rimImg, 'rgb(150,176,255)'),
    });
    G.H = H;
    updateCamera(0);
    setPhase('intro');
    H.run(introSeq(), 'intro');
    document.getElementById('veil').classList.add('gone');
    requestAnimationFrame((t) => { last = t; frame(t); });
  }
  start().catch((e) => { console.error(e); });
})(window.G);
