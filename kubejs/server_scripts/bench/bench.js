// RAM benchmark (dev-only, tools/bench/README.md). Not shipped: kubejs/*_scripts/bench/ is in .packwizignore.
//
// /cura_bench point add|remove|list|tp|clear, /cura_bench preview [seconds], /cura_bench status
// Waypoints live in the world (server persistent data), so every fresh copy of CuraBench has them.
//
// During a bench run (global.curaBench.active, set by startup_scripts/bench/bench.js) the first
// player to log in is switched to spectator, warms up at the first waypoint, then tours the
// waypoints, splitting the measure time evenly. MinecraftServer's 100-tick ring buffer is copied
// every 100 ticks. The client script writes result.json once the state is 'done'.

const CuraBenchUtil = Java.loadClass('net.minecraft.Util')
const CURA_BENCH_KEY = 'curaBenchPoints'

// Preview tour state (not part of a bench run): { player, points, idx, stepMs, next }
let curaBenchPreview = null

function curaBenchPoints(server) {
  let raw = server.persistentData.getString(CURA_BENCH_KEY)
  if (!raw || String(raw) == '') return []
  try {
    return JSON.parse(String(raw))
  } catch (e) {
    return []
  }
}

function curaBenchSave(server, points) {
  server.persistentData.putString(CURA_BENCH_KEY, JSON.stringify(points))
}

function curaBenchRound(v) {
  return Math.round(Number(v) * 100) / 100
}

function curaBenchPointOf(player, name) {
  return {
    name: String(name),
    dim: String(player.level.getDimension()),
    x: curaBenchRound(player.getX()),
    y: curaBenchRound(player.getY()),
    z: curaBenchRound(player.getZ()),
    yaw: curaBenchRound(player.getYRot()),
    pitch: curaBenchRound(player.getXRot())
  }
}

function curaBenchTp(server, playerName, p) {
  server.runCommandSilent(`execute in ${p.dim} run tp ${playerName} ${p.x} ${p.y} ${p.z} ${p.yaw} ${p.pitch}`)
}

function curaBenchDescribe(p) {
  return `${p.name}: ${p.dim} ${Math.round(p.x)} ${Math.round(p.y)} ${Math.round(p.z)}`
}

function curaBenchPercentile(sorted, q) {
  if (sorted.length == 0) return null
  let i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))
  return sorted[i]
}

// --- Bench run ------------------------------------------------------------------------------

PlayerEvents.loggedIn(event => {
  let B = global.curaBench
  if (!B || !B.active || B.state != 'wait') return
  let server = event.server
  let player = event.player
  let name = String(player.username)
  let points = curaBenchPoints(server)
  if (points.length == 0) {
    points = [curaBenchPointOf(player, 'spawn')]
    B.waypointFallback = true
  }
  B.points = points
  B.waypoints = points.length
  B.player = name
  server.runCommandSilent(`gamemode spectator ${name}`)
  curaBenchTp(server, name, points[0])
  B.warmupEnd = CuraBenchUtil.getEpochMillis() + B.warmupSec * 1000
  B.state = 'warmup'
  console.info(`[cura_bench] ${name} logged in, warming up at ${points[0].name} (${points.length} waypoints)`)
})

function curaBenchFinish(server, B, now) {
  B.marks.measureEnd = now
  let ticks = server.getTickCount() - B.tickStart
  let sorted = B.tickMs.slice().sort((a, b) => a - b)
  let sum = 0
  let over50 = 0
  for (let v of sorted) {
    sum += v
    if (v > 50) over50++
  }
  let seconds = (now - B.marks.measureStart) / 1000
  B.server = {
    samples: sorted.length,
    ticks: ticks,
    avg: sorted.length ? Math.round(sum / sorted.length * 1000) / 1000 : null,
    p50: curaBenchPercentile(sorted, 0.5),
    p99: curaBenchPercentile(sorted, 0.99),
    max: sorted.length ? sorted[sorted.length - 1] : null,
    over50ms: over50,
    tps: seconds > 0 ? Math.round(ticks / seconds * 100) / 100 : null
  }
  B.state = 'done'
  console.info(`[cura_bench] Tour done: ${ticks} ticks, avg MSPT ${B.server.avg}`)
}

function curaBenchRunTick(server, B) {
  let now = CuraBenchUtil.getEpochMillis()
  if (B.state == 'warmup') {
    if (now < B.warmupEnd) return
    B.marks.measureStart = now
    B.measureEnd = now + B.measureSec * 1000
    B.segMs = (B.measureSec * 1000) / B.points.length
    B.idx = 0
    B.tickStart = server.getTickCount()
    B.lastCopy = B.tickStart
    B.state = 'tour'
    curaBenchTp(server, B.player, B.points[0])
    console.info('[cura_bench] Warmup done, tour started')
    return
  }
  if (B.state != 'tour') return
  if (now >= B.measureEnd) {
    curaBenchFinish(server, B, now)
    return
  }
  let idx = Math.min(B.points.length - 1, Math.floor((now - B.marks.measureStart) / B.segMs))
  if (idx != B.idx) {
    B.idx = idx
    curaBenchTp(server, B.player, B.points[idx])
  }
  // The ring buffer holds the last 100 tick times; copy it once every 100 ticks
  let tc = server.getTickCount()
  if (tc - B.lastCopy >= 100) {
    let times = server.getTickTimesNanos()
    for (let i = 0; i < times.length; i++) {
      B.tickMs.push(Math.round(Number(times[i]) / 1000) / 1000)
    }
    B.lastCopy = tc
  }
}

