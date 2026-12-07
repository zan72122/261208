'use strict';
// Procedural sound (WebAudio). Nothing is loaded from files.
(function (G) {
  const A = {
    ctx: null, master: null, ready: false,
    wheelLevel: 0, wheelRate: 0, tickAcc: 0, stepAcc: 0,
    nextCricket: 1, nextBird: 2, nextRustle: 0,
    night: 1, day: 0,
  };
  G.Audio = A;

  A.init = function () {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    A.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3;
    comp.connect(ctx.destination);
    A.master = ctx.createGain();
    A.master.gain.value = 0.9;
    A.master.connect(comp);
    // white noise buffer
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    A.noise = buf;
    // continuous wheel rumble
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 400; bp.Q.value = 0.9;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1400;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(bp); bp.connect(lp); lp.connect(g); g.connect(A.master);
    src.start();
    A.wheelBP = bp; A.wheelGain = g;
    // fling "shaaa" (continuous rustle bed, opened during the fling)
    const src2 = ctx.createBufferSource();
    src2.buffer = buf; src2.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 2600; hp.Q.value = 0.5;
    const g2 = ctx.createGain(); g2.gain.value = 0;
    src2.connect(hp); hp.connect(g2); g2.connect(A.master);
    src2.start(0, 0.7);
    A.flingGain = g2;
    // low rushing air, heard only in the slow-motion close-up
    const src3 = ctx.createBufferSource();
    src3.buffer = buf; src3.loop = true;
    const lp3 = ctx.createBiquadFilter(); lp3.type = 'lowpass'; lp3.frequency.value = 520; lp3.Q.value = 0.7;
    const g3 = ctx.createGain(); g3.gain.value = 0;
    src3.connect(lp3); lp3.connect(g3); g3.connect(A.master);
    src3.start(0, 1.1);
    A.airGain = g3; A.airLP = lp3;
    A.ready = true;
  };

  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  function tone(freq, t, dur, vol, type, glideTo) {
    const ctx = A.ctx;
    const o = ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    const g = ctx.createGain();
    env(g, t, 0.005, vol, dur);
    o.connect(g); g.connect(A.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noiseBurst(t, dur, vol, freq, q) {
    const ctx = A.ctx;
    const s = ctx.createBufferSource();
    s.buffer = A.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1;
    const g = ctx.createGain();
    env(g, t, 0.004, vol, dur);
    s.connect(f); f.connect(g); g.connect(A.master);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }

  const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.7, 1318.5];
  A.pop = function (i) {
    if (!A.ready) return;
    const t = A.ctx.currentTime;
    const f = PENTA[(i === undefined ? (Math.random() * PENTA.length) | 0 : i) % PENTA.length];
    tone(f, t, 0.35, 0.10, 'sine');
    tone(f * 4.01, t, 0.12, 0.015, 'sine');
  };
  A.boing = function () {      // small soft hop
    if (!A.ready) return;
    const t = A.ctx.currentTime;
    tone(420, t, 0.16, 0.05, 'sine', 820);
  };
  A.rustle = function (vol, dur) {
    if (!A.ready) return;
    const t = A.ctx.currentTime;
    for (let i = 0; i < 4; i++) noiseBurst(t + i * 0.05 + Math.random() * 0.03, (dur || 0.12), (vol || 0.05) * (0.6 + Math.random() * 0.6), 2200 + Math.random() * 1800, 0.8);
  };
  A.crunch = function () {
    if (!A.ready) return;
    const t = A.ctx.currentTime;
    for (let i = 0; i < 3; i++) noiseBurst(t + i * 0.07, 0.03, 0.05, 3500 + Math.random() * 2000, 2.5);
  };
  A.plip = function () {
    if (!A.ready) return;
    const t = A.ctx.currentTime;
    tone(700 + Math.random() * 200, t, 0.09, 0.05, 'sine', 1500);
  };
  A.shimmer = function () {
    if (!A.ready) return;
    const t = A.ctx.currentTime;
    for (let i = 0; i < 7; i++) tone(PENTA[7 - i] * 1.5, t + i * 0.07, 0.5, 0.03, 'sine');
  };
  A.chirp = function (vol) {
    if (!A.ready) return;
    const t = A.ctx.currentTime;
    const n = 2 + (Math.random() * 4 | 0);
    const base = 2400 + Math.random() * 1200;
    for (let i = 0; i < n; i++) tone(base * (0.95 + Math.random() * 0.1), t + i * 0.13, 0.08, (vol || 0.03), 'sine', base * 1.5);
  };
  A.whoosh = function () {      // everything slows down
    if (!A.ready) return;
    const t = A.ctx.currentTime;
    tone(880, t, 0.9, 0.04, 'sine', 330);
    tone(1320, t + 0.05, 0.7, 0.015, 'sine', 495);
  };
  A.pat = function (hind) {      // a paw grips the tread (slow motion)
    if (!A.ready) return;
    const t = A.ctx.currentTime;
    tone(hind ? 150 : 190, t, 0.09, 0.05, 'sine', hind ? 110 : 140);
    noiseBurst(t, 0.03, 0.02, 1400, 2);
  };
  A.lullaby = function () {
    if (!A.ready) return;
    const t = A.ctx.currentTime + 0.1;
    const notes = [659.25, 587.33, 523.25, 587.33, 659.25, 659.25, 659.25, 587.33, 587.33, 587.33, 523.25];
    notes.forEach((f, i) => {
      tone(f, t + i * 0.55, 1.4, 0.05, 'sine');
      tone(f * 2, t + i * 0.55, 0.5, 0.008, 'sine');
    });
  };
  A.wake = function () {
    if (!A.ready) return;
    const t = A.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, t + i * 0.12, 0.5, 0.05, 'sine'));
  };
  A.sparkle = function () {
    if (!A.ready) return;
    const t = A.ctx.currentTime;
    [1318.5, 1567.98, 2093].forEach((f, i) => tone(f, t + i * 0.06, 0.4, 0.035, 'sine'));
  };

  // called every frame
  A.update = function (dt, s) {
    if (!A.ready) return;
    const t = A.ctx.currentTime;
    // wheel: rumble + axle tick + tiny paw patter
    const lvl = G.clamp(s.wheelSpeed, 0, 1.2);
    A.wheelGain.gain.setTargetAtTime(0.10 * Math.pow(lvl, 1.3), t, 0.08);
    A.wheelBP.frequency.setTargetAtTime(250 + 650 * lvl, t, 0.1);
    A.tickAcc += Math.abs(s.wheelRevs) ;
    while (A.tickAcc >= 1) {
      A.tickAcc -= 1;
      tone(180 + Math.random() * 20, t, 0.05, 0.04 + 0.03 * lvl, 'triangle');
    }
    if (s.running) {
      A.stepAcc += dt * s.stepRate;
      while (A.stepAcc >= 1) {
        A.stepAcc -= 1;
        noiseBurst(t, 0.02, 0.012 + 0.012 * lvl, 1800 + Math.random() * 900, 3);
      }
    }
    A.flingGain.gain.setTargetAtTime(s.fling ? 0.14 : 0.0, t, s.fling ? 0.15 : 0.5);
    A.airGain.gain.setTargetAtTime(0.16 * (s.slow || 0), t, 0.2);
    A.airLP.frequency.setTargetAtTime(380 + 300 * Math.sin(t * 2.1) * (s.slow || 0), t, 0.2);
    // ambience
    A.nextCricket -= dt;
    if (A.nextCricket <= 0) {
      A.nextCricket = 0.7 + Math.random() * 2.2;
      if (s.night > 0.4) {
        const n = 3 + (Math.random() * 3 | 0);
        const f = 4300 + Math.random() * 400;
        for (let i = 0; i < n; i++) tone(f, t + i * 0.045, 0.03, 0.010 * s.night, 'sine');
      }
    }
    A.nextBird -= dt;
    if (A.nextBird <= 0) {
      A.nextBird = 1.2 + Math.random() * 3.5;
      if (s.day > 0.3) A.chirp(0.022 * s.day);
    }
  };
})(window.G);
