"""Render every pose with fur and pack them into a sprite atlas.

usage: python3 build_atlas.py [cache_dir] [names,...]
Outputs (relative to games/h02/):
  assets/hamster.webp      colour sprites (RGBA)
  assets/hamster_rim.webp  rim-light mask (white RGB, mask in alpha)
  assets/hamster.json      frame rects, origins and anchor points
  shots/hamster_sheet.jpg  contact sheet of all frames
"""
import json, os, sys, zlib
from multiprocessing import Pool
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import poses  # noqa
import render_fur  # noqa

PXCM = 56
BOX = (8.4, 7.2, 4.2, 0.6)
CACHE = sys.argv[1] if len(sys.argv) > 1 else '/tmp/hamster_cache'


def job(name):
    import render_fur
    path = os.path.join(CACHE, name + '.npz')
    if os.path.exists(path):
        return name
    rgba, rim, anc = render_fur.render(poses.get(name), px_per_cm=PXCM, ss=3, box=BOX,
                                       seed=zlib.crc32(name.encode()) % 1000)
    np.savez_compressed(path, rgba=rgba.astype(np.float32), rim=rim.astype(np.float32),
                        anc=json.dumps(anc))
    print('rendered', name, flush=True)
    return name


def eye_opening(rgba, ex, ey, eo):
    """ellipse fitted to the visible (dark, glossy) part of the near eye, in output pixels:
    [cx, cy, major, minor, angle]; None when the lids are shut"""
    if eo <= 0.05:
        return None
    H, W = rgba.shape[:2]
    x0, x1 = int(max(0, ex - 34)), int(min(W, ex + 34))
    y0, y1 = int(max(0, ey - 34)), int(min(H, ey + 34))
    sub = rgba[y0:y1, x0:x1]
    lum = sub[..., :3] @ np.array([0.3, 0.59, 0.11])
    w = np.clip((0.16 - lum) / 0.08, 0, 1) * (sub[..., 3] > 0.9)
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float64)
    w = w * (((xx - ex) ** 2 + (yy - ey) ** 2) < 26 ** 2)
    m = w.sum()
    if m < 10:
        return None
    cx, cy = (w * xx).sum() / m, (w * yy).sum() / m
    cxx = (w * (xx - cx) ** 2).sum() / m
    cyy = (w * (yy - cy) ** 2).sum() / m
    cxy = (w * (xx - cx) * (yy - cy)).sum() / m
    ev, evec = np.linalg.eigh(np.array([[cxx, cxy], [cxy, cyy]]))
    a, b = 2 * np.sqrt(max(ev[1], 1e-6)), 2 * np.sqrt(max(ev[0], 1e-6))
    ang = float(np.arctan2(evec[1, 1], evec[0, 1]))
    return [float(cx), float(cy), float(a), float(b), ang]


def main():
    os.makedirs(CACHE, exist_ok=True)
    names = sys.argv[2].split(',') if len(sys.argv) > 2 else sorted(poses.TABLE)
    with Pool(3) as p:
        p.map(job, names, chunksize=1)
    names = sorted(poses.TABLE)
    ox = BOX[2] * PXCM
    oy = (BOX[1] - BOX[3]) * PXCM
    frames = []
    for n in names:
        d = np.load(os.path.join(CACHE, n + '.npz'))
        rgba, rim = d['rgba'], d['rim']
        # anchors come straight from the model (cheap), so new anchor kinds need no re-render
        anc = render_fur.anchors_for(poses.get(n), px_per_cm=PXCM, box=BOX)
        eyo = eye_opening(rgba, anc['eye'][0], anc['eye'][1], anc['eo'])
        if eyo:
            anc['eyeO'] = eyo
        a = rgba[..., 3]
        ys, xs = np.nonzero(a > 0.004)
        y0, y1 = max(0, ys.min() - 2), min(a.shape[0], ys.max() + 3)
        x0, x1 = max(0, xs.min() - 2), min(a.shape[1], xs.max() + 3)
        frames.append(dict(name=n, rgba=rgba[y0:y1, x0:x1], rim=rim[y0:y1, x0:x1],
                           ox=ox - x0, oy=oy - y0, anc=anc, x0=x0, y0=y0))
    # shelf packing
    AW = 2048
    frames.sort(key=lambda f: -f['rgba'].shape[0])
    x = y = shelf = 0
    for f in frames:
        h, w = f['rgba'].shape[:2]
        if x + w > AW:
            x = 0
            y += shelf + 2
            shelf = 0
        f['ax'], f['ay'] = x, y
        x += w + 2
        shelf = max(shelf, h)
    AH = y + shelf
    atlas = np.zeros((AH, AW, 4), np.float32)
    rimA = np.zeros((AH, AW, 4), np.float32)
    meta = dict(pxPerCm=PXCM, frames={})
    for f in frames:
        h, w = f['rgba'].shape[:2]
        atlas[f['ay']:f['ay'] + h, f['ax']:f['ax'] + w] = f['rgba']
        rimA[f['ay']:f['ay'] + h, f['ax']:f['ax'] + w, :3] = 1.0
        rimA[f['ay']:f['ay'] + h, f['ax']:f['ax'] + w, 3] = np.clip(f['rim'] * 1.6, 0, 1) * f['rgba'][..., 3]
        anc = {}
        for k, v in f['anc'].items():
            if k == 'headdir':
                anc[k] = [round(v[0], 3), round(v[1], 3)]
            elif k == 'eo':
                anc[k] = round(v, 2)
            elif k == 'eyeO':
                anc[k] = [round(v[0] - ox, 1), round(v[1] - oy, 1), round(v[2], 1), round(v[3], 1), round(v[4], 3)]
            elif k.startswith('foot_'):
                anc[k] = [round(v[0] - ox, 1), round(v[1] - oy, 1), v[2]]
            else:   # relative to the origin (ground point under the body)
                anc[k] = [round(v[0] - ox, 1), round(v[1] - oy, 1)]
        meta['frames'][f['name']] = dict(x=f['ax'], y=f['ay'], w=w, h=h,
                                         ox=round(f['ox'], 1), oy=round(f['oy'], 1), a=anc)
    os.makedirs(os.path.join(ROOT, 'assets'), exist_ok=True)
    # premultiplied-free RGBA -> 8 bit
    im = Image.fromarray((np.clip(atlas, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
    im.save(os.path.join(ROOT, 'assets', 'hamster.webp'), quality=90, method=6, alpha_quality=100)
    rm = Image.fromarray((np.clip(rimA, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
    rm.save(os.path.join(ROOT, 'assets', 'hamster_rim.webp'), quality=80, method=6, alpha_quality=90)
    with open(os.path.join(ROOT, 'assets', 'hamster.json'), 'w') as fp:
        json.dump(meta, fp, separators=(',', ':'))
    # same data as a script, so the game also runs from file:// (no fetch)
    with open(os.path.join(ROOT, 'assets', 'hamster_meta.js'), 'w') as fp:
        fp.write('window.HAMSTER_META=' + json.dumps(meta, separators=(',', ':')) + ';\n')
    # contact sheet for the record
    bg = np.ones((AH, AW, 3), np.float32) * np.array([0.30, 0.29, 0.27])
    comp = atlas[..., :3] * atlas[..., 3:] + bg * (1 - atlas[..., 3:])
    os.makedirs(os.path.join(ROOT, 'shots'), exist_ok=True)
    Image.fromarray((comp * 255).astype(np.uint8)).save(os.path.join(ROOT, 'shots', 'hamster_sheet.jpg'), quality=90)
    print('atlas', AW, AH, len(frames))


if __name__ == '__main__':
    main()
