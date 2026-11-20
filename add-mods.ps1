# Bulk-adds the plan.md mod list to this packwiz pack (MC 1.21.1 / NeoForge).
# packwiz only writes .pw.toml metadata (no jars are downloaded).
# Usage (from the pack folder):  powershell -ExecutionPolicy Bypass -File .\add-mods.ps1
# Safe to re-run: re-adding a project just rewrites its .pw.toml.

param([switch]$SkipInteractive)   # -SkipInteractive: only run the non-prompting batches
$packwiz = "$env:LOCALAPPDATA\Programs\packwiz\packwiz.exe"
Set-Location $PSScriptRoot
$failed = @()

function Add-Batch($platform, $list, $auto, $extra = @()) {
    foreach ($slug in $list) {
        Write-Host "==> $platform add $slug" -ForegroundColor Cyan
        $flags = @($extra); if ($auto) { $flags += '-y' }
        & $packwiz @flags $platform add $slug
        if ($LASTEXITCODE -ne 0) { $script:failed += "$platform $slug" }
    }
}

# --- 1. Modrinth (every slug checked: has a NeoForge 1.21.1 version) -----------
$modrinth = @(
    # QoL / client
    'bridging-mod','construction-wand-kots','colorful-hearts','cyclic','elevatormod',
    'fuelgoeshere','get-it-together-drops','repeatable-trial-vaults',
    'smithing-template-viewer','dark-mode-everywhere','crafttweaker','iron-furnaces',
    'iron-jetpacks','jei','xaeros-minimap','xaeros-world-map','mouse-tweaks','no-chat-reports',
    'notenoughrecipebook','ok-zoomer','squat-grow','rightclickharvest','neat','natures-compass',
    'modernfix','ferrite-core',
    # Performance
    'sodium','lithium','fastsuite','clumps','entityculling','immediatelyfast','spark','packet-fixer',
   'moogs-structure-lib','mns-moogs-nether-structures','mes-moogs-end-structures',
    'measurements','lootr','lootjs','kubejs','kubejs-create','kubejs-mekanism','almostunified','probejs','jade','jade-addons-forge','inventory-essentials',
    'framedblocks','formations','formations-nether','durability-tooltip','dark-utilities',
    'emojiful','better-advancements','controlling','enchantment-descriptions','supplementaries',
    'chat-heads','handcrafted','patchouli','akashic-tome','accelerated-decay',
    'actually-additions','ae2-crafting-tree-refreshed','borderless-window','crafting-on-a-stick',
    'ponder-kjs','drippy-loading-screen','simple-custom-early-loading','better-compatibility-checker','explorers-compass','factory-blocks','fastworkbench',
    'fastfurnace','corail-tombstone','fusion-connected-textures',
    'paxi',   # auto-enables every pack in config/paxi/resourcepacks (used for the Fusion packs)
    # Tech / magic / progression
    'mekanism','mekanism-generators','mekanism-tools','industrial-foregoing',
    'hostile-neural-networks','sanguine-neural-networks','ae2','mega',
    'sophisticated-core','sophisticated-storage','sophisticated-backpacks',
    'integrated-dynamics','integrated-crafting','integrated-mekanism','integrated-scripting',
    'integrated-terminals','integrated-tunnels','mystical-agriculture','productivebees',
    'functional-storage','allthemodium','re-avaritia','bosses-of-mass-destruction-forge',
    'l_enders-cataclysm','apotheosis','apothic-attributes','apothic-enchanting','apothic-spawners',
    'baubley-heart-canisters','gateways-to-eternity','extreme-reactors','powah','rechiseled',
    'rechiseled-chipped','trash-cans','merequester','cooking-for-blockheads','farmers-delight',
    'sushigocrafting','applied-energistics-2-wireless-terminals','aeinfinitybooster',
    # Magic (replaces Botania / Blood Magic, which have no 1.21.1 release)
    'ars-nouveau','irons-spells-n-spellbooks','goety',
    # Required libraries that their mods don't declare on Modrinth/CurseForge (found at launch)
    'modonomicon','playeranimator','irons-lib','chipped','flib',
    # Create + addons
    'create','create-aquatic-ambitions','createaddition','hypertube','bellsandwhistles','copycats',
    'create-dragons-plus','create-enchantment-industry','slice-and-dice','blocks-bogies',
    'create-let-the-adventure-begin','create-confectionery','create-deco','create-stuff-additions',
    'create-graphs-power','create-big-cannons','create-goggles','create-steam-n-rails-1.21.1',
    'create-train-parts','create-new-age','numismatics','createnuclear',
    # Social / multiplayer. Simple Voice Chat = proximity voice (server needs UDP 24454 open).
    # Sound Physics Remastered also applies reverb/muffling to voice chat.
    'simple-voice-chat','sound-physics-remastered','ping-wheel','comforts','exposure',
    '3dskinlayers','better-ping-display',
    'immersive-paintings',   # drag-and-drop custom images as paintings, stored server-side (pulls in fzzy-config)
    'fzzy-config',
    # QoL additions (2026-11): recipe-conflict picker, food info, grid tweaks, inventory trash slot,
    # anti-spawn torches, teleport network, higher attribute caps (shop Max Health stacks past vanilla's cap),
    # JEI info add-ons, shipped default keybinds, villager trade re-roll.
    # just-enough-professions-jep is client_only_server_optional: set side = "client" by hand.
    'polymorph','appleskin','crafting-tweaks','trashslot','torchmaster','waystones','attributefix',
    'just-enough-resources-jer','default-options',
    'just-enough-effect-descriptions-jeed','just-enough-professions-jep','trade-cycling'
)

