// Synthesised sound effects (no audio files). All very soft.
(function () {
  const A = {};
  let ctx = null, master = null, noiseBuf = null, amb = null;
  A.ready = false;

  A.unlock = function () {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.ratio.value = 4;
      master.connect(comp); comp.connect(ctx.destination);
      const len = ctx.sampleRate * 1.0;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      amb = ctx.createGain(); amb.gain.value = 0.0; amb.connect(master);
    }
    if (ctx.state === 'suspended') ctx.resume();
    A.ready = true;
  };

  function now() { return ctx.currentTime; }
  function env(g, t, a, peak, dcy) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy);
  }
  function noise(t, dur, f, q, peak, type, dest) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const fl = ctx.createBiquadFilter();
    fl.type = type || 'bandpass'; fl.frequency.value = f; fl.Q.value = q;
    const g = ctx.createGain();
    env(g, t, 0.004, peak, dur);
    s.connect(fl); fl.connect(g); g.connect(dest || master);
    s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.05);
  }
  function tone(t, f0, f1, dur, peak, type, dest) {
    const o = ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    env(g, t, 0.006, peak, dur);
    o.connect(g); g.connect(dest || master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function ok() { return A.ready && ctx && ctx.state === 'running'; }

  // --- effects -------------------------------------------------------------
  A.scratch = function (v) { // digging
    if (!ok()) return; const t = now();
    noise(t, 0.05 + Math.random() * 0.04, 1400 + Math.random() * 1800, 1.2, 0.18 * (v || 1));
    if (Math.random() < 0.4) noise(t + 0.03, 0.04, 600 + Math.random() * 500, 2, 0.1 * (v || 1));
  };
  A.tick = function (v) { // a seed landing
    if (!ok()) return; const t = now();
    tone(t, 2400 + Math.random() * 1600, null, 0.025, 0.05 * (v || 1), 'triangle');
    noise(t, 0.02, 4000, 3, 0.05 * (v || 1));
  };
  A.pop = function (fill) { // stuffing a cheek: pitch rises as cheeks fill
    if (!ok()) return; const t = now();
    const f = 380 + fill * 520;
    tone(t, f * 1.4, f, 0.09, 0.16, 'sine');
    noise(t, 0.03, 2500, 2, 0.05);
  };
  A.nibble = function () {
    if (!ok()) return; const t = now();
    for (let i = 0; i < 3; i++) noise(t + i * 0.045, 0.018, 3500 + Math.random() * 2500, 4, 0.09, 'bandpass');
  };
  A.squeak = function () {
    if (!ok()) return; const t = now();
    const o = ctx.createOscillator(); o.type = 'sine';
    const g = ctx.createGain();
    o.frequency.setValueAtTime(2300, t);
    o.frequency.linearRampToValueAtTime(2900, t + 0.05);
    o.frequency.linearRampToValueAtTime(2500, t + 0.12);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 38;
    const lg = ctx.createGain(); lg.gain.value = 90; lfo.connect(lg); lg.connect(o.frequency);
    env(g, t, 0.01, 0.06, 0.13);
    o.connect(g); g.connect(master);
    o.start(t); lfo.start(t); o.stop(t + 0.2); lfo.stop(t + 0.2);
  };
  A.chime = function () { // a room is finished
    if (!ok()) return; const t = now();
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      tone(t + i * 0.11, f, null, 0.9, 0.09, 'sine');
      tone(t + i * 0.11, f * 2.01, null, 0.35, 0.025, 'sine');
    });
  };
  A.bloop = function () { // drinking bubble
    if (!ok()) return; const t = now();
    tone(t, 260, 820, 0.09, 0.1, 'sine');
  };
  A.rustle = function () { // paper
    if (!ok()) return; const t = now();
    for (let i = 0; i < 4; i++) noise(t + i * 0.05 + Math.random() * 0.03, 0.06, 3000 + Math.random() * 3000, 0.8, 0.06, 'highpass');
  };
  A.whoosh = function () {
    if (!ok()) return; const t = now();
    noise(t, 0.25, 900, 0.7, 0.06, 'bandpass');
  };
  A.pour = function (n) { // many seeds
    if (!ok()) return; const t = now();
    for (let i = 0; i < n; i++) {
      const tt = t + Math.random() * 0.25;
      tone(tt, 2000 + Math.random() * 2500, null, 0.02, 0.035, 'triangle');
    }
  };
  A.wheel = function () {
    if (!ok()) return; const t = now();
    noise(t, 0.12, 220, 1.5, 0.05, 'lowpass');
    if (Math.random() < 0.3) tone(t + 0.03, 1700, 1500, 0.06, 0.012, 'sine');
  };
  A.thump = function () {
    if (!ok()) return; const t = now();
    tone(t, 140, 70, 0.12, 0.12, 'sine');
  };
  A.sparkle = function () {
    if (!ok()) return; const t = now();
    [1568, 2093, 2637].forEach((f, i) => tone(t + i * 0.06, f, null, 0.25, 0.03, 'sine'));
  };
  A.sniff = function () { // tiny quick sniffs
    if (!ok()) return; const t = now();
    for (let i = 0; i < 3; i++) noise(t + i * 0.12, 0.035, 2600 + Math.random() * 900, 1.4, 0.016, 'bandpass');
  };
  A.shake = function () { // fur flutter, then grains pattering down
    if (!ok()) return; const t = now();
    for (let i = 0; i < 12; i++) noise(t + i * 0.036, 0.03, 900 + Math.random() * 700, 0.9, 0.05, 'bandpass');
    for (let i = 0; i < 9; i++) tone(t + 0.15 + Math.random() * 0.6, 1800 + Math.random() * 2200, null, 0.02, 0.018, 'triangle');
  };
  A.rub = function () { // belly fur brushing the floor
    if (!ok()) return; const t = now();
    noise(t, 0.11, 650, 0.7, 0.035, 'lowpass');
  };
  A.cricket = function () {
    if (!ok()) return; const t = now();
    for (let i = 0; i < 3; i++) tone(t + i * 0.06, 4300, null, 0.03, 0.008, 'sine');
  };
  A.bird = function () {
    if (!ok()) return; const t = now();
    const f = 2600 + Math.random() * 1200;
    tone(t, f, f * 1.3, 0.08, 0.012, 'sine');
    tone(t + 0.1, f * 1.2, f * 0.9, 0.09, 0.01, 'sine');
  };
  A.clock = function () {
    if (!ok()) return; const t = now();
    noise(t, 0.012, 5000, 6, 0.012);
  };
  window.SND = A;
})();
