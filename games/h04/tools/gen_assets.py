# -*- coding: utf-8 -*-
"""
h04 すなあび の見た目素材を生成するスクリプト。
numpy + Pillow だけで、写真の被写界深度（ぼけ）に寄せた背景・砂・床材の画像を作る。

  python3 tools/gen_assets.py

出力:  assets/*.jpg|png  （ゲームが読む）
       shots/gen_*.jpg  （生成結果の確認用コピー）
"""
import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ASSETS = os.path.join(ROOT, "assets")
SHOTS = os.path.join(ROOT, "shots")
os.makedirs(ASSETS, exist_ok=True)
os.makedirs(SHOTS, exist_ok=True)

rng = np.random.default_rng(20261207)

# 背景画像のピクセル = ワールド座標 + (500, 900)
BG_W, BG_H = 2600, 1720
OX, OY = 500, 900


def W(x, y):
    return (x + OX, y + OY)


# ---------------------------------------------------------------- helpers
def value_noise(w, h, cell, wrap=False):
    gw, gh = int(math.ceil(w / cell)) + 3, int(math.ceil(h / cell)) + 3
    a = rng.random((gh, gw)).astype(np.float32)
    if wrap:
        a[:, -3:] = a[:, :3]
        a[-3:, :] = a[:3, :]
    im = Image.fromarray(a, mode="F").resize((gw * cell, gh * cell), Image.BICUBIC)
    arr = np.asarray(im, dtype=np.float32)
    return arr[cell:cell + h, cell:cell + w]


def fbm(w, h, base, octaves=4, wrap=False):
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    cell = base
    for _ in range(octaves):
        out += value_noise(w, h, max(2, int(cell)), wrap) * amp
        tot += amp
        amp *= 0.5
        cell /= 2
    return out / tot


def to_img(arr):
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def blur(img, r):
    if img.mode != "RGBA":
        return img.filter(ImageFilter.GaussianBlur(r))
    # 透明部分の黒がにじまないよう、乗算済みアルファでぼかす
    a = np.asarray(img, np.float32)
    al = a[..., 3:4] / 255.0
    pm = np.concatenate([a[..., :3] * al, a[..., 3:4]], axis=2)
    chans = [Image.fromarray(np.clip(pm[..., i], 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)) for i in range(4)]
    b = np.stack([np.asarray(c, np.float32) for c in chans], axis=2)
    alb = b[..., 3:4] / 255.0
    rgb = np.where(alb > 1e-3, b[..., :3] / np.maximum(alb, 1e-3), 0)
    out = np.concatenate([rgb, b[..., 3:4]], axis=2)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")


def lerp(a, b, t):
    return a + (b - a) * t


def ss_layer(w, h, ss=2):
    """スーパーサンプリング用の透明レイヤー"""
    return Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))


