"""Generate golden (Syrian) hamster sprite parts.
All parts share one logical frame: facing LEFT, origin on the floor under the
body centre, y up is negative.  Output: ../assets/ham_*.png + ham.json
"""
import json
import math
import os
import sys
import numpy as np
from scipy import ndimage
import cairo
from furlib import *

S = 2.0  # sprite px per logical unit
OUT = os.path.join(os.path.dirname(__file__), "..", "assets")
MAN = {}

LIGHT = dict(amb=0.66, kd=0.44, rim_k=0.35)
# palette (golden hamster)
GOLD_D = C3("#9a5c27")
GOLD = C3("#c98544")
GOLD_L = C3("#e2a35e")
CREAM = C3("#f6eee2")
CREAM_W = C3("#fbf7f0")
FLASH = C3("#6e5848")
EAR = C3("#7a6660")
PINK = C3("#f0b0b2")
PINK_D = C3("#d98a90")


def part_grid(x0, y0, x1, y1):
    W = int((x1 - x0) * S)
    H = int((y1 - y0) * S)
    return Grid(W, H, -x0 * S, -y0 * S, S)


def store(name, rgba, g, extra=None):
    x, y, w, h = trim_save(rgba, os.path.join(OUT, f"ham_{name}.png"))
    MAN[name] = dict(x=(x - g.ox) / S, y=(y - g.oy) / S, w=w / S, h=h / S)
    if extra:
        MAN[name].update(extra)
    return MAN[name]


# =================================================================== body
def body_sdf(X, Y):
    rump = sd_ellipse(X, Y, 28, -68, 80, 68)
    chest = sd_ellipse(X, Y, -36, -62, 62, 56)
    neck = sd_ellipse(X, Y, -70, -80, 44, 48)
    d = smin(rump, chest, 30)
    d = smin(d, neck, 20)
    d = smax(d, Y + 5, 10)  # flat belly on floor
    return d


def body_color(C):
    X, Y = C["X"], C["Y"]
    n1 = noise(X.shape, 10 * S, 101, 2)
    n2 = noise(X.shape, 3 * S, 102)
    base = mix(GOLD_L, GOLD, smoothstep(-40, -110, Y + n1 * 8))
    base = mix(base, GOLD_D, smoothstep(-115, -140, Y + n1 * 10) * 0.75)
    # agouti ticking speckle on the back
    tick = np.clip(n2, 0, 1) * smoothstep(-70, -125, Y)
    base = base * (1 - 0.18 * tick[..., None])
    # cream belly
    belly = smoothstep(-34, -14, Y + n1 * 6 - 0.10 * np.maximum(X - 60, 0))
    base = mix(base, CREAM, belly)
    # cheek flash / dark shoulder band
    fl = smoothstep(0, -12, sd_ellipse(X, Y, -64, -40, 14, 26, rot=-0.45) + n1 * 5)
    base = mix(base, FLASH, fl * 0.55)
    # chest cream front
    ch = smoothstep(0, -16, sd_ellipse(X, Y, -100, -40, 26, 34) + n1 * 4)
    base = mix(base, CREAM, ch)
    return base


def body_flow(X, Y):
    ay = 0.22 + 0.9 * smoothstep(30, 115, X) * smoothstep(-110, -40, Y)
    ay += 0.6 * smoothstep(-50, -10, Y)
    ay -= 0.4 * smoothstep(-60, -120, X)  # neck: flows back
    return np.ones_like(X), ay


def make_body():
    g = part_grid(-130, -150, 150, 12)
    sdf = body_sdf(g.X, g.Y)

    def shade(C):
        # contact darkening near the floor and under the belly
        return 1 - 0.14 * smoothstep(-12, 0, C["Y"])

    rgba, C = fur_part(g, sdf, body_color, body_flow, density=2.2, length=6.0,
                       width=0.42, round_r=55, seed=3, clump=0.4, tip_dark=0.04,
                       extra_shade=shade, edge_out=0.3, curl=0.12, guard=0.015,
                       light=LIGHT)
    # tiny tail
    s = rgba_to_surface(rgba)
    store("body", rgba, g)
    return rgba, g


# =================================================================== head (side)
EYE = (-127, -104)
NOSE = (-176, -82)


def head_sdf(X, Y):
    cran = sd_ellipse(X, Y, -104, -95, 54, 50)
    snout = sd_ellipse(X, Y, -142, -82, 37, 29, rot=0.12)
    jaw = sd_ellipse(X, Y, -110, -70, 46, 34)
    back = sd_ellipse(X, Y, -74, -90, 34, 42)
    d = smin(cran, snout, 18)
    d = smin(d, jaw, 16)
    d = smin(d, back, 14)
    return d


