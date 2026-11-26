"""Summarise a RAM benchmark sweep (dev-only, see README.md).

Usage: py -I tools/bench/analyze.py <results dir> [--jfr <path to jfr.exe>]

Reads runs/*/result.json (from the KubeJS bench scripts), runs/*/meta.json (from the
runner) and runs/*/run.jfr (GC events, read with the JDK's `jfr` tool), and writes
summary.csv (one row per run), configs.csv (mean per heap size x GC) and report.html.
"""

import argparse
import csv
import html
import json
import re
import statistics
import subprocess
import sys
from datetime import datetime
from pathlib import Path

JFR_EVENTS = "jdk.GarbageCollection,jdk.GCHeapSummary,jdk.ZAllocationStall"

# (key, label, unit, higher_is_better, absolute tolerance for "close to best")
METRICS = [
    ("avgFps", "Average FPS", "fps", True, 1.0),
    ("low1Fps", "1% low FPS", "fps", True, 1.0),
    ("low01Fps", "0.1% low FPS", "fps", True, 1.0),
    ("frameOver50", "Frames over 50 ms", "frames", False, 3),
    ("msptAvg", "Average MSPT", "ms", False, 0.5),
    ("msptP99", "99th percentile MSPT", "ms", False, 1.0),
    ("tps", "TPS", "tps", True, 0.1),
    ("gcPauseTotalMs", "GC pause time (total)", "ms", False, 100),
    ("gcPauseMaxMs", "Longest GC pause", "ms", False, 5),
    ("gcCount", "GC count", "", False, 5),
    ("allocStallMs", "ZGC allocation stalls (total)", "ms", False, 10),
    ("heapAfterGcAvgMb", "Heap after GC (avg live data)", "MB", False, 0),
    ("heapAfterGcMaxMb", "Heap after GC (max)", "MB", False, 0),
    ("toMenuSec", "Launch to resources loaded", "s", False, 3),
    ("toWorldSec", "Launch to world playable", "s", False, 3),
]
# Metrics that decide the recommendation: the smallest heap within 5% (or the
# absolute tolerance) of the best value on all of these.
# ZGC allocation stalls block threads like pauses do (always 0 for G1).
KEY_METRICS = ["avgFps", "low1Fps", "msptAvg", "msptP99", "gcPauseTotalMs", "allocStallMs"]
TOLERANCE = 0.05

# Per-scene (per-waypoint) metrics: (key, label, unit, higher_is_better, floor). The heatmap shades a
# cell by how far it is from the best heap/GC in that scene, relative to max(|best|, floor), so a
# best value of 0 (no GC pause, no slow frames) still gives a sensible scale.
SCENE_METRICS = [
    ("avgFps", "Average FPS", "fps", True, 1.0),
    ("low1Fps", "1% low FPS", "fps", True, 1.0),
    ("msptAvg", "Average MSPT", "ms", False, 1.0),
    ("msptP99", "99th percentile MSPT", "ms", False, 2.0),
    ("frameOver50", "Frames over 50 ms", "frames", False, 5),
    ("gcPauseTotalMs", "GC pause time", "ms", False, 50),
    ("allocStallMs", "ZGC allocation stalls", "ms", False, 10),
]
# Upper bounds of the heatmap steps (relative distance from the scene's best); beyond the last: step 6
HEAT_STEPS = [0.02, 0.05, 0.10, 0.20, 0.35, 0.50]

ISO_TIME = re.compile(r"^(.*T\d\d:\d\d:\d\d)(?:\.(\d+))?(.*)$")
ISO_DURATION = re.compile(r"^(-)?PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$")


def parse_time_ms(value):
    m = ISO_TIME.match(value)
    frac = (m.group(2) or "0")[:6].ljust(6, "0")
    tz = m.group(3).replace("Z", "+00:00")
    return datetime.fromisoformat(f"{m.group(1)}.{frac}{tz}").timestamp() * 1000


