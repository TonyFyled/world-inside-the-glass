"""Reusable FX helpers: ballistic particle table, flicker-free PuffPool, and FFT ripple solver."""
import os
import struct
import numpy as np
from scipy import fft as sf
from lib import DATA, FPS, sstep

GRAVITY = 9.81


class BallisticParticles:
    """Table-driven ballistic particle emitter exporting (N, 8) float32 [x,y,z,vx,vy,vz,radius,type]."""
    def __init__(self):
        self._T, self._P, self._V, self._R, self._Y, self._L = [], [], [], [], [], []

    def add(self, t0, pos, vel, radius, ptype=0, life=3.0):
        t0 = np.asarray(t0, np.float32)
        n = len(t0)
        self._T.append(t0)
        self._P.append(np.broadcast_to(np.asarray(pos, np.float32), (n, 3)).copy())
        self._V.append(np.broadcast_to(np.asarray(vel, np.float32), (n, 3)).copy())
        self._R.append(np.broadcast_to(np.asarray(radius, np.float32), (n,)).copy())
        self._Y.append(np.full(n, ptype, np.float32))
        self._L.append(np.broadcast_to(np.asarray(life, np.float32), (n,)).copy())

    def bake(self):
        if not self._T:
            self.T = np.zeros(0, np.float32); self.P = np.zeros((0, 3), np.float32)
            self.V = np.zeros((0, 3), np.float32); self.R = np.zeros(0, np.float32)
            self.Y = np.zeros(0, np.float32); self.L = np.zeros(0, np.float32)
            return
        self.T = np.concatenate(self._T); self.P = np.concatenate(self._P)
        self.V = np.concatenate(self._V); self.R = np.concatenate(self._R)
        self.Y = np.concatenate(self._Y); self.L = np.concatenate(self._L)

    def eval(self, t, z_floor=0.0):
        if len(self.T) == 0:
            return np.zeros((0, 8), np.float32)
        a = t - self.T
        m = (a >= 0) & (a < self.L)
        if not m.any():
            return np.zeros((0, 8), np.float32)
        dt = a[m][:, None]
        p = self.P[m] + self.V[m] * dt
        p[:, 2] -= 0.5 * GRAVITY * (dt[:, 0] ** 2)
        v = self.V[m].copy(); v[:, 2] -= GRAVITY * dt[:, 0]
        k = p[:, 2] > z_floor
        return np.concatenate([p, v, self.R[m][:, None], self.Y[m][:, None]], 1)[k].astype(np.float32)


class PuffPool:
    """Stable-slot analytic Gaussian puff pool (max 256 slots) preventing stride-popping flicker.

    Each puff occupies a fixed slot index throughout its life with smooth fade-in/out envelopes,
    so main.mm's temporal interpolation between frames never pops or flickers.
    """
    def __init__(self, max_slots=256):
        self.max_slots = min(256, max_slots)
        self.events = []  # (t0, life, pos, vel, r0, r_grow, density, rgb)

    def add(self, t0, life, pos, vel=(0, 0, 0.5), r0=1.0, r_grow=0.8, density=0.15, rgb=(0.95, 0.96, 0.98)):
        self.events.append((float(t0), float(life), np.array(pos, float), np.array(vel, float),
                            float(r0), float(r_grow), float(density), np.array(rgb, float)))

    def bake_slots(self):
        """Greedily assign each event a non-overlapping persistent slot in 0..max_slots-1."""
        self.events.sort(key=lambda e: e[0])
        slot_free_at = np.full(self.max_slots, -1e9)
        self.assigned = []
        dropped = 0
        for ev in self.events:
            t0, life = ev[0], ev[1]
            # Pick slot that has been free longest to avoid sudden reuse jumps
            s = int(np.argmin(slot_free_at))
            if slot_free_at[s] <= t0:
                slot_free_at[s] = t0 + life + 1e-3
                self.assigned.append((s, ev))
            else:
                dropped += 1
        if dropped:
            print(f'PuffPool: {dropped} overlapping puffs omitted to preserve temporal stability (max {self.max_slots})')

    def eval(self, t):
        out = np.zeros((self.max_slots, 8), np.float32)
        max_used = 0
        for s, (t0, life, pos, vel, r0, r_grow, dens, rgb) in self.assigned:
            age = t - t0
            if 0.0 <= age <= life:
                u = age / max(life, 1e-5)
                # Smooth fade-in and fade-out envelope (zero at boundaries)
                env = float(sstep(0.0, 0.15, u) * sstep(1.0, 0.45, u))
                p = pos + vel * age
                r = r0 + r_grow * age
                out[s, :3] = p; out[s, 3] = r
                out[s, 4] = dens * env; out[s, 5:8] = rgb
                if s + 1 > max_used: max_used = s + 1
        return out[:max_used]


