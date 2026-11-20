// Quest-book shop: permanent player stat upgrades.
//
// Two ways to sell an upgrade from FTB Quests:
//
// 1. MULTI-BUY TIERS (preferred; used by Max Health, Attack Damage and Mining Speed):
//    a normal (non-repeatable) quest with a
//    Custom task and the tags tickets_<cost> and shop_<key>_<tier>, e.g. shop_max_health_2.
//    Each click on the task's pay button takes the tickets and gives one level right away
//    (handled in tickets.js). The task shows the purchases as N/SHOP_TIER_REPEATS in the
//    quest book; at the cap the quest completes and unlocks the next tier through normal
//    quest dependencies. No reward needed. Keep max = tiers * SHOP_TIER_REPEATS.
//
// 2. ONE-SHOT: a quest that pays with a Custom task (tag tickets_<cost>) and gives a
//    Command reward:  /cura_shop buy {p} <key>   (permission level 2)
//
// Levels are stored on the player (persistentData) and the attribute modifiers are
// re-applied on login and respawn, so upgrades survive death and relogging.
// Change the numbers below and /reload; values update on the next login/respawn
// (or run /cura_shop refresh <player>).
//
// Admin/testing commands (permission level 2):
//   /cura_shop info <player>
//   /cura_shop buy <player> <upgrade>
//   /cura_shop set <player> <upgrade> <level>
//   /cura_shop reset <player>
//   /cura_shop refresh <player>
// set/reset only change levels, not quest progress. To reset the quests too, use
//   /ftbquests change_progress <player> reset <quest id>

const SHOP_UPGRADES = {
  // key:        attribute id,                         amount per level, operation,             max level, label
  max_health:   { attr: 'minecraft:generic.max_health',        per: 2,    op: 'add_value',           max: 30, label: 'Max Health' },
  attack:       { attr: 'minecraft:generic.attack_damage',     per: 0.5,  op: 'add_value',           max: 30, label: 'Attack Damage' },
  armor:        { attr: 'minecraft:generic.armor',             per: 1,    op: 'add_value',           max: 10, label: 'Armor' },
  speed:        { attr: 'minecraft:generic.movement_speed',    per: 0.05, op: 'add_multiplied_base', max: 5,  label: 'Movement Speed' },
  mining_speed: { attr: 'minecraft:player.block_break_speed',  per: 0.04, op: 'add_multiplied_base', max: 30, label: 'Mining Speed' },
  crit_chance:  { attr: 'apothic_attributes:crit_chance',      per: 0.05, op: 'add_value',           max: 5,  label: 'Crit Chance' },
  life_steal:   { attr: 'apothic_attributes:life_steal',       per: 0.02, op: 'add_value',           max: 5,  label: 'Life Steal' },
}

const SHOP_KEY_PREFIX = 'cura_shop_'
// Purchases per multi-buy tier quest (the task's progress bar maximum).
const SHOP_TIER_REPEATS = 10

function shopGetLevel(player, key) {
  return player.persistentData.getInt(SHOP_KEY_PREFIX + key)
}

function shopSetLevel(player, key, level) {
  player.persistentData.putInt(SHOP_KEY_PREFIX + key, level)
}

// Why this upgrade can't be bought right now, or null if it can.
function shopBlockReason(player, key) {
  let u = SHOP_UPGRADES[key]
  if (!u) return `Unknown shop upgrade: ${key}`
  if (shopGetLevel(player, key) >= u.max) return `${u.label} is already at max level (${u.max}).`
  return null
}

// Adds one level (call shopBlockReason first). Returns the new level.
function shopAddLevel(player, key) {
  let level = shopGetLevel(player, key) + 1
  shopSetLevel(player, key, level)
  shopApply(player)
  return level
}