def parse_duration_ms(value):
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value) / 1e6  # nanoseconds
    m = ISO_DURATION.match(value)
    if not m:
        return 0.0
    ms = (int(m.group(2) or 0) * 3600 + int(m.group(3) or 0) * 60 + float(m.group(4) or 0)) * 1000
    return -ms if m.group(1) else ms


def read_jfr(jfr_tool, path):
    proc = subprocess.run(
        [jfr_tool, "print", "--json", "--stack-depth", "1", "--events", JFR_EVENTS, str(path)],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or f"jfr exited with {proc.returncode}")
    return json.loads(proc.stdout)["recording"]["events"]


def gc_metrics(events, start_ms, end_ms):
    """GC numbers for events that started inside [start_ms, end_ms]."""
    pauses, gc_count, full_gcs = [], 0, 0
    stalls, heap_after, heap_before = [], [], []
    for e in events:
        v = e["values"]
        t = parse_time_ms(v["startTime"])
        if t < start_ms or t > end_ms:
            continue
        kind = e["type"]
        if kind == "jdk.GarbageCollection":
            gc_count += 1
            pauses.append((parse_duration_ms(v.get("sumOfPauses")), parse_duration_ms(v.get("longestPause"))))
            if "Full" in (v.get("name") or "") or "Full" in (v.get("cause") or ""):
                full_gcs += 1
        elif kind == "jdk.GCHeapSummary":
            mb = v.get("heapUsed", 0) / 1048576
            (heap_after if v.get("when") == "After GC" else heap_before).append(mb)
        elif kind == "jdk.ZAllocationStall":
            stalls.append(parse_duration_ms(v.get("duration")))
    return {
        "gcCount": gc_count,
        "gcFullCount": full_gcs,
        "gcPauseTotalMs": round(sum(p[0] for p in pauses), 1),
        "gcPauseMaxMs": round(max((p[1] for p in pauses), default=0), 2),
        "allocStallCount": len(stalls),
        "allocStallMs": round(sum(stalls), 1),
        "allocStallMaxMs": round(max(stalls, default=0), 1),
        "heapAfterGcAvgMb": round(statistics.mean(heap_after)) if heap_after else None,
        "heapAfterGcMaxMb": round(max(heap_after)) if heap_after else None,
        "heapBeforeGcMaxMb": round(max(heap_before)) if heap_before else None,
    }


def load_scenes(res, base, events):
    """One row per scene (waypoint) of a run, with GC numbers from the scene's time window."""
    rows = []
    for i, s in enumerate(res.get("scenes") or []):
        c, sv = s.get("client") or {}, s.get("server") or {}
        r = dict(base)
        r.update({
            "scene": s.get("name") or f"#{i + 1}", "sceneIndex": i,
            "avgFps": c.get("avgFps"), "low1Fps": c.get("low1Fps"), "low01Fps": c.get("low01Fps"),
            "p99FrameMs": c.get("p99FrameMs"), "maxFrameMs": c.get("maxFrameMs"),
            "frameOver50": c.get("over50ms"), "frames": c.get("frames"),
            "msptAvg": sv.get("avg"), "msptP99": sv.get("p99"), "msptMax": sv.get("max"),
            "ticksOver50": sv.get("over50ms"), "tps": sv.get("tps"),
        })
        if events is not None and s.get("start") and s.get("end"):
            g = gc_metrics(events, s["start"], s["end"])
            for k in ("gcCount", "gcPauseTotalMs", "gcPauseMaxMs", "allocStallMs"):
                r[k] = g[k]
        rows.append(r)
    return rows


