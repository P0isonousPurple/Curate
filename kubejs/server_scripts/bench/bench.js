// RAM benchmark (dev-only, tools/bench/README.md). Not shipped: kubejs/*_scripts/bench/ is in .packwizignore.
//
// /cura_bench point add|remove|list|tp|clear, /cura_bench point cmd <name> add|list|remove|clear,
// /cura_bench preview [seconds], /cura_bench status
// Waypoints live in the world (server persistent data), so every fresh copy of CuraBench has them.
// A waypoint can have commands (e.g. "gamemode creative @s" so mobs spawn there), run as the player
// at the point every time it is visited.
//
// During a bench run (global.curaBench.active, set by startup_scripts/bench/bench.js) the first
// player to log in is switched to spectator, warms up at the first waypoint, then tours the
// waypoints, splitting the measure time evenly. Every waypoint is a "scene": each tick's time (read
// from MinecraftServer's tick time ring buffer) is recorded overall and for the scene it ran in.
// The client script does the same for frames and writes result.json once the state is 'done'.

// Wall-clock time via Date.now(): KubeJS's class filter denies net.minecraft.Util and java.lang.System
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

// Teleports to a point and runs its commands as the player at the new position (@s = the player,
// ~ = the point). resetMode: switch to spectator first, so a point's "gamemode creative @s" only
// applies to its own scene (bench runs). feedbackPlayer (optional, /cura_bench point tp): run the
// commands from that player's own command source instead, so their output and errors show in chat.
function curaBenchVisit(server, playerName, p, resetMode, feedbackPlayer) {
  if (resetMode) server.runCommandSilent(`gamemode spectator ${playerName}`)
  curaBenchTp(server, playerName, p)
  let cmds = p.cmds || []
  for (let i = 0; i < cmds.length; i++) {
    if (feedbackPlayer) feedbackPlayer.runCommand(cmds[i])
    else server.runCommandSilent(`execute as ${playerName} at ${playerName} run ${cmds[i]}`)
  }
}

function curaBenchDescribe(p) {
  let n = (p.cmds || []).length
  let cmds = n == 0 ? '' : n == 1 ? ' (1 command)' : ' (' + n + ' commands)'
  return `${p.name}: ${p.dim} ${Math.round(p.x)} ${Math.round(p.y)} ${Math.round(p.z)}${cmds}`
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
  // The first point's commands run here, at the start of the warmup, not again when the tour starts
  curaBenchVisit(server, name, points[0], true)
  B.warmupEnd = Date.now() + B.warmupSec * 1000
  B.state = 'warmup'
  console.info(`[cura_bench] ${name} logged in, warming up at ${points[0].name} (${points.length} waypoints)`)
})

// MSPT statistics for a list of tick times (ms). tps: ticks per wall-clock second in the window.
function curaBenchTickStats(tickMs, seconds) {
  let sorted = tickMs.slice().sort((a, b) => a - b)
  let sum = 0
  let over50 = 0
  for (let v of sorted) {
    sum += v
    if (v > 50) over50++
  }
  return {
    samples: sorted.length,
    ticks: sorted.length,
    avg: sorted.length ? Math.round(sum / sorted.length * 1000) / 1000 : null,
    p50: curaBenchPercentile(sorted, 0.5),
    p99: curaBenchPercentile(sorted, 0.99),
    max: sorted.length ? sorted[sorted.length - 1] : null,
    over50ms: over50,
    tps: seconds > 0 ? Math.round(sorted.length / seconds * 100) / 100 : null
  }
}

function curaBenchFinish(server, B, now) {
  B.marks.measureEnd = now
  B.scenes[B.idx].end = now
  B.server = curaBenchTickStats(B.tickMs, (now - B.marks.measureStart) / 1000)
  for (let i = 0; i < B.scenes.length; i++) {
    let s = B.scenes[i]
    s.server = curaBenchTickStats(B.sceneTicks[i], s.start && s.end ? (s.end - s.start) / 1000 : 0)
  }
  B.state = 'done'
  console.info(`[cura_bench] Tour done: ${B.server.ticks} ticks, avg MSPT ${B.server.avg}`)
}

