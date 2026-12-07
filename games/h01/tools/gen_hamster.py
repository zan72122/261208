"""Generate all hamster sprite layers + manifest.

python3 gen_hamster.py [outdir] [--preview]
"""
import json
import os
import sys
import time
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from hamster import *
from furlib import Render

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets', 'ham')
PREVIEW = '--preview' in sys.argv
ONLY = [a for a in sys.argv[1:] if not a.startswith('--')]

M = head_xform()
PIVOT_L = np.array([-1.45, -0.75, 0.0])          # neck pivot, head-local
PIVOT_STAND = M @ PIVOT_L + HEAD_POS_STAND           # model space (stand)
CHEEKS = [round(i * 0.125, 3) for i in range(17)]     # pouch fullness levels (sprite per level)


def to_head_local(Pm, head_pos=HEAD_POS_STAND):
    return (Pm - head_pos) @ M


def head_fur(R):
    Ph = to_head_local(R.P)
    nose = NOSE_C + np.array([0.45, 0, 0])
    f = normalize(Ph - nose) + np.array([0, -0.22, 0])
    # neck region flows like the body
    t = smoothstep(-0.6, -2.4, Ph[:, 0])
    f = normalize(f * (1 - t[:, None]) + np.array([-1.0, -0.3, 0]) * t[:, None])
    flow = f @ M.T
    muz = smoothstep(1.2, 3.2, Ph[:, 0])
    length = 0.27 - 0.15 * muz
    length = length * (1 - t) + 0.4 * t
    # --- stretched pouch -------------------------------------------------
    # The skin of a full pouch is pulled tight: the same hairs spread over a
    # much larger area (thinner coat, partings between combed tufts), they are
    # dragged back from the pouch opening at the mouth corner and lie flat.
    st = pouch_stretch(R.cheek)
    w = R.weight(pouch_names(R), 0.3)
    s = w * st
    root = np.array([1.75, -0.95, 0.75])                 # pouch opening, behind the mouth corner
    rad = Ph - root
    rad[:, 0] = np.minimum(rad[:, 0], -0.25)             # always combed backwards
    rad = normalize(rad) + np.array([0, -0.12, 0])
    f_local = normalize(f * (1 - s[:, None]) + normalize(rad) * s[:, None])
    # strongly pulled fur is also more orderly (longer flow vector = less jitter)
    flow = (f_local * (1 + 2.2 * s)[:, None]) @ M.T
    length = length * (1 - 0.42 * s)
    # partings: tufts separate along lines fanning out from the opening
    az = np.arctan2(rad[:, 1], rad[:, 2] + 0.35) + 0.25 * np.sin(Ph[:, 0] * 2.3)
    part = 0.5 + 0.5 * np.cos(az * 15)
    density = (1 - 0.55 * s) * (1 - 0.6 * s * part ** 3)
    # seeds bulging under the skin stretch it the most
    seeds = [n for n in R.names if n.startswith('pseed')]
    if seeds:
        density = density * (1 - 0.35 * R.weight(seeds, 0.14) * st)
    lift = 22 - 15 * s
    return length, density, flow, {'lift': lift, 'salpha': 1 - 0.25 * s}


def pouch_skin(R, mat, base, shade):
    """pinkish skin glimpsed through the thinned coat of a stretched pouch."""
    st = pouch_stretch(R.cheek)
    if st <= 0:
        return base, shade
    w = R.weight(pouch_names(R), 0.3) * st
    skin = skin_shade(R.N, R.AO, rgb('f2c6b8'), spec=0.12) * 1.06
    a = (0.55 * w)[:, None]
    base = base * (1 - a) + skin * a
    return base, shade


def head_colour(R):
    Ph = to_head_local(R.P)
    ch = head_color(Ph, R.N, R)
    cb = body_color(R.P, R.N)
    t = smoothstep(-0.4, -2.2, Ph[:, 0]) * (1 - R.weight(pouch_names(R), 0.3))
    return ch * (1 - t[:, None]) + cb * t[:, None]


