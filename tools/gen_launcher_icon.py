"""Generate the original launcher icon (all mipmap densities) for the Android build."""
import sys, os, math
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1] if len(sys.argv) > 1 else 'android/build/res'
S = 512
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
# background gradient disc
for r in range(S // 2, 0, -1):
    t = r / (S / 2)
    c = (int(20 + 40 * (1 - t)), int(30 + 70 * (1 - t)), int(80 + 120 * (1 - t)), 255)
    d.ellipse([S / 2 - r, S / 2 - r, S / 2 + r, S / 2 + r], fill=c)
d.ellipse([10, 10, S - 10, S - 10], outline=(242, 196, 90, 255), width=18)
# crossed blades
def blade(angle, col):
    cx, cy = S / 2, S / 2
    a = math.radians(angle)
    dx, dy = math.cos(a), math.sin(a)
    px, py = -dy, dx
    L, W = 190, 26
    pts = [(cx - dx * L + px * W / 2, cy - dy * L + py * W / 2), (cx + dx * (L - 40) + px * W / 2, cy + dy * (L - 40) + py * W / 2),
           (cx + dx * L, cy + dy * L), (cx + dx * (L - 40) - px * W / 2, cy + dy * (L - 40) - py * W / 2), (cx - dx * L - px * W / 2, cy - dy * L - py * W / 2)]
    d.polygon(pts, fill=col, outline=(60, 40, 10, 255))
    gx, gy = cx - dx * 110, cy - dy * 110
    d.line([(gx + px * 50, gy + py * 50), (gx - px * 50, gy - py * 50)], fill=(242, 196, 90, 255), width=22)
blade(-45, (235, 240, 255, 255)); blade(-135, (255, 236, 190, 255))
glow = img.filter(ImageFilter.GaussianBlur(6))
img = Image.alpha_composite(glow, img)
d = ImageDraw.Draw(img)
d.ellipse([S / 2 - 46, S / 2 - 46, S / 2 + 46, S / 2 + 46], fill=(242, 196, 90, 255), outline=(120, 70, 10, 255), width=8)
d.polygon([(S / 2, S / 2 - 30), (S / 2 + 26, S / 2), (S / 2, S / 2 + 30), (S / 2 - 26, S / 2)], fill=(90, 170, 255, 255))
for name, px in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
    p = os.path.join(out, f'mipmap-{name}')
    os.makedirs(p, exist_ok=True)
    img.resize((px, px), Image.LANCZOS).save(os.path.join(p, 'ic_launcher.png'))
img.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'icons', 'app_icon.png'))
print('icons ->', out)
