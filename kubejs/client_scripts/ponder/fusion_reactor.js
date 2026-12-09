// Ponder: The Fusion Reactor (Mekanism Generators). Structure doc: .ponder/structures/cura_fusion.md
// - cura_fusion_reactor (kubejs:cura_fusion): reactor build, ports, laser rig, ignition, running, water cooling.
// Everything sits on the north (ports, adapter) and west (focus matrix, laser rig) faces: no camera turn.
// Port mode = `active` blockstate; power/steam only leave ports in output mode (TileEntityFusionReactorPort,
// Configurator sneak + right-click). The power port was saved in input mode; chapter 7 switches it in-scene.
// Logic adapter modes (jar): Disabled, Ready, Capacity, Depleted. Amplifier control_type 1 = Redstone NORMAL.
// Ignition energy (Mekanism 10.7.19 jar): the reactor lights when the plasma reaches 1e8 K (hard-coded in
// FusionReactorMultiblockData.tick) with a full Hohlraum in the controller; before ignition each Joule into the
// focus matrix adds 0.1 K, so one shot of 1e9 J = 400,000,000 FE (feConversionRate 2.5, config/Mekanism/
// general.toml). The pack displays FE (common.toml energyType). Amplifier: holds 5e9 J = 2 GFE, fires
// min(stored, Max) once stored >= Min and redstone allows; the GUI's Min/Max fields take the displayed unit.
// The lever is switched with setBlocks + a state string: modifyBlock crashes on it (AttachFace prints
// face=WALL, which the state parser rejects). Laser beams don't render in Ponder: drawn as red dust.
// Wording follows the quests "Fusion", "D-T Fuel" and "Water-Cooled Fusion".
;(() => {
  // ---- Colour legend (text code, particle hex). Outlines: fuel ports INPUT, power port OUTPUT,
  // focus matrix RED, controller and logic adapter WHITE.
  let SEC = '§'
  let COL = {
    block: { code: 'e', hex: 0xFFFF55 },     // block names, as in the quests
    num: { code: '6', hex: 0xFFAA00 },       // numbers and key words
    deuterium: { code: 'd', hex: 0xFF55FF },
    tritium: { code: 'a', hex: 0x55FF55 },
    fuel: { code: '5', hex: 0xAA00AA },      // D-T Fuel
    power: { code: 'b', hex: 0x55FFFF },
    laser: { code: 'c', hex: 0xFF5555 },
    water: { code: '9', hex: 0x5555FF },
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
  // Scene text: tr(n, English markup, [args]); see startup_scripts/ponder_lang.js
  let tr = (n, en, args) => global.curaPonderText('fusion_reactor', c, n, en, args)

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
  let LOG = '[ponder fusion] '

  // ---- Blocks whose model needs model data (Mekanism cables, tubes). Kept OUT of every showSection and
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

  // ---- Coloured dust drifting along a path: from [x,y,z] along [dx,dy,dz] blocks/tick, emitted for `ticks`.
  let flow = (scene, key, from, motion, ticks, life) => {
    scene.particles.dust(ticks, COL[key].hex, from)
      .motion(motion)
      .lifetime(life || 30)
      .density(1)
      .physics(false)
  }

  // ---- Layout (from the structure doc's Regions)
  let L = {
    controller: [11, 5, 4],
    portPower: [11, 2, 2], portD: [10, 3, 2], portT: [12, 3, 2],
    adapter: [11, 4, 2],
    matrix: [9, 3, 4],
    glass: [[9, 2, 4], [13, 2, 4], [11, 2, 6], [9, 3, 3], [9, 3, 5], [10, 3, 6, 12, 3, 6], [13, 3, 3, 13, 3, 5],
      [9, 4, 4], [13, 4, 4], [11, 4, 6], [10, 5, 4], [11, 5, 3], [11, 5, 5], [12, 5, 4]],
    tractors: [2, 3, 4, 5, 3, 4],
    amplifier: [6, 3, 4],
    support: [6, 1, 4, 6, 2, 4],
    lever: [7, 2, 4],
    lasersUp: [2, 1, 4, 5, 1, 4], lasersDown: [2, 5, 4, 6, 5, 4],
    lasersSouth: [2, 3, 2, 6, 3, 2], lasersNorth: [2, 3, 6, 6, 3, 6],
    pipes: {
      deuterium: [[10, 3, 0], [10, 3, 1]],
      tritium: [[12, 3, 0], [12, 3, 1]],
      power: [[11, 2, 0], [11, 2, 1]],
      laserCables: [[4, 0, 1], [4, 0, 2], [4, 0, 3], [4, 0, 4], [4, 0, 5], [4, 0, 6], [4, 0, 7],
        [2, 0, 4], [3, 0, 4], [5, 0, 4], [4, 1, 0], [4, 1, 1], [4, 1, 7], [4, 2, 1], [4, 2, 7],
        [2, 3, 1], [3, 3, 1], [4, 3, 1], [5, 3, 1], [6, 3, 1], [2, 3, 7], [3, 3, 7], [4, 3, 7], [5, 3, 7], [6, 3, 7],
        [4, 4, 1], [4, 4, 7], [4, 5, 1], [4, 5, 7],
        [4, 6, 1], [4, 6, 2], [4, 6, 3], [4, 6, 4], [4, 6, 5], [4, 6, 6], [4, 6, 7], [2, 6, 4], [3, 6, 4], [5, 6, 4], [6, 6, 4]]
    }
  }
  let specials = () => [L.controller, L.portPower, L.portD, L.portT, L.adapter, L.matrix]
  let noPipesSel = util => boxes(util, flatten(L.pipes))
  let floorSel = util => box(util, 0, 0, 0, 15, 0, 8).substract(noPipesSel(util))
  let buildSel = util => box(util, 0, 1, 0, 15, 6, 8).substract(noPipesSel(util))
  // One reactor layer (box incl. air) without controller, ports, adapter and matrix
  let reactorLayer = (util, y) => {
    let s = box(util, 9, y, 2, 13, y, 6)
    let skip = specials()
    for (let i = 0; i < skip.length; i++) if (skip[i][1] === y) s = s.substract(util.select.position(skip[i][0], skip[i][1], skip[i][2]))
    return s
  }
  let centre = p => [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5]
  let sel = (util, p) => boxes(util, [p])

  // Laser beams: 1 block from each laser to its target in the y3 z4 row
  let laserBeams = (scene, ticks) => {
    for (let x = 2; x <= 5; x++) flow(scene, 'laser', [x + 0.5, 2.0, 4.5], [0, 0.1, 0], ticks, 10)
    for (let x = 2; x <= 6; x++) {
      flow(scene, 'laser', [x + 0.5, 5.0, 4.5], [0, -0.1, 0], ticks, 10)
      flow(scene, 'laser', [x + 0.5, 3.5, 3.0], [0, 0, 0.1], ticks, 10)
      flow(scene, 'laser', [x + 0.5, 3.5, 6.0], [0, 0, -0.1], ticks, 10)
    }
  }
  let ignitionBeam = (scene, ticks) => flow(scene, 'laser', [7.0, 3.5, 4.5], [0.1, 0, 0], ticks, 20)
  let fuelFlows = (scene, ticks) => {
    flow(scene, 'deuterium', [10.5, 3.5, 0.0], [0, 0, 0.1], ticks, 20)
    flow(scene, 'tritium', [12.5, 3.5, 0.0], [0, 0, 0.1], ticks, 20)
  }
  let powerFlow = (scene, ticks) => flow(scene, 'power', [11.5, 2.5, 2.0], [0, 0, -0.1], ticks, 15)
  let setActive = (scene, util, p, on) => scene.world.modifyBlock(p, s => s.with('active', on ? 'true' : 'false'), false)

  // ===================================================================================================
  let sceneFusion = (scene, util) => {
    scene.configureBasePlate(0, 0, 16)
    scene.removeShadow()
    scene.scaleSceneView(0.7)
    scene.world.showSection(floorSel(util), Facing.up)
    let pipes = modelDataBlocks(scene, util, L.pipes)
    scene.idle(10)

    // 1 What it is: finished, running build, then hidden again
    setActive(scene, util, L.portPower, true)
    scene.world.showSection(buildSel(util), Facing.down)
    pipes('all', true)
    scene.idle(20)
    laserBeams(scene, 100)
    fuelFlows(scene, 100)
    powerFlow(scene, 100)
    scene.text(100, tr(1, 'The {block|Fusion Reactor} burns {deuterium|Deuterium} and {tritium|Tritium} into huge amounts of {power|power}. A {laser|laser} starts it.'), [11.5, 5.5, 4.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(110)
    scene.world.hideSection(buildSel(util), Facing.up)
    pipes('all', false)
    scene.idle(20)
    setActive(scene, util, L.portPower, false)
    setActive(scene, util, L.controller, false)
    scene.idle(5)

    // 2 Shape: frames layer by layer (glass included, explained next)
    for (let y = 1; y <= 4; y++) {
      scene.world.showSection(reactorLayer(util, y), Facing.down)
      scene.idle(8)
    }
    scene.idle(10)
    scene.overlay.showOutline(PonderPalette.WHITE, 'reactor', box(util, 9, 1, 2, 13, 4, 6), 90)
    scene.text(90, tr(2, 'A {num|5x5x5} with the edges cut off, made of {block|Fusion Reactor Frames}. Copy the shape from JEI\'s multiblock preview.'), [9, 3, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)

    // 3 Glass
    scene.overlay.showOutline(PonderPalette.WHITE, 'glass', boxes(util, L.glass), 70)
    scene.text(70, tr(3, 'Faces (not edges) can be {block|Reactor Glass}.'), [9, 3.5, 3.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(80)

    // 4 Controller + Hohlraum
    scene.world.showSection(reactorLayer(util, 5), Facing.down)
    scene.idle(15)
    scene.world.showSection(sel(util, L.controller), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.WHITE, 'ctrl', sel(util, L.controller), 120)
    scene.showControls(60, [11.5, 6, 4.5], 'down').rightClick().withItem('mekanismgenerators:hohlraum')
    scene.text(120, tr(4, 'One {block|Controller} goes in the centre of the top. Fill a {block|Hohlraum} with {fuel|D-T Fuel} (in a Chemical Tank\'s fill slot) and put it in.'), centre(L.controller))
      .placeNearTarget().attachKeyFrame()
    scene.idle(130)

    // 5 Ports
    scene.world.showSection(boxes(util, [L.portPower, L.portD, L.portT]), Facing.south)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.INPUT, 'portD', sel(util, L.portD), 80)
    scene.overlay.showOutline(PonderPalette.INPUT, 'portT', sel(util, L.portT), 80)
    scene.overlay.showOutline(PonderPalette.INPUT, 'portP', sel(util, L.portPower), 80)
    scene.text(80, tr(5, '{block|Fusion Reactor Ports} move fuel, water, steam and power. They start in {num|input} mode.'), centre(L.portPower))
      .placeNearTarget().attachKeyFrame()
    scene.idle(90)

    // 6 Fuel in
    pipes(['deuterium', 'tritium'], true)
    scene.idle(10)
    fuelFlows(scene, 110)
    scene.overlay.showOutline(PonderPalette.INPUT, 'portD', sel(util, L.portD), 110)
    scene.overlay.showOutline(PonderPalette.INPUT, 'portT', sel(util, L.portT), 110)
    scene.text(110, tr(6, 'Pipe {deuterium|Deuterium} and {tritium|Tritium} into ports, one each: the reactor mixes them itself. Premixed {fuel|D-T Fuel} works too.'), [11.5, 3.5, 0.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)

    // 7 Power out: port to output mode
    pipes(['power'], true)
    scene.idle(10)
    scene.showControls(60, [11.5, 2.5, 1.9], 'down').rightClick().withItem('mekanism:configurator').whileSneaking()
    scene.idle(20)
    setActive(scene, util, L.portPower, true)
    scene.overlay.showOutline(PonderPalette.OUTPUT, 'portP', sel(util, L.portPower), 110)
    powerFlow(scene, 110)
    scene.text(110, tr(7, '{power|Power} and {steam|Steam} only leave ports in {num|output} mode. {num|Sneak + right-click} the port with a {block|Configurator} to switch it.'), centre(L.portPower))
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)

    // 8 Logic Adapter
    scene.world.showSection(sel(util, L.adapter), Facing.south)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.WHITE, 'adapter', sel(util, L.adapter), 100)
    scene.text(100, tr(8, 'A {block|Logic Adapter} gives a redstone signal: {num|Ready} (hot enough to ignite), {num|Capacity} or {num|Depleted}.'), centre(L.adapter))
      .placeNearTarget().attachKeyFrame()
    scene.idle(110)

    // 9 Focus Matrix
    scene.world.showSection(sel(util, L.matrix), Facing.east)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.RED, 'matrix', sel(util, L.matrix), 70)
    scene.text(70, tr(9, 'The {block|Laser Focus Matrix} in a face takes the ignition {laser|laser}.'), centre(L.matrix))
      .placeNearTarget().attachKeyFrame()
    scene.idle(80)

    // 10 Laser rig
    scene.world.showSection(boxes(util, [L.support, L.amplifier]), Facing.down)
    scene.idle(10)
    scene.world.showSection(boxes(util, [L.tractors]), Facing.down)
    scene.idle(15)
    let rigParts = [L.lasersUp, L.lasersDown, L.lasersSouth, L.lasersNorth]
    for (let i = 0; i < rigParts.length; i++) {
      scene.world.showSection(boxes(util, [rigParts[i]]), Facing.down)
      scene.idle(8)
    }
    scene.idle(5)
    laserBeams(scene, 120)
    scene.overlay.showOutline(PonderPalette.RED, 'amp', sel(util, L.amplifier), 120)
    scene.text(120, tr(10, '{block|Lasers} charge a {block|Laser Amplifier}. {block|Laser Tractor Beams} merge several beams and pass them on.'), centre(L.amplifier))
      .placeNearTarget().attachKeyFrame()
    scene.idle(130)
    pipes(['laserCables'], true)
    scene.idle(10)
    laserBeams(scene, 70)
    scene.text(70, tr(11, 'Power the {block|Lasers} with cables.'), [4.5, 6.5, 1.5])
      .placeNearTarget()
    scene.idle(80)

    // 11 Ignition
    scene.world.showSection(sel(util, L.lever), Facing.west)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.RED, 'amp', sel(util, L.amplifier), 120)
    scene.text(120, tr(12, 'Ignition needs at least {num|400 MFE} ({num|400,000,000 FE}) in one shot: that heats the plasma to {num|100 MK}. Let the {block|Laser Amplifier} charge that much first (it holds {num|2 GFE}).'), centre(L.amplifier))
      .placeNearTarget().attachKeyFrame()
    scene.idle(130)
    scene.overlay.showOutline(PonderPalette.RED, 'amp', sel(util, L.amplifier), 120)
    scene.text(120, tr(17, 'Either set its redstone mode to {num|Normal} and fire it with a signal, or leave it on {num|Ignored} and enter {num|400000000} as {num|Min} in its GUI: then it fires by itself once it is that full.'), centre(L.amplifier))
      .placeNearTarget()
    scene.idle(130)
    scene.overlay.showOutline(PonderPalette.WHITE, 'ctrl', sel(util, L.controller), 90)
    scene.text(90, tr(18, 'The shot only lights the reactor if the {block|Controller} holds a full {block|Hohlraum}: its {fuel|D-T Fuel} starts the burn.'), centre(L.controller))
      .placeNearTarget()
    scene.idle(100)
    scene.showControls(40, [7.5, 2.5, 4.5], 'down').rightClick()
    scene.idle(15)
    scene.world.setBlocks(sel(util, L.lever), 'minecraft:lever[face=wall,facing=east,powered=true]', false)
    scene.effects.indicateRedstone(util.grid.at(7, 2, 4))
    scene.idle(5)
    ignitionBeam(scene, 30)
    scene.idle(30)
    setActive(scene, util, L.controller, true)
    scene.effects.indicateSuccess(util.grid.at(11, 5, 4))
    scene.text(70, tr(13, 'Flip the lever: the amplifier fires into the matrix and the reactor {laser|ignites}.'), centre(L.matrix))
      .placeNearTarget()
    scene.idle(80)
    scene.world.setBlocks(sel(util, L.lever), 'minecraft:lever[face=wall,facing=east,powered=false]', false)

    // 12 Running
    fuelFlows(scene, 120)
    powerFlow(scene, 120)
    scene.text(120, tr(14, 'The {block|Hohlraum} burns up and the reactor runs on its fuel. Set the {num|injection rate} in the controller (even numbers): higher = hotter = more {power|power}.'), centre(L.controller))
      .placeNearTarget().attachKeyFrame()
    scene.idle(130)

    // 13 Water cooling (text only: the build has no water/steam ports)
    fuelFlows(scene, 110)
    powerFlow(scene, 110)
    scene.text(110, tr(15, 'Pipe {water|Water} into a port and take {steam|Steam} out of an output port to your turbines: about {num|3x} the power.'), [13, 3.5, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)
    // Multibuilder Tool (mbtool:mbtool) shortcut
    scene.showControls(60, [11.5, 5.5, 4.5], 'down').rightClick().withItem('mbtool:mbtool')
    scene.text(130, tr(16, 'The {block|Multibuilder Tool} can place the reactor and its frame for you. {num|Sneak + right-click} it to pick the structure and load the blocks, charge it with FE, then right-click where it should go. The Hohlraum and the laser setup are still up to you.'), [11.5, 5.5, 4.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(140)
    scene.markAsFinished()
  }

  // ---- Registration: every part of the reactor and the laser rig, plus the ponder index entry (tags.js)
  let ITEMS = [
    'kubejs:ponder_fusion_reactor',
    'mekanismgenerators:fusion_reactor_controller',
    'mekanismgenerators:fusion_reactor_frame',
    'mekanismgenerators:fusion_reactor_port',
    'mekanismgenerators:fusion_reactor_logic_adapter',
    'mekanismgenerators:laser_focus_matrix',
    'mekanismgenerators:hohlraum',
    'mekanismgenerators:reactor_glass',
    'mekanism:laser',
    'mekanism:laser_amplifier',
    'mekanism:laser_tractor_beam'
  ]

  Ponder.registry(event => {
    event.create(ITEMS)
      .scene('cura_fusion_reactor', 'The Fusion Reactor', 'kubejs:cura_fusion', sceneFusion)
  })
})()