def head_color(C):
    X, Y = C["X"], C["Y"]
    n1 = noise(X.shape, 8 * S, 201, 2)
    base = mix(GOLD_L, GOLD, smoothstep(-70, -125, Y + n1 * 6))
    base = mix(base, GOLD_D, smoothstep(-122, -145, Y + n1 * 8) * 0.6)
    # muzzle lighter
    mz = smoothstep(0, -18, sd_ellipse(X, Y, -160, -74, 26, 18) + n1 * 3)
    base = mix(base, mix(GOLD_L, CREAM, 0.55), mz)
    # white cheek crescent under eye to jaw
    ck = smoothstep(2, -12, sd_ellipse(X, Y, -122, -66, 34, 16, rot=-0.15) + n1 * 4)
    base = mix(base, CREAM_W, ck)
    chin = smoothstep(-58, -46, Y + n1 * 3) * smoothstep(-80, -140, X)
    base = mix(base, CREAM, chin)
    # dark cheek flash behind the cheek
    fl = smoothstep(0, -12, sd_ellipse(X, Y, -82, -62, 12, 20, rot=-0.4) + n1 * 4)
    base = mix(base, FLASH, fl * 0.55)
    # faint light ring around eye
    er = np.sqrt((X - EYE[0]) ** 2 + (Y - EYE[1]) ** 2)
    ring = smoothstep(19, 14, er) * smoothstep(9, 13, er)
    base = mix(base, GOLD_L * 1.08, ring * 0.6)
    return base


def head_flow(X, Y):
    dx = X - NOSE[0] + 8
    dy = (Y - NOSE[1]) * 0.8 + 6
    # around the eye: flow tangentially
    ex, ey = X - EYE[0], Y - EYE[1]
    er = np.sqrt(ex * ex + ey * ey) + 1e-6
    w = smoothstep(26, 12, er)
    tx, ty = -ey / er, ex / er
    l = np.sqrt(dx * dx + dy * dy) + 1e-6
    fx = dx / l * (1 - w) + tx * w
    fy = dy / l * (1 - w) + ty * w
    return fx, fy


def make_head():
    g = part_grid(-195, -160, -30, -28)
    sdf = head_sdf(g.X, g.Y)
    d_nose = np.sqrt((g.X - NOSE[0]) ** 2 + (g.Y - NOSE[1]) ** 2)
    lf = 0.45 + 0.6 * smoothstep(8, 60, d_nose)

    def shade(C):
        er = np.sqrt((C["X"] - EYE[0]) ** 2 + (C["Y"] - EYE[1]) ** 2)
        socket = 1 - 0.25 * smoothstep(20, 11, er)
        return socket * (1 - 0.15 * smoothstep(-50, -34, C["Y"]))

    rgba, C = fur_part(g, sdf, head_color, head_flow, density=2.4, length=5.0,
                       width=0.40, round_r=40, seed=5, clump=0.3, len_field=lf,
                       extra_shade=shade, edge_out=0.3, curl=0.1, guard=0.01,
                       light=LIGHT)
    # fade the back of the head so it melts into the body
    rgba[..., 3] *= smoothstep(-34, -56, g.X + 0.35 * (g.Y + 80))
    rgba = add_nose_side(rgba, g)
    store("head", rgba, g, dict(pivot=[-80, -82], eye=list(EYE), nose=list(NOSE)))
    return rgba, g


def add_nose_side(rgba, g):
    s = rgba_to_surface(rgba)
    ctx = cairo.Context(s)
    ctx.translate(g.ox, g.oy)
    ctx.scale(S, S)
    nx, ny = NOSE
    # nose pad
    ctx.save()
    ctx.translate(nx + 4, ny - 1)
    ctx.rotate(0.15)
    ctx.scale(1.0, 0.8)
    grd = cairo.RadialGradient(-2, -2, 0.5, 0, 0, 8)
    grd.add_color_stop_rgba(0, 1.0, 0.82, 0.84, 1)
    grd.add_color_stop_rgba(0.6, *PINK, 1)
    grd.add_color_stop_rgba(1, *PINK_D, 0.0)
    ctx.set_source(grd)
    ctx.arc(0, 0, 8, 0, 2 * math.pi)
    ctx.fill()
    ctx.restore()
    # nostril
    ctx.set_source_rgba(0.55, 0.32, 0.34, 0.8)
    ctx.save()
    ctx.translate(nx + 1.5, ny + 0.5)
    ctx.rotate(0.6)
    ctx.scale(1, 0.55)
    ctx.arc(0, 0, 2.2, 0, 2 * math.pi)
    ctx.fill()
    ctx.restore()
    # mouth line
    ctx.set_source_rgba(0.45, 0.3, 0.28, 0.55)
    ctx.set_line_width(1.0)
    ctx.move_to(nx + 4, ny + 6)
    ctx.curve_to(nx + 5, ny + 10, nx + 9, ny + 13, nx + 14, ny + 13)
    ctx.stroke()
    s.flush()
    return surface_to_rgba(s)


