// Vision potions. The effects do nothing by themselves; the outlines are drawn by
// client_scripts/vision_potions.js (ore scan on the client) and, for Loot Vision, from the
// positions server_scripts/loot_vision.js sends.
//   Vision Potion      - effectless ingredient potion (like the Awkward Potion), the base
//                        for all of the others
//   <Material> Vision  - outlines c:ores/<material> (one per entry in `ores` below)
//   Loot Vision        - unlooted Lootr containers / generated containers with a loot table
//
// Every brewing ingredient is an *attuned* resource (kubejs:attuned_<key>): the plain
// resource infused in an Apothic enchanting table (Eterna >= cost, Quanta >= 40, Arcana >= 0).
// Apothic charges max(3, Eterna requirement) levels for an infusion, so the Eterna
// requirement *is* the level cost: 30 / 45 / 60 / 80 / 100 by rarity. (There's no separate
// cost field in the recipe, so with Eterna >= 30 nothing can cost fewer than 30 levels.)
// Attuned items reuse the resource's own model with an enchantment glint.
//
// Brewing (effect potions 3:00, + Attuned Redstone -> 8:00 "long_" variant):
//   Awkward Potion + Attuned Gold Ingot -> Vision Potion
//   Vision Potion  + Attuned Amethyst Shard -> Loot Vision
//   Vision Potion  + Attuned <resource> -> <Material> Vision
// Splash, lingering and tipped arrows come from the vanilla container mixes.
// The brewing mixes (Placebo datapack mixes) and the infusion recipes are generated in
// server_scripts/loot_vision.js (ServerEvents.generateData). Placebo applies mixes to the
// server's and the client's brewing registry, which JEI's vanilla brewing category needs;
// NeoForge's RegisterBrewingRecipesEvent only reached the server registry.
//
// This table is shared with the client and server scripts through `global`. Items, recipes,
// names, icons and outline colours all come from it.
// Adding an ore: add an entry (id = the X of c:ores/X) with its attuned resource, then run
// `py -I tools/gen_vision_icons.py` for its effect icon. Attuned keys must be unique.

// attuned resource: key -> kubejs:attuned_<key>, name -> "Attuned <name>", model = the
// resource's model (parent of the attuned item's model), input = what gets infused
// ('#tag' or item id), cost = Eterna requirement = level cost
function curaAttuned(key, name, model, input, cost) {
  return { key: key, name: name, model: model, input: input, cost: cost }
}

