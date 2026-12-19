"""Small-substep Numba XPBD cloth simulator with aerodynamic wind, SDF collisions, and stability guards."""
import math
import numpy as np
from numba import njit
from lib import FPS, _gn


def sdf_capsule(P, a, b, r0, r1):
    a = np.array(a, float); b = np.array(b, float); d = b - a
    t = np.clip(((P - a) @ d) / (d @ d + 1e-12), 0, 1)
    return np.linalg.norm(P - (a + t[..., None] * d), axis=-1) - (r0 + (r1 - r0) * t)


def sdf_ellipsoid(P, c, r):
    q = (P - np.array(c, float)) / np.array(r, float)
    return (np.linalg.norm(q, axis=-1) - 1.0) * min(r)


def sdf_smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


@njit(cache=True, fastmath=True)
def _sd(G, o, h, x, y, z):
    fx = (x - o[0]) / h; fy = (y - o[1]) / h; fz = (z - o[2]) / h
    i = int(fx); j = int(fy); k = int(fz)
    if fx < 0 or fy < 0 or fz < 0 or i >= G.shape[0] - 1 or j >= G.shape[1] - 1 or k >= G.shape[2] - 1:
        return 1.0
    u = fx - i; v = fy - j; w = fz - k
    a = G[i, j, k] * (1 - u) + G[i + 1, j, k] * u
    b = G[i, j + 1, k] * (1 - u) + G[i + 1, j + 1, k] * u
    c = G[i, j, k + 1] * (1 - u) + G[i + 1, j, k + 1] * u
    d = G[i, j + 1, k + 1] * (1 - u) + G[i + 1, j + 1, k + 1] * u
    return (a * (1 - v) + b * v) * (1 - w) + (c * (1 - v) + d * v) * w


@njit(cache=True, fastmath=True)
def _con(X, IM, a, b, L, al, dt2):
    wa = IM[a]; wb = IM[b]; w = wa + wb
    if w == 0: return
    dx = X[a, 0] - X[b, 0]; dy = X[a, 1] - X[b, 1]; dz = X[a, 2] - X[b, 2]
    l = math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9
    s = -(l - L) / (w + al / dt2) / l
    X[a, 0] += wa * s * dx; X[a, 1] += wa * s * dy; X[a, 2] += wa * s * dz
    X[b, 0] -= wb * s * dx; X[b, 1] -= wb * s * dy; X[b, 2] -= wb * s * dz


@njit(cache=True, fastmath=True)
def step(X, V, IM, nu, nv, A, B, L, AL, G, o, h, thick, wind, gust, turb, t, dt, sub, drag, grav, damp, rho, lift, vmax):
    n = X.shape[0]; sdt = dt / sub
    P = np.empty_like(X); F = np.zeros_like(X)
    for s in range(sub):
        if s % 3 == 0:
            F[:] = 0
            for j in range(nv - 1):
                for i in range(nu - 1):
                    a = j * nu + i; b = a + 1; c = a + nu + 1; d = a + nu
                    e1x = X[c, 0] - X[a, 0]; e1y = X[c, 1] - X[a, 1]; e1z = X[c, 2] - X[a, 2]
                    e2x = X[d, 0] - X[b, 0]; e2y = X[d, 1] - X[b, 1]; e2z = X[d, 2] - X[b, 2]
                    nx = 0.5 * (e1y * e2z - e1z * e2y); ny = 0.5 * (e1z * e2x - e1x * e2z); nz = 0.5 * (e1x * e2y - e1y * e2x)
                    ar = math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12
                    nx /= ar; ny /= ar; nz /= ar
                    cx = (X[a, 0] + X[c, 0]) * 0.5; cy = (X[a, 1] + X[c, 1]) * 0.5; cz = (X[a, 2] + X[c, 2]) * 0.5
                    px = cx - wind[0] * t * 0.8; py = cy - wind[1] * t * 0.8; pz = cz + 0.3 * t
                    g = 1 + gust * _gn(px * 0.5, py * 0.5, t * 0.9, 3) * 2
                    wx = wind[0] * g + turb * 2 * _gn(px * 1.6, py * 1.6, pz * 1.6, 11)
                    wy = wind[1] * g + turb * 2 * _gn(px * 1.6 + 9, py * 1.6, pz * 1.6, 12)
                    wz = wind[2] * g + turb * 1.4 * _gn(px * 1.6, py * 1.6 + 9, pz * 1.6, 13)
                    wx -= 0.5 * (V[a, 0] + V[c, 0]); wy -= 0.5 * (V[a, 1] + V[c, 1]); wz -= 0.5 * (V[a, 2] + V[c, 2])
                    vn = wx * nx + wy * ny + wz * nz
                    sp = math.sqrt(wx * wx + wy * wy + wz * wz)
                    f = 0.5 * rho * ar * vn * (0.25 + abs(vn) * 0.75 + lift * sp * 0.3) * 0.25
                    td = drag * ar * 0.25
                    for q in (a, b, c, d):
                        F[q, 0] += f * nx + td * wx; F[q, 1] += f * ny + td * wy; F[q, 2] += f * nz + td * wz
        for k in range(n):
            P[k, 0] = X[k, 0]; P[k, 1] = X[k, 1]; P[k, 2] = X[k, 2]
            if IM[k] > 0:
                for c in range(3):
                    V[k, c] += sdt * F[k, c] * IM[k]
                V[k, 2] -= grav * sdt
                sp2 = V[k, 0] * V[k, 0] + V[k, 1] * V[k, 1] + V[k, 2] * V[k, 2]
                if sp2 > vmax * vmax:
                    sc = vmax / math.sqrt(sp2)
                    V[k, 0] *= sc; V[k, 1] *= sc; V[k, 2] *= sc
                for c in range(3):
                    V[k, c] *= (1 - damp * sdt)
                    X[k, c] += V[k, c] * sdt
        for m in range(A.shape[0]):
            _con(X, IM, A[m], B[m], L[m], AL[m], sdt * sdt)
        if thick > 0:
            for k in range(n):
                if IM[k] == 0: continue
                d = _sd(G, o, h, X[k, 0], X[k, 1], X[k, 2]) - thick
                if d < 0:
                    e = h
                    gx = _sd(G, o, h, X[k, 0] + e, X[k, 1], X[k, 2]) - _sd(G, o, h, X[k, 0] - e, X[k, 1], X[k, 2])
                    gy = _sd(G, o, h, X[k, 0], X[k, 1] + e, X[k, 2]) - _sd(G, o, h, X[k, 0], X[k, 1] - e, X[k, 2])
                    gz = _sd(G, o, h, X[k, 0], X[k, 1], X[k, 2] + e) - _sd(G, o, h, X[k, 0], X[k, 1], X[k, 2] - e)
                    gl = math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-9
                    X[k, 0] -= d * gx / gl; X[k, 1] -= d * gy / gl; X[k, 2] -= d * gz / gl
                    for c in range(3):
                        if d > -0.02:
                            X[k, c] = X[k, c] * 0.75 + P[k, c] * 0.25
        for k in range(n):
            for c in range(3):
                V[k, c] = (X[k, c] - P[k, c]) / sdt


