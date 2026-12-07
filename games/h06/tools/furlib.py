"""Procedural fur / soft-material renderer used to generate the hamster and
scene sprites for games/h06.  numpy + scipy + pycairo only.

Coordinates: every part is described in *logical* units (the game's 1600x900
scene units).  A part is rendered at `scale` sprite pixels per logical unit.
"""
import math
import numpy as np
import cairo
from scipy import ndimage

RNG = np.random.default_rng(7)


def rng(seed):
    return np.random.default_rng(seed)


# ---------------------------------------------------------------- SDF helpers
def sd_ellipse(X, Y, cx, cy, rx, ry, rot=0.0):
    x = X - cx
    y = Y - cy
    if rot:
        c, s = math.cos(rot), math.sin(rot)
        x, y = c * x + s * y, -s * x + c * y
    k = np.sqrt((x / rx) ** 2 + (y / ry) ** 2)
    return (k - 1.0) * min(rx, ry)


def sd_circle(X, Y, cx, cy, r):
    return np.sqrt((X - cx) ** 2 + (Y - cy) ** 2) - r


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def noise(shape, sigma, seed, octaves=1):
    """Smooth value noise in [-1,1] (approx)."""
    r = rng(seed)
    out = np.zeros(shape)
    amp = 1.0
    tot = 0.0
    for o in range(octaves):
        n = r.standard_normal(shape)
        n = ndimage.gaussian_filter(n, sigma / (2 ** o), mode="wrap")
        n /= (n.std() + 1e-9)
        out += amp * n
        tot += amp
        amp *= 0.5
    out /= tot
    return np.clip(out / 2.0, -1, 1)


# ---------------------------------------------------------------- grid
class Grid:
    def __init__(self, W, H, ox, oy, scale):
        self.W, self.H, self.ox, self.oy, self.s = W, H, ox, oy, scale
        px = (np.arange(W) + 0.5 - ox) / scale
        py = (np.arange(H) + 0.5 - oy) / scale
        self.X, self.Y = np.meshgrid(px, py)

    def to_px(self, x, y):
        return x * self.s + self.ox, y * self.s + self.oy

    def sample(self, arr, x, y):
        """nearest sample of arr at logical coords (arrays)."""
        px = np.clip((x * self.s + self.ox).astype(int), 0, self.W - 1)
        py = np.clip((y * self.s + self.oy).astype(int), 0, self.H - 1)
        return arr[py, px]


def normals_from_sdf(g, sdf, round_r, blur=1.5):
    d = np.clip(-sdf, 0, None)
    t = np.clip(d / round_r, 0, 1)
    z = np.sqrt(1 - (1 - t) ** 2) * round_r
    z = ndimage.gaussian_filter(z, blur)
    gy, gx = np.gradient(z)
    gx *= g.s
    gy *= g.s
    nz = np.ones_like(z)
    l = np.sqrt(gx * gx + gy * gy + nz * nz)
    return -gx / l, -gy / l, nz / l, z


def sdf_gradient(g, sdf):
    gy, gx = np.gradient(sdf)
    l = np.sqrt(gx * gx + gy * gy) + 1e-9
    return gx / l, gy / l


def lighting(nx, ny, nz, key=(-0.42, -0.62, 0.66), amb=0.50, kd=0.62,
             rim=(0.55, -0.83), rim_k=0.30, rim_col=(1.0, 0.86, 0.62), bounce=0.22):
    kx, ky, kz = key
    kl = math.sqrt(kx * kx + ky * ky + kz * kz)
    diff = np.clip((nx * kx + ny * ky + nz * kz) / kl, 0, 1)
    # wrap lighting for soft fur look
    diff = (diff + 0.25) / 1.25
    shade = amb + kd * diff + bounce * np.clip(ny, 0, 1) * (1 - nz)
    rl = math.hypot(*rim)
    rimv = np.clip((nx * rim[0] + ny * rim[1]) / rl, 0, 1) * (1 - nz) ** 1.5
    rimv = rimv * rim_k
    out = np.stack([shade + rimv * rim_col[0], shade + rimv * rim_col[1],
                    shade + rimv * rim_col[2]], -1)
    return out


# ---------------------------------------------------------------- surfaces
def new_surface(W, H):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
    return s, cairo.Context(s)


