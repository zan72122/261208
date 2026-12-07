'use strict';
// The Roborovski hamster: sprite drawing (fur atlas + live whiskers, breathing,
// blinking, eye glint, rim light) and her behaviours, written as generator tasks.
(function (G) {
  const S = G.Scene;
  const BLINK = {
    sit: ['sit_half', 'sit_closed'], sit_sniff: ['sit_half', 'sit_closed'],
    sit_look: [null, 'sit_look_closed'], up: [null, 'up_closed'], up_look: [null, 'up_closed'],
    loaf_half: [null, 'loaf_closed'],
  };
  const EYES_SHUT = /closed|curl|groom|loaf_half/;

  class Hamster {
    constructor(meta, atlas, rimAtlas) {
      this.meta = meta;
      this.atlas = atlas;
      this.rim = rimAtlas;
      this.k = G.CM / meta.pxPerCm;        // game units per sprite pixel
      this.x = S.L.house.doorX; this.y = S.houseBase();
      this.dir = 1; this.rot = 0; this.scale = 1;
      this.pose = 'sit';
      this.mode = 'house';                 // house | door | floor | wheel | air | burrow
      this.alpha = 1;
      this.sink = 0;                       // how deep in the bedding (burrowing)
      this.t = 0;
      this.nextBlink = 2; this.blinkT = -1;
      this.whisk = 0; this.whiskAmp = 0.05; this.whiskRate = 2; this.whiskBout = 0;
      this.breathRate = 1.9; this.breathAmp = 0.012; this.breath = 0;
      this.twitch = 0;
      this.task = null; this.taskName = '';
      this.busyLock = 0;
      this.gait = 0;
      this.sleeping = false;
      this.visible = false;
    }

    frame(name) { return this.meta.frames[name] || this.meta.frames.sit; }

    // ------------------------------------------------------------ tasks --
    run(gen, name) {
      // whatever she was doing, make her state sane before the new task starts
      this.running = false;
      const self = this;
      const needRecover = this.sink > 0 || this.mode === 'burrow' || this.mode === 'air';
      this.task = needRecover ? (function* () { yield* self.recover(); yield* gen; })() : gen;
      this.taskName = name || '';
    }
    *recover() {
      if (this.mode === 'air') {
        if (this.x > S.L.floorMax + 20) { this.mode = 'wheel'; }
        else { this.mode = 'floor'; this.placeFloor(G.clamp(this.x, S.L.floorMin, S.L.floorMax)); }
        this.rot = 0;
      }
      if (this.mode === 'burrow' || this.sink > 0) yield* this.popUp(G.clamp(this.x, S.L.floorMin + 20, S.L.floorMax - 10));
      if (this.mode === 'floor') { this.alpha = 1; this.scale = 1; this.visible = true; }
    }
    idle() { return !this.task; }
    update(dt, world) {
      this.t += dt;
      this.world = world;
      if (this.task) {
        const r = this.task.next(dt);
        if (r.done) { this.task = null; this.taskName = ''; }
      }
      // blinking
      this.nextBlink -= dt;
      if (this.nextBlink <= 0 && !this.sleeping) {
        this.blinkT = 0;
        this.nextBlink = G.rand(2.2, 6.5);
        if (Math.random() < 0.2) this.nextBlink = 0.35;   // double blink
      }
      if (this.blinkT >= 0) { this.blinkT += dt; if (this.blinkT > 0.22) this.blinkT = -1; }
      // whiskers: bouts of fast whisking (sniffing), otherwise slow drift
      this.whiskBout -= dt;
      if (this.whiskBout <= 0) {
        const sniff = !this.sleeping && Math.random() < 0.55;
        this.whiskRate = sniff ? G.rand(7, 11) : G.rand(0.6, 1.6);
        this.whiskAmp = this.sleeping ? 0.015 : sniff ? G.rand(0.07, 0.12) : 0.03;
        this.whiskBout = sniff ? G.rand(0.5, 1.6) : G.rand(0.8, 2.5);
      }
      this.whisk += dt * this.whiskRate * G.TAU;
      this.breath += dt * this.breathRate * G.TAU;
      this.twitch = Math.max(0, this.twitch - dt * 3);
    }

    *wait(sec) { let t = 0; while (t < sec) t += yield; }

    // stand on the floor at x
    placeFloor(x) {
      this.x = x;
      this.y = S.yM(x) + this.sink;
      const sl = S.slope(x);
      this.rot = G.clamp(-Math.atan(sl) * 0.8, -0.6, 0.6);
    }

    // scurry along the bedding, Roborovski style: quick bursts and short stops
    *walkTo(tx, opt) {
      opt = opt || {};
      tx = G.clamp(tx, S.L.floorMin, S.L.floorMax);
      const fast = opt.fast !== false;
      let v = 0;
      let burst = G.rand(140, 320);
      while (Math.abs(tx - this.x) > 4) {
        const dt = yield;
        const d = tx - this.x;
        this.dir = d > 0 ? 1 : -1;
        const vmax = fast ? 430 : 210;
        v = Math.min(vmax, v + 1800 * dt);
        const step = Math.min(Math.abs(d), v * dt);
        this.placeFloor(this.x + this.dir * step);
        burst -= step;
        if (fast) { this.gait += step / 105; this.pose = 'run' + (Math.floor(this.gait * 8) % 8); }
        else { this.gait += step / 70; this.pose = 'walk' + (Math.floor(this.gait * 6) % 6); }
        if (burst <= 0 && Math.abs(d) > 120 && !opt.noStop) {
          // a tiny pause to sniff — very Roborovski
          v = 0;
          this.pose = Math.random() < 0.5 ? 'sit' : 'sit_sniff';
          yield* this.wait(G.rand(0.15, 0.45));
          burst = G.rand(140, 320);
        }
      }
      this.placeFloor(tx);
      this.pose = 'sit';
    }

    *idleAround(sec) {
      let t = 0;
      this.pose = 'sit';
      while (t < sec) {
        const r = Math.random();
        let d = G.rand(0.6, 1.6);
        if (r < 0.25) this.pose = 'sit_sniff';
        else if (r < 0.45) this.pose = 'sit_look';
        else this.pose = 'sit';
        if (r > 0.9 && this.mode === 'floor') {   // tiny shuffle
          const nx = G.clamp(this.x + G.rand(-25, 25), S.L.floorMin, S.L.floorMax);
          yield* this.walkTo(nx, { fast: false, noStop: true });
          d = 0.3;
        }
        let tt = 0;
        while (tt < d) { const dt = yield; tt += dt; t += dt; if (t >= sec) break; }
      }
      this.pose = 'sit';
    }

    *standLook(sec) {
      this.pose = 'up';
      yield* this.wait(0.35);
      this.pose = 'up_look';
      yield* this.wait(sec);
      this.pose = 'up';
      yield* this.wait(0.25);
      this.pose = 'sit';
    }

    *groom(sec) {
      let t = 0;
      while (t < sec) {
        const dt = yield;
        t += dt;
        this.pose = 'groom' + (Math.floor(t * 7) % 4);
      }
      this.pose = 'sit';
    }

    *eat(sec) {
      const B = S.L.bowl;
      yield* this.walkTo(B.x + B.w * 0.5 + G.rand(-30, 30));
      this.dir = Math.random() < 0.5 ? 1 : -1;
      this.pose = 'sit';
      yield* this.wait(0.3);
      let t = 0, crunch = 0;
      while (t < sec) {
        const dt = yield;
        t += dt;
        this.pose = 'eat' + (Math.floor(t * 5) % 2);
        crunch -= dt;
        if (crunch <= 0) { crunch = G.rand(0.35, 0.7); G.Audio.crunch(); }
        this.world.bowlJiggle = Math.max(this.world.bowlJiggle, 0.25);
      }
      this.pose = 'sit';
    }

    *drink(sec) {
      const B = S.L.bottle;
      const f = this.frame('drink0');
      const nx = f.a.nose[0] * this.k;
      yield* this.walkTo(B.tipX + nx);
      this.dir = -1;
      this.placeFloor(B.tipX + nx);
      let t = 0, plip = 0.4;
      while (t < sec) {
        const dt = yield;
        t += dt;
        this.pose = 'drink' + (Math.floor(t * 3) % 2);
        plip -= dt;
        if (plip <= 0) { plip = G.rand(0.5, 1.0); G.Audio.plip(); this.world.bubble(); }
      }
      this.pose = 'sit';
    }

    // hop over the front rim into the wheel
    *hopIntoWheel() {
      const W = S.L.wheel;
      yield* this.walkTo(S.L.floorMax - 10);
      this.dir = 1;
      this.pose = 'sit_sniff';
      yield* this.wait(0.2);
      const x0 = this.x, y0 = this.y;
      const x1 = W.cx - 20, y1 = W.cy + W.R - 6;
      this.mode = 'air';
      G.Audio.boing();
      let t = 0;
      const dur = 0.42;
      while (t < dur) {
        t += yield;
        const p = G.clamp(t / dur, 0, 1);
        this.x = G.lerp(x0, x1, p);
        this.y = G.lerp(y0, y1, p) - Math.sin(p * Math.PI) * 90;
        this.rot = G.lerp(-0.35, 0.2, p);
        this.pose = 'run2';
      }
      this.mode = 'wheel';
      this.wheelPhi = 0;
      this.rot = 0;
      this.pose = 'sit';
    }

    *hopOutOfWheel() {
      const W = S.L.wheel;
      this.dir = -1;
      this.pose = 'sit_sniff';
      yield* this.wait(0.25);
      const x0 = this.x, y0 = this.y;
      const x1 = S.L.floorMax - 30, y1 = S.yM(S.L.floorMax - 30);
      this.mode = 'air';
      G.Audio.boing();
      let t = 0;
      const dur = 0.45;
      while (t < dur) {
        t += yield;
        const p = G.clamp(t / dur, 0, 1);
        this.x = G.lerp(x0, x1, p);
        this.y = G.lerp(y0, y1, p) - Math.sin(p * Math.PI) * 80;
        this.rot = G.lerp(-0.2, 0.3, p) * -1;
        this.pose = 'run2';
      }
      this.mode = 'floor';
      this.placeFloor(x1);
      this.pose = 'sit';
    }

    // run in the wheel until stopFn() says so; the wheel speed is driven by main
    *runWheel(stopFn) {
      const w = this.world.wheel;
      this.running = true;
      while (!stopFn()) {
        const dt = yield;
        const s = Math.abs(w.omega) / w.omegaMax;
        const f = 1.4 + 8.0 * Math.pow(s, 0.8);      // strides per second
        this.gait += dt * f;
        const sleepy = this.world.sleepy;
        this.pose = (sleepy > 0.5 ? 'runz' : 'run') + (Math.floor(this.gait * 8) % 8);
        this.runSpeed = s;
      }
      this.running = false;
      // let the drum slow down under her
      this.pose = 'sit';
      while (Math.abs(w.omega) > w.omegaMax * 0.06) {
        const dt = yield;
        const s = Math.abs(w.omega) / w.omegaMax;
        if (s > 0.15) { this.gait += dt * (1 + 5 * s); this.pose = 'walk' + (Math.floor(this.gait * 6) % 6); }
        else this.pose = 'sit';
      }
      this.pose = 'sit';
    }

    *burrow(x, x2) {
      yield* this.walkTo(x);
      this.pose = 'dig0';
      G.Audio.rustle(0.06, 0.15);
      let t = 0;
      while (this.sink < 150) {
        const dt = yield;
        t += dt;
        this.pose = 'dig' + (Math.floor(t * 8) % 2);
        this.sink += dt * 110;
        this.rot = 0.35;
        this.placeFloor(this.x);
        if (Math.random() < dt * 14) this.world.kick(this.x - this.dir * 20, S.yM(this.x) - 10, -this.dir, 0.6);
      }
      this.mode = 'burrow';
      this.visible = false;
      // tunnel under the surface toward x2
      x2 = G.clamp(x2 === undefined ? this.x + G.rand(-220, 220) : x2, S.L.floorMin + 40, S.L.floorMax - 20);
      let pt = 0;
      while (Math.abs(x2 - this.x) > 6) {
        const dt = yield;
        this.x += Math.sign(x2 - this.x) * Math.min(Math.abs(x2 - this.x), 120 * dt);
        pt -= dt;
        if (pt <= 0) { pt = 0.12; this.world.tunnelPuff(this.x); }
      }
      yield* this.wait(G.rand(0.3, 0.8));
      yield* this.popUp(this.x);
    }

    *popUp(x) {
      this.x = x;
      this.mode = 'floor';
      this.visible = true;
      this.dir = Math.random() < 0.5 ? 1 : -1;
      G.Audio.rustle(0.08, 0.2);
      G.Audio.pop(5);
      for (let i = 0; i < 14; i++) this.world.kick(x + G.rand(-20, 20), S.yM(x) - 5, G.rand(-1, 1), 1.0);
      this.pose = 'up_look';
      this.rot = 0;
      while (this.sink > 0) {
        const dt = yield;
        this.sink = Math.max(0, this.sink - dt * 420);
        this.placeFloor(x);
      }
      yield* this.wait(1.2);
      this.pose = 'up';
      yield* this.wait(0.3);
      this.pose = 'sit';
    }

    *goHome(stay) {
      const H = S.L.house;
      yield* this.walkTo(H.doorX + 90);
      this.dir = -1;
      // into the doorway
      this.mode = 'door';
      let t = 0;
      const x0 = this.x;
      while (t < 0.6) {
        const dt = yield;
        t += dt;
        const p = t / 0.6;
        this.x = G.lerp(x0, H.doorX - 10, p);
        this.y = S.houseBase() - 4;
        this.scale = G.lerp(1, 0.9, p);
        this.alpha = 1 - G.smooth(0.4, 1, p);
        this.gait += dt * 4; this.pose = 'walk' + (Math.floor(this.gait * 6) % 6);
        this.rot = 0;
      }
      this.mode = 'house';
      this.visible = false;
      yield* this.wait(stay || G.rand(3, 6));
      yield* this.peekOut();
    }

    *peekOut(stayIn) {
      const H = S.L.house;
      this.mode = 'door';
      this.visible = true;
      this.dir = 1;
      this.x = H.doorX - 10; this.y = S.houseBase() - 4;
      this.scale = 0.9;
      this.rot = 0;
      let t = 0;
      this.pose = 'sit_sniff';
      while (t < 0.8) { const dt = yield; t += dt; this.alpha = G.smooth(0, 0.8, t); this.x = H.doorX - 40 + 30 * G.easeOut(Math.min(1, t / 0.8)); }
      this.alpha = 1;
      this.pose = 'sit_look';
      yield* this.wait(1.2);
      this.pose = 'sit_sniff';
      yield* this.wait(0.6);
      if (stayIn) return;
      // come out
      t = 0;
      const x0 = this.x;
      while (t < 0.5) {
        const dt = yield;
        t += dt;
        this.x = G.lerp(x0, H.doorX + 70, t / 0.5);
        this.scale = G.lerp(0.9, 1, t / 0.5);
        this.gait += dt * 5; this.pose = 'walk' + (Math.floor(this.gait * 6) % 6);
      }
      this.mode = 'floor';
      this.scale = 1;
      this.placeFloor(this.x);
      this.pose = 'sit';
    }

    *climbMound() {
      const m = S.moundInfo();
      if (m.height < 60) { yield* this.idleAround(1.5); return; }
      yield* this.walkTo(m.x);
      yield* this.standLook(1.6);
    }

    *spreadMound(dur) {
      // she digs through the heap and levels it, like real hamsters rearranging bedding
      let t = 0;
      const m = S.moundInfo();
      let x = this.x;
      let tgt = m.x;
      yield* this.walkTo(G.clamp(m.x - 160, S.L.floorMin, S.L.floorMax));
      while (t < dur) {
        const dt = yield;
        t += dt;
        if (Math.abs(tgt - this.x) < 8) tgt = G.clamp(m.x + G.rand(-200, 200), S.L.floorMin + 30, S.L.floorMax - 10);
        const d = tgt - this.x;
        this.dir = d > 0 ? 1 : -1;
        this.placeFloor(this.x + this.dir * Math.min(Math.abs(d), 90 * dt));
        this.pose = 'dig' + (Math.floor(t * 9) % 2);
        S.flattenBed(0.55, dt, this.x - 260, this.x + 260);
        S.flattenBed(0.06, dt);
        if (Math.random() < dt * 18) this.world.kick(this.x - this.dir * 25, this.y - 8, -this.dir, 0.7);
        if (Math.random() < dt * 3) G.Audio.rustle(0.035, 0.1);
        x = this.x;
      }
      this.pose = 'sit';
    }

    *settleToSleep() {
      // sleepy sit, nodding off, then asleep (eyes shut, slow deep breaths)
      this.pose = 'loaf_half';
      this.breathRate = 1.4;
      yield* this.wait(1.6);
      for (let i = 0; i < 3; i++) {
        this.pose = 'loaf_closed';
        yield* this.wait(0.7 + i * 0.3);
        this.pose = 'loaf_half';
        this.twitch = 0.6;
        yield* this.wait(0.5);
      }
      this.pose = 'loaf_closed';
      this.sleeping = true;
      this.breathRate = 0.95;
      this.breathAmp = 0.026;
      this.world.onAsleep();
      // fast asleep: now and then a tiny dreaming twitch
      while (true) {
        yield* this.wait(G.rand(4, 9));
        this.twitch = 0.7;
      }
    }

    *wakeUp() {
      this.sleeping = false;
      this.breathRate = 1.9; this.breathAmp = 0.012;
      this.pose = 'loaf_half';
      yield* this.wait(0.8);
      this.pose = 'sit_half';
      yield* this.wait(0.5);
      this.pose = 'sit';
      yield* this.wait(0.4);
      this.pose = 'up';
      G.Audio.wake();
      yield* this.wait(0.9);
      this.pose = 'sit_sniff';
      yield* this.wait(0.4);
    }

    *stir() {
      // she half-wakes when touched in her sleep, then drifts off again
      const prev = this.pose;
      this.twitch = 1;
      this.world.rockWheel(0.05);
      this.pose = 'loaf_half';
      yield* this.wait(0.9);
      this.pose = prev === 'curl' ? 'curl' : 'loaf_closed';
      this.twitch = 0.5;
    }

    // ---------------------------------------------------------- drawing --
    currentFrameName() {
      let name = this.pose;
      if (this.blinkT >= 0 && BLINK[name]) {
        const [half, closed] = BLINK[name];
        const b = this.blinkT;
        if (b < 0.05 || b > 0.17) { if (half) name = half; }
        else name = closed || name;
      }
      if (!this.meta.frames[name]) name = 'sit';
      return name;
    }

    transform(ctx) {
      const breath = Math.sin(this.breath) * this.breathAmp * (this.running ? 0.3 : 1);
      const tw = this.twitch * Math.sin(this.t * 60) * 0.015;
      ctx.translate(this.x, this.y);
      ctx.rotate(this.rot);
      const s = this.k * this.scale;
      ctx.scale(this.dir * s * (1 - breath * 0.4 + tw), s * (1 + breath));
    }

    drawShadow(ctx) {
      if (!this.visible || this.mode === 'house' || this.sink > 60) return;
      const f = this.frame(this.currentFrameName());
      const w = f.w * this.k * 0.42 * this.scale;
      let gy = this.y + 2;
      if (this.mode === 'air') gy = this.x > S.L.floorMax + 15 ? S.L.wheel.cy + S.L.wheel.R - 6 : S.yM(this.x);
      ctx.fillStyle = `rgba(20,14,8,${0.28 * this.alpha})`;
      ctx.beginPath();
      ctx.ellipse(this.x, gy, w, 9 * this.scale, this.rot * 0.5, 0, G.TAU);
      ctx.fill();
    }

    whiskers(ctx, f, near, alpha) {
      const a = f.a;
      const base = near ? a.whiskerN : a.whiskerF;
      if (!base) return;
      const hd = a.headdir;
      const ang0 = Math.atan2(hd[1], hd[0]);
      const sleepy = this.sleeping ? 0.25 : 0;
      const wob = Math.sin(this.whisk) * this.whiskAmp;
      const spread = [-0.62, -0.38, -0.16, 0.06, 0.28, 0.5, 0.7];
      ctx.lineCap = 'round';
      for (let i = 0; i < spread.length; i++) {
        const L = (near ? 150 : 120) * (1 - Math.abs(spread[i] - 0.05) * 0.45);
        const ang = ang0 + spread[i] + wob * (1 + i * 0.08) + sleepy * 0.6;
        const ex = base[0] + Math.cos(ang) * L, ey = base[1] + Math.sin(ang) * L;
        const cxp = base[0] + Math.cos(ang - 0.18) * L * 0.55, cyp = base[1] + Math.sin(ang - 0.18) * L * 0.55 - 6;
        ctx.strokeStyle = near ? `rgba(252,250,244,${0.55 * alpha})` : `rgba(235,232,225,${0.32 * alpha})`;
        ctx.lineWidth = near ? 1.6 : 1.3;
        ctx.beginPath();
        ctx.moveTo(base[0], base[1]);
        ctx.quadraticCurveTo(cxp, cyp + (ey - base[1]) * 0.15 + 10 * (1 - Math.abs(spread[i])), ex, ey + 12);
        ctx.stroke();
      }
    }

    draw(ctx) {
      if (!this.visible || this.alpha <= 0.01) return;
      const name = this.currentFrameName();
      const f = this.frame(name);
      ctx.save();
      if (this.mode === 'door' || this.mode === 'house') { S.doorPath(ctx); ctx.clip(); }
      if (this.sink > 0) {
        // hide whatever is below the bedding surface at her depth
        ctx.beginPath();
        ctx.rect(this.x - 300, -3000, 600, 3000 + S.yM(this.x) + 4);
        ctx.clip();
      }
      ctx.globalAlpha = this.alpha;
      this.transform(ctx);
      this.whiskers(ctx, f, false, this.alpha);
      ctx.drawImage(this.atlas, f.x, f.y, f.w, f.h, -f.ox, -f.oy, f.w, f.h);
      this.whiskers(ctx, f, true, this.alpha);
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // after the lighting pass: rim light and the tiny glint in her eye
    drawLit(ctx, light) {
      if (!this.visible || this.alpha <= 0.01 || this.mode === 'house') return;
      const name = this.currentFrameName();
      const f = this.frame(name);
      ctx.save();
      if (this.mode === 'door') { S.doorPath(ctx); ctx.clip(); }
      if (this.sink > 0) { ctx.beginPath(); ctx.rect(this.x - 300, -3000, 600, 3000 + S.yM(this.x) + 4); ctx.clip(); }
      ctx.globalCompositeOperation = 'lighter';
      this.transform(ctx);
      if (light.warm > 0.02) {
        ctx.globalAlpha = Math.min(1, light.warm) * this.alpha;
        ctx.drawImage(this.rim.warm, f.x, f.y, f.w, f.h, -f.ox, -f.oy, f.w, f.h);
      }
      if (light.cool > 0.02) {
        ctx.globalAlpha = Math.min(1, light.cool) * this.alpha;
        ctx.drawImage(this.rim.cool, f.x, f.y, f.w, f.h, -f.ox, -f.oy, f.w, f.h);
      }
      if (!EYES_SHUT.test(name) && f.a.eye) {
        const e = f.a.eye;
        ctx.globalAlpha = (0.35 + 0.5 * light.dark) * this.alpha;
        const g = ctx.createRadialGradient(e[0] - 4, e[1] - 6, 0, e[0] - 4, e[1] - 6, 7);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(e[0] - 4, e[1] - 6, 7, 0, G.TAU); ctx.fill();
      }
      ctx.restore();
    }

    hit(px, py) {
      if (!this.visible || this.mode === 'house' || this.sink > 80) return false;
      const cy = this.y - 55;
      const dx = (px - this.x) / 120, dy = (py - cy) / 95;
      return dx * dx + dy * dy < 1;
    }
  }
  G.Hamster = Hamster;
})(window.G);
