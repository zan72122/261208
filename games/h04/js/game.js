/*
 * すなあび（h04）本体：舞台・ハムスターのふるまい・操作
 * 画面に文字は一切出さない。合図は絵・動き・音だけ。
 */
(function () {
  'use strict';

  // ------------------------------------------------------------ 基本
  var U = HamsterRenderer.util;
  var clamp = U.clamp, lerp = U.lerp, smooth = U.smooth;
  var TAU = Math.PI * 2;
  function rand(a, b) { return a + Math.random() * (b - a); }
  function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function approach(cur, tgt, rate, dt) { return cur + (tgt - cur) * (1 - Math.exp(-rate * dt)); }

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var W = 0, H = 0, dpr = 1, S = 1, camX = 800, camY = 620;
  var view = { x0: 0, x1: 1600, y0: 0, y1: 1000 };
  var T = 0;

  // 砂場（ワールド座標）
  var SAND = { x0: 150, x1: 1450, y0: 520, y1: 760 };
  var RIM = { x0: SAND.x0 - 24, y0: SAND.y0 - 28, x1: SAND.x1 + 24, y1: SAND.y1 + 16, rx: 96, ry: 46 };
  var WALL_D = 92;          // 手前のガラスの高さ
  var PPC = 44;              // 1cm あたりのワールド単位（手前で）

  // ------------------------------------------------------------ 素材
  var IMG = {};
  function loadImg(name, src) {
    var im = new Image();
    im.onload = function () { im.ok = true; if (name === 'sand') makeSandPatterns(); };
    im.src = src;
    IMG[name] = im;
  }
  loadImg('bg', 'assets/bg.jpg');
  loadImg('sand', 'assets/sand.jpg');
  loadImg('dapple', 'assets/dapple.png');
  loadImg('fg', 'assets/bedding_fg.png');
  var sandPat = null, sandPatDark = null;
  function makeSandPatterns() {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var x = c.getContext('2d');
    x.drawImage(IMG.sand, 0, 0, 256, 256);
    sandPat = ctx.createPattern(c, 'repeat');
    var d = document.createElement('canvas');
    d.width = d.height = 256;
    var y = d.getContext('2d');
    y.drawImage(IMG.sand, 0, 0, 256, 256);
    y.globalCompositeOperation = 'multiply';
    y.fillStyle = 'rgb(196,184,166)';
    y.fillRect(0, 0, 256, 256);
    sandPatDark = ctx.createPattern(d, 'repeat');
  }

  var sand = new Sand(SAND);

  var HR = null;
  try { HR = new HamsterRenderer(); } catch (e) { HR = null; if (window.console) console.warn(e); }

  // ------------------------------------------------------------ 画面サイズ
  var hamDevPpc = 60, hamCW = 17, hamCH = 13, hamOX = 8.5, hamOY = 10.2;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    var portrait = W / H < 1.15;
    if (portrait) {
      S = Math.min(W / 760, H / 900);
      camY = 640 - 0.1 * H / S;
    } else {
      S = Math.min(W / 1250, H / 740);
      camY = 560;
    }
    camX = 800;
    view.x0 = camX - W / (2 * S); view.x1 = camX + W / (2 * S);
    view.y0 = camY - H / (2 * S); view.y1 = camY + H / (2 * S);
    hamDevPpc = Math.min(PPC * S * dpr, 88);
    if (HR) HR.setSize(Math.ceil(hamCW * hamDevPpc), Math.ceil(hamCH * hamDevPpc));
  }
  window.addEventListener('resize', resize);
  resize();

  function walkBounds() {
    return {
      x0: Math.max(SAND.x0 + 5 * PPC, view.x0 + 6.2 * PPC), x1: Math.min(SAND.x1 - 5 * PPC, view.x1 - 6.2 * PPC),
      z0: SAND.y0 + 50, z1: SAND.y1 - 30
    };
  }
  function depthK(z) { return 0.84 + 0.16 * clamp((z - SAND.y0) / (SAND.y1 - SAND.y0), 0, 1); }

  // ------------------------------------------------------------ ハムスターの状態
  var POOF_AT = 0.6;
  var ham = {
    x: 640, z: 660, dir: 1, yaw: 0.65, yawT: 0.65,
    F: 0, Fv: 0, Fvel: 0, dust: 0, grit: 0, soft: 0.25, softV: 0, pant: 0, glowFlash: 0,
    poofed: false, poofHold: 0, bathCount: 0, everPoofed: false,
    act: null, plan: [],
    p: {
      roll: 0, pitch: 0, headYaw: 0, headPitch: 0, headRoll: 0, stretch: 1, squash: 0, sqv: 0, hop: 0,
      earFold: 0, earPerk: 0, squint: 0, mouth: 0, earL: 0, earR: 0, earSwL: 0, earSwR: 0
    },
    paws: { fl: { o: [0, 0, 0] }, fr: { o: [0, 0, 0] }, hl: { o: [0, 0, 0] }, hr: { o: [0, 0, 0] } },
    breathPh: 0, breathAmp: 0.04, breathRate: 1.6,
    blinkT: 2, blink: 0, blinkDur: 0.16, blinking: -1,
    sniffT: 0.5, sniffing: 0, sniffAmt: 0,
    earT: 1.5, earTw: 0, earSide: 1,
    earSwT: 0.5, earSwTgtL: 0, earSwTgtR: 0, listenT: 7, listen: 0, listenDir: 1,
    walkPh: 0, speed: 0,
    pet: { x: 0, y: 0, dx: 0, dy: 0, a: 0, r: 1.6 },
    shakeV: [0, 0, 0],
    lastBounds: null, baseY: 660, ppcW: PPC
  };

  // ------------------------------------------------------------ ふるまい（アクション）
  function setAct(a) { a.t = 0; ham.act = a; }
  function planPush() { for (var i = 0; i < arguments.length; i++) ham.plan.push(arguments[i]); }
  function clearPlan() { ham.plan.length = 0; }
  function interruptible() {
    var a = ham.act;
    if (!a) return true;
    return !(a.type === 'shake' || a.type === 'poof' || (a.type === 'bathe' && a.t < a.dur - 0.5));
  }
  function goBathAt(x, z, urgent) {
    var b = walkBounds();
    x = clamp(x, b.x0, b.x1); z = clamp(z, b.z0, b.z1);
    clearPlan();
    planPush({ type: 'walk', tx: x, tz: z, fast: urgent }, { type: 'dig', dur: urgent ? 0.6 : 1.0 }, { type: 'bathe' });
    if (interruptible()) ham.act = null;
  }

  function decide() {
    if (ham.plan.length) { setAct(ham.plan.shift()); return; }
    var b = walkBounds();
    var last = ham.lastType;
    if (ham.needShake) { setAct({ type: 'shake', dur: 1.3, big: true }); return; }
    if (!ham.poofed) {
      if (last === 'bathe' || last === 'shake') {
        // 砂浴びのあいま：こっちを見たり、においをかいだり
        if (Math.random() < 0.5) setAct({ type: 'look', dur: rand(1.2, 1.8) });
        else setAct({ type: 'idle', dur: rand(0.8, 1.4) });
        return;
      }
      if (last === 'walk') { setAct({ type: 'dig', dur: 0.9 }); return; }
      if (last === 'dig') { setAct({ type: 'bathe' }); return; }
      // 次の砂浴び：その場か、少し移動して
      if (Math.random() < 0.45 || ham.x < b.x0 || ham.x > b.x1) {
        var mid = (b.x0 + b.x1) / 2;
        var tx = clamp(lerp(ham.x, mid, 0.35) + rand(-240, 240), b.x0, b.x1);
        if (Math.abs(tx - ham.x) < 90) tx = clamp(ham.x + (tx > ham.x ? 160 : -160), b.x0, b.x1);
        setAct({ type: 'walk', tx: tx, tz: rand(b.z0 + 20, b.z1 - 10) });
      } else {
        setAct({ type: 'dig', dur: 0.8 });
      }
      return;
    }
    // ふわふわになった後：毛づくろい・のび・あたりを見回す・ときどき歩く
    var r = Math.random();
    if (last === 'poof') { setAct({ type: 'look', dur: 2.6 }); return; }
    if (r < 0.26) setAct({ type: 'groom', dur: rand(2.4, 3.2) });
    else if (r < 0.44) setAct({ type: 'look', dur: rand(1.6, 2.6) });
    else if (r < 0.56) setAct({ type: 'rear', dur: rand(1.4, 2.0) });
    else if (r < 0.66) setAct({ type: 'yawn', dur: 2.2 });
    else if (r < 0.84) setAct({ type: 'walk', tx: lerp(rand(b.x0, b.x1), (b.x0 + b.x1) / 2, 0.4), tz: rand(b.z0, b.z1) });
    else setAct({ type: 'idle', dur: rand(1.2, 2.2) });
  }

  // 砂浴びの台本（角度は「お腹をこちらに見せる向き」を正）
  var BATH = [
    { k: 'lower', d: 0.35 }, { k: 'rub', d: 0.6 }, { k: 'flop', d: 0.35 }, { k: 'wr1', d: 1.5 },
    { k: 'over', d: 0.45 }, { k: 'wr2', d: 1.0 }, { k: 'over2', d: 0.4 }, { k: 'wr3', d: 0.8 }, { k: 'up', d: 0.45 }
  ];
  var BATH_DUR = BATH.reduce(function (s, b) { return s + b.d; }, 0);

  function fxBathRub(power) {
    var k = depthK(ham.z);
    var sx = ham.x + rand(-1.8, 1.8) * PPC * k;
    sand.spray(sx, ham.z + rand(-6, 6), 3 + (power * 4 | 0), 170 + power * 90, rand(-0.6, 0.6), 0, 0.8);
    if (Math.random() < 0.55) sand.puff(ham.x + rand(-2.2, 2.2) * PPC * k, ham.z + rand(-8, 8), rand(5, 30), rand(32, 60) * k, rand(1.2, 2.0), rand(-30, 30), 0, 0.32);
  }

  // 毛にからんだ砂が、体のあちこちからぱらぱら落ちる
  function dropGrit(sv) {
    var b = ham.lastBounds;
    if (!b) return;
    var cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    var rx = (b.x1 - b.x0) * 0.36, ry = (b.y1 - b.y0) * 0.34;
    var th = rand(0, TAU), r = Math.sqrt(Math.random());
    var px = cx + Math.cos(th) * rx * r, py = cy + Math.sin(th) * ry * r;
    var h = Math.max(4, ham.baseY - py);
    var front = Math.random() < 0.72;
    var z = ham.z + (front ? rand(1, 16) : rand(-14, -1));
    sand.drop(px, z, h, Math.cos(th) * rand(20, 110) + sv * rand(60, 180), rand(-12, 12), rand(-40, 90), rand(1.1, 2.6));
  }

  // 砂に体の形のくぼみ（毛の筋つき）を残す
  function stampImprint(x, z, str) {
    var c = PPC * depthK(z), d = ham.dir;
    sand.carve(x - d * 0.2 * c, z, 3.5 * c, 1.0 * c, 17, d, str);
    // 毛の筋
    var n = (7 * str + 1) | 0;
    for (var k = 0; k < n; k++) {
      sand.bump(x + rand(-2.4, 2.4) * c, z + rand(-0.55, 0.55) * c, rand(0.5, 0.9) * c, -2.0 * str, 4.5);
    }
  }

  function updateAct(dt) {
    var a = ham.act;
    if (!a) { decide(); a = ham.act; }
    a.t += dt;
    var p = ham.p, tg = ham.tg;
    var pw = ham.paws;
    var dir = ham.dir;
    switch (a.type) {
      case 'idle': {
        if (a.t < dt * 1.5) { a.hy = rand(-0.25, 0.25); a.hp = rand(-0.1, 0.18); a.next = rand(0.5, 1.0); }
        if (a.t > a.next) { a.hy = rand(-0.28, 0.28); a.hp = rand(-0.12, 0.2); a.next = a.t + rand(0.5, 1.1); ham.sniffing = rand(0.3, 0.8); }
        tg.headYaw = a.hy; tg.headPitch = a.hp;
        ham.yawT = dir > 0 ? 0.25 : Math.PI - 0.25;
        if (a.t > a.dur) done();
        break;
      }
      case 'look': {
        // こちらを向く（目の前にいる感じ）
        ham.yawT = dir > 0 ? 0.78 : Math.PI - 0.78;
        tg.headYaw = 0.3 * dir;
        tg.headPitch = 0.08 + 0.05 * Math.sin(a.t * 1.7);
        tg.earPerk = 1;
        if (a.t < dt * 1.5) ham.sniffing = 0.9;
        if (a.t > a.dur * 0.55 && !a.blinked) { a.blinked = true; ham.blinkT = 0; }
        if (a.t > a.dur) done();
        break;
      }
      case 'walk': {
        var dx = a.tx - ham.x, dz = a.tz - ham.z;
        var dist = Math.sqrt(dx * dx + dz * dz);
        if (Math.abs(dx) > 14) ham.dir = dx > 0 ? 1 : -1;
        dir = ham.dir;
        var base = dir > 0 ? 0 : Math.PI;
        var side = clamp(dz / (dist + 1), -0.5, 0.7) * 0.55;
        ham.yawT = base + dir * side;
        var turnLeft = Math.abs(ham.yaw - ham.yawT);
        var maxSp = a.fast ? 330 : 240;
        var want = turnLeft > 0.6 ? 40 : Math.min(maxSp, dist * 3.2 + 30);
        ham.speed = approach(ham.speed, want, 8, dt);
        if (dist > 2) {
          var st = Math.min(dist, ham.speed * dt);
          ham.x += dx / dist * st; ham.z += dz / dist * st;
        }
        ham.walkPh += dt * (4 + ham.speed / 22);
        if (dist < 8 || a.t > 6) { ham.speed = 0; done(); }
        break;
      }
      case 'follow': {
        // 指を追いかける
        var fx = a.tx - ham.x, fz = a.tz - ham.z;
        var fd = Math.sqrt(fx * fx + fz * fz);
        if (Math.abs(fx) > 30) ham.dir = fx > 0 ? 1 : -1;
        dir = ham.dir;
        ham.yawT = (dir > 0 ? 0 : Math.PI) + dir * clamp(fz / (fd + 1), -0.5, 0.7) * 0.5;
        var w2 = fd > 40 ? Math.min(340, fd * 3) : 0;
        ham.speed = approach(ham.speed, w2, 8, dt);
        if (fd > 2) { var s2 = Math.min(fd, ham.speed * dt); ham.x += fx / fd * s2; ham.z += fz / fd * s2; }
        ham.walkPh += dt * (4 + ham.speed / 22);
        tg.headPitch = -0.08;
        ham.sniffing = Math.max(ham.sniffing, 0.2);
        if (!a.active && fd < 30) { ham.speed = 0; done(); }
        if (a.t > 12) done();
        break;
      }
      case 'dig': {
        tg.headPitch = -0.38; tg.pitch = -0.07; tg.stretch = 1.04;
        ham.yawT = dir > 0 ? 0.12 : Math.PI - 0.12;
        var ph = a.t * TAU * 8;
        pw.fl.o = [0.28 * Math.sin(ph), 0.12 * Math.max(0, Math.cos(ph)), 0];
        pw.fr.o = [0.28 * Math.sin(ph + Math.PI), 0.12 * Math.max(0, Math.cos(ph + Math.PI)), 0];
        a.sp = (a.sp || 0) - dt;
        if (a.sp <= 0) {
          a.sp = 0.07;
          var k = depthK(ham.z);
          var hx = ham.x + dir * 3.4 * PPC * k;
          sand.spray(hx, ham.z + rand(-4, 4), 3, 210, -dir * 1.0, rand(-0.2, 0.2), 0.9);
          sand.dent(hx, ham.z + 4, 16, 1.4);
          if (Math.random() < 0.5) SFX.dig();
        }
        ham.dust = Math.min(1, ham.dust + dt * 0.1);
        ham.grit = Math.min(1, ham.grit + dt * 0.02);
        if (a.t > a.dur) done();
        break;
      }
      case 'bathe': {
        a.dur = BATH_DUR;
        var tt = a.t, i = 0, acc = 0;
        while (i < BATH.length - 1 && tt > acc + BATH[i].d) { acc += BATH[i].d; i++; }
        var seg = BATH[i], u = clamp((tt - acc) / seg.d, 0, 1);
        if (a.segI !== i) {
          a.segI = i;
          if (seg.k.charAt(0) === 'w') {
            // ごろんと背中・脇が砂についた瞬間：体がやわらかくつぶれて、ぷるん
            ham.softV += 5.5; p.sqv += 1.3;
            stampImprint(ham.x, ham.z, 0.45);
          }
          if (seg.k === 'up') stampImprint(ham.x, ham.z, 0.8);
        }
        var ang = 0, wr = 0;
        var vig = 1 + (a.vigor || 0);
        a.vigor = Math.max(0, (a.vigor || 0) - dt * 0.8);
        tg.headPitch = -0.25;
        ham.yawT = dir > 0 ? 0.08 : Math.PI - 0.08;
        switch (seg.k) {
          case 'lower': ang = 0.25 * ease(u); tg.headPitch = -0.4; tg.pitch = -0.1; break;
          case 'rub':
            ang = 0.28 + 0.12 * Math.sin(u * TAU * 2); tg.headPitch = -0.45; tg.pitch = -0.12;
            ham.x += dir * 30 * dt; wr = 0.5; break;
          case 'flop': ang = lerp(0.3, 1.45, ease(u)); break;
          case 'wr1': ang = 1.55 + 0.34 * vig * Math.sin(u * seg.d * TAU * 3.2); wr = 1; break;
          case 'over': ang = lerp(1.55, Math.PI, ease(u)); wr = 0.4; break;
          case 'wr2': ang = Math.PI + 0.4 * vig * Math.sin(u * seg.d * TAU * 3.0); wr = 1; break;
          case 'over2': ang = lerp(Math.PI, Math.PI + 1.45, ease(u)); wr = 0.4; break;
          case 'wr3': ang = Math.PI + 1.55 + 0.3 * vig * Math.sin(u * seg.d * TAU * 3.4); wr = 1; break;
          case 'up': ang = lerp(Math.PI + 1.55, TAU, ease(u)); break;
        }
        a.ang = ang; a.wr = wr;
        p.roll = -dir * ang;
        // 足をばたばた
        var on = Math.sin(ang);
        var back = -Math.cos(ang);
        var pp = T * TAU * 6;
        // 仰向け・横向きの時は、足を体（おなかの毛）に寄せて小さくばたばた
        var inF = 0.22 * Math.max(0, back) + 0.12 * Math.abs(on);
        pw.fl.o = [0.12 * Math.sin(pp), inF + 0.05 * Math.cos(pp), 0];
        pw.fr.o = [0.12 * Math.sin(pp + 2), inF + 0.05 * Math.cos(pp + 2), 0];
        pw.hl.o = [0.14 * Math.sin(pp + 1), inF + 0.045 * Math.cos(pp + 1), 0];
        pw.hr.o = [0.14 * Math.sin(pp + 3), inF + 0.045 * Math.cos(pp + 3), 0];
        tg.squint = 0.5 * wr;
        tg.earFold = 0.6;
        // 転がるたびに砂が舞い、毛が少しずつふわふわに
        if (wr > 0) {
          ham.x += Math.sin(T * 7) * 18 * dt * wr;
          var gain = 0.047 * wr * dt * vig;
          if (!ham.poofed) ham.F = Math.min(ham.F + gain, POOF_AT);
          ham.dust = Math.min(1, ham.dust + dt * 0.35);
          ham.grit = Math.min(1, ham.grit + dt * 0.12 * wr * vig);
          a.fx = (a.fx || 0) - dt;
          if (a.fx <= 0) {
            a.fx = 0.06 / vig;
            fxBathRub(wr * vig);
          }
          a.snd = (a.snd || 0) - dt;
          if (a.snd <= 0) { a.snd = rand(0.22, 0.34); SFX.swish(0.7 + 0.3 * wr); }
          if (Math.random() < dt * 8) SFX.sand(0.6);
          a.dn = (a.dn || 0) - dt;
          if (a.dn <= 0) { a.dn = 0.3; stampImprint(ham.x, ham.z, 0.12 * vig); }
        }
        if (a.t >= a.dur) {
          p.roll = 0;
          ham.bathCount++;
          ham.pant = 1;
          if (!ham.poofed && ham.F >= POOF_AT - 1e-3) { ham.needShake = true; }
          else if (!ham.poofed && T > 50 && !ham.everPoofed) { ham.F = POOF_AT; ham.needShake = true; }
          if (!ham.needShake) planPush({ type: 'shake', dur: 1.0, big: false });
          done();
        }
        break;
      }
      case 'shake': {
        // 起き上がって、ぶるぶるっ（毛の砂がぱらぱら落ちる）
        var rise = smooth(0, 0.2, a.t) * (1 - smooth(a.dur - 0.18, a.dur, a.t));
        tg.pitch = 0.2 * rise; tg.stretch = 1 - 0.05 * rise; tg.headPitch = 0.1 * rise;
        var on = smooth(0.12, 0.22, a.t);
        var amp = (a.big ? 0.5 : 0.36) * on * (1 - ease((a.t - 0.12) / (a.dur - 0.12)) * 0.7);
        var sh = Math.sin((a.t - 0.12) * TAU * 10.5) * amp;
        p.roll = sh;
        tg.headRoll = -sh * 0.5;
        ham.shakeV = [0, 0, -sh * 0.9];
        tg.squint = 0.7;
        if (!a.snd && a.t > 0.12) { a.snd = true; SFX.shake(); }
        a.fx = (a.fx || 0) - dt;
        if (a.fx <= 0 && a.t > 0.12) {
          a.fx = 0.06;
          var k2 = depthK(ham.z);
          sand.puff(ham.x + rand(-2, 2) * PPC * k2, ham.z + rand(-6, 6), rand(1, 2.6) * PPC * k2, rand(30, 56) * k2, rand(1.0, 1.8), rand(-50, 50), 0, 0.14 + ham.dust * 0.25);
        }
        if (a.t > 0.12) {
          var lose = ham.grit * dt * (a.big ? 4.0 : 1.6) * on;
          ham.grit -= lose;
          a.acc = (a.acc || 0) + lose * 420 + dt * (a.big ? 14 : 6);
          while (a.acc >= 1) { a.acc -= 1; dropGrit(sh * 2); }
          a.pat = (a.pat || 0) - dt;
          if (a.pat <= 0) { a.pat = 0.2; SFX.patter(0.3 + ham.grit * 1.5); }
        }
        ham.dust = Math.max(0, ham.dust - dt * 1.2);
        if (a.t > a.dur) {
          p.roll = 0; ham.shakeV = [0, 0, 0];
          if (a.big && ham.needShake) { ham.needShake = false; doPoof(); }
          else done();
        }
        break;
      }
      case 'poof': {
        // ぽふっ！の直後：びっくりしたように座ってまばたき
        tg.earPerk = 1;
        ham.yawT = dir > 0 ? 0.5 : Math.PI - 0.5;
        tg.headYaw = 0.15 * dir;
        if (a.t > 0.9 && !a.b1) { a.b1 = true; ham.blinkT = 0; }
        if (a.t > 1.5 && !a.b2) { a.b2 = true; ham.blinkT = 0; }
        if (a.t > a.dur) done();
        break;
      }
      case 'groom': {
        tg.pitch = 1.0; tg.stretch = 0.9; tg.squint = 0.85;
        ham.yawT = dir > 0 ? 0.35 : Math.PI - 0.35;
        var gp = a.t * TAU * 4.5;
        var up = smooth(0, 0.35, a.t) * (1 - smooth(a.dur - 0.35, a.dur, a.t));
        pw.fl.o = [1.25 * up + 0.12 * Math.sin(gp), 1.05 * up + 0.16 * Math.cos(gp), -0.25 * up];
        pw.fr.o = [1.25 * up + 0.12 * Math.sin(gp + 0.9), 1.05 * up + 0.16 * Math.cos(gp + 0.9), 0.25 * up];
        pw.fl.hw = pw.fr.hw = 0.65 * up;
        tg.headPitch = -0.12 + 0.12 * Math.sin(gp) * up;
        tg.earFold = 0.5;
        if (ham.poofed && ham.poofHold <= 0) ham.F = Math.max(0.2, ham.F - dt * 0.035);
        if (a.t > a.dur) done();
        break;
      }
      case 'rear': {
        tg.pitch = 1.22; tg.stretch = 0.96; tg.headPitch = 0.25 + 0.06 * Math.sin(a.t * 3);
        tg.earPerk = 1;
        ham.sniffing = Math.max(ham.sniffing, 0.4);
        ham.yawT = dir > 0 ? 0.4 : Math.PI - 0.4;
        pw.fl.o = [0.4, 0.5, 0.1]; pw.fr.o = [0.4, 0.5, -0.1];
        if (a.t > a.dur) done();
        break;
      }
      case 'yawn': {
        var y = Math.sin(clamp(a.t / a.dur, 0, 1) * Math.PI);
        tg.stretch = 1 + 0.12 * y; tg.headPitch = 0.32 * y; tg.mouth = y; tg.squint = y; tg.earFold = 0.6 * y;
        ham.yawT = dir > 0 ? 0.55 : Math.PI - 0.55;
        if (a.t > a.dur) done();
        break;
      }
      case 'pet': {
        // なでられている：目を細めて身をあずける
        tg.squint = 0.75; tg.earFold = 0.7; tg.headPitch = -0.05;
        ham.yawT = dir > 0 ? 0.45 : Math.PI - 0.45;
        if (!a.active && a.t > 0.6) done();
        if (a.t > 8) done();
        break;
      }
    }
    function done() { ham.lastType = a.type; ham.act = null; }
  }

  function doPoof() {
    ham.F = 1.7;
    ham.poofed = true; ham.everPoofed = true; ham.poofTime = T;
    ham.poofHold = 24;
    ham.p.sqv -= 2.6;
    ham.dust = 0; ham.grit = 0; ham.glowFlash = 1;
    var k = depthK(ham.z);
    // 大きな砂ぼこりの輪
    for (var i = 0; i < 26; i++) {
      var a = i / 26 * TAU;
      sand.puff(ham.x + Math.cos(a) * 1.4 * PPC * k, ham.z + Math.sin(a) * 8, rand(0.5, 2.8) * PPC * k, rand(52, 90) * k, rand(1.8, 2.8),
        Math.cos(a) * rand(160, 280), Math.sin(a) * 40, 0.42);
    }
    sand.spray(ham.x, ham.z, 140, 330, 0, 0, 1.2);
    sand.dent(ham.x, ham.z, 2.6 * PPC * k, 5, 34);
    SFX.poof();
    ham.lastType = 'shake';
    setAct({ type: 'poof', dur: 2.0 });
  }

  // ------------------------------------------------------------ 毎フレームの細かな生き物らしさ
  function startListen() {
    ham.listenT = rand(8, 15);
    ham.listen = 1.4;
    ham.listenDir = Math.random() < 0.5 ? 1 : -1;
    ham.sniffing = Math.max(ham.sniffing, 0.5);
  }
  SFX.onBird = startListen;

  function updateHamster(dt) {
    var p = ham.p;
    ham.tg = { pitch: 0, headYaw: 0, headPitch: 0, headRoll: 0, stretch: 1, earFold: 0, earPerk: 0, squint: 0, mouth: 0 };
    var pw = ham.paws;
    var keepPaw = ham.act && (ham.act.type === 'bathe' || ham.act.type === 'dig' || ham.act.type === 'groom' || ham.act.type === 'rear');
    var prevRollAct = ham.act && (ham.act.type === 'bathe' || ham.act.type === 'shake');
    updateAct(dt);
    var tg = ham.tg;
    var a = ham.act;
    var rolling = a && (a.type === 'bathe' || a.type === 'shake');
    if (!rolling) p.roll = approach(p.roll, 0, 12, dt);
    // 歩き方
    var moving = ham.speed > 15;
    if (moving) {
      var ph = ham.walkPh;
      tg.stretch = Math.max(tg.stretch, 1.06);
      pw.fl.o = [0.32 * Math.sin(ph), 0.16 * Math.max(0, Math.cos(ph)), 0];
      pw.fr.o = [0.32 * Math.sin(ph + Math.PI), 0.16 * Math.max(0, Math.cos(ph + Math.PI)), 0];
      pw.hl.o = [0.34 * Math.sin(ph + Math.PI), 0.14 * Math.max(0, Math.cos(ph + Math.PI)), 0];
      pw.hr.o = [0.34 * Math.sin(ph), 0.14 * Math.max(0, Math.cos(ph)), 0];
      p.hop = 0.07 * Math.abs(Math.sin(ph));
      tg.headPitch += 0.04 * Math.sin(ph * 2);
      ham.stepT = (ham.stepT || 0) - dt;
      if (ham.stepT <= 0) {
        ham.stepT = 0.13;
        sand.dent(ham.x + rand(-1.6, 1.6) * PPC, ham.z + rand(-6, 6), 7, 0.9, 5);
        if (Math.random() < 0.3) SFX.sand(0.25);
        if (ham.grit > 0.04 && Math.random() < 0.5) { dropGrit(0); ham.grit = Math.max(0, ham.grit - 0.004); }
      }
    } else {
      p.hop = approach(p.hop, 0, 10, dt);
      if (!keepPaw && !(a && (a.type === 'bathe' || a.type === 'dig' || a.type === 'groom' || a.type === 'rear'))) {
        for (var k in pw) {
          pw[k].o = [approach(pw[k].o[0], 0, 10, dt), approach(pw[k].o[1], 0, 10, dt), approach(pw[k].o[2], 0, 10, dt)];
          pw[k].hw = approach(pw[k].hw || 0, 0, 10, dt);
        }
      }
    }
    // 向き
    var ys = 5.5 * dt;
    var dy = ham.yawT - ham.yaw;
    ham.yaw += clamp(dy * 7 * dt, -ys, ys);
    ham.dir = ham.yaw < Math.PI / 2 ? 1 : -1;
    // ポーズのなめらかな追従
    p.pitch = approach(p.pitch, tg.pitch, 6, dt);
    p.headYaw = approach(p.headYaw, tg.headYaw, 5, dt);
    p.headPitch = approach(p.headPitch, tg.headPitch, 7, dt);
    p.headRoll = approach(p.headRoll, tg.headRoll, 12, dt);
    p.stretch = approach(p.stretch, tg.stretch, 6, dt);
    p.earFold = approach(p.earFold, tg.earFold, 6, dt);
    p.earPerk = approach(p.earPerk, tg.earPerk, 6, dt);
    p.squint = approach(p.squint, tg.squint, 5, dt);
    p.mouth = approach(p.mouth, tg.mouth, 8, dt);
    // ぷるん（つぶれて戻るばね）
    p.sqv += (-90 * p.squash - 7 * p.sqv) * dt;
    p.squash += p.sqv * dt;
    // ふわふわ度（ばね）
    if (ham.poofed) {
      ham.poofHold -= dt;
      if (ham.poofHold <= 0) ham.F = Math.max(0.2, ham.F - dt * 0.011);
      if (ham.F < 0.42) { ham.poofed = false; }
    }
    ham.Fvel += (70 * (ham.F - ham.Fv) - 9 * ham.Fvel) * dt;
    ham.Fv += ham.Fvel * dt;
    ham.dust = Math.max(0, ham.dust - dt * 0.03);
    // 呼吸（じっとしている時ほど、おなかがゆっくり大きくふくらむ。砂浴びの後はしばらく速い）
    var busy = a && (a.type === 'bathe' || a.type === 'walk' || a.type === 'follow' || a.type === 'shake' || a.type === 'dig');
    ham.pant = Math.max(0, ham.pant - dt * 0.09);
    ham.breathPh += dt * TAU * (1.15 + 1.2 * ham.pant) * (busy ? 1.5 : 1);
    ham.breathAmp = approach(ham.breathAmp, busy ? 0.026 : 0.05 - 0.012 * ham.pant, 3, dt);
    // 体のやわらかさ：寝転ぶと接地面がむにっとつぶれ、座るとお餅のように少し広がる
    var softT = 0.22;
    if (a) {
      if (a.type === 'bathe') {
        var ang = a.ang || 0;
        var lying = smooth(0.5, 1.4, ang) * (1 - smooth(TAU - 1.1, TAU - 0.35, ang));
        softT = lerp(0.22, 0.85, lying) + (a.wr || 0) * 0.22 * Math.sin(T * TAU * 3.1);
      } else if (a.type === 'walk' || a.type === 'follow') softT = moving ? 0.08 : 0.22;
      else if (a.type === 'rear' || a.type === 'yawn' || a.type === 'shake') softT = 0.05;
      else if (a.type === 'dig') softT = 0.16;
    }
    softT += 0.05 * Math.sin(ham.breathPh) * (busy ? 0.3 : 1);
    ham.softV += (150 * (softT - ham.soft) - 12 * ham.softV) * dt;
    ham.soft += ham.softV * dt;
    ham.glowFlash = Math.max(0, ham.glowFlash - dt * 0.6);
    // まばたき
    ham.blinkT -= dt;
    if (ham.blinkT <= 0 && ham.blinking < 0) { ham.blinking = 0; ham.blinkT = rand(2.2, 6); }
    if (ham.blinking >= 0) {
      ham.blinking += dt;
      ham.blink = Math.sin(clamp(ham.blinking / ham.blinkDur, 0, 1) * Math.PI);
      if (ham.blinking > ham.blinkDur) { ham.blinking = -1; ham.blink = 0; }
    }
    // におい（鼻ひくひく）
    ham.sniffT -= dt;
    if (ham.sniffT <= 0) { ham.sniffT = rand(1.2, 3.5); ham.sniffing = rand(0.5, 1.3); }
    if (ham.sniffing > 0) ham.sniffing -= dt;
    ham.sniffAmt = approach(ham.sniffAmt, ham.sniffing > 0 ? 1 : 0, 12, dt);
    // 耳ぴくっ（ときどき 2 回つづけて）
    ham.earT -= dt;
    if (ham.earT <= 0) {
      ham.earTw = 1;
      if (ham.earDouble) { ham.earDouble = false; ham.earT = rand(1.2, 4.5); }
      else {
        ham.earSide = Math.random() < 0.5 ? 1 : -1;
        if (Math.random() < 0.35) { ham.earDouble = true; ham.earT = 0.22; } else ham.earT = rand(1.2, 4.5);
      }
    }
    ham.earTw = Math.max(0, ham.earTw - dt * 6);
    var tw = Math.sin(ham.earTw * Math.PI) * 0.42;
    p.earL = ham.earSide < 0 ? tw : 0; p.earR = ham.earSide > 0 ? tw : 0;
    // 耳の向き：まわりの音を聞くように、左右べつべつに少しずつ向きを変える
    ham.earSwT -= dt;
    if (ham.earSwT <= 0) {
      ham.earSwT = rand(0.6, 2.2);
      ham.earSwTgtL = rand(-0.3, 0.35);
      ham.earSwTgtR = Math.random() < 0.6 ? ham.earSwTgtL + rand(-0.12, 0.12) : rand(-0.3, 0.35);
    }
    ham.listenT -= dt;
    if (ham.listenT <= 0) startListen();
    var swL = ham.earSwTgtL, swR = ham.earSwTgtR;
    if (ham.listen > 0) {
      // 何かの音に気づいて、両耳をそちらへ
      ham.listen -= dt;
      swL = swR = 0.55 * ham.listenDir;
      p.earPerk = approach(p.earPerk, 1, 8, dt);
      if (!rolling) { p.headYaw = approach(p.headYaw, 0.16 * ham.listenDir, 4, dt); p.headPitch = approach(p.headPitch, 0.1, 4, dt); }
    }
    p.earSwL = approach(p.earSwL, swL, 7, dt); p.earSwR = approach(p.earSwR, swR, 7, dt);
    // なでる（指の跡がゆっくり戻る）
    ham.pet.a = approach(ham.pet.a, ham.petting ? 1 : 0, ham.petting ? 14 : 3, dt);
    // 歩ける範囲
    var b = walkBounds();
    ham.x = clamp(ham.x, b.x0 - 40, b.x1 + 40);
    ham.z = clamp(ham.z, b.z0, b.z1);
  }

  var pose = {};
  function buildPose() {
    var p = ham.p;
    var F = Math.max(0, ham.Fv);
    var P = Math.max(0, F - 0.7);
    var Pm = Math.min(1, P);
    pose.yaw = ham.yaw; pose.roll = p.roll; pose.pitch = p.pitch;
    pose.headYaw = p.headYaw; pose.headPitch = p.headPitch + Math.sin(T * TAU * 7.5) * 0.02 * ham.sniffAmt;
    pose.headRoll = p.headRoll;
    var bp = ham.breathPh;
    pose.breath = (Math.sin(bp) + 0.28 * Math.sin(2 * bp - 0.6)) * ham.breathAmp * 0.85;
    pose.soft = Math.max(0, ham.soft);
    pose.grit = ham.grit;
    pose.glow = Math.min(1.4, 0.95 * Pm + 0.6 * ham.glowFlash);
    pose.air = 0.12 + 0.9 * Pm;
    pose.earSwL = p.earSwL; pose.earSwR = p.earSwR;
    pose.stretch = p.stretch;
    pose.squash = p.squash;
    pose.hop = p.hop;
    pose.cushion = 0.03 + 0.11 * Math.max(0, Math.cos(p.roll)) + 0.5 * Pm;
    pose.blink = ham.blink; pose.squint = p.squint;
    pose.noseTwitch = Math.sin(T * TAU * 8) * ham.sniffAmt;
    pose.sniff = 0.3 + ham.sniffAmt;
    pose.earL = p.earL; pose.earR = p.earR; pose.earFold = p.earFold; pose.earPerk = p.earPerk;
    pose.mouth = p.mouth;
    pose.furLen = 1 + 0.9 * Math.min(F, 0.7) + 2.0 * P;
    pose.bulk = 1 + 0.24 * Pm;
    pose.furLift = 0.1 + 0.22 * Math.min(F, 0.7) / 0.7 + 0.26 * Pm;
    pose.curl = Math.min(1, P * 1.1);
    pose.grav = 0.25 + 0.2 * Pm;
    pose.furWidth = 1 + 0.2 * Pm;
    pose.clump = 0.6 * (1 - Math.min(F / 0.6, 1));
    pose.sheen = 1 - Math.min(F / 0.5, 1);
    pose.dust = ham.dust;
    pose.time = T;
    pose.ground = 0;
    pose.shakeV = ham.shakeV;
    pose.paws = ham.paws;
    var pt = ham.pet;
    pose.pet = { x: pt.x, y: pt.y, dx: pt.dx, dy: pt.dy, r: 1.5 + 0.8 * Pm, a: pt.a };
    return pose;
  }

  // ------------------------------------------------------------ 入力
  var pointers = {};
  var lastInput = 0;
  function toWorld(e) {
    var r = canvas.getBoundingClientRect();
    var sx = e.clientX - r.left, sy = e.clientY - r.top;
    return { x: camX + (sx - W / 2) / S, y: camY + (sy - H / 2) / S };
  }
  function hitHamster(w, margin) {
    var b = ham.lastBounds;
    if (!b) return false;
    margin = margin || 0;
    return w.x > b.x0 - margin && w.x < b.x1 + margin && w.y > b.y0 - margin && w.y < b.y1 + margin * 0.6;
  }
  function inSand(w) { return w.x > SAND.x0 - 10 && w.x < SAND.x1 + 10 && w.y > SAND.y0 - 30 && w.y < SAND.y1 + 40; }

  function onDown(e) {
    e.preventDefault();
    SFX.unlock();
    lastInput = T;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    var w = toWorld(e);
    var ptr = { id: e.pointerId, sx: w.x, sy: w.y, x: w.x, y: w.y, t0: T, moved: 0, kind: 'none', lastDent: { x: w.x, y: w.y } };
    pointers[e.pointerId] = ptr;
    if (hitHamster(w, 30)) {
      ptr.kind = 'ham';
    } else if (inSand(w)) {
      ptr.kind = 'sand';
      tapSand(w.x, clamp(w.y, SAND.y0 + 6, SAND.y1 - 4), 1);
    } else {
      ptr.kind = 'air';
      SFX.pop();
      if (interruptible() && (!ham.act || ham.act.type === 'idle' || ham.act.type === 'look')) {
        ham.act = null; clearPlan(); setAct({ type: 'look', dur: 1.6 });
        if (Math.random() < 0.5) SFX.squeak();
      }
    }
  }
  function onMove(e) {
    var ptr = pointers[e.pointerId];
    if (!ptr) return;
    e.preventDefault();
    lastInput = T;
    var w = toWorld(e);
    var dx = w.x - ptr.x, dy = w.y - ptr.y;
    ptr.moved += Math.sqrt(dx * dx + dy * dy);
    ptr.x = w.x; ptr.y = w.y;
    if (ptr.kind === 'ham') {
      // なでる／こする
      ham.petting = true;
      var k = ham.ppcW;
      ham.pet.x = (w.x - ham.x) / k;
      ham.pet.y = (ham.baseY - w.y) / k;
      ham.pet.dx = clamp(approach(ham.pet.dx, dx / k * 3, 10, 1 / 60), -1.2, 1.2);
      ham.pet.dy = clamp(approach(ham.pet.dy, -dy / k * 3, 10, 1 / 60), -1.2, 1.2);
      ptr.rub = (ptr.rub || 0) + Math.sqrt(dx * dx + dy * dy);
      ptr.sndT = (ptr.sndT || 0) - 1;
      if (ptr.rub > 40 && (ptr.sndT <= 0)) { ptr.sndT = 14; SFX.stroke(); }
      var a = ham.act;
      if (a && a.type === 'bathe') {
        a.vigor = Math.min(1.2, (a.vigor || 0) + Math.sqrt(dx * dx + dy * dy) * 0.004);
        if (!ham.poofed) ham.F = Math.min(POOF_AT, ham.F + Math.sqrt(dx * dx + dy * dy) * 0.00035);
      } else if (ptr.rub > 150 && interruptible() && !ham.poofed && a && a.type !== 'shake') {
        // こすってもらうと、その場でごろん
        clearPlan(); setAct({ type: 'bathe' });
      } else if (ptr.rub > 30 && interruptible() && (!a || a.type !== 'pet')) {
        clearPlan(); setAct({ type: 'pet', active: true });
      }
      if (ham.act && ham.act.type === 'pet') { ham.act.active = true; ham.act.t = Math.min(ham.act.t, 0.3); }
    } else if (ptr.kind === 'sand') {
      // 砂に線をかく → ハムスターがついてくる
      var y = clamp(w.y, SAND.y0 + 6, SAND.y1 - 4);
      var ld = ptr.lastDent;
      var ddx = w.x - ld.x, ddy = y - ld.y, dd = Math.sqrt(ddx * ddx + ddy * ddy);
      if (dd > 9 && inSand(w)) {
        var n = Math.ceil(dd / 9);
        for (var i = 1; i <= n; i++) {
          var px = ld.x + ddx * i / n, py = ld.y + ddy * i / n;
          sand.dent(px, py, 13, 3.2, 7);
        }
        sand.spray(w.x, y, 2, 120, ddx / (dd + 1) * 0.6, 0, 0.6);
        ptr.lastDent = { x: w.x, y: y };
        if (Math.random() < 0.35) SFX.sand(0.4);
      }
      if (ptr.moved > 40 && interruptible()) {
        var a2 = ham.act;
        var wb = walkBounds();
        var ftx = clamp(w.x, wb.x0, wb.x1), ftz = clamp(y, wb.z0, wb.z1);
        if (!a2 || a2.type !== 'follow') { clearPlan(); setAct({ type: 'follow', tx: ftx, tz: ftz, active: true }); }
        else { a2.tx = ftx; a2.tz = ftz; a2.active = true; }
      }
    }
  }
  function onUp(e) {
    var ptr = pointers[e.pointerId];
    if (!ptr) return;
    delete pointers[e.pointerId];
    var dur = T - ptr.t0;
    if (ptr.kind === 'ham') {
      ham.petting = false;
      if (ptr.moved < 18 && dur < 0.6) tapHamster();
      if (ham.act && ham.act.type === 'pet') ham.act.active = false;
    } else if (ptr.kind === 'sand') {
      var a = ham.act;
      if (a && a.type === 'follow') {
        a.active = false;
        clearPlan();
        planPush({ type: 'dig', dur: 0.6 }, { type: 'bathe' });
      }
    }
  }
  canvas.addEventListener('pointerdown', onDown, { passive: false });
  canvas.addEventListener('pointermove', onMove, { passive: false });
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  // 端末によっては指を離した時でないと音が出せないので、ここでも有効化を試みる
  document.addEventListener('touchend', function () { SFX.unlock(); }, { passive: true });
  document.addEventListener('pointerup', function () { SFX.unlock(); });
  document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

  function tapSand(x, y, power) {
    sand.spray(x, y, 26, 230 * power, 0, 0, 1);
    sand.puff(x, y, 6, 26, 1.2, 0, 0, 0.35);
    sand.dent(x, y, 22, 4.5);
    SFX.sand(1); SFX.pop();
    var a = ham.act;
    if (a && a.type === 'bathe') {
      // 転がっている最中なら、もっと元気にごろごろ
      a.vigor = Math.min(1.3, (a.vigor || 0) + 0.45);
      if (!ham.poofed) ham.F = Math.min(POOF_AT, ham.F + 0.035);
      return;
    }
    if (a && (a.type === 'shake' || a.type === 'poof')) return;
    goBathAt(x, y, true);
  }

  function tapHamster() {
    var a = ham.act;
    if (ham.Fv > 1.1) {
      // ふわふわをつつく → ぷるん
      ham.p.sqv += 3.2;
      SFX.boing();
      sand.spray(ham.x, ham.z, 10, 150, 0, 0, 0.5);
      if (interruptible() && (!a || a.type !== 'look')) { clearPlan(); setAct({ type: 'look', dur: 1.6 }); }
      return;
    }
    if (a && a.type === 'bathe') {
      a.vigor = Math.min(1.3, (a.vigor || 0) + 0.5);
      if (!ham.poofed) ham.F = Math.min(POOF_AT, ham.F + 0.03);
      SFX.squeak();
      return;
    }
    ham.p.sqv += 1.6;
    SFX.squeak();
    if (interruptible()) {
      clearPlan();
      setAct({ type: 'look', dur: 1.4 });
      // こっちを見たあと、その場で砂浴び
      if (!ham.poofed) planPush({ type: 'dig', dur: 0.5 }, { type: 'bathe' });
    }
  }

  // ------------------------------------------------------------ 背景の生き物らしさ（触らなくても動く）
  var motes = [];
  for (var mi = 0; mi < 46; mi++) {
    motes.push({ x: rand(-200, 1300), y: rand(-500, 500), vx: rand(-4, 4), vy: rand(-3, 3), ph: rand(0, TAU), s: rand(1.2, 3) });
  }
  var bubbles = [];
  var bubbleT = 4;
  var hint = { t: -1, x: 0, y: 0, next: 14, puffT: 0 };

  function updateWorld(dt) {
    for (var i = 0; i < motes.length; i++) {
      var m = motes[i];
      m.ph += dt * 0.6;
      m.x += (m.vx + Math.sin(m.ph * 0.7 + i) * 6) * dt;
      m.y += (m.vy + Math.cos(m.ph * 0.5 + i * 2) * 5) * dt;
      if (m.x < -300) m.x = 1400; if (m.x > 1400) m.x = -300;
      if (m.y < -600) m.y = 600; if (m.y > 600) m.y = -600;
    }
    bubbleT -= dt;
    if (bubbleT <= 0) {
      bubbleT = rand(5, 11);
      var n = Math.random() < 0.4 ? 2 : 1;
      for (var b = 0; b < n; b++) bubbles.push({ x: 220 + rand(-20, 20), y: 170 + b * 14, r: rand(4, 8), vy: -rand(140, 200), t: 0 });
    }
    for (var j = bubbles.length - 1; j >= 0; j--) {
      var bb = bubbles[j];
      bb.t += dt; bb.y += bb.vy * dt; bb.x += Math.sin(bb.t * 9) * 10 * dt;
      if (bb.y < -280) bubbles.splice(j, 1);
    }
    // ヒント（しばらく触られていない時、砂の上に光の輪）
    if (T - lastInput > hint.next && hint.t < 0 && interruptible() && ham.act && ham.act.type !== 'bathe' && T - (ham.poofTime || -99) > 9) {
      var bw = walkBounds();
      hint.t = 0;
      hint.x = clamp(ham.x + (ham.x < 800 ? 260 : -260), bw.x0, bw.x1);
      hint.y = clamp(ham.z + rand(-30, 30), bw.z0, bw.z1);
    }
    if (hint.t >= 0) {
      hint.t += dt;
      hint.puffT -= dt;
      if (hint.puffT <= 0 && hint.t < 2.8) {
        // だれかが指でトンとしたように、砂が小さく跳ねる
        hint.puffT = 0.9;
        sand.spray(hint.x, hint.y, 10, 150, 0, 0, 0.7);
        sand.dent(hint.x, hint.y, 14, 1.5);
      }
      if (hint.t > 3.2) { hint.t = -1; hint.next = (T - lastInput) + 11; }
    }
    if (T - lastInput < 1) hint.next = 14;
  }

  // ------------------------------------------------------------ 描画
  function rrPath(c, x0, y0, x1, y1, rx, ry) {
    var k = 0.5523;
    c.beginPath();
    c.moveTo(x0 + rx, y0);
    c.lineTo(x1 - rx, y0);
    c.bezierCurveTo(x1 - rx + rx * k, y0, x1, y0 + ry - ry * k, x1, y0 + ry);
    c.lineTo(x1, y1 - ry);
    c.bezierCurveTo(x1, y1 - ry + ry * k, x1 - rx + rx * k, y1, x1 - rx, y1);
    c.lineTo(x0 + rx, y1);
    c.bezierCurveTo(x0 + rx - rx * k, y1, x0, y1 - ry + ry * k, x0, y1 - ry);
    c.lineTo(x0, y0 + ry);
    c.bezierCurveTo(x0, y0 + ry - ry * k, x0 + rx - rx * k, y0, x0 + rx, y0);
    c.closePath();
  }
  // 角丸長方形の手前半分（左中央→下→右中央）
  function rrFrontPath(c, R, dy, move) {
    var k = 0.5523, x0 = R.x0, x1 = R.x1, y1 = R.y1 + dy, rx = R.rx, ry = R.ry;
    if (move) c.moveTo(x0, y1 - ry); else c.lineTo(x0, y1 - ry);
    c.bezierCurveTo(x0, y1 - ry + ry * k, x0 + rx - rx * k, y1, x0 + rx, y1);
    c.lineTo(x1 - rx, y1);
    c.bezierCurveTo(x1 - rx + rx * k, y1, x1, y1 - ry + ry * k, x1, y1 - ry);
  }
  function rrFrontPathRev(c, R, dy) {
    var k = 0.5523, x0 = R.x0, x1 = R.x1, y1 = R.y1 + dy, rx = R.rx, ry = R.ry;
    c.lineTo(x1, y1 - ry);
    c.bezierCurveTo(x1, y1 - ry + ry * k, x1 - rx + rx * k, y1, x1 - rx, y1);
    c.lineTo(x0 + rx, y1);
    c.bezierCurveTo(x0 + rx - rx * k, y1, x0, y1 - ry + ry * k, x0, y1 - ry);
  }

  function drawBackground() {
    if (IMG.bg.ok) {
      // 画像の外側は端の色でのばす
      ctx.fillStyle = '#f0e2d8';
      ctx.fillRect(view.x0 - 10, view.y0 - 10, view.x1 - view.x0 + 20, -900 - view.y0 + 20);
      ctx.drawImage(IMG.bg, -500, -900, 2600, 1720);
    } else {
      var g = ctx.createLinearGradient(0, view.y0, 0, 900);
      g.addColorStop(0, '#f3e5dc'); g.addColorStop(0.7, '#efe2d6'); g.addColorStop(1, '#ddd2c2');
      ctx.fillStyle = g;
      ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
    }
    // 給水ボトルの泡
    for (var i = 0; i < bubbles.length; i++) {
      var b = bubbles[i];
      ctx.globalAlpha = 0.45 * Math.min(1, b.t * 4);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.35, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawDishBack() {
    // 器の影
    var g = ctx.createRadialGradient(800, RIM.y1 + WALL_D, 100, 800, RIM.y1 + WALL_D, 820);
    g.addColorStop(0, 'rgba(80,62,44,0.32)'); g.addColorStop(1, 'rgba(80,62,44,0)');
    ctx.save();
    ctx.translate(0, RIM.y1 + WALL_D); ctx.scale(1, 0.12); ctx.translate(0, -(RIM.y1 + WALL_D));
    ctx.fillStyle = g;
    ctx.fillRect(-100, RIM.y1 + WALL_D - 820, 1800, 1640);
    ctx.restore();
    // ガラスのふち（奥）
    rrPath(ctx, RIM.x0, RIM.y0, RIM.x1, RIM.y1, RIM.rx, RIM.ry);
    ctx.fillStyle = 'rgba(214,228,232,0.45)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(120,140,146,0.45)';
    rrPath(ctx, RIM.x0 + 6, RIM.y0 + 5, RIM.x1 - 6, RIM.y1 - 3, RIM.rx - 6, RIM.ry - 4);
    ctx.stroke();
  }

  function drawSandSurface() {
    ctx.save();
    rrPath(ctx, SAND.x0, SAND.y0, SAND.x1, SAND.y1, 74, 34);
    ctx.clip();
    ctx.fillStyle = sandPat || '#e6d6ba';
    ctx.fillRect(SAND.x0, SAND.y0, SAND.x1 - SAND.x0, SAND.y1 - SAND.y0);
    // 奥は少し暗く（器の壁の陰）
    var g = ctx.createLinearGradient(0, SAND.y0, 0, SAND.y1);
    g.addColorStop(0, 'rgba(110,90,66,0.30)'); g.addColorStop(0.25, 'rgba(110,90,66,0.08)');
    g.addColorStop(0.8, 'rgba(255,250,240,0.05)'); g.addColorStop(1, 'rgba(255,250,240,0.12)');
    ctx.fillStyle = g;
    ctx.fillRect(SAND.x0, SAND.y0, SAND.x1 - SAND.x0, SAND.y1 - SAND.y0);
    var g2 = ctx.createLinearGradient(SAND.x0, 0, SAND.x1, 0);
    g2.addColorStop(0, 'rgba(110,90,66,0.2)'); g2.addColorStop(0.08, 'rgba(110,90,66,0)');
    g2.addColorStop(0.92, 'rgba(110,90,66,0)'); g2.addColorStop(1, 'rgba(110,90,66,0.2)');
    ctx.fillStyle = g2;
    ctx.fillRect(SAND.x0, SAND.y0, SAND.x1 - SAND.x0, SAND.y1 - SAND.y0);
    // 窓からの日だまりと葉っぱの影（ゆっくりゆれる）
    var sx = 520 + Math.sin(T * 0.05) * 60, sy = 600;
    var sg = ctx.createRadialGradient(sx, sy, 20, sx, sy, 560);
    sg.addColorStop(0, 'rgba(255,246,222,0.32)'); sg.addColorStop(1, 'rgba(255,246,222,0)');
    ctx.save();
    ctx.translate(sx, sy); ctx.scale(1, 0.4); ctx.translate(-sx, -sy);
    ctx.fillStyle = sg;
    ctx.fillRect(sx - 600, sy - 600, 1200, 1200);
    ctx.restore();
    if (IMG.dapple.ok) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.16;
      var ox = Math.sin(T * 0.21) * 26 + Math.sin(T * 0.53) * 9, oy = Math.cos(T * 0.17) * 12;
      ctx.drawImage(IMG.dapple, SAND.x0 - 80 + ox, SAND.y0 - 60 + oy, 1500, 380);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    sand.drawShade(ctx);
    ctx.restore();
  }

  function drawDishFront() {
    // 手前のガラス越しに見える砂の断面
    ctx.save();
    ctx.beginPath();
    rrFrontPath(ctx, RIM, -2, true);
    rrFrontPathRev(ctx, RIM, WALL_D);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = sandPatDark || '#cdbb9d';
    ctx.fillRect(RIM.x0, RIM.y1 - RIM.ry - 4, RIM.x1 - RIM.x0, WALL_D + RIM.ry + 10);
    var g = ctx.createLinearGradient(0, RIM.y1 - 20, 0, RIM.y1 + WALL_D);
    g.addColorStop(0, 'rgba(255,255,255,0.18)'); g.addColorStop(0.15, 'rgba(120,100,76,0.05)');
    g.addColorStop(0.82, 'rgba(90,72,52,0.22)'); g.addColorStop(0.87, 'rgba(225,238,240,0.65)'); g.addColorStop(1, 'rgba(190,210,214,0.75)');
    ctx.fillStyle = g;
    ctx.fillRect(RIM.x0, RIM.y1 - RIM.ry - 4, RIM.x1 - RIM.x0, WALL_D + RIM.ry + 10);
    // ガラスの映り込み（たての光）
    var streaks = [[260, 60, 0.22], [360, 18, 0.18], [980, 90, 0.12], [1300, 30, 0.2]];
    for (var i = 0; i < streaks.length; i++) {
      var s = streaks[i];
      var sg = ctx.createLinearGradient(s[0] - s[1], 0, s[0] + s[1], 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,' + s[2] + ')'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(s[0] - s[1], RIM.y1 - RIM.ry - 4, s[1] * 2, WALL_D + RIM.ry + 10);
    }
    ctx.restore();
    // ふちの光
    ctx.lineCap = 'round';
    ctx.beginPath(); rrFrontPath(ctx, RIM, 0, true);
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
    ctx.beginPath(); rrFrontPath(ctx, RIM, 5, true);
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(110,130,136,0.5)'; ctx.stroke();
    ctx.beginPath(); rrFrontPath(ctx, RIM, WALL_D, true);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.stroke();
    // 左右の縦のふち
    ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.moveTo(RIM.x0 + 1, RIM.y1 - RIM.ry); ctx.lineTo(RIM.x0 + 1, RIM.y1 - RIM.ry + WALL_D); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(RIM.x1 - 1, RIM.y1 - RIM.ry); ctx.lineTo(RIM.x1 - 1, RIM.y1 - RIM.ry + WALL_D); ctx.stroke();
  }

  function drawForeground() {
    var top = RIM.y1 + WALL_D - 34;
    if (IMG.fg.ok) {
      var tw = 2048 * 0.9, th = 420 * 0.9;
      // 縦長の画面では床材を何段も重ねて下まで埋める
      for (var row = 0; row < 6; row++) {
        var ty = top + row * th * 0.55;
        if (ty > view.y1) break;
        var off = (row % 2) * tw * 0.37 + 300;
        var startX = Math.floor((view.x0 + off) / tw) * tw - off;
        for (var x = startX; x < view.x1; x += tw) ctx.drawImage(IMG.fg, x, ty, tw, th);
      }
    } else {
      ctx.fillStyle = '#e2d6c2';
      ctx.fillRect(view.x0, top + 60, view.x1 - view.x0, view.y1 - top);
    }
  }

  function drawLight() {
    // 窓の光の筋と、光の中をただよう小さなほこり
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    var g = ctx.createLinearGradient(-200, -500, 900, 700);
    var pulse = 0.05 + 0.015 * Math.sin(T * 0.3);
    g.addColorStop(0, 'rgba(255,244,220,' + (pulse + 0.06) + ')');
    g.addColorStop(0.5, 'rgba(255,244,220,' + pulse + ')');
    g.addColorStop(1, 'rgba(255,244,220,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-300, -700); ctx.lineTo(300, -700); ctx.lineTo(1100, 800); ctx.lineTo(500, 800);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    for (var i = 0; i < motes.length; i++) {
      var m = motes[i];
      var inBeam = smooth(-300, 0, m.y * 0.75 - m.x + 400) * (1 - smooth(0, 400, m.y * 0.75 - m.x + 300));
      var a = (0.25 + 0.35 * Math.sin(m.ph * 2 + i)) * (0.3 + inBeam);
      if (a <= 0.02) continue;
      ctx.globalAlpha = a;
      ctx.fillStyle = '#fffaf0';
      ctx.beginPath(); ctx.arc(m.x, m.y, m.s, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawHint() {
    if (hint.t < 0) return;
    var a = Math.sin(clamp(hint.t / 3.2, 0, 1) * Math.PI);
    for (var i = 0; i < 3; i++) {
      var ph = (hint.t * 0.9 + i / 3) % 1;
      var r = 14 + ph * 70;
      ctx.globalAlpha = a * (1 - ph) * 0.7;
      ctx.lineWidth = 4 * (1 - ph) + 1;
      ctx.strokeStyle = '#fffdf6';
      ctx.beginPath(); ctx.ellipse(hint.x, hint.y, r, r * 0.42, 0, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = a * 0.5;
    var g = ctx.createRadialGradient(hint.x, hint.y, 0, hint.x, hint.y, 40);
    g.addColorStop(0, 'rgba(255,253,240,0.9)'); g.addColorStop(1, 'rgba(255,253,240,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(hint.x, hint.y, 40, 18, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawHamster() {
    var k = depthK(ham.z);
    var ppcW = PPC * k;
    ham.ppcW = ppcW;
    var sink = sand.heightAt(ham.x, ham.z);
    var baseY = ham.z - sink * 0.6;
    ham.baseY = baseY;
    var po = buildPose();
    // 影
    var tr = HR ? HR.transforms(po) : null;
    var b = tr ? tr.bounds : { minX: -3.8, maxX: 4, minY: 0, maxY: 4.4 };
    var furExtra = 0.3 * po.furLen * (0.4 + po.furLift);
    var cxw = ham.x + (b.minX + b.maxX) * 0.5 * ppcW;
    var rw = ((b.maxX - b.minX) * 0.5 + furExtra * 0.6) * ppcW;
    var sg = ctx.createRadialGradient(cxw, baseY, 0, cxw, baseY, rw * 1.1);
    sg.addColorStop(0, 'rgba(70,52,36,0.42)'); sg.addColorStop(0.6, 'rgba(70,52,36,0.16)'); sg.addColorStop(1, 'rgba(70,52,36,0)');
    ctx.save();
    ctx.translate(cxw, baseY); ctx.scale(1, 0.24); ctx.translate(-cxw, -baseY);
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(cxw, baseY, rw * 1.1, 0, TAU); ctx.fill();
    ctx.restore();
    // 当たり判定用の範囲
    ham.lastBounds = {
      x0: ham.x + (b.minX - furExtra) * ppcW, x1: ham.x + (b.maxX + furExtra) * ppcW,
      y0: baseY - (b.maxY + furExtra) * ppcW, y1: baseY - (b.minY - 0.2) * ppcW
    };
    if (HR) {
      var devPpc = hamDevPpc * k;
      var cw = HR.canvas.width, ch = HR.canvas.height;
      var ox = hamOX * hamDevPpc, oy = hamOY * hamDevPpc;
      HR.render(po, { ppc: devPpc, ox: ox, oy: oy });
      var sc = 1 / (hamDevPpc / PPC);
      var hx = ham.x - ox * sc, hy = baseY - oy * sc, hw = cw * sc, hh = ch * sc;
      var fuzz = Math.min(1, po.curl || 0);
      if (fuzz > 0.02) {
        // ふわふわの「もや」：ぼかした毛を後ろに広げ、上にもうっすら重ねる
        var hs = softLayers(HR.canvas);
        var e = hw * 0.022;
        ctx.globalAlpha = 0.85 * fuzz;
        ctx.drawImage(hs[3], hx - e, hy - e * 1.3, hw + 2 * e, hh + 2 * e);
        ctx.globalAlpha = 1;
        ctx.drawImage(HR.canvas, hx, hy, hw, hh);
        ctx.globalAlpha = 0.3 * fuzz;
        ctx.drawImage(hs[1], hx, hy, hw, hh);
        ctx.globalAlpha = 1;
      } else {
        ctx.drawImage(HR.canvas, hx, hy, hw, hh);
      }
    } else {
      drawFallbackHamster(ham.x, baseY, ppcW);
    }
  }

  // 段階的に縮小してぼかし画像を作る（filter が使えない端末でも動く）
  var softCv = [];
  function softLayers(src) {
    var w = src.width, h = src.height, cur = src;
    for (var i = 0; i < 4; i++) {
      w = Math.max(1, Math.ceil(w / 2)); h = Math.max(1, Math.ceil(h / 2));
      var c = softCv[i] || (softCv[i] = document.createElement('canvas'));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      var x = c.getContext('2d');
      x.clearRect(0, 0, w, h);
      x.drawImage(cur, 0, 0, w, h);
      cur = c;
    }
    return softCv;
  }

  function drawFallbackHamster(x, y, k) {
    var F = 1 + 0.5 * Math.min(1, Math.max(0, ham.Fv - 0.7));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(ham.dir, 1);
    var g = ctx.createRadialGradient(-20, -90 * F, 10, 0, -60 * F, 160 * F);
    g.addColorStop(0, '#a99786'); g.addColorStop(1, '#7c6e62');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, -70 * F, 140 * F, 75 * F, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f4f0ea';
    ctx.beginPath(); ctx.ellipse(20, -25 * F, 120 * F, 30 * F, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.arc(95, -85 * F, 11, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#efe2d7';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(S * dpr, 0, 0, S * dpr, dpr * (W / 2 - camX * S), dpr * (H / 2 - camY * S));
    drawBackground();
    drawDishBack();
    drawSandSurface();
    var hf = function (x, z) { return sand.heightAt(x, z) * 0.6; };
    sand.drawParticles(ctx, -1e9, ham.z, hf);
    drawHamster();
    sand.drawParticles(ctx, ham.z, 1e9, hf);
    drawDishFront();
    drawForeground();
    drawHint();
    drawLight();
    // 周辺を少しだけ暗く
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var vg = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, Math.min(canvas.width, canvas.height) * 0.35,
      canvas.width / 2, canvas.height / 2, Math.max(canvas.width, canvas.height) * 0.75);
    vg.addColorStop(0, 'rgba(60,40,30,0)'); vg.addColorStop(1, 'rgba(60,40,30,0.22)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // ------------------------------------------------------------ ループ
  var last = performance.now();
  var perf = { acc: 0, n: 0, t: 0 };
  var timeScale = 1;
  window.__h04 = {
    ham: ham, sand: sand,
    setTimeScale: function (s) { timeScale = s; },
    tapWorld: function (x, y) { tapSand(x, y, 1); },
    get T() { return T; },
    get renderer() { return HR; }
  };
  function step(dt) {
    T += dt;
    updateHamster(dt);
    sand.update(dt);
    updateWorld(dt);
    SFX.tick(dt);
  }
  function frame(now) {
    var real = Math.min(0.05, (now - last) / 1000);
    last = now;
    var dt = real * timeScale;
    var n = Math.max(1, Math.ceil(dt / 0.034));
    for (var i = 0; i < n; i++) step(dt / n);
    draw();
    // 重い端末では毛の本数を減らす
    perf.acc += real; perf.n++; perf.t += real;
    if (perf.t > 2.5) {
      var avg = perf.acc / perf.n;
      if (HR && avg > 0.028 && HR.strandFrac > 0.4) HR.strandFrac = Math.max(0.4, HR.strandFrac - 0.15);
      perf.acc = 0; perf.n = 0; perf.t = 0;
    }
    requestAnimationFrame(frame);
  }
  document.addEventListener('visibilitychange', function () { last = performance.now(); });
  setAct({ type: 'look', dur: 2.0 });
  requestAnimationFrame(frame);
})();
