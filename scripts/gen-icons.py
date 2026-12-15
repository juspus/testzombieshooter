"""
Builds the app icons from assets/icon-source.jpg (512x512, a rounded tile on white).

  python3 scripts/gen-icons.py

Writes to public/:
Every file is an opaque full-bleed dark square (no transparent corners): iOS and some
launchers draw a white plate behind transparency, and the OS rounds the corners itself.
  icon-512.png, icon-192.png        manifest "any"
  icon-maskable-512.png, -192.png   manifest "maskable"
  apple-touch-icon.png (180)        iOS home screen
  favicon-32.png, favicon-48.png    browser tab
  favicon.ico (16, 32, 48)          the default path browsers request
"""
from PIL import Image, ImageDraw
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'icon-source.jpg')
OUT = os.path.join(ROOT, 'public')
RADIUS = 84    # the source tile's corner radius, measured
INSET = 3      # skip the anti-aliased white fringe at the tile edge
SS = 4         # supersampling for smooth mask edges


def rounded_mask(size, radius, inset=0):
    m = Image.new('L', (size * SS, size * SS), 0)
    ImageDraw.Draw(m).rounded_rectangle(
        (inset * SS, inset * SS, (size - inset) * SS - 1, (size - inset) * SS - 1),
        radius=radius * SS, fill=255)
    return m.resize((size, size), Image.LANCZOS)


def full_bleed(src):
    """Replace the white corners with the dark backdrop sampled just inside each corner."""
    w, _ = src.size
    out = src.copy()
    inside = rounded_mask(w, RADIUS, INSET)
    for cx, cy in ((0, 0), (1, 0), (0, 1), (1, 1)):
        sx = 30 if cx == 0 else w - 31
        sy = 30 if cy == 0 else w - 31
        fill = Image.new('RGB', (w // 2, w // 2), src.getpixel((sx, sy)))
        box = (cx * w // 2, cy * w // 2)
        quad = out.crop(box + (box[0] + w // 2, box[1] + w // 2))
        quad = Image.composite(quad, fill, inside.crop(box + (box[0] + w // 2, box[1] + w // 2)))
        out.paste(quad, box)
    return out


def main():
    src = Image.open(SRC).convert('RGB')
    bleed = full_bleed(src)    # opaque dark square: no transparency anywhere, so no white plate behind it
    for size in (512, 192):
        bleed.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, f'icon-{size}.png'), optimize=True)
        bleed.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, f'icon-maskable-{size}.png'), optimize=True)
    bleed.resize((180, 180), Image.LANCZOS).save(os.path.join(OUT, 'apple-touch-icon.png'), optimize=True)
    for size in (32, 48):
        bleed.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, f'favicon-{size}.png'), optimize=True)
    bleed.resize((48, 48), Image.LANCZOS).save(os.path.join(OUT, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])


if __name__ == '__main__':
    main()
