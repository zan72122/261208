"""Roborovski hamster: articulated SDF model (units: cm).

World axes: x = forward (toward the nose), y = up, z = toward the viewer.
A pose is built from two frames (body / head).  Each primitive is defined in
one of those frames and carries a material and a smooth-union radius.
"""
import math
import numpy as np

# materials
M_BODY, M_HEAD, M_EYE, M_NOSE, M_EAR, M_PAW, M_TAIL = range(7)
# primitive types
T_ELL, T_CAP, T_EAR = 0, 1, 2


def rx(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], float)


def ry(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], float)


def rz(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], float)


class Frame:
    def __init__(self, origin, rot):
        self.o = np.asarray(origin, float)
        self.r = np.asarray(rot, float)

    def pt(self, p):
        return self.o + self.r @ np.asarray(p, float)

    def child(self, p, rot):
        return Frame(self.pt(p), self.r @ rot)


class Prim:
    def __init__(self, typ, mat, frame_id, k, c=None, rot=None, rad=None,
                 a=None, b=None, r=None, name=""):
        self.typ, self.mat, self.frame_id, self.k = typ, mat, frame_id, k
        self.c = None if c is None else np.asarray(c, float)
        self.rot = np.eye(3) if rot is None else np.asarray(rot, float)
        self.rad = None if rad is None else np.asarray(rad, float)
        self.a = None if a is None else np.asarray(a, float)
        self.b = None if b is None else np.asarray(b, float)
        self.r = r
        self.name = name


DEFAULT = dict(
    # body frame
    bx=0.0, by=1.32, bpitch=0.0,
    flex=0.0,          # + gathered (chest & rump closer, back arched)
    stretch=1.0,       # body length factor
    squash=1.0,        # body height factor (breathing / loaf)
    widen=1.0,
    upright=0.0,       # 0 quadruped .. 1 standing on hind legs (handled by bpitch/by)
    # head relative to chest
    hpitch=0.0, hyaw=0.0, hroll=0.0, hfwd=0.0, hup=0.0,
    eye=1.0,           # eyelid opening 0..1
    ear_back=0.0,
    cheek=0.0,         # cheek pouch fill 0..1
    mouth=0.0,
    # legs: angles (rad) of the leg relative to vertical, + = forward
    flL=0.0, flR=0.0, fbL=0.0, fbR=0.0,      # front leg swing / elbow bend
    fliftL=0.0, fliftR=0.0,
    hlL=0.0, hlR=0.0, hliftL=0.0, hliftR=0.0,
    paws_up=0.0,       # front paws raised to chest/face (grooming / eating)
    paw_face=0.0,      # how close to the face
    paw_spread=0.0,
    tail=0.0,
    hidden_legs=False,
)


