"""finish.py [out.mp4] : meter -> smoothed AE + glare -> develop all archived HDR frames -> stream to ffmpeg with audio."""
import os
import shutil
import subprocess
import sys
import time
from multiprocessing import Pool
import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from camera import cams, meter, autoexposure, develop, sunpos, sunvis, smooth_sunvis
from archive import loadp
from lib import ROOT, CFG, NFR, OFPS, DUR

ARC = f'{ROOT}/out/arc'


def _measure_job(args):
    cv2.setNumThreads(1)
    f, cam = args
    im = loadp(f'{ARC}/f{f:04d}.png')
    h, w = im.shape[:2]
    return meter(im), sunvis(im, sunpos(cam, h, w))


def _develop_job(args):
    cv2.setNumThreads(1)
    f, ev, vis, cam = args
    im = develop(loadp(f'{ARC}/f{f:04d}.png'), cam, ev, seed=f, vis=vis)
    return (im * 255 + 0.5).astype(np.uint8).tobytes()


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, CFG.get('output_mp4', 'out/video.mp4'))
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    t0 = time.time(); C = cams()
    miss = [f for f in range(NFR) if not os.path.exists(f'{ARC}/f{f:04d}.png')]
    assert not miss, f'missing archived frames in {ARC}: {miss[:10]}'
    h, w = cv2.imread(f'{ARC}/f0000.png', cv2.IMREAD_UNCHANGED).shape[:2]
    ffmpeg = shutil.which('ffmpeg')
    if not ffmpeg:
        raise SystemExit('ffmpeg not found on PATH. Install with `brew install ffmpeg`, then re-run finish.py (archived HDR frames are preserved in out/arc/).')
    wav = f'{ROOT}/out/sound.wav'
    has_audio = os.path.exists(wav)
    with Pool(min(8, os.cpu_count() or 4)) as p:
        res = p.map(_measure_job, [(f, C[min(f, len(C) - 1)]) for f in range(NFR)], chunksize=4)
        m = np.array([r[0] for r in res]); vs = smooth_sunvis([r[1] for r in res], fps=OFPS)
        ev = autoexposure(m, fps=OFPS)
        np.save(f'{ROOT}/out/ev.npy', ev); np.save(f'{ROOT}/out/sunvis.npy', vs)
        print(f'metered {time.time() - t0:.1f}s  ev={ev[::max(1, NFR // 10)].round(2)}', flush=True)
        cmd = [
            ffmpeg, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', str(OFPS), '-i', '-',
        ]
        if has_audio:
            cmd += ['-i', wav, '-map', '0:v', '-map', '1:a']
        cmd += [
            '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p',
            '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-profile:v', 'high',
            '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
        ]
        if has_audio:
            cmd += ['-c:a', 'aac', '-b:a', '320k']
        cmd += ['-movflags', '+faststart', '-t', str(DUR), out]
        ff = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        jobs = [(f, float(ev[f]), float(vs[f]), C[min(f, len(C) - 1)]) for f in range(NFR)]
        for i, b in enumerate(p.imap(_develop_job, jobs, chunksize=1)):
            ff.stdin.write(b)
            if i % max(1, NFR // 6) == 0:
                print(f'developed {i}/{NFR} ({time.time() - t0:.1f}s)', flush=True)
        ff.stdin.close(); ff.wait()
    print(f'done {time.time() - t0:.1f}s rc={ff.returncode} size={os.path.getsize(out) / 1e6:.1f}MB -> {out}')
