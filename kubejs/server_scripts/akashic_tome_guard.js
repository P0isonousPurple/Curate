// Guard against Akashic Tome entries that turn empty (Akashic Tome 1.8-30, latest for 1.21.1).
//
// The tome keeps its books as live ItemStack objects, and morphing hands out that same object as the
// held book (MorphingHandler.getStackFromMod returns it without a copy). If anything later empties
// such a shared object in place, a tome that still holds it ends up with a "0 minecraft:air" entry.
// From then on every full inventory sync fails ("Empty ItemStack not allowed"), the server kicks the
// player, and their data can't be saved, so they come back with the last autosave's inventory
// (Satch_1, 2026-12-05 19:05). Details: docs/mods/by-mod/akashic-tome.md.
//
// Once a second this drops empty entries from every tome (or morphed book) in a player's inventory,
// ender chest and cursor, and stores fresh copies of the remaining books so they share nothing.
// Each repair is logged, so the log shows when and for whom it happens.

let CuraTomeRegistries = Java.loadClass('vazkii.akashictome.Registries')
let CuraToolContent = Java.loadClass('vazkii.akashictome.data_components.ToolContentComponent')
let CuraTomeArrayList = Java.loadClass('java.util.ArrayList')

// Returns the number of empty entries removed (0 if the stack needed no repair).
function curaRepairTome(stack) {
  if (stack == null || stack.isEmpty()) return 0
  let type = CuraTomeRegistries.TOOL_CONTENT.get()
  let content = stack.get(type)
  if (content == null) return 0

  let kept = []
  let removed = 0
  content.getItems().forEach(entry => {
    if (entry == null || entry.isEmpty()) removed++
    else kept.push(entry)
  })
  if (removed == 0) return 0

  let fresh = new CuraTomeArrayList()
  for (let i = 0; i < kept.length; i++) fresh.add(kept[i].copy())
  stack.set(type, new CuraToolContent(fresh))
  return removed
}

function curaRepairContainer(player, container, where) {
  for (let i = 0; i < container.getContainerSize(); i++) {
    let removed = curaRepairTome(container.getItem(i))
    if (removed > 0) {
      console.warn(`[akashic_tome_guard] Removed ${removed} empty entr${removed == 1 ? 'y' : 'ies'} from the Akashic Tome of ${player.getGameProfile().getName()} (${where} slot ${i})`)
      container.setChanged()
    }
  }
}

PlayerEvents.tick(event => {
  let player = event.player
  if (player.tickCount % 20 != 0) return

  curaRepairContainer(player, player.getInventory(), 'inventory')
  curaRepairContainer(player, player.getEnderChestInventory(), 'ender chest')

  let removed = curaRepairTome(player.containerMenu.getCarried())
  if (removed > 0) {
    console.warn(`[akashic_tome_guard] Removed ${removed} empty entr${removed == 1 ? 'y' : 'ies'} from the Akashic Tome held on the cursor by ${player.getGameProfile().getName()}`)
  }
})
