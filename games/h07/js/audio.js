'use strict';
// 効果音（すべてその場で合成）
(function () {
  const S = (H7.Audio = {
    ctx: null,
    master: null,
    noise: null,
    ok: false,
  });

  S.unlock = function () {
    if (S.ctx) {
      if (S.ctx.state === 'suspended') S.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    S.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);
    S.master = ctx.createGain();
    S.master.gain.value = 0.9;
    S.master.connect(comp);
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    S.noise = buf;
    // iOS 対策の無音再生
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    g.gain.value = 0;
    o.connect(g);
    g.connect(S.master);
    o.start();
    o.stop(ctx.currentTime + 0.02);
    S.ok = true;
  };

  function now() {
    return S.ctx.currentTime;
  }
  function env(g, t0, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + dec);
  }
  function noiseHit(t0, { f = 3000, q = 1.2, type = 'bandpass', gain = 0.2, dec = 0.03, att = 0.002, pan = 0 } = {}) {
    const ctx = S.ctx;
    const src = ctx.createBufferSource();
    src.buffer = S.noise;
    const fl = ctx.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = f;
    fl.Q.value = q;
    const g = ctx.createGain();
    env(g, t0, att, gain, dec);
    src.connect(fl);
    fl.connect(g);
    let out = g;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      out = p;
    }
    out.connect(S.master);
    src.start(t0, Math.random() * 0.8);
    src.stop(t0 + att + dec + 0.05);
  }
  function tone(t0, { f = 440, f2 = null, type = 'sine', gain = 0.2, dec = 0.1, att = 0.003, pan = 0 } = {}) {
    const ctx = S.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + att + dec);
    const g = ctx.createGain();
    env(g, t0, att, gain, dec);
    o.connect(g);
    let out = g;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      out = p;
    }
    out.connect(S.master);
    o.start(t0);
    o.stop(t0 + att + dec + 0.05);
  }
  const R = (a, b) => a + Math.random() * (b - a);
  const ok = () => S.ok && S.ctx && S.ctx.state === 'running';

  // 殻が割れる「パキッ」
  S.crack = function (pan = 0) {
    if (!ok()) return;
    const t = now();
    noiseHit(t, { f: R(2600, 3800), q: 1.4, gain: 0.55, dec: 0.035, pan });
    noiseHit(t + 0.012, { f: R(4500, 6000), q: 2, gain: 0.3, dec: 0.025, pan });
    tone(t, { f: R(1500, 2100), f2: 900, type: 'triangle', gain: 0.12, dec: 0.025, pan });
  };
  // かじる「カリカリ」
  S.nibble = function (pan = 0) {
    if (!ok()) return;
    const t = now();
    noiseHit(t, { f: R(4200, 6500), q: 2.5, gain: R(0.07, 0.13), dec: 0.012, pan });
  };
  // 器に種が落ちる
  S.clink = function (pan = 0) {
    if (!ok()) return;
    const t = now();
    const f = R(2600, 3600);
    tone(t, { f, type: 'sine', gain: 0.09, dec: 0.12, pan });
    tone(t, { f: f * 2.71, type: 'sine', gain: 0.035, dec: 0.06, pan });
    noiseHit(t, { f: 5000, q: 1.5, gain: 0.08, dec: 0.01, pan });
  };
  // 殻が山に落ちる
  S.tick = function (pan = 0) {
    if (!ok()) return;
    noiseHit(now(), { f: R(2500, 4000), q: 1.8, gain: 0.08, dec: 0.018, pan });
  };
  // 実が山に落ちる
  S.thud = function (pan = 0) {
    if (!ok()) return;
    const t = now();
    tone(t, { f: R(380, 480), f2: 180, gain: 0.12, dec: 0.05, pan });
    noiseHit(t, { f: 1800, q: 1, gain: 0.05, dec: 0.02, pan });
  };
  // ほお袋に詰める「ぽこっ」
  S.pop = function (k = 0) {
    if (!ok()) return;
    const t = now();
    tone(t, { f: 260 + k * 40, f2: 620 + k * 60, gain: 0.22, dec: 0.12 });
    noiseHit(t, { f: 900, q: 1, type: 'lowpass', gain: 0.08, dec: 0.05 });
  };
  // ほっぺを押すと「ぽよん」
  S.boing = function () {
    if (!ok()) return;
    const ctx = S.ctx;
    const t = now();
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(420, t + 0.12);
    o.frequency.exponentialRampToValueAtTime(260, t + 0.45);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 11;
    const lg = ctx.createGain();
    lg.gain.value = 28;
    lfo.connect(lg);
    lg.connect(o.frequency);
    const g = ctx.createGain();
    env(g, t, 0.01, 0.22, 0.5);
    o.connect(g);
    g.connect(S.master);
    o.start(t);
    lfo.start(t);
    o.stop(t + 0.6);
    lfo.stop(t + 0.6);
  };
  // 床材をかく音
  S.rustle = function (dur = 0.25) {
    if (!ok()) return;
    const t = now();
    for (let i = 0; i < 5; i++) noiseHit(t + i * (dur / 5), { f: R(1500, 3200), q: 0.8, gain: R(0.04, 0.08), dec: dur / 4, att: 0.01 });
  };
  // 鼻をひくひく
  S.sniff = function () {
    if (!ok()) return;
    const t = now();
    for (let i = 0; i < 3; i++) noiseHit(t + i * 0.09, { f: 5200, q: 3, gain: 0.022, dec: 0.04, att: 0.01 });
  };
  // 実を吐き出す
  S.spill = function () {
    if (!ok()) return;
    const t = now();
    tone(t, { f: 520, f2: 260, gain: 0.08, dec: 0.08 });
  };
  // 窓の外の小鳥（遠く）
  S.bird = function () {
    if (!ok()) return;
    const t = now();
    const n = 2 + Math.floor(Math.random() * 3);
    const base = R(2800, 3600);
    for (let i = 0; i < n; i++) tone(t + i * 0.13, { f: base, f2: base * 1.35, gain: 0.018, dec: 0.07, att: 0.01, pan: -0.5 });
  };
  // ふわっと上がる音（大きな変化の合図）
  S.swell = function () {
    if (!ok()) return;
    const t = now();
    [523, 659, 784].forEach((f, i) => tone(t + i * 0.09, { f, gain: 0.07, dec: 0.35, att: 0.02 }));
  };
})();
