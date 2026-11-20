// Progression > Chapters (config/ftbquests/quests/chapters/chapters.snbt): progress counters
// for the main chapters and the sub-chapters. Every quest there has one Custom task and tags:
//
//   cura_chapter_main | cura_chapter_sub, plus cura_chapter_target_<chapter id, lowercase hex>
//       One node per chapter. Its dependency is the quest that unlocks that chapter, so the
//       node is locked until the chapter is. The bar counts the chapter's completed quests
//       (header included, so it only fills up once the whole chapter is done).
//   cura_chapters_unlocked_<main|sub> / cura_chapters_completed_<main|sub>
//       Counts the nodes of that kind in the same chapter whose dependencies are done
//       (unlocked) or that are completed.
//
// To add a chapter: add a node quest with those tags (see the existing ones). The counters
// pick it up on their own. Task setup runs when the quest file loads, so after editing
// this file run /reload AND /ftbquests reload.

const CP_TARGET_TAG = /^cura_chapter_target_([0-9a-f]{16})$/
const CP_COUNT_TAG = /^cura_chapters_(unlocked|completed)_(main|sub)$/
const CP_CHECK_TICKS = 40

function cpTagMatch(quest, re) {
  let found = null
  quest.tags.forEach(tag => {
    let m = re.exec(String(tag))
    if (m) found = m
  })
  return found
}

function cpList(javaList) {
  let out = []
  javaList.forEach(x => out.push(x))
  return out
}

// IDs are compared as hex strings: a quest ID doesn't fit in a JS number.
function cpFindChapter(file, hex) {
  let want = hex.toUpperCase()
  let found = null
  file.getAllChapters().forEach(ch => {
    if (String(ch.getCodeString()).toUpperCase() == want) found = ch
  })
  return found
}

function cpSetProgress(data, n) {
  if (data.getProgress() != n) data.setProgress(n)
}

FTBQuestsEvents.customTask(event => {
  let task = event.task
  let quest = task.getQuest()
  let target = cpTagMatch(quest, CP_TARGET_TAG)
  let count = cpTagMatch(quest, CP_COUNT_TAG)
  if (!target && !count) return

  if (target) {
    let chapter = cpFindChapter(task.getQuestFile(), target[1])
    if (!chapter) {
      console.warn(`[chapter progress] chapter ${target[1]} not found (quest ${quest.getCodeString()})`)
      return
    }
    let quests = cpList(chapter.getQuests())
    event.setMaxProgress(Math.max(1, quests.length))
    event.setCheckTimer(CP_CHECK_TICKS)
    event.setCheck((data, player) => {
      let team = data.teamData()
      let done = 0
      quests.forEach(q => {
        if (team.isCompleted(q)) done++
      })
      cpSetProgress(data, done)
    })
    return
  }

  let mode = count[1]
  let kindTag = new RegExp(`^cura_chapter_${count[2]}$`)
  let nodes = cpList(quest.getChapter().getQuests()).filter(q => cpTagMatch(q, kindTag))
  event.setMaxProgress(Math.max(1, nodes.length))
  event.setCheckTimer(CP_CHECK_TICKS)
  event.setCheck((data, player) => {
    let team = data.teamData()
    let n = 0
    nodes.forEach(q => {
      if (mode == 'completed' ? team.isCompleted(q) : team.areDependenciesComplete(q)) n++
    })
    cpSetProgress(data, n)
  })
})
