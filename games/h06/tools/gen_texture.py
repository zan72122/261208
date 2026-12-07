"""Extra texture sprites for the 'presence' update:
messy fur (bed-head / ruffled by tissue), fur pulled towards a stuffed mouth,
lumpy over-full cheek pouches, a tissue wad held in the mouth (+ a flap that
flops over the eye), tissue fluff stuck in fur, shed golden hairs, the soft
nest rim the sleeping hamster sinks into, and a glossy sheen for groomed fur.

Hamster overlays share the hamster sprite frame (see gen_hamster.py) and are
written to assets/ham_*.png + ham.json.  Scene sprites go to assets/*.png +
scene.json.  Run:  python3 tools/gen_texture.py && python3 tools/build_manifest.py
"""
import json
import math
import os
import numpy as np
import cairo
from furlib import *
import gen_hamster as GH
import gen_scene as GS

S = GH.S
OUT = GH.OUT
SHOTS = os.path.join(os.path.dirname(__file__), "..", "shots")


# ------------------------------------------------------------------ helpers
def lit_colour(g, sdf, colour_fn, round_r, light=None):
    nx, ny, nz, z = normals_from_sdf(g, sdf, round_r)
    gx, gy = sdf_gradient(g, sdf)
    C = dict(X=g.X, Y=g.Y, sdf=sdf, nx=nx, ny=ny, nz=nz, z=z, gx=gx, gy=gy)
    alb = colour_fn(C)
    lit = lighting(nx, ny, nz, **(light or GH.LIGHT))
    return np.clip(alb * lit, 0, 1.15), gx, gy


def stroke_hair(ctx, g, x, y, ang, L, w, c0, c1, a0=0.95, a1=0.5, bend=0.0, steps=4):
    pts = [(x, y)]
    cx, cy = x, y
    for k in range(steps):
        a = ang + bend * (k + 1) / steps
        cx += math.cos(a) * L / steps
        cy += math.sin(a) * L / steps
        pts.append((cx, cy))
    P = [(px * g.s + g.ox, py * g.s + g.oy) for px, py in pts]
    grad = cairo.LinearGradient(P[0][0], P[0][1], P[-1][0], P[-1][1])
    grad.add_color_stop_rgba(0, c0[0], c0[1], c0[2], a0)
    grad.add_color_stop_rgba(1, c1[0], c1[1], c1[2], a1)
    ctx.set_source(grad)
    ctx.set_line_width(w * g.s)
    ctx.move_to(*P[0])
    ctx.curve_to(P[1][0], P[1][1], P[2][0], P[2][1], P[3][0], P[3][1])
    ctx.line_to(*P[4])
    ctx.stroke()


def inside_point(R, sdf, g, cx, cy, sx, sy, lim=-2.0, tries=60):
    for _ in range(tries):
        x = cx + R.normal(0, sx)
        y = cy + R.normal(0, sy)
        if g.sample(sdf, np.array([x]), np.array([y]))[0] < lim:
            return x, y
    return None


