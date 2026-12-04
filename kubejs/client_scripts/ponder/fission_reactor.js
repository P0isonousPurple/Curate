// Ponder: Mekanism Fission Reactor, two scenes on the reactor parts.
// Structure docs (regions, coordinates, nbt edits): .ponder/structures/cura_fission_basics.md, cura_fission_scaling.md
// Structures (built in-game, saved with a structure block): kubejs/assets/kubejs/ponder/cura_fission_basics.nbt
// and cura_fission_scaling.nbt. Their Mekanism Extras supreme tubes/pipes were renamed to basic tiers inside the
// .nbt files, keeping each tube's contents and connection settings.
// Default camera shows the north (low z) and west (low x) faces; ports sit on the south/east faces, so the
// port chapters turn the camera 180 degrees.
// Numbers come from config/Mekanism/generators.toml: burnPerAssembly 1 mB/t, maxFuelPerAssembly 8000 mB.

// ---- Colour legend (used for text, port outlines and flow particles alike) ----------------------------
// Ponder text is drawn from a plain string, so only legacy formatting codes work (no hex colours).
// Port colours follow the port textures (Input teal, Output Coolant cyan, Output Waste yellow); outlines use
// the closest PonderPalette colour. Flow particles use the exact colour of each text code.
const SEC = '§'
const COL = {
  fuel: { code: 'a', hex: 0x55FF55 },        // Fissile Fuel: green
  water: { code: '9', hex: 0x5555FF },       // Water: blue
  steam: { code: 'f', hex: 0xFFFFFF },       // Steam: white
  waste: { code: '6', hex: 0xFFAA00 },       // Nuclear Waste: gold
  sodium: { code: '7', hex: 0xAAAAAA },      // Sodium: light grey
  hotSodium: { code: 'c', hex: 0xFF5555 },   // Superheated Sodium: red
  input: { code: 'b' },                      // Input port (teal texture), outline PonderPalette.INPUT
  coolant: { code: '3' },                    // Output Coolant port (cyan texture), outline PonderPalette.MEDIUM
  wastePort: { code: 'e' }                   // Output Waste port (yellow texture), outline PonderPalette.OUTPUT
}

// Colours every word on its own: Ponder wraps lines itself and a colour doesn't carry over a line break.
function c(key, text) {
  let code = SEC + COL[key].code
  let words = text.split(' ')
  let out = []
  for (let i = 0; i < words.length; i++) out.push(code + words[i])
  return out.join(' ') + SEC + 'r'
}
// Scene text: tr(n, English markup, [args]); see startup_scripts/ponder_lang.js
let tr = (n, en, args) => global.curaPonderText('fission_reactor', c, n, en, args)

// Box selection helper (inclusive corners).
function box(util, x1, y1, z1, x2, y2, z2) {
  return util.select.fromTo(x1, y1, z1, x2, y2, z2)
}

// Several boxes/positions as one selection. Each entry: [x,y,z] or [x1,y1,z1,x2,y2,z2].
function boxes(util, list) {
  let out = null
  for (let i = 0; i < list.length; i++) {
    let b = list[i]
    let s = b.length === 3 ? util.select.position(b[0], b[1], b[2]) : box(util, b[0], b[1], b[2], b[3], b[4], b[5])
    out = out === null ? s : out.add(s)
  }
  return out
}

// Ponder's world hands every block empty model data, and Mekanism draws tube/pipe connections only from
// model data, so the structure's tubes render as lone, unconnected pieces. Tubes are therefore kept OUT of
// every showSection, and this element draws them instead, with their block entity's own model data (built
// from the saved connection bits).
// groups: { name: [[x,y,z], ...] }. Returns tubes(names, on): names is an array of group names or 'all';
// a group appears or disappears at that point of the timeline (use it together with show/hideSection).
const LevelRenderer = Java.loadClass('net.minecraft.client.renderer.LevelRenderer')
const TransformingVertexConsumer = Java.loadClass('net.createmod.catnip.impl.client.render.TransformingVertexConsumer')
const ChunkRenderType = Java.loadClass('net.minecraft.client.renderer.RenderType')
const BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
const ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')

// All positions of a tube group map, e.g. to keep them out of a showSection.
function tubePositions(groups) {
  let out = []
  let names = Object.keys(groups)
  for (let n = 0; n < names.length; n++) out = out.concat(groups[names[n]])
  return out
}

