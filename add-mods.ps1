# Bulk-adds every mod to this packwiz pack (MC 1.21.1 / NeoForge). Writes .pw.toml metadata only.
# Usage (from pack/):  powershell -ExecutionPolicy Bypass -File .\add-mods.ps1 [-SkipInteractive]
# Safe to re-run: re-adding a project just rewrites its .pw.toml.

param([switch]$SkipInteractive)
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

function Set-ClientSide($file) {
    (Get-Content $file) -replace '^side = "both"', 'side = "client"' | Set-Content $file
}

# --- Modrinth ---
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
    # Misc
    'moogs-structure-lib','mns-moogs-nether-structures','mes-moogs-end-structures',
    'measurements','lootr','lootjs','kubejs','kubejs-create','kubejs-mekanism','almostunified','probejs',
    'jade','jade-addons-forge','inventory-essentials',
    'framedblocks','formations','formations-nether','durability-tooltip','dark-utilities',
    'emojiful','better-advancements','controlling','enchantment-descriptions','supplementaries',
    'chat-heads','handcrafted','patchouli','akashic-tome','accelerated-decay',
    'actually-additions','ae2-crafting-tree-refreshed','borderless-window','crafting-on-a-stick',
    'ponder-kjs','drippy-loading-screen','simple-custom-early-loading','better-compatibility-checker',
    'explorers-compass','factory-blocks','fastworkbench','fastfurnace','corail-tombstone',
    'fusion-connected-textures',
    'paxi',   # force-enables every pack in config/paxi/resourcepacks
    # Tech / progression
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
    # Magic (Botania / Blood Magic have no 1.21.1 release)
    'ars-nouveau','irons-spells-n-spellbooks','goety',
    # Undeclared dependencies (found via NeoForge's missing-dependency screen)
    'modonomicon','playeranimator','irons-lib','chipped','flib',
    # Create + addons
    'create','create-aquatic-ambitions','createaddition','hypertube','bellsandwhistles','copycats',
    'create-dragons-plus','create-enchantment-industry','slice-and-dice','blocks-bogies',
    'create-let-the-adventure-begin','create-confectionery','create-deco','create-stuff-additions',
    'create-graphs-power','create-big-cannons','create-goggles','create-steam-n-rails-1.21.1',
    'create-train-parts','create-new-age','numismatics','createnuclear',
    # Social (Simple Voice Chat needs UDP 24454 open on the server)
    'simple-voice-chat','sound-physics-remastered','ping-wheel','comforts','exposure',
    '3dskinlayers','better-ping-display','immersive-paintings','fzzy-config',
    # More QoL
    'polymorph','appleskin','crafting-tweaks','trashslot','torchmaster','waystones','attributefix',
    'just-enough-resources-jer','default-options',
    'just-enough-effect-descriptions-jeed','just-enough-professions-jep','trade-cycling'
)

# --- CurseForge (not on Modrinth for NeoForge 1.21.1) ---
$curseforge = @(
    'ftb-library-forge','ftb-teams-forge','ftb-quests-forge','ftb-chunks-forge',
    'ftb-ultimine-forge','ftb-backups-2','ftb-filter-system','ftb-xmod-compat','ftb-essentials',
    'ato','alltheleaks','all-the-tweaks',
    'building-gadgets','long-nbt-killer','ae2-jei-integration',
    'mob-grinding-utils','cupboard','cat-jammies','the-twilight-forest',
    'masterful-machinery-upgraded','loot-integrations','yung-structures-addon-for-loot-integrations',
    'armoreablemobs','multi-builder-tool','simple-inventory-sorter','seals',
    'industrial-foregoing-extra-upgrades','avaritia-expand','mekanism-extras',
    'morethermalevaporation','notrample',
    'just-enough-mekanism-multiblocks',   # needs Mekanism >= 7.23 (Modrinth stops at 7.21)
    'mezzconfiggui',
    'immersive-ui'   # client-only UI animations, needs OctoLib (already in for NERB)
)

# --- Not found for 1.21.1: interactive search ---
$interactive = @('Quest Additions','AE2 Network Analyzer','MekE CTM Fusion')

