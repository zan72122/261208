"""Numba ray-marcher for the hamster SDF (orthographic, camera looks along -z)."""
import math
import numpy as np
import numba as nb

from hamster_model import T_ELL, T_CAP, T_EAR, M_EYE, M_NOSE


def pack(prims, V):
    n = len(prims)
    typ = np.zeros(n, np.int64)
    mat = np.zeros(n, np.int64)
    kk = np.zeros(n)
    C = np.zeros((n, 3))
    Ri = np.zeros((n, 9))
    R = np.zeros((n, 3))
    A = np.zeros((n, 3))
    B = np.zeros((n, 3))
    for i, p in enumerate(prims):
        typ[i], mat[i], kk[i] = p.typ, p.mat, p.k
        if p.typ in (T_ELL, T_EAR):
            C[i] = V @ p.c
            rot = V @ p.rot
            Ri[i] = rot.T.reshape(-1)
            R[i] = p.rad
        else:
            A[i] = V @ p.a
            B[i] = V @ p.b
            R[i, 0] = p.r
    return typ, mat, kk, C, Ri, R, A, B


@nb.njit(cache=True, fastmath=True)
def _ell(lx, ly, lz, rx, ry, rz):
    k0 = math.sqrt((lx / rx) ** 2 + (ly / ry) ** 2 + (lz / rz) ** 2)
    k1 = math.sqrt((lx / (rx * rx)) ** 2 + (ly / (ry * ry)) ** 2 + (lz / (rz * rz)) ** 2)
    if k1 < 1e-9:
        return -min(rx, min(ry, rz))
    return k0 * (k0 - 1.0) / k1


@nb.njit(cache=True, fastmath=True)
def prim_d(i, x, y, z, typ, C, Ri, R, A, B):
    t = typ[i]
    if t == 1:
        ax, ay, az = A[i, 0], A[i, 1], A[i, 2]
        bx, by, bz = B[i, 0] - ax, B[i, 1] - ay, B[i, 2] - az
        px, py, pz = x - ax, y - ay, z - az
        bb = bx * bx + by * by + bz * bz
        h = 0.0
        if bb > 1e-12:
            h = (px * bx + py * by + pz * bz) / bb
            h = min(1.0, max(0.0, h))
        dx, dy, dz = px - bx * h, py - by * h, pz - bz * h
        return math.sqrt(dx * dx + dy * dy + dz * dz) - R[i, 0]
    qx, qy, qz = x - C[i, 0], y - C[i, 1], z - C[i, 2]
    lx = Ri[i, 0] * qx + Ri[i, 1] * qy + Ri[i, 2] * qz
    ly = Ri[i, 3] * qx + Ri[i, 4] * qy + Ri[i, 5] * qz
    lz = Ri[i, 6] * qx + Ri[i, 7] * qy + Ri[i, 8] * qz
    d = _ell(lx, ly, lz, R[i, 0], R[i, 1], R[i, 2])
    if t == 2:
        # cupped ear: carve the front (+x) side
        di = _ell(lx - 0.075, ly - 0.05, lz, R[i, 0] * 0.62, R[i, 1] * 0.80, R[i, 2] * 0.78)
        d = max(d, -di)
    return d


@nb.njit(cache=True, fastmath=True)
def scene(x, y, z, typ, kk, C, Ri, R, A, B):
    d = 1e9
    for i in range(typ.shape[0]):
        di = prim_d(i, x, y, z, typ, C, Ri, R, A, B)
        k = kk[i]
        h = max(k - abs(d - di), 0.0) / k
        d = min(d, di) - h * h * k * 0.25
    return d


@nb.njit(cache=True, fastmath=True)
def closest(x, y, z, typ, mat, C, Ri, R, A, B):
    best = 1e9
    bi = 0
    for i in range(typ.shape[0]):
        di = prim_d(i, x, y, z, typ, C, Ri, R, A, B)
        if mat[i] == 2 or mat[i] == 3:   # eye / nose win when touching
            di -= 0.035
        if di < best:
            best = di
            bi = i
    return bi


@nb.njit(parallel=True, cache=True, fastmath=True)
def march(W, H, x0, y0, px, zmax, typ, mat, kk, C, Ri, R, A, B, L, Lr):
    depth = np.full((H, W), -1e9)
    nrm = np.zeros((H, W, 3))
    pid = np.full((H, W), -1, np.int64)
    ao = np.zeros((H, W))
    sh = np.zeros((H, W))
    for j in nb.prange(H):
        y = y0 - j * px
        for i in range(W):
            x = x0 + i * px
            z = zmax
            hit = False
            for it in range(160):
                d = scene(x, y, z, typ, kk, C, Ri, R, A, B)
                if d < 0.0015:
                    hit = True
                    break
                z -= max(d * 0.9, 0.002)
                if z < -zmax:
                    break
            if not hit:
                continue
            depth[j, i] = z
            e = 0.004
            nx = scene(x + e, y, z, typ, kk, C, Ri, R, A, B) - scene(x - e, y, z, typ, kk, C, Ri, R, A, B)
            ny = scene(x, y + e, z, typ, kk, C, Ri, R, A, B) - scene(x, y - e, z, typ, kk, C, Ri, R, A, B)
            nz = scene(x, y, z + e, typ, kk, C, Ri, R, A, B) - scene(x, y, z - e, typ, kk, C, Ri, R, A, B)
            nl = math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12
            nx, ny, nz = nx / nl, ny / nl, nz / nl
            nrm[j, i, 0], nrm[j, i, 1], nrm[j, i, 2] = nx, ny, nz
            pid[j, i] = closest(x, y, z, typ, mat, C, Ri, R, A, B)
            # ambient occlusion
            occ = 0.0
            w = 1.0
            for s in range(1, 7):
                hh = 0.06 * s
                dd = scene(x + nx * hh, y + ny * hh, z + nz * hh, typ, kk, C, Ri, R, A, B)
                occ += (hh - dd) * w
                w *= 0.72
            ao[j, i] = max(0.0, min(1.0, 1.0 - 1.6 * occ))
            # soft shadow toward key light
            res = 1.0
            t = 0.03
            ox, oy, oz = x + nx * 0.01, y + ny * 0.01, z + nz * 0.01
            for s in range(48):
                dd = scene(ox + L[0] * t, oy + L[1] * t, oz + L[2] * t, typ, kk, C, Ri, R, A, B)
                res = min(res, 10.0 * dd / t)
                if res < 0.001:
                    break
                t += max(dd, 0.02)
                if t > 4.0:
                    break
            sh[j, i] = max(0.0, res)
    return depth, nrm, pid, ao, sh
