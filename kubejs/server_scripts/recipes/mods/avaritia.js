// Re-Avaritia food recipes (Extreme Crafting Table, tier 4, shapeless, up to 81 slots).
// The originals only take vanilla food. Ours take one of every raw food the pack can farm:
//   Ultimate Stew     every raw fruit, berry, vegetable and mushroom
//   Cosmic Meatballs  every raw meat and fish
// Left out on purpose: cooked / cut / golden / metal-infused versions (golden apple, FD cabbage leaf,
// salmon slice, ATM apple, Cyclic apples...), grains, seeds and spices (wheat, rice, cocoa, coffee,
// sesame, cinnamon), and non-food plants (cactus, bamboo, sugar cane, sea pickle).
// Original JSON: data/avaritia/recipe/{ultimate_stew,cosmic_meatballs}.json in the Re-Avaritia jar.
ServerEvents.recipes(event => {
  let stew = [
    // Minecraft
    'minecraft:apple', 'minecraft:melon_slice', 'minecraft:sweet_berries', 'minecraft:glow_berries',
    'minecraft:chorus_fruit', 'minecraft:carrot', 'minecraft:potato', 'minecraft:poisonous_potato',
    'minecraft:beetroot', 'minecraft:pumpkin', 'minecraft:kelp', 'minecraft:nether_wart',
    'minecraft:brown_mushroom', 'minecraft:red_mushroom', 'minecraft:crimson_fungus', 'minecraft:warped_fungus',
    // Farmer's Delight
    'farmersdelight:cabbage', 'farmersdelight:tomato', 'farmersdelight:onion',
    // Sushi Go Crafting
    'sushigocrafting:avocado', 'sushigocrafting:cucumber', 'sushigocrafting:soy_bean', 'sushigocrafting:wasabi_root',
    // Twilight Forest
    'twilightforest:torchberries', 'twilightforest:raspberry', 'twilightforest:blackberry', 'twilightforest:blueberry',
    'twilightforest:maloberry', 'twilightforest:duskberry', 'twilightforest:skyberry', 'twilightforest:blightberry',
    'twilightforest:stingberry', 'twilightforest:mushgloom',
    // Ars Nouveau
    'ars_nouveau:sourceberry_bush', 'ars_nouveau:bastion_pod', 'ars_nouveau:bombegranate_pod',
    'ars_nouveau:frostaya_pod', 'ars_nouveau:mendosteen_pod',
    // Create: Stats & Power
    'create_stats:blueberry', 'create_stats:strawberry', 'create_stats:vanilla_bean',
    // Others
    'integrateddynamics:menril_berries', 'goety:firethorn_berries', 'allthemodium:ancient_soulberries',
    'bosses_of_mass_destruction:crystal_fruit',
    'avaritia:neutron_nugget'
  ]

  let meatballs = [
    // Minecraft
    'minecraft:porkchop', 'minecraft:beef', 'minecraft:mutton', 'minecraft:chicken', 'minecraft:rabbit',
    'minecraft:cod', 'minecraft:salmon', 'minecraft:tropical_fish', 'minecraft:pufferfish', 'minecraft:rotten_flesh',
    // Farmer's Delight (knife drop from pigs and hoglins)
    'farmersdelight:ham',
    // Twilight Forest
    'twilightforest:raw_venison', 'twilightforest:raw_meef', 'twilightforest:hydra_chop',
    // Sushi Go Crafting
    'sushigocrafting:raw_tuna', 'sushigocrafting:shrimp',
    // L_Ender's Cataclysm
    'cataclysm:amethyst_crab_meat', 'cataclysm:lionfish',
    // Goety
    'goety:feet_of_frog',
    'avaritia:neutron_nugget'
  ]

  let table = (ids, result) => {
    event.remove({ id: `avaritia:${result}` })
    event.custom({
      type: 'avaritia:shapeless_table',
      tier: 4,
      ingredients: ids.map(id => ({ item: id })),
      result: { id: `avaritia:${result}`, count: 1 }
    }).id(`kubejs:avaritia/${result}`)
  }

  table(stew, 'ultimate_stew')
  table(meatballs, 'cosmic_meatballs')
})
