# Task 89: the Markdown document icon (a page with a folded corner and the Sumi mark: four ink lines, the margin
# rule, the vermilion note, a cherry-blossom petal). Drawn with Pillow at 1024 px and scaled down; 16 / 32 the strokes are thickened so
# they still read. Writes markdown.ico (16, 24, 32, 48, 64, 256) and a preview PNG beside it.
#   python tools/installer/make_icon.py   (tools/msix/make-assets.py imports page())
import math
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
PAPER, EDGE, INK, NOTE, FOLD = (251, 250, 247, 255), (98, 93, 85, 255), (27, 26, 23, 255), (194, 59, 34, 255), (226, 221, 210, 255)


# A cherry-blossom petal: base at the origin, length 1, pointing up; two curves up each side and a notch at the tip.
# The same shape as the SVG mark (src/MdViewerr/Resources/Images/sumi_mark.svg).
PETAL = [(0.0, 0.0), (-0.163, -0.125), (-0.269, -0.394), (-0.255, -0.663), (-0.245, -0.856), (-0.154, -0.995), (-0.058, -1.0), (0.0, -0.913), (0.058, -1.0), (0.154, -0.995), (0.245, -0.856), (0.255, -0.663), (0.269, -0.394), (0.163, -0.125), (0.0, 0.0)]


def petal(d, bx, by, length, deg, fill):
    """The petal with its base at (bx, by), turned deg clockwise from pointing up."""
    def bez(p0, p1, p2, p3):
        return [tuple((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * e
                      for a, b, c, e in zip(p0, p1, p2, p3)) for t in (i / 16 for i in range(17))]
    a = math.radians(deg)
    q = [(bx + (x * math.cos(a) - y * math.sin(a)) * length, by + (x * math.sin(a) + y * math.cos(a)) * length) for x, y in PETAL]
    d.polygon(bez(*q[0:4]) + bez(*q[3:7]) + [q[7]] + bez(*q[8:12]) + bez(*q[11:15]), fill=fill)


def page(size):
    s = 1024
    bold = 1.0 if size >= 48 else 1.7  # small sizes: fewer, thicker strokes
    im = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    x0, y0, x1, y1, fold = 168, 64, 856, 960, 208
    edge = int(28 * bold)
    outline = [(x0, y0), (x1 - fold, y0), (x1, y0 + fold), (x1, y1), (x0, y1)]
    d.polygon(outline, fill=PAPER)
    d.line(outline + [outline[0]], fill=EDGE, width=edge, joint='curve')
    d.polygon([(x1 - fold, y0), (x1 - fold, y0 + fold), (x1, y0 + fold)], fill=FOLD)
    d.line([(x1 - fold, y0), (x1 - fold, y0 + fold), (x1, y0 + fold)], fill=EDGE, width=edge, joint='curve')
    w = int(64 * bold)
    rows = [380, 500, 620, 740] if size >= 32 else [400, 580, 760]
    ends = [620, 680, 540, 650]
    for y, e in zip(rows, ends):
        d.line([(300, y), (e, y)], fill=INK, width=w)
        for cx in (300, e):
            d.ellipse([cx - w / 2, y - w / 2, cx + w / 2, y + w / 2], fill=INK)
    if size >= 32:
        d.line([(740, 330), (740, 800)], fill=INK, width=int(12 * bold))
    note_y = rows[2]
    d.line([(560, note_y), (700, note_y)], fill=NOTE, width=int(18 * bold))
    petal(d, 728, note_y + 44, 200 if size >= 48 else 250, 48, NOTE)
    return im.resize((size, size), Image.LANCZOS)


if __name__ == '__main__':
    sizes = [16, 24, 32, 48, 64, 256]
    images = [page(n) for n in sizes]
    images[-1].save(os.path.join(HERE, 'markdown.ico'), sizes=[(n, n) for n in sizes], append_images=images[:-1])
    preview = Image.new('RGBA', (sum(sizes) + 10 * len(sizes), 256), (255, 255, 255, 255))
    x = 0
    for im in images:
        preview.paste(im, (x, 256 - im.height), im)
        x += im.width + 10
    preview.save(os.path.join(HERE, 'markdown-preview.png'))
    print('ok')
