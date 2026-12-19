"""Starter diegetic spatial audio script driven by camera heading and scene events."""
import os
import sys
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from lib import DUR
from audio_lib import SpatialMixer, band, norm

if __name__ == '__main__':
    M = SpatialMixer.from_camera_bin(duration=DUR)
    gust = np.clip(0.65 + 0.35 * M.slow(1.0) + 0.18 * M.slow(2.8), 0.1, 2.0)
    # Directional wind & water lapping
    M.cont(norm(band(M.white(), 140, 850)) * gust, np.radians(240), 0.016, send=0.15)
    M.cont(norm(band(M.white(), 900, 3600)) * gust ** 1.5, np.radians(200), 0.004)
    for az in (20, 140, 260):
        M.cont(norm(band(M.white(), 280, 1500)) * np.clip(M.slow(2.4) + 0.25, 0, 3) ** 1.3, np.radians(az), 0.010)
    # Subtle low resonant hum from the orbiting stone sanctuary at (0, 56, 12)
    M.cont(norm(band(M.white(), 32, 110)) * (1 + 0.35 * M.slow(1.2)), np.radians(0), 0.028, send=0.35)
    # Occasional distant stone clicks placed in 3D space
    for i in range(18):
        t = float(M.rng.uniform(0.1, max(0.5, DUR - 0.5)))
        ang = float(M.rng.uniform(0, 2 * np.pi))
        pos = [np.cos(ang) * 9.5, 56.0 + np.sin(ang) * 9.5, 12.0]
        M.event(M.synth_stone_clack(float(M.rng.uniform(0.8, 2.2))), t, pos, g=0.14, send=0.55)
    M.finish()
