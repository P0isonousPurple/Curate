// Ponder scene text translation. Docs: docs/ponder/index.md (Translation).
// PonderJS's scene.text() shows a JS string as it is (no lang key), so every scene text goes through
//   tr(n, 'English with {colour|markup}', [args])
// which each script defines as global.curaPonderText('<script name>', <colour helper>, n, en, args).
// - Looks up kubejs.ponder_text.<script>.<n> in the current language (kubejs/assets/kubejs/lang/de_de.json)
//   and falls back to the English in the script. Called while the scene is built (every time the Ponder
//   screen opens), so switching the game language needs no restart.
// - {key|some words} is passed to the script's colour helper (key is a COL key, or a colour code in
//   curatio_assembly.js); %1, %2 ... are replaced by args[0], args[1] ... first.
// - n is a stable label, not a position: never renumber. A new text takes the script's next free number.
// - Headers and categories need no helper: Ponder reads kubejs.ponder.<scene>.header and
//   <namespace>.ponder.tag.<tag>[.description] from the lang files itself.
// - Check with scripts/ponder_lang_check.py (workspace).
;(() => {
  let failed = false
  global.curaPonderText = (file, colour, n, en, args) => {
    let src = en
    try {
      let Language = Java.loadClass('net.minecraft.locale.Language')
      let lang = Language.getInstance()
      let key = 'kubejs.ponder_text.' + file + '.' + n
      if (lang.has(key)) src = String(lang.getOrDefault(key))
    } catch (e) {
      if (!failed) console.error('[ponder lang] lookup failed, showing English: ' + e)
      failed = true
    }
    if (args) {
      for (let i = 0; i < args.length; i++) src = src.split('%' + (i + 1)).join(String(args[i]))
    }
    return src.replace(/\{(\w+)\|([^}]*)\}/g, (m, k, text) => colour(k, text))
  }
})()
