"""Generate Fusion Emissive Ores overlays for modded ores.

Fusion Emissive Ores only covers vanilla ores. This script reads the installed
mod jars of the dev instance (no downloads), finds every block in the c:ores
tag (plus EXTRA_ORES) outside the minecraft namespace, and writes into the
"Curate Assets" folder resource pack (namespace curate):

  assets/curate/fusion/model_modifiers/blocks/emissive_<ns>__<block>.json
  assets/curate/models/block/emissive_ores/<ns>/<block>.json
  assets/curate/textures/block/emissive_ores/<ns>/<texture>.png (+ .mcmeta)

The overlay texture keeps only the "ore" pixels: pixels that differ from the
stone the ore sits in AND whose colour is not close to any colour of that stone
(this drops the dark shading pixels around the ore spots, matching the style of
the hand-made vanilla overlays). The stone is found by comparing the texture
against vanilla stone/deepslate/netherrack/end stone etc.; if none of them
matches, the sibling ore texture that shares the most identical pixels is used
as the base (e.g. ATO's "other_" ores all share one stone).

Usage (from pack/):
  py -I tools/gen_emissive_ores.py               # regenerate everything
  py -I tools/gen_emissive_ores.py --calibrate   # compare against the vanilla pack's overlays
  py -I tools/gen_emissive_ores.py --preview out.png  # contact sheet: ore | overlay
Options: --instance <Prism instance minecraft dir>, --threshold <colour distance>
"""
import argparse
import glob
import io
import json
import os
import re
import shutil
import sys
import zipfile

from PIL import Image

PACK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(PACK, 'config', 'paxi', 'resourcepacks', 'Curate Assets', 'assets', 'curate')
APPDATA = os.environ.get('APPDATA', '')
DEFAULT_INSTANCE = os.path.join(APPDATA, 'PrismLauncher', 'instances', 'ProjectCura-Dev', 'minecraft')
CLIENT_JAR = os.path.join(APPDATA, 'PrismLauncher', 'libraries', 'com', 'mojang', 'minecraft', '1.21.1',
                          'minecraft-1.21.1-client.jar')
VANILLA_PACK = os.path.join(PACK, 'config', 'paxi', 'resourcepacks',
                            'Fusion Emissive Ores v1.0.2 for Minecraft 1.20-1.21.8.zip')

# Ores that are not in c:ores
EXTRA_ORES = ['goety:jade_ore', 'create_new_age:thorium_ore']
# Never generate for these (not real ores, or look wrong when glowing)
SKIP_ORES = set()

# Candidate stones (vanilla textures) an ore texture may be drawn on
VANILLA_BASES = ['stone', 'deepslate', 'netherrack', 'end_stone', 'blackstone', 'basalt_side',
                 'tuff', 'calcite', 'granite', 'diorite', 'andesite', 'smooth_basalt', 'cobblestone',
                 'soul_sand', 'soul_soil', 'obsidian', 'dirt', 'sandstone', 'red_sandstone',
                 'deepslate_top', 'gravel', 'sand', 'mud', 'packed_mud']

MIN_BASE_MATCH = 0.35   # share of identical pixels needed to accept a base
PIXEL_TOL = 6           # per-channel tolerance for "identical"
DEFAULT_THRESHOLD = 35  # colour distance from the stone palette for a pixel to count as ore

OVERLAY_MCMETA = {'fusion': {'emissive': True, 'render_type': 'cutout'}}


class Assets:
    """Read-only view over the instance's mod jars + the vanilla client jar."""

    def __init__(self, instance):
        self.zips = []
        for jar in sorted(glob.glob(os.path.join(instance, 'mods', '*.jar'))):
            try:
                self.zips.append(zipfile.ZipFile(jar))
            except zipfile.BadZipFile:
                pass
        self.zips.append(zipfile.ZipFile(CLIENT_JAR))
        self.index = {}
        for z in self.zips:
            for n in z.namelist():
                if n.startswith(('assets/', 'data/')):
                    self.index.setdefault(n, []).append(z)

    def read(self, path):
        zs = self.index.get(path)
        return zs[0].read(path) if zs else None

    def read_all(self, path):
        return [z.read(path) for z in self.index.get(path, [])]

    def json(self, path):
        b = self.read(path)
        return json.loads(b) if b is not None else None

    def image(self, tex_id):
        ns, p = split_id(tex_id)
        b = self.read(f'assets/{ns}/textures/{p}.png')
        if b is None:
            return None, None
        meta = self.read(f'assets/{ns}/textures/{p}.png.mcmeta')
        return Image.open(io.BytesIO(b)).convert('RGBA'), (json.loads(meta) if meta else None)


