// Executed inside gen.html by run_gen.mjs: renders every pose x coat and returns files.
async function main() {
  const out = {}, meta = { sprites: {}, ears: {}, paws: {} };
  const poses = ['walk', 'front', 'sit', 'sleepSide', 'sleepBack', 'sleepFront'];
  const pals = ['normal', 'pearl', 'sapphire', 'pudding'];
  const sheetCells = [];
  function crop(cv, pad) {
    const x = cv.getContext('2d'); const d = x.getImageData(0, 0, cv.width, cv.height).data;
    let x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0;
    for (let y = 0; y < cv.height; y++) for (let xx = 0; xx < cv.width; xx++) if (d[(y * cv.width + xx) * 4 + 3] > 4) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(cv.width - 1, x1 + pad); y1 = Math.min(cv.height - 1, y1 + pad);
    const c = document.createElement('canvas'); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
    c.getContext('2d').drawImage(cv, -x0, -y0);
    return { c, x0, y0 };
  }
  function sampleRing(cv, x, y, r0, r1) {
    const ctx = cv.getContext('2d'); const R = Math.ceil(r1);
    const d = ctx.getImageData(Math.round(x - R), Math.round(y - R), 2 * R + 1, 2 * R + 1).data;
    let s = [0, 0, 0], n = 0;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const dd = Math.hypot(i, j); if (dd < r0 || dd > r1) continue;
      const k = ((j + R) * (2 * R + 1) + (i + R)) * 4; if (d[k + 3] < 200) continue;
      s[0] += d[k]; s[1] += d[k + 1]; s[2] += d[k + 2]; n++;
    }
    return n ? s.map(v => Math.round(v / n)) : [120, 110, 100];
  }
  let seed = 11;
  for (const pose of poses) for (const pal of pals) {
    const r = Hams.renderPose(pose, pal, seed++);
    const { c, x0, y0 } = crop(r.canvas, 2);
    const A = {};
    for (const [k, a] of Object.entries(r.anchors)) {
      A[k] = { x: +(a.x - x0).toFixed(1), y: +(a.y - y0).toFixed(1), z: +a.z.toFixed(3), nx: +a.nv[0].toFixed(3), ny: +a.nv[1].toFixed(3), nz: +a.nv[2].toFixed(3), r: +a.r.toFixed(1) };
    }
    let lid = null;
    if (r.anchors.eyeN && r.anchors.eyeN.nv[2] > 0.1) lid = sampleRing(r.canvas, r.anchors.eyeN.x, r.anchors.eyeN.y, r.anchors.eyeN.r * 1.25, r.anchors.eyeN.r * 1.7);
    const name = 'ham_' + pose + '_' + pal;
    meta.sprites[name] = { w: c.width, h: c.height, footY: r.footY - y0, bbox: [r.bbox[0] - x0, r.bbox[1] - y0, r.bbox[2] - x0, r.bbox[3] - y0], scale: Hams.POSES[pose].scale, anchors: A, lid };
    out['assets/' + name + '.webp'] = c.toDataURL('image/webp', 0.9);
    sheetCells.push(c);
  }
  for (const pal of pals) {
    const P = Hams.PAL[pal];
    for (const [k, inner] of [['n', 0.6], ['f', 0.0]]) {
      const e = Extras.renderEar(P, inner, k === 'n' ? 3 : 4);
      out['assets/ear_' + pal + '_' + k + '.webp'] = e.canvas.toDataURL('image/webp', 0.92);
      meta.ears[pal + '_' + k] = { w: e.canvas.width, h: e.canvas.height, bx: e.baseX, by: e.baseY, s: e.scale };
      sheetCells.push(e.canvas);
    }
  }
  for (const t of ['front', 'hind']) {
    const p = Extras.renderPaw(t, Hams.PAL.normal, t === 'front' ? 9 : 12);
    out['assets/paw_' + t + '.webp'] = p.canvas.toDataURL('image/webp', 0.92);
    meta.paws[t] = { w: p.canvas.width, h: p.canvas.height, ax: p.ax, ay: p.ay, s: p.scale };
    sheetCells.push(p.canvas);
  }
  // contact sheet of everything generated
  const cols = 8, cw = 300, ch = 260;
  const sheet = document.createElement('canvas'); sheet.width = cols * cw; sheet.height = Math.ceil(sheetCells.length / cols) * ch;
  const sx = sheet.getContext('2d'); sx.fillStyle = '#e9e0d0'; sx.fillRect(0, 0, sheet.width, sheet.height);
  sheetCells.forEach((cv, i) => { const s = Math.min((cw - 10) / cv.width, (ch - 10) / cv.height, 1); sx.drawImage(cv, (i % cols) * cw + (cw - cv.width * s) / 2, ((i / cols) | 0) * ch + (ch - cv.height * s) / 2, cv.width * s, cv.height * s); });
  out['shots/gen_hamsters_sheet.png'] = sheet.toDataURL('image/png');
  out.__json = { 'assets/hamsters.json': meta };
  return out;
}
