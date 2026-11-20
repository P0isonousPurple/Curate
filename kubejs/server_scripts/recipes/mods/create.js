// Create machine recipes (typed helpers from the KubeJS Create addon).

ServerEvents.recipes(event => {
  const create = event.recipes.create
  // create.mixing('minecraft:clay', ['minecraft:sand', 'minecraft:gravel', Fluid.of('minecraft:water', 250)])
  // create.crushing(['2x minecraft:flint'], 'minecraft:gravel')
  // create.sequenced_assembly([...outputs], input, [...steps]).transitionalItem(item).loops(1)
})
