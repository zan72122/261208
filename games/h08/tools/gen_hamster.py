"""Generate the Syrian (golden) hamster sprite layers for games/h08.

Run:  python3 games/h08/tools/gen_hamster.py
Outputs PNG layers to games/h08/assets/ and a preview to games/h08/shots/.
All coordinates are in final sprite pixels (720 x 480, facing right, ground y=440).
"""
import os, sys, json, math
import numpy as np
import cv2
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from furlib import (FurCanvas, ellipse_sdf, smin, smoothstep, value_noise,
                    hex2rgb, mix, save_rgba)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ASSETS = os.path.join(ROOT, 'assets')
SHOTS = os.path.join(ROOT, 'shots')
os.makedirs(ASSETS, exist_ok=True)
os.makedirs(SHOTS, exist_ok=True)

W, H, SS = 720, 480, 3
GROUND = 440

# palette (golden Syrian hamster)
GOLD = hex2rgb('#d48a43')
GOLD_TOP = hex2rgb('#ad6a31')
GOLD_SIDE = hex2rgb('#e5a560')
GOLD_FACE = hex2rgb('#dc964f')
CREAM = hex2rgb('#f6efe4')
CREAM_SH = hex2rgb('#e9dccb')
FLASH = hex2rgb('#8e6b55')
TICK = hex2rgb('#5a3a22')       # dark agouti tips
TIP_LIGHT = hex2rgb('#f0c27e')  # light golden tips
EYE_RING = hex2rgb('#7a5236')

EYE = (560, 276, 22)
NOSE = (664, 334)
NECK_PIVOT = (455, 340)


def body_sdf(X, Y, cheek_full=0.0):
    rump = ellipse_sdf(X, Y, 250, 298, 146, 144)
    body = ellipse_sdf(X, Y, 345, 292, 160, 140)
    shoulder = ellipse_sdf(X, Y, 420, 300, 110, 118)
    belly = ellipse_sdf(X, Y, 350, 392, 200, 46)
    head = ellipse_sdf(X, Y, 528, 302, 116, 106, -0.08)
    snout = ellipse_sdf(X, Y, 614, 322, 56, 48, 0.25)
    cheek = ellipse_sdf(X, Y, 522, 348, 92 + 26 * cheek_full, 68 + 22 * cheek_full)
    d = smin(rump, body, 40)
    d = smin(d, shoulder, 40)
    d = smin(d, belly, 30)
    d = smin(d, head, 34)
    d = smin(d, snout, 26)
    d = smin(d, cheek, 30)
    # flatten against the ground
    g = Y - (GROUND - 4)
    d = -smin(-d, -g, 10)
    return d


def belly_line(X, nz):
    xs = [80, 150, 300, 400, 460, 510, 560, 600, 640, 700]
    ys = [404, 400, 392, 378, 356, 326, 310, 306, 300, 296]
    yb = np.interp(X, xs, ys).astype(np.float32)
    return yb + nz * 9


