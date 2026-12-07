// Scene art generator (child's room + glass tank + props). Executed inside gen.html by run_gen.mjs.
// Design space is 1600 x 1000; images are rendered at S x for crispness.
const S = 1.5;
const R = (a) => FurGen.mulberry32(a);
function cv(w, h) { const c = document.createElement('canvas'); c.width = Math.round(w * S); c.height = Math.round(h * S); const x = c.getContext('2d'); x.scale(S, S); return [c, x]; }
const rgba = (r, g, b, a) => 'rgba(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ',' + (a == null ? 1 : a) + ')';
function noiseCanvas(w, h, seed, amp, scale) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  const img = x.createImageData(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let v = 0, a = 1, f = 1 / scale, s = 0;
    for (let o = 0; o < 4; o++) { v += FurGen.noise3(i * f, j * f, o * 7.3, seed) * a; s += a; a *= 0.5; f *= 2; }
    v = v / s;
    const k = (j * w + i) * 4; const g = 128 + v * amp * 127;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = g; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0); return c;
}

// ---------------- room ----------------
function drawRoom() {
  const [c, x] = cv(1600, 1000);
  const rnd = R(21);
  // wall
  let g = x.createLinearGradient(0, 0, 0, 1000);
  g.addColorStop(0, '#e9ddc8'); g.addColorStop(0.5, '#f1e7d6'); g.addColorStop(1, '#e6dac5');
  x.fillStyle = g; x.fillRect(0, 0, 1600, 1000);
  // wallpaper: tiny sprigs pattern
  for (let j = 0; j < 30; j++) for (let i = 0; i < 46; i++) {
    const px = i * 36 + (j % 2) * 18 + 6, py = j * 36 + 10;
    const col = (i + j) % 3 === 0 ? [214, 170, 170] : (i + j) % 3 === 1 ? [168, 196, 178] : [204, 190, 150];
    x.fillStyle = rgba(col[0], col[1], col[2], 0.35);
    x.beginPath(); x.ellipse(px, py, 3.2, 2.2, 0.6, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.ellipse(px + 4, py - 3, 2.6, 1.8, -0.5, 0, Math.PI * 2); x.fill();
    x.strokeStyle = rgba(150, 165, 140, 0.25); x.lineWidth = 0.8; x.beginPath(); x.moveTo(px - 3, py + 5); x.quadraticCurveTo(px, py + 1, px + 2, py - 1); x.stroke();
  }
  // subtle paper texture
  const n = noiseCanvas(400, 250, 3, 0.5, 30);
  x.globalAlpha = 0.08; x.globalCompositeOperation = 'overlay'; x.drawImage(n, 0, 0, 1600, 1000); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;

  // ----- window (pane area left transparent)
  const wx0 = 990, wy0 = 46, wx1 = 1430, wy1 = 452;
  // reveal shadow
  x.fillStyle = 'rgba(120,100,80,0.18)'; x.fillRect(wx0 - 14, wy0 - 10, wx1 - wx0 + 28, wy1 - wy0 + 30);
  // frame
  const frame = (fx, fy, fw, fh, t) => {
    g = x.createLinearGradient(fx, fy, fx + t, fy + t);
    g.addColorStop(0, '#fbfaf6'); g.addColorStop(1, '#e4e0d8');
    x.fillStyle = g; x.fillRect(fx, fy, fw, fh);
  };
  frame(wx0 - 18, wy0 - 18, wx1 - wx0 + 36, wy1 - wy0 + 36, 18);
  x.clearRect(wx0, wy0, wx1 - wx0, wy1 - wy0);
  // muntins
  x.fillStyle = '#f4f2ec';
  x.fillRect((wx0 + wx1) / 2 - 7, wy0, 14, wy1 - wy0);
  x.fillRect(wx0, (wy0 + wy1) / 2 - 6, wx1 - wx0, 12);
  x.fillStyle = 'rgba(0,0,0,0.08)';
  x.fillRect((wx0 + wx1) / 2 + 5, wy0, 3, wy1 - wy0); x.fillRect(wx0, (wy0 + wy1) / 2 + 5, wx1 - wx0, 3);
  // inner frame shadow
  x.strokeStyle = 'rgba(90,80,70,0.25)'; x.lineWidth = 3; x.strokeRect(wx0 + 1.5, wy0 + 1.5, wx1 - wx0 - 3, wy1 - wy0 - 3);
  // sill
  g = x.createLinearGradient(0, wy1 + 14, 0, wy1 + 40); g.addColorStop(0, '#fffdf8'); g.addColorStop(1, '#d9d3c8');
  x.fillStyle = g; x.fillRect(wx0 - 40, wy1 + 14, wx1 - wx0 + 80, 24);
  x.fillStyle = 'rgba(80,60,40,0.2)'; x.fillRect(wx0 - 40, wy1 + 38, wx1 - wx0 + 80, 8);

  // ----- curtains
  function curtain(cx0, cx1, flip) {
    const top = 22, bot = 520;
    for (let i = 0; i < 2; i++) {
      x.save();
      x.beginPath();
      x.moveTo(cx0, top);
      x.lineTo(cx1, top);
      const waist = flip ? cx1 - (cx1 - cx0) * 0.25 : cx0 + (cx1 - cx0) * 0.25;
      x.quadraticCurveTo(flip ? cx1 - 20 : cx0 + 20 + (cx1 - cx0) * 0.55, 330, flip ? cx1 + 6 : cx0 - 6 + (cx1 - cx0) * 0.7, bot);
      x.lineTo(flip ? cx0 - 10 : cx1 + 10 - (cx1 - cx0) * 0.95, bot);
      x.quadraticCurveTo(flip ? cx0 + 10 : cx0, 300, cx0, top);
      x.closePath();
      x.clip();
      const w = cx1 - cx0 + 40;
      for (let k = 0; k < w; k += 2) {
        const xx = cx0 - 20 + k;
        const f = Math.sin(k / 15) * 0.5 + Math.sin(k / 7 + 1) * 0.2;
        const l = 0.84 + f * 0.13;
        x.fillStyle = rgba(244 * l, 196 * l, 188 * l, 1);
        x.fillRect(xx, top, 2.2, bot - top);
      }
      // gingham-ish weave texture
      x.globalAlpha = 0.07; x.globalCompositeOperation = 'multiply';
      for (let yy = top; yy < bot; yy += 8) { x.fillStyle = '#b07070'; x.fillRect(cx0 - 30, yy, w + 40, 3); }
      x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
      g = x.createLinearGradient(0, top, 0, bot); g.addColorStop(0, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(80,40,40,0.12)');
      x.fillStyle = g; x.fillRect(cx0 - 30, top, w + 40, bot - top);
      x.restore();
    }
    // tie-back
    const ty = 300, tx = flip ? cx1 - 36 : cx0 + 30;
    x.fillStyle = '#e8a5a0'; x.beginPath(); x.ellipse(tx, ty, 26, 8, flip ? 0.2 : -0.2, 0, Math.PI * 2); x.fill();
  }
  // rod
  g = x.createLinearGradient(0, 14, 0, 26); g.addColorStop(0, '#d6c3a0'); g.addColorStop(1, '#9c8460');
  x.fillStyle = g; x.fillRect(900, 14, 620, 10);
  x.fillStyle = '#b39a70'; x.beginPath(); x.arc(900, 19, 9, 0, 7); x.arc(1520, 19, 9, 0, 7); x.fill();
  curtain(920, 1050, false);
  curtain(1370, 1500, true);

  // ----- shelf with a plush bunny, picture books and a small plant (soft focus)
  const [sc, sx] = cv(1600, 1000);
  // shelf board
  g = sx.createLinearGradient(0, 300, 0, 322); g.addColorStop(0, '#e9d3b0'); g.addColorStop(1, '#b99a72');
  sx.fillStyle = 'rgba(90,70,50,0.22)'; sx.fillRect(150, 322, 400, 26);
  sx.fillStyle = g; sx.fillRect(140, 300, 420, 22);
  sx.fillStyle = '#c9ad85'; sx.fillRect(170, 322, 14, 30); sx.fillRect(516, 322, 14, 30);
  // books
  const books = [[195, '#7fa7c9', 96], [219, '#e3c35d', 110], [247, '#d98579', 88], [270, '#9cc49a', 104]];
  for (const [bx, col, h] of books) {
    sx.fillStyle = col; sx.fillRect(bx, 300 - h, 22, h);
    sx.fillStyle = 'rgba(255,255,255,0.25)'; sx.fillRect(bx + 3, 300 - h + 10, 16, 5); sx.fillRect(bx + 3, 300 - 22, 16, 4);
    sx.fillStyle = 'rgba(0,0,0,0.12)'; sx.fillRect(bx + 18, 300 - h, 4, h);
  }
  // plush bunny (cream)
  const bunny = (bx, by) => {
    const body = (ex, ey, rx, ry, rot, col) => {
      const gg = sx.createRadialGradient(ex - rx * 0.3, ey - ry * 0.4, 2, ex, ey, Math.max(rx, ry) * 1.1);
      gg.addColorStop(0, '#fbf3e6'); gg.addColorStop(0.7, col); gg.addColorStop(1, '#bfae98');
      sx.fillStyle = gg; sx.beginPath(); sx.ellipse(ex, ey, rx, ry, rot, 0, Math.PI * 2); sx.fill();
    };
    body(bx - 18, by - 120, 11, 34, -0.18, '#eadcc6'); body(bx + 14, by - 122, 11, 34, 0.2, '#eadcc6');
    sx.fillStyle = 'rgba(240,180,180,0.6)'; sx.beginPath(); sx.ellipse(bx - 18, by - 118, 5, 24, -0.18, 0, 7); sx.fill(); sx.beginPath(); sx.ellipse(bx + 14, by - 120, 5, 24, 0.2, 0, 7); sx.fill();
    body(bx, by - 30, 46, 40, 0, '#e8d8c0');
    body(bx, by - 82, 38, 33, 0, '#ecdcc6');
    body(bx - 36, by - 10, 18, 12, 0, '#e2d2ba'); body(bx + 36, by - 10, 18, 12, 0, '#e2d2ba');
    sx.fillStyle = '#3a302b'; sx.beginPath(); sx.arc(bx - 13, by - 86, 3.6, 0, 7); sx.arc(bx + 13, by - 86, 3.6, 0, 7); sx.fill();
    sx.fillStyle = '#d99a95'; sx.beginPath(); sx.ellipse(bx, by - 76, 4, 3, 0, 0, 7); sx.fill();
    sx.fillStyle = '#f3a7a5'; sx.beginPath(); sx.ellipse(bx, by - 46, 14, 5, 0, 0, 7); sx.fill(); // ribbon
  };
  bunny(380, 300);
  // framed crayon drawing (sun + flower) on the wall
  sx.fillStyle = '#d7b88d'; sx.fillRect(612, 92, 170, 132); sx.fillStyle = '#fffaf0'; sx.fillRect(622, 102, 150, 112);
  sx.lineCap = 'round'; sx.lineWidth = 4;
  sx.strokeStyle = '#f2b33d'; sx.beginPath(); sx.arc(660, 140, 16, 0, 7); sx.stroke();
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; sx.beginPath(); sx.moveTo(660 + Math.cos(a) * 22, 140 + Math.sin(a) * 22); sx.lineTo(660 + Math.cos(a) * 30, 140 + Math.sin(a) * 30); sx.stroke(); }
  sx.strokeStyle = '#78b26a'; sx.beginPath(); sx.moveTo(730, 205); sx.lineTo(728, 160); sx.stroke();
  sx.strokeStyle = '#e57f91'; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; sx.beginPath(); sx.arc(728 + Math.cos(a) * 9, 152 + Math.sin(a) * 9, 6, 0, 7); sx.stroke(); }
  sx.strokeStyle = '#8fc3e8'; sx.lineWidth = 3; sx.beginPath(); sx.moveTo(628, 208); sx.quadraticCurveTo(700, 196, 766, 208); sx.stroke();
  // soft focus for the far room
  x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.filter = 'blur(' + (1.6 * S) + 'px)'; x.drawImage(sc, 0, 0); x.restore();

  // ----- cabinet top under the tank
  g = x.createLinearGradient(0, 950, 0, 1000); g.addColorStop(0, '#d7b98f'); g.addColorStop(0.3, '#c8a77a'); g.addColorStop(1, '#a8875d');
  x.fillStyle = g; x.fillRect(0, 950, 1600, 50);
  x.globalAlpha = 0.18; for (let i = 0; i < 60; i++) { x.strokeStyle = i % 2 ? '#8a6a44' : '#f0d8b0'; x.lineWidth = 0.8; x.beginPath(); const yy = 952 + rnd() * 46; x.moveTo(0, yy); x.bezierCurveTo(400, yy + rnd() * 4 - 2, 1000, yy + rnd() * 4 - 2, 1600, yy + rnd() * 3); x.stroke(); }
  x.globalAlpha = 1;
  // night lamp (mushroom lamp) on the cabinet, left of the tank
  return c;
}

