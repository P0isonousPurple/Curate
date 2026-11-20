// kubejsstudio custom: mekanism:digital_miner
ServerEvents.generateData('after_mods', event => {
    event.json(
      'mekanism:recipe/digital_miner',
      {
        "type": "mekanism:mek_data",
        "category": "misc",
        "key": {
          "A": {"tag":"mekanism_extras:alloys/radiance"},
          "C": {"tag":"c:circuits/basic"},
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