def colour_fields(fc):
    X, Y, rng = fc.X, fc.Y, fc.rng
    nz = value_noise(X.shape, 40 * SS, rng)
    nz2 = value_noise(X.shape, 12 * SS, rng)
    yb = belly_line(X, nz)
    white = smoothstep(yb - 7, yb + 7, Y)
    ny = fc.normal[..., 1]
    top = smoothstep(0.05, 0.65, -ny) * (1 - white)
    col = mix(np.broadcast_to(GOLD, X.shape + (3,)), GOLD_SIDE[None, None, :],
              smoothstep(-0.1, 0.6, ny) * 0.8)
    col = mix(col, GOLD_TOP[None, None, :], top * 0.75)
    # face slightly brighter golden
    face = smoothstep(450, 520, X)
    col = mix(col, GOLD_FACE[None, None, :], face * 0.6 * (1 - top * 0.5))
    # mottling
    col = col * (1 + nz2[..., None] * 0.06)
    # cheek flash: darker band along the cheek/shoulder boundary
    t = np.clip((Y - 300) / 100, 0, 1)
    fxl = 505 - 62 * t
    flash = np.exp(-((X - fxl) / 13) ** 2) * smoothstep(300, 320, Y) * smoothstep(420, 395, Y)
    # white with slight shadow toward the bottom
    cream = mix(CREAM[None, None, :], CREAM_SH[None, None, :], smoothstep(390, 436, Y))
    col = mix(col, cream, white)
    col = mix(col, FLASH[None, None, :], flash * 0.55)
    # eye ring
    ex, ey, er = EYE
    rr = np.sqrt((X - ex) ** 2 + (Y - ey) ** 2)
    ring = np.exp(-((rr - er - 3) / 5) ** 2)
    col = mix(col, EYE_RING[None, None, :], ring * 0.45)
    # slightly lighter golden "eyebrow" above and behind the eye
    brow = np.exp(-(((X - ex + 18) / 30) ** 2 + ((Y - ey + 26) / 12) ** 2))
    col = mix(col, TIP_LIGHT[None, None, :], brow * 0.25)
    # pinkish whisker pad skin showing through near the nose
    nx_, ny_ = NOSE
    pad = np.exp(-(((X - nx_ + 22) / 24) ** 2 + ((Y - ny_ - 18) / 16) ** 2))
    col = mix(col, hex2rgb('#f1dcd4')[None, None, :], pad * 0.35)
    tipc = mix(np.broadcast_to(TICK, X.shape + (3,)), TIP_LIGHT[None, None, :],
               smoothstep(0.1, 0.9, (nz2 + 1) / 2) * 0.0)
    tip_prob = (top * 0.55 + (1 - white) * 0.12) * (1 - face * 0.6)
    # light tips on the sides catch the light
    return np.clip(col, 0, 1).astype(np.float32), white, tipc.astype(np.float32), tip_prob.astype(np.float32)


def flow_fields(fc, white):
    X, Y, rng = fc.X, fc.Y, fc.rng
    # radial from a point ahead of the nose -> hair points away from the face
    hx, hy = 690, 330
    rx, ry = X - hx, Y - hy
    ln = np.sqrt(rx ** 2 + ry ** 2) + 1e-3
    rx, ry = rx / ln, ry / ln
    # body: mostly backwards, bending downward lower on the flank
    bx = -np.ones_like(X)
    by = np.clip((Y - 230) / 110, -0.35, 1.6)
    bl = np.sqrt(bx ** 2 + by ** 2)
    bx, by = bx / bl, by / bl
    wh = smoothstep(430, 520, X)
    fx = mix(bx, rx, wh)
    fy = mix(by, ry, wh)
    # follow the outline near the edge
    tx, ty = -fc.out_y, fc.out_x
    sgn = np.sign(tx * fx + ty * fy + 1e-4)
    tx, ty = tx * sgn, ty * sgn
    we = np.exp(-fc.dist / 22.0)
    fx = mix(fx, tx, we * 0.8)
    fy = mix(fy, ty, we * 0.8)
    # belly hair hangs down
    fy = fy + white * 0.6 * smoothstep(360, 420, Y)
    ang = np.arctan2(fy, fx) + value_noise(X.shape, 26 * SS, rng, 2) * 0.42
    return np.cos(ang).astype(np.float32), np.sin(ang).astype(np.float32)


def length_field(fc, white):
    X, Y = fc.X, fc.Y
    L = np.full(X.shape, 14.5, np.float32)
    L = mix(L, 15.0, smoothstep(330, 140, X))          # fluffy rump
    L = mix(L, 8.0, smoothstep(460, 550, X))           # shorter on the head
    L = mix(L, 4.0, smoothstep(605, 665, X))           # very short at the nose
    L = mix(L, L * 1.15, white * smoothstep(350, 430, Y))
    ex, ey, er = EYE
    rr = np.sqrt((X - ex) ** 2 + (Y - ey) ** 2)
    L = mix(L, 3.5, smoothstep(er + 16, er, rr))
    return L