def mess_layer(name, g, sdf, col, flow_fn, centre, radius, seed, n_tufts=7, n_fly=26,
               tuft_len=(7, 13), store_fn=None, extra=None):
    """Disordered fur over one patch: cowlick tufts going the wrong way, dark
    partings where the coat splits, and flyaway hairs off the silhouette."""
    R = rng(seed)
    surf, ctx = new_surface(g.W, g.H)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    fx, fy = flow_fn(g.X, g.Y)
    gx, gy = sdf_gradient(g, sdf)
    cx0, cy0 = centre
    for t in range(n_tufts):
        p = inside_point(R, sdf, g, cx0, cy0, radius * 0.55, radius * 0.45, lim=-3)
        if p is None:
            continue
        tx, ty = p
        fa = math.atan2(g.sample(fy, np.array([tx]), np.array([ty]))[0],
                        g.sample(fx, np.array([tx]), np.array([ty]))[0])
        base = fa + R.choice([-1, 1]) * R.uniform(0.8, 2.1)
        root = g.sample(col, np.array([tx]), np.array([ty]))[0]
        # parting: the darker undercoat showing where the coat splits
        for k in range(3):
            off = R.normal(0, 1.6)
            px = tx + math.cos(base + math.pi / 2) * off
            py = ty + math.sin(base + math.pi / 2) * off
            dc = root * 0.52
            stroke_hair(ctx, g, px - math.cos(base) * 2, py - math.sin(base) * 2, base, R.uniform(5, 8),
                        R.uniform(0.9, 1.4), dc, dc, 0.42, 0.0, bend=R.normal(0, 0.15))
        # the tuft itself (several strands sharing a wrong direction, curling)
        nstr = int(R.integers(16, 30))
        bend0 = R.normal(0, 0.45)
        for i in range(nstr):
            sx = tx + R.normal(0, 3.2)
            sy = ty + R.normal(0, 2.6)
            c = g.sample(col, np.array([sx]), np.array([sy]))[0] * R.uniform(0.92, 1.14)
            c = np.clip(c, 0, 1)
            tip = np.clip(c * 1.12 + 0.03, 0, 1)
            stroke_hair(ctx, g, sx, sy, base + R.normal(0, 0.16), R.uniform(*tuft_len),
                        R.uniform(0.42, 0.66), c, tip, 0.95, 0.55, bend=bend0 + R.normal(0, 0.2))
    # flyaways at the silhouette near the patch
    ys, xs = np.nonzero((sdf > -3.5) & (sdf < -0.3))
    if len(xs):
        lx = (xs - g.ox) / g.s
        ly = (ys - g.oy) / g.s
        d = np.sqrt((lx - cx0) ** 2 + (ly - cy0) ** 2)
        sel = np.nonzero(d < radius * 1.25)[0]
        if len(sel):
            pick = sel[R.integers(0, len(sel), n_fly)]
            for j in pick:
                x, y = lx[j], ly[j]
                oa = math.atan2(gy[ys[j], xs[j]], gx[ys[j], xs[j]]) + R.normal(0, 0.55)
                c = np.clip(col[ys[j], xs[j]] * 1.12 + 0.04, 0, 1)
                stroke_hair(ctx, g, x, y, oa, R.uniform(6, 14), R.uniform(0.28, 0.42), c,
                            np.clip(c * 1.1 + 0.08, 0, 1), 0.9, 0.25, bend=R.normal(0, 0.6))
    surf.flush()
    rgba = surface_to_rgba(surf)
    return GH.store(name, rgba, g, extra)


# ------------------------------------------------------------------ hamster overlays
def body_overlays():
    g = GH.part_grid(-130, -150, 150, 12)
    sdf = GH.body_sdf(g.X, g.Y)
    col, gx, gy = lit_colour(g, sdf, GH.body_color, 55)
    patches = [  # shoulder, back, rump, flank
        ((-62, -104), 42, 701), ((8, -128), 52, 702), ((86, -98), 46, 703), ((18, -52), 52, 704)]
    for i, (c, r, sd) in enumerate(patches):
        mess_layer(f"mess_b{i}", g, sdf, col, GH.body_flow, c, r, sd, n_tufts=8, n_fly=30,
                   extra=dict(c=list(c)))
    # sheen: bright, well-aligned strands along the top line (groomed coat)
    R = rng(720)
    surf, ctx = new_surface(g.W, g.H)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    fx, fy = GH.body_flow(g.X, g.Y)
    band = (sdf < -2) & (sdf > -22) & (g.Y < -70)
    ys, xs = np.nonzero(band)
    pick = R.integers(0, len(xs), 900)
    for j in pick:
        x = (xs[j] - g.ox) / g.s
        y = (ys[j] - g.oy) / g.s
        a = math.atan2(fy[ys[j], xs[j]], fx[ys[j], xs[j]]) + R.normal(0, 0.06)
        w = smoothstep(-24, -6, sdf[ys[j], xs[j]])
        c = np.array([1.0, 0.93, 0.78])
        stroke_hair(ctx, g, x, y, a, R.uniform(5, 9), 0.42, c, c, 0.30 * w + 0.05, 0.0, bend=R.normal(0, 0.05))
    surf.flush()
    GH.store("sheen", surface_to_rgba(surf), g)