// ---------------- bedding helpers ----------------
function paperBits(x, rnd, x0, y0, x1, y1, n, sizeAt, colorBase, light) {
  for (let i = 0; i < n; i++) {
    const px = x0 + rnd() * (x1 - x0), py = y0 + Math.pow(rnd(), 0.9) * (y1 - y0);
    const s = sizeAt(py) * (0.6 + rnd() * 0.8);
    const shade = 0.93 + rnd() * 0.08;
    const c = colorBase(rnd);
    x.save(); x.translate(px, py); x.rotate(rnd() * Math.PI);
    // shadow
    x.fillStyle = rgba(150, 132, 108, 0.1);
    x.beginPath(); x.ellipse(s * 0.15, s * 0.35, s * 1.05, s * 0.55, 0, 0, 7); x.fill();
    // fluffy bit: a cluster of overlapping blobs
    for (let k = 0; k < 3; k++) {
      const ox = (rnd() - 0.5) * s * 0.9, oy = (rnd() - 0.5) * s * 0.4;
      const gg = x.createRadialGradient(ox - s * 0.2, oy - s * 0.25, 0, ox, oy, s * 0.8);
      gg.addColorStop(0, rgba(Math.min(255, c[0] * shade * light + 20), Math.min(255, c[1] * shade * light + 20), Math.min(255, c[2] * shade * light + 18), 1));
      gg.addColorStop(1, rgba(c[0] * shade * light * 0.93, c[1] * shade * light * 0.91, c[2] * shade * light * 0.88, 0.85));
      x.fillStyle = gg;
      x.beginPath(); x.ellipse(ox, oy, s * (0.55 + rnd() * 0.3), s * (0.3 + rnd() * 0.2), rnd(), 0, 7); x.fill();
    }
    x.restore();
  }
}
const beddingCol = (rnd) => { const t = rnd(); return t < 0.6 ? [246, 241, 229] : t < 0.85 ? [240, 232, 214] : t < 0.95 ? [233, 225, 210] : [226, 220, 210]; };