# =================================================================== eye (side)
def make_eye(state):
    """state: open / half / closed.  rendered with a fur ring for blending."""
    ex, ey = EYE
    g = part_grid(ex - 22, ey - 22, ex + 22, ey + 22)
    s, ctx = new_surface(g.W, g.H)
    ctx.translate(g.ox, g.oy)
    ctx.scale(S, S)
    r = 11.5
    if state != "closed":
        # eyeball
        ctx.save()
        ctx.translate(ex, ey)
        ctx.scale(1.0, 0.98)
        grd = cairo.RadialGradient(-3, -4, 1, 0, 0, r)
        grd.add_color_stop_rgba(0, 0.20, 0.14, 0.12, 1)
        grd.add_color_stop_rgba(0.55, 0.06, 0.04, 0.04, 1)
        grd.add_color_stop_rgba(1, 0.02, 0.01, 0.01, 1)
        ctx.set_source(grd)
        ctx.arc(0, 0, r, 0, 2 * math.pi)
        ctx.fill()
        # window reflection
        ctx.set_source_rgba(1, 1, 1, 0.85)
        ctx.save()
        ctx.translate(-3.8, -4.6)
        ctx.rotate(-0.3)
        ctx.scale(1, 0.75)
        ctx.arc(0, 0, 3.0, 0, 2 * math.pi)
        ctx.fill()
        ctx.restore()
        ctx.set_source_rgba(1, 1, 1, 0.35)
        ctx.arc(3.8, 4.2, 1.5, 0, 2 * math.pi)
        ctx.fill()
        # soft environment reflection band
        grd2 = cairo.LinearGradient(0, -r, 0, r)
        grd2.add_color_stop_rgba(0, 1, 1, 1, 0.0)
        grd2.add_color_stop_rgba(0.7, 0.8, 0.7, 0.6, 0.0)
        grd2.add_color_stop_rgba(1, 0.9, 0.75, 0.6, 0.18)
        ctx.set_source(grd2)
        ctx.arc(0, 0, r, 0, 2 * math.pi)
        ctx.fill()
        ctx.restore()
    s.flush()
    eye = surface_to_rgba(s)
    # eyelid fur (covers from the top for half/closed)
    sdf_ring = np.sqrt((g.X - ex) ** 2 + (g.Y - ey) ** 2) - 19
    hole = np.sqrt((g.X - ex) ** 2 + (g.Y - ey) ** 2) - (r + 0.8)
    if state == "open":
        lid = smax(sdf_ring, -hole, 1.0)
    elif state == "half":
        cut = smax(hole, (ey + 1.0 - g.Y), 1.0)  # remaining opening: lower half
        lid = smax(sdf_ring, -cut, 1.0)
    else:
        lid = sdf_ring

    def col(C):
        return head_color(C)

    def shade(C):
        er = np.sqrt((C["X"] - ex) ** 2 + (C["Y"] - ey) ** 2)
        k = 0.25 if state == "open" else 0.08
        return (1 - k * smoothstep(20, 11, er)) * (0.97 if state != "open" else 1)

    fur, C = fur_part(g, lid, col, head_flow, density=2.4, length=4.0, width=0.40,
                      round_r=8, seed=9, clump=0.25, extra_shade=shade, edge_out=0.0,
                      undercoat_shrink=0.0, light=LIGHT)
    # fade the outer ring so it blends into the head
    er = np.sqrt((g.X - ex) ** 2 + (g.Y - ey) ** 2)
    fur[..., 3] *= smoothstep(19, 15, er) if state == "open" else smoothstep(16.5, 12.5, er)
    out = over(eye, fur)
    if state != "open":
        # lash line
        s2 = rgba_to_surface(out)
        c2 = cairo.Context(s2)
        c2.translate(g.ox, g.oy)
        c2.scale(S, S)
        c2.set_source_rgba(0.25, 0.16, 0.12, 0.75)
        c2.set_line_width(1.4)
        c2.set_line_cap(cairo.LINE_CAP_ROUND)
        yy = ey + (1.0 if state == "half" else 2.0)
        c2.move_to(ex - 10, yy - 1)
        c2.curve_to(ex - 4, yy + (3 if state == "closed" else 0.5), ex + 4,
                    yy + (3 if state == "closed" else 0.5), ex + 10, yy - 1)
        c2.stroke()
        s2.flush()
        out = surface_to_rgba(s2)
    store(f"eye_{state}", out, g)


