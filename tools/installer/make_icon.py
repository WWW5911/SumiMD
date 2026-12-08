# Task 89: the Markdown document icon (a page with a folded corner and the Sumi mark: four ink lines, the margin
# rule, the vermilion note, a cherry blossom). Drawn with Pillow at 1024 px and scaled down; 16 / 32 the strokes are thickened so
# they still read. Writes markdown.ico (16, 24, 32, 48, 64, 256) and a preview PNG beside it.
#   python tools/installer/make_icon.py   (tools/msix/make-assets.py imports page())
import math
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
PAPER, EDGE, INK, NOTE, FOLD = (251, 250, 247, 255), (98, 93, 85, 255), (27, 26, 23, 255), (194, 59, 34, 255), (226, 221, 210, 255)


# One petal of the blossom, pointing up, length 1: the left half (two curves from near the centre out to the tip),
# then the notch; the right half mirrors it. The same curve as the SVG mark (src/MdViewerr/Resources/Images/sumi_mark.svg).
HALF = [(0, -.1), (-.22, -.26), (-.46, -.58), (-.38, -.86), (-.33, -1), (-.14, -1.03), (-.09, -.96)]
NOTCH = (0, -.84)


def sakura(d, cx, cy, r, fill):
    """A cherry blossom: five petals around (cx, cy), r long."""
    def bez(p0, p1, p2, p3):
        return [tuple((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * e
                      for a, b, c, e in zip(p0, p1, p2, p3)) for t in (i / 16 for i in range(17))]
    h = HALF
    left = bez(*h[0:4]) + bez(*h[3:7])
    petal = left + [NOTCH] + [(-x, y) for x, y in reversed(left)]
    for k in range(5):
        a = k * 2 * math.pi / 5
        d.polygon([(cx + (x * math.cos(a) - y * math.sin(a)) * r, cy + (x * math.sin(a) + y * math.cos(a)) * r)
                   for x, y in petal], fill=fill)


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
    sakura(d, 790, note_y, 66 * bold, NOTE)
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
