'use strict';
// Small shared helpers. Everything lives on window.G.
window.G = window.G || {};
(function (G) {
  G.VW = 1600; G.VH = 1000;           // virtual canvas
  G.CM = 30;                           // game units per centimetre
  G.TAU = Math.PI * 2;

  G.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  G.lerp = (a, b, t) => a + (b - a) * t;
  G.smooth = (a, b, x) => { const t = G.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  G.rand = (a, b) => a + Math.random() * (b - a);
  G.pick = (arr) => arr[(Math.random() * arr.length) | 0];
  G.easeInOut = (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  G.easeOut = (t) => 1 - (1 - t) * (1 - t);
  G.approach = (v, target, rate, dt) => v + (target - v) * (1 - Math.exp(-rate * dt));

  G.mixColor = (c1, c2, t) => [G.lerp(c1[0], c2[0], t), G.lerp(c1[1], c2[1], t), G.lerp(c1[2], c2[2], t)];
  G.rgb = (c, a) => a === undefined
    ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
    : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

  // keyframed colour along a cyclic time value t in [0, n)
  G.keyColor = (keys, t) => {
    const n = keys.length;
    const i = Math.floor(t) % n;
    const f = t - Math.floor(t);
    return G.mixColor(keys[i], keys[(i + 1) % n], G.easeInOut(f));
  };

  G.makeCanvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
    return c;
  };

  G.loadImage = (src) => new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('image ' + src));
    im.src = src;
  });

  // tint an image (keeping its alpha) into a new canvas
  G.tinted = (img, color) => {
    const c = G.makeCanvas(img.width, img.height);
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = color;
    x.fillRect(0, 0, c.width, c.height);
    return c;
  };
})(window.G);