def head_overlays():
    # side head
    g = GH.part_grid(-195, -160, -30, -28)
    sdf = GH.head_sdf(g.X, g.Y)
    col, gx, gy = lit_colour(g, sdf, GH.head_color, 40)
    mess_layer("mess_h", g, sdf, col, GH.head_flow, (-104, -112), 44, 711, n_tufts=9, n_fly=34,
               tuft_len=(6, 11))
    # fur pulled towards the mouth corner + stretched skin creases
    R = rng(712)
    surf, ctx = new_surface(g.W, g.H)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    MX, MY = -163, -70
    ys, xs = np.nonzero(sdf < -1.5)
    lx = (xs - g.ox) / g.s
    ly = (ys - g.oy) / g.s
    d = np.sqrt((lx - MX) ** 2 + (ly - MY) ** 2)
    sel = np.nonzero((d > 4) & (d < 40) & (lx > -182))[0]
    for j in sel[R.integers(0, len(sel), 900)]:
        x, y = lx[j], ly[j]
        a = math.atan2(MY - y, MX - x) + R.normal(0, 0.1)
        dd = math.hypot(MX - x, MY - y)
        c = np.clip(col[ys[j], xs[j]] * R.uniform(0.95, 1.1), 0, 1)
        stroke_hair(ctx, g, x, y, a, min(dd * 0.8, R.uniform(7, 13)), R.uniform(0.42, 0.6), c * 0.78,
                    np.clip(c * 1.1, 0, 1), 0.95, 0.75, bend=R.normal(0, 0.08))
    def crease(pts, dark=0.6, w=1.5):
        P = [(x * g.s + g.ox, y * g.s + g.oy) for x, y in pts]
        ctx.set_source_rgba(0.38, 0.22, 0.14, dark)
        ctx.set_line_width(w * g.s)
        ctx.move_to(*P[0])
        ctx.curve_to(*P[1], *P[2], *P[3])
        ctx.stroke()
        ctx.set_source_rgba(1, 0.92, 0.8, dark * 0.7)
        ctx.set_line_width(w * 0.8 * g.s)
        ctx.move_to(P[0][0], P[0][1] - 1.6 * g.s)
        ctx.curve_to(P[1][0], P[1][1] - 1.8 * g.s, P[2][0], P[2][1] - 1.8 * g.s, P[3][0], P[3][1] - 1.8 * g.s)
        ctx.stroke()
    crease([(MX + 1, MY - 1), (-154, -76), (-146, -84), (-136, -88)])
    crease([(MX + 2, MY + 1), (-154, -64), (-146, -60), (-138, -58)], 0.5, 1.3)
    crease([(MX - 2, MY - 3), (-160, -80), (-156, -88), (-150, -95)], 0.4, 1.1)
    crease([(MX + 3, MY - 1), (-150, -70), (-140, -72), (-128, -76)], 0.35, 1.0)
    # stretched lip corner (slightly open, a sliver of the dark mouth)
    ctx.set_source_rgba(0.42, 0.2, 0.2, 0.5)
    ctx.save()
    ctx.translate(MX * g.s + g.ox, MY * g.s + g.oy)
    ctx.rotate(-0.35)
    ctx.scale(4.0 * g.s, 1.3 * g.s)
    ctx.arc(0, 0, 1, 0, 2 * math.pi)
    ctx.fill()
    ctx.restore()
    surf.flush()
    GH.store("pull", surface_to_rgba(surf), g, dict(mouth=[MX, MY]))

    # front head
    g = GH.part_grid(-90, -95, 90, 80)
    X, Y = g.X, g.Y
    sdf = sd_ellipse(X, Y, 0, -8, 70, 64)
    sdf = smin(sdf, sd_ellipse(X, Y, 0, 26, 50, 36), 20)
    sdf = smin(sdf, sd_ellipse(X, Y, -44, 18, 34, 32), 18)
    sdf = smin(sdf, sd_ellipse(X, Y, 44, 18, 34, 32), 18)

    def fcol(C):
        X, Y = C["X"], C["Y"]
        n1 = noise(X.shape, 8 * S, 401, 2)
        b = mix(GH.GOLD_L, GH.GOLD, smoothstep(0, -50, Y + n1 * 6))
        mz = smoothstep(4, -14, sd_ellipse(X, Y, 0, 30, 28, 24) + n1 * 3)
        b = mix(b, GH.CREAM_W, mz)
        ck = smoothstep(2, -12, smin(sd_ellipse(X, Y, -42, 24, 26, 20, 0.3),
                                     sd_ellipse(X, Y, 42, 24, 26, 20, -0.3), 4) + n1 * 4)
        return mix(b, GH.CREAM_W, ck)

    def fflow(X, Y):
        return X, Y - 34

    col, gx, gy = lit_colour(g, sdf, fcol, 50)
    mess_layer("mess_hF", g, sdf, col, fflow, (0, -40), 58, 721, n_tufts=10, n_fly=40, tuft_len=(6, 11))
    # pulled fur into the mouth (front)
    R = rng(722)
    surf, ctx = new_surface(g.W, g.H)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    MX, MY = 0, 34
    ys, xs = np.nonzero(sdf < -1.5)
    lx = (xs - g.ox) / g.s
    ly = (ys - g.oy) / g.s
    d = np.sqrt((lx - MX) ** 2 + ((ly - MY) * 1.2) ** 2)
    sel = np.nonzero((d > 6) & (d < 44) & (ly > 16))[0]
    for j in sel[R.integers(0, len(sel), 1000)]:
        x, y = lx[j], ly[j]
        a = math.atan2(MY - y, MX - x) + R.normal(0, 0.1)
        dd = math.hypot(MX - x, MY - y)
        c = np.clip(col[ys[j], xs[j]] * R.uniform(0.95, 1.1), 0, 1)
        stroke_hair(ctx, g, x, y, a, min(dd * 0.75, R.uniform(7, 12)), R.uniform(0.42, 0.6), c * 0.8,
                    np.clip(c * 1.1, 0, 1), 0.95, 0.75, bend=R.normal(0, 0.08))
    for s in (-1, 1):
        pts = [(s * 9, 34), (s * 16, 30), (s * 24, 26), (s * 33, 24)]
        P = [(x * g.s + g.ox, y * g.s + g.oy) for x, y in pts]
        ctx.set_source_rgba(0.38, 0.22, 0.14, 0.55)
        ctx.set_line_width(1.4 * g.s)
        ctx.move_to(*P[0]); ctx.curve_to(*P[1], *P[2], *P[3]); ctx.stroke()
        pts = [(s * 9, 36), (s * 15, 40), (s * 22, 44), (s * 30, 46)]
        P = [(x * g.s + g.ox, y * g.s + g.oy) for x, y in pts]
        ctx.set_source_rgba(0.38, 0.22, 0.14, 0.42)
        ctx.move_to(*P[0]); ctx.curve_to(*P[1], *P[2], *P[3]); ctx.stroke()
    ctx.set_source_rgba(0.42, 0.2, 0.2, 0.55)
    ctx.save()
    ctx.translate(MX * g.s + g.ox, MY * g.s + g.oy)
    ctx.scale(6 * g.s, 1.8 * g.s)
    ctx.arc(0, 0, 1, 0, 2 * math.pi)
    ctx.fill()
    ctx.restore()
    surf.flush()
    GH.store("pullF", surface_to_rgba(surf), g, dict(mouth=[MX, MY]))