# =================================================================== ears
def make_ear(name, cx, cy, rx, ry, rot, darker=1.0):
    g = part_grid(cx - rx - 10, cy - ry - 10, cx + rx + 10, cy + ry + 10)
    sdf = sd_ellipse(g.X, g.Y, cx, cy, rx, ry, rot)
    # flat-ish bottom where it attaches
    inner = sd_ellipse(g.X, g.Y, cx + 2, cy - 1, rx * 0.68, ry * 0.7, rot)

    def col(C):
        b = EAR * darker
        t = smoothstep(2, -6, inner)
        b = mix(b, C3("#b78b88") * darker, t * 0.85)
        # thin translucent rim catching light
        rim = smoothstep(-5, 0, C["sdf"])
        b = mix(b, C3("#c29a8c"), rim * 0.5)
        return b

    def flow(X, Y):
        return X - cx, Y - (cy + ry)

    rgba, C = fur_part(g, sdf, col, flow, density=2.6, length=2.2, width=0.32,
                       round_r=6, seed=21, clump=0.2, edge_out=0.3,
                       light=dict(amb=0.62, kd=0.45))
    store(name, rgba, g, dict(pivot=[cx + 2, cy + ry * 0.8]))


# =================================================================== pouch (side)
POUCH = (-98, -64)


def make_pouch():
    # rendered at maximum stretch; game scales down.  pivot at mouth corner.
    cx, cy = -92, -60
    rx, ry = 62, 54
    g = part_grid(cx - rx - 14, cy - ry - 14, cx + rx + 14, cy + ry + 14)
    sdf = sd_ellipse(g.X, g.Y, cx, cy, rx, ry, -0.1)

    def col(C):
        X, Y = C["X"], C["Y"]
        n1 = noise(X.shape, 9 * S, 301, 2)
        b = mix(GOLD_L, GOLD, smoothstep(-70, -110, Y + n1 * 6))
        b = mix(b, CREAM_W, smoothstep(-74, -56, Y + n1 * 6) * smoothstep(-40, -110, X + n1 * 6))
        fl = smoothstep(0, -14, sd_ellipse(X, Y, -52, -52, 20, 34, -0.3) + n1 * 5)
        b = mix(b, FLASH, fl * 0.3)
        b = mix(b, CREAM, smoothstep(-34, -14, Y + n1 * 4))
        return b

    def flow(X, Y):
        return X - (cx - rx * 0.9), (Y - cy) * 0.6 + 8

    rgba, C = fur_part(g, sdf, col, flow, density=2.2, length=5.0, width=0.42,
                       round_r=50, seed=31, clump=0.35, edge_out=0.3, curl=0.1,
                       guard=0.01, light=dict(amb=0.58, kd=0.55, rim_k=0.3))
    store("pouch", rgba, g, dict(pivot=[-128, -70], center=[cx, cy]))


# =================================================================== paws
def make_paw(name, cx, cy, kind):
    g = part_grid(cx - 26, cy - 34, cx + 26, cy + 10)
    s, ctx = new_surface(g.W, g.H)
    ctx.translate(g.ox, g.oy)
    ctx.scale(S, S)

    def blob(x, y, rx, ry, c, a=1.0):
        ctx.save()
        ctx.translate(x, y)
        ctx.scale(rx, ry)
        grd = cairo.RadialGradient(-0.35, -0.45, 0.05, 0, 0, 1)
        grd.add_color_stop_rgba(0, min(c[0] * 1.12, 1), min(c[1] * 1.12, 1), min(c[2] * 1.12, 1), a)
        grd.add_color_stop_rgba(0.8, c[0], c[1], c[2], a)
        grd.add_color_stop_rgba(1, c[0] * 0.85, c[1] * 0.8, c[2] * 0.8, a)
        ctx.set_source(grd)
        ctx.arc(0, 0, 1, 0, 2 * math.pi)
        ctx.fill()
        ctx.restore()

    if kind == "front":
        blob(cx, cy - 2, 9, 5.5, PINK)
        for i, dx in enumerate([-8, -3.5, 1.5, 6]):
            blob(cx + dx, cy + 2.5, 2.4, 2.8, PINK)
            ctx.set_source_rgba(0.95, 0.92, 0.88, 0.9)
            ctx.arc(cx + dx - 0.5, cy + 5.2, 0.8, 0, 2 * math.pi)
            ctx.fill()
    else:
        blob(cx + 2, cy - 1, 15, 5.5, PINK)
        for dx in [-12, -7.5, -3, 1.5]:
            blob(cx + dx, cy + 2.5, 2.6, 2.6, PINK)
    s.flush()
    skin = surface_to_rgba(s)
    # furry leg above the paw
    top = cy - 6
    sdf = smin(sd_ellipse(g.X, g.Y, cx + (1 if kind == "front" else 6), top - 4,
                          8 if kind == "front" else 13, 9), sd_ellipse(g.X, g.Y, cx, cy - 5, 8, 4), 4)
    sdf = smax(sdf, g.Y - (cy - 2), 2)

    def col(C):
        return np.ones(C["X"].shape + (3,)) * CREAM * 1.02

    def flow(X, Y):
        return np.zeros_like(X) + 0.15, np.ones_like(X)

    fur, C = fur_part(g, sdf, col, flow, density=2.4, length=3.2, width=0.38,
                      round_r=8, seed=41 if kind == "front" else 43, edge_out=0.3)
    fur[..., 3] *= smoothstep(top - 14, top - 7, g.Y)
    out = over(skin, fur)
    store(name, out, g, dict(pivot=[cx, top - 10]))


