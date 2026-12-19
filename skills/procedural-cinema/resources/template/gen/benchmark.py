"""benchmark.py [--budget SEC] [--min-spp 16] [--max-spp 64] [--samples 8]

Samples frames across the timeline on the current GPU, measures real ms/spp at project resolution,
and writes config/ms.txt and config/spp.txt for deadline-aware rendering.
"""
import argparse
import os
import re
import subprocess
import sys
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from lib import ROOT, CFG, NFR, FPS, OFPS, HFOV


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--budget', type=float, default=1800.0, help='Target render time budget in seconds')
    ap.add_argument('--min-spp', type=int, default=16)
    ap.add_argument('--max-spp', type=int, default=64)
    ap.add_argument('--samples', type=int, default=8, help='Number of timeline keyframes to benchmark')
    ap.add_argument('--probe-spp', type=int, default=6)
    args = ap.parse_args()

    W, H = int(CFG['width']), int(CFG['height'])
    frames = np.unique(np.linspace(0, max(0, NFR - 1), args.samples).round().astype(int))
    os.makedirs(f'{ROOT}/out/bench', exist_ok=True)
    ms_list = []
    for f in frames:
        cmd = [
            f'{ROOT}/out/render', '--frames', str(int(f)), '--w', str(W), '--h', str(H),
            '--spp', str(args.probe_spp), '--slices', '1', '--fps', str(FPS), '--ofps', str(OFPS),
            '--fov', str(HFOV), '--fog', str(CFG['fog_density']), '--mist', str(CFG['mist_density']),
            '--out', 'out/bench',
        ]
        if not CFG.get('water', True):
            cmd.append('--nowater')
        res = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, check=True)
        m = re.search(r'(\d+)\s*ms/spp', res.stdout)
        ms = float(m.group(1)) if m else 100.0
        ms_list.append(ms)
        print(f'bench f{f:04d}: {ms:.0f} ms/spp ({W}x{H})')

    full_idx = np.arange(NFR)
    ms_all = np.interp(full_idx, frames, ms_list)
    overhead_per_frame = 2.2
    gpu_budget = max(60.0, args.budget - overhead_per_frame * NFR)
    # Allocate uniform baseline spp weighted slightly toward cheaper frames or uniform quality
    avg_ms = float(ms_all.mean())
    est_spp = int(np.clip(round((gpu_budget * 1000.0 / NFR) / max(avg_ms, 1.0)), args.min_spp, args.max_spp))
    spp_all = np.full(NFR, est_spp, dtype=int)

    os.makedirs(f'{ROOT}/config', exist_ok=True)
    with open(f'{ROOT}/config/ms.txt', 'w') as f:
        for v in ms_all: f.write(f'{v:.2f}\n')
    with open(f'{ROOT}/config/spp.txt', 'w') as f:
        for v in spp_all: f.write(f'{int(v)}\n')
    est_total = (ms_all * spp_all * 0.001 + overhead_per_frame).sum()
    print(f'wrote config/ms.txt & config/spp.txt: {NFR} frames @ {est_spp} spp -> est {est_total/60:.1f} min (budget {args.budget/60:.1f} min)')


if __name__ == '__main__':
    main()
