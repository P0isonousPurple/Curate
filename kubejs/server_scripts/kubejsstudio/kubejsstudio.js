// kubejsstudio custom: mekanism:digital_miner
ServerEvents.generateData('after_mods', event => {
    event.json(
      'mekanism:recipe/digital_miner',
      {
        "type": "mekanism:mek_data",
        "category": "misc",
        "key": {
          "A": {"tag":"mekanism_extras:alloys/radiance"},
          "C": {"tag":"c:circuits/supreme"},
          "R": {"item":"mekanism:robit"},
          "S": {"item":"mekanism:logistical_sorter"},
          "T": {"item":"mekanism:teleportation_core"},
          "X": {"item":"mekanism:steel_casing"}
        },
        "pattern": ["ACA","SRS","TXT"],
        "result": {"count":1,"id":"mekanism:digital_miner"}
      }
    )
})
// kubejsstudio custom: avaritia:infinity_ingot
ServerEvents.generateData('after_mods', event => {
    event.json(
      'avaritia:recipe/infinity_ingot',
      {
        "type": "avaritia:shaped_table",
        "key": {
          "C": {"item":"avaritia:crystal_matrix_ingot"},
          "I": {"item": "kubejs:curatio_6"},
          "J": {"item": "kubejs:curatio_7"},
          "N": {"item":"avaritia:neutron_ingot"},
          "X": {"item":"avaritia:infinity_catalyst"}
        },
        "pattern": [
          "NNNNNNNNN",
          "NCXXJXXCN",
          "NXIIXIIXN",
          "NCXXJXXCN",
          "NNNNNNNNN"
        ],
        "result": {"count":1,"id":"avaritia:infinity_ingot"},
        "tier": 4
      }
    )
})
// kubejsstudio custom: kubejsstudio:enderium_alloying
ServerEvents.generateData('after_mods', event => {
    event.json(
      'kubejsstudio:recipe/enderium_alloying',
      {
        "type": "evolvedmekanism:alloying",
        "extra_input": {"count":3,"tag":"c:ingots/lead"},
        "main_input": {"count":2,"tag":"c:ender_pearls"},
        "output": {"count":4,"id":"alltheores:enderium_ingot"},
        "second_extra_input": {"count":1,"tag":"c:ingots/platinum"}
      }
    )
})
// kubejsstudio custom: kubejsstudio:bronze_combining
ServerEvents.generateData('after_mods', event => {
    event.json(
      'kubejsstudio:recipe/bronze_combining',
      {
        "type": "mekanism:combining",
        "extra_input": {"count":1,"tag":"c:ingots/tin"},
        "main_input": {"count":3,"tag":"c:ingots/copper"},
        "output": {"count":4,"id":"alltheores:bronze_ingot"}
      }
    )
})
// kubejsstudio custom: kubejsstudio:brass_combining
ServerEvents.generateData('after_mods', event => {
    event.json(
      'kubejsstudio:recipe/brass_combining',
      {
        "type": "mekanism:combining",
        "extra_input": {"count":1,"tag":"c:ingots/zinc"},
        "main_input": {"count":3,"tag":"c:ingots/copper"},
        "output": {"count":4,"id":"alltheores:brass_ingot"}
      }
    )
})
// kubejsstudio custom: kubejsstudio:luminum_alloying
ServerEvents.generateData('after_mods', event => {
    event.json(
      'kubejsstudio:recipe/luminum_alloying',
      {
        "type": "evolvedmekanism:alloying",
        "extra_input": {"count":1,"tag":"c:ingots/silver"},
        "main_input": {"count":3,"tag":"c:ingots/tin"},
        "output": {"count":4,"id":"alltheores:lumium_ingot"},
        "second_extra_input": {"count":3,"item":"minecraft:glowstone_dust"}
      }
    )
})
// kubejsstudio custom: kubejsstudio:signalum_alloying
ServerEvents.generateData('after_mods', event => {
    event.json(
      'kubejsstudio:recipe/signalum_alloying',
      {
        "type": "evolvedmekanism:alloying",
        "extra_input": {"count":1,"tag":"c:ingots/silver"},
        "main_input": {"count":3,"tag":"c:ingots/copper"},
        "output": {"count":4,"id":"alltheores:signalum_ingot"},
        "second_extra_input": {"count":4,"item":"minecraft:redstone"}
      }
    )
})
// kubejsstudio custom: kubejsstudio:constantan_combining
ServerEvents.generateData('after_mods', event => {
    event.json(
      'kubejsstudio:recipe/constantan_combining',
      {
        "type": "mekanism:combining",
        "extra_input": {"count":1,"tag":"c:ingots/nickel"},
        "main_input": {"count":1,"tag":"c:ingots/copper"},
        "output": {"count":2,"id":"alltheores:constantan_ingot"}
      }
    )
})
// kubejsstudio custom: kubejsstudio:electrum_combining
ServerEvents.generateData('after_mods', event => {
    event.json(
      'kubejsstudio:recipe/electrum_combining',
      {
        "type": "mekanism:combining",
        "extra_input": {"count":1,"tag":"c:ingots/gold"},
        "main_input": {"count":1,"tag":"c:ingots/silver"},
        "output": {"count":2,"id":"alltheores:electrum_ingot"}
      }
    )
})
// kubejsstudio custom: kubejsstudio:invar_combining
ServerEvents.generateData('after_mods', event => {
    event.json(
      'kubejsstudio:recipe/invar_combining',
      {
        "type": "mekanism:combining",
        "extra_input": {"count":1,"tag":"c:ingots/nickel"},
        "main_input": {"count":2,"tag":"c:ingots/iron"},
        "output": {"count":3,"id":"alltheores:invar_ingot"}
      }
    )
})
// kubejsstudio custom: kubejs:curatio/curatio_7
ServerEvents.generateData('after_mods', event => {
    event.json(
      'kubejs:recipe/curatio/curatio_7',
      {
        "type": "avaritia:shaped_table",
        "tier": 4,
        "key": {
          "L": {"item":"avaritia:diamond_lattice"},
          "V": {"item":"kubejs:curatio_5"},
          "S": {"item":"kubejs:curatio_6"},
          "X": {"item": "minecraft:nether_star"}
        },
        "pattern": [
          "       ",
          "LLLLLLL",
          "LVVSVVL",
          "LVSXSVL",
          "LVVSVVL",
          "LLLLLLL",
          "       "
        ],
        "result": {"id":"kubejs:curatio_7","count":1},
        "_kubejs_changed_marker": {"source":"server_scripts:recipes/curatio.js","line":125}
      }
    )
})
// kubejsstudio custom: kubejs:curatio/curatio_8
ServerEvents.generateData('after_mods', event => {
    event.json(
      'kubejs:recipe/curatio/curatio_8',
      {
        "type": "avaritia:shaped_table",
        "tier": 4,
        "key": {
          "N": {"item":"avaritia:neutron_ingot"},
          "C": {"item":"avaritia:crystal_matrix_ingot"},
          "X": {"item":"kubejs:curatio_7"}
        },
        "pattern": [
          "       ",
          "NNNNNNN",
          "NCXCXCN",
          "NXCXCXN",
          "NCXCXCN",
          "NNNNNNN",
          "       "
        ],
        "result": {"id":"kubejs:curatio_8","count":1},
        "_kubejs_changed_marker": {"source":"server_scripts:recipes/curatio.js","line":145}
      }
    )
})
// kubejsstudio custom: kubejs:curatio/infused_gold_ingot
ServerEvents.generateData('after_mods', event => {
    event.json(
      'kubejs:recipe/curatio/infused_gold_ingot',
      {
        "type": "apothic_enchanting:infusion",
        "input": {"item":"kubejs:attuned_gold_ingot"},
        "requirements": {"eterna":100,"quanta":40,"arcana":20},
        "result": {"id":"kubejs:infused_gold_ingot","count":1},
        "_kubejs_changed_marker": {"source":"server_scripts:recipes/curatio.js","line":53}
      }
    )
})
// kubejsstudio custom: kubejs:curatio/curatio_6
ServerEvents.generateData('after_mods', event => {
    event.json(
      'kubejs:recipe/curatio/curatio_6',
      {
        "type": "mekanism:nucleosynthesizing",
        "chemical_input": {"amount":100,"chemical":"mekanism:antimatter"},
        "duration": 1000,
        "item_input": {"count":4,"item":"kubejs:curatio_5"},
        "output": {"id":"kubejs:curatio_6","count":1},
        "per_tick_usage": false,
        "_kubejs_changed_marker": {"source":"server_scripts:recipes/curatio.js","line":104}
      }
    )
})
