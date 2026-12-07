"""Procedural, photo-leaning textures and props for the cage scene.

Outputs into games/h02/assets/:
  room.jpg        out-of-focus children's room behind the tank (window hole is painted
                  magenta-free: a separate mask image marks it)
  room_mask.png   alpha mask of the window glass (sky shows through)
  bedding.jpg     seamless aspen-shavings texture (cross-section seen through the glass)
  bedtop.jpg      seamless texture for the bedding top surface (lighter, looser)
  chips.png       16 loose shaving sprites (for flying / surface chips)
  house.png       wooden hideout, front view with door
  bowl.png        ceramic food bowl with seeds
  bottle.png      drinking bottle with metal spout
  wood.jpg        desk wood texture
Scale: 2 px per game unit (game unit = 1/30 cm).
"""
import math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), 'assets')
os.makedirs(OUT, exist_ok=True)
rng = np.random.RandomState(7)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise2(w, h, scale, seed=0, tile=True):
    """value noise, tileable when w,h are multiples of scale"""
    r = np.random.RandomState(seed)
    gw, gh = int(math.ceil(w / scale)), int(math.ceil(h / scale))
    g = r.rand(gh + 1, gw + 1)
    if tile:
        g[-1, :] = g[0, :]
        g[:, -1] = g[:, 0]
    y, x = np.mgrid[0:h, 0:w] / scale
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - xi, y - yi
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a = g[yi, xi] * (1 - fx) + g[yi, xi + 1] * fx
    b = g[yi + 1, xi] * (1 - fx) + g[yi + 1, xi + 1] * fx
    return a * (1 - fy) + b * fy


def fbm(w, h, scale, octaves=4, seed=0):
    out = np.zeros((h, w))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        out += amp * noise2(w, h, max(2, scale / 2 ** o), seed + o)
        tot += amp
        amp *= 0.5
    return out / tot


def save_rgb(a, name, q=88):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, name), quality=q)


def save_rgba(a, name):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(os.path.join(OUT, name), optimize=True)


# ---------------------------------------------------------------- wood -----
def wood_tex(w, h, seed=0, base=(0.80, 0.63, 0.43), dark=(0.60, 0.43, 0.27), vertical=True, freq=0.11):
    n1 = fbm(w, h, 64, 4, seed)
    n2 = fbm(w, h, 8, 3, seed + 10)
    if vertical:
        x = np.mgrid[0:h, 0:w][1].astype(float)
        stretch = np.mgrid[0:h, 0:w][0] * 0.02
    else:
        x = np.mgrid[0:h, 0:w][0].astype(float)
        stretch = np.mgrid[0:h, 0:w][1] * 0.02
    g = np.sin((x + n1 * 60 + 6 * np.sin(stretch)) * freq) * 0.5 + 0.5
    g = g ** 3
    t = np.clip(g * 0.7 + (n2 - 0.5) * 0.5 + (n1 - 0.5) * 0.3, 0, 1)
    col = np.array(base)[None, None] * (1 - t[..., None]) + np.array(dark)[None, None] * t[..., None]
    col *= (0.94 + 0.12 * n2[..., None])
    return col


# ------------------------------------------------------- bedding chips -----
CHIP_COLS = [(0.93, 0.85, 0.66), (0.90, 0.80, 0.60), (0.95, 0.89, 0.74), (0.86, 0.75, 0.55), (0.97, 0.92, 0.80)]


def chip_poly(cx, cy, L, wdt, ang, curl):
    """a curled wood-shaving ribbon as polygon points"""
    pts_a, pts_b = [], []
    n = 10
    for i in range(n + 1):
        t = i / n - 0.5
        a = ang + curl * t
        px = cx + math.cos(ang) * t * L + math.cos(ang + math.pi / 2) * curl * (t * t) * L * 0.6
        py = cy + math.sin(ang) * t * L + math.sin(ang + math.pi / 2) * curl * (t * t) * L * 0.6
        ww = wdt * (0.55 + 0.45 * math.cos(t * math.pi))
        nx, ny = math.cos(a + math.pi / 2), math.sin(a + math.pi / 2)
        pts_a.append((px + nx * ww, py + ny * ww))
        pts_b.append((px - nx * ww, py - ny * ww))
    return pts_a + pts_b[::-1]


