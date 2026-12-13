"""Ornament layers for forest, campus, autumn from the existing art.

For each theme and layout: segment the motifs of the current art, pick a few strong ones
near chosen cell corners and edges, cut them out with a clean alpha (frame background keyed
out, soft edge), scale them up around their own center and place them over the cell edge.
usage: python3 scripts/frame-ornaments.py . public/frames [preview.png]  (needs Pillow, numpy, scipy; offline only)
"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT, OUT = sys.argv[1], sys.argv[2]
L = {'1x4': (600, 1800, 40, 24, 200, 1, 4), '2x3': (1200, 1800, 48, 28, 220, 2, 3), '2x4': (1200, 1800, 40, 24, 200, 2, 4)}
SCALE = 1.6
MAX_IN = 0.15  # overlap into a cell, as a share of its width or height
FOOT_CLEAR = 6
# shadow ink per theme: a dark shade of each frame color, not plain black
SHADOW = {'forest': (12, 30, 18), 'campus': (30, 50, 70), 'autumn': (70, 40, 20)}  # px above the footer band that stays clear


def cells(W, H, pad, gap, foot, cols, rows):
    w = (W - pad * 2 - gap * (cols - 1)) / cols
    h = (H - pad - foot - gap * (rows - 1)) / rows
    return [(round(pad + c * (w + gap)), round(pad + r * (h + gap)), round(w), round(h)) for r in range(rows) for c in range(cols)]


def anchors(lid, cs, cols, rows):
    """(x, y) points on cell corners and edges where an enlarged motif goes."""
    first, last_top = cs[0], cs[cols - 1]
    pts = [(first[0], first[1]), (last_top[0] + last_top[2], last_top[1])]  # top outer corners
    if cols == 1:
        x, y, w, h = first
        pts.append((x + w * 0.55, y))  # top edge
        g = cs[1][1] - (y + h)
        pts.append((x + w, cs[1][1] - g / 2))  # right edge, gap row 1/2
        pts.append((x, cs[2][1] - g / 2))  # left edge, gap row 2/3
        pts.append((x + w, cs[3][1] - g / 2))  # right edge, gap row 3/4
    else:
        a, b = cs[0], cs[1]
        gx = (a[0] + a[2] + b[0]) / 2
        pts.append((gx, a[1]))  # top, between the two columns
        g = cs[cols][1] - (a[1] + a[3])
        pts.append((a[0], cs[cols][1] - g / 2))  # left edge, gap row 1/2
        pts.append((b[0] + b[2], cs[2 * cols][1] - g / 2))  # right edge, gap row 2/3
        pts.append((gx, cs[2 * cols][1] - g / 2))  # center cross, gap row 2/3
        if rows == 4:
            pts.append((a[0], cs[3 * cols][1] - g / 2))  # left edge, gap row 3/4
    return pts


def segment(art, theme, H, foot):
    body = art[: H - foot]
    bgc = np.median(body.reshape(-1, 3), axis=0)
    dist = np.sqrt(((art - bgc) ** 2).sum(axis=2))
    t = 30 if theme == 'campus' else 45
    fg = dist > t
    fg[H - foot:] = False
    fg = ndimage.binary_opening(fg, iterations=1)
    fg = ndimage.binary_fill_holes(fg)
    lab, n = ndimage.label(fg)
    return bgc, dist, lab, n


def score_kind(rgb, theme):
    """Higher for the motifs that read best at a glance."""
    r, g, b = rgb
    sat = max(rgb) - min(rgb)
    if theme == 'forest':
        return 2.0 if r > g + 30 else 1.0  # acorns over the pale oak leaves
    if theme == 'campus':
        if min(rgb) > 215:
            return 0.0  # clouds are too faint over a photo
        return 1.0 + sat / 255
    return 1.0 + sat / 255  # autumn: saturated maple leaves and acorns


def sprite(art, bgc, dist, lab, i, theme):
    sl = ndimage.find_objects(lab)[i - 1]
    y0, y1 = max(sl[0].start - 4, 0), sl[0].stop + 4
    x0, x1 = max(sl[1].start - 4, 0), sl[1].stop + 4
    m = lab[y0:y1, x0:x1] == i
    d = dist[y0:y1, x0:x1]
    # the felt pieces have a thin rim close to the frame color (lighter on the sky and the cream,
    # darker on the forest green): rebuild the core from a stricter key and pull it in, so no rim
    # of frame color travels onto a photo
    strict = {'campus': 70, 'autumn': 80, 'forest': 70}[theme]
    m = ndimage.binary_fill_holes(ndimage.binary_opening(m & (d > strict), iterations=1))
    m = ndimage.binary_erosion(m, iterations=2)
    grow = ndimage.binary_dilation(m, iterations=2)
    # soft 1 to 2 px edge from the cleaned core, so the cut does not step
    a = np.clip((ndimage.gaussian_filter(m.astype(np.float32), 1.0) - 0.1) / 0.6, 0, 1) * grow
    # the colors under the soft edge are the felt's own: pull them in from the core
    idx = ndimage.distance_transform_edt(~m, return_distances=False, return_indices=True)
    rgb = art[y0:y1, x0:x1].astype(np.float32)
    rgb = rgb[idx[0], idx[1]]
    rgba = np.dstack([rgb, a * 255]).astype(np.uint8)
    im = Image.fromarray(rgba, 'RGBA')
    cy, cx = ndimage.center_of_mass(m)
    return im, (x0 + cx, y0 + cy)


def build(theme, lid):
    g = L[lid]
    W, H, pad, gap, foot, cols, rows = g
    art = np.asarray(Image.open(f'{ROOT}/public/frames/{theme}-{W}x{H}.webp').convert('RGB')).astype(np.float32)
    bgc, dist, lab, n = segment(art, theme, H, foot)
    cs = cells(*g)
    sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
    coms = ndimage.center_of_mass(lab > 0, lab, range(1, n + 1))
    means = ndimage.mean(art[..., 0], lab, range(1, n + 1)), ndimage.mean(art[..., 1], lab, range(1, n + 1)), ndimage.mean(art[..., 2], lab, range(1, n + 1))
    objs = ndimage.find_objects(lab)
    med = np.median(sizes[sizes > 300]) if (sizes > 300).any() else 1
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    used = set()
    placed = []
    for k, (ax, ay) in enumerate(anchors(lid, cs, cols, rows)):
        best, bs = None, -1e9
        for i in range(1, n + 1):
            if i in used or sizes[i - 1] < med * 0.7 or sizes[i - 1] > med * 3:
                continue
            sl = objs[i - 1]
            if sl[0].start < 2 or sl[1].start < 2 or sl[1].stop > W - 2 or sl[0].stop > H - foot - 2:
                continue  # cut by the canvas edge or the footer
            cy, cx = coms[i - 1]
            kind = score_kind((means[0][i - 1], means[1][i - 1], means[2][i - 1]), theme)
            if kind <= 0:
                continue
            d = np.hypot(cx - ax, cy - ay)
            if d > 280:
                continue
            s = kind * 100 - d + sizes[i - 1] / med * 10
            # alternate kinds so a sheet is not all one motif
            if placed and theme != 'campus' and abs(kind - placed[-1]) < 0.05 and theme == 'forest':
                s -= 60
            if s > bs:
                best, bs = i, s
        if best is None:
            print('  no motif for anchor', k)
            continue
        used.add(best)
        placed.append(score_kind((means[0][best - 1], means[1][best - 1], means[2][best - 1]), theme))
        im, (cx, cy) = sprite(art, bgc, dist, lab, best, theme)
        sc = 1.4 if theme == 'autumn' else SCALE  # the autumn leaves are already the largest motifs
        if cols == 2 and abs(ax - W / 2) < 30 and ay > pad + 5:
            sc = min(sc, 1.4)  # the center cross touches four photos
        big = im.resize((round(im.width * sc), round(im.height * sc)), Image.LANCZOS)
        # a slight turn so the copy does not look stamped next to its original
        big = big.rotate([-14, 10, -6, 16, -10, 8, -18][k % 7], resample=Image.BICUBIC, expand=True)
        # center on the anchor, nudged toward the original motif but kept in reach of the edge
        px, py = ax + np.clip(cx - ax, -18, 18), ay + np.clip(cy - ay, -18, 18)
        lim = np.ones((H, W), bool)
        for x, y, w, h in cs:
            ix, iy = round(w * MAX_IN), round(h * MAX_IN)
            lim[y + iy:y + h - iy, x + ix:x + w - ix] = False
        lim[H - foot - FOOT_CLEAR:] = False
        # keep most of the motif on the canvas
        px = float(np.clip(px, big.width * 0.38, W - big.width * 0.38))
        py = max(py, big.height * 0.38)
        # outward = away from the middle of the canvas, so a motif that reaches too deep slides back onto the frame
        ox, oy = np.sign(px - W / 2) if abs(px - W / 2) > 30 else 0, -1 if py < (H - foot) * 0.2 else 0
        if ox == 0 and oy == 0:
            oy = -1
        for step in range(60):
            layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
            layer.alpha_composite(big, (int(round(px - big.width / 2)), int(round(py - big.height / 2))))
            A = np.asarray(layer)[..., 3]
            if not (A[~lim] > 8).any():
                break
            px, py = px + ox * 2, py + oy * 2
        else:
            print('  anchor', k, 'clipped by the limits')
        La = np.asarray(layer).copy()
        La[..., 3] = np.where(lim, La[..., 3], 0)
        # a short soft shadow, so the felt piece reads as lying on top of the photo
        sa = ndimage.gaussian_filter(La[..., 3].astype(np.float32), 3.5)
        sa = np.roll(sa, (5, 2), axis=(0, 1)) * 0.30 * lim
        sh = np.zeros((H, W, 4), np.uint8)
        sh[..., :3] = (np.asarray(SHADOW[theme])).astype(np.uint8)
        sh[..., 3] = np.clip(sa, 0, 255).astype(np.uint8)
        out.alpha_composite(Image.fromarray(sh, 'RGBA'))
        out.alpha_composite(Image.fromarray(La, 'RGBA'))
    return out, art.astype(np.uint8), cs


if __name__ == '__main__':
    tiles = []
    for theme in ['forest', 'campus', 'autumn']:
        for lid in L:
            out, art, cs = build(theme, lid)
            out.save(f'{OUT}/{theme}-{lid}-ornaments.webp', 'WEBP', quality=88, method=6, exact=False)
            print(theme, lid)
            if len(sys.argv) > 3:
                base = Image.fromarray(art).convert('RGBA')
                ph = Image.new('RGBA', base.size, (0, 0, 0, 0))
                from PIL import ImageDraw
                dr = ImageDraw.Draw(ph)
                for x, y, w, h in cs:
                    dr.rectangle([x, y, x + w, y + h], fill=(150, 150, 150, 255))
                base.alpha_composite(ph)
                base.alpha_composite(out)
                tiles.append(base.resize((base.width // 3, base.height // 3)))
    if tiles:
        o = Image.new('RGB', (sum(t.width for t in tiles) + 10 * len(tiles), 600), 'white')
        x = 0
        for t in tiles:
            o.paste(t, (x, 0)); x += t.width + 10
        o.save(sys.argv[3])