def head_alpha(R):
    Ph = to_head_local(R.P)
    return smoothstep(-3.3, -1.6, Ph[:, 0])


def bounds_of(prims, pad=0.7):
    lo = np.array([1e9, 1e9])
    hi = -lo
    for p in prims:
        if p.op != OP_UNION:
            continue
        r = p.r.max() + p.k
        lo = np.minimum(lo, p.c[:2] - r)
        hi = np.maximum(hi, p.c[:2] + r)
    return (lo[0] - pad, lo[1] - pad, hi[0] + pad, hi[1] + pad)


manifest = {'ppu': PPU, 'layers': {}, 'anchors': {}}


def put(name, buf, bounds, origin=(0, 0), extra=None):
    info = save_layer(buf, name, bounds, OUT, extra)
    info['x'] -= origin[0]
    info['y'] -= origin[1]
    for k in ('x', 'y', 'w', 'h'):
        info[k] = round(info[k], 4)
    manifest['layers'][name] = info
    print('  ', name, info['pw'], 'x', info['ph'])


def proj_head(pt_local):
    """head-local point -> coordinates relative to the neck pivot (model units)."""
    p = M @ np.asarray(pt_local, float) + HEAD_POS_STAND - PIVOT_STAND
    return [round(float(p[0]), 4), round(float(p[1]), 4)]


# ------------------------------------------------------------------ body (stand)
def body_fur(R):
    y = R.P[:, 1]
    f = np.tile(np.array([-1.0, -0.32, 0.0]), (len(y), 1))
    f[:, 1] -= 0.7 * smoothstep(3.0, 1.0, y)
    # flanks: fur sweeps slightly down
    f[:, 1] -= 0.25 * np.abs(R.N[:, 2])
    return np.full(len(y), 0.42), np.ones(len(y)), normalize(f)


def head_in_pose(pose):
    """head prims (cheek 0, no eye/nose/ears) placed as in the given pose (model space) + transform."""
    hp = head_prims(cheek=0, with_eye=False, with_nose=False)
    if pose == 'stand':
        T = M
        t = HEAD_POS_STAND
    else:
        Rr = rotm(pitch=SIT_HEAD_ROT)
        T = Rr @ M
        t = Rr @ (HEAD_POS_STAND - PIVOT_STAND) + np.array([SIT_PIVOT[0], SIT_PIVOT[1], 0])
    return [p.transformed(T, t) for p in hp], T, t


def body_with_head(pose, body_prims, body_col, body_flow, seed):
    hprims, T, t = head_in_pose(pose)
    prims = body_prims + hprims
    hn = [p.name for p in hprims]
    bn = [p.name for p in body_prims]

    def hl(R):
        return (R.P - t) @ T

    def wts(R):
        wh = R.weight(hn, 0.5)
        wb = R.weight(bn, 0.5)
        return wh / (wh + wb + 1e-6)

    def col(R):
        R.cheek = 0.0
        w = wts(R)
        Ph = hl(R)
        ch = head_color(Ph, R.N, R)
        tt = smoothstep(-0.4, -2.2, Ph[:, 0])
        cb = body_col(R)
        ch = ch * (1 - tt[:, None]) + cb * tt[:, None]
        return cb * (1 - w[:, None]) + ch * w[:, None]

    def fur(R):
        L1, D1, F1 = body_flow(R)
        w = wts(R)
        Ph = hl(R)
        nose = NOSE_C + np.array([0.45, 0, 0])
        fh = normalize(Ph - nose) + np.array([0, -0.22, 0])
        tt = smoothstep(-0.6, -2.4, Ph[:, 0])
        fh = normalize(fh * (1 - tt[:, None]) + np.array([-1.0, -0.3, 0]) * tt[:, None]) @ T.T
        flow = normalize(F1 * (1 - w[:, None]) + fh * w[:, None])
        return L1 * (1 - w) + 0.3 * w, D1, flow

    def alpha(R):
        w = wts(R)
        return 1 - w * smoothstep(-1.2, -0.4, hl(R)[:, 0])

    b = bounds_of(body_prims)
    R, buf = render_model(prims, b, col, fur, seed=seed, alpha_fn=alpha)
    return b, buf


