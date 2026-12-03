"""Generate the Curatio block textures (kubejs/assets/kubejs/textures/block/curatio_block_<n>.png).

Recolours the vanilla gold block onto the Curatio ingot palette. All eight ingots share one
palette (same saturation/value per shade, only the hue differs), so each gold block tone is
mapped by luminance rank onto that palette's shades and then given the tier's hue.

Usage (from pack/):  py -I tools/curatio_blocks.py <gold_block.png> [--preview out.png]
gold_block.png comes from the 1.21.1 client jar: assets/minecraft/textures/block/gold_block.png
"""
import colorsys
import os
import sys

from PIL import Image

# Tier hues (degrees), read from kubejs/assets/kubejs/textures/item/curatio_<n>.png.
HUES = {1: 29, 2: 58, 3: 123, 4: 166, 5: 205, 6: 261, 7: 295, 8: 0}

# Gold block tones from lightest to darkest -> (saturation, value) on the ingot palette.
# Anchors are the ingot's own shades (0.52/0.88 highlight, 0.58/0.86 light, 0.79/0.73 base,
# 0.79/0.68, 0.79/0.53, 0.79/0.50 shadow); the rest sit between them so all 9 tones stay distinct.
RAMP = [
    (0.52, 0.88),
    (0.55, 0.87),
    (0.58, 0.86),
    (0.69, 0.80),
    (0.79, 0.73),
    (0.79, 0.70),
    (0.79, 0.68),
    (0.79, 0.53),
    (0.79, 0.50),
]

OUT_DIR = os.path.join(os.path.dirname(__file__), '..', 'kubejs', 'assets', 'kubejs', 'textures', 'block')


def luminance(c):
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]


def recolour(src, hue):
    tones = sorted({px[:3] for px in src.getdata()}, key=luminance, reverse=True)
    if len(tones) != len(RAMP):
        sys.exit(f'expected {len(RAMP)} tones in the gold block, found {len(tones)}')
    lut = {}
    for tone, (s, v) in zip(tones, RAMP):
        r, g, b = colorsys.hsv_to_rgb(hue / 360, s, v)
        lut[tone] = (round(r * 255), round(g * 255), round(b * 255), 255)
    out = Image.new('RGBA', src.size)
    out.putdata([lut[px[:3]] for px in src.getdata()])
    return out


def main():
    args = sys.argv[1:]
    preview = None
    if '--preview' in args:
        i = args.index('--preview')
        preview = args[i + 1]
        del args[i:i + 2]
    src = Image.open(args[0]).convert('RGBA')
    os.makedirs(OUT_DIR, exist_ok=True)
    blocks = {}
    for tier, hue in HUES.items():
        blocks[tier] = recolour(src, hue)
        blocks[tier].save(os.path.join(OUT_DIR, f'curatio_block_{tier}.png'))
    if preview:
        # Row 1: ingots, row 2: blocks, 10x scale.
        item_dir = os.path.join(OUT_DIR, '..', 'item')
        sheet = Image.new('RGBA', (8 * 176, 2 * 176), (40, 40, 40, 255))
        for tier in HUES:
            x = (tier - 1) * 176 + 8
            ingot = Image.open(os.path.join(item_dir, f'curatio_{tier}.png')).convert('RGBA')
            sheet.alpha_composite(ingot.resize((160, 160), Image.NEAREST), (x, 8))
            sheet.alpha_composite(blocks[tier].resize((160, 160), Image.NEAREST), (x, 184))
        sheet.save(preview)


if __name__ == '__main__':
    main()
