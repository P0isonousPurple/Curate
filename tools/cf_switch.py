"""Switch Modrinth-sourced metadata to CurseForge where CurseForge hosts the identical file.

Usage (from the repo root, after a client build so the jars exist locally):
    py -I tools/cf_switch.py [--jars build/dist/<name>-<version>-client/minecraft/mods] [--dry-run]

How it works:
  1. Collects the jar of every mods/*.pw.toml and config/paxi/resourcepacks/*.pw.toml that has
     [update.modrinth], from the build's mods folder (or next to the metadata for resource packs).
  2. Copies them into a throwaway packwiz pack and runs `packwiz cf detect`, which matches files by
     CurseForge fingerprint, so a match is byte-identical (same version, nothing re-downloaded).
     `cf detect` only looks at .jar files, so resource pack zips never match.
  3. Rewrites each matched repo file: keeps the top-level keys (name, filename, side, pin) and any
     other section such as [option]; replaces [download] and [update.*] with the CurseForge ones.
     The generated files always say side = "both", which is why the originals' keys are kept.

Run `packwiz refresh` afterwards.
"""
import argparse
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Their authors disabled third-party downloads ("excluded from the CurseForge API"), so
# packwiz-installer can't fetch them from CurseForge: keep them on Modrinth. build-dist.ps1
# -CurseForge uses the IDs in this file for the export. Add a mod there if a build fails on it
# with "must be downloaded manually".
with open(os.path.join(ROOT, "tools", "cf_excluded.json"), encoding="utf-8") as _f:
    KEEP_MODRINTH = {k for k in json.load(_f) if not k.startswith("_")}
PACKWIZ = os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "packwiz", "packwiz.exe")


def split_sections(text):
    """Returns (top-level lines, [(header, lines)]) for a .pw.toml file."""
    top, sections, cur = [], [], None
    for line in text.splitlines():
        m = re.match(r"^\[([^\]]+)\]\s*$", line)
        if m:
            cur = (m.group(1), [])
            sections.append(cur)
        elif cur is None:
            top.append(line)
        else:
            cur[1].append(line)
    return top, sections


def render(top, sections):
    out = list(top)
    while out and not out[-1].strip():
        out.pop()
    prev_empty = False
    for header, lines in sections:
        body = list(lines)
        while body and not body[-1].strip():
            body.pop()
        # No blank line directly after an empty table such as [update].
        out += ([] if prev_empty else [""]) + [f"[{header}]"] + body
        prev_empty = not body
    return "\n".join(out) + "\n"


def merge(original, generated):
    o_top, o_secs = split_sections(original)
    _, g_secs = split_sections(generated)
    cf = [s for s in g_secs if s[0] == "download" or s[0] == "update" or s[0].startswith("update.")]
    rest = [s for s in o_secs if not (s[0] == "download" or s[0] == "update" or s[0].startswith("update."))]
    # [download] / [update] / [update.curseforge] first, then e.g. [option], like packwiz writes them.
    return render(o_top, cf + rest)


def toml_value(text, key):
    m = re.search(rf'(?m)^{key}\s*=\s*"([^"]*)"', text)
    return m.group(1) if m else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--jars", help="mods folder of a client build")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    jars = args.jars
    if not jars:
        found = sorted(glob.glob(os.path.join(ROOT, "build", "dist", "*-client", "minecraft", "mods")))
        if not found:
            sys.exit("No client build found; run build-dist.cmd -Side client or pass --jars.")
        jars = found[-1]
    print(f"jars: {jars}")

    work = tempfile.mkdtemp(prefix="cfswitch-")
    try:
        os.makedirs(os.path.join(work, "mods"))
        with open(os.path.join(work, "pack.toml"), "w", encoding="utf-8") as f:
            f.write('name = "cf-switch"\nauthor = "x"\nversion = "0"\npack-format = "packwiz:1.1.0"\n\n'
                    '[index]\nfile = "index.toml"\nhash-format = "sha256"\nhash = ""\n\n'
                    '[versions]\nminecraft = "1.21.1"\nneoforge = "21.1.265"\n')
        open(os.path.join(work, "index.toml"), "w").close()

        by_file, missing = {}, []
        metas = glob.glob(os.path.join(ROOT, "mods", "*.pw.toml")) + \
            glob.glob(os.path.join(ROOT, "config", "paxi", "resourcepacks", "*.pw.toml"))
        for meta in sorted(metas):
            text = open(meta, encoding="utf-8").read()
            if "[update.modrinth]" not in text:
                continue
            if os.path.relpath(meta, ROOT).replace("\\", "/") in KEEP_MODRINTH:
                continue
            fn = toml_value(text, "filename")
            src = next((p for p in (os.path.join(jars, fn), os.path.join(os.path.dirname(meta), fn))
                        if os.path.isfile(p)), None)
            if not src:
                missing.append(os.path.relpath(meta, ROOT))
                continue
            shutil.copy2(src, os.path.join(work, "mods", fn))
            by_file[fn] = meta
        print(f"Modrinth entries: {len(by_file) + len(missing)}, jars found: {len(by_file)}")
        for m in missing:
            print(f"  no local file (skipped): {m}")

        subprocess.run([PACKWIZ, "cf", "detect"], cwd=work, check=True,
                       stdout=subprocess.DEVNULL)

        # Pair generated files with jars by SHA-1 (CurseForge's file name can differ from Modrinth's).
        generated = {}
        for g in glob.glob(os.path.join(work, "mods", "*.pw.toml")):
            gt = open(g, encoding="utf-8").read()
            generated[toml_value(gt, "hash")] = gt

        switched, unmatched = [], []
        for fn, meta in sorted(by_file.items(), key=lambda kv: kv[1]):
            src = os.path.join(jars, fn) if os.path.isfile(os.path.join(jars, fn)) \
                else os.path.join(os.path.dirname(meta), fn)
            with open(src, "rb") as f:
                sha1 = hashlib.sha1(f.read()).hexdigest()
            gen = generated.get(sha1)
            rel = os.path.relpath(meta, ROOT).replace("\\", "/")
            if gen is None:
                unmatched.append(rel)
                continue
            new = merge(open(meta, encoding="utf-8").read(), gen)
            if not args.dry_run:
                with open(meta, "w", encoding="utf-8", newline="\n") as f:
                    f.write(new)
            switched.append(rel)

        print(f"\n{'Would switch' if args.dry_run else 'Switched'} {len(switched)} to CurseForge.")
        print(f"No CurseForge match ({len(unmatched)}), still Modrinth:")
        for u in unmatched:
            print(f"  {u}")
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