def render_full(cheek_full=0.0, seed=7):
    fc = FurCanvas(W, H, SS, seed=seed)
    fc.set_sdf(body_sdf(fc.X, fc.Y, cheek_full), dome=105)
    col, white, tipc, tip_prob = colour_fields(fc)
    fx, fy = flow_fields(fc, white)
    L = length_field(fc, white)
    shade = fc.shading(light=(-0.3, -0.9, 0.45), ambient=0.36, diffuse=0.86, wrap=0.35)
    # ambient occlusion near the ground and under the head
    # bounce light from the floor lifts the downward-facing (white) fur
    shade = shade + 0.22 * np.clip(fc.normal[..., 1], 0, 1) + 0.12 * white
    ao = 1 - 0.30 * smoothstep(405, 440, fc.Y)
    ao *= 1 - 0.22 * np.exp(-(((fc.X - 458) / 34) ** 2 + ((fc.Y - 405) / 34) ** 2))
    ao *= 1 - 0.12 * np.exp(-(((fc.X - 445) / 22) ** 2 + ((fc.Y - 230) / 60) ** 2))
    shade = shade * ao
    rgba = fc.render(col, shade, fx, fy, L, density=1.15, tip_color=tipc,
                     tip_prob=tip_prob, edge_push=0.5, edge_band=10, angle_noise=0.11, jitter=0.06)
    return fc, rgba


def split_head_body(rgba):
    """Head layer (rigid, can rotate about neck) and body layer (deformable)."""
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    # neck line slanting from (452,150) to (432,440)
    t = (ys - 150) / 290
    nx = 448 - 26 * t
    head_m = smoothstep(nx - 8, nx + 8, xs)
    body_m = smoothstep(nx + 40, nx + 22, xs)
    head = rgba.copy()
    head[..., 3] = (head[..., 3] * head_m).astype(np.uint8)
    body = rgba.copy()
    body[..., 3] = (body[..., 3] * body_m).astype(np.uint8)
    return head, body


def paint_face(head):
    """Mouth line, nostrils and whisker follicles painted onto the head layer."""
    img = head.astype(np.float32) / 255
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    nx, ny = NOSE
    # whisker follicle dots
    rng = np.random.default_rng(3)
    for i in range(16):
        cx = nx - 18 - rng.uniform(0, 26)
        cy = ny + 8 + rng.uniform(0, 20)
        d = np.exp(-(((xs - cx) / 1.4) ** 2 + ((ys - cy) / 1.4) ** 2))
        img[..., :3] = mix(img[..., :3], hex2rgb('#6b4b3c')[None, None, :], d * 0.5)
    # mouth: short vertical cleft under the nose and a curve back
    mouth = np.zeros((H, W), np.float32)
    cv2.line(mouth, (nx - 4, ny + 10), (nx - 6, ny + 22), 1.0, 2, cv2.LINE_AA)
    cv2.ellipse(mouth, (nx - 18, ny + 20), (13, 6), 0, 0, 120, 1.0, 2, cv2.LINE_AA)
    mouth = cv2.GaussianBlur(mouth, (0, 0), 0.8)
    img[..., :3] = mix(img[..., :3], hex2rgb('#7a4a42')[None, None, :], np.clip(mouth, 0, 1) * 0.7)
    return (np.clip(img, 0, 1) * 255).astype(np.uint8)


def render_cheek_pouch():
    """A bulging, stuffed cheek pouch overlay (drawn over the head, scaled in at runtime)."""
    CW, CH = 260, 220
    fc = FurCanvas(CW, CH, SS, seed=11)
    X, Y = fc.X, fc.Y
    sdf = ellipse_sdf(X, Y, 130, 118, 112, 88, 0.12)
    fc.set_sdf(sdf, dome=60)
    nz = value_noise(X.shape, 30 * SS, fc.rng)
    yb = 92 + nz * 7 + (X - 130) * -0.12
    white = smoothstep(yb - 8, yb + 8, Y)
    col = mix(np.broadcast_to(GOLD_FACE, X.shape + (3,)), CREAM[None, None, :], white)
    t = np.clip((Y - 80) / 120, 0, 1)
    flash = np.exp(-((X - (60 - 30 * t)) / 13) ** 2) * smoothstep(80, 100, Y)
    col = mix(col, FLASH[None, None, :], flash * 0.5)
    ang = np.arctan2(Y - 118, X - 300) + value_noise(X.shape, 18 * SS, fc.rng, 2) * 0.3
    fx, fy = np.cos(ang).astype(np.float32), np.sin(ang).astype(np.float32)
    L = np.full(X.shape, 8.5, np.float32)
    shade = fc.shading(light=(-0.35, -0.85, 0.55), ambient=0.5, diffuse=0.62)
    shade = shade * (1 - 0.25 * smoothstep(150, 205, Y))
    rgba = fc.render(col, shade, fx, fy, L, density=1.1, edge_push=0.4, edge_band=8)
    return rgba


