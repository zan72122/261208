'use strict';
// Static and slow-changing parts of the world: room, sky, tank, bedding, wheel, props, light.
(function (G) {
  const S = {};
  G.Scene = S;

  // ------------------------------------------------------------ layout ----
  const L = S.L = {
    tank: { x0: 40, x1: 1560, top: 96, bottom: 950 },
    bedBase: 820,          // front edge of the bedding top surface (flat state)
    band: 56,              // apparent depth of the top surface (front edge -> back glass)
    wheel: { cx: 1236, cy: 512, R: 250, dz: 19 },
    house: { x: 78, w: 300, h: 290, doorX: 78 + 180, doorTop: 165, doorHalf: 62 },
    bowl: { x: 470, w: 210, h: 110 },
    bottle: { tipX: 418, w: 110, h: 380, tipOX: 65, tipOY: 378 },
    window: { x0: 330, y0: -40, x1: 1130, y1: 560 },
    lamp: { x: 1380, y: 262 },
    floorMin: 118, floorMax: 968,
  };

  // ---------------------------------------------------------- bedding -----
  const BED_X0 = L.tank.x0, BED_DX = 8;
  const BED_N = Math.ceil((L.tank.x1 - L.tank.x0) / BED_DX) + 1;
  const bed = S.bed = {
    h: new Float32Array(BED_N),
    rest: new Float32Array(BED_N),   // gentle natural undulation
    edge: [],                       // fluffy chips along the front edge
    edgeBack: [],
  };
  for (let i = 0; i < BED_N; i++) {
    const x = BED_X0 + i * BED_DX;
    bed.rest[i] = 6 + 5 * Math.sin(x * 0.011) + 3 * Math.sin(x * 0.031 + 1.3) + 2 * Math.sin(x * 0.07);
    bed.h[i] = bed.rest[i];
  }
  for (let x = L.tank.x0 + 4; x < L.tank.x1; x += G.rand(7, 13)) {
    bed.edge.push({ x, k: (Math.random() * 16) | 0, dy: G.rand(-7, 5), r: G.rand(0, 6.3), s: G.rand(0.45, 0.8) });
  }
  for (let x = L.tank.x0 + 4; x < L.tank.x1; x += G.rand(10, 18)) {
    bed.edgeBack.push({ x, k: (Math.random() * 16) | 0, dy: G.rand(-4, 6), r: G.rand(0, 6.3), s: G.rand(0.35, 0.6) });
  }

  S.bedH = function (x) {
    const f = (x - BED_X0) / BED_DX;
    const i = G.clamp(Math.floor(f), 0, BED_N - 2);
    const t = G.clamp(f - i, 0, 1);
    return bed.h[i] * (1 - t) + bed.h[i + 1] * t;
  };
  S.yF = (x) => L.bedBase - S.bedH(x);                // front edge line
  S.yM = (x) => L.bedBase - S.bedH(x) - L.band * 0.5; // where things stand
  S.yB = (x) => L.bedBase - S.bedH(x) - L.band;       // back edge line
  S.slope = (x) => (S.bedH(x - 10) - S.bedH(x + 10)) / 20;

  // drop bedding volume at x (gaussian), negative removes
  S.deposit = function (x, area, sigma) {
    sigma = sigma || 12;
    const c = (x - BED_X0) / BED_DX;
    const r = Math.ceil(sigma * 2.5 / BED_DX);
    const peak = area / (sigma * Math.sqrt(G.TAU));
    for (let i = Math.max(0, Math.floor(c - r)); i <= Math.min(BED_N - 1, Math.ceil(c + r)); i++) {
      const d = (i - c) * BED_DX;
      bed.h[i] += peak * Math.exp(-(d * d) / (2 * sigma * sigma));
    }
  };

  // avalanche relaxation: keep slopes below the angle of repose of loose shavings
  S.relaxBed = function (iter, maxSlope) {
    const lim = maxSlope * BED_DX;
    for (let k = 0; k < iter; k++) {
      for (let i = 0; i < BED_N - 1; i++) {
        const d = bed.h[i] - bed.h[i + 1];
        if (d > lim) { const m = (d - lim) * 0.25; bed.h[i] -= m; bed.h[i + 1] += m; }
        else if (d < -lim) { const m = (-d - lim) * 0.25; bed.h[i] += m; bed.h[i + 1] -= m; }
      }
    }
    // a little diffusion rounds the top of the heap like real fluffy shavings
    for (let i = 1; i < BED_N - 1; i++) bed.h[i] += (bed.h[i - 1] + bed.h[i + 1] - 2 * bed.h[i]) * 0.06;
    for (let i = 0; i < BED_N; i++) bed.h[i] = G.clamp(bed.h[i], -42, 330);
  };
  // smooth toward the natural flat state (used while she spreads the mound)
  S.flattenBed = function (rate, dt, x0, x1) {
    const k = 1 - Math.exp(-rate * dt);
    for (let i = 0; i < BED_N; i++) {
      const x = BED_X0 + i * BED_DX;
      if (x0 !== undefined && (x < x0 || x > x1)) continue;
      bed.h[i] += (bed.rest[i] - bed.h[i]) * k;
    }
  };
  S.moundInfo = function () {
    let best = -1e9, bx = 0;
    for (let i = 0; i < BED_N; i++) {
      const v = bed.h[i] - bed.rest[i];
      if (v > best) { best = v; bx = BED_X0 + i * BED_DX; }
    }
    return { height: best, x: bx };
  };

  // ------------------------------------------------------------ assets ----
  S.load = async function () {
    const names = ['room.jpg', 'room_mask.png', 'bedding.jpg', 'bedtop.jpg', 'chips.png', 'house.png',
      'bowl.png', 'bottle.png', 'wood.jpg', 'hamster.webp', 'hamster_rim.webp'];
    const imgs = await Promise.all(names.map((n) => G.loadImage('assets/' + n)));
    const I = S.img = {};
    names.forEach((n, i) => { I[n.split('.')[0]] = imgs[i]; });
    // room with the window glass cut out (sky drawn behind it)
    const rc = G.makeCanvas(I.room.width, I.room.height);
    const rx = rc.getContext('2d');
    rx.drawImage(I.room, 0, 0);
    rx.globalCompositeOperation = 'destination-out';
    rx.drawImage(I.room_mask, 0, 0);
    S.roomCanvas = rc;
    S.buildWheel();
    S.buildSkyline();
    S.stars = [];
    for (let i = 0; i < 90; i++) {
      S.stars.push({ x: G.rand(L.window.x0, L.window.x1), y: G.rand(L.window.y0, 470), r: G.rand(0.8, 2.2), p: G.rand(0, 6.3), f: G.rand(0.6, 2.2) });
    }
    S.clouds = [];
    for (let i = 0; i < 5; i++) {
      const blobs = [];
      const n = 6 + (Math.random() * 5 | 0);
      for (let j = 0; j < n; j++) blobs.push({ dx: G.rand(-90, 90), dy: G.rand(-18, 14), r: G.rand(26, 52) });
      S.clouds.push({ x: G.rand(L.window.x0 - 150, L.window.x1 + 150), y: G.rand(60, 330), v: G.rand(4, 9), s: G.rand(0.7, 1.3), blobs });
    }
    S.motes = [];
    for (let i = 0; i < 60; i++) S.motes.push({ x: G.rand(0, 1), y: G.rand(0, 1), p: G.rand(0, 6.3), s: G.rand(0.6, 1.8) });
  };

  S.patterns = function (ctx) {
    if (S._pat && S._patCtx === ctx) return S._pat;
    const P = {};
    const mk = (img, sc) => {
      const p = ctx.createPattern(img, 'repeat');
      if (p.setTransform) p.setTransform(new DOMMatrix().scaleSelf(sc, sc));
      return p;
    };
    P.bed = mk(S.img.bedding, 0.55);
    P.bedtop = mk(S.img.bedtop, 0.45);
    P.wood = mk(S.img.wood, 0.7);
    S._pat = P; S._patCtx = ctx;
    return P;
  };

  // ------------------------------------------------------------- wheel ----
  const PLASTIC = [178, 222, 206];
  S.buildWheel = function () {
    const W = L.wheel;
    const sc = 2, pad = 6;
    const size = (W.R + pad) * 2 * sc;
    const c = G.makeCanvas(size, size);
    const x = c.getContext('2d');
    x.translate(size / 2, size / 2);
    x.scale(sc, sc);
    const R = W.R;
    // disk body
    let g = x.createRadialGradient(-R * 0.25, -R * 0.3, R * 0.1, 0, 0, R);
    g.addColorStop(0, 'rgb(205,236,224)');
    g.addColorStop(0.7, 'rgb(176,220,204)');
    g.addColorStop(1, 'rgb(146,196,180)');
    x.fillStyle = g;
    x.beginPath(); x.arc(0, 0, R, 0, G.TAU); x.fill();
    // raised outer ring
    x.lineWidth = 16;
    x.strokeStyle = 'rgba(255,255,255,0.16)';
    x.beginPath(); x.arc(0, 0, R - 14, 0, G.TAU); x.stroke();
    x.lineWidth = 3;
    x.strokeStyle = 'rgba(60,110,95,0.25)';
    x.beginPath(); x.arc(0, 0, R - 24, 0, G.TAU); x.stroke();
    // fine radial ribs
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * G.TAU;
      x.strokeStyle = i % 2 ? 'rgba(255,255,255,0.10)' : 'rgba(40,90,75,0.10)';
      x.lineWidth = 2;
      x.beginPath();
      x.moveTo(Math.cos(a) * 60, Math.sin(a) * 60);
      x.lineTo(Math.cos(a) * (R - 30), Math.sin(a) * (R - 30));
      x.stroke();
    }
    // ventilation slots (see-through)
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * G.TAU + 0.2;
      x.save();
      x.rotate(a);
      x.fillStyle = 'rgba(18,28,36,0.62)';
      x.beginPath();
      x.ellipse(R * 0.56, 0, R * 0.24, R * 0.075, 0, 0, G.TAU);
      x.fill();
      x.strokeStyle = 'rgba(255,255,255,0.35)';
      x.lineWidth = 2.5;
      x.beginPath();
      x.ellipse(R * 0.56, 1.5, R * 0.24, R * 0.075, 0, 0.1, Math.PI - 0.1);
      x.stroke();
      // small round holes between slots
      x.rotate(Math.PI / 8);
      x.fillStyle = 'rgba(18,28,36,0.55)';
      x.beginPath(); x.arc(R * 0.78, 0, 9, 0, G.TAU); x.fill();
      x.restore();
    }
    // hub
    g = x.createRadialGradient(-6, -6, 2, 0, 0, 34);
    g.addColorStop(0, 'rgb(245,250,248)');
    g.addColorStop(1, 'rgb(150,196,182)');
    x.fillStyle = g;
    x.beginPath(); x.arc(0, 0, 34, 0, G.TAU); x.fill();
    g = x.createRadialGradient(-3, -3, 1, 0, 0, 12);
    g.addColorStop(0, '#fff'); g.addColorStop(1, '#9aa3a8');
    x.fillStyle = g;
    x.beginPath(); x.arc(0, 0, 12, 0, G.TAU); x.fill();
    S.wheelSharp = c;
    // rotational blur version (average over one slot period)
    const b = G.makeCanvas(size, size);
    const bx = b.getContext('2d');
    const n = 40;
    for (let i = 0; i < n; i++) {
      bx.globalAlpha = 1 / (i + 1);
      bx.save();
      bx.translate(size / 2, size / 2);
      bx.rotate(i / n * (G.TAU / 8));
      bx.drawImage(c, -size / 2, -size / 2);
      bx.restore();
    }
    S.wheelBlur = b;
    S.wheelScale = sc;
  };

  S.drawWheelBack = function (ctx, w) {
    const W = L.wheel;
    const cx = W.cx, cyB = W.cy - W.dz, cyF = W.cy + W.dz, R = W.R;
    // stand: post + base plate behind the wheel
    const baseY = S.yB(cx) + 14;
    ctx.fillStyle = 'rgb(140,190,174)';
    ctx.fillRect(cx - 15, cyB, 30, baseY - cyB);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(cx - 12, cyB, 7, baseY - cyB);
    ctx.fillStyle = 'rgb(150,198,182)';
    ctx.beginPath(); ctx.ellipse(cx, baseY, 120, 16, 0, 0, G.TAU); ctx.fill();
    // back plate (rotating)
    const img = S.wheelSharp, sz = img.width / S.wheelScale;
    const blur = G.smooth(0.18, 0.75, Math.abs(w.omega) / w.omegaMax);
    ctx.save();
    ctx.translate(cx, cyB);
    ctx.save();
    ctx.rotate(w.angle);
    if (blur < 0.98) {
      ctx.globalAlpha = 1;
      ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
    }
    if (blur > 0.02) {
      ctx.globalAlpha = blur;
      ctx.drawImage(S.wheelBlur, -sz / 2, -sz / 2, sz, sz);
    }
    ctx.restore();
    ctx.restore();
    ctx.globalAlpha = 1;
    // top crescent: outer surface of the drum seen from above
    ctx.beginPath();
    ctx.arc(cx, cyB, R, Math.PI, G.TAU, false);
    ctx.arc(cx, cyF, R, G.TAU, Math.PI, true);
    ctx.closePath();
    let g = ctx.createLinearGradient(0, cyB - R, 0, cyB - R + 60);
    g.addColorStop(0, 'rgb(214,242,232)');
    g.addColorStop(1, 'rgb(160,206,190)');
    ctx.fillStyle = g;
    ctx.fill();
    // bottom crescent: inside running track
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cyF, R - 6, 0, Math.PI, false);
    ctx.arc(cx, cyB, R - 6, Math.PI, 0, true);
    ctx.closePath();
    g = ctx.createLinearGradient(0, cyB + R - 40, 0, cyF + R);
    g.addColorStop(0, 'rgb(120,170,155)');
    g.addColorStop(1, 'rgb(158,205,190)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.clip();
    // tread ridges, moving with the drum
    const sp = Math.abs(w.omega) / w.omegaMax;
    const n = 90;
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgba(70,120,105,${0.55 * (1 - G.smooth(0.25, 0.8, sp))})`;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = w.angle + i / n * G.TAU;
      const aa = ((a % G.TAU) + G.TAU) % G.TAU;
      if (aa < 0.05 || aa > Math.PI - 0.05) continue;
      const px = cx + Math.cos(aa) * (R - 6);
      ctx.moveTo(px, cyB + Math.sin(aa) * (R - 6));
      ctx.lineTo(px, cyF + Math.sin(aa) * (R - 6));
    }
    ctx.stroke();
    // loose shavings riding in the drum
    if (w.chips) {
      for (const ch of w.chips) {
        const aa = (((w.angle + ch.a) % G.TAU) + G.TAU) % G.TAU;
        if (aa < 0.15 || aa > Math.PI - 0.15) continue;
        const px = cx + Math.cos(aa) * (R - 9);
        const py = W.cy + ch.z + Math.sin(aa) * (R - 9);
        S.drawChip(ctx, ch.k, px, py, aa + ch.r, ch.s);
      }
    }
    ctx.restore();
    // shading where track meets the back plate
    ctx.strokeStyle = 'rgba(30,60,50,0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cyB, R - 6, 0.08, Math.PI - 0.08); ctx.stroke();
  };

  S.drawWheelFront = function (ctx, w) {
    const W = L.wheel;
    const cx = W.cx, cyF = W.cy + W.dz, R = W.R;
    ctx.lineWidth = 13;
    ctx.strokeStyle = 'rgb(158,208,192)';
    ctx.beginPath(); ctx.arc(cx, cyF, R - 1, 0, G.TAU); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.arc(cx, cyF, R - 5, Math.PI * 1.05, Math.PI * 1.55); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(cx, cyF, R - 5, Math.PI * 0.15, Math.PI * 0.4); ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(40,80,70,0.35)';
    ctx.beginPath(); ctx.arc(cx, cyF, R + 5, 0, G.TAU); ctx.stroke();
  };

  // ------------------------------------------------------------- chips ----
  S.drawChip = function (ctx, k, x, y, rot, s) {
    const img = S.img.chips;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    const sz = 48 * s;
    ctx.drawImage(img, k * 48, 0, 48, 48, -sz / 2, -sz / 2, sz, sz);
    ctx.restore();
  };

  // ----------------------------------------------------------- bedding ----
  S.drawBedTop = function (ctx) {
    const P = S.patterns(ctx);
    const x0 = L.tank.x0, x1 = L.tank.x1;
    ctx.beginPath();
    ctx.moveTo(x0, S.yB(x0));
    for (let x = x0; x <= x1; x += 8) ctx.lineTo(x, S.yB(x));
    for (let x = x1; x >= x0; x -= 8) ctx.lineTo(x, S.yF(x));
    ctx.closePath();
    ctx.fillStyle = P.bedtop;
    ctx.fill();
    ctx.fillStyle = 'rgba(255,246,226,0.22)';
    ctx.fill();
    // soft shadow at the back glass
    ctx.strokeStyle = 'rgba(60,45,25,0.25)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let x = x0; x <= x1; x += 8) (x === x0 ? ctx.moveTo : ctx.lineTo).call(ctx, x, S.yB(x) + 3);
    ctx.stroke();
    for (const e of bed.edgeBack) S.drawChip(ctx, e.k, e.x, S.yB(e.x) + e.dy, e.r, e.s);
  };

  S.drawBedFront = function (ctx) {
    const P = S.patterns(ctx);
    const x0 = L.tank.x0, x1 = L.tank.x1, yb = L.tank.bottom;
    ctx.beginPath();
    ctx.moveTo(x0, yb);
    for (let x = x0; x <= x1; x += 8) ctx.lineTo(x, S.yF(x));
    ctx.lineTo(x1, yb);
    ctx.closePath();
    ctx.fillStyle = P.bed;
    ctx.fill();
    // seen through the front glass: a soft haze, darker toward the bottom
    ctx.fillStyle = 'rgba(232,220,196,0.20)';
    ctx.fill();
    const g = ctx.createLinearGradient(0, 760, 0, yb);
    g.addColorStop(0, 'rgba(40,28,10,0.0)');
    g.addColorStop(0.45, 'rgba(40,28,10,0.14)');
    g.addColorStop(1, 'rgba(30,20,8,0.45)');
    ctx.fillStyle = g;
    ctx.fill();
    // edge highlight
    ctx.strokeStyle = 'rgba(255,240,210,0.30)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = x0; x <= x1; x += 8) (x === x0 ? ctx.moveTo : ctx.lineTo).call(ctx, x, S.yF(x) + 2);
    ctx.stroke();
    for (const e of bed.edge) S.drawChip(ctx, e.k, e.x, S.yF(e.x) + e.dy, e.r, e.s);
  };

  // ------------------------------------------------------------- props ----
  S.drawHouse = function (ctx) {
    const H = L.house;
    const by = S.yM(H.x + H.w / 2) + 14;
    ctx.drawImage(S.img.house, H.x, by - H.h, H.w, H.h);
    return by;
  };
  S.houseBase = () => S.yM(L.house.x + L.house.w / 2) + 14;
  // door arch path (for clipping the hamster when she is in the doorway)
  S.doorPath = function (ctx) {
    const H = L.house;
    const by = S.houseBase();
    const top = by - H.h + H.doorTop;
    ctx.beginPath();
    ctx.moveTo(H.doorX - H.doorHalf + 5, by);
    ctx.lineTo(H.doorX - H.doorHalf + 5, top);
    ctx.arc(H.doorX, top, H.doorHalf - 5, Math.PI, G.TAU);
    ctx.lineTo(H.doorX + H.doorHalf - 5, by);
    ctx.closePath();
  };

  S.drawBowl = function (ctx, jiggle) {
    const B = L.bowl;
    const by = S.yF(B.x + B.w / 2) + 2;
    ctx.save();
    ctx.translate(B.x + B.w / 2, by);
    if (jiggle) ctx.rotate(Math.sin(jiggle * 40) * 0.03 * jiggle);
    ctx.fillStyle = 'rgba(30,20,10,0.25)';
    ctx.beginPath(); ctx.ellipse(0, -2, B.w * 0.46, 10, 0, 0, G.TAU); ctx.fill();
    ctx.drawImage(S.img.bowl, -B.w / 2, -B.h, B.w, B.h);
    ctx.restore();
  };
  S.bowlTop = () => S.yF(L.bowl.x + L.bowl.w / 2) + 2 - L.bowl.h + 40;

  S.bottleTipY = () => S.yM(L.bottle.tipX) - 178;
  S.drawBottle = function (ctx, wobble) {
    const B = L.bottle;
    const tipY = S.bottleTipY();
    const x = B.tipX - B.tipOX, y = tipY - B.tipOY;
    // wire holder from the top rim
    ctx.strokeStyle = 'rgba(190,195,200,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 30, L.tank.top + 4); ctx.lineTo(x + 30, y + 60);
    ctx.moveTo(x + 80, L.tank.top + 4); ctx.lineTo(x + 80, y + 60);
    ctx.stroke();
    ctx.save();
    ctx.translate(B.tipX, y + 40);
    ctx.rotate(Math.sin(wobble * 30) * 0.02 * wobble);
    ctx.translate(-B.tipX, -(y + 40));
    ctx.drawImage(S.img.bottle, x, y, B.w, B.h);
    // holder bands
    ctx.strokeStyle = 'rgba(200,205,210,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x + 55, y + 60, 46, 6, 0, 0, Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x + 55, y + 200, 46, 6, 0, 0, Math.PI); ctx.stroke();
    ctx.restore();
  };

  // -------------------------------------------------------- sky / room ----
  // sky time: 0 night, 1 dawn, 2 day, 3 evening (cyclic)
  const SKY_TOP = [[10, 16, 42], [70, 78, 140], [96, 160, 222], [64, 70, 130]];
  const SKY_MID = [[18, 28, 66], [196, 140, 170], [150, 196, 236], [230, 140, 110]];
  const SKY_LOW = [[30, 44, 86], [255, 178, 120], [206, 230, 246], [250, 170, 90]];
  const SIL = [[10, 14, 30], [56, 50, 80], [92, 122, 98], [60, 44, 60]];
  S.nightness = (t) => { const a = ((t % 4) + 4) % 4; return a < 1 ? 1 - G.smooth(0.15, 0.95, a) : a > 3 ? G.smooth(3.05, 3.85, a) : 0; };
  S.dayness = (t) => { const a = ((t % 4) + 4) % 4; return a < 1 ? G.smooth(0.4, 1.0, a) : a < 3 ? 1 - G.smooth(2.6, 3.2, a) * 0.5 : 0.5 * (1 - G.smooth(3.0, 3.7, a)); };

  S.buildSkyline = function () {
    // rooftops and a tree, seen low in the window
    const pts = [];
    const W = L.window;
    let x = W.x0 - 20;
    const base = W.y1 + 5;
    pts.push([x, base]);
    while (x < W.x1 + 20) {
      const kind = Math.random();
      if (kind < 0.45) {        // pitched roof
        const w = G.rand(120, 200), h = G.rand(60, 110);
        pts.push([x, base - h * 0.55], [x + w / 2, base - h], [x + w, base - h * 0.55]);
        x += w;
      } else if (kind < 0.7) {  // flat block
        const w = G.rand(80, 140), h = G.rand(50, 90);
        pts.push([x, base - h], [x + w, base - h]);
        x += w;
      } else {                   // tree crown
        const w = G.rand(110, 170), h = G.rand(120, 170);
        for (let i = 0; i <= 10; i++) {
          const a = Math.PI + i / 10 * Math.PI;
          pts.push([x + w / 2 + Math.cos(a) * w / 2, base - h * 0.45 + Math.sin(a) * h * 0.55 + G.rand(-8, 8)]);
        }
        x += w;
      }
    }
    pts.push([x, base]);
    S.skyline = pts;
    S.litWindows = [];
    for (let i = 0; i < 10; i++) S.litWindows.push({ x: G.rand(W.x0, W.x1), y: G.rand(W.y1 - 60, W.y1 - 15), on: Math.random() < 0.6 });
  };

  S.drawSky = function (ctx, t, time, fx) {
    const W = L.window;
    const top = G.keyColor(SKY_TOP, t), mid = G.keyColor(SKY_MID, t), low = G.keyColor(SKY_LOW, t);
    const g = ctx.createLinearGradient(0, W.y0, 0, W.y1);
    g.addColorStop(0, G.rgb(top));
    g.addColorStop(0.6, G.rgb(mid));
    g.addColorStop(1, G.rgb(low));
    ctx.fillStyle = g;
    ctx.fillRect(W.x0 - 10, W.y0 - 10, W.x1 - W.x0 + 20, W.y1 - W.y0 + 20);
    const night = S.nightness(t);
    // stars
    if (night > 0.02) {
      for (const s of S.stars) {
        const a = night * (0.55 + 0.45 * Math.sin(time * s.f + s.p));
        ctx.fillStyle = `rgba(255,250,235,${a})`;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, G.TAU); ctx.fill();
      }
    }
    const a = ((t % 4) + 4) % 4;
    // moon: rises in the evening, drifts across the night, sinks at dawn
    const moonA = a < 1.3 ? 1 - G.smooth(0.6, 1.3, a) : a > 3.3 ? G.smooth(3.3, 3.9, a) : 0;
    if (moonA > 0.01) {
      let mx, my;
      if (a < 2) { const mp = a / 1.3; mx = G.lerp(560, 880, mp); my = G.lerp(150, 120, mp) + Math.max(0, a - 0.7) * 140; }
      else { const q = G.smooth(3.3, 4.0, a); mx = G.lerp(470, 560, q); my = G.lerp(420, 150, q); }
      const halo = ctx.createRadialGradient(mx, my, 10, mx, my, 150);
      halo.addColorStop(0, `rgba(230,236,255,${0.35 * moonA})`);
      halo.addColorStop(1, 'rgba(230,236,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(mx, my, 150, 0, G.TAU); ctx.fill();
      const mg = ctx.createRadialGradient(mx - 10, my - 10, 4, mx, my, 40);
      mg.addColorStop(0, `rgba(255,253,240,${moonA})`);
      mg.addColorStop(1, `rgba(228,226,210,${moonA})`);
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(mx, my, 38, 0, G.TAU); ctx.fill();
      ctx.fillStyle = `rgba(170,170,160,${0.28 * moonA})`;
      [[-12, -8, 9], [10, 6, 7], [-4, 14, 6], [14, -14, 5]].forEach(([dx, dy, r]) => {
        ctx.beginPath(); ctx.arc(mx + dx, my + dy, r, 0, G.TAU); ctx.fill();
      });
    }
    // sun: rises at the lower right during dawn, high by day, sinks at evening
    let sunA = 0, sx = 0, sy = 0;
    if (a > 0.75 && a < 3.2) {
      sunA = G.smooth(0.75, 1.3, a) * (1 - G.smooth(2.9, 3.2, a));
      if (a < 2) { const p = G.smooth(0.75, 2.0, a); sx = G.lerp(1080, 900, p); sy = G.lerp(560, 140, p); }
      else { const p = G.smooth(2.0, 3.2, a); sx = G.lerp(900, 420, p); sy = G.lerp(140, 580, p); }
      const warm = 1 - G.smooth(1.2, 1.9, a) + G.smooth(2.5, 3.0, a);
      const col = G.mixColor([255, 250, 225], [255, 170, 90], G.clamp(warm, 0, 1));
      const halo = ctx.createRadialGradient(sx, sy, 10, sx, sy, 260);
      halo.addColorStop(0, G.rgb(col, 0.55 * sunA));
      halo.addColorStop(1, G.rgb(col, 0));
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(sx, sy, 260, 0, G.TAU); ctx.fill();
      ctx.fillStyle = G.rgb(G.mixColor(col, [255, 255, 255], 0.5), sunA);
      ctx.beginPath(); ctx.arc(sx, sy, 44, 0, G.TAU); ctx.fill();
    }
    S.sunPos = [sx, sy, sunA];
    // clouds
    const cc = G.mixColor(G.mixColor(mid, [255, 255, 255], 0.35), top, 0.25);
    for (const c of S.clouds) {
      c.x += c.v * (fx.dt || 0);
      if (c.x > W.x1 + 200) c.x = W.x0 - 200;
      for (const b of c.blobs) {
        const r = b.r * c.s;
        const gg = ctx.createRadialGradient(c.x + b.dx * c.s, c.y + b.dy * c.s, r * 0.2, c.x + b.dx * c.s, c.y + b.dy * c.s, r);
        gg.addColorStop(0, G.rgb(cc, 0.35 + 0.3 * (1 - night)));
        gg.addColorStop(1, G.rgb(cc, 0));
        ctx.fillStyle = gg;
        ctx.beginPath(); ctx.arc(c.x + b.dx * c.s, c.y + b.dy * c.s, r, 0, G.TAU); ctx.fill();
      }
    }
    // shooting stars / birds (effects passed in)
    if (fx.meteor) {
      const m = fx.meteor;
      const p = m.t / m.dur;
      const hx = G.lerp(m.x0, m.x1, p), hy = G.lerp(m.y0, m.y1, p);
      const tx = G.lerp(m.x0, m.x1, Math.max(0, p - 0.25)), ty = G.lerp(m.y0, m.y1, Math.max(0, p - 0.25));
      const lg = ctx.createLinearGradient(tx, ty, hx, hy);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(1, `rgba(255,255,240,${0.95 * (1 - p * 0.6)})`);
      ctx.strokeStyle = lg; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    if (fx.bird) {
      const b = fx.bird;
      const p = b.t / b.dur;
      const bx = G.lerp(b.x0, b.x1, p), by = b.y + Math.sin(p * 9) * 12;
      const flap = Math.sin(b.t * 18);
      ctx.strokeStyle = G.rgb(G.keyColor(SIL, t), 0.9);
      ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx - 18, by - 8 * flap); ctx.quadraticCurveTo(bx - 8, by - 10 * flap - 4, bx, by);
      ctx.quadraticCurveTo(bx + 8, by - 10 * flap - 4, bx + 18, by - 8 * flap);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
    // skyline
    ctx.fillStyle = G.rgb(G.keyColor(SIL, t));
    ctx.beginPath();
    S.skyline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineTo(W.x1 + 30, W.y1 + 30); ctx.lineTo(W.x0 - 30, W.y1 + 30);
    ctx.closePath();
    ctx.fill();
    if (night > 0.3) {
      for (const w of S.litWindows) {
        if (!w.on) continue;
        ctx.fillStyle = `rgba(255,214,140,${0.7 * night})`;
        ctx.fillRect(w.x, w.y, 9, 12);
      }
    }
  };

  S.drawTank = function (ctx, view) {
    const T = L.tank;
    // back glass tint inside the tank
    ctx.fillStyle = 'rgba(190,220,230,0.07)';
    ctx.fillRect(T.x0, T.top, T.x1 - T.x0, T.bottom - T.top);
  };

  S.drawTankFront = function (ctx, view, time) {
    const T = L.tank;
    const P = S.patterns(ctx);
    // desk
    ctx.fillStyle = P.wood;
    ctx.fillRect(view.x0, T.bottom, view.x1 - view.x0, view.y1 - T.bottom + 10);
    let g = ctx.createLinearGradient(0, T.bottom, 0, T.bottom + 80);
    g.addColorStop(0, 'rgba(0,0,0,0.35)');
    g.addColorStop(0.15, 'rgba(0,0,0,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0.2)');
    ctx.fillStyle = g;
    ctx.fillRect(view.x0, T.bottom, view.x1 - view.x0, view.y1 - T.bottom + 10);
    // glass reflections
    ctx.save();
    ctx.beginPath(); ctx.rect(T.x0, T.top, T.x1 - T.x0, T.bottom - T.top); ctx.clip();
    const sh = Math.sin(time * 0.05) * 30;
    ctx.globalCompositeOperation = 'lighter';
    g = ctx.createLinearGradient(260 + sh, 0, 520 + sh, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.045)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(300 + sh, T.top); ctx.lineTo(420 + sh, T.top); ctx.lineTo(240 + sh, T.bottom); ctx.lineTo(120 + sh, T.bottom);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(470 + sh, T.top); ctx.lineTo(500 + sh, T.top); ctx.lineTo(320 + sh, T.bottom); ctx.lineTo(290 + sh, T.bottom);
    ctx.fill();
    ctx.restore();
    // frame: corner posts + top and bottom rims
    ctx.fillStyle = 'rgba(205,225,232,0.18)';
    ctx.fillRect(T.x0 - 6, T.top, 12, T.bottom - T.top);
    ctx.fillRect(T.x1 - 6, T.top, 12, T.bottom - T.top);
    ctx.fillStyle = 'rgb(46,52,58)';
    ctx.fillRect(T.x0 - 10, T.bottom - 4, T.x1 - T.x0 + 20, 16);
    ctx.fillRect(T.x0 - 10, T.top - 10, T.x1 - T.x0 + 20, 14);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(T.x0 - 10, T.top - 10, T.x1 - T.x0 + 20, 3);
    // mesh lid
    ctx.strokeStyle = 'rgba(50,56,62,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = T.x0; x < T.x1; x += 9) { ctx.moveTo(x, T.top - 26); ctx.lineTo(x + 6, T.top - 10); }
    ctx.stroke();
    ctx.fillStyle = 'rgb(56,62,68)';
    ctx.fillRect(T.x0 - 12, T.top - 30, T.x1 - T.x0 + 24, 6);
  };

  // ---------------------------------------------------------- lighting ----
  // Lighting is applied with 'source-atop' so it only touches what is already drawn;
  // the sky is composited behind afterwards ('destination-over') and stays luminous.
  const DARK_C = [[8, 14, 44], [96, 52, 82], [70, 60, 50], [120, 58, 40]];
  const DARK_A = [0.52, 0.22, 0.03, 0.24];
  S.darkAmount = (t) => {
    const n = 4, i = Math.floor(((t % n) + n) % n), f = (((t % n) + n) % n) - i;
    return G.lerp(DARK_A[i], DARK_A[(i + 1) % n], G.easeInOut(f));
  };
  S.ambient = (t) => {
    const a = S.darkAmount(t), c = G.keyColor(DARK_C, t);
    return [255 * (1 - a) + c[0] * a, 255 * (1 - a) + c[1] * a, 255 * (1 - a) + c[2] * a];
  };

  S.drawLighting = function (ctx, view, t, time, extra) {
    const a = ((t % 4) + 4) % 4;
    const dk = S.darkAmount(t), dc = G.keyColor(DARK_C, t);
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const g = ctx.createRadialGradient(780, 420, 120, 780, 560, 1200);
    g.addColorStop(0, G.rgb(dc, Math.min(0.95, dk * 0.92)));
    g.addColorStop(1, G.rgb(dc, Math.min(0.95, dk * 1.12 + 0.06)));
    ctx.fillStyle = g;
    ctx.fillRect(view.x0 - 10, view.y0 - 10, view.x1 - view.x0 + 20, view.y1 - view.y0 + 20);
    const night = S.nightness(t);
    // moonlight falling through the window onto the cage
    if (night > 0.02) {
      const mg = ctx.createLinearGradient(0, 300, 0, 950);
      mg.addColorStop(0, `rgba(150,170,235,${0.16 * night})`);
      mg.addColorStop(1, 'rgba(150,170,235,0.03)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.moveTo(560, 300); ctx.lineTo(980, 300); ctx.lineTo(1380, 950); ctx.lineTo(760, 950);
      ctx.fill();
    }
    // night lamp on the shelf
    const lampOn = G.clamp(night * 1.2, 0, 1);
    if (lampOn > 0.02) {
      const lg = ctx.createRadialGradient(L.lamp.x, L.lamp.y - 20, 5, L.lamp.x, L.lamp.y, 560);
      lg.addColorStop(0, `rgba(255,214,150,${0.85 * lampOn})`);
      lg.addColorStop(0.08, `rgba(255,190,120,${0.40 * lampOn})`);
      lg.addColorStop(0.5, `rgba(255,170,100,${0.10 * lampOn})`);
      lg.addColorStop(1, 'rgba(255,160,80,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(L.lamp.x - 560, L.lamp.y - 560, 1120, 1120);
    }
    // dawn / morning sunbeam
    const sunA = S.sunPos ? S.sunPos[2] : 0;
    S.beam = null;
    if (sunA > 0.02) {
      const warm = a < 2 ? 1 - G.smooth(1.2, 1.9, a) : G.smooth(2.4, 3.0, a);
      const col = G.mixColor([255, 238, 196], [255, 176, 112], warm);
      const sx = S.sunPos[0];
      const shift = (sx - 900) * 0.9;
      const bg = ctx.createLinearGradient(0, 250, 0, 950);
      bg.addColorStop(0, G.rgb(col, 0.30 * sunA));
      bg.addColorStop(1, G.rgb(col, 0.10 * sunA));
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(500 + shift * 0.3, 250); ctx.lineTo(1080 + shift * 0.3, 250);
      ctx.lineTo(1450 - shift, 950); ctx.lineTo(820 - shift, 950);
      ctx.fill();
      S.beam = { shift, col, sunA };
    }
    // dawn glow from the window
    const dawn = a > 0.5 && a < 1.6 ? Math.sin(G.clamp((a - 0.5) / 1.1, 0, 1) * Math.PI) : 0;
    if (dawn > 0.01) {
      const dg = ctx.createRadialGradient(1000, 520, 40, 1000, 520, 900);
      dg.addColorStop(0, `rgba(255,160,130,${0.26 * dawn})`);
      dg.addColorStop(1, 'rgba(255,160,130,0)');
      ctx.fillStyle = dg;
      ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
    }
    ctx.restore();
  };

  // dust motes floating in the sunbeam (drawn over everything)
  S.drawMotes = function (ctx, time, dt) {
    const b = S.beam;
    if (!b) return;
    for (const m of S.motes) {
      m.y -= 0.004 * dt * m.s;
      if (m.y < 0) m.y += 1;
      const yy = 260 + m.y * 680;
      const p = (yy - 250) / 700;
      const xl = G.lerp(500 + b.shift * 0.3, 820 - b.shift, p), xr = G.lerp(1080 + b.shift * 0.3, 1450 - b.shift, p);
      const xx = G.lerp(xl, xr, m.x) + Math.sin(time * 0.4 + m.p) * 14;
      ctx.fillStyle = G.rgb(b.col, 0.45 * b.sunA * (0.5 + 0.5 * Math.sin(time * 1.3 + m.p)));
      ctx.beginPath(); ctx.arc(xx, yy, 1.8 * m.s, 0, G.TAU); ctx.fill();
    }
  };

  // the sky is rendered into its own canvas, then put behind the room
  S.renderSkyCanvas = function (scale, t, time, fx) {
    const W = L.window;
    const w = Math.ceil((W.x1 - W.x0) * scale), h = Math.ceil((W.y1 - W.y0) * scale);
    if (!S.skyCanvas || S.skyCanvas.width !== w || S.skyCanvas.height !== h) S.skyCanvas = G.makeCanvas(w, h);
    const c = S.skyCanvas.getContext('2d');
    c.setTransform(scale, 0, 0, scale, -W.x0 * scale, -W.y0 * scale);
    S.drawSky(c, t, time, fx);
    return S.skyCanvas;
  };

  // colour of the light behind the hamster (for her rim light)
  S.rimLight = function (t) {
    const a = ((t % 4) + 4) % 4;
    const night = S.nightness(t);
    const sun = S.sunPos ? S.sunPos[2] : 0;
    const warm = a < 2 ? 1 - G.smooth(1.2, 1.9, a) : G.smooth(2.4, 3.0, a);
    return {
      cool: 0.55 * night,
      warm: 0.75 * sun * (0.5 + 0.5 * warm),
    };
  };
})(window.G);
