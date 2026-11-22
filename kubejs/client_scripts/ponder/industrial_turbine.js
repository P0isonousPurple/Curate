// Ponder: Mekanism Industrial Turbine. Structure doc: .ponder/structures/cura_steam_turbine.md
// - cura_turbine_build: building it part by part (frame, rotors + blades, complex + dispersers, coils,
//   condensers, glass, vents).
// - cura_turbine_running: steam in, blades spinning, power out, condensed water out, limits and dumping.
// Build: 9x9x11 turbine at x2-10, z2-10, y1-11 on a 13x13 floor. The valves (power z3, steam z9) and the water
// vent (10,8,9) are on the east wall, so the running scene turns the camera 180 degrees.
// Rules and numbers: Mekanism Generators 10.7.19 lang (validator messages, block descriptions),
// config/Mekanism/generators.toml (bladesPerCoil 4, ventChemicalFlow 32000, disperserChemicalFlow 1280).
// Valves push energy and vents push water on their own (addEnergyTargetCapability / addFluidTargetCapability;
// water flow confirmed by the user). Wording follows the chapter 3 quest "Industrial Turbine" and the
// "Big Turbine" quest (I GOT THE POWER!).
// Blades: Mekanism's RenderTurbineRotor only spins them for a formed turbine, but it draws whatever is in the
// rotor block entity's public rotationLower/rotationUpper fields, so `spinner` writes those every frame.
;(() => {
  // ---- Colour legend. Outlines: steam valve INPUT, power valve OUTPUT, water vent MEDIUM (blue),
  // rotational complex WHITE.
  let SEC = '§'
  let COL = {
    block: { code: 'e', hex: 0xFFFF55 },     // block names, as in the quests
    num: { code: '6', hex: 0xFFAA00 },       // numbers and key words
    steam: { code: 'f', hex: 0xEEEEEE },
    water: { code: '9', hex: 0x5555FF },
    power: { code: 'a', hex: 0x55FF55 },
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
  let ChunkRenderType = Java.loadClass('net.minecraft.client.renderer.RenderType')
  let TransformingVertexConsumer = Java.loadClass('net.createmod.catnip.impl.client.render.TransformingVertexConsumer')
  let BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
  let ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
  let LOG = '[ponder turbine] '

  // ---- Layout of kubejs:cura_steam_turbine (regions in the structure doc).
  let T = {
    turbine: [2, 1, 2, 10, 11, 10],
    casingFloor: [2, 1, 2, 10, 1, 10],
    edges: [[2, 2, 2, 2, 10, 2], [10, 2, 2, 10, 10, 2], [2, 2, 10, 2, 10, 10], [10, 2, 10, 10, 10, 10]],
    rotors: [[6, 2, 6], [6, 3, 6], [6, 4, 6], [6, 5, 6], [6, 6, 6]],
    complex: [6, 7, 6],
    dispersers: [3, 7, 3, 9, 7, 9],
    coils: [6, 8, 5, 6, 8, 7],
    condensers: [4, 8, 4, 8, 9, 8],
    condenserHole: [6, 8, 5, 6, 9, 7],
    cavity: [3, 2, 3, 9, 6, 9],   // steam cavity below the dispersers (includes the rotor column)
    glassY: [2, 6],
    ventY: [7, 10],
    roofY: 11,
    valvePower: [10, 2, 3],
    valveSteam: [10, 2, 9],
    ventWater: [10, 8, 9],
    pipes: {
      power: [[11, 2, 3], [12, 2, 3]],   // ultimate universal cables
      steam: [[11, 2, 9], [12, 2, 9]],   // ultimate pressurized tubes
      water: [[11, 8, 9], [12, 8, 9]]    // ultimate mechanical pipes, (11,8,9) pulls from the vent (west side)
    },
    // Interior points the rising steam starts from (y2, around the rotor).
    steamRise: [[4.5, 2.2, 4.5], [8.5, 2.2, 4.5], [4.5, 2.2, 8.5], [8.5, 2.2, 8.5], [6.5, 2.2, 4.0], [4.0, 2.2, 6.5], [9.0, 2.2, 6.5], [6.5, 2.2, 9.0]]
  }

  // Hollow wall ring of one layer of the turbine (x2-10, z2-10) minus the corner columns.
  let wallRing = (util, y) => box(util, 2, y, 2, 10, y, 10)
    .substract(box(util, 3, y, 3, 9, y, 9))
    .substract(util.select.position(2, y, 2)).substract(util.select.position(10, y, 2))
    .substract(util.select.position(2, y, 10)).substract(util.select.position(10, y, 10))

  // ---- Blocks whose model needs model data (cables, tubes, pipes). Kept OUT of every showSection and drawn
  // here with their block entity's model data. Returns show(names | 'all', on), a timeline step.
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

  // ---- Steam drawn inside the rotor blocks, which can't hold it (they only water-log). The rest of the cavity
  // is real `mekanism:steam` fluid blocks. Returns set(id | null, count): fluid in the lowest `count` rotors
  // (all when count is left out), a timeline step.
  let fluidInside = (scene, util, list) => {
    let state = { fluid: null, count: list.length }
    let positions = []
    for (let i = 0; i < list.length; i++) positions.push(util.grid.at(list[i][0], list[i][1], list[i][2]))
    let failed = false
    let fluidStates = {}
    scene.world.addElement().onRenderLast(ctx => {
      let id = state.fluid
      if (id == null || failed) return
      try {
        if (!fluidStates[id]) fluidStates[id] = BuiltInRegistries.BLOCK.get(ResourceLocation.parse(id)).defaultBlockState().getFluidState()
        let world = ctx.world
        let renderer = Client.getBlockRenderer()
        let consumer = new TransformingVertexConsumer()
        consumer.prepare(ctx.buffer.getBuffer(ChunkRenderType.translucent()), ctx.graphics.pose())
        for (let i = 0; i < state.count && i < positions.length; i++) {
          renderer.renderLiquid(positions[i], world, consumer, world.getBlockState(positions[i]), fluidStates[id])
        }
      } catch (e) {
        failed = true
        console.error(LOG + 'fluid render failed: ' + e)
      }
    })
    return (id, count) => scene.addInstruction(s => {
      state.fluid = id
      state.count = count == null ? positions.length : count
    })
  }

  // ---- Spinning blades. Mekanism's rotor renderer draws the angles stored in the rotor block entity
  // (rotationLower / rotationUpper); a formed turbine updates them, Ponder never forms it, so this element
  // advances them itself. Like Mekanism, lower rotors turn faster (speed / (2 * position + 1)).
  // Returns spin(target): 0 = stopped, 1 = full speed; the speed eases towards the target.
  let FULL_SPEED = 24 // degrees per tick of the bottom blade at full speed
  let spinner = (scene, util, list) => {
    let positions = []
    let lower = []
    let upper = []
    for (let i = 0; i < list.length; i++) {
      positions.push(util.grid.at(list[i][0], list[i][1], list[i][2]))
      lower.push(0)
      upper.push(0)
    }
    let st = { speed: 0, target: 0 }
    let failed = false
    let el = scene.world.addElement()
    el.onReset(s => {
      st.speed = 0
      st.target = 0
    })
    el.onTick(s => {
      st.speed += (st.target - st.speed) * 0.04
      if (Math.abs(st.target - st.speed) < 0.002) st.speed = st.target
      for (let i = 0; i < positions.length; i++) {
        lower[i] = (lower[i] + st.speed * FULL_SPEED / (2 * i + 1)) % 360
        upper[i] = (upper[i] + st.speed * FULL_SPEED / (2 * i + 2)) % 360
      }
    })
    el.onRenderLast(ctx => {
      if (failed) return
      try {
        let pt = ctx.partialTicks
        for (let i = 0; i < positions.length; i++) {
          let be = ctx.world.getBlockEntity(positions[i])
          if (be == null) continue
          be.rotationLower = lower[i] + st.speed * FULL_SPEED / (2 * i + 1) * pt
          be.rotationUpper = upper[i] + st.speed * FULL_SPEED / (2 * i + 2) * pt
        }
      } catch (e) {
        failed = true
        console.error(LOG + 'blade spin failed: ' + e)
      }
    })
    return target => scene.addInstruction(s => { st.target = target })
  }

  // ---- Coloured dust drifting through a pipe: from [x,y,z] along [dx,dy,dz] blocks/tick, emitted for `ticks`.
  // Starts at the pipe's OUTER end: inputs drift in (life 30), outputs drift out (life 15).
  let flow = (scene, key, from, motion, ticks, life) => {
    scene.particles.dust(ticks, COL[key].hex, from)
      .motion(motion)
      .lifetime(life || 30)
      .density(1)
      .physics(false)
  }

  // Steam rising from the bottom of the cavity to the disperser layer (y7).
  let steamRise = (scene, ticks) => {
    for (let i = 0; i < T.steamRise.length; i++) {
      scene.particles.dust(ticks, COL.steam.hex, T.steamRise[i])
        .motion([0, 0.16, 0])
        .lifetime(30)
        .density(1)
        .physics(false)
    }
  }

  let setup = (scene, util) => {
    scene.configureBasePlate(0, 0, 13)
    scene.scaleSceneView(0.6)
    scene.showBasePlate()
    let pipes = modelDataBlocks(scene, util, T.pipes)
    let spin = spinner(scene, util, T.rotors)
    let noPipes = boxes(util, T.pipes.power.concat(T.pipes.steam).concat(T.pipes.water))
    let whole = boxes(util, [T.turbine]).substract(noPipes)
    let rotorSteam = fluidInside(scene, util, T.rotors)
    // Steam cavity layers y1..y2 without the rotor column (setBlocks there would replace the rotors).
    let cavity = (y1, y2) => box(util, T.cavity[0], y1, T.cavity[2], T.cavity[3], y2, T.cavity[5])
      .substract(box(util, T.rotors[0][0], y1, T.rotors[0][2], T.rotors[0][0], y2, T.rotors[0][2]))
    return { pipes: pipes, spin: spin, whole: whole, rotorSteam: rotorSteam, cavity: cavity }
  }

  // Fills the cavity with steam from the bottom up, one layer per `wait` ticks (timeline steps + idles).
  let fillSteam = (scene, s, wait) => {
    for (let y = T.cavity[1]; y <= T.cavity[4]; y++) {
      scene.world.setBlocks(s.cavity(y, y), 'mekanism:steam', false)
      s.rotorSteam('mekanism:steam', y - T.cavity[1] + 1)
      scene.idle(wait)
    }
  }

  // ===================================================================================================
  // Scene 1: building it
  let sceneBuild = (scene, util) => {
    let s = setup(scene, util)
    scene.idle(10)

    // 1 Intro: the finished turbine, cavity full of steam
    scene.world.setBlocks(s.cavity(T.cavity[1], T.cavity[4]), 'mekanism:steam', false)
    s.rotorSteam('mekanism:steam')
    scene.world.showSection(s.whole, Facing.down)
    s.pipes('all', true)
    scene.idle(20)
    s.spin(1)
    scene.text(110, 'The ' + c('block', 'Industrial Turbine') + ' turns ' + c('steam', 'Steam') + ' into ' +
      c('power', 'power') + '. Steam rises past spinning blades, and the ' + c('block', 'Rotational Complex') +
      ' passes that motion to ' + c('block', 'Electromagnetic Coils') + '.', [6.5, 11, 2])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(120)
    s.spin(0)
    s.pipes('all', false)
    s.rotorSteam(null)
    scene.world.hideSection(s.whole, Facing.up)
    scene.idle(25)
    scene.world.setBlocks(s.cavity(T.cavity[1], T.cavity[4]), 'minecraft:air', false)

    // 2 Frame: casing floor and edges
    scene.world.showSection(boxes(util, [T.casingFloor]), Facing.down)
    scene.idle(15)
    scene.world.showSection(boxes(util, T.edges), Facing.down)
    scene.idle(15)
    scene.text(100, 'Start with a hollow box of ' + c('block', 'Turbine Casing') + ', up to ' + c('num', '17×17×18') +
      '. Width and length must be ' + c('num', 'odd') + ', so the rotor sits in the exact centre.', [2, 10, 2])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(110)

    // 3 Rotors with blades
    for (let i = 0; i < T.rotors.length; i++) {
      let r = T.rotors[i]
      scene.world.showSection(util.select.position(r[0], r[1], r[2]), Facing.down)
      scene.idle(8)
    }
    scene.idle(10)
    scene.showControls(70, [6.5, 7, 6.5], 'down').rightClick().withItem('mekanismgenerators:turbine_blade')
    scene.text(100, 'A column of ' + c('block', 'Turbine Rotors') + ' goes in the centre, from the floor up. ' +
      'Right-click each rotor with up to ' + c('num', '2') + ' ' + c('block', 'Turbine Blades') + '.', [6.5, 4.5, 6.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(110)

    // 4 Rotational Complex + Pressure Dispersers
    scene.world.showSection(util.select.position(T.complex[0], T.complex[1], T.complex[2]), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.WHITE, 'complex', util.select.position(T.complex[0], T.complex[1], T.complex[2]), 90)
    scene.text(90, 'The ' + c('block', 'Rotational Complex') + ' sits directly on the top rotor.', [6.5, 7.5, 6.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(100)
    let d = T.dispersers
    scene.world.showSection(box(util, d[0], d[1], d[2], d[3], d[4], d[5])
      .substract(util.select.position(T.complex[0], T.complex[1], T.complex[2])), Facing.down)
    scene.idle(15)
    scene.text(100, c('block', 'Pressure Dispersers') + ' fill the rest of that layer, wall to wall. ' +
      'Everything below them is the steam cavity, where the blades turn.', [3, 7.5, 3])
      .placeNearTarget()
    scene.idle(110)

    // 5 Electromagnetic Coils
    let k = T.coils
    scene.world.showSection(box(util, k[0], k[1], k[2], k[3], k[4], k[5]), Facing.down)
    scene.idle(15)
    scene.text(110, c('block', 'Electromagnetic Coils') + ' go above the complex, touching it and each other. ' +
      'Each coil handles ' + c('num', '4') + ' blades: ' + c('num', '10') + ' blades here need ' + c('num', '3') + ' coils.', [6.5, 8.5, 5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(120)

    // 6 Saturating Condensers
    let q = T.condensers
    let h = T.condenserHole
    for (let y = q[1]; y <= q[4]; y++) {
      scene.world.showSection(box(util, q[0], y, q[2], q[3], y, q[5]).substract(box(util, h[0], y, h[2], h[3], y, h[5])), Facing.down)
      scene.idle(10)
    }
    scene.idle(5)
    scene.text(100, 'Optional: ' + c('block', 'Saturating Condensers') + ' anywhere above the dispersers turn used ' +
      c('steam', 'Steam') + ' back into ' + c('water', 'Water') + '.', [4, 9.5, 4])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(110)

    // 7 Walls below the dispersers: glass (and the two valves, explained in the next scene)
    for (let y = T.glassY[0]; y <= T.glassY[1]; y++) {
      scene.world.showSection(wallRing(util, y), Facing.down)
      scene.idle(6)
    }
    scene.idle(10)
    scene.text(80, 'The faces can be casing or ' + c('block', 'Structural Glass') + '. Only the edges must be casing.', [2, 4, 6.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(90)

    // 8 Vents on the walls and roof
    for (let y = T.ventY[0]; y <= T.ventY[1]; y++) {
      scene.world.showSection(wallRing(util, y), Facing.down)
      scene.idle(6)
    }
    scene.world.showSection(box(util, 2, T.roofY, 2, 10, T.roofY, 10), Facing.down)
    scene.idle(15)
    scene.text(110, c('block', 'Turbine Vents') + ' go on the walls and roof, level with the complex or higher. ' +
      'Each vent lets ' + c('num', '32,000 mB/t') + ' of ' + c('steam', 'Steam') + ' through, so more vents mean more steam.', [2, 9, 6.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(120)

    // 9 Done
    s.pipes('all', true)
    scene.idle(10)
    scene.text(100, 'Ponder can\'t form multiblocks. In game a formed turbine opens its GUI on right-click. ' +
      'The next scene shows how to run it.', [6.5, 11, 2])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(110)

    // Multibuilder Tool (mbtool:mbtool) shortcut
    scene.showControls(60, [6.5, 11, 2], 'down').rightClick().withItem('mbtool:mbtool')
    scene.text(110, 'Built one by hand? The ' + c('block', 'Multibuilder Tool') + ' places a whole turbine in one go. ' + c('num', 'Sneak + right-click') + ' it to pick the structure and load the blocks, charge it with FE, then right-click where it should go.', [6.5, 11, 2])
      .placeNearTarget().attachKeyFrame()
    scene.idle(120)
    scene.markAsFinished()
  }

  // ===================================================================================================
  // Scene 2: running it
  let sceneRunning = (scene, util) => {
    let s = setup(scene, util)
    scene.idle(10)

    // 1 Intro
    scene.world.showSection(s.whole, Facing.down)
    scene.idle(25)
    scene.text(80, c('steam', 'Steam') + ' goes in, ' + c('power', 'power') + ' and ' + c('water', 'Water') +
      ' come out. All three connections are on the back.', [6.5, 11, 2])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(90)

    // 2 Valves (east wall)
    scene.rotateCameraY(180)
    scene.idle(30)
    let vs = util.select.position(T.valveSteam[0], T.valveSteam[1], T.valveSteam[2])
    let vp = util.select.position(T.valvePower[0], T.valvePower[1], T.valvePower[2])
    scene.overlay.showOutline(PonderPalette.INPUT, 'steam', vs, 110)
    scene.overlay.showOutline(PonderPalette.OUTPUT, 'power', vp, 110)
    scene.text(100, c('block', 'Turbine Valves') + ' sit low in the walls, below the dispersers. The same block takes ' +
      c('steam', 'Steam') + ' in and sends ' + c('power', 'power') + ' out. There are no modes to set.', [10.5, 2.5, 6.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(110)

    // 3 Steam in, blades spin up
    s.pipes(['steam'], true)
    scene.idle(10)
    flow(scene, 'steam', [12.9, 2.5, 9.5], [-0.1, 0, 0], 560, 30)
    scene.idle(20)
    steamRise(scene, 520)
    s.spin(1)
    fillSteam(scene, s, 8)
    scene.overlay.showOutline(PonderPalette.INPUT, 'steam', vs, 90)
    scene.text(100, c('steam', 'Steam') + ' from a boiler or water-cooled reactor comes in through a valve and rises through the blades.', [10.5, 2.5, 9.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(110)

    // 4 Blades, complex, coils
    scene.overlay.showOutline(PonderPalette.WHITE, 'complex', util.select.position(T.complex[0], T.complex[1], T.complex[2]), 110)
    scene.text(110, 'The blades drive the ' + c('block', 'Rotational Complex') + ', and its ' + c('block', 'Coils') +
      ' make the power. This turbine has ' + c('num', '10') + ' blades and ' + c('num', '3') + ' coils, enough for ' + c('num', '12') + '.', [6.5, 7.5, 6.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(120)

    // 5 Power out
    s.pipes(['power'], true)
    scene.idle(10)
    flow(scene, 'power', [10.9, 2.5, 3.5], [0.12, 0, 0], 380, 15)
    scene.overlay.showOutline(PonderPalette.OUTPUT, 'power', vp, 90)
    scene.text(90, 'Valves push the ' + c('power', 'power') + ' into cables by themselves.', [11.5, 2.5, 3.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(100)

    // 6 Water out through a vent
    s.pipes(['water'], true)
    scene.idle(10)
    flow(scene, 'water', [10.9, 8.5, 9.5], [0.12, 0, 0], 270, 15)
    scene.overlay.showOutline(PonderPalette.MEDIUM, 'water', util.select.position(T.ventWater[0], T.ventWater[1], T.ventWater[2]), 110)
    scene.text(110, 'The condensers turn the used steam into ' + c('water', 'Water') + ', and the ' + c('block', 'Vents') +
      ' push it out. Pipe it back to the boiler or reactor and it never runs dry.', [10.5, 8.5, 9.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(120)

    // 7 Limits
    scene.rotateCameraY(-180)
    scene.idle(30)
    scene.text(130, 'Max steam per tick: the lower of rotor volume × ' + c('block', 'Dispersers') + ' × ' + c('num', '1280') +
      ', and ' + c('block', 'Vents') + ' × ' + c('num', '32,000') + ' mB/t. Blades beyond ' + c('block', 'Coils') + ' × ' + c('num', '4') +
      ' add nothing. Bigger turbines need more of all three.', [6.5, 11, 2])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(140)

    // 8 Dumping
    scene.text(110, 'If the power isn\'t used, steam backs up. Set ' + c('num', 'Dumping excess Steam') + ' in the GUI to vent it, but ' +
      c('warn', 'dumped steam is lost') + ': it never comes back as water.', [2, 6, 6.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(120)
    s.spin(0)
    scene.idle(40)

    // Multibuilder Tool (mbtool:mbtool) shortcut
    scene.showControls(60, [2, 6, 6.5], 'down').rightClick().withItem('mbtool:mbtool')
    scene.text(90, 'Need a second turbine? The ' + c('block', 'Multibuilder Tool') + ' builds one from the blocks you load into it.', [2, 6, 6.5])
      .placeNearTarget().attachKeyFrame()
    scene.idle(100)
    scene.markAsFinished()
  }

  let ITEMS = [
    'mekanismgenerators:turbine_casing',
    'mekanismgenerators:turbine_rotor',
    'mekanismgenerators:turbine_blade',
    'mekanismgenerators:rotational_complex',
    'mekanismgenerators:electromagnetic_coil',
    'mekanismgenerators:saturating_condenser',
    'mekanismgenerators:turbine_vent',
    'mekanismgenerators:turbine_valve',
    'mekanism:pressure_disperser',
    'kubejs:ponder_industrial_turbine'
  ]

  Ponder.registry(event => {
    event.create(ITEMS)
      .scene('cura_turbine_build', 'Building the Industrial Turbine', 'kubejs:cura_steam_turbine', sceneBuild)
      .scene('cura_turbine_running', 'Running the Industrial Turbine', 'kubejs:cura_steam_turbine', sceneRunning)
  })
})()
