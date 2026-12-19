"""Parallel per-frame motion, deformation, particle, and puff exporter."""
import os
import pickle
import sys
import time
from multiprocessing import Pool
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from lib import DATA, FPS, NF
from fx_lib import write_particles, write_puffs


def _work(frame_list):
    import scene as sc
    A = pickle.load(open(f'{DATA}/anim.pkl', 'rb'))
    bp, pp = sc.build_fx()
    for f in frame_list:
        t = f / FPS
        if A['ndyn']:
            sc.eval_dyn(A, t).astype(np.float32).tofile(f'{DATA}/dyn/f{f:04d}.bin')
        if A['defv']:
            sc.eval_def(A, t).astype(np.float32).tofile(f'{DATA}/def/f{f:04d}.bin')
        write_particles(f, bp.eval(t))
        write_puffs(f, pp.eval(t))
    return len(frame_list)


if __name__ == '__main__':
    t0 = time.time()
    for d in ('dyn', 'def', 'part', 'puff'):
        os.makedirs(f'{DATA}/{d}', exist_ok=True)
    fr = list(range(0, NF + 2))
    n = min(6, os.cpu_count() or 4)
    with Pool(n) as p:
        total = sum(p.map(_work, [fr[i::n] for i in range(n)]))
    print(f'exported {total} sim frames in {time.time() - t0:.1f}s')