def load_run(run_dir, jfr_tool):
    """Returns (run row, scene rows)."""
    meta = json.loads((run_dir / "meta.json").read_text(encoding="utf-8"))
    row = {"label": meta["label"], "gc": meta["gc"], "heapGb": meta["heapGb"],
           "repeat": meta["repeat"], "status": meta["status"], "note": ""}
    result_file = run_dir / "result.json"
    if meta["status"] != "ok" or not result_file.exists():
        row["status"] = meta["status"] if meta["status"] != "ok" else "no result"
        row["gcArgs"] = meta.get("gcArgs", "")
        return row, []
    res = json.loads(result_file.read_text(encoding="utf-8"))
    marks, client, server = res["marks"], res.get("client", {}), res.get("server", {})
    jvm = meta.get("jvmStartMs") or 0
    row.update({
        "avgFps": client.get("avgFps"), "low1Fps": client.get("low1Fps"), "low01Fps": client.get("low01Fps"),
        "p99FrameMs": client.get("p99FrameMs"), "maxFrameMs": client.get("maxFrameMs"),
        "frameOver50": client.get("over50ms"), "frames": client.get("frames"),
        "msptAvg": server.get("avg"), "msptP99": server.get("p99"), "msptMax": server.get("max"),
        "tps": server.get("tps"), "ticksOver50": server.get("over50ms"),
        "toMenuSec": round((marks["loadDone"] - jvm) / 1000, 1) if jvm and marks.get("loadDone") else None,
        "toWorldSec": round((marks["worldReady"] - jvm) / 1000, 1) if jvm and marks.get("worldReady") else None,
        "waypoints": res.get("waypoints"),
    })
    if res.get("waypointFallback"):
        row["note"] = "no waypoints in the world, measured at spawn"
    jfr_file = run_dir / "run.jfr"
    events = None
    if jfr_file.exists() and jfr_file.stat().st_size > 0:
        try:
            events = read_jfr(jfr_tool, jfr_file)
            row.update(gc_metrics(events, marks["measureStart"], marks["measureEnd"]))
            load = gc_metrics(events, 0, marks["measureStart"])
            row["loadGcPauseTotalMs"] = load["gcPauseTotalMs"]
        except Exception as ex:  # keep the rest of the run
            events = None
            row["note"] = (row["note"] + "; " if row["note"] else "") + f"JFR unreadable: {ex}"
    else:
        row["note"] = (row["note"] + "; " if row["note"] else "") + "no JFR recording"
    row["gcArgs"] = meta.get("gcArgs", "")  # last, so it's the last CSV column
    base = {k: row[k] for k in ("label", "gc", "heapGb", "repeat")}
    return row, load_scenes(res, base, events)


def mean_of(rows, key):
    vals = [r[key] for r in rows if r.get(key) is not None]
    return statistics.mean(vals) if vals else None


def aggregate(rows):
    configs = {}
    for r in rows:
        if r["status"] == "ok":
            configs.setdefault((r["gc"], r["heapGb"]), []).append(r)
    out = []
    for (gc, gb), runs in sorted(configs.items()):
        c = {"gc": gc, "heapGb": gb, "runs": len(runs)}
        for key, *_ in METRICS:
            m = mean_of(runs, key)
            c[key] = round(m, 2) if m is not None else None
        out.append(c)
    return out


def aggregate_scenes(scene_rows):
    """Mean per heap size x GC x scene."""
    groups = {}
    for r in scene_rows:
        groups.setdefault((r["gc"], r["heapGb"], r["sceneIndex"], r["scene"]), []).append(r)
    out = []
    for (gc, gb, idx, name), runs in sorted(groups.items()):
        c = {"gc": gc, "heapGb": gb, "sceneIndex": idx, "scene": name, "runs": len(runs)}
        for key, *_ in SCENE_METRICS:
            m = mean_of(runs, key)
            c[key] = round(m, 2) if m is not None else None
        out.append(c)
    return out


def close_to_best(value, best, higher, abs_tol):
    if value is None or best is None:
        return False
    slack = max(abs(best) * TOLERANCE, abs_tol)
    return value >= best - slack if higher else value <= best + slack


