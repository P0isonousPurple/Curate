// Ponder: Thermal Evaporation Plants (Mekanism + MoreThermalEvaporation). Structure docs:
// .ponder/structures/cura_thermal_small.md, cura_morethermal_small.md, cura_morethermal_big.md
// - cura_evaporation_basics (kubejs:cura_thermal_small): full build tutorial on Mekanism's own 4x4 plant.
// - cura_evaporation_tiers (kubejs:cura_morethermal_small): same tower in MoreThermal blocks, swapped tier by tier.
// - cura_evaporation_large (kubejs:cura_morethermal_big): MoreThermal's 9x9 octagonal Large type.
// All three: water in on the west valve, brine out on the east valve, heat in on the south valve; the default
// camera sees north/west, so the brine and heat chapters turn the camera 180 degrees.
// The plant never pushes its output: the brine pipe's valve side is set to PULL (nbt edit in the docs);
// the Configurator changes a pipe side with sneak + right-click (TileEntityTransmitter.onSneakRightClick).
// Numbers: Mekanism 10.7.19 (MAX_MULTIPLIER_TEMP 3000 K, outputTankCapacity 10000 mB) and
// config/Mekanism/more-thermal-evaporations.toml (tier caps/tanks, LargeMultiplier 6). Wording follows the
// chapter 3 quest "Thermal Evaporation Plant".
;(() => {
  // ---- Colour legend (text code, particle hex). Outlines: water valve INPUT, brine valve OUTPUT,
  // heat valve RED, controller WHITE.
  let SEC = '§'
  let COL = {
    block: { code: 'e', hex: 0xFFFF55 },     // block names, as in the quests
    num: { code: '6', hex: 0xFFAA00 },       // numbers and key words
    water: { code: '9', hex: 0x5555FF },
    brine: { code: '6', hex: 0xFFAA00 },
    lithium: { code: 'd', hex: 0xFF55FF },
    heat: { code: 'c', hex: 0xFF5555 },
    warn: { code: 'c', hex: 0xFF5555 },
    basic: { code: 'a' }, advanced: { code: 'c' }, elite: { code: 'b' }, ultimate: { code: 'd' }
  }

  // Colours every word on its own: Ponder wraps lines itself and a colour does not carry over a line break.
  let c = (key, text) => {
    let code = SEC + COL[key].code
    let words = text.split(' ')
    let out = []
    for (let i = 0; i < words.length; i++) out.push(code + words[i])
    return out.join(' ') + SEC + 'r'
  }

  // ---- Selections. Entry: [x,y,z] or [x1,y1,z1,x2,y2,z2] (inclusive).
  let box = (util, x1, y1, z1, x2, y2, z2) => util.select.fromTo(x1, y1, z1, x2, y2, z2)
  let boxes = (util, list) => {
    let out = null
    for (let i = 0; i < list.length; i++) {
      let b = list[i]
      let s = b.length === 3 ? util.select.position(b[0], b[1], b[2]) : box(util, b[0], b[1], b[2], b[3], b[4], b[5])
      out = out === null ? s : out.add(s)
    }
    return out
  }
  let flatten = groups => {
    let out = []
    let names = Object.keys(groups)
    for (let n = 0; n < names.length; n++) out = out.concat(groups[names[n]])
    return out
  }

  let LevelRenderer = Java.loadClass('net.minecraft.client.renderer.LevelRenderer')
  let LOG = '[ponder evaporation] '

  // ---- Blocks whose model needs model data (Mekanism pipes, conductors). Kept OUT of every showSection and
  // drawn here with their block entity's model data. Returns show(names | 'all', on), a timeline step.
  let modelDataBlocks = (scene, util, groups) => {
    let names = Object.keys(groups)
    let data = {}
    for (let n = 0; n < names.length; n++) {
      let list = groups[names[n]]
      let positions = []
      for (let i = 0; i < list.length; i++) positions.push(util.grid.at(list[i][0], list[i][1], list[i][2]))
      data[names[n]] = { on: false, positions: positions }
    }
    let failed = false
    scene.world.addElement().onRenderLast(ctx => {
      if (failed) return
      try {
        let world = ctx.world
        let pose = ctx.graphics.pose()
        let renderer = Client.getBlockRenderer()
        for (let n = 0; n < names.length; n++) {
          let d = data[names[n]]
          if (!d.on) continue
          for (let i = 0; i < d.positions.length; i++) {
            let pos = d.positions[i]
            let be = world.getBlockEntity(pos)
            if (be == null) continue
            pose.pushPose()
            pose.translate(pos.x, pos.y, pos.z)
            renderer.renderSingleBlock(world.getBlockState(pos), pose, ctx.buffer, LevelRenderer.getLightColor(world, pos), 655360, be.getModelData(), null)
            pose.popPose()
          }
        }
      } catch (e) {
        failed = true
        console.error(LOG + 'model-data redraw failed: ' + e)
      }
    })
    return (which, on) => {
      let list = which === 'all' ? names : which
      scene.addInstruction(s => {
        for (let i = 0; i < list.length; i++) data[list[i]].on = on
      })
    }
  }

  // ---- Coloured dust drifting through a pipe/heat path: from [x,y,z] along [dx,dy,dz] blocks/tick for `ticks`.
  let flow = (scene, key, from, motion, ticks, life) => {
    scene.particles.dust(ticks, COL[key].hex, from)
      .motion(motion)
      .lifetime(life || 30)
      .density(1)
      .physics(false)
  }

  // ---- Layouts (from the structure docs' Regions)
  // The two small builds share every position; only the y16 layer differs (casing ring vs glass).
  let SMALL = {
    size: 8, scale: 0.5,
    casingFloor: [[2, 0, 2, 5, 0, 5]],
    tower: [2, 5, 2, 5],                       // x1, x2, z1, z2
    controller: [4, 2, 2],
    valveWater: [2, 2, 4], valveBrine: [5, 2, 4], valveHeat: [4, 1, 5],
    heaters: [[3, 1, 6], [5, 1, 6]],
    pipes: { water: [[0, 2, 4], [1, 2, 4]], brine: [[6, 2, 4], [7, 2, 4]], heat: [[4, 1, 6]] },
    solars: [[2, 17, 2], [5, 17, 2], [2, 17, 5], [5, 17, 5], [1, 18, 1, 6, 19, 6]],
    interior: [[3, 1, 3, 4, 15, 4]],
    waterFlow: { from: [0.0, 2.5, 4.5], motion: [0.1, 0, 0], life: 25 },
    brineFlow: { from: [6.0, 2.5, 4.5], motion: [0.1, 0, 0], life: 20 },
    heatFlows: [
      { from: [3.5, 1.5, 6.5], motion: [0.05, 0, 0], life: 20 },
      { from: [5.5, 1.5, 6.5], motion: [-0.05, 0, 0], life: 20 },
      { from: [4.5, 1.5, 6.5], motion: [0, 0, -0.05], life: 20 }
    ]
  }
  let BIG = {
    size: 13, scale: 0.42,
    casingFloor: [[4, 0, 3, 8, 0, 9], [3, 0, 4, 9, 0, 8], [2, 0, 6, 10, 0, 6], [6, 0, 2, 6, 0, 10]],
    tower: [2, 10, 2, 10],
    controller: [6, 2, 2],
    valveWater: [2, 2, 6], valveBrine: [10, 2, 6], valveHeat: [6, 2, 10],
    heaters: [[5, 1, 11], [7, 1, 11]],
    pipes: { water: [[0, 2, 6], [1, 2, 6]], brine: [[11, 2, 6], [12, 2, 6]], heat: [[6, 1, 11], [6, 2, 11]] },
    solars: [[3, 17, 3], [9, 17, 3], [3, 17, 9], [9, 17, 9], [2, 18, 2, 10, 19, 10]],
    interior: [[5, 1, 3, 7, 15, 9], [4, 1, 4, 8, 15, 8], [3, 1, 5, 9, 15, 7]],
    waterFlow: { from: [0.0, 2.5, 6.5], motion: [0.1, 0, 0], life: 25 },
    brineFlow: { from: [11.0, 2.5, 6.5], motion: [0.1, 0, 0], life: 20 },
    heatFlows: [
      { from: [5.5, 1.5, 11.5], motion: [0.05, 0, 0], life: 20 },
      { from: [7.5, 1.5, 11.5], motion: [-0.05, 0, 0], life: 20 },
      { from: [6.5, 1.5, 11.5], motion: [0, 0.05, 0], life: 20 },
      { from: [6.5, 2.5, 11.5], motion: [0, 0, -0.05], life: 20 }
    ]
  }

  let valves = L => [L.valveWater, L.valveBrine, L.valveHeat]
  let floorSel = (util, L) => box(util, 0, 0, 0, L.size - 1, 0, L.size - 1).substract(boxes(util, L.casingFloor))
  let noPipesSel = (util, L) => boxes(util, flatten(L.pipes))
  // Everything above the floor except the model-data blocks
  let buildSel = (util, L) => box(util, 0, 0, 0, L.size - 1, 19, L.size - 1)
    .substract(floorSel(util, L)).substract(noPipesSel(util, L))
  // One wall layer of the tower without controller and valves (interior air included, harmless)
  let layerSel = (util, L, y) => {
    let s = box(util, L.tower[0], y, L.tower[2], L.tower[1], y, L.tower[3])
    let skip = valves(L).concat([L.controller])
    for (let i = 0; i < skip.length; i++) if (skip[i][1] === y) s = s.substract(boxes(util, [skip[i]]))
    return s
  }
  let fillWater = (scene, util, L, y1, y2) => {
    for (let i = 0; i < L.interior.length; i++) {
      let b = L.interior[i]
      scene.world.setBlocks(box(util, b[0], y1, b[2], b[3], y2, b[5]), 'minecraft:water', false)
    }
  }
  let drain = (scene, util, L) => scene.world.setBlocks(boxes(util, L.interior), 'minecraft:air', false)
  let centre = p => [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5]

  let runFlows = (scene, L, ticks, which) => {
    if (which.indexOf('water') >= 0) flow(scene, 'water', L.waterFlow.from, L.waterFlow.motion, ticks, L.waterFlow.life)
    if (which.indexOf('brine') >= 0) flow(scene, 'brine', L.brineFlow.from, L.brineFlow.motion, ticks, L.brineFlow.life)
    if (which.indexOf('heat') >= 0) {
      for (let i = 0; i < L.heatFlows.length; i++) flow(scene, 'heat', L.heatFlows[i].from, L.heatFlows[i].motion, ticks, L.heatFlows[i].life)
    }
  }

  let setup = (scene, util, L) => {
    scene.configureBasePlate(0, 0, L.size)
    scene.scaleSceneView(L.scale)
    scene.world.showSection(floorSel(util, L), Facing.up)
    scene.idle(10)
  }

  // Intro: finished plant (water inside, all pipes), then everything above the floor is hidden again.
  let intro = (scene, util, L, pipes, text, textPos) => {
    scene.world.showSection(buildSel(util, L), Facing.down)
    pipes('all', true)
    fillWater(scene, util, L, 1, 15)
    scene.idle(20)
    runFlows(scene, L, 100, ['water', 'brine', 'heat'])
    scene.text(100, text, textPos).placeNearTarget().attachKeyFrame()
    scene.idle(110)
    scene.world.hideSection(buildSel(util, L), Facing.up)
    pipes('all', false)
    scene.idle(20)
    drain(scene, util, L)
    scene.idle(5)
  }

  // ===================================================================================================
  // Scene 1: cura_evaporation_basics on kubejs:cura_thermal_small
  let sceneBasics = (scene, util) => {
    let L = SMALL
    setup(scene, util, L)
    let pipes = modelDataBlocks(scene, util, L.pipes)

    // 1 What it does
    intro(scene, util, L, pipes,
      'The ' + c('block', 'Thermal Evaporation Plant') + ' boils ' + c('water', 'Water') + ' down into ' + c('brine', 'Brine') + ', and Brine into ' + c('lithium', 'Lithium') + '.',
      [3.5, 10, 2])

    // 2 Base
    scene.world.showSection(boxes(util, L.casingFloor), Facing.down)
    scene.idle(15)
    for (let y = 1; y <= 3; y++) {
      scene.world.showSection(layerSel(util, L, y), Facing.down)
      scene.idle(8)
    }
    scene.idle(10)
    scene.text(90, 'Start with a ' + c('num', '4x4') + ' floor of ' + c('block', 'Thermal Evaporation Blocks') + ' and hollow walls. The inside stays empty.', [2.5, 2, 2.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)

    // 3 Controller
    scene.world.showSection(boxes(util, [L.controller]), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.WHITE, 'part', boxes(util, [L.controller]), 80)
    scene.text(80, 'Exactly ' + c('num', 'one') + ' ' + c('block', 'Controller') + ' goes in a wall. Its GUI shows the temperature and the output rate.', centre(L.controller))
      .placeNearTarget().attachKeyFrame()
    scene.idle(90)

    // 4 Going up
    for (let y = 4; y <= 15; y++) {
      scene.world.showSection(layerSel(util, L, y), Facing.down)
      scene.idle(4)
    }
    scene.world.showSection(box(util, 2, 16, 2, 5, 17, 5).substract(boxes(util, L.solars)), Facing.down)
    scene.idle(15)
    scene.text(120, 'The tower is ' + c('num', '3 to 18') + ' blocks tall and ' + c('num', 'open at the top') + '. Wall faces can be ' + c('block', 'Structural Glass') + '; the edges stay Evaporation Blocks. Taller = hotter and a bigger tank.', [2, 10, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(130)

    // 5 Valves
    scene.world.showSection(boxes(util, valves(L)), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.INPUT, 'water', boxes(util, [L.valveWater]), 90)
    scene.overlay.showOutline(PonderPalette.OUTPUT, 'brine', boxes(util, [L.valveBrine]), 90)
    scene.overlay.showOutline(PonderPalette.RED, 'heat', boxes(util, [L.valveHeat]), 90)
    scene.text(90, c('block', 'Valves') + ' move fluids and heat in and out. They have no modes: any valve does any job.', centre(L.valveWater))
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)

    // 6 Water in
    pipes(['water'], true)
    scene.idle(10)
    runFlows(scene, L, 90, ['water'])
    scene.overlay.showOutline(PonderPalette.INPUT, 'water', boxes(util, [L.valveWater]), 90)
    scene.text(90, 'Pipe ' + c('water', 'Water') + ' into any valve. It fills the tower from the bottom.', [0.5, 2.5, 4.5])
      .placeNearTarget().attachKeyFrame()
    for (let y = 1; y <= 15; y += 3) {
      fillWater(scene, util, L, y, y + 2)
      scene.idle(12)
    }
    scene.idle(40)

    // 7 Brine out (east side: camera turned)
    scene.rotateCameraY(180)
    scene.idle(25)
    pipes(['brine'], true)
    scene.idle(10)
    scene.showControls(70, [6.3, 3, 4.5], 'down').rightClick().withItem('mekanism:configurator').whileSneaking()
    scene.text(110, 'The plant ' + c('warn', "doesn't push") + ' its output. ' + c('num', 'Sneak + right-click') + ' the pipe side touching the valve with a ' + c('block', 'Configurator') + ' until it says ' + c('num', 'Pull') + '.', [6.5, 2.5, 4.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(80)
    runFlows(scene, L, 60, ['water', 'brine'])
    scene.overlay.showOutline(PonderPalette.OUTPUT, 'brine', boxes(util, [L.valveBrine]), 60)
    scene.idle(40)

    // 8 Heat (south side, camera still turned)
    scene.world.showSection(boxes(util, L.heaters), Facing.down)
    pipes(['heat'], true)
    scene.idle(15)
    runFlows(scene, L, 110, ['heat'])
    scene.overlay.showOutline(PonderPalette.RED, 'heat', boxes(util, [L.valveHeat]), 110)
    scene.text(110, 'Heat makes it faster. Powered ' + c('block', 'Resistive Heaters') + ' next to a ' + c('block', 'Thermodynamic Conductor') + ' push ' + c('heat', 'heat') + ' in through a valve. Hot biomes help too.', [4.5, 1.5, 6.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)

    // 9 Solar
    scene.world.showSection(boxes(util, L.solars), Facing.down)
    scene.idle(20)
    scene.text(90, c('block', 'Advanced Solar Generators') + ' on the four top corners add ' + c('heat', 'heat') + ' while they see the sun.', [2.5, 18, 2.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)

    // 10 Running
    scene.rotateCameraY(180)
    scene.idle(25)
    runFlows(scene, L, 120, ['water', 'brine', 'heat'])
    scene.text(110, 'When the plant forms, the ' + c('block', 'Controller') + ' shows the temperature and mB/t. Not forming? Compare with JEI\'s multiblock preview.', centre(L.controller))
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)
    // Multibuilder Tool (mbtool:mbtool) shortcut
    scene.showControls(60, centre(L.controller), 'down').rightClick().withItem('mbtool:mbtool')
    scene.text(110, 'Built one by hand? The ' + c('block', 'Multibuilder Tool') + ' places a whole Evaporation Tower in one go. ' + c('num', 'Sneak + right-click') + ' it to pick the structure and load the blocks, charge it with FE, then right-click where it should go.', centre(L.controller))
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)
    scene.markAsFinished()
  }

  // ===================================================================================================
  // Scene 2: cura_evaporation_tiers on kubejs:cura_morethermal_small
  let TIERS = [
    { key: 'basic', name: 'Basic', text: 'speed keeps scaling with heat up to ' + c('num', '6,000 K') + ' (Mekanism\'s plant: 3,000 K) and it stores ' + c('num', '20,000 mB') + ' of output (Mekanism\'s: 10,000).' },
    { key: 'advanced', name: 'Advanced', text: 'up to ' + c('num', '12,000 K') + ', ' + c('num', '80,000 mB') + ' of output.' },
    { key: 'elite', name: 'Elite', text: 'up to ' + c('num', '24,000 K') + ', ' + c('num', '640,000 mB') + ' of output.' },
    { key: 'ultimate', name: 'Ultimate', text: 'up to ' + c('num', '48,000 K') + ', ' + c('num', '10,240,000 mB') + ' of output.' }
  ]
  let sceneTiers = (scene, util) => {
    let L = SMALL
    setup(scene, util, L)
    let pipes = modelDataBlocks(scene, util, L.pipes)
    // Every MoreThermal casing block of the tower (floor, walls y1-3, corner columns y4-16, y17 ring)
    let casing = boxes(util, [[2, 0, 2, 5, 0, 5], [2, 1, 2, 5, 3, 5], [2, 4, 2, 2, 16, 2], [5, 4, 2, 5, 16, 2], [2, 4, 5, 2, 16, 5],
      [5, 4, 5, 5, 16, 5], [3, 17, 2, 4, 17, 2], [3, 17, 5, 4, 17, 5], [2, 17, 3, 2, 17, 4], [5, 17, 3, 5, 17, 4]])
      .substract(boxes(util, [[3, 1, 3, 4, 3, 4], L.controller].concat(valves(L))))
    let setTier = key => {
      scene.world.setBlocks(casing, 'morethermalevaporation:' + key + '_thermal_evaporation_block', false)
      scene.world.setBlocks(boxes(util, valves(L)), 'morethermalevaporation:' + key + '_thermal_evaporation_valve', false)
      scene.world.setBlocks(boxes(util, [L.controller]), 'morethermalevaporation:' + key + '_thermal_evaporation_controller[active=true,facing=north]', false)
    }

    // 1 Same build
    scene.world.showSection(buildSel(util, L), Facing.down)
    pipes('all', true)
    fillWater(scene, util, L, 1, 15)
    scene.idle(20)
    runFlows(scene, L, 100, ['water', 'brine', 'heat'])
    scene.text(100, c('block', 'More Thermal Evaporation') + ' plants are built exactly like Mekanism\'s: same tower, valves, heat and solar. Use ' + c('num', 'one tier') + ' per plant.', [3.5, 10, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(110)

    // 2-5 One chapter per tier
    for (let i = 0; i < TIERS.length; i++) {
      let t = TIERS[i]
      if (i > 0) {
        setTier(t.key)
        scene.idle(10)
      }
      scene.overlay.showOutline(PonderPalette.WHITE, 'tower', box(util, 2, 0, 2, 5, 17, 5), 80)
      scene.text(i === 0 ? 110 : 80, c(t.key, t.name) + ': ' + t.text, [2, 9, 2])
        .placeNearTarget().attachKeyFrame()
      scene.idle(i === 0 ? 120 : 90)
    }
    // Multibuilder Tool (mbtool:mbtool) shortcut
    scene.showControls(60, [3.5, 10, 2], 'down').rightClick().withItem('mbtool:mbtool')
    scene.text(90, 'The ' + c('block', 'Multibuilder Tool') + ' has every tier of this plant too: pick the one you want from its structure list.', [3.5, 10, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)
    scene.markAsFinished()
  }

  // ===================================================================================================
  // Scene 3: cura_evaporation_large on kubejs:cura_morethermal_big
  let sceneLarge = (scene, util) => {
    let L = BIG
    setup(scene, util, L)
    let pipes = modelDataBlocks(scene, util, L.pipes)

    // 1 What it is
    intro(scene, util, L, pipes,
      'A ' + c('num', 'Large') + ' plant is a ' + c('num', '9x9 octagon') + ' with ' + c('num', '6x') + ' the performance of a 4x4 plant of the same tier.',
      [6.5, 10, 2])

    // 2 Floor
    scene.world.showSection(boxes(util, L.casingFloor), Facing.down)
    scene.idle(15)
    scene.text(90, 'The floor, walls and top each follow a ' + c('num', 'fixed shape') + '. Copy it from here or from JEI\'s multiblock preview.', [6.5, 1, 6.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)

    // 3 Walls
    for (let y = 1; y <= 3; y++) {
      scene.world.showSection(layerSel(util, L, y), Facing.down)
      scene.idle(8)
    }
    scene.world.showSection(boxes(util, [L.controller].concat(valves(L))), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.WHITE, 'ctrl', boxes(util, [L.controller]), 80)
    scene.overlay.showOutline(PonderPalette.INPUT, 'water', boxes(util, [L.valveWater]), 80)
    scene.overlay.showOutline(PonderPalette.OUTPUT, 'brine', boxes(util, [L.valveBrine]), 80)
    scene.overlay.showOutline(PonderPalette.RED, 'heat', boxes(util, [L.valveHeat]), 80)
    scene.text(80, 'Same parts as before: one ' + c('block', 'Controller') + ', ' + c('block', 'Valves') + ' anywhere in the walls.', centre(L.controller))
      .placeNearTarget().attachKeyFrame()
    scene.idle(90)

    // 4 Up
    for (let y = 4; y <= 16; y++) {
      scene.world.showSection(layerSel(util, L, y), Facing.down)
      scene.idle(4)
    }
    scene.idle(10)
    scene.text(70, 'At least ' + c('num', '5') + ' and up to ' + c('num', '18') + ' blocks tall.', [2, 10, 6.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(80)

    // 5 Top
    scene.world.showSection(box(util, 2, 17, 2, 10, 17, 10).substract(boxes(util, L.solars)), Facing.down)
    scene.idle(15)
    scene.world.showSection(boxes(util, L.solars), Facing.down)
    scene.idle(15)
    scene.text(90, 'The top is a ' + c('num', 'smaller ring') + '. The ' + c('block', 'Solar Generators') + ' sit on its four inner corners.', [3.5, 18, 3.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)

    // 6 Running (south/east side)
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.world.showSection(boxes(util, L.heaters), Facing.down)
    pipes('all', true)
    scene.idle(15)
    runFlows(scene, L, 120, ['water', 'brine', 'heat'])
    for (let y = 1; y <= 15; y += 3) {
      fillWater(scene, util, L, y, y + 2)
      scene.idle(8)
    }
    scene.text(90, 'Pipes, ' + c('num', 'Pull') + ' on the output and ' + c('heat', 'heat') + ' work just like on the small plant.', [10.5, 2.5, 6.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)
    // Multibuilder Tool (mbtool:mbtool) shortcut
    scene.showControls(60, [6.5, 10, 2], 'down').rightClick().withItem('mbtool:mbtool')
    scene.text(80, 'No need to copy the shape block by block: the ' + c('block', 'Multibuilder Tool') + ' has the large plant in every tier.', [6.5, 10, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(90)
    scene.markAsFinished()
  }

  // ---- Registration. Mekanism's plant: the basics only. MoreThermal (Basic-Ultimate) and the ponder index
  // entry: basics -> tiers -> large, so the arrows step through all three.
  let MEK_ITEMS = ['mekanism:thermal_evaporation_controller', 'mekanism:thermal_evaporation_valve', 'mekanism:thermal_evaporation_block']
  let MORE_ITEMS = ['kubejs:ponder_evaporation_plant']   // the "Thermal Evaporation" entry in the ponder index (tags.js)
  let TIER_KEYS = ['basic', 'advanced', 'elite', 'ultimate']
  let PARTS = ['controller', 'valve', 'block']
  for (let i = 0; i < TIER_KEYS.length; i++) {
    for (let j = 0; j < PARTS.length; j++) MORE_ITEMS.push('morethermalevaporation:' + TIER_KEYS[i] + '_thermal_evaporation_' + PARTS[j])
  }

  Ponder.registry(event => {
    event.create(MEK_ITEMS)
      .scene('cura_evaporation_basics', 'The Thermal Evaporation Plant', 'kubejs:cura_thermal_small', sceneBasics)
    event.create(MORE_ITEMS)
      .scene('cura_evaporation_basics', 'The Thermal Evaporation Plant', 'kubejs:cura_thermal_small', sceneBasics)
      .scene('cura_evaporation_tiers', 'Evaporation Plant Tiers', 'kubejs:cura_morethermal_small', sceneTiers)
      .scene('cura_evaporation_large', 'Large Evaporation Plant', 'kubejs:cura_morethermal_big', sceneLarge)
  })
})()
