"""post.py hdrdir outdir first last step : meters preview frames, smooths AE + glare vis, develops PNGs."""
import os
import sys
from multiprocessing import Pool
import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from camera import cams, meter, autoexposure, develop, sunpos, sunvis, smooth_sunvis
from view import load
from lib import OFPS


def _measure(args):
    p, cam = args
    if not os.path.exists(p): return np.nan, np.nan
    im = load(p)
    h, w = im.shape[:2]
    return meter(im), sunvis(im, sunpos(cam, h, w))


def _develop(args):
    cv2.setNumThreads(2)
    src, dst, f, ev, vis, cam = args
    im = develop(load(src), cam, ev, seed=f, vis=vis)
    cv2.imwrite(dst, (im[..., ::-1] * 255 + 0.5).astype(np.uint8))
    return f


if __name__ == '__main__':
    s, d, a, b, st = sys.argv[1], sys.argv[2], *[int(x) for x in sys.argv[3:6]]
    os.makedirs(d, exist_ok=True)
    C = cams(); fr = list(range(a, b, st))
    with Pool(min(6, os.cpu_count() or 4)) as p:
        res = p.map(_measure, [(f'{s}/f{f:04d}.hdr16', C[min(f, len(C) - 1)]) for f in fr])
        m = np.array([r[0] for r in res]); vs = np.array([r[1] for r in res])
        ok = ~np.isnan(m); full = np.arange(a, b)
        mf = np.interp(full, np.array(fr)[ok], m[ok])
        vf = smooth_sunvis(np.interp(full, np.array(fr)[ok], vs[ok]), fps=OFPS)
        ev = autoexposure(mf, fps=OFPS); np.save(f'{s}/ev.npy', ev)
        print('meter', m[ok][::max(1, len(m[ok]) // 10)].round(2), 'ev', ev[::max(1, len(ev) // 10)].round(2))
        jobs = [(f'{s}/f{f:04d}.hdr16', f'{d}/p{i:04d}.png', f, float(ev[f - a]), float(vf[f - a]), C[min(f, len(C) - 1)])
                for i, f in enumerate(fr) if ok[i]]
        print(len(p.map(_develop, jobs, chunksize=1)), 'developed')
