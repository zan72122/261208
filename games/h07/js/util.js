'use strict';
// 共通ユーティリティ（数学・乱数・ノイズ・バネ・行列）
window.H7 = window.H7 || {};
(function () {
  const U = (H7.U = {});

  U.clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  U.sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.smooth = (t) => {
    t = U.sat(t);
    return t * t * (3 - 2 * t);
  };
  U.sstep = (a, b, x) => U.smooth((x - a) / (b - a));
  U.mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // 決定的乱数
  U.mulberry = function (seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  U.R = U.mulberry(20261207);
  U.rnd = (a = 0, b = 1) => a + (b - a) * Math.random();
  U.gauss = (r = Math.random) => {
    const u = 1 - r(),
      v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  U.pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length) % arr.length];

  // 値ノイズ
  U.hash2 = (x, y) => {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  U.noise2 = (x, y) => {
    const xi = Math.floor(x),
      yi = Math.floor(y);
    const xf = x - xi,
      yf = y - yi;
    const u = xf * xf * (3 - 2 * xf),
      v = yf * yf * (3 - 2 * yf);
    const a = U.hash2(xi, yi),
      b = U.hash2(xi + 1, yi),
      c = U.hash2(xi, yi + 1),
      d = U.hash2(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  U.fbm2 = (x, y, o = 4) => {
    let s = 0,
      a = 0.5,
      f = 1,
      n = 0;
    for (let i = 0; i < o; i++) {
      s += a * U.noise2(x * f + i * 17.3, y * f - i * 9.1);
      n += a;
      f *= 2.03;
      a *= 0.5;
    }
    return s / n;
  };

  // ベクトル
  U.add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  U.sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  U.mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  U.dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  U.cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  U.len = (a) => Math.hypot(a[0], a[1], a[2]);
  U.norm = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };

  // バネ（目標値へ柔らかく追従）
  class Spring {
    constructor(x, k = 140, d = 20) {
      this.x = x;
      this.v = 0;
      this.t = x;
      this.k = k;
      this.d = d;
    }
    step(dt) {
      const a = this.k * (this.t - this.x) - this.d * this.v;
      this.v += a * dt;
      this.x += this.v * dt;
      return this.x;
    }
    snap(x) {
      this.x = this.t = x;
      this.v = 0;
    }
  }
  U.Spring = Spring;

  class Spring3 {
    constructor(p, k = 140, d = 20) {
      this.x = p.slice();
      this.v = [0, 0, 0];
      this.t = p.slice();
      this.k = k;
      this.d = d;
    }
    step(dt) {
      for (let i = 0; i < 3; i++) {
        const a = this.k * (this.t[i] - this.x[i]) - this.d * this.v[i];
        this.v[i] += a * dt;
        this.x[i] += this.v[i] * dt;
      }
      return this.x;
    }
    set(p) {
      this.t[0] = p[0];
      this.t[1] = p[1];
      this.t[2] = p[2];
    }
  }
  U.Spring3 = Spring3;

  // 頭部の変換行列（列優先 4x4）
  // M = T(pivot+off) * Rz(roll) * Rx(pitch) * Ry(yaw) * S(scale) * T(-pivot)
  U.headMatrix = function (pivot, off, yaw, pitch, roll, scale) {
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw);
    const cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    const cr = Math.cos(roll),
      sr = Math.sin(roll);
    // Ry: x' = x cy + z sy ; z' = -x sy + z cy
    const Ry = [cy, 0, -sy, 0, 1, 0, sy, 0, cy]; // 列優先 3x3
    // Rx(pitch): y' = y cp - z sp ; z' = y sp + z cp
    const Rx = [1, 0, 0, 0, cp, sp, 0, -sp, cp];
    // Rz(roll): x' = x cr - y sr ; y' = x sr + y cr
    const Rz = [cr, sr, 0, -sr, cr, 0, 0, 0, 1];
    const m3 = (A, B) => {
      const C = new Array(9);
      for (let c = 0; c < 3; c++)
        for (let r = 0; r < 3; r++) {
          C[c * 3 + r] = A[0 * 3 + r] * B[c * 3 + 0] + A[1 * 3 + r] * B[c * 3 + 1] + A[2 * 3 + r] * B[c * 3 + 2];
        }
      return C;
    };
    let R = m3(Rz, m3(Rx, Ry));
    R = R.map((v) => v * scale);
    // 平行移動 = pivot + off - R*pivot
    const rp = [
      R[0] * pivot[0] + R[3] * pivot[1] + R[6] * pivot[2],
      R[1] * pivot[0] + R[4] * pivot[1] + R[7] * pivot[2],
      R[2] * pivot[0] + R[5] * pivot[1] + R[8] * pivot[2],
    ];
    const t = [pivot[0] + off[0] - rp[0], pivot[1] + off[1] - rp[1], pivot[2] + off[2] - rp[2]];
    return new Float32Array([R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, t[0], t[1], t[2], 1]);
  };
  U.xform = (M, p) => [
    M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12],
    M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13],
    M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14],
  ];
  U.xformDir = (M, p) => [
    M[0] * p[0] + M[4] * p[1] + M[8] * p[2],
    M[1] * p[0] + M[5] * p[1] + M[9] * p[2],
    M[2] * p[0] + M[6] * p[1] + M[10] * p[2],
  ];

  // イージング
  U.easeOut = (t) => 1 - Math.pow(1 - U.sat(t), 3);
  U.easeIn = (t) => Math.pow(U.sat(t), 3);
  U.easeInOut = (t) => {
    t = U.sat(t);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };
  U.bump = (t) => Math.sin(Math.PI * U.sat(t)); // 0→1→0
})();