def build(pose):
    P = dict(DEFAULT)
    P.update(pose)
    prims = []
    st, sq, wd = P['stretch'], P['squash'], P['widen']
    fx = P['flex']

    body = Frame((P['bx'], P['by'], 0.0), rz(P['bpitch']))
    # --- trunk -------------------------------------------------------------
    k_body = 0.42
    prims.append(Prim(T_ELL, M_BODY, 0, k_body, c=(0.0, 0.0, 0), rad=(1.70 * st, 1.40 * sq, 1.50 * wd), name='trunk'))
    chest_c = np.array([(0.85 - 0.25 * fx) * st, -0.02 + 0.10 * fx, 0])
    rump_c = np.array([(-0.88 + 0.28 * fx) * st, 0.0 + 0.22 * fx, 0])
    prims.append(Prim(T_ELL, M_BODY, 0, k_body, c=chest_c, rot=rz(0.10 + 0.25 * fx), rad=(1.18, 1.20 * sq, 1.26 * wd), name='chest'))
    prims.append(Prim(T_ELL, M_BODY, 0, k_body, c=rump_c, rot=rz(-0.15 - 0.45 * fx), rad=(1.35, 1.36 * sq, 1.52 * wd), name='rump'))
    # belly fluff
    prims.append(Prim(T_ELL, M_BODY, 0, 0.35, c=(0.1 * st, -0.55 * sq, 0), rad=(1.35 * st, 0.75 * sq, 1.22 * wd), name='belly'))

    # --- head --------------------------------------------------------------
    neck = body.pt(chest_c + np.array([0.70 + P['hfwd'], 0.58 + P['hup'], 0]))
    head = Frame(neck, body.r @ rz(P['hpitch']) @ ry(P['hyaw']) @ rx(P['hroll']))
    k_head = 0.30
    prims.append(Prim(T_ELL, M_HEAD, 1, 0.45, c=(0.15, 0.0, 0), rad=(1.22, 1.10, 1.16), name='skull'))
    prims.append(Prim(T_ELL, M_HEAD, 1, k_head, c=(0.92, -0.30, 0), rot=rz(-0.25), rad=(0.66, 0.55, 0.62), name='muzzle'))
    ck = P['cheek']
    for s in (-1, 1):
        prims.append(Prim(T_ELL, M_HEAD, 1, 0.32, c=(0.45 - 0.05 * ck, -0.42 - 0.12 * ck, s * (0.55 + 0.22 * ck)),
                          rad=(0.72 + 0.25 * ck, 0.62 + 0.22 * ck, 0.58 + 0.30 * ck), name='cheek'))
    # nose
    prims.append(Prim(T_ELL, M_NOSE, 1, 0.06, c=(1.48, -0.20, 0), rad=(0.15, 0.13, 0.18), name='nose'))
    # mouth / chin
    prims.append(Prim(T_ELL, M_HEAD, 1, 0.20, c=(0.98, -0.72 - 0.10 * P['mouth'], 0), rad=(0.40, 0.26, 0.38), name='chin'))
    # eyes
    eo = P['eye']
    for s in (-1, 1):
        prims.append(Prim(T_ELL, M_EYE, 1, 0.05, c=(0.62, 0.22, s * 0.76), rot=ry(-s * 0.55),
                          rad=(0.34, 0.33, 0.24 * (0.35 + 0.65 * eo)), name='eye'))
    # ears (cupped discs)
    eb = P['ear_back']
    for s in (-1, 1):
        rot = rz(0.30 + 0.7 * eb) @ rx(s * (0.50 + 0.25 * eb)) @ ry(s * 0.55)
        prims.append(Prim(T_ELL, M_EAR, 1, 0.12, c=(-0.05 - 0.18 * eb, 0.95 - 0.18 * eb, s * 0.60), rot=rot,
                          rad=(0.11, 0.40, 0.37), name='ear'))

    # --- legs ---------------------------------------------------------------
    up = P['paws_up']
    for s, side in ((1, 'L'), (-1, 'R')):
        # front legs: shoulder in body frame
        sh = chest_c + np.array([0.25 + 0.25 * up, -0.55 - 0.35 * up, s * (0.62 - 0.12 * up)])
        if up > 0:
            # raised paws: held in front of chest / to the face
            pf = P['paw_face']
            tgt = chest_c + np.array([0.55 + 0.75 * pf, -1.30 + 0.55 * pf, s * (0.36 + P['paw_spread'])])
            ground_tgt = body.r.T @ (np.array([body.o[0] + (chest_c[0] + 0.45), 0.10, s * 0.55]) - body.o)
            tgt = ground_tgt * (1 - up) + tgt * up
            a_w, b_w = body.pt(sh), body.pt(tgt)
        else:
            sw = P['fl' + side]
            lift = P['flift' + side]
            # paw on ground in world space
            sh_w = body.pt(sh)
            foot = np.array([sh_w[0] + 0.25 + 1.0 * math.sin(sw), 0.10 + lift, s * 0.55])
            a_w, b_w = sh_w, foot
        mid = (a_w + b_w) / 2 + np.array([-0.10, 0, 0])
        prims.append(Prim(T_CAP, M_PAW, 2, 0.20, a=a_w, b=mid, r=0.24, name='uarm'))
        prims.append(Prim(T_CAP, M_PAW, 2, 0.12, a=mid, b=b_w, r=0.15, name='farm'))
        prims.append(Prim(T_ELL, M_PAW, 2, 0.08, c=b_w + np.array([0.10, -0.02, 0]), rot=rz(-0.2 if up else 0.0),
                          rad=(0.22, 0.09, 0.16), name='fpaw'))

        # hind legs
        hip = rump_c + np.array([0.15, -0.45, s * 0.80])
        hip_w = body.pt(hip)
        sw = P['hl' + side]
        lift = P['hlift' + side]
        heel = np.array([hip_w[0] - 0.25 + 1.2 * math.sin(sw), 0.14 + lift, s * 0.80])
        toe = heel + np.array([0.72 * math.cos(0.15 * sw), -0.04, 0])
        if P['upright'] > 0.5:
            heel = np.array([hip_w[0] - 0.15, 0.12, s * 0.82])
            toe = heel + np.array([0.80, -0.02, 0])
        prims.append(Prim(T_CAP, M_PAW, 2, 0.25, a=hip_w, b=heel + np.array([0, 0.08, 0]), r=0.32, name='thigh'))
        prims.append(Prim(T_ELL, M_PAW, 2, 0.10, c=(heel + toe) / 2, rot=rz(0.06), rad=(0.46, 0.11, 0.20), name='hfoot'))

    # tail
    prims.append(Prim(T_ELL, M_TAIL, 0, 0.15, c=rump_c + np.array([-1.30, -0.25 + 0.2 * P['tail'], 0]), rot=rz(0.5),
                      rad=(0.24, 0.16, 0.17), name='tail'))

    frames = [body, head, Frame((0, 0, 0), np.eye(3))]
    # resolve to world
    out = []
    for p in prims:
        f = frames[p.frame_id]
        q = Prim(p.typ, p.mat, p.frame_id, p.k, name=p.name)
        if p.typ in (T_ELL, T_EAR):
            if p.frame_id == 2:
                q.c, q.rot = p.c, p.rot
            else:
                q.c, q.rot = f.pt(p.c), f.r @ p.rot
            q.rad = p.rad
        else:
            q.a, q.b, q.r = p.a, p.b, p.r
        out.append(q)
    return out, frames, P
