// Ponder: Simple Storage Network (Integrated Dynamics + Tunnels + Terminals).
// Structure doc: .ponder/structures/cura_id_storage.md
// - cura_id_storage (kubejs:cura_id_storage): quartz wall at z2 (x0-8, y1-4) with the network behind it (south).
//   6 double Diamond Chests (x2-3 and x5-6, z3-5) with Logic Cable in the gap at x4 (y1, z3-5); every cable
//   has an Item Interface on its west and east side. The cable climbs to (4,2,3) and into the wall at (4,2,2),
//   which carries a quartz facade and a Storage Terminal on its north (front) face.
// - Default camera sees the front (north). The chests are behind a 4-high wall, so chapters 2-4 and 8 turn
//   the camera 180 degrees.
// - No power: config/integrateddynamics-common.toml energyConsumptionMultiplier = 0.
// - Parts (interfaces, terminal) and the facade are stored in the cable block entity, not as blocks. The scene
//   strips them with modifyBlockEntityNBT and puts them back chapter by chapter (partContainer.parts filtered
//   by __side, facadeBlockTag, realCable). A cable with realCable = 0 renders only its parts: that is how ID
//   shows a part placed straight on a chest before any cable is there.
// - ID's cable model reads its data from the level's block entity (CableModelBase.getModelData(level, pos..)),
//   which Ponder's renderer calls, so the cables are shown with showSection (no modelDataBlocks). The model
//   caches that data until BlockEntityMultipartTicking.onUpdateReceived(), so every edit resets the cache and
//   then redraws the sections. Failures log '[ponder id_storage]'.
// - Placement wording: the user places interfaces on the chest first and wires the cable afterwards.
;(() => {
  // ---- Colour legend. Outlines: interfaces INPUT, terminal OUTPUT, cable WHITE, room to grow GREEN.
  let SEC = '§'
  let COL = {
    block: { code: 'e', hex: 0xFFFF55 },   // block and part names, as in the quests
    item: { code: '6', hex: 0xFFAA00 }     // items moving through the network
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
  let tr = (n, en, args) => global.curaPonderText('id_storage', c, n, en, args)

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

  let MultipartBE = Java.loadClass('org.cyclops.integrateddynamics.core.blockentity.BlockEntityMultipartTicking')
  let ListTag = Java.loadClass('net.minecraft.nbt.ListTag')
  let LOG = '[ponder id_storage] '

  // ---- Layout (regions of .ponder/structures/cura_id_storage.md)
  let L = {
    floor: [0, 0, 0, 8, 0, 7],
    wall: [0, 1, 2, 8, 4, 2],
    chestsWest: [2, 1, 3, 3, 1, 5],
    chestsEast: [5, 1, 3, 6, 1, 5],
    cableLow: [[4, 1, 3], [4, 1, 4], [4, 1, 5]],
    riser: [4, 2, 3],
    terminal: [4, 2, 2],
    grow: [2, 1, 6, 6, 1, 6]
  }
  let ALL_CABLES = L.cableLow.concat([L.riser, L.terminal])

  // ---- Cable block entity edits. State per scene run: the original parts and facade of each cable, read the
  // first time a cable is edited (the structure reloads on every replay, and so does this stash).
  // cableState(pos, { sides: ['west', ...] | 'all', real: bool, facade: bool }) is a timeline step.
  let cableEditor = (scene, util) => {
    let orig = {}
    let failed = false
    let key = p => p[0] + ',' + p[1] + ',' + p[2]
    return (p, want) => {
      let sel = util.select.position(p[0], p[1], p[2])
      // Ponder's own overloads with the class: PonderJS's (sel, boolean, fn) loses to (sel, Class, fn) in Rhino,
      // which then tries to load a class named 'false'.
      scene.world.modifyBlockEntityNBT(sel, MultipartBE, nbt => {
        if (failed) return
        try {
          let k = key(p)
          let pc = nbt.getCompound('partContainer')
          if (!orig[k]) {
            orig[k] = {
              parts: pc.getList('parts', 10).copy(),
              facade: nbt.contains('facadeBlockTag') ? nbt.getCompound('facadeBlockTag').copy() : null
            }
          }
          let o = orig[k]
          let parts = new ListTag()
          for (let i = 0; i < o.parts.size(); i++) {
            let part = o.parts.getCompound(i)
            let side = String(part.getString('__side'))
            if (want.sides === 'all' || want.sides.indexOf(side) >= 0) parts.add(part.copy())
          }
          pc.put('parts', parts)
          nbt.put('partContainer', pc)
          nbt.putBoolean('realCable', !!want.real)
          if (want.facade && o.facade != null) nbt.put('facadeBlockTag', o.facade.copy())
          else nbt.remove('facadeBlockTag')
        } catch (e) {
          failed = true
          console.error(LOG + 'cable NBT edit failed at ' + key(p) + ': ' + e)
        }
      })
      // The cable model caches its render state until onUpdateReceived(); reset it, then redraw the sections.
      scene.world.modifyBlockEntity(util.grid.at(p[0], p[1], p[2]), MultipartBE, be => {
        try {
          be.onUpdateReceived()
        } catch (e) {
          console.error(LOG + 'cable refresh failed at ' + key(p) + ': ' + e)
        }
      })
      scene.world.modifyBlockEntityNBT(sel, MultipartBE, nbt => {}, true)
    }
  }

  let sceneStorage = (scene, util) => {
    let cable = cableEditor(scene, util)
    let wall = boxes(util, [L.wall]).substract(util.select.position(L.terminal[0], L.terminal[1], L.terminal[2]))
    let chests = boxes(util, [L.chestsWest, L.chestsEast])
    let low = boxes(util, L.cableLow)
    let upper = boxes(util, [L.riser, L.terminal])
    let build = boxes(util, [L.wall, L.chestsWest, L.chestsEast, L.riser]).add(low)

    scene.configureBasePlate(0, 0, 9)
    scene.removeShadow()
    scene.world.showSection(boxes(util, [L.floor]), Facing.up)
    scene.idle(10)

    // 1 Intro: the finished network from the front, then from the back
    scene.world.showSection(build, Facing.down)
    scene.idle(20)
    scene.text(80, tr(1, 'A storage network gathers many chests behind one {block|Storage Terminal}.'), [4.5, 2.5, 2])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(90)
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.text(70, tr(2, 'Behind the wall: chests, cables and interfaces.'), [4.5, 1.5, 4.5])
      .placeNearTarget()
    scene.idle(80)
    scene.world.hideSection(build, Facing.up)
    scene.idle(20)
    // Strip every cable: no parts, no facade, not a real cable (renders nothing until parts come back).
    for (let i = 0; i < ALL_CABLES.length; i++) cable(ALL_CABLES[i], { sides: [], real: false, facade: false })

    // 2 Chests
    scene.world.showSection(boxes(util, [L.chestsWest]), Facing.down)
    scene.idle(8)
    scene.world.showSection(boxes(util, [L.chestsEast]), Facing.down)
    scene.idle(15)
    scene.text(80, tr(3, 'Any inventory works: chests, barrels, drawers. Leave a one-block gap between the rows for the cable.'), [4.5, 1.5, 4.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(90)

    // 3 Item Interfaces, placed straight on the chests
    cable(L.cableLow[0], { sides: ['west'], real: false, facade: false })
    scene.world.showSection(util.select.position(4, 1, 3), Facing.down)
    scene.showControls(50, [4, 1.5, 3.5], 'down').rightClick().withItem('integratedtunnels:part_interface_item')
    scene.idle(15)
    scene.text(90, tr(4, 'Right-click each chest with an {block|Item Interface}, on the side that faces the gap. It adds that chest to the network.'), [4.1, 1.5, 3.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(100)
    cable(L.cableLow[0], { sides: 'all', real: false, facade: false })
    scene.idle(6)
    scene.world.showSection(boxes(util, [L.cableLow[1], L.cableLow[2]]), Facing.down)
    cable(L.cableLow[1], { sides: 'all', real: false, facade: false })
    scene.idle(6)
    cable(L.cableLow[2], { sides: 'all', real: false, facade: false })
    scene.idle(10)
    scene.overlay.showOutline(PonderPalette.INPUT, 'chests', chests, 60)
    scene.text(60, tr(5, 'One interface per chest: six chests, six interfaces.'), [4.5, 1.5, 5.5])
      .placeNearTarget()
    scene.idle(70)

    // 4 Logic Cable wires the interfaces together and runs up to the wall
    for (let i = 0; i < L.cableLow.length; i++) {
      cable(L.cableLow[i], { sides: 'all', real: true, facade: false })
      scene.idle(5)
    }
    scene.showControls(50, [4.5, 2, 5.5], 'down').rightClick().withItem('integrateddynamics:cable')
    scene.world.showSection(upper, Facing.down)
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.WHITE, 'cable', boxes(util, ALL_CABLES), 70)
    scene.text(90, tr(6, 'Then run {block|Logic Cable} through the interfaces: they join the cable. Cables connect on their own and need no power.'), [4.5, 2.5, 3.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(100)

    // 5 Wall + Storage Terminal (front view)
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.world.showSection(wall, Facing.down)
    scene.idle(20)
    cable(L.terminal, { sides: 'all', real: true, facade: false })
    scene.showControls(50, [4.5, 3, 1.5], 'down').rightClick().withItem('integratedterminals:part_terminal_storage')
    scene.idle(15)
    scene.overlay.showOutline(PonderPalette.OUTPUT, 'terminal', util.select.position(L.terminal[0], L.terminal[1], L.terminal[2]), 70)
    scene.text(90, tr(7, 'Put a {block|Storage Terminal} on the cable where you want to reach your items.'), [4.5, 2.5, 2])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(100)

    // 6 Facade hides the cable in the wall
    scene.overlay.showOutline(PonderPalette.WHITE, 'terminal', util.select.position(L.terminal[0], L.terminal[1], L.terminal[2]), 60)
    scene.text(60, tr(8, 'The bare cable leaves a hole in the wall.'), [4.5, 2.5, 2])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(70)
    scene.text(80, tr(9, 'Craft a {block|Facade} together with any block in a crafting table. It takes on that block\'s look.'), [4.5, 2.5, 2])
      .placeNearTarget()
    scene.idle(90)
    scene.showControls(50, [4.5, 3, 1.5], 'down').rightClick().withItem('integrateddynamics:facade')
    scene.idle(10)
    cable(L.terminal, { sides: 'all', real: true, facade: true })
    scene.effects.indicateSuccess(util.grid.at(4, 2, 2))
    scene.idle(15)
    scene.text(90, tr(10, 'Right-click the cable with it: the cable now looks like the wall, and the terminal stays on top.'), [4.5, 2.5, 2])
      .placeNearTarget()
    scene.idle(100)

    // 7 Using it
    scene.effects.indicateSuccess(util.grid.at(4, 2, 2))
    scene.particles.dust(30, COL.item.hex, [4.5, 2.5, 1.9]).motion([0, 0, -0.05]).lifetime(15).density(1).physics(false)
    scene.idle(10)
    scene.text(90, tr(11, 'The terminal lists every {item|item} in every chest. Take items out, or put them in and they go into the chests.'), [4.5, 2.5, 2])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(40)
    scene.particles.dust(30, COL.item.hex, [4.5, 2.5, 1.2]).motion([0, 0, 0.05]).lifetime(15).density(1).physics(false)
    scene.idle(60)

    // 8 Growing it (back view)
    scene.rotateCameraY(180)
    scene.idle(25)
    scene.overlay.showOutline(PonderPalette.GREEN, 'grow', boxes(util, [L.grow]), 80)
    scene.text(80, tr(12, 'Need more space? Extend the cable and add chests with interfaces. The one terminal sees them all.'), [4.5, 1.5, 6.5])
      .placeNearTarget()
      .attachKeyFrame()
    scene.idle(90)
    scene.rotateCameraY(180)
    scene.idle(25)

    scene.markAsFinished()
  }

  Ponder.registry(event => {
    event.create([
      'kubejs:ponder_id_storage',
      'integratedtunnels:part_interface_item',
      'integratedterminals:part_terminal_storage'
    ])
      .scene('cura_id_storage', 'Simple Storage Network', 'kubejs:cura_id_storage', sceneStorage)
  })
})()