# --- Fusion resource packs, loaded always-on by Paxi ---
$paxi = @('--meta-folder', 'config/paxi/resourcepacks')
$fusionPacks = @(
    'fusion-block-transitions','fusion-connected-blocks','fusion-connected-glass',
    'fusion-emissive-ores','fusion-stacking-items','mt-bgs'
)

Add-Batch 'modrinth'   $modrinth    $true
Add-Batch 'curseforge' $curseforge  $true
Add-Batch 'modrinth'   $fusionPacks $true  $paxi
if (-not $SkipInteractive) { Add-Batch 'curseforge' $interactive $false }

# Cryonic Config (Chisel dep): newest "1.21.1" build is really for 1.21.11, so pin the 1.21.4 build.
& $packwiz -y modrinth add --project-id cryonicconfig --version-id Ti9cpWRD
& $packwiz pin cryonicconfig

# JEMM's CF dependency step replaces the Modrinth Mekanism entry: restore it.
& $packwiz -y modrinth add mekanism

# Client-only mods packwiz marks "both".
Set-ClientSide mods/sound-physics-remastered.pw.toml
Set-ClientSide mods/just-enough-professions-jep.pw.toml
Set-ClientSide mods/just-enough-mekanism-multiblocks.pw.toml
Set-ClientSide mods/mezzconfiggui.pw.toml
Set-ClientSide mods/immersive-ui.pw.toml

& $packwiz refresh
if ($failed.Count) {
    Write-Host "`nFailed / skipped (check manually):" -ForegroundColor Yellow
    $failed | ForEach-Object { Write-Host "  $_" }
}

# Dev tools: optional, off by default.
Add-Content mods/probejs.pw.toml "`n[option]`noptional = true`ndefault = false`ndescription = `"Dev tool: generates VS Code autocomplete for KubeJS scripts. Not needed to play.`""

# KubeJS Studio (CF only). Its dependency step overwrites kubejs/rhino with CF entries, so re-add them.
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/kubejs-studio'
& $packwiz -y modrinth add kubejs
& $packwiz -y modrinth add rhino
Set-ClientSide mods/kubejs-studio.pw.toml
Add-Content mods/kubejs-studio.pw.toml "`n[option]`noptional = true`ndefault = false`ndescription = `"Dev tool: in-game KubeJS editor for recipes, tags, loot and items. Not needed to play.`""

# Skips vanilla's "experimental settings" warning on world creation.
& $packwiz -y curseforge add 'yeetus experimentus'

# Iris: each build is tied to one Sodium version, so update them together.
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/irisshaders'
Set-ClientSide mods/irisshaders.pw.toml

# Complementary Reimagined: shipped but not selected. packwiz writes shader metadata to the root, so move it.
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/shaders/complementary-reimagined'
New-Item -ItemType Directory -Force shaderpacks | Out-Null
Move-Item -Force complementary-reimagined.pw.toml shaderpacks/
Set-ClientSide shaderpacks/complementary-reimagined.pw.toml

# Evolved Mekanism (pulls in Iglee's Library): a second tier line above Ultimate (Overclocked..Creative),
# next to Mekanism Extras (Absolute..Infinite). Both load together. Its nether/end/aether/undergarden copies of
# Mekanism's ores are turned off in kubejs/data/evolvedmekanism/neoforge/biome_modifier/ (ATO already generates them).
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/evolved-mekanism'
# Evolved Mekanism Extras: bridge that merges the two lines (Absolute Overclocked .. Infinite Multiversal factories,
# each crafted from one Extras + one Evolved factory). 1.2.2 lacks the pickaxe tag on its factories; added in
# kubejs/server_scripts/tags/blocks.js until upstream releases the fix.
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/evolved-mekanism-extras'
# Mekanism Extras pinned to 1.4.1: 1.4.2 renamed its mixin methods (mekanism_Extras$* -> mekextras$*), and the bridge
# 1.2.2 still calls the old names (NoSuchMethodError crash when placing a bridge factory). Unpin once the bridge updates.
& $packwiz -y curseforge add --addon-id 1026040 --file-id 8677677
& $packwiz pin mekanism-extras

