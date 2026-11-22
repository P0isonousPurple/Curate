// Allthemodium alloy ingots have no crafting recipe in the mod (only molten-metal alloying/Tinkers casting).
// One of each base ingot -> one alloy ingot.
ServerEvents.recipes(event => {
  event.shapeless('allthemodium:vibranium_allthemodium_alloy_ingot', [
    'allthemodium:allthemodium_ingot', 'allthemodium:vibranium_ingot'
  ]).id('kubejs:allthemodium/vibranium_allthemodium_alloy_ingot')

  event.shapeless('allthemodium:unobtainium_allthemodium_alloy_ingot', [
    'allthemodium:allthemodium_ingot', 'allthemodium:unobtainium_ingot'
  ]).id('kubejs:allthemodium/unobtainium_allthemodium_alloy_ingot')

  event.shapeless('allthemodium:unobtainium_vibranium_alloy_ingot', [
    'allthemodium:vibranium_ingot', 'allthemodium:unobtainium_ingot'
  ]).id('kubejs:allthemodium/unobtainium_vibranium_alloy_ingot')
})