def paste_layer(base, layer, ss=2, blur_r=0.0):
    if ss != 1:
        layer = layer.resize((layer.width // ss, layer.height // ss), Image.LANCZOS)
    if blur_r > 0:
        layer = blur(layer, blur_r)
    base.alpha_composite(layer)


def grain(img, amount=4.0):
    a = np.asarray(img.convert("RGB"), np.float32)
    n = rng.normal(0, amount, a.shape[:2]).astype(np.float32)
    a += n[..., None]
    return to_img(a)


# ---------------------------------------------------------------- room (far)
def make_room():
    w, h = BG_W, BG_H
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    # 壁：窓（左）側が明るい、クリーム～淡いピンク
    t = np.clip(xx / w, 0, 1)
    wall = np.zeros((h, w, 3), np.float32)
    c0 = np.array([250, 238, 228], np.float32)
    c1 = np.array([232, 214, 208], np.float32)
    wall[:] = c0 * (1 - t[..., None]) + c1 * t[..., None]
    # 壁紙のうすい水玉（ぼけて柔らかい模様として残る）
    room = to_img(wall).convert("RGBA")
    d = ImageDraw.Draw(room)
    for j in range(0, h, 90):
        for i in range(0, w, 90):
            ox = 45 if (j // 90) % 2 else 0
            cx, cy = i + ox, j
            d.ellipse([cx - 9, cy - 9, cx + 9, cy + 9], fill=(240, 205, 205, 255))
    # 窓
    x0, y0 = W(-430, -900)
    x1, y1 = W(430, 110)
    sky = np.zeros((y1 - y0, x1 - x0, 3), np.float32)
    ty = np.linspace(0, 1, y1 - y0)[:, None]
    sky[:] = (np.array([205, 228, 246]) * (1 - ty) + np.array([246, 250, 252]) * ty)[:, None, :][:, 0, :][:, None, :]
    sky_img = to_img(sky).convert("RGBA")
    sd = ImageDraw.Draw(sky_img)
    # 窓の外の木の葉（明るい緑のかたまり）
    for _ in range(140):
        cx = rng.uniform(0, x1 - x0)
        cy = rng.uniform((y1 - y0) * 0.35, (y1 - y0) * 1.05)
        r = rng.uniform(30, 90)
        g = rng.uniform(0.75, 1.1)
        col = (int(120 * g), int(175 * g), int(105 * g), 255)
        sd.ellipse([cx - r, cy - r * 0.8, cx + r, cy + r * 0.8], fill=col)
    sky_img = blur(sky_img, 6)
    room.paste(sky_img, (x0, y0))
    # 窓枠（白）
    fw = 34
    d.rectangle([x0 - fw, y0 - fw, x1 + fw, y0], fill=(252, 251, 248, 255))
    d.rectangle([x0 - fw, y1, x1 + fw, y1 + fw + 18], fill=(250, 248, 244, 255))
    d.rectangle([x0 - fw, y0, x0, y1], fill=(252, 251, 248, 255))
    d.rectangle([x1, y0, x1 + fw, y1], fill=(246, 244, 240, 255))
    mx = (x0 + x1) // 2
    d.rectangle([mx - 12, y0, mx + 12, y1], fill=(250, 249, 246, 255))
    # 窓台の上の小さな鉢植え
    px, py = W(250, 60)
    d.rectangle([px - 50, py, px + 50, py + 70], fill=(214, 150, 120, 255))
    for _ in range(26):
        a = rng.uniform(-2.6, -0.5)
        L = rng.uniform(50, 110)
        ex, ey = px + math.cos(a) * L, py + math.sin(a) * L
        d.ellipse([ex - 22, ey - 12, ex + 22, ey + 12], fill=(96, 150, 84, 255))
    # レースのカーテン（左右）
    cur = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    cd = ImageDraw.Draw(cur)
    for side in (0, 1):
        cx0 = x0 - 200 if side == 0 else x1 - 40
        cw = 260
        for k in range(cw):
            fold = 0.5 + 0.5 * math.sin(k / cw * math.pi * 7)
            a = int(120 + 90 * fold)
            col = (255, 246, 240, a)
            cd.line([(cx0 + k, 0), (cx0 + k, y1 + 60)], fill=col)
    room.alpha_composite(cur)
    # 右の棚と絵本・くまのぬいぐるみ
    sx0, sy0 = W(1280, -470)
    d.rectangle([sx0, sy0, w, sy0 + 26], fill=(250, 246, 240, 255))
    d.rectangle([sx0, sy0 + 26, w, sy0 + 40], fill=(205, 196, 188, 255))
    bx = sx0 + 30
    book_cols = [(240, 160, 170), (150, 200, 230), (250, 220, 120), (170, 215, 170),
                 (235, 180, 120), (200, 170, 225), (245, 245, 240), (230, 120, 120)]
    while bx < sx0 + 560:
        bw = int(rng.uniform(26, 52))
        bh = int(rng.uniform(140, 220))
        col = book_cols[int(rng.integers(len(book_cols)))]
        d.rectangle([bx, sy0 - bh, bx + bw, sy0], fill=col + (255,))
        bx += bw + 3
    # くま
    tx, ty_ = sx0 + 760, sy0
    bear = (176, 128, 86, 255)
    bear2 = (150, 104, 66, 255)
    d.ellipse([tx - 95, ty_ - 170, tx + 95, ty_ + 5], fill=bear)
    d.ellipse([tx - 75, ty_ - 300, tx + 75, ty_ - 150], fill=bear)
    d.ellipse([tx - 85, ty_ - 315, tx - 35, ty_ - 265], fill=bear2)
    d.ellipse([tx + 35, ty_ - 315, tx + 85, ty_ - 265], fill=bear2)
    d.ellipse([tx - 32, ty_ - 225, tx + 32, ty_ - 180], fill=(226, 196, 160, 255))
    d.ellipse([tx - 130, ty_ - 120, tx - 70, ty_ - 40], fill=bear)
    d.ellipse([tx + 70, ty_ - 120, tx + 130, ty_ - 40], fill=bear)
    d.ellipse([tx - 40, ty_ - 120, tx + 40, ty_ - 30], fill=(214, 172, 128, 255))
    # ベッド（右下）とキルト
    bx0, by0 = W(1480, 60)
    d.rounded_rectangle([bx0, by0, w + 40, by0 + 420], 60, fill=(244, 196, 206, 255))
    d.rounded_rectangle([bx0 + 120, by0 - 70, bx0 + 520, by0 + 70], 50, fill=(252, 250, 246, 255))
    for k in range(9):
        yk = by0 + 90 + k * 40
        d.line([(bx0, yk), (w, yk + 20)], fill=(236, 170, 186, 255), width=10)
    # 強くぼかす（遠景）
    room = blur(room, 20)
    # 玉ボケ（ガーランドの電球）
    bok = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bok)
    for k in range(15):
        u = k / 14
        bxp = lerp(900, 2560, u)
        byp = 150 + 160 * math.sin(u * math.pi) + 20 * math.sin(u * 23)
        r = rng.uniform(26, 40)
        col = [(255, 214, 150), (255, 190, 170), (255, 236, 190)][k % 3]
        bd.ellipse([bxp - r, byp - r, bxp + r, byp + r], fill=col + (110,))
        bd.ellipse([bxp - r * 0.8, byp - r * 0.8, bxp + r * 0.8, byp + r * 0.8], fill=col + (70,))
    bok = blur(bok, 3)
    room.alpha_composite(bok)
    # 奥のガラス越し：ほんの少し白っぽく、青みに
    haze = Image.new("RGBA", (w, h), (236, 242, 246, 34))
    room.alpha_composite(haze)
    # ガラスの斜めの映り込み
    ref = Image.new("L", (w, h), 0)
    rd = ImageDraw.Draw(ref)
    for k, (xa, wid, al) in enumerate([(300, 220, 26), (620, 90, 20), (1750, 260, 18)]):
        rd.polygon([(xa, 0), (xa + wid, 0), (xa + wid - 700, h), (xa - 700, h)], fill=al)
    ref = blur(ref, 40)
    white = Image.new("RGBA", (w, h), (255, 255, 255, 255))
    white.putalpha(ref)
    room.alpha_composite(white)
    return room


# ---------------------------------------------------------------- cage interior (mid)
def flake_poly(cx, cy, r, rot):
    n = int(rng.integers(6, 10))
    pts = []
    for i in range(n):
        a = rot + i / n * math.tau
        rr = r * rng.uniform(0.55, 1.15)
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr * 0.75))
    return pts