# --- 2. CurseForge (not on Modrinth for NeoForge 1.21.1; slugs from CF URLs) ----
# Not available for NeoForge 1.21.1 (dropped): Botania, Blood Magic (Neo Vitae comes in
# via Sanguine Neural Networks instead), Thermal series + KubeJS Thermal / Thermal Extra /
# Thermaloot, The Outer End, Just Enough Botania, Neko's Enchanted Books (Forge-only jar),
# Anvil Never Too Expensive (mixin crash on 1.21.1; Apothic Enchanting already removes the cap).
# Snow Side Texture (Paxi resource pack): removed, unsupported by the current Fusion version and only cosmetic.
$curseforge = @(
    'ftb-library-forge','ftb-teams-forge','ftb-quests-forge','ftb-chunks-forge',
    'ftb-ultimine-forge','ftb-backups-2','ftb-filter-system','ftb-xmod-compat','ato','alltheleaks','all-the-tweaks',
    'building-gadgets','long-nbt-killer','ae2-jei-integration',
    'mob-grinding-utils','cupboard','cat-jammies','the-twilight-forest',
    'masterful-machinery-upgraded','loot-integrations','yung-structures-addon-for-loot-integrations',
    'armoreablemobs','multi-builder-tool','simple-inventory-sorter','seals',
    'industrial-foregoing-extra-upgrades','avaritia-expand','mekanism-extras',
    'morethermalevaporation','notrample',
    'ftb-essentials',   # /home, /back, /spawn, /tpa
    # JEMM: More Thermal Evaporation needs >= 7.23, and Modrinth stops at 7.21. Client-only (set side by hand).
    # Its CF dependency step overwrites mods/mekanism.pw.toml with a CurseForge entry: re-add with mr add.
    'just-enough-mekanism-multiblocks',
    'mezzconfiggui'   # client-only: set side = "client" in mods/mezzconfiggui.pw.toml by hand
)

# --- 3. Not found on CurseForge/Modrinth for 1.21.1: interactive search ---
$interactive = @('Quest Additions','AE2 Network Analyzer','MekE CTM Fusion')

# --- 4. Fusion resource packs -> config/paxi/resourcepacks (Paxi loads them always-on) ---
# Placing them there (instead of resourcepacks/) means no options.txt editing, and
# updates that change the zip filename keep working.
$paxi = @('--meta-folder', 'config/paxi/resourcepacks')
$fusionPacks = @(
    'fusion-block-transitions','fusion-connected-blocks','fusion-connected-glass',
    'fusion-emissive-ores','fusion-stacking-items','mt-bgs'
)

Add-Batch 'modrinth'   $modrinth    $true
Add-Batch 'curseforge' $curseforge  $true
Add-Batch 'modrinth'   $fusionPacks $true  $paxi
if (-not $SkipInteractive) {
    Add-Batch 'curseforge' $interactive $false
}
# Cryonic Config (needed by Chisel): its newest build is tagged 1.21.1 but made for 1.21.11,
# so use the 1.21.4 build and pin it.
& $packwiz -y modrinth add --project-id cryonicconfig --version-id Ti9cpWRD
& $packwiz pin cryonicconfig
# Note: CurseForge dependency resolution doesn't see Modrinth entries, so it can add
# duplicates (seen: AE2 as applied-energistics-2.pw.toml, Fusion inside config/paxi).
# Check with:  grep -h '^filename' -r mods config | sort | uniq -d

