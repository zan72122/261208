"""Food sprites, tissue sprite and environment textures (soil, tunnel wall,
sand, wallpaper, wooden desk).  Run from repo root:
    python3 games/h03/tools/gen_objects.py
"""
import json
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(__file__))
from furlib import smoothstep, mix, col, value_noise, blur

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
OUT = os.path.join(GAME, 'shots', 'sprites')
TEX = os.path.join(GAME, 'shots', 'tex')
os.makedirs(OUT, exist_ok=True)
os.makedirs(TEX, exist_ok=True)
MANIFEST = os.path.join(OUT, 'manifest.json')
manifest = json.load(open(MANIFEST)) if os.path.exists(MANIFEST) else {}

R = 2.5
SS = 4
rng = np.random.default_rng(7)


def grid(w, h):
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    return xs + 0.5, ys + 0.5


def to_img(rgb, a):
    rgb = np.clip(rgb * 255, 0, 255).astype(np.uint8)
    a = np.clip(a * 255, 0, 255).astype(np.uint8)
    im = Image.fromarray(rgb, 'RGB').convert('RGBA')
    im.putalpha(Image.fromarray(a, 'L'))
    return im


def shaded_blob(w, h, profile_q, color, gloss=0.4, rim_dark=0.35, light=(-0.35, -0.6, 0.72), amb=0.62, dif=0.45, sp=14):
    """profile_q: (H,W) normalized radius field (q<1 inside). Returns (rgb, alpha, normal)"""
    q = profile_q
    inside = q < 1
    z = np.sqrt(np.clip(1 - q * q, 0, 1))
    gy, gx = np.gradient(blur(z.astype(np.float32), 1.2))
    gx *= w / 3
    gy *= h / 3
    n = np.sqrt(gx * gx + gy * gy + 1)
    nx, ny, nz = -gx / n, -gy / n, 1 / n
    L = np.array(light)
    L = L / np.linalg.norm(L)
    d = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
    sh = amb + dif * d
    rgb = color * sh[..., None]
    rgb *= (1 - rim_dark * smoothstep(0.6, 1.0, q))[..., None]
    # specular
    hx, hy, hz = L[0], L[1], L[2] + 1
    hn = math.sqrt(hx * hx + hy * hy + hz * hz)
    spec = np.clip((nx * hx + ny * hy + nz * hz) / hn, 0, 1) ** sp * gloss
    rgb = rgb + spec[..., None]
    a = 1 - smoothstep(0.96, 1.0, q)
    return rgb, a


def save_sprite(name, im, anchors=None):
    im.save(os.path.join(OUT, name + '.png'), optimize=True)
    e = {'w': im.size[0], 'h': im.size[1], 'ox': im.size[0] / 2, 'oy': im.size[1] / 2}
    if anchors:
        e['a'] = anchors
    manifest[name] = e
    print('saved', name, im.size)


