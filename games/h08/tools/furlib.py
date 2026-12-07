"""Procedural fur renderer used to build the hamster sprites.

The renderer works at a supersampled resolution:
  * a silhouette is described by smooth-unioned ellipse SDFs,
  * a dome height field (from the inside distance) gives normals for shading,
  * tens of thousands of individual hair strands are drawn along a flow field,
    coloured from a colour field, then the image is downsampled.

Colour is drawn onto an opaque canvas pre-filled with the (extended) fur colour,
coverage (alpha) is drawn into a separate 8-bit canvas, so semi-transparent hair
tips blend with fur colour instead of black.
"""
import math
import numpy as np
import cv2
from PIL import Image, ImageDraw


def ellipse_sdf(X, Y, cx, cy, rx, ry, rot=0.0):
    if rot:
        c, s = math.cos(rot), math.sin(rot)
        dx, dy = X - cx, Y - cy
        X2 = dx * c + dy * s
        Y2 = -dx * s + dy * c
    else:
        X2, Y2 = X - cx, Y - cy
    r = np.sqrt((X2 / rx) ** 2 + (Y2 / ry) ** 2)
    return (r - 1.0) * min(rx, ry)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def value_noise(shape, scale, rng, octaves=3):
    """Smooth noise in [-1,1] on a grid of `shape` (h, w); scale in pixels."""
    h, w = shape
    out = np.zeros(shape, np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        s = max(2, int(scale / (2 ** o)))
        gh, gw = h // s + 3, w // s + 3
        g = rng.uniform(-1, 1, (gh, gw)).astype(np.float32)
        up = cv2.resize(g, (gw * s, gh * s), interpolation=cv2.INTER_CUBIC)[:h, :w]
        out += up * amp
        tot += amp
        amp *= 0.5
    return out / tot


class FurCanvas:
    def __init__(self, W, H, ss=3, seed=1):
        self.W, self.H, self.ss = W, H, ss
        self.w, self.h = W * ss, H * ss
        self.rng = np.random.default_rng(seed)
        ys, xs = np.mgrid[0:self.h, 0:self.w].astype(np.float32)
        self.X = (xs + 0.5) / ss  # final-unit coordinates
        self.Y = (ys + 0.5) / ss

    # ---- geometry -------------------------------------------------------
    def set_sdf(self, sdf, dome=60.0):
        self.sdf = sdf.astype(np.float32)
        self.mask = (self.sdf < 0).astype(np.uint8)
        dist = cv2.distanceTransform(self.mask, cv2.DIST_L2, 5) / self.ss
        self.dist = dist.astype(np.float32)
        t = np.clip(dist / dome, 0, 1)
        hgt = dome * np.sqrt(1 - (1 - t) ** 2)
        hgt = cv2.GaussianBlur(hgt, (0, 0), self.ss * 4)
        self.hgt = hgt
        gy, gx = np.gradient(hgt * self.ss)  # per supersampled pixel -> scale
        n = np.stack([-gx, -gy, np.ones_like(gx) * 1.0], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        self.normal = n.astype(np.float32)
        # outward direction (in image plane) = -grad(dist)
        dy_, dx_ = np.gradient(cv2.GaussianBlur(dist, (0, 0), self.ss * 2))
        ln = np.sqrt(dx_ ** 2 + dy_ ** 2) + 1e-6
        self.out_x = (-dx_ / ln).astype(np.float32)
        self.out_y = (-dy_ / ln).astype(np.float32)

    def shading(self, light=(-0.35, -0.8, 0.5), ambient=0.42, diffuse=0.7, wrap=0.25):
        L = np.array(light, np.float32)
        L /= np.linalg.norm(L)
        lam = (self.normal @ L + wrap) / (1 + wrap)
        lam = np.clip(lam, 0, 1)
        return ambient + diffuse * lam

    # ---- rendering ------------------------------------------------------
    def render(self, color, shade, flow_x, flow_y, length, density=1.0,
               base_erode=3.0, edge_push=0.55, edge_band=9.0, tip_color=None,
               tip_prob=None, jitter=0.07, angle_noise=0.18, width_root=2,
               max_strands=None, curl=0.12, root_dark=0.82, extra_alpha=None):
        """color: (h,w,3) float 0..1 colour field. shade: (h,w) multiplier.
        flow_x/flow_y: (h,w) hair direction. length: (h,w) hair length (final px).
        tip_color: optional (h,w,3) colour for agouti tips; tip_prob: (h,w) prob.
        Returns RGBA uint8 image of size (H,W)."""
        ss, rng = self.ss, self.rng
        lit = np.clip(color * shade[..., None], 0, 1)
        # extended base colour so that blends at the edge stay fur-coloured
        base = cv2.GaussianBlur(lit, (0, 0), ss * 1.5)
        img = Image.fromarray((base * 255).astype(np.uint8), 'RGB')
        cov = Image.new('L', (self.w, self.h), 0)
        dimg = ImageDraw.Draw(img, 'RGBA')
        dcov = ImageDraw.Draw(cov)

        # number of strands from area
        area = float(self.mask.sum()) / (ss * ss)
        n = int(area * 0.55 * density)
        if max_strands:
            n = min(n, max_strands)
        # sample roots inside (allow slightly outside for fuzz)
        cand = rng.uniform(0, 1, (n * 3, 2)) * [self.w, self.h]
        ci = cand[:, 1].astype(int).clip(0, self.h - 1)
        cj = cand[:, 0].astype(int).clip(0, self.w - 1)
        keep = self.sdf[ci, cj] < -0.4
        cand, ci, cj = cand[keep][:n], ci[keep][:n], cj[keep][:n]
        n = len(cand)

        fx = flow_x[ci, cj]
        fy = flow_y[ci, cj]
        ang = np.arctan2(fy, fx) + rng.normal(0, angle_noise, n)
        dist = self.dist[ci, cj]
        push = np.clip(1 - dist / edge_band, 0, 1) * edge_push
        dx = np.cos(ang) + self.out_x[ci, cj] * push
        dy = np.sin(ang) + self.out_y[ci, cj] * push
        ln = np.sqrt(dx * dx + dy * dy) + 1e-6
        dx, dy = dx / ln, dy / ln
        L = length[ci, cj] * rng.uniform(0.7, 1.3, n) * ss
        col = lit[ci, cj] * rng.uniform(1 - jitter * 2, 1 + jitter * 2, (n, 1))
        col = np.clip(col * rng.uniform(1 - jitter, 1 + jitter, (n, 3)), 0, 1)
        if tip_color is not None:
            tc = np.clip(tip_color[ci, cj] * shade[ci, cj][:, None], 0, 1)
            use_tip = rng.uniform(0, 1, n) < tip_prob[ci, cj]
        else:
            tc, use_tip = None, np.zeros(n, bool)
        bend = rng.normal(0, curl, n)
        order = np.argsort(self.hgt[ci, cj] + rng.uniform(0, 3, n))
        alpha_extra = extra_alpha[ci, cj] if extra_alpha is not None else np.ones(n)

        segs = 4
        a_seq = [235, 215, 170, 95]
        c_seq = [255, 230, 170, 90]
        for k in order:
            x0, y0 = cand[k]
            ddx, ddy = dx[k], dy[k]
            pts = [(x0, y0)]
            x, y = x0, y0
            step = L[k] / segs
            b = bend[k]
            for s in range(segs):
                # rotate direction a little for curvature
                ca, sa = math.cos(b), math.sin(b)
                ddx, ddy = ddx * ca - ddy * sa, ddx * sa + ddy * ca
                x += ddx * step
                y += ddy * step
                pts.append((x, y))
            c = col[k]
            ae = alpha_extra[k]
            for s in range(segs):
                t = s / (segs - 1)
                if use_tip[k] and s >= 2:
                    cc = tc[k] if s == 3 else (c + tc[k]) * 0.5
                else:
                    cc = c * (root_dark + (1 - root_dark) * min(1, t * 1.6))
                rgb = tuple(int(v * 255) for v in cc)
                wdt = width_root if s < 2 else max(1, width_root - 1)
                dimg.line([pts[s], pts[s + 1]], fill=rgb + (int(a_seq[s] * ae),), width=wdt)
                dcov.line([pts[s], pts[s + 1]], fill=int(c_seq[s] * ae), width=wdt)

        rgb = np.asarray(img).astype(np.float32) / 255
        covf = np.asarray(cov).astype(np.float32) / 255
        inner = (self.dist > base_erode).astype(np.float32)
        inner = cv2.GaussianBlur(inner, (0, 0), ss * 1.2)
        alpha = np.maximum(covf, inner)
        self.hi_rgb, self.hi_alpha = rgb, alpha
        return self.downsample(rgb, alpha)

    def downsample(self, rgb, alpha):
        W, H = self.W, self.H
        prem = rgb * alpha[..., None]
        prem_s = cv2.resize(prem, (W, H), interpolation=cv2.INTER_AREA)
        a_s = cv2.resize(alpha, (W, H), interpolation=cv2.INTER_AREA)
        rgb_s = prem_s / np.maximum(a_s[..., None], 1e-4)
        out = np.dstack([np.clip(rgb_s, 0, 1), np.clip(a_s, 0, 1)])
        return (out * 255 + 0.5).astype(np.uint8)


def hex2rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def mix(a, b, t):
    t = np.asarray(t, np.float32)
    if t.ndim and t.ndim < np.ndim(a):
        t = t[..., None]
    return a * (1 - t) + b * t


def save_rgba(arr, path):
    Image.fromarray(arr, 'RGBA').save(path, optimize=True)