# =================================================================== front head
FE = 34  # eye offset x from centre
FC = (0, 0)


def make_head_front():
    """Front-facing head, centred on (0,0) = centre of face."""
    g = part_grid(-90, -95, 90, 80)
    X, Y = g.X, g.Y
    sdf = sd_ellipse(X, Y, 0, -8, 70, 64)
    sdf = smin(sdf, sd_ellipse(X, Y, 0, 26, 50, 36), 20)
    sdf = smin(sdf, sd_ellipse(X, Y, -44, 18, 34, 32), 18)
    sdf = smin(sdf, sd_ellipse(X, Y, 44, 18, 34, 32), 18)

    def col(C):
        X, Y = C["X"], C["Y"]
        n1 = noise(X.shape, 8 * S, 401, 2)
        b = mix(GOLD_L, GOLD, smoothstep(0, -50, Y + n1 * 6))
        b = mix(b, GOLD_D, smoothstep(-40, -70, Y + n1 * 6) * 0.6 * smoothstep(30, 0, np.abs(X)))
        # muzzle / cheeks cream-white
        mz = smoothstep(4, -14, sd_ellipse(X, Y, 0, 30, 28, 24) + n1 * 3)
        b = mix(b, CREAM_W, mz)
        ck = smoothstep(2, -12, smin(sd_ellipse(X, Y, -42, 24, 26, 20, 0.3),
                                     sd_ellipse(X, Y, 42, 24, 26, 20, -0.3), 4) + n1 * 4)
        b = mix(b, CREAM_W, ck)
        # light stripe down the forehead between eyes
        st = smoothstep(9, 3, np.abs(X + n1 * 2)) * smoothstep(-20, 10, Y) * smoothstep(30, 10, Y)
        b = mix(b, GOLD_L * 1.05, st * 0.5)
        # flashes at sides
        fl = smoothstep(0, -10, smin(sd_ellipse(X, Y, -68, 22, 12, 22, 0.2),
                                     sd_ellipse(X, Y, 68, 22, 12, 22, -0.2), 4) + n1 * 4)
        b = mix(b, FLASH, fl * 0.7)
        for sx in (-1, 1):
            er = np.sqrt((X - sx * FE) ** 2 + (Y + 6) ** 2)
            b = mix(b, GOLD_L * 1.08, (smoothstep(19, 14, er) * smoothstep(9, 13, er) * 0.5))
        return b

    def flow(X, Y):
        dx = X
        dy = Y - 34
        fx, fy = dx, dy
        for sx in (-1, 1):
            ex, ey = X - sx * FE, Y + 6
            er = np.sqrt(ex * ex + ey * ey) + 1e-6
            w = smoothstep(26, 12, er)
            fx = fx * (1 - w) + (-ey / er * sx) * 30 * w
            fy = fy * (1 - w) + (ex / er * sx) * 30 * w
        return fx, fy

    def shade(C):
        X, Y = C["X"], C["Y"]
        s = np.ones_like(X)
        for sx in (-1, 1):
            er = np.sqrt((X - sx * FE) ** 2 + (Y + 6) ** 2)
            s *= 1 - 0.22 * smoothstep(20, 11, er)
        return s

    d_n = np.sqrt(X ** 2 + (Y - 30) ** 2)
    lf = 0.45 + 0.6 * smoothstep(6, 55, d_n)
    rgba, C = fur_part(g, sdf, col, flow, density=2.4, length=5.0, width=0.40,
                       round_r=50, seed=55, clump=0.3, len_field=lf,
                       extra_shade=shade, edge_out=0.28, curl=0.1, guard=0.01,
                       light=LIGHT)
    # nose + mouth
    s = rgba_to_surface(rgba)
    ctx = cairo.Context(s)
    ctx.translate(g.ox, g.oy)
    ctx.scale(S, S)
    ctx.save()
    ctx.translate(0, 22)
    ctx.scale(1.25, 0.85)
    grd = cairo.RadialGradient(-1.5, -2.5, 0.5, 0, 0, 7)
    grd.add_color_stop_rgba(0, 1.0, 0.84, 0.86, 1)
    grd.add_color_stop_rgba(0.65, *PINK, 1)
    grd.add_color_stop_rgba(1, *PINK_D, 0.0)
    ctx.set_source(grd)
    ctx.arc(0, 0, 7, 0, 2 * math.pi)
    ctx.fill()
    ctx.restore()
    ctx.set_source_rgba(0.55, 0.32, 0.34, 0.75)
    for sx in (-1, 1):
        ctx.save()
        ctx.translate(sx * 3.2, 23.5)
        ctx.rotate(sx * 0.5)
        ctx.scale(1, 0.6)
        ctx.arc(0, 0, 1.8, 0, 2 * math.pi)
        ctx.fill()
        ctx.restore()
    ctx.set_source_rgba(0.45, 0.28, 0.27, 0.6)
    ctx.set_line_width(1.1)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.move_to(0, 27)
    ctx.line_to(0, 31)
    ctx.move_to(-7, 33)
    ctx.curve_to(-4, 35, -1, 34, 0, 31)
    ctx.curve_to(1, 34, 4, 35, 7, 33)
    ctx.stroke()
    s.flush()
    rgba = surface_to_rgba(s)
    store("headF", rgba, g, dict(eyeL=[-FE, -6], eyeR=[FE, -6], nose=[0, 22], mouth=[0, 33]))
    return rgba, g