// --- Preview -------------------------------------------------------------------------------

function curaBenchPreviewTick(server) {
  let P = curaBenchPreview
  if (!P) return
  let now = CuraBenchUtil.getEpochMillis()
  if (now < P.next) return
  if (P.idx >= P.points.length) {
    server.runCommandSilent(`tellraw ${P.player} {"text":"[cura_bench] Preview done","color":"gray"}`)
    curaBenchPreview = null
    return
  }
  let p = P.points[P.idx]
  curaBenchTp(server, P.player, p)
  server.runCommandSilent(`title ${P.player} actionbar {"text":"${P.idx + 1}/${P.points.length}: ${p.name}","color":"aqua"}`)
  P.idx++
  P.next = now + P.stepMs
}

ServerEvents.tick(event => {
  let server = event.server
  curaBenchPreviewTick(server)
  let B = global.curaBench
  if (B && B.active && (B.state == 'warmup' || B.state == 'tour')) curaBenchRunTick(server, B)
})

// --- Commands ------------------------------------------------------------------------------

ServerEvents.commandRegistry(event => {
  let { commands: Commands, arguments: Arguments } = event
  let say = (ctx, msg) => ctx.source.sendSystemMessage(Text.of(`[cura_bench] ${msg}`))

  let point = Commands.literal('point')
    .then(Commands.literal('add').then(Commands.argument('name', Arguments.WORD.create(event)).executes(ctx => {
      let player = ctx.source.player
      if (!player) return 0
      let server = ctx.source.server
      let name = String(Arguments.WORD.getResult(ctx, 'name'))
      let points = curaBenchPoints(server)
      let p = curaBenchPointOf(player, name)
      let found = false
      for (let i = 0; i < points.length; i++) {
        if (points[i].name == name) {
          points[i] = p
          found = true
        }
      }
      if (!found) points.push(p)
      curaBenchSave(server, points)
      say(ctx, `${found ? 'Updated' : 'Added'} ${curaBenchDescribe(p)} (${points.length} points)`)
      return points.length
    })))
    .then(Commands.literal('remove').then(Commands.argument('name', Arguments.WORD.create(event)).executes(ctx => {
      let server = ctx.source.server
      let name = String(Arguments.WORD.getResult(ctx, 'name'))
      let points = curaBenchPoints(server)
      let kept = points.filter(p => p.name != name)
      if (kept.length == points.length) {
        say(ctx, `No point named ${name}`)
        return 0
      }
      curaBenchSave(server, kept)
      say(ctx, `Removed ${name} (${kept.length} points)`)
      return 1
    })))
    .then(Commands.literal('list').executes(ctx => {
      let points = curaBenchPoints(ctx.source.server)
      if (points.length == 0) {
        say(ctx, 'No points yet. Use /cura_bench point add <name>')
        return 0
      }
      say(ctx, `${points.length} points (visited in this order):`)
      for (let i = 0; i < points.length; i++) {
        ctx.source.sendSystemMessage(Text.of(`  ${i + 1}. ${curaBenchDescribe(points[i])}`))
      }
      return points.length
    }))
    .then(Commands.literal('tp').then(Commands.argument('name', Arguments.WORD.create(event)).executes(ctx => {
      let player = ctx.source.player
      if (!player) return 0
      let name = String(Arguments.WORD.getResult(ctx, 'name'))
      let p = curaBenchPoints(ctx.source.server).filter(q => q.name == name)[0]
      if (!p) {
        say(ctx, `No point named ${name}`)
        return 0
      }
      curaBenchTp(ctx.source.server, String(player.username), p)
      return 1
    })))
    .then(Commands.literal('clear').executes(ctx => {
      curaBenchSave(ctx.source.server, [])
      say(ctx, 'All points removed')
      return 1
    }))

  let startPreview = (ctx, seconds) => {
    let player = ctx.source.player
    if (!player) return 0
    let points = curaBenchPoints(ctx.source.server)
    if (points.length == 0) {
      say(ctx, 'No points yet. Use /cura_bench point add <name>')
      return 0
    }
    curaBenchPreview = { player: String(player.username), points: points, idx: 0, stepMs: seconds * 1000, next: 0 }
    say(ctx, `Previewing ${points.length} points, ${seconds} s each`)
    return 1
  }

  event.register(
    Commands.literal('cura_bench')
      .requires(src => src.hasPermission(2))
      .then(point)
      .then(Commands.literal('preview')
        .executes(ctx => startPreview(ctx, 3))
        .then(Commands.argument('seconds', Arguments.INTEGER.create(event))
          .executes(ctx => startPreview(ctx, Math.max(1, Arguments.INTEGER.getResult(ctx, 'seconds'))))))
      .then(Commands.literal('status').executes(ctx => {
        let B = global.curaBench
        if (!B) say(ctx, 'Startup script not loaded (restart the game)')
        else if (!B.active) say(ctx, 'No bench run (no local/curabench/run.json). Waypoint commands work.')
        else say(ctx, `Run ${B.label}: ${B.state}, ${B.waypoints} waypoints, ${B.tickMs.length} tick samples, ${B.frames.length} frames`)
        return 1
      }))
  )
})
