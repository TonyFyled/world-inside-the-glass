"""sheet.py imgdir out.png first last step cols : builds a labeled contact sheet from pXXXX.png frames."""
import cv2
import numpy as np
import sys

if __name__ == '__main__':
    d, out, a, b, st, cols = sys.argv[1], sys.argv[2], *[int(x) for x in sys.argv[3:7]]
    ims = []
    for i in range(a, b, st):
        img = cv2.imread(f'{d}/p{i:04d}.png')
        if img is None: continue
        im = cv2.resize(img, (480, 270), interpolation=cv2.INTER_AREA)
        cv2.putText(im, f'#{i}', (8, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(im, f'#{i}', (8, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 1, cv2.LINE_AA)
        ims.append(im)
    if not ims:
        raise SystemExit(f'No pXXXX.png files found in {d}')
    while len(ims) % cols:
        ims.append(np.zeros_like(ims[0]))
    cv2.imwrite(out, np.vstack([np.hstack(ims[i:i + cols]) for i in range(0, len(ims), cols)]))
    print(f'sheet: {len(ims)} tiles -> {out}')
