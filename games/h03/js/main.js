// Main: loop, camera, input, the hamster's decisions, items, hints.
(function () {
  const G = window.G, B = G.B, H = G.ham, A = H.A, T = G.T;
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  let cw = 0, ch = 0, dpr = 1, s0 = 1;
  G.cam = { x: 800, y: 500, z: 1, tx: 800, ty: 500, tz: 1 };
  G.phase = 'intro';
  G.jobs = [];
  G.markers = [];
  G.lastInput = 0;
  G.hint = null; G.hintI = 0;
  let ambT = 3;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = window.innerWidth; ch = window.innerHeight;
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    s0 = Math.min(cw / G.W, ch / G.H);
  }
  window.addEventListener('resize', resize);
  resize();

  // ============================================================ the brain
  const ROOM = { bed: [150, 92], toilet: [100, 88], pantry: [135, 88] };
  function call(fn) { return { name: 'call', update() { fn(); return true; } }; }
  function plannedKind(kind) { return B.rooms.some(r => r.kind === kind); }
  function nextKind() {
    if (!plannedKind('bed')) return 'bed';
    if (!plannedKind('toilet')) return 'toilet';
    const n = B.rooms.length;
    return n % 2 ? 'pantry' : 'bed';
  }
  function originFor(x, y) {
    let best = null, bc = 1e9;
    for (const id in B.nodes) {
      const n = B.nodes[id];
      if (!B.reachable(n)) continue;
      if (G.jobs.some(j => j.from === id && false)) continue;
      const cost = Math.abs(n.x - x) + 2.2 * Math.abs(n.y - y) + (n.kind === 'room' ? 120 : 0) + (n.kind === 'entrance' ? 200 : 0);
      if (cost < bc) { bc = cost; best = n; }
    }
    return best;
  }
  G.planRoomAt = function (kind, x, y, marker) {
    if (B.rooms.length >= 7 || G.jobs.length >= 2) return null;
    const [rx, ry] = ROOM[kind];
    const spot = B.fitRoom(x, y, rx, ry);
    if (!spot) return null;
    const from = originFor(spot[0], spot[1]);
    if (!from) return null;
    const r = B.planRoom(from, spot[0], spot[1], rx, ry, kind);
    const job = { edge: r.edge, room: r.id, from: from.id };
    G.jobs.push(job);
    if (marker) G.markers.push({ x: spot[0], y: spot[1], room: r.id, t: 0 });
    return job;
  };
  const SLOTS = [
    { kind: 'bed', x: 1035, y: 772 },
    { kind: 'toilet', x: 1160, y: 545 },
    { kind: 'pantry', x: 365, y: 795 },
  ];
  function slotFor(kind) {
    const s = SLOTS.find(s => s.kind === kind && B.fitRoom(s.x, s.y, ...ROOM[kind]));
    if (s) return s;
    // search for any free place
    for (let k = 0; k < 40; k++) {
      const x = G.rand(T.x0 + 160, T.x1 - 160), y = G.rand(G.SURF + 150, T.y1 - 80);
      if (B.fitRoom(x, y, ...ROOM[kind])) return { kind, x, y };
    }
    return null;
  }
  function pantry() { return B.pantryWithSpace(); }
  function roomSpot(r, f) { return { room: r.id, x: r.cx + (f || 0) * r.rx }; }

  G.think = function () {
    const P = pantry();
    if (G.phase === 'intro') {
      G.phase = 'opening';
      H.queueUp([
        A.idle(3.2, 'sniff'),
        A.walk({ surf: G.BOWL.x }),
        A.stuff({ bowl: true }, { fast: true, cap: 999 }),
        A.walk({ room: P.id, x: P.cx + 18 }, { run: true }),
        A.unload(P, { fast: true }),
        call(() => { G.phase = 'play'; G.openingEnd = G.t; }),
        A.sit(1.6, 'look'),
      ]);
      return;
    }
    const bed = B.roomOf('bed');
    const toilet = B.roomOf('toilet');
    const food = G.items.filter(i => i.type === 'food' && i.state === 'ground');
    const tissues = G.items.filter(i => i.type === 'tissue' && i.state === 'ground');
    const load = H.food.length + H.bed * 3;
    const CAP = 30;
    if (H.food.length && P && (load >= CAP || (!food.length && !G.BOWL.seeds.length))) {
      H.queueUp([A.walk(roomSpot(P, G.rand(-0.2, 0.25))), A.unload(P)]);
      return;
    }
    if (H.bed && (load >= 24 || !tissues.length)) {
      if (bed) { H.queueUp([A.walk(roomSpot(bed, G.rand(-0.15, 0.15))), A.unload(bed), A.sit(1.0, 'look')]); return; }
      const s = !plannedKind('bed') && slotFor('bed');
      if (s && G.planRoomAt('bed', s.x, s.y)) return G.think();
    }
    if (food.length && load < CAP) {
      food.sort((a, b) => Math.abs(a.x - H.x) - Math.abs(b.x - H.x));
      const it = food[0];
      H.queueUp([A.walk({ surf: it.x - 14 }), A.stuff({ item: it })]);
      return;
    }
    if (G.BOWL.seeds.length && load < CAP) {
      H.queueUp([A.walk({ surf: G.BOWL.x }), A.stuff({ bowl: true }, { cap: CAP })]);
      return;
    }
    if (tissues.length && load < 24) {
      const it = tissues[0];
      H.queueUp([A.walk({ surf: it.x - 10 }), A.stuff({ item: it }, { cap: 24 })]);
      return;
    }
    // dig jobs (child's requests and the hamster's own plan)
    if (G.jobs.length && !(H.bed && bed) && !(H.food.length > 8)) {
      const j = G.jobs[0];
      H.queueUp([A.walk({ node: j.from }), A.dig(j), call(() => {
        G.jobs = G.jobs.filter(x => x !== j);
        if (H.dirt > 0.2) H.queue.unshift(A.sit(G.rand(1.2, 1.7), 'look'), A.shake(), A.sit(G.rand(2.5, 4), 'groom'));
      })]);
      return;
    }
    // the hamster's own agenda
    if (!plannedKind('bed')) { const s = slotFor('bed'); if (s && G.planRoomAt('bed', s.x, s.y)) return G.think(); }
    if (bed && bed.nest < 0.8 && G.HAY.amount > 0.05) {
      H.queueUp([A.walk({ surf: G.HAY.x - 20 }), A.stuff({ hay: true }, { cap: 18 })]);
      return;
    }
    if (bed && !plannedKind('toilet')) { const s = slotFor('toilet'); if (s && G.planRoomAt('toilet', s.x, s.y)) return G.think(); }
    // needs
    if (bed && (H.energy < 0.3 || (G.isDay() && H.energy < 0.8 && Math.random() < 0.5))) {
      H.queueUp([A.walk(roomSpot(bed, 0)), A.face(Math.random() < 0.5 ? 1 : -1), A.sleep(bed, G.rand(22, 34))]);
      return;
    }
    if (H.thirst > 1) {
      H.queueUp([A.walk({ surf: G.BOTTLE.tipX }), A.sit(G.rand(3, 4.5), 'drink')]);
      return;
    }
    if (toilet && H.bladder > 1) {
      H.queueUp([A.walk(roomSpot(toilet, G.rand(-0.3, 0.3))), A.toilet(toilet)]);
      return;
    }
    if (P && P.heap.length > 3 && H.hunger > 1) {
      H.queueUp([A.walk(roomSpot(P, G.rand(-0.3, 0.3))), A.eat(P)]);
      return;
    }
    // something to do
    const opts = [
      [H.dirt > 0.25 ? 5 : 0, () => [A.shake(), A.sit(G.rand(3, 5), 'groom')]],
      [3, () => [A.walk({ surf: G.WHEEL.x }), A.wheel(G.rand(5, 9))]],
      [2, () => [A.sit(G.rand(2.5, 4), 'groom')]],
      [2, () => [A.walk({ surf: G.rand(T.x0 + 60, T.x1 - 60) }), A.idle(G.rand(1.5, 3), 'sniff')]],
      [2, () => { const r = B.rooms.filter(r => r.prog >= 1); const q = r[(Math.random() * r.length) | 0]; return [A.walk(roomSpot(q, G.rand(-0.4, 0.4))), A.idle(G.rand(1.5, 3), 'sniff')]; }],
      [2, () => [A.idle(G.rand(1.5, 3.5), 'sniff')]],
      [1, () => [A.sit(G.rand(1.5, 2.5), 'look')]],
      [P && P.heap.length > 5 ? 1.5 : 0, () => [A.walk(roomSpot(P, G.rand(-0.3, 0.3))), A.eat(P)]],
      [B.rooms.length < 5 && bed && toilet ? 1 : 0, () => {
        const s = slotFor('pantry');
        if (s && G.planRoomAt('pantry', s.x, s.y)) { G.think(); return []; }
        return [A.idle(1, 'sniff')];
      }],
    ];
    let tot = 0; for (const o of opts) tot += o[0];
    let r = Math.random() * tot;
    for (const o of opts) { r -= o[0]; if (r <= 0) { const l = o[1](); if (l.length) H.queueUp(l); return; } }
    H.queueUp([A.idle(2, 'sniff')]);
  };

  // the child offered something: drop low-priority plans and come
  G.poke = function () {
    if (G.phase !== 'play' || H.overlay) return;
    if (H.sleeping) { H.tapCount = 3; return; }
    const a = H.act && H.act.name;
    if (!a || a === 'idle' || a === 'sit' || a === 'eat' || a === 'face') { H.clear(); return; }
    if (a === 'walk' || a === 'dig' || a === 'wheel') H.replan = true;
  };

  G.onRoomDone = function (r) {
    // the marker for this room vanishes
    G.markers = G.markers.filter(m => m.room !== r.id);
  };

  // ================================================================ items
  const FOODS = ['food_sun0', 'food_sun1', 'food_sun2', 'food_corn0', 'food_corn1', 'food_pump0', 'food_pellet0', 'food_carrot0', 'food_sun0'];
  function newItem(type, x, y) {
    const it = { type, k: type === 'food' ? FOODS[(Math.random() * FOODS.length) | 0] : 'tissue', x, y, vx: 0, vy: 0, rot: G.rand(0, 6.28), vr: 0, state: 'held', size: 1, sway: Math.random() * 6 };
    G.items.push(it);
    return it;
  }
  function inTankX(x) { return x > T.x0 + 18 && x < T.x1 - 18; }
  function release(it, tossed) {
    if (tossed || !inTankX(it.x) || it.y > T.y1 || it.y < T.y0 - 200) {
      // toss into the tank in an arc
      const tx = tossed ? G.clamp(H.x + G.rand(-220, 220), T.x0 + 60, T.x1 - 60) : G.clamp(it.x, T.x0 + 40, T.x1 - 40);
      it.state = 'toss'; it.t = 0; it.x0 = it.x; it.y0 = it.y; it.x1 = tx; it.y1 = Math.min(G.surfY(tx) - 60, T.y0 + 140);
      SND.whoosh();
    } else {
      it.state = 'air';
      if (it.y > G.surfY(it.x) - 20) it.y = G.surfY(it.x) - 60;
      it.vy = 0; it.vx = 0;
    }
  }
  function updateItems(dt) {
    for (const it of G.items) {
      if (it.state === 'toss') {
        it.t += dt / 0.65;
        const k = Math.min(1, it.t);
        it.x = G.lerp(it.x0, it.x1, k);
        it.y = G.lerp(it.y0, it.y1, k) - Math.sin(k * Math.PI) * 160;
        it.rot += dt * 8;
        if (k >= 1) { it.state = 'air'; it.vy = 60; }
      } else if (it.state === 'air') {
        const tis = it.type === 'tissue';
        it.vy += (tis ? 160 : 900) * dt;
        if (tis) { it.vy = Math.min(it.vy, 90); it.sway += dt * 3; it.x += Math.sin(it.sway) * 40 * dt; }
        it.y += it.vy * dt;
        it.rot += dt * (tis ? 0.5 : 3);
        it.x = G.clamp(it.x, T.x0 + 16, T.x1 - 16);
        const Bw = G.BOWL;
        if (!tis && Math.abs(it.x - Bw.x) < Bw.w / 2 - 14 && it.y >= G.surfY(Bw.x) - 34 && it.vy > 0) {
          const layer = Math.floor(Bw.seeds.length / 16);
          Bw.seeds.push({ k: it.k, x: G.clamp(it.x - Bw.x, -44, 44), y: 2 - layer * 5 - Math.random() * 4, r: it.rot });
          Bw.seeds.sort((a, b) => b.y - a.y);
          it.dead = true; SND.tick(1); G.poke(); continue;
        }
        const gy = B.walkY(it.x) + (tis ? 2 : 1);
        if (it.y >= gy) {
          it.y = gy;
          if (!tis && it.vy > 200) { it.vy = -it.vy * 0.25; SND.tick(1); }
          else { it.state = 'ground'; it.vy = 0; if (tis) SND.rustle(); G.poke(); }
        }
      }
    }
    G.items = G.items.filter(i => !i.dead);
  }
  function drawItems(c, held) {
    for (const it of G.items) {
      if ((it.state === 'held' || it.state === 'toss') !== held) continue;
      if (it.type === 'tissue') {
        const s = (held ? 0.85 : 0.62) * Math.max(0.25, it.size);
        const flat = it.state === 'ground' ? 0.42 : 0.9;
        c.save(); c.translate(it.x, it.y - (it.state === 'ground' ? 8 * s : 0));
        c.rotate(it.state === 'ground' ? 0 : Math.sin(it.sway) * 0.4);
        G.spr(c, 'tissue', 0, 0, { scale: s, sy: flat });
        c.restore();
      } else {
        if (held) {
          c.save(); c.shadowColor = 'rgba(255,250,220,0.9)'; c.shadowBlur = 16;
          G.spr(c, it.k, it.x, it.y, { rot: it.rot, scale: it.state === 'held' ? 4.2 : 3.0 });
          c.restore();
        } else G.spr(c, it.k, it.x, it.y - 5, { rot: it.rot, scale: G.SEED_S });
      }
    }
  }

  // ================================================================ input
  const ptrs = {};
  function toWorld(e) {
    const k = s0 * G.cam.z;
    return [(e.clientX - cw / 2) / k + G.cam.x, (e.clientY - ch / 2) / k + G.cam.y];
  }
  function onDown(e) {
    e.preventDefault();
    SND.unlock();
    G.lastInput = G.t;
    G.hint = null;
    const [x, y] = toWorld(e);
    const p = { x, y, sx: e.clientX, sy: e.clientY, moved: 0, kind: null };
    ptrs[e.pointerId] = p;
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    const D = G.DISH;
    if (Math.abs(x - D.x) < 120 && y > D.y - 110 && y < D.y + 70) {
      p.kind = 'item'; p.item = newItem('food', x, y - 30); SND.tick(1); return;
    }
    if (x > 1360 && x < 1570 && y > 430 && y < 610) {
      p.kind = 'item'; p.item = newItem('tissue', x, y - 20); SND.rustle(); return;
    }
    if (G.hamsterHit(x, y)) { p.kind = 'ham'; return; }
    p.kind = 'tap';
  }
  function onMove(e) {
    const p = ptrs[e.pointerId];
    if (!p) return;
    e.preventDefault();
    const [x, y] = toWorld(e);
    p.moved += Math.hypot(e.clientX - p.sx, e.clientY - p.sy); p.sx = e.clientX; p.sy = e.clientY;
    p.x = x; p.y = y;
    G.lastInput = G.t;
    if (p.kind === 'item') { p.item.x = x; p.item.y = y - 34; }
    if (p.kind === 'ham' && p.moved > 22) {
      if (!G.petting) { G.petting = true; if (G.phase !== 'opening' || !H.act || H.act.name !== 'unload') H.interrupt(A.pet()); }
      if (Math.random() < 0.08) SND.rustle();
    }
  }
  function onUp(e) {
    const p = ptrs[e.pointerId];
    if (!p) return;
    delete ptrs[e.pointerId];
    const tap = p.moved < 14;
    if (p.kind === 'item') { release(p.item, tap); return; }
    if (p.kind === 'ham') {
      if (G.petting) { G.petting = false; return; }
      H.interrupt(A.react());
      G.sparkle(H.x, H.y - 90, 4);
      return;
    }
    if (p.kind === 'tap' && tap) tapWorld(p.x, p.y);
  }
  cv.addEventListener('pointerdown', onDown);
  cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp);
  cv.addEventListener('pointercancel', onUp);
  cv.addEventListener('contextmenu', e => e.preventDefault());

  function busy() {
    return G.phase !== 'play' || (H.act && ['dig', 'unload', 'stuff', 'sleep'].includes(H.act.name)) || H.overlay;
  }
  function goSoon(list) {
    if (busy()) return;
    H.clear();
    H.queueUp(list);
  }
  function ripple(x, y) { G.markers.push({ x, y, t: 0, tmp: true }); }

  function tapWorld(x, y) {
    // lamp
    if (x > 30 && x < 220 && y > 600 && y < 930) { G.lampOn = !G.lampOn; SND.tick(1); return; }
    // clock
    if (Math.hypot(x - 1452, y - 190) < 80) { SND.chime(); return; }
    if (!inTankX(x) || y < T.y0 - 20 || y > T.y1) { ripple(x, y); return; }
    // wheel / bottle / bowl
    if (Math.hypot(x - G.WHEEL.x, y - G.WHEEL.y) < G.WHEEL.r) {
      G.wheelV += 2.2; SND.wheel(); ripple(x, y);
      goSoon([A.walk({ surf: G.WHEEL.x }), A.wheel(G.rand(5, 8))]);
      return;
    }
    if (Math.abs(x - G.BOTTLE.x) < 40 && y > G.BOTTLE.y0 - 10 && y < G.BOTTLE.tipY + 10) {
      G.bottleBubble(); SND.bloop(); ripple(x, y);
      goSoon([A.walk({ surf: G.BOTTLE.tipX }), A.sit(3.5, 'drink')]);
      return;
    }
    if (Math.abs(x - G.BOWL.x) < 70 && Math.abs(y - (G.surfY(G.BOWL.x) - 20)) < 40) {
      ripple(x, y);
      if (G.BOWL.seeds.length) goSoon([A.walk({ surf: G.BOWL.x }), A.stuff({ bowl: true }, { cap: 30 })]);
      return;
    }
    const sy = G.surfY(x);
    if (y < sy - 6) { // air above the soil: come here
      ripple(x, sy - 10);
      goSoon([A.walk({ surf: G.clamp(x, T.x0 + 70, T.x1 - 70) }), A.sit(1.5, 'look')]);
      return;
    }
    const d = B.isDug(x, y);
    if (d) {
      ripple(x, y);
      if (d.room) goSoon([A.walk({ room: d.room.id, x: G.clamp(x, d.room.cx - d.room.rx * 0.55, d.room.cx + d.room.rx * 0.55) }), A.sit(1.6, 'look')]);
      else { const n = B.nearestNode(x, y, true); if (n) goSoon([A.walk({ node: n.id }), A.idle(1.5, 'sniff')]); }
      return;
    }
    // solid soil: ask for a new room here
    if (y > sy + 40) {
      const job = G.planRoomAt(nextKind(), x, y + 30, true);
      if (job) {
        SND.sparkle(); G.sparkle(x, y, 8);
        if (!busy() && (!H.act || H.act.name !== 'walk' || !H.food.length)) { H.clear(); }
      } else { ripple(x, y); SND.thump(); }
      return;
    }
    ripple(x, y);
  }

  // =============================================================== camera
  function director(dt) {
    const C = G.cam;
    let tx = 800, ty = 500, tz = 1;
    const P1 = B.rooms[0];
    const an = H.act && H.act.name;
    if (G.phase === 'opening') {
      if (an === 'stuff') { tx = H.x; ty = H.y - 70; tz = 1.75; }
      else if (an === 'unload') { tx = P1.cx; ty = P1.cy - 20; tz = 1.6; }
      else if (an === 'walk' && H.food.length) { tx = H.x; ty = H.y - 40; tz = 1.3; }
    } else if (G.openingEnd && G.t - G.openingEnd < 2.2) { tx = P1.cx; ty = P1.cy - 20; tz = 1.45; }
    else if (G.phase === 'play') {
      // while nobody is touching, move in close when the hamster digs or shakes the soil off
      const close = H.digging || an === 'shake' || (an === 'dig' && H.act.sub);
      if (close) G.closeT = G.t;
      if (G.t - G.lastInput > 5 && !G.hint && G.closeT && G.t - G.closeT < 2.5) { tx = H.x; ty = H.y - 50; tz = 1.6; }
    }
    if (G.camLock) { tx = G.camLock.x; ty = G.camLock.y; tz = G.camLock.z; }
    C.tx = tx; C.ty = ty; C.tz = tz;
    const k = 1 - Math.pow(0.12, dt);
    const kz = 1 - Math.pow(0.25, dt);
    C.z += (C.tz - C.z) * kz;
    C.x += (C.tx - C.x) * k;
    C.y += (C.ty - C.y) * k;
    // keep the view inside the world
    const vw = cw / (s0 * C.z), vh = ch / (s0 * C.z);
    const wx0 = Math.min(0, 800 - vw / 2), wx1 = Math.max(1600, 800 + vw / 2);
    const wy0 = Math.min(0, 500 - vh / 2), wy1 = Math.max(1000, 500 + vh / 2);
    C.x = G.clamp(C.x, wx0 + vw / 2, wx1 - vw / 2);
    C.y = G.clamp(C.y, wy0 + vh / 2, wy1 - vh / 2);
  }

  // ================================================================ hints
  function hints(dt) {
    if (G.phase !== 'play') return;
    if (G.hint) {
      G.hint.t += dt;
      if (G.hint.t > 3.2) G.hint = null;
      return;
    }
    if (G.t - G.lastInput > 9 && G.t - (G.lastHint || 0) > 11) {
      const types = ['food', 'dig', 'tissue', 'ham'];
      const type = types[G.hintI++ % types.length];
      let tgt = null;
      if (type === 'dig') {
        const s = slotFor(nextKind());
        if (!s || B.rooms.length >= 7) return;
        tgt = [s.x, s.y];
      }
      G.hint = { type, t: 0, tgt };
      G.lastHint = G.t;
    }
  }
  function drawHint(c) {
    const h = G.hint;
    if (!h) return;
    const k = h.t / 3.2;
    const fade = Math.min(1, h.t * 3) * Math.min(1, (3.2 - h.t) * 3);
    const ring = (x, y, ph) => {
      for (let i = 0; i < 2; i++) {
        const q = ((ph + i * 0.5) % 1);
        c.strokeStyle = `rgba(255,255,255,${0.8 * (1 - q) * fade})`;
        c.lineWidth = 4;
        c.beginPath(); c.arc(x, y, 18 + q * 50, 0, 7); c.stroke();
      }
    };
    c.save();
    if (h.type === 'food' || h.type === 'tissue') {
      const x0 = h.type === 'food' ? G.DISH.x : 1462, y0 = h.type === 'food' ? G.DISH.y - 40 : 500;
      const x1 = h.type === 'food' ? Math.max(T.x0 + 200, H.x - 150) : 1050, y1 = 330;
      ring(x0, y0, h.t * 1.2);
      const m = G.ease(G.clamp((k - 0.2) / 0.6, 0, 1));
      const x = G.lerp(x0, x1, m), y = G.lerp(y0, y1, m) - Math.sin(m * Math.PI) * 160;
      c.globalAlpha = 0.75 * fade;
      c.shadowColor = 'rgba(255,255,230,0.9)'; c.shadowBlur = 20;
      if (h.type === 'food') G.spr(c, 'food_sun0', x, y, { scale: 1.8, rot: m * 4 });
      else G.spr(c, 'tissue', x, y, { scale: 0.5 });
    } else if (h.type === 'dig' && h.tgt) {
      ring(h.tgt[0], h.tgt[1], h.t * 1.1);
      if (Math.random() < 0.15) G.dirt(h.tgt[0] + G.rand(-20, 20), h.tgt[1], 0, -60, 1);
    } else if (h.type === 'ham') {
      ring(H.x, H.y - 50, h.t * 1.0);
    }
    c.restore();
  }
  function drawMarkers(c, dt) {
    for (const m of G.markers) {
      m.t += dt;
      const q = (m.t * 0.9) % 1;
      const a = m.tmp ? Math.max(0, 1 - m.t / 0.6) : 0.7;
      c.strokeStyle = `rgba(255,250,230,${a * (1 - q)})`;
      c.lineWidth = 3;
      c.beginPath(); c.arc(m.x, m.y, 12 + q * (m.tmp ? 40 : 36), 0, 7); c.stroke();
    }
    G.markers = G.markers.filter(m => !m.tmp || m.t < 0.6);
  }

  // ============================================================ ambience
  function ambience(dt) {
    if ((ambT -= dt) > 0) return;
    if (G.isNight()) { SND.cricket(); ambT = G.rand(1.5, 4); }
    else if (G.isDay()) { SND.bird(); ambT = G.rand(4, 10); }
    else ambT = 3;
  }

  // ================================================================ step
  function step(dt) {
    G.t += dt;
    H.update(dt);
    B.update(dt);
    updateItems(dt);
    G.updateParts(dt);
    G.updateFly(dt);
    // wheel spin & friction
    G.wheelAng += G.wheelV * dt;
    if (!H.inWheel || !H.moving) G.wheelV *= Math.pow(0.25, dt);
    for (const b of G.BOTTLE.bub) b.t += dt * 1.2;
    G.BOTTLE.bub = G.BOTTLE.bub.filter(b => b.t < 1);
    if (Math.random() < dt * 0.05) G.bottleBubble();
    director(dt);
    hints(dt);
    ambience(dt);
  }

  function render(dt) {
    const C = G.cam;
    const k = s0 * C.z * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#2b211b'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.setTransform(k, 0, 0, k, (cw / 2 - C.x * s0 * C.z) * dpr, (ch / 2 - C.y * s0 * C.z) * dpr);
    G.drawRoom(ctx);
    G.drawTankBack(ctx);
    G.drawWheelBack(ctx);
    G.drawBottle(ctx);
    B.drawSoil(ctx);
    if (G.debug) B.drawDebug(ctx);
    B.drawRoomsBack(ctx);
    G.drawHay(ctx);
    G.drawBowlBack(ctx);
    drawItems(ctx, false);
    G.drawHamster(ctx);
    if (H.inWheel) G.drawWheelFront(ctx);
    G.drawBowlFront(ctx);
    B.drawRoomsFront(ctx);
    G.drawFly(ctx);
    G.drawParts(ctx);
    drawMarkers(ctx, dt);
    G.drawTankFront(ctx);
    G.drawDish(ctx);
    G.drawLighting(ctx);
    drawItems(ctx, true);
    drawHint(ctx);
  }

  let last = 0, running = false;
  function frame(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - last) / 1000 || 0.016));
    last = ts;
    if (!G.paused) step(dt);
    render(G.paused ? 0 : dt);
    requestAnimationFrame(frame);
  }

  // ================================================================ start
  G.load(() => {
    B.init();
    G.fillBowl(150);
    H.placeAt({ surf: 590 });
    H.dir = 1;
    B.rebuild();
    if (!running) { running = true; requestAnimationFrame(t => { last = t; frame(t); }); }
  });

  // test / debug hooks (not visible in the game)
  window.H03 = {
    G, ff(sec, dt, until) { dt = dt || 1 / 30; const n = Math.round(sec / dt); for (let i = 0; i < n; i++) { step(dt); if (until && until()) break; } B.rebuild(); },
    tapWorld, newItem, release,
    worldToScreen(x, y) { const k = s0 * G.cam.z; return [(x - G.cam.x) * k + cw / 2, (y - G.cam.y) * k + ch / 2]; },
  };
})();