def recommend(configs):
    """Per GC: smallest heap that is close to the best on every key metric."""
    meta = {k: (h, t) for k, _, _, h, t in METRICS}
    recs = {}
    for gc in sorted({c["gc"] for c in configs}):
        rows = sorted((c for c in configs if c["gc"] == gc), key=lambda c: c["heapGb"])
        best = {}
        for key in KEY_METRICS:
            vals = [c[key] for c in rows if c[key] is not None]
            if vals:
                best[key] = max(vals) if meta[key][0] else min(vals)
        pick = None
        for c in rows:
            if all(close_to_best(c[k], best[k], *meta[k]) for k in best):
                pick = c
                break
        recs[gc] = pick
    return recs


# --- Report ---------------------------------------------------------------------------------

SERIES = {"G1": "var(--s1)", "ZGC": "var(--s2)"}


def fmt(v, digits=1):
    if v is None:
        return "–"
    if isinstance(v, float):
        return f"{v:,.{digits}f}"
    return f"{v:,}"


def svg_chart(key, label, unit, higher, rows, configs, sizes):
    w, h, pl, pr, pt, pb = 340, 200, 48, 12, 14, 30
    vals = [r[key] for r in rows if r.get(key) is not None]
    if not vals:
        return ""
    lo, hi = min(vals), max(vals)
    if lo == hi:
        lo, hi = lo - 1, hi + 1
    pad = (hi - lo) * 0.1
    lo, hi = max(0, lo - pad) if lo >= 0 else lo - pad, hi + pad
    xs = {gb: pl + (w - pl - pr) * (i / max(1, len(sizes) - 1) if len(sizes) > 1 else 0.5) for i, gb in enumerate(sizes)}
    y = lambda v: pt + (h - pt - pb) * (1 - (v - lo) / (hi - lo))
    parts = [f'<svg viewBox="0 0 {w} {h}" role="img" aria-label="{html.escape(label)} by heap size">']
    for i in range(5):
        v = lo + (hi - lo) * i / 4
        parts.append(f'<line x1="{pl}" x2="{w - pr}" y1="{y(v):.1f}" y2="{y(v):.1f}" class="grid"/>')
        parts.append(f'<text x="{pl - 6}" y="{y(v) + 4:.1f}" class="tick" text-anchor="end">{fmt(v, 0 if hi - lo > 20 else 1)}</text>')
    for gb, x in xs.items():
        parts.append(f'<text x="{x:.1f}" y="{h - 10}" class="tick" text-anchor="middle">{gb} GB</text>')
    for gc, color in SERIES.items():
        pts = [(xs[c["heapGb"]], y(c[key])) for c in configs if c["gc"] == gc and c.get(key) is not None]
        if len(pts) > 1:
            parts.append('<polyline fill="none" stroke="{}" stroke-width="2" points="{}"/>'.format(
                color, " ".join(f"{px:.1f},{py:.1f}" for px, py in pts)))
        for r in rows:
            if r["gc"] == gc and r.get(key) is not None:
                parts.append(f'<circle cx="{xs[r["heapGb"]]:.1f}" cy="{y(r[key]):.1f}" r="2.5" fill="{color}" opacity="0.45">'
                             f'<title>{html.escape(r["label"])}: {fmt(r[key], 2)} {unit}</title></circle>')
        for c in configs:
            if c["gc"] == gc and c.get(key) is not None:
                parts.append(f'<circle cx="{xs[c["heapGb"]]:.1f}" cy="{y(c[key]):.1f}" r="4" fill="{color}">'
                             f'<title>{gc} {c["heapGb"]} GB mean: {fmt(c[key], 2)} {unit}</title></circle>')
    parts.append("</svg>")
    arrow = "higher is better" if higher else "lower is better"
    return (f'<figure><figcaption><b>{html.escape(label)}</b> <span class="muted">{unit}, {arrow}</span></figcaption>'
            + "".join(parts) + "</figure>")


