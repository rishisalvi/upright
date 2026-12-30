"""Draws the menu bar icons: python3 resources/tray/make.py (needs Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw

HERE, S = Path(__file__).parent, 16  # supersampling


def icon(name, color, drop, hollow=False, bar=False, slash=False):
    for scale, suffix in ((1, ""), (2, "@2x")):
        k = S * scale
        im = Image.new("RGBA", (18 * k, 18 * k))
        d = ImageDraw.Draw(im)
        p = lambda pts: [(x * k, y * k) for x, y in pts]
        d.line(p([(9, 0.5), (9, drop + 1)]), fill=color, width=int(1.4 * k))
        body = [(5, drop + 1.5), (13, drop + 1.5), (13, drop + 4), (9, drop + 10), (5, drop + 4)]
        d.polygon(p(body), fill=color)
        if hollow:
            d.polygon(p([(6.5, drop + 3), (11.5, drop + 3), (11.5, drop + 3.7), (9, drop + 7.4), (6.5, drop + 3.7)]), fill=(0, 0, 0, 0))
        if bar:  # the level the weight has sunk below
            d.line(p([(1, 3), (6.5, 3)]), fill=color, width=int(1.6 * k))
            d.line(p([(11.5, 3), (17, 3)]), fill=color, width=int(1.6 * k))
        if slash:
            d.line(p([(2, 16), (16, 2)]), fill=(0, 0, 0, 0), width=int(3.6 * k))
            d.line(p([(2, 16), (16, 2)]), fill=color, width=int(1.5 * k))
        im.resize((18 * scale, 18 * scale), Image.LANCZOS).save(HERE / f"{name}{suffix}.png")


BLACK, AMBER = (0, 0, 0, 255), (224, 134, 0, 255)
icon("onTemplate", BLACK, 3)
icon("offTemplate", BLACK, 3, hollow=True)
icon("problemTemplate", BLACK, 3, slash=True)
icon("alert", AMBER, 7, bar=True)
