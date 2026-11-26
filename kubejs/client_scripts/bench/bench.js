// RAM benchmark (dev-only, tools/bench/README.md). Not shipped: kubejs/*_scripts/bench/ is in .packwizignore.
//
// Only does anything during a bench run (global.curaBench.active, see startup_scripts/bench/bench.js).
// Times every rendered frame while the server script's tour runs (RenderFrameEvent.Post + GLFW
// time), records when resource loading
// finished and when the world became playable, then writes local/curabench/result.json (read by
// tools/bench/analyze.py) and quits the game, so the JFR recording is written on exit.

// KubeJS's class filter denies net.minecraft.Util and java.lang.System. com.mojang.blaze3d is
// allowed: Blaze3D.getTime() is GLFW time in seconds (sub-ms precision). Date.now() gives epoch ms.
const CuraBenchBlaze3D = Java.loadClass('com.mojang.blaze3d.Blaze3D')
let curaBenchLastSec = 0

// Live status for the runner's dashboard (tools/bench/dashboard.ps1): local/curabench/status.json,
// rewritten every 2 s from the first rendered frame on. This runs on the render thread during the
// measured tour, so it only keeps running sums: nothing is sorted and each tick time is read once.
const CURA_BENCH_STATUS_MS = 2000
let curaBenchStatus = { nextWrite: 0, lastWrite: 0, frames: 0, sumMs: 0, maxMs: 0, over50: 0, lastTick: -1, acc: [] }

function curaBenchSceneAcc(i) {
  let acc = curaBenchStatus.acc
  while (acc.length <= i) acc.push({ frames: 0, sumMs: 0, maxMs: 0, over50: 0, ticksSeen: 0, tickSum: 0, tickMax: 0 })
  return acc[i]
}

function curaBenchWriteStatus(B, now) {
  let S = curaBenchStatus
  let round = (v, d) => v == null ? null : Math.round(v * d) / d
  let seconds = S.lastWrite > 0 ? (now - S.lastWrite) / 1000 : 0
  let live = {
    seconds: round(seconds, 10),
    frames: S.frames,
    fps: seconds > 0 ? round(S.frames / seconds, 10) : null,
    maxFrameMs: round(S.maxMs, 10),
    over50: S.over50
  }
  // Integrated server: its tick time ring buffer holds the last 100 ticks (~5 s), in every phase
  let server = null
  try {
    let srv = Client.getSingleplayerServer()
    if (srv) {
      let times = srv.getTickTimesNanos()
      let tc = Number(srv.getTickCount())
      let n = 0
      let sum = 0
      let max = 0
      for (let i = 0; i < times.length; i++) {
        let ms = Number(times[i]) / 1e6
        if (ms <= 0) continue
        n++
        sum += ms
        if (ms > max) max = ms
      }
      server = {
        msptAvg: n ? round(sum / n, 100) : null,
        msptMax: n ? round(max, 100) : null,
        tps: S.lastTick >= 0 && seconds > 0 ? round((tc - S.lastTick) / seconds, 100) : null
      }
      S.lastTick = tc
    }
  } catch (e) {
    // No integrated server yet
  }
  let scenes = []
  if (B.scenes) {
    for (let i = 0; i < B.scenes.length; i++) {
      let a = curaBenchSceneAcc(i)
      // The server thread appends to these arrays while this reads them: stop at a slot that
      // isn't filled yet and pick it up on the next write
      let ticks = B.sceneTicks[i]
      let k = a.ticksSeen
      let end = ticks.length
      while (k < end) {
        let v = ticks[k]
        if (typeof v != 'number' || isNaN(v)) break
        a.tickSum += v
        if (v > a.tickMax) a.tickMax = v
        k++
      }
      a.ticksSeen = k
      let s = B.scenes[i]
      scenes.push({
        name: s.name, start: s.start, end: s.end, frames: a.frames,
        fps: a.sumMs > 0 ? round(a.frames * 1000 / a.sumMs, 10) : null,
        maxFrameMs: round(a.maxMs, 10), over50: a.over50, ticks: a.ticksSeen,
        msptAvg: a.ticksSeen ? round(a.tickSum / a.ticksSeen, 100) : null,
        msptMax: a.ticksSeen ? round(a.tickMax, 100) : null
      })
    }
  }
  let status = {
    label: B.label, state: B.state, time: now, marks: B.marks,
    warmupSec: B.warmupSec, measureSec: B.measureSec,
    warmupEnd: B.warmupEnd || null, measureEnd: B.measureEnd || null,
    sceneIdx: B.state == 'tour' ? B.idx : null, waypoints: B.waypoints,
    live: live, server: server, scenes: scenes
  }
  try {
    JsonIO.write('local/curabench/status.json', status)
  } catch (e) {
    console.warn(`[cura_bench] Could not write status.json: ${e}`)
  }
  S.lastWrite = now
  S.nextWrite = now + CURA_BENCH_STATUS_MS
  S.frames = 0
  S.sumMs = 0
  S.maxMs = 0
  S.over50 = 0
}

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
    // Per waypoint, in tour order: time window (epoch ms, for the JFR GC events) and stats
    scenes: (B.scenes || []).map((s, i) => ({
      name: s.name,
      start: s.start,
      end: s.end,
      client: curaBenchClientStats(B.sceneFrames[i]),
      server: s.server
    })),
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
  let sec = Number(CuraBenchBlaze3D.getTime())
  if (!B.marks.loadDone && Client.getOverlay() == null) {
    B.marks.loadDone = Date.now()
  }
  if (!B.marks.worldReady && Client.player != null && Client.level != null && Client.screen == null) {
    B.marks.worldReady = Date.now()
  }
  if (curaBenchLastSec > 0) {
    let ms = (sec - curaBenchLastSec) * 1000
    let S = curaBenchStatus
    S.frames++
    S.sumMs += ms
    if (ms > S.maxMs) S.maxMs = ms
    if (ms > 50) S.over50++
    if (B.state == 'tour') {
      B.frames.push(ms)
      B.sceneFrames[B.idx].push(ms)
      let a = curaBenchSceneAcc(B.idx)
      a.frames++
      a.sumMs += ms
      if (ms > a.maxMs) a.maxMs = ms
      if (ms > 50) a.over50++
    }
  }
  curaBenchLastSec = sec
  let now = Date.now()
  if (now >= curaBenchStatus.nextWrite) curaBenchWriteStatus(B, now)
  if (B.state == 'done') {
    B.finished = true
    curaBenchWriteResult(B)
    Client.stop()
  }
})
