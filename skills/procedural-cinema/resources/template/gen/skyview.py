"""Inspect data/sky.raw as a tone-mapped panorama PNG. Usage: skyview.py data/sky.raw out/sky.png [exposure=1.0]"""
import cv2
import numpy as np
import sys
import os

sys.path.insert(0, os.path.dirname(__file__))
from view import agx

if __name__ == '__main__':
    with open(sys.argv[1], 'rb') as f:
        W, H = np.frombuffer(f.read(8), np.uint32)
        hs = np.frombuffer(f.read(32), np.float32)
        im = np.frombuffer(f.read(), np.float16).reshape(int(H), int(W), 4)[..., :3].astype(np.float32)
    print(f'sky {W}x{H} sun={hs[:3].round(3)} sunE={hs[3:6].round(2)} mean={im.mean((0,1)).round(3)} max={im.max():.1f}')
    ex = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
    o = agx(im * ex)
    im2 = (o[..., ::-1] * 255 + 0.5).astype(np.uint8)
    s = min(1.0, 2048.0 / float(W))
    if s < 1.0:
        im2 = cv2.resize(im2, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    cv2.imwrite(sys.argv[2], im2)