def render_ear(far=False):
    EW, EH = 120, 130
    fc = FurCanvas(EW, EH, SS, seed=21 if not far else 22)
    X, Y = fc.X, fc.Y
    sdf = ellipse_sdf(X, Y, 60, 68, 33, 42, -0.22)
    sdf = np.maximum(sdf, Y - 118)  # cut flat base (joins head)
    sdf = np.where(Y > 112, np.maximum(sdf, (np.abs(X - 62) - 34)), sdf)
    fc.set_sdf(sdf, dome=14)
    # inner ear: pink skin with dark rim, outer edge greyish
    rr = ellipse_sdf(X, Y, 63, 70, 24, 32, -0.22)
    inner = smoothstep(4, -10, rr)
    skin = mix(np.broadcast_to(hex2rgb('#97786d'), X.shape + (3,)), hex2rgb('#e8b0aa')[None, None, :], inner)
    skin = mix(skin, hex2rgb('#cf918c')[None, None, :], smoothstep(-6, -24, rr) * 0.45)
    if far:
        skin = mix(np.broadcast_to(hex2rgb('#7e665d'), X.shape + (3,)), hex2rgb('#a98b84')[None, None, :], inner * 0.4) * 0.8
    shade = fc.shading(light=(-0.35, -0.85, 0.55), ambient=0.6, diffuse=0.5)
    # base layer only (skin), plus sparse fine hair at the base and the rim
    ang = np.full(X.shape, -math.pi / 2, np.float32) + value_noise(X.shape, 15 * SS, fc.rng, 2) * 0.5
    fx, fy = np.cos(ang).astype(np.float32), np.sin(ang).astype(np.float32)
    L = mix(np.full(X.shape, 2.5, np.float32), 7.0, smoothstep(85, 118, Y))
    hair_col = mix(skin, (GOLD_TOP * (0.62 if far else 1.0))[None, None, :], smoothstep(80, 118, Y) * 0.9)
    rgba = fc.render(hair_col, shade, fx, fy, L, density=0.35, base_erode=0.8,
                     edge_push=0.6, edge_band=3, width_root=1)
    return rgba


