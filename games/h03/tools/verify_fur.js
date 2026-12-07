// Close-up checks of the fur and soil details (dust, grains, shake, whiskers,
// nose, belly rub, dim burrow light).  Plays the game with fast-forward and
// pauses it for each picture.  Saves JPEGs shots/add_*.jpg.
// Usage: node tools/verify_fur.js
const { chromium } = require('playwright');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'shots') + '/';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await page.goto('file://' + path.join(ROOT, 'index.html'));
  await page.waitForFunction(() => window.H03 && G.B.rooms.length > 0);
  await page.waitForTimeout(300);

  const info = () => page.evaluate(() => { const H = G.ham; return { t: +G.t.toFixed(1), act: H.act && H.act.name, pose: H.pose, dirt: +H.dirt.toFixed(2), grains: H.grains.length, under: +H.under.toFixed(2), sniff: +H.sniff.toFixed(2), rub: +H.rub.toFixed(2), shake: +H.shake.toFixed(2) }; });
  // run the game until the condition (evaluated in the page, with H = the hamster) holds
  const until = (cond, max = 120, dt = 1 / 30) => page.evaluate(([c, m, d]) => {
    const f = () => { const H = G.ham; return !!eval(c); };
    const t0 = G.t;
    while (!f() && G.t - t0 < m) H03.ff(Math.min(4, m), d, f);
    return f();
  }, [cond, max, dt]);
  // lock the camera on a point of the hamster (its local coordinates). The game
  // stays paused for the whole run: only H03.ff moves it, so nothing changes
  // between reaching a state and taking its picture.
  await page.evaluate(() => { G.paused = true; });
  const aim = (lx, ly, z) => page.evaluate(([x, y, z]) => {
    const w = G.ham.l2w(x, y);
    G.camLock = { x: w[0], y: w[1], z }; G.cam.x = w[0]; G.cam.y = w[1]; G.cam.z = z;
  }, [lx, ly, z]);
  const release = () => page.evaluate(() => { G.camLock = null; });
  const grab = async (w = 1280, h = 800) => {
    await page.waitForTimeout(200);
    return page.screenshot({ type: 'png', clip: { x: (1280 - w) / 2, y: (800 - h) / 2, width: w, height: h } });
  };
  const save = async (name, buf) => {
    const p2 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await p2.setContent(`<body style="margin:0"><img id=i src="data:image/png;base64,${buf.toString('base64')}"></body>`);
    await p2.waitForTimeout(100);
    const el = await p2.$('#i'), bb = await el.boundingBox();
    await p2.setViewportSize({ width: Math.ceil(bb.width), height: Math.ceil(bb.height) });
    await p2.screenshot({ path: OUT + name, type: 'jpeg', quality: 88, clip: await el.boundingBox() });
    await p2.close();
    console.log('  saved', name);
  };
  // several pictures side by side, each scaled to `pw` pixels wide
  const strip = async (name, bufs, pw) => {
    const p2 = await browser.newPage({ viewport: { width: 400, height: 300 } });
    const imgs = bufs.map(b => `<img src="data:image/png;base64,${b.toString('base64')}" style="width:${pw}px;display:block">`).join('');
    await p2.setContent(`<body style="margin:0;background:#2a2420"><div id=s style="display:inline-flex;gap:6px;padding:6px">${imgs}</div></body>`);
    await p2.waitForTimeout(100);
    const el = await p2.$('#s'), bb = await el.boundingBox();
    await p2.setViewportSize({ width: Math.ceil(bb.width), height: Math.ceil(bb.height) });
    await p2.screenshot({ path: OUT + name, type: 'jpeg', quality: 86, clip: await el.boundingBox() });
    await p2.close();
    console.log('  saved', name);
  };
  const log = async (name, ok = true) => console.log(ok ? '' : 'MISSED', name, JSON.stringify(await info()));
  // if the hamster has nothing left to dig, ask for a room the way the child would
  const askDig = () => page.evaluate(() => {
    for (const [x, y] of [[420, 860], [1180, 860], [760, 900], [1020, 650], [330, 640], [600, 640]]) {
      let ok = true;
      for (let a = 0; a < 6.3 && ok; a += 0.5) for (const r of [0, 40, 80]) if (!G.B.solidAt(x + Math.cos(a) * r, y + Math.sin(a) * r)) ok = false;
      if (ok) { H03.tapWorld(x, y); return [x, y]; }
    }
    return null;
  });
  const untilDig = async (cond, max = 90) => {
    let ok = await until(cond, max);
    if (!ok) { console.log('  asking for a new room at', await askDig()); ok = await until(cond, 150); }
    return ok;
  };

  // 1) the nose twitching while sniffing (on the surface, in daylight)
  let ok = await until('H.pose === "side" && H.poseK >= 1 && !H.moving && H.sniffK > 0.8 && H.sniff < 0.15', 30, 1 / 120);
  await aim(80, -48, 6);
  const sn = [await grab(560, 400)]; await log('sniff low', ok);
  ok = await until('H.sniff > 0.92', 1, 1 / 240); sn.push(await grab(560, 400)); await log('sniff high', ok);
  await until('H.sniff < 0.3', 1, 1 / 240);
  ok = await until('H.sniff > 0.55 && H.sniff < 0.7', 1, 1 / 240); sn.push(await grab(560, 400)); await log('sniff mid', ok);
  await release();
  await strip('add_05_sniff_nose.jpg', sn, 560);

  // 2) fur in daylight (front pose), compared later with the dim burrow
  ok = await until('H.pose === "front" && H.poseK >= 1 && H.under < 0.05', 60);
  await aim(0, -70, 2.6); const lit = await grab(560, 600); await log('front surface', ok); await release();

  // 4) digging: dust builds up on the coat, step by step; grains between the hairs;
  //    belly fur dragging on the floor
  const DIG = 'H.act && H.act.name === "dig" && H.digging && H.under > 0.9 && H.poseK >= 1';
  const dg = [];
  ok = await untilDig(`${DIG} && H.dirt > 0.03 && H.dirt < 0.1`);
  await aim(-4, -48, 2.7); dg.push(await grab(620, 420)); await log('dig, little dust', ok); await release();
  ok = await untilDig(`${DIG} && H.dirt > 0.2`);
  await aim(-4, -48, 2.7); dg.push(await grab(620, 420)); await log('dig, some dust', ok);
  const rb = [];
  ok = await untilDig(`${DIG} && Math.abs(H.tilt) < 0.1 && H.rub > 0.85 && H.rubV > 0.92`);
  await aim(-10, -14, 3.8); rb.push(await grab(620, 380)); await log('belly rub +', ok);
  ok = await until('H.rubV < -0.92', 2, 1 / 60); await aim(-10, -14, 3.8); rb.push(await grab(620, 380)); await log('belly rub -', ok); await release();
  await strip('add_06_belly_rub.jpg', rb, 620);
  ok = await untilDig(`${DIG} && H.dirt > 0.42`);
  await aim(-4, -48, 2.7); dg.push(await grab(620, 420)); await log('dig, dusty', ok);
  await aim(36, -30, 3.6); await save('add_02_grains_in_fur.jpg', await grab(1000, 640));
  await strip('add_01_dirt_builds_up.jpg', dg, 620);
  // the same moment at the normal zoom of the game
  await page.evaluate(() => { G.camLock = { x: 800, y: 500, z: 1 }; G.cam.x = 800; G.cam.y = 500; G.cam.z = 1; });
  await save('add_08_overview_digging.jpg', await grab()); await release();

  // 5) shaking: standing up dusty -> the shake throws off a pale cloud -> cleaner coat
  ok = await until('H.act && H.act.name === "sit" && H.act.t > 1.1 && H.queue[0] && H.queue[0].name === "shake" && H.poseK >= 1', 90);
  await aim(0, -60, 2.6); const sk = [await grab(560, 460)]; await log('before shake', ok);
  ok = await until('H.act && H.act.name === "shake" && H.act.t > 0.5', 5); sk.push(await grab(560, 460)); await log('shaking', ok);
  ok = await until('H.act && H.act.name === "sit" && H.paw.groom > 0.7 && H.poseK >= 1', 5); sk.push(await grab(560, 460)); await log('after shake', ok);
  await release();
  await strip('add_03_shake_off.jpg', sk, 560);

  // 6) the fur in the burrow's dim light (front pose underground)
  ok = await until('H.pose === "front" && H.poseK >= 1 && H.under > 0.95', 120);
  await aim(0, -70, 2.6); const dim = await grab(560, 600); await log('front in burrow', ok); await release();
  await strip('add_07_fur_light_vs_burrow.jpg', [lit, dim], 560);

  // 7) whiskers touching the tunnel wall bend away from it
  // (whisker bending is worked out while drawing, so test the soil in front of the nose)
  // (the head itself in the open, the soil within whisker reach)
  const SOLID = '(([x, y]) => { const p = H.l2w(x, y); return G.B.solidAt(p[0], p[1]); })';
  ok = await untilDig(`H.under > 0.9 && Math.abs(H.tilt) < 0.25 && H.pose === "side" && H.poseK >= 1 && ![[60, -50], [80, -40], [70, -62]].some(${SOLID}) && [[100, -44], [97, -56], [99, -32]].filter(${SOLID}).length >= 2`, 120);
  await aim(78, -45, 4.2); await save('add_04_whiskers_wall.jpg', await grab(1000, 640)); await log('whiskers', ok); await release();

  console.log('ERRORS:', errs.length ? errs.join('\n') : 'none');
  await browser.close();
})();