def surface_to_rgba(s):
    s.flush()
    W, H = s.get_width(), s.get_height()
    buf = np.frombuffer(s.get_data(), np.uint8).reshape(H, s.get_stride() // 4, 4)[:, :W]
    b, gch, r, a = [buf[..., i].astype(np.float64) / 255 for i in range(4)]
    with np.errstate(divide="ignore", invalid="ignore"):
        af = np.where(a > 0, a, 1)
        rgb = np.stack([r / af, gch / af, b / af], -1)
    return np.concatenate([np.clip(rgb, 0, 1), a[..., None]], -1)


def rgba_to_surface(rgba):
    H, W = rgba.shape[:2]
    s, _ = new_surface(W, H)
    s.flush()
    stride = s.get_stride()
    buf = np.ndarray((H, stride // 4, 4), np.uint8, buffer=s.get_data())
    a = np.clip(rgba[..., 3], 0, 1)
    rgb = np.clip(rgba[..., :3], 0, 1) * a[..., None]
    buf[:, :W, 0] = (rgb[..., 2] * 255 + 0.5).astype(np.uint8)
    buf[:, :W, 1] = (rgb[..., 1] * 255 + 0.5).astype(np.uint8)
    buf[:, :W, 2] = (rgb[..., 0] * 255 + 0.5).astype(np.uint8)
    buf[:, :W, 3] = (a * 255 + 0.5).astype(np.uint8)
    s.mark_dirty()
    return s


def over(dst, src):
    """alpha composite src over dst (both float RGBA straight alpha)."""
    sa = src[..., 3:4]
    da = dst[..., 3:4]
    oa = sa + da * (1 - sa)
    with np.errstate(divide="ignore", invalid="ignore"):
        rgb = (src[..., :3] * sa + dst[..., :3] * da * (1 - sa)) / np.where(oa > 0, oa, 1)
    return np.concatenate([rgb, oa], -1)


def save_png(rgba, path):
    from PIL import Image
    a = (np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(a, "RGBA").save(path, optimize=True)


def save_rgb(rgb, path, quality=None):
    from PIL import Image
    a = (np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)
    im = Image.fromarray(a, "RGB")
    if path.endswith(".jpg"):
        im.save(path, quality=quality or 88, optimize=True, progressive=True)
    else:
        im.save(path, optimize=True)


def trim_save(rgba, path, pad=4):
    """crop transparent border; return (x0,y0) offset of crop in sprite px."""
    a = rgba[..., 3]
    ys, xs = np.where(a > 0.004)
    if len(xs) == 0:
        save_png(rgba, path)
        return 0, 0, rgba.shape[1], rgba.shape[0]
    x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad + 1, rgba.shape[1])
    y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad + 1, rgba.shape[0])
    save_png(rgba[y0:y1, x0:x1], path)
    return int(x0), int(y0), int(x1 - x0), int(y1 - y0)


# ---------------------------------------------------------------- fur
def fur_part(g, sdf, color, flow, *, density=0.9, length=7.0, width=0.55,
             round_r=30.0, edge_out=0.55, edge_band=10.0, light=None,
             seed=1, clump=0.35, tip_dark=0.0, tip_light=0.10,
             undercoat_shrink=1.5, guard=0.04, alpha=0.85, extra_shade=None,
             len_field=None, curl=0.0, passes=(0.80, 0.92, 1.0)):
    """Render a furry blob.
    sdf: (H,W) logical-unit signed distance (neg inside)
    color: callable(ctx dict) -> (H,W,3) base albedo
    flow: callable(X,Y) -> (fx,fy) hair direction (logical)
    """
    R = rng(seed)
    nx, ny, nz, z = normals_from_sdf(g, sdf, round_r)
    gx, gy = sdf_gradient(g, sdf)  # outward
    C = dict(X=g.X, Y=g.Y, sdf=sdf, nx=nx, ny=ny, nz=nz, z=z, gx=gx, gy=gy)
    alb = color(C)
    lit = lighting(nx, ny, nz, **(light or {}))
    if extra_shade is not None:
        lit = lit * extra_shade(C)[..., None]
    col = np.clip(alb * lit, 0, 1.2)

    # ---- hair direction field
    fx, fy = flow(g.X, g.Y)
    nn = noise(sdf.shape, 6 * g.s, seed + 11)
    ang = np.arctan2(fy, fx) + nn * clump
    fx, fy = np.cos(ang), np.sin(ang)
    eb = smoothstep(-edge_band, 0.0, sdf) * edge_out
    fx = fx * (1 - eb) + gx * eb
    fy = fy * (1 - eb) + gy * eb
    l = np.sqrt(fx * fx + fy * fy) + 1e-9
    fx /= l
    fy /= l

    # ---- undercoat
    a_under = smoothstep(0.0, -undercoat_shrink - 1.0, sdf)
    under = np.concatenate([ndimage.gaussian_filter(col, (1.2, 1.2, 0)) * 0.86, a_under[..., None]], -1)
    surf = rgba_to_surface(under)
    ctx = cairo.Context(surf)
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)

    # ---- strands
    inside = np.argwhere(sdf < -0.2)
    area = len(inside) / (g.s * g.s)
    N = int(area * density)
    if N == 0:
        return surface_to_rgba(surf), C
    pick = inside[R.integers(0, len(inside), N)]
    ry = (pick[:, 0] + R.random(N) - g.oy) / g.s
    rx = (pick[:, 1] + R.random(N) - g.ox) / g.s
    # draw downstream strands first (sort by projection onto flow)
    fxs = g.sample(fx, rx, ry)
    fys = g.sample(fy, rx, ry)
    order = np.argsort(-(rx * np.mean(fxs) + ry * np.mean(fys)) + R.normal(0, 3, N))
    rx, ry = rx[order], ry[order]
    Ls = length * np.exp(R.normal(0, 0.28, N))
    if len_field is not None:
        Ls = Ls * g.sample(len_field, rx, ry)
    guard_m = R.random(N) < guard
    Ls[guard_m] *= 1.9
    steps = 4
    pts = np.zeros((N, steps + 1, 2))
    pts[:, 0, 0], pts[:, 0, 1] = rx, ry
    cx, cy = rx.copy(), ry.copy()
    bend = R.normal(0, curl + 0.05, N)
    for k in range(steps):
        dx = g.sample(fx, cx, cy)
        dy = g.sample(fy, cx, cy)
        a = np.arctan2(dy, dx) + bend * (k + 1) / steps
        cx = cx + np.cos(a) * Ls / steps
        cy = cy + np.sin(a) * Ls / steps
        pts[:, k + 1, 0], pts[:, k + 1, 1] = cx, cy
    rc = g.sample(col, rx, ry)
    br = np.exp(R.normal(0, 0.10, N))[:, None]
    rc = np.clip(rc * br, 0, 1)
    tipc = np.clip(rc * (1 + tip_light) * (1 - tip_dark), 0, 1)
    tipc[guard_m] = np.clip(rc[guard_m] * 1.25 + 0.05, 0, 1)
    W_ = width * g.s * np.exp(R.normal(0, 0.2, N))
    W_[guard_m] *= 0.7
    # passes: different brightness layers so the top hairs read on top
    npass = len(passes)
    for i in range(N):
        p = pts[i] * g.s
        p[:, 0] += g.ox
        p[:, 1] += g.oy
        ps = passes[min(int(i * npass / N), npass - 1)]
        c0 = rc[i] * ps
        c1 = tipc[i] * ps
        grad = cairo.LinearGradient(p[0, 0], p[0, 1], p[-1, 0], p[-1, 1])
        grad.add_color_stop_rgba(0, c0[0], c0[1], c0[2], alpha)
        grad.add_color_stop_rgba(1, c1[0], c1[1], c1[2], alpha * 0.55)
        ctx.set_source(grad)
        ctx.set_line_width(W_[i])
        ctx.move_to(p[0, 0], p[0, 1])
        ctx.curve_to(p[1, 0], p[1, 1], p[2, 0], p[2, 1], p[3, 0], p[3, 1])
        ctx.line_to(p[4, 0], p[4, 1])
        ctx.stroke()
    return surface_to_rgba(surf), C


def soft_shadow(W, H, cx, cy, rx, ry, strength=0.5, blur=8):
    yy, xx = np.mgrid[0:H, 0:W]
    k = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    a = np.clip(1 - k, 0, 1) ** 1.5 * strength
    a = ndimage.gaussian_filter(a, blur)
    out = np.zeros((H, W, 4))
    out[..., 3] = a
    return out


def mix(a, b, t):
    t = np.asarray(t)
    if t.ndim == 2:
        t = t[..., None]
    return a * (1 - t) + b * t


def C3(hexs):
    hexs = hexs.lstrip("#")
    return np.array([int(hexs[i:i + 2], 16) / 255 for i in (0, 2, 4)])


# ---------------------------------------------------------------- heightfields
def lumps(shape, n, sigma, seed, amp=1.0, weights=None, mask=None):
    """sum of n gaussian lumps of size sigma (px).  returns height + impulse idx"""
    r = rng(seed)
    H, W = shape
    imp = np.zeros(shape)
    ys = r.integers(0, H, n)
    xs = r.integers(0, W, n)
    w = r.uniform(0.5, 1.0, n) if weights is None else weights
    if mask is not None:
        keep = mask[ys, xs]
        ys, xs, w = ys[keep], xs[keep], w[keep]
    np.add.at(imp, (ys, xs), w)
    h = ndimage.gaussian_filter(imp, sigma) * (2 * np.pi * sigma * sigma) * amp
    return h


def shade_height(h, k=1.0, L=(-0.45, -0.65, 0.62), amb=0.55, kd=0.55):
    gy, gx = np.gradient(h)
    nx, ny, nz = -gx * k, -gy * k, np.ones_like(h)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx / l, ny / l, nz / l
    Lx, Ly, Lz = L
    ll = math.sqrt(Lx * Lx + Ly * Ly + Lz * Lz)
    diff = np.clip((nx * Lx + ny * Ly + nz * Lz) / ll, 0, 1)
    return amb + kd * diff, (nx, ny, nz)


def ao_from_height(h, sigma, k):
    """cavity term: darker where below local average."""
    m = ndimage.gaussian_filter(h, sigma)
    return np.clip(1 + (h - m) * k, 0.35, 1.15)


def pieces(H, W, n, rmin, rmax, seed, flat=0.6, rot_jit=math.pi, base_fn=None,
           amp=(0.6, 1.0), mask=None, crinkle=0.0):
    """stack n soft elliptical pieces; returns height (H,W), index map, piece params.
    height of a piece = base(cx,cy) + amp*(1-r^2)^0.5 ; topmost wins."""
    r = rng(seed)
    h = np.full((H, W), -1e9)
    idx = np.full((H, W), -1, int)
    if mask is not None:
        pts = np.argwhere(mask)
        pick = pts[r.integers(0, len(pts), n)]
        cys = pick[:, 0] + r.random(n)
        cxs = pick[:, 1] + r.random(n)
    else:
        cxs = r.uniform(-rmax, W + rmax, n)
        cys = r.uniform(-rmax, H + rmax, n)
    rx = r.uniform(rmin, rmax, n)
    ry = rx * r.uniform(flat * 0.7, flat * 1.3, n)
    rot = r.uniform(-rot_jit, rot_jit, n)
    am = r.uniform(amp[0], amp[1], n) * rx
    for i in range(n):
        R_ = int(max(rx[i], ry[i])) + 2
        x0, x1 = int(cxs[i]) - R_, int(cxs[i]) + R_ + 1
        y0, y1 = int(cys[i]) - R_, int(cys[i]) + R_ + 1
        xa, xb, ya, yb = max(x0, 0), min(x1, W), max(y0, 0), min(y1, H)
        if xa >= xb or ya >= yb:
            continue
        yy, xx = np.mgrid[ya:yb, xa:xb]
        dx, dy = xx - cxs[i], yy - cys[i]
        c, s_ = math.cos(rot[i]), math.sin(rot[i])
        u = (c * dx + s_ * dy) / rx[i]
        v = (-s_ * dx + c * dy) / ry[i]
        # wobbly outline
        ang = np.arctan2(v, u)
        wob = 1 + 0.18 * np.sin(3 * ang + i) + 0.10 * np.sin(5 * ang + 2 * i)
        r2 = (u * u + v * v) / (wob * wob)
        inside = r2 < 1
        b = base_fn(cxs[i], cys[i]) if base_fn else 0.0
        hh = b + am[i] * np.sqrt(np.clip(1 - r2, 0, 1))
        sub_h = h[ya:yb, xa:xb]
        sub_i = idx[ya:yb, xa:xb]
        m = inside & (hh > sub_h)
        sub_h[m] = hh[m]
        sub_i[m] = i
    if crinkle:
        h = h + noise((H, W), 1.5, seed + 9) * crinkle
    return h, idx, n
