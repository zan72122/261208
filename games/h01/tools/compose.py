"""Assemble hamster layers like the game rig does (for checking alignment)."""
import json, os, sys, math
from PIL import Image, ImageDraw, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(HERE, '..', 'assets', 'ham')
man = json.load(open(os.path.join(D, 'manifest.json')))
L = man['layers']
A = man['anchors']
PPU = man['ppu']
IM = {k: Image.open(os.path.join(D, k + '.png')).convert('RGBA') for k in L}


def place(canvas, name, ox, oy, rot=0.0, pivot=(0, 0), dark=1.0, scale=1.0, origin=(0, 0)):
    """Draw layer `name` whose (x,y) are relative to `origin` (model units) at model offset (ox,oy)
    rotated by rot degrees (ccw, model space) around pivot (model units)."""
    info = L[name]
    im = IM[name]
    if dark != 1.0:
        r, g, b, a = im.split()
        rgbim = ImageEnhance.Brightness(Image.merge('RGB', (r, g, b))).enhance(dark)
        im = Image.merge('RGBA', (*rgbim.split(), a))
    # layer top-left in model coords
    x = info['x'] + origin[0]
    y = info['y'] + origin[1]
    W, H = canvas.size
    X0, Y1 = -8, 11
    # rotate image around pivot: do it by expanding on a big transparent canvas
    big = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    big.alpha_composite(im, (int(round((x - X0) * PPU)), int(round((Y1 - y) * PPU))))
    if rot:
        px = (pivot[0] - X0) * PPU
        py = (Y1 - pivot[1]) * PPU
        big = big.rotate(rot, resample=Image.BICUBIC, center=(px, py))
    canvas.alpha_composite(big)


def rig(pose='stand', cheek=0, head_rot=0.0, lid=-1, bg=(110, 130, 140)):
    W, H = 20 * PPU, 13 * PPU
    cv = Image.new('RGBA', (W, H), bg + (255,))
    if pose == 'stand':
        neck = A['neck_stand']
        hr = head_rot
        fs = A['feet_stand']
        place(cv, 'foot_f', fs['ff'][0], fs['ff'][1], origin=(fs['ff'][0], fs['ff'][1]), dark=0.7)
        place(cv, 'foot_h', fs['hf'][0], fs['hf'][1], origin=(fs['hf'][0], fs['hf'][1]), dark=0.7)
        place(cv, 'body_stand', 0, 0)
        place(cv, 'foot_f', 0, 0, origin=(fs['fn'][0], fs['fn'][1]))
        place(cv, 'foot_h', 0, 0, origin=(fs['hn'][0], fs['hn'][1]))
    else:
        neck = A['neck_sit']
        hr = A['sit_head_rot'] + head_rot
        place(cv, 'foot_h', 0, 0, origin=(0.6, 1.62), dark=0.7)
        place(cv, 'body_sit', 0, 0)
        place(cv, 'foot_h', 0, 0, origin=(0.9, 1.62))
    # head group
    place(cv, 'ear_f', 0, 0, rot=hr, pivot=neck, origin=neck)
    place(cv, 'head_%d' % cheek, 0, 0, rot=hr, pivot=neck, origin=neck)
    if lid >= 0:
        place(cv, 'lid_%d' % lid, 0, 0, rot=hr, pivot=neck, origin=neck)
    place(cv, 'nose', 0, 0, rot=hr, pivot=neck, origin=neck)
    place(cv, 'ear_n', 0, 0, rot=hr, pivot=neck, origin=neck)
    if pose == 'sit':
        # hands in front of the chest
        place(cv, 'hand', 0, 0, rot=10, pivot=(2.1, 5.2), origin=(2.1, 5.6), dark=0.75)
        place(cv, 'hand', 0, 0, rot=20, pivot=(2.3, 5.0), origin=(2.4, 5.4))
    return cv


if __name__ == '__main__':
    out = sys.argv[1]
    rows = []
    for pose in ('stand', 'sit'):
        row = [rig(pose, c) for c in (0, 8, 16)]
        rows.append(row)
    row = [rig('stand', 0, lid=2), rig('stand', 4, head_rot=-25), rig('sit', 12, lid=1)]
    rows.append(row)
    w, h = rows[0][0].size
    sheet = Image.new('RGB', (w * 3, h * len(rows)))
    for j, row in enumerate(rows):
        for i, im in enumerate(row):
            sheet.paste(im.convert('RGB'), (i * w, j * h))
    sheet.save(out)
