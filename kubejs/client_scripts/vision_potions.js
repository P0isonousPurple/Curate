// Outlines for the vision potions (table and effects in startup_scripts/vision_potions.js,
// shared as global.CURA_VISION). Drawn with KubeJS's highlight renderer
// (ClientEvents.highlight, fires every client tick): coloured outlines that show through
// walls, only on this client.
//
// A <Material> Vision shows c:ores/<material>; several can be active at once. The client scans the chunk sections around the player for
// the targeted blocks, one section per tick (sections without them are skipped through their
// palette), and colours each ore by its material. A full pass takes a few seconds; ores found
// mid-pass show up immediately, and mined ores disappear on the next tick.
// Loot Vision: the client can't see loot tables, so server_scripts/loot_vision.js sends the
// positions of unlooted containers on channel "cura_loot_vision" every 2 seconds.
//
// Rhino notes: BlockState.is(TagKey) is ambiguous (is(HolderSet) also matches), so blocks are
// checked against Java sets/maps built from the tags instead.

let CuraVisionRL = Java.loadClass('net.minecraft.resources.ResourceLocation')
let CuraVisionTagKey = Java.loadClass('net.minecraft.tags.TagKey')
let CuraVisionRegistries = Java.loadClass('net.minecraft.core.registries.Registries')
let CuraVisionBlockPos = Java.loadClass('net.minecraft.core.BlockPos')
let CuraVisionBuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
let CuraVisionHashSet = Java.loadClass('java.util.HashSet')
let CuraVisionHashMap = Java.loadClass('java.util.HashMap')

let CURA_VISION_CHUNK_RADIUS = 2 // chunks around the player (5x5)
let CURA_VISION_SECTION_RADIUS = 1 // 16-block sections above/below the player's
let CURA_VISION_MAX_ORES = 600
let CURA_VISION_LOOT_COLOR = 0xFFB020
let CURA_VISION_DEFAULT_COLOR = 0xFFFFFF // ores without an entry in the table

let curaVision = {
  level: null,
  target: '', // which ore effects the current scan is for ('' = none)
  ores: {}, // "x,y,z" -> { pos, color }
  oreCount: 0,
  queue: [], // sections still to scan in this pass: [cx, sy, cz]
  seen: {}, // ores found in this pass
  loot: {}, // "x,y,z" -> BlockPos
  targetBlocks: new CuraVisionHashSet(), // Blocks the current effects look for
  blockColors: new CuraVisionHashMap() // Block -> outline colour
}

function curaVisionBlockTag(id) {
  let tag = CuraVisionTagKey.create(CuraVisionRegistries.BLOCK, CuraVisionRL.parse(id))
  return CuraVisionBuiltInRegistries.BLOCK.getTagOrEmpty(tag)
}

// active vision effects as { loot, materials: { <ore id>: true }, key }
function curaVisionActive(player) {
  let active = { loot: false, materials: {}, key: '' }
  let keys = []
  let it = player.getActiveEffects().iterator()
  while (it.hasNext()) {
    let k = it.next().getEffect().unwrapKey()
    if (!k.isPresent()) continue
    let loc = k.get().location()
    if (String(loc.getNamespace()) != 'kubejs') continue
    let path = String(loc.getPath())
    if (path == 'loot_vision') active.loot = true
    else if (path.length > 7 && path.substring(path.length - 7) == '_vision') {
      active.materials[path.substring(0, path.length - 7)] = true
      keys.push(path)
    }
  }
  keys.sort()
  active.key = keys.join(',')
  return active
}

// Rebuilds the target block set and the block colours (tags can change on reload).
function curaVisionRebuildTargets(active) {
  let colors = new CuraVisionHashMap()
  let targets = new CuraVisionHashSet()
  for (let o of global.CURA_VISION.ores) {
    let wanted = active.materials[o.id] === true
    let it = curaVisionBlockTag(`c:ores/${o.id}`).iterator()
    while (it.hasNext()) {
      let block = it.next().value()
      if (!colors.containsKey(block)) colors.put(block, o.color)
      if (wanted) targets.add(block)
    }
  }
  curaVision.blockColors = colors
  curaVision.targetBlocks = targets
}

function curaVisionIsTarget(state) {
  return curaVision.targetBlocks.contains(state.getBlock())
}

function curaVisionColor(state) {
  let c = curaVision.blockColors.get(state.getBlock())
  return c == null ? CURA_VISION_DEFAULT_COLOR : c
}

function curaVisionResetOres() {
  curaVision.ores = {}
  curaVision.oreCount = 0
  curaVision.queue = []
  curaVision.seen = {}
}

function curaVisionQueuePass(player, level, active) {
  let pcx = Math.floor(player.getX()) >> 4
  let pcz = Math.floor(player.getZ()) >> 4
  let psy = Math.floor(player.getY()) >> 4
  let minSy = level.getMinSection()
  let maxSy = level.getMaxSection() - 1
  // nearest sections first, so a fresh potion lights up the area around the player quickly
  let list = []
  for (let dx = -CURA_VISION_CHUNK_RADIUS; dx <= CURA_VISION_CHUNK_RADIUS; dx++) {
    for (let dz = -CURA_VISION_CHUNK_RADIUS; dz <= CURA_VISION_CHUNK_RADIUS; dz++) {
      for (let dy = -CURA_VISION_SECTION_RADIUS; dy <= CURA_VISION_SECTION_RADIUS; dy++) {
        let sy = psy + dy
        if (sy < minSy || sy > maxSy) continue
        list.push([pcx + dx, sy, pcz + dz, dx * dx + dz * dz + dy * dy])
      }
    }
  }
  list.sort((a, b) => a[3] - b[3])
  curaVisionRebuildTargets(active)
  curaVision.queue = list
  curaVision.seen = {}
}

