// Curatio Ingots I-VIII (items in startup_scripts/main.js, design in ../docs/curatio-ingots-handoff.md).
// Each tier is made in a different mod's machine and most tiers take the previous one:
//   I    Create sequenced assembly   Bronze base + Enderium, Tertium Ingot, Refined Glowstone
//   II   Create sequenced assembly   Curatio I base + Supremium Ingot, Refined Obsidian, Infused Gold
//   III  PneumaticCraft pressure chamber (4 bar)   32 Curatio II, 4 Nether Star Blocks, 16 Plastic -> 8
//   IV   Mystical Agriculture awakening   Supremium Block + 4 Curatio III, 40 of each element essence
//   V    Neo Vitae blood altar, Tier IV   Curatio IV, 50,000 mB blood
//   VI   Mekanism Antiprotonic Nucleosynthesizer   4 Curatio IV, 100 mB antimatter
//   VII  Avaritia Extreme Crafting Table   2 Curatio VI, 2 Curatio V, 1 Nether Star Block, 16 Diamond Lattice
//   VIII Avaritia Extreme Crafting Table   7 Curatio VII, 20 Neutronium Ingots, 8 Crystal Matrix Ingots
// Loop check: Avaritia's Infinity Ingot takes Curatio VI + VII, so nothing below VII may need it.
// Diamond Lattice, Neutronium and Crystal Matrix don't, and the Extreme table doesn't either.
ServerEvents.recipes(event => {
  let item = id => ({ item: id })
  let tag = t => ({ tag: t })
  let sized = (ing, n) => ing.tag ? { count: n, tag: ing.tag } : { count: n, item: ing.item }
  let out = (id, n) => ({ id: id, count: n || 1 })

  // ---- I and II: Create sequenced assembly (deploy x3, press), 4 loops ----
  let sequenced = (tier, base, deployed) => {
    let t = `kubejs:incomplete_curatio_${tier}`
    let step = (type, extra) => ({
      type: type,
      ingredients: extra ? [item(t), extra] : [item(t)],
      results: [{ id: t }]
    })
    let sequence = deployed.map(ing => step('create:deploying', ing))
    sequence.push(step('create:pressing', null))
    event.custom({
      type: 'create:sequenced_assembly',
      ingredient: base,
      loops: 4,
      results: [{ id: `kubejs:curatio_${tier}` }],
      sequence: sequence,
      transitional_item: { id: t }
    }).id(`kubejs:curatio/curatio_${tier}`)
  }

  sequenced(1, tag('c:ingots/bronze'), [
    tag('c:ingots/enderium'),
    item('mysticalagriculture:tertium_ingot'),
    tag('c:ingots/refined_glowstone')
  ])

  // Infused Gold Ingot (Curatio II): a second Apothic infusion on top of the Attuned Gold
  // Ingot. Its input isn't a plain gold ingot because Apothic takes the infusion with the
  // highest Eterna that matches, which would block Attuned Gold on strong tables.
  event.custom({
    type: 'apothic_enchanting:infusion',
    input: item('kubejs:attuned_gold_ingot'),
    requirements: { eterna: 60, quanta: 40, arcana: 20 },
    result: out('kubejs:infused_gold_ingot')
  }).id('kubejs:curatio/infused_gold_ingot')

  sequenced(2, item('kubejs:curatio_1'), [
    item('mysticalagriculture:supremium_ingot'),
    tag('c:ingots/refined_obsidian'),
    item('kubejs:infused_gold_ingot')
  ])

  // ---- III: PneumaticCraft pressure chamber, 4 bar ----
  event.custom({
    type: 'pneumaticcraft:pressure_chamber',
    inputs: [
      sized(item('kubejs:curatio_2'), 32),
      sized(tag('c:storage_blocks/nether_star'), 4),
      sized(item('pneumaticcraft:plastic'), 16)
    ],
    pressure: 4.0,
    results: [out('kubejs:curatio_3', 8)]
  }).id('kubejs:curatio/curatio_3')

  // ---- IV: Mystical Agriculture awakening altar ----
  // Supremium Block in the center, Curatio III on the 4 pedestals, 40 essence per vessel.
  let essence = e => ({ id: `mysticalagriculture:${e}_essence`, count: 40 })
  event.custom({
    type: 'mysticalagriculture:awakening',
    essences: [essence('air'), essence('earth'), essence('water'), essence('fire')],
    input: item('mysticalagriculture:supremium_block'),
    ingredients: [item('kubejs:curatio_3'), item('kubejs:curatio_3'), item('kubejs:curatio_3'), item('kubejs:curatio_3')],
    result: out('kubejs:curatio_4')
  }).id('kubejs:curatio/curatio_4')

  // ---- V: Neo Vitae blood altar ----
  // minTier counts from 0: 3 = Tier IV (the Master Blood Orb uses the same). Speeds as that orb.
  event.custom({
    type: 'neovitae:ara_vitae_recipe',
    bloodNeeded: 50000,
    craftSpeed: 30,
    drainSpeed: 50,
    input: item('kubejs:curatio_4'),
    minTier: 3,
    output: out('kubejs:curatio_5')
  }).id('kubejs:curatio/curatio_5')

  // ---- VI: Mekanism Antiprotonic Nucleosynthesizer ----
  event.custom({
    type: 'mekanism:nucleosynthesizing',
    chemical_input: { amount: 100, chemical: 'mekanism:antimatter' },
    duration: 1000,
    item_input: sized(item('kubejs:curatio_4'), 4),
    output: out('kubejs:curatio_6'),
    per_tick_usage: false
  }).id('kubejs:curatio/curatio_6')

  // ---- VII and VIII: Avaritia Extreme Crafting Table (tier 4, 9x9) ----
  event.custom({
    type: 'avaritia:shaped_table',
    tier: 4,
    key: {
      L: item('avaritia:diamond_lattice'),
      V: item('kubejs:curatio_5'),
      S: item('kubejs:curatio_6'),
      X: tag('c:storage_blocks/nether_star')
    },
    pattern: [
      '       ',
      '       ',
      'LLLLLLL',
      'LSVXVSL',
      'LLLLLLL',
      '       ',
      '       '
    ],
    result: out('kubejs:curatio_7')
  }).id('kubejs:curatio/curatio_7')

  event.custom({
    type: 'avaritia:shaped_table',
    tier: 4,
    key: {
      N: item('avaritia:neutron_ingot'),
      C: item('avaritia:crystal_matrix_ingot'),
      X: item('kubejs:curatio_7')
    },
    pattern: [
      '       ',
      'NNNNNNN',
      'NCXCXCN',
      'NXCXCXN',
      'NCXCXCN',
      'NNNNNNN',
      '       '
    ],
    result: out('kubejs:curatio_8')
  }).id('kubejs:curatio/curatio_8')

  // ---- Blocks of Curatio: 9 ingots <-> 1 block ----
  for (let i = 1; i <= 8; i++) {
    event.shapeless(`kubejs:curatio_block_${i}`, [`9x kubejs:curatio_${i}`])
      .id(`kubejs:curatio/curatio_block_${i}`)
    event.shapeless(`9x kubejs:curatio_${i}`, [`kubejs:curatio_block_${i}`])
      .id(`kubejs:curatio/curatio_${i}_from_block`)
  }
})