// ---------------- tank interior (back) ----------------
const TK = { x0: 50, x1: 1550, top: 238, back: 600, front: 905, bot: 948 };
function drawTankBack() {
  const [c, x] = cv(1600, 1000);
  const rnd = R(77);
  // back glass: very slight green tint + reflection
  let g = x.createLinearGradient(0, TK.top, 0, TK.back);
  g.addColorStop(0, 'rgba(200,225,220,0.10)'); g.addColorStop(1, 'rgba(180,210,205,0.16)');
  x.fillStyle = g; x.fillRect(TK.x0 + 28, TK.top + 10, TK.x1 - TK.x0 - 56, TK.back - TK.top);
  // back glass edges
  x.fillStyle = 'rgba(70,90,90,0.25)'; x.fillRect(TK.x0 + 28, TK.top + 8, TK.x1 - TK.x0 - 56, 4);
  x.fillStyle = 'rgba(60,80,80,0.22)'; x.fillRect(TK.x0 + 26, TK.top + 8, 4, TK.back - TK.top); x.fillRect(TK.x1 - 30, TK.top + 8, 4, TK.back - TK.top);
  // side glass panes (perspective) lines
  x.strokeStyle = 'rgba(70,100,100,0.25)'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(TK.x0 + 28, TK.top + 10); x.lineTo(TK.x0 + 4, TK.top + 2); x.moveTo(TK.x0 + 28, TK.back + 4); x.lineTo(TK.x0 + 2, TK.front); x.stroke();
  x.beginPath(); x.moveTo(TK.x1 - 28, TK.top + 10); x.lineTo(TK.x1 - 4, TK.top + 2); x.moveTo(TK.x1 - 28, TK.back + 4); x.lineTo(TK.x1 - 2, TK.front); x.stroke();
  // bedding floor
  x.save();
  x.beginPath(); x.moveTo(TK.x0 + 28, TK.back - 6); x.lineTo(TK.x1 - 28, TK.back - 6); x.lineTo(TK.x1, TK.front + 40); x.lineTo(TK.x0, TK.front + 40); x.closePath(); x.clip();
  g = x.createLinearGradient(0, TK.back, 0, TK.front);
  g.addColorStop(0, '#d9ccb3'); g.addColorStop(0.25, '#e8dcc6'); g.addColorStop(1, '#efe5d2');
  x.fillStyle = g; x.fillRect(0, TK.back - 20, 1600, TK.front - TK.back + 80);
  // undulating surface: soft mounds
  for (let i = 0; i < 40; i++) {
    const px = TK.x0 + rnd() * (TK.x1 - TK.x0), py = TK.back + rnd() * (TK.front - TK.back);
    const k = (py - TK.back) / (TK.front - TK.back);
    const rx = 60 + rnd() * 120, ry = rx * (0.18 + 0.1 * k);
    g = x.createRadialGradient(px, py - ry * 0.4, 0, px, py, rx);
    g.addColorStop(0, 'rgba(255,252,244,0.35)'); g.addColorStop(1, 'rgba(255,252,244,0)');
    x.fillStyle = g; x.beginPath(); x.ellipse(px, py, rx, ry, 0, 0, 7); x.fill();
  }
  paperBits(x, rnd, TK.x0, TK.back - 4, TK.x1, TK.front + 30, 4200, (py) => 3 + (py - TK.back) / (TK.front - TK.back) * 6.5, beddingCol, 1.0);
  // darker near the back wall (occlusion)
  g = x.createLinearGradient(0, TK.back - 6, 0, TK.back + 40); g.addColorStop(0, 'rgba(110,95,75,0.35)'); g.addColorStop(1, 'rgba(110,95,75,0)');
  x.fillStyle = g; x.fillRect(0, TK.back - 6, 1600, 50);
  x.restore();
  return c;
}

