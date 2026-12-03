"""Generate Multibuilder Tool (mbtool) structures for the Curator's Machines.

Reads the Masterful Machinery layouts from kubejs/server_scripts/curators_machines.js and writes
one structure file per machine to kubejs/data/mbtool/mbtool_structures/cura_<id>.nbt, so the
mbtool always matches what MM checks. Run it again after changing a layout:

    py -I tools/gen_mbtool_mm.py

Mapping (from MM 0.17 StructureCharacterGrid.runFor): x = column, y = layer counted from the
bottom, z = row (row 0 is the north/front side). ' ' (anything) is left out. 'C' is the
controller, facing south so its screen shows on the north (front) face. A port key becomes its
hatch block (mm:<port>_input / _output); anyOf uses its first option.
"""
import gzip
import io
import os
import re
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT = os.path.join(ROOT, 'kubejs', 'server_scripts', 'curators_machines.js')
OUT_DIR = os.path.join(ROOT, 'kubejs', 'data', 'mbtool', 'mbtool_structures')
DATA_VERSION = 3955  # Minecraft 1.21.1

# ---- minimal NBT writer ----
BYTE, INT, STR, LIST, COMP = 1, 3, 8, 9, 10


def _str(f, s):
    b = s.encode('utf-8')
    f.write(struct.pack('>H', len(b)))
    f.write(b)


def _payload(f, t, v):
    if t == INT:
        f.write(struct.pack('>i', v))
    elif t == STR:
        _str(f, v)
    elif t == LIST:
        et, items = v
        f.write(bytes([et if items else 0]))
        f.write(struct.pack('>i', len(items)))
        for i in items:
            _payload(f, et, i)
    elif t == COMP:
        for k, (tt, vv) in v.items():
            f.write(bytes([tt]))
            _str(f, k)
            _payload(f, tt, vv)
        f.write(b'\x00')


def write_nbt(path, root):
    f = io.BytesIO()
    f.write(bytes([COMP]))
    _str(f, '')
    _payload(f, COMP, root)
    with open(path, 'wb') as out:
        # mtime=0 keeps the file byte-identical between runs
        with gzip.GzipFile(fileobj=out, mode='wb', mtime=0) as g:
            g.write(f.getvalue())


# ---- layout parsing ----
def parse_structures(src):
    structures = {}
    for m in re.finditer(r"event\.create\('kubejs:(\w+)'\)(.*?)\n    \}\)", src, re.S):
        sid, body = m.group(1), m.group(2)
        ctrl = re.search(r"\.controllerId\('([^']+)'\)", body).group(1)
        layers = [re.findall(r"'([^']*)'", l) for l in re.findall(r"l\.layer\(\[(.*?)\]\)", body)]
        keys = {}
        for km in re.finditer(r"l\.key\('(.)',\s*(.*?)\)\s*$", body, re.M | re.S):
            ch, spec = km.group(1), km.group(2)
            port = re.match(r"CURA_MM_PORT\('(\w+)',\s*(true|false)", spec)
            if port:
                keys[ch] = 'mm:%s_%s' % (port.group(1), 'input' if port.group(2) == 'true' else 'output')
            else:
                keys[ch] = re.search(r"block:\s*'([^']+)'", spec).group(1)
        # multi-line anyOf keys: take the first block after the key
        for km in re.finditer(r"l\.key\('(.)',\s*\{\s*anyOf:\s*\[\s*\{\s*block:\s*'([^']+)'", body):
            keys[km.group(1)] = km.group(2)
        structures[sid] = (ctrl, layers, keys)
    return structures


def build(ctrl, layers, keys):
    palette, index, blocks = [], {}, []

    def state(name, props=None):
        k = (name, tuple(sorted((props or {}).items())))
        if k not in index:
            entry = {'Name': (STR, name)}
            if props:
                entry['Properties'] = (COMP, {p: (STR, v) for p, v in props.items()})
            index[k] = len(palette)
            palette.append(entry)
        return index[k]

    height = len(layers)
    depth = max(len(l) for l in layers)
    width = max(len(r) for l in layers for r in l)
    for li, layer in enumerate(layers):
        y = height - 1 - li  # layers are listed from the top
        for z, row in enumerate(layer):
            for x, ch in enumerate(row):
                if ch == ' ':
                    continue
                if ch == 'C':
                    s = state(ctrl, {'facing': 'south'})
                elif ch in keys:
                    s = state(keys[ch])
                else:
                    sys.exit('unknown key %r in %s' % (ch, ctrl))
                blocks.append({'state': (INT, s), 'pos': (LIST, (INT, [x, y, z]))})
    return {
        'size': (LIST, (INT, [width, height, depth])),
        'blocks': (LIST, (COMP, blocks)),
        'palette': (LIST, (COMP, palette)),
        'entities': (LIST, (COMP, [])),
        'DataVersion': (INT, DATA_VERSION),
    }, len(blocks)


def main():
    with open(SCRIPT, encoding='utf-8') as f:
        src = f.read()
    src = src[src.index('MMEvents.createStructures'):src.index('MMEvents.createProcesses')]
    structures = parse_structures(src)
    if not structures:
        sys.exit('no structures found in ' + SCRIPT)
    for sid, (ctrl, layers, keys) in structures.items():
        root, n = build(ctrl, layers, keys)
        path = os.path.join(OUT_DIR, 'cura_%s.nbt' % sid)
        write_nbt(path, root)
        print('%-40s %3d blocks  keys: %s' % (os.path.relpath(path, ROOT), n, ', '.join('%s=%s' % kv for kv in sorted(keys.items()))))


if __name__ == '__main__':
    main()
