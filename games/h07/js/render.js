'use strict';
// WebGL 描画（毛・下地・スプライト・目）
(function () {
  const DEFORM = `
uniform mat4 uHead;
uniform vec4 uBody;   // leanX, leanY, breath, twist
uniform vec4 uCheek;  // cheekL, cheekR, jaw, crack（殻を割った瞬間のぴくっ）
uniform vec3 uArmS0; uniform vec3 uArmW0; uniform vec3 uArmS1; uniform vec3 uArmW1;
uniform vec4 uWhisk;  // 左右の角度, ひくひく, 前へ倒れる量
uniform vec4 uPaw0; uniform vec4 uPawB0; uniform vec4 uPaw1; uniform vec4 uPawB1; // 手首xy・指先方向xy / 横方向xy・z・ゆれ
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
  // 殻を割った瞬間：口元がカクッと動き、ほおの筋肉がぴくっとふくらむ
  float cr = uCheek.w;
  float wm = exp(-(p.x * p.x) / 4900.0 - (p.y - 135.0) * (p.y - 135.0) / 1600.0);
  q.y += cr * 6.0 * wm;
  q.z -= cr * 2.0 * wm;
  for (int i = 0; i < 2; i++){
    float side = (i == 0) ? -1.0 : 1.0;
    vec3 dm = p - vec3(side * 108.0, 92.0, 50.0);
    float wmm = exp(-dot(dm, dm) / 3400.0);
    q += vec3(side, 0.25, 0.5) * cr * 7.0 * wmm;
  }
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
  vec2 extraB = vec2(0.0);
  float pawSway = 0.0;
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
    // 口のまわりの毛：殻を割った瞬間に外へはじける
    float wmf = exp(-(aRoot.x * aRoot.x) / 5600.0 - (aRoot.y - 128.0) * (aRoot.y - 128.0) / 2300.0) * smoothstep(40.0, 110.0, aRoot.z);
    vec2 md = aRoot.xy - vec2(0.0, 112.0);
    extraB = md / max(length(md), 1.0) * uCheek.w * wmf * 0.75;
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
  } else if (g > 5.5) {
    // 前足の毛（手首と手のふち）：指の動きにつれて揺れる
    vec4 PW = g < 6.5 ? uPaw0 : uPaw1;
    vec4 PB = g < 6.5 ? uPawB0 : uPawB1;
    vec2 ev = PW.zw; vec2 eu = PB.xy;
    root = vec3(PW.xy + eu * aRoot.x + ev * aRoot.y, PB.z + aRoot.z);
    dir = normalize(vec3(eu * aDir.x + ev * aDir.y, aDir.z));
    nrm = normalize(vec3(eu * aNrm.x + ev * aNrm.y, aNrm.z));
    pawSway = PB.w;
    float ph2 = aMisc.x * 6.2831;
    extraB = eu * (PB.w * 0.55 + abs(PB.w) * 0.45 * sin(uTime * 17.0 + ph2)) + ev * abs(PB.w) * 0.25 * cos(uTime * 13.0 + ph2);
  } else {
    float side = g < 4.5 ? -1.0 : 1.0;
    float ang = (g < 4.5 ? uWhisk.x : uWhisk.y) * (-side);
    vec3 d = aDir;
    float cs = cos(ang); float sn = sin(ang);
    d = vec3(d.x * cs + d.z * sn, d.y + uWhisk.z * 0.15 + uWhisk.w * 0.3, -d.x * sn + d.z * cs);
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
  vec2 bendB = uTouchDir * lpx * f * 0.9 + extraB * lpx;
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

  // 法線マップつきスプライト（前足・鼻）：向きが変わっても光が正しく当たる
  const LIT_VS = `
precision highp float;
attribute vec2 aPos; attribute vec2 aUV; attribute vec4 aCol; attribute vec4 aAx;
uniform vec2 uRes;
varying vec2 vUV; varying vec4 vCol; varying vec4 vAx;
void main(){ vUV = aUV; vCol = aCol; vAx = aAx; vec2 c = aPos / uRes * 2.0 - 1.0; gl_Position = vec4(c.x, -c.y, 0.0, 1.0); }`;
  const LIT_FS = `
precision mediump float;
uniform sampler2D uTex; uniform sampler2D uNrm; uniform vec3 uLight; uniform float uTime;
varying vec2 vUV; varying vec4 vCol; varying vec4 vAx;
vec3 envW(vec3 R){
  // ぬれた面に映る部屋：明るい窓・床材・暗い部屋
  vec3 Wd = normalize(vec3(-0.5, -0.58, 0.64));
  float c = dot(R, Wd);
  float win = smoothstep(0.83, 0.9, c);
  float fl = smoothstep(0.15, 0.7, R.y);
  return vec3(2.6, 2.6, 2.7) * win + vec3(0.55, 0.48, 0.38) * fl + vec3(0.16, 0.14, 0.13);
}
void main(){
  vec4 alb = texture2D(uTex, vUV);
  if (alb.a < 0.004) discard;
  vec4 nm = texture2D(uNrm, vUV);
  vec2 nt = nm.rg * 2.0 - 1.0;
  float nz = sqrt(max(1.0 - dot(nt, nt), 0.05));
  vec3 n = normalize(vec3(nt.x * vAx.xy + nt.y * vAx.zw, nz));
  float wet = nm.b;
  vec3 L = uLight;
  float ndl = dot(n, L);
  float diff = max(ndl, 0.0);
  float wrap = clamp((ndl + 0.7) / 1.7, 0.0, 1.0);
  vec3 base = alb.rgb / alb.a;
  vec3 c = base * (0.4 + 0.7 * diff);
  // 皮ふの下を通る光（うすい所が赤く透ける）
  c += base * vec3(0.45, 0.12, 0.1) * wrap * (1.0 - diff * 0.6) * 0.4;
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H = normalize(L + V);
  float ex = mix(10.0, 140.0, wet);
  float spc = pow(max(dot(n, H), 0.0), ex) * (0.06 + 1.25 * wet * wet);
  vec3 R = reflect(-V, n);
  float F = 0.04 + 0.96 * pow(1.0 - max(n.z, 0.0), 5.0);
  // しっとりした面：つぶつぶ1つ1つに小さく光る点
  float glint = pow(max(dot(n, H), 0.0), 240.0) * smoothstep(0.55, 0.9, wet) * 2.4;
  c += vec3(1.0, 0.98, 0.96) * (spc + glint) + envW(R) * (F + 0.07 * wet) * wet;
  vec3 tint = vCol.rgb / max(vCol.a, 0.001);
  gl_FragColor = vec4(c * tint * alb.a, alb.a) * vCol.a;
}`;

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
uniform float uBlink; uniform float uSquint; uniform vec3 uLid; uniform vec2 uHL; uniform float uWet; uniform float uTime;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// 目に映る部屋（反射の向きごとの明るさ）：左上の窓・カーテン・ケージの柵・日の当たる床
vec3 room(vec3 R){
  float ax = atan(R.x, R.z);
  float ay = atan(R.y, length(R.xz));
  vec3 c = vec3(0.2, 0.17, 0.14);
  c += vec3(2.4, 2.1, 1.6) * smoothstep(0.1, 0.75, ay);
  c += vec3(0.25, 0.22, 0.2) * smoothstep(-0.3, -1.0, ay);
  vec2 w = vec2(ax + 0.64, ay + 0.56);
  vec2 hw = vec2(0.3, 0.36);
  vec2 q = abs(w) - hw;
  float box = max(q.x, q.y);
  float inW = 1.0 - smoothstep(-0.012, 0.012, box);
  float bar = max(1.0 - smoothstep(0.01, 0.022, abs(w.x + 0.02)), 1.0 - smoothstep(0.01, 0.022, abs(w.y - 0.06)));
  float cage = 1.0 - smoothstep(0.003, 0.007, abs(fract(ax / 0.11 + 0.3) - 0.5) * 0.11);
  vec3 sky = mix(vec3(40.0, 41.0, 44.0), vec3(26.0, 30.0, 25.0), smoothstep(-0.4, 0.6, w.y / hw.y));
  sky *= (1.0 - 0.94 * bar) * (1.0 - 0.45 * cage);
  c = mix(c, sky, inW);
  c += vec3(2.2, 2.1, 2.0) * exp(-max(box, 0.0) * 16.0) * (1.0 - inW);
  // カーテン（窓の左）
  float cx = w.x + hw.x;
  float cur = smoothstep(-0.32, -0.22, cx) * smoothstep(0.0, -0.03, cx) * smoothstep(0.5, 0.2, abs(w.y));
  c += vec3(3.2, 2.7, 2.2) * cur * (0.6 + 0.4 * sin(ax * 70.0));
  // 太陽のきらり
  vec2 sd = w - vec2(-0.12, -0.16);
  c += vec3(400.0) * exp(-dot(sd, sd) / 0.0006);
  return c;
}
void main(){
  vec2 d = vP - uC;
  float cs = cos(uRot), sn = sin(uRot);
  vec2 q = vec2(cs * d.x + sn * d.y, -sn * d.x + cs * d.y);
  vec2 e = q / uOpen;
  float r = length(e);
  float aa = 1.2 / uOpen.y;
  float ring = smoothstep(1.45, 1.0, r) * (1.0 - smoothstep(1.0 - aa, 1.0 + aa, r));
  float inside = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
  vec2 sp = d / uR;
  float sr2 = dot(sp, sp);
  vec3 n = vec3(sp, sqrt(max(1.0 - sr2, 0.0)));
  // 涙の膜：まばたきの直後はなめらかで、時間がたつと少しゆらぐ
  float rough = 1.0 - 0.85 * uWet;
  n.xy += rough * 0.02 * vec2(sin(sp.y * 23.0 + sp.x * 7.0 + uTime * 0.9), sin(sp.x * 19.0 - sp.y * 6.0 - uTime * 0.7));
  n = normalize(n);
  // 黒目：ほとんど黒。光の入る反対側にこげ茶の虹彩がうっすら
  vec2 g = sp - uHL * 0.12;
  float gr = length(g);
  vec3 col = vec3(0.014, 0.011, 0.012);
  float iris = smoothstep(0.4, 0.5, gr) * (1.0 - smoothstep(0.8, 0.95, gr));
  float fib = 0.7 + 0.3 * hash(vec2(floor(atan(g.y, g.x) * 38.0), 3.0));
  col += vec3(0.05, 0.018, 0.012) * iris * fib * (0.25 + 0.9 * smoothstep(-0.2, 0.7, g.y) * smoothstep(-0.4, 0.6, g.x));
  col += vec3(0.04, 0.012, 0.008) * smoothstep(0.2, 0.75, sp.y) * (1.0 - smoothstep(0.55, 0.95, length(sp)));
  // 角膜の映り込み（フレネル）
  vec3 Rf = reflect(vec3(0.0, 0.0, -1.0), n);
  float F = 0.045 + 0.955 * pow(1.0 - n.z, 5.0);
  col += room(Rf) * F * (1.0 + 0.4 * uWet);
  col = 1.0 - exp(-col * 1.15);
  col *= mix(1.0, 0.4, smoothstep(0.72, 1.0, r));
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
  // まぶたのふちの濡れた光（まばたきの途中）
  float moving = step(0.03, uBlink) * step(uBlink, 0.97);
  col += vec3(0.75, 0.76, 0.8) * smoothstep(0.05, 0.0, abs(e.y - lidY - 0.06)) * moving * (1.0 - lowA) * (0.5 + 0.5 * smoothstep(0.5, -0.8, e.x));
  // 下まぶたの涙のたまり（細く光る線）
  float men = smoothstep(0.06, 0.0, abs(r - 0.94)) * smoothstep(0.2, 0.7, e.y) * (1.0 - cover);
  col += vec3(0.85, 0.87, 0.9) * men * (0.3 + 0.7 * uWet) * (0.45 + 0.55 * smoothstep(0.7, -0.7, e.x));
  float a = inside;
  vec3 outc = col * inside;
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
      this.pLit = program(gl, LIT_VS, LIT_FS);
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
      this.LMAXQ = 600;
      this.lData = new Float32Array(this.LMAXQ * 6 * 12);
      this.lCount = 0;
      this.lBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.lData.byteLength, gl.DYNAMIC_DRAW);
      this.curLit = null;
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

    texture(canvas, mip, raw) {
      const gl = this.gl;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !raw);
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
      if (u.uPaw0) {
        gl.uniform4fv(u.uPaw0, U.paw0 || [0, 0, 0, 1]);
        gl.uniform4fv(u.uPawB0, U.pawB0 || [1, 0, 0, 0]);
        gl.uniform4fv(u.uPaw1, U.paw1 || [0, 0, 0, 1]);
        gl.uniform4fv(u.uPawB1, U.pawB1 || [1, 0, 0, 0]);
      }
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
      if (this.lCount) this.flushLit();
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
    // 法線マップつきスプライト。pair = { tex, nrm, w, h }
    litSprite(pair, fr, cx, cy, ax, ay, bx, by, a = 1, tint) {
      if (a <= 0.002) return;
      if (this.sCount) this.flushSprites();
      if (pair !== this.curLit) {
        this.flushLit();
        this.curLit = pair;
      }
      if (this.lCount >= this.LMAXQ) this.flushLit();
      const u0 = fr.x / pair.w,
        v0 = fr.y / pair.h,
        u1 = (fr.x + fr.w) / pair.w,
        v1 = (fr.y + fr.h) / pair.h;
      const r = tint ? tint[0] * a : a,
        g = tint ? tint[1] * a : a,
        b = tint ? tint[2] * a : a;
      const la = Math.hypot(ax, ay) || 1,
        lb = Math.hypot(bx, by) || 1;
      const axn = ax / la,
        ayn = ay / la,
        bxn = bx / lb,
        byn = by / lb;
      const d = this.lData;
      let o = this.lCount * 72;
      const V = (x, y, u, v) => {
        d[o++] = x;
        d[o++] = y;
        d[o++] = u;
        d[o++] = v;
        d[o++] = r;
        d[o++] = g;
        d[o++] = b;
        d[o++] = a;
        d[o++] = axn;
        d[o++] = ayn;
        d[o++] = bxn;
        d[o++] = byn;
      };
      const x0 = cx - ax - bx,
        y0 = cy - ay - by,
        x1 = cx + ax - bx,
        y1 = cy + ay - by,
        x2 = cx - ax + bx,
        y2 = cy - ay + by,
        x3 = cx + ax + bx,
        y3 = cy + ay + by;
      V(x0, y0, u0, v0);
      V(x1, y1, u1, v0);
      V(x2, y2, u0, v1);
      V(x1, y1, u1, v0);
      V(x3, y3, u1, v1);
      V(x2, y2, u0, v1);
      this.lCount++;
    }
    flushLit() {
      if (!this.lCount) return;
      const gl = this.gl,
        P = this.pLit;
      gl.useProgram(P.p);
      gl.uniform2fv(P.u.uRes, this.res);
      gl.uniform3fv(P.u.uLight, this.uni.light || [-0.42, -0.55, 0.72]);
      gl.uniform1f(P.u.uTime, this.time);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.curLit.nrm.t);
      gl.uniform1i(P.u.uNrm, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.curLit.tex.t);
      gl.uniform1i(P.u.uTex, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.lData.subarray(0, this.lCount * 72));
      const st = 48;
      const at = [
        ['aPos', 2, 0],
        ['aUV', 2, 8],
        ['aCol', 4, 16],
        ['aAx', 4, 32],
      ];
      for (const [n, sz, off] of at) {
        gl.enableVertexAttribArray(P.a[n]);
        gl.vertexAttribPointer(P.a[n], sz, gl.FLOAT, false, st, off);
      }
      gl.drawArrays(gl.TRIANGLES, 0, this.lCount * 6);
      for (const [n] of at) gl.disableVertexAttribArray(P.a[n]);
      this.lCount = 0;
    }
    flush() {
      this.flushLit();
      this.flushSprites();
    }
    flushSprites() {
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
      gl.uniform1f(P.u.uTime, this.time);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disableVertexAttribArray(P.a.aPos);
    }
  }
  H7.Renderer = Renderer;
})();
