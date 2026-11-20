// Curator Tickets: a virtual quest-shop currency (no item, just a per-player balance).
//
// EARNING: give a quest a Command reward (permission level 2, set a title such as
// "5 Curator Tickets" so the command itself isn't shown):
//   /cura_tickets give {p} 5
//
// SPENDING: give a shop quest a Custom task (type "ftbquests:custom") and add the quest tag
//   tickets_<cost>          e.g. tickets_8
// The task shows a button in the quest book. Clicking it pays <cost> tickets and completes
// the task if the balance is high enough; otherwise a toast says how many are missing.
// The quest's reward (e.g. /cura_shop buy {p} <key>) then hands out the upgrade.
// If the quest also has a tag shop_<upgrade>_<tier> (e.g. shop_max_health_1), it is a
// multi-buy tier instead: every click gives one level right away and the task counts
// up to SHOP_TIER_REPEATS (see upgrades.js). Such quests need no reward.
// Custom task setup runs when the quest file loads: after editing this file, run
// /reload AND /ftbquests reload.
//
// Player command:  /tickets                       shows your balance
// Admin commands (permission level 2):
//   /cura_tickets give|take|set <player> <amount>
//   /cura_tickets get <player>

const TICKETS_KEY = 'cura_tickets'
const TICKETS_TAG = /^tickets_(\d+)$/
const SHOP_TIER_TAG = /^shop_(.+)_(\d+)$/

function ticketsGet(player) {
  return player.persistentData.getInt(TICKETS_KEY)
}

function ticketsSet(player, amount) {
  player.persistentData.putInt(TICKETS_KEY, Math.max(0, amount))
}

function ticketsLabel(n) {
  return `${n} Curator Ticket${n === 1 ? '' : 's'}`
}

// Returns false (and changes nothing) if the player can't afford it.
function ticketsSpend(player, amount) {
  let balance = ticketsGet(player)
  if (balance < amount) return false
  ticketsSet(player, balance - amount)
  return true
}

// Reads the cost from a quest tag like "tickets_8"; -1 if the quest has none.
function ticketsQuestCost(quest) {
  let cost = -1
  quest.tags.forEach(tag => {
    let m = TICKETS_TAG.exec(String(tag))
    if (m) cost = parseInt(m[1])
  })
  return cost
}

// { key, tier } from a quest tag like "shop_max_health_2"; null if the quest has none.
function ticketsQuestShopTier(quest) {
  let found = null
  quest.tags.forEach(tag => {
    let m = SHOP_TIER_TAG.exec(String(tag))
    if (m) found = { key: m[1], tier: parseInt(m[2]) }
  })
  return found
}

// Every custom task in a quest tagged tickets_<cost> becomes a "pay" button.
FTBQuestsEvents.customTask(event => {
  let task = event.task
  let cost = ticketsQuestCost(task.quest)
  if (cost < 0) return

  event.setEnableButton(true)
  event.setCheckTimer(0) // only check when the button is clicked, never automatically
  let shopTier = ticketsQuestShopTier(task.quest)
  event.setMaxProgress(shopTier ? SHOP_TIER_REPEATS : 1)
  event.setCheck((data, player) => {
    // Feedback goes to toasts, which draw on top of the quest book.
    if (shopTier) {
      let reason = shopBlockReason(player, shopTier.key)
      if (reason) {
        player.notify(Text.gold('Shop'), Text.of(reason))
        return
      }
    }
    if (!ticketsSpend(player, cost)) {
      let balance = ticketsGet(player)
      player.notify(Text.red('Not enough Curator Tickets'), Text.of(`Need ${cost}, you have ${balance}`))
      return
    }
    if (shopTier) {
      // Multi-buy tier: one level per click; the task bar shows N/SHOP_TIER_REPEATS.
      let level = shopAddLevel(player, shopTier.key)
      let u = SHOP_UPGRADES[shopTier.key]
      data.addProgress(1)
      player.notify(Text.green(`${u.label} ${level}/${u.max}`), Text.of(`Paid ${ticketsLabel(cost)}, ${ticketsGet(player)} left`))
    } else {
      data.setProgress(1)
      player.notify(Text.green(`Paid ${ticketsLabel(cost)}`), Text.of(`${ticketsGet(player)} left`))
    }
  })
})

ServerEvents.commandRegistry(event => {
  let { commands: Commands, arguments: Arguments } = event

  event.register(
    Commands.literal('tickets').executes(ctx => {
      let player = ctx.source.player
      if (!player) return 0
      player.tell(Text.gold(`You have ${ticketsLabel(ticketsGet(player))}.`))
      return 1
    })
  )

  // give/take/set share the same shape: <player> <amount>
  let modify = (name, apply) => Commands.literal(name)
    .then(Commands.argument('target', Arguments.PLAYER.create(event))
      .then(Commands.argument('amount', Arguments.INTEGER.create(event)).executes(ctx => {
        let player = Arguments.PLAYER.getResult(ctx, 'target')
        let amount = Arguments.INTEGER.getResult(ctx, 'amount')
        let before = ticketsGet(player)
        ticketsSet(player, apply(before, amount))
        let after = ticketsGet(player)
        if (after > before) player.notify(Text.gold(`+${ticketsLabel(after - before)}`), Text.of(`Balance: ${after}`))
        else if (after < before) player.notify(Text.gold(`-${ticketsLabel(before - after)}`), Text.of(`Balance: ${after}`))
        ctx.source.sendSystemMessage(Text.of(`${player.username}: ${before} -> ${after} Curator Tickets`))
        return 1
      })))

  event.register(
    Commands.literal('cura_tickets')
      .requires(src => src.hasPermission(2))
      .then(modify('give', (b, a) => b + a))
      .then(modify('take', (b, a) => b - a))
      .then(modify('set', (b, a) => a))
      .then(Commands.literal('get')
        .then(Commands.argument('target', Arguments.PLAYER.create(event)).executes(ctx => {
          let player = Arguments.PLAYER.getResult(ctx, 'target')
          ctx.source.sendSystemMessage(Text.of(`${player.username} has ${ticketsLabel(ticketsGet(player))}`))
          return ticketsGet(player)
        })))
  )
})