def gen_body_stand():
    b, buf = body_with_head('stand', body_stand_prims(), lambda R: body_color(R.P, R.N), body_fur, 11)
    put('body_stand', buf, b)


# ------------------------------------------------------------------ body (sit)
def body_sit_prims():
    P = []
    P.append(Prim('lower', (-0.45, 3.05, 0), (3.05, 3.0, 3.15), k=1.2))
    P.append(Prim('upper', (0.3, 5.55, 0), (2.45, 2.75, 2.65), rotm(pitch=-14), k=1.3))
    P.append(Prim('bellyF', (0.85, 3.6, 0), (2.25, 2.7, 2.5), k=1.0))
    P.append(Prim('haunchN', (-0.8, 1.9, 1.8), (2.35, 1.8, 1.25), k=1.0))
    P.append(Prim('haunchF', (-0.8, 1.9, -1.8), (2.35, 1.8, 1.25), k=1.0))
    P.append(Prim('base', (-0.3, 1.15, 0), (3.0, 1.15, 2.8), k=1.0))
    P.append(Prim('tail', (-3.55, 1.0, 0), (0.45, 0.3, 0.3), rotm(pitch=-40), k=0.3))
    return P


SIT_PIVOT = np.array([0.55, 7.15])      # where the head neck-pivot sits in sit pose
SIT_HEAD_ROT = 8.0                       # degrees nose-up relative to stand head


def sit_color(R):
    P, N = R.P, R.N
    x, y = P[:, 0], P[:, 1]
    col = GOLD[None] * np.ones((len(x), 1))
    col = col + (GOLD_LIGHT - col) * (0.6 * smoothstep(0.0, 0.9, N[:, 0]))[:, None]
    back = smoothstep(-0.2, -0.9, N[:, 0]) * smoothstep(2.0, 6.5, y)
    col = col + (GOLD_DARK - col) * (0.6 * back)[:, None]
    belly = smoothstep(0.3, 0.8, N[:, 0]) * smoothstep(1.0, 2.2, y)
    belly = np.maximum(belly, smoothstep(-0.3, -0.7, N[:, 1]))
    belly = np.maximum(belly, smoothstep(0.9, 1.8, x) * smoothstep(1.4, 2.6, y))
    col = col + (CREAM - col) * belly[:, None]
    fl = np.exp(-((y - 6.4) / 0.6) ** 2 - ((N[:, 0] - 0.2) / 0.3) ** 2) * (np.abs(P[:, 2]) > 0.8)
    col = col + (FLASH - col) * (0.5 * fl)[:, None]
    return col


def sit_fur(R):
    y = R.P[:, 1]
    f = np.tile(np.array([-0.35, -1.0, 0.0]), (len(y), 1))
    return np.full(len(y), 0.4), np.ones(len(y)), normalize(f)


def gen_body_sit():
    b, buf = body_with_head('sit', body_sit_prims(), sit_color, sit_fur, 12)
    put('body_sit', buf, b)


# ------------------------------------------------------------------ head
def gen_heads():
    for i, c in enumerate(CHEEKS):
        hp = head_prims(cheek=c, with_eye=True, with_nose=False)
        prims = [p.transformed(M, HEAD_POS_STAND) for p in hp]
        b = bounds_of(prims, pad=0.6)
        R, buf = render_model(prims, b, head_colour, head_fur, seed=20, alpha_fn=head_alpha, cheek=c,
                              post_fn=pouch_skin)
        put('head_%d' % i, buf, b, origin=PIVOT_STAND)
    manifest['cheeks'] = CHEEKS


