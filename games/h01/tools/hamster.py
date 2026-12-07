"""Golden (Syrian) hamster model + sprite layer generation.

Units: centimetres. Model space: x forward (hamster faces +x), y up,
z toward the viewer. Ground at y = 0.
"""
import json
import math
import os
import sys
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from furlib import (Prim, Render, rotm, make_strands, composite, downsample, to_image, trim,
                    smoothstep, normalize, rgb, light_fur, OP_SUB, OP_UNION)

# ------------------------------------------------------------------ palette
GOLD = rgb('c4843f')
GOLD_DARK = rgb('9a5f2a')
GOLD_LIGHT = rgb('e3ac6b')
CREAM = rgb('f4ece0')
CREAM_WARM = rgb('eedcc2')
FLASH = rgb('6e5c50')
SKIN = rgb('e9a3a0')
SKIN_DARK = rgb('c98080')
EAR_SKIN = rgb('a88074')

HEAD_YAW = -24.0     # turn the face a little toward the viewer
HEAD_PITCH = -6.0

SS = 2               # super sampling factor
PPU = 34             # final pixels per centimetre


# ------------------------------------------------------------------ geometry
EYE_C = np.array([1.12, 0.42, 1.86])
EYE_R = (0.64, 0.62, 0.56)
NOSE_C = np.array([3.42, -0.5, 0.0])


def head_prims(cheek=0.0, with_eye=True, lid=0.0, with_nose=True, ears=False):
    """Head in head-local space: origin = skull centre, x toward nose."""
    c = cheek
    P = []
    P.append(Prim('neck', (-1.75, -0.55, 0), (2.3, 2.35, 2.45), k=0.7))
    P.append(Prim('skull', (0.0, 0.0, 0), (2.55, 2.45, 2.45), k=0.7))
    P.append(Prim('brow', (0.95, 0.5, 0), (1.75, 1.5, 1.85), k=0.6))
    P.append(Prim('muzzle', (1.95, -0.5, 0), (1.45, 1.25, 1.3), rotm(pitch=-6), k=0.6))
    P.append(Prim('snout', (2.75, -0.55, 0), (0.85, 0.78, 0.8), k=0.45))
    P.append(Prim('chin', (1.55, -1.4, 0), (1.45, 0.8, 1.15), k=0.5))
    # cheek pouches: grow back, down and outward
    cr, cc, crot = cheek_geom(c)
    P.append(Prim('cheekN', cc, cr, crot, k=0.6 - 0.1 * min(c, 1)))
    P.append(Prim('cheekF', (cc[0], cc[1], -cc[2]), cr, crot, k=0.6 - 0.1 * min(c, 1)))
    # sunflower seeds packed inside the near pouch, pressing the thin skin out
    for j, (sc, sr, sR, vis) in enumerate(pouch_seeds(c)):
        if vis > 0.01:
            P.append(Prim('pseed%d' % j, sc, sr, sR, k=0.2))
    if with_nose:
        P.append(Prim('nose', tuple(NOSE_C), (0.3, 0.27, 0.38), k=0.12, mat='skin'))
    if with_eye:
        P.append(Prim('eye', tuple(EYE_C), EYE_R, rotm(yaw=-35), k=0.0, mat='eye'))
        P.append(Prim('eyeF', tuple(EYE_C * [1, 1, -1]), EYE_R, rotm(yaw=35), k=0.0, mat='eye'))
    if lid > 0:
        # an eyelid: fur shell sliding down over the eye
        P.append(Prim('lid', (EYE_C[0], EYE_C[1] + 0.78 * (1 - lid) + 0.03, EYE_C[2] + 0.05), (0.7, 0.68, 0.6), rotm(yaw=-35), k=0.05))
    if ears:
        P += ear_prims(1) + ear_prims(-1)
    return P


