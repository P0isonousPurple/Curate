"""Turn a /cura_stress run folder into CSV files and a per-segment summary.

Usage:  py -I tools/stress/analyze.py <run folder> [--out <dir>]

<run folder> is local/curastress/<label>/ copied from the server (run.json + part-*.json).
Writes into <run folder>/out/ (or --out):
  samples.csv   one row per sample (server totals)
  dims.csv      one row per sample and dimension
  players.csv   one row per sample and player
  events.csv    marks, #lag/#bug reports, starts/stops, with the server stats of the sample they fell in
  segments.csv  one row per segment (between /cura_stress mark commands), stats from the raw tick times
  summary.md    the segment table judged against the plan's criteria, top entity types, lag reports
See README.md next to this script.
"""
import argparse
import csv
import json
import math
import sys
from datetime import datetime
from pathlib import Path

# docs/stresstest-plan.md, section 1 (normal play): green avg <= 35 and p95 <= 50, yellow avg <= 45 and p95 <= 70
GREEN = (35.0, 50.0)
YELLOW = (45.0, 70.0)


def ts(ms):
    return datetime.fromtimestamp(ms / 1000).strftime("%Y-%m-%d %H:%M:%S")


def pct(sorted_vals, q):
    if not sorted_vals:
        return None
    i = min(len(sorted_vals) - 1, max(0, math.ceil(q * len(sorted_vals)) - 1))
    return sorted_vals[i]


def r(v, d=2):
    return None if v is None else round(v, d)


def load(run_dir):
    parts = []
    for p in run_dir.glob("part-*.json"):
        with open(p, encoding="utf-8") as f:
            parts.append(json.load(f))
    if not parts:
        sys.exit(f"No part-*.json files in {run_dir}")
    parts.sort(key=lambda p: (p["boot"], p["part"]))
    samples, events = [], []
    for p in parts:
        for s in p.get("samples", []):
            s["boot"] = p["boot"]
            samples.append(s)
        events.extend(p.get("events", []))
    samples.sort(key=lambda s: s["t"])
    events.sort(key=lambda e: e["t"])
    meta = {}
    meta_path = run_dir / "run.json"
    if meta_path.exists():
        with open(meta_path, encoding="utf-8") as f:
            meta = json.load(f)
    return meta, samples, events


def totals(s):
    dims = s.get("dims", {}).values()

    def total(key):
        vals = [d.get(key) for d in dims if d.get(key) is not None]
        return sum(vals) if vals else None

    gc = s.get("gc", {})
    return {
        "chunks": total("chunks"),
        "ticking": total("ticking"),
        "entities": total("entities"),
        "block_entities": total("blockEntities"),
        "force_loaded": total("forceLoaded"),
        "gc_count": sum(g["count"] for g in gc.values()) if gc else None,
        "gc_ms": sum(g["ms"] for g in gc.values()) if gc else None,
    }


def segments_of(samples):
    segs = []
    for s in samples:
        if segs and segs[-1]["mark"] == s.get("mark") and segs[-1]["boot"] == s["boot"]:
            segs[-1]["samples"].append(s)
        else:
            segs.append({"mark": s.get("mark"), "boot": s["boot"], "samples": [s]})
    return segs


def verdict(avg, p95):
    if avg is None:
        return ""
    if avg <= GREEN[0] and p95 <= GREEN[1]:
        return "green"
    if avg <= YELLOW[0] and p95 <= YELLOW[1]:
        return "yellow"
    return "red"