def heat_step(rel):
    for i, bound in enumerate(HEAT_STEPS):
        if rel <= bound:
            return i
    return len(HEAT_STEPS)


def scene_heatmap(key, label, unit, higher, floor, sconfigs, scenes, cfg_keys):
    """Rows: scenes in tour order. Columns: GC x heap. Cell shade: distance from the scene's best."""
    head = '<th scope="col">Scene</th>' + "".join(f'<th scope="col">{gc}<br>{gb} GB</th>' for gc, gb in cfg_keys)
    body = []
    for idx, name in scenes:
        vals = {(c["gc"], c["heapGb"]): c.get(key) for c in sconfigs if c["sceneIndex"] == idx}
        present = [v for v in vals.values() if v is not None]
        best = (max(present) if higher else min(present)) if present else None
        cells = [f'<th scope="row">{html.escape(name)}</th>']
        for ck in cfg_keys:
            v = vals.get(ck)
            if v is None:
                cells.append('<td class="h-none">–</td>')
                continue
            diff = (best - v) if higher else (v - best)
            rel = diff / max(abs(best), floor)
            step = heat_step(rel)
            tip = "best in this scene" if diff == 0 else f"{rel * 100:.0f}% worse than the best ({fmt(best, 2)} {unit})"
            cls = f"h{step}" + (" best" if diff == 0 else "")
            cells.append(f'<td class="{cls}" title="{html.escape(f"{name}, {ck[0]} {ck[1]} GB: {fmt(v, 2)} {unit} ({tip})")}">{fmt(v, 1)}</td>')
        body.append("<tr>" + "".join(cells) + "</tr>")
    arrow = "higher is better" if higher else "lower is better"
    legend = "".join(f'<span><i class="h{i}"></i>{lab}</span>' for i, lab in enumerate(
        ["≤ 2%", "≤ 5%", "≤ 10%", "≤ 20%", "≤ 35%", "≤ 50%", "> 50%"]))
    return (f'<p class="muted">{html.escape(label)} ({unit}, {arrow}). Shade: how far a configuration is from the best one '
            f'in the same scene. <b>Bold</b> = best. Hover a cell for the exact value.</p>'
            f'<p class="heat-legend">{legend}</p>'
            f'<div class="scroll"><table class="heat"><thead><tr>{head}</tr></thead><tbody>{"".join(body)}</tbody></table></div>')


def scene_section(scene_rows, sconfigs, sizes):
    if not sconfigs:
        return ('<h2>Per scene</h2><p class="muted">No per-scene data: these runs were recorded before the bench '
                'scripts tracked scenes. Run the sweep again to get it.</p>')
    scenes = sorted({(c["sceneIndex"], c["scene"]) for c in sconfigs})
    cfg_keys = sorted({(c["gc"], c["heapGb"]) for c in sconfigs})
    options, panels = [], []
    for n, (key, label, unit, higher, floor) in enumerate(SCENE_METRICS):
        if all(c.get(key) is None for c in sconfigs):
            continue
        options.append(f'<option value="{key}">{html.escape(label)}</option>')
        charts = "".join(
            svg_chart(key, name, unit, higher,
                      [r for r in scene_rows if r["sceneIndex"] == idx],
                      [c for c in sconfigs if c["sceneIndex"] == idx], sizes)
            for idx, name in scenes)
        hidden = "" if not panels else " hidden"
        panels.append(f'<div class="scene-panel" data-metric="{key}"{hidden}>'
                      f'{scene_heatmap(key, label, unit, higher, floor, sconfigs, scenes, cfg_keys)}'
                      f'<h3>{html.escape(label)} by heap size, one chart per scene</h3>'
                      f'<p class="legend"><span><i style="background:var(--s1)"></i>G1</span>'
                      f'<span><i style="background:var(--s2)"></i>ZGC (generational)</span></p>'
                      f'<div class="charts">{charts}</div></div>')
    return (f'<h2>Per scene</h2>'
            f'<p class="muted">Each waypoint of the tour is a scene. Frames, server ticks and GC events are counted for the '
            f'scene they happened in. The first seconds of a scene include loading it after the teleport.</p>'
            f'<p class="controls"><label for="scene-metric">Metric</label> <select id="scene-metric">{"".join(options)}</select></p>'
            + "".join(panels) +
            '<script>(function(){var s=document.getElementById("scene-metric");if(!s)return;'
            's.addEventListener("change",function(){document.querySelectorAll(".scene-panel").forEach(function(p){'
            'p.hidden=p.getAttribute("data-metric")!==s.value;});});})();</script>')