def cheek_geom(c):
    cr = (1.6 + 1.05 * c, 1.38 + 0.42 * c, 1.3 + 0.9 * c)
    cc = (0.45 - 0.95 * c, -1.02 - 0.36 * c, 1.12 + 0.8 * c)
    return cr, cc, rotm(pitch=-12 + 4 * c)


# Seeds inside the near pouch, given as directions on the pouch ellipsoid
# (pouch-local, z toward the viewer) and the pouch fullness at which each one
# starts to press against the skin. The same seeds keep their places at every
# fullness, so neighbouring sprite levels blend smoothly.
def _make_pouch_seeds(n=13, seed=7):
    """Scatter seeds over the side of the pouch that faces the viewer:
    irregular places and angles (never in rows, never on the outline where
    they would turn the silhouette lumpy), each showing at its own fullness."""
    rng = np.random.default_rng(seed)
    Mh = rotm(yaw=HEAD_YAW, pitch=HEAD_PITCH)
    cr, cc, crot = cheek_geom(1.2)
    pts = []
    while len(pts) < n:
        u = np.array([rng.uniform(-0.95, 0.55), rng.uniform(-0.7, 0.6), rng.uniform(0.55, 1.0)])
        u = u / np.linalg.norm(u)
        n_cam = Mh @ (crot @ normalize(u / np.array(cr)))
        if n_cam[2] < 0.72:                      # too close to the outline
            continue
        if all(np.linalg.norm(u - q[:3]) > 0.33 for q in pts):
            pts.append(np.array([*u, rng.uniform(0, 180), 0.0]))
    order = rng.permutation(n)
    for rank, i in enumerate(order):
        pts[i][4] = 0.4 + 1.35 * rank / (n - 1)
    return [tuple(float(v) for v in q) for q in pts]


SEED_R = np.array([0.64, 0.22, 0.1])      # long, wide, thin (cm)


def pouch_stretch(c):
    """0 (empty pouch) .. 1 (skin stretched to the limit)."""
    return float(smoothstep(0.1, 2.0, np.array(c)))


def pouch_seeds(c):
    """[(centre, radii, R, visibility)] in head-local space for the near pouch."""
    cr, cc, crot = cheek_geom(c)
    cr, cc = np.array(cr), np.array(cc)
    out = []
    for ux, uy, uz, spin, at in POUCH_SEEDS:
        vis = float(smoothstep(at, at + 0.35, np.array(c)))
        u = normalize(np.array([ux, uy, uz]))
        s_loc = u * cr                                  # point on the pouch surface (local)
        n_loc = normalize(u / cr)                       # outward normal there (local)
        s_w = cc + crot @ s_loc
        n_w = normalize(crot @ n_loc)
        # seed lies flat under the skin: thin axis along the normal
        ref = normalize(np.array([math.cos(math.radians(spin)), math.sin(math.radians(spin)), 0.0]))
        t = normalize(ref - n_w * (ref @ n_w))
        b = np.cross(n_w, t)
        Rm = np.stack([t, b, n_w], 1)
        h = 0.028 * vis                                 # how far it lifts the skin (barely)
        centre = s_w + n_w * (h - SEED_R[2] - 0.12 * (1 - vis))
        out.append((tuple(centre), tuple(SEED_R * (0.85 + 0.15 * vis)), Rm, vis))
    return out


def pouch_names(R):
    return [n for n in R.names if n.startswith('cheek') or n.startswith('pseed')]


def ear_prims(side=1):
    """side=+1 near ear, -1 far ear. In head-local space."""
    s = side
    R = rotm(yaw=68 * s, roll=-18 * s)
    c = np.array([-0.75, 2.55, 1.3 * s])
    P = [Prim('ear%d' % s, tuple(c), (0.82, 1.0, 0.2), R, k=0.25, mat='ear')]
    off = R @ np.array([0.0, 0.08, 0.2])
    P.append(Prim('earcup%d' % s, tuple(c + off), (0.62, 0.8, 0.14), R, k=0.08, op=OP_SUB, mat='ear'))
    return P