global.CURA_VISION = {
  short: 3600, // 3:00
  long: 9600, // 8:00
  quanta: 40, // infusion requirements besides Eterna (= cost)
  arcana: 0,
  // duration extender (the Redstone of these potions)
  extender: curaAttuned('redstone', 'Redstone', 'minecraft:item/redstone', 'minecraft:redstone', 30),
  // the effectless base potion: Awkward Potion + attuned resource
  vision: { id: 'vision', name: 'Vision Potion', res: curaAttuned('gold_ingot', 'Gold Ingot', 'minecraft:item/gold_ingot', 'minecraft:gold_ingot', 30) },
  // effect potions brewed from the Vision Potion that aren't ores
  base: [
    { id: 'loot_vision', name: 'Loot Vision', color: 0xFFB020, res: curaAttuned('amethyst_shard', 'Amethyst Shard', 'minecraft:item/amethyst_shard', 'minecraft:amethyst_shard', 45) }
  ],
  ores: [
    // vanilla
    { id: 'coal', name: 'Coal', color: 0x707070, res: curaAttuned('coal', 'Coal', 'minecraft:item/coal', 'minecraft:coal', 30) },
    { id: 'iron', name: 'Iron', color: 0xD8AF93, res: curaAttuned('raw_iron', 'Raw Iron', 'minecraft:item/raw_iron', '#c:raw_materials/iron', 30) },
    { id: 'copper', name: 'Copper', color: 0xE0734C, res: curaAttuned('raw_copper', 'Raw Copper', 'minecraft:item/raw_copper', '#c:raw_materials/copper', 30) },
    { id: 'gold', name: 'Gold', color: 0xFFD83D, res: curaAttuned('raw_gold', 'Raw Gold', 'minecraft:item/raw_gold', '#c:raw_materials/gold', 45) },
    { id: 'redstone', name: 'Redstone', color: 0xFF2A2A, res: curaAttuned('redstone_block', 'Block of Redstone', 'minecraft:block/redstone_block', 'minecraft:redstone_block', 30) },
    { id: 'lapis', name: 'Lapis', color: 0x3A5FE0, res: curaAttuned('lapis_lazuli', 'Lapis Lazuli', 'minecraft:item/lapis_lazuli', '#c:gems/lapis', 30) },
    { id: 'diamond', name: 'Diamond', color: 0x4AEDD9, res: curaAttuned('diamond', 'Diamond', 'minecraft:item/diamond', '#c:gems/diamond', 60) },
    { id: 'emerald', name: 'Emerald', color: 0x17DD62, res: curaAttuned('emerald', 'Emerald', 'minecraft:item/emerald', '#c:gems/emerald', 60) },
    { id: 'quartz', name: 'Quartz', color: 0xF0E8DA, res: curaAttuned('quartz', 'Nether Quartz', 'minecraft:item/quartz', '#c:gems/quartz', 30) },
    { id: 'netherite_scrap', name: 'Ancient Debris', color: 0x9A5B45, res: curaAttuned('netherite_scrap', 'Netherite Scrap', 'minecraft:item/netherite_scrap', 'minecraft:netherite_scrap', 80) },
    // AllTheOres
    { id: 'aluminum', name: 'Aluminum', color: 0xE6E6F0, res: curaAttuned('raw_aluminum', 'Raw Aluminum', 'alltheores:item/raw_aluminum', '#c:raw_materials/aluminum', 45) },
    { id: 'lead', name: 'Lead', color: 0x7A74B0, res: curaAttuned('raw_lead', 'Raw Lead', 'alltheores:item/raw_lead', '#c:raw_materials/lead', 45) },
    { id: 'nickel', name: 'Nickel', color: 0xD7D2A0, res: curaAttuned('raw_nickel', 'Raw Nickel', 'alltheores:item/raw_nickel', '#c:raw_materials/nickel', 45) },
    { id: 'osmium', name: 'Osmium', color: 0x9CC3DA, res: curaAttuned('raw_osmium', 'Raw Osmium', 'alltheores:item/raw_osmium', '#c:raw_materials/osmium', 45) },
    { id: 'platinum', name: 'Platinum', color: 0xA6D8F0, res: curaAttuned('raw_platinum', 'Raw Platinum', 'alltheores:item/raw_platinum', '#c:raw_materials/platinum', 60) },
    { id: 'silver', name: 'Silver', color: 0xE3EEF5, res: curaAttuned('raw_silver', 'Raw Silver', 'alltheores:item/raw_silver', '#c:raw_materials/silver', 45) },
    { id: 'tin', name: 'Tin', color: 0xC9D6DE, res: curaAttuned('raw_tin', 'Raw Tin', 'alltheores:item/raw_tin', '#c:raw_materials/tin', 30) },
    { id: 'zinc', name: 'Zinc', color: 0xB8D0C0, res: curaAttuned('raw_zinc', 'Raw Zinc', 'alltheores:item/raw_zinc', '#c:raw_materials/zinc', 30) },
    { id: 'iridium', name: 'Iridium', color: 0xD8D8FF, res: curaAttuned('raw_iridium', 'Raw Iridium', 'alltheores:item/raw_iridium', '#c:raw_materials/iridium', 60) },
    { id: 'uranium', name: 'Uranium', color: 0x7CFC00, res: curaAttuned('raw_uranium', 'Raw Uranium', 'alltheores:item/raw_uranium', '#c:raw_materials/uranium', 45) },
    { id: 'fluorite', name: 'Fluorite', color: 0xC9F0F5, res: curaAttuned('fluorite', 'Fluorite', 'alltheores:item/fluorite', '#c:gems/fluorite', 45) },
    { id: 'cinnabar', name: 'Cinnabar', color: 0xC2343A, res: curaAttuned('cinnabar', 'Cinnabar', 'alltheores:item/cinnabar', '#c:gems/cinnabar', 45) },
    { id: 'ruby', name: 'Ruby', color: 0xE0115F, res: curaAttuned('ruby', 'Ruby', 'alltheores:item/ruby', '#c:gems/ruby', 60) },
    { id: 'sapphire', name: 'Sapphire', color: 0x2860D0, res: curaAttuned('sapphire', 'Sapphire', 'alltheores:item/sapphire', '#c:gems/sapphire', 60) },
    { id: 'peridot', name: 'Peridot', color: 0x8CC63F, res: curaAttuned('peridot', 'Peridot', 'alltheores:item/peridot', '#c:gems/peridot', 60) },
    { id: 'salt', name: 'Salt', color: 0xF2F2F2, res: curaAttuned('salt', 'Salt', 'alltheores:item/salt', '#c:dusts/salt', 30) },
    { id: 'sulfur', name: 'Sulfur', color: 0xE8E04A, res: curaAttuned('sulfur', 'Sulfur', 'alltheores:item/sulfur', '#c:dusts/sulfur', 30) },
    // Allthemodium
    { id: 'allthemodium', name: 'Allthemodium', color: 0xF0C030, res: curaAttuned('raw_allthemodium', 'Raw Allthemodium', 'allthemodium:item/raw_allthemodium', '#c:raw_materials/allthemodium', 80) },
    { id: 'vibranium', name: 'Vibranium', color: 0x3FD0A0, res: curaAttuned('raw_vibranium', 'Raw Vibranium', 'allthemodium:item/raw_vibranium', '#c:raw_materials/vibranium', 100) },
    { id: 'unobtainium', name: 'Unobtainium', color: 0xC050F0, res: curaAttuned('raw_unobtainium', 'Raw Unobtainium', 'allthemodium:item/raw_unobtainium', '#c:raw_materials/unobtainium', 100) },
    // other mods
    { id: 'uraninite', name: 'Uraninite', color: 0x4FE04F, res: curaAttuned('uraninite_raw', 'Raw Uraninite', 'powah:item/uraninite_raw', '#c:raw_materials/uraninite', 45) }, // Powah
    { id: 'anglesite', name: 'Anglesite', color: 0xF0A040, res: curaAttuned('anglesite_crystal', 'Anglesite Crystal', 'bigreactors:item/anglesite_crystal', 'bigreactors:anglesite_crystal', 60) }, // Extreme Reactors
    { id: 'benitoite', name: 'Benitoite', color: 0x4080F0, res: curaAttuned('benitoite_crystal', 'Benitoite Crystal', 'bigreactors:item/benitoite_crystal', 'bigreactors:benitoite_crystal', 60) }, // Extreme Reactors
    { id: 'thorium', name: 'Thorium', color: 0x5A6A5A, res: curaAttuned('raw_thorium', 'Raw Thorium', 'createnuclear:item/raw_thorium', '#c:raw_materials/thorium', 45) }, // Create Nuclear
    { id: 'nitrate', name: 'Nitrate', color: 0xE8E8D0, res: curaAttuned('nitrate', 'Nitrate', 'createnuclear:item/nitrate', 'createnuclear:nitrate', 30) }, // Create Nuclear
    { id: 'black_quartz', name: 'Black Quartz', color: 0x404048, res: curaAttuned('black_quartz', 'Black Quartz', 'actuallyadditions:item/black_quartz', '#c:gems/black_quartz', 45) }, // Actually Additions
    { id: 'inferium', name: 'Inferium', color: 0x9AC23C, res: curaAttuned('inferium_gemstone', 'Inferium Gemstone', 'mysticalagriculture:item/inferium_gemstone', '#c:gems/inferium', 30) }, // Mystical Agriculture
    { id: 'prosperity', name: 'Prosperity', color: 0xD6E5E5, res: curaAttuned('prosperity_gemstone', 'Prosperity Gemstone', 'mysticalagriculture:item/prosperity_gemstone', '#c:gems/prosperity', 45) },
    { id: 'soulium', name: 'Soulium', color: 0x8A6A50, res: curaAttuned('soulium_gemstone', 'Soulium Gemstone', 'mysticalagriculture:item/soulium_gemstone', '#c:gems/soulium', 60) },
    { id: 'naquadah', name: 'Naquadah', color: 0x2BA84A, res: curaAttuned('raw_naquadah', 'Raw Naquadah', 'mekanism_extras:item/raw_naquadah', '#c:raw_materials/naquadah', 80) }, // Mekanism Extras
    { id: 'mithril', name: 'Mithril', color: 0x9AD0E0, res: curaAttuned('raw_mithril', 'Raw Mithril', 'irons_spellbooks:item/raw_mithril', '#c:raw_materials/mithril', 60) }, // Iron's Spells
    { id: 'hellforged', name: 'Hellforged', color: 0xD04020, res: curaAttuned('raw_demonite', 'Raw Demonite', 'neovitae:item/raw_demonite', '#c:raw_materials/hellforged', 60) }, // Neo Vitae
    { id: 'jade', name: 'Jade', color: 0x40C080, res: curaAttuned('jade', 'Jade', 'goety:item/jade', '#c:gems/jade', 45) } // Goety
  ]
}

