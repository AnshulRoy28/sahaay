# Cuts owl-sprites-smooth-2x.png into a clean, uniform frame strip for components/owl.tsx.
# Usage (from sahaay/): python scripts/build-owl-frames.py   (needs Pillow)
from PIL import Image

SRC, OUT = "public/assets/owl-sprites-smooth-2x.png", "public/assets/owl-frames.png"
CELL, OWL_X = 480, 0.42  # square cell px; owl body centre as fraction of width (room for thought props on the right)

# Rough boxes (x0, y0, x1, y1) in the original 1536x1024 atlas, drawn to exclude labels and neighbours.
# Order here = frame index in owl.tsx.
BOXES = [
    (28, 56, 152, 196), (182, 56, 302, 196), (332, 56, 452, 196), (478, 56, 602, 196), (622, 56, 748, 196),  # 0-4 idle
    (28, 252, 172, 392), (172, 252, 300, 392), (312, 252, 450, 392), (456, 252, 594, 392), (612, 252, 756, 392),  # 5-9 talk
    (28, 446, 146, 590), (172, 446, 302, 590), (318, 446, 438, 590), (460, 446, 594, 590), (618, 446, 760, 590),  # 10-14 read
    (786, 644, 904, 784), (922, 612, 1124, 784), (1128, 612, 1302, 784), (1326, 612, 1492, 784),  # 15-18 think
]
S = 2  # smooth sheet is 2x the atlas

sheet = Image.open(SRC).convert("RGBA")
# Drop the faint upscaler haze so drop-shadows and dark backgrounds stay clean.
sheet.putalpha(sheet.getchannel("A").point(lambda a: 0 if a < 40 else 255 if a > 215 else a))

strip = Image.new("RGBA", (CELL * len(BOXES), CELL), (0, 0, 0, 0))
for i, (x0, y0, x1, y1) in enumerate(BOXES):
    crop = sheet.crop((x0 * S, y0 * S, x1 * S, y1 * S))
    crop = crop.crop(crop.getbbox())
    # Anchor on the body: centre of opaque pixels in the bottom third (feet/coat, never a bubble).
    w, h = crop.size
    body = crop.crop((0, h * 2 // 3, w, h)).getbbox()
    body_cx = (body[0] + body[2]) / 2
    left = round(CELL * OWL_X - body_cx)
    top = CELL - h - 12
    assert left >= 0 and left + w <= CELL and top >= 0, f"frame {i} ({w}x{h}, left={left}) does not fit the cell"
    strip.alpha_composite(crop, (i * CELL + left, top))
strip.save(OUT, optimize=True)
print(OUT, strip.size)