def head_xform():
    return rotm(yaw=HEAD_YAW, pitch=HEAD_PITCH)


# (ux, uy, uz, spin_deg, appears_at)
POUCH_SEEDS = _make_pouch_seeds()


def body_stand_prims():
    P = []
    P.append(Prim('main', (-0.6, 3.55, 0), (3.9, 3.35, 3.3), k=1.2))
    P.append(Prim('rump', (-2.3, 3.2, 0), (2.9, 3.05, 3.15), k=1.3))
    P.append(Prim('chest', (1.9, 3.05, 0), (2.5, 2.7, 2.7), k=1.2))
    P.append(Prim('belly', (-0.3, 2.0, 0), (3.7, 1.5, 2.75), k=1.0))
    P.append(Prim('haunchN', (-2.2, 2.0, 1.85), (2.05, 1.75, 1.2), k=1.1))
    P.append(Prim('haunchF', (-2.2, 2.0, -1.85), (2.05, 1.75, 1.2), k=1.1))
    P.append(Prim('shoulderN', (1.9, 1.85, 1.6), (1.35, 1.45, 1.05), k=0.8))
    P.append(Prim('shoulderF', (1.9, 1.85, -1.6), (1.35, 1.45, 1.05), k=0.8))
    P.append(Prim('tail', (-5.05, 2.55, 0), (0.5, 0.32, 0.32), rotm(pitch=-25), k=0.3))
    return P


HEAD_POS_STAND = np.array([4.1, 4.05, 0.0])


# ------------------------------------------------------------------ colouring
def body_color(Pm, N):
    x, y, z = Pm[:, 0], Pm[:, 1], Pm[:, 2]
    back = smoothstep(3.2, 6.6, y)
    col = GOLD[None] * np.ones((len(x), 1))
    col = col + (GOLD_LIGHT - GOLD)[None] * smoothstep(3.4, 1.8, y)[:, None] * 0.8
    col = col + (GOLD_DARK - col) * (back * 0.75)[:, None]
    # creamy underside rising up to the throat at the chest
    line = 1.25 + 1.5 * smoothstep(0.3, 3.8, x) - 0.2 * smoothstep(-2, -5, x)
    belly = smoothstep(0.45, -0.35, y - line)
    belly = np.maximum(belly, smoothstep(-0.25, -0.65, N[:, 1]))
    col = col + (CREAM - col) * belly[:, None]
    # dark shoulder flash continuing from the cheek
    fl = np.exp(-((x - 2.2) / 1.0) ** 2 - ((y - (line + 0.55)) / 0.5) ** 2) * (np.abs(z) > 0.8)
    col = col + (FLASH - col) * (0.55 * fl)[:, None]
    return col


