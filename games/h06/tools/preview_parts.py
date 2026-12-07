"""Contact sheet of hamster poses composed from the generated parts."""
import json
import os
from PIL import Image

D = os.path.join(os.path.dirname(__file__), "..", "assets")
M = json.load(open(os.path.join(D, "ham.json")))
S = 2.0
cache = {}


def img(n):
    if n not in cache:
        cache[n] = Image.open(os.path.join(D, f"ham_{n}.png")).convert("RGBA")
    return cache[n]


def put(c, ox, oy, name, scale=1.0, flip=False, anchor=None, dx=0, dy=0):
    m = M[name]
    im = img(name)
    if flip:
        im = im.transpose(Image.FLIP_LEFT_RIGHT)
    x, y = m["x"], m["y"]
    if flip:
        x = -(m["x"] + m["w"])
    if scale != 1.0:
        ax, ay = anchor
        x = ax + (x - ax) * scale
        y = ay + (y - ay) * scale
        im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))), Image.LANCZOS)
    c.alpha_composite(im, (int(ox + (x + dx) * S), int(oy + (y + dy) * S)))


def side(c, ox, oy, pouch=0.0, eye="open"):
    put(c, ox, oy, "ear_far")
    put(c, ox, oy, "paw_far")
    put(c, ox, oy, "foot_far")
    put(c, ox, oy, "paw_near")
    put(c, ox, oy, "foot_near")
    put(c, ox, oy, "body")
    put(c, ox, oy, "head")
    if pouch > 0:
        put(c, ox, oy, "pouch", scale=pouch, anchor=M["pouch"]["pivot"])
    put(c, ox, oy, "eye_" + eye)
    put(c, ox, oy, "ear_near")


def front(c, ox, oy, pouch=0.0, eye="open", mouth=False):
    # ears
    for flip in (False, True):
        e = "ear_near"
        im = img(e)
        if flip:
            im = im.transpose(Image.FLIP_LEFT_RIGHT)
        x = -66 if not flip else 66 - M[e]["w"]
        c.alpha_composite(im, (int(ox + x * S), int(oy + (-100) * S)))
    put(c, ox, oy, "headF")
    if pouch > 0:
        put(c, ox, oy, "pouchF", scale=pouch, anchor=M["pouchF"]["pivot"])
        put(c, ox, oy, "pouchF", scale=pouch, anchor=[30, 26], flip=True)
    put(c, ox, oy, "eyeF_" + eye)
    put(c, ox, oy, "eyeF_" + eye, flip=True)
    if mouth:
        put(c, ox, oy, "mouth")


if __name__ == "__main__":
    W, H = 1500, 900
    c = Image.new("RGBA", (W, H), (226, 214, 196, 255))
    side(c, 420, 400)
    side(c, 1060, 400, pouch=1.0)
    front(c, 230, 690)
    front(c, 600, 690, pouch=0.8, eye="half")
    front(c, 950, 690, eye="closed", mouth=True)
    put(c, 1260, 860, "sleep")
    c.save(os.path.join(os.path.dirname(__file__), "..", "shots", "gen_parts_sheet.png"))
