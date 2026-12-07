'use strict';
// 画像素材をその場で生成する（ヒマワリの種・殻・実・前足・耳・鼻・器・床材・背景）
(function () {
  const U = H7.U;
  const A = (H7.ASSETS = {});

  const mk = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  };
  A.mk = mk;
  const L3 = U.norm([-0.38, -0.55, 0.74]);
  const H3 = U.norm([L3[0], L3[1], L3[2] + 1]);

  // ---------- 1ピクセルずつ描く汎用レンダラ（2x2 スーパーサンプリング） ----------
  function pixelRender(w, h, fn) {
    const c = mk(w, h);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const D = img.data;
    const off = [
      [0.25, 0.25],
      [0.75, 0.25],
      [0.25, 0.75],
      [0.75, 0.75],
    ];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r = 0,
          g = 0,
          b = 0,
          a = 0;
        for (let k = 0; k < 4; k++) {
          const res = fn(x + off[k][0], y + off[k][1]);
          if (res) {
            const al = res[3] == null ? 1 : res[3];
            r += res[0] * al;
            g += res[1] * al;
            b += res[2] * al;
            a += al;
          }
        }
        const i = (y * w + x) * 4;
        if (a > 0) {
          D[i] = U.clamp((r / a) * 255, 0, 255);
          D[i + 1] = U.clamp((g / a) * 255, 0, 255);
          D[i + 2] = U.clamp((b / a) * 255, 0, 255);
          D[i + 3] = (a / 4) * 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  // ---------- ヒマワリの種 ----------
  const seedW = (u) => (u <= -1 || u >= 1 ? 0 : (0.447 * Math.pow(1 + u, 0.8) * Math.pow(1 - u, 0.5)) / 1.035);
  const seedWd = (u) => {
    const e = 0.002;
    return (seedW(u + e) - seedW(u - e)) / (2 * e);
  };

  function seedSurface(u, v, spin, thick, Wf, Wd) {
    const a = Wf(u);
    if (a < 0.002) return null;
    const b = a * thick;
    const cs = Math.cos(spin),
      sn = Math.sin(spin);
    const A2 = (sn * sn) / (a * a) + (cs * cs) / (b * b);
    const B2 = 2 * v * cs * sn * (1 / (a * a) - 1 / (b * b));
    const C2 = v * v * ((cs * cs) / (a * a) + (sn * sn) / (b * b)) - 1;
    const disc = B2 * B2 - 4 * A2 * C2;
    if (disc < 0) return null;
    const z = (-B2 + Math.sqrt(disc)) / (2 * A2);
    const X = v * cs + z * sn,
      Y = -v * sn + z * cs;
    const Fv = (2 * X * cs) / (a * a) - (2 * Y * sn) / (b * b);
    const Fz = (2 * X * sn) / (a * a) + (2 * Y * cs) / (b * b);
    const da = Wd(u);
    const Fu = ((-2 * X * X) / (a * a * a)) * da - ((2 * Y * Y) / (b * b * b)) * da * thick;
    const n = U.norm([Fu, Fv, Fz]);
    return { n, Xn: X / a, Yn: Y / b, z };
  }

  function shadeGloss(col, n, amb, kd, spec, sp) {
    const diff = Math.max(0, U.dot(n, L3));
    const hs = Math.max(0, U.dot(n, H3));
    const s = Math.pow(hs, sp) * spec + Math.pow(hs, 8) * spec * 0.15;
    const k = amb + kd * diff;
    return [col[0] * k + s, col[1] * k + s, col[2] * k + s];
  }

  function seedPattern(u, phi, seedPh) {
    const ph2 = phi + 0.22 * Math.sin(u * 3.1 + seedPh) + 0.35 * (U.noise2(u * 3 + seedPh, phi * 1.7) - 0.5);
    const cyc = Math.cos(ph2 * 6);
    const thr = 0.22 + 0.55 * U.sstep(0.45, 1.0, Math.abs(u)) + 0.18 * (U.noise2(u * 5, phi * 3 + seedPh) - 0.5);
    const light = U.sstep(thr - 0.1, thr + 0.1, cyc);
    const grey = U.sstep(0.2, 0.45, cyc) * 0.25;
    const fib = 0.86 + 0.14 * U.noise2(u * 2.5, phi * 26 + seedPh);
    const dark = [0.12, 0.115, 0.118];
    const lc = 0.68 + 0.12 * U.noise2(u * 4 + 9, phi * 4);
    const lightC = [lc, lc * 0.98, lc * 0.94];
    let c = U.mix3(dark, lightC, Math.max(light, grey));
    return [c[0] * fib, c[1] * fib, c[2] * fib];
  }

  A.renderSeed = function (w, h, spin, seedPh) {
    const S = w * 0.46;
    return pixelRender(w, h, (x, y) => {
      const u = (x - w / 2) / S,
        v = (y - h / 2) / S;
      const sf = seedSurface(u, v, spin, 0.56, seedW, seedWd);
      if (!sf) return null;
      const phi = Math.atan2(sf.Yn, sf.Xn);
      const base = seedPattern(u, phi, seedPh);
      const c = shadeGloss(base, sf.n, 0.32, 0.8, 0.32, 40);
      // 縁の暗さ
      const k = 0.7 + 0.3 * Math.max(0, sf.n[2]);
      return [c[0] * k, c[1] * k, c[2] * k, 1];
    });
  };

  // 殻（半分）外側
  A.renderShellOut = function (w, h, seedPh, jag) {
    const S = w * 0.46;
    const Wj = (u) => seedW(u) * (1 - 0.06 * U.noise2(u * 9 + seedPh, 3.3) * jag);
    const Wjd = (u) => (Wj(u + 0.002) - Wj(u - 0.002)) / 0.004;
    return pixelRender(w, h, (x, y) => {
      const u = (x - w / 2) / S,
        v = (y - h / 2) / S;
      const sf = seedSurface(u, v, 0.0, 0.34, Wj, Wjd);
      if (!sf) return null;
      const phi = Math.atan2(Math.abs(sf.Yn), sf.Xn);
      const base = seedPattern(u, phi, seedPh);
      const c = shadeGloss(base, sf.n, 0.3, 0.8, 0.45, 40);
      const k = 0.72 + 0.28 * Math.max(0, sf.n[2]);
      return [c[0] * k, c[1] * k, c[2] * k, 1];
    });
  };
  // 殻（半分）内側（くぼんだ白っぽい面）
  A.renderShellIn = function (w, h, seedPh) {
    const S = w * 0.46;
    return pixelRender(w, h, (x, y) => {
      const u = (x - w / 2) / S,
        v = (y - h / 2) / S;
      const a = seedW(u) * (1 - 0.07 * U.noise2(u * 9 + seedPh, 1.7));
      if (a < 0.003 || Math.abs(v) > a) return null;
      const q = v / a;
      const b = a * 0.34;
      const root = Math.sqrt(Math.max(0, 1 - q * q));
      const dzdv = (b * q) / (a * Math.max(root, 0.05));
      const n = U.norm([0.25 * (U.noise2(u * 3, 0) - 0.5), dzdv * 0.9, 1]);
      const rim = U.sstep(0.82, 0.95, Math.abs(q));
      const fib = 0.88 + 0.12 * U.noise2(u * 3 + seedPh, v * 60);
      let col = [0.8 * fib, 0.79 * fib, 0.76 * fib];
      const outer = seedPattern(u, q > 0 ? 0.3 : -0.3, seedPh);
      col = U.mix3(col, outer, rim);
      const c = shadeGloss(col, n, 0.42, 0.62, 0.08, 20);
      return [c[0], c[1], c[2], 1];
    });
  };

  // 実（白っぽい中身）
  const kerW = (u) => (u <= -1 || u >= 1 ? 0 : (0.43 * Math.pow(1 + u, 0.85) * Math.pow(1 - u, 0.45)) / 1.06);
  const kerWd = (u) => (kerW(u + 0.002) - kerW(u - 0.002)) / 0.004;
  A.renderKernel = function (w, h, spin, ph) {
    const S = w * 0.44;
    return pixelRender(w, h, (x, y) => {
      const u = (x - w / 2) / S,
        v = (y - h / 2) / S;
      const sf = seedSurface(u, v, spin, 0.62, kerW, kerWd);
      if (!sf) return null;
      const phi = Math.atan2(sf.Yn, sf.Xn);
      const streak = U.sstep(0.55, 0.8, U.noise2(u * 2.2 + ph, phi * 4.5)) * 0.55 + U.sstep(0.6, 0.9, U.noise2(u * 6 + ph, phi * 12)) * 0.3;
      let col = [0.9, 0.885, 0.82];
      col = U.mix3(col, [0.64, 0.6, 0.52], Math.min(0.8, streak));
      col = U.mix3(col, [0.5, 0.44, 0.36], U.sstep(-0.72, -0.95, u));
      const diff = Math.max(0, U.dot(sf.n, L3));
      const k = 0.5 + 0.55 * diff;
      const hs = Math.max(0, U.dot(sf.n, H3));
      const s = Math.pow(hs, 18) * 0.12;
      return [col[0] * k + s, col[1] * k + s, col[2] * k + s, 1];
    });
  };

  // ---------- 2D描画の素材 ----------
  function ellipsePath(ctx, x, y, rx, ry, rot = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2);
  }

  A.drawHand = function (pose) {
    // 手首が (128,40)、指先が下(+y)。grip は指を +x 側へ曲げて物をつかむ。
    const c = mk(256, 256);
    const ctx = c.getContext('2d');
    const R = U.mulberry(pose === 'grip' ? 11 : 23);
    const skin = [233, 184, 178];
    const rgb = (a, k = 1, al = 1) => `rgba(${Math.round(a[0] * k)},${Math.round(a[1] * k)},${Math.round(a[2] * k)},${al})`;
    // 手の甲
    const palmX = pose === 'grip' ? 122 : 128,
      palmY = 112;
    let g = ctx.createRadialGradient(palmX - 12, palmY - 14, 4, palmX, palmY, 52);
    g.addColorStop(0, rgb(skin, 1.06));
    g.addColorStop(0.55, rgb(skin, 0.96));
    g.addColorStop(1, rgb(skin, 0.78));
    ctx.fillStyle = g;
    ellipsePath(ctx, palmX, palmY, 38, 44, pose === 'grip' ? -0.15 : 0);
    ctx.fill();
    // 指
    const fingers = [];
    for (let i = 0; i < 4; i++) {
      if (pose === 'grip') {
        const bx = palmX - 24 + i * 15,
          by = palmY + 30 + Math.abs(i - 1.5) * -2.5;
        fingers.push([
          [bx, by],
          [bx - 8 + i * 1.5, by + 34],
          [bx + 22 + i * 2, by + 40 - i * 3],
        ]);
      } else {
        const bx = palmX - 25 + i * 16.5,
          by = palmY + 32;
        const spread = (i - 1.5) * 9;
        fingers.push([
          [bx, by],
          [bx + spread * 0.5, by + 34],
          [bx + spread, by + 66 - Math.abs(i - 1.5) * 6],
        ]);
      }
    }
    // 親指の付け根（小さなふくらみ）
    ctx.fillStyle = rgb(skin, 0.92);
    ellipsePath(ctx, palmX - 34, palmY + 14, 9, 12, 0.4);
    ctx.fill();
    for (const f of fingers) {
      const [p0, p1, p2] = f;
      const path = () => {
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.quadraticCurveTo(p1[0], p1[1], p2[0], p2[1]);
      };
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // 影
      ctx.save();
      ctx.translate(2.5, 3);
      path();
      ctx.strokeStyle = 'rgba(90,40,40,0.35)';
      ctx.lineWidth = 17;
      ctx.stroke();
      ctx.restore();
      path();
      ctx.strokeStyle = rgb(skin, 0.9);
      ctx.lineWidth = 15;
      ctx.stroke();
      ctx.save();
      ctx.translate(-2.2, -2);
      path();
      ctx.strokeStyle = rgb(skin, 1.08, 0.75);
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.restore();
      // 関節のしわ
      for (const tt of [0.35, 0.68]) {
        const x = (1 - tt) * (1 - tt) * p0[0] + 2 * (1 - tt) * tt * p1[0] + tt * tt * p2[0];
        const y = (1 - tt) * (1 - tt) * p0[1] + 2 * (1 - tt) * tt * p1[1] + tt * tt * p2[1];
        const dx = 2 * (1 - tt) * (p1[0] - p0[0]) + 2 * tt * (p2[0] - p1[0]);
        const dy = 2 * (1 - tt) * (p1[1] - p0[1]) + 2 * tt * (p2[1] - p1[1]);
        const l = Math.hypot(dx, dy);
        const nx = -dy / l,
          ny = dx / l;
        ctx.beginPath();
        ctx.moveTo(x - nx * 5, y - ny * 5);
        ctx.quadraticCurveTo(x + (dx / l) * 2, y + (dy / l) * 2, x + nx * 5, y + ny * 5);
        ctx.strokeStyle = 'rgba(150,80,80,0.45)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      // 爪
      const dx = p2[0] - p1[0],
        dy = p2[1] - p1[1];
      const l = Math.hypot(dx, dy);
      const ux = dx / l,
        uy = dy / l;
      ctx.beginPath();
      ctx.moveTo(p2[0] + ux * 4 - uy * 3, p2[1] + uy * 4 + ux * 3);
      ctx.quadraticCurveTo(p2[0] + ux * 13, p2[1] + uy * 13, p2[0] + ux * 12 + uy * 4, p2[1] + uy * 12 - ux * 4);
      ctx.lineTo(p2[0] + ux * 4 + uy * 3, p2[1] + uy * 4 - ux * 3);
      ctx.closePath();
      ctx.fillStyle = 'rgba(245,238,230,0.85)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(160,140,130,0.5)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    // 肌のきめ
    for (let i = 0; i < 260; i++) {
      const x = palmX + (R() - 0.5) * 70,
        y = palmY + (R() - 0.5) * 80;
      const dx = (x - palmX) / 38,
        dy = (y - palmY) / 44;
      if (dx * dx + dy * dy > 1) continue;
      ctx.fillStyle = R() < 0.5 ? 'rgba(255,240,235,0.18)' : 'rgba(150,90,90,0.12)';
      ctx.fillRect(x, y, 1.5, 1.5);
    }
    // 手首の白い毛（手の甲の上半分まで）
    for (let i = 0; i < 520; i++) {
      const ang = Math.PI / 2 + (R() - 0.5) * 1.6;
      const r0 = R();
      const x = 128 + (R() - 0.5) * 84 * (1 - r0 * 0.3);
      const y = 18 + r0 * 70;
      const len = 10 + R() * 16;
      const ex = x + Math.cos(ang) * len,
        ey = y + Math.sin(ang) * len;
      const shade = 0.82 + R() * 0.18;
      ctx.strokeStyle = `rgba(${Math.round(250 * shade)},${Math.round(246 * shade)},${Math.round(238 * shade)},${0.5 + R() * 0.4})`;
      ctx.lineWidth = 1.1 + R() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo((x + ex) / 2 + (R() - 0.5) * 4, (y + ey) / 2, ex, ey);
      ctx.stroke();
    }
    // 手の甲のうぶ毛
    for (let i = 0; i < 90; i++) {
      const x = palmX + (R() - 0.5) * 56,
        y = palmY - 20 + R() * 46;
      ctx.strokeStyle = `rgba(255,250,245,${0.25 + R() * 0.3})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (R() - 0.5) * 5, y + 6 + R() * 6);
      ctx.stroke();
    }
    return c;
  };

  A.drawEar = function () {
    const c = mk(256, 256);
    const ctx = c.getContext('2d');
    const R = U.mulberry(5);
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(84, 250);
      ctx.bezierCurveTo(8, 196, 14, 28, 128, 20);
      ctx.bezierCurveTo(242, 28, 248, 196, 172, 250);
      ctx.closePath();
    };
    shape();
    let g = ctx.createRadialGradient(132, 150, 10, 128, 140, 132);
    g.addColorStop(0, '#d4a7a2');
    g.addColorStop(0.45, '#b18a84');
    g.addColorStop(0.78, '#7b6660');
    g.addColorStop(1, '#4e423e');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    shape();
    ctx.clip();
    // 血管
    for (let k = 0; k < 5; k++) {
      let x = 128 + (R() - 0.5) * 30,
        y = 240;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 8; s++) {
        x += (R() - 0.5) * 22 + (k - 2) * 4;
        y -= 18 + R() * 8;
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(150,60,70,0.16)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // 内側のうぶ毛
    for (let i = 0; i < 160; i++) {
      const x = 40 + R() * 176,
        y = 40 + R() * 180;
      ctx.strokeStyle = `rgba(235,225,215,${0.08 + R() * 0.15})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (R() - 0.5) * 6, y - 5 - R() * 7);
      ctx.stroke();
    }
    ctx.restore();
    // ふちの淡い色
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(30, 170);
    ctx.bezierCurveTo(10, 90, 50, 24, 128, 22);
    ctx.bezierCurveTo(206, 24, 246, 90, 226, 170);
    ctx.strokeStyle = 'rgba(225,215,205,0.55)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245,240,232,0.6)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
    // ふちの細い毛
    for (let i = 0; i < 140; i++) {
      const t = R();
      const ang = Math.PI * (1.05 + t * 0.9);
      const cx = 128 + Math.cos(ang) * 104,
        cy = 132 + Math.sin(ang) * 112;
      ctx.strokeStyle = `rgba(230,220,210,${0.3 + R() * 0.4})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * (4 + R() * 6), cy + Math.sin(ang) * (4 + R() * 6));
      ctx.stroke();
    }
    // 根元は頭の毛に隠れるので薄く
    ctx.globalCompositeOperation = 'destination-out';
    g = ctx.createLinearGradient(0, 170, 0, 256);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 160, 256, 96);
    return c;
  };

  A.drawNose = function () {
    const c = mk(128, 160);
    const ctx = c.getContext('2d');
    const R = U.mulberry(9);
    // 鼻の下の筋と割れた上唇
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(95,60,58,0.75)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(64, 58);
    ctx.lineTo(64, 96);
    ctx.stroke();
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(64, 95);
    ctx.quadraticCurveTo(58, 104, 46, 106);
    ctx.moveTo(64, 95);
    ctx.quadraticCurveTo(70, 104, 82, 106);
    ctx.stroke();
    // 鼻
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(64, 60);
      ctx.bezierCurveTo(50, 62, 28, 52, 28, 37);
      ctx.bezierCurveTo(28, 21, 47, 14, 64, 21);
      ctx.bezierCurveTo(81, 14, 100, 21, 100, 37);
      ctx.bezierCurveTo(100, 52, 78, 62, 64, 60);
      ctx.closePath();
    };
    shape();
    let g = ctx.createRadialGradient(54, 28, 2, 64, 38, 40);
    g.addColorStop(0, '#f0bdb7');
    g.addColorStop(0.5, '#d49590');
    g.addColorStop(1, '#a06a6a');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    shape();
    ctx.clip();
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = R() < 0.5 ? 'rgba(255,230,225,0.25)' : 'rgba(120,60,65,0.18)';
      ctx.beginPath();
      ctx.arc(28 + R() * 72, 14 + R() * 48, 0.9 + R() * 0.8, 0, 7);
      ctx.fill();
    }
    ctx.restore();
    // 鼻の穴
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(64 + s * 12, 44);
      ctx.quadraticCurveTo(64 + s * 30, 46, 64 + s * 31, 32);
      ctx.quadraticCurveTo(64 + s * 25, 41, 64 + s * 13, 41);
      ctx.closePath();
      ctx.fillStyle = 'rgba(70,30,35,0.85)';
      ctx.fill();
    }
    // 中央の溝
    ctx.strokeStyle = 'rgba(120,70,70,0.55)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(64, 24);
    ctx.lineTo(64, 59);
    ctx.stroke();
    // 濡れたつや
    for (const s of [-1, 1]) {
      g = ctx.createRadialGradient(64 + s * 16, 27, 0, 64 + s * 16, 27, 9);
      g.addColorStop(0, 'rgba(255,255,255,0.75)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ellipsePath(ctx, 64 + s * 16, 27, 10, 6, s * 0.3);
      ctx.fill();
    }
    return c;
  };

  A.drawMouth = function () {
    const c = mk(128, 128);
    const ctx = c.getContext('2d');
    // 口の中
    let g = ctx.createRadialGradient(64, 58, 4, 64, 58, 34);
    g.addColorStop(0, '#3a1418');
    g.addColorStop(0.7, '#5a2228');
    g.addColorStop(1, 'rgba(120,70,72,0)');
    ctx.fillStyle = g;
    ellipsePath(ctx, 64, 58, 30, 26);
    ctx.fill();
    // 舌
    ctx.fillStyle = 'rgba(205,110,120,0.8)';
    ellipsePath(ctx, 64, 74, 16, 8);
    ctx.fill();
    // 上の前歯
    const tooth = (x, y, w, h, up) => {
      g = ctx.createLinearGradient(x, y, x + w, y);
      g.addColorStop(0, '#d9c49a');
      g.addColorStop(0.5, '#fbf1d8');
      g.addColorStop(1, '#cfb68a');
      ctx.fillStyle = g;
      ctx.beginPath();
      if (up) {
        ctx.moveTo(x, y);
        ctx.lineTo(x + w, y);
        ctx.lineTo(x + w, y + h - 3);
        ctx.quadraticCurveTo(x + w / 2, y + h + 1, x, y + h - 3);
      } else {
        ctx.moveTo(x, y + h);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x + w, y + 3);
        ctx.quadraticCurveTo(x + w / 2, y - 1, x, y + 3);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,90,60,0.5)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    };
    tooth(53.5, 36, 10, 16, true);
    tooth(64.5, 36, 10, 16, true);
    tooth(53, 60, 10.5, 26, false);
    tooth(64.5, 60, 10.5, 26, false);
    // 唇
    ctx.strokeStyle = 'rgba(150,100,100,0.5)';
    ctx.lineWidth = 3;
    ellipsePath(ctx, 64, 58, 28, 25);
    ctx.stroke();
    return c;
  };

  A.drawDish = function (part) {
    // 小さな陶器の皿。part: 'back'（内側と縁全体）| 'front'（手前の縁と外側の壁）
    const W = 1024,
      Hh = 400;
    const c = mk(W, Hh);
    const ctx = c.getContext('2d');
    const cx = 512,
      rimY = 120,
      rx = 500,
      ry = 104;
    const irx = 462,
      iry = 88;
    const baseY = 300,
      brx = 410,
      bry = 74;
    if (part === 'back') {
      // 縁の上面（全周）
      ellipsePath(ctx, cx, rimY, rx, ry);
      let g = ctx.createLinearGradient(0, rimY - ry, 0, rimY + ry);
      g.addColorStop(0, '#f4efe6');
      g.addColorStop(1, '#fffdf8');
      ctx.fillStyle = g;
      ctx.fill();
      // 内側の面（くぼみ）
      ellipsePath(ctx, cx, rimY + 6, irx, iry);
      g = ctx.createRadialGradient(cx + 60, rimY + 40, 20, cx, rimY + 10, irx);
      g.addColorStop(0, '#fbf6ee');
      g.addColorStop(0.55, '#ebe3d6');
      g.addColorStop(0.85, '#d6cbbb');
      g.addColorStop(1, '#c4b8a6');
      ctx.fillStyle = g;
      ctx.fill();
      // 奥の内壁の影
      ctx.save();
      ellipsePath(ctx, cx, rimY + 6, irx, iry);
      ctx.clip();
      g = ctx.createLinearGradient(0, rimY - iry, 0, rimY + 20);
      g.addColorStop(0, 'rgba(120,100,80,0.35)');
      g.addColorStop(1, 'rgba(120,100,80,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, rimY + 30);
      // 釉薬の映り込み
      g = ctx.createRadialGradient(cx - 200, rimY - 30, 5, cx - 200, rimY - 30, 120);
      g.addColorStop(0, 'rgba(255,255,255,0.6)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, Hh);
      ctx.restore();
      // 縁の青い線
      ctx.strokeStyle = 'rgba(110,160,210,0.85)';
      ctx.lineWidth = 5;
      ellipsePath(ctx, cx, rimY + 2, rx - 16, ry - 12);
      ctx.stroke();
      // 縁のつや
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(cx, rimY, rx - 4, ry - 3, 0, Math.PI * 1.05, Math.PI * 1.45);
      ctx.stroke();
    } else {
      ctx.save();
      // 外側の壁（手前半分）
      ctx.beginPath();
      ctx.ellipse(cx, rimY, rx, ry, 0, 0, Math.PI);
      ctx.lineTo(cx - brx, baseY);
      ctx.ellipse(cx, baseY, brx, bry, 0, Math.PI, 0, true);
      ctx.closePath();
      let g = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
      g.addColorStop(0, '#d8d0c4');
      g.addColorStop(0.25, '#fbf8f2');
      g.addColorStop(0.55, '#efe8dc');
      g.addColorStop(1, '#bdb2a2');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.clip();
      // 下に向かって暗く
      g = ctx.createLinearGradient(0, rimY, 0, baseY + bry);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(70,55,40,0.35)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, Hh);
      // 水色の帯
      ctx.strokeStyle = 'rgba(120,170,220,0.75)';
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.ellipse(cx, rimY + 70, rx - 30, ry - 10, 0, 0.08, Math.PI - 0.08);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(120,170,220,0.5)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(cx, rimY + 96, rx - 40, ry - 12, 0, 0.1, Math.PI - 0.1);
      ctx.stroke();
      // つやの縦の帯
      g = ctx.createLinearGradient(cx - 330, 0, cx - 250, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.7)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 330, rimY, 80, 260);
      ctx.restore();
      // 手前の縁（上面の手前半分）
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, rimY, rx, ry, 0, 0, Math.PI);
      ctx.ellipse(cx, rimY + 6, irx, iry, 0, Math.PI, 0, true);
      ctx.closePath();
      g = ctx.createLinearGradient(0, rimY, 0, rimY + ry);
      g.addColorStop(0, '#fffdf9');
      g.addColorStop(1, '#efe8dd');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(110,160,210,0.85)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(cx, rimY + 2, rx - 16, ry - 12, 0, 0.02, Math.PI - 0.02);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(cx, rimY + 1, rx - 3, ry - 2, 0, 0.35, 0.95);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(150,130,110,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, rimY, rx, ry, 0, 0.02, Math.PI - 0.02);
      ctx.stroke();
    }
    return c;
  };
  A.DISH = { W: 1024, H: 400, cx: 512, rimY: 120, rx: 500, ry: 104, irx: 462, iry: 88 };

  A.drawSoft = function () {
    const c = mk(128, 128);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.2)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return c;
  };
  A.drawDot = function () {
    const c = mk(32, 32);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    return c;
  };

  A.drawCrumb = function (k) {
    const c = mk(40, 40);
    const ctx = c.getContext('2d');
    const R = U.mulberry(100 + k);
    ctx.beginPath();
    const n = 5 + Math.floor(R() * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = 8 + R() * 10;
      const x = 20 + Math.cos(a) * r * (k % 2 ? 1.5 : 0.8),
        y = 20 + Math.sin(a) * r * 0.6;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = k % 3 === 0 ? '#c9c5bd' : '#1d1b1c';
    ctx.fill();
    ctx.strokeStyle = k % 3 === 0 ? '#2a2727' : '#8f8b86';
    ctx.lineWidth = 2;
    ctx.stroke();
    return c;
  };

  // 床材（木のけずりくず）1枚：ねじれた薄い帯
  function drawChip(ctx, x, y, len, wid, ang, curl, R, light = 1, sharp = true) {
    const c = Math.cos(ang),
      s = Math.sin(ang);
    const p0 = [x - (c * len) / 2, y - (s * len) / 2];
    const n = [-s, c];
    const bul = curl * len;
    const tw = R() * Math.PI;
    const twr = 1.2 + R() * 2.2;
    const N = 9;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const bx = p0[0] + c * len * t + n[0] * bul * 4 * t * (1 - t);
      const by = p0[1] + s * len * t + n[1] * bul * 4 * t * (1 - t);
      const face = Math.cos(tw + t * twr);
      const w = wid * (0.18 + 0.82 * Math.abs(face)) * (0.55 + 0.45 * Math.sin(Math.PI * (0.1 + 0.8 * t)));
      pts.push([bx, by, w, face]);
    }
    const side = (sg) => {
      const out = [];
      for (let i = 0; i <= N; i++) {
        const a = pts[Math.max(0, i - 1)],
          b = pts[Math.min(N, i + 1)];
        let tx = b[0] - a[0],
          ty = b[1] - a[1];
        const l = Math.hypot(tx, ty) || 1;
        out.push([pts[i][0] - (ty / l) * pts[i][2] * 0.5 * sg, pts[i][1] + (tx / l) * pts[i][2] * 0.5 * sg]);
      }
      return out;
    };
    const A1 = side(1),
      A2 = side(-1);
    const poly = (dx, dy) => {
      ctx.beginPath();
      ctx.moveTo(A1[0][0] + dx, A1[0][1] + dy);
      for (let i = 1; i <= N; i++) ctx.lineTo(A1[i][0] + dx, A1[i][1] + dy);
      for (let i = N; i >= 0; i--) ctx.lineTo(A2[i][0] + dx, A2[i][1] + dy);
      ctx.closePath();
    };
    const dk = R() < 0.15 ? 0.84 : 1;
    const base = [236 - R() * 18, 226 - R() * 22, 200 - R() * 34].map((v) => v * light * dk);
    const col = (k, a = 1) => `rgba(${Math.round(Math.min(255, base[0] * k))},${Math.round(Math.min(255, base[1] * k))},${Math.round(Math.min(255, base[2] * k))},${a})`;
    poly(wid * 0.25, wid * 0.4);
    ctx.fillStyle = 'rgba(70,52,30,0.22)';
    ctx.fill();
    poly(0, 0);
    const g = ctx.createLinearGradient(A1[0][0], A1[0][1], A1[N][0], A1[N][1]);
    for (let i = 0; i <= 4; i++) {
      const f = Math.cos(tw + (i / 4) * twr);
      g.addColorStop(i / 4, col(0.78 + 0.3 * Math.abs(f)));
    }
    ctx.fillStyle = g;
    ctx.fill();
    if (sharp) {
      ctx.lineWidth = Math.max(0.7, wid * 0.08);
      ctx.strokeStyle = col(1.15, 0.6);
      ctx.beginPath();
      ctx.moveTo(A1[0][0], A1[0][1]);
      for (let i = 1; i <= N; i++) ctx.lineTo(A1[i][0], A1[i][1]);
      ctx.stroke();
      ctx.strokeStyle = col(0.62, 0.35);
      ctx.beginPath();
      ctx.moveTo(A2[0][0], A2[0][1]);
      for (let i = 1; i <= N; i++) ctx.lineTo(A2[i][0], A2[i][1]);
      ctx.stroke();
    }
  }
  A.drawChipSprite = function (k) {
    const c = mk(128, 64);
    const ctx = c.getContext('2d');
    const R = U.mulberry(300 + k);
    drawChip(ctx, 64, 32, 80 + R() * 20, 14 + R() * 6, (R() - 0.5) * 0.3, (R() - 0.5) * 0.35, R);
    return c;
  };

  // ---------- 図鑑（アトラス）にまとめる ----------
  A.buildAtlas = function () {
    const AW = 2048,
      AH = 2048;
    const atlas = mk(AW, AH);
    const ctx = atlas.getContext('2d');
    const frames = {};
    let sx = 0,
      sy = 0,
      rowH = 0;
    const PAD = 14;
    const put = (name, img) => {
      if (sx + img.width + PAD > AW) {
        sx = 0;
        sy += rowH + PAD;
        rowH = 0;
      }
      ctx.drawImage(img, sx, sy);
      frames[name] = { x: sx, y: sy, w: img.width, h: img.height };
      sx += img.width + PAD;
      rowH = Math.max(rowH, img.height);
    };
    const SW = 256,
      SH = 128;
    A.SEED_FRAMES = 12;
    for (let i = 0; i < A.SEED_FRAMES; i++) put('seed' + i, A.renderSeed(SW, SH, (i / A.SEED_FRAMES) * Math.PI, 1.3));
    for (let i = 0; i < 3; i++) put('seedB' + i, A.renderSeed(SW, SH, i * 0.5, 4.1 + i * 2.3));
    for (let i = 0; i < 3; i++) put('shellOut' + i, A.renderShellOut(SW, SH, 2 + i * 3.7, 1));
    for (let i = 0; i < 3; i++) put('shellIn' + i, A.renderShellIn(SW, SH, 5 + i * 2.9));
    for (let i = 0; i < 4; i++) put('kernel' + i, A.renderKernel(SW, SH, [0, 0.5, 1.2, 0.25][i], i * 3.1));
    sx = 0;
    sy += rowH + PAD;
    rowH = 0;
    put('handGrip', A.drawHand('grip'));
    put('handOpen', A.drawHand('open'));
    put('ear', A.drawEar());
    put('nose', A.drawNose());
    put('mouth', A.drawMouth());
    put('soft', A.drawSoft());
    put('dot', A.drawDot());
    for (let i = 0; i < 6; i++) put('crumb' + i, A.drawCrumb(i));
    for (let i = 0; i < 8; i++) put('chip' + i, A.drawChipSprite(i));
    sx = 0;
    sy += rowH + PAD;
    rowH = 0;
    put('dishBack', A.drawDish('back'));
    put('dishFront', A.drawDish('front'));
    A.atlasCanvas = atlas;
    A.frames = frames;
    return { canvas: atlas, frames };
  };

  // ---------- 背景（部屋・ケージ・床材） ----------
  function blurCanvas(src, factor) {
    // 縮小→拡大を重ねてぼかす
    let cur = src;
    let w = src.width,
      h = src.height;
    const steps = [];
    let f = 1;
    while (f < factor) {
      f *= 2;
      const c = mk(Math.max(2, w / f), Math.max(2, h / f));
      const x = c.getContext('2d');
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = 'high';
      x.drawImage(cur, 0, 0, c.width, c.height);
      steps.push(c);
      cur = c;
    }
    for (let i = steps.length - 2; i >= -1; i--) {
      const tw = i >= 0 ? steps[i].width : w,
        th = i >= 0 ? steps[i].height : h;
      const c = mk(tw, th);
      const x = c.getContext('2d');
      x.imageSmoothingEnabled = true;
      x.imageSmoothingQuality = 'high';
      x.drawImage(cur, 0, 0, tw, th);
      cur = c;
    }
    return cur;
  }
  A.blurCanvas = blurCanvas;

  // 手前の床材（縦長画面でハムスターの下半分が床材にうもれて見えるように）
  A.drawFrontBedding = function (bg, W, H, lay) {
    const s = lay.s,
      e = lay.edgeY;
    if (e > H - 4) return null;
    const c = mk(W, H);
    const x = c.getContext('2d');
    x.drawImage(bg, 0, 0, W, H);
    x.globalCompositeOperation = 'destination-in';
    x.fillStyle = '#000';
    x.beginPath();
    x.moveTo(0, H);
    for (let i = 0; i <= 80; i++) {
      const xx = (W * i) / 80;
      x.lineTo(xx, e + (U.noise2(i * 0.45, 9.3) - 0.5) * 34 * s + Math.sin(i * 2.3) * 5 * s);
    }
    x.lineTo(W, H);
    x.closePath();
    x.fill();
    x.globalCompositeOperation = 'source-over';
    // ふちに床材を重ねてギザギザにする
    const R = U.mulberry(31);
    const depth = U.sat((e - lay.horizon) / Math.max(1, H - lay.horizon));
    const sc = s * (0.45 + 1.0 * depth);
    const n = Math.ceil(W / (12 * sc));
    for (let k = 0; k < 2; k++)
      for (let i = 0; i < n; i++) {
        const xx = R() * W;
        const yy = e + (U.noise2((xx / W) * 36, 9.3) - 0.5) * 34 * s + (R() - 0.35) * 22 * sc + k * 12 * sc;
        drawChip(x, xx, yy, (38 + R() * 46) * sc, (7 + R() * 7) * sc, (R() - 0.5) * 1.3, (R() - 0.5) * 0.6, R, 0.9 + 0.12 * R() + 0.12 * (1 - xx / W), true);
      }
    return c;
  };

  A.drawBackground = function (W, H, lay) {
    const R = U.mulberry(4242);
    const c = mk(W, H);
    const ctx = c.getContext('2d');
    const horizon = lay.horizon; // 床材の奥の端（画面px）
    const s = lay.s;
    // --- 部屋（強くぼかす） ---
    const room = mk(W, H);
    let x = room.getContext('2d');
    let g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#f2e6da');
    g.addColorStop(0.6, '#ead8c8');
    g.addColorStop(1, '#dcc5b2');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    // 壁紙の淡い水玉
    for (let i = 0; i < 60; i++) {
      x.fillStyle = 'rgba(236,190,190,0.35)';
      x.beginPath();
      x.arc(W * 0.35 + R() * W * 0.65, R() * H * 0.6, H * 0.012, 0, 7);
      x.fill();
    }
    // 窓
    const wx0 = -W * 0.04,
      wx1 = W * 0.27,
      wy0 = -H * 0.08,
      wy1 = H * 0.5;
    x.fillStyle = '#fffaf0';
    x.fillRect(wx0, wy0, wx1 - wx0, wy1 - wy0);
    x.fillStyle = 'rgba(200,225,240,0.6)';
    x.fillRect(wx0, wy0 + H * 0.3, wx1 - wx0, H * 0.25);
    x.fillStyle = '#9cc58a';
    for (let i = 0; i < 9; i++) {
      x.beginPath();
      x.arc(wx0 + R() * (wx1 - wx0), wy0 + H * 0.4 + R() * H * 0.12, H * (0.03 + R() * 0.05), 0, 7);
      x.fill();
    }
    x.fillStyle = '#e9e0d2';
    x.fillRect(wx0, H * 0.2, wx1 - wx0, H * 0.018);
    x.fillRect(W * 0.12, wy0, W * 0.012, wy1 - wy0);
    x.fillRect(wx1 - W * 0.01, wy0, W * 0.02, wy1 - wy0);
    x.fillRect(wx0, wy1 - H * 0.02, wx1 - wx0 + W * 0.02, H * 0.035);
    // カーテン
    for (let i = 0; i < 6; i++) {
      x.fillStyle = i % 2 ? '#f4c9d0' : '#f9dbe0';
      x.fillRect(W * 0.255 + i * W * 0.017, -10, W * 0.02, H * 0.62);
    }
    // 棚とおもちゃ
    const shY = H * 0.36;
    x.fillStyle = '#c59c72';
    x.fillRect(W * 0.66, shY, W * 0.4, H * 0.025);
    x.fillStyle = 'rgba(120,80,50,0.35)';
    x.fillRect(W * 0.66, shY + H * 0.025, W * 0.4, H * 0.03);
    // くま
    const bx = W * 0.76,
      by = shY - H * 0.1;
    x.fillStyle = '#c99a68';
    x.beginPath();
    x.arc(bx, by + H * 0.045, H * 0.06, 0, 7);
    x.fill();
    x.beginPath();
    x.arc(bx, by - H * 0.035, H * 0.045, 0, 7);
    x.fill();
    x.beginPath();
    x.arc(bx - H * 0.035, by - H * 0.07, H * 0.017, 0, 7);
    x.arc(bx + H * 0.035, by - H * 0.07, H * 0.017, 0, 7);
    x.fill();
    x.fillStyle = '#e8c9a0';
    x.beginPath();
    x.arc(bx, by - H * 0.025, H * 0.018, 0, 7);
    x.fill();
    // 積み木
    const blocks = ['#e8705f', '#f2c14e', '#6aa6e0', '#7cc49a'];
    for (let i = 0; i < 4; i++) {
      x.fillStyle = blocks[i];
      const bw = H * 0.045;
      x.fillRect(W * 0.86 + (i % 2) * bw * 1.1, shY - bw * (1 + Math.floor(i / 2)) - (i > 1 ? 2 : 0), bw, bw);
    }
    // ボール
    x.fillStyle = '#f08aa8';
    x.beginPath();
    x.arc(W * 0.97, shY - H * 0.03, H * 0.03, 0, 7);
    x.fill();
    // 額縁
    x.fillStyle = '#fbf3e6';
    x.fillRect(W * 0.45, H * 0.06, W * 0.12, H * 0.14);
    x.fillStyle = '#9fd0e8';
    x.fillRect(W * 0.46, H * 0.075, W * 0.1, H * 0.11);
    x.fillStyle = '#f7d86a';
    x.beginPath();
    x.arc(W * 0.53, H * 0.11, H * 0.018, 0, 7);
    x.fill();
    // 窓からの光
    g = x.createRadialGradient(W * 0.1, H * 0.1, 0, W * 0.1, H * 0.1, W * 0.6);
    g.addColorStop(0, 'rgba(255,248,225,0.9)');
    g.addColorStop(1, 'rgba(255,248,225,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    const roomB = blurCanvas(room, Math.max(16, H / 40));
    ctx.drawImage(roomB, 0, 0, W, H);

    // --- ケージの金網（ほどよくぼかす） ---
    const cage = mk(W, H);
    x = cage.getContext('2d');
    const gap = Math.max(26, 70 * s);
    const barW = Math.max(2.5, 7 * s);
    const trayTop = horizon - 150 * s;
    for (let bxp = ((W / 2) % gap) - gap; bxp < W + gap; bxp += gap) {
      g = x.createLinearGradient(bxp - barW, 0, bxp + barW, 0);
      g.addColorStop(0, 'rgba(150,150,150,0.8)');
      g.addColorStop(0.4, 'rgba(250,250,248,1)');
      g.addColorStop(1, 'rgba(170,170,168,0.9)');
      x.fillStyle = g;
      x.fillRect(bxp - barW / 2, -5, barW, trayTop + 10);
    }
    for (const yy of [H * 0.04, trayTop - 12 * s]) {
      g = x.createLinearGradient(0, yy - barW, 0, yy + barW);
      g.addColorStop(0, 'rgba(170,170,168,0.9)');
      g.addColorStop(0.4, 'rgba(252,252,250,1)');
      g.addColorStop(1, 'rgba(150,150,148,0.9)');
      x.fillStyle = g;
      x.fillRect(0, yy - barW * 0.7, W, barW * 1.4);
    }
    const cageB = blurCanvas(cage, Math.max(3, s * 6));
    ctx.globalAlpha = 0.9;
    ctx.drawImage(cageB, 0, 0, W, H);
    ctx.globalAlpha = 1;

    // --- ケージの底のプラスチック（半透明） ---
    const tray = mk(W, H);
    x = tray.getContext('2d');
    g = x.createLinearGradient(0, trayTop, 0, horizon + 20 * s);
    g.addColorStop(0, 'rgba(226,240,236,0.55)');
    g.addColorStop(0.1, 'rgba(206,230,224,0.42)');
    g.addColorStop(1, 'rgba(190,218,210,0.6)');
    x.fillStyle = g;
    x.fillRect(0, trayTop, W, horizon - trayTop + 40 * s);
    x.fillStyle = 'rgba(255,255,255,0.75)';
    x.fillRect(0, trayTop, W, Math.max(2, 6 * s));
    x.fillStyle = 'rgba(255,255,255,0.25)';
    x.fillRect(0, trayTop + 14 * s, W, Math.max(2, 18 * s));
    const trayB = blurCanvas(tray, Math.max(2, s * 4));
    ctx.drawImage(trayB, 0, 0, W, H);

    // --- 床材 ---
    const bed = mk(W, H);
    x = bed.getContext('2d');
    g = x.createLinearGradient(0, horizon - 30 * s, 0, H);
    g.addColorStop(0, '#c2ab82');
    g.addColorStop(1, '#a08660');
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(0, horizon);
    for (let i = 0; i <= 40; i++) x.lineTo((W * i) / 40, horizon - (U.noise2(i * 0.6, 3) * 30 + 5) * s);
    x.lineTo(W, H);
    x.lineTo(0, H);
    x.closePath();
    x.fill();
    const rows = [];
    for (let yy = horizon - 30 * s; yy < H + 40 * s; ) {
      const depth = U.sat((yy - horizon) / Math.max(1, H - horizon));
      const sc = s * (0.45 + 1.0 * depth);
      rows.push([yy, sc]);
      yy += 9 * sc;
    }
    for (const [yy, sc] of rows) {
      const n = Math.ceil(W / (22 * sc));
      for (let i = 0; i < n; i++) {
        const xx = R() * W;
        const yj = yy + (R() - 0.5) * 12 * sc;
        const lightK = 0.92 + 0.12 * R() + 0.12 * (1 - xx / W);
        drawChip(x, xx, yj, (38 + R() * 46) * sc, (7 + R() * 7) * sc, (R() - 0.5) * 1.3, (R() - 0.5) * 0.6, R, lightK, sc > 0.6 * s);
      }
    }
    // 奥をぼかす
    const bedB = blurCanvas(bed, Math.max(4, 10 * s));
    const mask = mk(W, H);
    x = mask.getContext('2d');
    x.drawImage(bedB, 0, 0, W, H);
    x.globalCompositeOperation = 'destination-in';
    g = x.createLinearGradient(0, horizon, 0, horizon + (H - horizon) * 0.55);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    ctx.drawImage(bed, 0, 0);
    ctx.drawImage(mask, 0, 0);
    // 床材の奥の端に柔らかい影
    g = ctx.createLinearGradient(0, horizon - 40 * s, 0, horizon + 60 * s);
    g.addColorStop(0, 'rgba(70,60,40,0)');
    g.addColorStop(0.5, 'rgba(70,60,40,0.18)');
    g.addColorStop(1, 'rgba(70,60,40,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, horizon - 40 * s, W, 100 * s);
    // 窓からの日だまり
    g = ctx.createRadialGradient(W * 0.15, horizon + (H - horizon) * 0.3, 0, W * 0.15, horizon + (H - horizon) * 0.3, W * 0.55);
    g.addColorStop(0, 'rgba(255,236,190,0.28)');
    g.addColorStop(1, 'rgba(255,236,190,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // 斜めの光の帯（ぼかして）
    const beam = mk(W / 4, H / 4);
    x = beam.getContext('2d');
    g = x.createLinearGradient(0, 0, (W / 4) * 0.6, H / 4);
    g.addColorStop(0, 'rgba(255,240,200,0.16)');
    g.addColorStop(0.6, 'rgba(255,240,200,0.05)');
    g.addColorStop(1, 'rgba(255,240,200,0)');
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo((W / 4) * 0.3, 0);
    x.lineTo((W / 4) * 0.72, H / 4);
    x.lineTo((W / 4) * 0.22, H / 4);
    x.closePath();
    x.fill();
    const beamB = blurCanvas(beam, 8);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(beamB, 0, 0, W, H);
    ctx.restore();
    return c;
  };

  A.drawVignette = function () {
    const c = mk(256, 256);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(128, 118, 60, 128, 128, 190);
    g.addColorStop(0, 'rgba(30,20,10,0)');
    g.addColorStop(0.7, 'rgba(30,20,10,0.12)');
    g.addColorStop(1, 'rgba(30,20,10,0.42)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    return c;
  };
})();
