'use strict';
// WebGL 描画（毛・下地・スプライト・目）
(function () {
  const DEFORM = `
uniform mat4 uHead;
uniform vec4 uBody;   // leanX, leanY, breath, twist
uniform vec4 uCheek;  // cheekL, cheekR, jaw, -
uniform vec3 uArmS0; uniform vec3 uArmW0; uniform vec3 uArmS1; uniform vec3 uArmW1;
uniform vec4 uWhisk;
uniform vec3 uLight;
float cheekW(vec3 p, float side, out vec3 d){
  d = p - vec3(side * 140.0, 150.0, 0.0);
  float s = length(d * vec3(1.0, 1.0, 0.8)) / 300.0;
  float w = s < 1.0 ? (1.0 - s * s) * (1.0 - s * s) : 0.0;
  return w * smoothstep(-50.0, 140.0, p.y) * smoothstep(10.0, 90.0, p.x * side);
}
vec3 cheekDeform(vec3 p){
  vec3 q = p;
  vec3 d;
  for (int i = 0; i < 2; i++){
    float side = (i == 0) ? -1.0 : 1.0;
    float a = (i == 0) ? uCheek.x : uCheek.y;
    float w = cheekW(p, side, d);
    vec3 k = vec3(d.x * side > 0.0 ? 1.0 : 0.15, d.y > 0.0 ? 0.9 : 0.25, 0.6);
    q += d * k * a * w;
  }
  float wj = smoothstep(104.0, 150.0, p.y) * (1.0 - smoothstep(40.0, 95.0, abs(p.x)));
  q.y += uCheek.z * 13.0 * wj;
  q.z -= uCheek.z * 4.0 * wj;
  return q;
}
float cheekStretch(vec3 p){
  vec3 d;
  return uCheek.x * cheekW(p, -1.0, d) + uCheek.y * cheekW(p, 1.0, d);
}
vec3 bodyDeform(vec3 p){
  vec3 c = vec3(0.0, 380.0, -90.0);
  vec3 d = p - c;
  float br = uBody.z;
  p = c + d * vec3(1.0 + 0.016 * br, 1.0 + 0.007 * br, 1.0 + 0.02 * br);
  float w = clamp((820.0 - p.y) / 640.0, 0.0, 1.0);
  w = w * w * (3.0 - 2.0 * w);
  p.xy += uBody.xy * w;
  p.x += uBody.w * p.z * w;
  return p;
}
vec3 headDir(vec3 v){ return (uHead * vec4(v, 0.0)).xyz; }
vec3 headPos(vec3 v){ return (uHead * vec4(v, 1.0)).xyz; }
`;

  const STRAND_VS = `
precision highp float;
attribute vec2 aT;
attribute vec3 aRoot; attribute vec3 aDir; attribute vec3 aNrm;
attribute vec4 aPar; attribute vec4 aC0; attribute vec4 aC1; attribute vec4 aMisc;
uniform vec2 uRes; uniform vec3 uView; uniform float uTime;
uniform vec4 uTouch; uniform vec2 uTouchDir; uniform float uWidthMul; uniform float uAlphaMul;
${DEFORM}
varying vec3 vC0; varying vec3 vC1; varying vec2 vTS; varying float vShade; varying float vSpec; varying float vBand; varying float vAlpha;
void main(){
  float g = aPar.z;
  vec3 root; vec3 dir; vec3 nrm;
  float wmul = 1.0;
  float pouch = 1.0;
  if (g < 0.5) {
    root = bodyDeform(aRoot);
    vec3 r2 = bodyDeform(aRoot + aDir * 4.0);
    dir = normalize(r2 - root);
    nrm = aNrm;
  } else if (g < 1.5) {
    vec3 r0 = cheekDeform(aRoot);
    vec3 r2 = cheekDeform(aRoot + aDir * 4.0);
    root = headPos(r0);
    float st = cheekStretch(aRoot);
    vec3 dd = mix(normalize(r2 - r0), aDir, clamp(st * 0.5, 0.0, 0.7));
    dir = normalize(headDir(dd));
    nrm = normalize(headDir(aNrm));
    wmul = 1.0 + st * 0.12;
    pouch = mix(1.0, clamp(st * 1.3 - 0.1, 0.0, 1.0), aMisc.z);
  } else if (g < 3.5) {
    vec3 S = g < 2.5 ? uArmS0 : uArmS1;
    vec3 W = g < 2.5 ? uArmW0 : uArmW1;
    vec3 A = W - S; float L = length(A);
    vec3 e1 = A / max(L, 1.0);
    vec3 fz = vec3(0.0, 0.0, 1.0) - e1 * e1.z;
    float fl = length(fz);
    vec3 e3 = fl > 0.05 ? fz / fl : vec3(0.0, -1.0, 0.0);
    vec3 e2 = cross(e1, e3);
    float a = aRoot.x; float th = aRoot.y;
    float rad = mix(27.0, 20.0, a) * aRoot.z;
    nrm = e2 * sin(th) + e3 * cos(th);
    root = S + A * a + nrm * rad;
    dir = normalize(e1 + nrm * 0.4);
  } else {
    float side = g < 4.5 ? -1.0 : 1.0;
    float ang = (g < 4.5 ? uWhisk.x : uWhisk.y) * (-side);
    vec3 d = aDir;
    float cs = cos(ang); float sn = sin(ang);
    d = vec3(d.x * cs + d.z * sn, d.y + uWhisk.z * 0.15, -d.x * sn + d.z * cs);
    vec3 r0 = cheekDeform(aRoot);
    root = headPos(r0);
    dir = normalize(headDir(d));
    nrm = normalize(headDir(vec3(0.0, 0.0, 1.0)));
  }
  float len = aPar.x;
  float t = aT.x;
  vec3 B = vec3(0.0, aPar.w, 0.0) - nrm * 0.12;
  vec3 P = root + (dir * t + B * t * t) * len;
  vec3 dP = (dir + 2.0 * B * t) * len;
  vec2 sp = uView.xy + P.xy * uView.z;
  vec2 sroot = uView.xy + root.xy * uView.z;
  float lpx = len * uView.z;
  float ph = aMisc.x * 60.0;
  vec2 flutB = vec2(sin(uTime * 2.7 + ph), cos(uTime * 2.1 + ph * 1.3)) * lpx * 0.03;
  vec2 dtc = sroot - uTouch.xy;
  float f = uTouch.w * exp(-dot(dtc, dtc) / (uTouch.z * uTouch.z));
  vec2 bendB = uTouchDir * lpx * f * 0.9;
  sp += (flutB + bendB) * t * t;
  vec2 tan2 = dP.xy * uView.z + (flutB + bendB) * 2.0 * t;
  float tl = length(tan2);
  vec2 tn = tl > 0.001 ? tan2 / tl : vec2(0.0, 1.0);
  vec2 perp = vec2(-tn.y, tn.x);
  float wpx = aPar.y * uView.z * uWidthMul * wmul * (1.0 - 0.72 * t);
  float wdraw = max(wpx, 1.1);
  sp += perp * aT.y * wdraw * 0.75;
  vec2 c = sp / uRes * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
  vec3 n = normalize(nrm);
  float diff = max(dot(n, uLight), 0.0);
  vShade = (0.5 + 0.66 * diff) * aC0.w;
  vec3 T = normalize(dir);
  vec3 H = normalize(uLight + vec3(0.0, 0.0, 1.0));
  float th2 = dot(T, H);
  vSpec = pow(max(1.0 - th2 * th2, 0.0), 22.0) * 0.09 * (0.3 + diff) + pow(1.0 - clamp(n.z, 0.0, 1.0), 4.0) * 0.1;
  vC0 = aC0.rgb; vC1 = aC1.rgb; vBand = aC1.w;
  vTS = aT;
  vAlpha = aMisc.y * clamp(wpx / wdraw, 0.0, 1.0) * uAlphaMul * pouch;
}`;

  const STRAND_FS = `
precision mediump float;
uniform vec3 uBandCol;
varying vec3 vC0; varying vec3 vC1; varying vec2 vTS; varying float vShade; varying float vSpec; varying float vBand; varying float vAlpha;
void main(){
  float t = vTS.x; float s = vTS.y;
  float edge = 1.0 - s * s;
  float a = edge * vAlpha * (1.0 - smoothstep(0.78, 1.0, t) * 0.85);
  vec3 band = mix(vC1, uBandCol, vBand);
  vec3 c = mix(vC0, band, smoothstep(0.22, 0.55, t));
  c = mix(c, vC1, smoothstep(0.72, 0.95, t) * vBand);
  c *= vShade * mix(mix(0.9, 0.66, vBand), 1.05, t);
  c += vSpec * smoothstep(0.3, 0.9, t);
  gl_FragColor = vec4(c * a, a);
}`;

  const MESH_VS = `
precision highp float;
attribute vec3 aPos; attribute vec3 aNrm; attribute vec4 aCol;
uniform vec2 uRes; uniform vec3 uView;
${DEFORM}
varying vec3 vCol;
void main(){
  vec3 p; vec3 n;
  if (aCol.w < 0.5) { p = bodyDeform(aPos); n = aNrm; }
  else { p = headPos(cheekDeform(aPos)); n = normalize(headDir(aNrm)); }
  vec2 sp = uView.xy + p.xy * uView.z;
  vec2 c = sp / uRes * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
  float diff = max(dot(n, uLight), 0.0);
  vCol = aCol.rgb * (0.45 + 0.6 * diff);
}`;
  const MESH_FS = `
precision mediump float;
varying vec3 vCol;
void main(){ gl_FragColor = vec4(vCol, 1.0); }`;

  const SPRITE_VS = `
precision highp float;
attribute vec2 aPos; attribute vec2 aUV; attribute vec4 aCol;
uniform vec2 uRes;
varying vec2 vUV; varying vec4 vCol;
void main(){ vUV = aUV; vCol = aCol; vec2 c = aPos / uRes * 2.0 - 1.0; gl_Position = vec4(c.x, -c.y, 0.0, 1.0); }`;
  const SPRITE_FS = `
precision mediump float;
uniform sampler2D uTex;
varying vec2 vUV; varying vec4 vCol;
void main(){ gl_FragColor = texture2D(uTex, vUV) * vCol; }`;

  const EYE_VS = `
precision highp float;
attribute vec2 aPos;
uniform vec2 uRes;
varying vec2 vP;
void main(){ vP = aPos; vec2 c = aPos / uRes * 2.0 - 1.0; gl_Position = vec4(c.x, -c.y, 0.0, 1.0); }`;
  const EYE_FS = `
precision highp float;
varying vec2 vP;
uniform vec2 uC; uniform float uR; uniform vec2 uOpen; uniform float uRot;
uniform float uBlink; uniform float uSquint; uniform vec3 uLid; uniform vec2 uHL; uniform float uWet;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec2 d = vP - uC;
  float cs = cos(uRot), sn = sin(uRot);
  vec2 q = vec2(cs * d.x + sn * d.y, -sn * d.x + cs * d.y);
  vec2 e = q / uOpen;
  float r = length(e);
  float aa = 1.2 / uOpen.y;
  // 目の外側：くぼみの影
  float ring = smoothstep(1.45, 1.0, r) * (1.0 - smoothstep(1.0 - aa, 1.0 + aa, r));
  float inside = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
  vec2 sp = d / uR;
  float sr2 = dot(sp, sp);
  vec3 n = vec3(sp, sqrt(max(1.0 - sr2, 0.0)));
  vec3 col = vec3(0.022, 0.018, 0.02);
  col += vec3(0.11, 0.035, 0.03) * smoothstep(-0.1, 0.8, sp.y) * (1.0 - smoothstep(0.5, 1.0, length(sp)));
  float env = smoothstep(0.1, 0.95, sp.y) * (1.0 - smoothstep(0.65, 1.0, length(sp)));
  col += vec3(0.09, 0.1, 0.12) * env;
  // 窓の映り込み
  vec2 h = (sp - uHL) / vec2(0.36, 0.3);
  vec2 hb = abs(h) - vec2(0.55, 0.5);
  float box = length(max(hb, 0.0)) + min(max(hb.x, hb.y), 0.0);
  float win = 1.0 - smoothstep(0.0, 0.22, box);
  float bars = smoothstep(0.035, 0.075, abs(h.x + 0.08)) * smoothstep(0.03, 0.07, abs(h.y - 0.05));
  win *= mix(0.55, 1.0, bars);
  col += vec3(0.96, 0.97, 0.99) * win * 0.92;
  vec2 h2 = (sp - vec2(-uHL.x * 0.55, 0.52)) / 0.1;
  col += vec3(0.6, 0.62, 0.66) * (1.0 - smoothstep(0.4, 1.0, length(h2))) * 0.55;
  vec2 h3 = (sp - uHL * 1.35) / 0.06;
  col += vec3(1.0) * (1.0 - smoothstep(0.3, 1.0, length(h3))) * 0.6;
  col *= mix(1.0, 0.35, smoothstep(0.72, 1.0, r));
  // まぶた
  float lidY = mix(-1.18, 1.05, uBlink) + 0.18 * e.x * e.x;
  float lowY = mix(1.25, 0.25, uSquint) - 0.12 * e.x * e.x;
  float lidA = smoothstep(lidY + 0.05, lidY - 0.05, e.y);
  float lowA = smoothstep(lowY - 0.06, lowY + 0.06, e.y);
  float cover = max(lidA, lowA);
  float strands = 0.88 + 0.12 * hash(floor(vec2(e.x * 18.0, e.y * 5.0)));
  vec3 lidc = uLid * strands * (0.75 + 0.25 * smoothstep(1.0, -0.6, e.y));
  float edgeLine = max(smoothstep(0.09, 0.0, abs(e.y - lidY)) * step(0.02, uBlink), smoothstep(0.09, 0.0, abs(e.y - lowY)) * step(0.02, uSquint));
  col = mix(col, lidc, cover);
  col = mix(col, vec3(0.05, 0.04, 0.04), edgeLine * 0.8 * inside);
  // 下まぶたの潤み
  col += vec3(0.5) * uWet * smoothstep(0.08, 0.0, abs(r - 0.97)) * smoothstep(0.2, 0.7, e.y) * (1.0 - cover);
  float a = inside;
  vec3 outc = col * inside;
  // くぼみの影（目の外のふち）
  float ra = ring * 0.55;
  outc = outc + vec3(0.06, 0.05, 0.045) * ra * (1.0 - inside);
  a = max(a, ra);
  gl_FragColor = vec4(outc, a);
}`;

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      console.error(log, src.split('\n').map((l, i) => i + 1 + ': ' + l).join('\n'));
      throw new Error('shader: ' + log);
    }
    return s;
  }
  function program(gl, vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const info = { p, a: {}, u: {} };
    const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
    for (let i = 0; i < na; i++) {
      const a = gl.getActiveAttrib(p, i);
      info.a[a.name] = gl.getAttribLocation(p, a.name);
    }
    const nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < nu; i++) {
      const u = gl.getActiveUniform(p, i);
      info.u[u.name.replace('[0]', '')] = gl.getUniformLocation(p, u.name);
    }
    return info;
  }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      const opts = { antialias: true, alpha: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
      const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) throw new Error('no webgl');
      this.gl = gl;
      this.inst = gl.getExtension('ANGLE_instanced_arrays');
      if (!this.inst) throw new Error('no instancing');
      this.pStrand = program(gl, STRAND_VS, STRAND_FS);
      this.pMesh = program(gl, MESH_VS, MESH_FS);
      this.pSprite = program(gl, SPRITE_VS, SPRITE_FS);
      this.pEye = program(gl, EYE_VS, EYE_FS);
      // 毛の基本形（帯状の三角形列）
      const SEG = 4;
      const tv = [];
      for (let i = 0; i <= SEG; i++) {
        const t = i / SEG;
        tv.push(t, -1, t, 1);
      }
      this.strandVerts = (SEG + 1) * 2;
      this.tBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tv), gl.STATIC_DRAW);
      // スプライト用
      this.MAXQ = 6000;
      this.sData = new Float32Array(this.MAXQ * 6 * 8);
      this.sCount = 0;
      this.sBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.sData.byteLength, gl.DYNAMIC_DRAW);
      this.eBuf = gl.createBuffer();
      this.curTex = null;
      this.curBlend = 'normal';
      this.uni = {};
      this.view = [0, 0, 1];
      this.res = [1, 1];
      this.time = 0;
      this.touch = [0, 0, 1, 0];
      this.touchDir = [0, 0];
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    setStrands(model) {
      const gl = this.gl;
      this.model = model;
      this.iBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.iBuf);
      gl.bufferData(gl.ARRAY_BUFFER, model.data, gl.STATIC_DRAW);
      this.mBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.mBuf);
      gl.bufferData(gl.ARRAY_BUFFER, model.mesh, gl.STATIC_DRAW);
    }

    texture(canvas, mip) {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (mip) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      return { t, w: canvas.width, h: canvas.height };
    }
    updateTexture(tex, canvas) {
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, tex.t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      tex.w = canvas.width;
      tex.h = canvas.height;
    }

    resize(w, h) {
      this.res = [w, h];
      this.gl.viewport(0, 0, w, h);
    }

    clear(r, g, b) {
      const gl = this.gl;
      gl.clearColor(r, g, b, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    setBlend(mode) {
      if (mode === this.curBlend) return;
      this.flush();
      const gl = this.gl;
      if (mode === 'add') gl.blendFunc(gl.ONE, gl.ONE);
      else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.curBlend = mode;
    }

    // 変形用の共通ユニフォーム
    setDeformUniforms(P) {
      const gl = this.gl,
        U = this.uni,
        u = P.u;
      gl.uniformMatrix4fv(u.uHead, false, U.head);
      gl.uniform4fv(u.uBody, U.body);
      gl.uniform4fv(u.uCheek, U.cheek);
      gl.uniform3fv(u.uArmS0, U.armS0);
      gl.uniform3fv(u.uArmW0, U.armW0);
      gl.uniform3fv(u.uArmS1, U.armS1);
      gl.uniform3fv(u.uArmW1, U.armW1);
      gl.uniform4fv(u.uWhisk, U.whisk);
      gl.uniform3fv(u.uLight, U.light);
      gl.uniform2fv(u.uRes, this.res);
      gl.uniform3fv(u.uView, this.view);
    }

    drawStrands(name, opts = {}) {
      this.flush();
      const b = this.model.batches[name];
      if (!b || !b.count) return;
      const gl = this.gl,
        P = this.pStrand,
        I = this.inst;
      gl.useProgram(P.p);
      this.setDeformUniforms(P);
      gl.uniform1f(P.u.uTime, this.time);
      gl.uniform4fv(P.u.uTouch, opts.noTouch ? [0, 0, 1, 0] : this.touch);
      gl.uniform2fv(P.u.uTouchDir, this.touchDir);
      gl.uniform1f(P.u.uWidthMul, opts.width || 1);
      gl.uniform1f(P.u.uAlphaMul, opts.alpha == null ? 1 : opts.alpha);
      gl.uniform3fv(P.u.uBandCol, H7.MODEL.BAND);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tBuf);
      gl.enableVertexAttribArray(P.a.aT);
      gl.vertexAttribPointer(P.a.aT, 2, gl.FLOAT, false, 0, 0);
      I.vertexAttribDivisorANGLE(P.a.aT, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.iBuf);
      const S = H7.MODEL.STRIDE * 4;
      const base = b.start * S;
      const attrs = [
        ['aRoot', 3, 0],
        ['aDir', 3, 3],
        ['aNrm', 3, 6],
        ['aPar', 4, 9],
        ['aC0', 4, 13],
        ['aC1', 4, 17],
        ['aMisc', 4, 21],
      ];
      for (const [n, sz, o] of attrs) {
        const loc = P.a[n];
        if (loc == null || loc < 0) continue;
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, sz, gl.FLOAT, false, S, base + o * 4);
        I.vertexAttribDivisorANGLE(loc, 1);
      }
      I.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, this.strandVerts, b.count);
      for (const [n] of attrs) {
        const loc = P.a[n];
        if (loc == null || loc < 0) continue;
        I.vertexAttribDivisorANGLE(loc, 0);
        gl.disableVertexAttribArray(loc);
      }
      gl.disableVertexAttribArray(P.a.aT);
    }

    drawMesh(name) {
      this.flush();
      const b = this.model.meshBatches[name];
      const gl = this.gl,
        P = this.pMesh;
      gl.useProgram(P.p);
      this.setDeformUniforms(P);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.mBuf);
      const S = 40;
      gl.enableVertexAttribArray(P.a.aPos);
      gl.vertexAttribPointer(P.a.aPos, 3, gl.FLOAT, false, S, 0);
      gl.enableVertexAttribArray(P.a.aNrm);
      gl.vertexAttribPointer(P.a.aNrm, 3, gl.FLOAT, false, S, 12);
      gl.enableVertexAttribArray(P.a.aCol);
      gl.vertexAttribPointer(P.a.aCol, 4, gl.FLOAT, false, S, 24);
      gl.drawArrays(gl.TRIANGLES, b.start, b.count);
      gl.disableVertexAttribArray(P.a.aPos);
      gl.disableVertexAttribArray(P.a.aNrm);
      gl.disableVertexAttribArray(P.a.aCol);
    }

    // スプライト（アフィン）：中心 (cx,cy)、横軸ベクトル (ax,ay)、縦軸ベクトル (bx,by)（いずれも半分の長さ）
    sprite(tex, fr, cx, cy, ax, ay, bx, by, a = 1, tint) {
      const x0 = cx - ax - bx,
        y0 = cy - ay - by;
      const x1 = cx + ax - bx,
        y1 = cy + ay - by;
      const x2 = cx - ax + bx,
        y2 = cy - ay + by;
      const x3 = cx + ax + bx,
        y3 = cy + ay + by;
      this.quad(tex, fr, x0, y0, x1, y1, x2, y2, x3, y3, a, tint);
    }
    // 回転＋拡大のスプライト
    spriteRS(tex, fr, cx, cy, w, h, rot, a = 1, tint, flipX) {
      const c = Math.cos(rot),
        s = Math.sin(rot);
      const hw = (w / 2) * (flipX ? -1 : 1),
        hh = h / 2;
      this.sprite(tex, fr, cx, cy, c * hw, s * hw, -s * hh, c * hh, a, tint);
    }
    quad(tex, fr, x0, y0, x1, y1, x2, y2, x3, y3, a = 1, tint) {
      if (a <= 0.002) return;
      if (tex !== this.curTex) {
        this.flush();
        this.curTex = tex;
      }
      if (this.sCount >= this.MAXQ) this.flush();
      const u0 = fr.x / tex.w,
        v0 = fr.y / tex.h,
        u1 = (fr.x + fr.w) / tex.w,
        v1 = (fr.y + fr.h) / tex.h;
      const r = tint ? tint[0] * a : a,
        g = tint ? tint[1] * a : a,
        b = tint ? tint[2] * a : a;
      const d = this.sData;
      let o = this.sCount * 48;
      const V = (x, y, u, v) => {
        d[o++] = x;
        d[o++] = y;
        d[o++] = u;
        d[o++] = v;
        d[o++] = r;
        d[o++] = g;
        d[o++] = b;
        d[o++] = a;
      };
      V(x0, y0, u0, v0);
      V(x1, y1, u1, v0);
      V(x2, y2, u0, v1);
      V(x1, y1, u1, v0);
      V(x3, y3, u1, v1);
      V(x2, y2, u0, v1);
      this.sCount++;
    }
    flush() {
      if (!this.sCount) return;
      const gl = this.gl,
        P = this.pSprite;
      gl.useProgram(P.p);
      gl.uniform2fv(P.u.uRes, this.res);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.curTex.t);
      gl.uniform1i(P.u.uTex, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.sData.subarray(0, this.sCount * 48));
      gl.enableVertexAttribArray(P.a.aPos);
      gl.vertexAttribPointer(P.a.aPos, 2, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(P.a.aUV);
      gl.vertexAttribPointer(P.a.aUV, 2, gl.FLOAT, false, 32, 8);
      gl.enableVertexAttribArray(P.a.aCol);
      gl.vertexAttribPointer(P.a.aCol, 4, gl.FLOAT, false, 32, 16);
      gl.drawArrays(gl.TRIANGLES, 0, this.sCount * 6);
      gl.disableVertexAttribArray(P.a.aPos);
      gl.disableVertexAttribArray(P.a.aUV);
      gl.disableVertexAttribArray(P.a.aCol);
      this.sCount = 0;
    }

    eye(E) {
      this.flush();
      const gl = this.gl,
        P = this.pEye;
      gl.useProgram(P.p);
      const R = Math.max(E.open[0], E.open[1]) * 1.55;
      const x0 = E.c[0] - R,
        x1 = E.c[0] + R,
        y0 = E.c[1] - R,
        y1 = E.c[1] + R;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.eBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([x0, y0, x1, y0, x0, y1, x1, y0, x1, y1, x0, y1]), gl.STREAM_DRAW);
      gl.enableVertexAttribArray(P.a.aPos);
      gl.vertexAttribPointer(P.a.aPos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2fv(P.u.uRes, this.res);
      gl.uniform2fv(P.u.uC, E.c);
      gl.uniform1f(P.u.uR, E.r);
      gl.uniform2fv(P.u.uOpen, E.open);
      gl.uniform1f(P.u.uRot, E.rot);
      gl.uniform1f(P.u.uBlink, E.blink);
      gl.uniform1f(P.u.uSquint, E.squint);
      gl.uniform3fv(P.u.uLid, E.lid);
      gl.uniform2fv(P.u.uHL, E.hl);
      gl.uniform1f(P.u.uWet, E.wet);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disableVertexAttribArray(P.a.aPos);
    }
  }
  H7.Renderer = Renderer;
})();
