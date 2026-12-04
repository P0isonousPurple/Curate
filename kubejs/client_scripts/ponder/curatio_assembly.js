// Ponder: Curatio I and II on a Create sequenced assembly line. Structure doc: .ponder/structures/cura_sequenced_assembly.md
// Recipes: server_scripts/recipes/curatio.js (deploy x3 + press, 4 loops). Curatio I: Bronze base, Enderium, Tertium,
// Refined Glowstone. Curatio II: Curatio I base, Supremium, Refined Obsidian, Infused Gold.
// The main belt (z3) runs west, the return belt (z5) east; a powered Gearshift reverses one against the other.
// All kinetics run at 48 rpm in the scene (saved at 90): belt items then move exactly 0.1 block per tick
// (Create: belt speed = rpm / 480), so idle(10) per block keeps items under the stations. Items, deployer arms and
// the press are driven by hand through Create's CreateSceneBuilder (first Create scene in this pack).
// Camera: the deployer supply chests stand north of the stations, so the run chapters turn the camera 180 degrees.
// Elite Logistical Transporters need model data: drawn by modelDataBlocks, kept out of every section.
;(() => {
  let SEC = '§'
  // Legend: names e (yellow), input a (green), loop 9 (blue), output 6 (gold), refills d (pink), power b (aqua).
  let w = (code, text) => {
    let words = text.split(' ')
    let out = []
    for (let i = 0; i < words.length; i++) out.push(SEC + code + words[i])
    return out.join(' ') + SEC + 'r'
  }
  // Scene text: tr(n, English markup, [args]); see startup_scripts/ponder_lang.js
  let tr = (n, en, args) => global.curaPonderText('curatio_assembly', w, n, en, args)
  // Item names as the game shows them, so they follow the client language too
  let itemName = id => String(Item.of(id).getHoverName().getString())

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
  let at = (util, p) => util.grid.at(p[0], p[1], p[2])

  let LevelRenderer = Java.loadClass('net.minecraft.client.renderer.LevelRenderer')
  let CompoundTag = Java.loadClass('net.minecraft.nbt.CompoundTag')
  let CreateSceneBuilder = Java.loadClass('com.simibubi.create.foundation.ponder.CreateSceneBuilder')
  let PressBE = Java.loadClass('com.simibubi.create.content.kinetics.press.MechanicalPressBlockEntity')
  let PressMode = Java.loadClass('com.simibubi.create.content.kinetics.press.PressingBehaviour$Mode')
  let FunnelBE = Java.loadClass('com.simibubi.create.content.logistics.funnel.FunnelBlockEntity')
  let LOG = '[ponder curatio] '

  // Verified helper from the ponder-scene template (Mekanism transmitters).
  let modelDataBlocks = (scene, util, groups) => {
    let names = Object.keys(groups)
    let data = {}
    for (let n = 0; n < names.length; n++) {
      let list = groups[names[n]]
      let positions = []
      for (let i = 0; i < list.length; i++) positions.push(at(util, list[i]))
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

  // ---- Layout (regions of .ponder/structures/cura_sequenced_assembly.md)
  let L = {
    floor: [0, 0, 0, 16, 1, 7],
    mainBelt: [2, 1, 3, 13, 1, 3],
    returnBelt: [2, 1, 5, 12, 1, 5],
    gearshift: [10, 1, 4],
    lever: [10, 2, 4],
    powerShaft: [10, 1, 7],
    riser: [10, 1, 6, 10, 3, 6],
    topShaft: [10, 3, 5],
    driveBelt: [4, 3, 4, 10, 3, 4],
    deployers: [[10, 3, 3], [8, 3, 3], [6, 3, 3]],
    press: [4, 3, 3],
    inputChest: [14, 2, 3],
    inputFunnel: [13, 2, 3],
    westPull: [2, 2, 3],
    westChest: [2, 2, 4],
    westPush: [2, 2, 5],
    eastPull: [12, 2, 5],
    eastChest: [12, 2, 4],
    eastPush: [12, 2, 3],
    supplyChests: [[6, 2, 2], [8, 2, 2], [10, 2, 2]],
    transporters: [[6, 3, 2], [8, 3, 2], [10, 3, 2]]
  }
  let RPM = 48
  let STEP = 10 // ticks per block at RPM

  let RECIPES = {
    1: {
      base: 'alltheores:bronze_ingot',
      parts: ['alltheores:enderium_ingot', 'mysticalagriculture:tertium_ingot', 'mekanism:ingot_refined_glowstone'],
      incomplete: 'kubejs:incomplete_curatio_1',
      result: 'kubejs:curatio_1'
    },
    2: {
      base: 'kubejs:curatio_1',
      parts: ['mysticalagriculture:supremium_ingot', 'mekanism:ingot_refined_obsidian', 'kubejs:infused_gold_ingot'],
      incomplete: 'kubejs:incomplete_curatio_2',
      result: 'kubejs:curatio_2'
    }
  }

  let floorSel = util => box(util, 0, 0, 0, 16, 1, 7)
    .substract(boxes(util, [L.mainBelt, L.returnBelt, L.gearshift, [10, 1, 6], L.powerShaft]))
  let buildSel = util => box(util, 0, 1, 0, 16, 4, 7).substract(floorSel(util)).substract(boxes(util, L.transporters))

  // ---- Line actions (timeline steps; each idles for its own duration)
  let line = (scene, util, create) => {
    let cw = create.world
    let self = {}
    self.speed = (sel, rpm) => cw.setKineticSpeed(sel, rpm)
    self.runAll = () => {
      cw.setKineticSpeed(util.select.everywhere(), -RPM)
      cw.setKineticSpeed(boxes(util, [L.mainBelt]), RPM)
    }
    self.stopAll = () => cw.setKineticSpeed(util.select.everywhere(), 0)
    self.spawn = (beltPos, from, id) => cw.createItemOnBelt(at(util, beltPos), from, Item.of(id))
    self.travel = blocks => scene.idle(Math.round(blocks * STEP))
    self.deploy = (link, deployerPos, result) => {
      let p = at(util, deployerPos)
      cw.stallBeltItem(link, true)
      cw.moveDeployer(p, 1, 20)
      scene.idle(20)
      cw.changeBeltItemTo(link, Item.of(result))
      cw.moveDeployer(p, -1, 20)
      scene.idle(20)
      cw.stallBeltItem(link, false)
    }
    self.press = (link, input, result) => {
      let p = at(util, L.press)
      cw.stallBeltItem(link, true)
      cw.modifyBlockEntity(p, PressBE, be => be.getPressingBehaviour().start(PressMode.BELT))
      scene.idle(20)
      cw.modifyBlockEntity(p, PressBE, be => be.getPressingBehaviour().makePressingParticleEffect(util.vector.of(4.5, 1.9, 3.5), Item.of(input)))
      cw.changeBeltItemTo(link, Item.of(result))
      scene.idle(20)
      cw.stallBeltItem(link, false)
    }
    self.take = (beltPos, funnelPos) => {
      cw.removeItemsFromBelt(at(util, beltPos))
      cw.flapFunnel(at(util, funnelPos), false)
    }
    // Deployer hand item: the renderer draws the block entity's HeldItem.
    self.setHeld = (pos, id) => {
      scene.world.modifyBlockEntityNBT(util.select.position(pos[0], pos[1], pos[2]), false, nbt => {
        let held = new CompoundTag()
        held.putString('id', id)
        held.putInt('count', 64)
        nbt.put('HeldItem', held)
      })
    }
    self.setFilter = (pos, id) => cw.setFilterData(util.select.position(pos[0], pos[1], pos[2]), FunnelBE, Item.of(id))
    // One pass from the input funnel (x13) to the end of the main belt (x2); leaves the item stalled at x2.
    self.pass = (r, from, texts) => {
      let link = self.spawn([13, 1, 3], Facing.east, from)
      self.travel(3)
      let items = [r.incomplete, r.incomplete, r.incomplete]
      for (let i = 0; i < 3; i++) {
        if (texts && texts[i]) texts[i]()
        self.deploy(link, L.deployers[i], items[i])
        self.travel(2)
      }
      if (texts && texts[3]) texts[3]()
      self.press(link, r.incomplete, r.incomplete)
      self.travel(2)
      cw.stallBeltItem(link, true)
      return link
    }
    return self
  }

  let setup = (scene, util) => {
    scene.configureBasePlate(0, 0, 17)
    scene.removeShadow()
    scene.scaleSceneView(0.7)
    scene.world.showSection(floorSel(util), Facing.up)
    let tp = modelDataBlocks(scene, util, { feed: L.transporters })
    let create = new CreateSceneBuilder(scene)
    return { tp: tp, create: create, ln: line(scene, util, create) }
  }

  // ===================================================================================================
  // Scene 1: Curatio I
  // ===================================================================================================
  let sceneCuratio1 = (scene, util) => {
    let S = setup(scene, util)
    let ln = S.ln
    let r = RECIPES[1]
    ln.runAll()
    scene.idle(10)

    // 1 The line
    let build = buildSel(util)
    scene.world.showSection(build, Facing.down)
    S.tp('all', true)
    scene.idle(20)
    scene.text(100, tr(1, '{6|Curatio I} and {6|II} are made on a Create {e|sequenced assembly} line. Each pass, three Deployers add an ingot and a Press stamps it.'), [8, 3.5, 3.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(110)
    scene.text(80, tr(2, 'It takes {e|4 passes}, so the unfinished ingot loops back to the start until it is done.'), [2.5, 2.5, 4.5])
      .placeNearTarget()
    scene.idle(90)
    scene.world.hideSection(build, Facing.up)
    S.tp('all', false)
    scene.idle(20)
    ln.stopAll()

    // 2 Main belt
    scene.world.showSection(boxes(util, [L.mainBelt]), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.GREEN, 'belt', boxes(util, [L.mainBelt]), 80)
    scene.text(80, tr(3, 'A {e|Belt} carries the ingot west, from the input at the east end to the Press.'), [8, 1.9, 3.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(90)

    // 3 Stations
    for (let i = 0; i < 3; i++) {
      scene.world.showSection(boxes(util, [L.deployers[i]]), Facing.down)
      scene.idle(8)
    }
    scene.idle(10)
    scene.text(100, tr(4, 'Each {e|Deployer} holds one ingredient and applies it to the ingot passing below. They follow the recipe order:'), [10.5, 3.5, 3.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(110)
    for (let i = 0; i < 3; i++) {
      let d = L.deployers[i]
      scene.overlay.showOutline(PonderPalette.WHITE, 'station', boxes(util, [d]), 40)
      scene.text(40, (i + 1) + '. ' + w('e', itemName(r.parts[i])), [d[0] + 0.5, d[1] + 0.5, d[2] + 0.5])
        .placeNearTarget()
      scene.idle(50)
    }
    scene.world.showSection(boxes(util, [L.press]), Facing.down)
    scene.idle(15)
    scene.text(70, tr(5, 'The {e|Mechanical Press} finishes the pass.'), [4.5, 3.5, 3.5])
      .placeNearTarget()
    scene.idle(80)

    // 4 Power
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.world.showSection(boxes(util, [L.powerShaft]), Facing.down)
    scene.idle(10)
    scene.text(60, tr(6, '{b|Rotation} comes in on this shaft.'), [10.5, 1.9, 7.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(70)
    scene.world.showSection(boxes(util, [L.riser, L.topShaft]), Facing.down)
    scene.idle(10)
    scene.world.showSection(boxes(util, [L.driveBelt]), Facing.down)
    scene.idle(15)
    let drive = boxes(util, [L.powerShaft, L.riser, L.topShaft, L.driveBelt, L.press].concat(L.deployers))
    ln.speed(drive, -RPM)
    S.create.effects.rotationSpeedIndicator(at(util, [10, 3, 4]))
    scene.text(90, tr(7, 'A vertical belt lifts it to the drive belt on top, which turns the Press and the Deployers.'), [7, 3.8, 4.5])
      .placeNearTarget()
    scene.idle(100)
    scene.world.showSection(boxes(util, [L.returnBelt, L.gearshift]), Facing.down)
    scene.idle(10)
    scene.world.showSection(boxes(util, [L.lever]), Facing.down)
    scene.idle(15)
    ln.speed(boxes(util, [L.returnBelt, L.gearshift]), -RPM)
    ln.speed(boxes(util, [L.mainBelt]), RPM)
    scene.effects.indicateRedstone(at(util, L.lever))
    scene.overlay.showOutline(PonderPalette.BLUE, 'shift', boxes(util, [L.gearshift, L.lever]), 90)
    scene.text(90, tr(8, 'Down below it also runs the return belt. A {e|Gearshift} powered by a lever turns the main belt the other way.'), [10.5, 1.9, 4.5])
      .placeNearTarget()
    scene.idle(100)

    // 5 Input
    scene.world.showSection(boxes(util, [L.inputChest, L.inputFunnel]), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.GREEN, 'input', boxes(util, [L.inputChest, L.inputFunnel]), 80)
    scene.text(80, tr(9, 'Put {a|Bronze Ingots} in this chest. The {e|Brass Funnel} puts them on the belt.'), [14.5, 2.8, 3.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(90)

    // 6 One pass
    let first = true
    let stationText = i => () => {
      let d = i < 3 ? L.deployers[i] : L.press
      let msg = i < 3 ? w('e', itemName(r.parts[i])) : tr(28, 'Pressed: one pass done.')
      if (i === 0) msg = tr(29, '{e|%1} goes on. The ingot is now {e|%2}.', [itemName(r.parts[0]), itemName(r.incomplete)])
      let t = scene.text(i === 0 ? 70 : 40, msg, [d[0] + 0.5, 2.5, d[2] + 0.5]).placeNearTarget()
      if (first) {
        t.attachKeyFrame()
        first = false
      }
    }
    let link = ln.pass(r, r.base, [stationText(0), stationText(1), stationText(2), stationText(3)])

    // 7 Loop
    scene.world.showSection(boxes(util, [L.westPull, L.westChest]), Facing.down)
    scene.idle(15)
    scene.text(60, tr(10, 'At the end, a funnel pulls the ingot into this chest.'), [2.5, 2.8, 3.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(20)
    ln.take([2, 1, 3], L.westPull)
    scene.idle(50)
    scene.world.showSection(boxes(util, [L.westPush]), Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.MEDIUM, 'filter', boxes(util, [L.westPush]), 110)
    scene.text(110, tr(11, 'This funnel only lets {9|Incomplete Curatio I} back out. Put one in its filter: take the first one out of the chest after its first pass.'), [2.5, 2.5, 5.5])
      .placeNearTarget()
    scene.idle(120)
    link = ln.spawn([2, 1, 5], Facing.north, r.incomplete)
    scene.overlay.showOutline(PonderPalette.MEDIUM, 'loop', boxes(util, [L.returnBelt]), 60)
    scene.text(60, tr(12, 'The {9|return belt} carries it back east.'), [7, 1.9, 5.5])
      .placeNearTarget()
    ln.travel(4)
    scene.world.showSection(boxes(util, [L.eastPull, L.eastChest, L.eastPush]), Facing.down)
    scene.idle(15)
    scene.text(70, tr(13, 'A second chest puts it back on the main belt.'), [12.5, 2.8, 4.5])
      .placeNearTarget()
    ln.travel(6 - 1.5)
    ln.take([12, 1, 5], L.eastPull)
    scene.idle(10)
    link = ln.spawn([12, 1, 3], Facing.south, r.incomplete)
    ln.travel(2)
    scene.text(70, tr(14, 'The next pass begins. After the {e|4th} press it is finished.'), [10.5, 2.5, 3.5])
      .placeNearTarget()
    ln.deploy(link, L.deployers[0], r.incomplete)
    scene.idle(30)
    S.create.world.removeItemsFromBelt(at(util, [10, 1, 3]))
    scene.idle(10)

    // 8 Refills
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.world.showSection(boxes(util, L.supplyChests), Facing.down)
    scene.idle(15)
    S.tp('all', true)
    scene.idle(10)
    scene.overlay.showOutline(PonderPalette.FAST, 'feed', boxes(util, L.supplyChests.concat(L.transporters)), 100)
    scene.text(100, tr(15, 'Each Deployer holds one stack. To keep it going, an {d|Elite Logistical Transporter} pulls from the chest in front and refills the Deployer.'), [8.5, 3.5, 2.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(110)

    // 9 Done
    link = ln.spawn([7, 1, 3], Facing.up, r.incomplete)
    scene.text(70, tr(16, 'On the {e|4th pass} the Press turns it into {6|Curatio I}.'), [4.5, 3.5, 3.5])
      .placeNearTarget()
      .attachKeyFrame()
    ln.travel(3)
    ln.press(link, r.incomplete, r.result)
    ln.travel(2)
    S.create.world.stallBeltItem(link, true)
    scene.idle(10)
    ln.take([2, 1, 3], L.westPull)
    scene.idle(10)
    scene.effects.indicateSuccess(at(util, L.westChest))
    scene.overlay.showOutline(PonderPalette.OUTPUT, 'out', boxes(util, [L.westChest]), 100)
    scene.text(100, tr(17, '{6|Curatio I} does not match the filter, so it stays in this chest. Take your ingots from here.'), [2.5, 2.8, 4.5])
      .placeNearTarget()
    scene.idle(110)
    scene.text(70, tr(18, 'The same line makes {6|Curatio II}: see the next scene.'), [8, 3.5, 3.5])
      .placeNearTarget()
    scene.idle(80)
    scene.markAsFinished()
  }

  // ===================================================================================================
  // Scene 2: Curatio II (same line, retooled)
  // ===================================================================================================
  let sceneCuratio2 = (scene, util) => {
    let S = setup(scene, util)
    let ln = S.ln
    let r = RECIPES[2]
    ln.runAll()
    scene.idle(10)

    // 1 Same line
    scene.world.showSection(buildSel(util), Facing.down)
    S.tp('all', true)
    scene.idle(20)
    scene.text(80, tr(19, '{6|Curatio II} runs on the same line. Only three things change.'), [8, 3.5, 3.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(90)

    // 2 Ingredients
    scene.text(90, tr(20, 'First the Deployers: give them the new ingredients, again in recipe order.'), [10.5, 3.5, 3.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(100)
    for (let i = 0; i < 3; i++) {
      let d = L.deployers[i]
      scene.showControls(40, [d[0] + 0.5, d[1] + 1, d[2] + 0.5], 'down').rightClick().withItem(r.parts[i])
      scene.idle(15)
      ln.setHeld(d, r.parts[i])
      scene.text(40, (i + 1) + '. ' + w('e', itemName(r.parts[i])), [d[0] + 0.5, d[1] + 0.5, d[2] + 0.5])
        .placeNearTarget()
      scene.idle(45)
    }
    scene.overlay.showOutline(PonderPalette.FAST, 'feed', boxes(util, L.supplyChests), 80)
    scene.text(80, tr(21, 'Restock the {d|chests} in front with the same three items.'), [8.5, 2.8, 2.5])
      .placeNearTarget()
    scene.idle(90)
    scene.text(80, tr(22, '{e|Infused Gold Ingot} is a second Apothic infusion of an {e|Attuned Gold Ingot}.'), [6.5, 3.5, 3.5])
      .placeNearTarget()
    scene.idle(90)

    // 3 Filter
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.showControls(60, [2.5, 2.9, 5.5], 'down').rightClick().withItem(r.incomplete)
    scene.idle(15)
    ln.setFilter(L.westPush, r.incomplete)
    scene.overlay.showOutline(PonderPalette.MEDIUM, 'filter', boxes(util, [L.westPush]), 110)
    scene.text(110, tr(23, 'Then the loop funnel: its filter needs an {9|Incomplete Curatio II}. Without it the unfinished ingots stay in the chest after one pass.'), [2.5, 2.5, 5.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(120)

    // 4 Input
    scene.showControls(50, [14.5, 3, 3.5], 'down').rightClick().withItem(r.base)
    scene.overlay.showOutline(PonderPalette.GREEN, 'input', boxes(util, [L.inputChest, L.inputFunnel]), 70)
    scene.text(70, tr(24, 'Last, feed {a|Curatio I} into the input instead of Bronze.'), [14.5, 2.8, 3.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(80)

    // 5 Run
    let link = ln.pass(r, r.base, [() => {
      scene.text(60, tr(30, 'Every pass now adds {e|%1}, {e|%2} and {e|%3}.', [itemName(r.parts[0]), itemName(r.parts[1]), itemName(r.parts[2])]), [10.5, 2.5, 3.5])
        .placeNearTarget()
        .attachKeyFrame()
    }])
    ln.take([2, 1, 3], L.westPull)
    scene.idle(10)
    link = ln.spawn([2, 1, 5], Facing.north, r.incomplete)
    scene.text(60, tr(25, 'It loops like before: {e|4 passes} in total.'), [7, 1.9, 5.5])
      .placeNearTarget()
    ln.travel(10)
    ln.take([12, 1, 5], L.eastPull)
    scene.idle(10)
    scene.effects.indicateSuccess(at(util, L.westChest))
    scene.overlay.showOutline(PonderPalette.OUTPUT, 'out', boxes(util, [L.westChest]), 90)
    scene.text(90, tr(26, 'After the 4th press, {6|Curatio II} stays in this chest.'), [2.5, 2.8, 4.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(100)

    // 6 Next
    scene.text(80, tr(27, '{e|32} {6|Curatio II} go into a PneumaticCraft {e|Pressure Chamber} for {e|Curatio III}.'), [8, 3.5, 3.5])
      .placeNearTarget()
    scene.idle(90)
    scene.markAsFinished()
  }

  Ponder.registry(event => {
    event.create([
      'kubejs:ponder_curatio',
      'kubejs:curatio_1',
      'kubejs:incomplete_curatio_1',
      'kubejs:curatio_2',
      'kubejs:incomplete_curatio_2'
    ])
      .scene('cura_curatio_1', 'Curatio I: Sequenced Assembly', 'kubejs:cura_sequenced_assembly', sceneCuratio1)
      .scene('cura_curatio_2', 'Curatio II: Retooling the Line', 'kubejs:cura_sequenced_assembly', sceneCuratio2)
  })
})()
