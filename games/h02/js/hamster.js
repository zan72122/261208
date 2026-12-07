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
  // nodding off: the lids sink step by step (rendered frames), crossfaded in between
  const NOD = ['nod0', 'nod1', 'nod2', 'nod3', 'nod4', 'loaf_closed'];
  const LOCOMOTION = /^(run|walk|dig)/;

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
      // breathing: phase 0..1, rate (breaths/s) and depth (fraction of torso height)
      this.bph = 0; this.bRate = 2.3; this.bAmp = 0.018;
      this.exert = 0;                      // effort built up on the wheel
      this.pant = 0;                       // how hard she is still breathing after a run
      this.drowsy = 0;
      this.lid = -1;                       // 0..5 while nodding off (NOD frames), -1 otherwise
      this.mixB = null; this.mixT = 0;     // second frame crossfaded over the pose
      this.droop = 0;                      // whiskers hanging down (sleepy)
      this.sweep = 0;                      // whiskers swept back (full speed)
      this.hb = -1; this.nextHB = 2;       // heavy, slow blinks while running sleepy
      this.contact = {}; this.puffs = [];
      this.twitch = 0;
      // stride length on the tread (game units), measured from the planted front paw
      let tot = 0, n = 0;
      for (let i = 0; i < 8; i++) {
        const a = this.frame('runfast' + i).a.foot_fL, b = this.frame('runfast' + ((i + 1) % 8)).a.foot_fL;
        if (a && b && a[2] && b[2]) { tot += Math.abs(b[0] - a[0]); n++; }
      }
      this.strideLen = (n ? tot / n : 26) * 8 * this.k;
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
      if (!this.sleeping && name !== 'wake' && name !== 'stir') { this.lid = -1; this.drowsy = 0; }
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
      this.mixB = null; this.mixT = 0;
      if (this.task) {
        const r = this.task.next(dt);
        if (r.done) { this.task = null; this.taskName = ''; }
      }
      if (this.lid >= 0) {
        const v = G.clamp(this.lid, 0, 5), i = Math.min(5, Math.floor(v));
        this.pose = NOD[i];
        if (i < 5) { this.mixB = NOD[i + 1]; this.mixT = v - i; }
      }
      // effort, panting and breathing
      const w = world.wheel;
      const spd = Math.abs(w.omega) / w.omegaMax;
      if (this.running && this.mode === 'wheel') this.exert = Math.min(1, this.exert + dt * 0.11 * spd * spd);
      else this.exert *= Math.exp(-dt / 7);
      this.pant = G.approach(this.pant, this.running ? 0 : this.exert, 3, dt);
      let rate, amp;
      if (this.sleeping) { rate = 0.72; amp = 0.062; }
      else {
        rate = G.lerp(2.3 + 3.4 * this.pant, 1.0, this.drowsy);
        amp = G.lerp(0.018 + 0.07 * this.pant, 0.046, this.drowsy);
      }
      this.bRate = G.approach(this.bRate, rate, 2.5, dt);
      this.bAmp = G.approach(this.bAmp, amp, 2.5, dt);
      this.bph = (this.bph + dt * this.bRate) % 1;
      // whiskers hang when sleepy, sweep back in the wind at full speed
      const droopT = this.sleeping ? 1 : Math.max(this.drowsy, (world.sleepy || 0) * 0.55);
      this.droop = G.approach(this.droop, droopT, 0.9, dt);
      this.sweep = G.approach(this.sweep, this.running ? G.smooth(0.55, 0.92, spd) : 0, 4, dt);
      // heavy blinks while running half asleep
      if (this.running && (world.sleepy || 0) > 0.3) {
        if (this.hb < 0) {
          this.nextHB -= dt;
          if (this.nextHB <= 0) this.hb = 0;
        } else {
          this.hb += dt;
          if (this.hb > G.lerp(1.0, 2.3, world.sleepy)) { this.hb = -1; this.nextHB = G.rand(1.2, 2.8) * (1.5 - world.sleepy); }
        }
      } else this.hb = -1;
      // paws gripping the tread: in slow motion each touch-down puffs a little dust
      if (this.running && this.mode === 'wheel' && (world.slow || 0) > 0.35) {
        const f = this.frame(this.mixB && this.mixT > 0.5 ? this.mixB : this.pose);
        for (const k of ['foot_fL', 'foot_hL', 'foot_fR', 'foot_hR']) {
          const ft = f.a[k];
          if (!ft) continue;
          const c = ft[2] === 1;
          if (c && !this.contact[k]) {
            const p = this.spriteToWorld(ft[0], ft[1]);
            this.puffs.push({ x: p[0], y: p[1], t: 0, d: -this.dir, near: k.endsWith('L') });
            if (k.endsWith('L')) G.Audio.pat(k === 'foot_hL');
          }
          this.contact[k] = c;
        }
      } else this.contact = {};
      const rdt = dt / (world.timeScale || 1);                // puffs live in real time
      for (let i = this.puffs.length - 1; i >= 0; i--) {
        this.puffs[i].t += rdt;
        if (this.puffs[i].t > 0.55) this.puffs.splice(i, 1);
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
      this.twitch = Math.max(0, this.twitch - dt * 3);
    }

    *wait(sec) { let t = 0; while (t < sec) t += yield; }

    // move the lids (nodding-off frames) to a level over dur seconds
    *lidTo(target, dur) {
      const from = this.lid < 0 ? 0 : this.lid;
      let t = 0;
      while (t < dur) {
        t += yield;
        this.lid = G.lerp(from, target, G.easeInOut(Math.min(1, t / dur)));
        if (!this.sleeping) this.drowsy = Math.min(1, this.lid / 4.5);
      }
      this.lid = target;
    }

    // 0..1: an inhale (quicker) and an exhale (slower)
    breathV() {
      const p = this.bph;
      return p < 0.42 ? G.smooth(0, 0.42, p) : 1 - G.smooth(0.42, 1, p);
    }

    // heavy blink while running sleepy: lids sink, stay, drag open again
    heavyBlink() {
      if (this.hb < 0) return 0;
      const d = G.lerp(1.0, 2.3, this.world.sleepy || 0), p = this.hb / d;
      return p < 0.45 ? G.smooth(0, 0.45, p) : p < 0.72 ? 1 : 1 - G.smooth(0.72, 1, p);
    }

    spriteToWorld(px, py) {
      const s = this.k * this.scale, sx = px * s * this.dir, sy = py * s;
      const c = Math.cos(this.rot), si = Math.sin(this.rot);
      return [this.x + c * sx - si * sy, this.y + si * sx + c * sy];
    }

    *catchBreath(sec) {
      // standing still after a hard run, sides heaving
      this.pose = 'sit';
      let t = 0, nx = G.rand(0.9, 1.6);
      while (t < sec) {
        const dt = yield;
        t += dt; nx -= dt;
        if (nx <= 0) { nx = G.rand(0.9, 1.8); this.pose = Math.random() < 0.3 ? 'sit_sniff' : 'sit'; }
      }
      this.pose = 'sit';
    }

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
        // strides per second; in slow motion the planted paws move exactly with the tread
        const fN = 1.4 + 8.0 * Math.pow(s, 0.8);
        const fS = Math.abs(w.omega) * (S.L.wheel.R - 9) / this.strideLen;
        this.gait += dt * G.lerp(fN, fS, this.world.slow || 0);
        const i = Math.floor(this.gait * 8) % 8;
        this.gaitI = i;
        if (this.world.sleepy > 0.5) { this.pose = 'runz' + i; this.mixB = 'runzc' + i; this.mixT = this.heavyBlink(); }
        else { this.pose = 'run' + i; this.mixB = 'runfast' + i; this.mixT = G.smooth(0.70, 0.86, s); }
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
      // she stops on the wheel; the lids sink heavily, she jerks awake once or twice,
      // the head droops further each time, and then she is gone: slow deep breaths
      this.lid = 0;
      this.drowsy = 0.15;
      yield* this.wait(0.9);
      yield* this.lidTo(2.7, 2.4);
      yield* this.wait(0.5);
      this.twitch = 0.8; this.world.rockWheel(0.03);
      yield* this.lidTo(0.9, 0.22);
      yield* this.wait(0.7);
      yield* this.lidTo(3.8, 2.8);
      yield* this.wait(0.8);
      yield* this.lidTo(2.9, 0.35);
      yield* this.wait(0.4);
      yield* this.lidTo(5, 2.6);
      this.sleeping = true;
      this.drowsy = 1;
      this.world.onAsleep();
      // fast asleep: now and then a tiny dreaming twitch
      while (true) {
        yield* this.wait(G.rand(4, 9));
        this.twitch = 0.7;
      }
    }

    *wakeUp() {
      if (this.lid < 0) this.lid = 5;
      this.sleeping = false;
      yield* this.lidTo(3.6, 0.7);
      yield* this.wait(0.3);
      yield* this.lidTo(4.4, 0.4);
      yield* this.lidTo(0.6, 0.8);
      this.lid = -1; this.drowsy = 0;
      this.pose = 'sit_half';
      yield* this.wait(0.4);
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
      this.twitch = 1;
      this.world.rockWheel(0.05);
      if (this.lid < 0) this.lid = 5;
      yield* this.lidTo(3.1, 0.3);
      yield* this.wait(0.6);
      yield* this.lidTo(5, 1.5);
      this.twitch = 0.5;
    }

    // ---------------------------------------------------------- drawing --
    currentFrameName() {
      let name = this.pose;
      if (this.blinkT >= 0 && BLINK[name] && this.lid < 0) {
        const [half, closed] = BLINK[name];
        const b = this.blinkT;
        if (b < 0.05 || b > 0.17) { if (half) name = half; }
        else name = closed || name;
      }
      if (!this.meta.frames[name]) name = 'sit';
      return name;
    }

    // breathing: how much the torso is swollen right now (fraction of its height)
    warpAmount(name) {
      if (this.running) return 0;
      let A = this.bAmp * this.breathV();
      if (LOCOMOTION.test(name)) A *= 0.35;
      return A;
    }
    // breathing deforms only the torso (strongest over the ribs, fading toward head and tail);
    // while panting the head rides along a little
    warpW(f, x) {
      const a = f.a;
      const sig = Math.max(40, (a.chest[0] - a.rump[0]) * 0.62);
      const u = (x - a.center[0]) / sig;
      return Math.max(0.3 * this.pant, Math.exp(-u * u));
    }
    warpX(f, x, A) {
      const a = f.a;
      const sig = Math.max(40, (a.chest[0] - a.rump[0]) * 0.62);
      return x + 0.31 * A * sig * Math.tanh(1.2 * (x - a.center[0]) / sig);
    }
    warpPoint(f, x, y, A) {
      if (A < 0.002 || !f.a.chest) return [x, y];
      return [this.warpX(f, x, A), y * (1 + A * this.warpW(f, x))];
    }
    // draw one frame of an atlas (colour or rim) with the breathing warp, in vertical strips.
    // Additive layers (rim light) must not overlap or the seams would glow; opaque colour
    // strips overlap a hair so no gap shows.
    blit(ctx, img, f, A, additive) {
      if (A < 0.002 || !f.a.chest) { ctx.drawImage(img, f.x, f.y, f.w, f.h, -f.ox, -f.oy, f.w, f.h); return; }
      // the overlap must cover at least ~1.5 screen pixels, whatever the zoom
      const m = ctx.getTransform(), onScreen = Math.hypot(m.a, m.b) || 1;
      const n = 30, sw = f.w / n, ov = additive ? 0 : Math.max(0.7, 1.6 / onScreen);
      let xl = this.warpX(f, -f.ox, A);
      for (let i = 0; i < n; i++) {
        const x0 = -f.ox + i * sw;
        const xr = this.warpX(f, x0 + sw, A);
        const sy = 1 + A * this.warpW(f, x0 + sw * 0.5);
        ctx.drawImage(img, f.x + i * sw, f.y, sw + ov, f.h, xl, -f.oy * sy, xr - xl + ov, f.h * sy);
        xl = xr;
      }
    }

    transform(ctx) {
      const tw = this.twitch * Math.sin(this.t * 60) * 0.015;
      ctx.translate(this.x, this.y);
      ctx.rotate(this.rot);
      const s = this.k * this.scale;
      ctx.scale(this.dir * s * (1 + tw), s * (1 - tw * 0.5));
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

    whiskers(ctx, f, near, alpha, A) {
      const a = f.a;
      let base = near ? a.whiskerN : a.whiskerF;
      if (!base) return;
      base = this.warpPoint(f, base[0], base[1], A);
      const hd = a.headdir;
      const ang0 = Math.atan2(hd[1], hd[0]);
      const dr = this.droop, swp = this.sweep;
      const wob = Math.sin(this.whisk) * this.whiskAmp * (1 - 0.85 * dr) * (1 - 0.7 * swp);
      const bre = (this.breathV() - 0.5) * 0.07 * dr;        // hanging whiskers rise and fall with each breath
      const spread = [-0.62, -0.38, -0.16, 0.06, 0.28, 0.5, 0.7];
      ctx.lineCap = 'round';
      for (let i = 0; i < spread.length; i++) {
        const sp = spread[i];
        const L = (near ? 150 : 120) * (1 - Math.abs(sp - 0.05) * 0.45) * (1 - 0.25 * swp) * (1 - 0.3 * dr);
        // awake: fanned forward; full speed: pulled back along the cheeks;
        // asleep: relaxed, hanging down in a loose fan
        const back = (sp < 0.05 ? -1 : 1) * swp * (0.75 + 0.4 * Math.abs(sp)) + swp * 0.05 * Math.sin(this.t * 31 + i * 1.7);
        const awake = ang0 + sp + wob * (1 + i * 0.08) + back;
        const hang = 0.72 + sp * 0.55 + bre;
        const ang = G.lerp(awake, hang, dr);
        let ex = base[0] + Math.cos(ang) * L, ey = base[1] + Math.sin(ang) * L;
        ex -= swp * L * 0.28;                                   // bowed backward by the wind
        const bend = 0.18 * (1 - dr) - 0.2 * dr;
        const cxp = base[0] + Math.cos(ang - bend) * L * 0.55, cyp = base[1] + Math.sin(ang - bend) * L * 0.55 - 6 * (1 - dr);
        ctx.strokeStyle = near ? `rgba(252,250,244,${0.55 * alpha})` : `rgba(235,232,225,${0.32 * alpha})`;
        ctx.lineWidth = near ? 1.6 : 1.3;
        ctx.beginPath();
        ctx.moveTo(base[0], base[1]);
        ctx.quadraticCurveTo(cxp, cyp + (ey - base[1]) * 0.15 + 10 * (1 - Math.abs(sp)) * (1 - dr), ex, ey + 12 * (1 - dr) + 8 * dr);
        ctx.stroke();
      }
    }

    // frames to draw: [name, alpha] (crossfades and, at full speed, a little motion blur of the legs)
    layers() {
      const A = this.currentFrameName();
      const out = [];
      const slow = (this.world && this.world.slow) || 0;
      if (this.running && this.runSpeed > 0.6 && slow < 0.3 && this.gaitI !== undefined) {
        const fam = this.mixB && this.mixT > 0.5 ? this.mixB.replace(/\d+$/, '') : A.replace(/\d+$/, '');
        const g = 0.26 * G.smooth(0.6, 0.95, this.runSpeed) * (1 - slow / 0.3);
        out.push([fam + ((this.gaitI + 7) % 8), g], [fam + ((this.gaitI + 1) % 8), g]);
      }
      const hasB = this.mixB && this.mixT > 0.01 && this.meta.frames[this.mixB];
      if (hasB && this.mixT > 0.98) out.push([this.mixB, 1]);       // fully the second frame
      else {
        out.push([A, 1]);
        if (hasB) out.push([this.mixB, this.mixT]);
      }
      return out;
    }

    draw(ctx) {
      if (!this.visible || this.alpha <= 0.01) return;
      const layers = this.layers();
      const top = layers[layers.length - 1];
      const nm = top[1] > 0.5 ? top[0] : this.currentFrameName();
      const f = this.frame(nm);
      const A = this.warpAmount(nm);
      ctx.save();
      if (this.mode === 'door' || this.mode === 'house') { S.doorPath(ctx); ctx.clip(); }
      if (this.sink > 0) {
        // hide whatever is below the bedding surface at her depth
        ctx.beginPath();
        ctx.rect(this.x - 300, -3000, 600, 3000 + S.yM(this.x) + 4);
        ctx.clip();
      }
      this.transform(ctx);
      ctx.globalAlpha = this.alpha;
      this.whiskers(ctx, f, false, this.alpha, A);
      if (A >= 0.002 && layers.length > 1) {
        // flatten the crossfaded frames first so the strip warp cannot show seams
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const [name] of layers) {
          const fr = this.frame(name);
          x0 = Math.min(x0, -fr.ox); y0 = Math.min(y0, -fr.oy);
          x1 = Math.max(x1, fr.w - fr.ox); y1 = Math.max(y1, fr.h - fr.oy);
        }
        const w = Math.ceil(x1 - x0) + 2, h = Math.ceil(y1 - y0) + 2;
        if (!this.buf || this.buf.width < w || this.buf.height < h) this.buf = G.makeCanvas(Math.max(w, this.buf ? this.buf.width : 0), Math.max(h, this.buf ? this.buf.height : 0));
        const bx = this.buf.getContext('2d');
        bx.setTransform(1, 0, 0, 1, 0, 0);
        bx.globalCompositeOperation = 'source-over';
        bx.clearRect(0, 0, this.buf.width, this.buf.height);
        for (const [name, a] of layers) {
          const fr = this.frame(name);
          bx.globalAlpha = a;
          bx.drawImage(this.atlas, fr.x, fr.y, fr.w, fr.h, -fr.ox - x0, -fr.oy - y0, fr.w, fr.h);
        }
        bx.globalAlpha = 1;
        ctx.globalAlpha = this.alpha;
        this.blit(ctx, this.buf, { x: 0, y: 0, w, h, ox: -x0, oy: -y0, a: f.a }, A, false);
      } else {
        for (const [name, a] of layers) {
          ctx.globalAlpha = this.alpha * a;
          this.blit(ctx, this.atlas, this.frame(name), A, false);
        }
      }
      ctx.globalAlpha = this.alpha;
      this.whiskers(ctx, f, true, this.alpha, A);
      ctx.restore();
      ctx.globalAlpha = 1;
      // dust from paws gripping the tread (slow motion)
      for (const p of this.puffs) {
        const q = p.t / 0.55;
        ctx.fillStyle = `rgba(236,228,210,${(p.near ? 0.34 : 0.16) * (1 - q)})`;
        ctx.beginPath();
        ctx.ellipse(p.x + p.d * q * 14, p.y - 1 - q * 3, 2 + 8 * q, 1 + 2.5 * q, 0, 0, G.TAU);
        ctx.fill();
        for (let j = 0; j < 3; j++) {
          ctx.fillRect(p.x + p.d * (4 + j * 5) * (0.3 + q * 2), p.y - 3 - j * 2 - q * 10 * (j + 1) * 0.5, 1.6, 1.6);
        }
      }
    }

    // after the lighting pass: rim light and the living shine on the surface of her eye
    drawLit(ctx, light) {
      if (!this.visible || this.alpha <= 0.01 || this.mode === 'house') return;
      const hasB = this.mixB && this.meta.frames[this.mixB];
      const name = hasB && this.mixT > 0.5 ? this.mixB : this.currentFrameName();
      const f = this.frame(name);
      const A = this.warpAmount(name);
      ctx.save();
      if (this.mode === 'door') { S.doorPath(ctx); ctx.clip(); }
      if (this.sink > 0) { ctx.beginPath(); ctx.rect(this.x - 300, -3000, 600, 3000 + S.yM(this.x) + 4); ctx.clip(); }
      ctx.globalCompositeOperation = 'lighter';
      this.transform(ctx);
      if (light.warm > 0.02) {
        ctx.globalAlpha = Math.min(1, light.warm) * this.alpha;
        this.blit(ctx, this.rim.warm, f, A, true);
      }
      if (light.cool > 0.02) {
        ctx.globalAlpha = Math.min(1, light.cool) * this.alpha;
        this.blit(ctx, this.rim.cool, f, A, true);
      }
      // eye openness of what is on screen (crossfades included)
      const eoOf = (fr) => (fr.a.eo === undefined ? 1 : fr.a.eo);
      let eo = eoOf(f);
      if (hasB) eo = G.lerp(eoOf(this.frame(this.currentFrameName())), eoOf(this.frame(this.mixB)), this.mixT);
      ctx.globalAlpha = this.alpha;
      this.eyeShine(ctx, f, A, eo, light);
      ctx.restore();
    }

    // reflections on the wet, curved surface of the eye: the room window (panes and bars),
    // the sky behind the cage along the rim, the warm night lamp, and the floor below
    eyeShine(ctx, f, A, eo, light) {
      const a = f.a;
      if (!a.eye || !a.eyeTop || !a.eyeO || eo < 0.1) return;
      const e = this.warpPoint(f, a.eye[0], a.eye[1], A);
      const et = this.warpPoint(f, a.eyeTop[0], a.eyeTop[1], A);
      const ux = et[0] - e[0], uy = et[1] - e[1];
      const len = Math.hypot(ux, uy);
      const rot = Math.atan2(uy, ux) + Math.PI / 2;
      const ry = 0.86 * len, rx = 0.60 * len;
      // the part of the eye the lids leave open (measured from the rendered frame)
      const O = a.eyeO;
      const oc = this.warpPoint(f, O[0], O[1], A);
      const hy = Math.hypot(O[2] * Math.sin(O[4]), O[3] * Math.cos(O[4]));   // its half height
      const open = G.clamp(hy / ry, 0, 1);
      // where the opening's top edge is, in the eye's own frame
      const oyLocal = -Math.sin(rot) * (oc[0] - e[0]) + Math.cos(rot) * (oc[1] - e[1]);
      const lift = Math.max(0, (oyLocal - hy * 0.55) - (-0.40 * ry));      // keep the catchlight inside the opening
      const t = this.world ? this.world.skyT : 0;
      const night = S.nightness(t), day = S.dayness(t);
      const lamp = G.clamp(night * 1.2, 0, 1);
      // directions (in this eye's own frame) toward things in the room
      const ew = this.spriteToWorld(e[0], e[1]);
      const toLocal = (wx, wy) => {
        const dx = wx - ew[0], dy = wy - ew[1];
        const c = Math.cos(-this.rot), si = Math.sin(-this.rot);
        let lx = (c * dx - si * dy) * this.dir, ly = si * dx + c * dy;
        const c2 = Math.cos(-rot), s2 = Math.sin(-rot);
        const x2 = c2 * lx - s2 * ly, y2 = s2 * lx + c2 * ly;
        const n = Math.hypot(x2, y2) || 1;
        return [x2 / n, y2 / n];
      };
      ctx.save();
      ctx.beginPath(); ctx.ellipse(oc[0], oc[1], O[2] * 0.92, O[3] * 0.92, O[4], 0, G.TAU); ctx.clip();
      ctx.translate(e[0], e[1]);
      ctx.rotate(rot);
      ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, G.TAU); ctx.clip();
      const amb = S.ambient(t);
      // soft bounce of the bedding along the bottom of the eye
      let g = ctx.createRadialGradient(rx * 0.1, ry * 0.95, 0, rx * 0.1, ry * 0.95, ry * 0.75);
      g.addColorStop(0, G.rgb([amb[0] * 0.75, amb[1] * 0.62, amb[2] * 0.45], 0.22));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-rx, 0, 2 * rx, ry);
      // the sky behind the cage, as a thin crescent on the rim facing the window
      const wv = toLocal((S.L.window.x0 + S.L.window.x1) / 2, (S.L.window.y0 + S.L.window.y1) / 2);
      const skyC = G.mixColor([95, 120, 200], [205, 228, 255], day);
      const wa = Math.atan2(wv[1] * rx, wv[0] * ry);
      ctx.strokeStyle = G.rgb(skyC, 0.30 + 0.25 * day);
      ctx.lineWidth = rx * 0.16;
      ctx.beginPath(); ctx.ellipse(0, 0, rx * 0.9, ry * 0.92, 0, wa - 0.55, wa + 0.55); ctx.stroke();
      // the window in front of her: four bright panes, curved by the eye
      const lv = G.lerp(0.55, 1, day) * (0.75 + 0.25 * open);
      const pc = G.mixColor([185, 200, 255], [255, 252, 244], day);
      const ps = 0.6 + 0.4 * open;
      const cx = -rx * 0.36, cy = -ry * 0.40 + lift, pw = rx * 0.27 * ps, ph = ry * 0.21 * ps, gap = rx * 0.05 * ps;
      g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rx * 0.65);
      g.addColorStop(0, G.rgb(pc, 0.22 * lv));
      g.addColorStop(1, G.rgb(pc, 0));
      ctx.fillStyle = g;
      ctx.fillRect(-rx, -ry, 2 * rx, 2 * ry);
      ctx.fillStyle = G.rgb(pc, 0.62 * lv);
      for (let j = 0; j < 2; j++) {
        for (let i = 0; i < 2; i++) {
          const x0 = cx + (i ? gap / 2 : -gap / 2 - pw), y0 = cy + (j ? gap / 2 : -gap / 2 - ph);
          const sk = (i ? 1 : -1) * pw * 0.12;         // barrel distortion of the curved surface
          ctx.beginPath();
          ctx.moveTo(x0 + sk * (j ? 0 : 1), y0);
          ctx.lineTo(x0 + pw + sk * (j ? 0 : 1), y0 + (i ? ph * 0.08 : -ph * 0.04));
          ctx.lineTo(x0 + pw + sk * (j ? 1 : 0), y0 + ph);
          ctx.lineTo(x0 + sk * (j ? 1 : 0), y0 + ph - (i ? 0 : ph * 0.06));
          ctx.closePath();
          ctx.fill();
        }
      }
      // the sharp sparkle
      ctx.fillStyle = `rgba(255,255,255,${0.95 * lv})`;
      ctx.beginPath(); ctx.ellipse(cx - pw * 0.55, cy - ph * 0.6, rx * 0.11, ry * 0.08, -0.4, 0, G.TAU); ctx.fill();
      // the night lamp: a tiny warm point
      if (lamp > 0.05) {
        const lv2 = toLocal(S.L.lamp.x, S.L.lamp.y);
        const lx = lv2[0] * rx * 0.62, ly = lv2[1] * ry * 0.62;
        g = ctx.createRadialGradient(lx, ly, 0, lx, ly, rx * 0.2);
        g.addColorStop(0, `rgba(255,214,160,${0.95 * lamp})`);
        g.addColorStop(0.4, `rgba(255,170,90,${0.45 * lamp})`);
        g.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(lx, ly, rx * 0.2, 0, G.TAU); ctx.fill();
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
