"""Draws Simmer's app icon (a cream pot of soup with rising steam on tomato red) in the sizes phones and browsers
need, into public/icons. Run from the project folder with `python scripts/make-icons.py` (needs Pillow) after changing
the drawing; the PNGs are kept in git, so this is not part of the build."""

import math
from pathlib import Path

from PIL import Image, ImageDraw

TOMATO = (196, 69, 42)  # --accent
DEEP = (164, 54, 32)  # --accent-dark
CREAM = (255, 253, 247)  # --surface
BIG = 1024  # drawn large, then shrunk, so the edges stay smooth
OUT = Path(__file__).resolve().parent.parent / "public" / "icons"


def stroke(draw: ImageDraw.ImageDraw, points: list[tuple[float, float]], colour, width: int) -> None:
    """A thick, smooth line through the points, drawn as overlapping dots so it has no notches and round ends."""
    radius = width / 2
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        steps = max(1, int(math.dist((x0, y0), (x1, y1)) / 2))
        for i in range(steps + 1):
            x = x0 + (x1 - x0) * i / steps
            y = y0 + (y1 - y0) * i / steps
            draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=colour)


def wave(draw: ImageDraw.ImageDraw, x0: float, x1: float, y: float, height: float, colour, width: int) -> None:
    """A gentle wave from x0 to x1 around y."""
    steps = 80
    stroke(draw, [(x0 + (x1 - x0) * i / steps, y + height * math.sin(i / steps * 4 * math.pi)) for i in range(steps + 1)], colour, width)


def steam(draw: ImageDraw.ImageDraw, x: float, top: float, bottom: float, width: int) -> None:
    """A rising wisp: a wavy line going up."""
    steps = 60
    stroke(draw, [(x + 26 * math.sin(i / steps * 2.2 * math.pi), bottom - (bottom - top) * i / steps) for i in range(steps + 1)], CREAM, width)


def picture(scale: float) -> Image.Image:
    """The icon at BIG size. `scale` shrinks the drawing toward the centre, to leave the margin some phones crop."""
    image = Image.new("RGB", (BIG, BIG), TOMATO)
    layer = Image.new("RGBA", (BIG, BIG), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    # Steam above the pot.
    for x in (392, 512, 632):
        steam(draw, x, 170, 380, 38)
    # Handles, the pot's body and its rim.
    draw.rounded_rectangle((150, 500, 262, 556), radius=28, fill=CREAM)
    draw.rounded_rectangle((762, 500, 874, 556), radius=28, fill=CREAM)
    draw.rounded_rectangle((262, 440, 762, 830), radius=120, fill=CREAM)
    draw.rectangle((262, 440, 762, 600), fill=CREAM)  # square top corners, rounded bottom
    # The soup's surface, seen just below the rim.
    wave(draw, 300, 724, 560, 14, TOMATO, 30)
    draw.rounded_rectangle((216, 410, 808, 470), radius=30, fill=CREAM)
    draw.rounded_rectangle((216, 458, 808, 472), radius=7, fill=DEEP)  # the rim's shadow line
    if scale != 1:
        size = round(BIG * scale)
        layer = layer.resize((size, size), Image.LANCZOS)
        offset = (BIG - size) // 2
        padded = Image.new("RGBA", (BIG, BIG), (0, 0, 0, 0))
        padded.paste(layer, (offset, offset), layer)
        layer = padded
    image.paste(layer, (0, 0), layer)
    return image


def save(image: Image.Image, size: int, name: str) -> None:
    image.resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)


OUT.mkdir(parents=True, exist_ok=True)
full = picture(0.92)
safe = picture(0.72)  # for "maskable" icons, which Android may cut into a circle
save(full, 180, "apple-touch-icon.png")  # iPhone's home screen
save(full, 192, "icon-192.png")
save(full, 512, "icon-512.png")
save(safe, 512, "icon-maskable-512.png")
save(full, 32, "favicon-32.png")  # the browser tab
print("icons written to", OUT)
