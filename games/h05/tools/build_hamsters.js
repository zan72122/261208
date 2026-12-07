// Executed inside gen.html by run_gen.mjs: renders every pose for each of the ten individuals and returns files.
async function main() {
  const out = {}, meta = { sprites: {}, ears: {}, paws: {}, indiv: [] };
  const poses = ['walk', 'front', 'sit', 'sleepSide', 'sleepBack', 'sleepFront'];
  const IND = Hams.INDIV;
  const rows = [];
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
  // silhouette as a star polygon around the centroid, with the fur colour just inside the edge
  function contour(cv, N) {
    const w = cv.width, h = cv.height, d = cv.getContext('2d').getImageData(0, 0, w, h).data;
    const A = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : d[(y * w + x) * 4 + 3];
    let sx = 0, sy = 0, n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (A(x, y) > 128) { sx += x; sy += y; n++; }
    const cx = sx / n, cy = sy / n, R = Math.hypot(w, h), pts = [];
    for (let k = 0; k < N; k++) {
      const a = k / N * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
      let last = 0;
      for (let r = 0; r < R; r += 0.5) { const x = Math.round(cx + dx * r), y = Math.round(cy + dy * r); if (x < 0 || y < 0 || x >= w || y >= h) break; if (A(x, y) > 128) last = r; }
      let cr = 0, cg = 0, cb = 0, cn = 0;
      for (let r = last - 9; r <= last - 3; r += 1) for (let j = -1; j <= 1; j++) {
        const x = Math.round(cx + dx * r - dy * j), y = Math.round(cy + dy * r + dx * j);
        const i = (y * w + x) * 4; if (x < 0 || y < 0 || x >= w || y >= h || d[i + 3] < 220) continue;
        cr += d[i]; cg += d[i + 1]; cb += d[i + 2]; cn++;
      }
      if (!cn) { cr = 140; cg = 130; cb = 120; cn = 1; }
      pts.push(Math.round(cx + dx * last), Math.round(cy + dy * last), Math.round(cr / cn), Math.round(cg / cn), Math.round(cb / cn));
    }
    return pts;
  }
  let seed = 11;
  for (let id = 0; id < IND.length; id++) {
    const ind = Object.assign({ seed: 40 + id }, IND[id]);
    const key = 'i' + id;
    const row = [];
    for (const pose of poses) {
      const r = Hams.renderPose(pose, ind, seed++);
      const { c, x0, y0 } = crop(r.canvas, 2);
      const A = {};
      for (const [k, a] of Object.entries(r.anchors)) {
        A[k] = { x: +(a.x - x0).toFixed(1), y: +(a.y - y0).toFixed(1), z: +a.z.toFixed(3), nx: +a.nv[0].toFixed(3), ny: +a.nv[1].toFixed(3), nz: +a.nv[2].toFixed(3), r: +a.r.toFixed(1) };
        if (r.extra[k]) Object.assign(A[k], r.extra[k]);
      }
      let lid = null;
      if (r.anchors.eyeN && r.anchors.eyeN.nv[2] > 0.1) lid = sampleRing(r.canvas, r.anchors.eyeN.x, r.anchors.eyeN.y, r.anchors.eyeN.r * 1.25, r.anchors.eyeN.r * 1.7);
      const name = 'ham_' + pose + '_' + key;
      const m = { w: c.width, h: c.height, footY: r.footY - y0, bbox: [r.bbox[0] - x0, r.bbox[1] - y0, r.bbox[2] - x0, r.bbox[3] - y0], scale: Hams.POSES[pose].scale, anchors: A, lid };
      if (Hams.POSES[pose].asleep) m.poly = contour(c, 120);
      meta.sprites[name] = m;
      out['assets/' + name + '.webp'] = c.toDataURL('image/webp', 0.9);
      row.push(c);
    }
    const P = Hams.makePal(ind);
    for (const [k, inner] of [['n', 0.6], ['f', 0.0]]) {
      const e = Extras.renderEar(P, inner, k === 'n' ? 3 + id * 2 : 4 + id * 2);
      out['assets/ear_' + key + '_' + k + '.webp'] = e.canvas.toDataURL('image/webp', 0.92);
      meta.ears[key + '_' + k] = { w: e.canvas.width, h: e.canvas.height, bx: e.baseX, by: e.baseY, s: e.scale };
      row.push(e.canvas);
    }
    meta.indiv.push({ base: ind.base, size: ind.size, side: P.side.map(Math.round), back: P.back.map(Math.round), belly: P.belly.map(Math.round), earOut: P.earOut.map(Math.round), earIn: P.earIn.map(Math.round), earRim: P.earRim.map(Math.round) });
    rows.push(row);
  }
  for (const t of ['front', 'hind']) {
    const p = Extras.renderPaw(t, Hams.PAL.normal, t === 'front' ? 9 : 12);
    out['assets/paw_' + t + '.webp'] = p.canvas.toDataURL('image/webp', 0.92);
    meta.paws[t] = { w: p.canvas.width, h: p.canvas.height, ax: p.ax, ay: p.ay, s: p.scale };
  }
  // contact sheet: one row per individual
  const cw = 200, ch = 170, cols = 8;
  const sheet = document.createElement('canvas'); sheet.width = cols * cw; sheet.height = rows.length * ch;
  const sx = sheet.getContext('2d'); sx.fillStyle = '#e9e0d0'; sx.fillRect(0, 0, sheet.width, sheet.height);
  rows.forEach((row, j) => row.forEach((cv, i) => { const s = Math.min((cw - 8) / cv.width, (ch - 8) / cv.height, 1); sx.drawImage(cv, i * cw + (cw - cv.width * s) / 2, j * ch + (ch - cv.height * s) / 2, cv.width * s, cv.height * s); }));
  out['shots/gen_hamsters_sheet.png'] = sheet.toDataURL('image/png');
  // line-up of the ten (walk pose, true relative size)
  const lu = document.createElement('canvas'); lu.width = 1600; lu.height = 520;
  const lx = lu.getContext('2d'); lx.fillStyle = '#efe6d6'; lx.fillRect(0, 0, lu.width, lu.height);
  rows.forEach((row, j) => {
    const cv = row[0], s = 0.62 * IND[j].size, cx = 160 + (j % 5) * 320, by = j < 5 ? 235 : 495;
    lx.fillStyle = 'rgba(80,60,40,0.18)'; lx.beginPath(); lx.ellipse(cx, by - 4, 110 * s, 12 * s, 0, 0, Math.PI * 2); lx.fill();
    lx.drawImage(cv, cx - cv.width * s / 2, by - cv.height * s, cv.width * s, cv.height * s);
  });
  out['shots/gen_individuals_lineup.png'] = lu.toDataURL('image/png');
  out.__json = { 'assets/hamsters.json': meta };
  return out;
}
