// "Child mashing the screen" test: random taps/drags for 60 s of game time;
// checks that the big change still happens within 60 s and nothing throws.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.join(__dirname, '..', 'index.html'));
  await page.waitForFunction(() => window.__h06 && window.__h06.ham);
  const seed = +(process.argv[2] || 1);
  let r = seed;
  const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  for (let i = 0; i < 240; i++) {
    const kind = rnd();
    const h = await page.evaluate(() => { const h = window.__h06.ham; return { x: h.x, y: h.y }; });
    if (kind < 0.35) { // tap the hamster
      await page.mouse.click(h.x - 30, h.y - 60);
    } else if (kind < 0.5) { // stroke the hamster
      await page.mouse.move(h.x - 100, h.y - 80); await page.mouse.down();
      for (let k = 0; k < 6; k++) await page.mouse.move(h.x - 100 + k * 30, h.y - 85);
      await page.mouse.up();
    } else if (kind < 0.65) { // grab the first floor tissue and move it
      const t = await page.evaluate(() => { const t = window.__h06.world.tissues.find((t) => t.state === 'floor'); return t ? { x: t.x, y: t.y } : null; });
      if (t) { await page.mouse.move(t.x, t.y - 15); await page.mouse.down(); await page.mouse.move(t.x + 200 * (rnd() - 0.5), t.y - 100, { steps: 5 }); await page.mouse.up(); }
    } else if (kind < 0.8) {
      await page.mouse.click(rnd() * 1600, rnd() * 900);
    } else {
      await page.mouse.click(1470, 760); // tissue box
    }
    await page.evaluate(() => window.__h06.skip(0.25));
  }
  const st = await page.evaluate(() => ({ t: window.__h06.world.t, gimmick: window.__h06.world.gimmick, gt: window.__h06.world.gimmickT }));
  console.log(JSON.stringify(st), errors.length ? errors.join('\n') : 'no errors');
  await browser.close();
})();
