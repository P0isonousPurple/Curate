// Ponder: Data Center (Hostile Neural Networks). Structure doc: .ponder/structures/cura_data_center.md
// - cura_data_center (kubejs:cura_data_center): 7x7x7 shell at x4-10 y1-7 z2-8 on a 13x11 floor (rectangular:
//   no base plate shadow, floor shown as a section). Controller [7,2,2] facing north; IO ports in the west wall at
//   y3: Inputs [4,3,3], Energy [4,3,5], Outputs [4,3,7]. Supply line west of the shell (x0-3): machines on the
//   floor at y1, transporters/cables rise at x3 to the ports.
// - Facts from HNN 6.5.1: lang hostilenetworks.jei.data_center.* (25 Self Aware models, 7x7x7 shell, obsidian
//   floor, black stained glass walls/ceiling, controller in the bottom wall row facing out, interior must be air);
//   DataCenterTileEntity slots 0-24 models (isSelfAware), 25-28 inputs (model input, Prediction Matrix), 29-44
//   outputs; config/hostilenetworks.cfg: 8,000,000 FE cap, sim cost x1.5 per active model.
// - IO ports: blockstate mode energy/models/inputs/outputs (cycle order), plain right-click
//   (DataCenterIOPortBlock.useWithoutItem). Ports are passive: the output transporter pulls ([3,3,7] east Pull).
// - Running look (setRunning): the mod's cyan shell outline via a sync tag (shellValid), and the mobs drawn by this
//   script (mobDisplay) because the mod's own mob animation stutters in Ponder. See the comments at setRunning.
//   nbt edit: 5 Self Aware models (slots 0-4) and 64 Prediction Matrices (slot 25) in the controller (only for
//   realism now; the mob ring doesn't read them).
// - Chapter 8 (choosing drops in the GUI) is from the mod's lang text, not checked in game.
// - Default camera sees north and west: controller and all ports are in view, no camera turns.
// - Chapter 11: the Multibuilder Tool builds the shell (controller, 3 ports, glass, obsidian) from
//   kubejs/data/mbtool/mbtool_structures/hnn_data_center.nbt (mbtool lists every datapack's mbtool_structures/;
//   name from lang key mbtool.structure.hnn_data_center). Same wording as the SPS scene.
;(() => {
  // ---- Colour legend (text code, particle hex). Outlines: Inputs INPUT, Energy GREEN, Outputs RED,
  // controller/models WHITE.
  let SEC = '§'
  let COL = {
    block: { code: 'e', hex: 0xFFFF55 },     // block names, as in the quests
    num: { code: '6', hex: 0xFFAA00 },       // numbers and key words
    input: { code: 'b', hex: 0x55FFFF },     // Prediction Matrix, Inputs port (#62D8FF texture)
    energy: { code: 'a', hex: 0x55FF55 },    // FE, Energy port (#00FFC0 texture)
    output: { code: 'c', hex: 0xFF5555 },    // drops, Outputs port (#C64747 texture)
    model: { code: 'f', hex: 0xFFFFFF },     // Data Models, Models port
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
  let LOG = '[ponder data_center] '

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

  // ---- Coloured dust drifting along a pipe: from [x,y,z] along [dx,dy,dz] blocks/tick, emitted for `ticks`.
  let flow = (scene, key, from, motion, ticks, life) => {
    scene.particles.dust(ticks, COL[key].hex, from)
      .motion(motion)
      .lifetime(life || 30)
      .density(1)
      .physics(false)
  }

  // ---- Layout (from the structure doc's Regions)
  let L = {
    scale: 0.75,
    floor: [0, 0, 0, 12, 0, 10],
    shell: [4, 1, 2, 10, 7, 8],                // x1 y1 z1 x2 y2 z2 of the whole shell
    interior: [5, 2, 3, 9, 6, 7],
    controller: [7, 2, 2],
    portIn: [4, 3, 3],
    portEnergy: [4, 3, 5],
    portOut: [4, 3, 7],
    sourceChest: [0, 2, 3],                    // crafter ingredients, pulled down by the transporter under it
    crafter: [1, 1, 3],
    drawer: [3, 1, 3],
    cube: [3, 1, 5],
    chest: [3, 1, 7],
    pipes: {
      itemsIn: [[0, 1, 3], [2, 1, 3], [3, 2, 3], [3, 3, 3]],
      energy: [[1, 1, 4], [1, 1, 5], [2, 1, 5], [3, 2, 5], [3, 3, 5]],
      itemsOut: [[3, 3, 7], [3, 2, 7]]
    },
    // Each flow is a list of segments { from, motion, life }; every segment starts where the substance enters it.
    flows: {
      energy: [
        { from: [3.0, 1.5, 5.5], motion: [-0.1, 0, 0], life: 20 },     // cube front -> cables west
        { from: [1.5, 1.5, 5.0], motion: [0, 0, -0.1], life: 10 },     // north into the crafter
        { from: [3.5, 2.0, 5.5], motion: [0, 0.05, 0], life: 30 },     // cube top -> cables up
        { from: [3.5, 3.5, 5.5], motion: [0.08, 0, 0], life: 7 }       // -> Energy port
      ],
      input: [
        { from: [0.5, 2.0, 3.5], motion: [0, -0.05, 0], life: 10 },     // source chest -> transporter below
        { from: [0.5, 1.5, 3.5], motion: [0.1, 0, 0], life: 5 },       // -> crafter
        { from: [2.0, 1.5, 3.5], motion: [0.1, 0, 0], life: 10 },      // crafter -> drawer
        { from: [3.5, 2.0, 3.5], motion: [0, 0.05, 0], life: 30 },     // drawer -> transporters up
        { from: [3.5, 3.5, 3.5], motion: [0.08, 0, 0], life: 7 }       // -> Inputs port
      ],
      output: [
        { from: [4.0, 3.5, 7.5], motion: [-0.05, 0, 0], life: 10 },    // Outputs port -> transporter
        { from: [3.5, 3.5, 7.5], motion: [0, -0.06, 0], life: 25 }     // -> down into the chest
      ]
    }
  }
  let PORT = mode => 'hostilenetworks:data_center_io_port[mode=' + mode + ']'

  let centre = p => [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5]
  let ports = () => [L.portIn, L.portEnergy, L.portOut]
  let machines = () => [L.crafter, L.drawer, L.cube, L.chest]
  let floorSel = util => boxes(util, [L.floor])
  let shellFloorSel = util => box(util, L.shell[0], L.shell[1], L.shell[2], L.shell[3], L.shell[1], L.shell[5])
  // One wall layer: the ring of the shell at height y, without controller and ports
  let wallSel = (util, y) => box(util, L.shell[0], y, L.shell[2], L.shell[3], y, L.shell[5])
    .substract(box(util, L.interior[0], y, L.interior[2], L.interior[3], y, L.interior[5]))
    .substract(boxes(util, [L.controller].concat(ports())))
  let roofSel = util => box(util, L.shell[0], L.shell[4], L.shell[2], L.shell[3], L.shell[4], L.shell[5])
  // Everything above the base plate except the model-data blocks (interior air included, harmless)
  let buildSel = util => box(util, 0, 1, 0, 12, 8, 10).substract(boxes(util, flatten(L.pipes)))
  let runFlows = (scene, ticks, which) => {
    for (let i = 0; i < which.length; i++) {
      let segs = L.flows[which[i]]
      for (let j = 0; j < segs.length; j++) flow(scene, which[i], segs[j].from, segs[j].motion, ticks, segs[j].life)
    }
  }

  // ---- Running look. Two parts, switched together by setRunning():
  // a) The mod's own renderer draws the cyan shell outline once shellValid is set. It reads shellValid, activeMask
  //    and the layout from the sync tag only, so feed it one built from the block entity's own data
  //    (handleUpdateTag also reloads the saved data). wallFaceOrd 2 = north; shellMin = the shell's low corner.
  //    activeMask stays 0: the mod's mobs time their motion with player.tickCount + Ponder's partial tick, two
  //    clocks that don't match in a ponder, so they jumped back every tick (seen in game).
  // b) mobDisplay() draws the models' mobs itself on Ponder's clock: a slow ring around the centre.
  let Axis = Java.loadClass('com.mojang.math.Axis')
  let BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
  let ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  let FULL_BRIGHT = 15728880
  let MOBS = [
    { id: 'minecraft:zombie', scale: 0.55 },
    { id: 'minecraft:skeleton', scale: 0.55 },
    { id: 'minecraft:creeper', scale: 0.6 },
    { id: 'minecraft:blaze', scale: 0.55 },
    { id: 'minecraft:enderman', scale: 0.45 }
  ]
  let MOB_RING = { x: 7.5, y: 2.9, z: 5.5, radius: 1.4, degPerTick: 1.2, grow: 15 }

  let mobDisplay = (scene, util) => {
    let state = { on: false, since: 0, tick: 0 }
    let ents = null
    let failed = false
    let el = scene.world.addElement()
    el.onTick(s => { state.tick++ })
    el.onRenderLast(ctx => {
      if (!state.on || failed) return
      let disp = null
      try {
        let world = ctx.world
        if (ents == null) {
          ents = []
          for (let i = 0; i < MOBS.length; i++) {
            ents.push(BuiltInRegistries.ENTITY_TYPE.get(ResourceLocation.parse(MOBS[i].id)).create(world))
          }
        }
        let pt = ctx.partialTicks
        let t = state.tick + pt
        let grow = Math.max(0, Math.min(1, (t - state.since) / MOB_RING.grow))
        disp = Client.getEntityRenderDispatcher()
        disp.setRenderShadow(false)
        let pose = ctx.graphics.pose()
        for (let i = 0; i < ents.length; i++) {
          let e = ents[i]
          if (e == null) continue
          e.tickCount = state.tick
          let ang = t * MOB_RING.degPerTick + i * (360 / ents.length)
          let rad = ang * Math.PI / 180
          let s = MOBS[i].scale * grow
          pose.pushPose()
          pose.translate(
            MOB_RING.x + MOB_RING.radius * Math.sin(rad),
            MOB_RING.y + 0.15 * Math.sin(t * 0.08 + i * 1.3),
            MOB_RING.z + MOB_RING.radius * Math.cos(rad))
          pose.mulPose(Axis.YP.rotationDegrees(ang + 90))   // face along the ring
          pose.scale(s, s, s)
          disp.render(e, 0, 0, 0, 0, pt, pose, ctx.buffer, FULL_BRIGHT)
          pose.popPose()
        }
        disp.setRenderShadow(true)
      } catch (e) {
        failed = true
        if (disp != null) disp.setRenderShadow(true)
        console.error(LOG + 'mob display failed: ' + e)
      }
    })
    return on => scene.addInstruction(s => {
      state.on = on
      state.since = state.tick
    })
  }

  let setRunning = (scene, util, mobs, on) => {
    let pos = util.grid.at(L.controller[0], L.controller[1], L.controller[2])
    mobs(on)
    scene.addInstruction(s => {
      try {
        let world = s.getWorld()
        let be = world.getBlockEntity(pos)
        if (be == null) return
        let provider = world.registryAccess()
        let tag = be.saveWithoutMetadata(provider)
        tag.putInt('activeMask', 0)
        tag.putBoolean('shellValid', on)
        tag.putInt('wallFaceOrd', 2)
        tag.putInt('shellMinX', L.shell[0])
        tag.putInt('shellMinY', L.shell[1])
        tag.putInt('shellMinZ', L.shell[2])
        be.handleUpdateTag(tag, provider)
      } catch (e) {
        console.error(LOG + 'controller sync failed: ' + e)
      }
    })
  }

  // ===================================================================================================
  let sceneDataCenter = (scene, util) => {
    scene.configureBasePlate(0, 0, 13)
    scene.removeShadow()
    scene.scaleSceneView(L.scale)
    scene.world.showSection(floorSel(util), Facing.up)
    let pipes = modelDataBlocks(scene, util, L.pipes)
    let mobs = mobDisplay(scene, util)
    scene.idle(10)

    // 1 What it does: finished, running build, then hidden again
    scene.world.showSection(buildSel(util), Facing.down)
    pipes('all', true)
    setRunning(scene, util, mobs, true)
    scene.idle(20)
    runFlows(scene, 110, ['energy', 'input', 'output'])
    scene.text(110, 'The ' + c('block', 'Data Center') + ' runs up to ' + c('model', '25 Self Aware Data Models') + ' at once. Each one turns a ' + c('input', 'Prediction Matrix') + ' straight into ' + c('output', 'real drops') + '.', [7.5, 7.5, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)
    scene.world.hideSection(buildSel(util), Facing.up)
    pipes('all', false)
    setRunning(scene, util, mobs, false)
    scene.idle(20)
    // Ports are rebuilt on Energy and switched to their modes in chapter 5
    scene.world.setBlocks(boxes(util, ports()), PORT('energy'), false)
    scene.idle(5)

    // 2 Floor
    scene.world.showSection(shellFloorSel(util), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.WHITE, 'shell', shellFloorSel(util), 70)
    scene.text(70, 'The shell is ' + c('num', '7×7×7') + '. Its floor is ' + c('block', 'obsidian') + '.', [7.5, 2, 5.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(80)

    // 3 Controller
    scene.world.showSection(boxes(util, [L.controller]), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.WHITE, 'controller', boxes(util, [L.controller]), 80)
    scene.text(80, 'Put the ' + c('block', 'Data Center') + ' in the ' + c('num', 'bottom row') + ' of one wall, ' + c('num', 'facing outwards') + '.', centre(L.controller))
      .placeNearTarget().attachKeyFrame()
    scene.idle(90)

    // 4 Glass shell: walls layer by layer (holes left for the ports), then the roof
    for (let y = L.shell[1] + 1; y < L.shell[4]; y++) {
      scene.world.showSection(wallSel(util, y), Facing.down)
      scene.idle(6)
    }
    scene.world.showSection(roofSel(util), Facing.down)
    scene.idle(15)
    scene.text(90, 'Walls and ceiling are ' + c('block', 'black stained glass') + '. The ' + c('num', '5×5×5') + ' inside ' + c('warn', 'must stay empty') + '.', [4, 5.5, 5.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(20)
    scene.overlay.showOutline(PonderPalette.RED, 'interior', boxes(util, [L.interior]), 70)
    scene.idle(80)

    // 5 IO ports: dropped in on Energy, then switched with plain right-clicks
    scene.world.showSection(boxes(util, ports()), Facing.east)
    scene.idle(15)
    scene.text(80, c('block', 'IO Ports') + ' replace any wall or ceiling block. ' + c('num', 'Right-click') + ' one to switch its mode.', centre(L.portEnergy))
      .placeNearTarget().attachKeyFrame()
    scene.idle(90)
    let clicks = [
      { p: L.portIn, modes: ['models', 'inputs'] },
      { p: L.portOut, modes: ['models', 'inputs', 'outputs'] }
    ]
    for (let i = 0; i < clicks.length; i++) {
      let k = clicks[i]
      let top = [k.p[0] + 0.5, k.p[1] + 1, k.p[2] + 0.5]
      scene.showControls(15 * k.modes.length + 10, top, 'down').rightClick()
      scene.idle(10)
      for (let j = 0; j < k.modes.length; j++) {
        scene.world.setBlocks(boxes(util, [k.p]), PORT(k.modes[j]), false)
        scene.idle(15)
      }
      scene.idle(10)
    }
    scene.overlay.showOutline(PonderPalette.INPUT, 'in', boxes(util, [L.portIn]), 100)
    scene.overlay.showOutline(PonderPalette.GREEN, 'energy', boxes(util, [L.portEnergy]), 100)
    scene.overlay.showOutline(PonderPalette.RED, 'out', boxes(util, [L.portOut]), 100)
    scene.text(100, c('energy', 'Energy') + ' takes power; ' + c('model', 'Models') + ', ' + c('input', 'Inputs') + ' and ' + c('output', 'Outputs') + ' open those slots of the controller.', centre(L.portEnergy))
      .placeNearTarget()
    scene.idle(110)

    // 6 Power
    scene.world.showSection(boxes(util, [L.cube]), Facing.down)
    scene.idle(10)
    pipes(['energy'], true)
    scene.idle(10)
    runFlows(scene, 110, ['energy'])
    scene.overlay.showOutline(PonderPalette.GREEN, 'energy', boxes(util, [L.portEnergy]), 110)
    scene.text(110, 'Feed ' + c('energy', 'FE') + ' into the ' + c('energy', 'Energy') + ' port. Each running model costs its ' + c('num', 'sim cost ×1.5') + ' FE/t; the controller stores ' + c('num', '8M FE') + '.', centre(L.portEnergy))
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)

    // 7 Inputs: crafter -> drawer -> transporter -> Inputs port
    scene.world.showSection(boxes(util, [L.sourceChest, L.crafter, L.drawer]), Facing.down)
    scene.idle(10)
    pipes(['itemsIn'], true)
    scene.idle(10)
    runFlows(scene, 160, ['energy', 'input'])
    scene.overlay.showOutline(PonderPalette.INPUT, 'in', boxes(util, [L.portIn]), 160)
    scene.text(160, 'Every model uses one ' + c('input', 'Prediction Matrix') + ' per cycle. A ' + c('block', 'crafter') + ' makes them from a chest of ingredients, a ' + c('block', 'drawer') + ' buffers them, and a transporter pulls them into the ' + c('input', 'Inputs') + ' port.', centre(L.drawer))
      .placeNearTarget().attachKeyFrame()
    scene.idle(170)

    // 8 Models and drops (GUI; from the mod's lang text, not checked in game)
    scene.showControls(60, [L.controller[0] + 0.5, L.controller[1] + 1, L.controller[2] + 0.5], 'down').rightClick().withItem('hostilenetworks:data_model')
    scene.overlay.showOutline(PonderPalette.WHITE, 'controller', boxes(util, [L.controller]), 120)
    scene.text(120, c('num', 'Right-click') + ' the controller and put ' + c('model', 'Self Aware') + ' models into its ' + c('num', '5×5') + ' grid, or pipe them into a ' + c('model', 'Models') + ' port. Right-click a model in the GUI to choose which drop it makes.', centre(L.controller))
      .placeNearTarget().attachKeyFrame()
    scene.idle(130)

    // 9 Outputs: transporter pulls from the Outputs port into the chest
    scene.world.showSection(boxes(util, [L.chest]), Facing.down)
    scene.idle(10)
    pipes(['itemsOut'], true)
    scene.idle(10)
    runFlows(scene, 90, ['output'])
    scene.overlay.showOutline(PonderPalette.RED, 'out', boxes(util, [L.portOut]), 90)
    scene.text(90, 'Ports never push: ' + c('output', 'pull') + ' from the ' + c('output', 'Outputs') + ' port.', centre(L.portOut))
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)

    // 10 All running
    setRunning(scene, util, mobs, true)
    scene.idle(10)
    runFlows(scene, 110, ['energy', 'input', 'output'])
    scene.text(100, c('energy', 'Powered') + ', ' + c('input', 'fed') + ' and complete: your models\' mobs appear inside the glass.', [7.5, 7.5, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)

    // 11 Multibuilder Tool shortcut (structure kubejs/data/mbtool/mbtool_structures/hnn_data_center.nbt)
    scene.showControls(60, [7.5, 8, 5.5], 'down').rightClick().withItem('mbtool:mbtool')
    scene.text(110, 'The ' + c('block', 'Multibuilder Tool') + ' can place the whole shell for you. ' + c('num', 'Sneak + right-click') + ' it to pick the structure and load the blocks, charge it with FE, then right-click where it should go.', [7.5, 7.5, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)
    scene.markAsFinished()
  }

  Ponder.registry(event => {
    event.create([
      'kubejs:ponder_data_center',
      'hostilenetworks:data_center',
      'hostilenetworks:data_center_io_port'
    ])
      .scene('cura_data_center', 'The Data Center', 'kubejs:cura_data_center', sceneDataCenter)
  })
})()
