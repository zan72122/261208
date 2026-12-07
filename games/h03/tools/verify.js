// Verification run (Playwright): plays the game with fast-forward and saves JPEG
// screenshots into shots/.  Usage: node tools/verify.js
const { chromium } = require('playwright');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const OUT = (process.argv[2] || path.join(ROOT, 'shots')) + '/';  // optional output folder
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await page.goto('file://' + path.join(ROOT, 'index.html'));
  await page.waitForFunction(() => window.H03 && G.B.rooms.length > 0);
  const st = () => page.evaluate(() => { const H = G.ham; return { t: +G.t.toFixed(1), act: H.act && H.act.name, pose: H.pose, food: H.food.length, fill: +H.fill.toFixed(2), bowl: G.BOWL.seeds.length, phase: G.phase, rooms: G.B.rooms.map(r => r.kind + ':' + r.prog.toFixed(1) + ':' + r.heap.length + ':' + r.nest.toFixed(2)), night: G.isNight() }; });
  const shot = async (name) => { await page.waitForTimeout(60); await page.screenshot({ path: OUT + name, type: 'jpeg', quality: 86 }); const s = await st(); console.log(name, JSON.stringify(s)); };
  const scr = (w) => page.evaluate(([x, y]) => H03.worldToScreen(x, y), w);
  const until = async (pred, step = 0.25, max = 400) => { for (let i = 0; i < max; i++) { if (await page.evaluate(pred)) return true; await page.evaluate(d => H03.ff(d), step); } return false; };

  await page.evaluate(() => H03.ff(0.6));
  await shot('01_start.jpg');
  await until(() => G.ham.act && G.ham.act.name === 'stuff' && G.ham.fill > 0.45);
  await shot('02_stuffing.jpg');
  await until(() => G.ham.act && G.ham.act.name === 'walk' && G.ham.food.length > 100 && G.ham.y > 430);
  await shot('03_cheeks_full.jpg');
  await until(() => G.ham.act && G.ham.act.name === 'unload' && G.B.rooms[0].heap.length > 60);
  await shot('04_unloading.jpg');
  await until(() => G.phase === 'play');
  await page.evaluate(() => H03.ff(2.4));
  await shot('05_pantry_full.jpg');
  // the child drags a seed from the dish into the tank, taps the tissue box
  let a = await scr([1460, 880]), b = await scr([560, 300]);
  await page.mouse.move(a[0], a[1]); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(a[0] + (b[0] - a[0]) * i / 10, a[1] + (b[1] - a[1]) * i / 10);
  await shot('06_drag_food.jpg');
  await page.mouse.up();
  const tb = await scr([1462, 540]);
  await page.mouse.click(tb[0], tb[1]);
  await page.evaluate(() => H03.ff(1.0));
  await shot('07_food_and_tissue.jpg');
  await until(() => G.ham.act && G.ham.act.name === 'dig' && G.ham.digging, 0.25, 800);
  await page.evaluate(() => H03.ff(1.5));
  await shot('08_digging.jpg');
  // tap solid soil -> the next room is planned there
  const sp = await scr([640, 790]);
  await page.mouse.click(sp[0], sp[1]);
  await page.evaluate(() => H03.ff(0.4));
  await shot('09_tap_soil.jpg');
  await until(() => G.ham.pose === 'curl' && G.ham.poseK >= 1, 0.5, 1200);
  await page.evaluate(() => H03.ff(2));
  await shot('10_sleeping_nest.jpg');
  await until(() => G.ham.act && G.ham.act.name === 'toilet', 0.5, 1600);
  await page.evaluate(() => H03.ff(0.8));
  await shot('11_toilet.jpg');
  // long idle: the world keeps moving
  await page.evaluate(() => H03.ff(90));
  await shot('12_idle_90s_later.jpg');
  await page.evaluate(() => H03.ff(60));
  await shot('13_idle_150s_later.jpg');
  console.log('ERRORS:', errs.length ? errs.join('\n') : 'none');
  await browser.close();
})();
