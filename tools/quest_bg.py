"""Size and place each FTB Quests chapter's background image.

Every chapter with a header gets exactly ONE background image (`*_bg.png`, a flat
translucent colour, so stretching it is fine), stretched over the whole chapter. Its
top-left corner sits a fixed MARGIN up and left of the header image's top-left
corner, and it ends MARGIN past the right-/bottom-most quest or image.

Why the numbers in the snbt never look "right" by eye
-----------------------------------------------------
FTB Quests (QuestPanel.alignWidgets) places every quest and image like this, with
s = 1.5 * zoom (quest button size) and p = zoom * quest_spacing / 4 (theme default
quest_spacing 1.0, so p = 0.25 * zoom):

    centre (px)  = (x - minX) * (s + p)        -> x/y is always the CENTRE
    size   (px)  = width * s                   -> NOT width * (s + p)

So one grid step (x += 1) is s + p pixels, but an object of width w only covers
w * s pixels = w * K grid steps, with K = s / (s + p) = 6/7. A 13-wide image is only
11.14 grid steps wide, which is why tiles placed 13 apart leave gaps and why
`width = right - left` is always too small. `corner: true` only moves the rotation
pivot, not the anchor. To cover grid span [L, R]:

    width = (R - L) / K        x = (L + R) / 2

Usage (from pack/):
    py -I tools/quest_bg.py              # report only
    py -I tools/quest_bg.py --write      # fix every chapter that has a *_bg.png image
    py -I tools/quest_bg.py --write the_scheme first_tech
    py -I tools/quest_bg.py --write --add chapter_2_bg new_chapter   # add a bg where none exists
"""
import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHAPTERS = ROOT / "config/ftbquests/quests/chapters"
QUEST_SPACING = 1.0                      # theme quest_spacing (FTB default, not overridden)
K = 1.5 / (1.5 + QUEST_SPACING / 4)      # rendered size per grid step = 6/7
MARGIN = K                               # gap between bg edge and header/content (= one 1.0 quest box)
BG_RE = re.compile(r"^kubejs:textures/quests/chapters/chapter_\d+_bg\.png$")
HEADER_RE = re.compile(r"chapters/(chapter_\d+_big|sub/[a-z0-9_]+)\.png$")
HEADER_EXCLUDE_RE = re.compile(r"_(text|small|title)\.png$")


# --- minimal SNBT reader (FTB style: unquoted keys, newline or comma separated) ---
class Reader:
    def __init__(self, s):
        self.s, self.i = s, 0

    def ws(self):
        while self.i < len(self.s) and self.s[self.i] in " \t\r\n,":
            self.i += 1

    def value(self):
        self.ws()
        c = self.s[self.i]
        if c == "{":
            self.i += 1
            d = {}
            while True:
                self.ws()
                if self.s[self.i] == "}":
                    self.i += 1
                    return d
                k = self.key()
                self.ws()
                assert self.s[self.i] == ":", self.s[self.i - 20:self.i + 20]
                self.i += 1
                d[k] = self.value()
        if c == "[":
            self.i += 1
            self.ws()
            if re.match(r"[BIL];", self.s[self.i:self.i + 2]):
                self.i += 2
            out = []
            while True:
                self.ws()
                if self.s[self.i] == "]":
                    self.i += 1
                    return out
                out.append(self.value())
        if c == '"':
            j = self.i + 1
            buf = []
            while self.s[j] != '"':
                if self.s[j] == "\\":
                    j += 1
                buf.append(self.s[j])
                j += 1
            self.i = j + 1
            return "".join(buf)
        m = re.compile(r"[^\s,\]\}]+").match(self.s, self.i)
        self.i = m.end()
        t = m.group()
        if t in ("true", "false"):
            return t == "true"
        n = re.fullmatch(r"(-?[\d.]+(?:[eE]-?\d+)?)[dfbsL]?", t)
        return float(n.group(1)) if n else t

    def key(self):
        if self.s[self.i] == '"':
            return self.value()
        m = re.compile(r"[^\s:]+").match(self.s, self.i)
        self.i = m.end()
        return m.group()


def fmt(v):
    return f"{round(v, 4) + 0.0}d"


def box(o, w, h):
    """Rendered box (left, top, right, bottom) in grid units."""
    return (o["x"] - w * K / 2, o["y"] - h * K / 2, o["x"] + w * K / 2, o["y"] + h * K / 2)


def image_blocks(text):
    """Yield (start, end, id) of every compound inside the top-level `images: [...]` list."""
    m = re.search(r"^\timages: \[", text, re.M)
    if not m:
        return []
    i, depth, start, out = m.end(), 0, None, []
    while True:
        c = text[i]
        if c == "{":
            if depth == 0:
                start = i
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                blk = text[start:i + 1]
                out.append((start, i + 1, re.search(r'\bid: "([0-9A-F]{16})"', blk).group(1)))
        elif c == "]" and depth == 0:
            return out
        i += 1


