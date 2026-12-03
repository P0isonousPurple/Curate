// Curator's Machines: the pack's Masterful Machinery multiblocks (ch4 sub-chapter "Curator's Machines").
// Controllers and ports are registered here (startup, needs a restart); structures, processes and
// the crafting recipes for these blocks are in server_scripts/curators_machines.js (/reload).
// Design notes: docs/kubejs/curators-machines.md (workspace).
//
// Block ids: controllers mm:<id>, two-sided ports mm:<id>_input / mm:<id>_output,
// input-only ports mm:<id>_input. The ports are shared between machines (one port type per
// resource), so a player only learns one hatch per resource.

// Controller id -> [name, casing texture, working sound, working particle]
const CURA_MM_CONTROLLERS = {
  alloy_kiln: ["Curator's Alloy Kiln", 'create:block/brass_casing', 'minecraft:block.blastfurnace.fire_crackle', 'minecraft:flame'],
  arcane_infuser: ["Curator's Arcane Infuser", 'ars_nouveau:block/sourcestone', 'minecraft:block.enchantment_table.use', 'minecraft:enchant'],
  stellar_crucible: ["Curator's Stellar Crucible", 'mekanism:block/steel_casing', 'minecraft:block.beacon.ambient', 'minecraft:soul_fire_flame'],
  sanguine_press: ["Curator's Sanguine Press", 'neovitae:block/hellforged_sanguine_casing', 'minecraft:block.honey_block.slide', 'minecraft:dripping_lava']
}

MMEvents.registerControllers(event => {
  for (let id in CURA_MM_CONTROLLERS) {
    let c = CURA_MM_CONTROLLERS[id]
    event.create(id)
      .type('mm:machine')
      .name(c[0])
      .texture(c[1])
      .parallelProcessingDefault(true)
      .maxParallelRecipes(4)
      .workingSound(c[2])
      .workingSoundInterval(40)
      .workingParticle(c[3])
  }
})

MMEvents.registerPorts(event => {
  let forAll = (builder, ids) => {
    for (let id of ids) builder.controllerId(`mm:${id}`)
    return builder
  }

  // autoPush only acts on the output side (ItemPortBlockEntity: !input && autoPush): output
  // hatches push into any neighbouring inventory/tank, e.g. an ME Interface or a pipe.

  // Items: every machine, 3x3 slots each side.
  forAll(event.create('curator_item_hatch').name("Curator's Item Hatch"),
    ['alloy_kiln', 'arcane_infuser', 'stellar_crucible', 'sanguine_press'])
    .config('mm:item', c => { c.rows(3); c.columns(3); c.autoPush(true) })

  // Fluids: lava into the kiln, liquid XP into the infuser, Essentia Vitae out of the press.
  forAll(event.create('curator_fluid_hatch').name("Curator's Fluid Hatch"),
    ['alloy_kiln', 'arcane_infuser', 'sanguine_press'])
    .config('mm:fluid', c => { c.rows(1); c.columns(1); c.slotCapacity(64000); c.autoPush(true) })

  // FE: crucible and press.
  forAll(event.create('curator_energy_hatch').name("Curator's Energy Hatch").only('input'),
    ['stellar_crucible', 'sanguine_press'])
    .config('mm:energy', c => { c.capacity(25000000); c.maxReceive(1000000); c.maxExtract(0) })

  // Create rotation: kiln. stress = stress impact (SU per RPM, like Create's own machines).
  forAll(event.create('curator_kinetic_hatch').name("Curator's Kinetic Hatch").only('input'),
    ['alloy_kiln'])
    .config('mm:create/kinetic', c => { c.stress(16) })

  // Ars Nouveau Source: infuser. Pulls from source jars within 6 blocks.
  forAll(event.create('curator_source_hatch').name("Curator's Source Hatch").only('input'),
    ['arcane_infuser'])
    .config('mm:ars_nouveau/source', c => { c.capacity(25000); c.range(6) })

  // Mekanism chemicals: crucible (Polonium).
  forAll(event.create('curator_chemical_hatch').name("Curator's Chemical Hatch").only('input'),
    ['stellar_crucible'])
    .config('mm:mekanism/chemical', c => { c.capacity(16000) })
})

// Block of Tabula Aetherea: 9 Tabula Aetherea (Neo Vitae's Tier V altar slate). Part of the
// Sanguine Press structure. Placeholder texture (bloodstone brick + the slate), awaiting art.
StartupEvents.registry('block', event => {
  event.create('tabula_aetherea_block')
    .displayName('Block of Tabula Aetherea')
    .soundType('stone')
    .mapColor('color_purple')
    .hardness(5)
    .resistance(12)
    .requiresTool(true)
    .tagBlock('minecraft:mineable/pickaxe')
    .tagBlock('minecraft:needs_iron_tool')
})