def render_feet():
    """Front paw and hind foot (pink, nearly hairless, tiny fingers/toes)."""
    out = {}
    specs = {
        # name: (W, H, palm ellipse, toes, fur-cuff y)
        'front': (70, 46, (30, 30, 17, 9, 0.0), [(44, 34, 6, 3.6, 0.35), (48, 31, 6, 3.4, 0.1), (49, 27, 5.5, 3.2, -0.2), (46, 23, 5, 3, -0.5)], 18),
        'hind': (120, 50, (58, 34, 44, 10, 0.0), [(100, 38, 8, 4.4, 0.3), (105, 35, 8, 4.2, 0.1), (107, 31, 7, 4, -0.15), (104, 27, 6.5, 3.6, -0.4)], 22),
    }
    for name, (FW, FH, palm, toes, cuff) in specs.items():
        fc = FurCanvas(FW, FH, SS, seed=31 if name == 'front' else 32)
        X, Y = fc.X, fc.Y
        d = ellipse_sdf(X, Y, *palm)
        for t in toes:
            d = smin(d, ellipse_sdf(X, Y, *t), 3.5)
        leg = ellipse_sdf(X, Y, palm[0] - 6, 10, palm[2] * 0.7, 18)
        d = smin(d, leg, 7)
        fc.set_sdf(d, dome=9)
        skin = np.broadcast_to(hex2rgb('#ebb4ae'), X.shape + (3,)).copy()
        # darker creases between toes, pale claws at the tips
        for t in toes:
            tipx = t[0] + math.cos(t[4]) * t[2] * 0.9
            tipy = t[1] + math.sin(t[4]) * t[2] * 0.9
            claw = np.exp(-(((X - tipx) / 2.0) ** 2 + ((Y - tipy) / 1.6) ** 2))
            skin = mix(skin, hex2rgb('#fbf0e8')[None, None, :], claw * 0.8)
            crease = np.exp(-(((X - t[0] + 4) / 1.5) ** 2 + ((Y - t[1] + 2) / 1.2) ** 2))
            skin = mix(skin, hex2rgb('#b87d79')[None, None, :], crease * 0.5)
        fur = smoothstep(cuff + 6, cuff - 6, Y)
        col = mix(skin, CREAM[None, None, :], fur)
        shade = fc.shading(light=(-0.3, -0.85, 0.5), ambient=0.6, diffuse=0.5)
        shade = shade * (1 - 0.25 * smoothstep(palm[1], palm[1] + palm[3], Y))
        ang = np.full(X.shape, math.pi * 0.55, np.float32) + value_noise(X.shape, 10 * SS, fc.rng, 2) * 0.4
        fx, fy = np.cos(ang).astype(np.float32), np.sin(ang).astype(np.float32)
        L = mix(np.full(X.shape, 1.2, np.float32), 6.0, fur)
        rgba = fc.render(col, shade, fx, fy, L, density=0.6, base_erode=0.6,
                         edge_push=0.3, edge_band=3, width_root=1,
                         extra_alpha=np.clip(fur * 1.2, 0.0, 1))
        # the fur cuff fades out toward the top of the sprite (no straight cut edge)
        ys = np.arange(FH, dtype=np.float32)[:, None]
        rgba[..., 3] = (rgba[..., 3] * smoothstep(1.0, 13.0, ys)).astype(np.uint8)
        out[name] = rgba
    return out


def render_nose():
    NW, NH = 40, 36
    fc = FurCanvas(NW, NH, SS, seed=41)
    X, Y = fc.X, fc.Y
    d = smin(ellipse_sdf(X, Y, 20, 15, 12, 9, 0.2), ellipse_sdf(X, Y, 18, 22, 7, 7), 5)
    fc.set_sdf(d, dome=8)
    col = np.broadcast_to(hex2rgb('#e39a9b'), X.shape + (3,)).copy()
    nostril = np.exp(-(((X - 27) / 2.6) ** 2 + ((Y - 17) / 3.4) ** 2))
    col = mix(col, hex2rgb('#8a4b50')[None, None, :], nostril * 0.9)
    shade = fc.shading(light=(-0.35, -0.85, 0.6), ambient=0.6, diffuse=0.55)
    lit = np.clip(col * shade[..., None], 0, 1)
    # specular glint (moist nose)
    spec = np.exp(-(((X - 17) / 3) ** 2 + ((Y - 10) / 2) ** 2)) * 0.6
    lit = np.clip(lit + spec[..., None], 0, 1)
    alpha = cv2.GaussianBlur(fc.mask.astype(np.float32), (0, 0), SS * 0.6)
    return fc.downsample(lit, alpha)


EAR_POS = (410, 107)       # top-left of near ear sprite
EAR_FAR_POS = (446, 112)
HIND_POS = (196, 402)
FRONT_POS = (508, 404)