function curaBenchRunTick(server, B) {
  let now = Date.now()
  if (B.state == 'warmup') {
    if (now < B.warmupEnd) return
    B.marks.measureStart = now
    B.measureEnd = now + B.measureSec * 1000
    B.segMs = (B.measureSec * 1000) / B.points.length
    B.idx = 0
    B.tickStart = server.getTickCount()
    // One scene per waypoint: its time window, its tick times (here) and its frame times (client)
    B.scenes = []
    B.sceneTicks = []
    B.sceneFrames = []
    for (let i = 0; i < B.points.length; i++) {
      B.scenes.push({ name: B.points[i].name, start: i == 0 ? now : null, end: null })
      B.sceneTicks.push([])
      B.sceneFrames.push([])
    }
    B.state = 'tour'
    curaBenchTp(server, B.player, B.points[0]) // only re-aligns: its commands already ran at warmup start
    console.info('[cura_bench] Warmup done, tour started')
    return
  }
  if (B.state != 'tour') return
  // Time of the previous (complete) tick: tickServer() increments tickCount before the tick-start
  // event and stores the time in tickTimesNanos[tickCount % 100] before the tick-end event, so
  // slot (tickCount - 1) % 100 is the last finished tick either way. It ran in the scene that was
  // current then (B.idx, not yet updated below).
  let tc = server.getTickCount()
  if (tc - 1 > B.tickStart) {
    let ms = Math.round(Number(server.getTickTimesNanos()[(tc - 1) % 100]) / 1000) / 1000
    B.tickMs.push(ms)
    B.sceneTicks[B.idx].push(ms)
  }
  if (now >= B.measureEnd) {
    curaBenchFinish(server, B, now)
    return
  }
  let idx = Math.min(B.points.length - 1, Math.floor((now - B.marks.measureStart) / B.segMs))
  if (idx != B.idx) {
    B.scenes[B.idx].end = now
    B.scenes[idx].start = now
    B.idx = idx
    curaBenchVisit(server, B.player, B.points[idx], true)
  }
}

// --- Preview -------------------------------------------------------------------------------

function curaBenchPreviewTick(server) {
  let P = curaBenchPreview
  if (!P) return
  let now = Date.now()
  if (now < P.next) return
  if (P.idx >= P.points.length) {
    server.runCommandSilent(`tellraw ${P.player} {"text":"[cura_bench] Preview done","color":"gray"}`)
    curaBenchPreview = null
    return
  }
  let p = P.points[P.idx]
  curaBenchVisit(server, P.player, p, false)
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

  // point cmd <name> add <command...> | list | remove <n> | clear
  // Commands run on every arrival at the point (see curaBenchVisit), in the order they were added.
  let editPointCmds = (ctx, fn) => {
    let server = ctx.source.server
    let name = String(Arguments.WORD.getResult(ctx, 'name'))
    let points = curaBenchPoints(server)
    let p = points.filter(q => q.name == name)[0]
    if (!p) {
      say(ctx, `No point named ${name}`)
      return 0
    }
    if (!p.cmds) p.cmds = []
    let result = fn(p)
    curaBenchSave(server, points)
    return result
  }
  let pointCmd = Commands.literal('cmd').then(Commands.argument('name', Arguments.WORD.create(event))
    .then(Commands.literal('add').then(Commands.argument('command', Arguments.GREEDY_STRING.create(event)).executes(ctx => editPointCmds(ctx, p => {
      let c = String(Arguments.GREEDY_STRING.getResult(ctx, 'command')).trim().replace(/^\//, '')
      p.cmds.push(c)
      say(ctx, `${p.name}: command ${p.cmds.length} = ${c}`)
      return p.cmds.length
    }))))
    .then(Commands.literal('list').executes(ctx => editPointCmds(ctx, p => {
      if (p.cmds.length == 0) say(ctx, `${p.name} has no commands`)
      else say(ctx, `${p.name}: ${p.cmds.length} command(s), run as you at the point:`)
      for (let i = 0; i < p.cmds.length; i++) ctx.source.sendSystemMessage(Text.of(`  ${i + 1}. ${p.cmds[i]}`))
      return p.cmds.length
    })))
    .then(Commands.literal('remove').then(Commands.argument('index', Arguments.INTEGER.create(event)).executes(ctx => editPointCmds(ctx, p => {
      let i = Number(Arguments.INTEGER.getResult(ctx, 'index'))
      if (i < 1 || i > p.cmds.length) {
        say(ctx, `${p.name} has no command ${i} (it has ${p.cmds.length})`)
        return 0
      }
      let removed = p.cmds.splice(i - 1, 1)[0]
      say(ctx, `${p.name}: removed ${removed}`)
      return 1
    }))))
    .then(Commands.literal('clear').executes(ctx => editPointCmds(ctx, p => {
      p.cmds = []
      say(ctx, `${p.name}: all commands removed`)
      return 1
    }))))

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
          p.cmds = points[i].cmds || [] // moving a point keeps its commands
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
      curaBenchVisit(ctx.source.server, String(player.username), p, false, player)
      return 1
    })))
    .then(Commands.literal('clear').executes(ctx => {
      curaBenchSave(ctx.source.server, [])
      say(ctx, 'All points removed')
      return 1
    }))
    .then(pointCmd)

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
