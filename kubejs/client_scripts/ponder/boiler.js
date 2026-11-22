// Ponder: Thermoelectric Boiler (Mekanism). Structure doc: .ponder/structures/cura_boiler.md
// - cura_boiler_basics (kubejs:cura_boiler): 5x5x6 boiler, valves on the east face, pipes/tubes leaving east.
// Facts from Mekanism 10.7.19: BoilerValidator.postcheck (disperser layer required, >= 1 superheating element,
// elements one connected group below the dispersers), BoilerMultiblockData.getHeatAvailable (usable heat =
// min(heat, 1.6e7 x elements), so elements cap the boil rate with sodium too), TileEntityBoilerValve
// (sneak + right-click cycles input -> output_steam -> output_coolant; output valves eject on their own),
// TileEntityBoilerCasing has heat capacitors (heat can enter through any casing or valve).
// The default camera sees north/west; chapters 6-8 turn it 180 degrees to see the valves on the east face.
// Wording follows the chapter 3 quest "Sodium Cooling".
;(() => {
  // ---- Colour legend (text code, particle hex). Outlines: input valves INPUT, steam valve RED (its texture),
  // coolant valve MEDIUM, elements GREEN, water part BLUE, steam part WHITE.
  let SEC = '§'
  let COL = {
    block: { code: 'e', hex: 0xFFFF55 },   // block names, as in the quests
    mode: { code: '6', hex: 0xFFAA00 },    // valve modes and numbers, as in the quests
    water: { code: '9', hex: 0x5555FF },
    hot: { code: 'c', hex: 0xFF5555 },     // superheated sodium
    cool: { code: 'b', hex: 0x55FFFF },    // cooled sodium
    steam: { code: 'f', hex: 0xFFFFFF }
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

  let LevelRenderer = Java.loadClass('net.minecraft.client.renderer.LevelRenderer')
  let LOG = '[ponder boiler] '

  // ---- Mekanism pipes/tubes need model data: kept OUT of every showSection and drawn here.
  // Returns show(names | 'all', on), a timeline step.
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

  // ---- Coloured dust drifting through a pipe: from [x,y,z] along [dx,dy,dz] blocks/tick, emitted for `ticks`.
  // Inputs start at the pipe's outer end and drift in; outputs start at the valve and drift out.
  let flow = (scene, key, from, motion, ticks, life) => {
    scene.particles.dust(ticks, COL[key].hex, from)
      .motion(motion)
      .lifetime(life || 30)
      .density(1)
      .physics(false)
  }

  // ---- Layout (regions of .ponder/structures/cura_boiler.md)
  let B = {
    x1: 2, x2: 6, z1: 2, z2: 6, y1: 1, y2: 6,
    casingFloor: [[2, 1, 2, 6, 1, 6]],
    columns: [[2, 2, 2, 2, 5, 2], [6, 2, 2, 6, 5, 2], [2, 2, 6, 2, 5, 6], [6, 2, 6, 6, 5, 6]],
    roofCentre: [3, 6, 3, 5, 6, 5],
    elements: [[4, 2, 3, 4, 2, 5], [3, 2, 4], [5, 2, 4]],
    dispersers: [[3, 4, 3, 5, 4, 5]],
    valves: { waterIn: [6, 2, 3], sodiumIn: [6, 2, 5], steam: [6, 5, 3], coolant: [6, 5, 5] },
    pipes: {
      water: [[7, 2, 3], [8, 2, 3]],
      sodium: [[7, 2, 5], [8, 2, 5]],
      steam: [[7, 5, 3], [8, 5, 3]],
      coolant: [[7, 5, 5], [8, 5, 5]]
    },
    waterSpace: [[3, 2, 3], [5, 2, 3], [3, 2, 5], [5, 2, 5], [3, 3, 3, 5, 3, 5]],
    waterOutline: [3, 2, 3, 5, 3, 5],
    steamSpace: [[3, 5, 3, 5, 5, 5]],
    flows: {
      water: { from: [9.0, 2.5, 3.5], motion: [-0.1, 0, 0], life: 25 },
      sodium: { from: [9.0, 2.5, 5.5], motion: [-0.1, 0, 0], life: 25 },
      steam: { from: [7.0, 5.5, 3.5], motion: [0.1, 0, 0], life: 15 },
      coolant: { from: [7.0, 5.5, 5.5], motion: [0.1, 0, 0], life: 15 }
    }
  }

  let valveState = mode => 'mekanism:boiler_valve[mode=' + mode + ']'
  let pos = (util, p) => util.select.position(p[0], p[1], p[2])
  let runFlow = (scene, key, ticks) => {
    let f = B.flows[key]
    let colour = key === 'sodium' ? 'hot' : key === 'coolant' ? 'cool' : key
    flow(scene, colour, f.from, f.motion, ticks, f.life)
  }

  let boilerBasics = (scene, util) => {
    scene.configureBasePlate(0, 0, 9)
    scene.showBasePlate()
    let pipes = modelDataBlocks(scene, util, B.pipes)
    let boiler = box(util, B.x1, B.y1, B.z1, B.x2, B.y2, B.z2)
    scene.idle(10)

    // 1 What it does: finished boiler, filled and running, then taken apart
    scene.world.setBlocks(boxes(util, B.waterSpace), 'minecraft:water', false)
    scene.world.setBlocks(boxes(util, B.steamSpace), 'mekanism:steam', false)
    scene.world.showSection(boiler, Facing.down)
    pipes('all', true)
    scene.idle(15)
    runFlow(scene, 'water', 100)
    runFlow(scene, 'sodium', 100)
    runFlow(scene, 'steam', 100)
    runFlow(scene, 'coolant', 100)
    scene.text(90, 'The ' + c('block', 'Thermoelectric Boiler') + ' turns ' + c('water', 'Water') + ' into ' +
      c('steam', 'Steam') + ' with heat, usually from ' + c('hot', 'Superheated Sodium') + ' out of a Fission Reactor.',
      [4, 6.5, 4])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(100)
    scene.world.hideSection(boiler, Facing.up)
    pipes('all', false)
    scene.idle(20)
    scene.world.setBlocks(boxes(util, B.waterSpace.concat(B.steamSpace)), 'minecraft:air', false)
    scene.idle(10)

    // 2 Frame: casing floor, corner columns, roof ring
    scene.world.showSection(boxes(util, B.casingFloor), Facing.down)
    scene.idle(10)
    scene.world.showSection(boxes(util, B.columns), Facing.down)
    scene.idle(10)
    let roofRing = box(util, B.x1, 6, B.z1, B.x2, 6, B.z2).substract(boxes(util, [B.roofCentre]))
    scene.world.showSection(roofRing, Facing.down)
    scene.idle(15)
    scene.text(90, 'Build a hollow box. The edges must be ' + c('block', 'Boiler Casing') +
      '; floor, walls and roof can be casing or ' + c('block', 'Structural Glass') + '.', [2, 4, 2])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(100)

    // 3 Superheating Elements
    scene.world.showSection(boxes(util, B.elements), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.GREEN, 'elements', boxes(util, B.elements), 160)
    scene.text(80, c('block', 'Superheating Elements') + ' sit at the bottom, in the water part. At least one is ' +
      'required, and they must all touch in one group.', [4, 2.5, 4])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(90)
    scene.text(70, 'Each element raises the ' + c('mode', 'Boil Capacity') + ': more elements, more steam per tick.',
      [4, 2.5, 4])
      .placeNearTarget()
    scene.idle(80)

    // 4 Pressure Dispersers: split water part / steam part
    scene.world.showSection(boxes(util, B.dispersers), Facing.down)
    scene.idle(15)
    scene.text(90, 'A full layer of ' + c('block', 'Pressure Dispersers') + ' fills the whole inside. It splits the boiler: ' +
      c('water', 'Water') + ' below, ' + c('steam', 'Steam') + ' above.', [4, 4.5, 4])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(100)
    scene.overlay.showOutline(PonderPalette.BLUE, 'water', boxes(util, [B.waterOutline]), 90)
    scene.overlay.showOutline(PonderPalette.WHITE, 'steam', boxes(util, B.steamSpace), 90)
    scene.text(80, 'Leave the rest of the inside empty. More room on each side means bigger ' + c('water', 'Water') +
      ' and ' + c('steam', 'Steam') + ' tanks.', [4, 5.5, 4])
      .placeNearTarget()
    scene.idle(90)

    // 5 Walls and roof, layer by layer, valve spots left open
    let valveList = [B.valves.waterIn, B.valves.sodiumIn, B.valves.steam, B.valves.coolant]
    for (let y = 2; y <= 5; y++) {
      let s = box(util, B.x1, y, B.z1, B.x2, y, B.z2).substract(box(util, B.x1 + 1, y, B.z1 + 1, B.x2 - 1, y, B.z2 - 1))
      for (let i = 0; i < B.columns.length; i++) s = s.substract(util.select.position(B.columns[i][0], y, B.columns[i][2]))
      for (let i = 0; i < valveList.length; i++) {
        if (valveList[i][1] === y) s = s.substract(pos(util, valveList[i]))
      }
      scene.world.showSection(s, Facing.down)
      scene.idle(6)
    }
    scene.world.showSection(boxes(util, [B.roofCentre]), Facing.down)
    scene.idle(15)
    scene.text(60, 'Close the walls and roof, leaving room for the valves.', [2, 4, 4])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(70)

    // 6 Valves: all start as Input, the top two get cycled with the Configurator
    scene.rotateCameraY(180)
    scene.idle(25)
    for (let i = 0; i < valveList.length; i++) scene.world.setBlocks(pos(util, valveList[i]), valveState('input'), false)
    for (let i = 0; i < valveList.length; i++) {
      scene.world.showSection(pos(util, valveList[i]), Facing.west)
      scene.idle(6)
    }
    scene.idle(10)
    scene.text(70, c('block', 'Boiler Valves') + ' are the ports. They go in the walls, never on an edge.', [7, 3.5, 4])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(80)

    scene.text(100, 'Sneak + right-click with a ' + c('block', 'Configurator') + ' to cycle the mode: ' +
      c('mode', 'Input') + ', ' + c('mode', 'Output Steam') + ', ' + c('mode', 'Output Coolant') + '.', [7, 5.5, 3.5])
      .placeNearTarget()
    scene.idle(20)
    scene.showControls(30, [7, 5.5, 3.5], 'right').rightClick().withItem('mekanism:configurator').whileSneaking()
    scene.idle(15)
    scene.world.setBlocks(pos(util, B.valves.steam), valveState('output_steam'), false)
    scene.idle(25)
    scene.showControls(30, [7, 5.5, 5.5], 'right').rightClick().withItem('mekanism:configurator').whileSneaking()
    scene.idle(15)
    scene.world.setBlocks(pos(util, B.valves.coolant), valveState('output_steam'), false)
    scene.idle(20)
    scene.showControls(30, [7, 5.5, 5.5], 'right').rightClick().withItem('mekanism:configurator').whileSneaking()
    scene.idle(15)
    scene.world.setBlocks(pos(util, B.valves.coolant), valveState('output_coolant'), false)
    scene.idle(20)

    scene.overlay.showOutline(PonderPalette.INPUT, 'in', boxes(util, [B.valves.waterIn, B.valves.sodiumIn]), 80)
    scene.overlay.showOutline(PonderPalette.RED, 'steam', pos(util, B.valves.steam), 80)
    scene.overlay.showOutline(PonderPalette.MEDIUM, 'coolant', pos(util, B.valves.coolant), 80)
    scene.text(70, 'Here: two ' + c('mode', 'Input') + ' valves below, ' + c('mode', 'Output Steam') + ' and ' +
      c('mode', 'Output Coolant') + ' above.', [7, 4, 4])
      .placeNearTarget()
    scene.idle(80)

    // 7 Inputs: water and superheated sodium
    pipes(['water', 'sodium'], true)
    scene.idle(10)
    runFlow(scene, 'water', 110)
    runFlow(scene, 'sodium', 110)
    scene.text(90, c('water', 'Water') + ' and ' + c('hot', 'Superheated Sodium') + ' both go in through ' +
      c('mode', 'Input') + ' valves. Any input valve takes either one.', [8, 2.5, 4])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(20)
    scene.world.setBlocks(boxes(util, B.waterSpace.slice(0, 4)), 'minecraft:water', false)
    scene.idle(12)
    scene.world.setBlocks(boxes(util, [B.waterSpace[4]]), 'minecraft:water', false)
    scene.idle(70)

    // 8 Outputs: steam and cooled sodium, pushed out by the valves
    pipes(['steam', 'coolant'], true)
    scene.world.setBlocks(boxes(util, B.steamSpace), 'mekanism:steam', false)
    scene.idle(10)
    runFlow(scene, 'water', 120)
    runFlow(scene, 'sodium', 120)
    runFlow(scene, 'steam', 120)
    runFlow(scene, 'coolant', 120)
    scene.text(100, 'Output valves push on their own: ' + c('steam', 'Steam') + ' to your Industrial Turbine, cooled ' +
      c('cool', 'Sodium') + ' back to the reactor.', [8, 5.5, 4])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(110)

    // 9 Without a reactor: any heat source works
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.text(100, 'No reactor? Heat into any casing or valve boils water too, e.g. a ' + c('block', 'Resistive Heater') +
      ' through a ' + c('block', 'Thermodynamic Conductor') + '. The elements still cap the boil rate.', [2, 3.5, 4])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(110)

    // Multibuilder Tool (mbtool:mbtool) shortcut
    scene.showControls(60, [2, 4.5, 4], 'down').rightClick().withItem('mbtool:mbtool')
    scene.text(110, 'Built one by hand? The ' + c('block', 'Multibuilder Tool') + ' places a whole boiler in one go. ' + c('num', 'Sneak + right-click') + ' it to pick the structure and load the blocks, charge it with FE, then right-click where it should go.', [2, 4.5, 4])
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)
    scene.markAsFinished()
  }

  Ponder.registry(event => {
    event.create([
      'kubejs:ponder_boiler',
      'mekanism:boiler_casing',
      'mekanism:boiler_valve',
      'mekanism:pressure_disperser',
      'mekanism:superheating_element'
    ])
      .scene('cura_boiler_basics', 'Thermoelectric Boiler', 'kubejs:cura_boiler', boilerBasics)
  })
})()
