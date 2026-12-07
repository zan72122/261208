"""Fur renderer: SDF surface + hundreds of thousands of individual hair strands.

Produces an RGBA sprite (and a rim-light mask) for a pose, plus anchor points.
"""
import math
import numpy as np
from PIL import Image

from hamster_model import build, rx, ry, M_BODY, M_HEAD, M_EYE, M_NOSE, M_EAR, M_PAW, M_TAIL, T_EAR
from sdf_render import pack, march

TAU_ = 2 * math.pi
V = rx(0.22) @ ry(-0.55)          # camera: slightly from above, face turned toward the viewer
VIEW = np.array([0.0, 0.0, 1.0])
L_KEY = np.array([-0.18, 0.85, 0.50]); L_KEY /= np.linalg.norm(L_KEY)
L_FILL = np.array([0.75, 0.10, 0.55]); L_FILL /= np.linalg.norm(L_FILL)
L_RIM = np.array([0.10, 0.55, -0.83]); L_RIM /= np.linalg.norm(L_RIM)

SAND_L = np.array([0.86, 0.67, 0.45])
SAND = np.array([0.75, 0.55, 0.34])
SAND_D = np.array([0.56, 0.42, 0.29])
WHITE = np.array([0.97, 0.95, 0.91])
UNDER = np.array([0.50, 0.46, 0.44])


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def vnoise(p, scale, seed=0):
    """cheap 3D value noise (vectorized)."""
    rng = np.random.RandomState(seed)
    tbl = rng.rand(4096)
    q = p / scale
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)
    def h(ix, iy, iz):
        return tbl[(ix * 73856093 ^ iy * 19349663 ^ iz * 83492791) & 4095]
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * (f[..., 2] if dz else 1 - f[..., 2])
                out = out + w * h(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz)
    return out


def body_color(pb, P):
    x, y, z = pb[:, 0], pb[:, 1], pb[:, 2]
    u = y / (1.40 * P['squash'])
    sz = np.abs(z) / 1.5
    elev = np.arctan2(u + 0.05, sz + 0.05)
    e0 = (-0.02 + 0.32 * np.exp(-((x - 1.15) / 0.42) ** 2) + 0.20 * np.exp(-((x + 0.35) / 0.45) ** 2)
          + 0.18 * np.exp(-((x + 1.6) / 0.5) ** 2))
    e0 = e0 + (vnoise(pb, 0.35, 1) - 0.5) * 0.16
    t = smoothstep(e0 - 0.07, e0 + 0.09, elev)
    g = smoothstep(e0, e0 + 0.9, elev)
    sand = SAND_L[None] * (1 - g[:, None]) + SAND[None] * g[:, None]
    top = smoothstep(1.0, 1.45, elev)
    sand = sand * (1 - 0.10 * top[:, None]) + SAND_D[None] * 0.10 * top[:, None]
    col = WHITE[None] * (1 - t[:, None]) + sand * t[:, None]
    return col, t


def head_color(ph, P):
    x, y, z = ph[:, 0], ph[:, 1], ph[:, 2]
    az = np.abs(z)
    elev = np.arctan2(y + 0.10, az + 0.05)
    eh = 0.08 + 0.12 * smoothstep(0.75, 1.0, x) + 0.95 * smoothstep(0.95, 1.40, x)
    eh = np.where(x < -0.2, 0.08 - 0.10 * smoothstep(-0.2, -0.9, x), eh)
    eh = eh + (vnoise(ph, 0.25, 2) - 0.5) * 0.12
    t = smoothstep(eh - 0.08, eh + 0.08, elev)
    # nose bridge strip fades toward the nose
    t = t * (1 - smoothstep(1.15, 1.42, x))
    # eyebrow spots
    db = np.sqrt((x - 0.56) ** 2 + (y - 0.60) ** 2 + (az - 0.62) ** 2)
    t = t * smoothstep(0.14, 0.24, db)
    g = smoothstep(eh, eh + 0.9, elev)
    sand = SAND_L[None] * (1 - g[:, None]) + SAND[None] * g[:, None]
    col = WHITE[None] * (1 - t[:, None]) + sand * t[:, None]
    return col, t


