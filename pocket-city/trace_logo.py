"""Trace a flat-colour logo image into painted layers for wallLogo:  trace_logo.py image.png out.json --palette '#e60012,#ffffff,#231816' [--crop x0,y0,x1,y1] [--eps 1.0] [--min 12]

Each opaque pixel takes the nearest palette colour. Every connected patch of one colour becomes its outer outline
(holes filled), and the patches are listed largest first, so painting them in order rebuilds the image: a counter
inside a letter is a smaller patch painted after the letter. Output: {"width": w, "layers": [[colour, poly], ...]},
height 1, y up, like the other traced logos.
"""
import argparse
import json

import numpy as np
from PIL import Image
from scipy import ndimage

p = argparse.ArgumentParser()
p.add_argument('image'); p.add_argument('out')
p.add_argument('--palette', required=True)
p.add_argument('--crop'); p.add_argument('--outline', help='colour,px: a silhouette grown by px pixels, painted first'); p.add_argument('--eps', type=float, default=1.0); p.add_argument('--min', type=int, default=12)
a = p.parse_args()

im = Image.open(a.image).convert('RGBA')
if a.crop: im = im.crop(tuple(int(v) for v in a.crop.split(',')))
px = np.asarray(im).astype(int)
pal = [s.strip() for s in a.palette.split(',')]
rgb = np.array([[int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in pal])
d = ((px[..., None, :3] - rgb[None, None]) ** 2).sum(-1)
idx = np.where(px[..., 3] > 128, d.argmin(-1), -1)


def trace(mask):
    """outer outline of a hole-free mask along the pixel edges, inside kept on the right"""
    H, W = mask.shape
    m = np.zeros((H + 2, W + 2), bool); m[1:-1, 1:-1] = mask
    ins = lambda r, c: m[r + 1, c + 1]
    r0 = int(np.argmax(mask.any(1))); c0 = int(np.argmax(mask[r0]))
    y, x, dy, dx = r0, c0, 0, 1
    pts = []
    while True:
        pts.append((x, y))
        y, x = y + dy, x + dx
        if (y, x) == (r0, c0): break
        for ndy, ndx in ((-dx, dy), (dy, dx), (dx, -dy)):       # left, straight, right
            # pixel on the right of the edge from (y, x) along (ndy, ndx), and on the left
            my, mx = y + ndy / 2, x + ndx / 2
            ry, rx = int(np.floor(my + ndx / 2)), int(np.floor(mx - ndy / 2))
            ly, lx = int(np.floor(my - ndx / 2)), int(np.floor(mx + ndy / 2))
            if ins(ry, rx) and not ins(ly, lx): dy, dx = ndy, ndx; break
    return pts


def simplify(pts, eps):
    P = np.array(pts, float)
    keep = np.zeros(len(P), bool); keep[0] = True
    # split the loop at its farthest point from the start, then Douglas-Peucker each half
    far = int(np.argmax(((P - P[0]) ** 2).sum(1))); keep[far] = True
    stack = [(0, far), (far, len(P))]
    while stack:
        i, j = stack.pop()
        A, B = P[i], P[j % len(P)]
        seg = P[i + 1:j]
        if not len(seg): continue
        v = B - A; n = np.hypot(*v)
        dist = np.abs(v[0] * (seg[:, 1] - A[1]) - v[1] * (seg[:, 0] - A[0])) / n if n else np.hypot(*(seg - A).T)
        k = int(np.argmax(dist))
        if dist[k] > eps: keep[i + 1 + k] = True; stack += [(i, i + 1 + k), (i + 1 + k, j)]
    return P[keep]


patches = []
for ci, col in enumerate(pal):
    lab, n = ndimage.label(idx == ci)
    for k in range(1, n + 1):
        mask = ndimage.binary_fill_holes(lab == k)
        area = int(mask.sum())
        if area < a.min: continue
        pts = simplify(trace(mask), a.eps)
        if len(pts) >= 3: patches.append((area, col, pts))
if a.outline:
    col, grow = a.outline.split(',')
    sil = ndimage.binary_fill_holes(ndimage.binary_dilation(idx >= 0, iterations=int(grow)))
    lab, n = ndimage.label(sil)
    for k in range(1, n + 1):
        mask = lab == k
        if mask.sum() >= a.min: patches.append((10 ** 9 + int(mask.sum()), col, simplify(trace(mask), a.eps)))
    idx = np.where(sil, np.maximum(idx, 0), -1)          # the width below includes the outline
patches.sort(key=lambda q: -q[0])

ys, xs = np.where(idx >= 0)
x0, y1 = xs.min(), ys.max() + 1
Hh = y1 - ys.min()
layers = [[col, [[round((x - x0) / Hh, 3), round((y1 - y) / Hh, 3)] for x, y in pts]] for _, col, pts in patches]
json.dump({'width': round((xs.max() + 1 - x0) / Hh, 3), 'layers': layers}, open(a.out, 'w'), separators=(',', ':'))
print(len(layers), 'layers,', sum(len(l[1]) for l in layers), 'points; width', round((xs.max() + 1 - x0) / Hh, 3))
