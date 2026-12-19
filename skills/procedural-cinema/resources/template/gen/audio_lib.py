"""Procedural spatial audio engine: head-tracked stereo beds, speed-of-sound event delays, convolution reverb, camera-mic finishing."""
import os
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
from lib import ROOT, DATA, DUR

SR = 48000


def band(x, lo, hi, o=2, sr=SR):
    if lo <= 0: s = butter(o, min(hi, sr * 0.49), 'low', fs=sr, output='sos')
    elif hi >= sr / 2: s = butter(o, max(lo, 1.0), 'high', fs=sr, output='sos')
    else: s = butter(o, [max(lo, 1.0), min(hi, sr * 0.49)], 'band', fs=sr, output='sos')
    return sosfilt(s, x)


def norm(x):
    return x / (np.sqrt(np.mean(x ** 2)) + 1e-12)


def far_lowpass(x, dist_m, sr=SR):
    """Air absorption low-pass filter scaling with distance."""
    fc = max(700.0, min(15000.0, 9000.0 * 40.0 / (dist_m + 40.0)))
    return band(x, 0, fc, o=1, sr=sr)


class SpatialMixer:
    def __init__(self, cam_positions, cam_yaws, duration=DUR, sr=SR, seed=2026):
        """cam_positions: (K, 3), cam_yaws: (K,) radians sampled uniformly across [0, duration]."""
        self.sr = sr
        self.dur = float(duration)
        self.N = int(round(self.dur * sr))
        self.T = np.arange(self.N) / sr
        self.rng = np.random.default_rng(seed)
        self.tc = np.linspace(0, self.dur, len(cam_yaws))
        self.YAW = np.unwrap(cam_yaws)
        self.yaw = np.interp(self.T, self.tc, self.YAW)
        self.pos_k = np.asarray(cam_positions, float)
        self.dry = np.zeros((self.N, 2), np.float64)
        self.wet = np.zeros((self.N + sr * 4, 2), np.float64)

    @classmethod
    def from_camera_bin(cls, duration=DUR, sr=SR, seed=2026):
        c = np.fromfile(f'{DATA}/camera.bin', np.float32).reshape(-1, 2, 12).mean(1)
        pos = c[:, :3]
        fwd = c[:, 9:12]
        yaws = np.arctan2(fwd[:, 0], fwd[:, 1])
        return cls(pos, yaws, duration=duration, sr=sr, seed=seed)

    def white(self, n=None):
        return self.rng.standard_normal(self.N if n is None else n)

    def slow(self, rate, n=None):
        n = self.N if n is None else n
        k = int(n / self.sr * rate) + 4
        return np.interp(np.linspace(0, k - 1, n), np.arange(k),
                         np.convolve(self.rng.standard_normal(k + 2), [0.25, 0.5, 0.25], 'valid'))

    @staticmethod
    def gains(az, yaw):
        r = az - yaw
        s = np.sin(r) * 0.80
        back = 0.70 + 0.30 * np.cos(r)
        return np.sqrt(0.5 * (1 - s)) * back, np.sqrt(0.5 * (1 + s)) * back

    def cam_pos_at(self, t):
        return np.array([np.interp(t, self.tc, self.pos_k[:, k]) for k in range(3)])

    def cont(self, x, az_rad, g, send=0.0):
        L, R = self.gains(az_rad, self.yaw)
        self.dry[:, 0] += x * L * g; self.dry[:, 1] += x * R * g
        if send > 0:
            self.wet[:self.N, 0] += x * L * g * send
            self.wet[:self.N, 1] += x * R * g * send

    def event(self, x, t, pos, g, send=0.45, ref=12.0, delay=True, air_lp=True):
        cp = self.cam_pos_at(t)
        rel = np.asarray(pos, float) - cp
        d = max(1.5, float(np.linalg.norm(rel)))
        t2 = t + (d / 343.0 if delay else 0.0)
        i = int(t2 * self.sr)
        if i >= self.N or i + len(x) <= 0: return
        az = float(np.arctan2(rel[0], rel[1]))
        y = float(np.interp(t2, self.tc, self.YAW))
        L, R = self.gains(az, y)
        a = g * ref / (d + ref * 0.5)
        sig = far_lowpass(x, d, self.sr) if (air_lp and d > 18.0) else x
        j0 = max(0, -i); n = min(len(sig), self.N - i)
        if n <= j0: return
        seg = sig[j0:n] * a
        self.dry[i + j0:i + n, 0] += seg * L; self.dry[i + j0:i + n, 1] += seg * R
        if send > 0:
            self.wet[i + j0:i + n, 0] += seg * L * send
            self.wet[i + j0:i + n, 1] += seg * R * send

    # ---------- common procedural sound primitives ----------
    def synth_stone_clack(self, size=1.0):
        n = int(self.sr * 0.55); t = np.arange(n) / self.sr
        f0 = 520.0 / max(size, 0.3) ** 0.75 * self.rng.uniform(0.8, 1.25)
        x = np.zeros(n)
        for k, r in enumerate((1, 1.58, 2.24, 2.92, 3.71, 5.1)):
            x += np.sin(2 * np.pi * f0 * r * self.rng.uniform(0.97, 1.03) * t + self.rng.uniform(0, 6.28)) * np.exp(-t * (16 + 11 * k)) / (1 + 0.55 * k)
        c = band(self.white(n), 300, min(6500, 9000 / max(size, 0.5) ** 0.5)) * np.exp(-t * 150)
        th = np.sin(2 * np.pi * (62 / max(size, 1) ** 0.3) * t) * np.exp(-t * 15)
        return (0.55 * x + 0.55 * c + 0.75 * th) * np.minimum(1, t * 3000)

    def synth_splash(self, size=1.0):
        n = int(self.sr * (0.35 + 0.30 * size)); t = np.arange(n) / self.sr
        e = np.minimum(1, t * 140) * np.exp(-t * (7.5 / (0.5 + 0.5 * size)))
        return (band(self.white(n), 180 / size ** 0.5, 2400) * e
                + 0.65 * band(self.white(n), 2400, 9000) * np.minimum(1, t * 60) * np.exp(-t * 6.0)
                + 0.9 * np.sin(2 * np.pi * (95 / size ** 0.4 * t - 30 * t * t)) * np.exp(-t * 20))

    def synth_whoosh(self, dur=1.4, f=240.0):
        n = int(self.sr * dur); t = np.linspace(-1, 1, n); w = self.white(n)
        lo = band(w, f * 0.35, f); hi = band(w, f, f * 2.6)
        e = np.exp(-(t / 0.34) ** 2); up = np.clip(0.75 - 0.6 * t, 0.05, 1.3)
        return (lo * (1.1 - 0.4 * up) + hi * up * 0.6) * e

    def finish(self, out_wav=None, reverb_sec=2.6, reverb_wet=0.85, target_lufs_db=-19.0, camera_mic=True):
        out_wav = out_wav or f'{ROOT}/out/sound.wav'
        os.makedirs(os.path.dirname(out_wav), exist_ok=True)
        m = int(self.sr * reverb_sec); ti = np.arange(m) / self.sr; ir = np.zeros((m, 2))
        for c in (0, 1):
            ir[:, c] = band(self.white(m), 120, 2200) * np.exp(-ti * 1.9) * np.clip(ti / 0.08, 0, 1) * 0.010
            for dl, g in ((0.48, 0.25), (0.79, 0.18), (1.32, 0.12), (1.9, 0.08)):
                if dl + 0.12 < reverb_sec:
                    q = int((dl + self.rng.uniform(-0.012, 0.012)) * self.sr)
                    bl = int(self.sr * 0.10)
                    ir[q:q + bl, c] += g * 0.15 * band(self.white(bl), 120, 1300) * np.exp(-np.arange(bl) / self.sr * 26)
        rv = np.stack([fftconvolve(self.wet[:self.N, c], ir[:, c])[:self.N] for c in (0, 1)], 1)
        mix = self.dry + reverb_wet * rv
        if camera_mic:
            mix += 0.00045 * self.rng.standard_normal((self.N, 2))
            mix = np.stack([band(mix[:, c], 38, 15500, 1) for c in (0, 1)], 1)
            mix += np.stack([0.85 * band(mix[:, c], 420, 15000, 1) + 0.40 * band(mix[:, c], 2200, 9000, 1) for c in (0, 1)], 1)
            lv = np.sqrt(np.maximum(sosfilt(butter(1, 5, 'low', fs=self.sr, output='sos'), (mix ** 2).mean(1)), 1e-9))
            g = (np.median(lv) / lv) ** 0.30
            g = np.clip(sosfilt(butter(1, 1.6, 'low', fs=self.sr, output='sos'),
                                np.r_[np.full(self.sr, g[:self.sr].mean()), g])[self.sr:], 0.45, 1.7)
            mix *= g[:, None]
        rms = np.sqrt((mix ** 2).mean()) + 1e-12
        mix *= (10 ** (target_lufs_db / 20.0)) / rms
        mix = np.tanh(mix * 1.15) / 1.15 * 0.97
        fi = min(int(0.06 * self.sr), self.N // 4); fo = min(int(0.10 * self.sr), self.N // 4)
        mix[:fi] *= np.linspace(0, 1, fi)[:, None]
        mix[-fo:] *= np.linspace(1, 0, fo)[:, None]
        assert np.isfinite(mix).all(), 'non-finite audio sample detected'
        wavfile.write(out_wav, self.sr, (np.clip(mix, -1, 1) * 32767).astype(np.int16))
        secs = max(1, int(self.dur))
        per_sec = [round(20 * np.log10(np.sqrt((mix[i * self.sr:(i + 1) * self.sr] ** 2).mean()) + 1e-12), 1) for i in range(secs)]
        lr = [round(float(np.sqrt((mix[:, c] ** 2).mean())), 4) for c in (0, 1)]
        print(f'audio: {out_wav} rms_dB/s={per_sec} peak={float(np.abs(mix).max()):.3f} L/R={lr}')
        return out_wav