function connectedTubes(scene, util, groups) {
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
      console.error('[ponder fission] tube redraw failed: ' + e)
    }
  })
  return (which, on) => {
    let list = which === 'all' ? names : which
    scene.addInstruction(s => {
      for (let i = 0; i < list.length; i++) data[list[i]].on = on
    })
  }
}

// Coolant inside the reactor core. cols: fuel assemblies and control rods, gaps: empty space inside.
// Assemblies and rods can only be water-logged (fluid_logged: empty/water/lava), so for sodium an element
// draws the sodium fluid inside them with the vanilla fluid renderer. That renderer writes raw (section)
// coordinates, so catnip's TransformingVertexConsumer moves them into the scene's view, and it has to go
// into the chunk-format translucent buffer (the vanilla fluid vertices have no overlay element).
function makeCore(scene, util, cols, gaps) {
  let core = { cols: cols, gaps: gaps, state: { fluid: null } }
  let positions = []
  for (let i = 0; i < cols.length; i++) positions.push(util.grid.at(cols[i][0], cols[i][1], cols[i][2]))
  let failed = false
  let fluidStates = {}
  scene.world.addElement().onRenderLast(ctx => {
    let id = core.state.fluid
    if (id == null || failed) return
    try {
      if (!fluidStates[id]) fluidStates[id] = BuiltInRegistries.BLOCK.get(ResourceLocation.parse(id)).defaultBlockState().getFluidState()
      let world = ctx.world
      let renderer = Client.getBlockRenderer()
      let consumer = new TransformingVertexConsumer()
      consumer.prepare(ctx.buffer.getBuffer(ChunkRenderType.translucent()), ctx.graphics.pose())
      for (let i = 0; i < positions.length; i++) {
        renderer.renderLiquid(positions[i], world, consumer, world.getBlockState(positions[i]), fluidStates[id])
      }
    } catch (e) {
      failed = true
      console.error('[ponder fission] core fluid render failed: ' + e)
    }
  })
  return core
}

// kind: 'water', 'sodium' or 'dry'.
function fillCore(scene, util, core, kind) {
  let fluid = { water: 'minecraft:water', sodium: 'mekanism:sodium', dry: 'minecraft:air' }[kind]
  let logged = kind === 'water' ? 'water' : 'empty'
  if (core.gaps.length > 0) scene.world.setBlocks(boxes(util, core.gaps), fluid, false)
  scene.world.modifyBlocks(boxes(util, core.cols), s => s.with('fluid_logged', logged), false)
  scene.addInstruction(s => { core.state.fluid = kind === 'sodium' ? 'mekanism:sodium' : null })
}

// Coloured dust drifting through a tube: from [x,y,z] along [dx,dy,dz] (blocks per tick) for `ticks`.
// Inputs start at the pipe's outer end and drift in; outputs start at the outer end and drift out (life 15).
function flow(scene, key, from, motion, ticks, life) {
  scene.particles.dust(ticks, COL[key].hex, from)
    .motion(motion)
    .lifetime(life || 30)
    .density(1)
    .physics(false)
}

