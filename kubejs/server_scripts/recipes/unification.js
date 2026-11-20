// priority: 90
// Material unification is handled by Almost Unified (config/almostunified/), with
// AllTheOres as the preferred variant. It rewrites recipe inputs/outputs and loot,
// and hides the non-preferred duplicates in JEI. Duplicate ore worldgen from
// Mekanism, Create and Extreme Reactors is disabled in kubejs/data/*/neoforge/biome_modifier/.
// Use this file only for fixes Almost Unified can't do on its own.

ServerEvents.recipes(event => {
  // event.replaceInput({ mod: 'mekanism' }, 'minecraft:iron_ingot', '#c:ingots/iron')
  // event.replaceOutput({}, 'othermod:copper_ingot', 'minecraft:copper_ingot')
})
