"""Procedural fur painter used to generate the hamster sprites.

Each sprite part is described as a union of 3D ellipsoids (seen from the
front), a colour map, a hair-flow field and a hair-length field.  The painter
shades an undercoat, then draws tens of thousands of individual hairs (root ->
tip colour gradients, agouti ticking, clumping noise) at 4x supersampling and
downsamples for natural anti-aliasing.
"""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

R = 2.5   # final pixels per world unit
S = 4     # supersampling factor


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    a = np.asarray(a, np.float32)
    b = np.asarray(b, np.float32)
    t = np.asarray(t, np.float32)
    if t.ndim >= 1 and (a.shape[-1:] == (3,) or b.shape[-1:] == (3,)) and t.shape[-1:] != (3,):
        t = t[..., None]
    return a + (b - a) * t


def value_noise(shape, cells, rng):
    """smooth noise in [-1,1] of the given (H,W) shape"""
    H, W = shape
    gw = max(2, int(W / cells) + 2)
    gh = max(2, int(H / cells) + 2)
    g = (rng.random((gh, gw)) * 255).astype(np.uint8)
    im = Image.fromarray(g, 'L').resize((W, H), Image.BICUBIC)
    return np.asarray(im, np.float32) / 127.5 - 1.0


def blur(a, sigma):
    """separable gaussian blur for float arrays"""
    rad = max(1, int(sigma * 3))
    k = np.exp(-0.5 * (np.arange(-rad, rad + 1) / sigma) ** 2)
    k /= k.sum()
    p = np.pad(a, ((rad, rad), (rad, rad)), mode='edge')
    t = np.zeros((p.shape[0], a.shape[1]), np.float32)
    for i, w in enumerate(k):
        t += w * p[:, i:i + a.shape[1]]
    o = np.zeros(a.shape, np.float32)
    for i, w in enumerate(k):
        o += w * t[i:i + a.shape[0], :]
    return o


class Canvas:
    def __init__(self, x0, y0, x1, y1, seed=1):
        self.x0, self.y0, self.x1, self.y1 = x0, y0, x1, y1
        self.W = int(math.ceil((x1 - x0) * R))
        self.H = int(math.ceil((y1 - y0) * R))
        self.SW, self.SH = self.W * S, self.H * S
        ys, xs = np.mgrid[0:self.SH, 0:self.SW].astype(np.float32)
        self.X = x0 + (xs + 0.5) / (R * S)
        self.Y = y0 + (ys + 0.5) / (R * S)
        self.rng = np.random.default_rng(seed)

    def px(self, x, y):
        return ((x - self.x0) * R * S, (y - self.y0) * R * S)

    def fpx(self, x, y):
        return ((x - self.x0) * R, (y - self.y0) * R)

    # ---- shape -----------------------------------------------------------
    def local(self, c, r, a=0.0):
        a = math.radians(a)
        dx = self.X - c[0]
        dy = self.Y - c[1]
        lx = dx * math.cos(a) + dy * math.sin(a)
        ly = -dx * math.sin(a) + dy * math.cos(a)
        return lx / r[0], ly / r[1]

    def ellq(self, c, r, a=0.0):
        u, v = self.local(c, r, a)
        return np.sqrt(u * u + v * v)

    def ellw(self, c, r, a=0.0, soft=0.25, noise=None, namp=0.0):
        q = self.ellq(c, r, a)
        if noise is not None:
            q = q + noise * namp
        return 1.0 - smoothstep(1.0 - soft, 1.0 + soft, q)

    def shape(self, prims, k=3.0):
        zs = []
        anyin = np.zeros(self.X.shape, bool)
        for p in prims:
            u, v = self.local(p['c'], p['r'], p.get('a', 0.0))
            q = u * u + v * v
            inside = q < 1
            rz = p.get('rz', min(p['r']))
            z = np.where(inside, p.get('cz', 0.0) + rz * np.sqrt(np.clip(1 - q, 0, 1)), -1e4)
            zs.append(z)
            anyin |= inside
        Z = np.stack(zs)
        m = Z.max(0)
        sm = m + k * np.log(np.sum(np.exp(np.clip((Z - m) / k, -60, 0)), 0))
        self.mask = anyin
        self.Z = np.where(anyin, sm, 0.0).astype(np.float32)
        # normals
        Zs = blur(self.Z, 1.5 * S / 2)
        Zs = np.where(anyin, Zs, 0)
        step = 1.0 / (R * S)
        gy, gx = np.gradient(Zs, step)
        gx = np.clip(gx, -8, 8)
        gy = np.clip(gy, -8, 8)
        n = np.sqrt(gx * gx + gy * gy + 1)
        self.NX, self.NY, self.NZ = -gx / n, -gy / n, 1 / n
        return self.mask