def segment_row(seg, events):
    ss = seg["samples"]
    ticks = sorted(t for s in ss for t in s.get("tickMs", []))
    secs = sum(s.get("seconds") or 0 for s in ss)
    start = ss[0]["t"] - (ss[0].get("seconds") or 0) * 1000
    end = ss[-1]["t"]
    tot = [totals(s) for s in ss]
    ev = [e for e in events if start <= e["t"] <= end]
    cpu = [s["cpu"]["process"] for s in ss if s.get("cpu", {}).get("process") is not None]
    avg = sum(ticks) / len(ticks) if ticks else None
    p95 = pct(ticks, 0.95)

    def mx(key):
        vals = [t[key] for t in tot if t[key] is not None]
        return max(vals) if vals else None

    def mean(key):
        vals = [t[key] for t in tot if t[key] is not None]
        return r(sum(vals) / len(vals), 0) if vals else None

    return {
        "segment": seg["mark"],
        "start": ts(start),
        "end": ts(end),
        "minutes": r(secs / 60, 1),
        "samples": len(ss),
        "players_max": max(len(s.get("players", [])) for s in ss),
        "tps": r(len(ticks) / secs) if secs else None,
        "tps_worst_sample": min((s["tps"] for s in ss if s.get("tps") is not None), default=None),
        "mspt_avg": r(avg),
        "mspt_p50": pct(ticks, 0.5),
        "mspt_p95": p95,
        "mspt_p99": pct(ticks, 0.99),
        "mspt_max": ticks[-1] if ticks else None,
        "ticks_over_50ms_pct": r(100 * sum(1 for t in ticks if t > 50) / len(ticks), 1) if ticks else None,
        "ticks_over_100ms": sum(1 for t in ticks if t > 100),
        "verdict": verdict(avg, p95),
        "chunks_avg": mean("chunks"),
        "chunks_max": mx("chunks"),
        "entities_avg": mean("entities"),
        "entities_max": mx("entities"),
        "block_entities_max": mx("block_entities"),
        "force_loaded_max": mx("force_loaded"),
        "gc_ms_total": sum(t["gc_ms"] for t in tot if t["gc_ms"] is not None),
        "cpu_process_avg": r(sum(cpu) / len(cpu), 1) if cpu else None,
        "lag_reports": sum(1 for e in ev if e["kind"] == "lag"),
        "bug_reports": sum(1 for e in ev if e["kind"] == "bug"),
        "logger_ms_max": max(s.get("selfMs", 0) for s in ss),
    }


def write_csv(path, rows, fields=None):
    fields = fields or (list(rows[0].keys()) if rows else [])
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)


