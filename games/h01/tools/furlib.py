"""Small offline renderer used to generate the hamster sprites.

Signed-distance ellipsoids (smooth union / subtraction) are ray-marched with an
orthographic camera, shaded, and then covered with tens of thousands of
individually rasterised fur strands (depth tested, alpha blended).
Everything is rendered super-sampled and box-filtered down at the end.
"""
import math
import numpy as np
from numba import njit, prange
from PIL import Image

# ---------------------------------------------------------------- primitives
OP_UNION, OP_SUB, OP_INTER = 0, 1, 2


def rotm(yaw=0.0, pitch=0.0, roll=0.0):
    """yaw about +y, pitch about +z (nose up for +x facing model), roll about +x. Degrees."""
    y, p, r = map(math.radians, (yaw, pitch, roll))
    Ry = np.array([[math.cos(y), 0, math.sin(y)], [0, 1, 0], [-math.sin(y), 0, math.cos(y)]])
    Rz = np.array([[math.cos(p), -math.sin(p), 0], [math.sin(p), math.cos(p), 0], [0, 0, 1]])
    Rx = np.array([[1, 0, 0], [0, math.cos(r), -math.sin(r)], [0, math.sin(r), math.cos(r)]])
    return Ry @ Rz @ Rx


class Prim:
    def __init__(self, name, c, r, R=None, k=0.4, op=OP_UNION, mat="fur"):
        self.name = name
        self.c = np.array(c, float)
        self.r = np.array(r, float)
        self.R = np.eye(3) if R is None else np.array(R, float)
        self.k = float(k)
        self.op = op
        self.mat = mat

    def transformed(self, M, t=(0, 0, 0)):
        p = Prim(self.name, M @ self.c + np.array(t), self.r, M @ self.R, self.k, self.op, self.mat)
        return p


def pack(prims):
    n = len(prims)
    C = np.zeros((n, 3))
    Rinv = np.zeros((n, 3, 3))
    Rad = np.zeros((n, 3))
    K = np.zeros(n)
    OP = np.zeros(n, np.int64)
    for i, p in enumerate(prims):
        C[i] = p.c
        Rinv[i] = p.R.T
        Rad[i] = p.r
        K[i] = p.k
        OP[i] = p.op
    return C, Rinv, Rad, K, OP


@njit(cache=True, fastmath=True)
def _ell(px, py, pz, C, Rinv, Rad, i):
    dx = px - C[i, 0]
    dy = py - C[i, 1]
    dz = pz - C[i, 2]
    qx = Rinv[i, 0, 0] * dx + Rinv[i, 0, 1] * dy + Rinv[i, 0, 2] * dz
    qy = Rinv[i, 1, 0] * dx + Rinv[i, 1, 1] * dy + Rinv[i, 1, 2] * dz
    qz = Rinv[i, 2, 0] * dx + Rinv[i, 2, 1] * dy + Rinv[i, 2, 2] * dz
    ax = qx / Rad[i, 0]
    ay = qy / Rad[i, 1]
    az = qz / Rad[i, 2]
    k0 = math.sqrt(ax * ax + ay * ay + az * az)
    bx = ax / Rad[i, 0]
    by = ay / Rad[i, 1]
    bz = az / Rad[i, 2]
    k1 = math.sqrt(bx * bx + by * by + bz * bz)
    if k1 < 1e-9:
        return -min(Rad[i, 0], min(Rad[i, 1], Rad[i, 2]))
    return k0 * (k0 - 1.0) / k1


