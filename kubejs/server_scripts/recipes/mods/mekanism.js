// Mekanism machine recipes (typed helpers from the KubeJS Mekanism addon).

ServerEvents.recipes(event => {
  const mek = event.recipes.mekanism
  // mek.crushing('4x minecraft:blaze_powder', 'minecraft:blaze_rod')
  // mek.enriching('2x minecraft:redstone', '#c:ores/redstone')

  // Mekanism: More Machine's Large Wind Generator makes 2.25M-3.75M J/t (0.9-1.5M FE/t) with no fuel from one
  // Ultimate-tier block, and its model is huge. Disabled: no recipe, hidden in JEI (client_scripts/main.js).
  event.remove({ output: 'mekmm:large_wind_generator' })

  // Evolved Mekanism alloys only took 20 mB infuse (a quarter of an enriched item) each, far cheaper than the
  // Mekanism Extras alloy of the same tier (Radiance 40, Thermonuclear 120, Shining 160, Spectrum 200).
  // Raise them to the Extras scale. Subatomic (Nucleosynthesizer, 25 mB antimatter) is already expensive.
  let evolvedAlloys = [
    // [alloy, input alloy tag, infuse type tag, amount]
    ['hypercharged', 'mekanism:alloys/atomic', 'evolvedmekanism:uranium', 80],
    ['singular', 'evolvedmekanism:alloys/subatomic', 'evolvedmekanism:better_gold', 160],
    ['exoversal', 'evolvedmekanism:alloys/singular', 'evolvedmekanism:plaslitherite', 200]
  ]
  evolvedAlloys.forEach(a => {
    event.remove({ id: `evolvedmekanism:metallurgic_infusing/alloy/${a[0]}` })
    event.custom({
      type: 'mekanism:metallurgic_infusing',
      item_input: { count: 1, tag: a[1] },
      chemical_input: { amount: a[3], tag: a[2] },
      output: { count: 1, id: `evolvedmekanism:alloy_${a[0]}` },
      per_tick_usage: false
    }).id(`kubejs:mekanism/evolved_alloy_${a[0]}`)
  })

  // Mekanism: More Machine's Planting Station grows Mystical Agriculture seeds without farmland. The seed is never
  // consumed, and stock recipes gave 5/4/3/2/1 essence (tier 1-5) for 1 mB/t Nutrient Solution. With 24 Speed
  // upgrades and factory tiers that was a mid-game flood of every resource. Nerfed: always 1 essence, and the
  // solution cost scales with the crop tier.
  // Side effect of the cost: a machine holds 210 mB of solution per slot (factory: 210 x processes) and stalls when
  // one tick's draw is larger than that. Draw per tick = cost x 50^(2*speed/24 - chemical/8) with Cura Mek
  // Upgrades, so higher tiers cap how far Speed upgrades help unless Chemical upgrades offset them.
  let maTierCost = { 1: 5, 2: 10, 3: 20, 4: 40, 5: 80 }
  let maCropsByTier = {
    1: [
      'air', 'deepslate', 'dirt', 'earth', 'fire', 'ice', 'inferium', 'stone', 'water', 'wood'
    ],
    2: [
      'aluminum', 'amethyst', 'apatite', 'armadillo', 'basalt', 'chicken', 'coal', 'coral', 'cow', 'dye', 'fish',
      'grains_of_infinity', 'honey', 'limestone', 'marble', 'menril', 'mystical_flower', 'nature', 'nether', 'pig',
      'rubber', 'saltpeter', 'sheep', 'silicon', 'slime', 'squid', 'sulfur', 'turtle'
    ],
    3: [
      'amethyst_bronze', 'aquamarine', 'basalz', 'blitz', 'blizz', 'brass', 'bronze', 'certus_quartz',
      'conductive_alloy', 'copper', 'copper_alloy', 'creeper', 'glowstone', 'graphite', 'iron', 'ironwood', 'lead',
      'manasteel', 'nether_quartz', 'obsidian', 'phantom', 'pig_iron', 'prismarine', 'quartz_enriched_iron', 'rabbit',
      'redstone', 'redstone_alloy', 'sculk', 'silver', 'skeleton', 'sky_stone', 'slimesteel', 'spider', 'steeleaf',
      'tin', 'zinc', 'zombie'
    ],
    4: [
      'blaze', 'blazing_crystal', 'breeze', 'cobalt', 'compressed_iron', 'constantan', 'dark_steel', 'electrum',
      'elementium', 'end', 'enderman', 'energetic_alloy', 'energized_steel', 'experience', 'fiery_ingot', 'fluix',
      'fluorite', 'flux_infused_ingot', 'ghast', 'gold', 'hop_graphite', 'invar', 'knightmetal', 'lapis_lazuli',
      'lumium', 'nickel', 'osmium', 'peridot', 'pulsating_alloy', 'refined_glowstone', 'refined_obsidian',
      'rose_gold', 'ruby', 'sapphire', 'signalum', 'soularium', 'soulium', 'starmetal', 'steel', 'uranium'
    ],
    5: [
      'cyanite', 'diamond', 'draconium', 'emerald', 'end_steel', 'enderium', 'flux_infused_gem', 'hepatizon',
      'iridium', 'manyullyn', 'netherite', 'niotic_crystal', 'platinum', 'queens_slime', 'rock_crystal',
      'spirited_crystal', 'terrasteel', 'uraninite', 'vibrant_alloy', 'wither_skeleton', 'yellorium'
    ]
  }
  if (Platform.isLoaded('mysticalagriculture')) {
    event.remove({ id: /^mekmm:compat\/mysticalagriculture\// })
    Object.keys(maCropsByTier).forEach(tier => {
      let cost = maTierCost[tier]
      maCropsByTier[tier].forEach(crop => {
        event.custom({
          type: 'mekmm:planting',
          item_input: { count: 1, item: `mysticalagriculture:${crop}_seeds` },
          chemical_input: { amount: cost, chemical: 'mekmm:nutrient_solution' },
          main_output: { count: 1, id: `mysticalagriculture:${crop}_essence` },
          per_tick_usage: true
        }).id(`kubejs:mekmm/planting/${crop}`)
      })
    })
  }
})
