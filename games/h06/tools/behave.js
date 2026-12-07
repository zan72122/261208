// Force specific behaviours and screenshot mid-way: node tools/behave.js outdir
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const out = process.argv[2];
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.join(__dirname, '..', 'index.html'));
  await page.waitForFunction(() => window.__h06 && window.__h06.ham);
  await page.evaluate(() => window.__h06.skip(45));
  const plan = [
    ['drink', [3.5, 5.5]], ['eatBowl', [4.5, 6.5]], ['toGlass(700)', [3.0]], ['groom', [1.2]], ['idleLook', [2.5]],
  ];
  for (const [fn, times] of plan) {
    await page.evaluate((fn) => { const h = window.__h06.ham; h.inNest = false; h.run(eval('h.' + fn + (fn.includes('(') ? '' : '()'))); }, fn);
    let cur = 0;
    for (const t of times) {
      await page.evaluate((d) => window.__h06.skip(d), t - cur); cur = t;
      await page.evaluate(() => window.__h06.render());
      await page.screenshot({ path: path.join(out, `b_${fn.replace(/\W/g, '')}_${t}.png`) });
    }
    await page.evaluate(() => window.__h06.skip(6));
  }
  // carry with huge cheeks (side view while walking)
  await page.evaluate(() => { const h = window.__h06.ham; h.pouch = 1.6; h.pouchVis = 1.6; h.run(h.walkTo(1100, 730, 150)); });
  await page.evaluate(() => window.__h06.skip(1.2));
  await page.evaluate(() => window.__h06.render());
  await page.screenshot({ path: path.join(out, 'b_carry.png') });
  console.log(errors.length ? errors.join('\n') : 'no errors');
  await browser.close();
})();