@njit(cache=True, fastmath=True)
def _sdf(px, py, pz, C, Rinv, Rad, K, OP):
    d = 1e9
    n = C.shape[0]
    for i in range(n):
        e = _ell(px, py, pz, C, Rinv, Rad, i)
        k = K[i]
        if OP[i] == 0:
            if k <= 0:
                d = min(d, e)
            else:
                h = min(max(0.5 + 0.5 * (e - d) / k, 0.0), 1.0)
                d = e * (1 - h) + d * h - k * h * (1 - h)
                # note: mix(e,d,h)
        elif OP[i] == 1:
            # smooth subtraction d = max(d, -e)
            if k <= 0:
                d = max(d, -e)
            else:
                h = min(max(0.5 - 0.5 * (d + e) / k, 0.0), 1.0)
                d = d * (1 - h) + (-e) * h + k * h * (1 - h)
        else:
            if k <= 0:
                d = max(d, e)
            else:
                h = min(max(0.5 - 0.5 * (e - d) / k, 0.0), 1.0)
                d = e * (1 - h) + d * h + k * h * (1 - h)
    return d


@njit(parallel=True, cache=True, fastmath=True)
def _march(xs, ys, z0, z1, C, Rinv, Rad, K, OP, out_z, out_hit):
    n = xs.shape[0]
    for j in prange(n):
        t = 0.0
        hit = False
        zz = z0
        for it in range(220):
            zz = z0 - t
            d = _sdf(xs[j], ys[j], zz, C, Rinv, Rad, K, OP)
            if d < 0.0015:
                hit = True
                break
            t += max(d * 0.7, 0.002)
            if z0 - t < z1:
                break
        out_hit[j] = hit
        out_z[j] = zz


@njit(parallel=True, cache=True, fastmath=True)
def _normals(P, C, Rinv, Rad, K, OP, out):
    e = 0.004
    for j in prange(P.shape[0]):
        x, y, z = P[j, 0], P[j, 1], P[j, 2]
        nx = _sdf(x + e, y, z, C, Rinv, Rad, K, OP) - _sdf(x - e, y, z, C, Rinv, Rad, K, OP)
        ny = _sdf(x, y + e, z, C, Rinv, Rad, K, OP) - _sdf(x, y - e, z, C, Rinv, Rad, K, OP)
        nz = _sdf(x, y, z + e, C, Rinv, Rad, K, OP) - _sdf(x, y, z - e, C, Rinv, Rad, K, OP)
        l = math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12
        out[j, 0] = nx / l
        out[j, 1] = ny / l
        out[j, 2] = nz / l


@njit(parallel=True, cache=True, fastmath=True)
def _ao(P, N, C, Rinv, Rad, K, OP, scale, out):
    for j in prange(P.shape[0]):
        occ = 0.0
        w = 1.0
        for i in range(1, 6):
            h = scale * i / 5.0
            d = _sdf(P[j, 0] + N[j, 0] * h, P[j, 1] + N[j, 1] * h, P[j, 2] + N[j, 2] * h, C, Rinv, Rad, K, OP)
            occ += (h - d) * w
            w *= 0.6
        out[j] = min(max(1.0 - 1.6 * occ / scale, 0.0), 1.0)


@njit(parallel=True, cache=True, fastmath=True)
def prim_dists(P, C, Rinv, Rad, out):
    for j in prange(P.shape[0]):
        for i in range(C.shape[0]):
            out[j, i] = _ell(P[j, 0], P[j, 1], P[j, 2], C, Rinv, Rad, i)


