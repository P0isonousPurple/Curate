// kubejsstudio item/block properties; re-apply merges by id
ItemEvents.modification(event => {
    event.modify('minecraft:ender_pearl', m => { m.maxStackSize = 64 })
})