def draw_bedding(layer, x0, x1, y0, y1, ss, size0, size1, count, seed_col=(240, 233, 220)):
    """ペーパー床材（丸まった紙片）を描く。y0 側が奥、y1 側が手前。"""
    d = ImageDraw.Draw(layer)
    items = []
    for _ in range(count):
        t = rng.random() ** 0.8
        y = lerp(y0, y1, t)
        x = rng.uniform(x0, x1)
        r = lerp(size0, size1, t) * rng.uniform(0.6, 1.3)
        items.append((y, x, r))
    items.sort()
    for (y, x, r) in items:
        X, Y, R = x * ss, y * ss, r * ss
        tone = rng.uniform(0.88, 1.03)
        base = tuple(int(min(255, c * tone)) for c in seed_col)
        shadow = tuple(int(c * 0.87) for c in base)
        rot = rng.uniform(0, math.tau)
        d.polygon(flake_poly(X + R * 0.12, Y + R * 0.22, R, rot), fill=shadow + (255,))
        d.polygon(flake_poly(X, Y, R * 0.95, rot), fill=base + (255,))
        hl = tuple(min(255, int(c * 1.06) + 6) for c in base)
        d.ellipse([X - R * 0.55, Y - R * 0.5, X + R * 0.1, Y - R * 0.05], fill=hl + (255,))
        # 紙のしわの線
        for _k in range(2):
            a = rng.uniform(0, math.tau)
            d.line([(X, Y), (X + math.cos(a) * R * 0.7, Y + math.sin(a) * R * 0.5)],
                   fill=tuple(int(c * 0.92) for c in base) + (255,), width=max(1, int(R * 0.1)))