def render_block(d, indent="\t\t"):
    lines = ["{"]
    for k in sorted(d):
        v = d[k]
        if isinstance(v, bool):
            s = "true" if v else "false"
        elif isinstance(v, float):
            s = fmt(v)
        elif isinstance(v, int):
            s = str(v)
        else:
            s = '"' + str(v).replace("\\", "\\\\").replace('"', '\\"') + '"'
        lines.append(f"{indent}\t{k}: {s}")
    lines.append(indent + "}")
    return "\n".join(lines)


def process(path, write, add_bg=None):
    raw = path.read_bytes().decode("utf-8")
    crlf = "\r\n" in raw
    text = raw.replace("\r\n", "\n")
    ch = Reader(text).value()
    images = ch.get("images", [])
    bgs = [im for im in images if BG_RE.search(im.get("image", ""))]
    if not bgs and not add_bg:
        return None
    headers = [im for im in images if HEADER_RE.search(im.get("image", ""))
               and not HEADER_EXCLUDE_RE.search(im["image"])
               and "dependency" not in im and "color" not in im]
    if not headers:
        print(f"{path.stem}: no header image found, skipped")
        return None
    hdr = max(headers, key=lambda im: im["width"])
    hl, ht, _, _ = box(hdr, hdr["width"], hdr["height"])

    dq = ch.get("default_quest_size", 1.0) or 1.0
    boxes = []
    for q in ch.get("quests", []) + ch.get("quest_links", []):
        s = q.get("size", dq) or dq
        boxes.append((box(q, s, s), q["id"]))
    for im in images:
        if im not in bgs:
            boxes.append((box(im, im["width"], im["height"]), im["id"]))
    left, top = hl - MARGIN, ht - MARGIN
    right = max(b[2] for b, _ in boxes) + MARGIN
    bottom = max(b[3] for b, _ in boxes) + MARGIN
    stick = [(i, round(b[0], 2), round(b[1], 2)) for b, i in boxes if b[0] < left - 1e-6 or b[1] < top - 1e-6]

    new = {
        "x": (left + right) / 2,
        "y": (top + bottom) / 2,
        "width": (right - left) / K,
        "height": (bottom - top) / K,
    }
    old = [(b["id"], b["x"], b["y"], b["width"], b["height"]) for b in bgs]
    print(f"{path.stem}: header {hdr['id']} top-left ({hl:.3f}, {ht:.3f}); "
          f"bg covers ({left:.3f}, {top:.3f})..({right:.3f}, {bottom:.3f}) -> "
          f"x {fmt(new['x'])} y {fmt(new['y'])} w {fmt(new['width'])} h {fmt(new['height'])}")
    for o in old:
        print(f"    was {o[0]}: x {o[1]} y {o[2]} w {o[3]} h {o[4]}")
    if stick:
        print(f"    WARNING: {len(stick)} object(s) stick out left of / above the bg (move the header up/left): {stick[:5]}")
    if not write:
        return new

    blocks = image_blocks(text)
    if bgs:
        keep = bgs[0]
        d = dict(keep, **new, order=-1)
        drop = {b["id"] for b in bgs[1:]}
    else:
        tex = f"kubejs:textures/quests/chapters/{add_bg}.png"
        import random
        nid = "%016X" % random.randrange(1 << 60, 1 << 63)
        d = {"click_action": "none:", "id": nid, "image": tex, "order": -1, "rotation": 0.0, **new}
        drop = set()
    for start, end, iid in sorted(blocks, reverse=True):
        if iid == d["id"]:
            text = text[:start] + render_block(d) + text[end:]
        elif iid in drop:
            # remove the block plus its line
            ls = text.rfind("\n", 0, start)
            text = text[:ls] + text[end:]
    if not bgs:
        m = re.search(r"^\timages: \[", text, re.M)
        if m:
            text = text[:m.end()] + "\n\t\t" + render_block(d) + text[m.end():]
        else:
            sys.exit(f"{path.stem}: no images list to add the bg to")
    path.write_bytes((text.replace("\n", "\r\n") if crlf else text).encode("utf-8"))
    print(f"    written ({'added' if not bgs else 'updated'} {d['id']}, removed {len(drop)} tile(s))")
    return new


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("chapters", nargs="*", help="chapter file names without .snbt (default: all with a bg)")
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--add", metavar="BG", help="texture name (e.g. chapter_2_bg) to add to chapters without a bg")
    a = ap.parse_args()
    files = [CHAPTERS / f"{c}.snbt" for c in a.chapters] if a.chapters else sorted(CHAPTERS.glob("*.snbt"))
    for f in files:
        process(f, a.write, a.add)


if __name__ == "__main__":
    main()
