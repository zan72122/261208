// Scene: assets, helpers, the child's room, the tank and things on the soil surface.
(function () {
  const G = window.G = {
    W: 1600, H: 1000,
    T: { x0: 200, x1: 1290, y0: 140, y1: 880 },   // tank inner glass area
    SURF: 392,                                      // base soil surface level
    HS: 1.25,                                       // hamster draw scale
    RT: 50,                                         // tunnel radius
    t: 0, img: {}, tex: {}, items: [], parts: [], fly: [],
    lampOn: true,
  };
  const RES = window.SPR_RES || 2.5;
  G.rand = (a, b) => a + Math.random() * (b - a);
  G.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  G.lerp = (a, b, t) => a + (b - a) * t;
  G.ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);

  // ---------------------------------------------------------------- assets
  G.load = function (cb) {
    const names = Object.keys(window.SPR || {});
    const texs = ['soil', 'soil_back', 'sand', 'wall', 'wood'];
    let left = names.length + texs.length;
    const done = () => { if (--left === 0) cb(); };
    names.forEach(n => {
      const im = new Image(); im.onload = done; im.onerror = done;
      im.src = 'shots/sprites/' + n + '.png'; G.img[n] = im;
    });
    texs.forEach(n => {
      const im = new Image(); im.onload = done; im.onerror = done;
      im.src = 'shots/tex/' + n + '.jpg'; G.tex[n] = im;
    });
  };

  // draw sprite `name` with its anchor (or origin) at (x,y), in world units
  G.spr = function (c, name, x, y, o) {
    const s = SPR[name], im = G.img[name];
    if (!s || !im) return;
    o = o || {};
    const a = o.anchor ? s.a[o.anchor] : [s.ox, s.oy];
    const k = (o.scale || 1) / RES;
    c.save();
    c.translate(x, y);
    if (o.rot) c.rotate(o.rot);
    c.scale(k * (o.sx || 1), k * (o.sy || 1));
    if (o.alpha !== undefined) c.globalAlpha *= o.alpha;
    c.drawImage(im, -a[0], -a[1]);
    c.restore();
  };
  // anchor position in local world units relative to the sprite origin
  G.anc = function (name, key) {
    const s = SPR[name];
    const a = s.a[key];
    return [(a[0] - s.ox) / RES, (a[1] - s.oy) / RES];
  };

  // ---------------------------------------------------------- surface line
  const T = G.T;
  G.surfN = T.x1 - T.x0 + 1;
  G.surfBase = new Float32Array(G.surfN);
  G.surfAdd = new Float32Array(G.surfN);
  for (let i = 0; i < G.surfN; i++) {
    const x = T.x0 + i;
    G.surfBase[i] = G.SURF + 4 * Math.sin(x / 37) + 3 * Math.sin(x / 91 + 1) + 1.5 * Math.sin(x / 13 + 2);
  }
  G.surfY = function (x) {
    const i = G.clamp(Math.round(x - T.x0), 0, G.surfN - 1);
    return G.surfBase[i] - G.surfAdd[i];
  };
  G.addMound = function (cx, amount, width) {
    for (let i = 0; i < G.surfN; i++) {
      const x = T.x0 + i;
      const d = (x - cx) / width;
      if (Math.abs(d) > 3) continue;
      G.surfAdd[i] = Math.min(G.surfAdd[i] + amount * Math.exp(-d * d), 26);
    }
    if (G.markSurf) G.markSurf(); else G.soilDirty = true;
  };

  // ---------------------------------------------------------- day / night
  // phase 0 = early evening; one full day takes DAYLEN seconds.
  G.DAYLEN = 420;
  const SKY = [ // phase, top, bottom, darkness(0..1)
    [0.00, [242, 160, 110], [253, 214, 150], 0.10],
    [0.08, [120, 92, 150], [236, 150, 120], 0.28],
    [0.16, [28, 36, 82], [60, 62, 118], 0.52],
    [0.50, [16, 24, 62], [40, 48, 98], 0.56],
    [0.60, [120, 110, 170], [250, 180, 150], 0.30],
    [0.68, [120, 180, 235], [200, 228, 245], 0.02],
    [0.90, [110, 175, 235], [205, 230, 245], 0.0],
    [1.00, [242, 160, 110], [253, 214, 150], 0.10],
  ];
  G.sky = function () {
    const p = ((G.t + G.DAYLEN * 0.0) / G.DAYLEN) % 1;
    let i = 0;
    while (i < SKY.length - 2 && SKY[i + 1][0] <= p) i++;
    const a = SKY[i], b = SKY[i + 1];
    const k = G.ease((p - a[0]) / (b[0] - a[0]));
    const m = (u, v) => u.map((x, j) => Math.round(x + (v[j] - x) * k));
    return { p, top: m(a[1], b[1]), bot: m(a[2], b[2]), dark: a[3] + (b[3] - a[3]) * k };
  };
  G.isNight = () => { const p = G.sky().p; return p > 0.12 && p < 0.6; };
  G.isDay = () => { const p = G.sky().p; return p > 0.66 && p < 0.95; };

  // fixed random stars / clouds
  const stars = [];
  for (let i = 0; i < 26; i++) stars.push([G.rand(28, 172), G.rand(70, 380), G.rand(0.6, 1.6), Math.random() * 6]);
  const clouds = [];
  for (let i = 0; i < 4; i++) clouds.push([Math.random() * 300, G.rand(90, 300), G.rand(0.6, 1.2)]);

  // ---------------------------------------------------------- background
  let patWall = null, patWood = null;
  function pats(c) {
    if (!patWall && G.tex.wall.complete) patWall = c.createPattern(G.tex.wall, 'repeat');
    if (!patWood && G.tex.wood.complete) patWood = c.createPattern(G.tex.wood, 'repeat');
  }

  G.drawRoom = function (c) {
    pats(c);
    const sky = G.sky();
    // wall (extends past the world for any aspect ratio)
    c.fillStyle = patWall || '#efe3cf';
    c.fillRect(-1200, -800, 4000, 1720);
    // soft vignette shading on wall
    let g = c.createLinearGradient(0, -200, 0, 900);
    g.addColorStop(0, 'rgba(90,60,40,0.18)'); g.addColorStop(0.5, 'rgba(90,60,40,0)'); g.addColorStop(1, 'rgba(70,45,30,0.12)');
    c.fillStyle = g; c.fillRect(-1200, -800, 4000, 1720);
    // baseboard behind desk
    drawWindow(c, sky);
    drawClock(c);
    drawShelf(c);
    // desk
    c.save();
    c.fillStyle = patWood || '#c49464';
    c.fillRect(-1200, 870, 4000, 100);
    g = c.createLinearGradient(0, 870, 0, 970);
    g.addColorStop(0, 'rgba(60,35,15,0.35)'); g.addColorStop(0.15, 'rgba(255,240,210,0.10)'); g.addColorStop(1, 'rgba(60,35,15,0.05)');
    c.fillStyle = g; c.fillRect(-1200, 870, 4000, 100);
    // desk front face
    c.fillStyle = patWood || '#a9784a';
    c.fillRect(-1200, 968, 4000, 400);
    c.fillStyle = 'rgba(45,25,10,0.45)'; c.fillRect(-1200, 968, 4000, 400);
    c.fillStyle = 'rgba(255,235,200,0.25)'; c.fillRect(-1200, 966, 4000, 3);
    c.restore();
    drawLamp(c);
  };

  function drawWindow(c, sky) {
    const x0 = 22, y0 = 60, x1 = 178, y1 = 470;
    c.save();
    // sky
    const g = c.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, `rgb(${sky.top})`); g.addColorStop(1, `rgb(${sky.bot})`);
    c.fillStyle = g; c.fillRect(x0, y0, x1 - x0, y1 - y0);
    c.beginPath(); c.rect(x0, y0, x1 - x0, y1 - y0); c.clip();
    const p = sky.p;
    // stars & moon at night
    const night = G.clamp(1 - Math.abs(p - 0.34) / 0.24, 0, 1);
    if (night > 0) {
      for (const s of stars) {
        const tw = 0.6 + 0.4 * Math.sin(G.t * 2 + s[3]);
        c.fillStyle = `rgba(255,250,230,${night * tw})`;
        c.beginPath(); c.arc(s[0], s[1], s[2], 0, 7); c.fill();
      }
      const mx = 60 + (p - 0.14) * 160, my = 150 - Math.sin((p - 0.14) / 0.44 * Math.PI) * 50;
      const mg = c.createRadialGradient(mx, my, 4, mx, my, 50);
      mg.addColorStop(0, `rgba(255,250,220,${0.35 * night})`); mg.addColorStop(1, 'rgba(255,250,220,0)');
      c.fillStyle = mg; c.fillRect(mx - 60, my - 60, 120, 120);
      c.fillStyle = `rgba(250,246,224,${night})`;
      c.beginPath(); c.arc(mx, my, 16, 0, 7); c.fill();
      c.fillStyle = `rgba(200,195,170,${0.35 * night})`;
      c.beginPath(); c.arc(mx - 5, my - 3, 4, 0, 7); c.arc(mx + 6, my + 5, 3, 0, 7); c.fill();
    }
    // sun near horizon in the evening / morning
    const sunA = G.clamp(1 - Math.abs(p - 0.02) / 0.08, 0, 1) + G.clamp(1 - Math.abs(p - 0.64) / 0.06, 0, 1);
    if (sunA > 0) {
      const sy = p < 0.3 ? 400 + p * 600 : 420 - (p - 0.6) * 900;
      const sg = c.createRadialGradient(100, sy, 6, 100, sy, 90);
      sg.addColorStop(0, `rgba(255,236,180,${sunA})`); sg.addColorStop(0.3, `rgba(255,190,120,${sunA * 0.5})`); sg.addColorStop(1, 'rgba(255,170,110,0)');
      c.fillStyle = sg; c.fillRect(0, sy - 100, 200, 200);
    }
    // clouds by day
    const day = G.clamp(1 - Math.abs(p - 0.8) / 0.16, 0, 1) * 0.9 + 0.1;
    for (const cl of clouds) {
      const cx = x0 - 60 + ((cl[0] + G.t * 4 * cl[2]) % 300);
      const cy = cl[1];
      c.fillStyle = `rgba(255,255,255,${0.55 * day})`;
      for (let k = 0; k < 4; k++) { c.beginPath(); c.ellipse(cx + k * 14, cy + (k % 2) * 4, 18 * cl[2] + k * 2, 9 * cl[2], 0, 0, 7); c.fill(); }
    }
    // distant rooftops
    c.fillStyle = `rgba(${Math.round(60 - sky.dark * 40)},${Math.round(62 - sky.dark * 40)},${Math.round(78 - sky.dark * 40)},0.9)`;
    c.beginPath(); c.moveTo(x0, y1); c.lineTo(x0, 420); c.lineTo(60, 395); c.lineTo(98, 420); c.lineTo(98, 410); c.lineTo(140, 384); c.lineTo(178, 410); c.lineTo(x1, y1); c.fill();
    if (night > 0.3) { c.fillStyle = `rgba(255,214,140,${night * 0.8})`; c.fillRect(116, 425, 8, 10); c.fillRect(40, 432, 7, 9); }
    c.restore();
    // frame & mullions
    c.save();
    c.strokeStyle = '#f6f1e8'; c.lineWidth = 12;
    c.strokeRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4);
    c.lineWidth = 7; c.beginPath(); c.moveTo((x0 + x1) / 2, y0); c.lineTo((x0 + x1) / 2, y1); c.moveTo(x0, 250); c.lineTo(x1, 250); c.stroke();
    c.strokeStyle = 'rgba(120,100,80,0.35)'; c.lineWidth = 1.5;
    c.strokeRect(x0 + 3, y0 + 3, x1 - x0 - 6, y1 - y0 - 6);
    // sill
    c.fillStyle = '#f3ede2'; c.fillRect(x0 - 16, y1 + 4, x1 - x0 + 32, 14);
    c.fillStyle = 'rgba(100,80,60,0.25)'; c.fillRect(x0 - 16, y1 + 16, x1 - x0 + 32, 4);
    // glass sheen
    const gs = c.createLinearGradient(x0, y0, x1, y1);
    gs.addColorStop(0, 'rgba(255,255,255,0.10)'); gs.addColorStop(0.4, 'rgba(255,255,255,0)'); gs.addColorStop(0.6, 'rgba(255,255,255,0.06)'); gs.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gs; c.fillRect(x0, y0, x1 - x0, y1 - y0);
    // curtains
    const sway = Math.sin(G.t * 0.7) * 3 + Math.sin(G.t * 1.7) * 1.2;
    curtain(c, -10, 30, 48, 520, sway, 1);
    curtain(c, 152, 30, 210, 520, -sway * 0.8, -1);
    // rod
    c.fillStyle = '#8b6a4a'; c.fillRect(-20, 30, 240, 8);
    c.restore();
  }
  function curtain(c, xa, ya, xb, yb, sway, side) {
    const g = c.createLinearGradient(xa, 0, xb, 0);
    const n = 5;
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const v = 0.82 + 0.18 * Math.cos(k * Math.PI * 2 * 2.2);
      g.addColorStop(k, `rgb(${Math.round(222 * v)},${Math.round(186 * v)},${Math.round(176 * v)})`);
    }
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(xa, ya); c.lineTo(xb, ya);
    c.quadraticCurveTo(xb + sway + (side > 0 ? 6 : -6), (ya + yb) / 2, xb + sway * 1.6 + (side > 0 ? -6 : 6), yb);
    c.lineTo(xa + sway, yb);
    c.closePath(); c.fill();
    c.fillStyle = 'rgba(80,40,30,0.12)'; c.fillRect(Math.min(xa, xb), yb - 8, Math.abs(xb - xa) + 10, 8);
  }

  function drawClock(c) {
    const cx = 1452, cy = 190, r = 72;
    c.save();
    c.fillStyle = 'rgba(60,40,25,0.18)'; c.beginPath(); c.arc(cx + 5, cy + 7, r + 6, 0, 7); c.fill();
    const g = c.createRadialGradient(cx - 20, cy - 25, 10, cx, cy, r + 8);
    g.addColorStop(0, '#d9a07a'); g.addColorStop(1, '#a8694a');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r + 7, 0, 7); c.fill();
    c.fillStyle = '#fbf8f1'; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill();
    c.strokeStyle = '#4a3a30';
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      c.lineWidth = i % 3 === 0 ? 4 : 2;
      const r0 = i % 3 === 0 ? r - 14 : r - 9;
      c.beginPath(); c.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0); c.lineTo(cx + Math.sin(a) * (r - 4), cy - Math.cos(a) * (r - 4)); c.stroke();
    }
    const d = new Date();
    const s = d.getSeconds() + d.getMilliseconds() / 1000;
    const m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
    const hand = (a, len, w, col) => {
      c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx - Math.sin(a) * 8, cy + Math.cos(a) * 8); c.lineTo(cx + Math.sin(a) * len, cy - Math.cos(a) * len); c.stroke();
    };
    hand(h / 12 * Math.PI * 2, r * 0.5, 6, '#3a2d25');
    hand(m / 60 * Math.PI * 2, r * 0.74, 4, '#3a2d25');
    hand(Math.floor(s) / 60 * Math.PI * 2 + Math.max(0, 1 - (s % 1) * 8) * -0.02, r * 0.82, 1.6, '#c0392b');
    c.fillStyle = '#3a2d25'; c.beginPath(); c.arc(cx, cy, 5, 0, 7); c.fill();
    const gl = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    gl.addColorStop(0, 'rgba(255,255,255,0.35)'); gl.addColorStop(0.45, 'rgba(255,255,255,0)');
    c.fillStyle = gl; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill();
    c.restore();
  }

  // shelf with a tissue box (bedding source)
  G.TISSUE = { x: 1462, y: 520 };   // grab point (the tissue puff)
  G.DISH = { x: 1460, y: 900 };     // seed dish on the desk
  function drawShelf(c) {
    c.save();
    // brackets
    c.fillStyle = '#7d5a3c';
    c.fillRect(1360, 598, 10, 30); c.fillRect(1555, 598, 10, 30);
    // board
    c.fillStyle = patWood || '#b88a5c';
    c.fillRect(1335, 584, 255, 16);
    c.fillStyle = 'rgba(40,20,10,0.35)'; c.fillRect(1335, 596, 255, 4);
    c.fillStyle = 'rgba(60,40,25,0.2)'; c.fillRect(1340, 600, 250, 18);
    // tissue box
    const bx = 1380, by = 505, bw = 165, bh = 80;
    let g = c.createLinearGradient(bx, by, bx, by + bh);
    g.addColorStop(0, '#bfe0ea'); g.addColorStop(1, '#8fc3d3');
    c.fillStyle = g; c.fillRect(bx, by, bw, bh);
    // printed flowers on box
    for (let i = 0; i < 6; i++) {
      const fx = bx + 18 + i * 27, fy = by + 30 + (i % 2) * 22;
      c.fillStyle = 'rgba(255,255,255,0.75)';
      for (let k = 0; k < 5; k++) { const a = k * 1.2566; c.beginPath(); c.arc(fx + Math.cos(a) * 5, fy + Math.sin(a) * 5, 4, 0, 7); c.fill(); }
      c.fillStyle = '#f2c94c'; c.beginPath(); c.arc(fx, fy, 3, 0, 7); c.fill();
    }
    c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(bx, by, bw, 4);
    c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(bx + bw - 10, by, 10, bh);
    // slot + tissue puff
    c.fillStyle = '#4f7d8c'; c.beginPath(); c.ellipse(bx + bw / 2, by + 2, 46, 6, 0, 0, 7); c.fill();
    const wob = Math.sin(G.t * 1.3) * 2;
    if (G.img.tissue) {
      c.save(); c.translate(bx + bw / 2, by - 14); c.rotate(0.05 * Math.sin(G.t * 0.9));
      c.scale(0.95, 0.75 + wob * 0.01);
      G.spr(c, 'tissue', 0, 0, { scale: 1.0 });
      c.restore();
    }
    c.restore();
  }

  function drawLamp(c) {
    const on = G.lampOn && G.sky().dark > 0.2;
    c.save();
    // base
    c.fillStyle = '#e9e4da';
    c.beginPath(); c.ellipse(100, 918, 62, 14, 0, 0, 7); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.12)'; c.beginPath(); c.ellipse(100, 922, 62, 10, 0, 0, Math.PI); c.fill();
    // arm
    c.strokeStyle = '#d8d2c6'; c.lineWidth = 10; c.lineCap = 'round';
    c.beginPath(); c.moveTo(100, 912); c.lineTo(80, 720); c.lineTo(150, 640); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,0.12)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(104, 912); c.lineTo(84, 720); c.stroke();
    // shade, pointing at the tank
    c.translate(150, 640); c.rotate(0.55);
    const g = c.createLinearGradient(-40, 0, 40, 0);
    g.addColorStop(0, '#f1ece3'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, '#cfc8bb');
    c.fillStyle = g;
    c.beginPath(); c.moveTo(-18, -10); c.lineTo(18, -10); c.lineTo(46, 46); c.lineTo(-46, 46); c.closePath(); c.fill();
    c.fillStyle = on ? '#fff3c4' : '#c9c1b0';
    c.beginPath(); c.ellipse(0, 46, 46, 9, 0, 0, 7); c.fill();
    c.restore();
  }

  // light from the lamp at night, drawn after the scene
  G.drawLighting = function (c) {
    const sky = G.sky();
    if (sky.dark > 0.01) {
      c.save();
      c.globalCompositeOperation = 'multiply';
      const k = sky.dark;
      c.fillStyle = `rgb(${Math.round(255 - 150 * k)},${Math.round(255 - 135 * k)},${Math.round(255 - 70 * k)})`;
      c.fillRect(-1200, -800, 4000, 2400);
      c.restore();
      if (G.lampOn && k > 0.2) {
        c.save();
        c.globalCompositeOperation = 'screen';
        const a = (k - 0.2) * 0.75;
        const g = c.createRadialGradient(330, 760, 20, 460, 640, 900);
        g.addColorStop(0, `rgba(255,200,120,${a * 0.55})`);
        g.addColorStop(0.5, `rgba(255,170,90,${a * 0.18})`);
        g.addColorStop(1, 'rgba(255,170,90,0)');
        c.fillStyle = g; c.fillRect(-400, 0, 2200, 1300);
        const g2 = c.createRadialGradient(170, 700, 2, 170, 700, 120);
        g2.addColorStop(0, `rgba(255,240,190,${a})`); g2.addColorStop(1, 'rgba(255,220,160,0)');
        c.fillStyle = g2; c.fillRect(40, 580, 260, 260);
        c.restore();
      }
    } else if (G.sky().p > 0.66) {
      // soft daylight beam from the window
      c.save(); c.globalCompositeOperation = 'screen';
      const g = c.createLinearGradient(180, 200, 900, 900);
      g.addColorStop(0, 'rgba(255,245,220,0.10)'); g.addColorStop(1, 'rgba(255,245,220,0)');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(180, 70); c.lineTo(180, 470); c.lineTo(1000, 1000); c.lineTo(1300, 1000); c.closePath(); c.fill();
      c.restore();
    }
  };

  // ------------------------------------------------------------- tank glass
  G.drawTankBack = function (c) {
    const T = G.T;
    c.save();
    // back glass tint + back corners
    c.fillStyle = 'rgba(190,215,215,0.10)';
    c.fillRect(T.x0, T.y0, T.x1 - T.x0, G.SURF - T.y0 + 40);
    c.strokeStyle = 'rgba(40,50,55,0.25)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(T.x0 + 26, T.y0 + 18); c.lineTo(T.x0 + 26, G.SURF); c.moveTo(T.x1 - 26, T.y0 + 18); c.lineTo(T.x1 - 26, G.SURF);
    c.moveTo(T.x0 + 26, T.y0 + 18); c.lineTo(T.x1 - 26, T.y0 + 18); c.stroke();
    c.restore();
  };
  G.drawTankFront = function (c) {
    const T = G.T;
    c.save();
    // reflections
    let g = c.createLinearGradient(T.x0, T.y0, T.x0 + 500, T.y1);
    g.addColorStop(0, 'rgba(255,255,255,0.0)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.10)');
    g.addColorStop(0.24, 'rgba(255,255,255,0.0)');
    g.addColorStop(0.30, 'rgba(255,255,255,0.05)');
    g.addColorStop(0.34, 'rgba(255,255,255,0.0)');
    c.fillStyle = g; c.fillRect(T.x0, T.y0, T.x1 - T.x0, T.y1 - T.y0);
    g = c.createLinearGradient(T.x1 - 300, T.y0, T.x1, T.y0 + 300);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,0.07)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(T.x0, T.y0, T.x1 - T.x0, T.y1 - T.y0);
    // corner posts (black silicone + glass edge)
    for (const x of [T.x0, T.x1]) {
      c.fillStyle = '#23292c'; c.fillRect(x - 9, T.y0 - 8, 18, T.y1 - T.y0 + 24);
      c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(x - 6, T.y0, 2, T.y1 - T.y0);
      c.fillStyle = 'rgba(160,220,210,0.35)'; c.fillRect(x + 4, T.y0, 2, T.y1 - T.y0);
    }
    // top frame + mesh lid
    c.fillStyle = '#2b3135'; c.fillRect(T.x0 - 12, T.y0 - 16, T.x1 - T.x0 + 24, 14);
    c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(T.x0 - 12, T.y0 - 16, T.x1 - T.x0 + 24, 2);
    c.strokeStyle = 'rgba(70,75,80,0.6)'; c.lineWidth = 1;
    c.beginPath();
    for (let x = T.x0; x < T.x1; x += 9) { c.moveTo(x, T.y0 - 22); c.lineTo(x + 4, T.y0 - 16); }
    c.stroke();
    // bottom frame
    c.fillStyle = '#23292c'; c.fillRect(T.x0 - 12, T.y1, T.x1 - T.x0 + 24, 20);
    c.fillStyle = 'rgba(255,255,255,0.15)'; c.fillRect(T.x0 - 12, T.y1, T.x1 - T.x0 + 24, 2);
    // contact shadow on the desk
    c.fillStyle = 'rgba(40,20,10,0.25)'; c.fillRect(T.x0 - 20, T.y1 + 20, T.x1 - T.x0 + 40, 7);
    c.restore();
  };

  // ------------------------------------------------------- surface objects
  G.WHEEL = { x: 345, r: 98 };
  G.WHEEL.y = G.SURF - G.WHEEL.r - 22;
  G.BOWL = { x: 1010, w: 124, n: 0, seeds: [] };
  G.BOTTLE = { x: 1236, y0: 176, y1: 262, tipX: 1214, tipY: 300, bub: [] };
  G.HAY = { x: 1150, amount: 1.0, strands: [] };
  G.wheelAng = 0; G.wheelV = 0;

  (function makeHay() {
    for (let i = 0; i < 90; i++) {
      const t = Math.random();
      G.HAY.strands.push({
        x: G.rand(-55, 55) * (1 - t * 0.5), y: -Math.random() * 26 * (1 - Math.abs(G.rand(-1, 1)) * 0.6),
        a: G.rand(-0.5, 0.5) + (Math.random() < 0.5 ? 0 : Math.PI), l: G.rand(18, 40), bend: G.rand(-6, 6),
        col: ['#d8c27c', '#c9b268', '#e3d398', '#b9b06a', '#cdb877'][i % 5], w: G.rand(1.2, 2.2), k: Math.random(),
      });
    }
  })();

  G.drawWheelBack = function (c) {
    const W = G.WHEEL, x = W.x, y = W.y, r = W.r;
    c.save();
    // stand
    c.fillStyle = '#b98b5c';
    c.beginPath(); c.moveTo(x - 20, y); c.lineTo(x + 20, y); c.lineTo(x + 34, G.surfY(x) + 6); c.lineTo(x - 34, G.surfY(x) + 6); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.15)'; c.fillRect(x + 8, y, 12, G.surfY(x) - y + 6);
    // back panel (cork-like wood) rotates
    c.translate(x, y);
    const g = c.createRadialGradient(-20, -25, 10, 0, 0, r);
    g.addColorStop(0, '#d9b78c'); g.addColorStop(1, '#b28659');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
    c.rotate(G.wheelAng);
    c.strokeStyle = 'rgba(110,70,40,0.25)'; c.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      c.beginPath(); c.moveTo(Math.cos(a) * 18, Math.sin(a) * 18); c.lineTo(Math.cos(a) * (r - 14), Math.sin(a) * (r - 14)); c.stroke();
    }
    c.fillStyle = 'rgba(120,80,45,0.35)';
    c.beginPath(); c.ellipse(40, 20, 7, 4, 0.5, 0, 7); c.fill();
    c.beginPath(); c.ellipse(-30, -45, 5, 3, 1.2, 0, 7); c.fill();
    c.rotate(-G.wheelAng);
    // inner shadow / running track
    c.strokeStyle = '#8f6440'; c.lineWidth = 10;
    c.beginPath(); c.arc(0, 0, r - 5, 0, 7); c.stroke();
    c.strokeStyle = 'rgba(255,240,210,0.25)'; c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, r - 10, Math.PI * 1.1, Math.PI * 1.6); c.stroke();
    // axle cap
    c.fillStyle = '#e8e2d6'; c.beginPath(); c.arc(0, 0, 11, 0, 7); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.15)'; c.beginPath(); c.arc(2, 2, 7, 0, 7); c.fill();
    c.restore();
  };
  G.drawWheelFront = function (c) {
    const W = G.WHEEL;
    c.save();
    c.strokeStyle = '#a77850'; c.lineWidth = 7;
    c.beginPath(); c.arc(W.x, W.y, W.r - 1, Math.PI * 0.15, Math.PI * 0.85); c.stroke();
    c.strokeStyle = 'rgba(255,230,200,0.35)'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(W.x, W.y, W.r - 3, Math.PI * 0.2, Math.PI * 0.8); c.stroke();
    c.restore();
  };

  G.drawBowlBack = function (c) {
    const B = G.BOWL, x = B.x, y = G.surfY(B.x) + 4;
    c.save();
    c.fillStyle = 'rgba(30,15,5,0.3)'; c.beginPath(); c.ellipse(x, y + 2, B.w / 2 + 8, 8, 0, 0, 7); c.fill();
    // inside of the bowl
    const g = c.createLinearGradient(0, y - 40, 0, y - 22);
    g.addColorStop(0, '#9fb8c4'); g.addColorStop(1, '#d9e6ea');
    c.fillStyle = g; c.beginPath(); c.ellipse(x, y - 34, B.w / 2 - 4, 10, 0, 0, 7); c.fill();
    // seeds heap in the bowl
    for (const s of B.seeds) G.spr(c, s.k, x + s.x, y - 34 + s.y, { rot: s.r, scale: 0.95 });
    c.restore();
  };
  G.drawBowlFront = function (c) {
    const B = G.BOWL, x = B.x, y = G.surfY(B.x) + 4;
    c.save();
    const g = c.createLinearGradient(x - B.w / 2, 0, x + B.w / 2, 0);
    g.addColorStop(0, '#7fa6b6'); g.addColorStop(0.35, '#c5dde5'); g.addColorStop(0.55, '#e8f2f4'); g.addColorStop(1, '#6f95a5');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x - B.w / 2, y - 34);
    c.bezierCurveTo(x - B.w / 2 + 4, y - 6, x - B.w / 2 + 14, y, x - B.w / 2 + 20, y);
    c.lineTo(x + B.w / 2 - 20, y);
    c.bezierCurveTo(x + B.w / 2 - 14, y, x + B.w / 2 - 4, y - 6, x + B.w / 2, y - 34);
    c.ellipse(x, y - 34, B.w / 2, 10, 0, 0, Math.PI, false);
    c.closePath(); c.fill();
    // rim
    c.strokeStyle = '#eef6f7'; c.lineWidth = 4;
    c.beginPath(); c.ellipse(x, y - 34, B.w / 2 - 2, 9, 0, 0, Math.PI); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(x - 30, y - 24); c.quadraticCurveTo(x - 10, y - 20, x + 6, y - 22); c.stroke();
    c.restore();
  };
  G.fillBowl = function (n) {
    const B = G.BOWL;
    const kinds = ['food_sun0', 'food_sun1', 'food_sun2', 'food_corn0', 'food_corn1', 'food_pump0', 'food_pellet0', 'food_sun0'];
    for (let i = 0; i < n; i++) {
      const layer = Math.floor(B.seeds.length / 16);
      const spread = Math.max(14, 52 - layer * 7);
      B.seeds.push({ k: kinds[(Math.random() * kinds.length) | 0], x: G.rand(-spread, spread), y: 2 - layer * 5 - Math.random() * 4, r: G.rand(0, 6.28) });
    }
    B.seeds.sort((a, b) => b.y - a.y);
  };

  G.drawBottle = function (c) {
    const B = G.BOTTLE;
    c.save();
    // holder clip on the back glass
    c.fillStyle = '#8a9499'; c.fillRect(B.x - 30, B.y0 + 40, 60, 8);
    // spout
    c.strokeStyle = '#b9c0c4'; c.lineWidth = 6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(B.x - 4, B.y1 + 20); c.lineTo(B.tipX, B.tipY); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(B.x - 6, B.y1 + 22); c.lineTo(B.tipX - 2, B.tipY - 2); c.stroke();
    c.fillStyle = '#d4d9dc'; c.beginPath(); c.arc(B.tipX, B.tipY, 4.5, 0, 7); c.fill();
    // cap
    c.fillStyle = '#5aa3c8'; c.fillRect(B.x - 18, B.y1 - 2, 36, 24);
    c.fillStyle = 'rgba(255,255,255,0.3)'; c.fillRect(B.x - 14, B.y1, 5, 20);
    // bottle body
    const g = c.createLinearGradient(B.x - 26, 0, B.x + 26, 0);
    g.addColorStop(0, 'rgba(200,225,235,0.35)'); g.addColorStop(0.3, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(170,200,210,0.35)');
    c.fillStyle = g;
    rr(c, B.x - 26, B.y0, 52, B.y1 - B.y0, 12); c.fill();
    // water
    const wl = B.y0 + 38 + Math.sin(G.t * 1.3) * 0.8;
    const gw = c.createLinearGradient(B.x - 24, 0, B.x + 24, 0);
    gw.addColorStop(0, 'rgba(120,180,210,0.45)'); gw.addColorStop(0.4, 'rgba(190,230,245,0.45)'); gw.addColorStop(1, 'rgba(100,160,195,0.45)');
    c.fillStyle = gw;
    c.save(); rr(c, B.x - 24, B.y0 + 2, 48, B.y1 - B.y0 - 4, 10); c.clip();
    c.fillRect(B.x - 26, wl, 52, B.y1 - wl);
    c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.5;
    c.beginPath(); c.ellipse(B.x, wl, 23, 3, 0, 0, 7); c.stroke();
    for (const b of B.bub) {
      c.strokeStyle = `rgba(255,255,255,${0.8 * (1 - b.t)})`; c.lineWidth = 1.2;
      c.beginPath(); c.arc(B.x + b.x, B.y1 - 6 - b.t * (B.y1 - wl - 10), b.r, 0, 7); c.stroke();
    }
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(B.x - 16, B.y0 + 14); c.lineTo(B.x - 16, B.y1 - 12); c.stroke();
    c.strokeStyle = 'rgba(80,110,120,0.5)'; c.lineWidth = 1.5;
    rr(c, B.x - 26, B.y0, 52, B.y1 - B.y0, 12); c.stroke();
    c.restore();
  };
  G.bottleBubble = function () {
    G.BOTTLE.bub.push({ x: G.rand(-10, 10), r: G.rand(2, 5), t: 0 });
  };
  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
  G.rr = rr;

  G.drawHay = function (c) {
    const H = G.HAY;
    if (H.amount <= 0.02) return;
    const x = H.x, y = G.surfY(H.x) + 3;
    c.save();
    c.lineCap = 'round';
    for (const s of H.strands) {
      if (s.k > H.amount) continue;
      c.strokeStyle = s.col; c.lineWidth = s.w;
      const sx = x + s.x * (0.5 + H.amount * 0.5), sy = y + s.y * (0.4 + H.amount * 0.6);
      const ex = sx + Math.cos(s.a) * s.l, ey = sy + Math.sin(s.a) * s.l * 0.35;
      c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo((sx + ex) / 2, (sy + ey) / 2 + s.bend, ex, ey); c.stroke();
    }
    c.restore();
  };

  // seed dish on the desk (child's food source)
  const dishSeeds = [];
  (function () {
    const kinds = ['food_sun0', 'food_sun1', 'food_sun2', 'food_corn0', 'food_pump0', 'food_pellet0', 'food_carrot0', 'food_corn1'];
    for (let i = 0; i < 46; i++) {
      const layer = Math.floor(i / 14);
      const sp = 62 - layer * 14;
      dishSeeds.push({ k: kinds[i % kinds.length], x: G.rand(-sp, sp), y: -layer * 7 - Math.random() * 5, r: G.rand(0, 6.28) });
    }
  })();
  G.drawDish = function (c, pulse) {
    const x = G.DISH.x, y = G.DISH.y + 26;
    c.save();
    c.fillStyle = 'rgba(40,20,10,0.3)'; c.beginPath(); c.ellipse(x, y + 4, 96, 13, 0, 0, 7); c.fill();
    c.fillStyle = '#8b5a3a'; c.beginPath(); c.ellipse(x, y - 46, 84, 14, 0, 0, 7); c.fill();
    for (const s of dishSeeds) G.spr(c, s.k, x + s.x, y - 46 + s.y + 4, { rot: s.r, scale: 1.25 });
    const g = c.createLinearGradient(x - 90, 0, x + 90, 0);
    g.addColorStop(0, '#c8763f'); g.addColorStop(0.4, '#eaa46a'); g.addColorStop(1, '#a65a2c');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x - 90, y - 46);
    c.bezierCurveTo(x - 86, y - 10, x - 60, y, x - 40, y);
    c.lineTo(x + 40, y);
    c.bezierCurveTo(x + 60, y, x + 86, y - 10, x + 90, y - 46);
    c.ellipse(x, y - 46, 90, 15, 0, 0, Math.PI, false);
    c.closePath(); c.fill();
    c.strokeStyle = '#f0c08d'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(x, y - 46, 88, 14, 0, 0, Math.PI); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(x - 60, y - 30); c.quadraticCurveTo(x - 30, y - 22, x, y - 24); c.stroke();
    c.restore();
  };

  // ------------------------------------------------------------ particles
  G.dirt = function (x, y, vx, vy, n, col) {
    for (let i = 0; i < n; i++) {
      G.parts.push({
        x, y, vx: vx + G.rand(-40, 40), vy: vy + G.rand(-50, 10), life: G.rand(0.5, 0.9), t: 0,
        r: G.rand(1.2, 3.4), col: col || ['#6b4528', '#7d5334', '#5a3a22', '#8a6040'][(Math.random() * 4) | 0], g: 520,
        sh: Array.from({ length: 6 }, () => G.rand(0.7, 1.15)), rot: G.rand(0, 6.28),
      });
    }
  };
  // soft dust cloud
  G.puff = function (x, y, n, col, size, alpha) {
    for (let i = 0; i < n; i++) {
      G.parts.push({ x: x + G.rand(-6, 6), y: y + G.rand(-4, 4), vx: G.rand(-30, 30), vy: G.rand(-30, -5), life: G.rand(0.7, 1.3), t: 0, r: G.rand(4, 8) * (size || 1), col: 'puff', pc: col || '122,88,58', pa: alpha || 0.3, g: -8 });
    }
  };
  G.sparkle = function (x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, v = G.rand(30, 110);
      G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life: G.rand(0.6, 1.1), t: 0, r: G.rand(2, 4), col: 'spark', g: 40 });
    }
  };
  G.updateParts = function (dt) {
    for (const p of G.parts) {
      p.t += dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 1 - 1.5 * dt;
    }
    G.parts = G.parts.filter(p => p.t < p.life);
  };
  G.drawParts = function (c) {
    c.save();
    for (const p of G.parts) {
      const a = 1 - p.t / p.life;
      if (p.col === 'spark') {
        c.fillStyle = `rgba(255,244,200,${a})`;
        c.beginPath();
        const r = p.r * (0.6 + a);
        c.moveTo(p.x, p.y - r * 2); c.lineTo(p.x + r * 0.5, p.y - r * 0.5); c.lineTo(p.x + r * 2, p.y); c.lineTo(p.x + r * 0.5, p.y + r * 0.5);
        c.lineTo(p.x, p.y + r * 2); c.lineTo(p.x - r * 0.5, p.y + r * 0.5); c.lineTo(p.x - r * 2, p.y); c.lineTo(p.x - r * 0.5, p.y - r * 0.5);
        c.fill();
      } else if (p.col === 'puff') {
        const r = p.r * (1 + 1.6 * p.t / p.life);
        const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        g.addColorStop(0, `rgba(${p.pc},${p.pa * a})`); g.addColorStop(1, `rgba(${p.pc},0)`);
        c.globalAlpha = 1;
        c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.fill();
      } else if (p.col === 'shred') {
        c.strokeStyle = `rgba(245,240,230,${a})`; c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(p.x - 4, p.y); c.lineTo(p.x + 4, p.y + 1.5); c.stroke();
      } else if (p.sh) {
        // an irregular little crumb of soil, lit from above
        c.globalAlpha = Math.min(1, a * 2);
        c.fillStyle = p.col;
        c.beginPath();
        for (let i = 0; i < 6; i++) {
          const an = p.rot + i * 1.047, rr = p.r * p.sh[i];
          i ? c.lineTo(p.x + Math.cos(an) * rr, p.y + Math.sin(an) * rr) : c.moveTo(p.x + Math.cos(an) * rr, p.y + Math.sin(an) * rr);
        }
        c.closePath(); c.fill();
        c.fillStyle = 'rgba(255,230,190,0.22)';
        c.beginPath(); c.arc(p.x - p.r * 0.25, p.y - p.r * 0.3, p.r * 0.45, 0, 7); c.fill();
      } else {
        c.globalAlpha = Math.min(1, a * 2);
        c.fillStyle = p.col;
        c.beginPath(); c.arc(p.x, p.y, p.r, 0, 7); c.fill();
      }
    }
    c.restore();
  };
})();
