"""Extra fur layers for the hamster (run after gen_hamster.py).

  ham_body_sleek.png   the same body, but with the fur pulled flat and combed
                       backwards (what the coat looks like while the body is
                       stretched long / squashed flat). Blended in per slice at
                       runtime according to the local stretch.
  ham_rim_{body,head}_{f,b}.png
                       rim light: only the fuzzy outer fringe of the coat, lit
                       from the upper-front (f, the nose side) or upper-back (b).
                       Added on top of the night grade so the fur edge catches the
                       moonlight / night light.

Run:  python3 games/h08/tools/gen_hamster_fx.py
"""
import os, sys
import numpy as np
import cv2
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from furlib import FurCanvas, smoothstep, value_noise, mix, save_rgba, hex2rgb
import gen_hamster as G

ASSETS, SHOTS = G.ASSETS, G.SHOTS
W, H, SS = G.W, G.H, G.SS


def render_sleek():
    fc = FurCanvas(W, H, SS, seed=7)
    fc.set_sdf(G.body_sdf(fc.X, fc.Y, 0.0), dome=105)
    col, white, tipc, tip_prob = G.colour_fields(fc)   # same rng order -> same colours
    X, Y = fc.X, fc.Y
    # combed flat: straight backwards, hugging the outline near the edge
    fx = -np.ones_like(X)
    fy = np.clip((Y - 300) / 520, -0.25, 0.25)
    tx, ty = -fc.out_y, fc.out_x
    sgn = np.sign(tx * fx + ty * fy + 1e-4)
    tx, ty = tx * sgn, ty * sgn
    we = np.exp(-fc.dist / 12.0)
    fx = mix(fx, tx, we * 0.9)
    fy = mix(fy, ty, we * 0.9)
    ang = np.arctan2(fy, fx) + value_noise(X.shape, 30 * SS, fc.rng, 2) * 0.06
    fx, fy = np.cos(ang).astype(np.float32), np.sin(ang).astype(np.float32)
    L = G.length_field(fc, white) * 1.35
    shade = fc.shading(light=(-0.3, -0.9, 0.45), ambient=0.36, diffuse=0.86, wrap=0.35)
    shade = shade + 0.22 * np.clip(fc.normal[..., 1], 0, 1) + 0.12 * white
    shade *= 1 - 0.30 * smoothstep(405, 440, Y)
    # anisotropic sheen: a long glossy band along the back where the hairs lie parallel
    ny = fc.normal[..., 1]
    sheen = np.exp(-((ny + 0.5) / 0.2) ** 2) * (1 - white) * 0.32
    sheen += np.exp(-((ny - 0.1) / 0.15) ** 2) * (1 - white) * 0.10
    shade = shade + sheen
    rgba = fc.render(col, shade, fx, fy, L, density=1.2, tip_color=tipc,
                     tip_prob=tip_prob * 0.4, edge_push=0.08, edge_band=6,
                     angle_noise=0.04, jitter=0.04, curl=0.025, root_dark=0.9)
    # keep the fluffy outline of the normal coat (so the cross-fade never changes the
    # silhouette); only the coat inside the outline is combed flat
    normal = np.asarray(Image.open(os.path.join(ASSETS, 'ham_body.png'))).astype(np.float32) / 255
    sl = rgba.astype(np.float32) / 255
    m = (normal[..., 3] > 0.5).astype(np.uint8)
    dist = cv2.distanceTransform(m, cv2.DIST_L2, 5)
    inner = smoothstep(3.0, 11.0, dist)[..., None]
    # match the local brightness of the normal coat (the per-slice cross-fade must not show
    # as bands); the combed strands and a little of the sheen remain
    lp = lambda x: cv2.GaussianBlur(x, (0, 0), 14)
    wgt = (m > 0).astype(np.float32)[..., None]
    n_lp = lp(normal[..., :3] * wgt) / np.maximum(lp(wgt[..., 0])[..., None], 1e-3)
    s_lp = lp(sl[..., :3] * wgt) / np.maximum(lp(wgt[..., 0])[..., None], 1e-3)
    ratio = np.clip(n_lp / np.maximum(s_lp, 1e-3), 0.6, 1.2)
    sl_rgb = np.clip(sl[..., :3] * (1 + 0.85 * (ratio - 1)), 0, 1)
    out = normal.copy()
    out[..., :3] = mix(normal[..., :3], sl_rgb, inner)
    # the combed hair lies flatter: pull the outer fringe in a little
    out[..., 3] = normal[..., 3] * (0.75 + 0.25 * smoothstep(0.0, 3.0, dist))
    # ham_body.png is already cut at the neck, so this is the body layer as it is
    return (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)


