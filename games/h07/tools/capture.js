// 確認用スクリーンショット: node tools/capture.js <W> <H> <seconds> <out.png> [dpr] [taps...]
// taps は "t:x,y"（秒:画面割合）形式。例 "3:0.3,0.8"
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [W, H, secs, out, dprArg, ...tapArgs] = process.argv.slice(2);
  const dpr = parseFloat(dprArg || '1');
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: dpr });
  const logs = [];
  page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
  await page.addInitScript((seed) => {
    window.H7 = window.H7 || {}; window.H7.manualTime = true; window.H7.qualityDPR = 2;
    let s = seed >>> 0; Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }, +(process.env.SEED || 1));
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  await page.waitForFunction(() => window.H7 && window.H7.ready, null, { timeout: 60000 });
  const taps = tapArgs.map((s) => { const [t, xy] = s.split(':'); const [x, y] = xy.split(',').map(Number); return { t: +t, x, y }; }).sort((a, b) => a.t - b.t);
  const total = parseFloat(secs);
  const t0 = Date.now();
  const res = await page.evaluate(({ total, taps }) => {
    let t = 0; const dt = 1 / 30; let ti = 0;
    const c = document.getElementById('game');
    while (t < total) {
      while (ti < taps.length && taps[ti].t <= t) { H7.tap(taps[ti].x * c.width, taps[ti].y * c.height); ti++; }
      H7.step(dt, true); t += dt;
    }
    H7.step(0.001);
    return { strands: H7.modelInfo.strands, kernels: H7.G.kernPile.items.length, shells: H7.G.shellPile.items.length, dish: H7.G.dishPile.items.length, action: H7.G.action && H7.G.action.name, cheek: [H7.RIG.cheekL.x, H7.RIG.cheekR.x] };
  }, { total, taps });
  const clip = process.env.CLIP ? process.env.CLIP.split(',').map(Number) : null;
  const opt = { path: out };
  if (/\.jpe?g$/i.test(out)) opt.quality = 86;
  if (clip) opt.clip = { x: clip[0] * W, y: clip[1] * H, width: clip[2] * W, height: clip[3] * H };
  await page.screenshot(opt);
  console.log(JSON.stringify(res), 'ms', Date.now() - t0);
  if (logs.length) console.log(logs.slice(0, 20).join('\n'));
  await browser.close();
})();
