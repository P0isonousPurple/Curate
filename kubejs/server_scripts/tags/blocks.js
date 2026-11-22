// Custom block tags.

ServerEvents.tags('block', event => {
  // Evolved Mekanism Extras 1.2.2 (latest release) doesn't tag its factories as pickaxe-mineable, so breaking
  // them drops nothing (only the Configurator could pick them up). Fixed upstream but unreleased; remove this
  // once a newer version ships its own data/minecraft/tags/block/mineable/pickaxe.json.
  event.add('minecraft:mineable/pickaxe', /^emextras:.*_factory$/)
})