def sample_at(samples, t):
    """The sample whose window contains time t (the first sample taken at or after t)."""
    for s in samples:
        if s["t"] >= t:
            return s
    return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run", type=Path)
    ap.add_argument("--out", type=Path)
    a = ap.parse_args()
    meta, samples, events = load(a.run)
    out = a.out or a.run / "out"
    out.mkdir(parents=True, exist_ok=True)
    t0 = samples[0]["t"] if samples else 0

    rows = []
    for s in samples:
        t = totals(s)
        cpu = s.get("cpu", {})
        top = s.get("topEntities") or []
        rows.append({
            "time": ts(s["t"]), "minute": r((s["t"] - t0) / 60000, 2), "boot": s["boot"], "segment": s.get("mark"),
            "players": len(s.get("players", [])), "tps": s.get("tps"),
            "mspt_avg": s.get("msptAvg"), "mspt_p50": s.get("msptP50"), "mspt_p95": s.get("msptP95"),
            "mspt_p99": s.get("msptP99"), "mspt_max": s.get("msptMax"),
            "ticks_over_50ms": s.get("over50ms"), "ticks_over_100ms": s.get("over100ms"),
            "cpu_process": cpu.get("process"), "cpu_system": cpu.get("system"),
            "gc_count": t["gc_count"], "gc_ms": t["gc_ms"],
            "chunks": t["chunks"], "ticking_chunks": t["ticking"], "entities": t["entities"],
            "block_entities": t["block_entities"], "force_loaded": t["force_loaded"],
            "top_entity": f"{top[0][0]} ({top[0][1]})" if top else "", "logger_ms": s.get("selfMs"),
        })
    write_csv(out / "samples.csv", rows)

    rows = []
    for s in samples:
        for dim, d in s.get("dims", {}).items():
            rows.append({"time": ts(s["t"]), "segment": s.get("mark"), "dim": dim, "chunks": d.get("chunks"),
                         "ticking_chunks": d.get("ticking"), "entities": d.get("entities"),
                         "block_entities": d.get("blockEntities"), "force_loaded": d.get("forceLoaded"),
                         "vanilla_forced": d.get("vanillaForced")})
    write_csv(out / "dims.csv", rows, ["time", "segment", "dim", "chunks", "ticking_chunks", "entities",
                                       "block_entities", "force_loaded", "vanilla_forced"])

    rows = []
    for s in samples:
        for p in s.get("players", []):
            rows.append({"time": ts(s["t"]), "segment": s.get("mark"), "name": p.get("name"), "dim": p.get("dim"),
                         "x": p.get("x"), "y": p.get("y"), "z": p.get("z"), "ping": p.get("ping")})
    write_csv(out / "players.csv", rows, ["time", "segment", "name", "dim", "x", "y", "z", "ping"])

    rows = []
    for e in events:
        s = sample_at(samples, e["t"])
        rows.append({"time": ts(e["t"]), "kind": e["kind"], "segment": e.get("mark"), "player": e.get("name", ""),
                     "dim": e.get("dim", ""), "x": e.get("x", ""), "y": e.get("y", ""), "z": e.get("z", ""),
                     "ping": e.get("ping", ""), "text": e.get("text", ""),
                     "sample_tps": s.get("tps") if s else "", "sample_mspt_max": s.get("msptMax") if s else ""})
    write_csv(out / "events.csv", rows, ["time", "kind", "segment", "player", "dim", "x", "y", "z", "ping", "text",
                                         "sample_tps", "sample_mspt_max"])

    segs = [segment_row(seg, events) for seg in segments_of(samples)]
    write_csv(out / "segments.csv", segs)

    # Entity types: highest count seen in any sample
    peak = {}
    for s in samples:
        for name, n in s.get("topEntities") or []:
            peak[name] = max(peak.get(name, 0), n)
    top = sorted(peak.items(), key=lambda kv: -kv[1])[:15]

    lines = [f"# Stress run {meta.get('label', a.run.name)}", ""]
    if samples:
        # Boots without samples are the throwaway first instance of KubeJS's double script load on /reload
        boots = len({s["boot"] for s in samples})
        lines.append(f"{ts(samples[0]['t'])} to {ts(samples[-1]['t'])}, {len(samples)} samples, "
                     f"{boots} server start(s) or /reload(s) with data.")
        lines.append("")
    lines += ["## Segments", "",
              "Verdict: plan section 1, normal play (green: avg ≤ 35 ms and p95 ≤ 50 ms; yellow: avg ≤ 45 ms and p95 ≤ 70 ms).", "",
              "| Segment | Start | Min | Players | TPS | Worst TPS | MSPT avg | p95 | p99 | max | >50 ms | Verdict | Entities max | Chunks max | FL chunks | GC ms | #lag | #bug |",
              "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for g in segs:
        lines.append(f"| {g['segment']} | {g['start'][11:]} | {g['minutes']} | {g['players_max']} | {g['tps']} | "
                     f"{g['tps_worst_sample']} | {g['mspt_avg']} | {g['mspt_p95']} | {g['mspt_p99']} | {g['mspt_max']} | "
                     f"{g['ticks_over_50ms_pct']} % | {g['verdict']} | {g['entities_max']} | {g['chunks_max']} | "
                     f"{g['force_loaded_max']} | {g['gc_ms_total']} | {g['lag_reports']} | {g['bug_reports']} |")
    lines += ["", "## Entity types (peak count in one sample)", "", "| Type | Peak |", "|---|---|"]
    lines += [f"| {k} | {v} |" for k, v in top]
    reports = [e for e in rows if e["kind"] in ("lag", "bug")]
    if reports:
        lines += ["", "## #lag / #bug reports", "",
                  "A #lag with a normal sample TPS / max MSPT points at the client or the network, not the server.", "",
                  "| Time | Kind | Player | Where | Ping | Sample TPS | Sample max MSPT | Text |", "|---|---|---|---|---|---|---|---|"]
        for e in reports:
            lines.append(f"| {e['time'][11:]} | {e['kind']} | {e['player']} | {e['dim']} {e['x']} {e['y']} {e['z']} | "
                         f"{e['ping']} | {e['sample_tps']} | {e['sample_mspt_max']} | {e['text']} |")
    (out / "summary.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"{len(samples)} samples, {len(events)} events -> {out}")
    print(f"{'Segment':<28} {'Min':>5} {'Pl':>3} {'TPS':>6} {'avg':>7} {'p95':>7} {'max':>8}  verdict")
    for g in segs:
        print(f"{str(g['segment'])[:28]:<28} {g['minutes']:>5} {g['players_max']:>3} {g['tps']!s:>6} "
              f"{g['mspt_avg']!s:>7} {g['mspt_p95']!s:>7} {g['mspt_max']!s:>8}  {g['verdict']}")


if __name__ == "__main__":
    main()
