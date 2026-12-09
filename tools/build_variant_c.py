"""Builds the photos of the A/B variant C first screen (index.html, <aside class="chero">)
from the two renders in the design mockup (commit 977733b, design/homepage-v2/assets):
  scene-room-clean.png    — the room, blind up, a man outside the window
  scene-street-closed.png — the same scene with the blind down (grey cloth)

Writes into assets/:
  c-room.webp, c-room-1100.webp, c-room.jpg — the room, slightly warmed
  c-cloth.webp — a 442×732 linen texture at the photo's own resolution (one photo pixel per
                 scene unit; the mockup stretched a 350×470 crop), recoloured warm
  c-sill.webp  — the plant, pot, bowl and books cut out of the room photo, so the page can
                 draw them in front of the blind (they stand on the sill, before the glass)

Usage, from the repo root:  python tools/build_variant_c.py
To change the cloth colour, edit CLOTH below and run it again.
"""
import io, subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageOps
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC_COMMIT = '977733b'
SRC_DIR = 'design/homepage-v2/assets/'
CLOTH = ('#1E160F', '#6B5340', '#D8BE9C')      # shadow, mid, highlight of the warm linen
OUT = ROOT / 'assets'


def from_git(name):
    raw = subprocess.run(['git', 'show', f'{SRC_COMMIT}:{SRC_DIR}{name}'], cwd=ROOT,
                         check=True, capture_output=True).stdout
    return Image.open(io.BytesIO(raw)).convert('RGB')


def room_photos(room):
    r, g, b = room.split()
    r = r.point(lambda v: min(255, int(v * 1.03)))
    b = b.point(lambda v: int(v * 0.93))
    warm = Image.merge('RGB', (r, g, b))
    warm.save(OUT / 'c-room.webp', 'WEBP', quality=90, method=6)
    warm.resize((1100, 618), Image.LANCZOS).save(OUT / 'c-room-1100.webp', 'WEBP', quality=88, method=6)
    warm.save(OUT / 'c-room.jpg', 'JPEG', quality=88, optimize=True, progressive=True)
    return warm


def mirror_extend(a, w, h, fade=24):
    """Mirror-tile a patch to w×h, cross-fading across each seam so the weave runs on."""
    while a.shape[1] < w:
        b = a[:, ::-1]; n = a.shape[1]; t = np.linspace(0, 1, fade)[None, :]
        a = np.concatenate([a[:, :n - fade], a[:, n - fade:] * (1 - t) + b[:, :fade] * t, b[:, fade:]], 1)
    while a.shape[0] < h:
        b = a[::-1, :]; n = a.shape[0]; t = np.linspace(0, 1, fade)[:, None]
        a = np.concatenate([a[:n - fade, :], a[n - fade:, :] * (1 - t) + b[:fade, :] * t, b[fade:, :]], 0)
    return a[:h, :w]


def cloth_texture(closed):
    patch = ImageOps.grayscale(closed.crop((1000, 110, 1270, 740)))   # no plant, chain or roller
    p = np.asarray(patch).astype(float)
    low = np.asarray(patch.filter(ImageFilter.GaussianBlur(40))).astype(float)
    p = p - low + low.mean()                                           # drop the photo's light falloff
    t = mirror_extend(p, 442, 732)
    yy = np.linspace(0, 1, 732)[:, None]; xx = np.linspace(-1, 1, 442)[None, :]
    t = t * (1.06 - 0.12 * yy) * (1 - 0.06 * xx ** 2)                 # soft light: top brighter, hem/edges darker
    t = np.clip((t - t.mean()) * 1.75 + 132, 0, 255)                   # weave contrast
    warm = ImageOps.colorize(Image.fromarray(t.astype('uint8')), *CLOTH)
    warm.save(OUT / 'c-cloth.webp', 'WEBP', quality=90, method=6)


def sill_objects(room, closed):
    cl = np.asarray(closed).astype(float); rm = np.asarray(room).astype(float)
    mask = Image.new('L', room.size, 0); d = ImageDraw.Draw(mask)
    d.polygon([(861, 718), (910, 718), (908, 760), (904, 784), (865, 784), (861, 760)], fill=255)  # pot
    d.ellipse([918, 740, 990, 768], fill=255)                                                     # bowl
    d.rectangle([949, 728, 959, 745], fill=255)                                                   # bowl knob
    d.polygon([(898, 762), (1016, 762), (1024, 770), (1024, 800), (898, 800)], fill=255)          # books
    # plant: not the neutral grey cloth in the closed render, and green / shade (not grey
    # paving or the brown jacket) in the room render
    x0, y0, x1, y1 = 845, 640, 975, 770
    a = cl[y0:y1, x0:x1]; r, g, b = a[..., 0], a[..., 1], a[..., 2]
    in_closed = ((g - np.maximum(r, b)) > 3) | (a.mean(2) < 62)
    a = rm[y0:y1, x0:x1]; r, g, b = a[..., 0], a[..., 1], a[..., 2]
    in_room = ((g > b + 12) & (g > r - 12)) | (a.mean(2) < 75)
    lm = Image.fromarray(((in_closed & in_room) * 255).astype('uint8'))
    lm = lm.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))   # drop specks
    lm = lm.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))   # close small gaps
    mask.paste(Image.composite(Image.new('L', lm.size, 255), mask.crop((x0, y0, x1, y1)), lm), (x0, y0))
    mask = mask.filter(ImageFilter.GaussianBlur(0.6))
    rgba = room.copy(); rgba.putalpha(mask)
    rgba.crop((840, 630, 1030, 800)).save(OUT / 'c-sill.webp', 'WEBP', quality=90, method=6)  # x/y/size used in index.html


def main():
    room, closed = from_git('scene-room-clean.png'), from_git('scene-street-closed.png')
    warm_room = room_photos(room)
    cloth_texture(closed)
    sill_objects(warm_room, closed)
    for f in ('c-room.webp', 'c-room-1100.webp', 'c-room.jpg', 'c-cloth.webp', 'c-sill.webp'):
        print(f, (OUT / f).stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
