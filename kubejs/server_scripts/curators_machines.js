// Curator's Machines: structures, processes and crafting recipes for the Masterful Machinery
// multiblocks registered in startup_scripts/curators_machines.js. Quests: chapters/curators_machines.snbt.
// Design notes: docs/kubejs/curators-machines.md (workspace).
//
// Every machine takes over a Curatio input (infusions are hand-only otherwise; alloys also come
// from the Mekanism Combiner / Evolved Mekanism Alloyer, the kiln does all nine on Create power):
//   Alloy Kiln        Create rotation + lava   ATO alloys from ingots (Bronze, Enderium -> Curatio I)
//   Arcane Infuser    Source + liquid XP       Apothic infusions (attuned resources, Infused Gold -> Curatio II)
//   Stellar Crucible  FE + Polonium            Nether Stars (Nether Star Blocks -> Curatio III, VII)
//   Sanguine Press    FE                       Essentia Vitae (Neo Vitae altar blood -> Curatio V)
//
// Layouts: one list per layer from the TOP layer down; rows run front to back; 'C' is the
// controller, ' ' matches anything. Machines form in any horizontal rotation.
// After changing a layout, regenerate the Multibuilder Tool copies: py -I tools/gen_mbtool_mm.py

let CURA_MM_PORT = (id, input) => ({ port: `mm:${id}`, input: input })

