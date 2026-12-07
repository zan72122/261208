// Procedural fur renderer for Djungarian hamster sprites.
// Runs in a browser (headless Chromium via tools/run_gen.mjs).
// Shape = metaball ellipsoids in "pose space" (x: nose(-) -> tail(+), y: down, z: toward viewer side),
// rendered orthographically, then covered with tens of thousands of lit fur strands.
'use strict';
(function (global) {
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function rotY(t) { const c = Math.cos(t), s = Math.sin(t); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
  function rotX(t) { const c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, c, -s, 0, s, c]; }
  function rotZ(t) { const c = Math.cos(t), s = Math.sin(t); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
  function mm(A, B) { const C = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return C; }
  function mv(A, v) { return [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]]; }
  function tr(A) { return [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]]; }

  // ---------- value noise ----------
  function hash3(x, y, z, seed) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(seed, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h & 0xffff) / 0xffff;
  }
  function noise3(x, y, z, seed) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    let r = 0;
    for (let dz = 0; dz < 2; dz++) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const h = hash3(xi + dx, yi + dy, zi + dz, seed);
      r += h * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
    }
    return r * 2 - 1;
  }

  // ---------- field ----------
  function makeField(balls, k) {
    const B = balls.map(b => ({ cx: b.c[0], cy: b.c[1], cz: b.c[2], ix: 1 / (b.r[0] * b.r[0]), iy: 1 / (b.r[1] * b.r[1]), iz: 1 / (b.r[2] * b.r[2]), w: b.w == null ? 1 : b.w, k: b.k || k }));
    function F(x, y, z) {
      let s = 0;
      for (let i = 0; i < B.length; i++) {
        const b = B[i]; const dx = x - b.cx, dy = y - b.cy, dz = z - b.cz;
        const q = dx * dx * b.ix + dy * dy * b.iy + dz * dz * b.iz;
        if (q < 7) s += b.w * Math.exp(-b.k * (q - 1));
      }
      return s;
    }
    function G(x, y, z) {
      let gx = 0, gy = 0, gz = 0;
      for (let i = 0; i < B.length; i++) {
        const b = B[i]; const dx = x - b.cx, dy = y - b.cy, dz = z - b.cz;
        const q = dx * dx * b.ix + dy * dy * b.iy + dz * dz * b.iz;
        if (q < 7) { const e = b.w * Math.exp(-b.k * (q - 1)) * -b.k * 2; gx += e * dx * b.ix; gy += e * dy * b.iy; gz += e * dz * b.iz; }
      }
      return [gx, gy, gz];
    }
    return { F, G };
  }

  // ---------- spine ----------
  function catmull(pts, n) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (let j = 0; j < n; j++) {
        const t = j / n, t2 = t * t, t3 = t2 * t;
        out.push([0, 1, 2].map(k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
      }
    }
    out.push(pts[pts.length - 1].slice());
    return out;
  }
  function makeSpine(keyPts) {
    const P = catmull(keyPts, 14);
    const A = [0];
    for (let i = 1; i < P.length; i++) A.push(A[i - 1] + len(sub(P[i], P[i - 1])));
    const T = P.map((p, i) => norm(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)])));
    // dorsal "up" = tangent rotated -90deg in the xy plane (spines are drawn in the side plane)
    const U = T.map(t => norm([t[1], -t[0], 0]));
    function query(p) {
      let best = 1e9, bi = 0, bt = 0;
      for (let i = 0; i < P.length - 1; i++) {
        const a = P[i], b = P[i + 1]; const ab = sub(b, a); const l2 = dot(ab, ab) || 1e-9;
        let t = dot(sub(p, a), ab) / l2; t = clamp(t, 0, 1);
        const q = add(a, mul(ab, t)); const d = len(sub(p, q));
        if (d < best) { best = d; bi = i; bt = t; }
      }
      const q = add(P[bi], mul(sub(P[bi + 1], P[bi]), bt));
      const t = norm(mix3(T[bi], T[bi + 1], bt));
      let u = mix3(U[bi], U[bi + 1], bt); u = norm(sub(u, mul(t, dot(u, t))));
      const side = norm(cross(t, u));
      const r = sub(p, q); const rn = norm(r);
      return { a: A[bi] + (A[bi + 1] - A[bi]) * bt, t, u, side, dorsal: dot(rn, u), lateral: dot(rn, side), dist: best, q };
    }
    return { P, A, total: A[A.length - 1], query };
  }

  // ---------- main render ----------
  // spec: { name, W, H, scale (final px/unit), ox, oy (final px of view origin), yaw, pitch, roll,
  //   balls, k, spine (key points), palette, region(info, ctx) -> colors, seed, density, extras(ctx2, helpers) }
  function render(spec) {
    const SS = spec.ss || 2;
    const W = spec.W, H = spec.H, scale = spec.scale;
    const VR = mm(rotZ(spec.roll || 0), mm(rotX(spec.pitch || 0), rotY(spec.yaw || 0)));
    const RT = tr(VR);
    const field = makeField(spec.balls, spec.k || 3.2);
    const spine = makeSpine(spec.spine);
    const N = W * H;
    // anchors: march from an inside point along dir to the surface
    const anchors = {};
    for (const key in (spec.anchors || {})) {
      const A = spec.anchors[key]; const dd = norm(A.dir);
      let t = 0; while (t < 3 && field.F(A.c[0] + dd[0] * t, A.c[1] + dd[1] * t, A.c[2] + dd[2] * t) >= 1) t += 0.01;
      let lo = Math.max(0, t - 0.01), hi = t;
      for (let it = 0; it < 12; it++) { const m = (lo + hi) / 2; if (field.F(A.c[0] + dd[0] * m, A.c[1] + dd[1] * m, A.c[2] + dd[2] * m) >= 1) lo = m; else hi = m; }
      const p0 = add(A.c, mul(dd, lo));
      const n = norm(mul(field.G(p0[0], p0[1], p0[2]), -1));
      const p = add(p0, mul(n, A.off || 0));
      const v = mv(VR, p), nv = mv(VR, n);
      anchors[key] = { p, n, nv, x: spec.ox + v[0] * scale, y: spec.oy + v[1] * scale, z: v[2], r: (A.r || 0) * scale };
    }
    const hit = new Uint8Array(N);
    const ZV = new Float32Array(N), PP = new Float32Array(N * 3), NP = new Float32Array(N * 3), NV = new Float32Array(N * 3);
    const dir = [RT[2], RT[5], RT[8]]; // pose-space direction of view +z
    // projected bounds
    let bx0 = 1e9, bx1 = -1e9, by0 = 1e9, by1 = -1e9;
    for (const b of spec.balls) {
      const c = mv(VR, b.c); const rr = Math.max(b.r[0], b.r[1], b.r[2]) * 1.25;
      bx0 = Math.min(bx0, c[0] - rr); bx1 = Math.max(bx1, c[0] + rr); by0 = Math.min(by0, c[1] - rr); by1 = Math.max(by1, c[1] + rr);
    }
    const px0 = Math.max(0, Math.floor(spec.ox + bx0 * scale)), px1 = Math.min(W - 1, Math.ceil(spec.ox + bx1 * scale));
    const py0 = Math.max(0, Math.floor(spec.oy + by0 * scale)), py1 = Math.min(H - 1, Math.ceil(spec.oy + by1 * scale));
    const zmax = 2.6, dz = 0.022;
    for (let py = py0; py <= py1; py++) {
      const Y = (py + 0.5 - spec.oy) / scale;
      for (let px = px0; px <= px1; px++) {
        const X = (px + 0.5 - spec.ox) / scale;
        const bxp = RT[0] * X + RT[1] * Y, byp = RT[3] * X + RT[4] * Y, bzp = RT[6] * X + RT[7] * Y;
        let zHit = null;
        for (let z = zmax; z > -zmax; z -= dz) {
          if (field.F(bxp + dir[0] * z, byp + dir[1] * z, bzp + dir[2] * z) >= 1) {
            let lo = z, hi = z + dz;
            for (let it = 0; it < 9; it++) { const m = (lo + hi) / 2; if (field.F(bxp + dir[0] * m, byp + dir[1] * m, bzp + dir[2] * m) >= 1) lo = m; else hi = m; }
            zHit = (lo + hi) / 2; break;
          }
        }
        if (zHit === null) continue;
        const i = py * W + px; hit[i] = 1; ZV[i] = zHit;
        const p = [bxp + dir[0] * zHit, byp + dir[1] * zHit, bzp + dir[2] * zHit];
        const g = field.G(p[0], p[1], p[2]); const n = norm(mul(g, -1)); const nv = mv(VR, n);
        PP[i * 3] = p[0]; PP[i * 3 + 1] = p[1]; PP[i * 3 + 2] = p[2];
        NP[i * 3] = n[0]; NP[i * 3 + 1] = n[1]; NP[i * 3 + 2] = n[2];
        NV[i * 3] = nv[0]; NV[i * 3 + 1] = nv[1]; NV[i * 3 + 2] = nv[2];
      }
    }
    // ambient occlusion from depth
    const AO = new Float32Array(N).fill(1);
    const dirs = []; for (let a = 0; a < 12; a++) dirs.push([Math.cos(a / 12 * Math.PI * 2), Math.sin(a / 12 * Math.PI * 2)]);
    const radii = [0.06, 0.14, 0.26].map(r => r * scale);
    for (let py = py0; py <= py1; py++) for (let px = px0; px <= px1; px++) {
      const i = py * W + px; if (!hit[i]) continue;
      let occ = 0, cnt = 0;
      for (const d of dirs) for (const r of radii) {
        const qx = Math.round(px + d[0] * r), qy = Math.round(py + d[1] * r);
        cnt++;
        if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
        const j = qy * W + qx; if (!hit[j]) continue;
        const dzv = ZV[j] - ZV[i]; const dist = r / scale;
        if (dzv > 0.02) occ += clamp(dzv / dist - 0.15, 0, 1) * (1 - r / (radii[2] * 1.4));
      }
      AO[i] = clamp(1 - occ / cnt * 1.6, 0.35, 1);
    }

    const L = norm([-0.45, -0.8, 0.55]);
    const Hh = norm(add(L, [0, 0, 1]));
    function shade(nv, ao) {
      const diff = Math.max(0, (dot(nv, L) + 0.38) / 1.38);
      const sky = 0.5 + 0.5 * (-nv[1]);
      const bounce = Math.max(0, nv[1]);
      const rim = Math.pow(1 - Math.max(0, nv[2]), 3);
      return { k: ((0.36 * sky + 0.62 * diff + 0.26 * bounce) * (0.35 + 0.65 * ao) + 0.16) * (spec.exposure || 1.28), rim: rim * 0.2 * (0.6 + 0.4 * -nv[1]) };
    }
    const ctxInfo = { depthAt: (x, y) => { const xi = Math.round(x), yi = Math.round(y); if (xi < 0 || yi < 0 || xi >= W || yi >= H) return -9; const j = yi * W + xi; return hit[j] ? ZV[j] : -9; }, anchors, spine, VR, RT, scale, ox: spec.ox, oy: spec.oy, project: p => { const v = mv(VR, p); return [spec.ox + v[0] * scale, spec.oy + v[1] * scale, v[2]]; } };

    // ---- base (undercoat) layer
    const base = document.createElement('canvas'); base.width = W; base.height = H;
    const bctx = base.getContext('2d'); const img = bctx.createImageData(W, H);
    const infos = new Array(N);
    for (let i = 0; i < N; i++) {
      if (!hit[i]) continue;
      const p = [PP[i * 3], PP[i * 3 + 1], PP[i * 3 + 2]], n = [NP[i * 3], NP[i * 3 + 1], NP[i * 3 + 2]], nv = [NV[i * 3], NV[i * 3 + 1], NV[i * 3 + 2]];
      const info = spine.query(p); info.p = p; info.n = n; info.nv = nv; info.ao = AO[i];
      const reg = spec.region(info, ctxInfo); info.reg = reg; infos[i] = info;
      const sh = shade(nv, AO[i]);
      const c = mix3(reg.root, reg.tip, 0.55);
      const wht = clamp((reg.tip[0] + reg.tip[1] + reg.tip[2]) / 765 - 0.55, 0, 0.45) / 0.45;
      const kk = lerp(sh.k, 0.25 + 0.75 * sh.k, wht * 0.8) * 0.85;
      img.data[i * 4] = clamp(c[0] * kk + 255 * sh.rim * 0.5, 0, 255);
      img.data[i * 4 + 1] = clamp(c[1] * kk + 245 * sh.rim * 0.5, 0, 255);
      img.data[i * 4 + 2] = clamp(c[2] * kk + 235 * sh.rim * 0.5, 0, 255);
      img.data[i * 4 + 3] = 255 * sstep(0.04, 0.42, nv[2]);
    }
    bctx.putImageData(img, 0, 0);

    const out = document.createElement('canvas'); out.width = W * SS; out.height = H * SS;
    const ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.filter = 'blur(' + (1.2 * SS) + 'px)';
    ctx.drawImage(base, 0, 0, W * SS, H * SS);
    ctx.filter = 'none';
    if (spec.underlay) spec.underlay(ctx, SS, ctxInfo);

    // ---- strands
    const rnd = mulberry32(spec.seed || 1);
    const hits = []; for (let i = 0; i < N; i++) if (hit[i]) hits.push(i);
    const count = Math.round(hits.length * (spec.density || 0.9));
    const strands = [];
    const sc2 = scale * SS;
    for (let s = 0; s < count; s++) {
      const i = hits[(rnd() * hits.length) | 0];
      const info = infos[i]; const reg = info.reg;
      if (reg.skip) continue;
      const px = (i % W) + rnd(), py = ((i / W) | 0) + rnd();
      const n = info.n;
      // fur direction: toward the tail, swept toward belly on the sides
      let d = add(info.t, mul(info.u, -(reg.sweep != null ? reg.sweep : 0.35)));
      if (reg.dir) d = reg.dir;
      const nz = noise3(info.p[0] * 7, info.p[1] * 7, info.p[2] * 7, spec.seed || 1), nz2 = noise3(info.p[0] * 7 + 9, info.p[1] * 7 - 3, info.p[2] * 7 + 5, (spec.seed || 1) + 7);
      d = add(d, add(mul(info.side, nz * (spec.dirNoise || 0.28)), mul(info.u, nz2 * 0.18)));
      let dt = sub(d, mul(n, dot(d, n))); dt = norm(dt);
      const lift = (reg.lift != null ? reg.lift : 0.3) + (rnd() - 0.5) * 0.2;
      const sv = mv(VR, norm(add(mul(dt, Math.cos(lift)), mul(n, Math.sin(lift)))));
      const clump = 0.8 + 0.4 * noise3(info.p[0] * 13, info.p[1] * 13, info.p[2] * 13, 99);
      const guard = rnd() < (reg.guardP || 0.07);
      const L0 = reg.len * (0.7 + 0.55 * rnd()) * clump * (guard ? 1.45 : 1);
      const x0 = px * SS, y0 = py * SS;
      const ex = sv[0] * L0 * sc2, ey = sv[1] * L0 * sc2;
      const droop = L0 * sc2 * 0.16 * (1 - Math.abs(sv[1]));
      const sh = shade(info.nv, info.ao);
      const tt = sv; const kaj = Math.sqrt(Math.max(0, 1 - Math.pow(dot(tt, Hh), 2)));
      const spec2 = Math.pow(kaj, 30) * 0.10 * (reg.sheen != null ? reg.sheen : 1);
      const jitter = 1 + (rnd() - 0.5) * 0.16;
      let tip = guard && reg.guard ? reg.guard : reg.tip;
      const wht = clamp((tip[0] + tip[1] + tip[2]) / 765 - 0.55, 0, 0.45) / 0.45;
      const kS = lerp(sh.k, 0.25 + 0.75 * sh.k, wht * 0.8);
      const kTip = kS * jitter, kRoot = kS * 0.84 * jitter;
      strands.push({
        z: info.nv[2] * 0.5 + ZV[i] + sv[2] * L0 * 0.5 + rnd() * 0.02,
        x0, y0, cx: x0 + ex * 0.5, cy: y0 + ey * 0.5 + droop * 0.5, x1: x0 + ex, y1: y0 + ey + droop,
        cr: [reg.root[0] * kRoot + 255 * sh.rim * 0.3, reg.root[1] * kRoot + 245 * sh.rim * 0.3, reg.root[2] * kRoot + 235 * sh.rim * 0.3],
        ct: [tip[0] * kTip + 255 * (sh.rim + spec2), tip[1] * kTip + 248 * (sh.rim + spec2), tip[2] * kTip + 240 * (sh.rim + spec2)],
        w: (reg.width || 1.0) * SS * (guard ? 0.8 : 1) * (0.8 + rnd() * 0.4),
        a: reg.alpha || 0.92,
      });
    }
    strands.sort((a, b) => a.z - b.z);
    ctx.lineCap = 'round';
    const col = (c, a) => 'rgba(' + (clamp(c[0], 0, 255) | 0) + ',' + (clamp(c[1], 0, 255) | 0) + ',' + (clamp(c[2], 0, 255) | 0) + ',' + a.toFixed(2) + ')';
    for (const s of strands) {
      const qx = (t) => (1 - t) * (1 - t) * s.x0 + 2 * (1 - t) * t * s.cx + t * t * s.x1;
      const qy = (t) => (1 - t) * (1 - t) * s.y0 + 2 * (1 - t) * t * s.cy + t * t * s.y1;
      ctx.lineWidth = s.w * 1.15;
      ctx.strokeStyle = col(s.cr, s.a);
      ctx.beginPath(); ctx.moveTo(s.x0, s.y0); ctx.lineTo(qx(0.25), qy(0.25)); ctx.lineTo(qx(0.45), qy(0.45)); ctx.stroke();
      ctx.lineWidth = s.w;
      ctx.strokeStyle = col(s.ct, s.a);
      ctx.beginPath(); ctx.moveTo(qx(0.38), qy(0.38)); ctx.lineTo(qx(0.6), qy(0.6)); ctx.lineTo(qx(0.8), qy(0.8)); ctx.lineTo(s.x1, s.y1); ctx.stroke();
    }
    if (spec.overlay) spec.overlay(ctx, SS, ctxInfo, { rnd, shade, col });

    const fin = document.createElement('canvas'); fin.width = W; fin.height = H;
    const fctx = fin.getContext('2d'); fctx.imageSmoothingEnabled = true; fctx.imageSmoothingQuality = 'high';
    fctx.drawImage(out, 0, 0, W, H);
    // ground contact: lowest hit row
    let footY = 0; for (let i = 0; i < N; i++) if (hit[i]) footY = Math.max(footY, (i / W) | 0);
    let minX = W, maxX = 0, minY = H; for (let i = 0; i < N; i++) if (hit[i]) { const x = i % W, y = (i / W) | 0; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); }
    return { canvas: fin, big: out, ctxInfo, anchors, footY, bbox: [minX, minY, maxX, footY] };
  }

  global.FurGen = { render, mulberry32, noise3, add, sub, mul, dot, cross, len, norm, clamp, lerp, mix3, sstep, mv, mm, rotX, rotY, rotZ, tr };
})(window);