WARM = np.array([1.0, 0.9, 0.8], np.float32)
LIGHT = np.array([0.0, -0.72, 0.69])
LIGHT = LIGHT / np.linalg.norm(LIGHT)


def shade_field(cv, amb=0.52, dif=0.56, bottom_ao=0.14):
    d = np.clip(cv.NX * LIGHT[0] + cv.NY * LIGHT[1] + cv.NZ * LIGHT[2], 0, 1)
    sh = amb + dif * d ** 0.85
    # darker where facing down / away (ambient occlusion-ish)
    sh *= 1 - bottom_ao * smoothstep(0.1, 0.9, cv.NY)
    return sh


def paint_fur(cv, base, tip, root, length, flow, density=1.05, width=(2, 3),
              droop=0.12, jitter=12.0, clump=10.0, seed=3, layer=None,
              undercoat=True, alpha=1.0, shade=None, fuzz=0.45, extra_guard=0.04,
              maskw=None):
    """Draw hair strands on an RGBA supersampled layer and return it.

    base/tip/root: (H,W,3) float colour fields; length: (H,W) world units;
    flow: tuple (fx, fy) of (H,W) direction fields.
    """
    rng = np.random.default_rng(seed)
    if shade is None:
        shade = shade_field(cv)
    if layer is None:
        layer = Image.new('RGBA', (cv.SW, cv.SH), (0, 0, 0, 0))
    mask = cv.mask if maskw is None else (maskw > 0.5)

    # undercoat: fill eroded mask with darkish shaded colour
    if undercoat:
        m = Image.fromarray((mask * 255).astype(np.uint8), 'L')
        m = m.filter(ImageFilter.MinFilter(int(R * S * 1.6) | 1)).filter(ImageFilter.GaussianBlur(R * S * 0.6))
        warmf = mix(WARM, np.ones(3, np.float32), np.clip(shade, 0, 1))
        under = mix(root, base, 0.55) * (shade[..., None] * 0.88) * warmf
        under = np.clip(under * 255, 0, 255).astype(np.uint8)
        uimg = Image.fromarray(under, 'RGB').convert('RGBA')
        a = (np.asarray(m, np.float32) * alpha).astype(np.uint8)
        uimg.putalpha(Image.fromarray(a, 'L'))
        layer = Image.alpha_composite(layer, uimg)

    # sample roots
    area = mask.sum() / (S * S)
    n = int(area * density)
    ys, xs = np.nonzero(mask)
    idx = rng.integers(0, len(xs), n)
    sx = xs[idx] + rng.random(n)
    sy = ys[idx] + rng.random(n)
    ix = np.clip(sx.astype(int), 0, cv.SW - 1)
    iy = np.clip(sy.astype(int), 0, cv.SH - 1)

    # clumping noise
    cn = value_noise((cv.SH, cv.SW), R * S * 5, rng) * math.radians(clump)
    bn = value_noise((cv.SH, cv.SW), R * S * 3, rng) * 0.07

    fx = flow[0][iy, ix]
    fy = flow[1][iy, ix]
    ang = np.arctan2(fy, fx) + cn[iy, ix] + rng.normal(0, math.radians(jitter), n)
    nz = cv.NZ[iy, ix]
    L = length[iy, ix] * (0.65 + 0.6 * rng.random(n)) * (1 + fuzz * (1 - nz)) * R * S
    z = cv.Z[iy, ix]
    order = np.argsort(z + rng.random(n) * 1.5)

    sh = shade[iy, ix] * (1 + bn[iy, ix]) * (1 + rng.normal(0, 0.05, n))
    warm = mix(WARM, np.ones(3, np.float32), np.clip(sh, 0, 1))
    shc = sh[:, None] * warm
    cb = base[iy, ix] * shc
    ct = tip[iy, ix] * shc
    cr = root[iy, ix] * shc * 0.95
    bend = rng.normal(0, 0.18, n)

    # PIL's ImageDraw overwrites (rather than blends) alpha on RGBA images, so the
    # hairs are drawn opaque on their own layer and composited afterwards.
    hl = Image.new('RGBA', (cv.SW, cv.SH), (0, 0, 0, 0))
    draw = ImageDraw.Draw(hl, 'RGBA')
    wlo, whi = width
    ws = rng.integers(wlo, whi + 1, n)
    a0 = int(235 * alpha)
    for k in order:
        x0, y0 = sx[k], sy[k]
        l = L[k]
        dx, dy = math.cos(ang[k]), math.sin(ang[k])
        # quadratic bezier with sideways bend + droop
        px_, py_ = -dy, dx
        cx = x0 + dx * l * 0.5 + px_ * bend[k] * l
        cy = y0 + dy * l * 0.5 + py_ * bend[k] * l
        ex = x0 + dx * l
        ey = y0 + dy * l + droop * l
        pts = []
        for t in (0.0, 0.34, 0.67, 1.0):
            u = 1 - t
            pts.append((u * u * x0 + 2 * u * t * cx + t * t * ex, u * u * y0 + 2 * u * t * cy + t * t * ey))
        c0 = np.clip(cr[k] * 0.55 + cb[k] * 0.45, 0, 1)
        c1 = np.clip(cb[k], 0, 1)
        c2 = np.clip(ct[k], 0, 1)
        w = int(ws[k])
        draw.line([pts[0], pts[1]], fill=(int(c0[0] * 255), int(c0[1] * 255), int(c0[2] * 255), a0), width=w)
        draw.line([pts[1], pts[2]], fill=(int(c1[0] * 255), int(c1[1] * 255), int(c1[2] * 255), a0), width=w)
        draw.line([pts[2], pts[3]], fill=(int(c2[0] * 255), int(c2[1] * 255), int(c2[2] * 255), a0), width=max(1, w - 1))

    # sparse long guard hairs
    ng = int(n * extra_guard)
    gk = rng.integers(0, n, ng)
    for k in gk:
        x0, y0 = sx[k], sy[k]
        l = L[k] * 1.6
        dx, dy = math.cos(ang[k]), math.sin(ang[k])
        ex, ey = x0 + dx * l, y0 + dy * l + droop * l * 1.4
        c = np.clip(ct[k] * 1.15 + 0.05, 0, 1)
        draw.line([(x0, y0), (ex, ey)], fill=(int(c[0] * 255), int(c[1] * 255), int(c[2] * 255), 255), width=1)
    ha = np.asarray(hl.getchannel('A'), np.float32)
    ha = np.where(ha > 0, 255.0 * alpha, 0).astype(np.uint8)
    hl.putalpha(Image.fromarray(ha, 'L'))
    return Image.alpha_composite(layer, hl)


