// Items every player gets once, the first time they join the world.
// A flag in player persistentData stops repeats on later logins (and survives death).

// Guide books pre-loaded into the starting Akashic Tome.
// Patchouli books share the item patchouli:guide_book and differ by the "patchouli:book" component.
// Books whose mod isn't loaded are skipped, so removing a mod doesn't break this script.
let TOME_PATCHOULI_BOOKS = [
  'apotheosis:apoth_chronicle',
  'allthemodium:allthemodium_book',
  'bigreactors:erguide',
  'buildinggadgets2:buildinggadgets2book',
  'goety:black_book',
  'industrialforegoing:industrial_foregoing',
  'irons_spellbooks:iss_guide_book',
  'mysticalagriculture:guide',
  'productivebees:guide',
  'sushigocrafting:sushigocrafting'
]
// Mods with their own guide item.
let TOME_ITEMS = [
  'ae2:guide',
  'actuallyadditions:booklet',
  'ars_nouveau:worn_notebook',
  'cyclic:guide_book',
  'integrateddynamics:on_the_dynamics_of_integration',
  'neovitae:guide_book',
  'powah:book'
]
// Must mirror "Mod Aliases" in config/akashictome-common.toml: the tome matches books by aliased mod ID.
let TOME_MOD_ALIASES = { integrateddynamics: 'integratedtunnels' }

function tomeEntry(itemId, modId, extraComponents) {
  let mod = TOME_MOD_ALIASES[modId] || modId
  return `{id:"${itemId}",count:1,components:{${extraComponents}"akashictome:defined_mod":"${mod}"}}`
}

function buildFilledTome() {
  let entries = []
  for (let i = 0; i < TOME_PATCHOULI_BOOKS.length; i++) {
    let book = TOME_PATCHOULI_BOOKS[i]
    let mod = book.split(':')[0]
    if (!Platform.isLoaded('patchouli') || !Platform.isLoaded(mod)) continue
    entries.push(tomeEntry('patchouli:guide_book', mod, `"patchouli:book":"${book}",`))
  }
  for (let i = 0; i < TOME_ITEMS.length; i++) {
    let id = TOME_ITEMS[i]
    if (!Item.exists(id)) continue
    entries.push(tomeEntry(id, id.split(':')[0], ''))
  }
  try {
    return Item.of(`akashictome:tome[akashictome:tool_content=[${entries.join(',')}]]`)
  } catch (e) {
    console.error(`[starting_items] Couldn't build the filled Akashic Tome, giving an empty one: ${e}`)
    return Item.of('akashictome:tome')
  }
}

// Admin/testing: /cura_tome gives yourself a freshly built filled tome.
ServerEvents.commandRegistry(event => {
  let { commands: Commands } = event
  event.register(Commands.literal('cura_tome')
    .requires(src => src.hasPermission(2))
    .executes(ctx => {
      ctx.source.playerOrException.give(buildFilledTome())
      return 1
    }))
})

PlayerEvents.loggedIn(event => {
  let player = event.player
  if (player.persistentData.getBoolean('cura_starting_items')) return
  player.persistentData.putBoolean('cura_starting_items', true)
  player.give(buildFilledTome())
})
