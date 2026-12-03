// Tooltip for Evolved Mekanism Extras' combined factories: their built-in speed bonus comes from our helper mod
// (COMBINED_SPEED in tools/cura-mek-upgrades/.../CuraMekUpgrades.java). Keep the numbers in sync.

ItemEvents.modifyTooltips(event => {
  let tiers = [
    ['absolute_overclocked', 2],
    ['supreme_quantum', 3],
    ['cosmic_dense', 4],
    ['infinite_multiversal', 5]
  ]
  tiers.forEach(t => {
    event.add(`/^emextras:${t[0]}_.+_factory$/`, [
      Text.gold(`Combined factory: ${t[1]}x base speed`)
    ])
  })
})