def lumpy_pouches():
    # side: same frame as ham_pouch, an over-stuffed irregular cheek
    cx, cy, rx, ry = -92, -60, 62, 54
    g = GH.part_grid(cx - rx - 22, cy - ry - 22, cx + rx + 22, cy + ry + 22)
    X, Y = g.X, g.Y
    d = sd_ellipse(X, Y, cx + 4, cy + 2, rx * 0.78, ry * 0.76, -0.1)
    for (lx, ly, lrx, lry, rot) in [(-62, -96, 30, 22, 0.5), (-128, -36, 28, 22, -0.3),
                                    (-74, -24, 34, 24, 0.1), (-36, -58, 26, 32, 0.2),
                                    (-112, -88, 22, 18, -0.6)]:
        d = smin(d, sd_ellipse(X, Y, lx, ly, lrx, lry, rot), 7)
    # angular bumps where folded tissue corners press against the skin
    for (lx, ly, r) in [(-46, -84, 9), (-96, -18, 8), (-138, -58, 7)]:
        d = smin(d, sd_ellipse(X, Y, lx, ly, r * 1.6, r, 0.8), 4)

    def col(C):
        X, Y = C["X"], C["Y"]
        n1 = noise(X.shape, 9 * S, 301, 2)
        b = mix(GH.GOLD_L, GH.GOLD, smoothstep(-70, -110, Y + n1 * 6))
        b = mix(b, GH.CREAM_W, smoothstep(-74, -56, Y + n1 * 6) * smoothstep(-40, -110, X + n1 * 6))
        b = mix(b, GH.CREAM, smoothstep(-34, -14, Y + n1 * 4))
        return b

    def flow(X, Y):
        return X - (cx - rx * 0.9), (Y - cy) * 0.6 + 8

    rgba, C = fur_part(g, d, col, flow, density=2.2, length=4.2, width=0.42, round_r=18,
                       seed=731, clump=0.35, edge_out=0.3, curl=0.1, guard=0.01,
                       light=dict(amb=0.55, kd=0.62, rim_k=0.3))
    GH.store("pouch_lumpy", rgba, g, dict(pivot=[-128, -70]))
    # front (viewer-left cheek; mirrored in game, scaled unevenly)
    cx, cy, rx, ry = -62, 22, 44, 42
    g = GH.part_grid(cx - rx - 20, cy - ry - 20, cx + rx + 20, cy + ry + 20)
    X, Y = g.X, g.Y
    d = sd_ellipse(X, Y, cx + 2, cy, rx * 0.8, ry * 0.78, 0.15)
    for (lx, ly, lrx, lry, rot) in [(-82, -4, 22, 18, 0.4), (-90, 40, 20, 18, -0.3),
                                    (-52, 50, 24, 16, 0.1), (-38, 4, 18, 20, 0.3)]:
        d = smin(d, sd_ellipse(X, Y, lx, ly, lrx, lry, rot), 6)
    for (lx, ly, r) in [(-100, 18, 6), (-66, 58, 6)]:
        d = smin(d, sd_ellipse(X, Y, lx, ly, r * 1.6, r, 0.9), 3)

    def colF(C):
        X, Y = C["X"], C["Y"]
        n1 = noise(X.shape, 9 * S, 501, 2)
        b = mix(GH.GOLD_L, GH.GOLD, smoothstep(10, -30, Y + n1 * 6))
        b = mix(b, GH.CREAM_W, smoothstep(0, 30, Y + n1 * 6) * smoothstep(-110, -40, X))
        b = mix(b, GH.CREAM_W, smoothstep(-40, -20, X + n1 * 5) * 0.6)
        return b

    def flowF(X, Y):
        return X - (cx + rx), (Y - cy)

    rgba, C = fur_part(g, d, colF, flowF, density=2.2, length=4.2, width=0.42, round_r=16,
                       seed=732, clump=0.35, edge_out=0.3, curl=0.1, guard=0.01,
                       light=dict(amb=0.55, kd=0.6, rim_k=0.3))
    GH.store("pouchF_lumpy", rgba, g, dict(pivot=[-30, 26]))


