// Burrow: tunnels + rooms graph, digging, soil cross-section rendering, room contents.
(function () {
  const G = window.G, T = G.T;
  const B = G.B = { nodes: {}, edges: [], rooms: [], nid: 0 };
  const RT = G.RT;
  const SEED_S = G.SEED_S = 1.85;     // seeds are drawn a bit larger than life so heaps read well
  const SR = 1.5;                       // soil canvas pixels per world unit
  const SX0 = T.x0, SY0 = G.SURF - 80, SX1 = T.x1, SY1 = T.y1;
  const SW = Math.ceil((SX1 - SX0) * SR), SH = Math.ceil((SY1 - SY0) * SR);
  const mk = () => { const c = document.createElement('canvas'); c.width = SW; c.height = SH; return c; };
  const cvFront = mk(), cvFH = mk(), cvHole = mk(), cvComp = mk(), cvTmp = mk(), cvBack = mk();
  const xH = cvHole.getContext('2d');
  G.soilDirty = true;
  let rebuildT = 0;

  // deterministic hash random
  function hrand(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  let stampN = 0;

  // coarse occupancy grid of the dug space (for whiskers touching walls)
  const GC = 4, GW = Math.ceil((SX1 - SX0) / GC) + 1, GH = Math.ceil((SY1 - SY0) / GC) + 1;
  const grid = new Uint8Array(GW * GH);
  function gridFill(x0, y0, x1, y1, inside) {
    const i0 = Math.max(0, Math.floor((x0 - SX0) / GC)), i1 = Math.min(GW - 1, Math.ceil((x1 - SX0) / GC));
    const j0 = Math.max(0, Math.floor((y0 - SY0) / GC)), j1 = Math.min(GH - 1, Math.ceil((y1 - SY0) / GC));
    for (let j = j0; j <= j1; j++) {
      const y = SY0 + (j + 0.5) * GC;
      for (let i = i0; i <= i1; i++) if (inside(SX0 + (i + 0.5) * GC, y)) grid[j * GW + i] = 1;
    }
  }
  // true where a whisker tip would touch something: soil, or the glass side walls
  B.solidAt = function (x, y) {
    if (x < T.x0 + 3 || x > T.x1 - 3) return true;
    if (y < G.surfY(x) + 3) return false;
    if (y > SY1 - 2) return true;
    const i = ((x - SX0) / GC) | 0, j = ((y - SY0) / GC) | 0;
    if (i < 0 || j < 0 || i >= GW || j >= GH) return true;
    return !grid[j * GW + i];
  };

  // ---------------------------------------------------------------- holes
  function toS(x, y) { return [(x - SX0) * SR, (y - SY0) * SR]; }
  function stampCircle(x, y, r) {
    gridFill(x - r, y - r, x + r, y + r, (gx, gy) => (gx - x) * (gx - x) + (gy - y) * (gy - y) < r * r * 0.96);
    const [px, py] = toS(x, y);
    xH.fillStyle = '#fff';
    xH.beginPath(); xH.arc(px, py, r * SR, 0, 7); xH.fill();
    for (let k = 0; k < 4; k++) {
      const a = hrand(stampN * 7 + k) * 6.283, rr = r * (0.18 + hrand(stampN * 13 + k) * 0.16);
      const d = r * (0.88 + hrand(stampN * 3 + k) * 0.1);
      xH.beginPath(); xH.arc(px + Math.cos(a) * d * SR, py + Math.sin(a) * d * SR, rr * SR, 0, 7); xH.fill();
    }
    stampN++;
    G.soilDirty = true;
  }
  function roomPath(ctx, cx, cy, rx, ry, k) {
    // chamber: domed top, flatter floor
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * k, ry * k, 0, Math.PI, Math.PI * 2);
    ctx.ellipse(cx, cy, rx * k, ry * 0.78 * k, 0, 0, Math.PI);
    ctx.closePath();
  }
  function stampRoom(r, k) {
    const cx = G.lerp(r.ex, r.cx, G.ease(Math.min(1, k * 1.4)));
    const ccy = r.cy + (1 - k) * r.ry * 0.78;     // keep the floor level while growing
    xH.save(); xH.setTransform(SR, 0, 0, SR, -SX0 * SR, -SY0 * SR);
    xH.fillStyle = '#fff';
    roomPath(xH, cx, ccy, r.rx, r.ry, k); xH.fill();
    const rxk = r.rx * k, ryk = r.ry * k;
    gridFill(cx - rxk, ccy - ryk, cx + rxk, ccy + ryk * 0.78, (gx, gy) => {
      const u = (gx - cx) / rxk, v = (gy - ccy) / (gy < ccy ? ryk : ryk * 0.78);
      return u * u + v * v < 0.97;
    });
    // rough rim
    for (let i = 0; i < 10; i++) {
      const a = Math.PI + hrand(r.id * 31 + i + Math.floor(k * 20) * 17) * Math.PI * 1.05 - 0.05;
      const ex = cx + Math.cos(a) * r.rx * k * 0.97, ey = ccy + Math.sin(a) * r.ry * k * 0.97;
      xH.beginPath(); xH.arc(ex, ey, (6 + hrand(i + r.id) * 9) * k, 0, 7); xH.fill();
    }
    xH.restore();
    G.soilDirty = true;
  }

  // ---------------------------------------------------------------- graph
  function addNode(x, y, kind, extra) {
    const id = 'n' + (B.nid++);
    B.nodes[id] = Object.assign({ id, x, y, kind, adj: [] }, extra || {});
    return B.nodes[id];
  }
  function upNormal(tx, ty) { let ux = ty, uy = -tx; if (uy > 0) { ux = -ux; uy = -uy; } return [ux, uy]; }

  // floor curve of a room
  B.floorY = function (r, x) {
    const u = G.clamp((x - r.cx) / r.rx, -0.98, 0.98);
    return r.cy + r.ry * 0.78 * Math.sqrt(1 - u * u) - 3;
  };

  function makeTunnel(ax, ay, bx, by, wig) {
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    const nx = -dy / L, ny = dx / L;
    const w1 = (wig === undefined ? G.rand(-28, 28) : wig), w2 = wig === undefined ? G.rand(-20, 20) : -wig * 0.6;
    const c1 = [ax + dx * 0.33 + nx * w1, ay + dy * 0.33 + ny * w1];
    const c2 = [ax + dx * 0.66 + nx * w2, ay + dy * 0.66 + ny * w2];
    const n = Math.max(4, Math.ceil(L / 6));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      pts.push([u * u * u * ax + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * bx,
        u * u * u * ay + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * by]);
    }
    return pts;
  }

  // add an edge a->b following pts (floor points). stampEnd = number of pts that are tunnel (rest inside room)
  function addEdge(a, b, pts, stampEnd) {
    const e = { id: B.edges.length, a: a.id, b: b.id, pts, stampEnd: stampEnd === undefined ? pts.length : stampEnd, prog: 0, stamped: 0 };
    let L = 0; e.cum = [0];
    for (let i = 1; i < pts.length; i++) { L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); e.cum.push(L); }
    e.len = L;
    B.edges.push(e);
    a.adj.push(e.id); b.adj.push(e.id);
    return e;
  }
  B.digEdgeTo = function (e, prog) {  // stamp holes along the edge up to prog
    e.prog = Math.max(e.prog, Math.min(1, prog));
    const upto = Math.min(e.stampEnd, Math.floor(e.prog * (e.pts.length - 1)) + 1);
    for (let i = e.stamped; i < upto; i++) {
      const p = e.pts[i], q = e.pts[Math.min(i + 1, e.pts.length - 1)], o = e.pts[Math.max(i - 1, 0)];
      let tx = q[0] - o[0], ty = q[1] - o[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const [ux, uy] = upNormal(tx, ty);
      const r = RT * (0.95 + hrand(e.id * 1000 + i) * 0.1);
      stampCircle(p[0] + ux * (RT - 5), p[1] + uy * (RT - 5), r);
    }
    e.stamped = Math.max(e.stamped, upto);
  };

  // create a room and its connecting tunnel from node `from`
  B.planRoom = function (from, cx, cy, rx, ry, kind) {
    const r = { id: B.rooms.length, cx, cy, rx, ry, kind, prog: 0, heap: [], nest: 0, wet: [], sandA: 0 };
    const side = Math.abs(from.x - cx) < 10 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(from.x - cx);
    r.ex = cx + side * rx * 0.7;
    r.ey = B.floorY(r, r.ex);
    r.side = side;
    const node = addNode(cx, B.floorY(r, cx), 'room', { room: r.id });
    r.node = node.id;
    const tun = makeTunnel(from.x, from.y, r.ex, r.ey);
    const inside = [];
    const steps = Math.ceil(Math.abs(r.ex - cx) / 6);
    for (let i = 1; i <= steps; i++) { const x = G.lerp(r.ex, cx, i / steps); inside.push([x, B.floorY(r, x)]); }
    const e = addEdge(from, node, tun.concat(inside), tun.length);
    r.edge = e.id;
    r.cols = new Float32Array(Math.ceil(rx * 2 / 3) + 1);
    B.rooms.push(r);
    return r;
  };
  B.planTunnel = function (from, x, y) {
    const n = addNode(x, y, 'junction');
    const e = addEdge(from, n, makeTunnel(from.x, from.y, x, y));
    return { node: n, edge: e };
  };
  // the hamster first hollows out the space its own body needs, inside the room-to-be
  B.carvePocket = function (r, x, y) {
    const px = x, py = y - 48, ax = 100, ay = 50;
    xH.save(); xH.setTransform(SR, 0, 0, SR, -SX0 * SR, -SY0 * SR);
    roomPath(xH, r.cx, r.cy, r.rx, r.ry, 1); xH.clip();
    xH.fillStyle = '#fff';
    xH.beginPath(); xH.ellipse(px, py, ax, ay, 0, 0, 7); xH.fill();
    xH.restore();
    gridFill(px - ax, py - ay, px + ax, py + ay, (gx, gy) => {
      const u = (gx - px) / ax, v = (gy - py) / ay;
      if (u * u + v * v >= 0.96) return false;
      const U = (gx - r.cx) / r.rx, V = (gy - r.cy) / (gy < r.cy ? r.ry : r.ry * 0.78);
      return U * U + V * V < 0.97;
    });
    G.soilDirty = true;
  };
  B.digRoomTo = function (r, k) {
    r.prog = Math.max(r.prog, Math.min(1, k));
    stampRoom(r, r.prog);
  };
  B.edgeDone = e => e.prog >= 1;
  B.roomOf = kind => B.rooms.find(r => r.kind === kind && r.prog >= 1);
  B.roomsOf = kind => B.rooms.filter(r => r.kind === kind && r.prog >= 1);

  // ---------------------------------------------------------- initial burrow
  B.init = function () {
    const ex = 775;
    B.E = addNode(ex, G.surfY(ex) - 5, 'entrance');
    B.J1 = addNode(668, 530, 'junction');
    const e1 = addEdge(B.E, B.J1, makeTunnel(B.E.x, B.E.y, B.J1.x, B.J1.y, 14));
    B.digEdgeTo(e1, 1);
    const p = B.planRoom(B.J1, 395, 568, 140, 92, 'pantry');
    B.digEdgeTo(B.edges[p.edge], 1);
    B.digRoomTo(p, 1);
    // predefined good spots for rooms the hamster digs on its own
    B.slots = [
      { kind: 'bed', cx: 930, cy: 740, rx: 140, ry: 76, via: [720, 650] },
      { kind: 'toilet', cx: 1150, cy: 540, rx: 88, ry: 56, via: [900, 520] },
      { kind: 'pantry', cx: 420, cy: 790, rx: 120, ry: 62, via: [640, 690] },
    ];
  };

  // can a new room be placed here?
  B.fitRoom = function (x, y, rx, ry) {
    const cx = G.clamp(x, T.x0 + rx + 30, T.x1 - rx - 30);
    const cy = G.clamp(y, G.SURF + ry + 70, T.y1 - ry * 0.78 - 26);
    for (const r of B.rooms) {
      const dx = (cx - r.cx) / (rx + r.rx + 30), dy = (cy - r.cy) / (ry + r.ry + 22);
      if (dx * dx + dy * dy < 1) return null;
    }
    return [cx, cy];
  };
  B.nearestNode = function (x, y, onlyDug) {
    let best = null, bd = 1e9;
    for (const id in B.nodes) {
      const n = B.nodes[id];
      if (onlyDug && !B.reachable(n)) continue;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  };
  B.reachable = function (n) {
    if (n.kind === 'entrance') return true;
    return n.adj.some(eid => B.edges[eid].prog >= 1) && (n.room === undefined || B.rooms[n.room].prog >= 1);
  };
  // is a world point inside dug space?
  B.isDug = function (x, y) {
    if (x < SX0 || x > SX1 || y < SY0 || y > SY1) return false;
    for (const r of B.rooms) {
      if (r.prog < 1) continue;
      const u = (x - r.cx) / r.rx, v = (y - r.cy) / (y > r.cy ? r.ry * 0.78 : r.ry);
      if (u * u + v * v < 1) return { room: r };
    }
    for (const e of B.edges) {
      if (e.prog < 1) continue;
      for (let i = 0; i < e.stampEnd; i += 2) {
        const p = e.pts[i];
        if (Math.hypot(p[0] - x, p[1] - RT + 5 - y) < RT) return { edge: e, i };
      }
    }
    return false;
  };

  // ---------------------------------------------------------- path finding
  function dijkstra(src) {
    const dist = {}, prev = {};
    const Q = new Set(Object.keys(B.nodes));
    for (const id of Q) dist[id] = Infinity;
    dist[src] = 0;
    while (Q.size) {
      let u = null, ud = Infinity;
      for (const id of Q) if (dist[id] < ud) { ud = dist[id]; u = id; }
      if (u === null) break;
      Q.delete(u);
      for (const eid of B.nodes[u].adj) {
        const e = B.edges[eid];
        if (e.prog < 1) continue;
        const v = e.a === u ? e.b : e.a;
        const vn = B.nodes[v];
        if (vn.room !== undefined && B.rooms[vn.room].prog < 1) continue;
        const nd = ud + e.len;
        if (nd < dist[v]) { dist[v] = nd; prev[v] = { u, eid }; }
      }
    }
    return { dist, prev };
  }
  function edgePts(e, fromId) {
    const p = e.pts.map(q => [q[0], q[1]]);
    return e.a === fromId ? p : p.reverse();
  }
  function surfPts(x0, x1) {
    const pts = [], n = Math.max(1, Math.ceil(Math.abs(x1 - x0) / 8));
    for (let i = 0; i <= n; i++) { const x = G.lerp(x0, x1, i / n); pts.push([x, G.surfY(x) - 5]); }
    return pts;
  }
  B.walkY = x => G.surfY(x) - 5;
  // loc: {node:id} | {surf:x} | {room:roomId, x}
  B.path = function (loc, dest) {
    const out = [];
    let startNode;
    if (loc.surf !== undefined) {
      if (dest.surf !== undefined) return surfPts(loc.surf, dest.surf);
      startNode = B.E.id;
      out.push(...surfPts(loc.surf, B.E.x));
    } else if (loc.room !== undefined) {
      const r = B.rooms[loc.room];
      if (dest.room === loc.room) return roomWalk(r, loc.x, dest.x);
      out.push(...roomWalk(r, loc.x, r.cx));
      startNode = r.node;
    } else startNode = loc.node;
    let endNode;
    if (dest.surf !== undefined) endNode = B.E.id;
    else if (dest.room !== undefined) endNode = B.rooms[dest.room].node;
    else endNode = dest.node;
    const { dist, prev } = dijkstra(startNode);
    if (dist[endNode] === Infinity) return null;
    const chain = [];
    let v = endNode;
    while (v !== startNode) { const p = prev[v]; chain.unshift(edgePts(B.edges[p.eid], p.u)); v = p.u; }
    for (const c of chain) out.push(...c);
    if (dest.surf !== undefined) out.push(...surfPts(B.E.x, dest.surf));
    if (dest.room !== undefined) out.push(...roomWalk(B.rooms[dest.room], B.rooms[dest.room].cx, dest.x));
    // remove duplicates
    const res = [];
    for (const p of out) { const l = res[res.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[1] - p[1]) > 0.5) res.push(p); }
    return res;
  };
  function roomWalk(r, x0, x1) {
    const pts = [], n = Math.max(1, Math.ceil(Math.abs(x1 - x0) / 6));
    for (let i = 0; i <= n; i++) { const x = G.lerp(x0, x1, i / n); pts.push([x, B.floorY(r, x)]); }
    return pts;
  }
  B.roomWalk = roomWalk;

  // ----------------------------------------------------------- soil render
  function buildFront() {
    const c = cvFront.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, SW, SH);
    c.drawImage(G.tex.soil, 0, 0, SW, SH);
    c.setTransform(SR, 0, 0, SR, -SX0 * SR, -SY0 * SR);
    // top band: the soil's top surface seen at a grazing angle (lighter, loose)
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = '#000';
    c.beginPath(); c.moveTo(SX0, SY1 + 5);
    for (let x = SX0; x <= SX1; x += 4) c.lineTo(x, G.surfY(x) - 12 + Math.sin(x * 0.9) * 1.2);
    c.lineTo(SX1, SY1 + 5); c.closePath(); c.fill();
    c.globalCompositeOperation = 'source-atop';
    c.beginPath(); c.moveTo(SX0, G.surfY(SX0) - 14);
    for (let x = SX0; x <= SX1; x += 4) c.lineTo(x, G.surfY(x) - 14 + Math.sin(x * 0.9) * 1.2);
    for (let x = SX1; x >= SX0; x -= 4) c.lineTo(x, G.surfY(x) + 1);
    c.closePath();
    c.fillStyle = 'rgba(190,150,110,0.45)'; c.fill();
    c.strokeStyle = 'rgba(40,24,12,0.45)'; c.lineWidth = 2.2;
    c.beginPath(); for (let x = SX0; x <= SX1; x += 4) { const y = G.surfY(x) + 1; x === SX0 ? c.moveTo(x, y) : c.lineTo(x, y); } c.stroke();
    // a shadow gradient just under the edge
    const g = c.createLinearGradient(0, G.SURF, 0, G.SURF + 60);
    g.addColorStop(0, 'rgba(30,15,5,0.25)'); g.addColorStop(1, 'rgba(30,15,5,0)');
    c.fillStyle = g; c.fillRect(SX0, G.SURF - 30, SX1 - SX0, 100);
    // depth darkening toward the bottom
    const g2 = c.createLinearGradient(0, G.SURF, 0, SY1);
    g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(20,10,4,0.25)');
    c.fillStyle = g2; c.fillRect(SX0, G.SURF, SX1 - SX0, SY1 - G.SURF);
    c.globalCompositeOperation = 'source-over';
    // back wall texture
    const b = cvBack.getContext('2d');
    b.clearRect(0, 0, SW, SH);
    b.drawImage(G.tex.soil_back, 0, 0, SW, SH);
  }
  let frontVer = -1, surfVer = 0;
  G.markSurf = () => { surfVer++; G.soilDirty = true; };
  B.rebuild = function () {
    if (frontVer !== surfVer) { buildFront(); frontVer = surfVer; }
    // front with holes
    const fh = cvFH.getContext('2d');
    fh.globalCompositeOperation = 'source-over';
    fh.clearRect(0, 0, SW, SH);
    fh.drawImage(cvFront, 0, 0);
    fh.globalCompositeOperation = 'destination-out';
    fh.drawImage(cvHole, 0, 0);
    fh.globalCompositeOperation = 'source-over';
    // composite
    const c = cvComp.getContext('2d');
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, SW, SH);
    c.drawImage(cvBack, 0, 0);
    // light falloff: interior is darker toward the top (the front edge shades it)
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(cvHole, 0, 0);
    c.drawImage(cvFront, 0, 0);   // only below the soil surface
    c.globalCompositeOperation = 'source-over';
    // shadow cast by the front soil into the holes
    const tc = cvTmp.getContext('2d');
    tc.globalCompositeOperation = 'source-over';
    tc.clearRect(0, 0, SW, SH);
    tc.save();
    tc.shadowColor = 'rgba(12,5,0,0.85)'; tc.shadowBlur = 16 * SR; tc.shadowOffsetY = 5 * SR;
    tc.drawImage(cvFH, 0, 0);
    tc.restore();
    tc.globalCompositeOperation = 'destination-in';
    tc.drawImage(cvHole, 0, 0);
    c.drawImage(cvTmp, 0, 0);
    // rim highlight on the lower lip of holes (light from the room above-front)
    tc.globalCompositeOperation = 'source-over';
    tc.clearRect(0, 0, SW, SH);
    tc.save();
    tc.shadowColor = 'rgba(255,220,170,0.35)'; tc.shadowBlur = 3 * SR; tc.shadowOffsetY = -2.5 * SR;
    tc.drawImage(cvFH, 0, 0);
    tc.restore();
    tc.globalCompositeOperation = 'destination-in';
    tc.drawImage(cvHole, 0, 0);
    c.drawImage(cvTmp, 0, 0);
    c.drawImage(cvFH, 0, 0);
    G.soilDirty = false;
  };
  B.update = function (dt) {
    rebuildT -= dt;
    if (G.soilDirty && rebuildT <= 0) { B.rebuild(); rebuildT = 0.09; }
    for (const r of B.rooms) {
      for (const w of r.wet) w.a = Math.max(0, w.a - dt / 70);
      r.wet = r.wet.filter(w => w.a > 0);
      if (r.puff) r.puff = Math.max(0, r.puff - dt * 1.5);
    }
  };
  B.drawSoil = function (c) {
    c.drawImage(cvComp, SX0, SY0, SW / SR, SH / SR);
  };

  // ----------------------------------------------------------- room content
  // pantry: heap of seeds with angle-of-repose columns
  B.heapAdd = function (r, kind, nearX) {
    const n = r.cols.length;              // one column every 3 units, from cx - rx
    const span = r.rx * 0.8;
    const lo = Math.ceil((r.rx - span) / 3), hi = Math.floor((r.rx + span) / 3);
    const u = Math.random() + Math.random() - 1;           // triangular: most land mid-room
    let x = G.clamp(G.lerp(r.cx, nearX !== undefined ? nearX : r.cx, 0.15) + u * span, r.cx - span, r.cx + span);
    let i = G.clamp(Math.round((x - (r.cx - r.rx)) / 3), lo, hi);
    // settle: roll toward the lower side while steeper than the angle of repose
    for (let k = 0; k < 80; k++) {
      const m = r.cols[i];
      const dl = i > lo ? m - r.cols[i - 1] : 0, dr = i < hi ? m - r.cols[i + 1] : 0;
      if (dl > 3.0 && dl >= dr) i--;
      else if (dr > 3.0) i++;
      else break;
    }
    x = r.cx - r.rx + i * 3;
    const fy = B.floorY(r, x);
    const uu = (x - r.cx) / r.rx;
    const ceil = r.cy - r.ry * Math.sqrt(Math.max(0, 1 - uu * uu));
    const h = Math.max(0, Math.min(r.cols[i], fy - ceil - 34));
    const y = fy - h - 4;
    for (let j = -3; j <= 3; j++) {
      const ii = i + j; if (ii < 0 || ii >= n) continue;
      r.cols[ii] = Math.max(r.cols[ii], h + 5.6 - Math.abs(j) * 1.3);
    }
    r.heap.push({ k: kind, x: x + G.rand(-1.5, 1.5), y, rot: G.rand(0, 6.28) });
    return [x, y];
  };
  B.heapTake = function (r) {
    if (!r.heap.length) return null;
    // take the top-most seed
    let bi = 0;
    for (let i = 1; i < r.heap.length; i++) if (r.heap[i].y < r.heap[bi].y) bi = i;
    const s = r.heap.splice(bi, 1)[0];
    // lower columns a little
    const i = Math.round((s.x - (r.cx - r.rx)) / 3);
    for (let j = -2; j <= 2; j++) if (r.cols[i + j] !== undefined) r.cols[i + j] = Math.max(0, r.cols[i + j] - 1.2);
    return s;
  };
  B.pantryWithSpace = function () {
    const ps = B.roomsOf('pantry');
    ps.sort((a, b) => a.heap.length - b.heap.length);
    return ps.find(r => r.heap.length < 160) || ps[0];
  };

  // soft cotton-like tufts of shredded tissue, painted once into small canvases
  let FLUFF = null;
  function fluffSprites() {
    if (FLUFF) return FLUFF;
    FLUFF = [];
    for (let v = 0; v < 5; v++) {
      const cv = document.createElement('canvas'); cv.width = 72; cv.height = 48;
      const c = cv.getContext('2d');
      const g = c.createRadialGradient(36, 26, 2, 36, 26, 22);
      g.addColorStop(0, 'rgba(255,255,252,0.97)'); g.addColorStop(0.6, 'rgba(244,240,232,0.82)'); g.addColorStop(1, 'rgba(235,228,214,0)');
      c.fillStyle = g; c.save(); c.translate(36, 26); c.scale(1, 0.62); c.beginPath(); c.arc(0, 0, 22, 0, 6.2832); c.fill(); c.restore();
      c.lineCap = 'round';
      for (let i = 0; i < 90; i++) {
        const a = Math.random() * 6.2832, b = Math.random() * 6.2832, r0 = Math.sqrt(Math.random()) * 14, l = 4 + Math.random() * 7;
        const x0 = 36 + Math.cos(a) * r0 * 1.4, y0 = 26 + Math.sin(a) * r0 * 0.6;
        const x1 = x0 + Math.cos(b) * l * 1.2, y1 = y0 + Math.sin(b) * l * 0.6;
        c.strokeStyle = `rgba(${250 - (Math.random() * 18) | 0},${246 - (Math.random() * 18) | 0},${238 - (Math.random() * 22) | 0},${0.25 + Math.random() * 0.35})`;
        c.lineWidth = 0.8 + Math.random() * 1.4;
        c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2 + (Math.random() - 0.5) * 6, (y0 + y1) / 2 + (Math.random() - 0.5) * 4, x1, y1); c.stroke();
      }
      // a little shade underneath
      const sg = c.createLinearGradient(0, 14, 0, 44);
      sg.addColorStop(0, 'rgba(120,100,80,0)'); sg.addColorStop(1, 'rgba(110,90,70,0.35)');
      c.globalCompositeOperation = 'source-atop'; c.fillStyle = sg; c.fillRect(0, 0, 72, 48);
      FLUFF.push(cv);
    }
    return FLUFF;
  }

  // nest strands for bedrooms
  function nestStrands(r) {
    if (r.strands) return r.strands;
    const s = [];
    const cols = ['#f6f2ea', '#efe9dc', '#fbf9f4', '#e9dfc8', '#d9c27c', '#c4ad68', '#e0cf8e', '#b89f5e'];
    for (let i = 0; i < 320; i++) {
      const u = G.rand(-1, 1), k = Math.random();
      const paper = Math.random() < 0.5;
      s.push({ u, v: Math.pow(Math.random(), 0.7), a: G.rand(-0.6, 0.6) + (Math.random() < 0.5 ? 0 : Math.PI), l: G.rand(10, 26), bend: G.rand(-5, 5), col: cols[4 + (i % 4)], w: G.rand(0.9, 1.7), k, front: Math.random() < 0.28,
        paper, fv: i % 5, fw: G.rand(20, 32), fr: G.rand(-0.4, 0.4), ff: Math.random() < 0.5 ? -1 : 1 });
    }
    s.sort((a, b) => a.k - b.k);
    r.strands = s;
    return s;
  }
  B.nestTop = function (r) { return B.floorY(r, r.cx) - Math.min(1.3, r.nest) * r.ry * 0.42; };
  function drawNest(c, r, front) {
    if (r.nest <= 0.01) return;
    const s = nestStrands(r);
    const vol = Math.min(1.3, r.nest);
    const cnt = Math.floor(Math.min(1, vol / 1.3) * s.length);
    const w = r.rx * (0.45 + 0.32 * vol), hgt = r.ry * 0.5 * vol;
    const fy = B.floorY(r, r.cx);
    const puff = 1 + (r.puff || 0) * 0.08 * Math.sin(G.t * 30);
    c.save(); c.lineCap = 'round';
    for (let i = 0; i < cnt; i++) {
      const q = s[i];
      if (q.front !== front) continue;
      const x = r.cx + q.u * w;
      const dome = Math.sqrt(Math.max(0, 1 - q.u * q.u));
      const y = Math.min(B.floorY(r, x) - 3, fy - q.v * hgt * dome * puff - 2 + (front ? hgt * 0.18 : 0));
      if (q.paper) {
        // a fluffy tuft of shredded tissue
        const fl = fluffSprites()[q.fv];
        c.save(); c.translate(x, y - 2); c.rotate(q.fr); c.scale(q.ff, 1);
        c.drawImage(fl, -q.fw / 2, -q.fw * 0.36, q.fw, q.fw * 0.667);
        c.restore();
        continue;
      }
      const ex = x + Math.cos(q.a) * q.l, ey = Math.min(B.floorY(r, x + Math.cos(q.a) * q.l) - 1, y + Math.sin(q.a) * q.l * 0.3);
      c.strokeStyle = 'rgba(70,50,25,0.35)'; c.lineWidth = q.w + 0.8;
      c.beginPath(); c.moveTo(x, y + 0.8); c.quadraticCurveTo((x + ex) / 2, (y + ey) / 2 + q.bend + 0.8, ex, ey + 0.8); c.stroke();
      c.strokeStyle = q.col; c.lineWidth = q.w;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + ex) / 2, (y + ey) / 2 + q.bend, ex, ey); c.stroke();
    }
    if (!front) {
      // soft shadow in the nest bowl
      c.fillStyle = 'rgba(60,40,20,0.18)';
      c.beginPath(); c.ellipse(r.cx, fy - hgt * 0.55, w * 0.55, hgt * 0.35, 0, 0, 7); c.fill();
    }
    c.restore();
  }

  B.drawRoomsBack = function (c) {
    for (const r of B.rooms) {
      if (r.prog < 0.2) continue;
      if (r.kind === 'pantry') {
        for (const s of r.heap) if (s.vis !== false) G.spr(c, s.k, s.x, s.y, { rot: s.rot, scale: SEED_S });
      } else if (r.kind === 'bed') {
        drawNest(c, r, false);
      } else if (r.kind === 'toilet' && r.sandA > 0) {
        const fy = B.floorY(r, r.cx);
        const w = r.rx * 0.7, hh = 13, x0 = r.cx - r.rx, x1 = r.cx + r.rx;
        // sand fills the bottom of the bowl-shaped room with a gently heaped top
        const sTop = x => { const u = (x - r.cx) / w; return fy - 9 - (Math.abs(u) < 1 ? hh * Math.pow(1 - u * u, 1.2) : 0); };
        const xs = [];
        for (let x = x0; x <= x1; x += 4) if (sTop(x) < B.floorY(r, x) + 3) xs.push(x);
        if (!xs.length) continue;
        c.save();
        c.globalAlpha = r.sandA;
        c.beginPath();
        xs.forEach((x, i) => { const y = Math.min(sTop(x), B.floorY(r, x) + 3); i ? c.lineTo(x, y) : c.moveTo(x, y); });
        for (let i = xs.length - 1; i >= 0; i--) c.lineTo(xs[i], B.floorY(r, xs[i]) + 4);
        c.closePath();
        c.save(); c.clip();
        const bx = x0 - 4, by = fy - hh - 14, bw = r.rx * 2 + 8, bh = hh + 22;
        c.drawImage(G.tex.sand, bx, by, bw, bh);
        const g = c.createLinearGradient(0, by, 0, fy + 4);
        g.addColorStop(0, 'rgba(255,236,200,0.10)'); g.addColorStop(0.45, 'rgba(150,110,70,0.18)'); g.addColorStop(1, 'rgba(70,45,25,0.55)');
        c.fillStyle = g; c.fillRect(bx, by, bw, bh);
        c.fillStyle = 'rgba(120,88,55,0.22)'; c.fillRect(bx, by, bw, bh);
        for (const wv of r.wet) {
          c.fillStyle = `rgba(120,90,55,${0.5 * wv.a})`;
          c.beginPath(); c.ellipse(wv.x, sTop(wv.x) + 6, 15, 4.5, 0, 0, 7); c.fill();
        }
        c.restore();
        c.beginPath();
        xs.forEach((x, i) => { const y = Math.min(sTop(x), B.floorY(r, x) + 3); i ? c.lineTo(x, y) : c.moveTo(x, y); });
        c.strokeStyle = 'rgba(255,238,205,0.35)'; c.lineWidth = 1.6; c.stroke();
        c.restore();
      }
    }
  };
  B.drawRoomsFront = function (c) {
    for (const r of B.rooms) if (r.kind === 'bed' && r.prog >= 0.2) drawNest(c, r, true);
  };

  // debug outline of the graph
  B.drawDebug = function (c) {
    c.save(); c.strokeStyle = 'rgba(0,255,0,0.6)'; c.lineWidth = 1;
    for (const e of B.edges) { c.beginPath(); e.pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); }
    c.restore();
  };
})();