def gen_lids():
    ec = M @ EYE_C + HEAD_POS_STAND
    rx, ry = 0.78, 0.74
    for j, lid in enumerate([0.4, 0.7, 1.0]):
        hp = head_prims(cheek=0, with_eye=True, with_nose=False, lid=lid)
        prims = [p.transformed(M, HEAD_POS_STAND) for p in hp]
        b = (ec[0] - 1.1, ec[1] - 1.1, ec[0] + 1.1, ec[1] + 1.1)

        def amask(R):
            d = ((R.P[:, 0] - ec[0]) / rx) ** 2 + ((R.P[:, 1] - ec[1]) / ry) ** 2
            return smoothstep(1.0, 0.6, d)

        def lid_post(R, mat, base, shade, lid=lid):
            # closed eye: a dark lash line along the lid's lower edge
            if lid >= 0.99:
                d = (R.P[:, 1] - (ec[1] - 0.08 - 0.12 * ((R.P[:, 0] - ec[0]) / 0.6) ** 2))
                line = np.exp(-(d / 0.05) ** 2) * (np.abs(R.P[:, 0] - ec[0]) < 0.55)
                base = base * (1 - 0.8 * line[:, None])
                shade = shade * (1 - 0.8 * line[:, None])
            return base, shade
        R, buf = render_model(prims, b, head_colour, head_fur, seed=30 + j, alpha_fn=amask, cheek=0.0,
                              post_fn=lid_post)
        put('lid_%d' % j, buf, b, origin=PIVOT_STAND)


def gen_nose():
    p = [q for q in head_prims(with_nose=True) if q.name == 'nose'][0].transformed(M, HEAD_POS_STAND)
    b = bounds_of([p], pad=0.25)
    R, buf = render_model([p], b, lambda R: np.tile(SKIN, (len(R.P), 1)), lambda R: (np.zeros(len(R.P)), np.zeros(len(R.P)), R.N), seed=3)
    put('nose', buf, b, origin=PIVOT_STAND)


def ear_colour(R):
    return np.tile(rgb('b07a52'), (len(R.P), 1))


def gen_ears():
    for side, name in ((1, 'ear_n'), (-1, 'ear_f')):
        ep = ear_prims(side)
        prims = [p.transformed(M, HEAD_POS_STAND) for p in ep]
        b = bounds_of(prims, pad=0.4)
        Rm = rotm(yaw=68 * side, roll=-18 * side)
        cL = np.array([-0.75, 2.55, 1.3 * side])

        def amask(R):
            Ph = to_head_local(R.P)
            q = (Ph - cL) @ Rm
            return smoothstep(-0.92, -0.55, q[:, 1])

        def efur(R):
            Ph = to_head_local(R.P)
            f = (np.array([0, 1.0, 0]) @ Rm.T)
            flow = np.tile(M @ f, (len(Ph), 1))
            return np.full(len(Ph), 0.08), np.ones(len(Ph)), flow
        R, buf = render_model(prims, b, ear_colour, efur, seed=40 + side, alpha_fn=amask)
        base = M @ (cL + Rm @ np.array([0, -0.75, 0])) + HEAD_POS_STAND - PIVOT_STAND
        put(name, buf, b, origin=PIVOT_STAND, extra={'px': round(float(base[0]), 4), 'py': round(float(base[1]), 4)})


# ------------------------------------------------------------------ feet & hands
def limb_colour(R):
    t = smoothstep(-0.9, -0.1, R.P[:, 1])
    return CREAM_WARM[None] * (1 - t[:, None]) + rgb('d9a56c')[None] * t[:, None]


def limb_fur(R):
    return np.full(len(R.P), 0.16), np.ones(len(R.P)), np.tile(np.array([0.1, -1.0, 0]), (len(R.P), 1))


def foot_prims(hind=False, z=0.0):
    P = []
    L = 1.62 if not hind else 1.6
    P.append(Prim('leg', (0.0, -0.55, z), (0.5, 0.85, 0.44), k=0.25))
    P.append(Prim('ankle', (0.15, -1.22, z), (0.36, 0.3, 0.32), k=0.2))
    if hind:
        P.append(Prim('sole', (0.38, -L + 0.2, z), (0.78, 0.2, 0.38), k=0.14, mat='skin'))
        toes = [(1.08, 0.2), (1.04, 0.02), (0.96, -0.17)]
    else:
        P.append(Prim('sole', (0.32, -L + 0.19, z), (0.55, 0.19, 0.32), k=0.13, mat='skin'))
        toes = [(0.84, 0.13), (0.8, -0.05), (0.72, -0.2)]
    for i, (tx, tz) in enumerate(toes):
        P.append(Prim('toe%d' % i, (tx, -L + 0.11, z + tz), (0.13, 0.1, 0.08), k=0.06, mat='skin'))
    return P


