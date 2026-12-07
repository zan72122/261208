"""Raster helpers for the scene: wood-shaving flakes, blur, misc."""
import math
import numpy as np
from numba import njit
from PIL import Image, ImageFilter


@njit(cache=True, fastmath=True)
def draw_flakes(buf, pts, hw, cols, alphas, grain, curl):
    """buf: H,W,4 premultiplied float. pts: n,K,2 polyline, hw: n,K half widths,
    cols: n,3, alphas: n, grain: n,2 (freq, phase), curl: n (asymmetry of shading)."""
    H, W = buf.shape[0], buf.shape[1]
    n, K = pts.shape[0], pts.shape[1]
    for f in range(n):
        minx = 1e9
        maxx = -1e9
        miny = 1e9
        maxy = -1e9
        mw = 0.0
        for k in range(K):
            minx = min(minx, pts[f, k, 0])
            maxx = max(maxx, pts[f, k, 0])
            miny = min(miny, pts[f, k, 1])
            maxy = max(maxy, pts[f, k, 1])
            mw = max(mw, hw[f, k])
        x0 = max(int(minx - mw - 2), 0)
        x1 = min(int(maxx + mw + 2), W - 1)
        y0 = max(int(miny - mw - 2), 0)
        y1 = min(int(maxy + mw + 2), H - 1)
        if x0 > x1 or y0 > y1:
            continue
        # cumulative length
        total = 0.0
        for k in range(K - 1):
            total += math.hypot(pts[f, k + 1, 0] - pts[f, k, 0], pts[f, k + 1, 1] - pts[f, k, 1])
        total = max(total, 1e-6)
        for yy in range(y0, y1 + 1):
            for xx in range(x0, x1 + 1):
                px = xx + 0.5
                py = yy + 0.5
                best = 1e9
                bs = 0.0
                bsign = 1.0
                bhw = 1.0
                acc = 0.0
                for k in range(K - 1):
                    ax = pts[f, k, 0]
                    ay = pts[f, k, 1]
                    dx = pts[f, k + 1, 0] - ax
                    dy = pts[f, k + 1, 1] - ay
                    ll = dx * dx + dy * dy + 1e-9
                    t = ((px - ax) * dx + (py - ay) * dy) / ll
                    t = min(max(t, 0.0), 1.0)
                    ex = px - ax - t * dx
                    ey = py - ay - t * dy
                    d = math.sqrt(ex * ex + ey * ey)
                    seg = math.sqrt(ll)
                    h = hw[f, k] + (hw[f, k + 1] - hw[f, k]) * t
                    # normalised distance
                    nd = d / max(h, 0.3)
                    if nd < best:
                        best = nd
                        bs = (acc + t * seg) / total
                        bsign = 1.0 if (dx * ey - dy * ex) > 0 else -1.0
                        bhw = h
                    acc += seg
                d = best * bhw
                cov = bhw + 0.5 - d
                if cov <= 0:
                    continue
                if cov > 1:
                    cov = 1.0
                u = bsign * best
                if u > 1:
                    u = 1.0
                if u < -1:
                    u = -1.0
                # flat strip: twist gradient across, gentle curl along, lit/shadowed edges
                sh = 1.0 + curl[f] * u * 1.6
                sh *= 1.0 + 0.13 * math.sin(bs * (2.0 + grain[f, 0] * 0.1) + grain[f, 1])
                if u > 0.75:
                    sh *= 1.0 + 0.22 * (u - 0.75) / 0.25
                elif u < -0.75:
                    sh *= 1.0 - 0.28 * (-u - 0.75) / 0.25
                # wood fibres run lengthwise
                g = 1.0 + 0.06 * math.sin(u * grain[f, 0] + grain[f, 1]) \
                    + 0.035 * math.sin(u * grain[f, 0] * 2.3 + grain[f, 1] * 1.7 + bs * 2.0)
                # ends fade a bit (thin torn edges)
                e = min(bs, 1.0 - bs) * 14.0
                if e < 1.0:
                    cov *= 0.6 + 0.4 * e
                a = alphas[f] * cov
                ia = 1.0 - a
                for c in range(3):
                    buf[yy, xx, c] = cols[f, c] * sh * g * a + buf[yy, xx, c] * ia
                buf[yy, xx, 3] = a + buf[yy, xx, 3] * ia


def make_flakes(rng, n, region, ppu, size=(14, 46), width=(4, 11), ang_bias=0.0, ang_spread=0.9,
                base=(0.86, 0.75, 0.55), bvar=0.12, alpha=(0.85, 1.0), squash=1.0, K=5, bend=0.35,
                xy=None):
    """Random curved flakes in pixel space. region=(x0,y0,x1,y1) in pixels."""
    x0, y0, x1, y1 = region
    if xy is None:
        cx = rng.uniform(x0, x1, n)
        cy = rng.uniform(y0, y1, n)
    else:
        cx, cy = xy
        n = len(cx)
    L = rng.uniform(*size, n) * ppu
    Wd = rng.uniform(*width, n) * ppu
    ang = ang_bias + rng.normal(0, ang_spread, n)
    bendv = rng.normal(0, bend, n)
    ts = np.linspace(-0.5, 0.5, K)
    pts = np.zeros((n, K, 2))
    ca, sa = np.cos(ang), np.sin(ang)
    for k, t in enumerate(ts):
        along = t * L
        off = bendv * L * (t * t - 0.25)
        px = along * ca - off * sa
        py = (along * sa + off * ca) * squash
        pts[:, k, 0] = cx + px
        pts[:, k, 1] = cy + py
    prof = np.sin(np.linspace(0.5, np.pi - 0.5, K)) ** 0.12
    hw = (Wd / 2)[:, None] * prof[None, :] * (0.7 + 0.6 * rng.random((n, K)))
    hw *= squash ** 0.5
    b = np.array(base)
    lum = 1 + rng.normal(0, bvar, n)
    hue = rng.normal(0, 0.012, (n, 3))
    cols = np.clip(b[None] * lum[:, None] * (1 + hue), 0, 1)
    al = rng.uniform(*alpha, n)
    grain = np.stack([rng.uniform(9, 26, n), rng.uniform(0, 6.28, n)], 1)
    curl = rng.normal(0, 0.1, n)
    return dict(pts=pts, hw=hw, cols=cols, alphas=al, grain=grain, curl=curl)


def paint_flakes(buf, fl, order=None):
    draw_flakes(buf, fl['pts'], fl['hw'], fl['cols'], fl['alphas'], fl['grain'], fl['curl'])


def blur(arr, r):
    """gaussian blur of float array (H,W,C) via PIL per channel (approx)."""
    from scipy.ndimage import gaussian_filter
    out = np.empty_like(arr)
    for c in range(arr.shape[2]):
        out[..., c] = gaussian_filter(arr[..., c], r)
    return out


def to_img(buf, mode='RGBA'):
    if buf.shape[2] == 4:
        a = buf[..., 3:4]
        rgb = np.where(a > 1e-5, buf[..., :3] / np.maximum(a, 1e-5), 0)
        arr = np.concatenate([rgb, a], 2)
    else:
        arr = buf
    return Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA' if arr.shape[2] == 4 else 'RGB')


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)
