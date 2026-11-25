// RAM benchmark (dev-only, tools/bench/README.md). Not shipped: kubejs/*_scripts/bench/ is in .packwizignore.
//
// Only does anything during a bench run (global.curaBench.active, see startup_scripts/bench/bench.js).
// Times every rendered frame while the server script's tour runs, records when resource loading
// finished and when the world became playable, then writes local/curabench/result.json (read by
// tools/bench/analyze.py) and quits the game, so the JFR recording is written on exit.

const CuraBenchClientUtil = Java.loadClass('net.minecraft.Util')
let curaBenchLastNs = 0

function curaBenchClientStats(frames) {
  let n = frames.length
  if (n == 0) return { frames: 0 }
  let sorted = frames.slice().sort((a, b) => b - a) // slowest first
  let total = 0
  let over50 = 0
  for (let v of sorted) {
    total += v
    if (v > 50) over50++
  }
  let lowFps = share => {
    let k = Math.max(1, Math.floor(n * share))
    let s = 0
    for (let i = 0; i < k; i++) s += sorted[i]
    return Math.round(1000 / (s / k) * 10) / 10
  }
  let round = v => Math.round(v * 100) / 100
  return {
    frames: n,
    seconds: round(total / 1000),
    avgFps: Math.round(n * 1000 / total * 10) / 10,
    low1Fps: lowFps(0.01),
    low01Fps: lowFps(0.001),
    avgFrameMs: round(total / n),
    p99FrameMs: round(sorted[Math.max(0, Math.ceil(n * 0.01) - 1)]),
    maxFrameMs: round(sorted[0]),
    over50ms: over50
  }
}

function curaBenchWriteResult(B) {
  let result = {
    runId: B.runId,
    label: B.label,
    marks: B.marks,
    client: curaBenchClientStats(B.frames),
    server: B.server,
    waypoints: B.waypoints,
    waypointFallback: B.waypointFallback
  }
  try {
    JsonIO.write('local/curabench/result.json', result)
    console.info(`[cura_bench] Wrote result.json: ${result.client.avgFps} FPS avg, ${result.client.frames} frames`)
  } catch (e) {
    console.error(`[cura_bench] Could not write result.json: ${e}`)
  }
}

NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.client.event.RenderFrameEvent$Post'), event => {
  let B = global.curaBench
  if (!B || !B.active || B.finished) return
  let ns = CuraBenchClientUtil.getNanos()
  if (!B.marks.loadDone && Client.getOverlay() == null) {
    B.marks.loadDone = CuraBenchClientUtil.getEpochMillis()
  }
  if (!B.marks.worldReady && Client.player != null && Client.level != null && Client.screen == null) {
    B.marks.worldReady = CuraBenchClientUtil.getEpochMillis()
  }
  if (B.state == 'tour' && curaBenchLastNs > 0) {
    B.frames.push((ns - curaBenchLastNs) / 1000000)
  }
  curaBenchLastNs = ns
  if (B.state == 'done') {
    B.finished = true
    curaBenchWriteResult(B)
    Client.stop()
  }
})
