/*
 * 音：すべて Web Audio で合成（音声ファイルなし）
 * 最初のタップで鳴り始める。
 */
(function (global) {
  'use strict';
  var A = {
    ctx: null, master: null, noise: null, started: false, musicT: 0, birdT: 6,
    unlock: function () {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      var ctx = this.ctx = new AC();
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.ratio.value = 4;
      comp.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.gain.value = 0.85;
      this.master.connect(comp);
      // ノイズ素材
      var len = ctx.sampleRate * 2;
      var b = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = b.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = b;
      // 部屋の空気（ごく小さく）
      var src = ctx.createBufferSource();
      src.buffer = b; src.loop = true;
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
      var g = ctx.createGain(); g.gain.value = 0.018;
      src.connect(lp); lp.connect(g); g.connect(this.master);
      src.start();
      // オルゴール用
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0.11;
      var dl = ctx.createDelay(1.0); dl.delayTime.value = 0.33;
      var fb = ctx.createGain(); fb.gain.value = 0.28;
      var wet = ctx.createGain(); wet.gain.value = 0.35;
      this.musicBus.connect(this.master);
      this.musicBus.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(this.master);
      // iOS 向け：無音を一度鳴らして音声を有効にする
      var sil = ctx.createBufferSource();
      sil.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      sil.connect(ctx.destination);
      sil.start(0);
      this.started = true;
    },
    now: function () { return this.ctx ? this.ctx.currentTime : 0; },
    _noise: function (t, dur, type, f, q, gain, attack, f2) {
      var ctx = this.ctx;
      var s = ctx.createBufferSource();
      s.buffer = this.noise;
      s.playbackRate.value = 0.8 + Math.random() * 0.4;
      var fl = ctx.createBiquadFilter();
      fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
      if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + (attack || 0.01));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(fl); fl.connect(g); g.connect(this.master);
      s.start(t, Math.random() * 1.5, dur + 0.05);
    },
    _tone: function (t, dur, type, f0, f1, gain, attack, dest) {
      var ctx = this.ctx;
      var o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.9);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + (attack || 0.01));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest || this.master);
      o.start(t); o.stop(t + dur + 0.05);
      return o;
    },
    // さらさら（砂）
    sand: function (amt) {
      if (!this.started) return;
      amt = amt === undefined ? 1 : amt;
      var t = this.now();
      this._noise(t, 0.08 + Math.random() * 0.12, 'bandpass', 2600 + Math.random() * 2400, 0.9, 0.16 * amt, 0.006);
    },
    // ざっ（転がる）
    swish: function (amt) {
      if (!this.started) return;
      amt = amt === undefined ? 1 : amt;
      var t = this.now();
      this._noise(t, 0.32 + Math.random() * 0.15, 'bandpass', 1800 + Math.random() * 900, 0.7, 0.22 * amt, 0.08, 4200);
      this._noise(t + 0.05, 0.25, 'highpass', 5000, 0.5, 0.05 * amt, 0.05);
    },
    // かりかり（掘る）
    dig: function () {
      if (!this.started) return;
      var t = this.now();
      for (var i = 0; i < 3; i++) this._noise(t + i * 0.05, 0.04, 'bandpass', 3200 + Math.random() * 1500, 2, 0.12, 0.003);
    },
    // ぷきゅ（小さな鳴き声）
    squeak: function () {
      if (!this.started) return;
      var t = this.now();
      var f = 2300 + Math.random() * 500;
      var o = this._tone(t, 0.12, 'sine', f, f * 1.25, 0.07, 0.015);
      var lfo = this.ctx.createOscillator(); lfo.frequency.value = 38;
      var lg = this.ctx.createGain(); lg.gain.value = 140;
      lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + 0.15);
      if (Math.random() < 0.5) this._tone(t + 0.15, 0.08, 'sine', f * 1.1, f * 1.3, 0.05, 0.01);
    },
    // ぽん（タップ）
    pop: function () {
      if (!this.started) return;
      var t = this.now();
      this._tone(t, 0.12, 'sine', 520, 280, 0.12, 0.004);
    },
    // ぽふっ！（大変身）
    poof: function () {
      if (!this.started) return;
      var t = this.now();
      this._noise(t, 1.1, 'lowpass', 300, 0.6, 0.5, 0.04, 2400);
      this._noise(t + 0.02, 0.6, 'bandpass', 900, 0.8, 0.25, 0.02, 300);
      this._tone(t, 0.5, 'sine', 160, 90, 0.35, 0.01);
      var notes = [784, 988, 1175, 1568, 1976];
      for (var i = 0; i < notes.length; i++) {
        this._tone(t + 0.18 + i * 0.075, 0.9, 'triangle', notes[i], 0, 0.09, 0.005);
        this._tone(t + 0.18 + i * 0.075, 0.6, 'sine', notes[i] * 2, 0, 0.03, 0.005);
      }
    },
    // ぷるん（ふわふわをつつく）
    boing: function () {
      if (!this.started) return;
      var t = this.now();
      var o = this._tone(t, 0.45, 'sine', 300, 180, 0.2, 0.01);
      var lfo = this.ctx.createOscillator(); lfo.frequency.value = 9;
      var lg = this.ctx.createGain(); lg.gain.value = 35;
      lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + 0.5);
      this._noise(t, 0.2, 'lowpass', 600, 0.5, 0.12, 0.01);
    },
    // ぶるぶる（体をふる）
    shake: function () {
      if (!this.started) return;
      var t = this.now();
      for (var i = 0; i < 8; i++) this._noise(t + i * 0.07, 0.07, 'bandpass', 1500 + (i % 2) * 900, 1.2, 0.14, 0.01);
    },
    // ぱらぱら（毛から砂が落ちる）
    patter: function (amt) {
      if (!this.started) return;
      amt = amt === undefined ? 1 : amt;
      var t = this.now();
      var n = 3 + ((amt * 7) | 0);
      for (var i = 0; i < n; i++) {
        this._noise(t + Math.random() * 0.45, 0.018 + Math.random() * 0.02, 'bandpass', 4200 + Math.random() * 3800, 2.5, (0.035 + Math.random() * 0.04) * Math.min(1, 0.4 + amt), 0.002);
      }
    },
    // なでる
    stroke: function () {
      if (!this.started) return;
      var t = this.now();
      this._noise(t, 0.25, 'bandpass', 2200, 0.6, 0.05, 0.08);
    },
    // ゆっくり流れるオルゴールと、窓の外の小鳥
    tick: function (dt) {
      if (!this.started) return;
      this.musicT -= dt;
      if (this.musicT <= 0) {
        this.musicT = 0.55 + (Math.random() < 0.25 ? 0.55 : 0);
        var scale = [523, 587, 659, 784, 880, 1047, 1175, 1319];
        this.mi = this.mi === undefined ? 3 : this.mi;
        this.mi = Math.max(0, Math.min(scale.length - 1, this.mi + [-2, -1, -1, 1, 1, 2, 0][(Math.random() * 7) | 0]));
        var t = this.now();
        var f = scale[this.mi];
        this._tone(t, 1.6, 'sine', f, 0, 0.5, 0.004, this.musicBus);
        this._tone(t, 0.6, 'triangle', f * 2, 0, 0.12, 0.002, this.musicBus);
        if (Math.random() < 0.3) this._tone(t, 2.0, 'sine', f / 2, 0, 0.25, 0.01, this.musicBus);
      }
      this.birdT -= dt;
      if (this.birdT <= 0) {
        this.birdT = 9 + Math.random() * 14;
        var tb = this.now();
        var n = 2 + ((Math.random() * 3) | 0);
        var base = 3200 + Math.random() * 900;
        for (var k = 0; k < n; k++) this._tone(tb + k * 0.13, 0.09, 'sine', base, base * 1.35, 0.018, 0.01);
        if (this.onBird) this.onBird();
      }
    }
  };
  global.SFX = A;
})(window);
