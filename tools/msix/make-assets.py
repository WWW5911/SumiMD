# Task 90: the MSIX / Store images, drawn from the app icon's geometry (src/MdViewerr/Resources/AppIcon/appicon.svg:
# the mark on a rounded paper square) and the document icon (tools/installer/make-icon.py). Pillow only.
#   python tools/msix/make-assets.py <out folder>
import os
import sys
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'installer'))
from make_icon import page  # noqa: E402  (the document icon)

PAPER, RIM, INK, NOTE = (244, 239, 228, 255), (226, 218, 203, 255), (27, 26, 23, 255), (194, 59, 34, 255)
S = 1024  # drawing size; the SVG's 96-unit box scaled


def mark(d, ox, oy, k):
    """The mark (brand.ts's 200-unit viewBox) at (ox, oy), k px per unit."""
    def line(x0, y0, x1, y1, w, c):
        d.line([(ox + x0 * k, oy + y0 * k), (ox + x1 * k, oy + y1 * k)], fill=c, width=max(1, round(w * k)))
        r = w * k / 2
        for x, y in ((x0, y0), (x1, y1)):
            d.ellipse([ox + x * k - r, oy + y * k - r, ox + x * k + r, oy + y * k + r], fill=c)
    for y, e in ((56, 124), (86, 138), (116, 104), (146, 130)):
        line(30, y, e, y, 15, INK)
    d.line([(ox + 156 * k, oy + 44 * k), (ox + 156 * k, oy + 158 * k)], fill=INK, width=max(1, round(3 * k)))
    line(114, 116, 160, 116, 4, NOTE)
    d.ellipse([ox + 163 * k, oy + 105 * k, ox + 185 * k, oy + 127 * k], fill=NOTE)


def icon(size, plate=True):
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    u = S / 96
    if plate:
        d.rounded_rectangle([0.5 * u, 0.5 * u, 95.5 * u, 95.5 * u], radius=22 * u, fill=PAPER, outline=RIM, width=round(u))
    mark(d, 13 * u, 13 * u, 0.35 * u)  # the SVG's translate(13 13) scale(0.35)
    return im.resize((size, size), Image.LANCZOS)


def wide(w, h):
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    m = icon(h)
    im.paste(m, ((w - h) // 2, 0), m)
    return im


out = sys.argv[1]
os.makedirs(out, exist_ok=True)
icon(44).save(os.path.join(out, 'Square44x44Logo.png'))
for n in (16, 24, 32, 48, 256):  # taskbar / Start list sizes (and unplated: no square behind the mark)
    icon(n).save(os.path.join(out, f'Square44x44Logo.targetsize-{n}.png'))
    icon(n, plate=False).save(os.path.join(out, f'Square44x44Logo.targetsize-{n}_altform-unplated.png'))
icon(150).save(os.path.join(out, 'Square150x150Logo.png'))
wide(310, 150).save(os.path.join(out, 'Wide310x150Logo.png'))
icon(50).save(os.path.join(out, 'StoreLogo.png'))
page(44).save(os.path.join(out, 'Markdown.png'))
for n in (16, 32, 48, 256):
    page(n).save(os.path.join(out, f'Markdown.targetsize-{n}.png'))
print('ok')
