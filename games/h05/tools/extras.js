// Ear and paw sprites (small parts drawn separately so they can move at runtime).
'use strict';
(function (global) {
  const { mulberry32, clamp, lerp, mix3 } = global.FurGen;
  const rgb = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a == null ? 1 : a) + ')';

  // Ear: base at bottom-centre of the canvas. inner: 0..1 how much of the inner (pink) side is visible.
  function renderEar(pal, inner, seed) {
    const S = 2, W = 64, H = 64;
    const c = document.createElement('canvas'); c.width = W * S; c.height = H * S;
    const x = c.getContext('2d'); x.scale(S, S);
    const rnd = mulberry32(seed || 5);
    const bx = W / 2, by = H - 6, w = 15, h = 27;
    const shape = (k) => {
      x.beginPath();
      x.moveTo(bx - w * 0.62 * k, by);
      x.bezierCurveTo(bx - w * 1.18 * k, by - h * 0.45 * k, bx - w * 0.95 * k, by - h * 1.02 * k, bx + w * 0.05, by - h * k);
      x.bezierCurveTo(bx + w * 1.0 * k, by - h * 0.98 * k, bx + w * 1.15 * k, by - h * 0.4 * k, bx + w * 0.62 * k, by);
      x.closePath();
    };
    // outer skin
    shape(1);
    let g = x.createLinearGradient(0, by - h, 0, by);
    g.addColorStop(0, rgb(mix3(pal.earOut, [255, 230, 225], 0.25)));
    g.addColorStop(1, rgb(mix3(pal.earOut, [40, 30, 30], 0.25)));
    x.fillStyle = g; x.fill();
    if (inner > 0) {
      x.save(); shape(1); x.clip();
      x.translate(bx + w * 0.15 * (1 - inner), by);
      x.scale(0.62 * (0.45 + inner * 0.55), 0.8);
      x.translate(-bx, -by);
      shape(1);
      g = x.createRadialGradient(bx, by - h * 0.15, 2, bx, by - h * 0.55, h * 0.9);
      g.addColorStop(0, rgb(mix3(pal.earIn, [90, 50, 50], 0.45)));
      g.addColorStop(0.45, rgb(pal.earIn));
      g.addColorStop(1, rgb(mix3(pal.earIn, [255, 235, 230], 0.35)));
      x.fillStyle = g; x.globalAlpha = 0.8; x.fill();
      // faint vessels
      x.globalAlpha = 0.22; x.strokeStyle = rgb([170, 70, 80]); x.lineWidth = 0.5;
      for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(bx + (i - 1) * 3, by - 3); x.quadraticCurveTo(bx + (i - 1) * 6 + 2, by - h * 0.45, bx + (i - 1) * 7, by - h * 0.75); x.stroke(); }
      x.restore();
    }
    // rim
    x.save(); shape(1); x.lineWidth = 1.3; x.strokeStyle = rgb(pal.earRim, 0.75); x.stroke(); x.restore();
    // translucency glow at the top edge
    x.save(); shape(1); x.clip();
    g = x.createLinearGradient(0, by - h, 0, by - h * 0.55); g.addColorStop(0, 'rgba(255,215,205,0.35)'); g.addColorStop(1, 'rgba(255,215,205,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H); x.restore();
    // fine hairs on the outer side and base fur
    x.lineCap = 'round';
    for (let i = 0; i < 420; i++) {
      const t = rnd(); const yy = by - h * (0.05 + 0.9 * Math.pow(rnd(), 1.3)); const side = rnd() < 0.5 ? -1 : 1;
      const xx = bx + side * w * (0.2 + 0.75 * rnd()) * (1 - (by - yy) / h * 0.5);
      x.strokeStyle = rgb(mix3(pal.earOut, rnd() < 0.5 ? pal.back : [255, 255, 255], 0.3 + rnd() * 0.3), 0.22 + rnd() * 0.25);
      x.lineWidth = 0.35; x.beginPath(); x.moveTo(xx, yy); x.lineTo(xx + side * (1 + rnd() * 2), yy - 1 - rnd() * 2); x.stroke();
    }
    // fur collar at the base (fades into the head)
    for (let i = 0; i < 380; i++) {
      const xx = bx + (rnd() - 0.5) * w * 1.6, yy = by + 3 - rnd() * 9;
      x.strokeStyle = rgb(mix3(pal.back, pal.side, rnd()), 0.5 + rnd() * 0.4);
      x.lineWidth = 0.7; x.beginPath(); x.moveTo(xx, yy + 4); x.lineTo(xx + (rnd() - 0.5) * 3, yy - 2 - rnd() * 4); x.stroke();
    }
    return { canvas: c, baseX: bx * S, baseY: by * S, scale: S };
  }

  // Paws. type 'front' (small hand with four fingers) or 'hind' (furry foot with pink toes)
  function renderPaw(type, pal, seed) {
    const S = 2, W = 48, H = 40;
    const c = document.createElement('canvas'); c.width = W * S; c.height = H * S;
    const x = c.getContext('2d'); x.scale(S, S); x.lineCap = 'round';
    const rnd = mulberry32(seed || 9);
    const skin = [238, 186, 178], skinD = [205, 140, 135];
    const fur = pal.belly;
    const cx = W / 2, cy = 12;
    if (type === 'front') {
      // wrist fur
      for (let i = 0; i < 160; i++) { const a = rnd() * Math.PI * 2, r = rnd() * 7; const xx = cx + Math.cos(a) * r, yy = cy + Math.sin(a) * r * 0.8; x.strokeStyle = rgb(mix3(fur, [200, 195, 190], rnd() * 0.4), 0.8); x.lineWidth = 0.8; x.beginPath(); x.moveTo(xx, yy - 3); x.lineTo(xx + (rnd() - 0.5) * 2, yy + 3); x.stroke(); }
      // palm
      let g = x.createRadialGradient(cx, cy + 7, 1, cx, cy + 7, 7); g.addColorStop(0, rgb(skin)); g.addColorStop(1, rgb(skinD));
      x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy + 7, 5.5, 4, 0, 0, Math.PI * 2); x.fill();
      // fingers
      for (let f = 0; f < 4; f++) {
        const fx = cx - 4.5 + f * 3, fy = cy + 10.5 + (f === 0 || f === 3 ? -0.8 : 0.4);
        x.strokeStyle = rgb(skinD); x.lineWidth = 2.1; x.beginPath(); x.moveTo(fx * 0.7 + cx * 0.3, cy + 8); x.lineTo(fx, fy); x.stroke();
        x.strokeStyle = rgb(skin); x.lineWidth = 1.5; x.beginPath(); x.moveTo(fx * 0.7 + cx * 0.3, cy + 8); x.lineTo(fx, fy); x.stroke();
        x.fillStyle = 'rgba(250,240,235,0.9)'; x.beginPath(); x.arc(fx, fy + 0.6, 0.45, 0, Math.PI * 2); x.fill();
      }
    } else {
      // furry hind foot (Phodopus = "furry foot")
      let g = x.createRadialGradient(cx, cy + 6, 1, cx, cy + 6, 11); g.addColorStop(0, rgb(skin)); g.addColorStop(1, rgb(skinD));
      x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy + 6, 10, 5, 0, 0, Math.PI * 2); x.fill();
      for (let f = 0; f < 5; f++) { const fx = cx - 8 + f * 1.2 - (f === 4 ? 0 : 0), fy = cy + 8 + Math.abs(f - 2) * 0.5; x.fillStyle = rgb(skin); x.beginPath(); x.ellipse(cx - 10 + f * 1.1, cy + 5.5 + f * 0.9, 1.4, 1.1, 0, 0, Math.PI * 2); x.fill(); }
      for (let i = 0; i < 520; i++) { const xx = cx - 9 + rnd() * 20, yy = cy + rnd() * 10; x.strokeStyle = rgb(mix3(fur, [210, 205, 200], rnd() * 0.5), 0.55 + rnd() * 0.35); x.lineWidth = 0.6; x.beginPath(); x.moveTo(xx, yy); x.lineTo(xx - 2 - rnd() * 3, yy + (rnd() - 0.4) * 2); x.stroke(); }
    }
    return { canvas: c, ax: cx * S, ay: cy * S, scale: S };
  }

  global.Extras = { renderEar, renderPaw, rgb };
})(window);