def make_eye_front(state):
    """left eye (viewer's left) of the front face; mirror for the right."""
    ex, ey = -FE, -6
    g = part_grid(ex - 22, ey - 22, ex + 22, ey + 22)
    s, ctx = new_surface(g.W, g.H)
    ctx.translate(g.ox, g.oy)
    ctx.scale(S, S)
    r = 10.5
    if state != "closed":
        ctx.save()
        ctx.translate(ex, ey)
        grd = cairo.RadialGradient(-3, -3.5, 1, 0, 0, r)
        grd.add_color_stop_rgba(0, 0.20, 0.14, 0.12, 1)
        grd.add_color_stop_rgba(0.55, 0.06, 0.04, 0.04, 1)
        grd.add_color_stop_rgba(1, 0.02, 0.01, 0.01, 1)
        ctx.set_source(grd)
        ctx.arc(0, 0, r, 0, 2 * math.pi)
        ctx.fill()
        ctx.set_source_rgba(1, 1, 1, 0.88)
        ctx.save()
        ctx.translate(-3.2, -4.0)
        ctx.scale(1, 0.8)
        ctx.arc(0, 0, 2.8, 0, 2 * math.pi)
        ctx.fill()
        ctx.restore()
        ctx.set_source_rgba(1, 1, 1, 0.35)
        ctx.arc(3.5, 3.8, 1.3, 0, 2 * math.pi)
        ctx.fill()
        ctx.restore()
    s.flush()
    eye = surface_to_rgba(s)
    er = np.sqrt((g.X - ex) ** 2 + (g.Y - ey) ** 2)
    ring = er - 19
    hole = er - (r + 0.8)
    if state == "open":
        lid = smax(ring, -hole, 1.0)
    elif state == "half":
        cut = smax(hole, (ey + 1.0 - g.Y), 1.0)
        lid = smax(ring, -cut, 1.0)
    else:
        lid = ring

    def col(C):
        X, Y = C["X"], C["Y"]
        b = mix(GOLD_L, GOLD, smoothstep(0, -50, Y))
        b = mix(b, GOLD_L * 1.08, smoothstep(19, 14, er) * smoothstep(9, 13, er) * 0.5)
        return b

    def flow(X, Y):
        exx, eyy = X - ex, Y - ey
        rr = np.sqrt(exx * exx + eyy * eyy) + 1e-6
        return eyy / rr, -exx / rr

    def shade(C):
        k = 0.22 if state == "open" else 0.07
        return 1 - k * smoothstep(20, 11, er)

    fur, C = fur_part(g, lid, col, flow, density=2.4, length=4.0, width=0.40,
                      round_r=8, seed=59, clump=0.25, extra_shade=shade, edge_out=0.0,
                      undercoat_shrink=0.0, light=LIGHT)
    fur[..., 3] *= smoothstep(19, 15, er) if state == "open" else smoothstep(15.5, 11.8, er)
    out = over(eye, fur)
    if state != "open":
        s2 = rgba_to_surface(out)
        c2 = cairo.Context(s2)
        c2.translate(g.ox, g.oy)
        c2.scale(S, S)
        c2.set_source_rgba(0.25, 0.16, 0.12, 0.75)
        c2.set_line_width(1.4)
        c2.set_line_cap(cairo.LINE_CAP_ROUND)
        yy = ey + (1.0 if state == "half" else 2.0)
        k = 3 if state == "closed" else 0.5
        c2.move_to(ex - 9.5, yy - 1)
        c2.curve_to(ex - 4, yy + k, ex + 4, yy + k, ex + 9.5, yy - 1)
        c2.stroke()
        s2.flush()
        out = surface_to_rgba(s2)
    store(f"eyeF_{state}", out, g)