// front cross-section of the bedding seen through the glass + bottom frame
function drawTankFront() {
  const [c, x] = cv(1600, 1000);
  const rnd = R(91);
  x.save();
  x.beginPath(); x.rect(TK.x0, TK.front - 4, TK.x1 - TK.x0, TK.bot - TK.front + 4); x.clip();
  let g = x.createLinearGradient(0, TK.front, 0, TK.bot);
  g.addColorStop(0, '#efe6d4'); g.addColorStop(1, '#e0d3bb');
  x.fillStyle = g; x.fillRect(TK.x0, TK.front - 10, TK.x1 - TK.x0, 60);
  // pressed bedding against glass: flattened bits
  for (let i = 0; i < 2600; i++) {
    const px = TK.x0 + rnd() * (TK.x1 - TK.x0), py = TK.front - 6 + rnd() * (TK.bot - TK.front + 6);
    const s = 4 + rnd() * 7; const cc = beddingCol(rnd); const sh = 0.9 + rnd() * 0.1 - (py - TK.front) / 400;
    x.fillStyle = rgba(cc[0] * sh, cc[1] * sh, cc[2] * sh, 0.9);
    x.beginPath(); x.ellipse(px, py, s, s * (0.35 + rnd() * 0.3), (rnd() - 0.5) * 0.8, 0, 7); x.fill();
    if (rnd() < 0.2) { x.fillStyle = 'rgba(120,100,80,0.1)'; x.beginPath(); x.ellipse(px + 1, py + s * 0.4, s * 0.9, s * 0.15, 0, 0, 7); x.fill(); }
  }
  // wavy top edge: the surface meets the glass
  x.restore();
  x.save();
  x.beginPath(); x.moveTo(TK.x0, TK.front + 2);
  for (let xx = TK.x0; xx <= TK.x1; xx += 10) x.lineTo(xx, TK.front + Math.sin(xx / 47) * 3 + Math.sin(xx / 13) * 1.5);
  x.lineTo(TK.x1, TK.front - 30); x.lineTo(TK.x0, TK.front - 30); x.closePath();
  x.globalCompositeOperation = 'destination-out'; x.fill();
  x.restore();
  // bottom frame (dark plastic) and cabinet contact shadow
  g = x.createLinearGradient(0, TK.bot, 0, TK.bot + 12); g.addColorStop(0, '#4a4f52'); g.addColorStop(1, '#2c3033');
  x.fillStyle = g; x.fillRect(TK.x0 - 6, TK.bot, TK.x1 - TK.x0 + 12, 12);
  x.fillStyle = 'rgba(60,40,20,0.35)'; x.fillRect(TK.x0 - 10, TK.bot + 12, TK.x1 - TK.x0 + 20, 5);
  // vertical corner silicone
  x.fillStyle = 'rgba(40,50,52,0.55)'; x.fillRect(TK.x0 - 6, TK.top, 7, TK.bot - TK.top); x.fillRect(TK.x1 - 1, TK.top, 7, TK.bot - TK.top);
  // top rim
  g = x.createLinearGradient(0, TK.top - 8, 0, TK.top + 8); g.addColorStop(0, '#5a6064'); g.addColorStop(1, '#33383b');
  x.fillStyle = g; x.fillRect(TK.x0 - 8, TK.top - 8, TK.x1 - TK.x0 + 16, 14);
  x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(TK.x0 - 8, TK.top - 8, TK.x1 - TK.x0 + 16, 2);
  return c;
}