def write_particles(frame_idx, arr):
    os.makedirs(f'{DATA}/part', exist_ok=True)
    arr = np.asarray(arr, np.float32).reshape(-1, 8)
    with open(f'{DATA}/part/f{frame_idx:04d}.bin', 'wb') as f:
        f.write(struct.pack('<I', len(arr)) + arr.tobytes())


def write_puffs(frame_idx, arr):
    os.makedirs(f'{DATA}/puff', exist_ok=True)
    arr = np.asarray(arr, np.float32).reshape(-1, 8)[:256]
    with open(f'{DATA}/puff/f{frame_idx:04d}.bin', 'wb') as f:
        f.write(struct.pack('<I', len(arr)) + arr.tobytes())


def simulate_ripples(events, n_frames, center=(0.0, 0.0), size=256.0, amp=1.0, pre=4.0, step_fn=None):
    """2D spectral dispersive water-wave solver writing data/rip/meta.bin and fXXXX.bin (float16, 1024x1024).

    events: list of (t, x, y, impulse_amp, sigma) tuples.
    step_fn: optional callable(t, dt, stamp_vel, stamp_height) for continuous wakes (boats, etc.).
    """
    os.makedirs(f'{DATA}/rip', exist_ok=True)
    N = 1024; cx, cy = center; h = size / N
    k = 2 * np.pi * np.fft.fftfreq(N, h); kr = 2 * np.pi * np.fft.rfftfreq(N, h)
    KX, KY = np.meshgrid(kr, k); K = np.hypot(KX, KY)
    w = np.sqrt(GRAVITY * K * (1 + K * K * 7.5e-6))
    dt = 1.0 / (FPS * 2)
    c, sn = np.cos(w * dt), np.sin(w * dt)
    wi = np.where(w > 0, 1.0 / np.maximum(w, 1e-9), dt)
    damp = np.exp(-(0.10 + 0.010 * K ** 2) * dt)
    cut = 1.0 / (1.0 + (K / (0.80 * np.pi / h)) ** 10)
    H = np.zeros_like(K, dtype=np.complex64); V = H.copy()
    ax = (np.arange(N) + 0.5) * h - size / 2; X = ax + cx; Y = ax + cy
    with open(f'{DATA}/rip/meta.bin', 'wb') as f:
        f.write(struct.pack('<4f', cx, cy, size, amp))
    ev = sorted(events, key=lambda e: e[0]); ei = 0; t = -pre
    while ei < len(ev) and ev[ei][0] < t: ei += 1
    edge = np.minimum(sstep(0, 10, ax + size / 2), sstep(0, 10, size / 2 - ax))
    mask = (edge[:, None] * edge[None, :]).astype(np.float32)

    def stamp(F, x, y, a, sg, ang=None, el=1.0):
        R = int(4 * sg * el / h) + 2
        i0 = int((y - cy + size / 2) / h); j0 = int((x - cx + size / 2) / h)
        if i0 < R + 1 or j0 < R + 1 or i0 > N - R - 2 or j0 > N - R - 2: return
        yy = Y[i0 - R:i0 + R + 1][:, None] - y; xx = X[j0 - R:j0 + R + 1][None] - x
        if ang is not None:
            u = xx * np.cos(ang) + yy * np.sin(ang); v = -xx * np.sin(ang) + yy * np.cos(ang)
            d = (u / el) ** 2 + v ** 2
        else:
            d = xx ** 2 + yy ** 2
        F[i0 - R:i0 + R + 1, j0 - R:j0 + R + 1] += a * np.exp(-d / (2 * sg * sg))

    steps = int((pre + n_frames / FPS) * (FPS * 2)) + 2
    for st_ in range(steps):
        if st_ % 2 == 0:
            fr = int(round(t * FPS))
            if abs(t * FPS - fr) < 1e-3 and 0 <= fr < n_frames:
                sf.irfft2(H * cut, s=(N, N), workers=-1).astype(np.float16).tofile(f'{DATA}/rip/f{fr:04d}.bin')
        F = np.zeros((N, N), np.float32); Fh = np.zeros((N, N), np.float32)
        if step_fn is not None:
            step_fn(t, dt, lambda x, y, a, sg, ang=None, el=1.0: stamp(F, x, y, a, sg, ang, el),
                    lambda x, y, a, sg, ang=None, el=1.0: stamp(Fh, x, y, a, sg, ang, el))
        while ei < len(ev) and ev[ei][0] < t + dt:
            _, x, y, am, sg = ev[ei]; stamp(Fh, x, y, -am, sg); ei += 1
        H = H + sf.rfft2(Fh, workers=-1); V = V + sf.rfft2(F, workers=-1)
        H2 = (H * c + V * wi * sn) * damp; V = (-H * w * sn + V * c) * damp; H = H2; t += dt
        if st_ % 6 == 0:
            hh = sf.irfft2(H, s=(N, N), workers=-1) * mask
            vv = sf.irfft2(V, s=(N, N), workers=-1) * mask
            H = sf.rfft2(hh, workers=-1).astype(np.complex64)
            V = sf.rfft2(vv, workers=-1).astype(np.complex64)