# Applied Mekanistics: AE2 add-on that stores Mekanism chemicals in ME networks (also activates MEGA Cells' chemical cells).
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/applied-mekanistics'

# Mekanism:More Machine (mekmm): extra machines/factories. Evolved Mekanism Extras uses its factories as inputs for
# 16 of its 25 hybrid factory types (64 factories were uncraftable without it). CF project 1275257 (not the
# "Planting Performance Fork").
& $packwiz -y curseforge add --addon-id 1275257

# PneumaticCraft: Repressurized: pressure-based tech line (compressors, pressure chambers, plastic, drones,
# programmable controller). Content mod; quest research still pending (docs/quest-plan/plan.md).
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/pneumaticcraft-repressurized'

# Carry On: sneak + right-click to carry chests (with contents) and passive mobs (multiplayer request). Was left out
# for duping tech blocks; config/carryon-common.toml blacklists tech/multiblock/storage-network namespaces,
# spawners, vaults, Lootr, graves and boss blocks, and disables picking up players.
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/carry-on'

# Relics + Artifacts: loot-based Curios gear (Gear chapter "Relics & Artifacts"). Relics 0.12 needs OctoLib >= 0.6.3.3
# (shatterbyte-lib). Reliquified Artifacts requires Artifacts exactly 13.2.5, so Artifacts is added by file and pinned.
# Reliquified Twilight Forest / L_Ender's Cataclysm left out: built against Relics 0.10, incompatible with 0.11+.
& $packwiz -y update shatterbyte-lib
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/relics-mod'
& $packwiz -y curseforge add --addon-id 312353 --file-id 8791899
& $packwiz pin artifacts
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/reliquified-artifacts'
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/reliquified-ars-nouveau'
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/reliquified-irons-spells-n-spellbooks'
# Its CF dependency step replaces the Modrinth Iron's Spells entry: restore it.
& $packwiz -y modrinth add irons-spells-n-spellbooks

# Create Aeronautics (bundle: Simulated, Aeronautics, Offroad): physics contraptions (airships, balloons, cars).
# Pulls in Sable (physics library, embeds Veil). Built against Create 6.0.10. Sub-chapter "Sky's the Limit".
# Sable stays on CurseForge; Create Aeronautics itself is excluded from the CurseForge API (packwiz-installer
# can't download it), so it comes from Modrinth (same jar). Export: tools/cf_excluded.json.
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/sable'
& $packwiz -y modrinth add --project-id create-aeronautics --version-id demX2roU
# Its Modrinth dependency step re-adds Create and Sable from Modrinth: put them back on CurseForge.
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/create'
& $packwiz -y curseforge add 'https://www.curseforge.com/minecraft/mc-mods/sable'
# Sodium pinned at 0.8.13 (CF file 8756580): Sable's embedded Veil crashes with Sodium 0.8.14 (sable issue #1686).
# Unpin when Sable fixes it. (Sodium itself comes in via the Modrinth batch above and is switched to CF later.)
& $packwiz pin sodium

# Own helper mod (not on any platform): mods/cura-mek-upgrades-1.1.1.jar raises Mekanism's speed/energy upgrade
# cap from 8 to 24. Source + build script in tools/cura-mek-upgrades/ (run its build.ps1; the jar ships as a file).

& $packwiz refresh

# Afterwards: check for CF/Modrinth duplicates with  grep -h '^filename' -r mods config | sort | uniq -d
# then switch byte-identical Modrinth entries to CurseForge (needs a client build first):  py -I tools/cf_switch.py
# Mods that must stay on Modrinth (excluded from the CF API) are listed in tools/cf_excluded.json.
# Still Modrinth, need a manual CF lookup: Integrated Dynamics family, Cyclops Core, Common Capabilities,
# KubeJS/Rhino/KubeJS Create/KubeJS Mekanism, Sophisticated Core/Storage/Backpacks, FastFurnace/FastSuite/
# FastWorkbench, Gateways to Eternity, Iron's Spells, MEGA, Kotlin for Forge, JER, JEP, Cooking for Blockheads,
# TrashSlot, Measurements, Factory Blocks, the Fusion packs + mt-bgs, ProbeJS.
