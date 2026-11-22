// Ponder: Supercritical Phase Shifter (Mekanism). Structure doc: .ponder/structures/cura_sps.md
// - cura_sps (kubejs:cura_sps): 7x7x7 SPS at x2-8 y1-7 z2-8 on an 11x11 floor.
// - Top port (input) carries the Supercharged Coil underneath and the energy cable on top; the north port takes
//   polonium (input); the south port is the antimatter output (blockstate active=true = output model).
// - Ports switch mode with sneak + right-click (TileEntitySPSPort.onSneakRightClick, "Toggled SPS Port mode to").
//   Output ports push antimatter themselves (addChemicalTargetCapability), so the tube needs no Pull side.
// - A coil with no port next to it stops formation (lang sps.mekanism.invalid_disconnected_coil).
// - Numbers: config/mekanism/general.toml [sps] inputPerAntimatter 1000, energyPerInput 1,000,000 J;
//   feConversionRate 2.5 -> 1 mB antimatter = 1 GJ = 400M FE. Wording follows the chapter 3 quest "Antimatter".
// - Default camera sees the north and west faces: polonium (north) is in view, the antimatter port (south) needs
//   rotateCameraY(180) in chapters 4 and 7.
;(() => {
  // ---- Colour legend (text code, particle hex). Outlines: input ports INPUT, output port OUTPUT, coil RED.
  let SEC = '§'
  let COL = {
    block: { code: 'e', hex: 0xFFFF55 },     // block names, as in the quests
    num: { code: '6', hex: 0xFFAA00 },       // numbers and key words
    polonium: { code: 'b', hex: 0x55FFFF },
    antimatter: { code: 'd', hex: 0xFF55FF },
    energy: { code: 'c', hex: 0xFF5555 },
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
  let flatten = groups => {
    let out = []
    let names = Object.keys(groups)
    for (let n = 0; n < names.length; n++) out = out.concat(groups[names[n]])
    return out
  }

  let LevelRenderer = Java.loadClass('net.minecraft.client.renderer.LevelRenderer')
  let LOG = '[ponder sps] '

  // ---- Blocks whose model needs model data (Mekanism tubes, cables). Kept OUT of every showSection and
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

  // ---- Coloured dust drifting through a tube/cable: from [x,y,z] along [dx,dy,dz] blocks/tick for `ticks`.
  let flow = (scene, key, from, motion, ticks, life) => {
    scene.particles.dust(ticks, COL[key].hex, from)
      .motion(motion)
      .lifetime(life || 30)
      .density(1)
      .physics(false)
  }

  // ---- Layout (from the structure doc's Regions)
  let L = {
    size: 11, scale: 0.8,
    shell: [2, 1, 2, 8, 7, 8],                 // bounding box of the SPS
    portTop: [5, 7, 5],                        // input, coil underneath, cable on top
    portIn: [5, 4, 2],                         // polonium input (north face)
    portOut: [5, 4, 8],                        // antimatter output (south face)
    coil: [5, 6, 5],
    pipes: {
      energy: [[5, 8, 5], [5, 9, 5]],
      polonium: [[5, 4, 0], [5, 4, 1]],
      antimatter: [[5, 4, 9], [5, 4, 10]]
    },
    flows: {
      energy: { from: [5.5, 10.0, 5.5], motion: [0, -0.1, 0], life: 20 },
      polonium: { from: [5.5, 4.5, 0.0], motion: [0, 0, 0.1], life: 20 },
      antimatter: { from: [5.5, 4.5, 9.0], motion: [0, 0, 0.1], life: 15 }
    }
  }
  let PORT_IN = 'mekanism:sps_port[active=false]'
  let PORT_OUT = 'mekanism:sps_port[active=true]'

  let centre = p => [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5]
  let parts = () => [L.portTop, L.portIn, L.portOut, L.coil]
  // The SPS without ports and coil (interior air is included, harmless)
  let shellSel = util => box(util, L.shell[0], L.shell[1], L.shell[2], L.shell[3], L.shell[4], L.shell[5])
    .substract(boxes(util, parts()))
  let layerSel = (util, y) => box(util, L.shell[0], y, L.shell[2], L.shell[3], y, L.shell[5])
    .substract(boxes(util, parts()))
  let allSel = util => shellSel(util).add(boxes(util, parts()))
  let runFlows = (scene, ticks, which) => {
    for (let i = 0; i < which.length; i++) {
      let f = L.flows[which[i]]
      flow(scene, which[i], f.from, f.motion, ticks, f.life)
    }
  }

  let sceneSps = (scene, util) => {
    scene.configureBasePlate(0, 0, L.size)
    scene.scaleSceneView(L.scale)
    scene.showBasePlate()
    let pipes = modelDataBlocks(scene, util, L.pipes)
    scene.idle(10)

    // 1 What it does: finished SPS with all flows, then hidden again
    scene.world.showSection(allSel(util), Facing.down)
    pipes('all', true)
    scene.idle(20)
    runFlows(scene, 100, ['energy', 'polonium', 'antimatter'])
    scene.text(100, 'The ' + c('block', 'Supercritical Phase Shifter') + ' (SPS) turns ' + c('polonium', 'Polonium') + ' into ' + c('antimatter', 'Antimatter') + ', using an ' + c('energy', 'enormous amount of power') + '.', [5.5, 7.5, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(110)
    scene.world.hideSection(allSel(util), Facing.up)
    pipes('all', false)
    scene.idle(20)
    // The south port is rebuilt as an input first and switched to output in chapter 4
    scene.world.setBlocks(boxes(util, [L.portOut]), PORT_IN, false)
    scene.idle(5)

    // 2 Shell: floor, then the walls layer by layer (ports, coil and top left out)
    for (let y = 1; y <= 6; y++) {
      scene.world.showSection(layerSel(util, y), Facing.down)
      scene.idle(y === 1 ? 12 : 6)
    }
    scene.idle(10)
    scene.text(120, 'A ' + c('num', '7x7x7') + ' box with the ' + c('num', 'corners cut off') + '. The frame is ' + c('block', 'SPS Casing') + '; the faces can be Casing or ' + c('block', 'Structural Glass') + '. JEI\'s multiblock preview shows the exact shape.', [2, 4, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(130)

    // 3 Coil, dropped in before the top closes
    scene.world.showSection(boxes(util, [L.coil]), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.RED, 'coil', boxes(util, [L.coil]), 100)
    scene.text(100, 'A ' + c('block', 'Supercharged Coil') + ' goes ' + c('num', 'inside') + ', against the port it will draw power from. A coil without a port ' + c('warn', 'stops the SPS from forming') + '.', centre(L.coil))
      .placeNearTarget().attachKeyFrame()
    scene.idle(110)

    // 4 Top and ports, then the north port switched to output
    scene.world.showSection(layerSel(util, 7), Facing.down)
    scene.idle(10)
    scene.world.showSection(boxes(util, [L.portTop, L.portIn, L.portOut]), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.INPUT, 'top', boxes(util, [L.portTop]), 90)
    scene.overlay.showOutline(PonderPalette.INPUT, 'in', boxes(util, [L.portIn]), 90)
    scene.overlay.showOutline(PonderPalette.INPUT, 'out', boxes(util, [L.portOut]), 90)
    scene.text(90, 'Close the top. ' + c('block', 'SPS Ports') + ' can go in any face; they start as ' + c('num', 'Input') + '.', centre(L.portIn))
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.showControls(60, [5.5, 5.0, 8.5], 'down').rightClick().withItem('mekanism:configurator').whileSneaking()
    scene.idle(20)
    scene.world.setBlocks(boxes(util, [L.portOut]), PORT_OUT, false)
    scene.overlay.showOutline(PonderPalette.OUTPUT, 'out', boxes(util, [L.portOut]), 80)
    scene.text(80, c('num', 'Sneak + right-click') + ' a port with a ' + c('block', 'Configurator') + ' to switch it to ' + c('num', 'Output') + '.', centre(L.portOut))
      .placeNearTarget()
    scene.idle(90)
    scene.rotateCameraY(180)
    scene.idle(25)

    // 5 Power
    pipes(['energy'], true)
    scene.idle(10)
    runFlows(scene, 100, ['energy'])
    scene.overlay.showOutline(PonderPalette.RED, 'coil', boxes(util, [L.coil, L.portTop]), 100)
    scene.text(100, c('energy', 'Power') + ' goes into the ' + c('num', 'port the coil sits on') + ', and the coil feeds it to the SPS. More ports with coils let it take in more power.', [5.5, 8.5, 5.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(110)

    // 6 Polonium in
    pipes(['polonium'], true)
    scene.idle(10)
    runFlows(scene, 80, ['energy', 'polonium'])
    scene.overlay.showOutline(PonderPalette.INPUT, 'in', boxes(util, [L.portIn]), 80)
    scene.text(80, 'Pipe ' + c('polonium', 'Polonium') + ' into an ' + c('num', 'Input') + ' port.', [5.5, 4.5, 0.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(90)

    // 7 Antimatter out (south side: camera turned)
    scene.rotateCameraY(180)
    scene.idle(25)
    pipes(['antimatter'], true)
    scene.idle(10)
    runFlows(scene, 80, ['energy', 'polonium', 'antimatter'])
    scene.overlay.showOutline(PonderPalette.OUTPUT, 'out', boxes(util, [L.portOut]), 80)
    scene.text(80, c('num', 'Output') + ' ports push ' + c('antimatter', 'Antimatter') + ' out by themselves: a plain tube is enough.', [5.5, 4.5, 9.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(90)

    // 8 Numbers
    scene.rotateCameraY(180)
    scene.idle(25)
    runFlows(scene, 130, ['energy', 'polonium', 'antimatter'])
    scene.text(130, c('antimatter', '1 mB Antimatter') + ' takes ' + c('polonium', '1000 mB Polonium') + ' and ' + c('energy', '1 GJ (400M FE)') + '. ' + c('num', '1000 mB') + ' of Antimatter in a ' + c('block', 'Chemical Crystallizer') + ' makes one ' + c('antimatter', 'Antimatter Pellet') + '.', [5.5, 7.5, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(140)
    // Multibuilder Tool (mbtool:mbtool) shortcut
    scene.showControls(60, [5.5, 7.5, 2], 'down').rightClick().withItem('mbtool:mbtool')
    scene.text(110, 'The ' + c('block', 'Multibuilder Tool') + ' can place the whole SPS shell for you. ' + c('num', 'Sneak + right-click') + ' it to pick the structure and load the blocks, charge it with FE, then right-click where it should go.', [5.5, 7.5, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)
    scene.markAsFinished()
  }

  Ponder.registry(event => {
    event.create([
      'kubejs:ponder_sps',
      'mekanism:sps_casing',
      'mekanism:sps_port',
      'mekanism:supercharged_coil'
    ])
      .scene('cura_sps', 'The Supercritical Phase Shifter', 'kubejs:cura_sps', sceneSps)
  })
})()
