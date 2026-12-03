// Multiplayer stress-test logger (docs/stresstest-plan.md in the workspace, tools/stress/README.md).
// Dormant until an op runs /cura_stress start: the tick handler returns at once while no run is active.
//
// /cura_stress start [label] [seconds]   start a run (default label: date-time, default interval 10 s)
// /cura_stress mark <text>              start a new segment ("S1 B1.4 Scatter"), announced in chat
// /cura_stress stop                     finish the run
// /cura_stress status                   current run, last sample
// Players type "#lag ..." or "#bug ..." in chat: logged as events with their position and ping.
//
// Every tick: the last finished tick's time from MinecraftServer's 100-tick ring buffer (same as the
// RAM bench). Every interval: one sample with tick stats + the raw tick times, CPU and GC from the
// spark API, players (dimension, position, ping), and per dimension loaded/ticking chunks, entities,
// block-entity tickers and FTB Chunks force-loaded chunks. The logger's own cost is in `selfMs`.
//
// Output (server root): local/curastress/<label>/run.json (meta) and part-<boot>-<nnnn>.json, each
// holding up to CURA_STRESS_PART_SAMPLES samples and the events that happened during them. The open
// part is rewritten after every sample and event, so a crash loses at most one interval.
// local/curastress/active.json remembers the active run, so a server restart resumes it (new <boot>).
// tools/stress/analyze.py turns a run folder into CSV files and a per-segment summary.
//
// KubeJS's class filter blocks java.lang.* (Runtime, management beans), so heap usage isn't logged:
// use /spark health --memory at the Reference Checks. GC counts and times come from spark.

const CURA_STRESS_DIR = 'local/curastress'
const CURA_STRESS_PART_SAMPLES = 6
const CURA_STRESS_TOP_ENTITIES = 8

let curaStress = null

let CuraStressEntityType = Java.loadClass('net.minecraft.world.entity.EntityType')
let CuraStressResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey')
let CuraStressRegistries = Java.loadClass('net.minecraft.core.registries.Registries')

function curaStressSpark() {
  try {
    return Java.loadClass('me.lucko.spark.api.SparkProvider').get()
  } catch (e) {
    return null
  }
}

function curaStressFtbChunks() {
  try {
    let api = Java.loadClass('dev.ftb.mods.ftbchunks.api.FTBChunksAPI').api()
    return api.isManagerLoaded() ? api.getManager() : null
  } catch (e) {
    return null
  }
}

function curaStressRound(v, digits) {
  let f = Math.pow(10, digits)
  return Math.round(Number(v) * f) / f
}

function curaStressPad(n, len) {
  let s = String(n)
  while (s.length < len) s = '0' + s
  return s
}

function curaStressDefaultLabel() {
  let d = new Date()
  return `run-${d.getFullYear()}${curaStressPad(d.getMonth() + 1, 2)}${curaStressPad(d.getDate(), 2)}-${curaStressPad(d.getHours(), 2)}${curaStressPad(d.getMinutes(), 2)}`
}

function curaStressPercentile(sorted, q) {
  if (sorted.length == 0) return null
  let i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))
  return sorted[i]
}

function curaStressWrite(path, obj) {
  try {
    JsonIO.write(path, obj)
  } catch (e) {
    console.error(`[cura_stress] Could not write ${path}: ${e}`)
  }
}

function curaStressRunDir(S) {
  return `${CURA_STRESS_DIR}/${S.label}`
}

function curaStressWritePart(S) {
  curaStressWrite(`${curaStressRunDir(S)}/part-${S.boot}-${curaStressPad(S.part, 4)}.json`, {
    label: S.label,
    boot: S.boot,
    part: S.part,
    samples: S.partSamples,
    events: S.partEvents
  })
}

function curaStressWriteMeta(S) {
  curaStressWrite(`${curaStressRunDir(S)}/run.json`, S.meta)
}

function curaStressPlayerInfo(p) {
  let ping = null
  try {
    ping = Number(p.connection.latency())
  } catch (e) {}
  return {
    name: String(p.getGameProfile().getName()),
    dim: String(p.level.getDimension()),
    x: Math.round(p.getX()),
    y: Math.round(p.getY()),
    z: Math.round(p.getZ()),
    ping: ping
  }
}

