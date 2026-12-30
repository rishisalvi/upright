"""Draws the scenery and the app icon: python3 src/renderer/art/make.py (needs Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).parent
ICON = HERE.parents[2] / "resources/icon/icon.png"
BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]

# Sky from top to horizon, then far hills, near hills, grass tips, cloud, cloud shade.
DAY = dict(sky=["#5f9bf5", "#86b8ff", "#b3d6ff", "#d9ebff", "#ffe3c4"], far="#7fa9ee", near="#4a78d8", tip="#6f9cf0",
           cloud="#ffffff", shade="#c4dcff", sun="#ff9d4a", glow="#ffc98c")
DUSK = dict(sky=["#101a47", "#1d2a68", "#473f7d", "#94587a", "#e5774a", "#ffb066"], far="#2b2f6b", near="#141c48", tip="#2f3b80",
            cloud="#c06a6c", shade="#6d4b7d", sun="#ffd9a0", glow="#ffb873")

ROWS = {
    "asleep": "...######...|.##wwoooo##.|.#wwoooooo#.|#wooooooooo#|#o###oo###o#|#oooooooooo#|#sooo##ooos#|.#oooooooo#.|.##########.",
    "awake": "...######...|.##wwoooo##.|.#wwoooooo#.|#wo#oooo#oo#|#oo#oooo#oo#|#oooooooooo#|#soo#oo#oos#|.#ooo##ooo#.|.##########.",
}
COILS = ".......#ss#.|....#ss#....|.##########.|#wwooooooss#|.##########."
FEET = "############|.##......##."
INK = {"#": "#16204a", "o": "#ff8a3c", "w": "#ffe0b0", "s": "#d95a16"}


def rgb(h):
    return tuple(int(h[i : i + 2], 16) for i in (1, 3, 5))


def dither(im, colors, top, bottom):
    """Blends bands of flat color with a checker pattern, as old machines did."""
    for y in range(top, bottom):
        at = (y - top) / max(1, bottom - top - 1) * (len(colors) - 1)
        i = min(int(at), len(colors) - 2)
        for x in range(im.width):
            up = at - i > (BAYER[y % 4][x % 4] + 0.5) / 16
            im.putpixel((x, y), rgb(colors[i + up]))


def mascot(im, x, bottom, face, coils=2):
    rows = "|".join([ROWS[face]] + [COILS] * coils + [FEET]).split("|")
    for r, row in enumerate(rows):
        for c, key in enumerate(row):
            if key != ".":
                im.putpixel((x + c, bottom - len(rows) + r), rgb(INK[key]))


def cloud(im, t, x, y, size):
    d = ImageDraw.Draw(im)
    for dx, dy, w in [(0, 0, 8), (0, -1, 7), (2, -2, 3)] if size == 1 else [(0, 0, 17), (-1, -1, 18), (1, -2, 15), (3, -3, 5), (9, -3, 5), (4, -4, 3)]:
        d.line((x + dx, y + dy, x + dx + w - 1, y + dy), fill=t["cloud"])
    d.line((x + 1, y, x + (4 if size == 1 else 12), y), fill=t["shade"])


def hills(im, color, tip, base, bumps):
    for x in range(im.width):
        top = base - max(round(h * max(0, 1 - ((x - c) / w) ** 2)) for c, w, h in bumps)
        for y in range(top, im.height):
            im.putpixel((x, y), rgb(tip if y == top and tip else color))


def scene(t, name, stars):
    im = Image.new("RGB", (180, 107))
    dither(im, t["sky"], 0, 82)
    d = ImageDraw.Draw(im)
    for x, y in stars:
        im.putpixel((x, y), rgb("#ffe0b0"))
    if stars:  # the sun is setting behind the hills
        d.ellipse((122, 54, 144, 76), fill=t["glow"])
        d.ellipse((125, 57, 141, 73), fill=t["sun"])
    else:
        d.ellipse((124, 12, 142, 30), fill=t["glow"])
        d.ellipse((127, 15, 139, 27), fill=t["sun"])
    for c in [(38, 26, 2), (76, 14, 1), (100, 34, 2), (146, 40, 1), (12, 44, 1), (158, 20, 2), (60, 45, 1)]:
        cloud(im, t, *c)
    hills(im, t["far"], None, 74, [(20, 40, 12), (75, 34, 7), (140, 50, 14)])
    hills(im, t["near"], t["tip"], 84, [(90, 70, 7), (10, 30, 4), (175, 30, 5)])
    for x in range(3, 174, 11):  # tufts and small flowers
        y = 88 + x * 7 % 15
        im.putpixel((x, y), rgb(t["tip"]))
        im.putpixel((x + 2, y), rgb(t["tip"]))
        if x % 3 == 0:
            im.putpixel((x + 5, y + 2), rgb("#ff8a3c"))
    # a computer that somebody left on
    d.rectangle((98, 65, 112, 77), fill=INK["#"])
    d.rectangle((99, 66, 111, 75), fill="#fff1dd" if not stars else "#b9c2ea")
    d.rectangle((101, 68, 109, 73), fill="#2447c8" if not stars else "#ff9a4d")
    d.line((102, 70, 105, 70), fill="#ffe0b0")
    d.line((102, 72, 107, 72), fill="#ffe0b0")
    d.line((102, 78, 108, 78), fill=INK["#"])
    mascot(im, 78, 80, "asleep")
    im.save(HERE / f"{name}.png", optimize=True)


def tower(t, name, stars):
    """Behind the gauge, whose viewBox is 20 by 74."""
    im = Image.new("RGB", (20, 74))
    dither(im, t["sky"], 0, 74)
    for x, y in stars:
        im.putpixel((x, y), rgb("#ffe0b0"))
    for c in [(-6, 24, 2), (12, 33, 1), (-2, 48, 1), (14, 55, 2)]:
        crop = Image.new("RGBA", (60, 80))
        cloud(crop, t, c[0] + 20, c[1], c[2])
        crop = crop.crop((20, 0, 40, 74))
        im.paste(crop, (0, 0), crop)
    hills(im, t["near"], t["tip"], 72, [(4, 12, 3), (20, 9, 2)])
    im.save(HERE / f"{name}.png", optimize=True)


def edge(name, dark, light):
    """The shaded top of the shell; repeats sideways."""
    im = Image.new("RGB", (4, 14))
    dither(im, [dark, light], 0, 14)
    im.save(HERE / f"{name}.png", optimize=True)


def icon():
    S, P = 1024, 26
    im = Image.new("RGBA", (S, S))
    shadow = Image.new("RGBA", (S, S))
    ImageDraw.Draw(shadow).rounded_rectangle((100, 114, 924, 938), 185, fill=(0, 0, 0, 80))
    im.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(14)))
    small = Image.new("RGB", (32, 32))
    dither(small, DAY["sky"], 0, 27)
    d = ImageDraw.Draw(small)
    d.ellipse((21, 4, 27, 10), fill=DAY["sun"])
    cloud(small, DAY, 1, 11, 2)
    cloud(small, DAY, 24, 17, 1)
    hills(small, DAY["near"], DAY["tip"], 28, [(16, 18, 3)])
    mascot(small, 10, 27, "awake")
    big = Image.new("RGB", (S, S))
    big.paste(small.resize((32 * P, 32 * P), Image.NEAREST), (96, 96))
    mask = Image.new("L", (S * 4, S * 4))  # Apple's icon grid
    ImageDraw.Draw(mask).rounded_rectangle([v * 4 for v in (100, 100, 924, 924)], 185 * 4, fill=255)
    im.paste(big, (0, 0), mask.resize((S, S), Image.LANCZOS))
    im.save(ICON)


STARS = [(9, 6), (24, 14), (33, 4), (52, 10), (68, 5), (85, 17), (96, 8), (113, 3), (128, 13), (150, 6), (166, 11), (174, 25), (47, 21), (138, 24)]
scene(DAY, "scene-day", [])
scene(DUSK, "scene-dusk", STARS)
tower(DAY, "tower-day", [])
tower(DUSK, "tower-dusk", [(2, 3), (17, 5), (6, 12), (15, 16), (3, 19)])
edge("edge-day", "#3f6fdc", "#6596f3")
edge("edge-dusk", "#0d1433", "#1b2759")
icon()
