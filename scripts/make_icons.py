# Generates PNG icons for the PWA (run once: python scripts/make_icons.py)
from PIL import Image, ImageDraw
import sys, os
out = sys.argv[1] if len(sys.argv) > 1 else "public"
def icon(size, pad=0.0, rounded=True):
    s = size
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    bg = (11, 13, 16, 255)
    if rounded:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.19), fill=bg)
    else:
        d.rectangle([0, 0, s, s], fill=bg)
    k = (1 - 2 * pad) * s / 512
    o = pad * s
    def r(x, y, w, h, rad):
        d.rounded_rectangle([o + x * k, o + y * k, o + (x + w) * k, o + (y + h) * k], radius=rad * k, fill=(249, 115, 22, 255))
    r(96, 176, 48, 160, 12); r(368, 176, 48, 160, 12)
    r(56, 208, 40, 96, 10); r(416, 208, 40, 96, 10)
    r(144, 236, 224, 40, 8)
    return img
icon(192).save(os.path.join(out, "pwa-192.png"))
icon(512).save(os.path.join(out, "pwa-512.png"))
icon(512, pad=0.12, rounded=False).save(os.path.join(out, "pwa-512-maskable.png"))
icon(180, rounded=False).save(os.path.join(out, "apple-touch-icon.png"))