def write_report(out_dir, sweep, rows, configs, recs, scene_rows=(), sconfigs=()):
    sizes = sorted({r["heapGb"] for r in rows})
    ok = [r for r in rows if r["status"] == "ok"]
    rec_lines = []
    for gc, c in recs.items():
        if c:
            rec_lines.append(f"<li><b>{gc}:</b> {c['heapGb']} GB "
                             f"(avg {fmt(c['avgFps'])} FPS, 1% low {fmt(c['low1Fps'])} FPS, "
                             f"MSPT {fmt(c['msptAvg'], 2)} ms, GC pauses {fmt(c['gcPauseTotalMs'], 0)} ms)</li>")
        else:
            rec_lines.append(f"<li><b>{gc}:</b> no heap size was close to the best on every key metric</li>")
    if not ok:
        rec_lines.append("<li>No run finished with status <b>ok</b>, so there is nothing to compare. "
                         "Check the per-run status below and the logs in <code>runs/&lt;label&gt;/</code>.</li>")
    charts = "".join(svg_chart(k, lbl, u, hb, ok, configs, sizes) for k, lbl, u, hb, _ in METRICS)
    ok_labels = {r["label"] for r in ok}
    # GC flags per configuration (runs recorded before 2026-11-26 don't store them)
    cfg_args = {}
    for r in rows:
        if r.get("gcArgs"):
            cfg_args.setdefault((r["gc"], r["heapGb"]), r["gcArgs"])
    if cfg_args:
        args_rows = "".join(f"<tr><td>{html.escape(gc)}</td><td>{gb}</td><td><code>{html.escape(a)}</code></td></tr>"
                            for (gc, gb), a in sorted(cfg_args.items()))
        args_html = ('<h2>GC flags per configuration</h2><div class="scroll"><table><thead><tr><th>GC</th>'
                     f'<th>Heap GB</th><th>Flags</th></tr></thead><tbody>{args_rows}</tbody></table></div>')
    else:
        args_html = ""
    gc_flags = str(sweep.get("gcFlags", "none"))
    extra = str(sweep.get("extraJvmArgs") or "")
    flags_text = f"GC flags {html.escape(gc_flags)}" + (f" + <code>{html.escape(extra)}</code>" if extra else "")
    scenes_html = scene_section([r for r in scene_rows if r["label"] in ok_labels], list(sconfigs), sizes)

    def table(data, cols):
        head = "".join(f"<th>{html.escape(c[1])}</th>" for c in cols)
        body = "".join("<tr>" + "".join(f"<td>{html.escape(fmt(d.get(c[0]), c[2]) if c[2] is not None else str(d.get(c[0]) or ''))}</td>" for c in cols) + "</tr>" for d in data)
        return f'<div class="scroll"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>'

    cfg_cols = [("gc", "GC", None), ("heapGb", "Heap GB", 0), ("runs", "Runs", 0), ("avgFps", "Avg FPS", 1),
                ("low1Fps", "1% low", 1), ("low01Fps", "0.1% low", 1), ("msptAvg", "MSPT avg", 2),
                ("msptP99", "MSPT p99", 2), ("gcPauseTotalMs", "GC pause ms", 0), ("gcPauseMaxMs", "Max pause ms", 1),
                ("allocStallMs", "Alloc stall ms", 0), ("heapAfterGcAvgMb", "Live heap MB", 0), ("toWorldSec", "To world s", 1)]
    run_cols = [("label", "Run", None), ("status", "Status", None), ("avgFps", "Avg FPS", 1), ("low1Fps", "1% low", 1),
                ("msptAvg", "MSPT avg", 2), ("gcCount", "GCs", 0), ("gcFullCount", "Full GCs", 0),
                ("gcPauseTotalMs", "GC pause ms", 0), ("gcPauseMaxMs", "Max pause ms", 1),
                ("heapAfterGcMaxMb", "Max live MB", 0), ("toMenuSec", "To menu s", 1), ("toWorldSec", "To world s", 1),
                ("note", "Note", None)]
    page = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Curate RAM Benchmark</title>