# ------------------------------------------------------------------ scene sprites
SM = {}


def scene_store(name, rgba, g):
    x, y, w, h = trim_save(rgba, os.path.join(OUT, f"{name}.png"))
    SM[name] = dict(x=(x - g.ox) / g.s, y=(y - g.oy) / g.s, w=w / g.s, h=h / g.s)


def crumple_shade(g, sdf, hf, k=14.0, base=0.60, kd=0.46, tint=(0.985, 0.988, 1.0)):
    from scipy import ndimage
    hf = ndimage.gaussian_filter(hf, 0.8)
    gy, gx = np.gradient(hf)
    nx, ny, nz = -gx * k, -gy * k, np.ones_like(hf)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    L = np.array([-0.45, -0.65, 0.62])
    L /= np.linalg.norm(L)
    diff = np.clip((nx * L[0] + ny * L[1] + nz * L[2]) / l, 0, 1)
    shade = base + kd * diff
    shade *= ao_from_height(hf, 5 * g.s, 0.35)
    shade *= 1 - 0.18 * smoothstep(-14, 0, sdf)  # edges turn away from the light
    col = np.stack([shade * tint[0], shade * tint[1], shade * tint[2]], -1)
    a = smoothstep(0.8, -0.8, sdf)
    return np.concatenate([np.clip(col, 0, 1), a[..., None]], -1)


