// Screenshot helper: node tools/shoot.js [outdir] [times...]
// Loads index.html via file://, fast-forwards the simulation with the debug hook
// and saves screenshots.  Used for visual checks only.
const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const out = process.argv[2] || path.join(__dirname, '..', 'shots');
  const times = (process.argv[3] || '0,5,12,22,30,36,45').split(',').map(Number);
  const w = +(process.env.W || 1600), h = +(process.env.H || 900);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: +(process.env.DSF || 1) });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  await page.goto('file://' + path.join(__dirname, '..', 'index.html'));
  await page.waitForFunction(() => window.__h06 && window.__h06.ham, null, { timeout: 15000 });
  // freeze real-time loop influence: we only use skip()
  let cur = 0;
  const prefix = process.env.PREFIX || 'shot';
  for (const t of times) {
    const d = t - cur;
    if (d > 0) await page.evaluate((d) => window.__h06.skip(d), d);
    cur = t;
    if (process.env.ACTION) await page.evaluate(process.env.ACTION);
    await page.evaluate(() => window.__h06.render());
    const st = await page.evaluate(() => { const h = window.__h06.ham; return { x: h.x | 0, y: h.y | 0, pouch: +h.pouch.toFixed(2), stack: h.stack.length, gimmick: window.__h06.world.gimmick, nest: window.__h06.nest.stage, inNest: h.inNest, tissues: window.__h06.world.tissues.length }; });
    console.log('t=' + t, JSON.stringify(st));
    await page.screenshot({ path: path.join(out, `${prefix}_${String(t).padStart(3, '0')}.png`) });
  }
  if (errors.length) console.log('ERRORS:\n' + errors.join('\n'));
  await browser.close();
})();
