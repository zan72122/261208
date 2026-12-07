/*
 * ジャンガリアンハムスター（ノーマルカラー）の 3D 毛並みレンダラー（WebGL1）
 * - 体は「しっぽ→鼻先」方向の断面をつないだ曲面
 * - 毛は 1 本ずつ帯状のポリゴンで描く（根元は体表、ふわふわ度で長さと立ち具合が変わる）
 * - 目・耳・鼻・手足は小さなメッシュ
 * 単位はすべて cm。X=前（鼻の方向）, Y=上, Z=手前（画面のこちら側）
 */
(function (global) {
  'use strict';

  // ------------------------------------------------------------ 小さな数学
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function mulberry(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function v3(x, y, z) { return [x, y, z]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function scl(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function norm(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

  // 3x3 行列（行優先の配列 9 個）とアフィン変換 {R, T}
  function m3mul(a, b) {
    var r = new Array(9);
    for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) {
      r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    }
    return r;
  }
  function m3v(m, v) {
    return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  }
  function rotX(a) { var c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; }
  function rotY(a) { var c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 1, 0, s, 0, c]; }
  function rotZ(a) { var c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
  function diag(x, y, z) { return [x, 0, 0, 0, y, 0, 0, 0, z]; }
  var I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  function aff(R, T) { return { R: R, T: T || [0, 0, 0] }; }
  function affAbout(R, pivot) { return aff(R, sub(pivot, m3v(R, pivot))); }
  function affMul(A, B) { return aff(m3mul(A.R, B.R), add(m3v(A.R, B.T), A.T)); }
  function affP(A, p) { return add(m3v(A.R, p), A.T); }
  // GLSL の mat3 は列優先
  function glm3(m) { return new Float32Array([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]); }
  function basisMat(xa, ya, za) { return [xa[0], ya[0], za[0], xa[1], ya[1], za[1], xa[2], ya[2], za[2]]; }

  // ------------------------------------------------------------ 体の形
  var XM = 0.1, HL = 3.9;
  var KT = [-1, -0.8, -0.5, -0.2, 0.1, 0.35, 0.55, 0.75, 0.9, 1];
  var KH = [2.3, 2.3, 2.25, 2.2, 2.1, 1.92, 1.74, 1.5, 1.22, 1.05];
  var KC = [1.8, 2.15, 2.3, 2.3, 2.28, 2.27, 2.22, 2.05, 1.9, 1.82];
  var KW = [1.12, 1.18, 1.22, 1.22, 1.16, 1.06, 1.0, 0.96, 0.86, 0.74];
  function spline(K, V, t) {
    var n = K.length;
    if (t <= K[0]) return V[0];
    if (t >= K[n - 1]) return V[n - 1];
    var i = 0;
    while (i < n - 2 && t > K[i + 1]) i++;
    var u = (t - K[i]) / (K[i + 1] - K[i]);
    var p0 = V[Math.max(i - 1, 0)], p1 = V[i], p2 = V[i + 1], p3 = V[Math.min(i + 2, n - 1)];
    var u2 = u * u, u3 = u2 * u;
    return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
  }
  function env(t) { var pw = t > 0 ? 3.0 : 2.6; var a = Math.pow(Math.abs(t), pw); return Math.pow(Math.max(0, 1 - a), 1 / pw); }
  function xOf(t) { return XM + t * HL; }
  function centerY(t) { return spline(KT, KC, t); }
  // 旧寸法(全長8.7cm)基準の x に換算（しきい値をまとめて扱うため）
  function xo(x) { return 0.15 + 4.35 * (x - XM) / HL; }
  function headW(x) { return smooth(0.5, 2.6, xo(x)); }
  var NOSE_P = null;
  function noseP() { if (!NOSE_P) NOSE_P = [xOf(1) - 0.05, centerY(1) + 0.1, 0]; return NOSE_P; }

  function surf(t, ph) {
    var x = xOf(t);
    var h = spline(KT, KH, t) * env(t);
    var c = spline(KT, KC, t);
    var wr = spline(KT, KW, t);
    // ほっぺ袋のふくらみ
    var cheek = Math.exp(-Math.pow((t - 0.6) / 0.13, 2)) * 0.16 * clamp(-Math.cos(ph) + 0.35, 0, 1.2);
    var w = h * (wr + cheek);
    var cp = Math.cos(ph), sp = Math.sin(ph);
    var y;
    if (cp >= 0) y = c + h * cp;
    else {
      var ex = lerp(0.62, 0.95, smooth(0.2, 0.7, t));
      y = c - h * Math.pow(-cp, ex);
    }
    return [x, y, w * sp];
  }
  function surfN(t, ph) {
    var e = 1e-3;
    var p = surf(t, ph);
    var dt = sub(surf(Math.min(t + e, 1), ph), surf(Math.max(t - e, -1), ph));
    var dp = sub(surf(t, ph + e), surf(t, ph - e));
    var n = norm(cross(dp, dt));
    var c = [p[0], centerY(t), 0];
    if (dot(n, sub(p, c)) < 0) n = scl(n, -1);
    // 両端（お尻・鼻先）は軸方向へ
    if (!isFinite(n[0])) n = t > 0 ? [1, 0, 0] : [-1, 0, 0];
    return n;
  }

  // 目・耳・鼻の位置
  var EYE_T = 0.60, EYE_PH = 0.98;
  var EAR_T = 0.34, EAR_PH = 0.60;
  function eyeFrame(side) {
    var ph = EYE_PH * side;
    var p = surf(EYE_T, ph), n = surfN(EYE_T, ph);
    return { p: p, n: n };
  }

  // ------------------------------------------------------------ 毛色（ノーマル：灰褐色＋背中の黒いすじ＋白いお腹）
  function C(r, g, b) { return [r / 255, g / 255, b / 255]; }
  var COL = {
    stripeA: C(58, 46, 38), stripeB: C(46, 36, 30),
    backA: C(122, 112, 102), backB: C(176, 158, 134),
    darkTipB: C(96, 86, 76),
    silverB: C(212, 208, 200),
    edgeA: C(96, 86, 78), edgeB: C(122, 110, 98),
    bellyA: C(232, 228, 222), bellyB: C(255, 253, 250),
    snoutA: C(160, 146, 132), snoutB: C(204, 190, 172),
    ringA: C(70, 60, 54), ringB: C(98, 86, 76)
  };
  function bump(x, c, w) { return Math.exp(-Math.pow((x - c) / w, 2)); }
  function boundaryAngle(x) {
    // 白いお腹が脇へせり上がる3つのアーチ（後ろ足・胴・前足）
    var a = 1.86 - 0.24 * (bump(x, -2.75, 0.55) + bump(x, -0.35, 0.6) + bump(x, 1.75, 0.5));
    // 顔：ほほは目の下まで白
    a = lerp(a, 1.42, smooth(2.0, 2.9, x));
    a = lerp(a, 1.55, smooth(3.6, 4.3, x));
    return a;
  }
  function furColor(t, ph, p, rnd, eyeDist) {
    var x = xo(p[0]);
    var a = Math.abs(ph);
    var h = spline(KT, KH, t) * env(t);
    var arc = a * h * 1.12;
    var aB = boundaryAngle(x);
    var A, B;
    if (a > aB) {
      A = COL.bellyA; B = COL.bellyB;
    } else {
      A = COL.backA; B = COL.backB;
      var rr = rnd();
      if (rr < 0.16) B = COL.darkTipB;
      else if (rr < 0.22) B = COL.silverB;
      // 境目の少し濃い帯
      var ed = smooth(aB - 0.28, aB - 0.02, a);
      A = mixc(A, COL.edgeA, ed * 0.8); B = mixc(B, COL.edgeB, ed * 0.8);
      // 背中のすじ
      var sw = 0.26 * smooth(-4.1, -3.2, x) * (1 - smooth(2.4, 3.3, x)) + 0.02;
      var st = 1 - smooth(sw * 0.6, sw * 1.25, arc);
      if (x < -3.9 || x > 3.4) st = 0;
      A = mixc(A, COL.stripeA, st); B = mixc(B, COL.stripeB, st);
      // 鼻すじは明るめ
      var sn = smooth(3.5, 4.2, x);
      A = mixc(A, COL.snoutA, sn); B = mixc(B, COL.snoutB, sn);
    }
    // 目のまわりの濃い輪
    var ring = 1 - smooth(0.42, 0.62, eyeDist);
    A = mixc(A, COL.ringA, ring * 0.85); B = mixc(B, COL.ringB, ring * 0.85);
    var k = 0.94 + rnd() * 0.12;
    return [scl(A, k), scl(B, k)];
  }
  function mixc(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

  // ------------------------------------------------------------ シェーダ
  var VS_COMMON = [
    'precision highp float;',
    'uniform mat3 uHR; uniform vec3 uHT;',
    'uniform mat3 uBR; uniform vec3 uBT;',
    'uniform float uBreath;',
    'uniform vec2 uStretch;',
    'uniform vec4 uProj;',
    'uniform vec4 uSoft;',   // x: つぶれる高さ(cm), y,z: 体の中心(x,z), w: 下側の横への広がり
    'vec3 softW(vec3 w){',
    '  float h = uSoft.x;',
    '  if (h < 0.001) return w;',
    '  float y = w.y;',
    '  w.y = y - 0.62 * h * smoothstep(-0.2 * h, 1.6 * h, y);',
    '  float spread = h * (uSoft.w * (1.0 - smoothstep(0.0, 2.4 * h, y)) + 0.06);',
    '  w.xz += (w.xz - uSoft.yz) * spread;',
    '  return w;',
    '}',
    'vec3 dP(vec3 p, float hw, float cy){',
    '  float bw = 1.0 - hw;',
    '  p.y = cy + (p.y - cy) * (1.0 + uBreath * bw);',
    '  p.z *= 1.0 + uBreath * bw * 1.3;',
    '  p.x *= uStretch.x; p.y *= uStretch.y;',
    '  vec3 ph = uHR * p + uHT;',
    '  p = mix(p, ph, hw);',
    '  return softW(uBR * p + uBT);',
    '}',
    'vec3 dV(vec3 v, float hw){',
    '  vec3 vh = uHR * v;',
    '  return uBR * mix(v, vh, hw);',
    '}',
    'vec4 proj(vec3 w){ return vec4(uProj.z + w.x * uProj.x, uProj.w + w.y * uProj.y, -w.z * 0.05, 1.0); }'
  ].join('\n');

  var VS_BODY = VS_COMMON + '\n' + [
    'attribute vec3 aPos; attribute vec3 aNrm; attribute vec3 aCol; attribute vec2 aHC;',
    'uniform float uInset;',
    'varying vec3 vN; varying vec3 vCol; varying vec3 vW;',
    'void main(){',
    '  vec3 p = aPos - aNrm * uInset;',
    '  vec3 w = dP(p, aHC.x, aHC.y);',
    '  vN = normalize(dV(aNrm, aHC.x)); vCol = aCol; vW = w;',
    '  gl_Position = proj(w);',
    '}'
  ].join('\n');

  var VS_MESH = VS_COMMON + '\n' + [
    'attribute vec3 aPos; attribute vec3 aNrm; attribute vec3 aCol;',
    'uniform mat3 uMR; uniform vec3 uMT; uniform float uHW; uniform float uCY;',
    'varying vec3 vN; varying vec3 vCol; varying vec3 vW;',
    'void main(){',
    '  vec3 p = uMR * aPos + uMT;',
    '  vec3 w = dP(p, uHW, uCY);',
    '  vN = normalize(dV(uMR * aNrm, uHW)); vCol = aCol; vW = w;',
    '  gl_Position = proj(w);',
    '}'
  ].join('\n');

  var FS_SOLID = [
    'precision mediump float;',
    'varying vec3 vN; varying vec3 vCol; varying vec3 vW;',
    'uniform vec3 uL; uniform float uGround; uniform vec4 uMat; uniform vec3 uBack; uniform float uDark;',
    'void main(){',
    '  vec3 n = normalize(vN);',
    '  vec3 col = vCol;',
    '  if (uMat.w > 0.5 && !gl_FrontFacing) { col = uBack; n = -n; }',
    '  float ndl = max(dot(n, uL), 0.0);',
    '  float gao = mix(0.72, 1.0, smoothstep(0.0, 1.4, vW.y - uGround));',
    '  vec3 V = vec3(0.0, 0.0, 1.0);',
    '  vec3 c;',
    '  if (uMat.z > 0.5) {',
    '    vec3 r = reflect(-V, n);',
    '    float w1 = smoothstep(0.905, 0.94, dot(r, normalize(vec3(-0.45, 0.55, 0.70))));',
    '    float w1b = smoothstep(0.80, 0.94, dot(r, normalize(vec3(-0.45, 0.55, 0.70))));',
    '    float w2 = smoothstep(0.972, 0.99, dot(r, normalize(vec3(0.40, -0.10, 0.91))));',
    '    float fres = pow(1.0 - clamp(n.z, 0.0, 1.0), 2.5);',
    '    float bowl = smoothstep(-0.2, 0.9, dot(n, normalize(vec3(0.3, -0.5, 0.8))));',
    '    c = col * (0.6 + 0.4 * ndl) + vec3(0.16, 0.10, 0.08) * bowl * 0.6',
    '      + vec3(0.95, 0.97, 1.0) * w1 * 0.95 + vec3(0.5) * w1b * 0.12 + vec3(1.0) * w2 * 0.55 + vec3(0.20, 0.18, 0.17) * fres;',
    '  } else {',
    '    float diff = mix(0.72, 0.95, 0.5 + 0.5 * n.y) * 0.62 + 0.5 * ndl;',
    '    vec3 H = normalize(uL + V);',
    '    float sp = pow(max(dot(n, H), 0.0), uMat.y) * uMat.x;',
    '    float rim = pow(1.0 - abs(n.z), 3.0) * 0.12;',
    '    c = col * diff * gao * uDark + sp + rim;',
    '  }',
    '  gl_FragColor = vec4(c, 1.0);',
    '}'
  ].join('\n');

  var FUR_HEAD = [
    'attribute vec3 aRoot; attribute vec3 aNrm; attribute vec3 aFlow;',
    'attribute vec4 aP;',      // len, liftBase, fluffResp, width(cm)
    'attribute vec4 aR;',      // rnd1, rnd2, headW, centerY
    'attribute vec3 aColA; attribute vec3 aColB;',
    'attribute vec2 aSeg;',    // s, side
    'attribute vec3 aClump;',
    'uniform float uLenMul, uLift, uClump, uWidthMul, uGrav, uGround, uWhisker, uDust, uSheen, uTime, uSniff, uPpc, uCurl, uUnder, uGlow, uAir;',
    'vec3 gBend; vec3 gFlow;',
    'uniform vec3 uShake;',
    'uniform vec4 uPet; uniform vec2 uPetP;',
    'uniform vec3 uL; uniform vec2 uPx;',
    'varying vec3 vCol; varying float vA;',
    'vec3 strandP(float s, vec3 root, vec3 dir, vec3 nW, float L, vec3 clW, float lift){',
    '  vec3 p = root + dir * (L * s);',
    '  p.y -= uGrav * L * s * s * (1.0 - lift * 0.55);',
    '  p += clW * (s * s) * uClump;',
    '  float cu = 0.06 + uCurl * (0.22 + uUnder * 0.14);',
    '  p += nW * sin(s * 3.0 + aR.x * 6.283) * cu * L * aR.y;',
    '  vec3 sd2 = normalize(cross(nW, dir) + vec3(1e-4));',
    '  p += sd2 * sin(s * 4.0 + aR.y * 6.283) * uCurl * 0.11 * L * (aR.x - 0.5) * 2.0;',
    '  p += gBend * (s * s * 0.5) * L * (0.22 + uCurl * 0.95);',
    '  p += gFlow * (s * s) * L * uCurl * (0.28 + 0.3 * aR.x) * (1.0 - uUnder * 0.6);',
    '  p += nW * sin(s * 7.5 + aR.y * 6.283) * uCurl * 0.045 * L + sd2 * cos(s * 6.5 + aR.x * 6.283) * uCurl * 0.05 * L;',
    '  p += uShake * (s * s) * L * (0.6 + aR.y);',
    '  p += vec3(sin(uTime * 1.3 + aR.x * 6.283 + root.x * 0.7), 0.4 * sin(uTime * 1.7 + aR.y * 6.283), cos(uTime * 1.1 + aR.y * 6.283 + root.y)) * uAir * 0.05 * L * s * s;',
    '  vec2 dd = p.xy - uPet.xy;',
    '  float pw = uPetP.y * exp(-dot(dd, dd) / (uPetP.x * uPetP.x)) * s;',
    '  p.xy += uPet.zw * pw;',
    '  if (p.y < uGround) p.y = uGround + (p.y - uGround) * 0.12;',
    '  return p;',
    '}',
    'void setup(out float L, out float lift, out vec3 root, out vec3 dir, out vec3 nW, out vec3 clW){',
    '  float hw = aR.z; float cy = aR.w;',
    '  float resp = aP.z;',
    '  L = aP.x * mix(1.0, uLenMul, resp) * (1.0 + uUnder * 0.75 * uCurl) * (1.0 - (1.0 - uUnder) * 0.2 * uCurl);',
    '  lift = clamp(aP.y + uLift * resp * (1.0 + uUnder * 0.3), 0.0, mix(mix(0.92, 0.6, uCurl), 0.92, uUnder));',
    '  vec3 dirL;',
    '  if (uWhisker > 0.5) {',
    '    L = aP.x; lift = 0.0;',
    '    dirL = normalize(aFlow + vec3(0.0, sin(uTime * 23.0 + aR.x * 6.0) * 0.06 * uSniff, 0.0));',
    '  } else {',
    '    vec3 sd = normalize(cross(aNrm, aFlow));',
    '    vec3 f = normalize(aFlow + sd * (aR.x - 0.5) * (0.8 + uCurl * 0.8));',
    '    dirL = normalize(f * (1.0 - lift) + aNrm * lift + sd * (aR.y - 0.5) * uCurl * 0.6);',
    '  }',
    '  root = dP(aRoot, hw, cy);',
    '  dir = normalize(dV(dirL, hw));',
    '  nW = normalize(dV(aNrm, hw));',
    '  clW = dV(aClump, hw);',
    '  vec3 sdW = normalize(cross(nW, dir) + vec3(1e-4, 0.0, 0.0));',
    '  gBend = sdW * (aR.x - 0.5) * 2.0 + nW * (aR.y - 0.5) * 1.2;',
    '  gFlow = normalize(dV(aFlow, hw));',
    '}',
  ].join('\n');

  var VS_FUR = VS_COMMON + '\n' + FUR_HEAD + '\n' + [
    'void main(){',
    '  float L; float lift; vec3 root; vec3 dir; vec3 nW; vec3 clW;',
    '  setup(L, lift, root, dir, nW, clW);',
    '  float resp = aP.z;',
    '  float s = aSeg.x;',
    '  vec3 p = strandP(s, root, dir, nW, L, clW, lift);',
    '  float s2 = s < 0.9 ? s + 0.1 : s - 0.1;',
    '  vec3 q = strandP(s2, root, dir, nW, L, clW, lift);',
    '  vec4 c1 = proj(p); vec4 c2 = proj(q);',
    '  vec2 d = (c2.xy - c1.xy) / uPx; if (s >= 0.9) d = -d;',
    '  vec2 nn = normalize(vec2(-d.y, d.x) + vec2(1e-5, 0.0));',
    '  float wpx = aP.w * min(uPpc, 54.0) * uWidthMul * mix(1.0, 0.22, s);',
    '  wpx = max(wpx, 0.9);',
    '  c1.xy += nn * uPx * (aSeg.y * 0.5 * wpx);',
    '  c1.z -= 0.002;',
    '  gl_Position = c1;',
    '  vec3 T = normalize(q - p) * (s < 0.9 ? 1.0 : -1.0);',
    '  float ndl = max(dot(nW, uL), 0.0);',
    '  float tl = dot(T, uL); float kk = sqrt(max(1.0 - tl * tl, 0.0));',
    '  float hemi = mix(0.74, 0.97, 0.5 + 0.5 * nW.y);',
    '  float diff = hemi * 0.7 + 0.5 * mix(ndl, kk * 0.85, 0.3);',
    '  vec3 H = normalize(uL + vec3(0.0, 0.0, 1.0));',
    '  float th = dot(T, H); float sp = pow(sqrt(max(1.0 - th * th, 0.0)), 50.0) * (0.05 + 0.22 * uSheen) * ndl;',
    '  float ao = mix(mix(0.7, 0.86, uCurl), 1.0, smoothstep(0.0, 0.8, s));',
    '  diff = mix(diff, 0.93, 0.3 * uCurl);',
    '  float gao = mix(0.74, 1.0, smoothstep(0.0, 1.4, p.y - uGround));',
    '  float rim = pow(1.0 - abs(nW.z), 3.0) * 0.16 * s;',
    '  vec3 col = mix(aColA, aColB, smoothstep(0.1, 0.95, s));',
    '  col = mix(col, mix(aColA, aColB, 0.6) * 0.55 + vec3(0.4, 0.38, 0.35), uCurl * mix(0.7, 0.55, uUnder) * smoothstep(0.08, 0.8, s));',
    '  col = mix(col, vec3(0.88, 0.82, 0.71), uDust * s * s * 0.65 * resp);',
    '  if (uWhisker > 0.5) { diff = 0.85 + 0.15 * ndl; ao = 1.0; gao = 1.0; }',
    '  vCol = (col * diff * ao * gao + sp + rim * vec3(1.0, 0.97, 0.92)) * (1.0 + 0.1 * uCurl);',
    '  float tipG = smoothstep(0.4, 1.0, s) * (uWhisker > 0.5 ? 0.0 : 1.0);',
    '  float facing = smoothstep(-0.35, 0.85, dot(nW, uL));',
    '  float sil = pow(1.0 - abs(nW.z), 1.5);',
    '  float glow = uGlow * tipG * (0.25 + 0.75 * facing) * (0.22 + 1.15 * sil);',
    '  float tw = pow(0.5 + 0.5 * sin(uTime * (1.2 + aR.x * 2.2) + aR.y * 40.0), 26.0) * step(0.45, aR.x) * (0.3 + 0.7 * facing);',
    '  vCol += vec3(1.0, 0.95, 0.83) * (glow * 0.85 + tw * uGlow * tipG * 1.5);',
    '  vA = (1.0 - smoothstep(mix(0.62, 0.3, uCurl), 1.0, s) * 0.98) * (uWhisker > 0.5 ? 0.75 : 1.0);',
    '  if (uUnder > 0.5) vA = 1.0 - smoothstep(mix(0.35, 0.2, uCurl), 1.0, s) * 0.95;',
    '  else if (uWhisker < 0.5) vA *= (1.0 - 0.45 * uCurl * smoothstep(0.15, 0.6, s)) * (1.0 - 0.42 * uCurl);',
    '  if (uWhisker < 0.5) vA = max(vA, (glow * 0.55 + tw * uGlow * tipG) * (1.0 - smoothstep(0.9, 1.0, s)) * 0.65);',
    '}'
  ].join('\n');


  // 毛にからんだ砂粒：毛と同じ曲がり方で、毛の途中にのる小さな粒
  var VS_GRAIN = VS_COMMON + '\n' + FUR_HEAD + '\n' + [
    'attribute vec3 aG;',      // 毛のどこにのるか(s), 大きさ(cm), 出てくる順番(0..1)
    'attribute vec2 aCorner;',
    'uniform float uGrit;',
    'varying vec2 vUV;',
    'void main(){',
    '  float L; float lift; vec3 root; vec3 dir; vec3 nW; vec3 clW;',
    '  setup(L, lift, root, dir, nW, clW);',
    '  vec3 p = strandP(aG.x, root, dir, nW, L, clW, lift) + nW * 0.03;',
    '  float vis = smoothstep(aG.z, aG.z + 0.05, uGrit);',
    '  vec4 c = proj(p);',
    '  float r = max(aG.y * min(uPpc, 70.0), 1.7) * 0.5 * vis;',
    '  c.xy += aCorner * uPx * r;',
    '  c.z -= 0.006;',
    '  gl_Position = c;',
    '  float ndl = max(dot(nW, uL), 0.0);',
    '  float gao = mix(0.72, 1.0, smoothstep(0.0, 1.4, p.y - uGround));',
    '  vCol = aColA * (0.7 + 0.42 * ndl) * gao;',
    '  vA = vis;',
    '  vUV = aCorner;',
    '}'
  ].join('\n');

  var FS_GRAIN = [
    'precision mediump float;',
    'varying vec3 vCol; varying float vA; varying vec2 vUV;',
    'void main(){',
    '  float r2 = dot(vUV, vUV);',
    '  if (r2 > 1.0 || vA < 0.05) discard;',
    '  float hi = smoothstep(0.5, 0.0, length(vUV - vec2(-0.35, 0.35)));',
    '  gl_FragColor = vec4(vCol * (1.0 - 0.3 * r2) + vec3(0.16, 0.14, 0.1) * hi, 1.0);',
    '}'
  ].join('\n');

  var FS_FUR = [
    'precision mediump float;',
    'varying vec3 vCol; varying float vA;',
    'uniform float uPass;',
    'void main(){',
    '  if (uPass > 1.5) { gl_FragColor = vec4(vCol, vA); }',
    '  else if (uPass < 0.5) { if (vA < 0.55) discard; gl_FragColor = vec4(vCol, 1.0); }',
    '  else { if (vA >= 0.55) discard; gl_FragColor = vec4(vCol, vA); }',
    '}'
  ].join('\n');

  function compile(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error('shader: ' + gl.getShaderInfoLog(s) + '\n' + src);
    }
    return s;
  }
  function program(gl, vs, fs) {
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    var info = { p: p, a: {}, u: {} };
    var na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
    for (var i = 0; i < na; i++) { var a = gl.getActiveAttrib(p, i); info.a[a.name] = gl.getAttribLocation(p, a.name); }
    var nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var j = 0; j < nu; j++) { var u = gl.getActiveUniform(p, j); info.u[u.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, u.name); }
    return info;
  }

  // ------------------------------------------------------------ メッシュ生成
  function MeshBuilder() { this.pos = []; this.nrm = []; this.col = []; this.idx = []; }
  MeshBuilder.prototype.ellipsoid = function (c, r, col, nu, nv, R) {
    nu = nu || 16; nv = nv || 12; R = R || I3;
    var base = this.pos.length / 3;
    for (var j = 0; j <= nv; j++) {
      var th = j / nv * Math.PI;
      for (var i = 0; i <= nu; i++) {
        var ph = i / nu * Math.PI * 2;
        var n0 = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
        var p = m3v(R, [n0[0] * r[0], n0[1] * r[1], n0[2] * r[2]]);
        var n = norm(m3v(R, [n0[0] / r[0], n0[1] / r[1], n0[2] / r[2]]));
        this.pos.push(p[0] + c[0], p[1] + c[1], p[2] + c[2]);
        this.nrm.push(n[0], n[1], n[2]);
        var cc = typeof col === 'function' ? col(n0) : col;
        this.col.push(cc[0], cc[1], cc[2]);
      }
    }
    for (var jj = 0; jj < nv; jj++) for (var ii = 0; ii < nu; ii++) {
      var a = base + jj * (nu + 1) + ii, b = a + nu + 1;
      this.idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    return this;
  };
  MeshBuilder.prototype.upload = function (gl) {
    var m = { n: this.idx.length };
    m.pos = buf(gl, new Float32Array(this.pos));
    m.nrm = buf(gl, new Float32Array(this.nrm));
    m.col = buf(gl, new Float32Array(this.col));
    m.idx = ibuf(gl, new Uint16Array(this.idx));
    return m;
  };
  function buf(gl, data) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; }
  function ibuf(gl, data) { var b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; }

  // ------------------------------------------------------------ レンダラー本体
  function HamsterRenderer(opts) {
    opts = opts || {};
    this.canvas = document.createElement('canvas');
    this.canvas.width = 4; this.canvas.height = 4;
    var attrs = { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, preserveDrawingBuffer: false };
    var gl = this.canvas.getContext('webgl', attrs) || this.canvas.getContext('experimental-webgl', attrs);
    if (!gl) throw new Error('webgl unavailable');
    this.gl = gl;
    this.uintIdx = !!gl.getExtension('OES_element_index_uint');
    this.rnd = mulberry(opts.seed || 4242);
    this.nStrands = opts.strands || (this.uintIdx ? 13000 : 4000);
    this.nUnder = opts.under || (this.uintIdx ? 9000 : 2400);
    this.progBody = program(gl, VS_BODY, FS_SOLID);
    this.progMesh = program(gl, VS_MESH, FS_SOLID);
    this.progFur = program(gl, VS_FUR, FS_FUR);
    this.progGrain = program(gl, VS_GRAIN, FS_GRAIN);
    this._buildBody();
    this._buildFur();
    this._buildParts();
    this._buildHull();
    this.time = 0;
    this.strandFrac = 1;
  }

  HamsterRenderer.prototype._buildBody = function () {
    var gl = this.gl;
    var NT = 72, NP = 56;
    var pos = [], nrm = [], col = [], hc = [], idx = [];
    var rnd = mulberry(99);
    var eyeL = eyeFrame(1).p, eyeR = eyeFrame(-1).p;
    for (var j = 0; j <= NT; j++) {
      var t = -1 + 2 * j / NT;
      t = clamp(t, -0.999, 0.999);
      for (var i = 0; i <= NP; i++) {
        var ph = -Math.PI + 2 * Math.PI * i / NP;
        var p = surf(t, ph), n = surfN(t, ph);
        pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]);
        var ed = Math.min(len(sub(p, eyeL)), len(sub(p, eyeR)));
        var fc = furColor(t, ph, p, rnd, ed);
        var cc = mixc(fc[0], fc[1], 0.35);
        col.push(cc[0], cc[1], cc[2]);
        hc.push(headW(p[0]), centerY(t));
      }
    }
    for (var jj = 0; jj < NT; jj++) for (var ii = 0; ii < NP; ii++) {
      var a = jj * (NP + 1) + ii, b = a + NP + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    this.body = {
      pos: buf(gl, new Float32Array(pos)), nrm: buf(gl, new Float32Array(nrm)),
      col: buf(gl, new Float32Array(col)), hc: buf(gl, new Float32Array(hc)),
      idx: ibuf(gl, new Uint16Array(idx)), n: idx.length
    };
  };

  HamsterRenderer.prototype._sampleRoots = function (N, rnd) {
    // 面積に比例してランダムに毛の根元を置く
    var GT = 180, GP = 120;
    var cdf = new Float64Array(GT * GP), acc = 0;
    var dt = 2 / GT, dph = 2 * Math.PI / GP;
    for (var j = 0; j < GT; j++) {
      var t = -1 + (j + 0.5) * dt;
      for (var i = 0; i < GP; i++) {
        var ph = -Math.PI + (i + 0.5) * dph;
        var a = surf(t + dt * 0.5, ph), b = surf(t - dt * 0.5, ph);
        var c = surf(t, ph + dph * 0.5), d = surf(t, ph - dph * 0.5);
        var area = len(cross(sub(a, b), sub(c, d)));
        acc += area; cdf[j * GP + i] = acc;
      }
    }
    var out = [];
    for (var k = 0; k < N; k++) {
      var r = rnd() * acc;
      var lo = 0, hi = cdf.length - 1;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (cdf[mid] < r) lo = mid + 1; else hi = mid; }
      var jj = Math.floor(lo / GP), ii = lo % GP;
      out.push([clamp(-1 + (jj + rnd()) * dt, -0.995, 0.995), -Math.PI + (ii + rnd()) * dph]);
    }
    return out;
  };

  HamsterRenderer.prototype._buildFur = function () {
    var gl = this.gl, rnd = this.rnd;
    var guard = this._makeStrands(this.nStrands, false);
    this.fur = this._uploadStrands(guard);
    this._buildGrains(guard);
    this.under = this._uploadStrands(this._makeStrands(this.nUnder, true));
    this._buildWhiskers();
  };

  HamsterRenderer.prototype._makeStrands = function (N, under) {
    var rnd = this.rnd;
    var roots = this._sampleRoots(N, rnd);
    var eyeL = eyeFrame(1), eyeR = eyeFrame(-1);
    var strands = [];
    var NOSE = noseP();
    for (var k = 0; k < roots.length; k++) {
      var t = roots[k][0], ph = roots[k][1];
      var p = surf(t, ph), n = surfN(t, ph);
      var x = xo(p[0]);
      var ed = Math.min(len(sub(p, eyeL.p)), len(sub(p, eyeR.p)));
      if (ed < 0.34) continue;
      if (len(sub(p, NOSE)) < 0.2) continue;
      // 毛の流れ：鼻→お尻、脇は少し下向き
      var v = [-1, -0.28, 0];
      if (x > 3.0) v = [-1, -0.1 * Math.sign(p[1] - centerY(t)), 0];
      var flow = sub(v, scl(n, dot(v, n)));
      if (len(flow) < 1e-3) flow = [0, -1, 0];
      flow = norm(flow);
      var a = Math.abs(ph);
      var Lb = 0.42 + 0.06 * smooth(1.6, 2.6, a);
      Lb = lerp(Lb, 0.30, smooth(1.4, 2.6, x));
      Lb = lerp(Lb, 0.12, smooth(3.4, 4.2, x));
      var resp = 1;
      resp = lerp(resp, 0.8, smooth(1.4, 2.4, x));
      resp = lerp(resp, 0.2, smooth(3.4, 4.2, x));
      var near = 1 - smooth(0.34, 0.75, ed);
      Lb = lerp(Lb, 0.13, near); resp = lerp(resp, 0.12, near);
      Lb *= 0.82 + rnd() * 0.36;
      var cols = furColor(t, ph, p, rnd, ed);
      // 束（毛がしっとり固まっている時に先がまとまる）
      var ct = Math.round(t * 34) / 34, cph = Math.round(ph * 9) / 9;
      var cp = surf(clamp(ct, -0.99, 0.99), cph);
      var clump = scl(sub(cp, p), 0.55);
      if (under) {
        // 下毛：短く、やわらかく立ち、色は明るめで均一
        var lightB = mixc(mixc(cols[0], cols[1], 0.55), [0.93, 0.9, 0.86], 0.18);
        strands.push({
          p: p, n: n, f: flow,
          P: [Lb * 0.62, 0.28 + rnd() * 0.1, resp, 0.034 + rnd() * 0.012],
          R: [rnd(), rnd(), headW(x), centerY(t)],
          A: scl(cols[0], 0.95), B: lightB, K: [0, 0, 0]
        });
      } else {
        strands.push({
          p: p, n: n, f: flow,
          P: [Lb, 0.10 + rnd() * 0.08, resp, 0.028 + rnd() * 0.014],
          R: [rnd(), rnd(), headW(x), centerY(t)],
          A: cols[0], B: cols[1], K: clump
        });
      }
    }
    return strands;
  };

  // 毛にからむ砂粒（転がるたびに増え、体を振ると落ちる）
  HamsterRenderer.prototype._buildGrains = function (strands) {
    var gl = this.gl, rnd = mulberry(777);
    var SANDC = [C(236, 222, 194), C(226, 208, 174), C(214, 194, 158), C(244, 234, 212), C(204, 182, 146)];
    var list = [];
    var tries = 0;
    while (list.length < 1900 && tries < 20000) {
      tries++;
      var st = strands[(rnd() * strands.length) | 0];
      if (st.R[2] > 0.55 && rnd() < 0.85) continue;      // 顔にはあまりつかない
      var order = rnd();
      var n = 1 + ((rnd() * 3) | 0);                       // 1〜3 粒がかたまってつく
      for (var g = 0; g < n; g++) {
        list.push({ s: st, g: [0.35 + rnd() * 0.55, 0.05 + rnd() * 0.06, Math.min(0.97, order + g * 0.01)], c: SANDC[(rnd() * SANDC.length) | 0] });
      }
    }
    var F = 33, data = new Float32Array(list.length * 4 * F), idx = new Uint16Array(list.length * 6);
    var CR = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    var o = 0;
    for (var k = 0; k < list.length; k++) {
      var e = list[k], sd = e.s;
      for (var v = 0; v < 4; v++) {
        data.set(sd.p, o); data.set(sd.n, o + 3); data.set(sd.f, o + 6);
        data.set(sd.P, o + 9); data.set(sd.R, o + 13);
        data.set(e.c, o + 17); data.set(sd.B, o + 20);
        data[o + 23] = 0; data[o + 24] = 0;
        data.set(sd.K, o + 25);
        data.set(e.g, o + 28);
        data[o + 31] = CR[v][0]; data[o + 32] = CR[v][1];
        o += F;
      }
      var b0 = k * 4;
      idx.set([b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3], k * 6);
    }
    this.grains = { vb: buf(gl, data), ib: ibuf(gl, idx), n: idx.length };
  };

  HamsterRenderer.prototype._buildWhiskers = function () {
    var rnd = this.rnd;
    // ひげ
    var wh = [];
    for (var side = -1; side <= 1; side += 2) {
      for (var w = 0; w < 9; w++) {
        var tt = 0.86 + rnd() * 0.07;
        var pph = side * (1.1 + rnd() * 0.55);
        var pp = surf(tt, pph), nn = surfN(tt, pph);
        var u = w / 8;
        var d = norm([0.55 + rnd() * 0.25, lerp(0.22, -0.38, u), side * (0.75 + rnd() * 0.2)]);
        wh.push({
          p: pp, n: nn, f: d,
          P: [2.1 + rnd() * 1.2, 0, 0, 0.016],
          R: [rnd(), rnd(), 1, centerY(tt)],
          A: C(70, 64, 60), B: C(236, 232, 226), K: [0, 0, 0]
        });
      }
      // 目の上のひげ
      for (var e = 0; e < 3; e++) {
        var ef = eyeFrame(side);
        var ep = add(ef.p, [0.05 + e * 0.12, 0.38, 0]);
        wh.push({
          p: ep, n: ef.n, f: norm([0.2 - e * 0.25, 0.75, side * 0.5]),
          P: [1.2 + rnd() * 0.6, 0, 0, 0.012],
          R: [rnd(), rnd(), 1, centerY(EYE_T)],
          A: C(60, 54, 50), B: C(200, 196, 190), K: [0, 0, 0]
        });
      }
    }
    this.whisk = this._uploadStrands(wh);
  };

  HamsterRenderer.prototype._uploadStrands = function (strands) {
    var gl = this.gl;
    var NS = 5, VPS = (NS + 1) * 2, F = 28;
    var nv = strands.length * VPS;
    var data = new Float32Array(nv * F);
    var idx = this.uintIdx ? new Uint32Array(strands.length * NS * 6) : new Uint16Array(strands.length * NS * 6);
    var o = 0, ii = 0;
    for (var k = 0; k < strands.length; k++) {
      var s = strands[k];
      var base = k * VPS;
      for (var j = 0; j <= NS; j++) {
        for (var side = -1; side <= 1; side += 2) {
          data.set(s.p, o); data.set(s.n, o + 3); data.set(s.f, o + 6);
          data.set(s.P, o + 9); data.set(s.R, o + 13);
          data.set(s.A, o + 17); data.set(s.B, o + 20);
          data[o + 23] = j / NS; data[o + 24] = side;
          data.set(s.K, o + 25);
          o += F;
        }
      }
      for (var q = 0; q < NS; q++) {
        var v0 = base + q * 2;
        idx[ii++] = v0; idx[ii++] = v0 + 1; idx[ii++] = v0 + 2;
        idx[ii++] = v0 + 1; idx[ii++] = v0 + 3; idx[ii++] = v0 + 2;
      }
    }
    return { vb: buf(gl, data), ib: ibuf(gl, idx), n: idx.length, type: this.uintIdx ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, count: strands.length };
  };

  HamsterRenderer.prototype._buildParts = function () {
    var gl = this.gl;
    // 目（黒くつやのある球）
    this.eyeMesh = new MeshBuilder().ellipsoid([0, 0, 0], [1, 1, 1], function (n) {
      return C(10, 7, 6);
    }, 20, 16).upload(gl);
    // 鼻
    this.noseMesh = new MeshBuilder().ellipsoid([0, 0, 0], [0.13, 0.11, 0.16], C(214, 150, 150), 14, 10).upload(gl);
    // 耳（少しくぼんだ丸い皿）
    var eb = new MeshBuilder();
    var NU = 10, NV = 24;
    for (var j = 0; j <= NU; j++) {
      var u = j / NU;
      for (var i = 0; i <= NV; i++) {
        var v = i / NV * Math.PI * 2;
        var x = Math.cos(v) * u * 0.42, y = Math.sin(v) * u * 0.46 + 0.36;
        var z = -0.16 * (1 - u * u);
        eb.pos.push(x, y, z);
        var nn = norm([x * 0.5, (y - 0.36) * 0.5, 1]);
        eb.nrm.push(nn[0], nn[1], nn[2]);
        var rim = smooth(0.72, 0.95, u);
        var inner = mixc(C(196, 150, 146), C(150, 116, 112), u * 0.6);
        var c = mixc(inner, C(72, 62, 58), rim);
        eb.col.push(c[0], c[1], c[2]);
      }
    }
    for (var jj = 0; jj < NU; jj++) for (var ii = 0; ii < NV; ii++) {
      var a = jj * (NV + 1) + ii, b = a + NV + 1;
      eb.idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    this.earMesh = eb.upload(gl);
    // 前足（ピンクの小さな手）
    var skin = C(244, 190, 188), skin2 = C(236, 176, 174), furW = C(250, 248, 244);
    var fp = new MeshBuilder();
    fp.ellipsoid([-0.04, 0.08, 0], [0.13, 0.12, 0.13], furW, 12, 8);
    fp.ellipsoid([0.08, 0.02, 0], [0.13, 0.06, 0.12], skin, 10, 8);
    for (var f = 0; f < 4; f++) {
      var zz = (f - 1.5) * 0.06;
      fp.ellipsoid([0.2, 0.0, zz], [0.055, 0.03, 0.026], skin2, 8, 6);
    }
    this.handMesh = fp.upload(gl);
    // 後ろ足（毛の生えた足の裏・指先は淡いピンク）
    var hp = new MeshBuilder();
    hp.ellipsoid([0, 0.05, 0], [0.28, 0.09, 0.14], furW, 14, 8);
    hp.ellipsoid([0.12, 0.0, 0], [0.16, 0.05, 0.1], skin, 10, 6);
    for (var g = 0; g < 4; g++) {
      var z2 = (g - 1.5) * 0.06;
      hp.ellipsoid([0.3, 0.01, z2], [0.05, 0.03, 0.028], skin2, 8, 6);
    }
    this.footMesh = hp.upload(gl);
    // しっぽ（ほとんど見えない短いしっぽ）
    this.tailMesh = new MeshBuilder().ellipsoid([0, 0, 0], [0.22, 0.12, 0.12], C(220, 214, 206), 10, 8).upload(gl);
    // 口の中（あくび用）
    this.mouthMesh = new MeshBuilder().ellipsoid([0, 0, 0], [0.16, 0.1, 0.12], C(170, 70, 80), 10, 8).upload(gl);
  };

  HamsterRenderer.prototype._buildHull = function () {
    var pts = [];
    for (var j = 0; j <= 24; j++) {
      var t = -0.98 + 1.96 * j / 24;
      for (var i = 0; i < 18; i++) {
        var ph = -Math.PI + 2 * Math.PI * i / 18;
        var p = surf(t, ph);
        pts.push({ p: p, hw: headW(p[0]), cy: centerY(t) });
      }
    }
    this.hull = pts;
  };

  // ------------------------------------------------------------ ポーズ → 変換
  // pose: yaw, roll, pitch, headYaw, headPitch, headRoll, breath, stretch, squash, lift, ...
  HamsterRenderer.prototype.transforms = function (pose) {
    var head = affAbout(m3mul(rotY(pose.headYaw || 0), m3mul(rotZ(pose.headPitch || 0), rotX(pose.headRoll || 0))), [1.1, 2.4, 0]);
    var roll = affAbout(rotX(pose.roll || 0), [0, 2.25, 0]);
    var pitch = affAbout(rotZ(pose.pitch || 0), [-2.7, 0.35, 0]);
    var yaw = aff(rotY(pose.yaw || 0));
    var sq = pose.squash || 0;
    var bk = pose.bulk || 1;   // ふくらみ（毛が立って全体が大きく見える）
    var squash = aff(diag((1 + sq * 0.5) * bk, (1 - sq) * bk, (1 + sq * 0.5) * bk));
    var M = affMul(squash, affMul(yaw, affMul(pitch, roll)));
    // 接地：体の一番下が地面に来るように
    var minY = 1e9, maxY = -1e9, minX = 1e9, maxX = -1e9;
    var st = pose.stretch || 1;
    var hull = this.hull;
    for (var i = 0; i < hull.length; i++) {
      var h = hull[i], p = h.p.slice();
      p[0] *= st; p[1] *= 1 / Math.sqrt(st);
      var ph = affP(head, p);
      p = [lerp(p[0], ph[0], h.hw), lerp(p[1], ph[1], h.hw), lerp(p[2], ph[2], h.hw)];
      var w = affP(M, p);
      if (w[1] < minY) minY = w[1];
      if (w[1] > maxY) maxY = w[1];
      if (w[0] < minX) minX = w[0];
      if (w[0] > maxX) maxX = w[0];
    }
    var lift = -minY + (pose.cushion || 0) + (pose.hop || 0);
    M = affMul(aff(I3, [0, lift, 0]), M);
    return { head: head, M: M, bounds: { minX: minX, maxX: maxX, minY: minY + lift, maxY: maxY + lift } };
  };

  // 局所座標 → 画面上の cm（体の変形込み）
  HamsterRenderer.prototype.localToWorld = function (tr, p, hw) {
    var ph = affP(tr.head, p);
    var q = [lerp(p[0], ph[0], hw), lerp(p[1], ph[1], hw), lerp(p[2], ph[2], hw)];
    return affP(tr.M, q);
  };

  HamsterRenderer.prototype.setSize = function (w, h) {
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
  };

  // view: { ppc: 1cm あたりのデバイスpx, ox, oy: キャンバス内の原点（デバイスpx, 上から） }
  HamsterRenderer.prototype.render = function (pose, view) {
    var gl = this.gl;
    var W = this.canvas.width, H = this.canvas.height;
    var tr = this.transforms(pose);
    this.lastTr = tr;
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);

    var sx = 2 * view.ppc / W, sy = 2 * view.ppc / H;
    var ox = view.ox / W * 2 - 1, oy = 1 - view.oy / H * 2;
    var L = norm([-0.55, 0.72, 0.55]);
    var st = pose.stretch || 1;

    var self = this;
    var softC = affP(tr.M, [0, centerY(0), 0]);
    function common(pr) {
      var u = pr.u;
      gl.useProgram(pr.p);
      gl.uniformMatrix3fv(u.uHR, false, glm3(tr.head.R));
      gl.uniform3fv(u.uHT, tr.head.T);
      gl.uniformMatrix3fv(u.uBR, false, glm3(tr.M.R));
      gl.uniform3fv(u.uBT, tr.M.T);
      gl.uniform1f(u.uBreath, pose.breath || 0);
      gl.uniform2f(u.uStretch, st, 1 / Math.sqrt(st));
      gl.uniform4f(u.uProj, sx, sy, ox, oy);
      gl.uniform4f(u.uSoft, pose.soft || 0, softC[0], softC[2], 0.16);
      if (u.uL) gl.uniform3fv(u.uL, L);
      if (u.uGround) gl.uniform1f(u.uGround, pose.ground || 0);
    }
    function attr(pr, name, b, size, stride, off) {
      var loc = pr.a[name];
      if (loc === undefined || loc < 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride || 0, off || 0);
    }
    function disableAll(pr) {
      for (var k in pr.a) if (pr.a[k] >= 0) gl.disableVertexAttribArray(pr.a[k]);
    }

    gl.disable(gl.BLEND);
    gl.depthMask(true);

    // --- 体（毛の下地）
    var pb = this.progBody;
    common(pb);
    gl.uniform1f(pb.u.uInset, 0.04);
    gl.uniform4f(pb.u.uMat, 0.0, 8.0, 0.0, 0.0);
    gl.uniform1f(pb.u.uDark, 0.72);
    attr(pb, 'aPos', this.body.pos, 3); attr(pb, 'aNrm', this.body.nrm, 3);
    attr(pb, 'aCol', this.body.col, 3); attr(pb, 'aHC', this.body.hc, 2);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.body.idx);
    gl.drawElements(gl.TRIANGLES, this.body.n, gl.UNSIGNED_SHORT, 0);
    disableAll(pb);

    // --- パーツ
    var pm = this.progMesh;
    common(pm);
    function drawMesh(mesh, R, T, hw, cy, mat, back, dark) {
      gl.uniformMatrix3fv(pm.u.uMR, false, glm3(R));
      gl.uniform3fv(pm.u.uMT, T);
      gl.uniform1f(pm.u.uHW, hw);
      gl.uniform1f(pm.u.uCY, cy);
      gl.uniform4fv(pm.u.uMat, mat);
      gl.uniform3fv(pm.u.uBack, back || [0, 0, 0]);
      gl.uniform1f(pm.u.uDark, dark || 1);
      attr(pm, 'aPos', mesh.pos, 3); attr(pm, 'aNrm', mesh.nrm, 3); attr(pm, 'aCol', mesh.col, 3);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
      gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_SHORT, 0);
    }
    // 目
    var blink = clamp(pose.blink || 0, 0, 1);
    var squint = clamp(pose.squint || 0, 0, 1);
    for (var side = -1; side <= 1; side += 2) {
      var ef = eyeFrame(side);
      var out = ef.n;
      var up = norm(sub([0, 1, 0], scl(out, dot([0, 1, 0], out))));
      var fw = cross(up, out);
      var B = basisMat(fw, up, out);
      var r = 0.35;
      var open = Math.max(0.07, 1 - blink) * (1 - squint * 0.45);
      // 砂に押しつけられている側の目は閉じる
      var nWo = m3v(tr.M.R, m3v(tr.head.R, out));
      open = Math.max(0.07, open * clamp((nWo[1] + 0.8) / 0.45, 0, 1));
      var R = m3mul(B, diag(r * 1.08, r * open, r * 0.62));
      var T = add(ef.p, scl(out, -0.06));
      drawMesh(this.eyeMesh, R, T, 1, centerY(EYE_T), [0, 1, 1, 0]);
    }
    // 鼻
    var nt = pose.noseTwitch || 0;
    var NP = noseP();
    drawMesh(this.noseMesh, I3, [NP[0], NP[1] + nt * 0.05, 0], 1, centerY(0.99), [0.35, 30, 0, 0]);
    // 耳
    for (var es = -1; es <= 1; es += 2) {
      var ep = surf(EAR_T, EAR_PH * es), en = surfN(EAR_T, EAR_PH * es);
      var tw = es > 0 ? (pose.earR || 0) : (pose.earL || 0);
      var fold = pose.earFold || 0;
      // 耳の向き：横＋前、少し上
      var outv = norm([0.55 - fold * 0.8, 0.25, es * 0.85]);
      var upv = norm(sub([-(0.15 + fold * 0.6), 1, 0], scl(outv, dot([-(0.15 + fold * 0.6), 1, 0], outv))));
      var fwv = cross(upv, outv);
      var sw = es > 0 ? (pose.earSwR || 0) : (pose.earSwL || 0);   // 耳の向き（音のする方へ）
      var BE = m3mul(basisMat(fwv, upv, outv), m3mul(rotY(sw * es), rotX(tw * es)));
      var scaleE = 1 + (pose.earPerk || 0) * 0.1;
      drawMesh(this.earMesh, m3mul(BE, diag(scaleE, scaleE, scaleE)), add(ep, scl(en, -0.22)), headW(ep[0]), centerY(EAR_T),
        [0.05, 12, 0, 1], C(86, 76, 70), 1.0);
    }
    // 口（あくび）
    if ((pose.mouth || 0) > 0.02) {
      var mo = pose.mouth;
      drawMesh(this.mouthMesh, diag(1, 0.3 + mo, 0.9), [NP[0] - 0.4, NP[1] - 0.45 - mo * 0.12, 0], 1, centerY(0.9), [0.2, 20, 0, 0]);
    }
    // しっぽ
    drawMesh(this.tailMesh, I3, [xOf(-1) + 0.05, 1.2, 0], 0, centerY(-1), [0, 8, 0, 0], null, 0.9);
    // 手足
    var paws = pose.paws || {};
    var defs = [
      ['hl', this.footMesh, [-2.05, 0.04, 0.88]], ['hr', this.footMesh, [-2.05, 0.04, -0.88]],
      ['fl', this.handMesh, [1.9, 0.08, 0.62]], ['fr', this.handMesh, [1.9, 0.08, -0.62]]
    ];
    for (var d = 0; d < defs.length; d++) {
      var pw = paws[defs[d][0]] || {};
      var bp = defs[d][2];
      var P = add(bp, pw.o || [0, 0, 0]);
      var Rr = m3mul(rotZ(pw.rz || 0), rotX(pw.rx || 0));
      var hwp = pw.hw || 0;
      drawMesh(defs[d][1], Rr, P, hwp, 2.1, [0.1, 16, 0, 0], null, 1.12);
    }
    disableAll(pm);

    // --- 毛
    var pf = this.progFur;
    var strandFrac = this.strandFrac;
    function furUniforms(pr) {
      var u = pr.u;
      gl.uniform1f(u.uLenMul, pose.furLen || 1);
    gl.uniform1f(u.uLift, pose.furLift || 0);
    gl.uniform1f(u.uClump, pose.clump || 0);
    gl.uniform1f(u.uWidthMul, (pose.furWidth || 1) * (1 + (1 - strandFrac) * 0.8));
    gl.uniform1f(u.uGrav, pose.grav === undefined ? 0.25 : pose.grav);
    gl.uniform1f(u.uDust, pose.dust || 0);
    gl.uniform1f(u.uSheen, pose.sheen || 0);
    gl.uniform1f(u.uTime, pose.time || 0);
    gl.uniform1f(u.uSniff, pose.sniff || 0);
    gl.uniform1f(u.uCurl, pose.curl || 0);
    gl.uniform1f(u.uGlow, pose.glow || 0);
    gl.uniform1f(u.uAir, pose.air || 0);
    gl.uniform1f(u.uPpc, view.ppc);
    gl.uniform3fv(u.uShake, pose.shakeV || [0, 0, 0]);
    var pet = pose.pet || { x: 0, y: 0, dx: 0, dy: 0, r: 1, a: 0 };
    gl.uniform4f(u.uPet, pet.x, pet.y, pet.dx, pet.dy);
    gl.uniform2f(u.uPetP, pet.r || 1, pet.a || 0);
    gl.uniform2f(u.uPx, 2 / W, 2 / H);
    }
    common(pf);
    furUniforms(pf);
    var u = pf.u;

    function drawStrands(sb, pass, whisker) {
      gl.uniform1f(u.uPass, pass);
      gl.uniform1f(u.uWhisker, whisker ? 1 : 0);
      var S = 28 * 4;
      attr(pf, 'aRoot', sb.vb, 3, S, 0);
      attr(pf, 'aNrm', sb.vb, 3, S, 12);
      attr(pf, 'aFlow', sb.vb, 3, S, 24);
      attr(pf, 'aP', sb.vb, 4, S, 36);
      attr(pf, 'aR', sb.vb, 4, S, 52);
      attr(pf, 'aColA', sb.vb, 3, S, 68);
      attr(pf, 'aColB', sb.vb, 3, S, 80);
      attr(pf, 'aSeg', sb.vb, 2, S, 92);
      attr(pf, 'aClump', sb.vb, 3, S, 100);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sb.ib);
      var cnt = (sb === self.fur || sb === self.under) ? Math.floor(sb.count * self.strandFrac) * 30 : sb.n;
      gl.drawElements(gl.TRIANGLES, cnt, sb.type, 0);
    }
    // 不透明部分（深度を書く）
    gl.uniform1f(u.uUnder, 1);
    drawStrands(this.under, 0, false);
    gl.uniform1f(u.uUnder, 0);
    drawStrands(this.fur, 0, false);
    disableAll(pf);
    // 毛にからんだ砂粒
    if ((pose.grit || 0) > 0.01) {
      var pg = this.progGrain, gb = this.grains;
      common(pg);
      furUniforms(pg);
      gl.uniform1f(pg.u.uUnder, 0);
      gl.uniform1f(pg.u.uWhisker, 0);
      gl.uniform1f(pg.u.uGrit, pose.grit);
      var SG = 33 * 4;
      attr(pg, 'aRoot', gb.vb, 3, SG, 0);
      attr(pg, 'aNrm', gb.vb, 3, SG, 12);
      attr(pg, 'aFlow', gb.vb, 3, SG, 24);
      attr(pg, 'aP', gb.vb, 4, SG, 36);
      attr(pg, 'aR', gb.vb, 4, SG, 52);
      attr(pg, 'aColA', gb.vb, 3, SG, 68);
      attr(pg, 'aClump', gb.vb, 3, SG, 100);
      attr(pg, 'aG', gb.vb, 3, SG, 112);
      attr(pg, 'aCorner', gb.vb, 2, SG, 124);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gb.ib);
      gl.drawElements(gl.TRIANGLES, gb.n, gl.UNSIGNED_SHORT, 0);
      disableAll(pg);
    }
    common(pf);
    // 半透明の毛先（深度は書かない）
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(u.uUnder, 1);
    drawStrands(this.under, 1, false);
    gl.uniform1f(u.uUnder, 0);
    drawStrands(this.fur, 1, false);
    // ひげ
    drawStrands(this.whisk, 2, true);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    disableAll(pf);
    return tr;
  };

  HamsterRenderer.util = {
    clamp: clamp, lerp: lerp, smooth: smooth, surf: surf, eyeFrame: eyeFrame, centerY: centerY, headW: headW,
    EYE_T: EYE_T
  };
  global.HamsterRenderer = HamsterRenderer;
})(window);