// Remove and re-add one modifier per upgrade with the full value (no stacking, no leaks).
function shopApply(player) {
  let name = player.username
  for (let key in SHOP_UPGRADES) {
    let u = SHOP_UPGRADES[key]
    let id = 'cura:shop_' + key
    let level = shopGetLevel(player, key)
    player.server.runCommandSilent(`attribute ${name} ${u.attr} modifier remove ${id}`)
    if (level > 0) {
      player.server.runCommandSilent(`attribute ${name} ${u.attr} modifier add ${id} ${u.per * level} ${u.op}`)
    }
  }
}

function shopInfo(player) {
  let lines = []
  for (let key in SHOP_UPGRADES) {
    let u = SHOP_UPGRADES[key]
    lines.push(`${u.label}: ${shopGetLevel(player, key)}/${u.max}`)
  }
  return lines
}

PlayerEvents.loggedIn(event => shopApply(event.player))
PlayerEvents.respawned(event => shopApply(event.player))

ServerEvents.commandRegistry(event => {
  let { commands: Commands, arguments: Arguments } = event

  let upgradeArg = () => Commands.argument('upgrade', Arguments.WORD.create(event))
    .suggests((ctx, builder) => {
      for (let key in SHOP_UPGRADES) builder.suggest(key)
      return builder.buildFuture()
    })

  event.register(
    Commands.literal('cura_shop')
      .requires(src => src.hasPermission(2))

      .then(Commands.literal('buy')
        .then(Commands.argument('target', Arguments.PLAYER.create(event))
          .then(upgradeArg().executes(ctx => {
            let player = Arguments.PLAYER.getResult(ctx, 'target')
            let key = Arguments.WORD.getResult(ctx, 'upgrade')
            let reason = shopBlockReason(player, key)
            if (reason) {
              player.notify(Text.gold('Shop'), Text.of(reason))
              return 0
            }
            let level = shopAddLevel(player, key)
            let u = SHOP_UPGRADES[key]
            player.notify(Text.green('Upgrade purchased'), Text.of(`${u.label} ${level}/${u.max}`))
            return 1
          }))))

      .then(Commands.literal('set')
        .then(Commands.argument('target', Arguments.PLAYER.create(event))
          .then(upgradeArg()
            .then(Commands.argument('level', Arguments.INTEGER.create(event)).executes(ctx => {
              let player = Arguments.PLAYER.getResult(ctx, 'target')
              let key = Arguments.WORD.getResult(ctx, 'upgrade')
              let u = SHOP_UPGRADES[key]
              if (!u) {
                ctx.source.sendFailure(Text.red(`Unknown shop upgrade: ${key}`))
                return 0
              }
              let level = Math.max(0, Math.min(u.max, Arguments.INTEGER.getResult(ctx, 'level')))
              shopSetLevel(player, key, level)
              shopApply(player)
              ctx.source.sendSystemMessage(Text.of(`${player.username}: ${u.label} set to ${level}/${u.max}`))
              return 1
            })))))

      .then(Commands.literal('reset')
        .then(Commands.argument('target', Arguments.PLAYER.create(event)).executes(ctx => {
          let player = Arguments.PLAYER.getResult(ctx, 'target')
          for (let key in SHOP_UPGRADES) shopSetLevel(player, key, 0)
          shopApply(player)
          ctx.source.sendSystemMessage(Text.of(`Reset all shop upgrades for ${player.username}`))
          return 1
        })))

      .then(Commands.literal('refresh')
        .then(Commands.argument('target', Arguments.PLAYER.create(event)).executes(ctx => {
          shopApply(Arguments.PLAYER.getResult(ctx, 'target'))
          return 1
        })))

      .then(Commands.literal('info')
        .then(Commands.argument('target', Arguments.PLAYER.create(event)).executes(ctx => {
          let player = Arguments.PLAYER.getResult(ctx, 'target')
          ctx.source.sendSystemMessage(Text.of(`Shop upgrades for ${player.username}:\n` + shopInfo(player).join('\n')))
          return 1
        })))
  )
})