# ---------------------------------------------------------------- strands
@njit(cache=True, fastmath=True)
def _draw_strands(buf, zbuf, pts, cols, alphas, widths, zs, ztol, order, nseg):
    H, W = buf.shape[0], buf.shape[1]
    for oi in range(order.shape[0]):
        s = order[oi]
        w = widths[s]
        hw = w * 0.5
        for g in range(nseg):
            x0 = pts[s, g, 0]
            y0 = pts[s, g, 1]
            x1 = pts[s, g + 1, 0]
            y1 = pts[s, g + 1, 1]
            z0 = zs[s, g]
            z1 = zs[s, g + 1]
            a0 = alphas[s, g]
            a1 = alphas[s, g + 1]
            minx = int(math.floor(min(x0, x1) - hw - 1))
            maxx = int(math.ceil(max(x0, x1) + hw + 1))
            miny = int(math.floor(min(y0, y1) - hw - 1))
            maxy = int(math.ceil(max(y0, y1) + hw + 1))
            if maxx < 0 or maxy < 0 or minx >= W or miny >= H:
                continue
            minx = max(minx, 0)
            miny = max(miny, 0)
            maxx = min(maxx, W - 1)
            maxy = min(maxy, H - 1)
            dx = x1 - x0
            dy = y1 - y0
            ll = dx * dx + dy * dy + 1e-9
            for yy in range(miny, maxy + 1):
                for xx in range(minx, maxx + 1):
                    px = xx + 0.5 - x0
                    py = yy + 0.5 - y0
                    t = (px * dx + py * dy) / ll
                    if t < 0.0:
                        t = 0.0
                    elif t > 1.0:
                        t = 1.0
                    ex = px - t * dx
                    ey = py - t * dy
                    dist = math.sqrt(ex * ex + ey * ey)
                    cov = hw + 0.5 - dist
                    if cov <= 0.0:
                        continue
                    if cov > 1.0:
                        cov = 1.0
                    if w < 1.0:
                        cov *= w
                    zz = z0 + (z1 - z0) * t
                    zb = zbuf[yy, xx]
                    if zz < zb - ztol:
                        continue
                    a = (a0 + (a1 - a0) * t) * cov
                    # endpoints of interior segments overlap; soften to avoid beads
                    if (t == 0.0 and g > 0):
                        a *= 0.5
                    cr = cols[s, g, 0] + (cols[s, g + 1, 0] - cols[s, g, 0]) * t
                    cg = cols[s, g, 1] + (cols[s, g + 1, 1] - cols[s, g, 1]) * t
                    cb = cols[s, g, 2] + (cols[s, g + 1, 2] - cols[s, g, 2]) * t
                    ia = 1.0 - a
                    buf[yy, xx, 0] = cr * a + buf[yy, xx, 0] * ia
                    buf[yy, xx, 1] = cg * a + buf[yy, xx, 1] * ia
                    buf[yy, xx, 2] = cb * a + buf[yy, xx, 2] * ia
                    buf[yy, xx, 3] = a + buf[yy, xx, 3] * ia


# ---------------------------------------------------------------- render
class Render:
    """Result of ray-marching a set of prims on a pixel grid.

    Camera space == model space here; callers pre-transform prims.
    Pixel (i,j) center maps to x = x0 + (j+.5)/ppu, y = y1 - (i+.5)/ppu.
    """

    def __init__(self, prims, bounds, ppu, zr=(12, -12), ao_scale=0.5):
        self.prims = prims
        self.packed = pack(prims)
        x0, y0, x1, y1 = bounds
        self.bounds = bounds
        self.ppu = ppu
        W = int(round((x1 - x0) * ppu))
        H = int(round((y1 - y0) * ppu))
        self.W, self.H = W, H
        jj, ii = np.meshgrid(np.arange(W), np.arange(H))
        X = x0 + (jj + 0.5) / ppu
        Y = y1 - (ii + 0.5) / ppu
        # cheap 2D bound: union of projected circles
        cand = np.zeros((H, W), bool)
        for p in prims:
            if p.op != OP_UNION:
                continue
            rr = p.r.max() + p.k + 0.05
            cand |= (X - p.c[0]) ** 2 + (Y - p.c[1]) ** 2 < rr * rr
        idx = np.nonzero(cand.ravel())[0]
        xs = X.ravel()[idx].astype(np.float64)
        ys = Y.ravel()[idx].astype(np.float64)
        zo = np.zeros(len(idx))
        ho = np.zeros(len(idx), np.bool_)
        C, Rinv, Rad, K, OP = self.packed
        _march(xs, ys, zr[0], zr[1], C, Rinv, Rad, K, OP, zo, ho)
        hidx = idx[ho]
        self.mask = np.zeros(H * W, bool)
        self.mask[hidx] = True
        self.mask = self.mask.reshape(H, W)
        P = np.stack([xs[ho], ys[ho], zo[ho]], 1)
        self.P = P
        self.hidx = hidx
        Nn = np.zeros_like(P)
        _normals(P, C, Rinv, Rad, K, OP, Nn)
        self.N = Nn
        ao = np.zeros(len(P))
        _ao(P, Nn, C, Rinv, Rad, K, OP, ao_scale, ao)
        self.AO = ao
        D = np.zeros((len(P), len(prims)))
        prim_dists(P, C, Rinv, Rad, D)
        self.D = D
        self.zbuf = np.full(H * W, -1e9)
        self.zbuf[hidx] = P[:, 2]
        self.zbuf = self.zbuf.reshape(H, W)
        self.names = [p.name for p in prims]

    def pid(self, name):
        return self.names.index(name)

    def weight(self, names, sharp=0.12):
        """soft membership of hit points to the given prims (0..1)."""
        if isinstance(names, str):
            names = [names]
        ids = [self.pid(n) for n in names]
        dsel = self.D[:, ids].min(1)
        dall = self.D[:, [i for i, p in enumerate(self.prims) if p.op == OP_UNION]].min(1)
        return np.clip(1.0 - (dsel - dall) / sharp, 0, 1)

    def to_px(self, x, y):
        x0, y0, x1, y1 = self.bounds
        return (x - x0) * self.ppu, (y1 - y) * self.ppu


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def normalize(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def lerp(a, b, t):
    t = np.asarray(t)
    if t.ndim == 1:
        t = t[:, None]
    return a + (b - a) * t


def rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])