def finish(cv, layer):
    """Downsample the supersampled layer to final resolution."""
    return layer.resize((cv.W, cv.H), Image.LANCZOS)


def fade_alpha(img, cv, fn):
    """multiply alpha by fn(X, Y) evaluated in world coords at final res"""
    X, Y = _grid(img)
    wx = cv.x0 + X / R
    wy = cv.y0 + Y / R
    a = np.asarray(img.getchannel('A'), np.float32) * np.clip(fn(wx, wy), 0, 1)
    img.putalpha(Image.fromarray(a.astype(np.uint8), 'L'))
    return img


def flow_from(cv, vx, vy, out=0.5):
    """combine a base flow with an outward-normal component (silhouette fuzz)"""
    fx = vx + out * cv.NX
    fy = vy + out * cv.NY
    n = np.sqrt(fx * fx + fy * fy) + 1e-6
    return fx / n, fy / n


def col(hexs):
    hexs = hexs.lstrip('#')
    return np.array([int(hexs[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def field(cv, c):
    return np.broadcast_to(np.asarray(c, np.float32), cv.X.shape + (3,)).copy()


# --------------------------------------------------------------------------
# skin / eye painters on the FINAL resolution image (crisp details)
# --------------------------------------------------------------------------

def _grid(img):
    W, H = img.size
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    return xs + 0.5, ys + 0.5


def over(img, rgb, a):
    """alpha-composite a colour field (H,W,3 0..1) with alpha (H,W 0..1)"""
    rgb = np.clip(rgb * 255, 0, 255).astype(np.uint8)
    a = np.clip(a * 255, 0, 255).astype(np.uint8)
    top = Image.fromarray(rgb, 'RGB').convert('RGBA')
    top.putalpha(Image.fromarray(a, 'L'))
    return Image.alpha_composite(img, top)


def paint_eye(img, cv, cx, cy, rx, ry, ang=0.0, look=(0.0, 0.0), rim=0.35):
    """Glossy black hamster eye with soft window reflection."""
    X, Y = _grid(img)
    px, py = cv.fpx(cx, cy)
    rxp, ryp = rx * R, ry * R
    a = math.radians(ang)
    dx, dy = X - px, Y - py
    lx = (dx * math.cos(a) + dy * math.sin(a)) / rxp
    ly = (-dx * math.sin(a) + dy * math.cos(a)) / ryp
    q = np.sqrt(lx * lx + ly * ly)
    # dark lid rim
    rimw = 1 - smoothstep(1.0, 1.0 + rim, q)
    img = over(img, np.broadcast_to(col('#2a1d16'), X.shape + (3,)), rimw * 0.85)
    inside = 1 - smoothstep(0.93, 1.02, q)
    # eyeball: near-black with faint brown depth at bottom
    t = np.clip(ly * 0.5 + 0.5, 0, 1)
    eye = mix(col('#050304'), col('#2b1a12'), smoothstep(0.55, 1.0, t) * smoothstep(0.2, 0.9, q))
    eye = mix(eye, col('#000000'), smoothstep(0.85, 1.0, q) * 0.6)
    img = over(img, eye, inside)
    # big soft reflection (window) upper-front
    hx = lx - (-0.28 + look[0]); hy = ly - (-0.36 + look[1])
    hq = np.sqrt((hx / 0.36) ** 2 + (hy / 0.26) ** 2)
    hl = (1 - smoothstep(0.55, 1.0, hq)) * inside * 0.9
    img = over(img, np.broadcast_to(np.array([1, 1, 1], np.float32), X.shape + (3,)), hl)
    # small sharp dot
    hx2 = lx - (0.12 + look[0]); hy2 = ly - (-0.5 + look[1])
    hq2 = np.sqrt(hx2 ** 2 + hy2 ** 2) / 0.1
    img = over(img, np.broadcast_to(np.array([1, 1, 1], np.float32), X.shape + (3,)), (1 - smoothstep(0.5, 1.0, hq2)) * inside)
    # faint lower rim reflection (wet)
    lq = np.abs(q - 0.8)
    lw = (1 - smoothstep(0.0, 0.1, lq)) * smoothstep(0.3, 0.7, ly) * inside * 0.35
    img = over(img, np.broadcast_to(col('#b8a08c'), X.shape + (3,)), lw)
    return img


def paint_skin(img, cv, c, r, a, c_in, c_out, soft=0.2, alpha=1.0, gloss=0.0, noise_amp=0.0, seed=5):
    """Paint a soft-edged skin blob (nose, paw pads, ear) at final res."""
    X, Y = _grid(img)
    px, py = cv.fpx(*c)
    aa = math.radians(a)
    dx, dy = X - px, Y - py
    lx = (dx * math.cos(aa) + dy * math.sin(aa)) / (r[0] * R)
    ly = (-dx * math.sin(aa) + dy * math.cos(aa)) / (r[1] * R)
    q = np.sqrt(lx * lx + ly * ly)
    if noise_amp:
        rng = np.random.default_rng(seed)
        q = q + value_noise(q.shape, 3, rng) * noise_amp
    w = (1 - smoothstep(1 - soft, 1.0, q)) * alpha
    c3 = mix(col(c_in), col(c_out), smoothstep(0.2, 1.0, q))
    # simple top light
    c3 = c3 * (1.0 + 0.18 * np.clip(-ly, -1, 1))[..., None]
    if gloss:
        g = (1 - smoothstep(0.0, 0.45, np.sqrt((lx + 0.15) ** 2 + (ly + 0.45) ** 2))) * gloss
        c3 = mix(c3, np.array([1, 1, 1], np.float32), g)
    return over(img, c3, w)
