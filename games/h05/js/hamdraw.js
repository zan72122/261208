// Small living details drawn every frame on top of the fur sprites: eyes (with blinks), nose, whiskers.
'use strict';
(function (global) {
  const TAU = Math.PI * 2;

  // e: {x, y, r, sx, rot}  open: 0 (closed) .. 1 (open)
  function drawEye(ctx, e, open, lid, s) {
    s = s || 1;
    const r = e.r * s;
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.rot || 0);
    ctx.scale(e.sx || 1, 1);
    // socket / eyelid colour (matches the surrounding fur)
    ctx.fillStyle = lid;
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.12, r * 1.1, 0, 0, TAU); ctx.fill();
    if (open > 0.08) {
      const ry = r * open;
      ctx.save();
      ctx.beginPath(); ctx.ellipse(0, r * (1 - open) * 0.15, r, ry, 0, 0, TAU); ctx.clip();
      let g = ctx.createRadialGradient(-r * 0.15, -r * 0.2, r * 0.05, 0, 0, r * 1.05);
      g.addColorStop(0, '#2c2321'); g.addColorStop(0.55, '#110d0c'); g.addColorStop(1, '#030202');
      ctx.fillStyle = g; ctx.fillRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4);
      // reflection of the room: soft window light + crisp glint
      g = ctx.createRadialGradient(-r * 0.32, -r * 0.38, 0, -r * 0.32, -r * 0.38, r * 0.62);
      g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath(); ctx.ellipse(-r * 0.3, -r * 0.36, r * 0.2, r * 0.16, -0.5, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(r * 0.38, r * 0.34, r * 0.08, 0, TAU); ctx.fill();
      // lower rim catch-light
      ctx.strokeStyle = 'rgba(180,190,210,0.18)'; ctx.lineWidth = r * 0.12;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.86, 0.3, 1.6); ctx.stroke();
      ctx.restore();
      // lid edge shadow
      ctx.strokeStyle = 'rgba(25,18,16,0.55)'; ctx.lineWidth = Math.max(0.6, r * 0.1);
      ctx.beginPath(); ctx.ellipse(0, r * (1 - open) * 0.15, r * 1.0, ry * 1.0, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    } else {
      // closed: a soft curved slit
      ctx.strokeStyle = 'rgba(35,26,23,0.85)'; ctx.lineWidth = Math.max(0.8, r * 0.16); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-r * 0.85, -r * 0.05); ctx.quadraticCurveTo(0, r * 0.38, r * 0.85, -r * 0.05); ctx.stroke();
    }
    ctx.restore();
  }

  // nose: pink, slightly glossy. size in px. dir: -1 facing left, 1 right, 0 facing viewer.
  function drawNose(ctx, x, y, size, dir, twitch) {
    const tw = twitch || 0;
    ctx.save();
    ctx.translate(x, y + tw * size * 0.18);
    ctx.scale(1 + tw * 0.08, 1 - tw * 0.05);
    const g = ctx.createRadialGradient(-size * 0.2, -size * 0.25, size * 0.05, 0, 0, size);
    g.addColorStop(0, '#f6c9c6'); g.addColorStop(0.6, '#e3a09d'); g.addColorStop(1, '#c47c7b');
    ctx.fillStyle = g;
    ctx.beginPath();
    if (dir === 0) {
      ctx.moveTo(0, size * 0.55);
      ctx.bezierCurveTo(-size * 0.2, size * 0.3, -size * 0.85, size * 0.05, -size * 0.7, -size * 0.35);
      ctx.bezierCurveTo(-size * 0.5, -size * 0.75, size * 0.5, -size * 0.75, size * 0.7, -size * 0.35);
      ctx.bezierCurveTo(size * 0.85, size * 0.05, size * 0.2, size * 0.3, 0, size * 0.55);
    } else {
      ctx.ellipse(0, 0, size * 0.62, size * 0.5, dir * 0.3, 0, TAU);
    }
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(-size * 0.18, -size * 0.25, size * 0.18, size * 0.1, -0.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(150,80,80,0.6)'; ctx.lineWidth = Math.max(0.5, size * 0.09); ctx.lineCap = 'round';
    ctx.beginPath();
    if (dir === 0) { ctx.moveTo(0, size * 0.1); ctx.lineTo(0, size * 0.9); }
    else { ctx.moveTo(dir * size * 0.2, size * 0.2); ctx.lineTo(dir * size * 0.05, size * 0.85); }
    ctx.stroke();
    ctx.restore();
  }

  // whiskers fanning from (x,y). dir: -1 left / 1 right. len px. phase animates whisking.
  function drawWhiskers(ctx, x, y, dir, len, phase, alpha, n) {
    n = n || 6;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const ang = (-0.42 + k * 0.78) + Math.sin(phase + i * 0.7) * 0.06;
      const L = len * (0.75 + 0.35 * Math.sin(i * 2.3 + 1) * 0.5 + (i % 2) * 0.12);
      const dx = Math.cos(ang) * L * dir, dy = Math.sin(ang) * L;
      ctx.strokeStyle = 'rgba(250,248,244,' + (alpha * (0.55 + 0.35 * (i % 2))).toFixed(3) + ')';
      ctx.lineWidth = Math.max(0.5, len * 0.012) * (1.1 - k * 0.3);
      ctx.beginPath();
      ctx.moveTo(x + dir * len * 0.02, y + (k - 0.5) * len * 0.06);
      ctx.quadraticCurveTo(x + dx * 0.55, y + dy * 0.55 - L * 0.02, x + dx, y + dy + L * 0.12);
      ctx.stroke();
    }
    ctx.restore();
  }

  global.HamDraw = { drawEye, drawNose, drawWhiskers };
})(window);