def light_fur(N, P, AO, albedo, L=(-0.2, 0.62, 0.78), wrap=0.55, amb=0.5, key=0.8, rim=0.16, bounce=0.3):
    L = normalize(np.array(L, float))
    ndl = (N @ L + wrap) / (1 + wrap)
    ndl = np.clip(ndl, 0, 1)
    fres = np.clip(1 - np.abs(N[:, 2]), 0, 1) ** 2.5
    sky = 0.5 + 0.5 * N[:, 1]
    warm = np.array([1.0, 0.96, 0.9])
    cool = np.array([0.85, 0.9, 1.0])
    lit = (amb * (0.75 + 0.25 * sky) * AO)[:, None] * cool * 1.0 + (key * ndl * (0.55 + 0.45 * AO))[:, None] * warm
    col = albedo * lit + (rim * fres * (0.4 + 0.6 * np.clip(N[:, 1] + 0.3, 0, 1)))[:, None] * np.array([1.0, 0.93, 0.82]) * albedo * 1.3
    # warm light bounced up from the wood-shaving bedding onto undersides
    up = np.clip(-N[:, 1] * 0.8 + 0.2, 0, 1) * (0.6 + 0.4 * AO)
    col = col + (bounce * up)[:, None] * np.array([1.0, 0.9, 0.74]) * albedo
    return col


