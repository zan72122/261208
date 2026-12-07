// Step the simulation until a given moment happens, pause, and take a close-up.
// Used to check the fur / tissue details.  node tools/poses.js outdir [names]
const { chromium } = require('playwright');
const path = require('path');

const SCENES = [
  // [name, setup code (optional), condition, focus: 'ham' | 'nest' | 'wide']
  ['a_sleep_sunk', null, 'w.t > 1.5', 'ham'],
  ['b_stuffing_pull', null, 'h.paw === "stuff" && h.pouch > 0.6 && h.stuffBit && h.stuffBit.t > 0.12', 'ham'],
  ['c_cheeks_full_side', null, 'h.pouchVis > 1.5 && !h.front && h.p.lift < 0.1 && !h.wad', 'ham'],
  ['d_wad_front', null, 'h.wadVis > 0.95 && h.front && h.turnT >= 1', 'ham'],
  ['e_wad_walk_eye', null, 'h.wadVis > 0.95 && h.moving && h.flapCover > 0.6', 'ham'],
  ['f_wad_peer', null, 'h.wadVis > 0.95 && !h.moving && h.p.lift > 0.18', 'ham'],
  ['g_unload', null, 'h.paw === "push" && h.pouch < 1.2', 'ham'],
  ['h_after_nest_messy', null, 'w.gimmick && !h.inNest && w.t - w.gimmickT > 6 && h.lint.length > 6', 'ham'],
  ['i_groom_face', 'h.mess.h = 0.9; for (const k of ["b0","b1","b2","b3"]) h.mess[k] = 0.9; for (let i = 0; i < 9; i++) h.addLint(i % 3 ? "body" : "head"); for (const l of h.lint) l.a = 1; h.run(h.groom())', 'h.paw === "groom" && h.pawPh > 0.6', 'ham'],
  ['j_groom_comb', null, 'h.paw === "comb" && h.pawPh > 0.5', 'ham'],
  ['k_groom_body1', null, 'h.paw === "body" && h.mess.b0 < 0.5', 'ham'],
  ['l_groom_body2', null, 'h.paw === "body" && h.mess.b1 < 0.5', 'ham'],
  ['m_shake', null, 'h.shakeT > 0 && h.shakeT < 0.4', 'ham'],
  ['n_groomed_glossy', null, 'h.task !== "groom" && h.gloss > 0.55', 'ham'],
  ['o_sleep_in_dome', 'w.sleepy = true; Object.defineProperty(w, "sleepy", { get() { return true; }, set() {} }); h.run(h.goSleep())', 'h.inNest && h.sink > 0.95 && h.p.sleep > 0.9', 'nest'],
];

(async () => {
  const out = process.argv[2] || path.join(__dirname, '..', 'shots');
  const only = process.argv[3] ? process.argv[3].split(',') : null;
  const w = 1600, hgt = 900;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: w, height: hgt }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  await page.goto('file://' + path.join(__dirname, '..', 'index.html'));
  await page.waitForFunction(() => window.__h06 && window.__h06.ham, null, { timeout: 15000 });
  await page.evaluate(() => { window.__h06.paused = true; });
  for (const [name, setup, cond, focus] of SCENES) {
    const res = await page.evaluate(([setup, cond]) => {
      const H = window.__h06, w = H.world;
      let h = H.ham;
      if (setup) eval(setup);
      const f = new Function('h', 'w', 'n', 'return ' + cond);
      for (let i = 0; i < 60 * 120; i++) {
        H.skip(1 / 60);
        h = H.ham;
        if (f(h, w, H.nest)) return { ok: true, t: +w.t.toFixed(2) };
      }
      return { ok: false, t: +w.t.toFixed(2) };
    }, [setup, cond]);
    if (only && !only.includes(name)) continue;
    await page.evaluate(() => window.__h06.render());
    await page.waitForTimeout(50);
    const r = await page.evaluate((focus) => {
      const H = window.__h06, ham = H.ham, v = H.view, k = ham.k;
      const dpr = window.devicePixelRatio || 1;
      let cx = ham.x + ham.dir * 30 * k, cy = ham.y - 85 * k, half = 220 * k;
      if (focus === 'nest') { const hw = H.nest.holeWorld(); cx = hw.x; cy = hw.y - 10; half = 200; }
      if (focus === 'wide') { cx = 800; cy = 450; half = 800; }
      const sx = (cx * v.s + v.ox) / dpr, sy = (cy * v.s + v.oy) / dpr, hs = half * v.s / dpr;
      return { x: sx - hs, y: sy - hs * 0.72, w: hs * 2, h: hs * 1.44,
        st: { task: ham.task, paw: ham.paw, pouch: +ham.pouch.toFixed(2), wad: ham.wad, gloss: +ham.gloss.toFixed(2),
          mess: Object.values(ham.mess).map((b) => +b.toFixed(2)).join('/'), lint: ham.lint.length, sink: +ham.sink.toFixed(2), zoom: +v.zoom.toFixed(2) } };
    }, focus);
    const clip = { x: Math.max(0, r.x), y: Math.max(0, r.y) };
    clip.width = Math.min(w - clip.x, r.w); clip.height = Math.min(hgt - clip.y, r.h);
    console.log(name, JSON.stringify(res), JSON.stringify(r.st));
    await page.screenshot({ path: path.join(out, name + '.png'), clip });
  }
  if (errors.length) console.log('ERRORS:\n' + errors.join('\n'));
  else console.log('no errors');
  await browser.close();
})();
