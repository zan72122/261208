"""Contact sheets of the generated scene assets, saved to shots/ for review.

usage: python3 tools/make_sheets.py
"""
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
A = os.path.join(HERE, '..', 'assets')
OUT = os.path.join(HERE, '..', 'shots')


def checker(w, h, s=16, c0=(205, 205, 205), c1=(235, 235, 235)):
    im = Image.new('RGB', (w, h), c0)
    px = Image.new('RGB', (s, s), c1)
    for y in range(0, h, s):
        for x in range((y // s) % 2 * s, w, 2 * s):
            im.paste(px, (x, y))
    return im.convert('RGBA')


def fit(im, w):
    return im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)


def scene_sheet():
    W = 1400
    bg = fit(Image.open(os.path.join(A, 'bg.jpg')).convert('RGBA'), W)
    fg = fit(Image.open(os.path.join(A, 'fg.webp')).convert('RGBA'), W)
    lip = fit(Image.open(os.path.join(A, 'lip.png')).convert('RGBA'), W)
    lip = lip.resize((W, max(lip.height, 1) * 3))
    gap = 16
    H = bg.height + fg.height + lip.height + gap * 4
    sheet = Image.new('RGBA', (W + gap * 2, H), (40, 36, 32, 255))
    y = gap
    sheet.alpha_composite(bg, (gap, y)); y += bg.height + gap
    c = checker(W, fg.height); c.alpha_composite(fg); sheet.alpha_composite(c, (gap, y)); y += fg.height + gap
    c = checker(W, lip.height); c.alpha_composite(lip); sheet.alpha_composite(c, (gap, y))
    sheet.convert('RGB').save(os.path.join(OUT, 'gen_scene_layers.jpg'), quality=88)


def props_sheet():
    seeds = Image.open(os.path.join(A, 'seeds.png')).convert('RGBA')
    seeds = seeds.resize((seeds.width * 2, seeds.height * 2), Image.LANCZOS)
    db = Image.open(os.path.join(A, 'dish_back.png')).convert('RGBA')
    df = Image.open(os.path.join(A, 'dish_front.png')).convert('RGBA')
    dish = db.copy(); dish.alpha_composite(df)
    sf = Image.open(os.path.join(A, 'scoop_full.png')).convert('RGBA')
    se = Image.open(os.path.join(A, 'scoop_empty.png')).convert('RGBA')
    sf = sf.resize((sf.width * 2, sf.height * 2), Image.LANCZOS)
    se = se.resize((se.width * 2, se.height * 2), Image.LANCZOS)
    gap = 24
    W = max(seeds.width, dish.width * 2 + gap, sf.width + se.width + gap) + gap * 2
    H = seeds.height + dish.height + sf.height + gap * 4
    sheet = Image.new('RGBA', (W, H), (238, 232, 220, 255))
    y = gap
    sheet.alpha_composite(seeds, (gap, y)); y += seeds.height + gap
    sheet.alpha_composite(db, (gap, y)); sheet.alpha_composite(dish, (gap * 2 + db.width, y)); y += dish.height + gap
    sheet.alpha_composite(sf, (gap, y)); sheet.alpha_composite(se, (gap * 2 + sf.width, y))
    sheet.convert('RGB').save(os.path.join(OUT, 'gen_props.jpg'), quality=90)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    scene_sheet()
    props_sheet()
    print('ok')
