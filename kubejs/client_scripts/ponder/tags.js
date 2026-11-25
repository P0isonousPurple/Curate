// Ponder categories (tags) for the pack's own scenes. A tag lists its items; clicking one opens its scenes.
//
// The ponder tag index groups categories under a header per namespace of the tag ID (that's how Create shows
// "Create" with Kinetic Sources, Logistics, ... below it). So the Mekanism categories use the 'mekanism:'
// namespace and land under a "Mekanism" header. Each category:
// - has an icon item (startup_scripts/main.js, hidden from JEI) that carries all scenes of the group. It is the
//   category's main item, shown at the top of the category screen (addIconToItems also gives its scenes the
//   category on the left).
// - lists the machines of the group below it. Ponder uses the same list for the icons on the left of a scene,
//   so every machine listed here shows its category there.
// For a new Mekanism scene group: add an icon item and a 'mekanism:cura_<group>' tag here.
Ponder.tags(event => {
  // ore_processing.js: 2x-5x + scaling
  event.createTag('mekanism:cura_ore_processing', tag => tag
    .title('Ore Processing')
    .description('Ore processing from 2x to 5x, and scaling it up with factories.')
    .icon('kubejs:ponder_ore_processing')
    .addIconToItems()
    .items([
      'mekanism:enrichment_chamber',
      'mekanism:energized_smelter',
      'mekanism:crusher',
      'mekanism:purification_chamber',
      'mekanism:chemical_injection_chamber',
      'mekanism:chemical_dissolution_chamber',
      'mekanism:chemical_washer',
      'mekanism:chemical_crystallizer',
      'mekanism:elite_enriching_factory',
      'mekanism:upgrade_speed'
    ]))

  // fission_reactor.js: basics + scaling
  event.createTag('mekanism:cura_fission_reactor', tag => tag
    .title('Fission Reactor')
    .description('Building, running and scaling up the fission reactor.')
    .icon('kubejs:ponder_fission_reactor')
    .addIconToItems()
    .items([
      'mekanismgenerators:fission_reactor_casing',
      'mekanismgenerators:fission_reactor_port',
      'mekanismgenerators:fission_fuel_assembly',
      'mekanismgenerators:control_rod_assembly',
      'mekanismgenerators:fission_reactor_logic_adapter',
      'mekanismgenerators:reactor_glass'
    ]))

  // fusion_reactor.js: reactor build, laser rig and ignition
  event.createTag('mekanism:cura_fusion_reactor', tag => tag
    .title('Fusion Reactor')
    .description('Building the fusion reactor, its laser rig, and igniting it.')
    .icon('kubejs:ponder_fusion_reactor')
    .addIconToItems()
    .items([
      'mekanismgenerators:fusion_reactor_controller',
      'mekanismgenerators:fusion_reactor_frame',
      'mekanismgenerators:fusion_reactor_port',
      'mekanismgenerators:fusion_reactor_logic_adapter',
      'mekanismgenerators:laser_focus_matrix',
      'mekanismgenerators:hohlraum',
      'mekanism:laser',
      'mekanism:laser_amplifier',
      'mekanism:laser_tractor_beam'
    ]))

  // boiler.js: Thermoelectric Boiler build
  event.createTag('mekanism:cura_boiler', tag => tag
    .title('Thermoelectric Boiler')
    .description('Building the thermoelectric boiler and running it on superheated sodium or heat.')
    .icon('kubejs:ponder_boiler')
    .addIconToItems()
    .items([
      'mekanism:boiler_casing',
      'mekanism:boiler_valve',
      'mekanism:pressure_disperser',
      'mekanism:superheating_element'
    ]))

  // industrial_turbine.js: building + running
  event.createTag('mekanism:cura_industrial_turbine', tag => tag
    .title('Industrial Turbine')
    .description('Building the industrial turbine and running it on steam.')
    .icon('kubejs:ponder_industrial_turbine')
    .addIconToItems()
    .items([
      'mekanismgenerators:turbine_casing',
      'mekanismgenerators:turbine_rotor',
      'mekanismgenerators:turbine_blade',
      'mekanismgenerators:rotational_complex',
      'mekanism:pressure_disperser',
      'mekanismgenerators:electromagnetic_coil',
      'mekanismgenerators:saturating_condenser',
      'mekanismgenerators:turbine_vent',
      'mekanismgenerators:turbine_valve'
    ]))

  // sps.js: Supercritical Phase Shifter build and running
  event.createTag('mekanism:cura_sps', tag => tag
    .title('Supercritical Phase Shifter')
    .description('Building the SPS and turning polonium into antimatter.')
    .icon('kubejs:ponder_sps')
    .addIconToItems()
    .items([
      'mekanism:sps_casing',
      'mekanism:sps_port',
      'mekanism:supercharged_coil'
    ]))

  // data_center.js: Hostile Neural Networks Data Center (own 'hostilenetworks:' header)
  event.createTag('hostilenetworks:cura_data_center', tag => tag
    .title('Data Center')
    .description('Building the Data Center shell, wiring its IO ports, and running Self Aware models.')
    .icon('kubejs:ponder_data_center')
    .addIconToItems()
    .items([
      'hostilenetworks:data_center',
      'hostilenetworks:data_center_io_port'
    ]))

  // pressure_chamber.js: PneumaticCraft Pressure Chamber (own 'pneumaticcraft:' header)
  event.createTag('pneumaticcraft:cura_pressure_chamber', tag => tag
    .title('Pressure Chamber')
    .description('Building the Pressure Chamber, its valve and interfaces, and feeding it compressed air.')
    .icon('kubejs:ponder_pressure_chamber')
    .addIconToItems()
    .items([
      'pneumaticcraft:pressure_chamber_wall',
      'pneumaticcraft:pressure_chamber_glass',
      'pneumaticcraft:pressure_chamber_valve',
      'pneumaticcraft:reinforced_pressure_chamber_valve',
      'pneumaticcraft:pressure_chamber_interface'
    ]))

  // id_storage.js: chests + Item Interfaces + Storage Terminal (joins the 'integrateddynamics:' header)
  event.createTag('integrateddynamics:cura_storage', tag => tag
    .title('Storage Network')
    .description('A simple storage network: chests on Item Interfaces, Logic Cable and a Storage Terminal.')
    .icon('kubejs:ponder_id_storage')
    .addIconToItems()
    .items([
      'integratedtunnels:part_interface_item',
      'integratedterminals:part_terminal_storage'
    ]))

  // menril.js: manual + automated menril processing (own 'integrateddynamics:' header)
  event.createTag('integrateddynamics:cura_menril', tag => tag
    .title('Menril Processing')
    .description('Squeezing Menril Logs into resin and drying it into Crystallized Menril, by hand and automated.')
    .icon('kubejs:ponder_menril')
    .addIconToItems()
    .items([
      'integrateddynamics:squeezer',
      'integrateddynamics:drying_basin',
      'integrateddynamics:mechanical_squeezer',
      'integrateddynamics:mechanical_drying_basin',
      'integrateddynamics:menril_log'
    ]))

  // thermal_evaporation.js: basics + MoreThermal tiers + large
  let evaporation = [
    'mekanism:thermal_evaporation_controller',
    'mekanism:thermal_evaporation_valve',
    'mekanism:thermal_evaporation_block'
  ]
  let tiers = ['basic', 'advanced', 'elite', 'ultimate']
  let parts = ['controller', 'valve', 'block']
  for (let i = 0; i < tiers.length; i++) {
    for (let j = 0; j < parts.length; j++) {
      evaporation.push('morethermalevaporation:' + tiers[i] + '_thermal_evaporation_' + parts[j])
    }
  }
  event.createTag('mekanism:cura_thermal_evaporation', tag => tag
    .title('Thermal Evaporation')
    .description('Building the thermal evaporation plant, its MoreThermal tiers and the large plant.')
    .icon('kubejs:ponder_evaporation_plant')
    .addIconToItems()
    .items(evaporation))

  // curatio_assembly.js: Curatio I + II on one sequenced assembly line (joins the 'create:' header)
  event.createTag('create:cura_curatio', tag => tag
    .title('Curatio Assembly')
    .description('The sequenced assembly line for Curatio I, and retooling it for Curatio II.')
    .icon('kubejs:ponder_curatio')
    .addIconToItems()
    .items([
      'kubejs:curatio_1',
      'kubejs:incomplete_curatio_1',
      'kubejs:curatio_2',
      'kubejs:incomplete_curatio_2'
    ]))
})
