"""Generate the placeholder 18x18 mob effect icons for the vision potions.

Reads every `{ id: '...', ..., color: 0xRRGGBB` entry from
kubejs/startup_scripts/vision_potions.js and writes
kubejs/assets/kubejs/textures/mob_effect/<effect id>.png: an eye whose iris has the
entry's colour, plus a small ore chunk in the corner for the per-ore potions.
Existing files are kept unless --force is given, so hand-drawn icons aren't overwritten.

    py -I tools/gen_vision_icons.py [--force]
"""
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "kubejs/startup_scripts/vision_potions.js"
OUT = ROOT / "kubejs/assets/kubejs/textures/mob_effect"
BASE = {"loot_vision"}

EYE_ROWS = {5: (6, 11), 6: (4, 13), 7: (3, 14), 8: (2, 15), 9: (2, 15), 10: (3, 14), 11: (4, 13), 12: (6, 11)}


def shade(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c[:3]) + (255,)


def icon(color, ore):
    im = Image.new("RGBA", (18, 18), (0, 0, 0, 0))
    px = im.load()
    outline = (40, 30, 30, 255)
    for y, (a, b) in EYE_ROWS.items():
        for x in range(a, b + 1):
            px[x, y] = (235, 235, 230, 255)
    for y, (a, b) in EYE_ROWS.items():
        for x in range(a, b + 1):
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                inside = ny in EYE_ROWS and EYE_ROWS[ny][0] <= nx <= EYE_ROWS[ny][1]
                if not inside and px[nx, ny][3] == 0:
                    px[nx, ny] = outline
    light, dark = color + (255,), shade(color, 0.7)
    for y in range(6, 12):
        for x in range(6, 12):
            if (x - 8.5) ** 2 + (y - 8.5) ** 2 <= 8.5:
                px[x, y] = light if (x + y) % 3 else dark
    for x, y in ((8, 8), (9, 8), (8, 9), (9, 9)):
        px[x, y] = (20, 20, 25, 255)
    px[7, 7] = (255, 255, 255, 255)
    if ore:
        # small stone chunk with an ore fleck, bottom right
        stone, stone_dark = (125, 125, 125, 255), (85, 85, 85, 255)
        for y in range(13, 17):
            for x in range(13, 17):
                px[x, y] = stone_dark if x in (13, 16) or y in (13, 16) else stone
        for x, y in ((14, 14), (15, 15)):
            px[x, y] = light
        px[15, 14] = dark
    else:
        for x, y in ((2, 2), (3, 2), (2, 3), (15, 15), (14, 15), (15, 14)):
            px[x, y] = light
    return im


def main():
    force = "--force" in sys.argv
    OUT.mkdir(parents=True, exist_ok=True)
    src = SCRIPT.read_text(encoding="utf-8")
    written = 0
    for m in re.finditer(r"\{\s*id:\s*'([a-z0-9_]+)'[^}]*?color:\s*0x([0-9A-Fa-f]{6})", src):
        mid, hexcol = m.group(1), m.group(2)
        effect = mid if mid in BASE else f"{mid}_vision"
        path = OUT / f"{effect}.png"
        if path.exists() and not force:
            continue
        color = tuple(int(hexcol[i:i + 2], 16) for i in (0, 2, 4))
        icon(color, mid not in BASE).save(path)
        written += 1
    print(f"wrote {written} icon(s) to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
