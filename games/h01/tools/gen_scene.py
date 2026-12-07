"""Generate the scene: room behind the tank, bedding cross-section with burrow,
water bottle, food dish, sunflower seeds, wooden scoop.

World units: 1600 x 1000 design area; images cover a margin around it.
"""
import json
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, distance_transform_edt

sys.path.insert(0, os.path.dirname(__file__))
from scenelib import make_flakes, paint_flakes, to_img, smoothstep

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets')
ONLY = [a for a in sys.argv[1:] if not a.startswith('--')]

# ------------------------------------------------------------------ layout
WX0, WY0, WX1, WY1 = -330, -130, 1930, 1130
BS = 1.25                                  # background pixels per world unit
GROUND = 500                               # hamster foot line on the surface
BAND_TOP = 414                             # where the bedding top meets the back glass
FLOOR = [(420, 500), (560, 501), (625, 509), (690, 538), (760, 590), (835, 658), (905, 735),
         (965, 812), (1020, 880), (1075, 928), (1130, 952)]
CHAMBER = dict(cx=1292, cy=790, rx=305, ry=182, p=2.5)
TUN_OFF, TUN_R = 104, 120
DISH = dict(cx=235, rim_y=432, a=140, b=28, H=78)
BOTTLE_X = 1330
MOUTH = (652, 497, 86, 24)                 # burrow mouth on the surface band (cx, cy, rx, ry)


def w2p(x, y):
    return (x - WX0) * BS, (y - WY0) * BS


def resample(path, step=4.0):
    out = [np.array(path[0], float)]
    for a, b in zip(path[:-1], path[1:]):
        a = np.array(a, float)
        b = np.array(b, float)
        n = max(int(np.linalg.norm(b - a) / step), 1)
        for i in range(1, n + 1):
            out.append(a + (b - a) * i / n)
    return np.array(out)


def hollow_field(W, H):
    """signed distance (world units, negative inside) of tunnel + chamber, on the bg pixel grid."""
    jj, ii = np.meshgrid(np.arange(W), np.arange(H))
    X = WX0 + (jj + 0.5) / BS
    Y = WY0 + (ii + 0.5) / BS
    P = resample(FLOOR, 3)
    d = np.full((H, W), 1e9)
    for k in range(len(P)):
        a = P[max(k - 2, 0)]
        b = P[min(k + 2, len(P) - 1)]
        t = b - a
        t = t / (np.linalg.norm(t) + 1e-9)
        n = np.array([t[1], -t[0]])
        c = P[k] + n * TUN_OFF
        dd = np.hypot(X - c[0], Y - c[1]) - TUN_R
        d = np.minimum(d, dd)
    C = CHAMBER
    q = (np.abs(X - C['cx']) / C['rx']) ** C['p'] + (np.abs(Y - C['cy']) / C['ry']) ** C['p']
    dc = (q ** (1 / C['p']) - 1) * min(C['rx'], C['ry'])
    # smooth union
    k = 40.0
    h = np.clip(0.5 + 0.5 * (dc - d) / k, 0, 1)
    d = dc * (1 - h) + d * h - k * h * (1 - h)
    return d, X, Y