def make_pouch_front():
    """viewer-left cheek pouch bulge for the front face (max size)."""
    cx, cy = -62, 22
    rx, ry = 44, 42
    g = part_grid(cx - rx - 12, cy - ry - 12, cx + rx + 12, cy + ry + 12)
    sdf = sd_ellipse(g.X, g.Y, cx, cy, rx, ry, 0.15)

    def col(C):
        X, Y = C["X"], C["Y"]
        n1 = noise(X.shape, 9 * S, 501, 2)
        b = mix(GOLD_L, GOLD, smoothstep(10, -30, Y + n1 * 6))
        b = mix(b, CREAM_W, smoothstep(0, 30, Y + n1 * 6) * smoothstep(-110, -40, X))
        fl = smoothstep(0, -12, sd_ellipse(X, Y, -92, 18, 14, 30, 0.2) + n1 * 5)
        b = mix(b, FLASH, fl * 0.3)
        b = mix(b, CREAM_W, smoothstep(-40, -20, X + n1 * 5) * 0.6)
        return b

    def flow(X, Y):
        return X - (cx + rx), (Y - cy)

    rgba, C = fur_part(g, sdf, col, flow, density=2.2, length=5.0, width=0.42,
                       round_r=40, seed=61, clump=0.35, edge_out=0.3, curl=0.1,
                       guard=0.01, light=LIGHT)
    store("pouchF", rgba, g, dict(pivot=[-30, 26], center=[cx, cy]))


def make_mouth_open():
    g = part_grid(-20, 24, 20, 62)
    s, ctx = new_surface(g.W, g.H)
    ctx.translate(g.ox, g.oy)
    ctx.scale(S, S)
    cy = 43

    def oval(rx, ry, y=cy):
        ctx.save()
        ctx.translate(0, y)
        ctx.scale(rx, ry)
        ctx.arc(0, 0, 1, 0, 2 * math.pi)
        ctx.restore()

    # soft fur shadow around the opening
    grd = cairo.RadialGradient(0, cy, 6, 0, cy, 16)
    grd.add_color_stop_rgba(0, 0.4, 0.25, 0.2, 0.35)
    grd.add_color_stop_rgba(1, 0.4, 0.25, 0.2, 0.0)
    ctx.set_source(grd)
    oval(16, 16)
    ctx.fill()
    grd = cairo.RadialGradient(0, cy - 3, 1, 0, cy, 12)
    grd.add_color_stop_rgba(0, 0.42, 0.12, 0.16, 1)
    grd.add_color_stop_rgba(0.75, 0.62, 0.24, 0.28, 1)
    grd.add_color_stop_rgba(1, 0.80, 0.46, 0.48, 1)
    ctx.set_source(grd)
    oval(9.5, 11.5)
    ctx.fill()
    # tongue
    grd = cairo.RadialGradient(0, cy + 5, 1, 0, cy + 7, 8)
    grd.add_color_stop_rgba(0, 0.99, 0.66, 0.70, 1)
    grd.add_color_stop_rgba(1, 0.86, 0.46, 0.52, 1)
    ctx.set_source(grd)
    oval(7, 4.2, cy + 6.5)
    ctx.fill()
    # slender incisors (pale yellow like real hamster teeth)
    def tooth(x, y0, y1):
        w = 1.35
        ctx.new_path()
        top, bot = min(y0, y1), max(y0, y1)
        ctx.move_to(x - w, top)
        ctx.line_to(x + w, top)
        ctx.line_to(x + w, bot - (0.8 if y1 > y0 else 0))
        ctx.curve_to(x + w, bot, x - w, bot, x - w, bot - (0.8 if y1 > y0 else 0))
        ctx.close_path()
        grd = cairo.LinearGradient(x - w, 0, x + w, 0)
        grd.add_color_stop_rgba(0, 0.93, 0.85, 0.62, 1)
        grd.add_color_stop_rgba(0.5, 1.0, 0.97, 0.86, 1)
        grd.add_color_stop_rgba(1, 0.90, 0.80, 0.58, 1)
        ctx.set_source(grd)
        ctx.fill()
    tooth(-1.45, cy - 11.5, cy - 5.5)
    tooth(1.45, cy - 11.5, cy - 5.5)
    # lip rim
    ctx.set_source_rgba(0.86, 0.58, 0.58, 1)
    ctx.set_line_width(1.2)
    oval(9.5, 11.5)
    ctx.stroke()
    s.flush()
    store("mouth", surface_to_rgba(s), g)