function curaStressEvent(server, S, kind, text, player) {
  let ev = { t: Date.now(), kind: kind, text: String(text || ''), mark: S.mark }
  if (player) {
    let info = curaStressPlayerInfo(player)
    for (let k in info) ev[k] = info[k]
  }
  S.partEvents.push(ev)
  curaStressWritePart(S)
  console.info(`[cura_stress] event ${kind}${player ? ' ' + ev.name : ''}: ${ev.text}`)
}

// spark's GC totals are cumulative since JVM start; samples store the change since the last sample.
function curaStressGc(spark, S) {
  let out = {}
  if (!spark) return out
  try {
    // A Java map in Rhino: keys are properties (see curaStressDims)
    let gcs = spark.gc()
    let names = Object.keys(gcs)
    for (let i = 0; i < names.length; i++) {
      let name = String(names[i])
      let gc = gcs[names[i]]
      let count = Number(gc.totalCollections())
      let time = Number(gc.totalTime())
      let prev = S.gcPrev[name]
      if (prev) out[name] = { count: count - prev.count, ms: time - prev.ms }
      S.gcPrev[name] = { count: count, ms: time }
    }
  } catch (e) {}
  return out
}

function curaStressCpu(spark) {
  if (!spark) return { process: null, system: null }
  try {
    let W = Java.loadClass('me.lucko.spark.api.statistic.StatisticWindow$CpuUsage')
    return {
      process: curaStressRound(spark.cpuProcess().poll(W.SECONDS_10) * 100, 1),
      system: curaStressRound(spark.cpuSystem().poll(W.SECONDS_10) * 100, 1)
    }
  } catch (e) {
    return { process: null, system: null }
  }
}

function curaStressDims(server, entityTypes) {
  let dims = {}
  let ftb = curaStressFtbChunks()
  let levels = server.getAllLevels().iterator()
  while (levels.hasNext()) {
    let level = levels.next()
    // KubeJS turns level.dimension into a property (the id), so build the ResourceKey for FTB Chunks
    let dimId = level.getDimension()
    let key = CuraStressResourceKey.create(CuraStressRegistries.DIMENSION, dimId)
    let cs = level.getChunkSource()
    let d = {
      chunks: Number(cs.getLoadedChunksCount()),
      ticking: Number(cs.getTickingGenerated()),
      entities: 0,
      blockEntities: null,
      forceLoaded: null,
      vanillaForced: Number(level.getForcedChunks().size())
    }
    try {
      d.blockEntities = Number(level.blockEntityTickers.size())
    } catch (e) {}
    if (ftb) {
      try {
        // Rhino wraps Java maps as JS objects: map.size() would look up the key "size" (and on a
        // Long2ObjectMap throw a ClassCastException that a JS catch doesn't stop), so count the keys
        d.forceLoaded = Object.keys(ftb.getForceLoadedChunks(key)).length
      } catch (e) {}
    }
    let it = level.getAllEntities().iterator()
    while (it.hasNext()) {
      let e = it.next()
      d.entities++
      let id = String(CuraStressEntityType.getKey(e.getType()))
      entityTypes[id] = (entityTypes[id] || 0) + 1
    }
    dims[String(dimId)] = d
  }
  return dims
}

function curaStressSample(server, S, now) {
  let t0 = Date.now()
  let ticks = S.ticks
  S.ticks = []
  let sorted = ticks.slice().sort((a, b) => a - b)
  let sum = 0
  let over50 = 0
  let over100 = 0
  for (let i = 0; i < sorted.length; i++) {
    sum += sorted[i]
    if (sorted[i] > 50) over50++
    if (sorted[i] > 100) over100++
  }
  let seconds = (now - S.lastSampleAt) / 1000
  let spark = curaStressSpark()
  let entityTypes = {}
  let sample = {
    t: now,
    seconds: curaStressRound(seconds, 2),
    mark: S.mark,
    ticks: ticks.length,
    tps: seconds > 0 ? curaStressRound(ticks.length / seconds, 2) : null,
    msptAvg: sorted.length ? curaStressRound(sum / sorted.length, 2) : null,
    msptP50: curaStressPercentile(sorted, 0.5),
    msptP95: curaStressPercentile(sorted, 0.95),
    msptP99: curaStressPercentile(sorted, 0.99),
    msptMax: sorted.length ? sorted[sorted.length - 1] : null,
    over50ms: over50,
    over100ms: over100,
    cpu: curaStressCpu(spark),
    gc: curaStressGc(spark, S),
    players: [],
    dims: curaStressDims(server, entityTypes),
    topEntities: [],
    tickMs: ticks
  }
  let players = server.getPlayerList().getPlayers()
  for (let i = 0; i < players.size(); i++) {
    try {
      sample.players.push(curaStressPlayerInfo(players.get(i)))
    } catch (e) {
      sample.players.push({ name: '?', error: String(e) })
    }
  }
  let types = Object.keys(entityTypes).sort((a, b) => entityTypes[b] - entityTypes[a])
  for (let i = 0; i < types.length && i < CURA_STRESS_TOP_ENTITIES; i++) sample.topEntities.push([types[i], entityTypes[types[i]]])
  sample.selfMs = Date.now() - t0

  S.partSamples.push(sample)
  S.sampleCount++
  curaStressWritePart(S)
  if (S.partSamples.length >= CURA_STRESS_PART_SAMPLES) {
    S.part++
    S.partSamples = []
    S.partEvents = []
  }
  S.lastSample = sample
  S.lastSampleAt = now
  S.nextSampleAt = now + S.intervalMs
}