<style>
:root {{ --bg:#fbfaf7; --fg:#1d1c1a; --muted:#6b6862; --line:#e4e1da; --card:#ffffff; --s1:#2a78d6; --s2:#eb6834;
  --h1:#cde2fb; --h2:#9ec5f4; --h3:#6da7ec; --h4:#3987e5; --h5:#256abf; --h6:#184f95; --hi-ink:#0b0b0b; --lo-ink:#ffffff; }}
@media (prefers-color-scheme: dark) {{ :root {{ --bg:#171716; --fg:#ecebe7; --muted:#9c998f; --line:#2e2d2a; --card:#201f1d; --s1:#3987e5; --s2:#d95926;
  --h1:#184f95; --h2:#256abf; --h3:#2a78d6; --h4:#5598e7; --h5:#86b6ef; --h6:#b7d3f6; --hi-ink:#f0efec; --lo-ink:#0b0b0b; }} }}
body {{ margin:0; background:var(--bg); color:var(--fg); font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif; }}
main {{ max-width:1120px; margin:0 auto; padding:28px 16px 60px; }}
h1 {{ font-size:26px; margin:0 0 4px; }} h2 {{ font-size:18px; margin:32px 0 10px; }}
.muted {{ color:var(--muted); font-weight:normal; }}
.card {{ background:var(--card); border:1px solid var(--line); border-radius:10px; padding:14px 18px; }}
.legend span {{ display:inline-flex; align-items:center; gap:6px; margin-right:16px; }}
.legend i {{ width:12px; height:12px; border-radius:50%; display:inline-block; }}
.charts {{ display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:14px; }}
figure {{ margin:0; background:var(--card); border:1px solid var(--line); border-radius:10px; padding:10px 10px 4px; }}
figcaption {{ font-size:13px; margin:0 0 4px 4px; }}
svg {{ width:100%; height:auto; display:block; }}
.grid {{ stroke:var(--line); }} .tick {{ fill:var(--muted); font-size:10px; }}
.scroll {{ overflow-x:auto; }}
table {{ border-collapse:collapse; font-size:13px; width:100%; }}
th, td {{ padding:5px 8px; border-bottom:1px solid var(--line); text-align:right; white-space:nowrap; }}
th:first-child, td:first-child {{ text-align:left; }}
th {{ color:var(--muted); font-weight:600; }}
h3 {{ font-size:15px; margin:18px 0 8px; }}
.controls select {{ font:inherit; padding:3px 6px; border:1px solid var(--line); border-radius:6px; background:var(--card); color:var(--fg); }}
table.heat td {{ text-align:center; min-width:52px; border:2px solid var(--bg); border-radius:4px; color:var(--hi-ink); }}
table.heat th[scope=row] {{ color:var(--fg); }}
table.heat th[scope=col] {{ text-align:center; }} table.heat th[scope=col]:first-child {{ text-align:left; }}
table.heat td.best {{ font-weight:700; }}
.h0 {{ background:transparent; }} .h1 {{ background:var(--h1); }} .h2 {{ background:var(--h2); }} .h3 {{ background:var(--h3); }}
table.heat td.h4, table.heat td.h5, table.heat td.h6 {{ color:var(--lo-ink); }}
.h4 {{ background:var(--h4); }} .h5 {{ background:var(--h5); }} .h6 {{ background:var(--h6); }}
.h-none {{ color:var(--muted); }}
.heat-legend {{ font-size:12px; color:var(--muted); }}
.heat-legend span {{ display:inline-flex; align-items:center; gap:5px; margin-right:12px; }}
.heat-legend i {{ width:14px; height:14px; border-radius:3px; display:inline-block; border:1px solid var(--line); }}
</style></head><body><main>
<h1>Curate RAM Benchmark</h1>
<p class="muted">{html.escape(sweep.get('started', ''))} · {html.escape(str(sweep.get('cpu', '')))} · {sweep.get('totalRamGb', '?')} GB RAM ·
world {html.escape(str(sweep.get('world', '')))} · {sweep.get('warmupSec')} s warmup + {sweep.get('measureSec')} s tour ·
FPS cap {html.escape(str(sweep.get('maxFps', 'unlimited')))}, vsync {'on' if sweep.get('vsync') else 'off'} · shaders {html.escape(str(sweep.get('shaders', 'not recorded')))} · {flags_text} ·
{len(ok)}/{len(rows)} runs ok</p>
<div class="card"><b>Recommendation</b> <span class="muted">(smallest heap within {int(TOLERANCE * 100)}% of the best on avg FPS, 1% low FPS, MSPT avg/p99, total GC pause time and ZGC allocation stalls)</span>
<ul>{''.join(rec_lines)}</ul></div>
<h2>Metrics by heap size</h2>
<p class="legend"><span><i style="background:var(--s1)"></i>G1</span><span><i style="background:var(--s2)"></i>ZGC (generational)</span>
<span class="muted">Big dots are means; small dots are single runs.</span></p>
<div class="charts">{charts}</div>
{scenes_html}
<h2>Per configuration (means)</h2>{table(configs, cfg_cols)}
{args_html}
<h2>Per run</h2>{table(rows, run_cols)}
</main></body></html>"""
    (out_dir / "report.html").write_text(page, encoding="utf-8")


def write_csv(path, data):
    if not data:
        return
    keys = []
    for d in data:
        for k in d:
            if k not in keys:
                keys.append(k)
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=keys)
        w.writeheader()
        w.writerows(data)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("results")
    ap.add_argument("--jfr", default="jfr")
    args = ap.parse_args()
    out_dir = Path(args.results)
    sweep_file = out_dir / "sweep.json"
    sweep = json.loads(sweep_file.read_text(encoding="utf-8-sig")) if sweep_file.exists() else {}
    run_dirs = sorted(p for p in (out_dir / "runs").iterdir() if (p / "meta.json").exists())
    if not run_dirs:
        sys.exit(f"No runs in {out_dir / 'runs'}")
    rows, scene_rows = [], []
    for d in run_dirs:
        print(f"  {d.name}", flush=True)
        row, scenes = load_run(d, args.jfr)
        rows.append(row)
        scene_rows.extend(scenes)
    configs = aggregate(rows)
    recs = recommend(configs)
    sconfigs = aggregate_scenes(scene_rows)
    write_csv(out_dir / "summary.csv", rows)
    write_csv(out_dir / "configs.csv", configs)
    write_csv(out_dir / "scenes.csv", scene_rows)
    write_csv(out_dir / "scene_configs.csv", sconfigs)
    write_report(out_dir, sweep, rows, configs, recs, scene_rows, sconfigs)
    for gc, c in recs.items():
        print(f"Recommendation {gc}: {c['heapGb']} GB" if c else f"Recommendation {gc}: none")
    print(f"Wrote {out_dir / 'report.html'}")


if __name__ == "__main__":
    main()
