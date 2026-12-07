'use strict';
// チャイニーズハムスターの立体モデルと毛（1本ずつの毛束）の生成
// 座標系: 頭の中心が原点、x右・y下・z手前（画面側）。単位は基準画面での px 相当。
(function () {
  const U = H7.U;

  const M = (H7.MODEL = {
    NOSE: [0, 72, 189],
    MOUTH: [0, 118, 176],
    NECK: [0, 170, -40],
    EYE: [
      { c: [-103, -14, 104], n: U.norm([-0.47, -0.07, 0.88]), r: 37, open: 32 },
      { c: [103, -14, 104], n: U.norm([0.47, -0.07, 0.88]), r: 37, open: 32 },
    ],
    EAR: [
      { base: [-106, -110, 10], side: -1 },
      { base: [106, -110, 10], side: 1 },
    ],
    PAD: [
      [-38, 104, 166],
      [38, 104, 166],
    ],
    SHOULDER: [
      [-94, 312, 72],
      [94, 312, 72],
    ],
    // 頬袋のふくらみ（シェーダと同じ式を JS でも使う）
    CHEEK: { cx: 140, cy: 150, cz: 0, R: 300 },
    STRIDE: 25,
  });

  // 頬袋の変形（シェーダ側と同一）
  M.cheekDeform = function (p, aL, aR, jaw, crack) {
    let q = [p[0], p[1], p[2]];
    const C = M.CHEEK;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const a = i === 0 ? aL : aR;
      if (a <= 0) continue;
      const d = [p[0] - side * C.cx, p[1] - C.cy, p[2] - C.cz];
      const s = Math.hypot(d[0], d[1], d[2] * 0.8) / C.R;
      let w = s < 1 ? (1 - s * s) * (1 - s * s) : 0;
      w *= U.sstep(-50, 140, p[1]) * U.sstep(10, 90, p[0] * side);
      q[0] += d[0] * (d[0] * side > 0 ? 1 : 0.15) * a * w;
      q[1] += d[1] * (d[1] > 0 ? 0.9 : 0.25) * a * w;
      q[2] += d[2] * 0.6 * a * w;
    }
    if (jaw) {
      const w = U.sstep(104, 150, p[1]) * (1 - U.sstep(40, 95, Math.abs(p[0])));
      q[1] += jaw * 13 * w;
      q[2] -= jaw * 4 * w;
    }
    if (crack) {
      const wm = Math.exp(-(p[0] * p[0]) / 4900 - ((p[1] - 135) * (p[1] - 135)) / 1600);
      q[1] += crack * 6 * wm;
      q[2] -= crack * 2 * wm;
      for (const side of [-1, 1]) {
        const dx = p[0] - side * 108,
          dy = p[1] - 92,
          dz = p[2] - 50;
        const wmm = Math.exp(-(dx * dx + dy * dy + dz * dz) / 3400);
        q[0] += side * crack * 7 * wmm;
        q[1] += 0.25 * crack * 7 * wmm;
        q[2] += 0.5 * crack * 7 * wmm;
      }
    }
    return q;
  };

  // 色
  const AG_ROOT = [0.4, 0.385, 0.37];
  const AG_TIP = [0.2, 0.17, 0.15];
  const WH_ROOT = [0.9, 0.88, 0.85];
  const WH_TIP = [0.985, 0.965, 0.93];
  M.BAND = [0.71, 0.6, 0.47];

  const HEAD_E = [
    { c: [0, -15, 0], r: [165, 150, 150], len: 19, lift: 0.2, dens: 0.13 },
    { c: [-118, 58, 12], r: [118, 108, 112], len: 25, lift: 0.26, dens: 0.125 },
    { c: [118, 58, 12], r: [118, 108, 112], len: 25, lift: 0.26, dens: 0.125 },
    { c: [0, 142, 64], r: [64, 40, 58], len: 12, lift: 0.28, dens: 0.16 },
    { c: [0, 86, 108], r: [72, 62, 84], len: 10, lift: 0.22, dens: 0.2 },
  ];
  const BODY_E = [
    { c: [0, 360, -95], r: [242, 285, 190], len: 27, lift: 0.3, dens: 0.09 },
    { c: [0, 565, -70], r: [258, 245, 195], len: 29, lift: 0.32, dens: 0.08 },
  ];
  M.HEAD_E = HEAD_E;
  M.BODY_E = BODY_E;

  const inside = (p, E, m) => {
    const x = (p[0] - E.c[0]) / E.r[0],
      y = (p[1] - E.c[1]) / E.r[1],
      z = (p[2] - E.c[2]) / E.r[2];
    return x * x + y * y + z * z < m * m;
  };

  // 顔の模様：白さ・背中の縞・目のまわり
  function headPattern(p) {
    const x = p[0],
      y = p[1];
    const ax = Math.abs(x);
    const nz = (U.fbm2(x * 0.025 + 3, y * 0.025 - 7, 3) - 0.5) * 46;
    // 白い部分の境目（口元・あご・頬の下）
    const bnd = 92 - 44 * U.sstep(0, 80, ax) + 40 * U.sstep(170, 260, ax);
    let w = U.sstep(-18, 26, y - bnd + nz);
    // ひげの付け根はクリーム色
    const dPad = Math.hypot(ax - 40, y - 100);
    w = Math.max(w, 0.9 * U.sstep(58, 22, dPad));
    // 鼻のすぐ上は灰色がかった短毛
    const dNose = Math.hypot(x, y - 70);
    const light = U.sstep(70, 20, dNose) * 0.5 + U.sstep(200, 120, ax) * U.sstep(-20, 60, y) * 0.35;
    // 頭頂の黒い縞
    const stripe = 0.75 * U.sstep(34, 10, ax + nz * 0.3) * U.sstep(-50, -125, y);
    // 目のまわり
    let dEye = 1e9;
    for (const E of M.EYE) dEye = Math.min(dEye, Math.hypot(x - E.c[0], y - E.c[1]));
    const eyeRing = U.sstep(64, 34, dEye);
    return { w, light, stripe, eyeRing, dEye, dNose };
  }
  M.headPattern = headPattern;

  function bodyPattern(p, n) {
    const nz = (U.fbm2(p[0] * 0.02 + 11, p[1] * 0.02, 3) - 0.5) * 0.25;
    let w = U.sstep(0.8, 0.52, Math.abs(n[0]) + nz);
    // 首元は白く
    w = Math.max(w, U.sstep(260, 170, p[1]) * U.sstep(0.85, 0.5, Math.abs(n[0])));
    return { w };
  }

  function hairColors(R, w, opts) {
    // 戻り値: c0(根元), c1(先端), band（アグーチ帯の強さ）
    const v = 0.88 + R() * 0.24;
    if (R() < w) {
      const cream = opts.cream || 0;
      const c0 = U.mix3(WH_ROOT, [0.78, 0.74, 0.68], cream).map((c) => c * v);
      const c1 = U.mix3(WH_TIP, [0.95, 0.9, 0.8], cream).map((c) => Math.min(1, c * (0.93 + R() * 0.09)));
      return { c0, c1, band: 0 };
    }
    let c0 = AG_ROOT.map((c) => c * v);
    let c1 = AG_TIP.map((c) => c * (0.8 + R() * 0.5));
    let band = 0.75 + R() * 0.25;
    if (opts.light) {
      band *= 1 - opts.light * 0.6;
      c1 = U.mix3(c1, [0.62, 0.58, 0.54], opts.light);
    }
    if (opts.stripe) {
      band *= 1 - opts.stripe * 0.75;
      c1 = U.mix3(c1, [0.06, 0.05, 0.05], opts.stripe);
      c0 = U.mix3(c0, [0.22, 0.2, 0.19], opts.stripe);
    }
    if (opts.dark) {
      band *= 1 - opts.dark * 0.5;
      c1 = U.mix3(c1, [0.08, 0.07, 0.06], opts.dark);
    }
    // 黒い差し毛
    if (R() < 0.12) {
      band *= 0.3;
      c1 = [0.07, 0.06, 0.055];
    }
    return { c0, c1, band };
  }

  function tangentDir(n, f, lift) {
    const d = U.dot(f, n);
    let t = U.sub(f, U.mul(n, d));
    t = U.norm(t);
    return U.norm(U.add(t, U.mul(n, lift)));
  }

  M.build = function () {
    const R = U.mulberry(7031);
    const strands = []; // 一時的にオブジェクトで保持

    // 至近距離用：毛を細く、本数を多く
    const FINE = 1.35,
      THIN = 0.8;
    // ----- 頭 -----
    const noseIn = [0, 78, 140];
    const HEAD_GEN = HEAD_E.map((E, i) => ({ E, ei: i, pouch: 0 }));
    HEAD_GEN.push({ E: HEAD_E[1], ei: 1, pouch: 1 }, { E: HEAD_E[2], ei: 2, pouch: 1 });
    HEAD_GEN.forEach(({ E, ei, pouch }) => {
      const area = 4 * Math.PI * Math.pow((Math.pow(E.r[0] * E.r[1], 1.6) + Math.pow(E.r[0] * E.r[2], 1.6) + Math.pow(E.r[1] * E.r[2], 1.6)) / 3, 1 / 1.6);
      const N = Math.floor(area * 0.675 * E.dens * FINE * (pouch ? 0.7 : 1));
      for (let k = 0; k < N; k++) {
        const z = -0.35 + R() * 1.35;
        const ph = R() * Math.PI * 2;
        const rr = Math.sqrt(Math.max(0, 1 - z * z));
        const d = [rr * Math.cos(ph), rr * Math.sin(ph), z];
        const p = [E.c[0] + E.r[0] * d[0], E.c[1] + E.r[1] * d[1], E.c[2] + E.r[2] * d[2]];
        let bad = false;
        for (let j = 0; j < HEAD_E.length; j++) if (j !== ei && inside(p, HEAD_E[j], 0.985)) bad = true;
        if (bad) continue;
        if (pouch && p[1] < 20) continue;
        const n = U.norm([(p[0] - E.c[0]) / (E.r[0] * E.r[0]), (p[1] - E.c[1]) / (E.r[1] * E.r[1]), (p[2] - E.c[2]) / (E.r[2] * E.r[2])]);
        if (n[2] < -0.3) continue;
        const pat = headPattern(p);
        // 目の開口部の中には生やさない
        let inEye = false;
        for (const EY of M.EYE) {
          const dx = (p[0] - EY.c[0]) / (EY.open * 1.0),
            dy = (p[1] - EY.c[1]) / (EY.open * 1.0);
          if (dx * dx + dy * dy < 1.0 && p[2] > 40) inEye = true;
        }
        if (inEye) continue;
        // 毛の流れ
        let f = U.norm(U.sub(p, noseIn));
        if (ei === 1 || ei === 2) f = U.norm(U.add(f, [0, 0.45, -0.2]));
        if (ei === 0 && p[1] < -60) f = U.norm(U.add(f, [0, -0.3, -0.6]));
        // 目のまわりは渦を巻くように
        for (const EY of M.EYE) {
          const dx = p[0] - EY.c[0],
            dy = p[1] - EY.c[1];
          const dd = Math.hypot(dx, dy);
          if (dd < 70) {
            const wv = U.sstep(70, 30, dd);
            const out = [dx / dd, dy / dd, 0];
            const tan = [-dy / dd, dx / dd, 0];
            const s = EY.c[0] < 0 ? 1 : -1;
            f = U.norm(U.add(U.mul(f, 1 - wv), U.add(U.mul(out, wv * 0.8), U.mul(tan, wv * 0.5 * s))));
          }
        }
        let len = E.len * (0.8 + R() * 0.4);
        if (ei === 0) {
          len *= 1 - 0.45 * U.sstep(70, 36, pat.dEye);
          len *= 1 - 0.25 * U.sstep(-20, 60, p[1]) * U.sstep(90, 20, Math.abs(p[0]));
        }
        if (pat.dNose < 60) len *= 0.55 + 0.45 * (pat.dNose / 60);
        // 短い毛（鼻先・口元）は細く：至近距離で板のように見えないように
        let width = (2.2 + R() * 0.7) * THIN * (0.68 + 0.32 * U.sstep(9, 20, len));
        const guard = R() < 0.09;
        if (guard) {
          len *= 1.45;
          width *= 0.65;
        }
        const col = hairColors(R, pat.w, { light: pat.light, stripe: pat.stripe, dark: pat.eyeRing * 0.25, cream: 0.25 });
        f = U.norm(U.add(f, [(R() - 0.5) * 0.35, (R() - 0.5) * 0.35, (R() - 0.5) * 0.35]));
        let dir = tangentDir(n, f, E.lift * (0.7 + R() * 0.6));
        // 目に毛先がかからないよう短く
        for (const EY of M.EYE) {
          const tip = U.add(p, U.mul(dir, len));
          const dx = (tip[0] - EY.c[0]) / EY.open,
            dy = (tip[1] - EY.c[1]) / EY.open;
          if (dx * dx + dy * dy < 1.15 && p[2] > 40) len *= 0.45;
        }
        // 窪み（頬と頭の境目、あごの下）を暗く
        let ao = 1;
        for (let j = 0; j < HEAD_E.length; j++) {
          if (j === ei) continue;
          const Ej = HEAD_E[j];
          const x = (p[0] - Ej.c[0]) / Ej.r[0],
            y = (p[1] - Ej.c[1]) / Ej.r[1],
            zz = (p[2] - Ej.c[2]) / Ej.r[2];
          const q = Math.sqrt(x * x + y * y + zz * zz);
          ao -= 0.22 * U.sstep(1.25, 1.0, q);
        }
        ao -= 0.15 * pat.eyeRing * U.sstep(50, 36, pat.dEye);
        strands.push({
          batch: 'head',
          p,
          dir,
          n,
          len,
          width,
          group: 1,
          bend: 0.1 + R() * 0.12,
          c0: col.c0,
          c1: col.c1,
          band: col.band,
          ao: Math.max(0.45, ao),
          rnd: R(),
          fade: 1,
          pouch,
          key: p[2] - 0.06 * U.dot(p, dir) + R() * 2,
        });
      }
    });

    // ----- 体 -----
    BODY_E.forEach((E, ei) => {
      const area = 4 * Math.PI * Math.pow((Math.pow(E.r[0] * E.r[1], 1.6) + Math.pow(E.r[0] * E.r[2], 1.6) + Math.pow(E.r[1] * E.r[2], 1.6)) / 3, 1 / 1.6);
      const N = Math.floor(area * 0.675 * E.dens * FINE);
      for (let k = 0; k < N; k++) {
        const z = -0.35 + R() * 1.35;
        const ph = R() * Math.PI * 2;
        const rr = Math.sqrt(Math.max(0, 1 - z * z));
        const d = [rr * Math.cos(ph), rr * Math.sin(ph), z];
        const p = [E.c[0] + E.r[0] * d[0], E.c[1] + E.r[1] * d[1], E.c[2] + E.r[2] * d[2]];
        let bad = false;
        for (let j = 0; j < BODY_E.length; j++) if (j !== ei && inside(p, BODY_E[j], 0.985)) bad = true;
        if (bad) continue;
        if (p[1] > 900) continue;
        // 頭の陰に完全に隠れる所は省く
        const hx = p[0] / 200,
          hy = (p[1] - 10) / 150;
        if (hx * hx + hy * hy < 0.7) continue;
        const n = U.norm([(p[0] - E.c[0]) / (E.r[0] * E.r[0]), (p[1] - E.c[1]) / (E.r[1] * E.r[1]), (p[2] - E.c[2]) / (E.r[2] * E.r[2])]);
        if (n[2] < -0.3) continue;
        const pat = bodyPattern(p, n);
        const jit = (R() - 0.5) * 0.7;
        const f = U.norm([0.3 * Math.sign(p[0]) + jit, 1, -0.1]);
        let len = E.len * (0.8 + R() * 0.4) * (1 - 0.25 * U.sstep(330, 170, p[1]));
        let width = (2.4 + R() * 0.8) * THIN;
        if (R() < 0.08) {
          len *= 1.4;
          width *= 0.65;
        }
        const col = hairColors(R, pat.w, { cream: 0.45 });
        const dir = tangentDir(n, f, E.lift * (0.7 + R() * 0.6));
        let ao = 1 - 0.3 * U.sstep(250, 140, p[1]);
        strands.push({
          batch: 'body',
          p,
          dir,
          n,
          len,
          width,
          group: 0,
          bend: 0.1 + R() * 0.25,
          c0: col.c0,
          c1: col.c1,
          band: col.band,
          ao,
          rnd: R(),
          fade: 1,
          key: p[2] - 0.06 * U.dot(p, dir) + R() * 2,
        });
      }
    });

    // ----- 肩口（腕の付け根を隠す毛。腕のあとに描く） -----
    {
      const E = BODY_E[0];
      for (let side = -1; side <= 1; side += 2) {
        const cx = side * 94,
          cy = 318;
        for (let k = 0; k < 900; k++) {
          const ang = R() * Math.PI * 2;
          const rr = Math.sqrt(R()) * 62;
          const x = cx + Math.cos(ang) * rr * 1.15,
            y = cy + Math.sin(ang) * rr * 0.75 - 6;
          const qx = (x - E.c[0]) / E.r[0],
            qy = (y - E.c[1]) / E.r[1];
          const q = 1 - qx * qx - qy * qy;
          if (q <= 0) continue;
          const z = E.c[2] + E.r[2] * Math.sqrt(q) + 4;
          const p = [x, y, z];
          const n = U.norm([(p[0] - E.c[0]) / (E.r[0] * E.r[0]), (p[1] - E.c[1]) / (E.r[1] * E.r[1]), (p[2] - E.c[2]) / (E.r[2] * E.r[2])]);
          const pat = bodyPattern(p, n);
          const f = U.norm([side * 0.35 + (R() - 0.5) * 0.6, 1, 0.15]);
          const col = hairColors(R, Math.max(pat.w, 0.6), { cream: 0.45 });
          strands.push({
            batch: 'shoulder',
            p,
            dir: tangentDir(n, f, 0.45),
            n,
            len: 22 + R() * 10,
            width: 2.4 + R() * 0.7,
            group: 0,
            bend: 0.15 + R() * 0.2,
            c0: col.c0,
            c1: col.c1,
            band: col.band,
            ao: 1,
            rnd: R(),
            fade: U.sstep(62, 30, rr) * U.sstep(352, 330, y),
            key: R(),
          });
        }
      }
    }

    // ----- 目のふち（目の上に重ねる短い毛） -----
    M.EYE.forEach((EY) => {
      const n = EY.n;
      let ua = U.norm(U.cross([0, 1, 0], n));
      if (ua[0] * (EY.c[0] < 0 ? -1 : 1) < 0) ua = U.mul(ua, -1);
      const va = U.norm(U.cross(n, ua));
      for (let k = 0; k < 340; k++) {
        const a = R() * Math.PI * 2;
        const rr = EY.open * (1.0 + Math.pow(R(), 1.6) * 0.32);
        const off = U.add(U.mul(ua, Math.cos(a) * rr), U.mul(va, Math.sin(a) * rr));
        // 開口部の楕円は n で潰れて見えるので x 方向だけ実際の位置に合わせる
        const p = U.add(EY.c, U.add(off, U.mul(n, 6)));
        const outward = U.norm(off);
        const tang = U.cross(n, outward);
        let dir = U.norm(U.add(U.mul(outward, 0.75), U.add(U.mul(tang, 0.35 * (R() - 0.5)), U.mul(n, 0.35))));
        const len = 6 + R() * 7;
        const pat = headPattern(p);
        const dark = 0.65 + R() * 0.3;
        const c0 = [0.2, 0.18, 0.17];
        const c1 = U.mix3([0.3, 0.25, 0.21], [0.08, 0.07, 0.06], dark);
        strands.push({
          batch: 'eyeRim',
          p,
          dir,
          n,
          len,
          width: 2.0 + R() * 0.6,
          group: 1,
          bend: 0.05,
          c0,
          c1,
          band: pat.w > 0.5 ? 0.2 : 0.5,
          ao: 0.85,
          rnd: R(),
          fade: 0.9,
          key: R(),
        });
      }
    });

    // ----- 前足（腕） -----
    for (let side = 0; side < 2; side++) {
      for (let k = 0; k < 3200; k++) {
        const a = Math.pow(R(), 0.8);
        const th = (R() * 2 - 1) * 1.45;
        const rs = 0.95 + R() * 0.12;
        const len = (10 + 8 * (1 - a)) * (0.8 + R() * 0.4);
        const shade = 1.0 + 0.08 * a;
        const c0 = [0.93, 0.91, 0.88].map((c) => c * (0.94 + R() * 0.06));
        const c1 = [0.99, 0.97, 0.94].map((c) => c * (0.95 + R() * 0.05));
        strands.push({
          batch: 'arms',
          p: [a, th, rs],
          dir: [0, 0, 0],
          n: [0, 0, 1],
          len,
          width: 2.8 + R() * 0.7,
          group: 2 + side,
          bend: 0.08,
          c0,
          c1,
          band: 0,
          ao: shade,
          rnd: R(),
          fade: U.sstep(0.0, 0.12, a),
          key: side * 10 + Math.cos(th) + R() * 0.2,
        });
      }
    }

    // ----- ひげ -----
    M.PAD.forEach((pad, si) => {
      const side = si === 0 ? -1 : 1;
      for (let k = 0; k < 13; k++) {
        const row = k % 4;
        const ang = (-28 + k * 4.6 + (R() - 0.5) * 6) * (Math.PI / 180);
        const p = [pad[0] + side * (row * 6 + R() * 6), pad[1] - 14 + row * 9 + R() * 4, pad[2] - row * 3];
        const dir = U.norm([side * Math.cos(ang), Math.sin(ang), 0.28 + R() * 0.15]);
        const white = R() < 0.45;
        const c = white ? [0.95, 0.94, 0.9] : [0.2, 0.18, 0.17];
        strands.push({
          batch: 'whiskers',
          p,
          dir,
          n: [0, 0, 1],
          len: 170 + R() * 150,
          width: 1.7 + R() * 0.6,
          group: 4 + si,
          bend: 0.1 + R() * 0.1,
          c0: c.map((v) => v * 0.8),
          c1: c,
          band: 0,
          ao: 1,
          rnd: R(),
          fade: 0.75,
          key: R(),
        });
      }
    });

    // ----- 前足の毛（手首のまわりと手のふち）：手首の座標系 (u:内側, v:指先方向) で持つ -----
    for (let side = 0; side < 2; side++) {
      const white = () => [1.06, 1.04, 1.0].map((c) => c * (0.93 + R() * 0.07));
      const tip = () => [1.08, 1.07, 1.04].map((c) => c * (0.96 + R() * 0.04));
      // 手首のまわり
      for (let k = 0; k < 1300; k++) {
        const uu0 = R() * 2 - 1;
        // 手首のふち：まん中ほど腕に近く、横ほど手のひら側から生える（丸いふち）
        const v = -16 + 9 * uu0 * uu0 + R() * 22;
        const cw = 17 + 6 * U.sstep(-10, 12, v);
        const uu = uu0 * cw;
        const z = 7 * Math.sqrt(Math.max(0, 1 - uu0 * uu0));
        // 腕側の毛は下（ひじ）へ流れて胸の毛にまぎれ、手のひら側の毛は指先へ
        const down = U.sstep(-4, -14, v) * (0.6 + R() * 0.4);
        strands.push({
          batch: 'pawfur',
          p: [uu, v, z],
          dir: U.norm([uu0 * 0.7 + (R() - 0.5) * 0.5, 1 - 2.2 * down, 0.3]),
          n: U.norm([uu0 * 0.7, -0.25, 0.7]),
          len: (9 + 7 * U.sstep(14, -10, v)) * (0.7 + R() * 0.5),
          width: 1.2 + R() * 0.5,
          group: 6 + side,
          bend: 0.05,
          c0: white(),
          c1: tip(),
          band: 0,
          ao: 1,
          rnd: R(),
          fade: U.sstep(-17, -6, v) * 0.8 + 0.2,
          key: v + R(),
        });
      }
      // 手のふちからはみ出す手の甲の毛
      for (let k = 0; k < 600; k++) {
        const v = 6 + R() * 52;
        const sd = R() < 0.5 ? -1 : 1;
        const rx = 16 + 9.5 * U.sstep(2, 50, v) - 2 * U.sstep(56, 68, v);
        strands.push({
          batch: 'pawfur',
          p: [sd * rx * (0.9 + R() * 0.09), v, 2],
          dir: U.norm([sd, 0.5 + R() * 0.3, 0.15]),
          n: U.norm([sd * 0.8, 0, 0.6]),
          len: 4 + R() * 5,
          width: 1.1 + R() * 0.5,
          group: 6 + side,
          bend: 0.04,
          c0: white(),
          c1: tip(),
          band: 0,
          ao: 1,
          rnd: R(),
          fade: 1,
          key: 100 + R(),
        });
      }
      // 指の付け根のすきまから見える短い毛
      for (let k = 0; k < 54; k++) {
        const gap = [-10, 0, 10][k % 3];
        strands.push({
          batch: 'pawfur',
          p: [gap + (R() * 2 - 1) * 1.8, 56 + R() * 3, 3],
          dir: U.norm([(R() - 0.5) * 0.4, 1, 0.3]),
          n: [0, 0, 1],
          len: 2 + R() * 2.5,
          width: 0.8 + R() * 0.3,
          group: 6 + side,
          bend: 0.02,
          c0: white(),
          c1: tip(),
          band: 0,
          ao: 1,
          rnd: R(),
          fade: 1,
          key: 200 + R(),
        });
      }
    }

    // ----- 並べ替えと詰め込み -----
    const order = ['body', 'head', 'eyeRim', 'whiskers', 'arms', 'shoulder', 'pawfur'];
    const batches = {};
    const out = new Float32Array(strands.length * M.STRIDE);
    let off = 0;
    for (const b of order) {
      const list = strands.filter((s) => s.batch === b).sort((a, c) => a.key - c.key);
      batches[b] = { start: off / M.STRIDE, count: list.length };
      for (const s of list) {
        out.set(s.p, off);
        out.set(s.dir, off + 3);
        out.set(s.n, off + 6);
        out[off + 9] = s.len;
        out[off + 10] = s.width;
        out[off + 11] = s.group;
        out[off + 12] = s.bend;
        out.set(s.c0, off + 13);
        out[off + 16] = s.ao;
        out.set(s.c1, off + 17);
        out[off + 20] = s.band;
        out[off + 21] = s.rnd;
        out[off + 22] = s.fade;
        out[off + 23] = s.pouch || 0;
        out[off + 24] = 0;
        off += M.STRIDE;
      }
    }

    // ----- 下地（毛の下の肌色の面） -----
    const meshVerts = [];
    const meshBatches = {};
    const pushEllipsoid = (E, group, colorFn) => {
      const RINGS = 12,
        SEG = 56,
        maxA = (105 * Math.PI) / 180;
      const pts = [];
      for (let i = 0; i <= RINGS; i++) {
        const al = (i / RINGS) * maxA;
        const row = [];
        for (let j = 0; j < SEG; j++) {
          const be = (j / SEG) * Math.PI * 2;
          const d = [Math.sin(al) * Math.cos(be), Math.sin(al) * Math.sin(be), Math.cos(al)];
          const s = 0.95;
          const p = [E.c[0] + E.r[0] * d[0] * s, E.c[1] + E.r[1] * d[1] * s, E.c[2] + E.r[2] * d[2] * s];
          const n = U.norm([(p[0] - E.c[0]) / (E.r[0] * E.r[0]), (p[1] - E.c[1]) / (E.r[1] * E.r[1]), (p[2] - E.c[2]) / (E.r[2] * E.r[2])]);
          row.push({ p, n, c: colorFn(p, n) });
          if (i === 0) break;
        }
        pts.push(row);
      }
      const V = (v) => meshVerts.push(v.p[0], v.p[1], v.p[2], v.n[0], v.n[1], v.n[2], v.c[0], v.c[1], v.c[2], group);
      for (let i = 0; i < RINGS; i++) {
        for (let j = 0; j < SEG; j++) {
          const j1 = (j + 1) % SEG;
          if (i === 0) {
            V(pts[0][0]);
            V(pts[1][j]);
            V(pts[1][j1]);
          } else {
            const a = pts[i][j],
              b = pts[i][j1],
              c = pts[i + 1][j],
              d = pts[i + 1][j1];
            V(a);
            V(c);
            V(b);
            V(b);
            V(c);
            V(d);
          }
        }
      }
    };
    const agAvg = [0.36, 0.3, 0.24];
    const whAvg = [0.78, 0.75, 0.7];
    let start = 0;
    BODY_E.forEach((E) =>
      pushEllipsoid(E, 0, (p, n) => {
        const w = bodyPattern(p, n).w;
        return U.mix3(agAvg, whAvg, w).map((c) => c * 0.8);
      })
    );
    meshBatches.body = { start: 0, count: meshVerts.length / 10 };
    start = meshVerts.length / 10;
    [0, 1, 2, 3, 4].forEach((i) =>
      pushEllipsoid(HEAD_E[i], 1, (p) => {
        const pt = headPattern(p);
        let c = U.mix3(agAvg, whAvg, pt.w);
        c = U.mix3(c, [0.12, 0.1, 0.09], pt.stripe * 0.6);
        return c.map((v) => v * 0.8);
      })
    );
    meshBatches.head = { start, count: meshVerts.length / 10 - start };

    return { data: out, batches, count: strands.length, mesh: new Float32Array(meshVerts), meshBatches };
  };
})();
