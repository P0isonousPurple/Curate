# Stress-test logger

Records server performance during multiplayer test sessions (plan: `docs/stresstest-plan.md` in the
workspace). Three parts:

- `kubejs/server_scripts/stress/stress.js`: the in-game logger. **It ships with the pack** (so a
  server built with `build-dist` has it), but it does nothing until an op starts a run.
- `tools/stress/analyze.py` (this folder, dev only): turns a run into CSV files and a summary.
- `tools/stress/viewer.html` (this folder, dev only): a web page to explore and compare runs with charts.

## In game (op, or the server console / RCON)

| Command | Does |
|---|---|
| `/cura_stress start [label] [seconds]` | Starts a run. Label default `run-<date>-<time>`, interval default 10 s. Starting while a run is active stops that one first. |
| `/cura_stress mark <text>` | Starts a new segment (e.g. `S1 B1.4 Scatter`) and shows `[MARK] <text>` in everyone's chat. |
| `/cura_stress status` | Current run and segment, the last sample's numbers. |
| `/cura_stress stop` | Ends the run. |

Players type `#lag <words>` or `#bug <words>` in chat. The logger records the time, the player's
dimension, position and ping, and confirms it in their action bar. The message still goes to chat.

Use one run per session (`S1`, `S2`, `S3`) and a mark for every block of the plan. A run survives
server restarts and `/reload`: it resumes by itself (the segment is then called `resumed` until the
next mark).

## What is recorded

Every tick: the tick's duration. Every interval, one sample:

- tick count, TPS, MSPT average / p50 / p95 / p99 / max, ticks over 50 and 100 ms, and **all raw
  tick times** (so segment statistics are exact)
- process and system CPU (spark API, 10 s window)
- GC collections and GC time since the previous sample, per collector (spark API)
- players: name, dimension, position, ping
- per dimension: loaded chunks, ticking chunks, entities, block-entity tickers, FTB Chunks
  force-loaded chunks, vanilla `/forceload` chunks
- the 8 most common entity types
- `selfMs`: how long the sample took (the logger's own cost; about 1–5 ms in the test)

**Not recorded: heap usage.** KubeJS's class filter blocks `java.lang.*`, so the script can't read
the heap. Use `/spark health --memory` at the Reference Checks, as the plan says.

## Files

On the server, relative to the server folder:

```
local/curastress/active.json                       the active run (read at server start to resume)
local/curastress/<label>/run.json                  label, interval, start times
local/curastress/<label>/part-<boot>-<nnnn>.json   up to 6 samples + the events during them
```

The open part file is rewritten after every sample and every event, so a crash loses at most one
interval. A new `<boot>` starts at each server start and `/reload`. KubeJS loads server scripts
twice on `/reload`, so each reload also leaves one part file with only a `resume` event; the analyzer
ignores those.

## Analysis

Copy `local/curastress/<label>/` from the server, then:

```powershell
py -I tools/stress/analyze.py <path to the label folder>
```

It prints a segment table and writes to `<label>/out/`:

| File | Contents |
|---|---|
| `samples.csv` | One row per sample, server totals |
| `dims.csv` | One row per sample and dimension |
| `players.csv` | One row per sample and player (position, ping) |
| `events.csv` | Marks, `#lag` / `#bug`, starts and stops, with the TPS and max MSPT of the sample each fell in |
| `segments.csv` | One row per segment: exact MSPT percentiles from the raw tick times, TPS, entity and chunk peaks, GC time, CPU, report counts, verdict |
| `summary.md` | The segment table judged against the plan's criteria, peak entity types, all `#lag` / `#bug` reports |

### Viewer

Open `tools/stress/viewer.html` in a browser (double-click it; no server or internet needed) and drop
one or more run folders, or the whole `curastress` folder, onto it (or use **Load folder…**). Files are
grouped by the run label inside them, so loose `part-*.json` files work too. Nothing leaves the browser.

- **Run** tab: summary tiles for the selected range, a segment and event lane, and time charts that
  share one time axis: every tick's MSPT (dots) with per-sample p95 and average, TPS, load per
  dimension (entities, chunks, block-entity tickers, force-loaded chunks), CPU, GC per collector and
  player ping. Drag across any chart to zoom, double-click or Esc to zoom out, click a segment or
  event row to jump to it. Below: the segment table (same numbers as `segments.csv`, with a
  **Download segments.csv** button), the events with the server numbers at that moment, the tick-time
  distribution, a top-down map of player positions per dimension, and per-dimension and entity-type
  peaks.
- **Compare runs** tab: every segment of every loaded run in one table with a bar column, filterable
  (e.g. `RC` to follow the Reference Checks across sessions).

The verdict is stricter than the analyzer's in two places, both from the plan's section 1: a normal-play
segment is also red if TPS stayed below 19 for more than 60 s in a row, and a segment whose mark contains
`Surge` is judged by TPS (green ≥ 19, yellow 17–19, red below 17 or with a tick over 2 s). A zoomed range
inside a single segment is judged like that segment.

Reading the numbers:

- **TPS above 20** in a sample right after a lag spike is real: Minecraft runs the missed ticks back
  to back to catch up. A sample with TPS 0 means no tick finished in it (the server was stalled, e.g.
  by `/reload`).
- A `#lag` whose sample has normal TPS and max MSPT points at that player's client or connection.
  Check their ping in `players.csv` and their FPS.
- The verdict uses the plan's "normal play" limits. For surge segments, judge TPS instead
  (plan section 1).

## Tested

On a copy of the 0.1.9 server with no players connected, through RCON (2026-11-26): start, marks,
status, stop, resume after `/reload` and after a server restart, sampling at 2 s, the analyzer.
**Not yet tested with players connected**: player position and ping, `#lag` / `#bug` from chat, and
FTB Chunks force-load counts on real claims (they were 0 in the test, with no claims). Check those in
the dry run (plan section 3). A failing player lookup is stored as `{name: '?', error}` instead of
dropping the sample.