# Modrinth lists Sound Physics Remastered as client_only_server_optional, which packwiz marks "both".
(Get-Content mods/sound-physics-remastered.pw.toml) -replace '^side = "both"', 'side = "client"' | Set-Content mods/sound-physics-remastered.pw.toml

& $packwiz refresh
if ($failed.Count) {
    Write-Host "`nFailed / skipped (check manually):" -ForegroundColor Yellow
    $failed | ForEach-Object { Write-Host "  $_" }
}

# ProbeJS is a dev tool: make it optional (off for players, tick it in the installer dialog).
Add-Content mods/probejs.pw.toml "`n[option]`noptional = true`ndefault = false`ndescription = `"Dev tool: generates VS Code autocomplete for KubeJS scripts. Not needed to play.`""

# KubeJS Studio (CurseForge only): in-game editor for recipes, tags, loot, items. Dev tool, client-only, optional.
# Its CF dependency resolution overwrites the Modrinth kubejs/rhino/better-advanced-tooltips entries
# with CurseForge ones, so re-add those from Modrinth afterwards.
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/kubejs-studio'
& $packwiz -y modrinth add kubejs
& $packwiz -y modrinth add rhino
(Get-Content mods/kubejs-studio.pw.toml) -replace '^side = "both"', 'side = "client"' | Set-Content mods/kubejs-studio.pw.toml
Add-Content mods/kubejs-studio.pw.toml "`n[option]`noptional = true`ndefault = false`ndescription = `"Dev tool: in-game KubeJS editor for recipes, tags, loot and items. Not needed to play.`""
& $packwiz refresh

# Yeetus Experimentus: skips the "Warning! These settings are using experimental features" screen that
# vanilla shows on world creation because mod dimensions/worldgen count as experimental (same as ATM10).
& $packwiz -y curseforge add 'yeetus experimentus'

# Iris Shaders: shader support on top of Sodium. Client-only. Iris builds are tied to one Sodium
# version (Iris 1.8.14-beta.1 needs Sodium 0.8.13), so update the two together.
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/irisshaders'
(Get-Content mods/irisshaders.pw.toml) -replace '^side = "both"', 'side = "client"' | Set-Content mods/irisshaders.pw.toml

# CurseForge export (2026-11-20): every Modrinth entry whose jar CurseForge hosts byte-identical was
# switched to its CurseForge file (166 mods), keeping side/pin/[option]. The Modrinth slugs above stay
# as the way to add them; to redo the switch, build a client (build-dist.cmd -Side client) and run:
#   py -I tools/cf_switch.py
# Still Modrinth (no identical CF file; need a manual CF lookup): the Integrated Dynamics family,
# Cyclops Core, Common Capabilities, KubeJS/Rhino/KubeJS Create/KubeJS Mekanism, Sophisticated
# Core/Storage/Backpacks, FastFurnace/FastSuite/FastWorkbench, Gateways to Eternity, Iron's Spells,
# MEGA, Kotlin for Forge, JER, JEP, Cooking for Blockheads, TrashSlot, Measurements, Factory Blocks,
# the Fusion resource packs + mt-bgs, and ProbeJS (dev-only).
# Also kept on Modrinth: 3D Skin Layers, Corail Tombstone, Create: Let The Adventure Begin, Create Train
# Parts, Entity Culling. CurseForge hosts the same files but excludes them from its API, so
# packwiz-installer cannot download them from there (tools/cf_excluded.json).
# Re-running this script re-adds those 166 from Modrinth; run cf_switch.py again afterwards.

# Complementary Reimagined: shader pack for Iris, pre-installed but not selected (no config/iris.properties
# is shipped, see .packwizignore). packwiz cf add writes shader metadata to the pack root, so move it.
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/shaders/complementary-reimagined'
New-Item -ItemType Directory -Force shaderpacks | Out-Null
Move-Item -Force complementary-reimagined.pw.toml shaderpacks/
(Get-Content shaderpacks/complementary-reimagined.pw.toml) -replace '^side = "both"', 'side = "client"' | Set-Content shaderpacks/complementary-reimagined.pw.toml
