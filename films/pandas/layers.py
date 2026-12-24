"""Cuts the standoff into layers along the drawn outlines, from rough outlines by hand, and fills what each one covered.

    python3 films/pandas/layers.py films/pandas/material/standoff-1.webp OUT_DIR      (needs Pillow and numpy)
"""
import heapq
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1:3]
os.makedirs(OUT, exist_ok=True)
P = {
 'scarf': [(392,554),(366,551),(356,538),(336,500),(316,475),(295,465),(276,470),(247,472),(240,480),(210,484),(235,490),(271,494),(301,500),(316,510),(334,540),(351,557),(374,562),(361,565),(316,568),(301,561),(281,548),(251,542),(225,544),(190,553),(160,574),(180,571),(175,586),(190,576),(201,578),(185,596),(189,610),(208,593),(225,573),(258,561),(276,558),(296,566),(316,580),(341,583),(366,573),(392,568)],
 'bao': [(444,454),(426,461),(418,482),(427,497),(412,523),(406,542),(397,548),(388,558),(386,571),(367,575),(342,592),(301,608),(277,615),(258,629),(246,654),(234,687),(229,722),(241,740),(268,741),(286,722),(287,707),(273,692),(284,677),(301,662),(316,649),(350,645),(331,674),(335,700),(320,720),(287,744),(286,752),(241,782),(227,800),(218,823),(200,853),(155,896),(155,910),(190,916),(217,909),(222,884),(261,860),(296,857),(331,833),(382,809),(412,807),(452,823),(473,838),(500,843),(515,873),(510,899),(563,905),(586,895),(578,884),(548,868),(551,833),(559,818),(556,780),(533,757),(503,746),(505,741),(475,727),(479,718),(480,707),(500,664),(528,694),(553,708),(578,704),(606,674),(608,659),(603,639),(586,629),(568,632),(559,649),(533,634),(525,616),(548,598),(555,578),(559,535),(548,500),(548,482),(533,467),(521,476),(492,467),(463,472),(457,459)],
 'kuro': [(1393,87),(1377,104),(1364,115),(1365,131),(1372,139),(1353,152),(1335,168),(1328,161),(1318,160),(1310,173),(1315,188),(1322,190),(1314,213),(1311,229),(1319,255),(1316,271),(1335,294),(1335,308),(1343,326),(1329,345),(1300,364),(1310,379),(1304,396),(1304,417),(1287,473),(1271,495),(1258,499),(1256,517),(1243,565),(1237,594),(1229,600),(1229,610),(1231,630),(1221,644),(1227,660),(1254,675),(1277,677),(1288,662),(1291,623),(1296,617),(1297,603),(1321,580),(1321,614),(1305,677),(1281,728),(1263,816),(1281,799),(1283,831),(1294,846),(1301,805),(1320,853),(1313,859),(1271,883),(1268,893),(1297,906),(1400,903),(1402,868),(1402,842),(1422,816),(1462,823),(1505,822),(1509,832),(1515,822),(1522,838),(1565,826),(1572,872),(1590,846),(1603,838),(1619,853),(1645,873),(1660,893),(1655,922),(1670,933),(1747,932),(1757,919),(1747,882),(1739,862),(1724,811),(1733,808),(1736,791),(1759,809),(1744,774),(1722,722),(1702,671),(1727,662),(1742,637),(1742,608),(1750,594),(1744,585),(1759,526),(1756,489),(1764,470),(1748,452),(1745,438),(1727,407),(1700,356),(1671,322),(1661,290),(1650,271),(1629,257),(1594,249),(1544,232),(1519,213),(1499,185),(1480,185),(1462,171),(1425,147),(1420,132),(1406,128),(1405,107),(1398,96)],
 'tail_r': [(1516,652),(1542,736),(1559,791),(1566,828),(1572,872),(1590,846),(1594,820),(1603,808),(1618,805),(1639,843),(1653,832),(1665,838),(1676,822),(1667,785),(1699,811),(1713,796),(1730,781),(1759,809),(1744,774),(1722,722),(1702,673),(1675,671),(1645,664),(1627,640)],
 'tail_l': [(1321,612),(1305,677),(1281,728),(1263,816),(1281,799),(1283,831),(1294,846),(1301,785),(1311,722),(1334,660),(1347,612)],
}
im = np.asarray(Image.open(SRC).convert('RGB')).astype(np.float32)
H, W = im.shape[:2]
soft = np.asarray(Image.open(SRC).convert('RGB').filter(ImageFilter.MedianFilter(3))).astype(np.float32)
luma = soft @ np.array([.3, .59, .11], np.float32)


def poly(p):
    m = Image.new('L', (W, H))
    ImageDraw.Draw(m).polygon([tuple(q) for q in p], fill=255)
    return m


def grow(m, r):
    return m.filter(ImageFilter.MaxFilter(2 * r + 1)) if r > 0 else m.filter(ImageFilter.MinFilter(-2 * r + 1))