def head_color(Ph, N, R):
    """Ph = head-local positions."""
    x, y, z = Ph[:, 0], Ph[:, 1], Ph[:, 2]
    n = len(x)
    col = GOLD[None] * np.ones((n, 1))
    top = smoothstep(0.2, 2.2, y)
    col = col + (GOLD_DARK - col) * (0.5 * top * smoothstep(2.6, 0.0, x) * smoothstep(-2.6, -0.6, x))[:, None]
    # lighter muzzle
    muz = smoothstep(1.2, 2.9, x)
    col = col + (rgb('e8bb85') - col) * (0.8 * muz)[:, None]
    # cream lower face / chin / under cheek
    line = -0.55 + 0.18 * x
    low = smoothstep(0.25, -0.35, y - line)
    col = col + (CREAM - col) * low[:, None]
    # cheek flash: dark crescent on the pouch, behind the white muzzle
    fl = np.exp(-((x + 0.3) / 1.0) ** 2 - ((y - (line + 0.15)) / 0.42) ** 2)
    col = col + (FLASH - col) * (0.45 * fl)[:, None]
    # pouch: coloured by its own latitude: golden top, faint flash band, cream belly
    w = R.weight(pouch_names(R), 0.3)
    cr, cc, crot = cheek_geom(R.cheek)
    v = ((Ph - np.array(cc) * np.array([1, 1, 1])) @ crot) / np.array(cr)
    vy = v[:, 1]
    pc = GOLD[None] * np.ones((n, 1))
    pc = pc + (GOLD_LIGHT - pc) * smoothstep(0.6, 0.0, vy)[:, None] * 0.7
    # the dark cheek flash thins out as the skin under it is stretched
    flash = 0.4 * (1 - 0.6 * pouch_stretch(R.cheek))
    pc = pc + (FLASH - pc) * (flash * np.exp(-((vy + 0.05) / 0.16) ** 2) * smoothstep(0.6, -0.4, v[:, 0]))[:, None]
    pc = pc + ((CREAM + CREAM_WARM) / 2 - pc) * smoothstep(-0.05, -0.38, vy)[:, None]
    # front of the pouch blends into the white muzzle
    pc = pc + (CREAM - pc) * (smoothstep(0.55, 0.95, v[:, 0]) * smoothstep(0.5, 0.0, vy))[:, None]
    wc = w * smoothstep(0.0, 0.25, R.cheek + 0.25)
    col = col * (1 - wc[:, None]) + pc * wc[:, None]
    # seeds seen faintly through the stretched skin: a cool shadow with the
    # seed's lengthwise stripes
    st = pouch_stretch(R.cheek)
    for j, (sc, sr, sR, vis) in enumerate(pouch_seeds(R.cheek)):
        name = 'pseed%d' % j
        if name not in R.names:
            continue
        ws = R.weight([name], 0.14) * vis * st
        loc = ((Ph - np.array(sc)) @ sR) / np.array(sr)
        stripe = 0.5 + 0.5 * np.cos(loc[:, 1] * math.pi * 2.6)
        tint = np.array([0.43, 0.36, 0.35]) * (0.8 + 0.35 * stripe)[:, None]
        a = (0.3 * ws * smoothstep(1.15, 0.55, np.abs(loc[:, 1]))
             * (0.45 + 0.55 * smoothstep(-0.6, 0.2, N[:, 1])))[:, None]   # fainter on the shaded underside
        col = col * (1 - a) + tint * a
    return col


# ------------------------------------------------------------------ eye
def eye_shade(N):
    """Glossy dark eye with soft window reflection."""
    V = np.array([0, 0, 1.0])
    Rf = 2 * N[:, 2:3] * N - V[None]
    base = np.array([0.035, 0.028, 0.025])
    col = np.tile(base, (len(N), 1))
    # subtle deep brown iris glow from below
    glow = np.clip(-N[:, 1] * 0.6 + 0.2, 0, 1) * np.clip(N[:, 2], 0, 1)
    col += glow[:, None] * np.array([0.09, 0.05, 0.03])
    # main window highlight (soft box up-left)
    L1 = normalize(np.array([-0.42, 0.5, 0.75]))
    h1 = smoothstep(0.955, 0.985, Rf @ L1)
    col += h1[:, None] * np.array([1.0, 0.98, 0.95]) * 0.95
    L2 = normalize(np.array([0.35, 0.25, 0.9]))
    h2 = smoothstep(0.985, 0.995, Rf @ L2)
    col += h2[:, None] * 0.6
    # broad sheen
    sheen = np.clip(Rf @ normalize(np.array([-0.2, 0.8, 0.4])), 0, 1) ** 8
    col += sheen[:, None] * np.array([0.25, 0.27, 0.3])
    fres = (1 - np.clip(N[:, 2], 0, 1)) ** 3
    col += fres[:, None] * np.array([0.05, 0.05, 0.06])
    return np.clip(col, 0, 1)