// every attuned resource in the table, in order
global.CURA_VISION.attuned = [global.CURA_VISION.extender, global.CURA_VISION.vision.res]
  .concat(global.CURA_VISION.base.map(p => p.res))
  .concat(global.CURA_VISION.ores.map(o => o.res))

// The model generator runs later (asset generation); building it in a function gives every
// item its own `parent`, since Rhino can share one loop binding across iterations.
function curaAttunedModel(parent) {
  return m => m.parent(parent)
}

StartupEvents.registry('item', event => {
  let rarity = cost => cost >= 80 ? 'epic' : cost >= 60 ? 'rare' : cost >= 45 ? 'uncommon' : 'common'
  for (let r of global.CURA_VISION.attuned) {
    event.create(`attuned_${r.key}`)
      .rarity(rarity(r.cost))
      .component('minecraft:enchantment_glint_override', true)
      .modelGenerator(curaAttunedModel(r.model))
  }
})

StartupEvents.registry('mob_effect', event => {
  let v = global.CURA_VISION
  for (let p of v.base) event.create(p.id).beneficial().color(p.color)
  for (let o of v.ores) event.create(`${o.id}_vision`).beneficial().color(o.color)
})

StartupEvents.registry('potion', event => {
  let v = global.CURA_VISION
  event.create(v.vision.id) // no effects, like the Awkward Potion
  let ids = v.base.map(p => p.id).concat(v.ores.map(o => `${o.id}_vision`))
  for (let id of ids) {
    event.create(id).effect(`kubejs:${id}`, v.short)
    event.create(`long_${id}`).effect(`kubejs:${id}`, v.long)
  }
})
