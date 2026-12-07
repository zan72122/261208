// Interaction smoke test: drives taps/drags like a child would and saves screenshots.
// node tools/interact.js outdir
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const out = process.argv[2] || path.join(__dirname, '..', 'shots');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  await page.goto('file://' + path.join(__dirname, '..', 'index.html'));
  await page.waitForFunction(() => window.__h06 && window.__h06.ham);
  const snap = async (name) => {
    await page.evaluate(() => window.__h06.render());
    await page.screenshot({ path: path.join(out, name + '.png') });
    const st = await page.evaluate(() => { const h = window.__h06.ham; const w = window.__h06.world; return { t: +w.t.toFixed(1), x: h.x | 0, pouch: +h.pouch.toFixed(2), sleep: +h.p.sleep.toFixed(2), tissues: w.tissues.map((t) => t.state + ':' + (t.x | 0)), seeds: w.seeds.length, gimmick: w.gimmick, night: +w.night.toFixed(2) }; });
    console.log(name, JSON.stringify(st));
  };
  const tap = async (x, y) => { await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up(); };
  const drag = async (x0, y0, x1, y1, steps = 12) => {
    await page.mouse.move(x0, y0); await page.mouse.down();
    for (let i = 1; i <= steps; i++) { await page.mouse.move(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); await page.waitForTimeout(16); }
    await page.mouse.up();
  };
  await page.waitForTimeout(500);
  // wake the sleeping hamster by tapping it
  const h0 = await page.evaluate(() => { const h = window.__h06.ham; return { x: h.x, y: h.y }; });
  await tap(h0.x - 40, h0.y - 50);
  await page.waitForTimeout(1500);
  await snap('i01_woken');
  // tap the tissue box twice
  await tap(1470, 760);
  await page.waitForTimeout(400);
  await snap('i02_tissue_flying');
  await tap(1470, 760);
  await page.waitForTimeout(1600);
  await snap('i03_tissues_landed');
  // drag a tissue from the box into the cage
  await drag(1460, 740, 700, 560, 20);
  await page.waitForTimeout(150);
  await snap('i04_dragged_drop');
  await page.waitForTimeout(1500);
  // tap the bowl
  await tap(1150, 680);
  await page.waitForTimeout(800);
  await snap('i05_seeds');
  // tap the glass
  await tap(900, 420);
  await page.waitForTimeout(200);
  await snap('i06_glass_tap');
  // stroke the hamster
  const h1 = await page.evaluate(() => { const h = window.__h06.ham; return { x: h.x, y: h.y, k: h.k }; });
  await drag(h1.x - 120 * h1.k, h1.y - 90 * h1.k, h1.x + 60 * h1.k, h1.y - 100 * h1.k, 25);
  await snap('i07_petting');
  // let the world run (gimmick happens)
  await page.evaluate(() => window.__h06.skip(40));
  await snap('i08_after40');
  await page.evaluate(() => window.__h06.skip(40));
  await snap('i09_after80');
  await page.evaluate(() => window.__h06.skip(50));
  await snap('i10_night');
  await page.evaluate(() => window.__h06.skip(100));
  await snap('i11_morning');
  await page.evaluate(() => window.__h06.skip(25));
  await snap('i12_daysleep');
  // tap nest twice to wake
  await tap(282, 600); await page.waitForTimeout(300); await tap(282, 600);
  await page.evaluate(() => window.__h06.skip(5));
  await snap('i13_woken_again');
  if (errors.length) console.log('ERRORS:\n' + errors.join('\n'));
  else console.log('no errors');
  await browser.close();
})();
