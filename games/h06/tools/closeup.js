// Close-up screenshots of the hamster (for checking fur / tissue detail).
// node tools/closeup.js outdir t1,t2,...   (env DSF, W, H, PREFIX, SCRIPT=js run before each shot)
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const out = process.argv[2] || path.join(__dirname, '..', 'shots');
  const times = (process.argv[3] || '0,10,20').split(',').map(Number);
  const w = +(process.env.W || 1600), h = +(process.env.H || 900), dsf = +(process.env.DSF || 2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dsf });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  await page.goto('file://' + path.join(__dirname, '..', 'index.html'));
  await page.waitForFunction(() => window.__h06 && window.__h06.ham, null, { timeout: 15000 });
  if (process.env.SCRIPT) await page.evaluate(process.env.SCRIPT);
  let cur = 0;
  const prefix = process.env.PREFIX || 'close';
  for (const t of times) {
    if (t - cur > 0) await page.evaluate((d) => window.__h06.skip(d), t - cur);
    cur = t;
    await page.evaluate(() => window.__h06.render());
    const r = await page.evaluate(() => {
      const H = window.__h06, ham = H.ham, v = H.view, k = ham.k;
      const dpr = window.devicePixelRatio || 1;
      const cx = ham.x + ham.dir * 30 * k, cy = ham.y - 80 * k;
      const sx = (cx * v.s + v.ox) / dpr, sy = (cy * v.s + v.oy) / dpr;
      const half = 230 * k * v.s / dpr;
      return { x: sx - half, y: sy - half * 0.75, w: half * 2, h: half * 1.5,
        st: { t: +H.world.t.toFixed(1), task: ham.task, paw: ham.paw, pouch: +ham.pouch.toFixed(2), wad: ham.wad,
          mess: Object.fromEntries(Object.entries(ham.mess).map(([a, b]) => [a, +b.toFixed(2)])), lint: ham.lint.length,
          sink: +ham.sink.toFixed(2), zoom: +v.zoom.toFixed(2), inNest: ham.inNest } };
    });
    const clip = { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(w - Math.max(0, r.x), r.w), height: Math.min(h - Math.max(0, r.y), r.h) };
    console.log('t=' + t, JSON.stringify(r.st));
    await page.screenshot({ path: path.join(out, `${prefix}_${String(t).padStart(3, '0')}.png`), clip });
  }
  if (errors.length) console.log('ERRORS:\n' + errors.join('\n'));
  await browser.close();
})();
