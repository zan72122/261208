// All sounds are synthesized (no audio files). Starts on the first touch.
'use strict';
(function (global) {
  let ac = null, master = null, noiseBuf = null, breathGain = null, breathFilter = null, roomGain = null, wipeOsc = null, wipeGain = null, wipeLfo = null;
  const A = { ready: false };

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4;
    master = ac.createGain(); master.gain.value = 0.9;
    master.connect(comp); comp.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.6 + b * 2.2; }
    // continuous layers: dango breathing and room tone
    const mk = (type, f, q) => { const n = ac.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || 0.7; const g = ac.createGain(); g.gain.value = 0; n.connect(fl); fl.connect(g); g.connect(master); n.start(); return { g, fl }; };
    const br = mk('lowpass', 700, 0.5); breathGain = br.g; breathFilter = br.fl;
    const rt = mk('lowpass', 180, 0.5); roomGain = rt.g; roomGain.gain.value = 0.02;
    // glass squeak for wiping fog
    wipeOsc = ac.createOscillator(); wipeOsc.type = 'triangle'; wipeOsc.frequency.value = 1500;
    wipeLfo = ac.createOscillator(); wipeLfo.frequency.value = 23; const lfoG = ac.createGain(); lfoG.gain.value = 260; wipeLfo.connect(lfoG); lfoG.connect(wipeOsc.frequency);
    const wf = ac.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 1700; wf.Q.value = 2;
    wipeGain = ac.createGain(); wipeGain.gain.value = 0;
    wipeOsc.connect(wf); wf.connect(wipeGain); wipeGain.connect(master); wipeOsc.start(); wipeLfo.start();
    A.ready = true;
  }
  const now = () => ac.currentTime;
  function env(g, t, a, peak, dcy) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy); }
  function pan(node, p) { if (!ac.createStereoPanner) return node; const s = ac.createStereoPanner(); s.pan.value = Math.max(-1, Math.min(1, p || 0)); node.connect(s); return s; }
  function tone(type, f0, f1, dur, vol, p, delay) {
    if (!A.ready) return;
    const t = now() + (delay || 0);
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ac.createGain(); env(g, t, Math.min(0.02, dur * 0.2), vol, dur);
    o.connect(g); pan(g, p).connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, type, f, q, vol, p, delay) {
    if (!A.ready) return;
    const t = now() + (delay || 0);
    const n = ac.createBufferSource(); n.buffer = noiseBuf; n.playbackRate.value = 0.8 + Math.random() * 0.4;
    const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ac.createGain(); env(g, t, Math.min(0.015, dur * 0.3), vol, dur);
    n.connect(fl); fl.connect(g); pan(g, p).connect(master);
    n.start(t, Math.random() * 1.5); n.stop(t + dur + 0.05);
  }

  A.init = init;
  // soft hamster squeak (they are mostly quiet; keep it gentle)
  A.squeak = (pitch, vol, p) => {
    if (!A.ready) return; pitch = pitch || 1; const t = now();
    const o = ac.createOscillator(); o.type = 'sine';
    const f = 2300 * pitch;
    o.frequency.setValueAtTime(f * 0.85, t); o.frequency.linearRampToValueAtTime(f * 1.15, t + 0.05); o.frequency.linearRampToValueAtTime(f * 0.9, t + 0.13);
    const vib = ac.createOscillator(); vib.frequency.value = 38; const vg = ac.createGain(); vg.gain.value = f * 0.03; vib.connect(vg); vg.connect(o.frequency);
    const g = ac.createGain(); env(g, t, 0.012, vol || 0.05, 0.13);
    o.connect(g); pan(g, p).connect(master); o.start(t); vib.start(t); o.stop(t + 0.2); vib.stop(t + 0.2);
  };
  A.nibble = (p) => { for (let i = 0; i < 4; i++) noise(0.025, 'bandpass', 3500 + Math.random() * 1500, 3, 0.05, p, i * 0.075 + Math.random() * 0.02); };
  A.rustle = (vol, p) => noise(0.12 + Math.random() * 0.08, 'bandpass', 2600 + Math.random() * 1200, 0.9, vol || 0.025, p);
  A.pof = (p) => { tone('sine', 170, 70, 0.16, 0.12, p); noise(0.14, 'lowpass', 900, 0.7, 0.06, p); };
  A.blup = (p) => { tone('sine', 380, 1100, 0.09, 0.07, p); };
  A.seed = (p) => { noise(0.02, 'highpass', 5000, 0.7, 0.06, p); tone('sine', 900, 600, 0.06, 0.04, p, 0.01); noise(0.1, 'bandpass', 2500, 1, 0.03, p, 0.03); };
  A.tick = (p, vol) => noise(0.012, 'bandpass', 2200, 4, vol || 0.04, p);
  A.pickup = (p) => { tone('sine', 520, 1250, 0.18, 0.06, p); A.squeak(1.15, 0.05, p); };
  A.land = (p) => { A.pof(p); A.rustle(0.04, p); };
  A.yawn = (p) => { tone('sine', 1900, 1200, 0.35, 0.025, p); };
  A.pop = (p) => tone('sine', 700, 1400, 0.07, 0.05, p);
  A.chime = () => {
    const notes = [1046.5, 1318.5, 1568, 2093, 2637, 3136];
    notes.forEach((f, i) => { tone('sine', f, f, 1.6, 0.045, (i - 2.5) * 0.25, i * 0.11); tone('triangle', f * 2, f * 2, 0.8, 0.012, (i - 2.5) * 0.25, i * 0.11 + 0.02); });
    noise(2.6, 'highpass', 6000, 0.5, 0.02, 0, 0.1);
  };
  A.sigh = () => {
    if (!A.ready) return; const t = now();
    const n = ac.createBufferSource(); n.buffer = noiseBuf; const fl = ac.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = 0.8;
    fl.frequency.setValueAtTime(500, t); fl.frequency.linearRampToValueAtTime(900, t + 1.6); fl.frequency.linearRampToValueAtTime(400, t + 3.6);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06, t + 1.5); g.gain.linearRampToValueAtTime(0.02, t + 1.9); g.gain.linearRampToValueAtTime(0.13, t + 2.3); g.gain.linearRampToValueAtTime(0.0001, t + 4.2);
    n.connect(fl); fl.connect(g); g.connect(master); n.start(t); n.stop(t + 4.4);
  };
  // music-box lullaby phrase
  A.lullaby = () => {
    const sc = [523.25, 587.33, 659.25, 698.46, 783.99, 880, 987.77, 1046.5];
    const mel = [[4, 0], [2, 0.45], [4, 0.9], [7, 1.35], [5, 2.25], [4, 2.7], [2, 3.15], [4, 3.6], [0, 4.5], [2, 5.4], [1, 5.85], [0, 6.3]];
    for (const [k, t] of mel) { tone('triangle', sc[k], sc[k], 1.2, 0.035, 0.1, t + 0.3); tone('sine', sc[k] * 2, sc[k] * 2, 0.5, 0.012, 0.1, t + 0.3); }
    [[0, 0], [3, 1.8], [4, 3.6], [0, 5.4]].forEach(([k, t]) => tone('sine', sc[k] / 2, sc[k] / 2, 1.6, 0.02, -0.1, t + 0.3));
  };
  A.bird = (p) => {
    if (!A.ready) return; const n = 2 + (Math.random() * 4 | 0); const base = 3200 + Math.random() * 1500;
    for (let i = 0; i < n; i++) { const t = i * (0.09 + Math.random() * 0.05); tone('sine', base * (1 + Math.random() * 0.3), base * (0.7 + Math.random() * 0.5), 0.07, 0.016, p, t); }
  };
  A.droplet = () => tone('sine', 1800 + Math.random() * 800, 1200, 0.05, 0.008, 0.2);
  // continuous controls
  A.setBreath = (v, bright) => { if (!A.ready) return; breathGain.gain.setTargetAtTime(Math.max(0, v), now(), 0.08); breathFilter.frequency.setTargetAtTime(400 + (bright || 0) * 700, now(), 0.1); };
  A.setWipe = (v) => { if (!A.ready) return; wipeGain.gain.setTargetAtTime(Math.min(0.05, v), now(), 0.03); wipeOsc.frequency.setTargetAtTime(1300 + v * 9000, now(), 0.05); };
  A.setRoom = (v) => { if (!A.ready) return; roomGain.gain.setTargetAtTime(v, now(), 0.5); };
  global.Snd = A;
})(window);
