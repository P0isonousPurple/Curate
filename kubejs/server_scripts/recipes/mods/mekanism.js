// Mekanism machine recipes (typed helpers from the KubeJS Mekanism addon).

ServerEvents.recipes(event => {
  const mek = event.recipes.mekanism
  // mek.crushing('4x minecraft:blaze_powder', 'minecraft:blaze_rod')
  // mek.enriching('2x minecraft:redstone', '#c:ores/redstone')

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
})