def rim_layers():
    head = np.asarray(Image.open(os.path.join(ASSETS, 'ham_head.png'))).astype(np.float32) / 255
    body = np.asarray(Image.open(os.path.join(ASSETS, 'ham_body.png'))).astype(np.float32) / 255
    a = np.maximum(head[..., 3], body[..., 3])
    rgb = np.where(head[..., 3:4] > body[..., 3:4], head[..., :3], body[..., :3])
    # how far inside the silhouette (final px)
    m = (a > 0.5).astype(np.uint8)
    dist = cv2.distanceTransform(m, cv2.DIST_L2, 5)
    band = np.exp(-dist / 4.5)
    band = np.where(m > 0, band, 1.0) * a          # keep the loose hair tips
    # outward direction from a blurred coverage gradient
    ab = cv2.GaussianBlur(a, (0, 0), 6)
    gy, gx = np.gradient(ab)
    ln = np.sqrt(gx * gx + gy * gy) + 1e-6
    ox, oy = -gx / ln, -gy / ln
    # no rim at the ground contact
    ground = smoothstep(440, 405, np.mgrid[0:H, 0:W][0].astype(np.float32))
    # bright, slightly golden light (strand colour shows through)
    lum = np.clip(rgb * 1.5 + 0.25, 0, 1)
    rim_rgb = mix(lum, np.ones_like(lum), 0.45)
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    t = (ys - 150) / 290
    nx = 448 - 26 * t
    head_m = smoothstep(nx - 8, nx + 8, xs)
    body_m = smoothstep(nx + 40, nx + 22, xs)
    out = {}
    for key, L in (('f', (0.62, -0.78)), ('b', (-0.62, -0.78))):
        d = np.clip(ox * L[0] + oy * L[1], 0, 1) ** 1.3
        alpha = np.clip(band * d * ground * 1.15, 0, 1)
        for part, pm in (('head', head_m), ('body', body_m)):
            al = alpha * pm
            arr = np.dstack([rim_rgb * (al[..., None] > 0.004), al])   # empty pixels -> 0 (smaller PNG)
            out[f'{part}_{key}'] = (np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
    return out


def preview(sleek, rims):
    body = Image.open(os.path.join(ASSETS, 'ham_body.png'))
    head = Image.open(os.path.join(ASSETS, 'ham_head.png'))
    tiles = []
    # 1: normal vs sleek body
    for b in (body, Image.fromarray(sleek)):
        im = Image.new('RGBA', (W, H), (52, 46, 58, 255))
        im.alpha_composite(b); im.alpha_composite(head)
        tiles.append(im)
    # 2: night look with rim light from front / back
    for k in ('f', 'b'):
        im = Image.new('RGBA', (W, H), (20, 22, 40, 255))
        im.alpha_composite(body); im.alpha_composite(head)
        arr = np.asarray(im).astype(np.float32)
        arr[..., :3] *= np.array([0.42, 0.44, 0.62])
        for part in ('body', 'head'):
            r = rims[f'{part}_{k}'].astype(np.float32)
            arr[..., :3] += r[..., :3] * (r[..., 3:4] / 255) * 0.9
        tiles.append(Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)))
    out = Image.new('RGBA', (W * 2, H * 2))
    for i, t in enumerate(tiles):
        out.paste(t, ((i % 2) * W, (i // 2) * H))
    out.convert('RGB').save(os.path.join(SHOTS, 'gen_hamster_fx_preview.jpg'), quality=88)


def main():
    sleek = render_sleek()
    save_rgba(sleek, os.path.join(ASSETS, 'ham_body_sleek.png'))
    rims = rim_layers()
    for k, arr in rims.items():
        save_rgba(arr, os.path.join(ASSETS, f'ham_rim_{k}.png'))
    preview(sleek, rims)
    print('done')


if __name__ == '__main__':
    main()