function curaStressBegin(server, label, intervalSec, resumed) {
  let now = Date.now()
  let S = {
    label: label,
    intervalMs: intervalSec * 1000,
    boot: now,
    part: 1,
    partSamples: [],
    partEvents: [],
    sampleCount: 0,
    ticks: [],
    lastTick: null,
    lastSampleAt: now,
    nextSampleAt: now + intervalSec * 1000,
    gcPrev: {},
    mark: resumed ? 'resumed' : 'start',
    lastSample: null,
    meta: null
  }
  let meta = null
  if (resumed) {
    // readString + JSON.parse gives plain JS objects (JsonIO.read returns Java maps and lists)
    try {
      meta = JSON.parse(String(JsonIO.readString(`${CURA_STRESS_DIR}/${label}/run.json`)))
    } catch (e) {}
  }
  if (!meta || !meta.boots) meta = { label: label, intervalSec: intervalSec, created: now, boots: [], stopped: null }
  meta.intervalSec = intervalSec
  meta.stopped = null
  meta.boots.push({ boot: now, resumed: resumed, motd: String(server.getMotd()) })
  S.meta = meta
  curaStress = S
  curaStressGc(curaStressSpark(), S) // prime the GC baseline
  curaStressWriteMeta(S)
  curaStressWrite(`${CURA_STRESS_DIR}/active.json`, { label: label, intervalSec: intervalSec })
  curaStressEvent(server, S, resumed ? 'resume' : 'start', label, null)
  console.info(`[cura_stress] ${resumed ? 'Resumed' : 'Started'} run ${label}, every ${intervalSec} s`)
}

// clearActive: false when the server shuts down mid-run, so the next start resumes the run.
function curaStressEnd(server, kind, clearActive) {
  let S = curaStress
  if (!S) return
  if (S.ticks.length > 0) curaStressSample(server, S, Date.now())
  curaStressEvent(server, S, kind, '', null)
  if (clearActive) {
    S.meta.stopped = Date.now()
    curaStressWrite(`${CURA_STRESS_DIR}/active.json`, { label: null })
  }
  curaStressWriteMeta(S)
  console.info(`[cura_stress] Run ${S.label}: ${kind}, ${S.sampleCount} samples this boot`)
  curaStress = null
}

function curaStressResume(server) {
  if (curaStress) return
  let active = null
  try {
    active = JsonIO.read(`${CURA_STRESS_DIR}/active.json`)
  } catch (e) {}
  if (active && active.label) curaStressBegin(server, String(active.label), Number(active.intervalSec) || 10, true)
}

ServerEvents.loaded(event => curaStressResume(event.server))

// /reload re-runs this script and drops the run state: pick the run up again. (At server start the
// tick count is still 0 and ServerEvents.loaded does it instead.)
try {
  let current = Java.loadClass('net.neoforged.neoforge.server.ServerLifecycleHooks').getCurrentServer()
  if (current && current.getTickCount() > 0) curaStressResume(current)
} catch (e) {
  console.warn(`[cura_stress] Could not resume after reload: ${e}`)
}

ServerEvents.unloaded(event => {
  curaStressEnd(event.server, 'server_stop', false)
})

