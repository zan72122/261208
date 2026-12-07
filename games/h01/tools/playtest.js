// Hands-off playtest: loads the game, records console errors and timed screenshots.
// usage: node tools/playtest.js <outdir> [seconds] [width] [height] [prefix]
const { chromium } = require('playwright');
const path = require('path');
const http = require('http');
const fs = require('fs');

const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || 'shots');
const secs = +(process.argv[3] || 40);
const W = +(process.argv[4] || 1280), H = +(process.argv[5] || 800);
const prefix = process.argv[6] || 'auto';
const times = (process.env.SHOT_TIMES || '2,6,12,20,26,30,34,40').split(',').map(Number).filter(t => t <= secs);

const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(0, r));
  const port = server.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.goto(`http://localhost:${port}/index.html`);
  const t0 = Date.now();
  const log = [];
  for (const t of times) {
    const wait = t * 1000 - (Date.now() - t0);
    if (wait > 0) await page.waitForTimeout(wait);
    const st = await page.evaluate(() => {
      const g = window.__h01; if (!g) return null;
      return { t: +g.time.toFixed(1), x: Math.round(g.ham.x), y: Math.round(g.ham.y), cheek: g.ham.cheek, pose: +g.ham.pose.toFixed(2), heap: g.heap.count, pile: g.PILE.count };
    });
    log.push({ at: t, st });
    await page.screenshot({ path: path.join(out, `${prefix}_${String(t).padStart(2, '0')}s.png`) });
  }
  console.log(JSON.stringify(log));
  console.log('errors:', errors.length ? errors.join('\n') : 'none');
  await browser.close();
  server.close();
})();