def wad():
    """a bundle of crumpled tissue held crosswise in the mouth (origin = grip)."""
    sc = 2.0
    x0, y0, x1, y1 = -72, -44, 56, 56
    g = Grid(int((x1 - x0) * sc), int((y1 - y0) * sc), -x0 * sc, -y0 * sc, sc)
    X, Y = g.X, g.Y
    o = sd_ellipse(X, Y, -8, 6, 40, 26, 0.2)
    o = smin(o, sd_ellipse(X, Y, -34, -6, 22, 17, -0.4), 10)
    o = smin(o, sd_ellipse(X, Y, 18, 18, 24, 16, 0.5), 10)
    # torn, folded corners poking out
    for (cx, cy, rx, ry, r) in [(-56, -14, 12, 6, -0.6), (36, 32, 13, 6, 0.8), (-4, -22, 10, 6, -1.2)]:
        o = smin(o, sd_ellipse(X, Y, cx, cy, rx, ry, r), 5)
    o = o + noise(X.shape, 4 * sc, 807) * 2.5 + noise(X.shape, 1.4 * sc, 808) * 0.7
    rad = smoothstep(0, -28, o)
    f1 = np.abs(noise(X.shape, 10 * sc, 801))
    f2 = np.abs(noise(X.shape, 4.5 * sc, 802))
    f3 = np.abs(noise(X.shape, 1.8 * sc, 803))
    hf = 2.6 * rad - (f1 * 1.0 + f2 * 0.5 + f3 * 0.18)
    rgba = crumple_shade(g, o, hf, k=8.0, base=0.78, kd=0.30)
    fz = GS.fibre_fuzz(g, o, 806, density=0.2, length=5, width=0.45, band=2.5, alpha=0.7)
    scene_store("wad", over(rgba, fz), g)


def wad_flap():
    """a thin crumpled tissue flap (origin = base), flops up over the eye."""
    sc = 2.0
    w, h = 30, 58
    x0, y0, x1, y1 = -w / 2 - 8, -h - 8, w / 2 + 8, 8
    g = Grid(int((x1 - x0) * sc), int((y1 - y0) * sc), -x0 * sc, -y0 * sc, sc)
    X, Y = g.X, g.Y
    t = np.clip(-Y / h, 0, 1)
    half = (w / 2) * (0.55 + 0.6 * np.sin(t * math.pi * 0.85)) * (1 + 0.18 * noise(X.shape, 5 * sc, 811))
    sdf = np.maximum(np.abs(X + 4 * np.sin(t * 2.4)) - half, np.maximum(Y, -h - Y + 6 * noise(X.shape, 4 * sc, 812)))
    f1 = np.abs(noise(X.shape, 5 * sc, 813))
    f2 = np.abs(noise(X.shape, 2.5 * sc, 814))
    hf = -(f1 * 1.0 + f2 * 0.5) + 0.6 * np.cos((X / (w / 2)) * 1.2)
    gy, gx = np.gradient(ndimage_blur(hf))
    k = 12.0
    nx, ny, nz = -gx * k, -gy * k, np.ones_like(hf)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    L = np.array([-0.45, -0.65, 0.62])
    L /= np.linalg.norm(L)
    diff = np.clip((nx * L[0] + ny * L[1] + nz * L[2]) / l, 0, 1)
    shade = 0.62 + 0.44 * diff
    col = np.stack([shade * 0.99, shade * 0.99, shade * 1.0], -1)
    a = smoothstep(0.8, -0.8, sdf) * 0.95
    rgba = np.concatenate([np.clip(col, 0, 1), a[..., None]], -1)
    fz = GS.fibre_fuzz(g, sdf, 815, density=0.25, length=4, width=0.45, band=2.5, alpha=0.7)
    scene_store("wad_flap", over(rgba, fz), g)