def gen_feet():
    for hind in (False, True):
        prims = foot_prims(hind)
        b = bounds_of(prims, pad=0.3)

        def amask(R):
            return smoothstep(0.05, -0.35, R.P[:, 1])
        R, buf = render_model(prims, b, limb_colour, limb_fur, seed=50 + hind, alpha_fn=amask)
        put('foot_' + ('h' if hind else 'f'), buf, b)


def hand_prims():
    P = []
    P.append(Prim('arm', (0.0, -0.45, 0), (0.42, 0.8, 0.4), rotm(pitch=-10), k=0.25))
    P.append(Prim('palm', (0.18, 0.42, 0), (0.33, 0.34, 0.24), rotm(pitch=20), k=0.12, mat='skin'))
    for i, (fx, fy, fz) in enumerate([(0.42, 0.72, 0.12), (0.26, 0.82, 0.0), (0.06, 0.78, -0.1), (0.5, 0.48, 0.18)]):
        P.append(Prim('fing%d' % i, (fx, fy, fz), (0.09, 0.17, 0.09), rotm(pitch=-25), k=0.06, mat='skin'))
    return P


def gen_hands():
    prims = hand_prims()
    b = bounds_of(prims, pad=0.3)

    def amask(R):
        return smoothstep(-1.3, -0.8, R.P[:, 1])
    R, buf = render_model(prims, b, limb_colour, limb_fur, seed=60, alpha_fn=amask)
    put('hand', buf, b)


# ------------------------------------------------------------------ anchors
def anchors():
    a = manifest['anchors']
    a['neck_stand'] = [round(float(PIVOT_STAND[0]), 4), round(float(PIVOT_STAND[1]), 4)]
    a['neck_sit'] = [float(SIT_PIVOT[0]), float(SIT_PIVOT[1])]
    a['sit_head_rot'] = SIT_HEAD_ROT
    a['eye'] = proj_head(EYE_C)
    a['eye_r'] = EYE_R[0]
    a['nose'] = proj_head(NOSE_C)
    a['mouth'] = proj_head(NOSE_C + np.array([-0.45, -0.72, 0.35]))
    # whisker roots on the snout
    a['whisk'] = [proj_head(NOSE_C + np.array([-0.55, -0.15 - 0.12 * i, 0.55])) for i in range(3)]
    cheek_c = []
    for c in CHEEKS:
        cr, cc, _ = cheek_geom(c)
        cheek_c.append(proj_head(np.array(cc) + np.array([0, 0, cr[2]])) + [round(cr[0], 3), round(cr[1], 3)])
    a['cheek'] = cheek_c
    a['feet_stand'] = {'fn': [2.2, 1.62, 1.55], 'ff': [1.9, 1.62, -1.55], 'hn': [-1.55, 1.6, 1.6], 'hf': [-1.85, 1.6, -1.6]}


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    mpath = os.path.join(OUT, 'manifest.json')
    if os.path.exists(mpath) and ONLY:
        manifest = json.load(open(mpath))
        manifest.setdefault('anchors', {})
    jobs = dict(body_stand=gen_body_stand, body_sit=gen_body_sit, heads=gen_heads, lids=gen_lids, nose=gen_nose,
                ears=gen_ears, feet=gen_feet, hands=gen_hands)
    for k, fn in jobs.items():
        if ONLY and k not in ONLY:
            continue
        t0 = time.time()
        print(k)
        fn()
        print('  %.1fs' % (time.time() - t0))
    anchors()
    json.dump(manifest, open(mpath, 'w'), indent=1)