def draw_eye(img, ex, ey, er):
    ys, xs = np.mgrid[0:img.shape[0], 0:img.shape[1]].astype(np.float32)
    r = np.sqrt((xs - ex) ** 2 + ((ys - ey) / 1.05) ** 2)
    a = np.clip(er + 0.5 - r, 0, 1)
    base = np.zeros(img.shape[:2] + (3,), np.float32)
    t = np.clip(r / er, 0, 1)
    c = mix(np.broadcast_to(hex2rgb('#2a1712'), base.shape), hex2rgb('#050303')[None, None, :], smoothstep(0.0, 0.8, 1 - t) )
    hl = np.exp(-(((xs - ex + er * 0.35) / (er * 0.22)) ** 2 + ((ys - ey + er * 0.38) / (er * 0.16)) ** 2))
    hl2 = np.exp(-(((xs - ex - er * 0.35) / (er * 0.12)) ** 2 + ((ys - ey - er * 0.42) / (er * 0.08)) ** 2)) * 0.4
    c = np.clip(c + (hl + hl2)[..., None] * 0.95, 0, 1)
    img[..., :3] = mix(img[..., :3], c, a)
    img[..., 3] = np.maximum(img[..., 3], a)


def compose_preview(body, head, feet, path):
    canvas = []
    for bg in ((128, 120, 110), (40, 44, 60)):
        im = Image.new('RGBA', (W, H), bg + (255,))
        def put(arr, pos):
            nonlocal im
            lay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
            lay.paste(Image.fromarray(arr), pos)
            im = Image.alpha_composite(im, lay)
        put(np.asarray(Image.open(os.path.join(ASSETS, 'ham_ear_far.png'))), EAR_FAR_POS)
        put(feet['hind'], HIND_POS)
        put(feet['front'], FRONT_POS)
        put(body, (0, 0))
        put(head, (0, 0))
        put(np.asarray(Image.open(os.path.join(ASSETS, 'ham_ear.png'))), EAR_POS)
        put(np.asarray(Image.open(os.path.join(ASSETS, 'ham_nose.png'))), (NOSE[0] - 22, NOSE[1] - 16))
        arr = np.asarray(im).astype(np.float32) / 255
        arr = arr.copy()
        draw_eye(arr, *EYE)
        out = (arr * 255).astype(np.uint8)
        wh = Image.fromarray(out)
        from PIL import ImageDraw
        d = ImageDraw.Draw(wh, 'RGBA')
        nx, ny = NOSE
        for k in range(7):
            ang = -0.5 + k * 0.17
            x0, y0 = nx - 20, ny + 12
            pts = [(x0 + math.cos(ang) * t * 120, y0 + math.sin(ang) * t * 120 + 18 * t * t) for t in np.linspace(0, 1, 8)]
            d.line(pts, fill=(250, 245, 235, 150), width=1)
        canvas.append(wh)
    out = Image.new('RGBA', (W * 2, H))
    out.paste(canvas[0], (0, 0)); out.paste(canvas[1], (W, 0))
    out.save(path)


def main():
    meta = {}
    fc, full = render_full(0.0)
    full_img = full.copy()
    head, body = split_head_body(full)
    head = paint_face(head)
    save_rgba(head, os.path.join(ASSETS, 'ham_head.png'))
    save_rgba(body, os.path.join(ASSETS, 'ham_body.png'))
    save_rgba(render_cheek_pouch(), os.path.join(ASSETS, 'ham_cheek.png'))
    save_rgba(render_ear(False), os.path.join(ASSETS, 'ham_ear.png'))
    save_rgba(render_ear(True), os.path.join(ASSETS, 'ham_ear_far.png'))
    feet = render_feet()
    save_rgba(feet['front'], os.path.join(ASSETS, 'ham_foot_front.png'))
    save_rgba(feet['hind'], os.path.join(ASSETS, 'ham_foot_hind.png'))
    save_rgba(render_nose(), os.path.join(ASSETS, 'ham_nose.png'))
    meta = dict(size=[W, H], ground=GROUND, eye=list(EYE), nose=list(NOSE),
                neck_pivot=list(NECK_PIVOT), ear=list(EAR_POS), ear_far=list(EAR_FAR_POS),
                hind=list(HIND_POS), front=list(FRONT_POS))
    with open(os.path.join(ASSETS, 'ham_meta.json'), 'w') as f:
        json.dump(meta, f)

    compose_preview(body, head, feet, os.path.join(SHOTS, 'gen_hamster_preview.png'))
    print('done')


if __name__ == '__main__':
    main()
