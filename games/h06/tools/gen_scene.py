"""Generate scene sprites: child's room (day/night), table, tank bedding,
props (bottle, bowl, tissue box), tissue sheets and shreds, nest pieces."""
import json
import math
import os
import sys
import numpy as np
from scipy import ndimage
import cairo
from furlib import *

OUT = os.path.join(os.path.dirname(__file__), "..", "assets")
SHOTS = os.path.join(os.path.dirname(__file__), "..", "shots")
MAN = {}
R = np.random.default_rng(2026)


def ctx_for(W, H, scale, ox=0, oy=0):
    s, c = new_surface(W, H)
    c.scale(scale, scale)
    c.translate(-ox, -oy)
    return s, c


def rgb(c, col, a=1.0):
    c.set_source_rgba(col[0], col[1], col[2], a)


def ellipse(c, x, y, rx, ry, rot=0.0):
    c.save()
    c.translate(x, y)
    c.rotate(rot)
    c.scale(rx, ry)
    c.arc(0, 0, 1, 0, 2 * math.pi)
    c.restore()


def blob(c, x, y, r, n=7, jit=0.35, rot=0.0, sx=1.0, sy=1.0, rr=None):
    rr = rr or R
    pts = []
    for i in range(n):
        a = rot + i / n * 2 * math.pi
        k = r * (1 + rr.uniform(-jit, jit))
        pts.append((x + math.cos(a) * k * sx, y + math.sin(a) * k * sy))
    c.new_path()
    # smooth closed curve through pts (catmull-rom -> bezier)
    m = len(pts)
    for i in range(m):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[(i + 1) % m], pts[(i + 2) % m]
        if i == 0:
            c.move_to(*p1)
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        c.curve_to(c1[0], c1[1], c2[0], c2[1], p2[0], p2[1])
    c.close_path()


def grain(rgb_arr, amt=0.012, seed=1):
    n = rng(seed).normal(0, amt, rgb_arr.shape[:2])[..., None]
    return np.clip(rgb_arr + n, 0, 1)


