"""crops.py out.png label:hdrpath:frame[:ev] ... : stacks 2-column close-up inspection crops."""
import os
import sys
import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from camera import cams, develop, static_ev
from view import load

if __name__ == '__main__':
    C = cams(); tiles = []
    for spec in sys.argv[2:]:
        parts = spec.split(':')
        label, path, f = parts[0], parts[1], int(parts[2])
        im = load(path)
        ev = float(parts[3]) if len(parts) > 3 else static_ev(im)
        img = (develop(im, C[min(f, len(C) - 1)], ev, noise=0.3, vis=0.0)[..., ::-1] * 255 + 0.5).astype(np.uint8)
        cv2.putText(img, label, (12, 32), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(img, label, (12, 32), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2, cv2.LINE_AA)
        tiles.append(img)
    cols = 2 if len(tiles) >= 2 else 1
    while len(tiles) % cols:
        tiles.append(np.zeros_like(tiles[0]))
    grid = np.vstack([np.hstack(tiles[i:i + cols]) for i in range(0, len(tiles), cols)])
    cv2.imwrite(sys.argv[1], grid)
    print(f'crops: {len(tiles)} tiles -> {sys.argv[1]}')
