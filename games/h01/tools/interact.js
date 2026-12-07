// Interaction playtest: taps, petting, drag-feeding, dropping, other aspect ratios.
// usage: node tools/interact.js <outdir>
const { chromium } = require('playwright');
const path = require('path');
const http = require('http');
const fs = require('fs');

const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || 'shots');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

async function open(browser, port, w, h, errors) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: false });
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(`http://localhost:${port}/index.html`);
  await page.waitForFunction(() => window.__h01 && window.__h01.time > 0.5);
  return page;
}
const scr = (page, wx, wy) => page.evaluate(([x, y]) => window.__h01.toScreen(x, y), [wx, wy]);
const state = page => page.evaluate(() => { const g = window.__h01; return { t: +g.time.toFixed(1), x: Math.round(g.ham.x), y: Math.round(g.ham.y), cheek: g.ham.cheek, pose: +g.ham.pose.toFixed(2), heap: g.heap.count, pile: g.PILE.count, fly: g.fly.length }; });

(async () => {
  await new Promise(r => server.listen(0, r));
  const port = server.address().port;
  const browser = await chromium.launch();
  const errors = [];
  const log = [];
  const page = await open(browser, port, 1280, 800, errors);
  await page.waitForTimeout(4500);
  log.push(['start', await state(page)]);

  // pet the hamster
  let st = await state(page);
  let [sx, sy] = await scr(page, st.x + 20, st.y - 70);
  await page.mouse.click(sx, sy);
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(out, 'play_pet.png') });
  log.push(['pet', await state(page)]);
  await page.waitForTimeout(1200);

  // drag a seed from the dish to the hamster's mouth
  const dish = await page.evaluate(() => [window.__h01.LAY.dish.cx, window.__h01.LAY.dish.rim_y + 6]);
  [sx, sy] = await scr(page, dish[0], dish[1]);
  await page.mouse.move(sx, sy); await page.mouse.down();
  let mouth = await page.evaluate(() => window.__h01.ham.mouthWorld());
  let [mx, my] = await scr(page, mouth[0], mouth[1] - 40);
  for (let k = 1; k <= 12; k++) { await page.mouse.move(sx + (mx - sx) * k / 12, sy + (my - sy) * k / 12); await page.waitForTimeout(30); }
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(out, 'play_drag.png') });
  mouth = await page.evaluate(() => window.__h01.ham.mouthWorld());
  [mx, my] = await scr(page, mouth[0], mouth[1]);
  await page.mouse.move(mx, my); await page.waitForTimeout(60);
  const before = (await state(page)).cheek;
  await page.mouse.up();
  await page.waitForTimeout(400);
  log.push(['handfeed', { before, after: (await state(page)).cheek }]);
  await page.screenshot({ path: path.join(out, 'play_fed.png') });

  // drag a seed and fling it into the room: it falls into the bedding
  [sx, sy] = await scr(page, dish[0] - 40, dish[1]);
  await page.mouse.move(sx, sy); await page.mouse.down();
  const [ax, ay] = await scr(page, 760, 180);
  for (let k = 1; k <= 10; k++) { await page.mouse.move(sx + (ax - sx) * k / 10, sy + (ay - sy) * k / 10); await page.waitForTimeout(25); }
  await page.mouse.up();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(out, 'play_drop.png') });
  log.push(['drop', await state(page)]);

  // tap the sky: the hamster notices
  [sx, sy] = await scr(page, 900, 150); await page.mouse.click(sx, sy);
  await page.waitForTimeout(600);
  // tap the burrow: it goes home
  [sx, sy] = await scr(page, 1000, 800); await page.mouse.click(sx, sy);
  await page.waitForTimeout(7000);
  log.push(['home', await state(page)]);
  await page.screenshot({ path: path.join(out, 'play_home.png') });
  // tap the pile
  const pt = await page.evaluate(() => [1450, window.__h01.pileTopY(1450)]);
  [sx, sy] = await scr(page, pt[0], pt[1] + 10); await page.mouse.click(sx, sy);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(out, 'play_pile_tap.png') });
  // tap the surface: it walks back out
  [sx, sy] = await scr(page, 450, 470); await page.mouse.click(sx, sy);
  await page.waitForTimeout(6000);
  log.push(['walk', await state(page)]);
  await page.screenshot({ path: path.join(out, 'play_walk.png') });
  // hammer the dish until it empties -> the scoop refills it
  for (let k = 0; k < 60; k++) {
    const d = await page.evaluate(() => window.__h01.heap.count);
    if (d <= 0) break;
    [sx, sy] = await scr(page, dish[0] + (k % 5 - 2) * 30, dish[1]);
    await page.mouse.move(sx, sy); await page.mouse.down();
    await page.mouse.move(sx + 200, sy - 250, { steps: 4 }); await page.mouse.up();
  }
  await page.waitForTimeout(2600);
  await page.screenshot({ path: path.join(out, 'play_scoop.png') });
  await page.waitForTimeout(2500);
  log.push(['refill', await state(page)]);
  await page.close();

  // other screens
  for (const [w, h, name] of [[390, 844, 'phone_portrait'], [844, 390, 'phone_landscape'], [1024, 768, 'tablet']]) {
    const p = await open(browser, port, w, h, errors);
    await p.waitForTimeout(32000);
    await p.screenshot({ path: path.join(out, `screen_${name}.png`) });
    log.push([name, await state(p)]);
    await p.close();
  }
  console.log(JSON.stringify(log, null, 0));
  console.log('errors:', errors.length ? errors.join('\n') : 'none');
  await browser.close();
  server.close();
})();
