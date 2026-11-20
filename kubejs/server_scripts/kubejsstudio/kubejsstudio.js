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
