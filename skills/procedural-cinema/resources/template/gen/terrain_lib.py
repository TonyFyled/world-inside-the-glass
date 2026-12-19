"""Reusable terrain generation: Numba droplet hydraulic erosion, thermal talus relaxation, heightfield meshing."""
import math
import os
import cv2
import numpy as np
from numba import njit, prange
from scipy.interpolate import PchipInterpolator
from lib import DATA, fbm, ridged, grid_pts, grid_faces, vnormals, sstep

CACHE = os.path.join(DATA, 'cache')
os.makedirs(CACHE, exist_ok=True)


def azinterp(az, tab):
    """Periodic PCHIP interpolation over azimuth degrees (0..360)."""
    k = np.array([t[0] for t in tab], float)
    v = np.array([t[1] for t in tab], float)
    k = np.concatenate([k - 360, k, k + 360])
    v = np.tile(v, 3)
    return PchipInterpolator(k, v)(np.mod(az, 360))


@njit(cache=True, parallel=True)
def erode(H, ndrop, seed=1, life=72, inertia=0.07, cap=5.0, dep=0.22, ero=0.30, evap=0.011, grav=3.4, minslope=0.008):
    """In-place particle-based hydraulic droplet erosion (H in grid-cell height units)."""
    n = H.shape[0]; R = 3
    bx = np.empty(64, np.int64); by = np.empty(64, np.int64); bw = np.empty(64); c = 0; s = 0.0
    for y in range(-R, R + 1):
        for x in range(-R, R + 1):
            d = math.sqrt(x * x + y * y)
            if d < R:
                bx[c] = x; by[c] = y; bw[c] = 1 - d / R; s += bw[c]; c += 1
    for i in range(c):
        bw[i] /= s
    nb = 64
    for b in prange(nb):
        np.random.seed(seed * 1000 + b)
        for _ in range(ndrop // nb):
            px = np.random.random() * (n - 9) + 4
            py = np.random.random() * (n - 9) + 4
            if H[int(py), int(px)] < 0.2:
                continue
            dx = 0.0; dy = 0.0; sp = 1.0; w = 1.0; sed = 0.0
            for _ in range(life):
                ix = int(px); iy = int(py); u = px - ix; v = py - iy
                a = H[iy, ix]; b1 = H[iy, ix + 1]; c1 = H[iy + 1, ix]; d1 = H[iy + 1, ix + 1]
                gx = (b1 - a) * (1 - v) + (d1 - c1) * v
                gy = (c1 - a) * (1 - u) + (d1 - b1) * u
                h = a * (1 - u) * (1 - v) + b1 * u * (1 - v) + c1 * (1 - u) * v + d1 * u * v
                dx = dx * inertia - gx * (1 - inertia); dy = dy * inertia - gy * (1 - inertia)
                L = math.sqrt(dx * dx + dy * dy)
                if L < 1e-9: break
                dx /= L; dy /= L; nx = px + dx; ny = py + dy
                if nx < 4 or ny < 4 or nx > n - 6 or ny > n - 6: break
                jx = int(nx); jy = int(ny); p = nx - jx; q = ny - jy
                h2 = H[jy, jx]*(1-p)*(1-q) + H[jy, jx+1]*p*(1-q) + H[jy+1, jx]*(1-p)*q + H[jy+1, jx+1]*p*q
                dh = h2 - h; cc = max(-dh, minslope) * sp * w * cap
                if sed > cc or dh > 0:
                    am = min(dh, sed) if dh > 0 else (sed - cc) * dep
                    sed -= am
                    H[iy, ix] += am*(1-u)*(1-v); H[iy, ix+1] += am*u*(1-v)
                    H[iy+1, ix] += am*(1-u)*v; H[iy+1, ix+1] += am*u*v
                else:
                    am = min((cc - sed) * ero, -dh)
                    for k in range(c):
                        H[iy + by[k], ix + bx[k]] -= am * bw[k]
                    sed += am
                sp = math.sqrt(max(0.0, sp * sp - dh * grav)); w *= (1 - evap); px = nx; py = ny
                if h2 < -0.5: break


@njit(cache=True)
def thermal(H, iters=3, talus=1.30):
    """Talus-angle thermal erosion relaxation."""
    n, m = H.shape
    for _ in range(iters):
        D = np.zeros_like(H)
        for y in range(1, n - 1):
            for x in range(1, m - 1):
                h = H[y, x]
                for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
                    d = h - H[y + dy, x + dx]
                    if d > talus:
                        t = (d - talus) * 0.12
                        D[y, x] -= t; D[y + dy, x + dx] += t
        H += D


def relax_slopes(G, s1=1.15):
    gy, gx = np.gradient(G); sl = np.hypot(gx, gy)
    B = cv2.GaussianBlur(G, (0, 0), s1)
    w = np.clip(0.95 * (1 - sstep(0.85, 1.5, cv2.GaussianBlur(sl, (0, 0), 1.5))) + 0.18, 0, 1)
    return G * (1 - w) + B * w


def hf_mesh(X, Y, H, zmin=-3.0, C=None, flip=False):
    """Convert heightfield (X, Y, H) to compact indexed triangle mesh, culling below zmin."""
    ny, nx = H.shape
    V = np.stack([X.ravel(), Y.ravel(), H.ravel()], 1)
    F = grid_faces(nx, ny, flip=flip)
    keep = (H.ravel()[F] > zmin).any(1)
    F = F[keep]
    used = np.zeros(len(V), bool); used[F.ravel()] = True
    mp = np.cumsum(used) - 1; V2 = V[used]; F = mp[F]
    C2 = None if C is None else C.reshape(-1, C.shape[-1])[used]
    if abs(Y[0, 1] - Y[0, 0]) > 1e-6:
        return V2, F, C2, vnormals(V2.astype(float), F)
    gy, gx = np.gradient(H, Y[1, 0] - Y[0, 0], X[0, 1] - X[0, 0])
    N = np.stack([-gx.ravel(), -gy.ravel(), np.ones(H.size)], 1)
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    return V2, F, C2, N[used]


def islet(cx, cy, R, Hh, seed=101, step=0.35, flat=None):
    """Generate a terraced rocky islet heightfield with optional flattened summit (fx, fy, fr, fz)."""
    n = max(16, int(2.6 * R / step))
    a = np.linspace(-1.3 * R, 1.3 * R, n)
    X, Y = np.meshgrid(a, a); X = X + cx; Y = Y + cy
    w = fbm(grid_pts(X, Y, 1 / (R * 0.7), seed * 1.1), 4, seed).reshape(X.shape)
    w2 = fbm(grid_pts(X, Y, 1 / (R * 0.7), seed * 2.3 + 5), 4, seed + 9).reshape(X.shape)
    r = np.hypot(X - cx + w * R * 0.7, Y - cy + w2 * R * 0.7) / R
    pr = np.interp(r, [0, 0.35, 0.55, 0.72, 0.86, 1.0, 1.15, 1.3], [1.0, 0.88, 0.80, 0.45, 0.20, 0.02, -0.25, -0.6])
    rg = ridged(grid_pts(X + w * 4, Y, 1 / (R * 0.55), seed * 3.1), 6, seed + 3).reshape(X.shape)
    rg2 = ridged(grid_pts(X, Y, 1 / (R * 0.16), seed * 1.7), 5, seed + 5).reshape(X.shape)
    H = pr * Hh + Hh * 0.45 * (rg - 0.45) * sstep(1.25, 0.6, r) + Hh * 0.14 * (rg2 - 0.4)
    q = max(0.9, Hh * 0.11); f = H / q; fl = np.floor(f); fr = f - fl
    H = np.where(H > 0, (fl + np.clip((fr - 0.25) / 0.5, 0, 1) * 0.8 + 0.2 * fr) * q, H)
    H += 0.12 * fbm(grid_pts(X, Y, 1 / 1.1, 3.3), 4, seed + 1).reshape(X.shape)
    if flat is not None:
        fx, fy, fr_, fz = flat; dd = np.hypot(X - fx, Y - fy)
        k = sstep(fr_ * 1.5, fr_ * 0.9, dd); H = H * (1 - k) + fz * k
    C = np.zeros(X.shape + (4,), np.float32); C[..., 1] = 0.75 + 0.25 * w
    return X, Y, H, C