def seed_sunflower(i):
    L, Wd = 12.0, 6.0
    w, h = int((L + 4) * R * SS), int((Wd + 4) * R * SS)
    X, Y = grid(w, h)
    u = (X - w / 2) / (L / 2 * R * SS)
    v = (Y - h / 2) / (Wd / 2 * R * SS)
    # teardrop: narrower toward +u
    width = 1 - 0.38 * np.clip(u, 0, 1) ** 1.5 + 0.05 * np.clip(-u, 0, 1)
    q = np.sqrt(u * u + (v / width) ** 2)
    # stripes along the length
    ang = np.arcsin(np.clip(v / np.maximum(width * np.sqrt(np.clip(1 - u * u, 0.02, 1)), 1e-3), -1, 1))
    wob = value_noise((h, w), 14, rng) * 0.35
    stripes = np.sin(ang * 5.0 + wob + rng.random() * 3) * 0.5 + 0.5
    stripe = smoothstep(0.55, 0.75, stripes)
    noise = value_noise((h, w), 10, rng) * 0.08
    base = mix(col('#2a2624'), col('#d8d3c6'), stripe * 0.9)
    base = mix(base, col('#6d6660'), smoothstep(0.85, 1, np.abs(u)) * 0.4)
    base = base * (1 + noise[..., None])
    rgb, a = shaded_blob(w, h, q, base, gloss=0.12, rim_dark=0.25, sp=8)
    im = to_img(rgb, a).resize((w // SS, h // SS), Image.LANCZOS)
    return im


def kernel_corn(i):
    Wd, Hh = 8.0, 8.5
    w, h = int((Wd + 4) * R * SS), int((Hh + 4) * R * SS)
    X, Y = grid(w, h)
    u = (X - w / 2) / (Wd / 2 * R * SS)
    v = (Y - h / 2) / (Hh / 2 * R * SS)
    width = 1 - 0.45 * np.clip(v, 0, 1) ** 1.3
    q = (np.abs(u / width) ** 2.6 + np.abs(v) ** 2.6) ** (1 / 2.6)
    base = mix(col('#f0b84a'), col('#d98a2b'), smoothstep(-0.6, 0.9, v))
    base = mix(base, col('#f8e3b0'), (1 - smoothstep(0.0, 0.45, np.sqrt((u * 0.8) ** 2 + (v + 0.5) ** 2))) * 0.7)
    base = base * (1 + value_noise((h, w), 8, rng)[..., None] * 0.05)
    rgb, a = shaded_blob(w, h, q, base, gloss=0.22, rim_dark=0.22, sp=10)
    return to_img(rgb, a).resize((w // SS, h // SS), Image.LANCZOS)


def seed_pumpkin(i):
    L, Wd = 11.0, 6.5
    w, h = int((L + 4) * R * SS), int((Wd + 4) * R * SS)
    X, Y = grid(w, h)
    u = (X - w / 2) / (L / 2 * R * SS)
    v = (Y - h / 2) / (Wd / 2 * R * SS)
    width = 1 - 0.3 * np.clip(u, 0, 1) ** 2
    q = np.sqrt(u * u + (v / width) ** 2)
    base = mix(col('#f3ecd9'), col('#d9ccad'), smoothstep(0.75, 0.95, q))
    base = base * (1 + value_noise((h, w), 12, rng)[..., None] * 0.04)
    rgb, a = shaded_blob(w, h, q * 1.0, base, gloss=0.12, rim_dark=0.15, sp=8)
    return to_img(rgb, a).resize((w // SS, h // SS), Image.LANCZOS)


def pellet(i):
    L, Wd = 10.0, 5.5
    w, h = int((L + 4) * R * SS), int((Wd + 4) * R * SS)
    X, Y = grid(w, h)
    u = (X - w / 2) / (L / 2 * R * SS)
    v = (Y - h / 2) / (Wd / 2 * R * SS)
    q = (np.abs(u) ** 4 + np.abs(v) ** 2.2) ** (1 / 2.6)
    n = value_noise((h, w), 4, rng)
    base = mix(col('#b48a5a'), col('#8a6440'), smoothstep(-0.3, 0.6, n))
    specks = (value_noise((h, w), 2, rng) > 0.55).astype(np.float32)
    base = mix(base, col('#e2cda5'), specks * 0.5)
    rgb, a = shaded_blob(w, h, q, base, gloss=0.08, rim_dark=0.25)
    return to_img(rgb, a).resize((w // SS, h // SS), Image.LANCZOS)


def carrot(i):
    Wd, Hh = 10.0, 8.0
    w, h = int((Wd + 4) * R * SS), int((Hh + 4) * R * SS)
    X, Y = grid(w, h)
    u = (X - w / 2) / (Wd / 2 * R * SS)
    v = (Y - h / 2) / (Hh / 2 * R * SS)
    q = (np.abs(u) ** 3 + np.abs(v) ** 3) ** (1 / 3)
    core = np.sqrt((u * 1.4) ** 2 + (v * 1.4) ** 2)
    base = mix(col('#f7a440'), col('#e3661b'), smoothstep(0.2, 0.9, core))
    base = base * (1 + value_noise((h, w), 6, rng)[..., None] * 0.06)
    rgb, a = shaded_blob(w, h, q, base, gloss=0.2, rim_dark=0.2, sp=10)
    return to_img(rgb, a).resize((w // SS, h // SS), Image.LANCZOS)


def tissue():
    """crumpled white tissue square"""
    size = 46
    w = h = int(size * R * SS)
    X, Y = grid(w, h)
    u = (X - w / 2) / (w / 2)
    v = (Y - h / 2) / (h / 2)
    edge = value_noise((h, w), w / 6, rng) * 0.07
    q = np.maximum(np.abs(u * 1.05 + edge), np.abs(v * 1.05 - edge))
    hmap = value_noise((h, w), w / 5, rng) * 0.6 + value_noise((h, w), w / 14, rng) * 0.3
    gy, gx = np.gradient(blur(hmap.astype(np.float32), 3))
    gx *= 40
    gy *= 40
    n = np.sqrt(gx * gx + gy * gy + 1)
    d = np.clip((-gx * -0.3 + -gy * -0.6 + 0.75) / n, 0, 1)
    sh = 0.72 + 0.32 * d
    rgb = col('#fbfaf7') * sh[..., None]
    rgb = mix(rgb, col('#d9e4ee'), smoothstep(0.75, 0.98, q) * 0.25)
    a = (1 - smoothstep(0.9, 0.98, q)) * 0.97
    im = to_img(rgb, a).resize((w // SS, h // SS), Image.LANCZOS)
    return im


# ----------------------------------------------------------------- textures

def soil(w, h, dark=0.0, seed=3, name='soil'):
    r = np.random.default_rng(seed)
    X, Y = grid(w, h)
    n1 = value_noise((h, w), 90, r)
    n2 = value_noise((h, w), 24, r)
    n3 = value_noise((h, w), 6, r)
    depth = Y / h
    base = mix(col('#7a5236'), col('#55361f'), smoothstep(0.0, 1.0, depth))
    # faint strata
    strata = np.sin(Y / h * 26 + n1 * 2.5) * 0.5 + 0.5
    base = mix(base, base * 1.12, smoothstep(0.7, 1.0, strata) * 0.5)
    rgb = base * (1 + n1[..., None] * 0.10 + n2[..., None] * 0.08 + n3[..., None] * 0.10)
    im = Image.fromarray(np.clip(rgb * 255, 0, 255).astype(np.uint8), 'RGB')
    d = ImageDraw.Draw(im, 'RGBA')
    area = w * h
    # grains
    for _ in range(int(area / 30)):
        x, y = r.random() * w, r.random() * h
        s = r.random() * 1.6 + 0.4
        if r.random() < 0.5:
            c = (int(150 + r.random() * 60), int(110 + r.random() * 40), int(75 + r.random() * 30), int(60 + r.random() * 120))
        else:
            c = (int(20 + r.random() * 30), int(12 + r.random() * 20), int(8 + r.random() * 12), int(60 + r.random() * 120))
        d.ellipse([x - s, y - s * 0.8, x + s, y + s * 0.8], fill=c)
    # coco coir fibers
    for _ in range(int(area / 900)):
        x, y = r.random() * w, r.random() * h
        L = 8 + r.random() * 26
        a = r.normal(0, 0.6)
        pts = []
        for k in range(5):
            t = k / 4
            pts.append((x + math.cos(a + t * r.normal(0, 0.5)) * L * t, y + math.sin(a + t * r.normal(0, 0.5)) * L * t))
        tone = r.random()
        c = (int(95 + tone * 70), int(55 + tone * 40), int(28 + tone * 20), int(110 + r.random() * 100))
        d.line(pts, fill=c, width=1)
    # small pebbles
    for _ in range(int(area / 9000)):
        x, y = r.random() * w, r.random() * h
        s = 2 + r.random() ** 2 * 7
        g = 90 + r.random() * 70
        tint = r.random() * 20
        d.ellipse([x - s, y - s * 0.75, x + s, y + s * 0.75], fill=(int(g), int(g - 12 + tint * 0.3), int(g - 25), 255))
        d.ellipse([x - s * 0.55, y - s * 0.6, x + s * 0.25, y - s * 0.05], fill=(255, 245, 230, 60))
        d.arc([x - s, y - s * 0.75, x + s, y + s * 0.75], 20, 160, fill=(20, 12, 8, 110), width=1)
    # bark bits
    for _ in range(int(area / 30000)):
        x, y = r.random() * w, r.random() * h
        s = 3 + r.random() * 6
        a = r.random() * math.pi
        pts = [(x + math.cos(a + k * 2.1 + r.random() * 0.5) * s * (0.6 + r.random() * 0.6),
                y + math.sin(a + k * 2.1 + r.random() * 0.5) * s * 0.5) for k in range(3)]
        d.polygon(pts, fill=(int(60 + r.random() * 30), int(36 + r.random() * 16), 20, 230))
    im = im.filter(ImageFilter.GaussianBlur(0.4))
    if dark:
        a = np.asarray(im, np.float32) / 255
        a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6)), np.float32) / 255
        a = a * (1 - dark) * np.array([1.0, 0.92, 0.86])
        im = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8), 'RGB')
    im.save(os.path.join(TEX, name + '.jpg'), quality=86)
    print('saved tex', name, im.size)


def sand(w, h):
    r = np.random.default_rng(9)
    X, Y = grid(w, h)
    n = value_noise((h, w), 20, r) * 0.05 + value_noise((h, w), 3, r) * 0.08
    rgb = col('#e9dcc0') * (1 + n[..., None])
    im = Image.fromarray(np.clip(rgb * 255, 0, 255).astype(np.uint8), 'RGB')
    d = ImageDraw.Draw(im, 'RGBA')
    for _ in range(w * h // 12):
        x, y = r.random() * w, r.random() * h
        g = int(170 + r.random() * 80)
        d.point((x, y), fill=(g, int(g * 0.94), int(g * 0.82), 160))
    im.save(os.path.join(TEX, 'sand.jpg'), quality=88)


def wallpaper(w, h):
    r = np.random.default_rng(12)
    X, Y = grid(w, h)
    n = value_noise((h, w), 40, r) * 0.025 + value_noise((h, w), 2, r) * 0.02
    stripe = (np.sin(X / w * math.pi * 2 * 8) * 0.5 + 0.5)
    rgb = mix(col('#f1e6d2'), col('#ebdcc4'), smoothstep(0.55, 0.75, stripe))
    rgb = rgb * (1 + n[..., None])
    im = Image.fromarray(np.clip(rgb * 255, 0, 255).astype(np.uint8), 'RGB')
    d = ImageDraw.Draw(im, 'RGBA')
    # tiny printed flowers (tiling grid)
    for gx in range(8):
        for gy in range(4):
            cx = (gx + 0.5) * w / 8 + ((gy % 2) * w / 16)
            cy = (gy + 0.5) * h / 4
            for k in range(5):
                a = k * 2 * math.pi / 5
                px, py = cx + math.cos(a) * 4, cy + math.sin(a) * 4
                d.ellipse([px - 2.6, py - 2.6, px + 2.6, py + 2.6], fill=(222, 178, 160, 120))
            d.ellipse([cx - 1.8, cy - 1.8, cx + 1.8, cy + 1.8], fill=(232, 200, 120, 160))
    im.save(os.path.join(TEX, 'wall.jpg'), quality=88)


def wood(w, h):
    r = np.random.default_rng(21)
    X, Y = grid(w, h)
    n = np.asarray(Image.fromarray(((value_noise((h, w // 10), 12, r) + 1) * 127).astype(np.uint8)).resize((w, h), Image.BICUBIC), np.float32) / 127 - 1
    rings = np.sin((Y / 5.0 + n * 9) * 1.0) * 0.5 + 0.5
    fine = value_noise((h, w), 2, r) * 0.04
    rgb = mix(col('#c79a68'), col('#a97b4c'), smoothstep(0.4, 0.95, rings))
    rgb = rgb * (1 + fine[..., None] + n[..., None] * 0.05)
    im = Image.fromarray(np.clip(rgb * 255, 0, 255).astype(np.uint8), 'RGB')
    im.save(os.path.join(TEX, 'wood.jpg'), quality=86)


if __name__ == '__main__':
    for i in range(3):
        save_sprite('food_sun%d' % i, seed_sunflower(i))
    for i in range(2):
        save_sprite('food_corn%d' % i, kernel_corn(i))
    save_sprite('food_pump0', seed_pumpkin(0))
    save_sprite('food_pellet0', pellet(0))
    save_sprite('food_carrot0', carrot(0))
    save_sprite('tissue', tissue())
    json.dump(manifest, open(MANIFEST, 'w'), indent=1)
    with open(os.path.join(GAME, 'sprites.js'), 'w') as f:
        f.write('// generated by tools/gen_sprites.py + gen_objects.py\nwindow.SPR_RES = %s;\nwindow.SPR = %s;\n'
                % (R, json.dumps(manifest, separators=(',', ':'))))
    soil(1900, 820, name='soil')
    soil(1900, 820, dark=0.5, seed=3, name='soil_back')
    sand(300, 120)
    wallpaper(512, 256)
    wood(1024, 160)
