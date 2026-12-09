// Quest-book icon items (registered in startup_scripts/main.js): keep them out of JEI.
RecipeViewerEvents.removeEntries('item', event => {
  event.remove('kubejs:curator_ticket')
  event.remove('kubejs:curator_terminal')
  event.remove('kubejs:ponder_ore_processing')
  event.remove('kubejs:ponder_fission_reactor')
  event.remove('kubejs:ponder_evaporation_plant')
  event.remove('kubejs:ponder_fusion_reactor')
  event.remove('kubejs:ponder_boiler')
  event.remove('kubejs:ponder_industrial_turbine')
  event.remove('kubejs:ponder_sps')
  event.remove('kubejs:ponder_data_center')
  event.remove('kubejs:ponder_menril')
  event.remove('kubejs:ponder_pressure_chamber')
  event.remove('kubejs:ponder_id_storage')
  event.remove('kubejs:ponder_curatio')
  for (let i = 1; i <= 6; i++) {
    event.remove(`kubejs:chapter_${i}`)
  }
  // Disabled items (recipe removed in server_scripts/recipes/mods/mekanism.js).
  event.remove('mekmm:large_wind_generator')
})

ItemEvents.modifyTooltips(event => {
  event.add('kubejs:curator_ticket', [Text.gray('Quest-shop currency. Check your balance with /tickets')])
  event.add('kubejs:curator_terminal', [Text.gray('Spend Curator Tickets in the Shop chapter')])
})