def cons(X, nu, nv, ast=1e-9, ash=2e-6, abe=4e-5):
    I = np.arange(nu * nv).reshape(nv, nu); out = []
    def add(a, b, al):
        a = a.ravel(); b = b.ravel()
        out.append((a, b, np.linalg.norm(X[a] - X[b], axis=1), np.full(len(a), al)))
    for k in (0, 1):
        add(I[:, k:-1:2], I[:, k + 1::2], ast); add(I[k:-1:2], I[k + 1::2], ast)
    add(I[:-1, :-1], I[1:, 1:], ash); add(I[:-1, 1:], I[1:, :-1], ash)
    for k in (0, 1):
        add(I[:, k:-2:2], I[:, k + 2::2], abe); add(I[k:-2:2], I[k + 2::2], abe)
    return [np.concatenate([o[i] for o in out]) for i in range(4)]


def simulate(X, nu, nv, pin, frames, pre=90, wind=(3.5, 0.8, 0.1), gust=0.45, turb=1.2,
             sdf=None, thick=0.015, sub=16, mass=0.30, drag=0.02, damp=0.55, rho=1.2,
             grav=9.81, lift=0.0, bend=1.5e-4, shear=2e-6, rest=None, windf=None, seed=0, vmax=14.0):
    """Simulate XPBD cloth grid (nu x nv) with pre-roll and velocity capping to prevent tangling."""
    X = X.astype(np.float64).copy()
    ref = X if rest is None else rest
    A, B, L, AL = cons(ref, nu, nv, abe=bend, ash=shear)
    Rr = ref.reshape(nv, nu, 3)
    ar = np.zeros((nv, nu))
    q = np.linalg.norm(np.cross(Rr[1:, 1:] - Rr[:-1, :-1], Rr[:-1, 1:] - Rr[1:, :-1]), axis=2) * 0.5
    for a_, b_ in ((0, 0), (1, 0), (0, 1), (1, 1)):
        ar[a_:nv - 1 + a_, b_:nu - 1 + b_] += q / 4.0
    IM = 1.0 / np.maximum(ar.ravel() * mass, 1e-9); IM[pin] = 0
    V = np.zeros_like(X)
    G, o, h = sdf if sdf is not None else (np.ones((2, 2, 2), np.float32), np.zeros(3), 1.0)
    out = []; wind = np.array(wind, float)
    for f in range(-pre, frames):
        t = seed + f / FPS
        ramp = min(1.0, (f + pre + 1) / max(1.0, pre * 0.65))
        w = wind * (ramp * ramp * (3 - 2 * ramp))
        if windf is not None: w = w * windf(f / FPS)
        step(X, V, IM, nu, nv, A, B, L, AL, G, o, h, thick if sdf is not None else 0.0,
             w, gust, turb, t, 1.0 / FPS, sub, drag, grav, damp, rho, lift, vmax)
        if f >= 0: out.append(X.astype(np.float32).copy())
    return np.array(out)