# ------------------------------------------------------------------ room
def room(W, H, rng):
    img = Image.new('RGB', (W, H), (240, 228, 212))
    dr = ImageDraw.Draw(img)
    # wall gradient
    arr = np.zeros((H, W, 3))
    yy = np.linspace(0, 1, H)[:, None]
    top = np.array([244, 236, 224]) / 255
    bot = np.array([228, 214, 196]) / 255
    arr[:] = (top * (1 - yy[..., None]) + bot * yy[..., None])
    img = Image.fromarray((arr * 255).astype(np.uint8))
    dr = ImageDraw.Draw(img)
    # faint wallpaper: tiny pastel dots in a lattice
    for gy in range(0, H, 46):
        for gx in range(0, W, 46):
            ox = (gy // 46) % 2 * 23
            c = [(236, 196, 196), (196, 214, 232), (238, 222, 170)][(gx // 46 + gy // 46) % 3]
            x, y = gx + ox, gy
            dr.ellipse([x - 5, y - 5, x + 5, y + 5], fill=c)
    # window (left)
    wx0, wy0 = w2p(-360, -200)
    wx1, wy1 = w2p(330, 330)
    dr.rectangle([wx0 - 26, wy0 - 26, wx1 + 26, wy1 + 30], fill=(252, 250, 246))
    sky = np.zeros((int(wy1 - wy0), int(wx1 - wx0), 3))
    t = np.linspace(0, 1, sky.shape[0])[:, None, None]
    sky[:] = np.array([0.84, 0.92, 1.0]) * (1 - t) + np.array([0.97, 0.99, 1.0]) * t
    skyim = Image.fromarray((sky * 255).astype(np.uint8))
    sd = ImageDraw.Draw(skyim)
    # trees outside
    for i in range(14):
        x = rng.uniform(0, skyim.width)
        y = rng.uniform(skyim.height * 0.45, skyim.height * 1.0)
        r = rng.uniform(60, 150)
        g = rng.uniform(0.75, 1.0)
        sd.ellipse([x - r, y - r, x + r, y + r], fill=(int(150 * g), int(196 * g), int(140 * g)))
    img.paste(skyim, (int(wx0), int(wy0)))
    # window mullions
    mx = (wx0 + wx1) / 2
    dr.rectangle([mx - 10, wy0, mx + 10, wy1], fill=(250, 248, 244))
    my = wy0 + (wy1 - wy0) * 0.42
    dr.rectangle([wx0, my - 9, wx1, my + 9], fill=(250, 248, 244))
    # curtain on the right of the window: soft pink folds
    cx0, cx1 = wx1 - 40, wx1 + 170
    for i in range(int(cx0), int(cx1)):
        f = 0.5 + 0.5 * math.sin((i - cx0) / 16.0)
        col = (int(236 + 12 * f), int(198 + 16 * f), int(204 + 14 * f))
        dr.line([(i, 0), (i + 6 * math.sin(i / 40), wy1 + 120)], fill=col)
    # wooden desk / shelf on the right, behind the tank
    sx0, sy0 = w2p(1380, 300)
    sx1, sy1 = w2p(1990, 330)
    dr.rectangle([sx0, sy0, sx1, sy1], fill=(176, 128, 86))
    dr.rectangle([sx0, sy1, sx1, sy1 + 300], fill=(198, 156, 112))
    # plush bear on the shelf
    bx, by = w2p(1540, 250)
    br = 70
    dr.ellipse([bx - br, by - br * 0.9, bx + br, by + br * 1.1], fill=(170, 120, 84))
    dr.ellipse([bx - 52, by - 150, bx + 52, by - 46], fill=(176, 126, 88))
    dr.ellipse([bx - 64, by - 168, bx - 30, by - 134], fill=(160, 112, 78))
    dr.ellipse([bx + 30, by - 168, bx + 64, by - 134], fill=(160, 112, 78))
    dr.ellipse([bx - 24, by - 98, bx + 24, by - 66], fill=(226, 196, 160))
    # picture books (no text: just coloured spines)
    x = w2p(1660, 0)[0]
    for col, wdt, hgt in [((120, 170, 210), 34, 150), ((240, 178, 120), 28, 130), ((200, 120, 140), 40, 160),
                          ((150, 200, 150), 30, 120), ((250, 220, 130), 36, 145)]:
        dr.rectangle([x, sy0 - hgt, x + wdt, sy0], fill=col)
        x += wdt + 4
    # potted plant near the window
    px_, py_ = w2p(470, 330)
    dr.polygon([(px_ - 50, py_ - 60), (px_ + 50, py_ - 60), (px_ + 38, py_ + 20), (px_ - 38, py_ + 20)], fill=(214, 140, 104))
    for i in range(9):
        a = -math.pi / 2 + rng.normal(0, 0.7)
        L = rng.uniform(90, 170)
        ex, ey = px_ + math.cos(a) * L, py_ - 60 + math.sin(a) * L
        dr.ellipse([ex - 26, ey - 26, ex + 26, ey + 26], fill=(96, 150, 90))
        dr.line([(px_, py_ - 60), (ex, ey)], fill=(80, 130, 74), width=6)
    img = img.filter(ImageFilter.GaussianBlur(14))
    arr = np.asarray(img).astype(float) / 255
    # window light: warm glow + soft beam
    jj, ii = np.meshgrid(np.arange(W), np.arange(H))
    gx, gy = w2p(0, 60)
    glow = np.exp(-(((jj - gx) / 700) ** 2 + ((ii - gy) / 520) ** 2))
    arr = arr + glow[..., None] * np.array([0.10, 0.09, 0.06])
    beam = smoothstep(260, 0, np.abs((jj - gx) * 0.55 - (ii - gy) * 1.0 - 200)) * smoothstep(1900, 300, jj)
    arr = arr + beam[..., None] * np.array([0.06, 0.05, 0.03])
    return np.clip(arr, 0, 1)


# ------------------------------------------------------------------ water bottle (inside tank, at back)
def bottle(arr, rng):
    H, W = arr.shape[:2]
    cx = w2p(BOTTLE_X, 0)[0]
    y0 = w2p(0, 20)[1]
    y1 = w2p(0, 280)[1]
    rad = 46 * BS
    jj, ii = np.meshgrid(np.arange(W), np.arange(H))
    u = (jj - cx) / rad
    inside = (np.abs(u) < 1) & (ii > y0) & (ii < y1)
    # rounded bottom
    yb = y1 + 0 * u
    cap = (ii >= y1) & (((jj - cx) / rad) ** 2 + ((ii - y1) / (rad * 0.5)) ** 2 < 1)
    body = inside | cap
    nz = np.sqrt(np.clip(1 - u ** 2, 0, 1))
    waterline = y0 + (y1 - y0) * 0.35
    water = body & (ii > waterline)
    # translucent plastic: tint the background, add bright edges & highlight stripe
    a = arr.copy()
    tint = np.array([0.86, 0.94, 0.98])
    lum = 0.9 + 0.1 * nz
    a[body] = a[body] * 0.55 + (tint * 0.45)[None] * lum[body][:, None]
    wcol = np.array([0.70, 0.86, 0.92])
    a[water] = a[water] * 0.5 + wcol * 0.5 * (0.85 + 0.15 * nz[water])[:, None]
    edge = body & (np.abs(u) > 0.86)
    a[edge] = a[edge] * 0.75 + 0.25 * np.array([0.6, 0.7, 0.75])
    hl = body & (u > -0.62) & (u < -0.42)
    a[hl] = a[hl] * 0.55 + 0.45
    hl2 = body & (u > 0.5) & (u < 0.58)
    a[hl2] = a[hl2] * 0.75 + 0.25
    # cap (top) + metal clip holder
    capr = (np.abs(jj - cx) < rad * 0.75) & (ii > y0 - 30 * BS) & (ii <= y0)
    a[capr] = np.array([0.36, 0.62, 0.78]) * (0.8 + 0.2 * nz[capr])[:, None]
    # sipper tube: metal, going down from the bottom
    t0 = y1 + rad * 0.4
    t1 = w2p(0, 395)[1]
    tube = (np.abs(jj - cx - (ii - t0) * 0.18) < 7 * BS) & (ii > y1) & (ii < t1)
    tu = (jj - cx - (ii - t0) * 0.18) / (7 * BS)
    a[tube] = (0.55 + 0.35 * np.cos(tu[tube] * 1.4 + 0.5))[:, None] * np.array([0.82, 0.84, 0.86])
    ball_c = (cx + (t1 - t0) * 0.18, t1)
    ball = ((jj - ball_c[0]) ** 2 + (ii - ball_c[1]) ** 2) < (8 * BS) ** 2
    a[ball] = np.array([0.8, 0.82, 0.85])
    # wire holder ring
    ring = (np.abs(ii - (y0 + (y1 - y0) * 0.55)) < 3) & body
    a[ring] = np.array([0.55, 0.57, 0.6])
    # slight softness (it's at the back of the tank)
    sharp = a
    soft = np.stack([gaussian_filter(sharp[..., c], 1.6) for c in range(3)], -1)
    m = (body | capr | tube | ball | ring)
    m = gaussian_filter(m.astype(float), 2.0)[..., None]
    return arr * (1 - m) + soft * m


# ------------------------------------------------------------------ bedding
WOOD = (0.97, 0.90, 0.75)


def bedding(W, H, rng):
    buf = np.zeros((H, W, 4))
    gy = w2p(0, GROUND)[1]
    by = w2p(0, BAND_TOP)[1]
    # --- top surface band, seen at a grazing angle (squashed flakes)
    band = np.zeros((H, W, 4))
    for layer, (sq, n, lum) in enumerate([(0.3, 4500, 0.98), (0.36, 3800, 1.04), (0.42, 3000, 1.1)]):
        reg = (0, by - 6, W, gy + 6)
        fl = make_flakes(rng, n, reg, BS, size=(28, 66), width=(12, 22), ang_bias=0, ang_spread=0.5,
                         base=tuple(np.array(WOOD) * lum), bvar=0.1, squash=sq)
        # keep further flakes (top) slightly darker/hazier
        cy = fl['pts'][:, 2, 1]
        depth = np.clip((cy - by) / (gy - by), 0, 1)
        fl['cols'] *= (0.84 + 0.2 * depth)[:, None]
        paint_flakes(band, fl)
    # depth of field: blur far part
    bandb = np.stack([gaussian_filter(band[..., c], 3.0) for c in range(4)], -1)
    yy = np.arange(H)[:, None, None]
    tblur = smoothstep(gy - 10, by + 10, yy)
    band = band * (1 - tblur) + bandb * tblur
    # shadow line at back glass
    shade = 1 - 0.35 * np.exp(-((yy - by) / 9.0) ** 2)
    band[..., :3] *= shade
    # --- cross-section: shavings pressed against the front glass
    cs = np.zeros((H, W, 4))
    cs[..., :3] = np.array([0.6, 0.5, 0.37])
    cs[..., 3] = 1
    top = gy - 4
    for k, (n, sz, wd, lum) in enumerate([(6000, (30, 76), (8, 20), 0.8), (6000, (28, 72), (8, 19), 0.9),
                                         (5500, (26, 66), (7, 18), 1.0)]):
        fl = make_flakes(rng, n, (0, top - 10, W, H + 20), BS, size=sz, width=wd, ang_bias=0.0, ang_spread=0.55, bend=0.2,
                         base=tuple(np.array(WOOD) * lum), bvar=0.07, alpha=(0.72, 0.95))
        paint_flakes(cs, fl)
    return band, cs


def compose_bg(rng):
    W = int((WX1 - WX0) * BS)
    H = int((WY1 - WY0) * BS)
    print('bg size', W, H)
    arr = room(W, H, rng)
    arr = bottle(arr, rng)
    band, cs = bedding(W, H, rng)
    gy = w2p(0, GROUND)[1]
    by = w2p(0, BAND_TOP)[1]
    yy = np.arange(H)[:, None]
    jj = np.arange(W)[None, :]
    noise = gaussian_filter(rng.normal(0, 1, (W,)), 6) * 6
    top_edge = by + noise[None, :]
    ba = band[..., 3] * smoothstep(top_edge - 4, top_edge + 4, yy)
    rgb = np.where(band[..., 3:4] > 1e-4, band[..., :3] / np.maximum(band[..., 3:4], 1e-4), 0)
    arr = arr * (1 - ba[..., None]) + rgb * ba[..., None]
    # burrow mouth on the surface band
    ex, ey = w2p(MOUTH[0], MOUTH[1])
    q = ((jj - ex) / (MOUTH[2] * BS)) ** 2 + ((yy - ey) / (MOUTH[3] * BS)) ** 2
    mouth = smoothstep(1.0, 0.75, q)
    shade_m = 0.28 + 0.25 * smoothstep(ey - MOUTH[3] * BS, ey + 10 * BS, yy)
    mcol = np.array([0.42, 0.34, 0.24]) * shade_m[..., None]
    arr = arr * (1 - mouth[..., None]) + mcol * mouth[..., None]
    pts_n = 260
    ang = rng.uniform(np.pi * 1.05, np.pi * 1.95, pts_n)
    rr = rng.uniform(0.95, 1.25, pts_n)
    mx = ex + np.cos(ang) * MOUTH[2] * BS * rr
    my = ey + np.sin(ang) * MOUTH[3] * BS * rr
    mound = np.zeros((H, W, 4))
    fl = make_flakes(rng, 0, (0, 0, 1, 1), BS, size=(22, 50), width=(10, 18), ang_spread=0.5,
                     base=tuple(np.array(WOOD) * 1.05), bvar=0.1, squash=0.45, xy=(mx, my))
    paint_flakes(mound, fl)
    ma = mound[..., 3:4]
    arr = arr * (1 - ma) + np.where(ma > 1e-4, mound[..., :3] / np.maximum(ma, 1e-4), 0) * ma
    # ---- hollow field
    d, X, Y = hollow_field(W, H)
    nfield = gaussian_filter(rng.normal(0, 1, d.shape), 5) * 5
    dn = d + nfield
    inside = smoothstep(1.5, -1.5, dn) * (yy > gy - 2)
    # back wall of compacted bedding (out of focus) -> goes in the background everywhere below ground
    back = cs[..., :3].copy()
    back = np.stack([gaussian_filter(back[..., c], 2.4) for c in range(3)], -1)
    depth_in = np.clip(-dn / 70.0, 0, 1)
    light = 0.42 + 0.3 * depth_in
    light = light * (0.85 + 0.15 * smoothstep(-40, 40, -np.roll(dn, int(30 * BS), axis=0)))
    back = back * light[..., None] * np.array([0.98, 0.95, 0.92])
    below = (yy > gy - 6).astype(float)
    arr = arr * (1 - below[..., None]) + back * below[..., None]
    # ---- foreground: shavings pressed against the glass, hollow cut out
    noise2 = gaussian_filter(rng.normal(0, 1, (W,)), 3) * 4
    front_edge = gy + 2 + noise2[None, :]
    csa = smoothstep(front_edge - 3, front_edge + 3, yy).astype(float)
    dark = 1 - 0.22 * smoothstep(gy, gy + 700, yy)
    fg = np.zeros((H, W, 4))
    fa = csa * (1 - inside)
    fg[..., :3] = cs[..., :3] * dark[..., None] * (1 - 0.25 * np.exp(-((yy - front_edge) / 8) ** 2))[..., None] * fa[..., None]
    fg[..., 3] = fa
    # shadowed rim where the cut edge meets the hollow
    rimd = np.exp(-np.clip(dn, 0, None) / 10.0) * fa
    fg[..., :3] *= (1 - 0.35 * rimd)[..., None]
    # overhanging shavings along the cut edge + loose shavings on the hollow floor (in front of feet)
    rim = np.zeros((H, W, 4))
    edge_pts = np.argwhere((np.abs(dn) < 5) & (yy + np.zeros_like(dn) > gy + 6))
    if len(edge_pts):
        sel = edge_pts[rng.choice(len(edge_pts), min(2600, len(edge_pts)), replace=False)]
        fl = make_flakes(rng, 0, (0, 0, 1, 1), BS, size=(20, 48), width=(9, 17), ang_spread=0.9,
                         base=tuple(np.array(WOOD) * 0.92), bvar=0.12, xy=(sel[:, 1].astype(float), sel[:, 0].astype(float)))
        fl['cols'] *= (1 - 0.18 * smoothstep(gy, gy + 700, sel[:, 0].astype(float)))[:, None]
        paint_flakes(rim, fl)
    floor_pts = []
    for j in range(0, W, 4):
        idx = np.nonzero(inside[:, j] > 0.5)[0]
        if len(idx) == 0:
            continue
        yb = idx.max()
        if yb < gy + 20:
            continue
        floor_pts.append((j, yb - rng.uniform(-2, 8)))
    floor_pts = np.array(floor_pts, float)
    fl = make_flakes(rng, 0, (0, 0, 1, 1), BS, size=(22, 50), width=(10, 18), ang_spread=0.3,
                     base=tuple(np.array(WOOD) * 0.9), bvar=0.1, squash=0.6, xy=(floor_pts[:, 0], floor_pts[:, 1]))
    paint_flakes(rim, fl)
    ra = rim[..., 3:4]
    fg = rim + fg * (1 - ra)
    # crop fg to the rows below the surface
    r0 = int(gy - 12)
    fgimg = to_img(fg[r0:])
    img = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8))
    return img, fgimg, WY0 + r0 / BS, d, inside


def floor_curve(d, inside, step=8):
    """hamster foot line inside the chamber (world units)."""
    H, W = d.shape
    xs = list(range(1060, 1600, step))
    out = []
    for x in xs:
        j = int((x - WX0) * BS)
        idx = np.nonzero(inside[:, j] > 0.5)[0]
        idx = idx[idx > (GROUND - WY0) * BS + 30]
        if len(idx) == 0:
            continue
        yb = idx.max() / BS + WY0
        out.append([x, round(float(yb - 8), 1)])
    return out


def ceiling_curve(inside, step=8):
    out = []
    for x in range(960, 1600, step):
        j = int((x - WX0) * BS)
        idx = np.nonzero(inside[:, j] > 0.5)[0]
        idx = idx[idx > (GROUND - WY0) * BS + 10]
        if len(idx) == 0:
            continue
        out.append([x, round(float(idx.min() / BS + WY0), 1)])
    return out


# ------------------------------------------------------------------ foreground lip (over hamster feet)
def fg_lip(rng):
    W = int((WX1 - WX0) * BS)
    gy = w2p(0, GROUND)[1]
    h = int(44 * BS)
    buf = np.zeros((h, W, 4))
    y0 = gy - h * 0.55
    n = 2600
    cx = rng.uniform(0, W, n)
    # avoid the burrow opening
    wx = cx / BS + WX0
    keep = (wx < MOUTH[0] - MOUTH[2] - 10) | (wx > MOUTH[0] + MOUTH[2] + 30)
    cx = cx[keep]
    cy = rng.normal(gy - y0 + 6, 5, len(cx))
    fl = make_flakes(rng, 0, (0, 0, 1, 1), BS, size=(16, 40), width=(8, 16), ang_spread=0.6,
                     base=tuple(np.array(WOOD) * 1.02), bvar=0.12, squash=0.5, xy=(cx, cy))
    paint_flakes(buf, fl)
    img = to_img(buf)
    return img, y0


# ------------------------------------------------------------------ sunflower seeds
def seed_sprite(rng, L=72, Wd=30, dark=0.0):
    S = 2
    H, Wp = int(Wd * 1.4 * S), int(L * 1.15 * S)
    jj, ii = np.meshgrid(np.arange(Wp), np.arange(H))
    u = (jj + 0.5) / S / L - 0.07          # 0 at blunt end .. 1 at tip
    v = ((ii + 0.5) / S - H / S / 2) / (Wd / 2)
    # teardrop half width
    uu = np.clip(u, 0, 1)
    hw = np.where((u >= 0) & (u <= 1), np.sin(np.pi * np.clip(uu, 0, 1) ** 0.75) ** 0.7 * (1 - 0.25 * uu), 0)
    hw = hw * (1 + 0.04 * np.sin(uu * 9 + rng.uniform(0, 6)))
    q = v / np.maximum(hw, 1e-3)
    inside = (np.abs(q) < 1) & (hw > 0.02)
    nz = np.sqrt(np.clip(1 - q ** 2, 0, 1))
    # stripes across the hull (longitudinal): position by q with wobble
    nstr = rng.integers(4, 7)
    phase = rng.uniform(0, 6.28)
    wob = 0.08 * np.sin(uu * 7 + phase)
    sp = (q + wob) * nstr * 0.5 + phase
    stripe = smoothstep(0.78, 0.93, np.abs(np.sin(sp * np.pi * 0.5))) * smoothstep(0.08, 0.2, uu) * smoothstep(0.98, 0.8, uu)
    stripe *= (0.7 + 0.3 * np.sin(uu * 13 + phase * 2))
    blk = np.array([0.13, 0.12, 0.115]) * (1 - 0.4 * dark)
    wht = np.array([0.80, 0.78, 0.74]) * (1 - 0.3 * dark)
    # greyish mottling between stripes
    mott = gaussian_filter(rng.normal(0, 1, q.shape), (1.0, 6.0))
    blk = blk[None, None] * (1 + 0.5 * mott[..., None]) + np.array([0.1, 0.1, 0.1]) * smoothstep(0.5, 0.9, np.abs(np.sin(sp * np.pi * 0.5)))[..., None] * 0.6
    col = blk * (1 - stripe[..., None]) + wht[None, None] * stripe[..., None]
    # center ridge + shading
    Lx = np.array([-0.4, -0.6, 0.7])
    Lx = Lx / np.linalg.norm(Lx)
    N = np.stack([np.zeros_like(q), q, nz], -1) * np.array([0, -1, 1])
    ndl = np.clip(N @ Lx * 0.8 + 0.45, 0, 1.2)
    col = col * (0.55 + 0.6 * ndl[..., None])
    spec = np.clip(N @ (Lx + np.array([0, 0, 1])) / np.linalg.norm(Lx + np.array([0, 0, 1])), 0, 1) ** 14
    col = col + spec[..., None] * 0.12
    a = inside.astype(float)
    a = gaussian_filter(a, 0.6)
    rgba = np.concatenate([np.clip(col, 0, 1), a[..., None]], -1)
    im = Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA')
    im = im.resize((Wp // S, H // S), Image.LANCZOS)
    return im


# ------------------------------------------------------------------ dish (ceramic bowl)
def dish(rng):
    S = 2.0     # px per world unit
    a, b, Hh = DISH['a'], DISH['b'], DISH['H']
    pad = 14
    W = int((2 * a + 2 * pad) * S)
    H = int((Hh + 2 * b + 2 * pad) * S)
    cx = W / 2
    cy = (pad + b) * S             # rim centre in px
    thick = 9

    def r_out(h):
        t = np.clip(h / Hh, 0, 1)
        return a - 26 * t ** 1.7

    hs = np.linspace(0, Hh, int(Hh * S * 3))
    th = np.linspace(0, 2 * np.pi, int(2 * np.pi * a * S * 2.5), endpoint=False)
    Hm, Tm = np.meshgrid(hs, th, indexing='ij')
    L = np.array([-0.35, -0.75, 0.55])
    L = L / np.linalg.norm(L)
    V = np.array([0, -0.2, 1.0])
    V = V / np.linalg.norm(V)
    glaze_out = np.array([0.62, 0.80, 0.82])
    glaze_in = np.array([0.95, 0.93, 0.88])

    def shade(N, base, spec=0.6, gloss=60):
        nd = np.clip(N @ L, 0, 1)
        Hv = (L + V) / np.linalg.norm(L + V)
        sp = np.clip(N @ Hv, 0, 1) ** gloss
        # window reflection band
        R = 2 * (N @ V)[..., None] * N - V
        wref = smoothstep(0.75, 0.92, R @ np.array([-0.55, -0.55, 0.62]) / np.linalg.norm([-0.55, -0.55, 0.62]))
        return base * (0.45 + 0.6 * nd)[..., None] + (sp * spec + wref * 0.25)[..., None]

    back = np.zeros((H, W, 4))
    front = np.zeros((H, W, 4))

    def splat(buf, X, Y, C, order):
        X = X.ravel()[order]
        Y = Y.ravel()[order]
        C = C.reshape(-1, 3)[order]
        xi = np.clip(X.astype(int), 0, W - 1)
        yi = np.clip(Y.astype(int), 0, H - 1)
        buf[yi, xi, :3] = C
        buf[yi, xi, 3] = 1

    # inner wall (back half visible through the opening) + inner floor
    r_in = r_out(Hm) - thick
    hin = Hm[Hm <= Hh - thick].max()
    mask_in = Hm <= Hh - thick
    Xi = cx + r_in * np.cos(Tm) * S
    Yi = cy + (Hm + b * (r_in / a) * np.sin(Tm)) * S
    dr = 26 * 1.7 * (np.clip(Hm / Hh, 0, 1)) ** 0.7 / Hh
    Ni = np.stack([-np.cos(Tm), -dr * 0 - 0.25, -np.sin(Tm)], -1)
    Ni = Ni / np.linalg.norm(Ni, axis=-1, keepdims=True)
    Ci = shade(Ni, glaze_in, 0.12, 20) * 0.92
    order = np.argsort(-np.sin(Tm).ravel())     # far (sin<0) last? we want back (sin<0) drawn last to be visible
    sel = (np.sin(Tm) < 0.05) & mask_in
    idx = np.nonzero(sel.ravel())[0]
    o = idx[np.argsort(np.sin(Tm).ravel()[idx])[::-1]]
    splat(back, Xi, Yi, Ci, o)
    # inner floor disk
    fr = r_out(Hh - thick) - thick
    yy, xx = np.mgrid[0:H, 0:W]
    fy = cy + (Hh - thick) * S
    fl = ((xx - cx) / (fr * S)) ** 2 + ((yy - fy) / (b * fr / a * S)) ** 2 < 1
    back[fl, :3] = glaze_in * 0.8
    back[fl, 3] = 1
    # outer wall, front half
    ro = r_out(Hm)
    Xo = cx + ro * np.cos(Tm) * S
    Yo = cy + (Hm + b * (ro / a) * np.sin(Tm)) * S
    dro = 26 * 1.7 * np.clip(Hm / Hh, 0, 1) ** 0.7 / Hh
    No = np.stack([np.cos(Tm), -np.full_like(Tm, 0.0) + dro * 0.6, np.sin(Tm)], -1)
    No = No * np.array([1, 1, 1])
    No[..., 1] = -No[..., 1]
    No = No / np.linalg.norm(No, axis=-1, keepdims=True)
    # flip y for screen-space shading convention (L has y down)
    Co = shade(np.stack([No[..., 0], No[..., 1] * -1, No[..., 2]], -1), glaze_out)
    # darker toward the base (ambient occlusion from bedding)
    Co = Co * (1 - 0.35 * smoothstep(0.6, 1.0, Hm / Hh))[..., None]
    sel = np.sin(Tm) > -0.05
    idx = np.nonzero(sel.ravel())[0]
    o = idx[np.argsort(np.sin(Tm).ravel()[idx])]
    splat(front, Xo, Yo, Co, o)
    # rim: thick rounded lip, back half on the back layer, front half on the front layer
    rr = np.linspace(a - thick, a, 40)
    th2 = np.linspace(0, 2 * np.pi, 3000)
    Rm, T2 = np.meshgrid(rr, th2, indexing='ij')
    lipu = (Rm - (a - thick / 2)) / (thick / 2)
    Xr = cx + Rm * np.cos(T2) * S
    Yr = cy + (b * (Rm / a) * np.sin(T2) - 2.5 * np.sqrt(np.clip(1 - lipu ** 2, 0, 1))) * S
    Nr = np.stack([lipu * np.cos(T2), np.full_like(T2, -1.0) * np.sqrt(np.clip(1 - lipu ** 2, 0, 1)) - 0.3, lipu * np.sin(T2) + 0.2], -1)
    Nr = Nr / np.linalg.norm(Nr, axis=-1, keepdims=True)
    Cr = shade(Nr, glaze_out * 0.5 + glaze_in * 0.5, 0.9, 80)
    s2 = np.sin(T2)
    idx = np.nonzero((s2 < 0).ravel())[0]
    splat(back, Xr, Yr, Cr, idx)
    idx = np.nonzero((s2 >= 0).ravel())[0]
    splat(front, Xr, Yr, Cr, idx[np.argsort(s2.ravel()[idx])])

    def fin(buf):
        # fill tiny holes & anti-alias
        a_ = buf[..., 3]
        for c in range(3):
            num = gaussian_filter(buf[..., c] * a_, 0.8)
            den = gaussian_filter(a_, 0.8)
            buf[..., c] = np.where(den > 1e-3, num / np.maximum(den, 1e-3), 0)
        buf[..., 3] = np.clip(gaussian_filter(a_, 0.7) * 1.3, 0, 1)
        im = Image.fromarray((np.clip(buf, 0, 1) * 255).astype(np.uint8), 'RGBA')
        return im
    return fin(back), fin(front), dict(x=-(W / 2) / S, y=-cy / S, w=W / S, h=H / S)


# ------------------------------------------------------------------ wooden scoop
def scoop(rng, full=True):
    S = 2.0
    W, H = int(250 * S), int(130 * S)
    yy, xx = np.mgrid[0:H, 0:W].astype(float)
    buf = np.zeros((H, W, 4))
    wood = np.array([0.80, 0.62, 0.40])
    # grain texture
    g = gaussian_filter(rng.normal(0, 1, (H, W)), (0.8, 10))
    grain = 1 + 0.12 * np.sin(yy * 0.35 + g * 3) + 0.06 * g
    # cup: cylinder axis vertical, centered at (80, 70), radius 52, height 60
    ccx, rad, top, bot = 80 * S, 52 * S, 40 * S, 104 * S
    eb = 12 * S
    u = (xx - ccx) / rad
    inside_x = np.abs(u) < 1
    yfront_top = top + eb * np.sqrt(np.clip(1 - u ** 2, 0, 1))
    yfront_bot = bot + eb * np.sqrt(np.clip(1 - u ** 2, 0, 1))
    wall = inside_x & (yy >= yfront_top) & (yy <= yfront_bot)
    nz = np.sqrt(np.clip(1 - u ** 2, 0, 1))
    lamb = np.clip(0.4 + 0.6 * (nz * 0.8 - u * 0.4), 0.2, 1.1)
    buf[wall, :3] = (wood * lamb[..., None] * grain[..., None])[wall]
    buf[wall, 3] = 1
    # opening (ellipse) on top: inner wall darker, or seeds
    op = ((xx - ccx) / (rad * 0.93)) ** 2 + ((yy - top) / (eb * 0.93)) ** 2 < 1
    rimm = (((xx - ccx) / rad) ** 2 + ((yy - top) / eb) ** 2 < 1) & ~op
    buf[rimm, :3] = (wood * 1.1 * grain[..., None])[rimm]
    buf[rimm, 3] = 1
    if full:
        sd = np.zeros((H, W, 3))
        n = gaussian_filter(rng.normal(0, 1, (H, W)), 1.2)
        stripes = (np.sin(xx * 0.9 + n * 6) > 0.4).astype(float)
        sc = np.array([0.1, 0.09, 0.08]) * (1 - stripes[..., None]) + np.array([0.78, 0.76, 0.72]) * stripes[..., None]
        sc = sc * (0.7 + 0.5 * gaussian_filter(rng.random((H, W)), 1.5)[..., None])
        buf[op, :3] = sc[op]
    else:
        inner = wood * 0.55 * (0.8 + 0.2 * (1 - np.abs(u)))[..., None]
        buf[op, :3] = (inner * grain[..., None])[op]
    buf[op, 3] = 1
    # handle: long flat stick to the right, angled up
    hx0, hy0 = ccx + rad * 0.9, top + 20 * S
    ang = math.radians(-22)
    L = 150 * S
    t = ((xx - hx0) * math.cos(ang) + (yy - hy0) * math.sin(ang)) / L
    dperp = -(xx - hx0) * math.sin(ang) + (yy - hy0) * math.cos(ang)
    hw = (9 - 2 * np.clip(t, 0, 1)) * S
    handle = (t > -0.05) & (t < 1) & (np.abs(dperp) < hw)
    hl = 0.75 + 0.35 * (1 - np.abs(dperp / hw))
    hgrain = 1 + 0.08 * np.sin(dperp * 0.8 + g * 2)
    hc = wood * hl[..., None] * hgrain[..., None]
    sel = handle & ~(wall | op | rimm)
    buf[sel, :3] = hc[sel]
    buf[sel, 3] = 1
    a = gaussian_filter(buf[..., 3], 0.7)
    buf[..., 3] = np.clip(a * 1.2, 0, 1)
    im = Image.fromarray((np.clip(buf, 0, 1) * 255).astype(np.uint8), 'RGBA').resize((W // 2, H // 2), Image.LANCZOS)
    # pivot at the cup's lip (pouring edge) in sprite px (scale 1 px per world unit)
    return im, dict(cupx=80, cupy=40, lipx=28, lipy=46)


# ------------------------------------------------------------------ main
if __name__ == '__main__':
    rng = np.random.default_rng(7)
    os.makedirs(OUT, exist_ok=True)
    layout_path = os.path.join(OUT, 'layout.json')
    layout = json.load(open(layout_path)) if os.path.exists(layout_path) else {}
    layout.update(dict(world=[1600, 1000], bg=dict(x0=WX0, y0=WY0, x1=WX1, y1=WY1, scale=BS), ground=GROUND,
                       band_top=BAND_TOP, floor=FLOOR, chamber=CHAMBER, dish=DISH, bottle_x=BOTTLE_X))
    if not ONLY or 'bg' in ONLY:
        img, fgimg, fgy, d, inside = compose_bg(rng)
        img.save(os.path.join(OUT, 'bg.jpg'), quality=86, optimize=True, progressive=True)
        fgimg.save(os.path.join(OUT, 'fg.webp'), quality=84, method=6)
        layout['fg'] = dict(x=WX0, y=fgy, w=fgimg.width / BS, h=fgimg.height / BS)
        layout['mouth'] = MOUTH
        layout['chamber_floor'] = floor_curve(d, inside)
        layout['chamber_ceiling'] = ceiling_curve(inside)
    if not ONLY or 'lip' in ONLY:
        lip, y0 = fg_lip(rng)
        lip.save(os.path.join(OUT, 'lip.png'), optimize=True)
        layout['lip'] = dict(x=WX0, y=WY0 + y0 / BS, w=lip.width / BS, h=lip.height / BS)
    if not ONLY or 'seeds' in ONLY:
        ims = [seed_sprite(rng, dark=rng.uniform(-0.1, 0.4)) for _ in range(8)]
        w = max(i.width for i in ims)
        h = max(i.height for i in ims)
        sheet = Image.new('RGBA', (w * len(ims), h))
        for k, im in enumerate(ims):
            sheet.alpha_composite(im, (k * w, 0))
        sheet.save(os.path.join(OUT, 'seeds.png'), optimize=True)
        layout['seeds'] = dict(n=len(ims), w=w, h=h, len_world=26)
    if not ONLY or 'dish' in ONLY:
        b, f, info = dish(rng)
        b.save(os.path.join(OUT, 'dish_back.png'), optimize=True)
        f.save(os.path.join(OUT, 'dish_front.png'), optimize=True)
        layout['dish_img'] = info
    if not ONLY or 'scoop' in ONLY:
        s1, info = scoop(rng, True)
        s2, _ = scoop(rng, False)
        s1.save(os.path.join(OUT, 'scoop_full.png'), optimize=True)
        s2.save(os.path.join(OUT, 'scoop_empty.png'), optimize=True)
        layout['scoop'] = info
    json.dump(layout, open(layout_path, 'w'), indent=1)
    print('ok')
