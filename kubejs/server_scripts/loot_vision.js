// Vision potions, server side (table in startup_scripts/vision_potions.js, global.CURA_VISION).
//
// 1. Recipes, generated into KubeJS's virtual datapack:
//    - one Apothic infusion per attuned resource (data/kubejs/recipe/attuned/)
//    - one Placebo brewing mix per potion step (data/kubejs/brewing_mixes/). Placebo adds
//      them to the server's and the client's brewing registry, so they work in the brewing
//      stand and show up in JEI.
//
// 2. Loot Vision: every 2 seconds, for each player with the effect, collect the unlooted
//    containers in the loaded chunks around them and send their positions to the client
//    (client_scripts/vision_potions.js draws the outlines).
//    - Lootr containers (chests, barrels, trapped chests, shulkers, ...) count until this
//      player has opened them, since Lootr gives every player their own loot.
//    - Other containers count while they still have a loot table (a vanilla generated chest
//      or barrel that nobody has opened yet).
//    Lootr chest minecarts are entities and aren't included.

ServerEvents.generateData('after_mods', event => {
  let v = global.CURA_VISION
  let ingredient = s => s.charAt(0) == '#' ? { tag: s.substring(1) } : { item: s }
  let attuned = r => `kubejs:attuned_${r.key}`

  // Apothic infusion: plain resource -> attuned resource. The Eterna requirement is also the
  // level cost (Apothic charges max(3, ceil(eterna)) for infusions).
  for (let r of v.attuned) {
    event.json(`kubejs:recipe/attuned/${r.key}`, {
      type: 'apothic_enchanting:infusion',
      input: ingredient(r.input),
      requirements: { eterna: r.cost, quanta: v.quanta, arcana: v.arcana },
      result: { id: attuned(r), count: 1 }
    })
  }

  // Placebo brewing mixes
  let mix = (name, from, ing, to) => event.json(`kubejs:brewing_mixes/${name}`, {
    mix_type: 'potion', from: from, ingredient: { item: ing }, to: to
  })
  let vision = `kubejs:${v.vision.id}`
  let extender = attuned(v.extender)
  mix(v.vision.id, 'minecraft:awkward', attuned(v.vision.res), vision)
  let steps = v.base.map(p => ({ id: p.id, res: p.res }))
  for (let o of v.ores) steps.push({ id: `${o.id}_vision`, res: o.res })
  for (let s of steps) {
    mix(s.id, vision, attuned(s.res), `kubejs:${s.id}`)
    mix(`long_${s.id}`, `kubejs:${s.id}`, extender, `kubejs:long_${s.id}`)
  }
})

let CURA_LOOT_VISION_CHUNK_RADIUS = 4 // 9x9 chunks
let CURA_LOOT_VISION_Y_RANGE = 64
let CURA_LOOT_VISION_MAX = 256
let curaLootVisionWarned = false

function curaLootVisionHasEffect(player) {
  let it = player.getActiveEffects().iterator()
  while (it.hasNext()) {
    let key = it.next().getEffect().unwrapKey()
    if (key.isPresent() && String(key.get().location()) == 'kubejs:loot_vision') return true
  }
  return false
}

function curaLootVisionUnlooted(be, uuid) {
  if (typeof be.getActualOpeners === 'function') {
    let openers = be.getActualOpeners()
    return openers == null || !openers.contains(uuid)
  }
  if (typeof be.getLootTable === 'function') {
    return be.getLootTable() != null
  }
  return false
}

PlayerEvents.tick(event => {
  let player = event.player
  if (player.tickCount % 40 != 0) return
  if (!curaLootVisionHasEffect(player)) return

  let level = player.level // a property in KubeJS, not level()
  let source = level.getChunkSource()
  // getUUID() isn't reachable from scripts; the profile id is the same UUID Lootr stores
  let uuid = player.getGameProfile().getId()
  let py = Math.floor(player.getY())
  let pcx = Math.floor(player.getX()) >> 4
  let pcz = Math.floor(player.getZ()) >> 4
  let found = []

  for (let dx = -CURA_LOOT_VISION_CHUNK_RADIUS; dx <= CURA_LOOT_VISION_CHUNK_RADIUS; dx++) {
    for (let dz = -CURA_LOOT_VISION_CHUNK_RADIUS; dz <= CURA_LOOT_VISION_CHUNK_RADIUS; dz++) {
      let chunk = source.getChunkNow(pcx + dx, pcz + dz)
      if (chunk == null) continue
      let it = chunk.getBlockEntities().values().iterator()
      while (it.hasNext() && found.length < CURA_LOOT_VISION_MAX) {
        let be = it.next()
        let pos = be.getBlockPos()
        if (Math.abs(pos.getY() - py) > CURA_LOOT_VISION_Y_RANGE) continue
        try {
          if (curaLootVisionUnlooted(be, uuid)) found.push(`${pos.getX()},${pos.getY()},${pos.getZ()}`)
        } catch (e) {
          if (!curaLootVisionWarned) {
            curaLootVisionWarned = true
            console.warn(`[loot vision] skipped ${be}: ${e}`)
          }
        }
      }
    }
  }

  player.sendData('cura_loot_vision', { p: found.join(';') })
})
