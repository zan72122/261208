'use strict';
// ゲーム本体：ハムスターのしぐさ・種むき・山・入力・描画の順番
(function () {
  const U = H7.U,
    M = H7.MODEL,
    A = H7.ASSETS,
    SND = H7.Audio;
  const canvas = document.getElementById('game');
  const G = (H7.G = {});
  let R, atlasTex, FR, bgTex, vigTex, frontTex;
  let LIT, LFR; // 前足・鼻の法線マップつき素材
  const DET = H7.DETAIL;
  let W = 0,
    H = 0,
    DPR = 1;
  const L = {}; // 画面配置
  const GRAV = 2600;

  // ---------------- 配置 ----------------
  function computeLayout() {
    const asp = W / H;
    let s, oy;
    if (asp >= 1.15) {
      s = Math.min(W / 1040, H / 800);
      oy = H * 0.37;
    } else if (asp >= 0.8) {
      s = Math.min(W / 980, H / 1000);
      oy = H * 0.34;
    } else {
      s = Math.min(W / 720, H / 1000);
      oy = H * (asp < 0.62 ? 0.35 : 0.3);
    }
    L.s = s;
    L.ox = W / 2;
    L.oy = oy;
    L.halfW = W / 2 / s;
    L.top = -oy / s;
    L.bottom = (H - oy) / s;
    L.horizon = oy + 235 * s;
    const side = L.halfW >= 600;
    L.side = side;
    const dishSc = side ? U.clamp((L.halfW - 380) / 330, 0.72, 0.92) : U.clamp(L.halfW / 720, 0.48, 0.7);
    L.dish = { x: side ? -130 : 0, y: Math.min(L.bottom - 95, 548), sc: dishSc };
    L.dish.f = (660 * dishSc) / A.DISH.W; // スプライトpx→ローカル
    if (side) {
      L.kern = { x: Math.min(L.halfW - 140, 370), y: L.dish.y + 18, hw: 115 };
      const shw = U.clamp((L.halfW - 470) * 0.7, 115, 165);
      L.shell = { x: -Math.min(L.halfW - shw - 15, 650), y: L.dish.y + 22, hw: shw };
    } else {
      // 縦長：器はまん前、殻は左、実は右
      const phw = 90;
      const px = Math.min(L.halfW - phw - 30, 330);
      const py = Math.min(L.bottom - 70, L.dish.y + 120);
      L.kern = { x: px, y: py, hw: phw };
      L.shell = { x: -px, y: py, hw: phw };
    }
  }
  const sx = (x) => L.ox + x * L.s;
  const sy = (y) => L.oy + y * L.s;

  // ---------------- 山（殻・実・器の中） ----------------
  class Pile {
    constructor(x, y, hw) {
      this.N = 72;
      this.h = new Float32Array(this.N);
      this.items = [];
      this.set(x, y, hw);
    }
    set(x, y, hw) {
      this.x = x;
      this.y = y;
      this.hw = hw;
      this.span = hw * 1.7;
      if (this.slope == null) this.slope = 0.5;
      if (this.depthK == null) this.depthK = 0.32;
      if (this.jit == null) this.jit = 14;
      if (this.items && this.items.length) this.rebuild(true);
    }
    idx(x) {
      return Math.round(((x - this.x) / this.span) * 0.5 * (this.N - 1) + (this.N - 1) / 2);
    }
    surface(x) {
      const i = this.idx(x);
      if (i < 0 || i >= this.N) return this.y;
      return this.y - this.h[i];
    }
    targetX(spread = 0.33) {
      return this.x + U.clamp(U.gauss() * this.hw * spread, -this.hw * 0.9, this.hw * 0.9);
    }
    add(it) {
      const ic = U.clamp(this.idx(it.x), 0, this.N - 1);
      it.x = U.clamp(it.x, this.x - this.span * 0.95, this.x + this.span * 0.95);
      const base = this.h[ic];
      it.y = this.y - base - it.thick * 0.35 + (Math.random() - 0.5) * this.jit;
      const fw = Math.max(1, Math.round((it.w / (this.span * 2)) * (this.N - 1)));
      for (let k = -fw; k <= fw; k++) {
        const j = ic + k;
        if (j < 0 || j >= this.N) continue;
        const f = 1 - Math.abs(k) / (fw + 1);
        this.h[j] = Math.max(this.h[j], base + it.thick * (0.35 + 0.55 * f) * this.depthK);
      }
      this.relax();
      this.items.push(it);
    }
    relax() {
      const dx = (this.span * 2) / (this.N - 1);
      const maxd = dx * this.slope;
      for (let it = 0; it < 90; it++) {
        for (let j = 0; j < this.N - 1; j++) {
          const d = this.h[j] - this.h[j + 1];
          if (d > maxd) {
            const m = (d - maxd) / 2;
            this.h[j] -= m;
            this.h[j + 1] += m;
          } else if (-d > maxd) {
            const m = (-d - maxd) / 2;
            this.h[j + 1] -= m;
            this.h[j] += m;
          }
        }
        this.h[0] *= 0.6;
        this.h[this.N - 1] *= 0.6;
      }
    }
    rebuild(keepX) {
      this.h.fill(0);
      const items = this.items;
      this.items = [];
      for (const it of items) this.add(it);
    }
    remove(it) {
      const i = this.items.indexOf(it);
      if (i >= 0) this.items.splice(i, 1);
      this.rebuild();
    }
    top(filter) {
      let best = null;
      for (const it of this.items) if ((!filter || filter(it)) && (!best || it.y < best.y)) best = it;
      return best;
    }
    count(filter) {
      let n = 0;
      for (const it of this.items) if (!filter || filter(it)) n++;
      return n;
    }
    height() {
      let m = 0;
      for (let i = 0; i < this.N; i++) m = Math.max(m, this.h[i]);
      return m;
    }
  }

  // 物の見た目の大きさ（ローカル単位）
  const SIZE = {
    seed: [164, 82],
    shell: [156, 78],
    kernel: [134, 67],
    chip: [112, 56],
  };
  function makeItem(type, x, rotSpread = 0.7) {
    const it = { type, x, y: 0, rot: (Math.random() - 0.5) * rotSpread * 2, sq: 0.62 + Math.random() * 0.2, flip: Math.random() < 0.5 };
    if (type === 'seed') {
      it.fr = Math.random() < 0.5 ? 'seed' + Math.floor(Math.random() * A.SEED_FRAMES) : 'seedB' + Math.floor(Math.random() * 3);
      it.thick = 30;
      it.w = 78;
    } else if (type === 'shell') {
      it.fr = (Math.random() < 0.55 ? 'shellIn' : 'shellOut') + Math.floor(Math.random() * 3);
      it.thick = 15;
      it.w = 72;
    } else if (type === 'kernel') {
      it.fr = 'kernel' + Math.floor(Math.random() * 4);
      it.thick = 24;
      it.w = 60;
    } else if (type === 'chip') {
      it.fr = 'chip' + Math.floor(Math.random() * 8);
      it.thick = 13;
      it.w = 54;
      it.sq = 0.85;
    }
    return it;
  }

  // ---------------- 状態 ----------------
  function resetState() {
    G.t = 0;
    G.dishPile = new Pile(0, 0, 100);
    G.shellPile = new Pile(0, 0, 100);
    G.kernPile = new Pile(0, 0, 100);
    G.flying = [];
    G.crumbs = [];
    G.motes = [];
    G.excite = 0;
    G.speed = 1;
    G.held = null;
    G.action = null;
    G.queue = [];
    G.bigCount = 0;
    G.stuffed = 0;
    G.workCount = 0;
    G.lastTap = -99;
    G.attn = null;
    G.drag = null;
    G.offer = null;
    G.touchAmt = new U.Spring(0, 60, 14);
    G.touchPos = [0, 0];
    G.touchDir = [0, 1];
    G.nextBird = 6 + Math.random() * 8;
  }

  // リグ（体の動きのパラメータ）
  const RIG = {
    leanX: new U.Spring(0, 55, 13),
    leanY: new U.Spring(0, 55, 13),
    yaw: new U.Spring(0, 45, 11),
    pitch: new U.Spring(0, 45, 11),
    roll: new U.Spring(0, 40, 10),
    cheekL: new U.Spring(0, 70, 6),
    cheekR: new U.Spring(0, 70, 6),
    squint: new U.Spring(0, 120, 18),
    gripL: new U.Spring(0, 200, 26),
    gripR: new U.Spring(0, 200, 26),
    earL: new U.Spring(0, 260, 9),
    earR: new U.Spring(0, 260, 9),
    earBack: new U.Spring(0, 120, 16),
    sniff: new U.Spring(0, 40, 12),
    mouthBig: new U.Spring(0, 90, 16),
    wL: null,
    wR: null,
    breathPh: 0,
    breath: 0,
    blink: 0,
    blinkT: 0,
    nextBlink: 1.5,
    jaw: 0,
    nibbling: 0,
    whisk: 0,
    noseTw: 0,
    head: null,
    nextSniff: 2,
    nextEar: 3,
    crackS: new U.Spring(0, 520, 15), // 殻を割った瞬間の口元・ほおのぴくっ
    whiskF: new U.Spring(0, 150, 7), // ひげが前へ倒れる
    wet: 0.5, // 目のうるおい（まばたき直後に高い）
    fing: [0, 1].map(() => ({ curl: [0.5, 0.5, 0.5, 0.5], tw: [0, 0, 0, 0], nextTw: 1 + Math.random() * 2, spin: 0, groom: 0, sway: new U.Spring(0, 260, 14), eu: [1, 0], euSign: 0, prevW: null })),
  };
  const T = {}; // 行動が毎フレーム書き込む目標値

  function bodyDeformJS(p, lx, ly, br, tw) {
    const c = [0, 380, -90];
    let q = [c[0] + (p[0] - c[0]) * (1 + 0.016 * br), c[1] + (p[1] - c[1]) * (1 + 0.007 * br), c[2] + (p[2] - c[2]) * (1 + 0.02 * br)];
    let w = U.clamp((820 - q[1]) / 640, 0, 1);
    w = w * w * (3 - 2 * w);
    q[0] += lx * w;
    q[1] += ly * w;
    q[0] += tw * q[2] * w;
    return q;
  }
  function headPt(p) {
    return U.xform(RIG.head, M.cheekDeform(p, RIG.cheekL.x, RIG.cheekR.x, RIG.jaw, RIG.crackS.x));
  }
  function mouthPos() {
    return headPt(M.MOUTH);
  }
  function shoulder(i) {
    return bodyDeformJS(M.SHOULDER[i], RIG.leanX.x * 0.9, RIG.leanY.x * 0.9, RIG.breath, RIG.yaw.x * 0.25);
  }
  function restWrist(i) {
    const sd = i === 0 ? -1 : 1;
    return [sd * 56 + RIG.leanX.x * 0.8, 276 + RIG.leanY.x * 0.75, 118];
  }
  function holdWrist(i, extra) {
    const m = mouthPos();
    const sd = i === 0 ? -1 : 1;
    const e = extra || [0, 0, 0];
    return [m[0] + sd * 33 + e[0], m[1] + 158 + e[1], m[2] - 18 + e[2]];
  }

  // ---------------- 行動 ----------------
  function setLookDefaults() {
    T.leanX = 0;
    T.leanY = 0;
    T.yaw = 0;
    T.pitch = 0;
    T.roll = 0;
    T.squint = 0;
    T.mouthBig = 0;
    T.earBack = 0;
    T.nibble = 0;
    T.wL = restWrist(0);
    T.wR = restWrist(1);
    T.gripL = 0.75;
    T.gripR = 0.75;
    T.hdL = [0.32, 1];
    T.hdR = [-0.32, 1];
  }
  const DOWN_L = [0.12, 1],
    DOWN_R = [-0.12, 1];
  const HOLD_L = [0.1, -1],
    HOLD_R = [-0.1, -1];

  const Act = {};
  // 器から種を取る
  Act.fetch = (target) => ({
    name: 'fetch',
    dur: 0.95,
    start() {
      this.it = target || G.dishPile.top((it) => !it.taken);
      if (!this.it) this.dur = 0.01;
      else this.it.reserved = true;
    },
    update(p) {
      const it = this.it;
      if (!it) return;
      if (p < 0.5) {
        const k = U.easeInOut(p / 0.5);
        T.leanX = U.clamp(it.x * 0.55, -150, 150) * k;
        T.leanY = 45 * k;
        T.pitch = -0.3 * k;
        T.yaw = U.clamp(it.x * 0.0009, -0.25, 0.25) * k;
        T.wL = [it.x - 34, it.y - 62, 60];
        T.wR = [it.x + 34, it.y - 62, 60];
        T.gripL = T.gripR = 0;
        T.hdL = DOWN_L;
        T.hdR = DOWN_R;
      } else {
        if (!this.took) {
          this.took = true;
          G.dishPile.remove(it);
          G.held = { type: 'seed', fr: 0, spin: Math.random() * 3, tilt: 0 };
          SND.clink(it.x / 900);
        }
        const k = U.easeInOut((p - 0.5) / 0.5);
        T.leanX = U.clamp(it.x * 0.55, -150, 150) * (1 - k);
        T.leanY = 45 * (1 - k);
        T.pitch = -0.3 * (1 - k) - 0.06 * k;
        T.wL = holdWrist(0);
        T.wR = holdWrist(1);
        T.gripL = T.gripR = 1;
        T.hdL = HOLD_L;
        T.hdR = HOLD_R;
      }
    },
  });
  // 回しながらかじって割る
  Act.shell = () => ({
    name: 'shell',
    dur: 1.75,
    start() {
      this.nextCrumb = 0;
    },
    update(p, dt, t) {
      if (!G.held) return;
      const sp = G.speed;
      G.held.spin += dt * (9 + 7 * sp);
      G.held.tilt = Math.sin(t * 9) * 0.12;
      const bob = Math.sin(t * 2 * Math.PI * 3.5) * 5;
      T.wL = holdWrist(0, [Math.sin(t * 7) * 4, bob, 0]);
      T.wR = holdWrist(1, [Math.sin(t * 7 + 1) * 4, bob, 0]);
      T.gripL = T.gripR = 1;
      T.hdL = HOLD_L;
      T.hdR = HOLD_R;
      T.pitch = -0.09 + Math.sin(t * 3) * 0.02;
      T.yaw = Math.sin(t * 1.7) * 0.05;
      T.nibble = p < 0.93 ? 1 : 0;
      this.nextCrumb -= dt;
      if (this.nextCrumb <= 0 && p < 0.93) {
        this.nextCrumb = 0.085 / Math.sqrt(sp);
        spawnCrumb();
        SND.nibble(0);
      }
    },
    end() {
      if (!G.held) return;
      crack();
    },
  });
  // 実を右の山へポイッ
  Act.place = () => ({
    name: 'place',
    dur: 0.62,
    update(p) {
      const m = mouthPos();
      if (p < 0.45) {
        const k = U.easeOut(p / 0.45);
        T.yaw = 0.2 * k;
        T.wL = holdWrist(0, [70 * k, 30 * k, 10]);
        T.wR = holdWrist(1, [70 * k, 30 * k, 10]);
        T.gripL = T.gripR = 1;
        T.hdL = [0.5 * k + 0.1, -1];
        T.hdR = [0.5 * k - 0.1, -1];
      } else {
        if (G.held) throwKernel(m);
        T.yaw = 0.18;
        T.wL = restWrist(0);
        T.wR = restWrist(1);
        T.gripL = T.gripR = 0.3;
      }
    },
  });
  // 差し出された種を受け取る
  Act.take = (pos) => ({
    name: 'take',
    dur: 0.6,
    update(p) {
      if (p < 0.5) {
        const k = U.easeInOut(p / 0.5);
        T.leanX = U.clamp(pos[0] * 0.25, -80, 80) * k;
        T.leanY = U.clamp((pos[1] - 250) * 0.25, -20, 70) * k;
        T.wL = [pos[0] - 36, pos[1] + 50, 120];
        T.wR = [pos[0] + 36, pos[1] + 50, 120];
        T.gripL = T.gripR = 0;
        T.hdL = [0.3, -1];
        T.hdR = [-0.3, -1];
      } else {
        if (!this.took) {
          this.took = true;
          G.held = { type: 'seed', fr: 0, spin: 0, tilt: 0 };
          G.offer = null;
        }
        T.wL = holdWrist(0);
        T.wR = holdWrist(1);
        T.gripL = T.gripR = 1;
        T.hdL = HOLD_L;
        T.hdR = HOLD_R;
      }
    },
  });
  // ほお袋に詰める（大きな変化）
  Act.stuff = (side) => ({
    name: 'stuff',
    dur: 1.05,
    start() {
      this.items = [];
      // ハムスターに近い側の実から取る（腕を伸ばしすぎない）
      const cands = G.kernPile.items.filter((q) => q.type === 'kernel' && !q.buried);
      cands.sort((a, b) => Math.abs(a.x) - Math.abs(b.x) + (a.y - b.y) * 0.4);
      this.items = cands.slice(0, 3);
      if (!this.items.length) this.dur = 0.01;
      this.tx = this.items.length ? this.items[0].x : L.kern.x;
      this.ty = this.items.length ? this.items[0].y : L.kern.y;
    },
    update(p) {
      const sd = side;
      if (p < 0.4) {
        const k = U.easeInOut(p / 0.4);
        T.leanX = U.clamp(this.tx * 0.6, -210, 210) * Math.min(1, k * 1.4);
        T.leanY = 45 * k;
        T.pitch = -0.28 * k;
        T.yaw = U.clamp(this.tx * 0.0008, -0.25, 0.25) * k;
        T.wL = [this.tx - 34, this.ty - 40, 60];
        T.wR = [this.tx + 34, this.ty - 40, 60];
        T.gripL = T.gripR = 0;
        T.hdL = DOWN_L;
        T.hdR = DOWN_R;
      } else if (p < 0.72) {
        if (!this.took) {
          this.took = true;
          for (const it of this.items) G.kernPile.remove(it);
          G.held = { type: 'kernels', n: this.items.length, spin: 0, tilt: 0 };
          SND.tick(0.3);
        }
        const k = U.easeInOut((p - 0.4) / 0.32);
        T.leanX = U.clamp(this.tx * 0.6, -210, 210) * (1 - k);
        T.leanY = 45 * (1 - k);
        T.pitch = -0.28 * (1 - k);
        T.yaw = sd * 0.12 * k;
        T.wL = holdWrist(0, [0, -30, 10]);
        T.wR = holdWrist(1, [0, -30, 10]);
        T.gripL = T.gripR = 1;
        T.hdL = HOLD_L;
        T.hdR = HOLD_R;
      } else {
        if (!this.popped) {
          this.popped = true;
          G.held = null;
          G.stuffed += this.items.length;
          if (sd < 0) G.stuffL += this.items.length;
          else G.stuffR += this.items.length;
          const half = Math.max(1, G.stuffTotal / 2);
          if (sd < 0) RIG.cheekL.t = Math.min(1.7, 0.25 + 1.45 * (G.stuffL / half));
          else RIG.cheekR.t = Math.min(1.7, 0.25 + 1.45 * (G.stuffR / half));
          (sd < 0 ? RIG.cheekL : RIG.cheekR).v += 4;
          SND.pop(Math.min(6, G.stuffed / 2));
        }
        // ほっぺをぽんぽん押し込む
        const k = U.bump((p - 0.72) / 0.28);
        const c = headPt([sd * 160, 90, 90]);
        T.yaw = sd * 0.1;
        T.wL = sd < 0 ? [c[0] - 10 * k, c[1] + 60, c[2]] : restWrist(0);
        T.wR = sd > 0 ? [c[0] + 10 * k, c[1] + 60, c[2]] : restWrist(1);
        T.gripL = T.gripR = 0.4;
        if (sd < 0) T.hdL = [0.5, -1];
        else T.hdR = [-0.5, -1];
      }
    },
  });
  // ほっぺパンパンで得意げ
  Act.proud = () => ({
    name: 'proud',
    dur: 7.5,
    start() {
      SND.swell();
    },
    update(p, dt, t) {
      T.roll = Math.sin(t * 1.3) * 0.07;
      T.yaw = Math.sin(t * 0.7) * 0.12;
      T.pitch = 0.04;
      T.wL = restWrist(0);
      T.wR = restWrist(1);
      T.wL[1] -= 50;
      T.wR[1] -= 50;
      T.gripL = T.gripR = 0.6;
    },
  });
  // ほお袋を空にする
  Act.empty = () => ({
    name: 'empty',
    dur: 3.4,
    start() {
      this.total = Math.max(4, G.stuffed);
      this.out = 0;
      this.phase = 0;
    },
    update(p, dt, t) {
      T.leanX = U.clamp(L.kern.x * 0.3, -90, 90);
      T.leanY = 30;
      T.pitch = -0.22;
      T.yaw = U.clamp(L.kern.x * 0.0008, -0.25, 0.25);
      const cyc = (t * 2.2) % 1;
      const k = U.easeInOut(cyc);
      const back = headPt([-170, 60, 40]);
      const front = headPt([-70, 140, 170]);
      const backR = headPt([170, 60, 40]);
      const frontR = headPt([70, 140, 170]);
      T.wL = U.add(U.mix3(back, front, k), [0, 70, 0]);
      T.wR = U.add(U.mix3(backR, frontR, k), [0, 70, 0]);
      T.gripL = T.gripR = 0.2;
      T.hdL = [0.45, -1];
      T.hdR = [-0.45, -1];
      T.squint = 0.3;
      const want = Math.min(this.total, Math.floor(p * 1.15 * this.total));
      while (this.out < want) {
        this.out++;
        spitKernel();
      }
      const remain = 1 - Math.min(1, p * 1.15);
      RIG.cheekL.t = Math.min(RIG.cheekL.t, 1.75 * remain);
      RIG.cheekR.t = Math.min(RIG.cheekR.t, 1.75 * remain);
    },
    end() {
      RIG.cheekL.t = 0;
      RIG.cheekR.t = 0;
      G.stuffed = 0;
    },
  });
  // 床材をかぶせて隠す
  Act.bury = () => ({
    name: 'bury',
    dur: 2.6,
    start() {
      this.next = 0;
      this.n = 0;
      SND.rustle(0.6);
    },
    update(p, dt, t) {
      const kx = L.kern.x,
        ky = L.kern.y;
      T.leanX = U.clamp(kx * 0.55, -200, 200);
      T.leanY = 50;
      T.pitch = -0.3;
      T.yaw = U.clamp(kx * 0.0008, -0.25, 0.25);
      const ph = t * 9;
      const near = kx - Math.sign(kx) * 120;
      T.wL = [near - 45 + Math.sin(ph) * 28, ky - 40 + Math.cos(ph) * 10, 50];
      T.wR = [near + 45 + Math.sin(ph + 3) * 28, ky - 40 + Math.cos(ph + 3) * 10, 50];
      T.gripL = T.gripR = 0;
      T.hdL = DOWN_L;
      T.hdR = DOWN_R;
      this.next -= dt;
      if (this.next <= 0 && p < 0.9) {
        this.next = 0.05;
        this.n++;
        const w = (this.n & 1 ? RIG.wR : RIG.wL).x;
        spawnChip(w[0], ky);
        if (this.n % 6 === 0) SND.rustle(0.3);
      }
    },
    end() {
      for (const it of G.kernPile.items)
        if (it.type === 'kernel' && !it.buried) {
          it.buried = true;
          it.buryA = 1;
        }
    },
  });
  // 顔を洗う
  Act.groom = () => ({
    name: 'groom',
    dur: 2.8,
    update(p, dt, t) {
      const k = U.sstep(0, 0.15, p) * U.sstep(1, 0.85, p);
      const a = t * 2 * Math.PI * 2.2;
      const fl = headPt([-55 + Math.cos(a) * 18, 30 + Math.sin(a) * 38, 200]);
      const fr = headPt([55 - Math.cos(a) * 18, 30 + Math.sin(a) * 38, 200]);
      T.wL = U.mix3(restWrist(0), U.add(fl, [0, 90, 0]), k);
      T.wR = U.mix3(restWrist(1), U.add(fr, [0, 90, 0]), k);
      T.gripL = T.gripR = 0.15;
      if (k > 0.3) {
        T.hdL = [0.25, -1];
        T.hdR = [-0.25, -1];
      }
      T.squint = 0.9 * k;
      T.pitch = -0.12 * k;
      T.earBack = 0.5 * k;
      T.roll = Math.sin(t * 4) * 0.04 * k;
    },
  });
  // あくび
  Act.yawn = () => ({
    name: 'yawn',
    dur: 1.6,
    update(p) {
      const k = U.bump(p);
      T.pitch = 0.22 * k;
      T.mouthBig = k;
      T.squint = k;
      T.earBack = 0.6 * k;
    },
  });
  // きょろきょろ
  Act.look = (dur) => ({
    name: 'look',
    dur: dur || 1 + Math.random() * 1.8,
    start() {
      this.yaw = (Math.random() - 0.5) * 0.55;
      this.pitch = (Math.random() - 0.4) * 0.3;
      this.roll = (Math.random() - 0.5) * 0.12;
      if (Math.random() < 0.5) RIG.nextSniff = 0;
    },
    update() {
      T.yaw = this.yaw;
      T.pitch = this.pitch;
      T.roll = this.roll;
    },
  });

  function startAction(a) {
    G.action = a;
    a.t = 0;
    a.dur0 = a.dur;
    const sp = a.name === 'proud' || a.name === 'look' || a.name === 'groom' || a.name === 'yawn' ? 1 : a.name === 'stuff' || a.name === 'empty' || a.name === 'bury' ? Math.max(1, G.speed * 0.8) : G.speed;
    a.dur = a.dur / sp;
    if (a.start) a.start();
  }

  function chooseNext() {
    if (G.queue.length) return G.queue.shift();
    const kernels = G.kernPile.count((it) => it.type === 'kernel' && !it.buried);
    if (G.stuffing) {
      if (kernels > 0) {
        G.stuffSide = -G.stuffSide;
        return Act.stuff(G.stuffSide);
      }
      G.stuffing = false;
      G.bigCount++;
      RIG.cheekL.t = RIG.cheekR.t = 1.7;
      G.queue.push(Act.empty(), Act.bury(), Act.groom());
      return Act.proud();
    }
    if (G.offer) {
      G.queue.push(Act.shell(), Act.place());
      return Act.take(G.offer);
    }
    const need = G.bigCount === 0 ? 7 : 10;
    if (kernels >= need || (G.bigCount === 0 && G.t > 34 && kernels >= 3)) {
      G.stuffing = true;
      G.stuffSide = 1;
      G.stuffTotal = kernels;
      G.stuffL = G.stuffR = 0;
      return Act.look(0.6);
    }
    const want = G.dishPile.items.find((i) => i.wanted && !i.reserved);
    if (want) {
      want.wanted = false;
      G.queue.push(Act.shell(), Act.place());
      return Act.fetch(want);
    }
    const seeds = G.dishPile.count();
    if (seeds > 0) {
      G.workCount++;
      if (G.bigCount > 0 && G.workCount % 7 === 0) return Math.random() < 0.8 ? Act.groom() : Act.yawn();
      if (G.bigCount > 0 && G.speed < 1.4 && Math.random() < 0.3) return Act.look(0.5 + Math.random() * 0.8);
      G.queue.push(Act.shell(), Act.place());
      return Act.fetch();
    }
    const r = Math.random();
    if (r < 0.55) return Act.look();
    if (r < 0.8) return Act.groom();
    if (r < 0.9) return Act.yawn();
    return Act.look(2.5);
  }

  function updateFingers(dt) {
    const act = G.action ? G.action.name : '';
    const spinning = act === 'shell' && G.held && G.held.type === 'seed';
    for (let i = 0; i < 2; i++) {
      const F = RIG.fing[i];
      const w = (i ? RIG.wR : RIG.wL).x;
      const ev = RIG.hd[i];
      // 横方向（内側＝種の側）。向きが急に裏返らないようにする
      const cand = [ev[1], -ev[0]];
      const inward = i ? -1 : 1;
      if (!F.euSign) F.euSign = cand[0] * inward >= 0 ? 1 : -1;
      if (cand[0] * inward * F.euSign < -0.3) F.euSign = -F.euSign;
      F.eu = [cand[0] * F.euSign, cand[1] * F.euSign];
      const g = i ? RIG.gripR.x : RIG.gripL.x;
      F.spin += ((spinning ? 1 : 0) - F.spin) * Math.min(1, dt * 8);
      F.groom += ((act === 'groom' ? 1 : 0) - F.groom) * Math.min(1, dt * 6);
      F.nextTw -= dt;
      if (F.nextTw <= 0) {
        F.nextTw = 0.7 + Math.random() * 2.8;
        F.tw[Math.floor(Math.random() * 4)] += (Math.random() - 0.4) * 0.45;
      }
      const ph = G.held ? G.held.spin * 2.2 : G.t * 6;
      let vel = 0;
      for (let j = 0; j < 4; j++) {
        let c = 0.05 + 0.3 * g + 0.035 * j * g;
        c += F.spin * 0.17 * Math.sin(ph - j * 0.95 + i * Math.PI);
        c += F.groom * 0.22 * Math.sin(G.t * 15 - j * 0.8 + i * 2);
        c += F.tw[j];
        F.tw[j] *= Math.exp(-dt * 5);
        vel += ((c - F.curl[j]) / Math.max(dt, 1e-3)) * (j - 1.5 >= 0 ? 1 : 0.7);
        F.curl[j] = c;
      }
      // 手首の動きも毛を揺らす（動きと逆へなびく）
      let wv = 0;
      if (F.prevW) wv = ((w[0] - F.prevW[0]) * F.eu[0] + (w[1] - F.prevW[1]) * F.eu[1]) / Math.max(dt, 1e-3);
      F.prevW = [w[0], w[1]];
      F.sway.t = U.clamp(vel * 0.045 - wv * 0.004, -1, 1);
      F.sway.step(dt);
    }
  }

  // ---------------- 出来事 ----------------
  function heldPose() {
    // 両手の位置から持っている物の位置と向きを決める
    const w0 = RIG.wL.x,
      w1 = RIG.wR.x;
    const d0 = RIG.hd[0],
      d1 = RIG.hd[1];
    const d = U.norm([d0[0] + d1[0], d0[1] + d1[1], 0]);
    const mid = U.mul(U.add(w0, w1), 0.5);
    return { pos: [mid[0] + d[0] * 96, mid[1] + d[1] * 96, mid[2]], dir: d };
  }
  function crack() {
    const hp = heldPose();
    SND.crack(0);
    // 割った瞬間：口元とほおがぴくっ、ひげが前へ倒れる、指がきゅっと締まる
    RIG.crackS.v += 26;
    RIG.whiskF.v += 7.5;
    RIG.cheekL.v += 1.1;
    RIG.cheekR.v += 1.1;
    for (const F of RIG.fing) for (let j = 0; j < 4; j++) F.tw[j] += 0.12;
    for (let k = 0; k < 2; k++) {
      const it = makeItem('shell', 0, 1.2);
      it.fr = (k === 0 ? 'shellIn' : 'shellOut') + Math.floor(Math.random() * 3);
      throwTo(it, [hp.pos[0] + (k ? -20 : 20), hp.pos[1] - 40], G.shellPile, 0.5 + Math.random() * 0.18, (Math.random() - 0.5) * 30);
    }
    for (let k = 0; k < 4; k++) spawnCrumb(hp.pos);
    G.held.type = 'kernel';
    G.held.spin = 0;
  }
  function throwKernel(m) {
    const hp = heldPose();
    const it = makeItem('kernel', 0, 0.6);
    throwTo(it, [hp.pos[0], hp.pos[1]], G.kernPile, 0.42 + Math.random() * 0.1, 8);
    G.held = null;
  }
  function spitKernel() {
    const m = mouthPos();
    const it = makeItem('kernel', 0, 0.8);
    throwTo(it, [m[0] + (Math.random() - 0.5) * 30, m[1] + 10], G.kernPile, 0.35 + Math.random() * 0.15, 6, 0.4);
    SND.spill();
  }
  function spawnChip(hx, ky) {
    // 手でかき寄せた床材が山にかぶさる
    const it = makeItem('chip', 0, 1.4);
    throwTo(it, [hx + (Math.random() - 0.5) * 70, ky + 20], G.kernPile, 0.3 + Math.random() * 0.14, 10, 0.36);
  }
  function throwTo(it, from, pile, T0, spin, spread = 0.33) {
    const tx = pile.targetX(spread);
    const ty = pile.surface(tx) - 10;
    const vx = (tx - from[0]) / T0;
    const vy = (ty - from[1]) / T0 - 0.5 * GRAV * T0;
    G.flying.push({ it, x: from[0], y: from[1], vx, vy, vr: (Math.random() - 0.5) * 2 * spin, pile, age: 0 });
  }
  function spawnCrumb(pos) {
    const m = pos || mouthPos();
    G.crumbs.push({
      x: m[0] + (Math.random() - 0.5) * 30,
      y: m[1] + 10,
      vx: (Math.random() - 0.5) * 420,
      vy: -150 - Math.random() * 250,
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 20,
      fr: 'crumb' + Math.floor(Math.random() * 6),
      sz: 10 + Math.random() * 12,
      life: 1.2,
    });
  }
  function pourSeeds(n, atX) {
    for (let k = 0; k < n; k++) {
      const it = makeItem('seed', 0, 1.0);
      const x0 = (atX != null ? atX : G.dishPile.x) + (Math.random() - 0.5) * 160;
      const tx = G.dishPile.targetX(0.4);
      const ty = G.dishPile.surface(tx);
      const y0 = L.top - 120 - Math.random() * 200;
      const T0 = Math.sqrt((2 * (ty - y0)) / GRAV) * (0.9 + Math.random() * 0.15);
      G.flying.push({ it, x: x0, y: y0, vx: (tx - x0) / T0, vy: 0, vr: (Math.random() - 0.5) * 8, pile: G.dishPile, age: 0, delay: k * 0.09 + Math.random() * 0.05 });
    }
  }

  // ---------------- 更新 ----------------
  function update(dt) {
    G.t += dt;
    // 気分（たくさん種をもらうと速くなる）
    G.excite = Math.max(0, G.excite - dt * 0.12);
    G.speed = 1 + Math.min(2.2, G.excite) * 0.85;

    // 器がからっぽのまましばらくたつと、上から種が足される
    if (G.dishPile.count() === 0 && !G.flying.some((f) => f.pile === G.dishPile)) {
      G.emptyT = (G.emptyT || 0) + dt;
      if (G.emptyT > 7) {
        G.emptyT = 0;
        pourSeeds(12);
        SND.rustle(0.6);
      }
    } else G.emptyT = 0;

    // 行動
    setLookDefaults();
    if (!G.action || G.action.t >= G.action.dur) {
      if (G.action && G.action.end) G.action.end();
      if (G.t < 0.8) {
        startAction(Act.look(0.8));
      } else startAction(chooseNext());
    }
    const a = G.action;
    a.t += dt;
    a.update(U.sat(a.t / a.dur), dt, a.t);

    // 注目（タップした所を見る）
    if (G.attn && G.t < G.attn.until) {
      const hx = RIG.leanX.x,
        hy = RIG.leanY.x;
      const ay = U.clamp((G.attn.x - hx) / 900, -0.32, 0.32);
      const ap = U.clamp(-(G.attn.y - hy) / 1100, -0.25, 0.28);
      const busy = a.name === 'shell' || a.name === 'fetch' || a.name === 'stuff';
      const k = busy ? 0.35 : 0.85;
      T.yaw = U.lerp(T.yaw, ay, k);
      T.pitch = U.lerp(T.pitch, ap, k);
    }
    // 小さな視線の揺れ
    const mic = G.t * 0.6;
    T.yaw += (U.noise2(mic, 1.3) - 0.5) * 0.06;
    T.pitch += (U.noise2(mic, 7.7) - 0.5) * 0.05;

    RIG.leanX.t = T.leanX;
    RIG.leanY.t = T.leanY;
    RIG.yaw.t = T.yaw;
    RIG.pitch.t = T.pitch;
    RIG.roll.t = T.roll;
    RIG.squint.t = Math.max(T.squint, G.patSquint > G.t ? 0.75 : 0);
    RIG.mouthBig.t = T.mouthBig;
    RIG.earBack.t = Math.max(T.earBack, G.patSquint > G.t ? 0.5 : 0);
    RIG.gripL.t = T.gripL;
    RIG.gripR.t = T.gripR;
    for (const k of ['leanX', 'leanY', 'yaw', 'pitch', 'roll', 'cheekL', 'cheekR', 'squint', 'gripL', 'gripR', 'earL', 'earR', 'earBack', 'sniff', 'mouthBig']) RIG[k].step(dt);
    RIG.cheekL.x = Math.max(-0.15, RIG.cheekL.x);
    RIG.cheekR.x = Math.max(-0.15, RIG.cheekR.x);

    // 呼吸
    const active = a.name === 'shell' || a.name === 'stuff' || a.name === 'bury' ? 1 : 0;
    RIG.breathPh += dt * Math.PI * 2 * (1.5 + active * 0.7);
    const bp = RIG.breathPh % (Math.PI * 2);
    RIG.breath = Math.sin(bp) * 0.85 + Math.sin(bp * 2) * 0.15;

    // まばたき
    RIG.nextBlink -= dt;
    if (RIG.nextBlink <= 0 && RIG.blinkT <= 0) {
      RIG.blinkT = 0.17;
      RIG.nextBlink = Math.random() < 0.2 ? 0.25 : 2.2 + Math.random() * 4.5;
    }
    if (RIG.blinkT > 0) {
      RIG.blinkT -= dt;
      const p = 1 - RIG.blinkT / 0.17;
      RIG.blink = p < 0.4 ? p / 0.4 : 1 - (p - 0.4) / 0.6;
      if (p > 0.4) RIG.wet = 1; // まばたきで涙の膜が新しくなる
    } else RIG.blink = 0;
    RIG.wet += (0.3 - RIG.wet) * Math.min(1, dt * 0.45);

    // 鼻ひくひく・ひげ
    RIG.nextSniff -= dt;
    if (RIG.nextSniff <= 0) {
      RIG.sniff.t = 1;
      G.sniffUntil = G.t + 0.5 + Math.random() * 0.9;
      RIG.nextSniff = 2.5 + Math.random() * 4;
      SND.sniff();
    }
    if (G.sniffUntil && G.t > G.sniffUntil) RIG.sniff.t = 0.12;
    const sn = RIG.sniff.x;
    RIG.noseTw = Math.sin(G.t * Math.PI * 2 * 8.5) * sn;
    RIG.whisk = 0.06 + Math.sin(G.t * Math.PI * 2 * 8.5 + 0.6) * 0.1 * sn + Math.sin(G.t * 1.3) * 0.04;

    // 耳
    RIG.nextEar -= dt;
    if (RIG.nextEar <= 0) {
      RIG.nextEar = 3 + Math.random() * 6;
      const which = Math.random();
      if (which < 0.45) RIG.earL.v += (Math.random() < 0.5 ? -1 : 1) * 9;
      else if (which < 0.9) RIG.earR.v += (Math.random() < 0.5 ? -1 : 1) * 9;
      else {
        RIG.earL.v += 7;
        RIG.earR.v -= 7;
      }
    }

    // あご（かじる動き）
    const nibbleTarget = T.nibble;
    RIG.nibbling += (nibbleTarget - RIG.nibbling) * Math.min(1, dt * 12);
    RIG.crackS.t = 0;
    RIG.crackS.step(dt);
    RIG.whiskF.t = 0;
    RIG.whiskF.step(dt);
    RIG.jaw = RIG.nibbling * (0.5 + 0.5 * Math.sin(G.t * Math.PI * 2 * 7.5)) + RIG.mouthBig.x * 1.6 + Math.max(0, RIG.crackS.x) * 0.5;

    // 頭の行列
    const bob = RIG.breath * 1.6;
    RIG.head = U.headMatrix(M.NECK, [RIG.leanX.x, RIG.leanY.x + bob, 0], RIG.yaw.x, RIG.pitch.x, RIG.roll.x, 1 + RIG.leanY.x * 0.0004);
    G.rigS = [shoulder(0), shoulder(1)];
    // 手首（バネ＋腕の長さの制限）
    if (!RIG.wL) {
      RIG.wL = new U.Spring3(restWrist(0), 230, 26);
      RIG.wR = new U.Spring3(restWrist(1), 230, 26);
    }
    RIG.wL.set(T.wL);
    RIG.wR.set(T.wR);
    RIG.wL.step(dt);
    RIG.wR.step(dt);
    for (let i = 0; i < 2; i++) {
      const w = i ? RIG.wR : RIG.wL;
      const S = G.rigS[i];
      const d = U.sub(w.x, S);
      const l = U.len(d);
      const maxL = 230,
        minL = 40;
      if (l > maxL) w.x = U.add(S, U.mul(d, maxL / l));
      if (l < minL) w.x = U.add(S, U.mul(d, minL / Math.max(l, 1)));
      // 腕が胸の前を横切らないように（横方向の到達を制限）
      const side = i ? 1 : -1;
      const inward = (S[0] - w.x[0]) * side;
      if (inward > 125) w.x[0] = S[0] - side * 125;
      // 下へ伸ばす時は横に広げすぎない（腕が水平な棒に見えないように）
      const dy = w.x[1] - S[1];
      if (dy > 0) {
        const mx = 70 + dy * 0.9;
        const ddx = w.x[0] - S[0];
        if (Math.abs(ddx) > mx) w.x[0] = S[0] + Math.sign(ddx) * mx;
      }
    }

    // 手の向き（腕の向き、または行動が決めた向き）
    if (!RIG.hd) RIG.hd = [U.norm([0.3, 1, 0]), U.norm([-0.3, 1, 0])];
    for (let i = 0; i < 2; i++) {
      const w = i ? RIG.wR.x : RIG.wL.x;
      const S = G.rigS[i];
      let tg = i ? T.hdR : T.hdL;
      tg = tg ? U.norm([tg[0], tg[1], 0]) : U.norm([w[0] - S[0], w[1] - S[1], 0]);
      const k = 1 - Math.exp(-dt * 12);
      RIG.hd[i] = U.norm([U.lerp(RIG.hd[i][0], tg[0], k), U.lerp(RIG.hd[i][1], tg[1], k), 0]);
    }

    // 指の動き（種を回す・顔を洗う・ときどきぴくっ）と、それにつれて揺れる手の毛
    updateFingers(dt);

    // 指でなでる
    G.touchAmt.t = G.drag && G.drag.stroke ? 1 : 0;
    G.touchAmt.step(dt);

    // 飛んでいる物
    for (let i = G.flying.length - 1; i >= 0; i--) {
      const f = G.flying[i];
      if (f.delay > 0) {
        f.delay -= dt;
        continue;
      }
      f.age += dt;
      f.vy += GRAV * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.it.rot += f.vr * dt;
      const surf = f.pile.surface(f.x);
      if (f.vy > 0 && f.y >= surf - f.it.thick * 0.3) {
        f.it.x = f.x;
        f.it.rot = ((f.it.rot + Math.PI) % (Math.PI * 2)) - Math.PI;
        f.it.rot = Math.max(-0.7, Math.min(0.7, f.it.rot * 0.5));
        f.pile.add(f.it);
        if (f.pile === G.dishPile && G.dishPile.items.length > 34) {
          // 器があふれないよう下の方の種を減らす
          const extra = G.dishPile.items.length - 34;
          let k = 0;
          G.dishPile.items = G.dishPile.items.filter((i) => (k < extra && !i.reserved && !i.wanted ? (k++, false) : true));
          G.dishPile.rebuild();
        }
        G.flying.splice(i, 1);
        const pan = U.clamp(f.x / 900, -0.9, 0.9);
        if (f.pile === G.dishPile) SND.clink(pan);
        else if (f.it.type === 'shell') SND.tick(pan);
        else if (f.it.type === 'kernel') SND.thud(pan);
      } else if (f.age > 4) G.flying.splice(i, 1);
    }
    // かけら
    for (let i = G.crumbs.length - 1; i >= 0; i--) {
      const c = G.crumbs[i];
      c.vy += GRAV * 0.8 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
      c.life -= dt;
      if (c.life <= 0) G.crumbs.splice(i, 1);
    }
    // 埋めた実はゆっくり見えなくなる
    for (const it of G.kernPile.items)
      if (it.buried && it.buryA > 0) {
        it.buryA = Math.max(0, it.buryA - dt * 0.8);
        if (it.buryA <= 0) it.hideFull = true;
      }
    // 山が大きくなりすぎたら下の方を整理（見えない所）
    if (G.shellPile.items.length > 170) {
      G.shellPile.items.splice(0, 20);
      G.shellPile.rebuild();
    }
    if (G.kernPile.items.length > 140) {
      const idx = G.kernPile.items.findIndex((it) => it.buried || it.type === 'chip');
      if (idx >= 0) {
        G.kernPile.items.splice(idx, 12);
        G.kernPile.rebuild();
      }
    }

    // 窓の外の小鳥
    G.nextBird -= dt;
    if (G.nextBird <= 0) {
      G.nextBird = 9 + Math.random() * 14;
      SND.bird();
    }
    // 光の中のほこり
    updateMotes(dt);
  }

  function updateMotes(dt) {
    while (G.motes.length < 46) {
      G.motes.push({ x: (Math.random() * 0.75 - 0.05) * W, y: Math.random() * H, vx: (Math.random() - 0.3) * 6, vy: (Math.random() - 0.5) * 6, ph: Math.random() * 7, sz: 1.2 + Math.random() * 2.6, life: 6 + Math.random() * 10, age: 0 });
    }
    for (let i = G.motes.length - 1; i >= 0; i--) {
      const m = G.motes[i];
      m.age += dt;
      m.x += (m.vx + Math.sin(G.t * 0.3 + m.ph) * 5) * dt * DPR;
      m.y += (m.vy + Math.cos(G.t * 0.23 + m.ph) * 4) * dt * DPR;
      if (m.age > m.life || m.x < -20 || m.x > W + 20 || m.y < -20 || m.y > H + 20) G.motes.splice(i, 1);
    }
  }

  // ---------------- 描画 ----------------
  const DARK = [0, 0, 0];
  function drawItem(it, x, y, rot, scaleMul = 1, alpha = 1) {
    const sz = SIZE[it.type] || SIZE.seed;
    const s = L.s * scaleMul;
    const c = Math.cos(rot),
      sn = Math.sin(rot);
    const hw = (sz[0] / 2) * s * (it.flip ? -1 : 1),
      hh = (sz[1] / 2) * s * it.sq;
    R.sprite(atlasTex, FR[it.fr], sx(x), sy(y), c * hw, sn * hw, -sn * hh, c * hh, alpha);
  }
  function drawShadow(x, y, rx, ry, a) {
    R.sprite(atlasTex, FR.soft, sx(x), sy(y), rx * L.s, 0, 0, ry * L.s, a, DARK);
  }
  function drawPile(p) {
    if (p.items.length) {
      const h = p.height();
      drawShadow(p.x, p.y + 6, p.hw * 1.2 + h * 0.4, 30 + h * 0.12, 0.35);
    }
    for (const it of p.items) {
      if (it.hideFull) continue;
      if (it.type === 'chip') drawShadow(it.x + 6, it.y + 12, 46, 13, 0.16);
      const a = it.buried ? (it.buryA == null ? 0 : it.buryA) : 1;
      drawItem(it, it.x, it.y, it.rot, it.type === 'chip' ? 1.25 : 1, a);
    }
  }

  // 前足：手のひら（肉球）＋4本の指（3つの節）＋爪。法線マップで光を当てる
  const FINGER_U = [-15, -5, 5, 15],
    FINGER_K = [0.86, 1.0, 0.98, 0.82],
    JOINT = [0.5, 0.78, 0.62];
  function drawPaw(i) {
    const w = (i ? RIG.wR : RIG.wL).x;
    const ev = RIG.hd[i];
    const F = RIG.fing[i];
    const eu = F.eu;
    const s = L.s;
    const at = (u, v) => [w[0] + eu[0] * u + ev[0] * v, w[1] + eu[1] * u + ev[1] * v];
    const dirOf = (ph) => {
      const c = Math.cos(ph),
        sn = Math.sin(ph);
      return [ev[0] * c + eu[0] * sn, ev[1] * c + eu[1] * sn];
    };
    const perpOf = (ph) => {
      const c = Math.cos(ph),
        sn = Math.sin(ph);
      return [eu[0] * c - ev[0] * sn, eu[1] * c - ev[1] * sn];
    };
    // 毛の上に落ちる手のかげ
    const shc = at(2, 48);
    R.sprite(atlasTex, FR.soft, sx(shc[0] + 7), sy(shc[1] + 12), 40 * s, 0, 0, 48 * s, 0.24, DARK);
    // 手のひら
    const B = DET.PALM;
    const pc = at((B.u0 + B.u1) / 2, (B.v0 + B.v1) / 2);
    const hu = ((B.u1 - B.u0) / 2) * s,
      hv = ((B.v1 - B.v0) / 2) * s;
    R.litSprite(LIT, LFR.palm, sx(pc[0]), sy(pc[1]), eu[0] * hu, eu[1] * hu, ev[0] * hv, ev[1] * hv, 1);
    // 指（外側から順に）
    const C = DET.CLAW;
    for (let j = 0; j < 4; j++) {
      const curl = F.curl[j];
      let ph = (j - 1.5) * 0.12 * (1 - 0.6 * Math.min(1, Math.max(0, curl)));
      let p = at(FINGER_U[j] * (1 - 0.1 * curl), 57 - Math.abs(j - 1.5) * 1.5);
      const segs = [];
      for (let k = 0; k < 3; k++) {
        ph += curl * JOINT[k];
        const L0 = DET.SEG[k].L;
        const Lk = L0 * FINGER_K[j];
        const d = dirOf(ph);
        segs.push({ p0: p, d, pp: perpOf(ph), L0, Lk });
        p = [p[0] + d[0] * Lk, p[1] + d[1] * Lk];
      }
      // 爪（指先の下から少し曲がって出る）
      const last = segs[2];
      const cph = ph + 0.22 + 0.3 * Math.max(0, curl);
      const cd = dirOf(cph),
        cp = perpOf(cph);
      const cb = [p[0] - last.d[0] * 2.6, p[1] - last.d[1] * 2.6];
      const cvm = (C.v0 + C.v1) / 2,
        cum = (C.u0 + C.u1) / 2;
      const ccx = cb[0] + cd[0] * cvm + cp[0] * cum,
        ccy = cb[1] + cd[1] * cvm + cp[1] * cum;
      const chu = ((C.u1 - C.u0) / 2) * s,
        chv = ((C.v1 - C.v0) / 2) * s;
      R.litSprite(LIT, LFR.claw, sx(ccx), sy(ccy), cp[0] * chu, cp[1] * chu, cd[0] * chv, cd[1] * chv, 1);
      for (let k = 0; k < 3; k++) {
        const sg = segs[k];
        const kk = sg.Lk / sg.L0;
        const cx = sg.p0[0] + sg.d[0] * (sg.Lk / 2),
          cy = sg.p0[1] + sg.d[1] * (sg.Lk / 2);
        const ha = 8 * s,
          hb = ((sg.L0 + 8) / 2) * kk * s;
        R.litSprite(LIT, LFR['seg' + k], sx(cx), sy(cy), sg.pp[0] * ha, sg.pp[1] * ha, sg.d[0] * hb, sg.d[1] * hb, 1);
      }
    }
  }

  function drawHeld() {
    const h = G.held;
    if (!h) return;
    const hp = heldPose();
    const d = hp.dir;
    const tilt = h.tilt || 0;
    const c = Math.cos(tilt),
      sn = Math.sin(tilt);
    const dd = [d[0] * c - d[1] * sn, d[0] * sn + d[1] * c];
    const s = L.s;
    const perp = [-dd[1], dd[0]];
    if (h.type === 'seed') {
      const n = A.SEED_FRAMES;
      const fi = Math.floor((((h.spin / Math.PI) * n) % n + n) % n);
      const sz = SIZE.seed;
      const ax = -dd[0] * (sz[0] / 2) * s,
        ay = -dd[1] * (sz[0] / 2) * s;
      R.sprite(atlasTex, FR['seed' + fi], sx(hp.pos[0]), sy(hp.pos[1]), ax, ay, perp[0] * (sz[1] / 2) * s, perp[1] * (sz[1] / 2) * s, 1);
      if (G.speed > 1.6) {
        const fj = (fi + 1) % n;
        R.sprite(atlasTex, FR['seed' + fj], sx(hp.pos[0]), sy(hp.pos[1]), ax, ay, perp[0] * (sz[1] / 2) * s, perp[1] * (sz[1] / 2) * s, 0.45);
      }
    } else if (h.type === 'kernel') {
      const sz = SIZE.kernel;
      R.sprite(atlasTex, FR.kernel0, sx(hp.pos[0] - dd[0] * 10), sy(hp.pos[1] - dd[1] * 10), -dd[0] * (sz[0] / 2) * s, -dd[1] * (sz[0] / 2) * s, perp[0] * (sz[1] / 2) * s, perp[1] * (sz[1] / 2) * s, 1);
    } else if (h.type === 'kernels') {
      const sz = SIZE.kernel;
      for (let k = 0; k < h.n; k++) {
        const o = (k - (h.n - 1) / 2) * 16;
        const a2 = Math.PI / 2 + (k - 1) * 0.35;
        const cc = Math.cos(a2),
          ss = Math.sin(a2);
        const e = [dd[0] * cc - dd[1] * ss, dd[0] * ss + dd[1] * cc];
        const cxk = hp.pos[0] + perp[0] * o - dd[0] * (40 - k * 8),
          cyk = hp.pos[1] + perp[1] * o - dd[1] * (40 - k * 8);
        R.sprite(atlasTex, FR['kernel' + (k % 4)], sx(cxk), sy(cyk), e[0] * (sz[0] / 2) * s * 0.85, e[1] * (sz[0] / 2) * s * 0.85, -e[1] * (sz[1] / 2) * s * 0.85, e[0] * (sz[1] / 2) * s * 0.85, 1);
      }
    }
  }

  function project(p) {
    return [sx(p[0]), sy(p[1])];
  }

  function drawEar(i) {
    const E = M.EAR[i];
    const side = E.side;
    const tw = (i ? RIG.earR.x : RIG.earL.x) * 0.12;
    const back = RIG.earBack.x;
    // 耳の平面
    let up = U.norm([side * (0.55 + tw), -1 + Math.abs(tw) * 0.3, -0.25 - back * 0.9]);
    const nrm = U.norm([side * 0.3, -0.15, 0.94]);
    let rt = U.norm(U.cross(up, nrm));
    if (rt[0] * side < 0) rt = U.mul(rt, -1);
    const hgt = 150 * (1 - back * 0.25),
      hw = 66;
    const B = [E.base[0], E.base[1] + 6, E.base[2]];
    const corner = (u, v) => U.add(B, U.add(U.mul(rt, u * hw), U.mul(up, v * hgt)));
    const P = (q) => project(U.xform(RIG.head, q));
    const pTL = P(corner(-side, 1)),
      pTR = P(corner(side, 1)),
      pBL = P(corner(-side, 0)),
      pBR = P(corner(side, 0));
    R.quad(atlasTex, FR.ear, pTL[0], pTL[1], pTR[0], pTR[1], pBL[0], pBL[1], pBR[0], pBR[1], 1);
  }

  function eyeParams(i) {
    const E = M.EYE[i];
    const c3 = headPt(E.c);
    const n3 = U.norm(U.xformDir(RIG.head, E.n));
    const s = L.s * (1 + RIG.leanY.x * 0.0004);
    let rot = Math.atan2(n3[1], n3[0]);
    if (Math.cos(rot) < 0) rot += Math.PI;
    const minor = E.open * s * Math.max(0.35, Math.abs(n3[2]));
    const major = E.open * s * 1.06;
    return {
      c: [sx(c3[0]), sy(c3[1])],
      r: E.r * s,
      open: [minor, major],
      rot,
      blink: Math.max(RIG.blink, RIG.squint.x * 0.55),
      squint: RIG.squint.x * 0.6,
      lid: [0.3, 0.255, 0.215],
      hl: [-0.3, -0.34],
      wet: RIG.wet,
    };
  }

  function render() {
    const s = L.s;
    R.time = G.t;
    R.clear(0.9, 0.85, 0.8);
    R.setBlend('normal');
    R.sprite(bgTex, { x: 0, y: 0, w: bgTex.w, h: bgTex.h }, W / 2, H / 2, W / 2, 0, 0, H / 2, 1);
    // 床の木漏れ日
    R.setBlend('add');
    for (let k = 0; k < 7; k++) {
      const px = W * (0.08 + k * 0.11) + Math.sin(G.t * 0.21 + k * 1.7) * 30 * s;
      const py = L.horizon + (H - L.horizon) * (0.25 + 0.5 * U.noise2(k * 3.1, 2)) + Math.cos(G.t * 0.17 + k) * 16 * s;
      const a = 0.06 + 0.05 * Math.sin(G.t * 0.5 + k * 2.3);
      R.sprite(atlasTex, FR.soft, px, py, 120 * s * (1 + (k % 3) * 0.3), 0, 0, 50 * s, a, [1, 0.92, 0.75]);
    }
    R.setBlend('normal');
    // ハムスターのまわりの影
    drawShadow(RIG.leanX.x * 0.5 + 30, 560, 360, 150, 0.32);

    // ハムスターの変形パラメータ
    const U2 = R.uni;
    U2.head = RIG.head;
    U2.body = [RIG.leanX.x * 0.9, RIG.leanY.x * 0.9, RIG.breath, RIG.yaw.x * 0.25];
    U2.cheek = [RIG.cheekL.x, RIG.cheekR.x, RIG.jaw, RIG.crackS.x];
    for (let i = 0; i < 2; i++) {
      const w = (i ? RIG.wR : RIG.wL).x,
        ev = RIG.hd[i],
        F = RIG.fing[i];
      U2['paw' + i] = [w[0], w[1], ev[0], ev[1]];
      U2['pawB' + i] = [F.eu[0], F.eu[1], w[2], F.sway.x];
    }
    const S0 = G.rigS[0],
      S1 = G.rigS[1];
    U2.armS0 = S0;
    U2.armW0 = RIG.wL.x;
    U2.armS1 = S1;
    U2.armW1 = RIG.wR.x;
    const wf = RIG.whiskF.x;
    U2.whisk = [RIG.whisk + wf * 0.9, RIG.whisk + wf * 0.9, RIG.sniff.x * Math.sin(G.t * 40) * 0.2, Math.max(0, wf) * 0.9];
    U2.light = [-0.42, -0.55, 0.72];
    R.view = [L.ox, L.oy, s];
    const ta = G.touchAmt.x;
    R.touch = [G.touchPos[0], G.touchPos[1], 85 * s, ta];
    R.touchDir = G.touchDir;

    R.drawMesh('body');
    R.drawStrands('body');
    drawEar(0);
    drawEar(1);
    R.flush();
    R.drawMesh('head');
    R.drawStrands('head');
    R.eye(eyeParams(0));
    R.eye(eyeParams(1));
    R.drawStrands('eyeRim', { noTouch: true });
    // 鼻
    const np = headPt(M.NOSE);
    const nsc = 1 + RIG.noseTw * 0.05;
    const nw = 92 * s,
      nh = 115 * s * nsc;
    const rl = RIG.roll.x;
    const cr = Math.cos(rl),
      sr = Math.sin(rl);
    const ncx = sx(np[0]) - sr * 26 * s,
      ncy = sy(np[1]) + cr * 26 * s + RIG.noseTw * 1.6 * s;
    const mouthAtSeed = G.held && G.held.type === 'seed' && G.action && G.action.name === 'shell';
    const mouthA = U.sat(RIG.jaw * 0.9);
    const drawMouth = () => {
      if (mouthA < 0.02) return;
      const mp = headPt([0, 126, 172]);
      const big = 1 + RIG.mouthBig.x * 0.6;
      const mw = 62 * s * big,
        mh = 62 * s * (0.55 + 0.45 * U.sat(RIG.jaw)) * big;
      R.sprite(atlasTex, FR.mouth, sx(mp[0]), sy(mp[1]), cr * mw * 0.5, sr * mw * 0.5, -sr * mh * 0.5, cr * mh * 0.5, mouthA);
    };
    if (!mouthAtSeed) drawMouth();
    R.litSprite(LIT, LFR.nose, ncx, ncy, (cr * nw) / 2, (sr * nw) / 2, (-sr * nh) / 2, (cr * nh) / 2, 1);
    R.drawStrands('whiskers', { noTouch: true });

    // 手前の床材にうもれる
    if (frontTex && frontTex.on) {
      drawShadow(RIG.leanX.x * 0.6, L.bedEdge + 6, 300, 46, 0.3);
      R.sprite(frontTex, { x: 0, y: 0, w: frontTex.w, h: frontTex.h }, W / 2, H / 2, W / 2, 0, 0, H / 2, 1);
    }
    // 器（奥側）と中の種
    const D = L.dish,
      f = D.f;
    const dW = (A.DISH.W * f) / 2,
      dH = (A.DISH.H * f) / 2;
    const dcy = D.y + (A.DISH.H / 2 - A.DISH.rimY) * f;
    drawShadow(D.x + 20, D.y + 170 * f, 560 * f, 110 * f, 0.45);
    R.sprite(atlasTex, FR.dishBack, sx(D.x), sy(dcy), dW * s, 0, 0, dH * s, 1);
    for (const it of G.dishPile.items) drawItem(it, it.x, it.y, it.rot, 0.88);

    // 山（ハムスターの手前、手よりは奥）
    drawPile(G.shellPile);
    drawPile(G.kernPile);
    // 腕・持っている物・手
    R.drawStrands('arms');
    R.drawStrands('shoulder');
    drawHeld();
    if (mouthAtSeed) drawMouth();
    drawPaw(0);
    drawPaw(1);
    R.drawStrands('pawfur');
    if (G.drag && G.drag.seed) {
      const it = G.drag.seed;
      drawShadow(G.drag.x + 20, G.drag.y + 60, 80, 30, 0.2);
      drawItem(it, G.drag.x, G.drag.y, it.rot, 1.05);
    }
    // 器（手前側）
    R.sprite(atlasTex, FR.dishFront, sx(D.x), sy(dcy), dW * s, 0, 0, dH * s, 1);

    // 飛んでいる物
    for (const fl of G.flying) {
      if (fl.delay > 0) continue;
      drawItem(fl.it, fl.x, fl.y, fl.it.rot, fl.pile === G.dishPile ? 0.95 : 1);
    }
    for (const c of G.crumbs) {
      const a = Math.min(1, c.life * 2);
      R.spriteRS(atlasTex, FR[c.fr], sx(c.x), sy(c.y), c.sz * s, c.sz * 0.6 * s, c.rot, a);
    }
    // ほこり
    R.setBlend('add');
    for (const m of G.motes) {
      const inBeam = U.sat(1 - Math.abs(m.x / W - (0.15 + (m.y / H) * 0.35)) / 0.22);
      const tw = 0.5 + 0.5 * Math.sin(G.t * 2 + m.ph * 3);
      const a = inBeam * U.bump(m.age / m.life) * (0.25 + 0.35 * tw);
      if (a > 0.01) R.sprite(atlasTex, FR.dot, m.x, m.y, m.sz * DPR, 0, 0, m.sz * DPR, a, [1, 0.95, 0.85]);
    }
    R.setBlend('normal');
    R.sprite(vigTex, { x: 0, y: 0, w: vigTex.w, h: vigTex.h }, W / 2, H / 2, W / 2, 0, 0, H / 2, 1);
    R.flush();
  }

  // ---------------- 入力 ----------------
  function toLocal(e) {
    const r = canvas.getBoundingClientRect();
    const px = (e.clientX - r.left) * (W / r.width),
      py = (e.clientY - r.top) * (H / r.height);
    return { px, py, x: (px - L.ox) / L.s, y: (py - L.oy) / L.s };
  }
  function hitHamster(x, y) {
    const hx = RIG.leanX.x,
      hy = RIG.leanY.x;
    const cw = 250 + 140 * Math.max(RIG.cheekL.x, RIG.cheekR.x);
    const dx = (x - hx) / cw,
      dy = (y - hy - 10) / 215;
    if (dx * dx + dy * dy < 1) return 'head';
    const bx = x / 270,
      by = (y - 420) / 300;
    if (bx * bx + by * by < 1 && y < L.dish.y - 20) return 'body';
    return null;
  }
  function hitDish(x, y) {
    const D = L.dish;
    const dx = (x - D.x) / (340 * D.sc),
      dy = (y - D.y - 30) / 140;
    return dx * dx + dy * dy < 1;
  }
  function hitPile(p, x, y) {
    const h = p.height();
    const dx = (x - p.x) / (p.hw * 1.3),
      dy = (y - (p.y - h / 2)) / (h / 2 + 90);
    return dx * dx + dy * dy < 1;
  }

  const pointers = new Map();
  function onDown(e) {
    e.preventDefault();
    SND.unlock();
    const q = toLocal(e);
    const pt = { id: e.pointerId, x0: q.x, y0: q.y, px0: q.px, py0: q.py, x: q.x, y: q.y, t0: performance.now(), moved: 0, stroke: false, seed: null };
    // 器から種をつまむ
    if (hitDish(q.x, q.y) && G.dishPile.items.length > 3) {
      pt.dishCandidate = true;
    }
    pt.onHam = hitHamster(q.x, q.y);
    pointers.set(e.pointerId, pt);
    G.drag = pt;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (_) {}
  }
  function onMove(e) {
    const pt = pointers.get(e.pointerId);
    if (!pt) return;
    e.preventDefault();
    const q = toLocal(e);
    const dx = q.px - (pt.lpx == null ? pt.px0 : pt.lpx),
      dy = q.py - (pt.lpy == null ? pt.py0 : pt.lpy);
    pt.moved += Math.hypot(dx, dy);
    pt.lpx = q.px;
    pt.lpy = q.py;
    pt.x = q.x;
    pt.y = q.y;
    if (pt.dishCandidate && !pt.seed && pt.moved > 14 * DPR) {
      const it = G.dishPile.top((i) => !i.reserved);
      if (it) {
        G.dishPile.remove(it);
        pt.seed = it;
        it.rot = 0.3;
        SND.clink(0);
      }
      pt.dishCandidate = false;
    }
    if (pt.seed) {
      G.drag = pt;
      pt.seed.rot += (dx * 0.002) / DPR;
      G.attn = { x: q.x, y: q.y, until: G.t + 1.2 };
      if (Math.random() < 0.05) RIG.nextSniff = 0;
      return;
    }
    const ham = hitHamster(q.x, q.y);
    if (ham && pt.moved > 10 * DPR) {
      pt.stroke = true;
      const l = Math.hypot(dx, dy);
      if (l > 0.5) {
        const nd = [dx / l, dy / l];
        G.touchDir = [U.lerp(G.touchDir[0], nd[0], 0.3), U.lerp(G.touchDir[1], nd[1], 0.3)];
        const nl = Math.hypot(G.touchDir[0], G.touchDir[1]) || 1;
        G.touchDir = [G.touchDir[0] / nl, G.touchDir[1] / nl];
      }
      G.touchPos = [q.px, q.py];
      if (ham === 'head') G.patSquint = G.t + 0.6;
      G.lastStroke = G.t;
    } else if (pt.stroke) {
      pt.stroke = false;
    }
    G.drag = pt;
  }
  function onUp(e) {
    const pt = pointers.get(e.pointerId);
    if (!pt) return;
    pointers.delete(e.pointerId);
    const q = toLocal(e);
    const dt = performance.now() - pt.t0;
    if (pt.seed) {
      // 口の近くで離したら受け取る、それ以外は器へ戻す
      const m = mouthPos();
      const near = Math.hypot(q.x - m[0], q.y - m[1]) < 330;
      const it = pt.seed;
      if (near && !G.offer && !G.held && !G.stuffing && G.bigCount >= 0) {
        G.offer = [q.x, q.y];
        G.offerItem = it;
        if (G.action && (G.action.name === 'look' || G.action.name === 'groom' || G.action.name === 'yawn')) G.action.t = G.action.dur;
      } else {
        // 手がふさがっている時は器にもどし、次にその種を取りに行く
        if (near) {
          it.wanted = true;
          G.attn = { x: L.dish.x, y: L.dish.y, until: G.t + 1.5 };
          RIG.nextSniff = 0;
        }
        const T0 = 0.45;
        const tx = G.dishPile.targetX(0.3);
        const ty = G.dishPile.surface(tx);
        G.flying.push({ it, x: q.x, y: q.y, vx: (tx - q.x) / T0, vy: (ty - q.y) / T0 - 0.5 * GRAV * T0, vr: 3, pile: G.dishPile, age: 0 });
      }
    } else if (!pt.stroke && pt.moved < 24 * DPR && dt < 600) {
      tap(q);
    }
    if (G.drag === pt) G.drag = null;
  }

  function tap(q) {
    G.lastTap = G.t;
    const x = q.x,
      y = q.y;
    G.attn = { x, y, until: G.t + 1.6 };
    const ham = hitHamster(x, y);
    if (ham) {
      if (Math.max(RIG.cheekL.x, RIG.cheekR.x) > 0.5) {
        RIG.cheekL.v += 6;
        RIG.cheekR.v += 6;
        SND.boing();
      } else {
        G.patSquint = G.t + 0.7;
        RIG.earL.v += 6;
        RIG.earR.v -= 6;
        RIG.nextSniff = 0;
        RIG.nextBlink = 0;
      }
      return;
    }
    if (hitPile(G.shellPile, x, y) && G.shellPile.items.length) {
      hopPile(G.shellPile, x);
      return;
    }
    if (hitPile(G.kernPile, x, y) && G.kernPile.items.length && !G.stuffing) {
      hopPile(G.kernPile, x);
      return;
    }
    // それ以外：種をパラパラと入れる
    const n = 3 + Math.floor(Math.random() * 2);
    pourSeeds(n, U.clamp(x, L.dish.x - 250, L.dish.x + 250));
    G.excite = Math.min(2.6, G.excite + 0.55);
    G.attn = { x: L.dish.x, y: L.top + 100, until: G.t + 0.8 };
    RIG.earL.v += 5;
    RIG.earR.v -= 5;

  }
  function hopPile(p, x) {
    const near = p.items.filter((it) => Math.abs(it.x - x) < p.hw * 0.9).slice(-6);
    for (const it of near) {
      const i = p.items.indexOf(it);
      if (i >= 0) p.items.splice(i, 1);
      const T0 = 0.45 + Math.random() * 0.2;
      const tx = p.targetX(0.5);
      const ty = p.surface(tx);
      G.flying.push({ it, x: it.x, y: it.y, vx: (tx - it.x) / T0, vy: -500 - Math.random() * 400, vr: (Math.random() - 0.5) * 14, pile: p, age: 0 });
    }
    p.rebuild();
    if (p === G.shellPile) SND.rustle(0.2);
    else SND.thud(0);
  }

  // ---------------- 起動・大きさ ----------------
  function resize() {
    const dprMax = H7.qualityDPR || 2;
    DPR = Math.min(window.devicePixelRatio || 1, dprMax);
    const cw = Math.round(window.innerWidth * DPR),
      ch = Math.round(window.innerHeight * DPR);
    if (cw === W && ch === H) return;
    W = cw;
    H = ch;
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    R.resize(W, H);
    computeLayout();
    G.dishPile.set(L.dish.x, L.dish.y + 26 * L.dish.sc, 462 * L.dish.f * 0.62);
    G.shellPile.set(L.shell.x, L.shell.y, L.shell.hw);
    G.kernPile.set(L.kern.x, L.kern.y, L.kern.hw);
    const bg = A.drawBackground(W, H, { horizon: L.horizon, s: L.s });
    if (bgTex) R.updateTexture(bgTex, bg);
    else bgTex = R.texture(bg, false);
    // 手前の床材（ハムスターの体の下の方をかくす）
    L.bedEdge = 640;
    const fb = A.drawFrontBedding(bg, W, H, { edgeY: sy(L.bedEdge), s: L.s, horizon: L.horizon });
    if (fb) {
      if (frontTex) R.updateTexture(frontTex, fb);
      else frontTex = R.texture(fb, false);
      frontTex.on = true;
    } else if (frontTex) frontTex.on = false;
  }

  function init() {
    R = new H7.Renderer(canvas);
    const model = M.build();
    R.setStrands(model);
    H7.modelInfo = { strands: model.count };
    const at = A.buildAtlas();
    atlasTex = R.texture(at.canvas, true);
    FR = at.frames;
    vigTex = R.texture(A.drawVignette(), false);
    const det = DET.build();
    LIT = { tex: R.texture(det.alb, true), nrm: R.texture(det.nrm, true, true), w: det.alb.width, h: det.alb.height };
    LFR = det.frames;
    resetState();
    resize();
    for (let k = 0; k < 24; k++) {
      const it = makeItem('seed', G.dishPile.targetX(0.5), 0.45);
      G.dishPile.add(it);
    }
    canvas.addEventListener('pointerdown', onDown, { passive: false });
    canvas.addEventListener('pointermove', onMove, { passive: false });
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('resize', resize);
    let last = performance.now();
    let slow = 0;
    const frame = (now) => {
      let dt = (now - last) / 1000;
      last = now;
      if (!(dt > 0)) dt = 0.001;
      if (dt > 0.1) dt = 0.1;
      if (!H7.manualTime) {
        try {
          step(dt);
        } catch (err) {
          // 1フレームの失敗で止まらないように
          if (!H7.lastError) console.error(err);
          H7.lastError = err;
        }
      }
      // 重い端末では解像度を下げる
      if (dt > 0.034) slow += dt;
      else slow = Math.max(0, slow - dt * 0.5);
      if (slow > 2.5 && (H7.qualityDPR || 2) > 1) {
        H7.qualityDPR = Math.max(1, (H7.qualityDPR || 2) - 0.5);
        slow = 0;
        W = 0;
        resize();
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    H7.ready = true;
  }
  function step(dt, skipRender) {
    // 小さな刻みで更新（ばねの安定のため）
    const n = Math.max(1, Math.ceil(dt / 0.017));
    for (let i = 0; i < n; i++) update(dt / n);
    if (!skipRender) render();
  }
  H7.step = step;
  H7.tap = (px, py) => tap({ px, py, x: (px - L.ox) / L.s, y: (py - L.oy) / L.s });
  H7.layout = L;
  H7.RIG = RIG;

  window.addEventListener('load', () => {
    // じゅんび中の絵を一度表示してから重い準備を始める
    requestAnimationFrame(() =>
      setTimeout(() => {
        try {
          init();
        } catch (err) {
          console.error(err);
          document.body.style.background = '#e9dccb';
        }
        const w = document.getElementById('wait');
        if (w) {
          w.style.opacity = '0';
          setTimeout(() => w.remove(), 700);
        }
      }, 30)
    );
  });
})();