// ---------------- props ----------------
function drawHouse() {
  // wooden hideout with an arched doorway; front view slightly from above. size 300x250
  const W = 300, H = 260; const [c, x] = cv(W, H); const rnd = R(5);
  const wood = (x0, y0, w, h, base, dark, grainDir) => {
    let g = x.createLinearGradient(x0, y0, x0 + w, y0 + h); g.addColorStop(0, base); g.addColorStop(1, dark);
    x.fillStyle = g; x.fillRect(x0, y0, w, h);
    x.save(); x.beginPath(); x.rect(x0, y0, w, h); x.clip();
    for (let i = 0; i < 70; i++) {
      x.strokeStyle = rgba(120 + rnd() * 30, 80 + rnd() * 20, 40, 0.12 + rnd() * 0.12); x.lineWidth = 0.6 + rnd();
      x.beginPath();
      if (grainDir === 'h') { const yy = y0 + rnd() * h; x.moveTo(x0, yy); x.bezierCurveTo(x0 + w * 0.3, yy + (rnd() - 0.5) * 6, x0 + w * 0.7, yy + (rnd() - 0.5) * 6, x0 + w, yy + (rnd() - 0.5) * 4); }
      else { const xx = x0 + rnd() * w; x.moveTo(xx, y0); x.bezierCurveTo(xx + (rnd() - 0.5) * 6, y0 + h * 0.3, xx + (rnd() - 0.5) * 6, y0 + h * 0.7, xx + (rnd() - 0.5) * 4, y0 + h); }
      x.stroke();
    }
    x.restore();
  };
  // side wall (right, receding)
  x.save(); x.beginPath(); x.moveTo(236, 108); x.lineTo(282, 84); x.lineTo(282, 196); x.lineTo(236, 232); x.closePath(); x.clip();
  wood(230, 80, 60, 160, '#b88c5c', '#8a6238', 'v'); x.fillStyle = 'rgba(40,20,0,0.25)'; x.fillRect(230, 80, 60, 160); x.restore();
  // front wall
  wood(34, 108, 202, 124, '#e2bd8a', '#c59a64', 'v');
  // plank seams
  x.strokeStyle = 'rgba(110,70,35,0.35)'; x.lineWidth = 1.5;
  for (let i = 1; i < 5; i++) { x.beginPath(); x.moveTo(34 + i * 40.4, 108); x.lineTo(34 + i * 40.4, 232); x.stroke(); }
  // doorway (arched, dark inside)
  x.save(); x.beginPath(); x.moveTo(88, 232); x.lineTo(88, 170); x.arc(135, 170, 47, Math.PI, 0); x.lineTo(182, 232); x.closePath();
  let g = x.createRadialGradient(135, 200, 5, 135, 200, 80); g.addColorStop(0, '#3a2a1c'); g.addColorStop(1, '#1d140c');
  x.fillStyle = g; x.fill();
  // nesting paper visible inside
  x.clip(); paperBits(x, rnd, 90, 212, 182, 236, 120, () => 3.5, beddingCol, 0.55); x.restore();
  // door edge
  x.strokeStyle = 'rgba(255,235,200,0.6)'; x.lineWidth = 3; x.beginPath(); x.moveTo(88, 232); x.lineTo(88, 170); x.arc(135, 170, 47, Math.PI, 0); x.lineTo(182, 232); x.stroke();
  // roof: two slabs (gable), seen from the front-top
  x.save(); x.beginPath(); x.moveTo(14, 118); x.lineTo(134, 26); x.lineTo(160, 26); x.lineTo(258, 118); x.lineTo(250, 128); x.lineTo(22, 128); x.closePath(); x.clip();
  wood(10, 20, 260, 112, '#c8955c', '#9a6a3a', 'h'); x.restore();
  x.save(); x.beginPath(); x.moveTo(160, 26); x.lineTo(206, 10); x.lineTo(296, 92); x.lineTo(258, 118); x.closePath(); x.clip();
  wood(150, 6, 150, 120, '#a87a48', '#7a5228', 'h'); x.restore();
  x.strokeStyle = 'rgba(255,230,190,0.5)'; x.lineWidth = 2; x.beginPath(); x.moveTo(14, 118); x.lineTo(134, 26); x.lineTo(160, 26); x.stroke();
  x.fillStyle = 'rgba(60,35,10,0.3)'; x.fillRect(34, 128, 202, 10);
  // contact shadow at the base
  g = x.createLinearGradient(0, 222, 0, 240); g.addColorStop(0, 'rgba(60,40,20,0)'); g.addColorStop(1, 'rgba(60,40,20,0.35)');
  x.fillStyle = g; x.fillRect(34, 222, 248, 16);
  // bedding piled against the base
  paperBits(x, rnd, 26, 226, 290, 250, 260, () => 4.5, beddingCol, 1.0);
  return c;
}