def split_id(rid):
    if ':' in rid:
        ns, p = rid.split(':', 1)
    else:
        ns, p = 'minecraft', rid
    return ns, p


def ore_blocks(assets):
    """All entries of the block tag c:ores, resolved recursively."""
    seen_tags, blocks = set(), set()

    def walk(tag):
        if tag in seen_tags:
            return
        seen_tags.add(tag)
        ns, p = split_id(tag)
        for raw in assets.read_all(f'data/{ns}/tags/block/{p}.json'):
            try:
                values = json.loads(raw).get('values', [])
            except ValueError:
                continue
            for v in values:
                if isinstance(v, dict):
                    v = v['id']
                if v.startswith('#'):
                    walk(v[1:])
                else:
                    blocks.add(v)

    walk('c:ores')
    blocks.update(EXTRA_ORES)
    return sorted(b for b in blocks if not b.startswith('minecraft:') and b not in SKIP_ORES)


def block_models(assets, block):
    ns, p = split_id(block)
    bs = assets.json(f'assets/{ns}/blockstates/{p}.json')
    if bs is None:
        return []
    models = []

    def add(entry):
        for e in (entry if isinstance(entry, list) else [entry]):
            if isinstance(e, dict) and 'model' in e and e['model'] not in models:
                models.append(e['model'])

    for v in bs.get('variants', {}).values():
        add(v)
    for part in bs.get('multipart', []):
        add(part.get('apply', {}))
    return models


def resolved_textures(assets, model_id):
    """Texture variables of a model after following its parents. Returns (textures, loader)."""
    textures, loader, depth = {}, None, 0
    mid = model_id
    while mid and depth < 16:
        ns, p = split_id(mid)
        m = assets.json(f'assets/{ns}/models/{p}.json')
        if m is None:
            break
        loader = loader or m.get('loader')
        for k, v in m.get('textures', {}).items():
            textures.setdefault(k, v)
        mid = m.get('parent')
        depth += 1

    def resolve(v, n=0):
        while isinstance(v, str) and v.startswith('#') and n < 16:
            v = textures.get(v[1:])
            n += 1
        return v

    return {k: resolve(v) for k, v in textures.items() if resolve(v)}, loader