def skin_shade(N, AO, base, spec=0.25):
    L = normalize(np.array([-0.12, 0.78, 0.62]))
    ndl = np.clip((N @ L + 0.5) / 1.5, 0, 1)
    V = np.array([0, 0, 1.0])
    H = normalize(L + V)
    sp = np.clip(N @ H, 0, 1) ** 40 * spec
    col = base * (0.38 * AO + 0.75 * ndl)[:, None] + sp[:, None]
    # subsurface warmth at grazing
    fres = (1 - np.abs(N[:, 2])) ** 2
    col += fres[:, None] * np.array([0.12, 0.03, 0.03])
    return col


# ------------------------------------------------------------------ renderer helper
def render_model(prims, bounds, color_fn, fur_fn, seed=1, count_scale=1.0, ztol=0.35, base_fade=True,
                 ao_scale=0.6, cheek=0.0, alpha_fn=None, strand_kw=None, post_fn=None):
    R = Render(prims, bounds, PPU * SS, ao_scale=ao_scale)
    R.cheek = cheek
    n = len(R.P)
    mats = np.array([p.mat for p in prims])
    owner = np.argmin(np.where(np.array([p.op for p in prims])[None, :] == OP_UNION, R.D, 1e9), 1)
    mat = mats[owner]
    albedo = color_fn(R)
    shade = light_fur(R.N, R.P, R.AO, albedo)
    is_fur = mat == 'fur'
    base = shade.copy()
    if (mat == 'eye').any():
        m = mat == 'eye'
        base[m] = eye_shade(R.N[m])
    if (mat == 'skin').any():
        m = mat == 'skin'
        base[m] = skin_shade(R.N[m], R.AO[m], SKIN)
    is_ear = mat == 'ear'
    if is_ear.any():
        m = is_ear
        # translucent ear: inner surface pinker, rim greyer
        inner = smoothstep(0.3, 0.8, R.N[m, 2])
        ec = rgb('7d6152')[None] * (1 - inner[:, None]) + rgb('c79a90')[None] * inner[:, None]
        base[m] = skin_shade(R.N[m], R.AO[m], ec, spec=0.08) * 1.05
        shade[m] = base[m] * 0.9 + 0.1 * albedo[m]
    # darken the base under fur slightly (fur roots / shadowing)
    base[is_fur] *= 0.94
    alpha = np.ones(n)
    if base_fade:
        alpha[is_fur] = smoothstep(0.02, 0.35, R.N[is_fur, 2])
    amult = alpha_fn(R) if alpha_fn is not None else np.ones(n)
    alpha = alpha * amult
    if post_fn is not None:
        base, shade = post_fn(R, mat, base, shade)
    rng = np.random.default_rng(seed)
    res = fur_fn(R)
    length, density, flow = res[:3]
    extra = res[3] if len(res) > 3 else {}
    sel = is_fur.astype(float) + 0.18 * is_ear
    length = np.where(is_ear, 0.09, length)
    kw = dict(strand_kw or {})
    if 'lift' in extra:
        kw['lift_deg'] = extra['lift']
    s_amult = amult * extra['salpha'] if 'salpha' in extra else amult
    st = make_strands(R, rng, sel, albedo, shade, length, density, flow,
                      count_scale=count_scale, amult=s_amult, **kw)
    buf = composite(R, base, alpha, [st], ztol=ztol)
    return R, downsample(buf, SS)


def save_layer(buf, name, bounds, outdir, extra=None, crop=True):
    img = to_image(buf)
    x0, y0, x1, y1 = bounds
    ox, oy = 0, 0
    if crop:
        img, (ox, oy) = trim(img, pad=2)
    img.save(os.path.join(outdir, name + '.png'), optimize=True)
    # position of the image top-left in model units
    info = {'x': x0 + ox / PPU, 'y': y1 - oy / PPU, 'w': img.width / PPU, 'h': img.height / PPU,
            'pw': img.width, 'ph': img.height}
    if extra:
        info.update(extra)
    return info


if __name__ == '__main__':
    pass
