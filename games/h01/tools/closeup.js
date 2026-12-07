// Close-up motion capture of the hamster (for checking life-like motion).
// The game is slowed down through the test hook so frames are evenly spaced
// in game time, then each scene is written as an animated GIF + PNG frames.
//
// usage: node tools/closeup.js <outdir> [scene ...]
//   scenes: idle, full, waddle, carry, deflate   (default: all)
//   GIFs go to <outdir>; the PNG frames to $FRAMES_DIR (default: a temp folder)
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const os = require('os');

const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || 'shots');
const want = process.argv.slice(3);
const FPS = 20, SLOW = 0.08;

async function capture(page, name, seconds, clipOf, until) {
  const dir = path.join(process.env.FRAMES_DIR || path.join(os.tmpdir(), 'h01_frames'), name);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, f));
  await page.evaluate(s => { window.__h01.timeScale = s; }, SLOW);
  let t = await page.evaluate(() => window.__h01.time);
  const t0 = t;
  let k = 0;
  while (t - t0 < seconds) {
    if (until && await page.evaluate(until)) break;
    const clip = await page.evaluate(clipOf);
    await page.screenshot({ path: path.join(dir, `f${String(k).padStart(3, '0')}.png`), clip });
    k++;
    t += 1 / FPS;
    await page.waitForFunction(tt => window.__h01.time >= tt, t, { polling: 'raf' });
  }
  await page.evaluate(() => { window.__h01.timeScale = 1; });
  const gif = path.join(out, name + '.gif');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, 'f%03d.png'),
    '-vf', 'scale=360:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=112:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4',
    gif]);
  console.log(name, k, 'frames ->', path.relative(process.cwd(), gif));
  return dir;
}

// clip around the hamster's head and body (CSS px)
const clipHam = () => {
  const g = window.__h01, h = g.ham;
  const c = g.toScreen(h.x + h.dir * (30 + 25 * h.pose), h.y - 95 - 60 * h.pose);
  return { x: Math.round(c[0] - 210), y: Math.round(c[1] - 130), width: 420, height: 260 };
};

// stop the hamster's own behaviour and hold a state
async function hold(page, cheek, pose = 0, walk = false) {
  await page.evaluate(([cheek, pose, walk]) => {
    const g = window.__h01, h = g.ham;
    h.cheek = cheek; h.cheekCont = null; h.pose = pose; h.dir = 1; h.turn = 1; h.turnT = 1;
    h.headRotT = 0; h.walkAmt = 0;
    let last = g.time;
    h.script = (function* () {
      for (;;) {
        const dt = g.time - last; last = g.time;
        if (walk) {     // walking on the spot (treadmill) to show the waddle
          h.walkAmt = Math.min(1, h.walkAmt + dt * 6);
          const prev = h.walkPh;
          h.walkPh += dt * 12;
          if (Math.floor(prev / Math.PI) !== Math.floor(h.walkPh / Math.PI)) h.stepKick = 1;
        }
        yield;
      }
    })();
  }, [cheek, pose, walk]);
  await page.waitForTimeout(1500);
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.join(root, 'index.html'));
  await page.waitForFunction(() => window.__h01 && window.__h01.time > 0.5);
  const on = n => !want.length || want.includes(n);

  if (on('deflate') || on('carry')) {
    // natural first trip: carry down the tunnel, then empty the pouches
    if (on('carry')) {
      await page.waitForFunction(() => { const h = window.__h01.ham; return h.cheek >= 8 && h.walkAmt > 0.9 && h.x > 700; }, null, { timeout: 60000 });
      await capture(page, 'carry', 2.4, clipHam);
    }
    if (on('deflate')) {
      await page.waitForFunction(() => { const h = window.__h01.ham; return h.cheekCont !== null && h.pose > 0.95; }, null, { timeout: 60000, polling: 'raf' });
      await capture(page, 'deflate', 6, clipHam, () => window.__h01.ham.cheekCont === null);
    }
  }
  // the hamster back on the surface, held still
  await page.waitForFunction(() => { const h = window.__h01.ham; return h.x < 560 && h.y < 520; }, null, { timeout: 60000 });
  if (on('idle')) { await hold(page, 0); await capture(page, 'idle', 3.2, clipHam); }
  if (on('full')) { await hold(page, 8); await capture(page, 'full', 3.2, clipHam); }
  if (on('waddle')) { await hold(page, 8, 0, true); await capture(page, 'waddle', 2.0, clipHam); }
  console.log(errors.length ? 'errors:\n' + errors.join('\n') : 'errors: none');
  await browser.close();
})();
