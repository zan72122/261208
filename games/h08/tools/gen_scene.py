"""Generate scene textures and small props for games/h08.

Run:  python3 games/h08/tools/gen_scene.py
"""
import os, sys, math
import numpy as np
import cv2
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from furlib import ellipse_sdf, smoothstep, hex2rgb, mix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ASSETS = os.path.join(ROOT, 'assets')
SHOTS = os.path.join(ROOT, 'shots')
rng = np.random.default_rng(5)


def periodic_noise(h, w, cells_y, cells_x, octaves=4, seed=0, wrap_y=False):
    """Value noise that tiles horizontally (and vertically if wrap_y)."""
    r = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        cy, cx = cells_y * 2 ** o, cells_x * 2 ** o
        g = r.uniform(-1, 1, (cy + 1, cx + 1)).astype(np.float32)
        g[:, -1] = g[:, 0]
        if wrap_y:
            g[-1, :] = g[0, :]
        up = cv2.resize(g, (w + w // cx, h + h // cy), interpolation=cv2.INTER_CUBIC)
        # resample exactly onto the grid so the ends line up
        ys = np.linspace(0, cy, h, endpoint=wrap_y is False)
        xs = np.linspace(0, cx, w, endpoint=False)
        yi = np.clip(ys, 0, cy)
        X, Y = np.meshgrid(xs, yi)
        x0 = np.floor(X).astype(int); y0 = np.floor(Y).astype(int)
        fx = X - x0; fy = Y - y0
        x1 = (x0 + 1) % (cx + 1); y1 = np.clip(y0 + 1, 0, cy)
        x0 = x0 % (cx + 1); y0 = np.clip(y0, 0, cy)
        sx = fx * fx * (3 - 2 * fx); sy = fy * fy * (3 - 2 * fy)
        v = (g[y0, x0] * (1 - sx) + g[y0, x1] * sx) * (1 - sy) + (g[y1, x0] * (1 - sx) + g[y1, x1] * sx) * sy
        out += v * amp
        tot += amp
        amp *= 0.5
    return out / tot


def save(arr, name, mode='RGBA'):
    arr = np.clip(arr, 0, 1)
    Image.fromarray((arr * 255 + 0.5).astype(np.uint8), mode).save(os.path.join(ASSETS, name), optimize=True)


def save_jpg(arr, name, q=88):
    arr = np.clip(arr, 0, 1)
    Image.fromarray((arr * 255 + 0.5).astype(np.uint8), 'RGB').save(os.path.join(ASSETS, name), quality=q)


# ---------------------------------------------------------------- floor
def floor_tile():
    PX = 14                      # px per cm (screen-space)
    W = 2048                     # ~146 cm repeat
    rows = 10                    # board rows (12 cm deep each -> 4.2 cm on screen)
    row_h = int(round(4.2 * PX))
    H = row_h * rows
    img = np.zeros((H, W, 3), np.float32)
    base = hex2rgb('#a6764c')
    grain_n = periodic_noise(H, W, 40, 6, 3, seed=1)
    fine = periodic_noise(H, W, 160, 64, 2, seed=2)
    ys = np.arange(H)[:, None].repeat(W, 1).astype(np.float32)
    xs = np.arange(W)[None, :].repeat(H, 0).astype(np.float32)
    for r in range(rows):
        y0 = r * row_h
        # board joints for this row (wrap around)
        n_b = rng.integers(1, 3)
        joints = np.sort(rng.uniform(0, W, n_b))
        bounds = list(joints) + [joints[0] + W]
        for b in range(n_b):
            xa, xb = bounds[b], bounds[b + 1]
            tone = rng.uniform(0.86, 1.12)
            hue = rng.uniform(-0.04, 0.04)
            col = base * tone + np.array([hue, hue * 0.3, -hue], np.float32)
            sel_x = ((xs - xa) % W) < (xb - xa)
            sel = sel_x & (ys >= y0) & (ys < y0 + row_h)
            # grain: stretched wavy streaks inside the board
            phase = rng.uniform(0, 100)
            g = np.sin((ys - y0) * 0.9 + grain_n * 9 + phase) * 0.5 + 0.5
            g = g ** 3
            c = col[None, None, :] * (1 - 0.13 * g[..., None]) * (1 + 0.06 * fine[..., None])
            img[sel] = c[sel]
        # seam (dark groove) at the bottom edge of each row + soft bevel
        seam = np.exp(-((ys - (y0 + row_h - 0.5)) / 1.1) ** 2)
        img *= (1 - 0.55 * seam[..., None])
        bevel = np.exp(-((ys - (y0 + 1.5)) / 1.5) ** 2)
        img *= (1 + 0.08 * bevel[..., None])
        for j in joints:
            jm = np.exp(-(((xs - j + W / 2) % W - W / 2) / 1.0) ** 2) * ((ys >= y0) & (ys < y0 + row_h))
            img *= (1 - 0.5 * jm[..., None])
    save_jpg(img, 'floor.jpg')
    return img


# ---------------------------------------------------------------- bedding
def bedding():
    W, H = 1240, 260  # 62 x 13 cm at 20 px/cm (screen-space top surface)
    img = np.zeros((H, W, 3), np.float32) + hex2rgb('#d9c7a5')
    n = periodic_noise(H, W, 8, 30, 3, seed=5)
    img *= (1 + 0.12 * n[..., None])
    alpha = np.ones((H, W), np.float32)
    canvas = (img * 255).astype(np.uint8).copy()
    # thousands of curly shavings
    for i in range(9000):
        x = rng.uniform(0, W); y = rng.uniform(0, H)
        L = rng.uniform(10, 34) * (0.6 + 0.4 * y / H)
        a = rng.uniform(-0.5, 0.5) + (0 if rng.uniform() < 0.7 else math.pi / 2)
        curv = rng.uniform(-0.08, 0.08)
        tone = rng.uniform(0.75, 1.12)
        col = np.clip(hex2rgb('#e8d8b8') * tone, 0, 1)
        pts = []
        px, py = x, y
        for k in range(6):
            pts.append((int(px * 4), int(py * 4)))
            px += math.cos(a) * L / 6
            py += math.sin(a) * L / 6 * 0.45
            a += curv * 3
        c = tuple(int(v * 255) for v in col[::-1])  # BGR not needed (we use RGB arrays)
        c = tuple(int(v * 255) for v in col)
        cv2.polylines(canvas, [np.array(pts, np.int32)], False, c, rng.integers(2, 4), cv2.LINE_AA, shift=2)
        if rng.uniform() < 0.5:
            shadow = tuple(int(v * 255 * 0.72) for v in col)
            pts2 = [(p[0], p[1] + 6) for p in pts]
            cv2.polylines(canvas, [np.array(pts2, np.int32)], False, shadow, 1, cv2.LINE_AA, shift=2)
    img = canvas.astype(np.float32) / 255
    # darker toward the back (top) a bit
    ys = np.arange(H)[:, None].astype(np.float32)
    img *= (0.82 + 0.18 * ys / H)[..., None]
    # ragged top edge
    edge = periodic_noise(1, W, 1, 40, 3, seed=9)[0]
    top = 6 + edge * 5
    alpha = smoothstep(top[None, :] - 2, top[None, :] + 2, ys)
    save(np.dstack([img, alpha]), 'bedding.png')


# ---------------------------------------------------------------- seeds
def seeds():
    W, H, SS = 120, 64, 4
    out = []
    for v in range(3):
        r = np.random.default_rng(100 + v)
        ys, xs = np.mgrid[0:H * SS, 0:W * SS].astype(np.float32) / SS
        # teardrop: wide rounded back, pointed tip on the right
        t = (xs - 10) / 100
        half = 22 * np.sqrt(np.clip(t, 0, 1)) * np.clip(1 - t, 0, 1) ** 0.65 * 1.9
        cy = 32 + 3 * np.sin(t * math.pi) * (1 if v != 1 else -1)
        d = np.abs(ys - cy) - half
        inside = (d < 0) & (t > 0) & (t < 1)
        u = np.clip((ys - cy) / np.maximum(half, 1e-3), -1, 1)  # across
        col = np.zeros(ys.shape + (3,), np.float32) + hex2rgb('#1f1c1b')
        # stripes along the length
        stripe_pos = [-0.62, -0.18, 0.28, 0.7]
        for sp in stripe_pos:
            sp2 = sp + r.uniform(-0.06, 0.06)
            w = 0.09 + r.uniform(0, 0.05)
            s = np.exp(-((u - sp2) / w) ** 2) * (0.6 + 0.4 * np.sin(t * 9 + r.uniform(0, 6)) ** 2)
            col = mix(col, hex2rgb('#e6dfd0')[None, None, :], np.clip(s * 1.1, 0, 1))
        # shading as a cylinder + gloss
        shade = 0.62 + 0.42 * np.sqrt(np.clip(1 - u ** 2, 0, 1)) - 0.12 * u
        col = col * shade[..., None]
        gloss = np.exp(-(((u + 0.45) / 0.22) ** 2)) * smoothstep(0.1, 0.4, t) * smoothstep(0.95, 0.6, t)
        col = col + gloss[..., None] * 0.12
        a = inside.astype(np.float32)
        rgba = np.dstack([np.clip(col, 0, 1), a])
        prem = rgba[..., :3] * a[..., None]
        prem = cv2.resize(prem, (W, H), interpolation=cv2.INTER_AREA)
        a2 = cv2.resize(a, (W, H), interpolation=cv2.INTER_AREA)
        rgb = prem / np.maximum(a2[..., None], 1e-4)
        save(np.dstack([rgb, a2]), f'seed{v}.png')


# ---------------------------------------------------------------- moon
def moon():
    S = 360
    ys, xs = np.mgrid[0:S, 0:S].astype(np.float32)
    c = S / 2
    r = np.sqrt((xs - c) ** 2 + (ys - c) ** 2) / (S * 0.46)
    inside = smoothstep(1.0, 0.985, r)
    n = periodic_noise(S, S, 3, 3, 5, seed=21, wrap_y=True)
    n2 = periodic_noise(S, S, 12, 12, 3, seed=22, wrap_y=True)
    maria = smoothstep(0.05, 0.35, n)
    col = mix(np.broadcast_to(hex2rgb('#fbf6e6'), (S, S, 3)), hex2rgb('#c9c3b4')[None, None, :], maria * 0.75)
    col = col * (1 + 0.05 * n2[..., None])
    # soft bright ray crater (lower left) like the real full moon
    d = np.sqrt((xs - S * 0.4) ** 2 + (ys - S * 0.78) ** 2) / (S * 0.03)
    col += (0.08 * np.exp(-d ** 2))[..., None]
    limb = 1 - 0.22 * np.clip(r, 0, 1) ** 3
    col *= limb[..., None]
    save(np.dstack([np.clip(col, 0, 1), inside]), 'moon.png')


# ---------------------------------------------------------------- fabric / rug / wall tiles
def tiles():
    S = 256
    ys, xs = np.mgrid[0:S, 0:S].astype(np.float32)
    n = periodic_noise(S, S, 8, 8, 3, seed=31, wrap_y=True)
    weave = (np.sin(xs * math.pi / 2) * np.sin(ys * math.pi / 2)) * 0.5
    fab = 0.88 + 0.12 * weave + 0.025 * n
    g = np.dstack([fab] * 3)
    save_jpg(g, 'fabric.jpg', 90)          # grey-scale multiplier tile

    S = 512
    ys, xs = np.mgrid[0:S, 0:S].astype(np.float32)
    n = periodic_noise(S, S, 6, 6, 4, seed=33, wrap_y=True)
    n2 = periodic_noise(S, S, 64, 64, 2, seed=34, wrap_y=True)
    knit = (np.sin(xs * math.pi / 3 + np.sin(ys * math.pi / 6) * 1.2) * 0.5 + 0.5)
    rug = 0.86 + 0.08 * knit + 0.05 * n + 0.06 * n2
    save_jpg(np.dstack([rug] * 3), 'rug.jpg', 90)

    n = periodic_noise(S, S, 10, 10, 5, seed=35, wrap_y=True)
    wall = 0.95 + 0.05 * n
    save_jpg(np.dstack([wall] * 3), 'wall.jpg', 90)


if __name__ == '__main__':
    os.makedirs(ASSETS, exist_ok=True)
    floor_tile()
    bedding()
    seeds()
    moon()
    tiles()
    print('done')
