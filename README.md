<p style="text-align: center;">
  <img src="https://media.forgecdn.net/attachments/description/1818750/description_dc7cb603-8ad1-4709-871d-64eca7fd0845.png" alt="Curate Logo">
</p>
<em>
  This Modpack offers a ton of features that are custom-made just for this pack! Including a <b>BIG Questbook</b> and many <b>Ponder scenes</b> that explain everything from ore processing in Mekanism to automated mob/boss processing for late-game materials.
</em>

<p style="text-align: center;">
  <img src="https://media.forgecdn.net/attachments/description/1818750/description_98d67b4c-74ac-4f4e-a239-9a892f881c97.png">
  <img src="https://media.forgecdn.net/attachments/description/1818750/description_b91ffbd2-9c5f-4273-9bd2-792a8aa8cb84.png">
</p>

Complete **4 main chapters (2 more planned)** and **13 sub-chapters** that will help you in finding your bearings as well as rewarding you with **Curator Tickets** that can be redeemed for **PERMANENT UPGRADES**! Can you complete every chapter and collect all the required materials to satisfy <span style="color: rgb(45, 194, 107);">The Collective</span>?

    

![](https://media.forgecdn.net/attachments/description/1818750/description_5ab5b3a0-385c-4ba5-8933-6ab8d58d79bc.png)

 

G1 and **12 GB or lower**

`-XX:+UseG1GC -XX:+UnlockExperimentalVMOptions -XX:G1NewSizePercent=20 -XX:G1ReservePercent=20 -XX:MaxGCPauseMillis=50 -XX:G1HeapRegionSize=32M -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:+PerfDisableSharedMem`

 

G1 and **above 12 GB**

`-XX:+UseG1GC -XX:+UnlockExperimentalVMOptions -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:G1NewSizePercent=40 -XX:G1MaxNewSizePercent=50 -XX:G1HeapRegionSize=16M -XX:G1ReservePercent=15 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=20 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:MaxTenuringThreshold=1 -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:+PerfDisableSharedMem`

 

ZGC

`-XX:+UseZGC -XX:+ZGenerational -XX:+AlwaysPreTouch -XX:+DisableExplicitGC -XX:+PerfDisableSharedMem`

---

## Development

The pack is managed with [packwiz](https://packwiz.infra.link/). This repo holds only metadata (`mods/*.pw.toml`), configs, quests and KubeJS scripts; mod jars are downloaded by the installer.

| | |
|---|---|
| **Minecraft** | 1.21.1 |
| **Loader** | NeoForge (version in `pack.toml`) |
| **Launcher** | [Prism Launcher](https://prismlauncher.org/) (or MultiMC) |

### Requirements

- **Windows** with PowerShell (all scripts have a `.cmd` wrapper you can double-click)
- **Java 21** – found automatically via `JAVA_HOME`, `PATH` or Prism's bundled runtimes, or passed with `-Java <path>`
- **packwiz** – on `PATH` or in `%LOCALAPPDATA%\Programs\packwiz\`. Optional for `setup-dev`, which falls back to the committed `index.toml`.

### Quick start

```powershell
git clone <this repo>
cd <repo>
.\setup-dev.cmd -LinkPrism
```

Then open Prism Launcher and start **ProjectCura-Dev**. Run `setup-dev.cmd` again after every pull to bring the mods up to date.

---

### 🛠️ Scripts

#### `setup-dev.cmd` — dev instance

Builds a playable Prism/MultiMC instance in `build/ProjectCura-Dev/`.

- Creates the instance (`instance.cfg`, `mmc-pack.json`) with its game directory in `minecraft/`.
- **Junctions** `config/`, `defaultconfigs/` and `kubejs/` back to the repo, so in-game edits (quest editor, configs, scripts) are saved straight into the repo.
- Refreshes `index.toml`, syncs the version and runs packwiz-installer against the local `pack.toml`. No server needed.

| Flag | Description |
|---|---|
| `-LinkPrism` | Also link the build into Prism's instances folder so it shows up in the launcher (`-PrismInstancesDir` to override the location) |
| `-NoGui` | Run the installer without its window. ⚠️ Installs **every** optional mod (ProbeJS, KubeJS Studio); run with the GUI to pick them |
| `-Serve` | Set the instance's pre-launch command to update from `serve.cmd` (`http://localhost:8080/pack.toml`) on every launch. Close Prism first; it rewrites `instance.cfg` while open. Without it the instance only updates when `setup-dev` runs |
| `-Clean` | Delete the build and rebuild it. Junctions are removed first, so the repo is never touched |
| `-InstanceName <name>` | Folder name of the build and the Prism link (default `ProjectCura-Dev`) |
| `-Java <path>` | Java executable for the installer |

```powershell
.\setup-dev.cmd -Clean -NoGui
```

#### `build-dist.cmd` — release builds

Builds static, production copies of the pack into `build/dist/`:

| Output | Contents |
|---|---|
| `<name>-<version>-client/` | Prism/MultiMC instance |
| `<name>-<version>-server/` | Server folder with NeoForge installed (`run.bat` / `run.sh`) |
| `<name>-<version>-curseforge.zip` | CurseForge release (`manifest.json`, `modlist.html`, `overrides/`) |

What it does differently from the dev instance:

- Removes dev-only optional mods (`default = false`, e.g. ProbeJS and KubeJS Studio).
- Copies configs and scripts as **real files** (no junctions), only what `index.toml` lists, so everything in `.packwizignore` stays out.
- Applies production config patches (e.g. hides FancyMenu's customization overlay). The repo keeps the dev values.
- Strips the installer files, so the result never updates itself.

| Flag | Description |
|---|---|
| `-Side client\|server\|both` | Which folders to build (default `both`) |
| `-Zip` | Also write a `.zip` next to each folder. The client zip imports directly into Prism (*Add Instance → Import*) |
| `-ServerRam <size>` | Max heap in the server's `user_jvm_args.txt` (default `8G`) |
| `-NoServerLoader` | Don't install NeoForge into the server folder |
| `-CurseForge` | Build the CurseForge zip. On its own it builds **only** the zip; add `-Side` for the folders too |
| `-StageOnly` | With `-CurseForge`: prepare `build/cf-staging` and list what would be bundled, without exporting |
| `-OutDir <path>` | Output folder (default `build/dist`) |
| `-Java <path>` | Java 21 executable (needed for the NeoForge server installer) |

```powershell
.\build-dist.cmd -Side client -Zip
.\build-dist.cmd -Side server -ServerRam 10G
.\build-dist.cmd -CurseForge -Side server -Zip
```

> [!NOTE]
> CurseForge rejects packs that bundle non-CurseForge jars. The CurseForge build points the mods in `tools/cf_excluded.json` at their CurseForge files and lists every entry that would still end up in `overrides/`.

#### `serve.cmd` — live dev server

Syncs the version, then runs `packwiz serve` on `http://localhost:8080`. Use it with a Prism instance whose pre-launch command runs `packwiz-installer-bootstrap.jar` against `http://localhost:8080/pack.toml` (`setup-dev.cmd -Serve` sets this up), so mod changes are picked up on every launch. Keep the window open while testing.

#### `sync-version.ps1` — version sync

Copies `version` from `pack.toml` into `config/bcc-common.toml`, which drives the window title (*Curate v&lt;version&gt;*). It runs automatically from `serve.cmd`, `setup-dev` and `build-dist`, so **`pack.toml` is the only place to bump the version**.

#### `add-mods.ps1` — mod list

The reproducible list of every mod in the pack and the reasoning behind each choice. Keep it in sync when adding or removing mods.

---

### 🧰 Tools

| Tool | Description |
|---|---|
| [`tools/bench/`](tools/bench/README.md) | RAM benchmark: sweeps heap sizes × G1/ZGC through a scripted tour of a test world and writes an HTML report |
| `tools/cf_switch.py` | Switches Modrinth-sourced mods to their byte-identical CurseForge file (fingerprint match). Run after a client build: `py -I tools/cf_switch.py [--dry-run]` |
| `tools/cf_excluded.json` | Mods that stay on Modrinth because their authors excluded them from the CurseForge API |
| `tools/gen_vision_icons.py` | Generates placeholder effect icons for the vision potions: `py -I tools/gen_vision_icons.py [--force]` |

---

### 📁 Repository layout

```
pack.toml, index.toml   packwiz metadata (refresh the index with `packwiz refresh`, never edit it by hand)
mods/                   one .pw.toml per mod (CurseForge or Modrinth source)
config/                 shipped mod configs, incl. FTB Quests and Paxi resource packs
defaultconfigs/         default server configs
kubejs/                 recipes, tags, quest-shop logic, Ponder scenes, assets
tools/                  dev-only tools (not shipped)
build/                  script output (git- and packwiz-ignored)
```

### 🔄 Reloading changes in-game

| Changed | Reload with |
|---|---|
| Server scripts, datapacks, loot | `/reload` |
| Client scripts | `/kubejs reload client_scripts` |
| Assets / textures | `F3` + `T` |
| Quests | `/ftbquests reload` |
| Startup scripts, Ponder scenes, mods | Restart the game |

### ➕ Adding a mod

```powershell
packwiz -y cf add https://www.curseforge.com/minecraft/mc-mods/<slug>   # preferred
packwiz -y mr add <slug>                                                # only if not on CurseForge
packwiz refresh
```

Prefer CurseForge so the pack can be exported there. Client-only mods need `side = "client"` in their `.pw.toml`, and new mods belong in `add-mods.ps1`.
