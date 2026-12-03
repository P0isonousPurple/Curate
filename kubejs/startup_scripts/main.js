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
  ponder_sps: 'common',
  ponder_data_center: 'common',
  ponder_menril: 'common',
  ponder_pressure_chamber: 'common',
  ponder_id_storage: 'common',
  ponder_curatio: 'common'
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
// Recipes: server_scripts/recipes/curatio.js.
const CURATIO_INGOTS = 8
// Tiers made by Create sequenced assembly need a transitional item (kubejs:incomplete_curatio_<n>).
// They reuse the finished ingot's texture until they get their own art.
const CURATIO_SEQUENCED = [1, 2]

StartupEvents.registry('item', event => {
  for (let i = 1; i <= CURATIO_INGOTS; i++) {
    event.create(`curatio_${i}`)
  }
  for (let i of CURATIO_SEQUENCED) {
    event.create(`incomplete_curatio_${i}`, 'create:sequenced_assembly').texture(`kubejs:item/curatio_${i}`)
  }
  // Curatio II ingredient: Attuned Gold Ingot infused again in the Apothic enchanting table.
  // Gold-ingot model + glint, like the attuned items (startup_scripts/vision_potions.js).
  event.create('infused_gold_ingot')
    .rarity('rare')
    .component('minecraft:enchantment_glint_override', true)
    .modelGenerator(m => m.parent('minecraft:item/gold_ingot'))
})

// Blocks of Curatio I-VIII (9 ingots <-> 1 block, server_scripts/recipes/curatio.js). Stats copy the
// gold block. Textures: kubejs/assets/kubejs/textures/block/curatio_block_<n>.png, made by
// tools/curatio_blocks.py (vanilla gold block recoloured onto the ingot palette).
StartupEvents.registry('block', event => {
  for (let i = 1; i <= CURATIO_INGOTS; i++) {
    event.create(`curatio_block_${i}`)
      .soundType('metal')
      .mapColor('gold')
      .hardness(3)
      .resistance(6)
      .requiresTool(true)
      .tagBlock('minecraft:mineable/pickaxe')
      .tagBlock('minecraft:needs_iron_tool')
      .tagBoth('c:storage_blocks')
      .tagBoth(`c:storage_blocks/curatio_${i}`)
      .tagBlock('minecraft:beacon_base_blocks')
  }
})
