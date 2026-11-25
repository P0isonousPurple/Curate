// Ponder: Pressure Chamber (PneumaticCraft: Repressurized). Structure doc: .ponder/structures/cura_pressure_chamber.md
// - cura_pressure_chamber (kubejs:cura_pressure_chamber, copy of the user's pc_simple_pressure_chamber.nbt): 5x5x5
//   chamber at x2-6 y1-5 z2-6 on a square 9x9 floor. Reinforced Valve [4,2,6] (south face), input interface [6,3,4]
//   (east face, mode 1 = IMPORT), output interface [2,3,4] (west face, mode 2 = EXPORT), two Air Compressors
//   [3,1,7] (facing east) and [5,1,7] (facing west) into a Pressure Tube [4,1,7] with a Safety Tube Module (south),
//   up through a second tube [4,2,7] into the valve. nbt edit: the user's re-save had a stray unformed valve at
//   [4,2,2]; it was replaced by a copy of the glass at [3,2,2].
// - Facts from PNC:R 8.2.24: patchouli entry manufacturing/pressure_chamber (sizes, edge/face rules, I/O faces,
//   1000 mL air per item moved, Reinforced Valve 5 -> 20 bar); PressureChamberValveBlockEntity.setupMultiBlock
//   (volume 16000 mL for 3x3x3, x (size-2)^3 above: 5x5x5 = 432000 = 27x); AirCompressorBlockEntity
//   .canConnectPneumatic (front only); lang safety_tube_module (vents at 4.9 bar); recipe compressed_iron_block
//   (2 bar); kubejs/server_scripts/recipes/curatio.js (Curatio III, 4 bar).
// - Chamber blocks are built unformed (wall_state=none, formed=false) and switched back to the saved formed states
//   with restoreBlocks when the last face is in (chapter 6).
// - The Pressure Tube's connections are not saved (computed in a live world), so tubeElement() sets them on the
//   block entity every frame and redraws the tube with its model data. The tube stays in the shown sections too
//   (its Safety Module is drawn by a block entity renderer). Experimental: errors log '[ponder pressure_chamber]'.
// - Chapters 1 and 10 use item entities (createItemEntity/removeEntity) inside the glass: [jar], not yet seen.
// - Default camera sees north and west (output interface). Valve, compressors and input interface are on the
//   south/east side: camera turns 180 for chapters 4-5, 7-9 and the first half of 10.
// - Chapter 11 hints at the Multibuilder Tool; its structure is installed by the user (not by this scene).
;(() => {
  // ---- Colour legend (text code, particle hex). Outlines: input INPUT, output GREEN, valve/frame WHITE,
  // interior/safety RED.
  let SEC = '§'
  let COL = {
    block: { code: 'e', hex: 0xFFFF55 },     // block and item names, as in the quests
    num: { code: '6', hex: 0xFFAA00 },       // numbers and key words
    air: { code: 'f', hex: 0xFFFFFF },       // compressed air
    input: { code: 'b', hex: 0x55FFFF },     // I face, items going in
    output: { code: 'a', hex: 0x55FF55 },    // O face, crafted items
    warn: { code: 'c', hex: 0xFF5555 }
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
  let Direction = Java.loadClass('net.minecraft.core.Direction')
  let LOG = '[ponder pressure_chamber] '

  // ---- Layout (from the structure doc's Regions)
  let L = {
    shell: [2, 1, 2, 6, 5, 6],
    interior: [3, 2, 3, 5, 4, 5],
    wallFloor: [[2, 1, 2, 6, 1, 6]],
    wallEdges: [[2, 2, 2, 2, 4, 2], [6, 2, 2, 6, 4, 2], [2, 2, 6, 2, 4, 6], [6, 2, 6, 6, 4, 6]],
    wallRoof: [[2, 5, 2, 6, 5, 2], [2, 5, 6, 6, 5, 6], [2, 5, 3, 2, 5, 5], [6, 5, 3, 6, 5, 5]],
    roofGlass: [3, 5, 3, 5, 5, 5],
    valve: [4, 2, 6],
    ifIn: [6, 3, 4],
    ifOut: [2, 3, 4],
    compressorE: [3, 1, 7],      // facing east, into the lower tube
    compressorW: [5, 1, 7],      // facing west, into the lower tube
    tubeLow: [4, 1, 7],          // Safety Module on its south side
    // Pressure Tubes and the sides each one connects on
    tubes: [
      { pos: [4, 1, 7], sides: ['EAST', 'WEST', 'UP'] },   // both compressors, up to the upper tube
      { pos: [4, 2, 7], sides: ['DOWN', 'NORTH'] }         // down to the lower tube, north into the valve
    ],
    // Each flow is a list of segments { from, motion, life }; every segment starts where the substance enters it.
    flows: {
      air: [
        { from: [3.9, 1.5, 7.5], motion: [0.05, 0, 0], life: 10 },     // east compressor front -> lower tube
        { from: [5.1, 1.5, 7.5], motion: [-0.05, 0, 0], life: 10 },    // west compressor front -> lower tube
        { from: [4.5, 1.7, 7.5], motion: [0, 0.05, 0], life: 14 },     // up into the upper tube
        { from: [4.5, 2.5, 7.3], motion: [0, 0, -0.05], life: 8 }      // upper tube -> valve
      ],
      input: [
        { from: [8.0, 3.5, 4.5], motion: [-0.06, 0, 0], life: 16 }     // into the I face (east)
      ],
      output: [
        { from: [2.0, 3.5, 4.5], motion: [-0.06, 0, 0], life: 16 }     // out of the O face (west)
      ]
    }
  }
  let STATE = {
    wall: 'pneumaticcraft:pressure_chamber_wall[wall_state=none]',
    glass: 'pneumaticcraft:pressure_chamber_glass[formed=false]',
    valve: 'pneumaticcraft:reinforced_pressure_chamber_valve[facing=north,formed=false]',
    compressorE: on => 'pneumaticcraft:air_compressor[facing=east,on=' + on + ']',
    compressorW: on => 'pneumaticcraft:air_compressor[facing=west,on=' + on + ']'
  }

  let centre = p => [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5]
  let shellSel = util => boxes(util, [L.shell])
  let wallSel = util => boxes(util, L.wallFloor.concat(L.wallEdges, L.wallRoof))
  // The four side faces (y2-4 between the corner columns) minus valve and interfaces
  let facesSel = (util, y) => boxes(util, [[3, y, 2, 5, y, 2], [3, y, 6, 5, y, 6], [2, y, 3, 2, y, 5], [6, y, 3, 6, y, 5]])
    .substract(boxes(util, [L.valve, L.ifIn, L.ifOut]))
  let glassSel = util => facesSel(util, 2).add(facesSel(util, 3)).add(facesSel(util, 4)).add(boxes(util, [L.roofGlass]))
  let airSel = util => {
    let list = [L.compressorE, L.compressorW]
    for (let i = 0; i < L.tubes.length; i++) list.push(L.tubes[i].pos)
    return boxes(util, list)
  }
  let buildSel = util => box(util, 0, 1, 0, 8, 6, 8)

  let flow = (scene, key, from, motion, ticks, life) => {
    scene.particles.dust(ticks, COL[key].hex, from)
      .motion(motion)
      .lifetime(life || 30)
      .density(1)
      .physics(false)
  }
  let runFlows = (scene, ticks, which) => {
    for (let i = 0; i < which.length; i++) {
      let segs = L.flows[which[i]]
      for (let j = 0; j < segs.length; j++) flow(scene, which[i], segs[j].from, segs[j].motion, ticks, segs[j].life)
    }
  }
  let compressors = (scene, util, on) => {
    scene.world.setBlocks(boxes(util, [L.compressorE]), STATE.compressorE(on), false)
    scene.world.setBlocks(boxes(util, [L.compressorW]), STATE.compressorW(on), false)
  }

  // ---- Pressure Tube redraw. Their connections live only in a live world, so set them on each block entity
  // (setSideConnected) and draw the block with the block entity's model data. Returns show(on), a timeline step.
  let tubeElement = (scene, util) => {
    let tubes = []
    for (let i = 0; i < L.tubes.length; i++) {
      let p = L.tubes[i].pos
      tubes.push({ pos: util.grid.at(p[0], p[1], p[2]), sides: L.tubes[i].sides })
    }
    let on = false
    let failed = false
    scene.world.addElement().onRenderLast(ctx => {
      if (failed || !on) return
      try {
        let world = ctx.world
        let pose = ctx.graphics.pose()
        for (let t = 0; t < tubes.length; t++) {
          let pos = tubes[t].pos
          let be = world.getBlockEntity(pos)
          if (be == null) continue
          for (let i = 0; i < tubes[t].sides.length; i++) be.setSideConnected(Direction[tubes[t].sides[i]], true)
          pose.pushPose()
          pose.translate(pos.x, pos.y, pos.z)
          Client.getBlockRenderer().renderSingleBlock(world.getBlockState(pos), pose, ctx.buffer, LevelRenderer.getLightColor(world, pos), 655360, be.getModelData(), null)
          pose.popPose()
        }
      } catch (e) {
        failed = true
        console.error(LOG + 'tube redraw failed: ' + e)
      }
    })
    return show => scene.addInstruction(s => { on = show })
  }

  // ===================================================================================================
  let scenePressureChamber = (scene, util) => {
    scene.configureBasePlate(0, 0, 9)
    scene.showBasePlate()
    let tube = tubeElement(scene, util)
    scene.idle(10)

    // 1 What it does: finished, running build with an Iron Block being compressed, then hidden again
    compressors(scene, util, 'true')
    scene.world.showSection(buildSel(util), Facing.down)
    tube(true)
    scene.idle(15)
    let item = scene.world.createItemEntity([4.5, 3.2, 4.5], [0, 0, 0], 'minecraft:iron_block')
    runFlows(scene, 110, ['air'])
    scene.text(110, 'The ' + c('block', 'Pressure Chamber') + ' squeezes items with ' + c('air', 'compressed air') + ': Iron into Compressed Iron, Coal into Diamonds, and more.', [4.5, 5.5, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(60)
    scene.world.removeEntity(item)
    item = scene.world.createItemEntity([4.5, 2.3, 4.5], [0, 0, 0], 'pneumaticcraft:compressed_iron_block')
    scene.effects.indicateSuccess(util.grid.at(4, 2, 4))
    scene.idle(60)
    scene.world.removeEntity(item)
    scene.world.hideSection(buildSel(util), Facing.up)
    tube(false)
    scene.idle(20)
    // Rebuilt unformed; restoreBlocks(shell) brings the saved formed states back in chapter 6
    scene.world.setBlocks(wallSel(util), STATE.wall, false)
    scene.world.setBlocks(glassSel(util), STATE.glass, false)
    scene.world.setBlocks(boxes(util, [L.valve]), STATE.valve, false)
    compressors(scene, util, 'false')
    scene.idle(5)

    // 2 Frame: wall floor, corner columns, top ring
    scene.world.showSection(boxes(util, L.wallFloor), Facing.down)
    scene.idle(10)
    scene.world.showSection(boxes(util, L.wallEdges), Facing.down)
    scene.idle(10)
    scene.world.showSection(boxes(util, L.wallRoof), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.WHITE, 'shell', shellSel(util), 90)
    scene.text(90, 'Build a hollow cube: ' + c('num', '3×3×3, 4×4×4 or 5×5×5') + '. Edges and corners must be ' + c('block', 'Pressure Chamber Walls') + ' or ' + c('block', 'Glass') + '.', [2, 5.5, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)

    // 3 Faces: glass layer by layer (holes left for valve and interfaces), then the roof glass
    for (let y = 2; y <= 4; y++) {
      scene.world.showSection(facesSel(util, y), Facing.down)
      scene.idle(8)
    }
    scene.world.showSection(boxes(util, [L.roofGlass]), Facing.down)
    scene.idle(15)
    scene.text(100, 'Faces can be ' + c('block', 'Walls') + ' or ' + c('block', 'Glass') + ' (they\'re interchangeable), ' + c('block', 'Valves') + ' or ' + c('block', 'Interfaces') + '. The inside must stay ' + c('warn', 'empty') + '.', [4.5, 3.5, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(20)
    scene.overlay.showOutline(PonderPalette.RED, 'interior', boxes(util, [L.interior]), 80)
    scene.idle(90)

    // 4 Valve (south face)
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.world.showSection(boxes(util, [L.valve]), Facing.north)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.WHITE, 'valve', boxes(util, [L.valve]), 190)
    scene.text(90, 'At least one ' + c('block', 'Pressure Chamber Valve') + ', in a face (never an edge or corner). Air enters through it.', [4.5, 2.5, 7])
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)
    scene.text(90, 'A ' + c('block', 'Reinforced Valve') + ' raises the limit from ' + c('num', '5') + ' to ' + c('num', '20 bar') + '; walls, glass and interfaces stay the same.', [4.5, 2.5, 7])
      .placeNearTarget()
    scene.idle(100)

    // 5 Input interface (east face, I outwards)
    scene.world.showSection(boxes(util, [L.ifIn]), Facing.west)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.INPUT, 'in', boxes(util, [L.ifIn]), 210)
    scene.text(100, 'An ' + c('block', 'Interface') + ' imports on its ' + c('input', 'I') + ' face and exports on its ' + c('output', 'O') + ' face. Point the ' + c('input', 'I') + ' outwards and pipe or hopper items into it.', [7, 3.5, 4.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(110)
    scene.text(90, 'It only accepts ' + c('input', 'ingredients') + ' of chamber recipes, and every item moved costs ' + c('air', '1,000 mL') + ' of air.', [7, 3.5, 4.5])
      .placeNearTarget()
    scene.idle(100)

    // 6 Output interface (west face, O outwards), then the chamber forms
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.world.showSection(boxes(util, [L.ifOut]), Facing.east)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.GREEN, 'out', boxes(util, [L.ifOut]), 90)
    scene.text(90, 'Point the ' + c('output', 'O') + ' outwards for the output. It pushes ' + c('output', 'crafted items') + ' into the next inventory by itself.', [2, 3.5, 4.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)
    scene.world.restoreBlocks(shellSel(util))
    scene.effects.indicateSuccess(util.grid.at(L.ifOut[0], L.ifOut[1], L.ifOut[2]))
    scene.idle(10)
    scene.text(70, 'Complete: the blocks join into ' + c('num', 'one chamber') + '.', [4.5, 5.5, 2])
      .placeNearTarget()
    scene.idle(80)

    // 7 Air: compressors and tube on the south side
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.world.showSection(airSel(util), Facing.down)
    tube(true)
    scene.idle(15)
    compressors(scene, util, 'true')
    runFlows(scene, 110, ['air'])
    scene.text(110, c('block', 'Air Compressors') + ' burn any furnace fuel and only output from their ' + c('num', 'front') + '. Aim it at a ' + c('block', 'Pressure Tube') + ' leading to the valve.', [4.5, 3, 7.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)

    // 8 Safety Tube Module
    runFlows(scene, 90, ['air'])
    scene.overlay.showOutline(PonderPalette.RED, 'tube', boxes(util, [L.tubeLow]), 90)
    scene.text(90, 'A plain ' + c('block', 'Pressure Tube') + ' bursts above ' + c('warn', '5 bar') + '. The ' + c('block', 'Safety Tube Module') + ' vents at ' + c('num', '4.9 bar') + ', but vented air is wasted fuel.', [4.5, 1.5, 8])
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)

    // 9 Pressure and chamber size
    runFlows(scene, 190, ['air'])
    scene.overlay.showOutline(PonderPalette.WHITE, 'valve', boxes(util, [L.valve]), 90)
    scene.text(90, 'Every recipe needs a minimum pressure (shown in JEI): ' + c('block', 'Compressed Iron') + ' ' + c('num', '2 bar') + ', ' + c('block', 'Curatio III') + ' ' + c('num', '4 bar') + '.', [4.5, 2.5, 7])
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)
    scene.overlay.showOutline(PonderPalette.WHITE, 'shell', shellSel(util), 90)
    scene.text(90, 'A 3×3×3 holds ' + c('air', '16,000 mL') + '; this 5×5×5 holds ' + c('num', '27×') + ' that, so it fills slower but loses less per item moved.', [4.5, 5.5, 6])
      .placeNearTarget()
    scene.idle(100)

    // 10 Running: Iron Block in through the I face (east), Compressed Iron Block out through the O face (west)
    runFlows(scene, 40, ['input'])
    scene.overlay.showOutline(PonderPalette.INPUT, 'in', boxes(util, [L.ifIn]), 60)
    scene.text(130, c('block', 'Iron Block') + ' in through the ' + c('input', 'I') + ' face, ' + c('block', 'Compressed Iron Block') + ' out through the ' + c('output', 'O') + ' face.', [4.5, 5.5, 4.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(40)
    item = scene.world.createItemEntity([4.5, 3.2, 4.5], [0, 0, 0], 'minecraft:iron_block')
    scene.idle(40)
    scene.world.removeEntity(item)
    item = scene.world.createItemEntity([4.5, 2.3, 4.5], [0, 0, 0], 'pneumaticcraft:compressed_iron_block')
    scene.effects.indicateSuccess(util.grid.at(4, 2, 4))
    scene.idle(20)
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.world.removeEntity(item)
    runFlows(scene, 40, ['output'])
    scene.overlay.showOutline(PonderPalette.GREEN, 'out', boxes(util, [L.ifOut]), 50)
    scene.idle(55)

    // 11 Multibuilder Tool shortcut
    scene.showControls(60, [4.5, 6.5, 4.5], 'down').rightClick().withItem('mbtool:mbtool')
    scene.text(110, 'The ' + c('block', 'Multibuilder Tool') + ' can place the whole chamber for you. ' + c('num', 'Sneak + right-click') + ' it to pick the structure and load the blocks, charge it with FE, then right-click where it should go.', [4.5, 5.5, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)
    scene.markAsFinished()
  }

  Ponder.registry(event => {
    event.create([
      'kubejs:ponder_pressure_chamber',
      'pneumaticcraft:pressure_chamber_wall',
      'pneumaticcraft:pressure_chamber_glass',
      'pneumaticcraft:pressure_chamber_valve',
      'pneumaticcraft:reinforced_pressure_chamber_valve',
      'pneumaticcraft:pressure_chamber_interface'
    ])
      .scene('cura_pressure_chamber', 'Pressure Chamber', 'kubejs:cura_pressure_chamber', scenePressureChamber)
  })
})()