// Scans queued sections until one with targeted ores has been read (others cost almost nothing).
function curaVisionScanStep(player, level, active) {
  if (curaVision.queue.length == 0) {
    // pass finished: drop ores that weren't seen again (out of range now)
    for (let key in curaVision.ores) {
      if (!curaVision.seen[key]) {
        delete curaVision.ores[key]
        curaVision.oreCount--
      }
    }
    curaVisionQueuePass(player, level, active)
  }
  let checked = 0
  while (curaVision.queue.length > 0 && checked < 16) {
    checked++
    let s = curaVision.queue.shift()
    let chunk = level.getChunkSource().getChunkNow(s[0], s[2])
    if (chunk == null) continue
    let sections = chunk.getSections()
    let idx = level.getSectionIndexFromSectionY(s[1])
    if (idx < 0 || idx >= sections.length) continue
    let section = sections[idx]
    if (section.hasOnlyAir()) continue
    if (!section.maybeHas(st => curaVisionIsTarget(st))) continue
    let bx = s[0] << 4
    let by = s[1] << 4
    let bz = s[2] << 4
    for (let y = 0; y < 16; y++) {
      for (let z = 0; z < 16; z++) {
        for (let x = 0; x < 16; x++) {
          let state = section.getBlockState(x, y, z)
          if (!curaVisionIsTarget(state)) continue
          let key = `${bx + x},${by + y},${bz + z}`
          curaVision.seen[key] = true
          if (curaVision.ores[key] || curaVision.oreCount >= CURA_VISION_MAX_ORES) continue
          curaVision.ores[key] = { pos: new CuraVisionBlockPos(bx + x, by + y, bz + z), color: curaVisionColor(state) }
          curaVision.oreCount++
        }
      }
    }
    return // one section with ores per tick
  }
}

ClientEvents.highlight(event => {
  let player = Client.player
  let level = Client.level
  if (player == null || level == null) return
  if (curaVision.level !== level) {
    curaVision.level = level
    curaVision.target = ''
    curaVisionResetOres()
    curaVision.loot = {}
  }

  let active = curaVisionActive(player)

  if (active.key != curaVision.target) {
    // a vision effect started or ended: start a fresh scan for the new set of ores
    curaVision.target = active.key
    curaVisionResetOres()
  }
  if (active.key != '') {
    curaVisionScanStep(player, level, active)
    for (let key in curaVision.ores) {
      let h = curaVision.ores[key]
      if (!curaVisionIsTarget(level.getBlockState(h.pos))) {
        delete curaVision.ores[key]
        curaVision.oreCount--
        continue
      }
      event.addBlock(h.pos, h.color)
    }
  }

  if (active.loot) {
    // addBlock skips air, so a broken container just stops drawing until the next update
    for (let key in curaVision.loot) {
      event.addBlock(curaVision.loot[key], CURA_VISION_LOOT_COLOR)
    }
  } else {
    curaVision.loot = {}
  }
})

NetworkEvents.dataReceived('cura_loot_vision', event => {
  let loot = {}
  let data = String(event.data.getString('p'))
  if (data.length > 0) {
    let entries = data.split(';')
    for (let i = 0; i < entries.length; i++) {
      let c = entries[i].split(',')
      loot[entries[i]] = new CuraVisionBlockPos(parseInt(c[0]), parseInt(c[1]), parseInt(c[2]))
    }
  }
  curaVision.loot = loot
})

// Names for every vision effect and potion, from the shared table.
ClientEvents.lang('en_us', event => {
  let v = global.CURA_VISION
  for (let r of v.attuned) event.add(`item.kubejs.attuned_${r.key}`, `Attuned ${r.name}`)
  // the effectless base potion is named like the Awkward Potion ("Vision Potion")
  let base = v.vision.name.replace(/ Potion$/, '')
  event.add(`item.minecraft.potion.effect.${v.vision.id}`, v.vision.name)
  event.add(`item.minecraft.splash_potion.effect.${v.vision.id}`, `Splash ${v.vision.name}`)
  event.add(`item.minecraft.lingering_potion.effect.${v.vision.id}`, `Lingering ${v.vision.name}`)
  event.add(`item.minecraft.tipped_arrow.effect.${v.vision.id}`, `${base} Tipped Arrow`)
  let entries = v.base.map(p => ({ id: p.id, name: p.name }))
  for (let o of v.ores) entries.push({ id: `${o.id}_vision`, name: `${o.name} Vision` })
  for (let e of entries) {
    event.add(`effect.kubejs.${e.id}`, e.name)
    for (let pre of ['', 'long_']) {
      event.add(`item.minecraft.potion.effect.${pre}${e.id}`, `Potion of ${e.name}`)
      event.add(`item.minecraft.splash_potion.effect.${pre}${e.id}`, `Splash Potion of ${e.name}`)
      event.add(`item.minecraft.lingering_potion.effect.${pre}${e.id}`, `Lingering Potion of ${e.name}`)
      event.add(`item.minecraft.tipped_arrow.effect.${pre}${e.id}`, `Arrow of ${e.name}`)
    }
  }
})