MMEvents.createStructures(event => {
  // ---- Alloy Kiln: 3x3x3, brass casing, magma core. Shaft into the top hatch. ----
  event.create('kubejs:alloy_kiln')
    .name("Curator's Alloy Kiln")
    .controllerId('mm:alloy_kiln')
    .layout(l => {
      l.layer(['BBB', 'BKB', 'BBB'])
      l.layer(['ICO', 'BMB', 'BFB'])
      l.layer(['BBB', 'BBB', 'BBB'])
      l.key('B', { block: 'create:brass_casing' })
      l.key('M', { block: 'minecraft:magma_block' })
      l.key('K', CURA_MM_PORT('curator_kinetic_hatch', true))
      l.key('F', CURA_MM_PORT('curator_fluid_hatch', true))
      l.key('I', CURA_MM_PORT('curator_item_hatch', true))
      l.key('O', CURA_MM_PORT('curator_item_hatch', false))
    })

  // ---- Arcane Infuser: 5x5x3, sourcestone floor, a ring of endshelves around an enchanting
  // table, Draconic Endshelf pillars on the corners. Source comes from jars within 6 blocks. ----
  event.create('kubejs:arcane_infuser')
    .name("Curator's Arcane Infuser")
    .controllerId('mm:arcane_infuser')
    .layout(l => {
      l.layer(['D   D', '     ', '     ', '     ', 'D   D'])
      l.layer(['DICOD', 'E   E', 'E T E', 'E   E', 'DEFED'])
      l.layer(['SSSSS', 'SSSSS', 'SSXSS', 'SSSSS', 'SSSSS'])
      l.key('S', { block: 'ars_nouveau:sourcestone' })
      l.key('D', { block: 'apothic_enchanting:draconic_endshelf' })
      l.key('E', { anyOf: [
        { block: 'apothic_enchanting:endshelf' },
        { block: 'apothic_enchanting:pearl_endshelf' },
        { block: 'apothic_enchanting:draconic_endshelf' }
      ] })
      l.key('T', { anyOf: [
        { block: 'minecraft:enchanting_table' },
        { block: 'apothic_enchanting:apothic_enchanting_table' }
      ] })
      l.key('X', CURA_MM_PORT('curator_source_hatch', true))
      l.key('F', CURA_MM_PORT('curator_fluid_hatch', true))
      l.key('I', CURA_MM_PORT('curator_item_hatch', true))
      l.key('O', CURA_MM_PORT('curator_item_hatch', false))
    })

  // ---- Stellar Crucible: 5x5x5 steel-casing frame, structural glass faces, a beacon core. ----
  event.create('kubejs:stellar_crucible')
    .name("Curator's Stellar Crucible")
    .controllerId('mm:stellar_crucible')
    .layout(l => {
      l.layer(['XXXXX', 'XGGGX', 'XGEGX', 'XGGGX', 'XXXXX'])
      l.layer(['XGGGX', 'G   G', 'G   G', 'G   G', 'XGGGX'])
      l.layer(['XICOX', 'G   G', 'G N G', 'G   G', 'XGHGX'])
      l.layer(['XGGGX', 'G   G', 'G   G', 'G   G', 'XGGGX'])
      l.layer(['XXXXX', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX'])
      l.key('X', { block: 'mekanism:steel_casing' })
      l.key('G', { block: 'mekanism:structural_glass' })
      l.key('N', { block: 'minecraft:beacon' })
      l.key('E', CURA_MM_PORT('curator_energy_hatch', true))
      l.key('H', CURA_MM_PORT('curator_chemical_hatch', true))
      l.key('I', CURA_MM_PORT('curator_item_hatch', true))
      l.key('O', CURA_MM_PORT('curator_item_hatch', false))
    })

  // ---- Sanguine Press: 5x5x4 Hellforged Sanguine Casing frame, blood-stained glass, two
  // Blocks of Curatio V stacked in the middle, four Blocks of Tabula Aetherea in the floor. ----
  event.create('kubejs:sanguine_press')
    .name("Curator's Sanguine Press")
    .controllerId('mm:sanguine_press')
    .layout(l => {
      l.layer(['HHHHH', 'HGGGH', 'HGEGH', 'HGGGH', 'HHHHH'])
      l.layer(['HICOH', 'G   G', 'G V G', 'G   G', 'HGFGH'])
      l.layer(['HGGGH', 'G   G', 'G V G', 'G   G', 'HGGGH'])
      l.layer(['HHHHH', 'HTBTH', 'HBBBH', 'HTBTH', 'HHHHH'])
      l.key('H', { block: 'neovitae:hellforged_sanguine_casing' })
      l.key('G', { block: 'neovitae:blood_stained_glass' })
      l.key('B', { block: 'neovitae:bloodstone_brick' })
      l.key('V', { block: 'kubejs:curatio_block_5' })
      l.key('T', { block: 'kubejs:tabula_aetherea_block' })
      l.key('E', CURA_MM_PORT('curator_energy_hatch', true))
      l.key('F', CURA_MM_PORT('curator_fluid_hatch', false))
      l.key('I', CURA_MM_PORT('curator_item_hatch', true))
      l.key('O', CURA_MM_PORT('curator_item_hatch', false))
    })
})

MMEvents.createProcesses(event => {
  let consume = ing => ({ type: 'mm:input/consume', ingredient: ing })
  let perTick = ing => ({ type: 'mm:input/consume', per_tick: true, ingredient: ing })
  let produce = ing => ({ type: 'mm:output/simple', ingredient: ing })
  let mmItem = (s, n) => s.charAt(0) == '#'
    ? { type: 'mm:item', tag: s.substring(1), count: n }
    : { type: 'mm:item', item: s, count: n }
  let fluid = (id, mb) => ({ type: 'mm:fluid', fluid: id, amount: mb })
  let energy = fe => ({ type: 'mm:energy', amount: fe })

  // ---- Alloy Kiln: ATO dust-blending ratios, straight from ingots. 64 RPM, 100 mB lava. ----
  let alloys = [
    ['bronze', [['#c:ingots/copper', 3], ['#c:ingots/tin', 1]], 4],
    ['brass', [['#c:ingots/copper', 3], ['#c:ingots/zinc', 1]], 4],
    ['electrum', [['#c:ingots/gold', 1], ['#c:ingots/silver', 1]], 2],
    ['invar', [['#c:ingots/iron', 2], ['#c:ingots/nickel', 1]], 3],
    ['constantan', [['#c:ingots/copper', 1], ['#c:ingots/nickel', 1]], 2],
    ['enderium', [['#c:ingots/lead', 3], ['#c:ingots/platinum', 1], ['#c:ender_pearls', 2]], 4],
    ['lumium', [['#c:ingots/tin', 3], ['#c:ingots/silver', 1], ['#c:dusts/glowstone', 4]], 4],
    ['signalum', [['#c:ingots/copper', 3], ['#c:ingots/silver', 1], ['#c:dusts/redstone', 4]], 4],
    ['steel', [['#c:ingots/iron', 1], ['minecraft:coal', 4]], 1]
  ]
  for (let a of alloys) {
    let p = event.create(`kubejs:curators_machines/alloy_kiln/${a[0]}`)
      .structureId('kubejs:alloy_kiln')
      .ticks(100)
      .input({ type: 'mm:input/consume', ingredient: { type: 'mm:create/kinetic', speed: 64 } })
      .input(consume(fluid('minecraft:lava', 100)))
    for (let ing of a[1]) p.input(consume(mmItem(ing[0], ing[1])))
    p.output(produce(mmItem(`alltheores:${a[0]}_ingot`, a[2])))
  }

  // ---- Arcane Infuser: every Apothic infusion of the vision-potion resources
  // (global.CURA_VISION.attuned, startup_scripts/vision_potions.js), plus Infused Gold.
  // The infusion's Eterna requirement is its level cost; the machine charges it as
  // 200 mB Fluid XP + 50 Source per level, and takes 4 ticks per level. ----
  let XP = 'mob_grinding_utils:fluid_xp'
  let infusion = (key, input, output, cost) => event.create(`kubejs:curators_machines/arcane_infuser/${key}`)
    .structureId('kubejs:arcane_infuser')
    .ticks(cost * 4)
    .input(consume(mmItem(input, 1)))
    .input(consume(fluid(XP, cost * 200)))
    .input(consume({ type: 'mm:ars_nouveau/source', source: cost * 50 }))
    .output(produce(mmItem(output, 1)))
  for (let r of global.CURA_VISION.attuned) {
    infusion(r.key, r.input, `kubejs:attuned_${r.key}`, r.cost)
  }
  infusion('infused_gold_ingot', 'kubejs:attuned_gold_ingot', 'kubejs:infused_gold_ingot', 100)

  // ---- Stellar Crucible: a Nether Star without the Wither. 20M FE over 60 s + 1000 mB Polonium. ----
  event.create('kubejs:curators_machines/stellar_crucible/nether_star')
    .structureId('kubejs:stellar_crucible')
    .ticks(1200)
    .input(consume(mmItem('minecraft:wither_skeleton_skull', 3)))
    .input(consume(mmItem('minecraft:soul_sand', 4)))
    .input(consume({ type: 'mm:mekanism/chemical', chemical: 'mekanism:polonium', amount: 1000 }))
    .input(perTick(energy(20000000)))
    .output(produce(mmItem('minecraft:nether_star', 1)))

  // ---- Sanguine Press: Essentia Vitae (Neo Vitae's altar fluid) from flesh. Pipe it into the
  // Ara Vitae; Curatio V takes 50,000 mB. ----
  let press = (key, input, n) => event.create(`kubejs:curators_machines/sanguine_press/${key}`)
    .structureId('kubejs:sanguine_press')
    .ticks(200)
    .input(consume(mmItem(input, n)))
    .input(perTick(energy(500000)))
    .output(produce(fluid('neovitae:essentia_vitae_source', 1000)))
  press('rotten_flesh', 'minecraft:rotten_flesh', 16)
  press('raw_meat', '#c:foods/raw_meat', 8)
})

ServerEvents.recipes(event => {
  let id = n => `kubejs:curators_machines/${n}`

  // ---- Controllers ----
  event.shaped('mm:alloy_kiln', ['BPB', 'XFX', 'BPB'], {
    B: 'create:brass_casing', P: 'create:precision_mechanism',
    X: 'create:mechanical_mixer', F: 'minecraft:blast_furnace'
  }).id(id('alloy_kiln'))
  event.shaped('mm:arcane_infuser', ['ESE', 'ATA', 'ESE'], {
    E: 'apothic_enchanting:endshelf', S: 'ars_nouveau:source_gem_block',
    A: 'ars_nouveau:enchanting_apparatus', T: 'minecraft:enchanting_table'
  }).id(id('arcane_infuser'))
  event.shaped('mm:stellar_crucible', ['CUC', 'PNP', 'CUC'], {
    C: 'mekanism:steel_casing', U: 'mekanism:ultimate_control_circuit',
    P: 'mekanism:pellet_polonium', N: 'minecraft:nether_star'
  }).id(id('stellar_crucible'))
  event.shaped('mm:sanguine_press', ['HVH', 'TAT', 'HVH'], {
    H: 'neovitae:hellforged_sanguine_casing', V: 'kubejs:curatio_5',
    T: 'neovitae:tabula_aetherea', A: 'neovitae:activation_crystal_awakened'
  }).id(id('sanguine_press'))

  // ---- Hatches (input side; two-sided hatches convert 1:1 to their output side) ----
  event.shaped('mm:curator_item_hatch_input', ['SHS', 'HCH', 'SHS'], {
    S: '#c:ingots/steel', H: 'minecraft:hopper', C: '#c:chests/wooden'
  }).id(id('item_hatch'))
  event.shaped('mm:curator_fluid_hatch_input', ['SBS', 'BTB', 'SBS'], {
    S: '#c:ingots/steel', B: 'minecraft:bucket', T: 'create:fluid_tank'
  }).id(id('fluid_hatch'))
  event.shaped('mm:curator_energy_hatch_input', ['SRS', 'RCR', 'SRS'], {
    S: '#c:ingots/steel', R: '#c:dusts/redstone', C: 'mekanism:basic_energy_cube'
  }).id(id('energy_hatch'))
  event.shaped('mm:curator_kinetic_hatch_input', ['BSB', 'SGS', 'BSB'], {
    B: 'create:brass_casing', S: 'create:shaft', G: 'create:gearbox'
  }).id(id('kinetic_hatch'))
  event.shaped('mm:curator_source_hatch_input', ['SGS', 'GJG', 'SGS'], {
    S: 'ars_nouveau:sourcestone', G: 'ars_nouveau:source_gem', J: 'ars_nouveau:source_jar'
  }).id(id('source_hatch'))
  event.shaped('mm:curator_chemical_hatch_input', ['SPS', 'PTP', 'SPS'], {
    S: '#c:ingots/steel', P: '#c:ingots/osmium', T: 'mekanism:basic_chemical_tank'
  }).id(id('chemical_hatch'))
  for (let h of ['item', 'fluid']) {
    event.shapeless(`mm:curator_${h}_hatch_output`, [`mm:curator_${h}_hatch_input`]).id(id(`${h}_hatch_to_output`))
    event.shapeless(`mm:curator_${h}_hatch_input`, [`mm:curator_${h}_hatch_output`]).id(id(`${h}_hatch_to_input`))
  }

  // ---- Block of Tabula Aetherea (Sanguine Press structure) ----
  event.shapeless('kubejs:tabula_aetherea_block', ['9x neovitae:tabula_aetherea']).id(id('tabula_aetherea_block'))
  event.shapeless('9x neovitae:tabula_aetherea', ['kubejs:tabula_aetherea_block']).id(id('tabula_aetherea_from_block'))
})
