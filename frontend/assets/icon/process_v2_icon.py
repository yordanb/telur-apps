"""Proses endog_baru.png (badge Endog v2) jadi icon launcher.

- Crop badge, hapus tagline "RAMAH & TRADISIONAL" (interpolasi gradasi),
  pertahankan "ENDOG".
Output: endog_v2_icon.png / endog_v2_fg.png / endog_v2_bg.png (1024px).
"""
from PIL import Image

SRC = "endog_baru.png"
OUT = 1024

img = Image.open(SRC).convert("RGB")
w, h = img.size
px = img.load()
print(f"sumber: {w}x{h}")


def whiteish(p):
    r, g, b = p
    return r > 185 and g > 178 and b > 165 and (max(p) - min(p)) < 70


# 1) Bounding box badge (piksel jenuh/oranye)
minx, miny, maxx, maxy = w, h, 0, 0
for y in range(h):
    for x in range(w):
        r, g, b = px[x, y]
        if max(r, g, b) - min(r, g, b) > 55:
            minx, miny = min(minx, x), min(miny, y)
            maxx, maxy = max(maxx, x), max(maxy, y)
print(f"badge bbox: {(minx, miny, maxx, maxy)}")

# 2) Pita teks putih di interior (masuk 12% dari tepi badge)
mx = max(8, int((maxx - minx) * 0.12))
ix0, ix1 = minx + mx, maxx - mx
bands, cur = [], None
for y in range(miny, maxy + 1):
    xs = [x for x in range(ix0, ix1 + 1) if whiteish(px[x, y])]
    if len(xs) > 3:
        if cur is None:
            cur = [y, y, xs[0], xs[-1]]
        else:
            cur[1] = y
            cur[2] = min(cur[2], xs[0])
            cur[3] = max(cur[3], xs[-1])
    elif cur:
        bands.append(cur)
        cur = None
if cur:
    bands.append(cur)
print(f"pita putih: {bands}")

# Subtitle = pita di paruh bawah yang tidak menyentuh tepi badge
cands = [b for b in bands
         if b[0] > miny + (maxy - miny) * 0.45 and b[1] < maxy - 15]
if not cands:
    raise SystemExit("ERROR: subtitle tidak terdeteksi")
sub = cands[-1]
print(f"subtitle dihapus: y {sub[0]}..{sub[1]}, x {sub[2]}..{sub[3]}")

# 3) Timpa subtitle dengan interpolasi horizontal
work = img.copy()
wp = work.load()
py0 = max(miny, sub[0] - 3)
py1 = min(maxy, sub[1] + 3)
xa = max(ix0, sub[2] - 10)
xb = min(ix1, sub[3] + 10)
for y in range(py0, py1 + 1):
    left = px[xa - 3, y]
    right = px[xb + 3, y]
    span = (xb + 3) - (xa - 3)
    for x in range(xa, xb + 1):
        t = (x - (xa - 3)) / span
        wp[x, y] = tuple(
            int(round(left[i] + (right[i] - left[i]) * t)) for i in range(3))
print(f"subtitle ditimpa: y {py0}..{py1}, x {xa}..{xb}")

# Validasi: tidak ada lagi piksel putih di area subtitle (interior)
left = sum(1 for y in range(py0, py1 + 1)
           for x in range(xa, xb + 1) if whiteish(work.load()[x, y]))
print(f"piksel putih tersisa di area subtitle: {left}")
assert left == 0, "subtitle masih tersisa!"

# 4) Latar krem dari sudut asli
patches = []
for ox, oy in [(0, 0), (w - 16, 0), (0, h - 16), (w - 16, h - 16)]:
    for yy in range(oy, oy + 16, 2):
        for xx in range(ox, ox + 16, 2):
            patches.append(px[xx, yy])
beige = tuple(sum(c[i] for c in patches) // len(patches) for i in range(3))
print(f"latar krem: #{beige[0]:02X}{beige[1]:02X}{beige[2]:02X}")

# 5) Badge persegi + padding krem
badge = work.crop((minx, miny, maxx + 1, maxy + 1))
side = max(badge.size)
sq = Image.new("RGB", (side, side), beige)
sq.paste(badge, ((side - badge.size[0]) // 2, (side - badge.size[1]) // 2))

legacy = Image.new("RGB", (OUT, OUT), beige)
s = int(OUT * 0.88)
legacy.paste(sq.resize((s, s), Image.LANCZOS), ((OUT - s) // 2, (OUT - s) // 2))
legacy.convert("RGBA").save("endog_v2_icon.png", "PNG")

Image.new("RGBA", (OUT, OUT), beige + (255,)).save(
    "endog_v2_bg.png", "PNG")

fg = Image.new("RGBA", (OUT, OUT), (0, 0, 0, 0))
s = int(OUT * 0.62)
fg.paste(sq.resize((s, s), Image.LANCZOS), ((OUT - s) // 2, (OUT - s) // 2))
fg.save("endog_v2_fg.png", "PNG")

print("OK  endog_v2_icon.png / endog_v2_fg.png / endog_v2_bg.png")
