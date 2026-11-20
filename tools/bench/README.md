# RAM benchmark (dev only)

Finds the heap size (and GC) that works best for the pack. It runs the same 5-minute tour through a
test base at 6, 8, 10 and 12 GB with G1 and generational ZGC, twice each (16 runs, about 2.5–3 h),
and then compares frame times, server tick times, GC pauses and load times.

None of this ships: `tools/` and `kubejs/*_scripts/bench/` are in `.packwizignore`.

## One-time setup: the CuraBench world

1. In the dev instance, create a world named **`CuraBench`** (creative). Build a busy base:
   Mekanism processing, Create contraptions, an AE2 network, farms, lots of block entities. It
   should look like a mid/late-game base, because that is what fills the heap.
2. Fly to each spot the tour should cover, look in the direction to render, and run
   `/cura_bench point add <name>`. 5–10 points works well. They are visited in the order they were
   added, splitting the 5 minutes evenly.
   - `/cura_bench point list`, `remove <name>`, `tp <name>`, `clear`
   - `/cura_bench preview [seconds]`: walk the tour (3 s per point by default)
3. Save and quit. The waypoints are stored in the world, so every run gets them along with the
   fresh copy.

Changes to the bench scripts need a restart (the startup script creates the shared state).

## Running the sweep

Close Prism, don't use the PC while it runs, and plug the laptop in if it is one. Then run:

```powershell
.\tools\bench\run-bench.ps1
```

Useful options:

| Option | Default | |
|---|---|---|
| `-SizesGb` | `6,8,10,12` | heap sizes; `-Xms` is always set equal to `-Xmx` |
| `-Gcs` | `G1,ZGC` | ZGC runs with `-XX:+ZGenerational` |
| `-Repeats` | `2` | |
| `-WarmupSec` / `-MeasureSec` | `60` / `300` | |
| `-ExtraJvmArgs` | | added to every run |
| `-StopPrism` | | stop a running Prism instead of refusing to start |
| `-SetupOnly` | | only (re)build the bench instance |
| `-ReportOnly <dir>` | | re-run the analysis on an earlier sweep |

Quick test first (one run, about 5 minutes):

```powershell
.\tools\bench\run-bench.ps1 -SizesGb 8 -Gcs G1 -Repeats 1 -WarmupSec 20 -MeasureSec 60
```

## How it works

- **Instance `ProjectCura-Bench`** (built by the runner): `mods`, `config`, `kubejs` and the other
  folders are junctions to `ProjectCura-Dev`, so it always runs the same pack. Only `saves`, `logs`,
  `local` and `options.txt` are its own. The options are the dev ones with FPS uncapped, vsync
  off and "pause on lost focus" off. There is no packwiz pre-launch step, so `serve.cmd` isn't needed.
  The window is fixed at 1600×900.
- **Per run**, the runner writes `instance.cfg` (memory, GC flags and a JFR recording), copies
  a fresh `CuraBench` from the dev saves, writes `local/curabench/run.json`, and starts
  `prismlauncher --launch ProjectCura-Bench --world CuraBench`. When `result.json` appears and the
  game has exited, it stops Prism and moves on. A run that takes longer than warmup + tour + 15
  minutes is killed and marked `timeout`. If the game dies first, the run is marked `crashed`.
- **In game** (`kubejs/*_scripts/bench/`, active only when `run.json` exists): the server script
  switches to spectator, warms up at the first waypoint, then tours the waypoints and copies
  MinecraftServer's 100-tick ring buffer every 100 ticks. The client script times every frame
  (`RenderFrameEvent.Post` + GLFW time) during the tour, records when resource loading finished and
  when the world became playable, writes `result.json` and quits the game.
- **GC and heap** come from the JFR recording, not KubeJS (KubeJS's class filter blocks
  `java.lang.management`). Only GC events inside the tour window are counted. Pauses use
  `sumOfPauses`/`longestPause`, which is the stop-the-world time for both G1 and ZGC.
  ZGC allocation stalls are counted separately.

## Results

`build/bench/<timestamp>/` (git-ignored):

- `report.html`: one chart per metric over heap size (G1 and ZGC lines, with the single runs as small
  dots), tables, and a recommendation.
- `summary.csv` (per run) and `configs.csv` (mean per config).
- `runs/<label>/`: `result.json`, `run.jfr` (open it in JDK Mission Control for details), logs.

The recommendation is the **smallest heap within 5% of the best value** on average FPS, 1% low FPS,
average and p99 MSPT, total GC pause time and ZGC allocation stalls. It's a heuristic: check the
charts too. "Heap after GC" is the live data. If it gets close to the heap size, that heap is too
small.