def ndimage_blur(a, s=1.0):
    from scipy import ndimage
    return ndimage.gaussian_filter(a, s)


def lint(i):
    """a bit of tissue fluff: a torn crinkled flake with soft tangled paper fibres."""
    sc = 2.0
    R = rng(900 + i)
    r = 8 + (i % 3) * 2.5
    pad = r + 12
    g = Grid(int(2 * pad * sc), int(2 * pad * sc), pad * sc, pad * sc, sc)
    X, Y = g.X, g.Y
    # flake: irregular torn outline, crinkled shading (matte paper, not fur)
    rot = R.uniform(0, math.pi)
    Xr = X * math.cos(rot) + Y * math.sin(rot)
    Yr = -X * math.sin(rot) + Y * math.cos(rot)
    rad = np.sqrt((Xr / 1.0) ** 2 + (Yr * R.uniform(1.6, 2.4)) ** 2)
    edge = r * (0.5 + 0.22 * noise(X.shape, 2.0 * sc, 905 + i) + 0.1 * noise(X.shape, 0.8 * sc, 906 + i))
    sdf = rad - edge
    f1 = np.abs(noise(X.shape, 2.2 * sc, 910 + i))
    hf = 1.2 * smoothstep(0, -r, sdf) - f1 * 0.8
    rgba = crumple_shade(g, sdf, hf, k=5.0, base=0.86, kd=0.22)
    rgba[..., 3] *= 0.97
    surf = rgba_to_surface(rgba)
    ctx = cairo.Context(surf)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    # fibres: start on the torn edge, wander outwards and curl (a tangle, not a star)
    for k in range(int(R.integers(10, 16))):
        a = rot + (0 if R.random() < 0.5 else math.pi) + R.normal(0, 0.7)
        x = math.cos(a) * r * 0.45
        y = math.sin(a) * r * 0.2
        c = np.array([1, 1, 1]) * R.uniform(0.86, 0.98)
        stroke_hair(ctx, g, x, y, a + R.normal(0, 0.9), R.uniform(r * 0.5, r * 1.1), R.uniform(0.25, 0.4),
                    c, c * 0.97, 0.75, 0.2, bend=R.normal(0, 2.2))
    surf.flush()
    scene_store(f"lint{i}", surface_to_rgba(surf), g)


def hair(i):
    """a few shed golden hairs."""
    sc = 2.0
    R = rng(950 + i)
    g = Grid(int(44 * sc), int(30 * sc), 22 * sc, 15 * sc, sc)
    surf, ctx = new_surface(g.W, g.H)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    base = R.uniform(-0.4, 0.4)
    for k in range(int(R.integers(4, 8))):
        c0 = mix(GH.GOLD, GH.GOLD_L, R.random())
        c1 = mix(GH.GOLD_L, GH.CREAM, R.random())
        x, y = R.normal(0, 3), R.normal(0, 2)
        L = R.uniform(10, 18)
        stroke_hair(ctx, g, x - math.cos(base) * L / 2, y - math.sin(base) * L / 2, base + R.normal(0, 0.35), L,
                    R.uniform(0.3, 0.45), c0, c1, 0.95, 0.7, bend=R.normal(0, 0.5))
    surf.flush()
    scene_store(f"hair{i}", surface_to_rgba(surf), g)


