"""Draws the app icon: python3 resources/icon/make.py (needs Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

COLORS = {"#": "#17261a", "o": "#ff7a33", "w": "#ffd9a8", "s": "#cf5312"}
# The mascot from src/renderer/Spring.tsx
ROWS = """
...######...
.##wwoooo##.
.#wwoooooo#.
#wooooooooo#
#oo#oooo#oo#
#oo#oooo#oo#
#oooo##oooo#
.#oooooooo#.
.##########.
.......#ss#.
....#ss#....
.##########.
#wwooooooss#
.##########.
.......#ss#.
....#ss#....
.##########.
#wwooooooss#
############
.##......##.
""".split()

S = 1024
im = Image.new("RGBA", (S, S))
box, radius = (100, 100, 924, 924), 185  # Apple's icon grid
shadow = Image.new("RGBA", (S, S))
ImageDraw.Draw(shadow).rounded_rectangle((100, 114, 924, 938), radius, fill=(0, 0, 0, 80))
im.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(14)))

mask = Image.new("L", (S * 4, S * 4))
ImageDraw.Draw(mask).rounded_rectangle([v * 4 for v in box], radius * 4, fill=255)
shell = Image.new("RGBA", (S, S), "#35aab4")
d = ImageDraw.Draw(shell)
for y in range(0, S, 24):
    d.rectangle((0, y, S, y + 11), fill="#2da0ab")
P = 26  # one pixel of the drawing
d.rectangle((212, 212 - P, 811, 811 + P), fill="#0c2328")
d.rectangle((212 - P, 212, 811 + P, 811), fill="#0c2328")
d.rectangle((212, 212, 811, 811), fill="#d3dfb4")
left, top = 512 - 6 * P, 811 - len(ROWS) * P
for y, row in enumerate(ROWS):
    for x, c in enumerate(row):
        if c != ".":
            d.rectangle((left + x * P, top + y * P, left + x * P + P - 1, top + y * P + P - 1), fill=COLORS[c])
im.paste(shell, (0, 0), mask.resize((S, S), Image.LANCZOS))
im.save(Path(__file__).parent / "icon.png")