def cut(p, slack=4):
    """Water rises from inside and outside of a rough outline and meets on the drawn one."""
    m = poly(p)
    inner, outer = np.asarray(grow(m, -slack)) > 0, np.asarray(grow(m, slack)) > 0
    lab = np.where(inner, 1, np.where(outer, 0, 2)).astype(np.int8)
    heap, n = [], 0
    band = np.argwhere(lab == 0)
    todo = {(int(y), int(x)) for y, x in band}

    def push(y, x):
        nonlocal n
        for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
            q = (y + dy, x + dx)
            if q in todo:
                step = float(np.abs(soft[y, x] - soft[q]).max())
                if lab[y, x] == 2 and luma[q] < 52:  # Ink belongs to the figure it is drawn round.
                    step += 45
                heapq.heappush(heap, (step, n, q, lab[y, x]))
                n += 1
    ys, xs = band[:, 0], band[:, 1]
    edge = {(int(y + a), int(x + b)) for y, x in zip(ys, xs) for a, b in ((0, 1), (1, 0), (0, -1), (-1, 0))}
    for y, x in edge:
        if 0 <= y < H and 0 <= x < W and lab[y, x]:
            push(y, x)
    while heap:
        c, _, q, l = heapq.heappop(heap)
        if q not in todo:
            continue
        todo.discard(q)
        lab[q] = l
        push(*q)
    a = Image.fromarray(((lab == 1) * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3))
    # Lines of the background that touch the outline leave thorns: they are cut off, unless they lie inside the rough outline.
    b = np.asarray(a.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))) > 0
    return b | ((np.asarray(a) > 0) & (np.asarray(grow(m, 1)) > 0))


def fill(rgb, hole, upright=False, turns=45):
    """What lies behind: from above and below for upright stripes, else from the nearest edge, smoothed."""
    out = rgb.copy()
    if upright:
        for x in np.where(hole.any(0))[0]:
            col = hole[:, x]
            ys = np.where(col)[0]
            for run in np.split(ys, np.where(np.diff(ys) > 1)[0] + 1):
                a, b = max(run[0] - 2, 0), min(run[-1] + 2, H - 1)
                t = ((run - a) / (b - a))[:, None]
                out[run, x] = rgb[a, x] * (1 - t) + rgb[b, x] * t
        return out
    left = hole.copy()
    for _ in range(turns):
        if not left.any():
            break
        ok = ~left
        s, n = np.zeros_like(out), np.zeros((H, W, 1), np.float32)
        for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            r = np.roll(np.roll(ok, dy, 0), dx, 1)[..., None]
            s += np.roll(np.roll(out, dy, 0), dx, 1) * r
            n += r
        now = left & (n[..., 0] > 0)
        out[now] = (s / np.maximum(n, 1))[now]
        left &= ~now
    return out


def mirror(rgb, hole, deep=45):
    """What lies behind, close to the edge: the picture outside, folded inwards, so that its texture goes on."""
    yy, xx = np.mgrid[0:H, 0:W]
    ny, nx = np.where(hole, -9999, yy), np.where(hole, -9999, xx)
    far = np.where(hole, 1e9, 0.0)
    for _ in range(deep):
        for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            qy, qx = np.roll(np.roll(ny, dy, 0), dx, 1), np.roll(np.roll(nx, dy, 0), dx, 1)
            d = np.where(qy < 0, 1e9, (qy - yy) ** 2.0 + (qx - xx) ** 2.0)
            better = hole & (d < far)
            far[better], ny[better], nx[better] = d[better], qy[better], qx[better]
    near = hole & (far < 1e8)
    fy, fx = np.clip(2 * ny - yy, 0, H - 1), np.clip(2 * nx - xx, 0, W - 1)
    inside = hole[fy, fx]
    fy, fx = np.where(inside, ny, fy), np.where(inside, nx, fx)
    out = rgb.copy()
    out[near] = rgb[fy, fx][near]
    rough = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
    out[near] = np.asarray(rough).astype(np.float32)[near]
    return out


def save(name, rgb, mask):
    # Colour runs on under the soft edge, so that no fringe of the old background is left.
    a = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6)))
    ring = np.asarray(grow(Image.fromarray((mask * 255).astype(np.uint8)), 2)) > 0
    c = fill(rgb, ring & ~mask, turns=3)
    Image.fromarray(np.dstack([np.clip(c, 0, 255).astype(np.uint8), a]), 'RGBA').save(f'{OUT}/{name}.png')


M = {k: cut(p) for k, p in P.items()}
M['scarf'] &= ~M['bao']
body = M['kuro'] | M['tail_r'] | M['tail_l']
wide = lambda m, r: np.asarray(grow(Image.fromarray((m * 255).astype(np.uint8)), r)) > 0
bg = fill(im, wide(M['scarf'], 6) & ~M['bao'], upright=True)
bg = mirror(bg, wide(M['bao'] | body, 3))
Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8)).save(f'{OUT}/back.png')
save('scarf', im, M['scarf'])
save('bao', im, M['bao'])
save('tail_r', im, M['tail_r'])
save('tail_l', im, M['tail_l'])
# Under the coat tails the legs go on; where there was open air behind them, the body ends.
tails = M['tail_r'] | M['tail_l']
legs = body & ~tails
under = Image.new('L', (W, H))
ImageDraw.Draw(under).polygon([(1516,640),(1548,740),(1566,800),(1600,836),(1650,872),(1739,866),(1724,790),(1702,720),(1690,660)], fill=255)
ImageDraw.Draw(under).polygon([(1345,600),(1330,680),(1306,760),(1304,810),(1330,800),(1350,640)], fill=255)
keep = legs | (np.asarray(under) > 0)
save('kuro', fill(im, keep & ~legs), keep)
over = np.asarray(Image.fromarray(im.astype(np.uint8))).copy()
for k, c in (('scarf', (255, 0, 0)), ('bao', (0, 255, 0)), ('kuro', (255, 255, 0)), ('tail_r', (0, 255, 255)), ('tail_l', (255, 0, 255))):
    e = M[k] & ~(np.asarray(grow(Image.fromarray((M[k] * 255).astype(np.uint8)), -1)) > 0)
    over[e] = c
Image.fromarray(over).crop((140, 60, 1780, 960)).save(f'{OUT}/seen.jpg', quality=92)
print({k: int(m.sum()) for k, m in M.items()})