# =================================================================== room
def room(night=False):
    sc = 0.5
    W, H = 800, 450
    s, c = ctx_for(W, H, sc)
    # wall
    g = cairo.LinearGradient(0, 0, 0, 900)
    if not night:
        g.add_color_stop_rgb(0, *C3("#f2e2d6"))
        g.add_color_stop_rgb(1, *C3("#e8d3c4"))
    else:
        g.add_color_stop_rgb(0, *C3("#2b3354"))
        g.add_color_stop_rgb(1, *C3("#1f2541"))
    c.set_source(g)
    c.paint()
    # wallpaper stripes + tiny flowers
    for i in range(0, 1600, 64):
        rgb(c, (1, 1, 1) if not night else (0.6, 0.65, 0.9), 0.10 if not night else 0.05)
        c.rectangle(i, 0, 26, 900)
        c.fill()
    for yi, y in enumerate(range(30, 900, 70)):
        for x in range(10 + (yi % 2) * 32, 1600, 64):
            col = [C3("#f3b6c2"), C3("#b9d7ef"), C3("#f6d88f")][(x // 64 + yi) % 3]
            if night:
                col = col * 0.35
            rgb(c, col, 0.6)
            for k in range(5):
                a = k / 5 * 2 * math.pi
                ellipse(c, x + math.cos(a) * 5, y + math.sin(a) * 5, 4, 4)
                c.fill()
    # window
    wx0, wy0, wx1, wy1 = 960, 30, 1470, 480
    g = cairo.LinearGradient(0, wy0, 0, wy1)
    if not night:
        g.add_color_stop_rgb(0, *C3("#7fb9ea"))
        g.add_color_stop_rgb(0.7, *C3("#c8e3f6"))
        g.add_color_stop_rgb(1, *C3("#f3e6cf"))
    else:
        g.add_color_stop_rgb(0, *C3("#0a1230"))
        g.add_color_stop_rgb(1, *C3("#22325e"))
    c.set_source(g)
    c.rectangle(wx0, wy0, wx1 - wx0, wy1 - wy0)
    c.fill()
    if not night:
        for (x, y, r) in [(1080, 140, 50), (1130, 120, 60), (1190, 150, 45), (1330, 220, 40), (1380, 205, 50)]:
            rgb(c, (1, 1, 1), 0.85)
            ellipse(c, x, y, r, r * 0.7)
            c.fill()
        # tree outside
        for (x, y, r, col) in [(1420, 360, 110, "#7dae6a"), (1340, 400, 90, "#8fbd76"), (1460, 300, 80, "#6c9e5c")]:
            rgb(c, C3(col), 1)
            ellipse(c, x, y, r, r)
            c.fill()
    else:
        rgb(c, C3("#fff3cf"), 1)
        ellipse(c, 1300, 140, 34, 34)
        c.fill()
        for i in range(40):
            x = R.uniform(wx0 + 10, wx1 - 10)
            y = R.uniform(wy0 + 10, wy1 - 120)
            rgb(c, (1, 1, 0.9), R.uniform(0.4, 0.9))
            ellipse(c, x, y, 2.5, 2.5)
            c.fill()
        for (x, y, r) in [(1420, 380, 110), (1340, 420, 90)]:
            rgb(c, C3("#152240"), 1)
            ellipse(c, x, y, r, r)
            c.fill()
    # frame
    fc = C3("#fbfaf7") if not night else C3("#5d6489")
    rgb(c, fc)
    c.set_line_width(24)
    c.rectangle(wx0, wy0, wx1 - wx0, wy1 - wy0)
    c.stroke()
    c.set_line_width(14)
    c.move_to((wx0 + wx1) / 2, wy0)
    c.line_to((wx0 + wx1) / 2, wy1)
    c.move_to(wx0, 250)
    c.line_to(wx1, 250)
    c.stroke()
    # sill
    rgb(c, fc)
    c.rectangle(wx0 - 40, wy1, wx1 - wx0 + 80, 26)
    c.fill()
    # curtains (sheer, with folds)
    for (x0, x1) in [(880, 1035), (1395, 1560)]:
        for x in range(x0, x1, 3):
            t = (x - x0) / (x1 - x0)
            f = 0.5 + 0.5 * math.sin(t * 2 * math.pi * 3.2)
            if not night:
                col = (0.98, 0.95, 0.94 - 0.03 * f)
                a = 0.55 + 0.35 * f
            else:
                col = (0.45, 0.48, 0.66)
                a = 0.6 + 0.3 * f
            rgb(c, col, a)
            c.rectangle(x, 0, 3.2, 560)
            c.fill()
        # tie
        rgb(c, C3("#f29bb0") if not night else C3("#6b4f75"))
        ellipse(c, (x0 + x1) / 2, 330, (x1 - x0) / 2 * 0.65, 12)
        c.fill()
    # rod
    rgb(c, C3("#d9b991") if not night else C3("#5a4f58"))
    c.rectangle(850, 0, 740, 14)
    c.fill()
    # framed crayon picture
    rgb(c, C3("#ffffff") if not night else C3("#646a8c"))
    c.rectangle(640, 70, 200, 150)
    c.fill()
    for (x, y, r, col) in [(690, 115, 24, "#f7c548"), (770, 175, 18, "#f06d8f"), (800, 120, 14, "#69b4e8"), (720, 185, 14, "#7cc36d")]:
        rgb(c, C3(col) * (0.45 if night else 1))
        ellipse(c, x, y, r, r)
        c.fill()
    # shelf with plush toys and books
    sh = C3("#fdfbf7") if not night else C3("#5a6085")
    rgb(c, sh)
    c.rectangle(40, 330, 620, 22)
    c.fill()
    rgb(c, sh * 0.85)
    c.rectangle(40, 352, 620, 8)
    c.fill()
    bx = 60
    for w, h, col in [(26, 118, "#e56b6f"), (22, 104, "#5fa8d3"), (30, 126, "#f4c95d"), (24, 110, "#7bc47f"), (20, 96, "#b38fd6")]:
        rgb(c, C3(col) * (0.4 if night else 1))
        c.rectangle(bx, 330 - h, w, h)
        c.fill()
        bx += w + 3
    # teddy bear
    bear = C3("#b8834f") * (0.38 if night else 1)
    for (x, y, rx, ry) in [(300, 285, 58, 48), (300, 215, 44, 40), (264, 182, 15, 15), (336, 182, 15, 15), (258, 300, 18, 26), (342, 300, 18, 26)]:
        rgb(c, bear)
        ellipse(c, x, y, rx, ry)
        c.fill()
    rgb(c, C3("#e8c9a0") * (0.4 if night else 1))
    ellipse(c, 300, 228, 18, 13)
    c.fill()
    # bunny
    bun = C3("#f4c6d2") * (0.4 if night else 1)
    for (x, y, rx, ry) in [(470, 292, 48, 40), (470, 232, 36, 32), (452, 175, 10, 34), (488, 175, 10, 34)]:
        rgb(c, bun)
        ellipse(c, x, y, rx, ry)
        c.fill()
    # little ball
    rgb(c, C3("#7cc7e8") * (0.4 if night else 1))
    ellipse(c, 580, 308, 22, 22)
    c.fill()
    if night:
        # mushroom night lamp with glow
        g = cairo.RadialGradient(600, 280, 5, 600, 280, 260)
        g.add_color_stop_rgba(0, 1.0, 0.78, 0.45, 0.85)
        g.add_color_stop_rgba(0.3, 1.0, 0.70, 0.40, 0.30)
        g.add_color_stop_rgba(1, 1.0, 0.70, 0.40, 0.0)
        c.set_source(g)
        c.paint()
        rgb(c, C3("#ffd9a0"))
        ellipse(c, 600, 290, 36, 24)
        c.fill()
        rgb(c, C3("#fff1d8"))
        c.rectangle(590, 300, 20, 30)
        c.fill()
    else:
        # sunlight pool on wall
        g = cairo.RadialGradient(820, 600, 20, 820, 600, 520)
        g.add_color_stop_rgba(0, 1.0, 0.95, 0.80, 0.35)
        g.add_color_stop_rgba(1, 1.0, 0.95, 0.80, 0.0)
        c.set_source(g)
        c.paint()
    s.flush()
    a = surface_to_rgba(s)[..., :3]
    a = ndimage.gaussian_filter(a, (5.5, 5.5, 0))
    a = grain(a, 0.008, 3 if night else 4)
    save_rgb(a, os.path.join(OUT, f"room_{'night' if night else 'day'}.jpg"), 86)


# =================================================================== table
def table():
    sc = 1.0
    W, H = 1600, 330
    oy = 570
    X, Y = np.meshgrid(np.arange(W) + 0.5, np.arange(H) + 0.5 + oy)
    # perspective: table top from y=600 (back) to 862 (front edge)
    v = np.clip((Y - 600) / 262, 0, 1)
    depth = 1 / (0.35 + 0.65 * v)
    u = (X - 800) * (0.35 + 0.65 * v)  # world x
    n1 = noise((H, W), 3, 11)
    grain_ = np.sin((depth * 90) + n1 * 3 + 0.002 * u) * 0.5 + 0.5
    grain2 = noise((H, W), 1.2, 12)
    base = mix(C3("#d6b48c"), C3("#c49a6c"), grain_ ** 3)
    base = base * (1 + 0.04 * grain2[..., None])
    base = base * (0.86 + 0.14 * v)[..., None]
    # front edge (apron)
    edge = Y > 862
    ed = mix(C3("#b98c5e"), C3("#9c744c"), np.clip((Y - 862) / 38, 0, 1))
    base = np.where(edge[..., None], ed * (1 + 0.03 * grain2[..., None]), base)
    hl = (np.abs(Y - 862.5) < 1.2)
    base = np.where(hl[..., None], C3("#ecd2b0"), base)
    # wall-table contact shadow
    base = base * (1 - 0.35 * smoothstep(612, 598, Y))[..., None]
    save_rgb(grain(base, 0.01, 13), os.path.join(OUT, "table.jpg"), 86)


# =================================================================== bedding
def paper_bit(c, x, y, r, col, rr, light=1.0, flat=0.6):
    rot = rr.uniform(0, math.pi)
    blob(c, x, y, r, n=rr.integers(5, 8), jit=0.45, rot=rot, sx=1.0, sy=flat, rr=rr)
    g = cairo.LinearGradient(x - r, y - r * flat, x + r * 0.6, y + r * flat)
    hi = np.clip(col * 1.06 * light, 0, 1)
    lo = np.clip(col * 0.80 * light, 0, 1)
    g.add_color_stop_rgb(0, *hi)
    g.add_color_stop_rgb(1, *lo)
    c.set_source(g)
    c.fill_preserve()
    c.set_source_rgba(lo[0] * 0.8, lo[1] * 0.8, lo[2] * 0.8, 0.35)
    c.set_line_width(0.6)
    c.stroke()


BED_COLS = [C3("#f8f5ef"), C3("#f1e8da"), C3("#e9dcc6"), C3("#f5efe6"), C3("#e2d3bd"), C3("#fbfaf6")]


def bed_texture(H, W, seed, rmin=7.0, rmax=15.0, cav=1.0, flat=0.55, dens=2.6, rot_jit=math.pi,
                amb=0.66, kd=0.40, gap=C3("#9d8f7c")):
    """soft paper-bedding texture (rgb), made of stacked crinkled pieces."""
    n = int(H * W / (math.pi * rmin * rmax * flat) * dens)
    h, idx, n = pieces(H, W, n, rmin, rmax, seed, flat=flat, rot_jit=rot_jit, crinkle=0.9)
    hole = idx < 0
    h[hole] = -3
    h = ndimage.gaussian_filter(h, 0.7)
    sh, nrm = shade_height(h, k=0.9, amb=amb, kd=kd)
    ao = ao_from_height(h, 6, 0.045 * cav)
    r = rng(seed + 5)
    cols = np.array([C3("#fbf8f2"), C3("#f3ebdd"), C3("#e9dfcd"), C3("#f7f2ea"), C3("#e3d5bf"), C3("#efe9df")])
    pc = cols[r.integers(0, len(cols), n + 1)] * r.uniform(0.95, 1.03, (n + 1, 1))
    col = pc[np.clip(idx, 0, n)]
    col[hole] = gap
    out = col * (sh * ao)[..., None]
    return np.clip(out, 0, 1)


def bedding():
    sc = 1.5
    x0, y0, x1, y1 = 30, 592, 1342, 862
    W, H = int((x1 - x0) * sc), int((y1 - y0) * sc)
    ys_ = (np.arange(H) + 0.5) / sc + y0
    xs_ = (np.arange(W) + 0.5) / sc + x0
    Xs, Ys = np.meshgrid(xs_, ys_)
    yb, yf = 592.0, 748.0

    def scl(y):
        return 0.62 + 0.38 * np.clip((y - yb) / (yf - yb), 0, 1.2)

    # world depth for each screen row: integral of dy/scale
    yy = np.linspace(yb - 2, 870, 2000)
    wd = np.cumsum(1 / scl(yy)) * (yy[1] - yy[0])
    depth = np.interp(Ys, yy, wd)
    wx = (Xs - 686) / scl(Ys) + 1100
    TW, TH = int(2200 * sc), int((wd[-1] + 10) * sc)
    tex = bed_texture(TH, TW, 77, rmin=8, rmax=17, dens=3.2, gap=C3("#b2a48f"))
    coords = [depth * sc, wx * sc]
    surf = np.stack([ndimage.map_coordinates(tex[..., k], coords, order=1, mode="reflect") for k in range(3)], -1)
    # depth darkening + dof blur at back
    v = np.clip((Ys - yb) / (yf - yb), 0, 1)
    surf = surf * (0.84 + 0.18 * v)[..., None]
    bl = ndimage.gaussian_filter(surf, (1.4, 1.4, 0))
    t = smoothstep(670, 610, Ys)[..., None]
    surf = surf * (1 - t) + bl * t
    surf = surf * (1 - 0.32 * smoothstep(612, 593, Ys))[..., None]
    # cross-section through the front glass
    cross = bed_texture(H, W, 177, rmin=8, rmax=16, cav=1.6, flat=0.42, rot_jit=0.35, dens=3.0,
                        gap=C3("#a89a85"))
    cross = cross * (0.92 - 0.22 * smoothstep(760, 852, Ys))[..., None]
    prof = 748 + 5 * np.sin(Xs / 90) + 3 * np.sin(Xs / 37 + 1)
    isc = smoothstep(prof - 1.0, prof + 1.0, Ys)[..., None]
    # a faint shadow line where the surface meets the glass
    edge = np.exp(-((Ys - prof - 2.5) / 2.2) ** 2)[..., None]
    out = surf * (1 - isc) + cross * isc
    out = out * (1 - 0.12 * edge)
    gb = (Ys > 852)
    out = np.where(gb[..., None], mix(C3("#a9c9be"), C3("#7fa699"), smoothstep(852, 862, Ys)), out)
    save_rgb(grain(out, 0.006, 21), os.path.join(OUT, "bedding.jpg"), 88)
    MAN["bedding"] = dict(x=x0, y=y0, w=x1 - x0, h=y1 - y0)


# =================================================================== tissue sheets
def tissue_sheet(name, w, h, seed, flat=True):
    """crumpled tissue lying loosely: irregular outline, soft folds, thin."""
    sc = 2.0
    pad = 14
    W, H = int((w + 2 * pad) * sc), int((h + 2 * pad) * sc)
    g = Grid(W, H, pad * sc, pad * sc, sc)
    X, Y = g.X, g.Y
    rr = rng(seed)
    cx, cy = w / 2, h / 2
    ang = np.arctan2((Y - cy) / h, (X - cx) / w)
    rad = np.sqrt(((X - cx) / (w / 2)) ** 2 + ((Y - cy) / (h / 2)) ** 2)
    wob = (0.16 * np.sin(3 * ang + rr.uniform(0, 6)) + 0.10 * np.sin(5 * ang + rr.uniform(0, 6))
           + 0.12 * noise(X.shape, 8 * sc, seed + 1))
    sdf = (rad - 0.9 - wob) * min(w, h) / 2
    # folds: large ridges + fine crumple
    f1 = np.abs(noise(X.shape, 9 * sc, seed + 2))
    f2 = np.abs(noise(X.shape, 4 * sc, seed + 3))
    hf = -(f1 * 1.0 + f2 * 0.45) + noise(X.shape, 14 * sc, seed + 4) * 0.8
    hf += 0.9 * np.clip(1 - rad, 0, 1)  # gentle mound
    hf = ndimage.gaussian_filter(hf, 1.0)
    gy, gx = np.gradient(hf)
    k = 14.0
    nx, ny, nz = -gx * k, -gy * k, np.ones_like(hf)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx / l, ny / l, nz / l
    L = np.array([-0.45, -0.65, 0.62])
    L /= np.linalg.norm(L)
    diff = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
    shade = 0.60 + 0.46 * diff
    shade *= ao_from_height(hf, 6 * sc, 0.9)
    col = np.stack([shade * 0.985, shade * 0.988, shade * 1.0], -1)
    a = smoothstep(0.8, -0.8, sdf)
    a = a * (0.86 + 0.14 * smoothstep(0, -5, sdf))
    rgba = np.concatenate([np.clip(col, 0, 1), a[..., None]], -1)
    x, y, ww, hh = trim_save(rgba, os.path.join(OUT, f"{name}.png"))
    MAN[name] = dict(w=ww / sc, h=hh / sc)


def shred(name, L, Wd, seed):
    """a torn scrap of tissue: flat, ragged-edged, softly creased paper
    (kept short and wide so it always reads as paper, never as anything alive)."""
    sc = 2.0
    pad = 8
    rr = rng(seed)
    W, H = int((L + 2 * pad) * sc), int((L + 2 * pad) * sc)
    g = Grid(W, H, W / 2, H / 2, sc)
    X, Y = g.X, g.Y
    a = rr.uniform(0, math.pi)
    Xr = X * math.cos(a) + Y * math.sin(a)
    Yr = -X * math.sin(a) + Y * math.cos(a)
    skew = rr.uniform(-0.35, 0.35)
    Xs = Xr - Yr * skew
    rag = noise(X.shape, 1.6 * sc, seed + 1) * 2.2 + noise(X.shape, 0.6 * sc, seed + 2) * 0.8
    # irregular torn polygon: a box with one or two corners torn off
    sdf = np.maximum(np.abs(Xs) - L / 2, np.abs(Yr) - Wd / 2)
    for k in range(2):
        ca = rr.uniform(0, 2 * math.pi)
        cx, cy = math.cos(ca) * L * 0.5, math.sin(ca) * Wd * 0.5
        sdf = np.maximum(sdf, -(np.sqrt((Xs - cx) ** 2 + (Yr - cy) ** 2) - rr.uniform(3, 6)))
    sdf = sdf + rag
    # low relief: a fold line or two and fine crinkle, lit flat (paper, not a tube)
    fa = rr.uniform(0, math.pi)
    fold = -np.abs(Xs * math.cos(fa) + Yr * math.sin(fa) - rr.uniform(-4, 4)) * 0.12
    crin = -np.abs(noise(X.shape, 2.4 * sc, seed + 3)) * 0.5
    hf = ndimage.gaussian_filter(fold + crin + 0.6 * smoothstep(0, -6, sdf), 0.8)
    gy, gx = np.gradient(hf)
    k = 7.0
    nx, ny, nz = -gx * k, -gy * k, np.ones_like(hf)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    Ld = np.array([-0.45, -0.65, 0.62])
    Ld /= np.linalg.norm(Ld)
    diff = np.clip((nx * Ld[0] + ny * Ld[1] + nz * Ld[2]) / l, 0, 1)
    shade = 0.84 + 0.2 * diff
    col = np.stack([shade * 0.99, shade * 0.99, shade * 1.0], -1)
    al = smoothstep(0.7, -0.7, sdf) * 0.97
    rgba = np.concatenate([np.clip(col, 0, 1), al[..., None]], -1)
    fz = fibre_fuzz(g, sdf, seed + 5, density=0.3, length=3.5, width=0.4, band=2.0, alpha=0.7)
    rgba = over(rgba, fz)
    x, y, ww, hh = trim_save(rgba, os.path.join(OUT, f"{name}.png"))
    MAN[name] = dict(w=ww / sc, h=hh / sc)


# =================================================================== nest
def tissue_heap(g, outline_sdf, zfun, seed, rmin, rmax, dens, hole=None, crinkle=1.2,
                cols=None, light=None):
    """cloud of crumpled tissue clumps stacked over a base height zfun (logical units)."""
    H, W = g.H, g.W
    sc = g.s
    mask = outline_sdf < 0
    if hole is not None:
        mask &= hole > 4
    n = int(mask.sum() / (math.pi * rmin * rmax * sc * sc * 0.75) * dens)

    def base(cx, cy):
        x = (cx - g.ox) / sc
        y = (cy - g.oy) / sc
        return zfun(x, y) * sc

    h, idx, n = pieces(H, W, n, rmin * sc, rmax * sc, seed, flat=0.75, base_fn=base,
                       amp=(0.35, 0.6), mask=mask, crinkle=0.0)
    filled = idx >= 0
    # undercoat: gaps read as shadowed crevices instead of holes
    under = mask & ~filled
    h[~filled] = 0
    if under.any():
        hb = np.zeros_like(h)
        ys_, xs_ = np.nonzero(mask)
        hb[ys_, xs_] = [zfun((x - g.ox) / sc, (y - g.oy) / sc) * sc * 0.9 for y, x in zip(ys_[::1], xs_[::1])] if False else 0
        h[under] = ndimage.gaussian_filter(np.where(filled, h, 0), 6)[under] * 0.8
    crum = noise((H, W), 2.6 * sc, seed + 3) * 1.0 + noise((H, W), 1.1 * sc, seed + 4) * 0.3
    crum = np.abs(crum) * -0.8
    h2 = h + crum * crinkle * sc
    h2 = ndimage.gaussian_filter(h2, 0.8)
    L = light or {}
    sh, nrm = shade_height(h2, k=0.55, amb=L.get("amb", 0.66), kd=L.get("kd", 0.42))
    ao = ao_from_height(h, 5 * sc, 0.03)
    r = rng(seed + 7)
    cols = cols if cols is not None else np.array([C3("#ffffff"), C3("#fbf9f5"), C3("#f6f3ee"), C3("#fdfcf9")])
    pc = cols[r.integers(0, len(cols), n + 1)] * r.uniform(0.97, 1.02, (n + 1, 1))
    col = pc[np.clip(idx, 0, n)]
    out = col * (sh * ao)[..., None]
    out[under] = np.maximum(out[under] * 0.8, 0.55)
    a = (filled | mask).astype(float)
    a = ndimage.gaussian_filter(a, 0.6)
    return np.concatenate([np.clip(out, 0, 1), a[..., None]], -1), h


def fibre_fuzz(g, outline, seed, density=0.3, length=10, width=0.7, band=14, cols=None, alpha=0.8):
    """white tissue fibres along the silhouette (and hole rims) of an outline sdf."""
    gy, gx = np.gradient(outline)
    l = np.sqrt(gx * gx + gy * gy) + 1e-9
    ox, oy = gx / l, gy / l
    bandsdf = np.maximum(outline, -(outline + band))
    cols = cols if cols is not None else [C3("#ffffff"), C3("#f7f4ee"), C3("#efe9df")]
    rr = rng(seed + 1)
    cidx = rr.integers(0, len(cols), outline.shape)
    colarr = np.array(cols)[cidx]

    def col(C):
        return colarr * (0.92 + 0.08 * smoothstep(-band, 0, outline))[..., None]

    def flow(X, Y):
        return ox + 0.3 * noise(X.shape, 4 * g.s, seed + 2), oy - 0.1

    fur, C = fur_part(g, bandsdf, col, flow, density=density, length=length, width=width,
                      round_r=4, seed=seed, clump=0.6, edge_out=0.0, curl=0.5, guard=0.0,
                      alpha=alpha, tip_light=0.0, undercoat_shrink=50,
                      light=dict(amb=0.98, kd=0.08, rim_k=0.0, bounce=0.0), passes=(1.0,))
    return fur


def nest_dome():
    """white fluffy dome of crumpled tissue with an entrance hole.
    frame: base centre at (0,0), dome ~420 wide, ~250 high."""
    sc = 1.5
    x0, y0, x1, y1 = -240, -300, 240, 30
    g = Grid(int((x1 - x0) * sc), int((y1 - y0) * sc), -x0 * sc, -y0 * sc, sc)
    X, Y = g.X, g.Y
    A, B, YC = 200, 235, -8
    dome = sd_ellipse(X, Y, 0, YC, A, B) + noise(X.shape, 18 * sc, 85) * 14
    dome = smax(dome, Y - 10, 14)
    hole_c = (38, -88)
    hole = sd_ellipse(X, Y, hole_c[0], hole_c[1], 66, 56)

    def zf(x, y):
        k = 1 - (x / A) ** 2 - ((y - YC) / B) ** 2
        z = 90 * math.sqrt(max(k, 0))
        # dent around the hole (entrance is recessed)
        dh = math.hypot((x - hole_c[0]) / 90, (y - hole_c[1]) / 80)
        z -= 30 * max(0, 1 - dh)
        return z

    rgba, h = tissue_heap(g, dome, zf, 81, 14, 30, 4.5, hole=hole)
    fz = fibre_fuzz(g, smax(dome, -hole, 4), 88, density=0.10, length=9, width=0.75, band=5, alpha=0.6)
    rgba = over(rgba, fz)
    # darken toward the base and inside the hole rim
    Xs, Ys = g.X, g.Y
    sh = (1 - 0.20 * smoothstep(-40, 10, Ys)) * (1 - 0.35 * smoothstep(22, 0, hole))
    rgba[..., :3] *= sh[..., None]
    x, y, ww, hh = trim_save(rgba, os.path.join(OUT, "nest_dome.png"))
    MAN["nest_dome"] = dict(x=(x - g.ox) / sc, y=(y - g.oy) / sc, w=ww / sc, h=hh / sc,
                            hole=list(hole_c), holeR=[66, 56])
    # interior (seen through the hole)
    s, c = new_surface(int(200 * sc), int(170 * sc))
    c.scale(sc, sc)
    c.translate(100, 85)
    gg = cairo.RadialGradient(0, 18, 5, 0, 0, 80)
    gg.add_color_stop_rgba(0, 0.30, 0.23, 0.17, 1)
    gg.add_color_stop_rgba(0.75, 0.47, 0.40, 0.33, 1)
    gg.add_color_stop_rgba(1, 0.60, 0.55, 0.50, 0)
    c.set_source(gg)
    ellipse(c, 0, 0, 80, 68)
    c.fill()
    s.flush()
    rgba = surface_to_rgba(s)
    save_png(rgba, os.path.join(OUT, "nest_inner.png"))
    MAN["nest_inner"] = dict(x=hole_c[0] - 100, y=hole_c[1] - 85, w=200, h=170)


def nest_flat():
    """sparse low layer of torn tissue and paper bits: the nest before the change."""
    sc = 1.5
    x0, y0, x1, y1 = -180, -70, 180, 24
    g = Grid(int((x1 - x0) * sc), int((y1 - y0) * sc), -x0 * sc, -y0 * sc, sc)
    X, Y = g.X, g.Y
    outline = sd_ellipse(X, Y, 0, -2, 150, 22) + noise(X.shape, 10 * sc, 92) * 8
    outline = smin(outline, sd_ellipse(X, Y, -18, -12, 80, 22) + noise(X.shape, 8 * sc, 93) * 6, 16)
    outline = smax(outline, Y - 12, 6)

    def zf(x, y):
        k = 1 - (x / 150) ** 2 - ((y + 2) / 34) ** 2
        return 14 * math.sqrt(max(k, 0))

    cols = np.array([C3("#ffffff"), C3("#f8f5ef"), C3("#f1ebe1"), C3("#fbfaf6"), C3("#e9e0d0")])
    rgba, h = tissue_heap(g, outline, zf, 91, 6, 13, 1.3, cols=cols, crinkle=0.7)
    fz = fibre_fuzz(g, outline, 95, density=0.10, length=7, width=0.7, band=4, alpha=0.6)
    rgba = over(rgba, fz)
    # a few torn strips lying on top
    s_ = rgba_to_surface(rgba)
    c = cairo.Context(s_)
    c.translate(g.ox, g.oy)
    c.scale(sc, sc)
    rr = rng(94)
    for i in range(9):
        x = rr.uniform(-120, 120)
        y = rr.uniform(-20, 4)
        L = rr.uniform(22, 38)
        wd = rr.uniform(6, 10)
        c.save()
        c.translate(x, y)
        c.rotate(rr.uniform(-0.5, 0.5))
        c.scale(1, 0.55)
        c.new_path()
        c.move_to(-L / 2, -wd / 2)
        c.curve_to(-L / 6, -wd / 2 - 3, L / 6, -wd / 2 + 3, L / 2, -wd / 2)
        c.line_to(L / 2 + 1, wd / 2)
        c.curve_to(L / 6, wd / 2 + 3, -L / 6, wd / 2 - 3, -L / 2, wd / 2)
        c.close_path()
        gg = cairo.LinearGradient(0, -wd / 2, 0, wd / 2)
        gg.add_color_stop_rgba(0, 1, 1, 1, 0.8)
        gg.add_color_stop_rgba(1, 0.9, 0.9, 0.9, 0.8)
        c.set_source(gg)
        c.fill()
        c.restore()
    s_.flush()
    rgba = surface_to_rgba(s_)
    rgba[..., :3] *= (1 - 0.15 * smoothstep(-16, 12, Y))[..., None]
    x, y, ww, hh = trim_save(rgba, os.path.join(OUT, "nest_flat.png"))
    MAN["nest_flat"] = dict(x=(x - g.ox) / sc, y=(y - g.oy) / sc, w=ww / sc, h=hh / sc)


# =================================================================== props
def tissue_box():
    """pastel tissue box, 3/4 view.  frame: bottom-left front corner (0,0)."""
    sc = 2.0
    x0, y0, x1, y1 = -10, -190, 250, 10
    W, H = int((x1 - x0) * sc), int((y1 - y0) * sc)
    s, c = ctx_for(W, H, sc, x0, y0)
    w, h, d = 210, 120, 50  # front width, height, receding depth (drawn up-right)
    dx, dy = 28, -40
    # front face
    g = cairo.LinearGradient(0, -h, 0, 0)
    g.add_color_stop_rgb(0, *C3("#f9c9d4"))
    g.add_color_stop_rgb(1, *C3("#eeb0bf"))
    c.set_source(g)
    c.rectangle(0, -h, w, h)
    c.fill()
    # side face
    c.new_path()
    c.move_to(w, 0)
    c.line_to(w + dx, dy)
    c.line_to(w + dx, dy - h)
    c.line_to(w, -h)
    c.close_path()
    rgb(c, C3("#d9939f"))
    c.fill()
    # top face
    c.new_path()
    c.move_to(0, -h)
    c.line_to(w, -h)
    c.line_to(w + dx, -h + dy)
    c.line_to(dx, -h + dy)
    c.close_path()
    rgb(c, C3("#fbd9e1"))
    c.fill()
    # pattern: white polka dots + little hearts on the front
    rr = rng(5)
    for i in range(16):
        x = 18 + (i % 6) * 36 + (i // 6 % 2) * 16
        y = -h + 22 + (i // 6) * 38
        rgb(c, (1, 1, 1), 0.75)
        ellipse(c, x, y, 7, 7)
        c.fill()
    # slot opening on top
    cx, cy = dx / 2 + w / 2, -h + dy / 2
    rgb(c, C3("#c98a99"))
    ellipse(c, cx, cy, 62, 9)
    c.fill()
    rgb(c, C3("#7a5560"))
    ellipse(c, cx, cy + 1, 56, 6)
    c.fill()
    # edges highlight
    c.set_source_rgba(1, 1, 1, 0.5)
    c.set_line_width(1.2)
    c.move_to(0, -h)
    c.line_to(w, -h)
    c.stroke()
    s.flush()
    rgba = surface_to_rgba(s)
    # soft shading noise for cardboard
    rgba[..., :3] = grain(rgba[..., :3], 0.01, 6)
    x, y, ww, hh = trim_save(rgba, os.path.join(OUT, "tissue_box.png"))
    MAN["tissue_box"] = dict(x=x / sc + x0, y=y / sc + y0, w=ww / sc, h=hh / sc, slot=[cx, cy])


def tissue_pop():
    """the tissue sticking up out of the box slot. frame: slot centre (0,0)."""
    sc = 2.0
    x0, y0, x1, y1 = -70, -120, 70, 6
    W, H = int((x1 - x0) * sc), int((y1 - y0) * sc)
    g = Grid(W, H, -x0 * sc, -y0 * sc, sc)
    X, Y = g.X, g.Y
    # a soft peak shape
    half = 46 * (1 - smoothstep(-110, 0, Y) * 0) * (0.25 + 0.75 * smoothstep(-112, -10, Y))
    xx = X - 6 * np.sin((Y + 20) / 30)
    sdf = np.abs(xx) - half
    sdf = np.maximum(sdf, -(Y + 112))
    sdf = np.maximum(sdf, Y - 2)
    hf = noise(X.shape, 6 * sc, 33) + 0.8 * np.sin(xx / 7 + Y / 30)
    hf = ndimage.gaussian_filter(hf, 1.5)
    gy, gx = np.gradient(hf)
    nx, ny = -gx * 5, -gy * 5
    l = np.sqrt(nx * nx + ny * ny + 1)
    diff = np.clip((-0.4 * nx - 0.6 * ny + 0.7) / l, 0, 1)
    sh = 0.66 + 0.38 * diff
    sh = sh * (1 - 0.25 * smoothstep(-20, 0, Y))
    col = np.stack([sh * 0.99, sh * 0.99, sh], -1)
    a = smoothstep(0.8, -0.8, sdf)
    rgba = np.concatenate([np.clip(col, 0, 1), a[..., None]], -1)
    x, y, ww, hh = trim_save(rgba, os.path.join(OUT, "tissue_pop.png"))
    MAN["tissue_pop"] = dict(x=x / sc + x0, y=y / sc + y0, w=ww / sc, h=hh / sc)


def water_bottle():
    """classic hamster drinking bottle hanging on the glass. frame: spout tip (0,0)."""
    sc = 2.0
    x0, y0, x1, y1 = -70, -330, 80, 12
    W, H = int((x1 - x0) * sc), int((y1 - y0) * sc)
    s, c = ctx_for(W, H, sc, x0, y0)
    bx0, bx1, by0, by1 = -50, 50, -276, -98
    # wire hanger
    c.set_source_rgba(0.75, 0.77, 0.8, 1)
    c.set_line_width(2.4)
    c.move_to(-34, -190)
    c.curve_to(-34, -326, 34, -326, 34, -190)
    c.stroke()
    c.set_line_width(3)
    c.move_to(-52, -190)
    c.line_to(52, -190)
    c.stroke()
    # bottle body (clear plastic) rounded top
    def body_path(inset=0.0):
        c.new_path()
        c.move_to(bx0 + inset, by1 - 12)
        c.line_to(bx0 + inset, by0 + 34)
        c.curve_to(bx0 + inset, by0 + inset, bx1 - inset, by0 + inset, bx1 - inset, by0 + 34)
        c.line_to(bx1 - inset, by1 - 12)
        c.curve_to(bx1 - inset, by1 - inset, bx0 + inset, by1 - inset, bx0 + inset, by1 - 12)
        c.close_path()
    g = cairo.LinearGradient(bx0, 0, bx1, 0)
    g.add_color_stop_rgba(0, 0.74, 0.84, 0.90, 0.62)
    g.add_color_stop_rgba(0.18, 0.97, 0.99, 1.0, 0.40)
    g.add_color_stop_rgba(0.6, 0.86, 0.92, 0.96, 0.28)
    g.add_color_stop_rgba(1, 0.66, 0.77, 0.85, 0.62)
    c.set_source(g)
    body_path()
    c.fill()
    # water
    wy = -236
    c.save()
    body_path(3)
    c.clip()
    g = cairo.LinearGradient(bx0, 0, bx1, 0)
    g.add_color_stop_rgba(0, 0.45, 0.68, 0.86, 0.70)
    g.add_color_stop_rgba(0.22, 0.75, 0.89, 0.98, 0.50)
    g.add_color_stop_rgba(1, 0.38, 0.60, 0.80, 0.72)
    c.set_source(g)
    c.rectangle(bx0, wy, bx1 - bx0, by1 - wy)
    c.fill()
    c.set_source_rgba(1, 1, 1, 0.75)
    c.set_line_width(1.6)
    c.move_to(bx0, wy + 1)
    c.line_to(bx1, wy + 1)
    c.stroke()
    c.restore()
    # outline + highlights
    c.set_source_rgba(0.55, 0.68, 0.76, 0.55)
    c.set_line_width(1.2)
    body_path()
    c.stroke()
    c.set_source_rgba(1, 1, 1, 0.7)
    c.rectangle(bx0 + 8, by0 + 30, 6, by1 - by0 - 60)
    c.fill()
    c.set_source_rgba(1, 1, 1, 0.35)
    c.rectangle(bx1 - 14, by0 + 40, 3, by1 - by0 - 80)
    c.fill()
    # graduation marks (simple lines, no digits)
    c.set_source_rgba(0.35, 0.55, 0.7, 0.5)
    c.set_line_width(1.0)
    for i in range(5):
        y = -240 + i * 28
        c.move_to(bx1 - 16, y)
        c.line_to(bx1 - 6, y)
        c.stroke()
    # screw cap with ridges
    g = cairo.LinearGradient(-26, 0, 26, 0)
    g.add_color_stop_rgb(0, *C3("#5f98cc"))
    g.add_color_stop_rgb(0.3, *C3("#a9d2f2"))
    g.add_color_stop_rgb(1, *C3("#3f74a8"))
    c.set_source(g)
    c.rectangle(-30, -100, 60, 26)
    c.fill()
    c.set_source_rgba(0.2, 0.4, 0.6, 0.35)
    for x in range(-27, 29, 5):
        c.rectangle(x, -98, 1.4, 22)
        c.fill()
    # metal spout: down then bending forward
    g = cairo.LinearGradient(-6, 0, 6, 0)
    g.add_color_stop_rgb(0, *C3("#8c939a"))
    g.add_color_stop_rgb(0.4, *C3("#f4f7f9"))
    g.add_color_stop_rgb(1, *C3("#757c83"))
    c.set_source(g)
    c.set_line_width(10)
    c.set_line_cap(cairo.LINE_CAP_ROUND)
    c.move_to(0, -76)
    c.line_to(0, -42)
    c.curve_to(0, -28, 4, -18, 12, -8)
    c.stroke()
    c.set_source_rgba(1, 1, 1, 0.6)
    c.set_line_width(2)
    c.move_to(-2, -74)
    c.line_to(-2, -42)
    c.stroke()
    # ball tip
    g = cairo.RadialGradient(10, -6, 1, 13, -4, 7)
    g.add_color_stop_rgb(0, *C3("#ffffff"))
    g.add_color_stop_rgb(1, *C3("#7d848b"))
    c.set_source(g)
    ellipse(c, 13, -4, 6.5, 6.5)
    c.fill()
    s.flush()
    rgba = surface_to_rgba(s)
    x, y, ww, hh = trim_save(rgba, os.path.join(OUT, "bottle.png"))
    MAN["bottle"] = dict(x=x / sc + x0 - 13, y=y / sc + y0 + 4, w=ww / sc, h=hh / sc, water=[bx0, wy, bx1, by1])


def bowl():
    """ceramic food bowl with seed mix. frame: bottom centre (0,0)."""
    sc = 2.0
    x0, y0, x1, y1 = -90, -80, 90, 8
    W, H = int((x1 - x0) * sc), int((y1 - y0) * sc)
    s, c = ctx_for(W, H, sc, x0, y0)
    rx, top, bot = 74, -46, 0
    # back inner rim
    rgb(c, C3("#d6dfe6"))
    ellipse(c, 0, top, rx, 15)
    c.fill()
    # seeds pile inside
    rr = rng(31)
    for i in range(150):
        a = rr.uniform(0, 2 * math.pi)
        rad = rr.uniform(0, 1) ** 0.5
        x = math.cos(a) * (rx - 10) * rad
        y = top - 2 + math.sin(a) * 10 * rad - (1 - rad) * 12
        kind = rr.integers(0, 4)
        if kind == 0:  # sunflower seed
            c.save()
            c.translate(x, y)
            c.rotate(rr.uniform(0, math.pi))
            c.scale(7, 3.4)
            c.arc(0, 0, 1, 0, 2 * math.pi)
            c.restore()
            rgb(c, C3("#3d3633"))
            c.fill()
            c.set_source_rgba(0.9, 0.9, 0.88, 0.9)
            c.set_line_width(0.9)
            c.save()
            c.translate(x, y)
            c.move_to(-4, 0)
            c.line_to(4, 0)
            c.restore()
            c.stroke()
        elif kind == 1:  # pellet
            paper_bit(c, x, y, 4.5, C3("#a7794a"), rr, flat=0.7)
        elif kind == 2:  # corn
            paper_bit(c, x, y, 3.6, C3("#f2c14e"), rr, flat=0.8)
        else:  # pea
            paper_bit(c, x, y, 3.4, C3("#8fbf5a"), rr, flat=0.9)
    # front wall of bowl
    c.new_path()
    c.move_to(-rx, top)
    c.curve_to(-rx, top + 20, -rx + 6, bot - 4, -rx + 14, bot)
    c.line_to(rx - 14, bot)
    c.curve_to(rx - 6, bot - 4, rx, top + 20, rx, top)
    c.curve_to(rx, top + 14, -rx, top + 14, -rx, top)
    c.close_path()
    g = cairo.LinearGradient(-rx, 0, rx, 0)
    g.add_color_stop_rgb(0, *C3("#9fc4e3"))
    g.add_color_stop_rgb(0.3, *C3("#d4e8f6"))
    g.add_color_stop_rgb(0.6, *C3("#a9cbe7"))
    g.add_color_stop_rgb(1, *C3("#7ea9cf"))
    c.set_source(g)
    c.fill()
    # rim
    c.set_source_rgba(1, 1, 1, 0.9)
    c.set_line_width(2.2)
    c.save()
    c.translate(0, top)
    c.scale(rx, 15)
    c.arc(0, 0, 1, 0.05, math.pi - 0.05)
    c.restore()
    c.stroke()
    # paw-print decoration
    rgb(c, (1, 1, 1), 0.7)
    ellipse(c, 0, -18, 7, 6)
    c.fill()
    for k in (-1, 0, 1):
        ellipse(c, k * 7, -28 + abs(k) * 2, 3, 3)
        c.fill()
    s.flush()
    rgba = surface_to_rgba(s)
    x, y, ww, hh = trim_save(rgba, os.path.join(OUT, "bowl.png"))
    MAN["bowl"] = dict(x=x / sc + x0, y=y / sc + y0, w=ww / sc, h=hh / sc)


def seed_sprite():
    sc = 2.0
    s, c = new_surface(int(22 * sc), int(12 * sc))
    c.scale(sc, sc)
    c.translate(11, 6)
    c.save()
    c.scale(9.5, 4.6)
    c.arc(0, 0, 1, 0, 2 * math.pi)
    c.restore()
    g = cairo.LinearGradient(0, -5, 0, 5)
    g.add_color_stop_rgb(0, *C3("#5a514c"))
    g.add_color_stop_rgb(1, *C3("#2c2624"))
    c.set_source(g)
    c.fill()
    c.set_source_rgba(0.92, 0.92, 0.9, 0.9)
    c.set_line_width(0.9)
    for yy in (-1.6, 0.2, 2.0):
        c.move_to(-7, yy)
        c.curve_to(-2, yy - 0.4, 2, yy - 0.4, 7, yy)
        c.stroke()
    s.flush()
    save_png(surface_to_rgba(s), os.path.join(OUT, "seed.png"))
    MAN["seed"] = dict(w=22, h=12)


def preview():
    from PIL import Image
    im = Image.new("RGBA", (1600, 900))
    room_ = Image.open(os.path.join(OUT, "room_day.jpg")).convert("RGBA").resize((1600, 900), Image.BICUBIC)
    im.alpha_composite(room_)
    tb = Image.open(os.path.join(OUT, "table.jpg")).convert("RGBA")
    im.alpha_composite(tb, (0, 570))
    bd = Image.open(os.path.join(OUT, "bedding.jpg")).convert("RGBA")
    bd = bd.resize((1312, 270), Image.LANCZOS)
    im.alpha_composite(bd, (30, 592))

    def put(name, x, y, scale=0.5):
        p = Image.open(os.path.join(OUT, name + ".png"))
        p = p.resize((int(p.width * scale), int(p.height * scale)), Image.LANCZOS)
        m = MAN.get(name, {})
        im.alpha_composite(p, (int(x + m.get("x", 0)), int(y + m.get("y", 0))))

    put("bottle", 480, 470)
    put("nest_flat", 220, 690, 1 / 1.5)
    put("nest_dome", 660, 700, 1 / 1.5)
    put("bowl", 960, 735)
    put("tissue_box", 1360, 830)
    put("tissue_pop", 1360 + MAN["tissue_box"]["slot"][0], 830 + MAN["tissue_box"]["slot"][1])
    put("tissue_flat0", 1100, 690)
    for i in range(6):
        put(f"shred{i}", 300 + i * 70, 640)
    put("seed", 900, 650)
    im.save(os.path.join(SHOTS, "gen_scene_preview.png"))


if __name__ == "__main__":
    mp = os.path.join(OUT, "scene.json")
    if os.path.exists(mp):
        MAN.update(json.load(open(mp)))
    which = sys.argv[1:] or ["all"]
    A = "all" in which
    if A or "room" in which:
        room(False)
        room(True)
    if A or "table" in which:
        table()
    if A or "bedding" in which:
        bedding()
    if A or "tissue" in which:
        tissue_sheet("tissue_flat0", 150, 74, 101)
        tissue_sheet("tissue_flat1", 140, 80, 202)
        tissue_sheet("tissue_air", 130, 118, 303)
        for i in range(8):
            shred(f"shred{i}", 22 + (i % 4) * 4, 13 + (i % 3) * 3, 400 + i)
    if A or "nest" in which:
        nest_dome()
        nest_flat()
    if A or "props" in which:
        tissue_box()
        tissue_pop()
        water_bottle()
        bowl()
        seed_sprite()
    json.dump(MAN, open(mp, "w"), indent=1)
    preview()