function drawBottle() {
  // water bottle hanging on the left glass: 120 x 420
  const W = 120, H = 430; const [c, x] = cv(W, H);
  // wire holder
  x.strokeStyle = '#9aa3a8'; x.lineWidth = 3; x.beginPath(); x.moveTo(20, 6); x.lineTo(20, 90); x.moveTo(100, 6); x.lineTo(100, 90); x.stroke();
  x.beginPath(); x.ellipse(60, 90, 42, 8, 0, 0, Math.PI); x.stroke();
  // body (clear plastic) with water
  const bx = 28, by = 40, bw = 64, bh = 250;
  x.save(); x.beginPath(); x.roundRect(bx, by, bw, bh, 18); x.clip();
  let g = x.createLinearGradient(bx, 0, bx + bw, 0);
  g.addColorStop(0, 'rgba(190,220,235,0.35)'); g.addColorStop(0.3, 'rgba(235,248,255,0.25)'); g.addColorStop(1, 'rgba(160,200,220,0.35)');
  x.fillStyle = g; x.fillRect(bx, by, bw, bh);
  // water
  g = x.createLinearGradient(bx, 0, bx + bw, 0);
  g.addColorStop(0, 'rgba(150,200,230,0.55)'); g.addColorStop(0.35, 'rgba(200,235,250,0.45)'); g.addColorStop(1, 'rgba(120,180,215,0.6)');
  x.fillStyle = g; x.fillRect(bx, by + 70, bw, bh - 70);
  x.fillStyle = 'rgba(255,255,255,0.6)'; x.fillRect(bx, by + 69, bw, 2);
  x.restore();
  x.strokeStyle = 'rgba(120,160,180,0.6)'; x.lineWidth = 2; x.beginPath(); x.roundRect(bx, by, bw, bh, 18); x.stroke();
  x.fillStyle = 'rgba(255,255,255,0.55)'; x.fillRect(bx + 10, by + 14, 6, bh - 40);
  // cap (sky blue) and steel spout
  g = x.createLinearGradient(bx, 0, bx + bw, 0); g.addColorStop(0, '#5aa8d8'); g.addColorStop(0.5, '#8fcdf0'); g.addColorStop(1, '#3f86b8');
  x.fillStyle = g; x.beginPath(); x.roundRect(bx + 4, by + bh - 4, bw - 8, 34, 6); x.fill();
  g = x.createLinearGradient(52, 0, 68, 0); g.addColorStop(0, '#8d969b'); g.addColorStop(0.45, '#eef2f4'); g.addColorStop(1, '#7a8388');
  x.fillStyle = g; x.beginPath(); x.moveTo(53, by + bh + 28); x.lineTo(67, by + bh + 28); x.lineTo(64, H - 8); x.lineTo(56, H - 8); x.closePath(); x.fill();
  x.fillStyle = '#c9d1d5'; x.beginPath(); x.ellipse(60, H - 8, 5, 2.5, 0, 0, 7); x.fill();
  return c;
}