def make_interior(room):
    w, h = BG_W, BG_H
    img = room.copy()
    # ケージの床：奥のガラスとの境目に影
    fy = W(0, 350)[1]
    floor = ss_layer(w, h - fy + 40, 2)
    fd = ImageDraw.Draw(floor)
    fd.rectangle([0, 30 * 2, w * 2, floor.height], fill=(232, 224, 210, 255))
    draw_bedding(floor, -20, w + 20, 26, h - fy + 40, 2, 14, 30, 4200, seed_col=(246, 241, 230))
    floor = floor.resize((w, h - fy + 40), Image.LANCZOS)
    floor = blur(floor, 3.0)
    # 奥側を少し暗く（ガラス壁の付け根の陰）
    fa = np.asarray(floor, np.float32)
    ty = np.linspace(0, 1, fa.shape[0])[:, None]
    shade = 0.86 + 0.14 * np.clip(ty * 3.0, 0, 1)
    fa[..., :3] *= shade[..., None]
    floor = Image.fromarray(np.clip(fa, 0, 255).astype(np.uint8), "RGBA")
    img.alpha_composite(floor, (0, fy - 40))

    # 給水ボトル（奥の左）
    ss = 2
    lay = ss_layer(w, h, ss)
    d = ImageDraw.Draw(lay)
    bx0, by0 = W(150, -420)
    bx1, by1 = W(290, 190)
    S = lambda v: v * ss
    d.rounded_rectangle([S(bx0), S(by0), S(bx1), S(by1)], S(40), fill=(220, 236, 244, 120))
    # 水
    d.rounded_rectangle([S(bx0 + 6), S(by0 + 120), S(bx1 - 6), S(by1 - 6)], S(36), fill=(176, 212, 232, 150))
    # キャップ・ノズル
    d.rounded_rectangle([S(bx0 + 30), S(by1 - 10), S(bx1 - 30), S(by1 + 40)], S(10), fill=(120, 190, 150, 255))
    nx = (bx0 + bx1) / 2
    d.polygon([(S(nx - 10), S(by1 + 40)), (S(nx + 10), S(by1 + 40)), (S(nx + 6), S(by1 + 160)), (S(nx - 6), S(by1 + 160))],
              fill=(190, 196, 200, 255))
    d.ellipse([S(nx - 8), S(by1 + 150), S(nx + 8), S(by1 + 166)], fill=(150, 156, 162, 255))
    # 光沢
    d.rounded_rectangle([S(bx0 + 18), S(by0 + 30), S(bx0 + 40), S(by1 - 40)], S(10), fill=(255, 255, 255, 150))
    d.rectangle([S(bx0 - 14), S(by0 + 160), S(bx1 + 14), S(by0 + 180)], fill=(200, 206, 210, 230))
    paste_layer(img, lay, ss, 2.6)

    # 陶器のエサ入れ（奥・左寄り）
    lay = ss_layer(w, h, ss)
    d = ImageDraw.Draw(lay)
    cx, cy = W(470, 395)
    d.ellipse([S(cx - 110), S(cy - 40), S(cx + 110), S(cy + 50)], fill=(150, 140, 130, 120))
    d.chord([S(cx - 100), S(cy - 70), S(cx + 100), S(cy + 40)], 0, 180, fill=(246, 244, 238, 255))
    d.rectangle([S(cx - 100), S(cy - 30), S(cx + 100), S(cy - 15)], fill=(246, 244, 238, 255))
    d.ellipse([S(cx - 100), S(cy - 52), S(cx + 100), S(cy - 8)], fill=(232, 226, 216, 255))
    d.ellipse([S(cx - 86), S(cy - 46), S(cx + 86), S(cy - 14)], fill=(200, 178, 140, 255))
    for _ in range(70):
        sx = cx + rng.uniform(-80, 80)
        sy = cy - 30 + rng.uniform(-12, 10)
        a = rng.uniform(0, math.pi)
        L = rng.uniform(8, 12)
        if rng.random() < 0.55:  # ひまわりの種（黒地に白いすじ）
            d.ellipse([S(sx - L), S(sy - 4), S(sx + L), S(sy + 4)], fill=(52, 48, 46, 255))
            d.line([(S(sx - L * 0.7), S(sy)), (S(sx + L * 0.7), S(sy))], fill=(214, 210, 200, 255), width=2)
        else:  # ペレット
            d.ellipse([S(sx - 5), S(sy - 4), S(sx + 5), S(sy + 4)], fill=(176, 132, 86, 255))
    d.ellipse([S(cx - 92), S(cy - 50), S(cx - 30), S(cy - 30)], fill=(255, 255, 255, 120))
    paste_layer(img, lay, ss, 1.8)

    # 木の巣箱（奥・右）
    lay = ss_layer(w, h, ss)
    d = ImageDraw.Draw(lay)
    hx0, hy0 = W(1130, 170)
    hx1, hy1 = W(1430, 420)
    # 影
    d.ellipse([S(hx0 - 30), S(hy1 - 30), S(hx1 + 80), S(hy1 + 30)], fill=(120, 100, 80, 110))
    # 側面（奥行き）
    d.polygon([(S(hx1), S(hy0 + 20)), (S(hx1 + 70), S(hy0 - 10)), (S(hx1 + 70), S(hy1 - 30)), (S(hx1), S(hy1))],
              fill=(186, 146, 98, 255))
    # 正面
    d.rectangle([S(hx0), S(hy0 + 20), S(hx1), S(hy1)], fill=(222, 182, 128, 255))
    # 入口（アーチ）
    ax = (hx0 + hx1) / 2
    d.rectangle([S(ax - 52), S(hy1 - 100), S(ax + 52), S(hy1)], fill=(70, 50, 36, 255))
    d.ellipse([S(ax - 52), S(hy1 - 152), S(ax + 52), S(hy1 - 48)], fill=(70, 50, 36, 255))
    # 屋根
    d.polygon([(S(hx0 - 40), S(hy0 + 40)), (S(ax), S(hy0 - 90)), (S(hx1 + 40), S(hy0 + 40)),
               (S(hx1 + 40), S(hy0 + 60)), (S(ax), S(hy0 - 70)), (S(hx0 - 40), S(hy0 + 60))], fill=(196, 154, 104, 255))
    d.polygon([(S(ax), S(hy0 - 90)), (S(hx1 + 40), S(hy0 + 40)), (S(hx1 + 110), S(hy0 + 10)), (S(ax + 70), S(hy0 - 120))],
              fill=(176, 136, 90, 255))
    lay_s = lay.resize((w, h), Image.LANCZOS)
    # 木目
    la = np.asarray(lay_s, np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    n = fbm(w, h, 64, 3)
    grain_v = 0.5 + 0.5 * np.sin(yy * 0.55 + n * 14 + xx * 0.01)
    mask = (la[..., 3] > 200) & (xx > hx0 - 120) & (xx < hx1 + 120) & (yy > hy0 - 130) & (yy < hy1 + 5)
    k = (0.9 + 0.1 * grain_v)[..., None]
    la[..., :3] = np.where(mask[..., None], la[..., :3] * k, la[..., :3])
    lay_s = Image.fromarray(np.clip(la, 0, 255).astype(np.uint8), "RGBA")
    img.alpha_composite(blur(lay_s, 3.0))

    # 回し車（右奥、一部だけ見える）
    lay = ss_layer(w, h, ss)
    d = ImageDraw.Draw(lay)
    wx, wy = W(1880, 120)
    R = 300
    d.ellipse([S(wx - R), S(wy - R), S(wx + R), S(wy + R)], outline=(160, 196, 226, 255), width=S(26))
    for k in range(24):
        a = k / 24 * math.tau
        d.line([(S(wx + math.cos(a) * (R - 10)), S(wy + math.sin(a) * (R - 10))),
                (S(wx + math.cos(a) * (R - 46)), S(wy + math.sin(a) * (R - 46)))], fill=(150, 186, 216, 255), width=S(8))
    d.ellipse([S(wx - 30), S(wy - 30), S(wx + 30), S(wy + 30)], fill=(150, 186, 216, 255))
    d.rectangle([S(wx - 20), S(wy), S(wx + 20), S(wy + R + 80)], fill=(140, 176, 206, 255))
    paste_layer(img, lay, ss, 3.2)

    # 水槽の枠（左右の縦フチと上のフチ）
    lay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    for (fx, wid) in [(W(-330, 0)[0], 40), (W(1930, 0)[0], 40)]:
        d.rectangle([fx, 0, fx + wid, h], fill=(70, 74, 80, 255))
        d.rectangle([fx + 6, 0, fx + 10, h], fill=(150, 156, 160, 255))
    ty_ = W(0, -760)[1]
    d.rectangle([0, ty_ - 40, w, ty_], fill=(70, 74, 80, 255))
    d.rectangle([0, ty_ - 6, w, ty_ - 2], fill=(150, 156, 160, 255))
    img.alpha_composite(blur(lay, 3.5))
    return img


# ---------------------------------------------------------------- sand texture
def make_sand(size=512):
    # 粒の高さ場（タイル状に繰り返せるよう周期的にぼかす）
    h = rng.random((size, size)).astype(np.float32)
    F = np.fft.rfft2(h)
    fy = np.fft.fftfreq(size)[:, None]
    fx = np.fft.rfftfreq(size)[None, :]
    sig = 0.9
    g = np.exp(-2 * (math.pi * sig) ** 2 * (fx ** 2 + fy ** 2))
    hb = np.fft.irfft2(F * g, s=(size, size))
    hb = (hb - hb.mean()) / hb.std()
    # 粒の陰影（左上からの光）
    gx = np.roll(hb, -1, 1) - np.roll(hb, 1, 1)
    gy = np.roll(hb, -1, 0) - np.roll(hb, 1, 0)
    shade = 1.0 - 0.055 * (gx + gy)
    # 大きめのムラ（タイル可）
    low = rng.random((size // 32, size // 32)).astype(np.float32)
    Fl = np.fft.rfft2(np.kron(low, np.ones((32, 32), np.float32)))
    gl = np.exp(-2 * (math.pi * 10) ** 2 * (fx ** 2 + fy ** 2))
    lowb = np.fft.irfft2(Fl * gl, s=(size, size))
    lowb = (lowb - lowb.mean()) / (lowb.std() + 1e-6)
    base = np.array([231, 216, 190], np.float32)
    col = np.ones((size, size, 3), np.float32) * base
    col *= (shade * (1 + 0.012 * lowb))[..., None]
    # 粒ごとの色ちがい（白い粒・少し濃い粒・灰色の粒）
    specks = rng.random((size, size))
    col[specks > 0.985] *= np.array([1.07, 1.07, 1.09])
    col[specks < 0.012] *= np.array([0.80, 0.76, 0.70])
    m = (specks > 0.5) & (specks < 0.506)
    col[m] = col[m] * 0.6 + np.array([150, 146, 140]) * 0.4
    col += rng.normal(0, 3.2, (size, size, 1))
    img = to_img(col)
    return img


# ---------------------------------------------------------------- leaf dapple
def make_dapple(w=1024, h=768):
    img = Image.new("L", (w, h), 255)
    d = ImageDraw.Draw(img)
    for _ in range(170):
        cx, cy = rng.uniform(-60, w + 60), rng.uniform(-60, h + 60)
        L = rng.uniform(30, 75)
        a = rng.uniform(0, math.pi)
        pts = []
        for k in range(16):
            t = k / 16 * math.tau
            rx = L * math.cos(t)
            ry = L * 0.42 * math.sin(t) * (1 - 0.3 * math.cos(t))
            pts.append((cx + rx * math.cos(a) - ry * math.sin(a), cy + rx * math.sin(a) + ry * math.cos(a)))
        d.polygon(pts, fill=int(rng.uniform(40, 120)))
    img = blur(img, 16)
    return img


# ---------------------------------------------------------------- foreground bedding
def make_fg_bedding(w=2048, h=420):
    ss = 1
    lay = Image.new("RGBA", (w * 3, h), (0, 0, 0, 0))
    # 横に3枚分描いて中央を切り出すとつなぎ目が目立たない
    draw_bedding(lay, 0, w * 3, 70, h + 60, ss, 26, 60, 2600, seed_col=(236, 228, 214))
    d = ImageDraw.Draw(lay)
    d.rectangle([0, 230, w * 3, h], fill=(214, 204, 188, 255))
    draw_bedding(lay, 0, w * 3, 200, h + 80, ss, 50, 80, 1600, seed_col=(236, 228, 214))
    lay = blur(lay, 6)
    mid = lay.crop((w, 0, 2 * w, h))
    # 左右端をなじませて横に並べられるようにする
    a = np.asarray(mid, np.float32)
    left = np.asarray(lay.crop((0, 0, w, h)), np.float32)
    ramp = np.clip(np.arange(w) / 200.0, 0, 1)[None, :, None]
    a = a * ramp + left * (1 - ramp)
    out = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")
    return out


def main():
    print("room...")
    room = make_room()
    print("interior...")
    bg = make_interior(room)
    bg = grain(bg, 2.4)
    bg.save(os.path.join(ASSETS, "bg.jpg"), quality=86)
    print("sand...")
    sand = make_sand()
    sand.save(os.path.join(ASSETS, "sand.jpg"), quality=90)
    print("dapple...")
    dap = make_dapple()
    dap.save(os.path.join(ASSETS, "dapple.png"))
    print("fg bedding...")
    fg = make_fg_bedding()
    fg.save(os.path.join(ASSETS, "bedding_fg.png"))
    # 確認用コピー
    bg.resize((BG_W // 2, BG_H // 2), Image.LANCZOS).save(os.path.join(SHOTS, "gen_bg.jpg"), quality=85)
    tile = Image.new("RGB", (1024, 512))
    tile.paste(sand, (0, 0))
    tile.paste(sand, (512, 0))
    tile.save(os.path.join(SHOTS, "gen_sand_tile.jpg"), quality=88)
    dap.convert("RGB").save(os.path.join(SHOTS, "gen_dapple.jpg"), quality=85)
    fgc = Image.new("RGBA", fg.size, (60, 80, 100, 255))
    fgc.alpha_composite(fg)
    fgc.convert("RGB").save(os.path.join(SHOTS, "gen_bedding_fg.jpg"), quality=85)
    print("done")


if __name__ == "__main__":
    main()