Ponder.registry(event => {
  event.create([
    'kubejs:ponder_fission_reactor', // the "Fission Reactor" entry in the ponder index (tags.js)
    'mekanismgenerators:fission_reactor_casing',
    'mekanismgenerators:fission_reactor_port',
    'mekanismgenerators:fission_fuel_assembly',
    'mekanismgenerators:control_rod_assembly',
    'mekanismgenerators:fission_reactor_logic_adapter',
    'mekanismgenerators:reactor_glass'
  ])
    // ------------------------------------------------------------------------------------------------
    // Scene 1: the smallest reactor (3x3x4) at x2-4, y1-4, z2-4 on a 7x7 floor.
    // ------------------------------------------------------------------------------------------------
    .scene('cura_fission_basics', 'Fission Reactor: Building and Running', 'kubejs:cura_fission_basics', (scene, util) => {
      scene.configureBasePlate(0, 0, 7)
      scene.showBasePlate()
      let tubeGroups = {
        fuel: [[5, 2, 3], [6, 2, 3]],
        waste: [[5, 3, 3], [6, 3, 3]],
        steam: [[3, 2, 5], [3, 2, 6]],
        water: [[3, 3, 5], [3, 3, 6]]
      }
      let noTubes = boxes(util, tubePositions(tubeGroups))
      let tubes = connectedTubes(scene, util, tubeGroups)
      // The smallest reactor has no empty space inside, so its water comes from water-logging the
      // fuel assembly and the control rod.
      let core = makeCore(scene, util, [[3, 2, 3], [3, 3, 3]], [])
      fillCore(scene, util, core, 'water')
      scene.idle(10)

      // SCRAM unit: both logic adapters plus the redstone circuit in the north-west corner.
      let scramList = [[1, 2, 1, 3, 3, 1], [1, 2, 2, 1, 3, 3], [3, 3, 2], [2, 3, 3]]
      // Flows (outer end of each tube to the port, or the other way for outputs)
      let fuelIn = () => flow(scene, 'fuel', [6.9, 2.5, 3.5], [-0.06, 0, 0], 70)
      let waterIn = () => flow(scene, 'water', [3.5, 3.5, 6.9], [0, 0, -0.06], 70)
      let steamOut = () => flow(scene, 'steam', [3.5, 2.5, 6.9], [0, 0, 0.06], 70, 15)
      let wasteOut = () => flow(scene, 'waste', [6.9, 3.5, 3.5], [0.06, 0, 0], 70, 15)

      // 1 Intro
      scene.world.showSection(box(util, 0, 1, 0, 6, 4, 6).substract(noTubes), Facing.down)
      tubes('all', true)
      scene.idle(15)
      scene.text(90, tr(1, 'The Fission Reactor burns {fuel|Fissile Fuel} and boils {water|Water} into {steam|Steam} for a turbine. The smallest one is 3x3x4.'), [2, 2.5, 3.5])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(100)
      tubes('all', false)
      scene.world.hideSection(box(util, 0, 1, 0, 6, 4, 6).substract(noTubes), Facing.up)
      scene.idle(20)
      fillCore(scene, util, core, 'dry')

      // 2 Floor & frame
      scene.world.showSection(box(util, 2, 1, 2, 4, 1, 4), Facing.down)
      scene.idle(10)
      scene.world.showSection(boxes(util, [[2, 2, 2, 2, 3, 2], [4, 2, 2, 4, 3, 2], [2, 2, 4, 2, 3, 4], [4, 2, 4, 4, 3, 4]]), Facing.down)
      scene.idle(10)
      scene.overlay.showOutline(PonderPalette.GREEN, 'frame', box(util, 2, 1, 2, 4, 4, 4), 70)
      scene.text(70, tr(2, 'Every edge of the box must be Fission Reactor Casing.'), [2, 3.5, 2])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(80)

      // 3 Fuel
      scene.world.showSection(util.select.position(3, 2, 3), Facing.down)
      scene.idle(10)
      scene.text(70, tr(3, 'Inside goes a column of Fission Fuel Assemblies. In the smallest reactor it is one block tall.'), [3.5, 2.5, 3.5])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(80)

      // 4 Control rod
      scene.world.showSection(util.select.position(3, 3, 3), Facing.down)
      scene.idle(10)
      scene.text(80, tr(4, 'Exactly one Control Rod Assembly sits on top of each column. A missing or extra rod stops the reactor from forming.'), [3.5, 3.5, 3.5])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(90)

      // 5 Faces
      scene.world.showSection(util.select.position(3, 2, 2), Facing.down)
      scene.idle(5)
      scene.world.showSection(util.select.position(2, 2, 3), Facing.down)
      scene.idle(10)
      scene.overlay.showOutline(PonderPalette.WHITE, 'glass', boxes(util, [[3, 2, 2], [2, 2, 3]]), 80)
      scene.text(80, tr(5, 'The faces (everything except the edges) can be Casing, Reactor Glass, Ports or Logic Adapters. Glass lets you look inside.'), [3.5, 2.5, 2])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(90)

      // 6 Ports (south and east faces: turn the camera)
      scene.rotateCameraY(180)
      scene.idle(25)
      scene.world.modifyBlock([3, 2, 4], s => s.with('mode', 'input'), false)
      scene.world.modifyBlock([4, 3, 3], s => s.with('mode', 'input'), false)
      scene.world.showSection(boxes(util, [[4, 2, 3], [4, 3, 3], [3, 2, 4], [3, 3, 4]]), Facing.down)
      scene.idle(15)
      scene.overlay.showOutline(PonderPalette.INPUT, 'ports', boxes(util, [[4, 2, 3], [4, 3, 3], [3, 2, 4], [3, 3, 4]]), 60)
      scene.text(60, tr(6, 'Fission Reactor Ports go on the faces too. Every port starts out as {input|Input}.'), [3.5, 3, 5])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(70)
      scene.showControls(70, [3.5, 2.5, 5], 'down')
        .rightClick()
        .withItem('mekanism:configurator')
        .whileSneaking()
      scene.text(70, tr(7, 'Sneak + right-click a port with a Configurator to cycle it: {input|Input}, {wastePort|Output Waste}, {coolant|Output Coolant}.'), [3.5, 2.5, 5])
        .placeNearTarget()
      scene.idle(25)
      scene.world.modifyBlock([3, 2, 4], s => s.with('mode', 'output_waste'), false)
      scene.overlay.showOutline(PonderPalette.OUTPUT, 'port_s', util.select.position(3, 2, 4), 20)
      scene.idle(20)
      scene.world.modifyBlock([3, 2, 4], s => s.with('mode', 'output_coolant'), false)
      scene.overlay.showOutline(PonderPalette.MEDIUM, 'port_s', util.select.position(3, 2, 4), 60)
      scene.idle(35)
      scene.showControls(40, [5, 3.5, 3.5], 'down')
        .rightClick()
        .withItem('mekanism:configurator')
        .whileSneaking()
      scene.idle(20)
      scene.world.modifyBlock([4, 3, 3], s => s.with('mode', 'output_waste'), false)
      scene.overlay.showOutline(PonderPalette.OUTPUT, 'port_e', util.select.position(4, 3, 3), 40)
      scene.idle(30)

      // 7 Pipes
      tubes(['fuel'], true)
      scene.idle(5)
      tubes(['water'], true)
      scene.idle(10)
      fuelIn()
      waterIn()
      scene.idle(10)
      fillCore(scene, util, core, 'water')
      scene.overlay.showOutline(PonderPalette.INPUT, 'in_ports', boxes(util, [[4, 2, 3], [3, 3, 4]]), 70)
      scene.text(70, tr(8, '{fuel|Fissile Fuel} arrives through Pressurized Tubes, {water|Water} through Mechanical Pipes. Both go into {input|Input} ports.'), [5.5, 2.5, 3.5])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(80)
      tubes(['steam'], true)
      scene.idle(10)
      steamOut()
      scene.overlay.showOutline(PonderPalette.MEDIUM, 'out_coolant', util.select.position(3, 2, 4), 70)
      scene.text(70, tr(9, '{steam|Steam}, the heated coolant, leaves through {coolant|Output Coolant}. Send it to your Industrial Turbine.'), [3.5, 2.5, 6])
        .placeNearTarget()
      scene.idle(80)
      tubes(['waste'], true)
      scene.idle(10)
      wasteOut()
      scene.overlay.showOutline(PonderPalette.OUTPUT, 'out_waste', util.select.position(4, 3, 3), 80)
      scene.text(80, tr(10, '{waste|Nuclear Waste} leaves through {wastePort|Output Waste}. Never let it back up: pipe it to a Radioactive Waste Barrel, or on to Plutonium and Polonium later.'), [5.5, 3.5, 3.5])
        .placeNearTarget()
      scene.idle(90)

      // 8 Roof
      scene.rotateCameraY(180)
      scene.idle(25)
      scene.world.showSection(box(util, 2, 4, 2, 4, 4, 4), Facing.down)
      scene.idle(15)
      scene.text(60, tr(11, 'Close it with a casing roof. The reactor forms once the box is complete.'), [3, 4.5, 2])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(70)

      // 9 Start it (everything flows while it runs)
      scene.showControls(60, [3.5, 3, 2], 'down').rightClick()
      scene.text(70, tr(12, 'Right-click it to open the GUI. Set the burn rate to 0.1 mB/t, then press Activate.'), [3.5, 2.5, 2])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(80)
      fuelIn()
      waterIn()
      steamOut()
      wasteOut()
      scene.text(70, tr(13, 'Raise the burn rate slowly while watching the temperature. One assembly allows up to 1 mB/t.'), [3.5, 2.5, 2])
        .placeNearTarget()
      scene.idle(80)
      scene.text(80, tr(14, 'No coolant, or {waste|waste} and {steam|steam} backing up, means heat, damage, and in the end a meltdown.'), [3.5, 2.5, 2])
        .colored(PonderPalette.RED)
        .placeNearTarget()
      scene.idle(90)

      // 10 Auto-SCRAM: shown lifted above the reactor, explained, then snapped into its slot
      scene.encapsulateBounds(util.grid.at(1, 7, 1))
      let scram = scene.world.showIndependentSection(boxes(util, scramList), Facing.down)
      scene.world.moveSection(scram, [0, 3, 0], 0)
      scene.idle(20)
      scene.text(60, tr(15, 'Two Logic Adapters and a little redstone shut the reactor down automatically.'), [2, 6.5, 2])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(70)
      scene.overlay.showOutline(PonderPalette.RED, 'adapter', box(util, 3, 6, 2, 3, 6, 2), 70)
      scene.showControls(60, [3.5, 7, 2.5], 'down').rightClick()
      scene.text(70, tr(16, 'Set this one to Damage Critical: it sends out redstone once the reactor reaches 100% damage.'), [3.5, 6.5, 2])
        .placeNearTarget()
      scene.idle(80)
      scene.overlay.showOutline(PonderPalette.GREEN, 'adapter', box(util, 2, 6, 3, 2, 6, 3), 70)
      scene.text(70, tr(17, 'Set this one to Activation: the reactor only runs while this adapter is powered.'), [2, 6.5, 3.5])
        .placeNearTarget()
      scene.idle(80)
      scene.text(80, tr(18, 'The redstone torch flips the signal. Normally it is on, so the reactor runs.'), [1.5, 6.5, 2.5])
        .placeNearTarget()
      scene.idle(90)
      scene.world.modifyBlock([3, 3, 1], s => s.with('power', '15'), false)
      scene.world.modifyBlock([2, 3, 1], s => s.with('power', '15'), false)
      scene.world.modifyBlock([1, 3, 2], s => s.with('lit', 'false'), false)
      scene.world.modifyBlock([1, 3, 3], s => s.with('power', '0'), false)
      scene.text(80, tr(19, 'On critical damage the torch turns off, the Activation adapter loses power, and the reactor stops.'), [1.5, 6.5, 2.5])
        .colored(PonderPalette.RED)
        .placeNearTarget()
      scene.idle(90)
      scene.world.modifyBlock([3, 3, 1], s => s.with('power', '0'), false)
      scene.world.modifyBlock([2, 3, 1], s => s.with('power', '0'), false)
      scene.world.modifyBlock([1, 3, 2], s => s.with('lit', 'true'), false)
      scene.world.modifyBlock([1, 3, 3], s => s.with('power', '15'), false)
      scene.world.moveSection(scram, [0, -3, 0], 20)
      scene.idle(30)
      scene.text(70, tr(20, 'Both adapters simply take the place of two face blocks.'), [2, 3.5, 3.5])
        .placeNearTarget()
      scene.idle(80)
      scene.text(80, tr(21, 'Temperature or Critical Waste Level modes react earlier than Damage Critical.'), [3.5, 3.5, 2])
        .placeNearTarget()
      scene.idle(90)
      // Multibuilder Tool (mbtool:mbtool) shortcut
      scene.showControls(60, [3.5, 3.5, 2], 'down').rightClick().withItem('mbtool:mbtool')
      scene.text(120, tr(22, 'Built one by hand? The Multibuilder Tool places a whole reactor in one go. Sneak + right-click it to pick the structure and load the blocks, charge it with FE, then right-click where it should go.'), [3.5, 3.5, 2])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(130)
      scene.markAsFinished()
    })

    // ------------------------------------------------------------------------------------------------
    // Scene 2: a 7x7x7 reactor (5x5x5 inside) at x2-8, y1-7, z2-8 on an 11x11 floor.
    // 13 columns in a checkerboard, 4 assemblies each (y2-5) plus a rod (y6).
    // ------------------------------------------------------------------------------------------------
    .scene('cura_fission_scaling', 'Fission Reactor: Scaling Up', 'kubejs:cura_fission_scaling', (scene, util) => {
      scene.configureBasePlate(0, 0, 11)
      scene.scaleSceneView(0.8)
      scene.showBasePlate()
      let tubeGroups = {
        fuel: [[3, 2, 9], [3, 2, 10]],
        waste: [[7, 2, 9], [7, 2, 10]],
        steam: [[9, 2, 3], [10, 2, 3]],
        water: [[9, 2, 7], [10, 2, 7]]
      }
      let noTubes = boxes(util, tubePositions(tubeGroups))
      let tubes = connectedTubes(scene, util, tubeGroups)
      // Core: columns where x+z is even, coolant in the gaps (x3-7, y2-6, z3-7).
      let cols = []
      let gaps = []
      for (let y = 2; y <= 6; y++) {
        for (let x = 3; x <= 7; x++) {
          for (let z = 3; z <= 7; z++) {
            if ((x + z) % 2 === 0) cols.push([x, y, z])
            else gaps.push([x, y, z])
          }
        }
      }
      let core = makeCore(scene, util, cols, gaps)
      fillCore(scene, util, core, 'water')
      scene.idle(10)

      let scramList = [[7, 5, 1, 9, 6, 1], [9, 5, 2, 9, 6, 3], [7, 6, 2], [8, 6, 3]]
      let portList = [[8, 2, 3], [8, 2, 7], [3, 2, 8], [7, 2, 8]]

      // 1 Intro
      scene.world.showSection(box(util, 0, 1, 0, 10, 7, 10).substract(noTubes), Facing.down)
      tubes('all', true)
      scene.idle(15)
      scene.text(80, tr(23, 'A bigger reactor burns more fuel. This one is 7x7x7 and holds 52 Fission Fuel Assemblies.'), [2, 4.5, 5.5])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(90)
      tubes('all', false)
      scene.world.hideSection(box(util, 0, 1, 0, 10, 7, 10).substract(noTubes), Facing.up)
      scene.idle(20)
      fillCore(scene, util, core, 'dry')

      // 2 Shell
      scene.world.showSection(box(util, 2, 1, 2, 8, 1, 8), Facing.down)
      scene.idle(10)
      scene.world.showSection(boxes(util, [[2, 2, 2, 2, 6, 2], [8, 2, 2, 8, 6, 2], [2, 2, 8, 2, 6, 8], [8, 2, 8, 8, 6, 8]]), Facing.down)
      scene.idle(10)
      scene.text(60, tr(24, 'The shell follows the same rules at any size: casing on every edge.'), [2, 5, 2])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(70)

      // 3 Columns, row by row
      for (let z = 3; z <= 7; z++) {
        scene.world.showSection(box(util, 3, 2, z, 7, 5, z), Facing.down)
        scene.idle(6)
      }
      scene.idle(10)
      scene.text(80, tr(25, 'Fuel Assemblies stack into columns. Each one adds 1 mB/t to the max burn rate and 8,000 mB of fuel space.'), [3.5, 4, 3.5])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(90)

      // 4 Rods
      scene.world.showSection(box(util, 3, 6, 3, 7, 6, 7), Facing.down)
      scene.idle(10)
      scene.text(60, tr(26, 'Every column still needs its own Control Rod Assembly on top.'), [3.5, 6.5, 3.5])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(70)

      // 5 Spacing: show a wrong column in a gap, then remove it
      scene.overlay.showOutline(PonderPalette.GREEN, 'gaps', box(util, 3, 2, 3, 7, 6, 7), 60)
      scene.text(80, tr(27, 'Leave gaps between columns. The coolant takes heat from each assembly\'s exposed sides.'), [3.5, 4, 3])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(90)
      scene.world.setBlocks(box(util, 4, 2, 3, 4, 5, 3), 'mekanismgenerators:fission_fuel_assembly', true)
      scene.overlay.showOutline(PonderPalette.RED, 'gaps', box(util, 3, 2, 3, 5, 5, 3), 80)
      scene.text(80, tr(28, 'Touching columns cover each other\'s sides, so the reactor cools worse (lower Boil Efficiency).'), [4.5, 4, 3])
        .colored(PonderPalette.RED)
        .placeNearTarget()
      scene.idle(90)
      scene.world.restoreBlocks(box(util, 4, 2, 3, 4, 5, 3))
      scene.idle(15)

      // 6 Glass walls and roof (ports and adapters stay hidden for now)
      let walls = boxes(util, [[3, 2, 2, 7, 6, 2], [3, 2, 8, 7, 6, 8], [2, 2, 3, 2, 6, 7], [8, 2, 3, 8, 6, 7]])
        .substract(boxes(util, portList))
        .substract(boxes(util, [[7, 6, 2], [8, 6, 3]]))
      scene.world.showSection(walls, Facing.down)
      scene.idle(15)
      scene.world.showSection(box(util, 2, 7, 2, 8, 7, 8), Facing.down)
      scene.idle(15)
      scene.text(60, tr(29, 'Use as much Reactor Glass as you like on the faces, including the roof.'), [5, 7.5, 2])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(70)

      // 7 Ports and pipes (south/east faces: turn the camera)
      scene.rotateCameraY(180)
      scene.idle(25)
      scene.world.showSection(boxes(util, portList), Facing.down)
      scene.idle(10)
      tubes('all', true)
      scene.idle(15)
      scene.overlay.showOutline(PonderPalette.INPUT, 'p_in', boxes(util, [[8, 2, 7], [3, 2, 8]]), 80)
      scene.overlay.showOutline(PonderPalette.MEDIUM, 'p_cool', util.select.position(8, 2, 3), 80)
      scene.overlay.showOutline(PonderPalette.OUTPUT, 'p_waste', util.select.position(7, 2, 8), 80)
      flow(scene, 'fuel', [3.5, 2.5, 10.9], [0, 0, -0.06], 80)
      flow(scene, 'water', [10.9, 2.5, 7.5], [-0.06, 0, 0], 80)
      flow(scene, 'steam', [10.9, 2.5, 3.5], [0.06, 0, 0], 80, 15)
      flow(scene, 'waste', [7.5, 2.5, 10.9], [0, 0, 0.06], 80, 15)
      fillCore(scene, util, core, 'water')
      scene.text(80, tr(30, 'The ports work just like before: {fuel|Fissile Fuel} and {water|Water} into {input|Input}, {steam|Steam} out of {coolant|Output Coolant}, {waste|Nuclear Waste} out of {wastePort|Output Waste}.'), [9, 2.5, 5.5])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(90)
      scene.rotateCameraY(180)
      scene.idle(25)

      // 8 SCRAM: same circuit at any size
      scene.encapsulateBounds(util.grid.at(9, 10, 3))
      let scram = scene.world.showIndependentSection(boxes(util, scramList), Facing.down)
      scene.world.moveSection(scram, [0, 3, 0], 0)
      scene.idle(20)
      scene.text(70, tr(31, 'The same SCRAM circuit works at any size: Activation adapter, Damage Critical adapter, and a torch in between.'), [8, 9.5, 2])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(80)
      scene.world.modifyBlock([9, 6, 3], s => s.with('power', '15'), false)
      scene.world.modifyBlock([9, 6, 2], s => s.with('power', '15'), false)
      scene.world.modifyBlock([8, 6, 1], s => s.with('lit', 'false'), false)
      scene.world.modifyBlock([7, 6, 1], s => s.with('power', '0'), false)
      scene.idle(40)
      scene.world.modifyBlock([9, 6, 3], s => s.with('power', '0'), false)
      scene.world.modifyBlock([9, 6, 2], s => s.with('power', '0'), false)
      scene.world.modifyBlock([8, 6, 1], s => s.with('lit', 'true'), false)
      scene.world.modifyBlock([7, 6, 1], s => s.with('power', '15'), false)
      scene.world.moveSection(scram, [0, -3, 0], 20)
      scene.idle(30)

      // 9 Numbers and sodium
      scene.text(80, tr(32, 'This reactor: 52 assemblies, so up to 52 mB/t of burn and 416,000 mB of fuel. {water|Water} cooling can\'t keep up with that.'), [2, 4.5, 5.5])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(90)
      fillCore(scene, util, core, 'sodium')
      scene.text(80, tr(33, 'Cool it with {sodium|Sodium} instead. It leaves the {coolant|Output Coolant} port as {hotSodium|Superheated Sodium}.'), [2, 4.5, 5.5])
        .placeNearTarget()
      scene.idle(90)
      scene.text(90, tr(34, 'A Thermoelectric Boiler turns {hotSodium|Superheated Sodium} and {water|Water} into {steam|Steam} for the turbine, and the cooled {sodium|Sodium} goes back in. See the Sodium Cooling quest.'), [2, 4.5, 5.5])
        .placeNearTarget()
      scene.idle(100)
      // Multibuilder Tool (mbtool:mbtool) shortcut
      scene.showControls(60, [2, 4.5, 5.5], 'down').rightClick().withItem('mbtool:mbtool')
      scene.text(90, tr(35, 'The Multibuilder Tool can place a fission reactor for you too: pick one from its structure list.'), [2, 4.5, 5.5])
        .placeNearTarget()
        .attachKeyFrame()
      scene.idle(100)
      scene.markAsFinished()
    })
})
