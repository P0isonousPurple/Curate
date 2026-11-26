// Ponder: Mekanism ore processing, 2x to 5x, plus scaling up. Structure doc: .ponder/structures/cura_ore_line.md
// One build (kubejs:cura_ore_line) for all five scenes: the line is the column x2 y1 on a 5x12 floor, items flow south -> north
// (Dissolution z9 ... Smelter z2), machines face east, tanks sit on top of the machine they feed.
// Every scene turns the camera 180 degrees first so the east fronts and the south end face the viewer.
// The output chest [2,1,1] and the ore input (hopper facing north + chest on it, just south of each tier's
// first machine) are placed with setBlocks; positions that hold a real machine are restoreBlocks'd before
// that machine is shown. Numbers: Mekanism 10.7.19 recipes and BASE_TICKS_REQUIRED (Dissolution 100 t, all other
// machines 200 t), maxUpgradeMultiplier 50 with the speed cap raised to 24 by tools/cura-mek-upgrades (24 speed upgrades = 50x). Wording follows the chapter 3 quests.
;(() => {
  // ---- Colour legend (text code, particle hex, outline)
  let SEC = '§'
  let COL = {
    machine: { code: 'e', hex: 0xFFFF55 },   // block names, as in the quests
    ore: { code: '7', hex: 0xAAAAAA },       // ores and intermediate items
    ingot: { code: 'f', hex: 0xFFFFFF },
    oxygen: { code: 'c', hex: 0xFF5555 },    // outline RED
    hcl: { code: 'a', hex: 0x55FF55 },       // outline GREEN
    water: { code: '9', hex: 0x5555FF },     // outline BLUE
    acid: { code: '6', hex: 0xFFAA00 },      // outline OUTPUT (yellowish)
    dirty: { code: '5', hex: 0xAA00AA },
    clean: { code: 'b', hex: 0x55FFFF },
    input: { code: 'c', hex: 0xFF5555 },     // Side Config Input = red
    output: { code: '9', hex: 0x5555FF },    // Side Config Output = dark blue (text uses lighter blue)
    t2: { code: 'a' }, t3: { code: 'b' }, t4: { code: 'e' }, t5: { code: 'd' }
  }

  // Colours every word on its own: Ponder wraps lines itself and a colour does not carry over a line break.
  let c = (key, text) => {
    let code = SEC + COL[key].code
    let words = text.split(' ')
    let out = []
    for (let i = 0; i < words.length; i++) out.push(code + words[i])
    return out.join(' ') + SEC + 'r'
  }

  let box = (util, x1, y1, z1, x2, y2, z2) => util.select.fromTo(x1, y1, z1, x2, y2, z2)
  let at = (util, x, y, z) => util.select.position(x, y, z)

  // ---- Layout of the build
  let Z = { smelter: 2, enrich: 3, crusher: 4, purif: 5, inject: 6, cryst: 7, washer: 8, dissolve: 9 }
  // tank z -> substance (tank sits at [2,2,z] on top of the machine it feeds)
  let TANKS = [{ z: 5, key: 'oxygen' }, { z: 6, key: 'hcl' }, { z: 8, key: 'water' }, { z: 9, key: 'acid' }]
  // what leaves the machine at z (flowing north into z-1)
  let PRODUCT = { 9: 'dirty', 8: 'clean', 7: 'ore', 6: 'ore', 5: 'ore', 4: 'ore', 3: 'ore', 2: 'ingot' }

  let machine = (util, z) => at(util, 2, 1, z)
  let tank = (util, z) => at(util, 2, 2, z)
  let inputSel = (util, z) => box(util, 2, 1, z, 2, 2, z)
  let lineSel = (util, zEnd) => box(util, 2, 1, 1, 2, 2, zEnd)   // output chest .. input of a tier

  // The floor is 5x12, but Ponder's base plate and its shadow are always square, so the shadow is removed and
  // each tier shows only its slice of the floor (z0 to floorEnd).
  let setup = (scene, util, floorEnd) => {
    scene.configureBasePlate(0, 0, 12)
    scene.removeShadow()
    scene.scaleSceneView(0.7)
    scene.rotateCameraY(180)
    // output chest north of the smelter
    // States go in as strings: modifyBlock(s => s.with(...)) crashes when a property prints in upper case
    // (KubeJS re-parses the state from its toString: ChestType SINGLE, Mekanism fluid_logged EMPTY).
    scene.world.setBlocks(at(util, 2, 1, 1), 'minecraft:chest[facing=east]', false)
    scene.world.showSection(box(util, 0, 0, 0, 4, 0, floorEnd), Facing.up)
    scene.idle(20)
  }

  // Hopper (facing north into the machine at z-1) with a chest on it, at z. Not shown yet.
  let placeInput = (scene, util, z) => {
    scene.world.setBlocks(at(util, 2, 1, z), 'minecraft:hopper[facing=north]', false)
    scene.world.setBlocks(at(util, 2, 2, z), 'minecraft:chest[facing=east]', false)
  }

  // Remove the input at z and put the real blocks of the structure back (still hidden).
  let removeInput = (scene, util, z) => {
    scene.world.hideSection(inputSel(util, z), Facing.up)
    scene.idle(15)
    scene.world.restoreBlocks(inputSel(util, z))
  }

  // Machine block per z; the chemical machines also have fluid_logged (kept empty).
  let MACHINE_ID = {
    2: 'energized_smelter', 3: 'enrichment_chamber', 4: 'crusher', 5: 'purification_chamber',
    6: 'chemical_injection_chamber', 7: 'chemical_crystallizer', 8: 'chemical_washer', 9: 'chemical_dissolution_chamber'
  }
  let FLUID_LOGGED = { 7: true, 8: true, 9: true }
  // setBlocks with a state string (a modifyBlocks function crashes on fluid_logged=EMPTY, see setup).
  let setActive = (scene, util, zEntry, on) => {
    for (let z = 2; z <= zEntry; z++) {
      let state = 'mekanism:' + MACHINE_ID[z] + '[facing=east,active=' + (on ? 'true' : 'false') + (FLUID_LOGGED[z] ? ',fluid_logged=empty' : '') + ']'
      scene.world.setBlocks(machine(util, z), state, false)
    }
  }

  // Dust drifting along the east face: one block north per 20 ticks.
  let dust = (scene, key, from, motion, ticks, life) => {
    scene.particles.dust(ticks, COL[key].hex, from).motion(motion).lifetime(life).density(1).physics(false)
  }
  let itemFlow = (scene, key, z, ticks) => dust(scene, key, [3.1, 1.5, z + 0.5], [0, 0, -0.05], ticks, 20)
  let tankFlow = (scene, key, z, ticks) => dust(scene, key, [3.1, 2.5, z + 0.5], [0, -0.05, 0], ticks, 15)

  // Everything from the input (at zEntry + 1) to the output chest, plus the tanks feeding that part.
  let runFlows = (scene, zEntry, ticks) => {
    itemFlow(scene, 'ore', zEntry + 1, ticks)
    for (let z = zEntry; z >= 2; z--) itemFlow(scene, PRODUCT[z], z, ticks)
    for (let i = 0; i < TANKS.length; i++) {
      if (TANKS[i].z <= zEntry) tankFlow(scene, TANKS[i].key, TANKS[i].z, ticks)
    }
  }

  // Intro of a tier scene: the finished part shown running, then hidden again.
  let intro = (scene, util, zEntry, text) => {
    scene.world.showSection(lineSel(util, zEntry + 1), Facing.down)
    scene.idle(20)
    setActive(scene, util, zEntry, true)
    runFlows(scene, zEntry, 100)
    scene.text(100, text, [3, 1.5, zEntry + 0.5]).placeNearTarget().attachKeyFrame()
    scene.idle(110)
    setActive(scene, util, zEntry, false)
    scene.world.hideSection(lineSel(util, zEntry + 1), Facing.up)
    scene.idle(25)
  }

  // A tank lifted above its machine, explained, then slid down into place.
  let tankIn = (scene, util, z, key, outline, text1, text2) => {
    scene.encapsulateBounds(util.grid.at(2, 4, z))
    let sub = scene.world.showIndependentSection(tank(util, z), Facing.down)
    scene.world.moveSection(sub, [0, 2, 0], 0)
    scene.idle(20)
    scene.overlay.showOutline(outline, 'tank', at(util, 2, 4, z), 80)
    scene.text(80, text1, [3, 4.5, z + 0.5]).placeNearTarget().attachKeyFrame()
    scene.idle(90)
    scene.world.moveSection(sub, [0, -2, 0], 20)
    scene.idle(30)
    tankFlow(scene, key, z, 80)
    scene.text(80, text2, [3, 2.5, z + 0.5]).placeNearTarget()
    scene.idle(90)
  }

  let running = (scene, util, zEntry, text) => {
    setActive(scene, util, zEntry, true)
    runFlows(scene, zEntry, 140)
    scene.text(120, text, [3, 1.5, 2.5]).placeNearTarget().attachKeyFrame()
    scene.idle(140)
    scene.markAsFinished()
  }

  let sideConfig = (scene, util, zEntry, text) => {
    scene.overlay.showOutline(PonderPalette.OUTPUT, 'push', box(util, 2, 1, 2, 2, 1, zEntry), 100)
    scene.overlay.showOutline(PonderPalette.INPUT, 'chest', at(util, 2, 1, 1), 100)
    for (let z = zEntry; z >= 2; z--) itemFlow(scene, PRODUCT[z], z, 90)
    scene.text(100, text, [3, 1.5, 3.5]).placeNearTarget().attachKeyFrame()
    scene.idle(110)
  }

  let FACTORY_TYPES = ['enriching', 'crushing', 'purifying', 'injecting', 'smelting']
  let FACTORY_TIERS = ['basic', 'advanced', 'elite', 'ultimate']
  let factories = []
  for (let t = 0; t < FACTORY_TIERS.length; t++) {
    for (let f = 0; f < FACTORY_TYPES.length; f++) factories.push('mekanism:' + FACTORY_TIERS[t] + '_' + FACTORY_TYPES[f] + '_factory')
  }

  // ---- Scenes (registered at the bottom so every tier can be reached from every ore machine)
    // ---------------------------------------------------------------- 2x
  let scene2x = (scene, util) => {
        setup(scene, util, 5)
        placeInput(scene, util, 4)

        // 1 What it does
        intro(scene, util, Z.enrich, c('t2', '2x:') + ' ' + c('machine', 'Enrichment Chamber') + ' turns 1 ' + c('ore', 'Ore') + ' into 2 Dusts, an ' + c('machine', 'Energized Smelter') + ' turns them into ' + c('ingot', 'Ingots') + '.')

        // 2 Silk Touch
        scene.showControls(80, [2.5, 2.2, 3.5], 'down').withItem('minecraft:iron_ore')
        scene.text(80, 'Feed it ' + c('ore', 'ore blocks') + ', not raw ore: 1 Ore gives 2 Dusts, but 3 Raw Ore only 4. Mine your ores with ' + c('t5', 'Silk Touch') + '.', [2.5, 1.5, 3.5]).placeNearTarget().attachKeyFrame()
        scene.idle(90)

        // 3 Enrichment Chamber + input
        scene.world.showSection(machine(util, Z.enrich), Facing.down)
        scene.idle(15)
        scene.world.showSection(inputSel(util, 4), Facing.down)
        scene.idle(15)
        itemFlow(scene, 'ore', 4, 60)
        scene.text(80, 'Ores go in through any side set to ' + c('input', 'Input') + ' (red) in the Side Config: a Hopper, a pipe or a Digital Miner.', [3, 1.5, 4.5]).placeNearTarget().attachKeyFrame()
        scene.idle(90)

        // 4 Smelter + chest
        scene.world.showSection(machine(util, Z.smelter), Facing.down)
        scene.idle(10)
        scene.world.showSection(at(util, 2, 1, 1), Facing.down)
        scene.idle(15)
        scene.text(70, 'Place the ' + c('machine', 'Energized Smelter') + ' right against it, and a Chest after that. No pipes needed.', [3, 1.5, 2.5]).placeNearTarget().attachKeyFrame()
        scene.idle(80)

        // 5 Side config + auto-eject
        sideConfig(scene, util, Z.enrich, 'Side Config: set the face touching the next block to ' + c('output', 'Output') + ' (dark blue) and turn on ' + c('machine', 'Auto-Eject') + '. Do it on both machines.')

        // 6 Power
        scene.text(80, 'Every machine also needs power: a Universal Cable or an Energy Cube on any free side.', [2.5, 1.5, 2.5]).placeNearTarget().attachKeyFrame()
        scene.idle(90)

        // 7 Running
        running(scene, util, Z.enrich, '1 ' + c('ore', 'Ore') + ' → 2 ' + c('ingot', 'Ingots'))
  }

    // ---------------------------------------------------------------- 3x
  let scene3x = (scene, util) => {
        setup(scene, util, 7)
        placeInput(scene, util, 6)

        // 1 What it does
        intro(scene, util, Z.purif, c('t3', '3x:') + ' Ore → ' + c('machine', 'Purification Chamber') + ' → Clumps → ' + c('machine', 'Crusher') + ' → Dirty Dust → ' + c('machine', 'Enrichment Chamber') + ' → Dust → ' + c('machine', 'Smelter') + ' → ' + c('ingot', 'Ingot'))

        // 2 Start from the 2x line
        placeInput(scene, util, 4)
        scene.world.showSection(lineSel(util, 4), Facing.down)
        scene.idle(20)
        scene.text(70, 'Start with your ' + c('t2', '2x') + ' line: it stays the end of every higher tier.', [3, 1.5, 3.5]).placeNearTarget().attachKeyFrame()
        scene.idle(80)

        // 3 Crusher
        removeInput(scene, util, 4)
        scene.world.showSection(machine(util, Z.crusher), Facing.down)
        scene.idle(20)
        scene.overlay.showOutline(PonderPalette.WHITE, 'new', machine(util, Z.crusher), 80)
        scene.text(80, 'The ' + c('machine', 'Crusher') + ' turns Clumps into Dirty Dust. The ' + c('machine', 'Enrichment Chamber') + ' cleans Dirty Dust into Dust.', [3, 1.5, 4.5]).placeNearTarget().attachKeyFrame()
        scene.idle(90)

        // 4 Purification Chamber
        scene.world.showSection(machine(util, Z.purif), Facing.down)
        scene.idle(15)
        scene.world.showSection(inputSel(util, 6), Facing.down)
        scene.idle(15)
        scene.overlay.showOutline(PonderPalette.WHITE, 'new', machine(util, Z.purif), 80)
        scene.text(80, 'The ' + c('machine', 'Purification Chamber') + ' turns 1 ' + c('ore', 'Ore') + ' into 3 Clumps, using ' + c('oxygen', 'Oxygen') + '.', [3, 1.5, 5.5]).placeNearTarget().attachKeyFrame()
        scene.idle(90)

        // 5 Oxygen tank
        tankIn(scene, util, Z.purif, 'oxygen', PonderPalette.RED,
          c('oxygen', 'Oxygen') + ' comes from an ' + c('machine', 'Electrolytic Separator') + ' (' + c('water', 'Water') + ' → Hydrogen + ' + c('oxygen', 'Oxygen') + '). Store it in a ' + c('machine', 'Chemical Tank') + '.',
          'Tank on top: bottom face to ' + c('output', 'Output') + ', ' + c('machine', 'Auto-Eject') + ' on. No tube needed.')

        // 6 Side config
        sideConfig(scene, util, Z.purif, 'Each machine: the face toward the next one on ' + c('output', 'Output') + ', ' + c('machine', 'Auto-Eject') + ' on.')

        // 7 Running
        running(scene, util, Z.purif, '1 ' + c('ore', 'Ore') + ' → 3 ' + c('ingot', 'Ingots'))
  }

    // ---------------------------------------------------------------- 4x
  let scene4x = (scene, util) => {
        setup(scene, util, 8)
        placeInput(scene, util, 7)

        // 1 What it does
        intro(scene, util, Z.inject, c('t4', '4x:') + ' the ' + c('machine', 'Chemical Injection Chamber') + ' goes in front of the ' + c('t3', '3x') + ' line: Ore → Shards → Clumps → Dirty Dust → Dust → ' + c('ingot', 'Ingot'))

        // 2 Start from the 3x line
        placeInput(scene, util, 6)
        scene.world.showSection(lineSel(util, 6), Facing.down)
        scene.idle(20)
        scene.text(60, 'Start with your ' + c('t3', '3x') + ' line.', [3, 1.5, 4.5]).placeNearTarget().attachKeyFrame()
        scene.idle(70)

        // 3 Injection Chamber
        removeInput(scene, util, 6)
        scene.world.showSection(machine(util, Z.inject), Facing.down)
        scene.idle(15)
        scene.world.showSection(inputSel(util, 7), Facing.down)
        scene.idle(15)
        scene.overlay.showOutline(PonderPalette.WHITE, 'new', machine(util, Z.inject), 90)
        scene.text(90, 'The ' + c('machine', 'Chemical Injection Chamber') + ' turns 1 ' + c('ore', 'Ore') + ' into 4 Shards. The ' + c('machine', 'Purification Chamber') + ' turns each Shard into a Clump.', [3, 1.5, 6.5]).placeNearTarget().attachKeyFrame()
        scene.idle(100)

        // 4 HCl tank
        tankIn(scene, util, Z.inject, 'hcl', PonderPalette.GREEN,
          'It needs ' + c('hcl', 'Hydrogen Chloride') + ' in a ' + c('machine', 'Chemical Tank') + '. The Hydrogen Chloride quest shows how to make it.',
          'Same as the ' + c('oxygen', 'Oxygen') + ' tank: bottom face to ' + c('output', 'Output') + ', ' + c('machine', 'Auto-Eject') + ' on.')

        // 5 Bottleneck
        scene.overlay.showOutline(PonderPalette.RED, 'slow', box(util, 2, 1, 2, 2, 1, 5), 90)
        scene.text(90, 'Every machine after it now handles 4 items per ore, so they become the bottleneck. Factories and Speed Upgrades fix that (see Scaling up).', [3, 1.5, 3.5]).placeNearTarget().attachKeyFrame()
        scene.idle(100)

        // 6 Running
        running(scene, util, Z.inject, '1 ' + c('ore', 'Ore') + ' → 4 ' + c('ingot', 'Ingots'))
  }

    // ---------------------------------------------------------------- 5x
  let scene5x = (scene, util) => {
        setup(scene, util, 11)
        placeInput(scene, util, 10)

        // 1 What it does
        intro(scene, util, Z.dissolve, c('t5', '5x:') + ' the full Mekanism ore line. Three chemical machines go in front of the ' + c('t4', '4x') + ' line.')

        // 2 Start from the 4x line
        placeInput(scene, util, 7)
        scene.world.showSection(lineSel(util, 7), Facing.down)
        scene.idle(20)
        scene.text(60, 'Start with your ' + c('t4', '4x') + ' line.', [3, 1.5, 5.5]).placeNearTarget().attachKeyFrame()
        scene.idle(70)

        // 3 Crystallizer
        removeInput(scene, util, 7)
        scene.world.showSection(machine(util, Z.cryst), Facing.down)
        scene.idle(20)
        scene.overlay.showOutline(PonderPalette.WHITE, 'new', machine(util, Z.cryst), 90)
        scene.text(90, 'The ' + c('machine', 'Chemical Crystallizer') + ' grows 1 Crystal from 200 mB ' + c('clean', 'Clean Slurry') + ': 5 Crystals per ore. The Injection Chamber turns each Crystal into a Shard.', [3, 1.5, 7.5]).placeNearTarget().attachKeyFrame()
        scene.idle(100)

        // 4 Washer + water tank
        scene.world.showSection(machine(util, Z.washer), Facing.down)
        scene.idle(20)
        scene.overlay.showOutline(PonderPalette.WHITE, 'new', machine(util, Z.washer), 80)
        scene.text(80, 'The ' + c('machine', 'Chemical Washer') + ' washes ' + c('dirty', 'Dirty Slurry') + ' into ' + c('clean', 'Clean Slurry') + ', using 5 mB ' + c('water', 'Water') + ' per mB.', [3, 1.5, 8.5]).placeNearTarget().attachKeyFrame()
        scene.idle(90)
        tankIn(scene, util, Z.washer, 'water', PonderPalette.BLUE,
          c('water', 'Water') + ' from a ' + c('machine', 'Fluid Tank') + ' on top (or any water supply).',
          'Bottom face to ' + c('output', 'Output') + ', ' + c('machine', 'Auto-Eject') + ' on. No pump needed.')

        // 5 Dissolution Chamber + acid tank + input
        scene.world.showSection(machine(util, Z.dissolve), Facing.down)
        scene.idle(15)
        scene.world.showSection(inputSel(util, 10), Facing.down)
        scene.idle(15)
        scene.overlay.showOutline(PonderPalette.WHITE, 'new', machine(util, Z.dissolve), 80)
        scene.text(80, 'The ' + c('machine', 'Chemical Dissolution Chamber') + ' dissolves 1 ' + c('ore', 'Ore') + ' into 1000 mB ' + c('dirty', 'Dirty Slurry') + ', using ' + c('acid', 'Sulfuric Acid') + '.', [3, 1.5, 9.5]).placeNearTarget().attachKeyFrame()
        scene.idle(90)
        tankIn(scene, util, Z.dissolve, 'acid', PonderPalette.OUTPUT,
          c('acid', 'Sulfuric Acid') + ' in a ' + c('machine', 'Chemical Tank') + '. The Sulfuric Acid quest shows how to brew it.',
          'Bottom face to ' + c('output', 'Output') + ', ' + c('machine', 'Auto-Eject') + ' on.')

        // 6 Slurries need no tubes
        dust(scene, 'dirty', [3.1, 1.5, 9.5], [0, 0, -0.05], 90, 20)
        dust(scene, 'clean', [3.1, 1.5, 8.5], [0, 0, -0.05], 90, 20)
        scene.overlay.showOutline(PonderPalette.OUTPUT, 'push', box(util, 2, 1, 7, 2, 1, 9), 100)
        scene.text(100, 'Slurries are chemicals, but touching machines pass them on with Side Config and ' + c('machine', 'Auto-Eject') + ' too. Each machine holds one slurry at a time: a new metal waits until the last one is done.', [3, 1.5, 8.5]).placeNearTarget().attachKeyFrame()
        scene.idle(110)

        // 7 Running
        running(scene, util, Z.dissolve, '1 ' + c('ore', 'Ore') + ' → 5 ' + c('ingot', 'Ingots'))
  }

    // ---------------------------------------------------------------- Scaling up
  let sceneScaling = (scene, util) => {
        setup(scene, util, 11)
        placeInput(scene, util, 10)

        // 1 The line and its speed
        scene.world.showSection(lineSel(util, 10), Facing.down)
        scene.idle(25)
        setActive(scene, util, Z.dissolve, true)
        runFlows(scene, Z.dissolve, 110)
        scene.overlay.showOutline(PonderPalette.RED, 'slow', box(util, 2, 1, 2, 2, 1, 7), 110)
        scene.text(110, 'Each machine takes 10 s per item. From the ' + c('machine', 'Crystallizer') + ' on, every machine works 5 times per ore: one plain line does about 1 ore every 50 s.', [3, 1.5, 4.5]).placeNearTarget().attachKeyFrame()
        scene.idle(120)

        // 2 Speed Upgrades
        scene.showControls(80, [2.5, 2.2, 7.5], 'down').rightClick().withItem('mekanism:upgrade_speed').whileSneaking()
        scene.text(80, c('machine', 'Sneak + right-click') + ' a machine with a ' + c('machine', 'Speed Upgrade') + '. Up to 24 fit and a full set makes it 50x faster, but it uses much more power.', [3, 1.5, 7.5]).placeNearTarget().attachKeyFrame()
        scene.idle(90)

        // 3 Factories
        scene.showControls(60, [2.5, 2.2, 3.5], 'down').rightClick().withItem('mekanism:elite_tier_installer')
        scene.idle(20)
        let swaps = [[Z.smelter, 'smelting'], [Z.enrich, 'enriching'], [Z.crusher, 'crushing'], [Z.purif, 'purifying'], [Z.inject, 'injecting']]
        for (let i = 0; i < swaps.length; i++) {
          let z = swaps[i][0]
          scene.world.setBlocks(machine(util, z), 'mekanism:elite_' + swaps[i][1] + '_factory[facing=east,active=true]', true)
          scene.idle(8)
        }
        scene.overlay.showOutline(PonderPalette.GREEN, 'fast', box(util, 2, 1, 2, 2, 1, 6), 110)
        scene.text(110, c('machine', 'Factories') + ' work on several items at once: 3, 5, 7 or 9 (Basic to Ultimate). Right-click a machine with a ' + c('machine', 'Tier Installer') + ' to upgrade it in place.', [3, 1.5, 4.5]).placeNearTarget().attachKeyFrame()
        scene.idle(120)
        scene.text(70, 'Turn on ' + c('machine', 'Auto-Sort') + ' in the factory GUI so the items spread over all slots.', [3, 1.5, 3.5]).placeNearTarget()
        scene.idle(80)

        // 4 Ratios
        scene.overlay.showOutline(PonderPalette.WHITE, 'chem', box(util, 2, 1, 7, 2, 1, 9), 100)
        scene.text(100, 'The ' + c('machine', 'Dissolution Chamber') + ' needs only 5 s per ore, so it is rarely the bottleneck. Give the ' + c('machine', 'Washer') + ' and ' + c('machine', 'Crystallizer') + ' Speed Upgrades.', [3, 1.5, 8.5]).placeNearTarget().attachKeyFrame()
        scene.idle(110)

        // 5 Feeding it
        runFlows(scene, Z.dissolve, 100)
        scene.text(100, 'A ' + c('machine', 'Digital Miner') + ' with a ' + c('ore', '#c:ores') + ' filter mines in Silk Touch: send its output into the input chest.', [2.5, 2.5, 10.5]).placeNearTarget().attachKeyFrame()
        scene.idle(110)
        scene.markAsFinished()
  }

  // Every ore machine gets all five scenes in tier order, so the arrows in the ponder screen step from one tier
  // to the next. Factories and the Speed Upgrade only get Scaling up.
  let ORE_MACHINES = [
    'kubejs:ponder_ore_processing', // the "Ore Processing" entry in the ponder index (tags.js)
    'mekanism:enrichment_chamber', 'mekanism:energized_smelter', 'mekanism:crusher', 'mekanism:purification_chamber',
    'mekanism:chemical_injection_chamber', 'mekanism:chemical_dissolution_chamber', 'mekanism:chemical_washer',
    'mekanism:chemical_crystallizer'
  ]
  let LINE = 'kubejs:cura_ore_line'
  Ponder.registry(event => {
    event.create(ORE_MACHINES)
      .scene('cura_ore_2x', 'Ore Doubling (2x)', LINE, scene2x)
      .scene('cura_ore_3x', 'Ore Tripling (3x)', LINE, scene3x)
      .scene('cura_ore_4x', 'Ore Quadrupling (4x)', LINE, scene4x)
      .scene('cura_ore_5x', 'Ore Quintupling (5x)', LINE, scene5x)
      .scene('cura_ore_scaling', 'Scaling up the ore line', LINE, sceneScaling)
    event.create(factories.concat(['mekanism:upgrade_speed']))
      .scene('cura_ore_scaling', 'Scaling up the ore line', LINE, sceneScaling)
  })
})()
