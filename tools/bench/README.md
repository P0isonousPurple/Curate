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
   - **Commands per point**: `/cura_bench point cmd <name> add <command>` runs `<command>` every
     time that point is visited (`point tp`, `preview` and bench runs), as you and at the point:
     `@s` is you, `~ ~ ~` is the point. Example: `/cura_bench point cmd farm add gamemode creative @s`
     so mobs spawn there (they don't spawn around spectators), or `... add summon zombie ~ ~ ~5`.
     Also `point cmd <name> list`, `remove <n>`, `clear`. `point tp` shows the commands' output and
     errors in chat, so use it to test them. Moving a point with `point add` keeps its commands.
   - In a bench run you are switched back to spectator before every point, so a point's
     `gamemode creative @s` only applies to its own scene. The first point's commands run when the
     warmup starts. Commands are part of the measured tour, so their cost counts towards the scene.
3. Save and quit. The waypoints are stored in the world, so every run gets them along with the
   fresh copy.

Changes to the bench scripts need a restart (the startup script creates the shared state).

## Running the sweep

Close Prism **and the dev game** (the runner refuses to start while `CuraBench` is open, because the
world can't be copied then; `-StopPrism` closes Prism but not a running game). Don't use the PC while it runs, and plug the laptop in if it is one. Then run:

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
| `-MaxFps` | `instance` | frame cap: `instance` = the dev instance's Max Framerate setting, `unlimited`, or a number (10–260) |
| `-Vsync` | off | turn vsync on (it caps FPS at the monitor's refresh rate, so it's off by default even if the dev instance uses it) |
| `-GcFlags` | `recommended` | `recommended`: each run gets the GC flags `docs/dev/jvm-args.md` recommends for its GC and heap size (G1 up to 12 GB: client G1 with a 50 ms pause target; G1 above 12 GB: Aikar's flags with his >12 GB changes; ZGC: generational; all with `DisableExplicitGC`, `AlwaysPreTouch`, `PerfDisableSharedMem`). `none`: only the GC switch, like every sweep before 2026-11-26. The rule is `Get-GcArgs` in `run-bench.ps1` |
| `-ExtraJvmArgs` | | added to every run, after the GC flags (so it can override them) |
| `-Shaders` | `instance` | Iris shaders: `instance` = as in the dev config (currently on, Complementary Reimagined), `on` or `off` = override for the bench only. Shown in `sweep.json`, the report header and the dashboard; earlier sweeps are compared preferring the same setting. Shaders mostly change FPS, so FPS from sweeps with different settings isn't comparable |
| `-RefreshMs` | `500` | dashboard redraw interval (100–5000). Measured cost of the dashboard process: ~4% of one core at 1000 ms, ~11% at 500, ~16% at 250 (about 1% of the 5800X's 16 threads). Below ~250 ms nothing gets fresher: the game's numbers only change every 2 s |
| `-NoDashboard` | | one plain progress line every 30 s instead of the live dashboard (automatic when the output is redirected) |
| `-StopPrism` | | stop a running Prism instead of refusing to start |
| `-SetupOnly` | | only (re)build the bench instance |
| `-ReportOnly <dir>` | | re-run the analysis on an earlier sweep |

Quick test first (one run, about 5 minutes):

```powershell
.\tools\bench\run-bench.ps1 -SizesGb 8 -Gcs G1 -Repeats 1 -WarmupSec 20 -MeasureSec 60
```

## The live dashboard

While the sweep runs, the console shows a dashboard that redraws every 500 ms (`-RefreshMs`, `dashboard.ps1`):

- **Header and sweep bar:** flags, CPU, RAM, start time, estimated finish, runs done, time left. The
  estimate uses the average duration of the runs that already finished.
- **Grid:** every GC × repeat × heap cell: done (avg FPS / TPS), running (current phase), crashed or
  pending.
- **Current run:** phase timeline (launch, title screen, world, warmup, tour, exit, with the times
  reached), a progress bar, and live FPS / slowest frame / MSPT / TPS of the last 5 s. Before KubeJS
  is up it shows the last line of `latest.log` instead.
- **Scenes:** per waypoint so far: time, FPS, slowest frame, frames over 50 ms, MSPT, and the
  difference from the same scene in the newest earlier sweep with this GC and heap (green better,
  red worse, gray within 2%).
- **Sparklines** of FPS and MSPT for this run, **JVM** heap (young/old for G1), CPU, RAM and free
  system RAM, **BEST** of this sweep and the previous one, **PREV** for this config.
- **Log:** the last 5 lines of the launcher's output (Prism's stdout and stderr, which would
  otherwise be printed over the dashboard). Errors are red, warnings yellow. The full output is in
  `runs/<label>/prism.log` and `prism.err.log`.
- **Events:** milestones, finished runs with their deltas, warnings (no status after 4 min, status
  not updated for 30 s, tick spikes over 1 s, crashes, timeouts). They're also in `bench.log` in the
  results folder.

A short window drops sections from the bottom of the priority list (events shrink first). At the end
the console gets a table of all runs. Ctrl+C restores the console (cursor, colors).

Where the numbers come from: the client bench script writes `local/curabench/status.json` every 2 s
(running sums only, no sorting, so it doesn't disturb the measurement). Heap use comes from
`jcmd <pid> GC.heap_info`, every 5 s before the tour and every 30 s during it, because each call
starts a small JVM. Earlier sweeps come from their `configs.csv` / `scene_configs.csv`, preferring
one with the same `-GcFlags`.

## How it works

- **Instance `ProjectCura-Bench`** (built by the runner): `mods`, `kubejs` and the other
  folders are junctions to `ProjectCura-Dev`, so it always runs the same pack. `saves`, `logs`,
  `local` and `options.txt` are its own, and `config` is a **copy** of the dev config, mirrored at
  the start of every sweep. (It used to be a junction too, so every bench run rewrote files in the
  repo's `config/`, e.g. the timestamp in `iris.properties`, and settings like shaders couldn't be
  changed for the bench alone. An old junction is replaced automatically.) `-Shaders on|off` edits
  `enableShaders` in that copy only. The options are the dev ones (including its Max
  Framerate, unless `-MaxFps` overrides it) with vsync off (unless `-Vsync`) and "pause on lost focus" off. With a
  cap, average FPS tops out at the cap for every heap size, so compare the 1% lows and frame-time
  spikes; use `-MaxFps unlimited` to see raw throughput. The report header shows the cap. There is no packwiz pre-launch step, so `serve.cmd` isn't needed.
  The window is fixed at 1600×900.
- **Per run**, the runner writes `instance.cfg` (memory, GC flags and a JFR recording), copies
  a fresh `CuraBench` from the dev saves, writes `local/curabench/run.json`, and starts
  `prismlauncher --launch ProjectCura-Bench --world CuraBench`. When `result.json` appears and the
  game has exited, it stops Prism and moves on. A run that takes longer than warmup + tour + 15
  minutes is killed and marked `timeout`. If the game dies first, the run is marked `crashed`.
- **In game** (`kubejs/*_scripts/bench/`, active only when `run.json` exists): the server script
  switches to spectator, warms up at the first waypoint, then tours the waypoints and reads each
  tick's time from MinecraftServer's tick time ring buffer, recording it overall and for the
  current scene (waypoint) along with each scene's time window. The client script times every frame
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
- **Per scene** (in `report.html`): every waypoint is a scene. Pick a metric (FPS, 1% lows, MSPT,
  slow frames, GC pauses, ZGC stalls) to see a scene × configuration heatmap, shaded by how far
  each configuration is from the best one in that scene, and one chart per scene over heap size.
  This shows when a heap is fine on average but struggles in one particular base area.
- The report header shows `-GcFlags` and `-ExtraJvmArgs`, and a "GC flags per configuration"
  table lists the exact flags each configuration ran with (also the `gcArgs` column of `summary.csv`).
  `AlwaysPreTouch` commits the whole heap at startup, so load times with `recommended` aren't
  comparable to `none` sweeps.
- `summary.csv` (per run), `configs.csv` (mean per config), `scenes.csv` (per run and scene) and
  `scene_configs.csv` (mean per config and scene).
- `runs/<label>/`: `result.json`, `run.jfr` (open it in JDK Mission Control for details), logs.

The recommendation is the **smallest heap within 5% of the best value** on average FPS, 1% low FPS,
average and p99 MSPT, total GC pause time and ZGC allocation stalls. It's a heuristic: check the
charts too. "Heap after GC" is the live data. If it gets close to the heap size, that heap is too
small.
