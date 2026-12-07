'use strict';
// 至近距離で見せる細部の素材：前足（手のひら・肉球・指の節・爪）と鼻の頭
// 高さの地図から1画素ずつ法線と色を計算し、色の画像と法線の画像を同じ配置で作る。
// 描画のときに光の向きから明るさを計算するので、指が回っても光がずれない。
(function () {
  const H7 = (window.H7 = window.H7 || {});
  const U = H7.U;
  const D = (H7.DETAIL = {});
  const mk = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  const sstep = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  // ---- 細胞もよう（肉球や鼻のつぶつぶ）：F1/F2 距離
  function cells(x, y, size, seed) {
    const gx = Math.floor(x / size),
      gy = Math.floor(y / size);
    let f1 = 1e9,
      f2 = 1e9;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const cx = gx + i,
          cy = gy + j;
        const px = (cx + 0.15 + 0.7 * U.hash2(cx * 1.7 + seed, cy * 3.1)) * size;
        const py = (cy + 0.15 + 0.7 * U.hash2(cx * 2.9, cy * 1.3 + seed)) * size;
        const d = Math.hypot(x - px, y - py);
        if (d < f1) {
          f2 = f1;
          f1 = d;
        } else if (d < f2) f2 = d;
      }
    return [f1 / size, f2 / size];
  }

  // ---- 高さの地図から色の画像と法線の画像を作る
  // sample(x, y) -> { a: 被覆0..1, h: 高さ(px), c: [r,g,b] 0..1, wet: 0..1 }
  function hfRender(W, H, sample, hScale = 1) {
    const N = W * H;
    const A = new Float32Array(N),
      Hh = new Float32Array(N),
      C = new Float32Array(N * 3),
      Wt = new Float32Array(N);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const s = sample(x + 0.5, y + 0.5);
        const k = y * W + x;
        A[k] = s.a;
        Hh[k] = s.h * hScale;
        C[k * 3] = s.c[0];
        C[k * 3 + 1] = s.c[1];
        C[k * 3 + 2] = s.c[2];
        Wt[k] = s.wet;
      }
    const alb = mk(W, H),
      nrm = mk(W, H);
    const ia = alb.getContext('2d').createImageData(W, H),
      inn = nrm.getContext('2d').createImageData(W, H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const k = y * W + x;
        const hx0 = Hh[y * W + Math.max(0, x - 1)],
          hx1 = Hh[y * W + Math.min(W - 1, x + 1)];
        const hy0 = Hh[Math.max(0, y - 1) * W + x],
          hy1 = Hh[Math.min(H - 1, y + 1) * W + x];
        let nx = -(hx1 - hx0) / 2,
          ny = -(hy1 - hy0) / 2,
          nz = 1;
        const l = Math.hypot(nx, ny, nz);
        nx /= l;
        ny /= l;
        const o = k * 4;
        ia.data[o] = Math.round(U.clamp(C[k * 3], 0, 1) * 255);
        ia.data[o + 1] = Math.round(U.clamp(C[k * 3 + 1], 0, 1) * 255);
        ia.data[o + 2] = Math.round(U.clamp(C[k * 3 + 2], 0, 1) * 255);
        ia.data[o + 3] = Math.round(U.clamp(A[k], 0, 1) * 255);
        inn.data[o] = Math.round((nx * 0.5 + 0.5) * 255);
        inn.data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        inn.data[o + 2] = Math.round(U.clamp(Wt[k], 0, 1) * 255);
        inn.data[o + 3] = 255;
      }
    alb.getContext('2d').putImageData(ia, 0, 0);
    nrm.getContext('2d').putImageData(inn, 0, 0);
    return { alb, nrm };
  }

  const SKIN = [0.96, 0.85, 0.83];
  const PAD = [0.93, 0.76, 0.74];
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

  // ふくらみ（肉球など）：縁がはっきりした丸い山
  function bump(u, v, u0, v0, ru, rv, amp) {
    const t = 1 - ((u - u0) / ru) ** 2 - ((v - v0) / rv) ** 2;
    if (t <= 0) return [0, 0];
    return [amp * Math.sqrt(t) * sstep(0, 0.35, t), sstep(0, 0.25, t)];
  }

  // ---------- 手のひら（手首が v=0、指の付け根が v≈60、+u が内側＝種の側、親指は外側 -u）
  D.PX = 5; // 1単位あたりの画素
  D.PALM = { u0: -36, u1: 36, v0: -6, v1: 70 };
  function palmShape(u, v) {
    const rx = 16 + 9.5 * sstep(2, 50, v) - 2 * sstep(56, 68, v);
    const ry = 33;
    const f = Math.pow(Math.abs(u) / rx, 2.4) + Math.pow(Math.abs(v - 33) / ry, 2.2);
    let d = (Math.pow(f, 1 / 2.3) - 1) * Math.min(rx, ry);
    // 親指のこぶ（外側・手首の近く）
    const dt = Math.hypot((u + 20.5) / 6, (v - 22) / 8) - 1;
    d = Math.min(d, dt * 6.5);
    return { d, f };
  }
  D.drawPalm = function () {
    const P = D.PX,
      B = D.PALM;
    const W = (B.u1 - B.u0) * P,
      H = (B.v1 - B.v0) * P;
    return hfRender(W, H, (x, y) => {
      const u = x / P + B.u0,
        v = y / P + B.v0;
      const { d, f } = palmShape(u, v);
      const a = sstep(0.5, -0.5, d * P * 0.5);
      let h = 7 * Math.sqrt(Math.max(0, 1 - Math.min(1, f))) + Math.max(0, -d) * 0.15;
      let padM = 0;
      const pads = [
        [-8.5, 17, 8.5, 10.5, 4.4],
        [9.5, 15, 7.8, 9.5, 4.0],
        [-14, 50, 7.2, 6.6, 3.6],
        [0, 53.5, 7.4, 6.6, 3.8],
        [14, 50, 7.2, 6.6, 3.6],
        [-21, 23, 4.8, 6.4, 3.2],
      ];
      for (const p of pads) {
        const [bh, bm] = bump(u, v, p[0], p[1], p[2], p[3], p[4]);
        h += bh;
        padM = Math.max(padM, bm);
      }
      // 肉球のつぶつぶ・手のひらの細かいしわ
      const [f1, f2] = cells(u, v, 1.25, 7);
      const groove = 1 - sstep(0.0, 0.28, f2 - f1);
      const wrk = U.noise2(u * 0.35 + 9, v * 1.6) - 0.5;
      h += padM * (0.45 * (1 - groove) - 0.2) + (1 - padM) * (0.22 * wrk + 0.08 * (1 - groove)) * a;
      const wr = 0.12 * U.noise2(u * 0.9, v * 0.9);
      let c = mixc(SKIN, PAD, padM * 0.85);
      c = mulc(c, 0.96 + wr - groove * padM * 0.12);
      // 縁の近くは赤く透ける
      const edge = sstep(0.55, 1.0, Math.min(1, f));
      c = mixc(c, [1.0, 0.72, 0.68], edge * 0.45);
      // ふちと手首側はかげって丸みが出る
      c = mulc(c, 1 - 0.16 * sstep(0.35, 1.0, Math.min(1, f)) - 0.08 * sstep(24, 4, v));
      // 手首側は毛の白へ
      c = mixc(c, [0.95, 0.93, 0.9], sstep(10, 0, v) * 0.7);
      // 親指の小さな平たい爪
      const nd = Math.hypot((u + 23.5) / 2.4, (v - 28.5) / 3.0);
      let wet = 0.35 + padM * 0.5 - groove * padM * 0.35;
      if (nd < 1) {
        c = mixc(c, [0.96, 0.93, 0.87], sstep(1, 0.6, nd));
        h += 0.8 * (1 - nd * nd);
        wet = Math.max(wet, 0.8 * sstep(1, 0.5, nd));
      }
      return { a, h, c, wet };
    }, P * 0.8);
  };

  // ---------- 指の節（腹側から見た図）。kind 0:付け根 1:中 2:先（指の腹のふくらみ）
  D.SEG = [
    { L: 20, r0: 5.0, r1: 4.6 },
    { L: 15, r0: 4.6, r1: 4.3 },
    { L: 12, r0: 4.3, r1: 3.9 },
  ];
  D.drawSeg = function (kind) {
    const P = D.PX;
    const S = D.SEG[kind];
    const L = S.L;
    const W = 16 * P,
      H = (L + 8) * P;
    const R = U.mulberry(41 + kind);
    const out = hfRender(W, H, (x, y) => {
      const u = x / P - 8,
        v = y / P - 4;
      const vc = U.clamp(v, kind === 0 ? -2.5 : -1.5, kind === 2 ? L : L + 1.5);
      const r = S.r0 + (S.r1 - S.r0) * U.clamp(vc / L, 0, 1);
      const dist = Math.hypot(u, v - vc);
      const d = dist - r;
      // 付け根側は前の節（または手のひら）にとけこむように透明へ
      const a = sstep(0.5, -0.5, d * P * 0.5) * sstep(-3.2, 1.8, v);
      const prof = Math.sqrt(Math.max(0, 1 - (dist / r) ** 2));
      let h = r * 0.85 * prof;
      let padM = 0;
      // 節の腹のふくらみ（ひかえめ）
      const [bh, bm] = bump(u, v, 0, L * 0.55, r * 0.85, L * 0.42, kind === 2 ? 0.5 : 0.7);
      h += bh;
      padM = bm * 0.45;
      if (kind === 2) {
        const [th, tm] = bump(u, v, 0, L - 3.5, r * 0.95, 5.5, 2.6);
        h += th;
        padM = Math.max(padM, tm);
      }
      // 関節のしわ（付け根側）
      const crease = 0.45 * Math.exp(-(((v - 1.2) / 0.5) ** 2)) + 0.3 * Math.exp(-(((v - 2.3) / 0.35) ** 2));
      h -= crease * 0.6 * prof;
      const [f1, f2] = cells(u + kind * 13, v, 1.0, 11 + kind);
      const groove = 1 - sstep(0, 0.3, f2 - f1);
      h += padM * (0.35 * (1 - groove) - 0.15);
      let c = mixc(SKIN, PAD, padM * 0.8);
      c = mulc(c, 0.97 + 0.06 * U.noise2(u * 1.3 + kind * 5, v * 1.3) - crease * 0.07 - groove * padM * 0.08);
      c = mixc(c, [0.98, 0.74, 0.7], sstep(0.5, 1.0, dist / r) * 0.4);
      const wet = 0.4 + padM * 0.5 - groove * padM * 0.3;
      return { a, h, c, wet };
    }, P * 0.8);
    // 指の両わきの細い毛（手の甲側の毛がはみ出して見える）
    const ctx = out.alb.getContext('2d');
    ctx.lineCap = 'round';
    const n = kind === 2 ? 10 : 18;
    for (let k = 0; k < n; k++) {
      const sd = k % 2 ? 1 : -1;
      const v = 1 + R() * (L - (kind === 2 ? 5 : 1));
      const vc = U.clamp(v, 0, L);
      const r = S.r0 + (S.r1 - S.r0) * (vc / L);
      const x0 = (8 + sd * (r - 0.6)) * P,
        y0 = (v + 4) * P;
      const len = (3 + R() * 3.5) * P;
      const ang = sd * (0.55 + R() * 0.5);
      ctx.strokeStyle = `rgba(250,247,242,${0.45 + R() * 0.35})`;
      ctx.lineWidth = 0.9 + R() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x0 + Math.sin(ang) * len * 0.6, y0 + Math.cos(ang) * len * 0.5, x0 + Math.sin(ang) * len, y0 + Math.cos(ang) * len * 0.9);
      ctx.stroke();
    }
    return out;
  };

  // ---------- 爪：根元は血の色がすけたピンク、先はすきとおった象牙色。+u 側へ少し曲がる
  D.CLAW = { u0: -4, u1: 5, v0: -2, v1: 15 };
  D.drawClaw = function () {
    const P = D.PX * 1.5;
    const B = D.CLAW;
    const W = Math.round((B.u1 - B.u0) * P),
      H = Math.round((B.v1 - B.v0) * P);
    return hfRender(W, H, (x, y) => {
      const u = x / P + B.u0,
        v = y / P + B.v0;
      const cu = 0.028 * v * v;
      const t = U.clamp(v / 14.5, 0, 1);
      const hw = 2.3 * Math.pow(1 - t, 0.7) + 0.05;
      const du = (u - cu) / hw;
      const inside = 1 - Math.abs(du);
      const a = v < 0 ? sstep(-2, -0.5, v) * sstep(0, 0.15, inside) : sstep(0, 0.12 / hw, inside) * sstep(14.8, 14.2, v);
      const h = 1.8 * Math.sqrt(Math.max(0, 1 - du * du)) * (1 - 0.5 * t);
      let c = mixc([0.97, 0.78, 0.74], [0.97, 0.95, 0.9], sstep(2, 7, v));
      c = mulc(c, 0.9 + 0.12 * Math.max(0, 1 - Math.abs(du + 0.3)));
      return { a: a * (0.95 - 0.1 * t), h: h * P * 0.3, c, wet: 0.95 };
    });
  };

  // ---------- 鼻の頭：しっとりした細かい石畳もようと鼻の穴。旧 128x160 の座標で形を決め、K倍で描く
  D.drawNose = function () {
    const K = 3;
    const W = 128 * K,
      H = 160 * K;
    const lobe = (X, Y, cx, cy, rx, ry) => Math.hypot((X - cx) / rx, (Y - cy) / ry) - 1;
    const out = hfRender(W, H, (x, y) => {
      const X = x / K,
        Y = y / K;
      // ハート形の鼻（2つのふくらみ＋下の丸み）
      const e1 = lobe(X, Y, 49, 35, 22, 19),
        e2 = lobe(X, Y, 79, 35, 22, 19),
        e3 = lobe(X, Y, 64, 47, 21, 14);
      const kk = 0.25;
      let e = Math.min(e1, e2, e3);
      e = e - kk * Math.exp(-((e1 - e2) ** 2) * 10) * 0.2;
      const d = e * 19;
      const a = sstep(0.6, -0.6, d * K * 0.5);
      const dome = Math.sqrt(Math.max(0, -e * (2 - Math.max(-1, e)))) * 10.5;
      let h = dome;
      // 真ん中のみぞ
      const mid = Math.exp(-(((X - 64) / 1.7) ** 2)) * sstep(20, 30, Y);
      h -= mid * 2.2;
      // 鼻の穴：ふくらみの外下にある丸い穴から、まん中の下へ細い尾がのびるコンマ形
      let nost = 0;
      for (const s of [-1, 1]) {
        // 丸い穴（少し傾いただ円）
        const hx = X - (64 + s * 18.5),
          hy = Y - 43;
        const ca = 0.6,
          sa = s * 0.55;
        const rx = (hx * ca + hy * sa) / 3.6,
          ry = (-hx * sa + hy * ca) / 2.5;
        let m = sstep(1.05, 0.7, Math.hypot(rx, ry));
        // 尾：穴から内側の下へ細くなりながら
        let best = 1e9,
          bt = 0;
        for (let i = 0; i <= 12; i++) {
          const t = i / 12;
          const px = 64 + s * (17 - 8.5 * t),
            py = 44.5 + 8 * t - 2 * t * t;
          const dd = Math.hypot(X - px, Y - py);
          if (dd < best) {
            best = dd;
            bt = t;
          }
        }
        const wdt = 1.9 * (1 - 0.75 * bt) + 0.3;
        m = Math.max(m, sstep(wdt, wdt * 0.4, best));
        nost = Math.max(nost, m);
      }
      h -= nost * 4.5;
      // 細かい石畳もよう
      const [f1, f2] = cells(X, Y, 2.3, 3);
      const groove = 1 - sstep(0, 0.3, f2 - f1);
      h += (0.32 * (1 - groove) - 0.14) * (1 - nost);
      const top = sstep(60, 20, Y);
      let c = mixc([0.74, 0.5, 0.5], [0.86, 0.63, 0.61], top);
      c = mulc(c, 1 - groove * 0.16 - mid * 0.18);
      c = mixc(c, [0.25, 0.1, 0.12], nost * 0.88);
      // ふちは毛の色へなじむ
      c = mixc(c, [0.83, 0.74, 0.7], sstep(-0.12, 0.05, e) * 0.5);
      const wet = (0.7 + 0.3 * (1 - groove)) * (1 - nost * 0.4) * a;
      return { a, h: h * K * sstep(0, 0.6, a), c, wet };
    });
    // 鼻の下の筋と割れた上唇（毛の上の線）
    const ctx = out.alb.getContext('2d');
    ctx.save();
    ctx.scale(K, K);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(95,60,58,0.75)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(64, 59);
    ctx.lineTo(64, 96);
    ctx.stroke();
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(64, 95);
    ctx.quadraticCurveTo(58, 104, 46, 106);
    ctx.moveTo(64, 95);
    ctx.quadraticCurveTo(70, 104, 82, 106);
    ctx.stroke();
    ctx.restore();
    return out;
  };

  // ---------- まとめて1枚に並べる（色と法線は同じ配置）
  D.build = function () {
    const parts = [
      ['nose', D.drawNose()],
      ['palm', D.drawPalm()],
      ['seg0', D.drawSeg(0)],
      ['seg1', D.drawSeg(1)],
      ['seg2', D.drawSeg(2)],
      ['claw', D.drawClaw()],
    ];
    const SZ = 1024,
      PAD = 6;
    const alb = mk(SZ, SZ),
      nrm = mk(SZ, SZ);
    const ca = alb.getContext('2d'),
      cn = nrm.getContext('2d');
    cn.fillStyle = 'rgb(128,128,0)';
    cn.fillRect(0, 0, SZ, SZ);
    const frames = {};
    let x = PAD,
      y = PAD,
      rowH = 0;
    for (const [name, p] of parts) {
      const w = p.alb.width,
        h = p.alb.height;
      if (x + w + PAD > SZ) {
        x = PAD;
        y += rowH + PAD;
        rowH = 0;
      }
      ca.drawImage(p.alb, x, y);
      cn.drawImage(p.nrm, x, y);
      frames[name] = { x, y, w, h };
      x += w + PAD;
      rowH = Math.max(rowH, h);
    }
    return { alb, nrm, frames };
  };
})();
