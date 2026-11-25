// RAM benchmark (dev-only, tools/bench/README.md). Not shipped: kubejs/*_scripts/bench/ is in .packwizignore.
//
// Creates the state the server and client bench scripts share through `global`. The automatic
// tour only runs when tools/bench/run-bench.ps1 wrote local/curabench/run.json into the instance
// (so never in the dev instance). The /cura_bench waypoint commands work everywhere.
// Changes here need a restart.

global.curaBench = { active: false }

try {
  let cfg = JsonIO.read('local/curabench/run.json')
  if (cfg) {
    global.curaBench = {
      active: true,
      runId: String(cfg.get('runId')),
      label: String(cfg.get('label')),
      warmupSec: Number(cfg.get('warmupSec')) || 60,
      measureSec: Number(cfg.get('measureSec')) || 300,
      // wait -> warmup -> tour -> done (server script), then the client writes result.json and quits
      state: 'wait',
      marks: {},
      frames: [],
      tickMs: [],
      server: null,
      waypoints: 0,
      waypointFallback: false,
      finished: false
    }
    console.info(`[cura_bench] Active: ${global.curaBench.label} (${global.curaBench.warmupSec} s warmup, ${global.curaBench.measureSec} s tour)`)
  }
} catch (e) {
  // No run.json: normal dev session
}