def bedding_texture(S=512, count=2600, seed=3, light=1.0, scale=1.0):
    r = np.random.RandomState(seed)
    ss = 2
    W = S * ss
    img = Image.new('RGB', (W, W), (int(0.42 * 255), int(0.34 * 255), int(0.22 * 255)))
    d = ImageDraw.Draw(img)
    for i in range(count):
        cx, cy = r.rand() * W, r.rand() * W
        L = r.uniform(30, 90) * ss * scale
        wdt = r.uniform(5, 13) * ss * scale
        ang = r.rand() * math.pi * 2
        curl = r.uniform(-2.2, 2.2)
        c = np.array(CHIP_COLS[r.randint(len(CHIP_COLS))]) * r.uniform(0.80, 1.05) * light
        depth = i / count                     # later = on top = brighter
        c = c * (0.55 + 0.45 * depth)
        for ox in (-W, 0, W):
            for oy in (-W, 0, W):
                if not (-120 * ss < cx + ox < W + 120 * ss and -120 * ss < cy + oy < W + 120 * ss):
                    continue
                pts = chip_poly(cx + ox, cy + oy, L, wdt, ang, curl)
                # shadow under the chip
                sh = [(x + 3 * ss, y + 4 * ss) for x, y in pts]
                d.polygon(sh, fill=tuple(int(v * 255 * 0.55) for v in c))
                d.polygon(pts, fill=tuple(int(min(1, v) * 255) for v in c))
                # grain line along the chip
                mid = pts[:len(pts) // 2]
                d.line(mid, fill=tuple(int(min(1, v * 0.86) * 255) for v in c), width=max(1, ss))
    img = img.resize((S, S), Image.LANCZOS)
    a = np.asarray(img).astype(float) / 255
    a *= (0.92 + 0.16 * noise2(S, S, 64, seed + 5))[..., None]
    return a


def chips_sprites(n=16, size=48, seed=11):
    r = np.random.RandomState(seed)
    ss = 3
    sheet = Image.new('RGBA', (size * n, size), (0, 0, 0, 0))
    for i in range(n):
        im = Image.new('RGBA', (size * ss, size * ss), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        c = np.array(CHIP_COLS[i % len(CHIP_COLS)]) * r.uniform(0.9, 1.04)
        L = r.uniform(26, 40) * ss
        wdt = r.uniform(5, 9) * ss
        curl = r.uniform(-2.5, 2.5)
        ang = r.rand() * math.pi
        pts = chip_poly(size * ss / 2, size * ss / 2, L, wdt, ang, curl)
        d.polygon(pts, fill=tuple(int(min(1, v) * 255) for v in c) + (255,))
        mid = pts[:len(pts) // 2]
        d.line(mid, fill=tuple(int(min(1, v * 0.78) * 255) for v in c) + (255,), width=ss)
        other = pts[len(pts) // 2:]
        d.line(other, fill=tuple(int(min(1, v * 1.08) * 255) for v in c) + (255,), width=ss)
        im = im.resize((size, size), Image.LANCZOS)
        sheet.paste(im, (i * size, 0))
    sheet.save(os.path.join(OUT, 'chips.png'), optimize=True)


# -------------------------------------------------------------- house -----
def house(Wu=300, Hu=250, s=2):
    """wooden hideout: walls of vertical planks, pitched roof, arched door."""
    W, H = Wu * s, (Hu + 40) * s
    img = np.zeros((H, W, 4))
    wall_top = 95 * s
    yy, xx = np.mgrid[0:H, 0:W].astype(float)
    # walls
    wt = wood_tex(W, H, seed=21, base=(0.84, 0.68, 0.47), dark=(0.66, 0.49, 0.32), vertical=True, freq=0.16)
    margin = 18 * s
    wall = (xx > margin) & (xx < W - margin) & (yy > wall_top)
    plank_w = 44 * s
    gap = np.abs(((xx - margin) % plank_w) - plank_w / 2) > plank_w / 2 - 1.6 * s
    col = wt.copy()
    col[gap] *= 0.55
    # door (arched)
    dcx, dw, dtop, dbot = W * 0.60, 62 * s, 165 * s, H
    dr = dw
    door = (np.abs(xx - dcx) < dw) & (yy > dtop) | (((xx - dcx) ** 2 + (yy - dtop) ** 2) < dr * dr)
    door &= yy > dtop - dr
    # round window
    wcx, wcy, wr = W * 0.27, 175 * s, 26 * s
    win = (xx - wcx) ** 2 + (yy - wcy) ** 2 < wr * wr
    inner = np.array([0.10, 0.07, 0.05])
    dd = np.sqrt(((xx - dcx) / dw) ** 2 + np.clip((dtop - yy) / dr, 0, None) ** 2)
    col[door] = inner[None] * (0.55 + 0.65 * smoothstep(0.3, 1.0, dd[door]))[:, None]
    # bevel around door and window (cut edge brighter on the lower-right)
    door_edge = door & ~((np.abs(xx - dcx) < dw - 5 * s) & (yy > dtop) | (((xx - dcx) ** 2 + (yy - dtop) ** 2) < (dr - 5 * s) ** 2))
    col[door_edge] = np.array([0.90, 0.78, 0.58])
    col[win] = inner
    win_edge = win & ((xx - wcx) ** 2 + (yy - wcy) ** 2 > (wr - 4 * s) ** 2)
    col[win_edge] = np.array([0.90, 0.78, 0.58])
    # ambient shading: darker toward the bottom (bedding) and under the roof
    shade = 1.0 - 0.22 * smoothstep(wall_top, wall_top + 40 * s, yy) * 0 - 0.35 * smoothstep(wall_top + 30 * s, wall_top, yy)
    shade -= 0.18 * smoothstep(H - 60 * s, H, yy)
    shade *= 0.92 + 0.08 * smoothstep(margin, W - margin, xx)
    col *= shade[..., None]
    img[wall, :3] = col[wall]
    img[wall, 3] = 1
    # roof: two slabs meeting at a ridge
    ridge_x, ridge_y = W / 2, 8 * s
    rt = wood_tex(W, H, seed=33, base=(0.62, 0.42, 0.26), dark=(0.45, 0.29, 0.17), vertical=False, freq=0.21)
    for side in (-1, 1):
        ex = W / 2 + side * (W / 2)
        ey = wall_top + 18 * s
        # slab polygon: thickness 26
        thick = 26 * s
        dx, dy = ex - ridge_x, ey - ridge_y
        ln = math.hypot(dx, dy)
        nx, ny = -dy / ln, dx / ln
        if ny < 0:
            nx, ny = -nx, -ny
        # point-in-slab test
        rx_, ry_ = xx - ridge_x, yy - ridge_y
        t = (rx_ * dx + ry_ * dy) / (ln * ln)
        dist = rx_ * nx + ry_ * ny
        slab = (t >= 0) & (t <= 1.0) & (dist >= -2) & (dist <= thick)
        if side < 0:
            slab &= xx <= ridge_x + 2
        else:
            slab &= xx >= ridge_x - 2
        c = rt.copy()
        c *= (0.80 + 0.35 * (1 - dist / thick))[..., None] if side < 0 else (0.70 + 0.30 * (1 - dist / thick))[..., None]
        edge = dist > thick - 5 * s
        c[edge] *= 0.75
        img[slab, :3] = c[slab]
        img[slab, 3] = 1
    # gable front (triangle between wall top and roof)
    tri = (yy > ridge_y + 22 * s) & (yy <= wall_top + 2) & (np.abs(xx - W / 2) < (yy - ridge_y - 22 * s) / (wall_top - ridge_y) * (W / 2 - margin) * 1.05)
    gc = wt * 0.78
    gc[gap] *= 0.6
    img[tri, :3] = gc[tri]
    img[tri, 3] = 1
    # soft alpha edge
    a = Image.fromarray((img[..., 3] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))
    img[..., 3] = np.asarray(a) / 255
    save_rgba(img, 'house.png')
    return dict(w=Wu, h=Hu + 40, door=[dcx / s, dtop / s, dw / s])


# --------------------------------------------------------------- bowl -----
def bowl(Wu=210, Hu=110, s=2):
    W, H = Wu * s, Hu * s
    img = np.zeros((H, W, 4))
    yy, xx = np.mgrid[0:H, 0:W].astype(float)
    cx = W / 2
    rim_y, rx, ry = 42 * s, W / 2 - 4 * s, 24 * s
    bot_y, brx = H - 6 * s, W / 2 - 26 * s
    # body: between the rim ellipse and the base, tapered
    t = np.clip((yy - rim_y) / (bot_y - rim_y), 0, 1)
    half = rx * (1 - t) + brx * t
    body = (yy >= rim_y) & (yy <= bot_y) & (np.abs(xx - cx) <= half)
    body |= ((xx - cx) / brx) ** 2 + ((yy - bot_y) / (8 * s)) ** 2 <= 1
    u = (xx - cx) / np.maximum(half, 1)
    glaze = np.array([0.93, 0.90, 0.84])
    band = (yy > rim_y + 18 * s) & (yy < rim_y + 26 * s)
    col = np.zeros((H, W, 3)) + glaze
    col[band] = np.array([0.55, 0.68, 0.80])
    lam = 0.62 + 0.38 * np.cos(np.clip(u, -1, 1) * 1.35 - 0.25)
    col *= lam[..., None]
    spec = np.exp(-((u + 0.45) / 0.10) ** 2) * (1 - t) * 0.45
    col += spec[..., None]
    img[body, :3] = col[body]
    img[body, 3] = 1
    # opening and seeds
    open_e = ((xx - cx) / rx) ** 2 + ((yy - rim_y) / ry) ** 2 <= 1
    inner_e = ((xx - cx) / (rx - 6 * s)) ** 2 + ((yy - rim_y) / (ry - 4 * s)) ** 2 <= 1
    img[open_e, :3] = np.array([0.88, 0.85, 0.80]) * 0.95
    img[open_e, 3] = 1
    img[inner_e, :3] = np.array([0.42, 0.33, 0.24])
    im = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8), 'RGBA')
    d = ImageDraw.Draw(im)
    r = np.random.RandomState(5)
    seeds = []
    for i in range(260):
        # heap: points inside the inner ellipse, a bit above
        while True:
            a, b = r.uniform(-1, 1), r.uniform(-1, 1)
            if a * a + b * b < 1:
                break
        px_ = cx + a * (rx - 12 * s)
        py_ = rim_y + b * (ry - 8 * s) - (1 - a * a - b * b) * 14 * s
        seeds.append((py_, px_, r.rand(), r.rand() * math.pi))
    seeds.sort()
    for py_, px_, kind, ang in seeds:
        if kind < 0.33:      # sunflower seed: striped teardrop
            L, Wd = 16 * s, 6 * s
            pts = []
            for k in range(16):
                th = k / 16 * math.pi * 2
                rr = 1.0 if math.cos(th) > 0 else 0.75
                pts.append((px_ + math.cos(th) * L / 2 * math.cos(ang) - math.sin(th) * Wd / 2 * rr * math.sin(ang),
                            py_ + math.cos(th) * L / 2 * math.sin(ang) * 0.6 + math.sin(th) * Wd / 2 * rr * math.cos(ang)))
            d.polygon(pts, fill=(48, 44, 42, 255))
            d.line([(px_ - math.cos(ang) * L * 0.4, py_ - math.sin(ang) * L * 0.24), (px_ + math.cos(ang) * L * 0.4, py_ + math.sin(ang) * L * 0.24)],
                   fill=(210, 205, 195, 255), width=s)
        elif kind < 0.66:    # pellet
            L, Wd = 13 * s, 7 * s
            c = (150 + r.randint(20), 108 + r.randint(15), 70, 255)
            d.ellipse([px_ - L / 2, py_ - Wd / 2, px_ + L / 2, py_ + Wd / 2], fill=c)
            d.ellipse([px_ - L / 2 + 2 * s, py_ - Wd / 2 + 1 * s, px_ + L / 4, py_], fill=tuple(min(255, int(v * 1.15)) for v in c[:3]) + (255,))
        else:                # millet
            rr = 3.2 * s
            c = (226, 196, 110, 255)
            d.ellipse([px_ - rr, py_ - rr, px_ + rr, py_ + rr], fill=c)
            d.ellipse([px_ - rr * 0.5, py_ - rr * 0.7, px_ + rr * 0.1, py_ - rr * 0.1], fill=(250, 232, 170, 255))
    # rim highlight
    d.arc([cx - rx, rim_y - ry, cx + rx, rim_y + ry], 190, 350, fill=(255, 255, 250, 200), width=2 * s)
    im.save(os.path.join(OUT, 'bowl.png'), optimize=True)


# ------------------------------------------------------------- bottle -----
def bottle(Wu=110, Hu=380, s=2):
    W, H = Wu * s, Hu * s
    img = np.zeros((H, W, 4))
    yy, xx = np.mgrid[0:H, 0:W].astype(float)
    cx = W / 2
    top, body_bot = 10 * s, 255 * s
    bw = 44 * s
    u = (xx - cx) / bw
    body = (np.abs(u) <= 1) & (yy >= top + 12 * s) & (yy <= body_bot)
    body |= (((xx - cx) / bw) ** 2 + ((yy - top - 12 * s) / (12 * s)) ** 2 <= 1)
    water_y = 95 * s
    lam = np.sqrt(np.clip(1 - u * u, 0, 1))
    # plastic: mostly transparent, bright edges
    edge = (1 - lam) ** 3
    a = 0.20 + 0.55 * edge
    col = np.zeros((H, W, 3)) + np.array([0.92, 0.96, 1.0])
    water = body & (yy > water_y)
    col[water] = (np.array([0.58, 0.78, 0.92]) * (0.80 + 0.25 * lam[..., None]))[water]
    a_w = 0.55 + 0.35 * edge
    hl = np.exp(-((u + 0.55) / 0.09) ** 2) * 0.8 + np.exp(-((u - 0.62) / 0.05) ** 2) * 0.35
    img[body, :3] = col[body] + hl[body][:, None]
    img[body, 3] = np.where(water[body], a_w[body], a[body]) + hl[body] * 0.6
    # meniscus line
    men = body & (np.abs(yy - water_y) < 1.5 * s)
    img[men, :3] = np.array([0.85, 0.93, 1.0])
    img[men, 3] = 0.8
    # cap (screw cap at the bottom)
    cap = (np.abs(xx - cx) <= 36 * s) & (yy > body_bot) & (yy < body_bot + 34 * s)
    cu = (xx - cx) / (36 * s)
    cl = np.array([0.62, 0.78, 0.66]) * (0.55 + 0.45 * np.sqrt(np.clip(1 - cu * cu, 0, 1)))[..., None]
    ridges = ((yy - body_bot) % (5 * s)) < 1.5 * s
    cl[ridges] *= 0.85
    img[cap, :3] = cl[cap]
    img[cap, 3] = 1
    # metal spout, angled slightly
    sp_top, sp_bot = body_bot + 34 * s, H - 8 * s
    t = (yy - sp_top) / (sp_bot - sp_top)
    scx = cx + t * 10 * s
    sw = 8 * s - t * 1.5 * s
    spout = (yy >= sp_top) & (yy <= sp_bot) & (np.abs(xx - scx) <= sw)
    su = (xx - scx) / np.maximum(sw, 1)
    metal = 0.45 + 0.45 * np.exp(-((su + 0.35) / 0.25) ** 2) + 0.15 * np.cos(su * 1.5)
    img[spout, :3] = (np.array([0.78, 0.80, 0.84]) * metal[..., None])[spout]
    img[spout, 3] = 1
    # ball tip
    btx, bty, br = cx + 10 * s, sp_bot, 6 * s
    ball = (xx - btx) ** 2 + (yy - bty) ** 2 <= br * br
    img[ball, :3] = np.array([0.85, 0.86, 0.9])
    img[ball, 3] = 1
    save_rgba(img, 'bottle.png')
    return dict(w=Wu, h=Hu, tip=[(btx) / s, (bty + br) / s])


# ---------------------------------------------------------------- room -----
def room(Wv=1600, Hv=1000, s=1.0):
    W, H = int(Wv * s), int(Hv * s)
    yy, xx = np.mgrid[0:H, 0:W].astype(float)
    # wallpaper: warm cream with soft vertical stripes and tiny dots
    base = np.array([0.93, 0.88, 0.80])
    stripe = 0.5 + 0.5 * np.sin(xx / W * math.pi * 2 * 22)
    col = base[None, None] * (0.95 + 0.04 * stripe[..., None])
    col *= (0.93 + 0.1 * fbm(W, H, 160, 3, 41))[..., None]
    # window
    wx0, wx1, wy0, wy1 = 330 * s, 1130 * s, -40 * s, 560 * s
    frame = 26 * s
    win_outer = (xx > wx0 - frame) & (xx < wx1 + frame) & (yy > wy0 - frame) & (yy < wy1 + frame)
    glass = (xx > wx0) & (xx < wx1) & (yy > wy0) & (yy < wy1)
    # sash bars
    bars = (np.abs(xx - (wx0 + wx1) / 2) < 11 * s) | (np.abs(yy - (wy0 + 300 * s)) < 9 * s)
    glass_open = glass & ~bars
    fcol = np.array([0.96, 0.95, 0.93])
    sh = 0.86 + 0.14 * smoothstep(wy0 - frame, wy1 + frame, yy)
    col[win_outer] = (fcol[None, None] * sh[..., None])[win_outer]
    col[glass & bars] = (fcol * 0.92)
    # sill
    sill = (xx > wx0 - 60 * s) & (xx < wx1 + 60 * s) & (yy > wy1 + frame) & (yy < wy1 + frame + 22 * s)
    col[sill] = np.array([0.95, 0.94, 0.92]) * 0.97
    under = (xx > wx0 - 60 * s) & (xx < wx1 + 60 * s) & (yy >= wy1 + frame + 22 * s) & (yy < wy1 + frame + 40 * s)
    col[under] *= 0.80
    # curtains (soft fabric folds) on both sides
    for side in (-1, 1):
        if side < 0:
            c0, c1 = wx0 - 200 * s, wx0 + 60 * s
        else:
            c0, c1 = wx1 - 60 * s, wx1 + 210 * s
        cur = (xx > c0) & (xx < c1) & (yy > -60 * s) & (yy < 640 * s)
        # gathered toward the bottom tie
        ph = (xx - c0) / (c1 - c0)
        folds = 0.5 + 0.5 * np.sin(ph * math.pi * 2 * 5 + 0.6 * np.sin(yy / 90))
        fab = np.array([0.93, 0.74, 0.70])
        fc = fab[None, None] * (0.70 + 0.30 * folds[..., None]) * (0.95 + 0.06 * fbm(W, H, 6, 2, 50)[..., None])
        hem = yy > 620 * s
        fc[hem] *= 0.9
        col[cur] = fc[cur]
    # bookshelf at the right with picture books + plush toy shape
    sh0, sh1 = 1300 * s, 1600 * s
    shelf = (xx > sh0) & (yy > 300 * s)
    col[shelf] = wood_tex(W, H, 61, base=(0.78, 0.60, 0.42), dark=(0.62, 0.45, 0.30))[shelf]
    r = np.random.RandomState(9)
    x = sh0 + 20 * s
    palette = [(0.85, 0.42, 0.38), (0.40, 0.62, 0.80), (0.95, 0.80, 0.35), (0.50, 0.72, 0.52), (0.72, 0.55, 0.80), (0.96, 0.62, 0.45)]
    for row_top, row_bot in ((340 * s, 560 * s), (600 * s, 820 * s)):
        board = (xx > sh0) & (yy > row_bot) & (yy < row_bot + 18 * s)
        col[board] *= 0.82
        back = (xx > sh0 + 14 * s) & (yy > row_top) & (yy < row_bot)
        col[back] *= 0.62
        x = sh0 + 24 * s
        while x < W - 30 * s:
            bw = r.uniform(16, 36) * s
            bh = r.uniform(0.6, 0.95) * (row_bot - row_top)
            c = np.array(palette[r.randint(len(palette))]) * r.uniform(0.85, 1.05)
            bk = (xx > x) & (xx < x + bw) & (yy > row_bot - bh) & (yy < row_bot)
            uu = (xx - x) / bw
            col[bk] = (c[None, None] * (0.80 + 0.25 * np.sin(np.clip(uu, 0, 1) * math.pi)[..., None]))[bk]
            x += bw + r.uniform(1, 4) * s
    # night lamp (mushroom shape) on the shelf top-left corner region
    lx, ly = 1380 * s, 300 * s
    cap = ((xx - lx) / (52 * s)) ** 2 + ((yy - ly + 40 * s) / (40 * s)) ** 2 <= 1
    cap &= yy < ly - 30 * s
    stem = (np.abs(xx - lx) < 18 * s) & (yy >= ly - 32 * s) & (yy < ly)
    col[cap] = np.array([0.98, 0.90, 0.72])
    col[stem] = np.array([0.95, 0.93, 0.88])
    # vignette / ambient occlusion in corners
    v = 1 - 0.18 * (((xx / W - 0.5) * 2) ** 2) - 0.10 * ((yy / H) ** 2)
    col *= v[..., None]
    # out of focus (it is behind the tank)
    im = Image.fromarray((np.clip(col, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3.2 * s))
    im.save(os.path.join(OUT, 'room.jpg'), quality=86)
    m = Image.fromarray((glass_open * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3.2 * s))
    rgba = np.zeros((H, W, 4), np.uint8)
    rgba[..., 3] = np.asarray(m)
    Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, 'room_mask.png'), optimize=True)
    return dict(window=[wx0 / s, wy0 / s, wx1 / s, wy1 / s], lamp=[lx / s, (ly - 45 * s) / s])


if __name__ == '__main__':
    import json
    info = {}
    save_rgb(bedding_texture(512, 2600, 3), 'bedding.jpg')
    save_rgb(bedding_texture(512, 1800, 4, light=1.06, scale=1.1), 'bedtop.jpg')
    chips_sprites()
    info['house'] = house()
    bowl()
    info['bottle'] = bottle()
    save_rgb(wood_tex(512, 256, 71, base=(0.70, 0.52, 0.34), dark=(0.52, 0.36, 0.22), vertical=False, freq=0.09), 'wood.jpg')
    info['room'] = room()
    print(json.dumps(info))
