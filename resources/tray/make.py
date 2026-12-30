"""Draws the menu bar icons, one character per pixel: python3 resources/tray/make.py (needs Pillow)."""
from pathlib import Path
from PIL import Image

HERE = Path(__file__).parent
HEAD = ["....######....", "...########...", "..###.##.###..", "..###.##.###..", "...########..."]
HOLLOW = ["....######....", "...#......#...", "..#........#..", "..#.##..##.#..", "...########..."]
TALL = [".......##.....", "...########...", ".....##.......", "...########...", ".......##.....", "...########...", ".....##.......", "...########...", "..##########.."]
# Bigger and flatter than the others, so that it stands out.
SQUASHED = [
    "....########....", "..############..", ".##############.", ".###..####..###.", ".###..####..###.", ".##############.",
    "..############..", "................", ".##############.", "................", "################",
]


def icon(name, color, rows, slash=False):
    im = Image.new("RGBA", (18, 18))
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if c == "#":
                im.putpixel((x + (18 - len(row)) // 2, y + 17 - len(rows)), color)
    if slash:
        for x in range(1, 17):
            for d in (-2, -1, 0, 1, 2):
                if 0 <= 17 - x + d < 18:
                    im.putpixel((x, 17 - x + d), color if abs(d) < 1 or d == 1 else (0, 0, 0, 0))
    im.save(HERE / f"{name}.png")
    im.resize((36, 36), Image.NEAREST).save(HERE / f"{name}@2x.png")


BLACK, ORANGE = (0, 0, 0, 255), (255, 122, 40, 255)
icon("onTemplate", BLACK, HEAD + TALL)
icon("offTemplate", BLACK, HOLLOW + TALL)
icon("problemTemplate", BLACK, HEAD + TALL, slash=True)
icon("alert", ORANGE, SQUASHED)