def make_strands(R, rng, root_sel, albedo, shade, length, density, flow, lift_deg=22, width=1.6,
                 curl=0.25, alpha=0.85, tip_light=1.18, root_dark=0.78, jitter=0.10, nseg=4,
                 count_scale=1.0, amult=None):
    """Build strand geometry from hit points.

    root_sel: bool mask over hit points allowed to grow fur.
    albedo/shade: per hit point base colour (already lit) used for the strand.
    length: per hit point strand length (model units)
    density: per hit point relative density (0..1)
    flow: per hit point 3D flow direction (unnormalised ok)
    """
    N = R.N
    P = R.P
    ppu = R.ppu
    # sample roots: probability proportional to density / max(nz, .25) (screen-area compensation)
    nz = np.clip(N[:, 2], 0.45, 1)
    prob = density * root_sel / nz
    # target count ~ visible pixel area / spacing^2
    total = prob.sum()
    if total <= 0:
        return None
    # density < 1 thins the coat (e.g. skin stretched over a full cheek pouch)
    n_target = int(count_scale * (R.mask.ravel()[R.hidx] * (root_sel > 0) * np.clip(density, 0, None)).sum() * 0.55)
    p = prob / total
    picks = rng.choice(len(P), size=n_target, p=p)
    Pi = P[picks] + rng.normal(0, 0.5 / ppu, (n_target, 3)) * np.array([1, 1, 0])
    Ni = N[picks]
    Fi = flow[picks]
    # tangent
    T = Fi - (np.sum(Fi * Ni, 1, keepdims=True)) * Ni
    T = normalize(T + rng.normal(0, 0.18, T.shape))
    lift_d = np.asarray(lift_deg, float)
    lift_d = lift_d[picks] if lift_d.ndim else lift_d     # per hit point or one value
    lift = np.radians(lift_d + rng.normal(0, 6, n_target))
    D = normalize(T * np.cos(lift)[:, None] + Ni * np.sin(lift)[:, None])
    Lh = length[picks] * (0.7 + 0.6 * rng.random(n_target))
    # bend toward gravity-ish / along tangent: quadratic curve
    bend = normalize(T - Ni * 0.6) * (curl * Lh)[:, None]
    ts = np.linspace(0, 1, nseg + 1)
    pts3 = Pi[:, None, :] + D[:, None, :] * (Lh[:, None, None] * ts[None, :, None]) + bend[:, None, :] * (ts[None, :, None] ** 2)
    x0, y0, x1, y1 = R.bounds
    pts = np.zeros((n_target, nseg + 1, 2))
    pts[:, :, 0] = (pts3[:, :, 0] - x0) * ppu
    pts[:, :, 1] = (y1 - pts3[:, :, 1]) * ppu
    zs = pts3[:, :, 2]
    base = shade[picks] * (1 + rng.normal(0, jitter, (n_target, 1)))
    hue = rng.normal(0, 0.03, (n_target, 3))
    base = base * (1 + hue)
    fac = root_dark + (tip_light - root_dark) * ts
    cols = np.clip(base[:, None, :] * fac[None, :, None], 0, 1.2)
    al = alpha * (0.75 + 0.25 * rng.random(n_target))
    if amult is not None:
        al = al * amult[picks]
    afac = 1.0 - 0.75 * ts ** 1.6
    alphas = al[:, None] * afac[None, :]
    widths = width * (0.75 + 0.5 * rng.random(n_target))
    order = np.argsort(pts3[:, 0, 2])
    return dict(pts=pts, cols=cols, alphas=alphas, widths=widths, zs=zs, order=order, nseg=nseg)


def composite(R, base_rgb, base_alpha, strands_list, ztol=0.25):
    H, W = R.H, R.W
    buf = np.zeros((H, W, 4))
    flat = buf.reshape(-1, 4)
    flat[R.hidx, :3] = base_rgb * base_alpha[:, None]
    flat[R.hidx, 3] = base_alpha
    for st in strands_list:
        if st is None:
            continue
        _draw_strands(buf, R.zbuf, st['pts'].astype(np.float64), st['cols'].astype(np.float64),
                      st['alphas'].astype(np.float64), st['widths'].astype(np.float64),
                      st['zs'].astype(np.float64), ztol, st['order'].astype(np.int64), st['nseg'])
    return buf


def downsample(buf, f):
    H, W = buf.shape[:2]
    H2, W2 = H // f, W // f
    b = buf[:H2 * f, :W2 * f].reshape(H2, f, W2, f, 4).mean((1, 3))
    return b


def to_image(buf):
    a = buf[..., 3:4]
    rgb_ = np.where(a > 1e-4, buf[..., :3] / np.maximum(a, 1e-4), 0)
    out = np.concatenate([np.clip(rgb_, 0, 1), np.clip(a, 0, 1)], -1)
    return Image.fromarray((out * 255 + 0.5).astype(np.uint8), 'RGBA')


def trim(img, pad=2):
    a = np.array(img)[..., 3]
    ys, xs = np.nonzero(a > 2)
    if len(xs) == 0:
        return img, (0, 0)
    x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad + 1, a.shape[1])
    y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad + 1, a.shape[0])
    return img.crop((x0, y0, x1, y1)), (x0, y0)