def frames(img):
    w, h = img.size
    if h > w and h % w == 0:
        return [img.crop((0, i * w, w, (i + 1) * w)) for i in range(h // w)]
    return [img]


def same_px(a, b):
    return all(abs(a[i] - b[i]) <= PIXEL_TOL for i in range(4))


def match_ratio(tile, base):
    if base.size != tile.size:
        base = base.resize(tile.size, Image.NEAREST)
    a, b = tile.get_flattened_data(), base.get_flattened_data()
    return sum(1 for x, y in zip(a, b) if same_px(x, y)) / len(a), base


def color_dist(a, b):
    return ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2) ** 0.5


def make_overlay(tile, base, threshold):
    palette = list({p[:3] for p in base.get_flattened_data() if p[3] > 0})
    out = Image.new('RGBA', tile.size, (0, 0, 0, 0))
    src, bas = tile.load(), base.load()
    dst = out.load()
    w, h = tile.size
    for y in range(h):
        for x in range(w):
            p = src[x, y]
            if p[3] == 0 or same_px(p, bas[x, y]):
                continue
            if min(color_dist(p, c) for c in palette) >= threshold:
                dst[x, y] = p
    return out


def dominant_base(tile, share=0.5):
    """Last resort: treat the most common colours (covering `share` of the pixels) as the stone."""
    counts = {}
    for p in tile.get_flattened_data():
        if p[3]:
            counts[p] = counts.get(p, 0) + 1
    total, acc = sum(counts.values()), 0
    base_colors = set()
    for p, n in sorted(counts.items(), key=lambda kv: -kv[1]):
        base_colors.add(p)
        acc += n
        if acc >= total * share:
            break
    base = Image.new('RGBA', tile.size, (0, 0, 0, 0))
    bp, tp = base.load(), tile.load()
    w, h = tile.size
    for y in range(h):
        for x in range(w):
            if tp[x, y] in base_colors:
                bp[x, y] = tp[x, y]
    return base


class BaseFinder:
    def __init__(self, assets):
        self.assets = assets
        self.vanilla = []
        for name in VANILLA_BASES:
            img, _ = assets.image(f'minecraft:block/{name}')
            if img is not None:
                self.vanilla.append((f'minecraft:block/{name}', frames(img)[0]))
        self.siblings = {}  # tex id -> first frame, filled with every ore texture
        self.ns_cache = {}

    def namespace_bases(self, ns):
        """Non-ore block textures of a mod (its own stones, e.g. soulstone)."""
        if ns not in self.ns_cache:
            out = []
            prefix = f'assets/{ns}/textures/block/'
            for path in self.assets.index:
                if path.startswith(prefix) and path.endswith('.png') and 'ore' not in path[len(prefix):]:
                    img, _ = self.assets.image(f'{ns}:' + path[len('assets/' + ns + '/textures/'):-4])
                    if img is not None and img.size[0] == 16:
                        out.append((f'{ns}:' + path[len('assets/' + ns + '/textures/'):-4], frames(img)[0]))
            self.ns_cache[ns] = out
        return self.ns_cache[ns]

    def find(self, tex_id, tile):
        best = (0, None, None)
        for name, img in self.vanilla:
            r, b = match_ratio(tile, img)
            if r > best[0]:
                best = (r, b, name)
        if best[0] >= MIN_BASE_MATCH:
            return best
        for name, img in self.namespace_bases(split_id(tex_id)[0]):
            if img.size != tile.size:
                continue
            r, b = match_ratio(tile, img)
            if r > best[0]:
                best = (r, b, name)
        if best[0] >= MIN_BASE_MATCH:
            return best
        # Fall back to the sibling ore texture with the most identical pixels: the shared
        # pixels are the stone. Use the per-pixel intersection with the best siblings.
        scored = []
        for sid, img in self.siblings.items():
            if sid == tex_id or img.size != tile.size:
                continue
            r, _ = match_ratio(tile, img)
            scored.append((r, sid, img))
        scored.sort(key=lambda s: -s[0])
        if not scored or scored[0][0] < MIN_BASE_MATCH:
            return best[0], None, None
        # Stone mask: pixels the tile shares with any of its 3 closest siblings
        base = Image.new('RGBA', tile.size, (0, 0, 0, 0))
        bp, tp = base.load(), tile.load()
        w, h = tile.size
        for _, _, img in scored[:3]:
            ip = img.load()
            for y in range(h):
                for x in range(w):
                    if same_px(tp[x, y], ip[x, y]):
                        bp[x, y] = tp[x, y]
        # Pixels not in the mask stay transparent in the base; make_overlay treats them as "different"
        return scored[0][0], base, 'sibling:' + scored[0][1]


def overlay_for(assets, finder, tex_id, threshold):
    img, meta = assets.image(tex_id)
    if img is None:
        return None, None, 'missing texture'
    fs = frames(img)
    w = fs[0].size[0]
    transparent = sum(1 for p in fs[0].get_flattened_data() if p[3] == 0) / (w * w)
    if transparent > 0.25:
        # Already an overlay layer of a layered model (e.g. Mystical Agriculture): glow all of it
        out, base_name, ratio = img.copy(), 'none (overlay layer)', 1.0
        opaque = sum(1 for p in fs[0].get_flattened_data() if p[3])
    elif transparent > 0:
        return None, None, 'partly transparent, not an ore texture'
    else:
        ratio, base, base_name = finder.find(tex_id, fs[0])
        if base is None:
            base, base_name, ratio = dominant_base(fs[0]), 'dominant colours', 0
        if tex_id == base_name:
            return None, None, 'is the stone layer'
        # A sibling base is transparent where it isn't stone; those pixels count as "different".
        # Ores close in colour to their stone (e.g. lead on deepslate) retry with a lower threshold.
        for t in (threshold, threshold * 0.6, threshold * 0.3):
            out_frames = [make_overlay(f, base, t) for f in fs]
            out = Image.new('RGBA', (w, w * len(out_frames)))
            for i, f in enumerate(out_frames):
                out.paste(f, (0, i * w))
            opaque = sum(1 for p in out_frames[0].get_flattened_data() if p[3])
            if opaque >= 8:
                break
        if opaque == 0:
            return None, None, f'empty overlay (base {base_name})'
        if t != threshold:
            base_name += f' @threshold {t:.0f}'
    mcmeta = dict(OVERLAY_MCMETA)
    if meta and 'animation' in meta and len(fs) > 1:
        mcmeta['animation'] = meta['animation']
    return out, mcmeta, f'base {base_name} {ratio:.0%}, {opaque} px'


def calibrate(assets, finder, threshold):
    z = zipfile.ZipFile(VANILLA_PACK)
    total_tp = total_fp = total_fn = 0
    for n in sorted(z.namelist()):
        m = re.match(r'assets/fusion_emissive_ores/textures/block/(.+)_overlay\.png$', n)
        if not m:
            continue
        name = m.group(1)
        ref = Image.open(io.BytesIO(z.read(n))).convert('RGBA')
        img, _ = assets.image(f'minecraft:block/{name}')
        _, base, base_name = finder.find(f'minecraft:block/{name}', frames(img)[0])
        gen = make_overlay(frames(img)[0], base, threshold)
        tp = fp = fn = 0
        for a, b in zip(gen.get_flattened_data(), ref.get_flattened_data()):
            if a[3] and b[3]:
                tp += 1
            elif a[3]:
                fp += 1
            elif b[3]:
                fn += 1
        total_tp, total_fp, total_fn = total_tp + tp, total_fp + fp, total_fn + fn
        print(f'{name:20s} base={base_name:28s} match={tp:3d} extra={fp:3d} missing={fn:3d}')
    print(f'threshold {threshold}: match={total_tp} extra={total_fp} missing={total_fn}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--instance', default=DEFAULT_INSTANCE)
    ap.add_argument('--threshold', type=float, default=DEFAULT_THRESHOLD)
    ap.add_argument('--calibrate', action='store_true')
    ap.add_argument('--preview')
    args = ap.parse_args()

    assets = Assets(args.instance)
    finder = BaseFinder(assets)
    if args.calibrate:
        calibrate(assets, finder, args.threshold)
        return

    ores = ore_blocks(assets)
    plan = []  # (block, model_id, {var: tex})
    for block in ores:
        models = block_models(assets, block)
        if not models:
            print(f'SKIP {block}: no blockstate')
            continue
        for mid in models:
            tex, loader = resolved_textures(assets, mid)
            tex.pop('particle', None)
            if not tex:
                print(f'SKIP {block}: model {mid} has no textures')
                continue
            if loader:
                print(f'NOTE {block}: model {mid} uses loader {loader}')
            plan.append((block, mid, tex))
            for t in tex.values():
                img, _ = assets.image(t)
                if img is not None:
                    finder.siblings[t] = frames(img)[0]

    # Clean previous output
    for sub in ('fusion/model_modifiers/blocks', 'models/block/emissive_ores', 'textures/block/emissive_ores'):
        d = os.path.join(OUT, *sub.split('/'))
        if sub.startswith('fusion'):
            for f in glob.glob(os.path.join(d, 'emissive_*.json')):
                os.remove(f)
        elif os.path.isdir(d):
            shutil.rmtree(d)

    made_tex = {}
    targets_by_model = {}  # overlay model id -> list of blocks
    previews = []
    for block, mid, tex in plan:
        ov_tex = {}
        for var, t in tex.items():
            if t not in made_tex:
                img, mcmeta, info = overlay_for(assets, finder, t, args.threshold)
                made_tex[t] = None
                if img is not None:
                    tns, tp = split_id(t)
                    rel = f'block/emissive_ores/{tns}/{tp.split("/")[-1]}'
                    path = os.path.join(OUT, 'textures', *rel.split('/')) + '.png'
                    os.makedirs(os.path.dirname(path), exist_ok=True)
                    img.save(path)
                    with open(path + '.mcmeta', 'w', newline='\n') as f:
                        json.dump(mcmeta, f, indent=2)
                        f.write('\n')
                    made_tex[t] = 'curate:' + rel
                    previews.append((t, assets.image(t)[0], img))
                print(f'{"OK  " if img is not None else "FAIL"} {t}: {info}')
            if made_tex[t]:
                ov_tex[var] = made_tex[t]
        if not ov_tex:
            continue
        mns, mp = split_id(mid)
        model_rel = f'block/emissive_ores/{mns}/{mp.split("/")[-1]}'
        model = {'loader': 'fusion:model', 'type': 'base', 'parent': mid, 'textures': ov_tex}
        # Texture variables without an overlay must not show the ore's own texture
        for var in tex:
            if var not in ov_tex:
                model['textures'][var] = 'curate:block/emissive_ores/empty'
        path = os.path.join(OUT, 'models', *model_rel.split('/')) + '.json'
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', newline='\n') as f:
            json.dump(model, f, indent=2)
            f.write('\n')
        targets_by_model.setdefault('curate:' + model_rel, []).append(block)

    empty = os.path.join(OUT, 'textures', 'block', 'emissive_ores', 'empty.png')
    os.makedirs(os.path.dirname(empty), exist_ok=True)
    Image.new('RGBA', (16, 16), (0, 0, 0, 0)).save(empty)

    mod_dir = os.path.join(OUT, 'fusion', 'model_modifiers', 'blocks')
    os.makedirs(mod_dir, exist_ok=True)
    per_block = {}
    for model_id, blocks in targets_by_model.items():
        for block in blocks:
            per_block.setdefault(block, []).append(model_id)
    for block, model_ids in sorted(per_block.items()):
        if len(model_ids) > 1:
            # Fusion appends to every state of the block, so all variant overlays stack
            print(f'NOTE {block}: {len(model_ids)} variant models, all overlays are appended')
        ns, p = split_id(block)
        data = {'targets': [block], 'append': model_ids, 'show_breaking_overlay': False}
        with open(os.path.join(mod_dir, f'emissive_{ns}__{p}.json'), 'w', newline='\n') as f:
            json.dump(data, f, indent=2)
            f.write('\n')
    print(f'{len(per_block)} ores, {sum(1 for v in made_tex.values() if v)} overlay textures')

    if args.preview and previews:
        # Grid of pairs: ore texture | overlay on black
        s, cols = 4, 8
        cell = 16 * s
        pw = cell * 2 + 4
        rows = (len(previews) + cols - 1) // cols
        sheet = Image.new('RGBA', (cols * (pw + 12), rows * (cell + 8)), (40, 40, 40, 255))
        for i, (_, ore, ov) in enumerate(previews):
            x, y = (i % cols) * (pw + 12), (i // cols) * (cell + 8)
            sheet.paste(frames(ore)[0].resize((cell, cell), Image.NEAREST), (x, y))
            dark = Image.new('RGBA', (cell, cell), (0, 0, 0, 255))
            dark.alpha_composite(frames(ov)[0].resize((cell, cell), Image.NEAREST))
            sheet.paste(dark, (x + cell + 4, y))
        sheet.save(args.preview)
        with open(os.path.splitext(args.preview)[0] + '.txt', 'w') as f:
            for i, (t, _, _) in enumerate(previews):
                f.write(f'{i // cols},{i % cols} {t}\n')


if __name__ == '__main__':
    main()
