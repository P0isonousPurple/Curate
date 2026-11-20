// Icon-only items for the quest book. They have no recipes and are hidden from the
// creative tabs and JEI (client_scripts/main.js); FTB Quests uses them as icons.
// Curator Tickets themselves stay a virtual balance (server_scripts/shop/tickets.js).
// Textures: kubejs/assets/kubejs/textures/item/<name>.png, names in assets/kubejs/lang.
// chapter_1..chapter_6 are the chapter icons (source art: chapter_<n>.png in the repo root).
const CURA_ICON_ITEMS = {
  curator_ticket: 'uncommon',
  curator_terminal: 'rare',
  chapter_1: 'common',
  chapter_2: 'common',
  chapter_3: 'common',
  chapter_4: 'common',
  chapter_5: 'common',
  chapter_6: 'common',
  // Ponder index entries (client_scripts/ponder/tags.js): one per scene group instead of every machine.
  // Models in assets/kubejs/models/item/ reuse the Mekanism block models.
  ponder_ore_processing: 'common',
  ponder_fission_reactor: 'common',
  ponder_evaporation_plant: 'common',
  ponder_fusion_reactor: 'common',
  ponder_boiler: 'common',
  ponder_industrial_turbine: 'common',
  ponder_sps: 'common'
}

StartupEvents.registry('item', event => {
  for (let name in CURA_ICON_ITEMS) {
    event.create(name).maxStackSize(1).rarity(CURA_ICON_ITEMS[name])
  }
})

StartupEvents.modifyCreativeTab('kubejs:tab', event => {
  for (let name in CURA_ICON_ITEMS) {
    event.remove(`kubejs:${name}`)
  }
})

// Curatio ingots: eight tiered crafting materials (normal items, visible in the creative
// tab and JEI). Textures: kubejs/assets/kubejs/textures/item/curatio_<n>.png, downscaled
// 1:10 from the 160x160 source art in textures/items/. Names are in assets/kubejs/lang.
const CURATIO_INGOTS = 8

StartupEvents.registry('item', event => {
  for (let i = 1; i <= CURATIO_INGOTS; i++) {
    event.create(`curatio_${i}`)
  }
})
