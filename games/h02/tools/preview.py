"""Quick untextured preview of poses (for tuning proportions)."""
import sys, math
import numpy as np
from PIL import Image
from hamster_model import build, rx, ry
from sdf_render import pack, march

V = rx(0.22) @ ry(-0.55)
BASE = {0: (0.80, 0.60, 0.36), 1: (0.85, 0.66, 0.42), 2: (0.05, 0.05, 0.06), 3: (0.86, 0.58, 0.56),
        4: (0.62, 0.52, 0.46), 5: (0.95, 0.90, 0.86), 6: (0.8, 0.7, 0.6)}


def render_preview(pose, px_per_cm=50, W_cm=8.4, H_cm=7.2, ox_cm=4.2, oy_cm=0.6):
    prims, frames, P = build(pose)
    typ, mat, kk, C, Ri, R, A, B = pack(prims, V)
    W, H = int(W_cm * px_per_cm), int(H_cm * px_per_cm)
    px = 1.0 / px_per_cm
    L = np.array([-0.35, 0.85, 0.45]); L /= np.linalg.norm(L)
    depth, nrm, pid, ao, sh = march(W, H, -ox_cm, H_cm - oy_cm, px, 6.0, typ, mat, kk, C, Ri, R, A, B, L, L)
    hit = pid >= 0
    img = np.zeros((H, W, 3)) + 0.25
    m = mat[np.maximum(pid, 0)]
    col = np.array([BASE[i] for i in range(7)])[m]
    diff = np.clip((nrm @ L) * 0.5 + 0.5, 0, 1) ** 1.3
    lit = col * (0.25 + 0.85 * (diff * (0.4 + 0.6 * sh))[..., None]) * (0.5 + 0.5 * ao[..., None])
    img[hit] = lit[hit]
    # ground line
    gy = int((H_cm - oy_cm) * px_per_cm)
    img[gy, :] = (0.6, 0.2, 0.2)
    return (np.clip(img, 0, 1) ** (1 / 1.0) * 255).astype(np.uint8)


if __name__ == '__main__':
    import poses
    names = sys.argv[1].split(',') if len(sys.argv) > 1 else list(poses.PREVIEW)
    tiles = []
    for n in names:
        tiles.append(render_preview(poses.get(n)))
    cols = min(4, len(tiles))
    rows = math.ceil(len(tiles) / cols)
    h, w = tiles[0].shape[:2]
    sheet = np.zeros((rows * h, cols * w, 3), np.uint8)
    for i, t in enumerate(tiles):
        r, c = divmod(i, cols)
        sheet[r * h:(r + 1) * h, c * w:(c + 1) * w] = t
    Image.fromarray(sheet).save(sys.argv[2] if len(sys.argv) > 2 else '/tmp/claude-0/s/601219023168/scratchpad/preview.png')
