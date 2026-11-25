// Ponder: Menril processing (Integrated Dynamics). Structure docs: .ponder/structures/cura_menril_manual.md,
// .ponder/structures/cura_menril_automated.md
// - cura_menril_manual (kubejs:cura_menril_manual): Drying Basin (2,1,2) west of a Squeezer (3,1,2, axis=x).
//   Squeezer plate: blockstate height 1 (top) .. 7 (bottom); 6 jumps squeeze the item (user-confirmed).
//   Resin leaves along the squeezer's axis, both directions (BlockEntitySqueezer$Ticker reads AXIS).
// - cura_menril_automated (kubejs:cura_menril_automated): Mechanical Squeezer (3,2,2) auto-ejects resin
//   (block entity autoEjectFluids=1, GUI "Auto-eject Fluid") into the Mechanical Drying Basin (2,2,2).
//   Transporter (4,2,2) pulls logs from the input chest below (down side PULL); transporters (3,1,2) and
//   (2,1,2) pull from the machine above (up side PULL) and push west into the output chest (1,1,2); the
//   east side of (3,1,2) is NONE so chunks don't go into the input chest. Power: Ultimate Energy Cube (4,1,3)
//   -> universal cables (2..4,2,3) behind the machines (south), so chapter 4 turns the camera.
// - Numbers from the jar's recipes and config/integrateddynamics-common.toml: log -> 1000 mB resin + 2 chunks
//   + 2x 50% chunk, 15 t; 1000 mB resin -> 1 Block of Crystallized Menril (mechanical 15 t, manual 150 t);
//   80 FE/t per machine.
// - Transporters and cables need model data: kept out of every showSection, drawn by modelDataBlocks.
;(() => {
  // ---- Colour legend (text code, particle hex). Outlines: input transporter INPUT, output side OUTPUT,
  // energy RED, machines WHITE.
  let SEC = '§'
  let COL = {
    block: { code: 'e', hex: 0xFFFF55 },     // block names, as in the quests
    num: { code: '6', hex: 0xFFAA00 },       // numbers and key words
    log: { code: '7', hex: 0xAAAAAA },       // Menril Log
    resin: { code: 'b', hex: 0x55FFFF },     // Menril Resin
    crystal: { code: '3', hex: 0x00AAAA },   // Crystallized Menril (chunks and blocks)
    energy: { code: 'c', hex: 0xFF5555 }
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
  let LOG = '[ponder menril] '

  // ---- Blocks whose model needs model data (Mekanism transporters, cables). Kept OUT of every showSection and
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
      .lifetime(life || 15)
      .density(1)
      .physics(false)
  }

  // ===================================================================================================
  // Scene 1: the manual Squeezer + Drying Basin
  let MANUAL = {
    floor: [0, 0, 0, 5, 0, 4],
    basin: [2, 1, 2],
    squeezer: [3, 1, 2]
  }
  let squeezerAt = h => 'integrateddynamics:squeezer[axis=x,height=' + h + ']'

  let sceneManual = (scene, util) => {
    let L = MANUAL
    let sq = util.select.position(L.squeezer[0], L.squeezer[1], L.squeezer[2])
    let basin = util.select.position(L.basin[0], L.basin[1], L.basin[2])
    scene.configureBasePlate(0, 0, 6)
    scene.removeShadow()
    scene.world.showSection(boxes(util, [L.floor]), Facing.up)
    scene.idle(10)

    // 1 Menril
    scene.world.showSection(sq.add(basin), Facing.down)
    scene.idle(15)
    scene.text(80, c('log', 'Menril Logs') + ' are full of ' + c('resin', 'Menril Resin') + '. Squeeze it out and let it dry into ' + c('crystal', 'Crystallized Menril') + '.', [3, 2, 2.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(90)
    scene.world.hideSection(basin, Facing.up)
    scene.idle(20)

    // 2 Load it
    scene.overlay.showOutline(PonderPalette.WHITE, 'sq', sq, 60)
    scene.showControls(60, [3.5, 2, 2.5], 'down').rightClick().withItem('integrateddynamics:menril_log')
    scene.text(60, 'Right-click the ' + c('block', 'Squeezer') + ' with a ' + c('log', 'Menril Log') + ' to put it in.', [3.5, 1.5, 2.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(70)

    // 3 Jump: height 1 (plate at the top) -> 7 (bottom), one step per jump
    scene.text(110, 'Now jump on it. Every jump pushes the plate down a step: after ' + c('num', '6 jumps') + ' it hits the bottom and the log is squeezed.', [3.5, 2, 2.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(20)
    for (let h = 2; h <= 7; h++) {
      scene.world.setBlocks(sq, squeezerAt(h), false)
      scene.idle(13)
    }
    scene.effects.indicateSuccess(util.grid.at(3, 1, 2))
    scene.idle(20)

    // 4 Into the basin: resin leaves along the squeezer's axis, into a tank on either end
    scene.world.showSection(basin, Facing.down)
    scene.idle(15)
    scene.text(90, 'The ' + c('resin', 'Menril Resin') + ' runs out of the ends of the ' + c('block', 'Squeezer') + ' into a tank there, like a ' + c('block', 'Drying Basin') + '.', [2.5, 1.8, 2.5])
      .placeNearTarget()
      .attachKeyFrame()
    flow(scene, 'resin', [3.1, 1.4, 2.5], [-0.04, 0, 0], 60, 15)
    scene.idle(100)

    // 5 Drying, then take it out and reset the plate
    scene.text(90, 'After ' + c('num', '7.5 seconds') + ' the ' + c('num', '1000 mB') + ' of resin has dried into a ' + c('crystal', 'Block of Crystallized Menril') + '. Right-click to take it out.', [2.5, 1.8, 2.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(50)
    scene.effects.indicateSuccess(util.grid.at(2, 1, 2))
    scene.showControls(40, [2.5, 2, 2.5], 'down').rightClick()
    scene.idle(50)
    scene.text(70, 'A ' + c('energy', 'redstone pulse') + ' resets the ' + c('block', 'Squeezer') + "'s plate for the next log.", [3.5, 1.8, 2.5])
      .placeNearTarget()
    scene.idle(20)
    scene.effects.indicateRedstone(util.grid.at(3, 1, 2))
    scene.world.setBlocks(sq, squeezerAt(1), false)
    scene.idle(60)

    scene.markAsFinished()
  }

  // ===================================================================================================
  // Scene 2: the automated line
  let AUTO = {
    floor: [0, 0, 0, 5, 0, 4],
    squeezer: [3, 2, 2],
    basin: [2, 2, 2],
    cube: [4, 1, 3],
    chestIn: [4, 1, 2],
    chestOut: [1, 1, 2],
    // model-data groups (never in a showSection)
    pipes: {
      cables: [[2, 2, 3], [3, 2, 3], [4, 2, 3]],
      input: [[4, 2, 2]],
      output: [[3, 1, 2], [2, 1, 2]]
    }
  }

  let setLit = (scene, util, on) => {
    let L = AUTO
    let v = on ? 'true' : 'false'
    scene.world.modifyBlock(util.grid.at(L.squeezer[0], L.squeezer[1], L.squeezer[2]), s => s.with('lit', v), false)
    scene.world.modifyBlock(util.grid.at(L.basin[0], L.basin[1], L.basin[2]), s => s.with('lit', v), false)
  }

  // Flow particles. Each is emitted for `t` ticks.
  let flows = {
    log: (scene, t) => {
      flow(scene, 'log', [4.5, 1.6, 2.5], [0, 0.05, 0], t, 15)      // input chest -> up into the transporter
      flow(scene, 'log', [4.4, 2.5, 2.5], [-0.05, 0, 0], t, 15)     // transporter -> squeezer
    },
    resin: (scene, t) => flow(scene, 'resin', [3.1, 2.6, 2.5], [-0.04, 0, 0], t, 15),
    energy: (scene, t) => {
      flow(scene, 'energy', [4.5, 1.8, 3.5], [0, 0.05, 0], t, 15)    // cube -> cable above it
      flow(scene, 'energy', [4.5, 2.5, 3.5], [-0.1, 0, 0], t, 20)    // along the cable, west
    },
    chunks: (scene, t) => {
      flow(scene, 'crystal', [3.5, 1.9, 2.5], [0, -0.03, 0], t, 12)  // squeezer -> transporter below
      flow(scene, 'crystal', [3.4, 1.5, 2.5], [-0.07, 0, 0], t, 25)  // west to the output chest
    },
    blocks: (scene, t) => {
      flow(scene, 'crystal', [2.5, 1.9, 2.5], [0, -0.03, 0], t, 12)
      flow(scene, 'crystal', [2.4, 1.5, 2.5], [-0.05, 0, 0], t, 15)
    }
  }

  let sceneAutomated = (scene, util) => {
    let L = AUTO
    let at = p => util.select.position(p[0], p[1], p[2])
    let noPipes = boxes(util, flatten(L.pipes))
    let build = box(util, 0, 1, 0, 5, 3, 4).substract(noPipes)
    scene.configureBasePlate(0, 0, 6)
    scene.removeShadow()
    scene.world.showSection(boxes(util, [L.floor]), Facing.up)
    let pipes = modelDataBlocks(scene, util, L.pipes)
    scene.idle(10)

    // 1 Overview: the finished line running, then hidden
    scene.world.showSection(build, Facing.down)
    pipes('all', true)
    setLit(scene, util, true)
    scene.idle(15)
    scene.text(90, 'The ' + c('block', 'Mechanical Squeezer') + ' and ' + c('block', 'Mechanical Drying Basin') + ' do the same job on power, about ' + c('num', '10x') + ' faster. Logs go in, ' + c('crystal', 'Crystallized Menril') + ' comes out. No jumping.', [3, 2.5, 2.5])
      .placeNearTarget()
      .attachKeyFrame()
    flows.log(scene, 90)
    flows.resin(scene, 90)
    flows.chunks(scene, 90)
    flows.blocks(scene, 90)
    scene.idle(100)
    scene.world.hideSection(build, Facing.up)
    pipes('all', false)
    scene.idle(20)
    setLit(scene, util, false)

    // 2 Mechanical Squeezer
    scene.world.showSection(at(L.squeezer), Facing.down)
    scene.idle(15)
    scene.text(100, 'The ' + c('block', 'Mechanical Squeezer') + ' turns one ' + c('log', 'Menril Log') + ' into ' + c('num', '1000 mB') + ' of ' + c('resin', 'Menril Resin') + ' plus ' + c('num', '2-4') + ' ' + c('crystal', 'Crystallized Menril Chunks') + ', in under a second.', [3.5, 2.5, 2.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(110)

    // 3 Mechanical Drying Basin, fed by the squeezer's Auto-eject Fluid
    scene.world.showSection(at(L.basin), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.WHITE, 'basin', at(L.basin), 100)
    scene.text(100, 'Turn on ' + c('num', 'Auto-eject Fluid') + ' in the squeezer\'s menu and it pushes the resin into the ' + c('block', 'Mechanical Drying Basin') + ' next to it.', [2.5, 2.5, 2.5])
      .placeNearTarget()
      .attachKeyFrame()
    flows.resin(scene, 100)
    scene.idle(110)
    scene.text(70, 'Every ' + c('num', '1000 mB') + ' becomes one ' + c('crystal', 'Block of Crystallized Menril') + '.', [2.5, 2.5, 2.5])
      .placeNearTarget()
    scene.idle(80)

    // 4 Power: the cube and cables sit behind (south of) the machines, so turn the camera
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.world.showSection(at(L.cube), Facing.down)
    scene.idle(10)
    pipes(['cables'], true)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.RED, 'power', boxes(util, L.pipes.cables).add(at(L.cube)), 100)
    scene.text(100, 'Both machines run on ' + c('energy', 'FE') + ', ' + c('num', '80 FE/t') + ' each while working. Any cable and power source will do.', [3.5, 2.5, 3.5])
      .placeNearTarget()
      .attachKeyFrame()
    flows.energy(scene, 100)
    scene.idle(30)
    setLit(scene, util, true)
    scene.idle(80)
    scene.rotateCameraY(180)
    scene.idle(25)

    // 5 Input: chest -> transporter (down side Pull) -> squeezer
    scene.world.showSection(at(L.chestIn), Facing.down)
    scene.idle(10)
    pipes(['input'], true)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.INPUT, 'in', boxes(util, L.pipes.input).add(at(L.chestIn)), 120)
    scene.showControls(50, [4.5, 2.7, 2.2], 'down').rightClick().withItem('mekanism:configurator').whileSneaking()
    scene.text(120, 'A ' + c('block', 'Logistical Transporter') + ' on the input chest: ' + c('num', 'sneak + right-click') + ' the side facing the chest with a ' + c('block', 'Configurator') + ' until it says ' + c('num', 'Pull') + '. It feeds the ' + c('log', 'logs') + ' into the squeezer.', [4.5, 2.5, 2.5])
      .placeNearTarget()
      .attachKeyFrame()
    flows.log(scene, 120)
    flows.resin(scene, 120)
    scene.idle(130)

    // 6 Output: transporters under both machines pull up and push west into the output chest
    pipes(['output'], true)
    scene.idle(10)
    scene.world.showSection(at(L.chestOut), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.OUTPUT, 'out', boxes(util, L.pipes.output).add(at(L.chestOut)), 120)
    scene.text(120, 'The machines don\'t push their items out. A transporter under each one, with its top side set to ' + c('num', 'Pull') + ', takes the ' + c('crystal', 'chunks') + ' and ' + c('crystal', 'blocks') + ' to the output chest.', [2.5, 1.5, 2.5])
      .placeNearTarget()
      .attachKeyFrame()
    flows.chunks(scene, 120)
    flows.blocks(scene, 120)
    flows.log(scene, 120)
    flows.resin(scene, 120)
    scene.idle(130)
    scene.overlay.showOutline(PonderPalette.RED, 'none', util.select.position(3, 1, 2), 90)
    scene.showControls(50, [3.9, 1.5, 2.5], 'right').rightClick().withItem('mekanism:configurator').whileSneaking()
    scene.text(90, 'Set the east side of the transporter under the squeezer to ' + c('num', 'None') + ', or the chunks go into the input chest.', [3.9, 1.5, 2.5])
      .placeNearTarget()
    flows.chunks(scene, 90)
    flows.blocks(scene, 90)
    scene.idle(100)

    // 7 Running
    scene.text(100, 'Each ' + c('log', 'log') + ' ends up as one ' + c('crystal', 'Block of Crystallized Menril') + ' plus ' + c('num', '2-4') + ' ' + c('crystal', 'chunks') + '. Keep the input chest stocked and it runs on its own.', [3, 2.5, 2.5])
      .placeNearTarget()
      .attachKeyFrame()
    flows.log(scene, 100)
    flows.resin(scene, 100)
    flows.chunks(scene, 100)
    flows.blocks(scene, 100)
    scene.idle(110)

    scene.markAsFinished()
  }

  Ponder.registry(event => {
    event.create([
      'kubejs:ponder_menril',
      'integrateddynamics:squeezer',
      'integrateddynamics:drying_basin',
      'integrateddynamics:mechanical_squeezer',
      'integrateddynamics:mechanical_drying_basin',
      'integrateddynamics:menril_log'
    ])
      .scene('cura_menril_manual', 'Squeezing Menril by Hand', 'kubejs:cura_menril_manual', sceneManual)
      .scene('cura_menril_automated', 'Automated Menril Processing', 'kubejs:cura_menril_automated', sceneAutomated)
  })
})()
