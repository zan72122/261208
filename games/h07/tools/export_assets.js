// その場で生成している画像素材を PNG に書き出す: node tools/export_assets.js <出力フォルダ>
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const outDir = path.resolve(process.argv[2] || path.join(__dirname, '../shots'));
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.addInitScript(() => { window.H7 = window.H7 || {}; window.H7.manualTime = true; });
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));
  await page.waitForFunction(() => window.H7 && window.H7.ready, null, { timeout: 60000 });
  const imgs = await page.evaluate(() => {
    const A = H7.ASSETS;
    const out = {};
    out['asset_atlas.png'] = A.buildAtlas().canvas.toDataURL('image/png');
    const bg = A.drawBackground(1280, 800, { horizon: 296 + 235, s: 1 });
    out['asset_background_1280x800.png'] = bg.toDataURL('image/png');
    const bgP = A.drawBackground(780, 1688, { horizon: 591 + 235 * 1.083, s: 1.083 });
    out['asset_background_780x1688.png'] = bgP.toDataURL('image/png');
    const fb = A.drawFrontBedding(bgP, 780, 1688, { edgeY: 591 + 640 * 1.083, s: 1.083, horizon: 591 + 235 * 1.083 });
    if (fb) out['asset_front_bedding_780x1688.png'] = fb.toDataURL('image/png');
    // 至近距離の細部（鼻・手のひら・指の節・爪）：色の画像と法線の画像（R,G=傾き、B=ぬれ具合）
    const det = H7.DETAIL.build();
    out['asset_detail_albedo.png'] = det.alb.toDataURL('image/png');
    out['asset_detail_normal.png'] = det.nrm.toDataURL('image/png');
    return out;
  });
  for (const [name, url] of Object.entries(imgs)) {
    fs.writeFileSync(path.join(outDir, name), Buffer.from(url.split(',')[1], 'base64'));
    console.log('wrote', name);
  }
  await browser.close();
})();