function drawSeed(rot) {
  // sunflower seed (striped), 40 x 40
  const [c, x] = cv(40, 40);
  x.translate(20, 20); x.rotate(rot || 0);
  x.beginPath(); x.moveTo(0, -15); x.bezierCurveTo(9, -10, 8, 10, 0, 15); x.bezierCurveTo(-8, 10, -9, -10, 0, -15); x.closePath();
  x.fillStyle = '#2b2726'; x.fill();
  x.save(); x.clip();
  for (let i = -3; i <= 3; i++) { x.strokeStyle = i % 2 ? 'rgba(235,230,220,0.9)' : 'rgba(150,145,140,0.7)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(i * 2.2, -15); x.quadraticCurveTo(i * 2.9, 0, i * 2.2, 15); x.stroke(); }
  const g = x.createLinearGradient(-8, 0, 8, 0); g.addColorStop(0, 'rgba(255,255,255,0.25)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
  x.fillStyle = g; x.fillRect(-10, -16, 20, 32);
  x.restore();
  return c;
}

function drawDish() {
  // ceramic bowl with mixed food, 220 x 120
  const W = 220, H = 130; const [c, x] = cv(W, H); const rnd = R(33);
  const cx = 110, rimY = 52, rx = 92, ry = 26;
  // shadow
  x.fillStyle = 'rgba(90,70,50,0.3)'; x.beginPath(); x.ellipse(cx + 6, 112, 96, 16, 0, 0, 7); x.fill();
  // outer body
  let g = x.createLinearGradient(cx - rx, 0, cx + rx, 0); g.addColorStop(0, '#d9dfe2'); g.addColorStop(0.35, '#ffffff'); g.addColorStop(1, '#b8c1c6');
  x.fillStyle = g; x.beginPath(); x.moveTo(cx - rx, rimY); x.bezierCurveTo(cx - rx + 6, rimY + 50, cx - 60, 112, cx, 112); x.bezierCurveTo(cx + 60, 112, cx + rx - 6, rimY + 50, cx + rx, rimY); x.closePath(); x.fill();
  // painted band (pale blue dots)
  x.fillStyle = 'rgba(110,160,210,0.55)';
  for (let i = 0; i < 14; i++) { const t = i / 13; const xx = cx - rx * 0.85 + t * rx * 1.7; const yy = rimY + 28 + Math.sin(t * Math.PI) * 12; x.beginPath(); x.arc(xx, yy, 3.4, 0, 7); x.fill(); }
  // inside
  g = x.createLinearGradient(0, rimY - ry, 0, rimY + ry); g.addColorStop(0, '#c4cbcf'); g.addColorStop(1, '#f3f6f7');
  x.fillStyle = g; x.beginPath(); x.ellipse(cx, rimY, rx - 4, ry - 3, 0, 0, 7); x.fill();
  // food heap
  x.save(); x.beginPath(); x.ellipse(cx, rimY, rx - 6, ry - 4, 0, 0, 7); x.clip();
  for (let i = 0; i < 230; i++) {
    const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd());
    const px = cx + Math.cos(a) * rr * (rx - 10), py = rimY - 4 + Math.sin(a) * rr * (ry - 6) - (1 - rr) * 8;
    const t = rnd();
    x.save(); x.translate(px, py); x.rotate(rnd() * Math.PI);
    if (t < 0.3) { x.drawImage(drawSeedSmall, -6, -6, 12, 12); }
    else if (t < 0.6) { x.fillStyle = rgba(150 + rnd() * 30, 105 + rnd() * 20, 60, 1); x.beginPath(); x.ellipse(0, 0, 5, 3.2, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,0.25)'; x.beginPath(); x.ellipse(-1, -1, 2, 1, 0, 0, 7); x.fill(); }
    else if (t < 0.85) { x.fillStyle = rgba(235, 205 + rnd() * 20, 110, 1); x.beginPath(); x.arc(0, 0, 2.4, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,0.4)'; x.beginPath(); x.arc(-0.7, -0.7, 0.8, 0, 7); x.fill(); }
    else { x.fillStyle = rgba(245, 180, 60, 1); x.beginPath(); x.roundRect(-3.5, -3, 7, 6, 2); x.fill(); }
    x.restore();
  }
  x.restore();
  // rim highlight
  x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 3; x.beginPath(); x.ellipse(cx, rimY, rx - 1.5, ry - 1, 0, Math.PI * 0.05, Math.PI * 0.95); x.stroke();
  x.strokeStyle = 'rgba(150,160,165,0.7)'; x.lineWidth = 1.5; x.beginPath(); x.ellipse(cx, rimY, rx, ry, 0, Math.PI, Math.PI * 2); x.stroke();
  return c;
}
let drawSeedSmall;

function drawNest(part) {
  // shredded-paper nest under the dango: 'back' mound and 'front' lip. 700 x 200
  const W = 700, H = 220; const [c, x] = cv(W, H); const rnd = R(part === 'back' ? 61 : 62);
  const strip = (px, py, L, ang, col, w) => {
    x.save(); x.translate(px, py); x.rotate(ang);
    x.strokeStyle = rgba(120, 100, 80, 0.12); x.lineWidth = w + 1.5; x.beginPath(); x.moveTo(-L / 2, 2); x.quadraticCurveTo(0, 2 + (rnd() - 0.5) * 8, L / 2, 2); x.stroke();
    const g = x.createLinearGradient(0, -w, 0, w); g.addColorStop(0, rgba(Math.min(255, col[0] + 12), Math.min(255, col[1] + 12), Math.min(255, col[2] + 12), 1)); g.addColorStop(1, rgba(col[0] * 0.85, col[1] * 0.84, col[2] * 0.8, 1));
    x.strokeStyle = g; x.lineWidth = w; x.lineCap = 'round';
    x.beginPath(); x.moveTo(-L / 2, 0); x.quadraticCurveTo(0, (rnd() - 0.5) * 10, L / 2, 0); x.stroke();
    x.restore();
  };
  if (part === 'back') {
    const cx = 350, cy = 170;
    for (let i = 0; i < 700; i++) {
      const a = Math.PI + rnd() * Math.PI, rr = Math.sqrt(rnd());
      const px = cx + Math.cos(a) * rr * 330, py = cy + Math.sin(a) * rr * 120 + 30;
      strip(px, py, 16 + rnd() * 24, (rnd() - 0.5) * 1.2, beddingCol(rnd), 5 + rnd() * 4);
    }
  } else {
    const cx = 350;
    for (let i = 0; i < 900; i++) {
      const t = rnd(); const px = cx + (t - 0.5) * 640; const edge = Math.sin(t * Math.PI);
      const py = 120 + rnd() * 70 * edge + (1 - edge) * 40;
      strip(px, py, 16 + rnd() * 26, (rnd() - 0.5) * 1.4, beddingCol(rnd), 5 + rnd() * 4.5);
    }
    // soft fade at the top so it blends over the hamsters' bellies
    x.save(); x.globalCompositeOperation = 'destination-out';
    const g = x.createLinearGradient(0, 95, 0, 135); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, 135); x.restore();
  }
  return c;
}

async function main() {
  const out = {};
  const put = (name, c, q) => { out['assets/' + name] = c.toDataURL('image/webp', q || 0.88); };
  drawSeedSmall = drawSeed(0);
  put('room.webp', drawRoom(), 0.86);
  put('tank_back.webp', drawTankBack(), 0.86);
  put('tank_front.webp', drawTankFront(), 0.9);
  put('house.webp', drawHouse(), 0.9);
  put('bottle.webp', drawBottle(), 0.92);
  put('seed.webp', drawSeed(0.3), 0.95);
  put('dish.webp', drawDish(), 0.92);
  put('nest_back.webp', drawNest('back'), 0.9);
  put('nest_front.webp', drawNest('front'), 0.9);
  // preview composite
  const [p, px] = cv(1600, 1000);
  px.fillStyle = '#9fc0e0'; px.fillRect(990, 46, 440, 406);
  const imgs = {};
  for (const k of ['room.webp', 'tank_back.webp', 'house.webp', 'bottle.webp', 'dish.webp', 'nest_back.webp', 'nest_front.webp', 'tank_front.webp']) {
    const im = new Image(); im.src = out['assets/' + k]; await im.decode(); imgs[k] = im;
  }
  px.drawImage(imgs['room.webp'], 0, 0, 1600, 1000);
  px.drawImage(imgs['tank_back.webp'], 0, 0, 1600, 1000);
  px.drawImage(imgs['house.webp'], 170, 430, 300, 260);
  px.drawImage(imgs['bottle.webp'], 70, 200, 120, 430);
  px.drawImage(imgs['nest_back.webp'], 560, 600, 700, 220);
  px.drawImage(imgs['nest_front.webp'], 560, 640, 700, 220);
  px.drawImage(imgs['dish.webp'], 330, 760, 220, 130);
  px.drawImage(imgs['tank_front.webp'], 0, 0, 1600, 1000);
  out['shots/gen_scene_preview.png'] = p.toDataURL('image/png');
  return out;
}
