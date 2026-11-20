// priority: 100
// All recipe removals in one place, so it's easy to see what the pack disables.
// Higher priority loads first; additions in other files can then re-add replacements.
// Apply changes in-game with /reload.

ServerEvents.recipes(event => {
  // event.remove({ output: 'minecraft:hopper' })           // by result
  // event.remove({ id: 'mekanism:enrichment_chamber' })    // by recipe id (F3+H shows ids in JEI)
  // event.remove({ mod: 'cyclic', type: 'minecraft:crafting_shaped', output: 'cyclic:example' })
})
