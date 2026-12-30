"""Draws the app icon: python3 resources/icon/make.py (needs Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

S = 2  # supersampling
im = Image.new("RGBA", (1024 * S, 1024 * S))
p = lambda *pts: [(x * S, y * S) for x, y in pts]
box = [v * S for v in (100, 100, 924, 924)]  # Apple's icon grid

shadow = Image.new("RGBA", im.size)
ImageDraw.Draw(shadow).rounded_rectangle([box[0], box[1] + 14 * S, box[2], box[3] + 14 * S], 185 * S, fill=(0, 0, 0, 80))
im.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(14 * S)))

d = ImageDraw.Draw(im)
d.rounded_rectangle(box, 185 * S, fill="#e4e6e9")
# the level mark, broken by the cord
d.line(p((230, 330), (430, 330)), fill="#c2c7cf", width=16 * S)
d.line(p((594, 330), (794, 330)), fill="#c2c7cf", width=16 * S)
d.line(p((512, 100), (512, 450)), fill="#2b55b8", width=18 * S)
# the weight: cap, shoulders, point; the right half is in shade
left = p((472, 430), (472, 490), (412, 490), (384, 566), (400, 640), (512, 830), (512, 430))
right = [(1024 * S - x, y) for x, y in left]
d.polygon(left, fill="#c9922a")
d.polygon(right, fill="#a87516")
im.resize((1024, 1024), Image.LANCZOS).save(Path(__file__).parent / "icon.png")