ServerEvents.tick(event => {
  let S = curaStress
  if (!S) return
  let server = event.server
  // Same ring-buffer slot as the bench: (tickCount - 1) % 100 is the last finished tick whether
  // this runs at the start or the end of a tick.
  let tc = server.getTickCount()
  if (S.lastTick != null && tc != S.lastTick) {
    S.ticks.push(Math.round(Number(server.getTickTimesNanos()[(tc - 1) % 100]) / 10000) / 100)
  }
  S.lastTick = tc
  let now = Date.now()
  if (now >= S.nextSampleAt) {
    // A failing sample must not retry (and log) on every tick
    S.nextSampleAt = now + S.intervalMs
    try {
      curaStressSample(server, S, now)
    } catch (e) {
      console.error(`[cura_stress] Sample failed: ${e}`)
    }
  }
})

PlayerEvents.chat(event => {
  let S = curaStress
  if (!S) return
  let msg = String(event.message).trim()
  let m = msg.match(/^#(lag|bug)\b\s*(.*)$/i)
  if (!m) return
  let player = event.player
  curaStressEvent(event.server, S, m[1].toLowerCase(), m[2], player)
  event.server.runCommandSilent(`title ${player.getGameProfile().getName()} actionbar {"text":"[cura_stress] #${m[1].toLowerCase()} logged","color":"gray"}`)
})

ServerEvents.commandRegistry(event => {
  let { commands: Commands, arguments: Arguments } = event
  let say = (ctx, msg) => ctx.source.sendSystemMessage(Text.of(`[cura_stress] ${msg}`))

  let start = (ctx, label, seconds) => {
    let server = ctx.source.server
    if (curaStress) curaStressEnd(server, 'stop', true)
    let clean = String(label).replace(/[^A-Za-z0-9_.-]/g, '_')
    curaStressBegin(server, clean, Math.max(1, seconds), false)
    say(ctx, `Started run ${clean}, sampling every ${Math.max(1, seconds)} s into ${CURA_STRESS_DIR}/${clean}/`)
    return 1
  }

  event.register(
    Commands.literal('cura_stress')
      .requires(src => src.hasPermission(2))
      .then(Commands.literal('start')
        .executes(ctx => start(ctx, curaStressDefaultLabel(), 10))
        .then(Commands.argument('label', Arguments.WORD.create(event))
          .executes(ctx => start(ctx, Arguments.WORD.getResult(ctx, 'label'), 10))
          .then(Commands.argument('seconds', Arguments.INTEGER.create(event))
            .executes(ctx => start(ctx, Arguments.WORD.getResult(ctx, 'label'), Number(Arguments.INTEGER.getResult(ctx, 'seconds')))))))
      .then(Commands.literal('stop').executes(ctx => {
        if (!curaStress) {
          say(ctx, 'No run active')
          return 0
        }
        let label = curaStress.label
        curaStressEnd(ctx.source.server, 'stop', true)
        say(ctx, `Stopped run ${label}`)
        return 1
      }))
      .then(Commands.literal('mark').then(Commands.argument('text', Arguments.GREEDY_STRING.create(event)).executes(ctx => {
        let S = curaStress
        if (!S) {
          say(ctx, 'No run active: /cura_stress start <label> first')
          return 0
        }
        let server = ctx.source.server
        let text = String(Arguments.GREEDY_STRING.getResult(ctx, 'text')).trim()
        S.mark = text
        curaStressEvent(server, S, 'mark', text, null)
        server.runCommandSilent(`tellraw @a {"text":"[MARK] ${text.replace(/["\\]/g, '')}","color":"gold"}`)
        return 1
      })))
      .then(Commands.literal('status').executes(ctx => {
        let S = curaStress
        if (!S) {
          say(ctx, 'No run active')
          return 0
        }
        say(ctx, `Run ${S.label}, segment "${S.mark}", ${S.sampleCount} samples since boot, part ${S.part}`)
        let L = S.lastSample
        if (L) {
          let ents = 0
          let chunks = 0
          for (let k in L.dims) {
            ents += L.dims[k].entities
            chunks += L.dims[k].chunks
          }
          ctx.source.sendSystemMessage(Text.of(`  last: TPS ${L.tps}, MSPT avg ${L.msptAvg} / p95 ${L.msptP95} / max ${L.msptMax}, ${L.players.length} players, ${chunks} chunks, ${ents} entities, CPU ${L.cpu.process}%, logger ${L.selfMs} ms`))
        }
        return 1
      }))
  )
})