def render(pose, px_per_cm=56, ss=3, box=(8.4, 7.2, 4.2, 0.6), seed=1, hair_density=1.0, out_scale=1):
    W_cm, H_cm, ox_cm, oy_cm = box
    S = px_per_cm * ss
    W, H = int(round(W_cm * S)), int(round(H_cm * S))
    px = 1.0 / S
    prims, frames, P = build(pose)
    typ, mat, kk, C, Ri, R, A, B = pack(prims, V)
    x0, y0 = -ox_cm, H_cm - oy_cm
    depth, nrm, pid, ao, sh = march(W, H, x0, y0, px, 6.0, typ, mat, kk, C, Ri, R, A, B, L_KEY, L_KEY)
    hit = pid >= 0
    jj, ii = np.nonzero(hit)
    N = len(jj)
    pc = np.stack([x0 + ii * px, y0 - jj * px, depth[jj, ii]], 1)       # camera space
    n = nrm[jj, ii]
    pr = pid[jj, ii]
    m = mat[pr]
    pw = pc @ V                                                           # world (V orthonormal: V^T p)
    body, head = frames[0], frames[1]
    pb = (pw - body.o) @ body.r
    ph = (pw - head.o) @ head.r

    # ---------------- base colour --------------------------------------
    col = np.zeros((N, 3))
    sandy = np.zeros(N)
    hairlen = np.zeros(N)
    flow = np.zeros((N, 3))
    bc, bt = body_color(pb, P)
    hc, htt = head_color(ph, P)
    # blend head/body by which frame is nearer
    dist_h = np.linalg.norm(ph - np.array([0.1, 0, 0]), axis=1) / 1.2
    dist_b = np.linalg.norm(pb, axis=1) / 1.6
    wh = smoothstep(-0.25, 0.25, dist_b - dist_h)
    fur = (m == M_BODY) | (m == M_HEAD) | (m == M_TAIL)
    col[fur] = (bc * (1 - wh[:, None]) + hc * wh[:, None])[fur]
    sandy[fur] = (bt * (1 - wh) + htt * wh)[fur]
    # hair length (cm)
    hl_body = 0.30 + 0.06 * smoothstep(-0.2, 1.0, pb[:, 1] / 1.4) - 0.06 * smoothstep(0.0, -1.0, pb[:, 1] / 1.4)
    dx_eye = np.minimum(np.linalg.norm(ph - np.array([0.62, 0.22, 0.74]), axis=1),
                        np.linalg.norm(ph - np.array([0.62, 0.22, -0.74]), axis=1))
    hl_head = (0.17 + 0.07 * smoothstep(0.0, -0.6, ph[:, 1])) * (1 - 0.65 * smoothstep(0.75, 1.35, ph[:, 0]))
    hl_head = hl_head * (0.25 + 0.75 * smoothstep(0.30, 0.62, dx_eye))
    hairlen[fur] = (hl_body * (1 - wh) + hl_head * wh)[fur]
    fb = np.array([-1.0, -0.38, 0.0]) @ body.r.T
    fh_top = np.array([-1.0, 0.05, 0.0]) @ head.r.T
    fh_low = np.array([-0.8, -0.6, 0.0]) @ head.r.T
    fh = np.where((ph[:, 1] < -0.1)[:, None], fh_low[None], fh_top[None])
    flow[fur] = (fb[None] * (1 - wh[:, None]) + fh * wh[:, None])[fur]

    # paws / legs: pale skin with fine white fur
    pm = m == M_PAW
    col[pm] = np.array([0.95, 0.88, 0.84])
    hairlen[pm] = 0.07
    flow[pm] = np.array([0.15, -1.0, 0.0])
    # lower part of paws a bit pinker (toes)
    toes = pm & (pw[:, 1] < 0.12)
    col[toes] = np.array([0.93, 0.76, 0.72])

    # ears
    em = m == M_EAR
    if em.any():
        le = np.zeros((N, 3))
        ln = np.zeros((N, 3))
        for k in np.unique(pr[em]):
            sel = em & (pr == k)
            Rk = Ri[k].reshape(3, 3)
            le[sel] = (pc[sel] - C[k]) @ Rk.T
            ln[sel] = n[sel] @ Rk.T
        rr = np.sqrt((le[:, 1] / R[pr, 1]) ** 2 + (le[:, 2] / R[pr, 2]) ** 2)
        inner = smoothstep(-0.2, 0.4, ln[:, 0]) * (1 - smoothstep(0.70, 0.86, rr))
        ear_out = np.array([0.66, 0.56, 0.50])
        ear_in = np.array([0.86, 0.70, 0.64])
        ear_rim = np.array([0.48, 0.40, 0.36])
        ec = ear_out[None] * (1 - inner[:, None]) + ear_in[None] * inner[:, None]
        rim = smoothstep(0.82, 0.98, rr)
        ec = ec * (1 - rim[:, None] * 0.6) + ear_rim[None] * rim[:, None] * 0.6
        col[em] = ec[em]
        hairlen[em] = 0.025
        flow[em] = (np.array([-0.3, 1.0, 0.0]) @ head.r.T)[None]

    # nose
    nm = m == M_NOSE
    col[nm] = np.array([0.88, 0.60, 0.58])
    nostr = np.zeros(N, bool)
    if nm.any():
        k = np.unique(pr[nm])[0]
        Rk = Ri[k].reshape(3, 3)
        ln_ = (pc - C[k]) @ Rk.T
        # in head-ish local coords of the nose: x forward
        for s in (-1, 1):
            d = np.sqrt(((ln_[:, 0] - 0.10) / 0.06) ** 2 + ((ln_[:, 1] + 0.03) / 0.05) ** 2 + ((ln_[:, 2] - s * 0.08) / 0.06) ** 2)
            nostr |= nm & (d < 1.0)
        col[nostr] = np.array([0.45, 0.28, 0.28])

    # eyes (with eyelids)
    eye = m == M_EYE
    eye_open = P['eye']
    lid = np.zeros(N, bool)
    if eye.any():
        for k in np.unique(pr[eye]):
            sel = eye & (pr == k)
            Rk = Ri[k].reshape(3, 3)
            le = (pc[sel] - C[k]) @ Rk.T
            v = le[:, 1] / R[k, 1]
            u = le[:, 0] / R[k, 0]
            # lids: upper comes down, lower comes up a little; slightly curved edge
            upper = 1.05 - 2.0 * (1 - eye_open) * 0.62 + 0.22 * (1 - u * u) * (1 - eye_open)
            lower = -1.05 + 2.0 * (1 - eye_open) * 0.38 - 0.12 * (1 - u * u) * (1 - eye_open)
            covered = (v > upper) | (v < lower) | (eye_open <= 0.02)
            idx = np.nonzero(sel)[0]
            lid[idx[covered]] = True
        open_eye = eye & ~lid
        margin = np.zeros(N, bool)
        # glossy black eye
        h = L_KEY + VIEW; h /= np.linalg.norm(h)
        ndh = np.clip(n @ h, 0, 1)
        ndf = np.clip(n @ (L_FILL + VIEW) / np.linalg.norm(L_FILL + VIEW), 0, 1)
        base = np.array([0.035, 0.028, 0.03]) + np.array([0.06, 0.035, 0.02]) * (smoothstep(0.2, -0.8, n[:, 1]))[:, None]
        spec = (ndh ** 900) * 3.0 + (ndh ** 60) * 0.20 + (ndf ** 200) * 0.45
        ecol = base + spec[:, None] * np.array([1.0, 0.98, 0.95])
        col[open_eye] = ecol[open_eye]
        # lid: short-furred skin, colour like surrounding head but a little darker
        col[lid] = hc[lid]
        hairlen[lid] = 0.045
        flow[lid] = fh_top
        m = m.copy()
        m[lid] = M_HEAD

    # tail
    tm = m == M_TAIL
    hairlen[tm] = 0.12

    # ------------- shading of the surface -------------------------------
    ndl = n @ L_KEY
    wrap = np.clip((ndl + 0.45) / 1.45, 0, 1)
    fill = np.clip((n @ L_FILL + 0.3) / 1.3, 0, 1)
    sky = np.clip(n[:, 1] * 0.5 + 0.5, 0, 1)
    shadow = sh[jj, ii]
    occ = ao[jj, ii]
    light = (0.32 * sky + 0.95 * wrap * (0.35 + 0.65 * shadow) + 0.22 * fill) * (0.55 + 0.45 * occ)
    is_eye = (m == M_EYE)
    shade = np.where(is_eye, 1.0, light)
    surf = col * shade[:, None]
    wind = float(P.get('wind', 0.0))
    if wind > 0:
        # wind parts the coat: the grey undercoat shows between the tufts
        uw = (0.55 * wind * sandy)[:, None]
        surf = surf * (1 - uw) + UNDER[None] * 0.85 * shade[:, None] * uw
    # wet nose highlight
    if nm.any():
        hh = L_KEY + VIEW; hh /= np.linalg.norm(hh)
        surf[nm] += ((np.clip(n @ hh, 0, 1) ** 80) * 0.6)[nm, None]
    # mouth / philtrum line
    mx, my, mz = ph[:, 0], ph[:, 1], np.abs(ph[:, 2])
    phil = (np.abs(mz) < 0.025 + 0.02 * smoothstep(-0.35, -0.55, my)) & (my < -0.28) & (my > -0.62) & (mx > 1.0)
    mouth = (np.abs(my + 0.60 + 0.25 * mz) < 0.025) & (mz < 0.30) & (mx > 0.85) & (m == M_HEAD)
    surf[(phil | mouth) & (m == M_HEAD)] *= 0.62

    # eye rim (dark skin ring right around the eye) — darken head pixels close to the eye
    near_eye = (m == M_HEAD) & (dx_eye < 0.36) & ~lid
    surf[near_eye] *= (0.55 + 0.45 * smoothstep(0.30, 0.36, dx_eye[near_eye]))[:, None]
    # closed-eye crease / lid margin (applied after the hair pass)
    crease_v = np.zeros(N)
    if 0.02 < eye_open < 0.95 and eye.any():
        for k in np.unique(pr[eye]):
            sel = eye & (pr == k)
            Rk = Ri[k].reshape(3, 3)
            le = (pc[sel] - C[k]) @ Rk.T
            v = le[:, 1] / R[k, 1]
            u = le[:, 0] / R[k, 0]
            upper = 1.05 - 2.0 * (1 - eye_open) * 0.62 + 0.05 * (1 - u * u)
            dk = np.exp(-((v - upper) / 0.09) ** 2) * smoothstep(1.0, 0.8, np.abs(u))
            idx = np.nonzero(sel)[0]
            crease_v[idx] = np.maximum(crease_v[idx], 0.75 * dk)
    if eye_open <= 0.02 and eye.any():
        crease = lid
        for k in np.unique(pr[eye]):
            sel = lid & (pr == k)
            Rk = Ri[k].reshape(3, 3)
            le = (pc[sel] - C[k]) @ Rk.T
            v = le[:, 1] / R[k, 1]
            u = le[:, 0] / R[k, 0]
            edge = -0.22 + 0.85 * eye_open - 0.16 * (1 - u * u)
            dk = np.exp(-((v - edge) / 0.075) ** 2) * smoothstep(0.98, 0.75, np.abs(u))
            idx = np.nonzero(sel)[0]
            crease_v[idx] = np.maximum(crease_v[idx], 0.85 * dk)

    img = np.zeros((H, W, 3))
    alpha = np.zeros((H, W))
    img[jj, ii] = surf
    alpha[jj, ii] = 1.0
    rimimg = np.zeros((H, W))
    facing = np.abs(n[:, 2])
    rimv = (1 - facing) ** 2.0 * np.clip(n @ L_RIM + 0.55, 0, 1.5)
    rimimg[jj, ii] = rimv * np.where(is_eye, 0.2, 1.0)

    # ---------------- hair strands --------------------------------------
    rng = np.random.RandomState(seed)
    dens = np.where(hairlen > 0.06, 0.30, 0.12) * hair_density * (9.0 / ss ** 2)
    dens = np.where(hairlen <= 0, 0, dens)
    take = rng.rand(N) < dens
    hidx = np.nonzero(take)[0]
    nh = len(hidx)
    hp = pc[hidx]
    hn = n[hidx]
    hf = flow[hidx]
    if wind > 0:
        wc = V @ np.array([-1.0, 0.05, 0.0])
        wc /= np.linalg.norm(wc)
        hf = hf * (1 - 0.8 * wind) + wc[None] * (0.8 * wind) * (np.linalg.norm(hf, axis=1)[:, None] + 0.2)
    hf = hf + rng.randn(nh, 3) * 0.18
    tng = hf - (np.sum(hf * hn, 1))[:, None] * hn
    tng /= (np.linalg.norm(tng, axis=1)[:, None] + 1e-9)
    side = 1 - np.abs(hn[:, 2])                   # silhouette hairs stick out more
    lift = np.radians(rng.uniform(10, 30, nh) + 25 * side ** 2)
    windward = np.zeros(nh)
    if wind > 0:
        windward = np.clip(-(hn @ wc), 0, 1)                  # facing the wind: pressed flat
        lee = np.clip(hn[:, 1] * 0.7 + side * 0.6, 0, 1)      # back and outline: lifted and streaming
        lift = lift * (1 - 0.6 * wind * windward) + np.radians(12) * wind * lee
    d0 = tng * np.cos(lift)[:, None] + hn * np.sin(lift)[:, None]
    grav = np.array([0, -1.0, 0]) - np.outer(hn @ np.array([0, -1.0, 0]), np.ones(3)) * hn
    lay = tng * 0.85 + hn * (0.10 + 0.25 * side)[:, None] + grav * 0.18
    lay /= np.linalg.norm(lay, axis=1)[:, None]
    Lh = hairlen[hidx] * rng.uniform(0.7, 1.25, nh)
    if wind > 0:
        Lh = Lh * (1 + 0.30 * wind * (1 - windward))
    P0 = hp
    P1 = hp + d0 * (Lh * 0.5)[:, None]
    P2 = hp + lay * (Lh * 0.95)[:, None]
    if wind > 0:
        # tufts: neighbouring hairs gather at their tips (clumps keyed to the skin, so
        # they stay the same tufts from frame to frame) and each tuft flutters
        hb, hhd, whh = pb[hidx], ph[hidx], wh[hidx]
        jit = np.stack([vnoise(hb * 1.0 + 3.1 * k, 0.5, 7 + k) for k in range(3)], 1) - 0.5
        cb = np.floor(hb / 0.25 + jit * 0.9).astype(np.int64)
        ch_ = np.floor(hhd / 0.16 + jit * 0.9).astype(np.int64)
        key_b = (cb[:, 0] * 73856093) ^ (cb[:, 1] * 19349663) ^ (cb[:, 2] * 83492791)
        key_h = (ch_[:, 0] * 73856093) ^ (ch_[:, 1] * 19349663) ^ (ch_[:, 2] * 83492791) ^ 0x5bd1e995
        key = np.where(whh > 0.5, key_h, key_b) & 0x7fffffff
        uniq, cid = np.unique(key, return_inverse=True)
        nc = len(uniq)
        cnt = np.maximum(1, np.bincount(cid, minlength=nc))[:, None]
        tipm = np.stack([np.bincount(cid, P2[:, k], nc) for k in range(3)], 1) / cnt
        midm = np.stack([np.bincount(cid, P1[:, k], nc) for k in range(3)], 1) / cnt
        nrm_c = np.stack([np.bincount(cid, hn[:, k], nc) for k in range(3)], 1) / cnt
        lc = np.bincount(cid, Lh, nc) / cnt[:, 0]
        crand = (np.sin(uniq.astype(np.float64) * 12.9898) * 43758.5453) % 1.0
        fl = 0.5 + 0.5 * np.sin(TAU_ * (P.get('flutter', 0.0) + crand))
        tipm = tipm + nrm_c * (lc * (0.03 + 0.20 * fl) * wind)[:, None] + wc[None] * (lc * (0.30 + 0.30 * fl) * wind)[:, None]
        cs = 0.86 * wind * (1 - 0.5 * windward)
        P2 = P2 + (tipm[cid] - P2) * cs[:, None]
        P1 = P1 + (midm[cid] - P1) * (0.35 * cs)[:, None]
    # colours
    hc0 = col[hidx] * (1 + rng.randn(nh, 1) * 0.045)
    sand_h = sandy[hidx]
    ticked = (rng.rand(nh) < 0.20) & (sand_h > 0.5)
    tip_col = np.where(ticked[:, None], np.array([0.36, 0.25, 0.15])[None] * 1.0, hc0 * 1.06)
    root_col = hc0 * (1 - sand_h[:, None]) * 0.9 + UNDER[None] * sand_h[:, None]
    hs = shade[hidx]
    rimh = rimv[hidx]

    K = int(math.ceil(0.42 * S * 1.1 * (1 + 0.55 * wind)))
    order = rng.permutation(nh)
    nb = 6
    acc_img = img.copy()
    acc_a = alpha.copy()
    zbuf = np.where(hit, depth, -1e9)
    ts = np.linspace(0, 1, K)
    for b in range(nb):
        sel = order[b * nh // nb:(b + 1) * nh // nb]
        if len(sel) == 0:
            continue
        t = ts[None, :, None]
        p0, p1, p2 = P0[sel][:, None], P1[sel][:, None], P2[sel][:, None]
        pts = (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2            # (n,K,3)
        # number of samples actually needed per hair
        lpx = Lh[sel] * S * (1 + 0.5 * wind)
        use = ts[None, :] <= 1.0
        use = use & (np.arange(K)[None, :] < np.maximum(2, (lpx * 1.1)).astype(int)[:, None])
        tt = (np.arange(K)[None, :] / np.maximum(1, (lpx * 1.1).astype(int))[:, None])
        tt = np.clip(tt, 0, 1)
        pts = (1 - tt[..., None]) ** 2 * p0 + 2 * (1 - tt[..., None]) * tt[..., None] * p1 + tt[..., None] ** 2 * p2
        fx = (pts[..., 0] - x0) / px
        fy = (y0 - pts[..., 1]) / px
        zz = pts[..., 2]
        cl = (root_col[sel][:, None] * (1 - smoothstep(0.0, 0.35, tt))[..., None]
              + hc0[sel][:, None] * (smoothstep(0.0, 0.35, tt) * (1 - smoothstep(0.6, 1.0, tt)))[..., None]
              + tip_col[sel][:, None] * smoothstep(0.6, 1.0, tt)[..., None])
        # hair shading: root in shadow, tips catch light; Kajiya-Kay sheen
        tan = (p2 - p0)[:, 0]
        tan /= np.linalg.norm(tan, axis=1)[:, None] + 1e-9
        hv = L_KEY + VIEW; hv /= np.linalg.norm(hv)
        sinth = np.sqrt(np.clip(1 - (tan @ hv) ** 2, 0, 1))
        sheen = (sinth ** 60) * 0.18
        lum = hs[sel][:, None] * (0.72 + 0.40 * tt) + sheen[:, None] * tt
        cl = cl * lum[..., None]
        al = (0.95 * (1 - tt) ** 0.8) * use
        # thinner far-side hairs
        xi = np.floor(fx).astype(np.int64)
        yi = np.floor(fy).astype(np.int64)
        okb = (xi >= 0) & (yi >= 0) & (xi < W - 1) & (yi < H - 1) & use
        # depth test against the surface
        zs = np.where(okb, zbuf[np.clip(yi, 0, H - 1), np.clip(xi, 0, W - 1)], -1e9)
        okb &= zz > zs - 0.06
        ax, ay = fx - xi, fy - yi
        accC = np.zeros((H * W, 3))
        accA = np.zeros(H * W)
        accR = np.zeros(H * W)
        rim_s = (rimh[sel][:, None] * (0.6 + 0.8 * tt))
        for dx, dy, w in ((0, 0, (1 - ax) * (1 - ay)), (1, 0, ax * (1 - ay)), (0, 1, (1 - ax) * ay), (1, 1, ax * ay)):
            idx = ((yi + dy) * W + (xi + dx))[okb]
            ww = (w * al)[okb]
            accA += np.bincount(idx, ww, H * W)
            for c in range(3):
                accC[:, c] += np.bincount(idx, ww * cl[..., c][okb], H * W)
            accR += np.bincount(idx, ww * rim_s[okb], H * W)
        a = 1 - np.exp(-1.6 * accA)
        cnew = accC / (accA[:, None] + 1e-9)
        rnew = accR / (accA + 1e-9)
        a = a.reshape(H, W)
        acc_img = acc_img * (1 - a[..., None]) + cnew.reshape(H, W, 3) * a[..., None]
        rimimg = rimimg * (1 - a) + rnew.reshape(H, W) * a
        acc_a = acc_a + a * (1 - acc_a)

    cimg = np.zeros((H, W))
    cimg[jj, ii] = crease_v * 0.0
    # closed-eye crease: a soft dark arc drawn in screen space over the eye bump
    if eye_open <= 0.3:
        hd = V @ head.r[:, 0]
        hdir = np.array([hd[0], -hd[1]]); hdir /= np.linalg.norm(hdir) + 1e-9
        perp = np.array([hdir[1], -hdir[0]])          # points "up" on screen for a right-facing head
        if perp[1] > 0:
            perp = -perp
        for k in [i for i in range(len(prims)) if prims[i].mat == M_EYE]:
            if C[k, 2] < (V @ head.o)[2]:
                continue
            cx_, cy_ = (C[k, 0] - x0) / px, (y0 - C[k, 1]) / px
            a_ = 0.25 * S
            sag = 0.07 * S * (1 - eye_open / 0.3) + 0.0
            tt_ = np.linspace(-1, 1, 300)
            ptsx = cx_ + tt_ * a_ * hdir[0] + perp[0] * (sag * (1 - tt_ ** 2) - 0.02 * S)
            ptsy = cy_ + tt_ * a_ * hdir[1] + perp[1] * (sag * (1 - tt_ ** 2) - 0.02 * S)
            wpx = 2.8 * ss / 3
            fade = smoothstep(1.0, 0.55, np.abs(tt_))
            for q in range(len(tt_)):
                xi_, yi_ = int(ptsx[q]), int(ptsy[q])
                r_ = int(math.ceil(wpx)) + 2
                if not (r_ <= xi_ < W - r_ - 1 and r_ <= yi_ < H - r_ - 1):
                    continue
                ys, xs = np.mgrid[yi_ - r_:yi_ + r_ + 1, xi_ - r_:xi_ + r_ + 1]
                dd = np.sqrt((xs - ptsx[q]) ** 2 + (ys - ptsy[q]) ** 2)
                val = 0.9 * fade[q] * np.clip(1 - (dd - wpx * 0.5) / 1.2, 0, 1)
                blk = cimg[yi_ - r_:yi_ + r_ + 1, xi_ - r_:xi_ + r_ + 1]
                cimg[yi_ - r_:yi_ + r_ + 1, xi_ - r_:xi_ + r_ + 1] = np.maximum(blk, val)
    acc_img = acc_img * (1 - cimg[..., None]) + np.array([0.07, 0.045, 0.035])[None, None] * cimg[..., None]

    # ---------------- downsample -----------------------------------------
    h2, w2 = H // ss, W // ss
    premul = acc_img[:h2 * ss, :w2 * ss] * acc_a[:h2 * ss, :w2 * ss, None]
    premul = premul.reshape(h2, ss, w2, ss, 3).mean((1, 3))
    aa = acc_a[:h2 * ss, :w2 * ss].reshape(h2, ss, w2, ss).mean((1, 3))
    rr = (rimimg * acc_a)[:h2 * ss, :w2 * ss].reshape(h2, ss, w2, ss).mean((1, 3))
    rgb = premul / (aa[..., None] + 1e-9)
    rgb = np.clip(rgb, 0, 1) ** (1 / 1.0)
    rgba = np.dstack([rgb, aa])

    anchors = compute_anchors(frames, P, x0, y0, px_per_cm)
    return rgba, np.clip(rr, 0, 2) / 2, anchors


def compute_anchors(frames, P, x0, y0, px_per_cm):
    """anchor points (output pixels) for whiskers, eye, nose, feet ..."""
    body, head = frames[0], frames[1]

    def proj(p_world):
        q = V @ p_world
        return [float((q[0] - x0) * px_per_cm), float((y0 - q[1]) * px_per_cm)]
    anchors = dict(
        nose=proj(head.pt((1.55, -0.22, 0))),
        whiskerN=proj(head.pt((1.20, -0.32, 0.45))),
        whiskerF=proj(head.pt((1.20, -0.32, -0.45))),
        eye=proj(head.pt((0.62, 0.22, 0.76))),
        eyeTop=proj(head.pt((0.62, 0.55, 0.76))),
        head=proj(head.pt((0.1, 0.4, 0))),
        center=proj(body.pt((0, 0, 0))),
        rump=proj(body.pt((-1.6, 0, 0))),
        chest=proj(body.pt((1.3, 0, 0))),
        headdir=[float((V @ head.r[:, 0])[0]), float(-(V @ head.r[:, 0])[1])],
        eo=float(P['eye']),
    )
    for k, (fp, contact) in P.get('_feet', {}).items():
        anchors['foot_' + k] = proj(fp) + [1 if contact else 0]
    return anchors


def anchors_for(pose, px_per_cm=56, box=(8.4, 7.2, 4.2, 0.6)):
    W_cm, H_cm, ox_cm, oy_cm = box
    prims, frames, P = build(pose)
    return compute_anchors(frames, P, -ox_cm, H_cm - oy_cm, px_per_cm)


if __name__ == '__main__':
    import sys, time
    import poses
    name = sys.argv[1] if len(sys.argv) > 1 else 'sit'
    t0 = time.time()
    rgba, rim, anc = render(poses.get(name), ss=int(sys.argv[2]) if len(sys.argv) > 2 else 3)
    print('time', time.time() - t0, anc)
    out = (np.clip(rgba, 0, 1) * 255).astype(np.uint8)
    Image.fromarray(out, 'RGBA').save('/tmp/claude-0/s/601219023168/scratchpad/fur_%s.png' % name)
    bg = np.zeros_like(rgba[..., :3]) + np.array([0.35, 0.33, 0.30])
    comp = rgba[..., :3] * rgba[..., 3:] + bg * (1 - rgba[..., 3:])
    Image.fromarray((comp * 255).astype(np.uint8)).save('/tmp/claude-0/s/601219023168/scratchpad/furc_%s.png' % name)
    Image.fromarray((rim * 255).astype(np.uint8)).save('/tmp/claude-0/s/601219023168/scratchpad/rim_%s.png' % name)
