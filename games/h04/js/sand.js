/*
 * 砂場：表面の凹凸（高さマップ）と、舞い上がる砂粒・砂ぼこり
 * 座標はワールド座標（x: 左右, y: 画面の上下＝奥行き）。
 */
(function (global) {
  'use strict';

  function Sand(rect) {
    this.x0 = rect.x0; this.x1 = rect.x1; this.y0 = rect.y0; this.y1 = rect.y1;
    this.NX = 300; this.NZ = 60;
    this.H = new Float32Array(this.NX * this.NZ);
    this.tmp = new Float32Array(this.NX * this.NZ);
    this.cw = (this.x1 - this.x0) / this.NX;
    this.ch = (this.y1 - this.y0) / this.NZ;
    this.cv = document.createElement('canvas');
    this.cv.width = this.NX; this.cv.height = this.NZ;
    this.cx = this.cv.getContext('2d');
    this.img = this.cx.createImageData(this.NX, this.NZ);
    this.dirty = true;
    this.relaxT = 0;
    this.drawT = 0;
    // 最初から少しだけ自然なでこぼこ
    for (var i = 0; i < 26; i++) {
      var x = this.x0 + Math.random() * (this.x1 - this.x0);
      var y = this.y0 + Math.random() * (this.y1 - this.y0);
      this.bump(x, y, 30 + Math.random() * 70, (Math.random() - 0.4) * 2);
    }
    this.grains = [];
    this.puffs = [];
    this.puffSprite = makePuffSprite();
  }

  function makePuffSprite() {
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(238,226,204,0.9)');
    g.addColorStop(0.35, 'rgba(234,221,198,0.55)');
    g.addColorStop(0.7, 'rgba(230,216,192,0.18)');
    g.addColorStop(1, 'rgba(230,216,192,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    return c;
  }

  Sand.prototype.inside = function (x, y, m) {
    m = m || 0;
    return x > this.x0 + m && x < this.x1 - m && y > this.y0 + m * 0.3 && y < this.y1 - m * 0.3;
  };

  Sand.prototype.heightAt = function (x, y) {
    var fx = (x - this.x0) / this.cw - 0.5, fy = (y - this.y0) / this.ch - 0.5;
    var i = Math.floor(fx), j = Math.floor(fy);
    if (i < 0 || j < 0 || i >= this.NX - 1 || j >= this.NZ - 1) return 0;
    var u = fx - i, v = fy - j, N = this.NX, H = this.H;
    var a = H[j * N + i], b = H[j * N + i + 1], c = H[(j + 1) * N + i], d = H[(j + 1) * N + i + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };

  // ガウス状に盛る（amt>0）/へこませる（amt<0）
  Sand.prototype.bump = function (x, y, r, amt, ry) {
    ry = ry || r * 0.55;
    var N = this.NX, H = this.H;
    var i0 = Math.max(0, Math.floor((x - r * 2 - this.x0) / this.cw));
    var i1 = Math.min(N - 1, Math.ceil((x + r * 2 - this.x0) / this.cw));
    var j0 = Math.max(0, Math.floor((y - ry * 2 - this.y0) / this.ch));
    var j1 = Math.min(this.NZ - 1, Math.ceil((y + ry * 2 - this.y0) / this.ch));
    for (var j = j0; j <= j1; j++) {
      var cy = this.y0 + (j + 0.5) * this.ch;
      var dy = (cy - y) / ry;
      for (var i = i0; i <= i1; i++) {
        var cx = this.x0 + (i + 0.5) * this.cw;
        var dx = (cx - x) / r;
        var d2 = dx * dx + dy * dy;
        if (d2 > 4) continue;
        var k = j * N + i;
        H[k] = Math.max(-34, Math.min(40, H[k] + amt * Math.exp(-d2 * 1.6)));
      }
    }
    this.dirty = true;
  };

  // 体の形のくぼみ（後ろが太く頭の側が細い楕円）。底は平らで、ふちは押しのけた砂で少し盛り上がる。
  // str は 0〜1：何度押しても深さは depth まで（転がるたびに形がはっきりしていく）
  Sand.prototype.carve = function (x, y, L, W, depth, dir, str) {
    var N = this.NX, H = this.H;
    var i0 = Math.max(0, Math.floor((x - L * 1.5 - this.x0) / this.cw));
    var i1 = Math.min(N - 1, Math.ceil((x + L * 1.5 - this.x0) / this.cw));
    var j0 = Math.max(0, Math.floor((y - W * 1.6 - this.y0) / this.ch));
    var j1 = Math.min(this.NZ - 1, Math.ceil((y + W * 1.6 - this.y0) / this.ch));
    for (var j = j0; j <= j1; j++) {
      var cy = this.y0 + (j + 0.5) * this.ch;
      for (var i = i0; i <= i1; i++) {
        var cx = this.x0 + (i + 0.5) * this.cw;
        var u = (cx - x) / L * dir;
        var w = W * (1 - 0.3 * Math.max(0, u));
        var v = (cy - y) / w;
        var e = Math.sqrt(u * u + v * v);
        if (e > 1.5) continue;
        var k = j * N + i;
        if (e < 1) {
          var t = e < 0.72 ? 0 : (e - 0.72) / 0.28;
          t = t * t * (3 - 2 * t);
          var hole = -depth * (1 - t);
          if (H[k] > hole) H[k] += (hole - H[k]) * str;
        } else {
          var r = (e - 1) / 0.5;
          H[k] = Math.min(40, H[k] + depth * 0.1 * str * Math.sin(Math.min(1, r) * Math.PI) * (1 - r * 0.5));
        }
      }
    }
    this.dirty = true;
  };

  // くぼみ＋まわりの盛り上がり（押しのけた砂）
  Sand.prototype.dent = function (x, y, r, depth, ry) {
    ry = ry || r * 0.55;
    this.bump(x, y, r, -depth, ry);
    this.bump(x, y, r * 1.7, depth * 0.42, ry * 1.7);
  };

  Sand.prototype.update = function (dt) {
    this.relaxT += dt;
    if (this.relaxT > 0.25) {
      // ゆっくり均される
      var k = 0.016 * this.relaxT / 0.25;
      this.relaxT = 0;
      var N = this.NX, M = this.NZ, H = this.H, T = this.tmp;
      for (var j = 1; j < M - 1; j++) {
        for (var i = 1; i < N - 1; i++) {
          var q = j * N + i;
          var lap = H[q - 1] + H[q + 1] + H[q - N] + H[q + N] - 4 * H[q];
          T[q] = (H[q] + lap * k) * 0.9993;
        }
      }
      for (var jj = 1; jj < M - 1; jj++) for (var ii = 1; ii < N - 1; ii++) { var qq = jj * N + ii; H[qq] = T[qq]; }
      this.dirty = true;
    }
    // 砂粒
    var g = this.grains;
    for (var a = g.length - 1; a >= 0; a--) {
      var p = g[a];
      p.vh -= 1400 * dt;
      p.x += p.vx * dt; p.z += p.vz * dt; p.h += p.vh * dt;
      if (p.h <= 0) {
        if (p.bounce > 0 && p.vh < -120) {
          p.h = 0; p.vh *= -0.25; p.vx *= 0.45; p.vz *= 0.45; p.bounce--;
        } else {
          p.h = 0; p.vh = 0; p.vx = 0; p.vz = 0;
          p.rest += dt;
          if (p.rest > 0.25) { g.splice(a, 1); continue; }
        }
      }
      if (p.z > this.y1 + 140) { g.splice(a, 1); continue; }
    }
    // 砂ぼこり
    var P = this.puffs;
    for (var b = P.length - 1; b >= 0; b--) {
      var f = P[b];
      f.t += dt;
      f.x += f.vx * dt; f.z += f.vz * dt; f.h += f.vh * dt;
      f.vx *= Math.pow(0.25, dt); f.vz *= Math.pow(0.25, dt); f.vh *= Math.pow(0.35, dt);
      f.vh += 6 * dt;
      f.r += f.vr * dt; f.vr *= Math.pow(0.4, dt);
      if (f.t > f.life) P.splice(b, 1);
    }
  };

  var GRAIN_COLS = ['#efe3cb', '#e4d4b6', '#f6eee0', '#d6c4a2', '#e9dcc2', '#cdb894'];
  var DROP_COLS = ['#d9c49c', '#cbb48a', '#e6d6b4', '#bfa57c', '#f1e6cc'];
  Sand.prototype.spray = function (x, z, n, power, dirx, dirz, up) {
    up = up === undefined ? 1 : up;
    for (var i = 0; i < n; i++) {
      if (this.grains.length > 900) this.grains.shift();
      var a = Math.random() * Math.PI * 2;
      var sp = power * (0.3 + Math.random() * 0.9);
      this.grains.push({
        x: x + (Math.random() - 0.5) * 16, z: z + (Math.random() - 0.5) * 8, h: 2 + Math.random() * 6,
        vx: Math.cos(a) * sp * 0.8 + (dirx || 0) * power * (0.6 + Math.random()),
        vz: Math.sin(a) * sp * 0.3 + (dirz || 0) * power * (0.3 + Math.random() * 0.5),
        vh: (250 + Math.random() * 380) * up * (power / 220),
        s: 1.4 + Math.random() * 2.2, c: GRAIN_COLS[(Math.random() * GRAIN_COLS.length) | 0],
        bounce: 1, rest: 0
      });
    }
  };

  // 毛から落ちる砂粒（高さ h から、ぱらぱらと）
  Sand.prototype.drop = function (x, z, h, vx, vz, vh, size) {
    if (this.grains.length > 900) this.grains.shift();
    this.grains.push({
      x: x, z: z, h: h, vx: vx, vz: vz, vh: vh,
      s: size || (1.4 + Math.random() * 1.8), c: DROP_COLS[(Math.random() * DROP_COLS.length) | 0],
      bounce: 1, rest: 0, streak: true
    });
  };

  Sand.prototype.puff = function (x, z, h, r, life, vx, vz, alpha) {
    if (this.puffs.length > 160) this.puffs.shift();
    this.puffs.push({
      x: x, z: z, h: h || 0, r: r, vr: r * (0.6 + Math.random() * 0.8), t: 0, life: life || 1.6,
      vx: vx || 0, vz: vz || 0, vh: 20 + Math.random() * 30, a: alpha || 0.5, rot: Math.random() * 6.28
    });
  };

  // 凹凸の陰影を小さなキャンバスに描く
  Sand.prototype.renderShade = function () {
    if (!this.dirty) return;
    this.dirty = false;
    var N = this.NX, M = this.NZ, H = this.H, d = this.img.data;
    var sx = 1 / this.cw, sz = 1 / this.ch;
    for (var j = 0; j < M; j++) {
      for (var i = 0; i < N; i++) {
        var q = j * N + i;
        var hl = H[i > 0 ? q - 1 : q], hr = H[i < N - 1 ? q + 1 : q];
        var hu = H[j > 0 ? q - N : q], hd = H[j < M - 1 ? q + N : q];
        var gx = (hr - hl) * 0.5 * sx, gz = (hd - hu) * 0.5 * sz;
        var v = gx * 0.55 + gz * 0.5;
        var o = q * 4;
        var cav = H[q] < 0 ? Math.min(1, -H[q] / 26) : 0;
        if (v > 0) {
          var a = Math.min(1, v * 1.5);
          d[o] = 255; d[o + 1] = 251; d[o + 2] = 242; d[o + 3] = Math.min(255, a * 120);
        } else {
          var b = Math.min(1, -v * 1.3 + cav * 0.3);
          d[o] = 110; d[o + 1] = 88; d[o + 2] = 62; d[o + 3] = Math.min(255, b * 125);
        }
        if (v > 0 && cav > 0.1) { d[o + 3] = Math.max(0, d[o + 3] - cav * 40); }
      }
    }
    this.cx.putImageData(this.img, 0, 0);
  };

  Sand.prototype.drawShade = function (ctx) {
    this.renderShade();
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.cv, this.x0, this.y0, this.x1 - this.x0, this.y1 - this.y0);
    ctx.restore();
  };

  // 砂粒・砂ぼこりを、奥行き zLimit を境に前後で描き分ける
  Sand.prototype.drawParticles = function (ctx, zMin, zMax, heightFn) {
    var g = this.grains;
    for (var i = 0; i < g.length; i++) {
      var p = g[i];
      if (p.z < zMin || p.z >= zMax) continue;
      var base = p.z - (heightFn ? heightFn(p.x, p.z) : 0);
      var alpha = p.rest > 0 ? 1 - p.rest / 0.25 : 1;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.c;
      if (p.streak && p.h > 2 && p.vh < -120) {
        // 落ちている粒は、動きの向きに少し尾を引く（ぱらぱら）
        var ln = Math.min(12, -p.vh * 0.016);
        ctx.globalAlpha = alpha * 0.55;
        ctx.fillRect(p.x - p.s * 0.35, base - p.h - ln, p.s * 0.7, ln);
        ctx.globalAlpha = alpha;
      }
      ctx.fillRect(p.x - p.s * 0.5, base - p.h - p.s * 0.5, p.s, p.s);
      if (p.h > 3) {
        ctx.globalAlpha = 0.12 * alpha;
        ctx.fillStyle = '#6b5a44';
        ctx.fillRect(p.x - p.s * 0.5, base - p.s * 0.3, p.s, p.s * 0.6);
      }
    }
    ctx.globalAlpha = 1;
    var P = this.puffs, spr = this.puffSprite;
    for (var k = 0; k < P.length; k++) {
      var f = P[k];
      if (f.z < zMin || f.z >= zMax) continue;
      var life = f.t / f.life;
      var al = f.a * Math.min(1, f.t * 6) * (1 - life) * (1 - life);
      if (al <= 0.003) continue;
      ctx.globalAlpha = al;
      var r = f.r;
      ctx.drawImage(spr, f.x - r, f.z - f.h - r * 0.8, r * 2, r * 1.6);
    }
    ctx.globalAlpha = 1;
  };

  global.Sand = Sand;
})(window);