# =================================================================== sleeping ball
def make_sleep():
    g = part_grid(-120, -150, 120, 10)
    X, Y = g.X, g.Y
    body = sd_ellipse(X, Y, 8, -66, 102, 68)
    body = smin(body, sd_ellipse(X, Y, -60, -50, 50, 46), 20)
    body = smax(body, Y + 4, 10)
    hx, hy = -58, -62  # tucked head (face down-left, eye closed)

    def col(C):
        X, Y = C["X"], C["Y"]
        n1 = noise(X.shape, 10 * S, 601, 2)
        b = mix(GOLD_L, GOLD, smoothstep(-40, -110, Y + n1 * 8))
        b = mix(b, GOLD_D, smoothstep(-110, -135, Y + n1 * 10) * 0.7)
        b = mix(b, CREAM, smoothstep(-26, -10, Y + n1 * 6))
        # face region
        ck = smoothstep(2, -12, sd_ellipse(X, Y, -78, -36, 26, 14, 0.4) + n1 * 4)
        b = mix(b, CREAM_W, ck)
        fl = smoothstep(0, -12, sd_ellipse(X, Y, -40, -38, 14, 20, -0.4) + n1 * 4)
        b = mix(b, FLASH, fl * 0.7)
        return b

    def flow(X, Y):
        dx = X + 100
        dy = (Y + 30) * 0.7
        # spiral around the ball
        return dx + 0.2 * (Y + 66), dy - 0.1 * (X - 8)

    def shade(C):
        return 1 - 0.3 * smoothstep(-22, 0, C["Y"])

    rgba, C = fur_part(g, body, col, flow, density=1.0, length=7.5, width=0.55,
                       round_r=60, seed=71, clump=0.45, extra_shade=shade, edge_out=0.5)
    # closed eye + ear + nose tip + tucked paw
    s = rgba_to_surface(rgba)
    ctx = cairo.Context(s)
    ctx.translate(g.ox, g.oy)
    ctx.scale(S, S)
    ctx.set_source_rgba(0.25, 0.16, 0.12, 0.8)
    ctx.set_line_width(1.6)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.move_to(-84, -66)
    ctx.curve_to(-79, -61, -72, -61, -67, -65)
    ctx.stroke()
    # nose
    ctx.save()
    ctx.translate(-104, -30)
    ctx.scale(1.0, 0.8)
    grd = cairo.RadialGradient(-1, -1.5, 0.5, 0, 0, 6)
    grd.add_color_stop_rgba(0, 1.0, 0.82, 0.84, 1)
    grd.add_color_stop_rgba(0.7, *PINK, 1)
    grd.add_color_stop_rgba(1, *PINK_D, 0)
    ctx.set_source(grd)
    ctx.arc(0, 0, 6, 0, 2 * math.pi)
    ctx.fill()
    ctx.restore()
    # tucked front paw
    ctx.save()
    ctx.translate(-88, -12)
    ctx.scale(8, 4.5)
    grd = cairo.RadialGradient(-0.3, -0.4, 0.05, 0, 0, 1)
    grd.add_color_stop_rgba(0, 1, 0.8, 0.8, 1)
    grd.add_color_stop_rgba(1, *PINK_D, 1)
    ctx.set_source(grd)
    ctx.arc(0, 0, 1, 0, 2 * math.pi)
    ctx.fill()
    ctx.restore()
    s.flush()
    rgba = surface_to_rgba(s)
    store("sleep", rgba, g, dict(earPivot=[-46, -104], whisker=[-104, -30]))


def preview():
    """compose a full side hamster for a quick visual check."""
    from PIL import Image
    W, H = 900, 520
    canvas = Image.new("RGBA", (W, H), (214, 200, 178, 255))
    ox, oy = 560, 400

    def put(name, flip=False, scale=1.0, at=None):
        m = MAN[name]
        im = Image.open(os.path.join(OUT, f"ham_{name}.png"))
        if scale != 1.0:
            im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
        x = ox + m["x"] * S * 1.0
        y = oy + m["y"] * S
        if at:
            x, y = at
        canvas.alpha_composite(im, (int(x), int(y)))

    put("ear_far")
    put("paw_far")
    put("foot_far")
    put("paw_near")
    put("foot_near")
    put("body")
    put("head")
    put("eye_open")
    put("ear_near")
    canvas.save(os.path.join(os.path.dirname(__file__), "..", "shots", "gen_hamster_preview.png"))


if __name__ == "__main__":
    which = sys.argv[1:] or ["all"]
    mp = os.path.join(OUT, "ham.json")
    if os.path.exists(mp):
        MAN.update(json.load(open(mp)))
    allp = "all" in which
    if allp or "body" in which:
        make_body()
    if allp or "head" in which:
        make_head()
    if allp or "eye" in which:
        for st in ("open", "half", "closed"):
            make_eye(st)
    if allp or "ear" in which:
        make_ear("ear_near", -90, -138, 15, 17.5, -0.35)
        make_ear("ear_far", -60, -142, 14, 17, 0.2, darker=0.8)
    if allp or "pouch" in which:
        make_pouch()
    if allp or "paw" in which:
        make_paw("paw_near", -88, -3, "front")
        make_paw("paw_far", -62, -5, "front")
        make_paw("foot_near", 62, -3, "hind")
        make_paw("foot_far", 86, -5, "hind")
    if allp or "front" in which:
        make_head_front()
        for st in ("open", "half", "closed"):
            make_eye_front(st)
        make_pouch_front()
        make_mouth_open()
    if "sleep" in which:
        make_sleep()
    json.dump(MAN, open(mp, "w"), indent=1)
    preview()
