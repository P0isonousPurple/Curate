// kubejsstudio recipes; re-apply merges by recipe id
ServerEvents.generateData('after_mods', event => {
    event.json('kubejsstudio:recipe/steel_ingot', {"type":"create:mixing","ingredients":[{"item":"alltheores:iron_dust"},{"item":"minecraft:coal"},{"item":"minecraft:coal"},{"item":"minecraft:coal"},{"item":"minecraft:coal"}],"results":[{"id":"alltheores:steel_ingot"}],"heat_requirement":"heated"})
    event.json('mekanism:recipe/metallurgic_infuser', {"type":"minecraft:crafting_shaped","category":"misc","pattern":["#A#","BCB","#A#"],"key":{"#":{"item":"alltheores:steel_ingot"},"A":{"item":"minecraft:furnace"},"B":{"tag":"c:dusts/redstone"},"C":{"tag":"c:ingots/osmium"}},"result":{"id":"mekanism:metallurgic_infuser","count":1}})
    event.json('mbtool:recipe/mbtool', {"type":"minecraft:crafting_shaped","category":"misc","pattern":["#AB","CDC"," E "],"key":{"#":{"item":"minecraft:diamond_pickaxe"},"A":{"item":"minecraft:diamond_axe"},"B":{"item":"minecraft:diamond_shovel"},"C":{"item":"minecraft:stone_button"},"D":{"item":"minecraft:book"},"E":{"item":"minecraft:stick"}},"result":{"id":"mbtool:mbtool","count":1}})
    event.json('mekanism:recipe/enrichment_chamber', {"type":"minecraft:crafting_shaped","category":"misc","pattern":["#A#","BCB","#A#"],"key":{"#":{"tag":"mekanism:alloys/basic"},"A":{"tag":"c:circuits/basic"},"B":{"item":"alltheores:steel_ingot"},"C":{"item":"mekanism:steel_casing"}},"result":{"id":"mekanism:enrichment_chamber","count":1}})
    event.json('mekanism:recipe/electrolytic_separator', {"type":"minecraft:crafting_shaped","category":"misc","pattern":["#A#","BCB","#A#"],"key":{"#":{"item":"alltheores:steel_ingot"},"A":{"tag":"c:dusts/redstone"},"B":{"tag":"mekanism:alloys/infused"},"C":{"item":"mekanism:electrolytic_core"}},"result":{"id":"mekanism:electrolytic_separator","count":1}})
    event.json('mekanism:recipe/chemical_tank/basic', {"type":"minecraft:crafting_shaped","category":"misc","pattern":["#A#","B B","#A#"],"key":{"#":{"tag":"mekanism:alloys/basic"},"A":{"item":"alltheores:steel_ingot"},"B":{"tag":"c:ingots/osmium"}},"result":{"id":"mekanism:basic_chemical_tank","count":1}})
    event.json('mekanism:recipe/fluid_tank/basic', {"type":"minecraft:crafting_shaped","category":"misc","pattern":["#A#","B B","#A#"],"key":{"#":{"tag":"mekanism:alloys/basic"},"A":{"item":"alltheores:steel_ingot"},"B":{"tag":"c:ingots/iron"}},"result":{"id":"mekanism:basic_fluid_tank","count":1}})
})
ServerEvents.recipes(event => {
    event.remove({ id: 'alltheores:crafting/steel/alloy_blending_from_dust' })
    event.shaped(Item.of('minecraft:chest', 4), ['###', '# #', '###'], { '#': '#minecraft:logs' }).id('kubejsstudio:chest_from_logs')
    event.shaped(Item.of('minecraft:stick', 16), ['#', '#'], { '#': '#minecraft:logs' }).id('kubejsstudio:stick_from_logs')
})