def cradle():
    """front rim of soft tissue that a sleeping hamster sinks into (origin = floor centre)."""
    sc = 1.5
    x0, y0, x1, y1 = -175, -80, 175, 22
    g = Grid(int((x1 - x0) * sc), int((y1 - y0) * sc), -x0 * sc, -y0 * sc, sc)
    X, Y = g.X, g.Y
    top = -24 - 30 * (np.abs(X) / 150) ** 1.6 + noise(X.shape, 7 * sc, 821) * 7
    o = np.maximum(top - Y, Y - 10)
    o = np.maximum(o, (np.abs(X) - 150) * 1.0)
    o = smax(o, sd_ellipse(X, Y, 0, -18, 160, 64), 10)

    def zf(x, y):
        k = 1 - (x / 160) ** 2
        return 16 * math.sqrt(max(k, 0)) * (1 - max(0, (y + 40)) / 60)

    cols = np.array([C3("#ffffff"), C3("#f8f5ef"), C3("#f2ede4"), C3("#fbfaf6"), C3("#ece4d6")])
    rgba, h = GS.tissue_heap(g, o, zf, 822, 8, 16, 2.4, cols=cols, crinkle=0.9)
    fz = GS.fibre_fuzz(g, o, 823, density=0.16, length=8, width=0.6, band=4, alpha=0.7)
    rgba = over(rgba, fz)
    # golden hairs mixed into the rim
    s_ = rgba_to_surface(rgba)
    c = cairo.Context(s_)
    c.set_line_cap(cairo.LINE_CAP_ROUND)
    R = rng(824)
    for k in range(40):
        x = R.uniform(-140, 140)
        y = R.uniform(-46, 0)
        if g.sample(o, np.array([x]), np.array([y]))[0] > -2:
            continue
        stroke_hair(c, g, x, y, R.uniform(-0.6, 0.6) + (math.pi if R.random() < 0.5 else 0), R.uniform(8, 15),
                    0.38, mix(GH.GOLD, GH.GOLD_L, R.random()), GH.GOLD_L, 0.9, 0.6, bend=R.normal(0, 0.5))
    s_.flush()
    rgba = surface_to_rgba(s_)
    rgba[..., :3] *= (1 - 0.12 * smoothstep(-10, 16, Y))[..., None]
    scene_store("cradle", rgba, g)


# ------------------------------------------------------------------ preview
def preview():
    """contact sheet of the new sprites on a neutral card."""
    from PIL import Image
    names = [f"ham_{n}" for n in ("mess_b0", "mess_b1", "mess_b2", "mess_b3", "mess_h", "mess_hF",
                                  "pull", "pullF", "pouch_lumpy", "pouchF_lumpy", "sheen")]
    names += ["wad", "wad_flap", "cradle"] + [f"lint{i}" for i in range(6)] + [f"hair{i}" for i in range(3)]
    tiles = []
    for n in names:
        im = Image.open(os.path.join(OUT, n + ".png")).convert("RGBA")
        bg = Image.new("RGBA", (im.width + 20, im.height + 20), (196, 176, 150, 255) if "lint" in n or n in ("wad", "wad_flap", "cradle") else (232, 222, 206, 255))
        bg.alpha_composite(im, (10, 10))
        tiles.append(bg)
    W = 1800
    x = y = 0
    rowh = 0
    pos = []
    for t in tiles:
        if x + t.width > W:
            x = 0
            y += rowh + 10
            rowh = 0
        pos.append((x, y))
        x += t.width + 10
        rowh = max(rowh, t.height)
    sheet = Image.new("RGB", (W, y + rowh), (255, 255, 255))
    for t, p in zip(tiles, pos):
        sheet.paste(t, p, t)
    sheet.save(os.path.join(SHOTS, "gen_texture_sheet.png"))


if __name__ == "__main__":
    mp = os.path.join(OUT, "ham.json")
    GH.MAN.update(json.load(open(mp)))
    body_overlays()
    head_overlays()
    lumpy_pouches()
    json.dump(GH.MAN, open(mp, "w"), indent=1)
    sp = os.path.join(OUT, "scene.json")
    SM.update(json.load(open(sp)))
    wad()
    wad_flap()
    for i in range(6):
        lint(i)
    for i in range(3):
        hair(i)
    cradle()
    json.dump(SM, open(sp, "w"), indent=1)
    preview()
    print("ok")
