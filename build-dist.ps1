<#
.SYNOPSIS
    Builds production copies of the pack into build/dist/ (client instance and/or server folder).

.DESCRIPTION
    - Refreshes index.toml (and syncs the version into BCC) like setup-dev.ps1.
    - Runs packwiz-installer headless against the local pack.toml (file: URI, no `packwiz serve`).
      Headless mode installs every optional mod regardless of `default`, so the jars of all
      optional mods with `default = false` (ProbeJS, KubeJS Studio) are deleted afterwards.
    - Copies config/, defaultconfigs/ and kubejs/ as real files (no junctions to the repo), and only
      what index.toml lists, so everything in .packwizignore stays out.
    - Removes the installer's own files (packwiz.json, packwiz-installer*.jar), so the result is a
      static pack that never updates itself.

    Output (version from pack.toml):
      build/dist/<name>-<version>-client/   Prism/MultiMC instance (instance.cfg, mmc-pack.json, minecraft/)
      build/dist/<name>-<version>-server/   server folder with NeoForge installed (run.bat / run.sh)
    Every run deletes and rebuilds the folders for the sides it builds.

.PARAMETER Side
    client, server or both (default).

.PARAMETER Zip
    Also write <folder>.zip next to each folder. The client zip imports directly into Prism
    (Add Instance > Import).

    The server zip leaves out the jars marked "serverDownload" in tools/cf_excluded.json (not
    redistributable, CurseForge rejects server packs containing them). run.bat / run.sh download
    them from Modrinth on first start (install-mods.ps1 / install-mods.sh + server-mods.txt).
    The server folder itself keeps them.

.PARAMETER NoServerLoader
    Skip installing NeoForge into the server folder (mods/config only).

.PARAMETER ServerRam
    Max heap written to the server's user_jvm_args.txt. Default 8G.

.PARAMETER CurseForge
    Build the CurseForge release zip (manifest.json + modlist.html + overrides/) with
    `packwiz cf export`, as build/dist/<name>-<version>-curseforge.zip. It works on a staging copy
    (build/cf-staging) so the repo is untouched:
      - removes optional mods with `default = false` (dev tools),
      - points the mods in tools/cf_excluded.json (kept on Modrinth because CurseForge blocks them
        from its API) at their identical CurseForge files, so they go into the manifest,
      - lists every remaining non-CurseForge entry: packwiz bundles those as files in overrides/,
        which CurseForge's review only accepts for approved third-party mods.
    On its own it builds only the zip; add -Side to build the folders too.

.PARAMETER StageOnly
    With -CurseForge: prepare build/cf-staging and list what would be bundled, without exporting
    (no downloads).

.PARAMETER Java
    java.exe to use (Java 21 needed for the NeoForge server installer). Default: JAVA_HOME,
    then PATH, then Prism's bundled runtimes.

.PARAMETER OutDir
    Output folder. Default: build/dist in the repo.

.EXAMPLE
    .\build-dist.cmd
    .\build-dist.cmd -Side client -Zip
    .\build-dist.cmd -Side server -ServerRam 10G
    .\build-dist.cmd -CurseForge
    .\build-dist.cmd -CurseForge -Side server -Zip     (CurseForge zip + server pack)
#>
[CmdletBinding()]
param(
    [ValidateSet('client', 'server', 'both')]
    [string]$Side = 'both',
    [switch]$Zip,
    [switch]$NoServerLoader,
    [string]$ServerRam = '8G',
    [switch]$CurseForge,
    [switch]$StageOnly,
    [string]$Java,
    [string]$OutDir
)
# -CurseForge alone builds only the CurseForge zip; with an explicit -Side the folders are built too.
$buildFolders = (-not $CurseForge) -or $PSBoundParameters.ContainsKey('Side')
if ($StageOnly -and -not $CurseForge) { throw '-StageOnly only applies to -CurseForge.' }

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
if (-not $OutDir) { $OutDir = Join-Path $root 'build\dist' }
$OutDir = [IO.Path]::GetFullPath($OutDir)
$cacheDir = Join-Path $root 'build\cache'
$bootstrapUrl = 'https://github.com/packwiz/packwiz-installer-bootstrap/releases/latest/download/packwiz-installer-bootstrap.jar'

function Step($msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Info($msg) { Write-Host "    $msg" }
function Warn($msg) { Write-Host "    $msg" -ForegroundColor Yellow }

# ---------------------------------------------------------------- pack metadata
$packToml = Get-Content -LiteralPath (Join-Path $root 'pack.toml') -Raw
function Get-TomlValue($key) {
    $m = [regex]::Match($packToml, "(?m)^\s*$key\s*=\s*`"([^`"]*)`"")
    if (-not $m.Success) { throw "pack.toml has no '$key'" }
    return $m.Groups[1].Value
}
$packName = Get-TomlValue 'name'
$packVersion = Get-TomlValue 'version'
$mcVersion = Get-TomlValue 'minecraft'
$neoVersion = Get-TomlValue 'neoforge'
Step "$packName $packVersion  (Minecraft $mcVersion, NeoForge $neoVersion)"

# ---------------------------------------------------------------- java
function Find-Java {
    if ($Java) {
        if (-not (Test-Path -LiteralPath $Java)) { throw "-Java '$Java' does not exist" }
        return $Java
    }
    if ($env:JAVA_HOME) {
        $j = Join-Path $env:JAVA_HOME 'bin\java.exe'
        if (Test-Path -LiteralPath $j) { return $j }
    }
    $cmd = Get-Command java.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $prismJava = Join-Path $env:APPDATA 'PrismLauncher\java'
    if (Test-Path -LiteralPath $prismJava) {
        $j = Get-ChildItem -LiteralPath $prismJava -Recurse -Filter java.exe -ErrorAction SilentlyContinue |
            Sort-Object { $_.FullName -notmatch 'java-runtime' }, FullName | Select-Object -First 1
        if ($j) { return $j.FullName }
    }
    throw 'No Java found. Install Java 21, set JAVA_HOME, or pass -Java <path to java.exe>.'
}
$javaExe = Find-Java
Info "Java: $javaExe"

# ---------------------------------------------------------------- refresh index
$packwiz = $null
$cmd = Get-Command packwiz.exe -ErrorAction SilentlyContinue
if ($cmd) { $packwiz = $cmd.Source }
elseif (Test-Path -LiteralPath "$env:LOCALAPPDATA\Programs\packwiz\packwiz.exe") { $packwiz = "$env:LOCALAPPDATA\Programs\packwiz\packwiz.exe" }

if (Test-Path -LiteralPath (Join-Path $root 'sync-version.ps1')) {
    & (Join-Path $root 'sync-version.ps1')
}
if ($packwiz) {
    Step 'Refreshing index.toml'
    Push-Location $root
    try {
        & $packwiz refresh
        if ($LASTEXITCODE -ne 0) { throw "packwiz refresh failed ($LASTEXITCODE)" }
    } finally { Pop-Location }
} else {
    Warn 'packwiz not found: building from index.toml as committed.'
}

if (Get-Command git -ErrorAction SilentlyContinue) {
    $dirty = git -C $root status --porcelain
    if ($dirty) { Warn 'The working tree has uncommitted changes; they are included in this build.' }
}

# ---------------------------------------------------------------- optional (dev) mods
# Every metadata file with [option] default = false: its jar must not end up in the build.
$devJars = @()
$devMetas = @()   # paths relative to the repo, for the CurseForge staging copy
foreach ($f in Get-ChildItem -LiteralPath (Join-Path $root 'mods') -Filter *.pw.toml) {
    $t = Get-Content -LiteralPath $f.FullName -Raw
    if ($t -match '(?ms)^\[option\].*?^\s*default\s*=\s*false') {
        $devMetas += "mods\$($f.Name)"
        $m = [regex]::Match($t, '(?m)^\s*filename\s*=\s*"([^"]*)"')
        if ($m.Success) { $devJars += $m.Groups[1].Value }
    }
}
if ($devJars.Count) { Info "Will remove (optional, default off): $($devJars -join ', ')" }

# ---------------------------------------------------------------- helpers
function Get-Bootstrap {
    $jar = Join-Path $cacheDir 'packwiz-installer-bootstrap.jar'
    if (-not (Test-Path -LiteralPath $jar)) {
        Step 'Downloading packwiz-installer-bootstrap'
        New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -Uri $bootstrapUrl -OutFile $jar -UseBasicParsing
    }
    return $jar
}

function Reset-Dir($dir) {
    if (Test-Path -LiteralPath $dir) {
        # Refuse to delete anything that contains a junction/symlink (e.g. a dev instance by mistake).
        $links = Get-ChildItem -LiteralPath $dir -Recurse -Force -Attributes ReparsePoint -ErrorAction SilentlyContinue
        if ($links) { throw "$dir contains links ($($links[0].FullName)); not deleting it." }
        Remove-Item -LiteralPath $dir -Recurse -Force
    }
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
}

function Install-Pack($gameDir, $installSide) {
    $bootstrap = Get-Bootstrap
    $packUri = ([Uri](Join-Path $root 'pack.toml')).AbsoluteUri
    Copy-Item -LiteralPath $bootstrap -Destination $gameDir
    Step "Installing $installSide files with packwiz-installer (headless)"
    Push-Location $gameDir
    try {
        # Out-Host: keep the installer's output out of this function's return value.
        & $javaExe -jar (Join-Path $gameDir 'packwiz-installer-bootstrap.jar') -g -s $installSide $packUri | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "packwiz-installer failed ($LASTEXITCODE)" }
    } finally { Pop-Location }

    # Strip the installer so the build is static.
    foreach ($n in @('packwiz-installer-bootstrap.jar', 'packwiz-installer.jar', 'packwiz.json')) {
        $p = Join-Path $gameDir $n
        if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force }
    }

    # packwiz-installer ignores `default = false` in headless mode and installs every optional mod,
    # so the dev tools are removed here.
    $modsDir = Join-Path $gameDir 'mods'
    foreach ($jar in $devJars) {
        $p = Join-Path $modsDir $jar
        if (Test-Path -LiteralPath $p) {
            Remove-Item -LiteralPath $p -Force
            Info "removed dev-only $jar"
        }
    }
    Set-ProdConfig $gameDir
    $count = @(Get-ChildItem -LiteralPath $modsDir -Filter *.jar -ErrorAction SilentlyContinue).Count
    Info "$count mod jars"
    return $count
}

# Config values that differ between the dev instance and a release. The repo keeps the dev values
# (config/ is junctioned into the dev instance, so in-game toggles write back to it); every build
# patches its own copy. Keys: path relative to the game dir; values: regex => replacement.
$prodConfigPatches = [ordered]@{
    # FancyMenu's customization menu bar (dev toggles it with Ctrl+Alt+C).
    'config\fancymenu\options.txt' = @{ "(?m)^B:show_customization_overlay = 'true';" = "B:show_customization_overlay = 'false';" }
}

function Set-ProdConfig($baseDir) {
    foreach ($rel in $prodConfigPatches.Keys) {
        $p = Join-Path $baseDir $rel
        if (-not (Test-Path -LiteralPath $p)) { continue }
        $t = [IO.File]::ReadAllText($p)
        $orig = $t
        foreach ($rx in $prodConfigPatches[$rel].Keys) { $t = $t -replace $rx, $prodConfigPatches[$rel][$rx] }
        if ($t -ne $orig) {
            [IO.File]::WriteAllText($p, $t)
            Info "production value set in $rel"
        }
    }
}

function New-Zip($dir, [string[]]$Exclude = @()) {
    $zipPath = "$dir.zip"
    if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
    Step "Zipping $(Split-Path $zipPath -Leaf)"
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    if (-not $Exclude.Count) {
        [IO.Compression.ZipFile]::CreateFromDirectory($dir, $zipPath, [IO.Compression.CompressionLevel]::Optimal, $false)
        return $zipPath
    }
    # Exclude: paths relative to $dir (forward or back slashes) that stay out of the zip.
    $skip = @{}
    foreach ($e in $Exclude) { $skip[$e.Replace('\', '/')] = $true }
    $base = [IO.Path]::GetFullPath($dir).TrimEnd('\') + '\'
    $za = [IO.Compression.ZipFile]::Open($zipPath, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($f in Get-ChildItem -LiteralPath $dir -Recurse -File -Force) {
            $rel = $f.FullName.Substring($base.Length).Replace('\', '/')
            if ($skip.ContainsKey($rel)) { Info "left out of the zip: $rel"; continue }
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($za, $f.FullName, $rel,
                [IO.Compression.CompressionLevel]::Optimal)
        }
    } finally { $za.Dispose() }
    return $zipPath
}

# Server pack: mods marked "serverDownload" in tools/cf_excluded.json may not be redistributed
# (CurseForge rejects server packs that contain them). The server folder keeps their jars, but the
# zip leaves them out and ships tools/server/install-mods.* + server-mods.txt instead; run.bat /
# run.sh call the script, which downloads them from Modrinth (sha512-checked) on first start.
# Returns the jar paths (relative to $serverDir) to leave out of the zip.
function Add-ServerDownloads($serverDir) {
    $excluded = Get-Content -LiteralPath (Join-Path $root 'tools\cf_excluded.json') -Raw | ConvertFrom-Json
    $lines = @('# file|url|sha512  (downloaded into mods/ by install-mods.ps1 / install-mods.sh)')
    $leaveOut = @()
    foreach ($p in $excluded.PSObject.Properties) {
        if ($p.Name.StartsWith('_') -or -not $p.Value.serverDownload) { continue }
        $t = [IO.File]::ReadAllText((Join-Path $root $p.Name))
        $file = [regex]::Match($t, '(?m)^filename\s*=\s*"([^"]+)"').Groups[1].Value
        $url = [regex]::Match($t, '(?m)^url\s*=\s*"([^"]+)"').Groups[1].Value
        $fmt = [regex]::Match($t, '(?m)^hash-format\s*=\s*"([^"]+)"').Groups[1].Value
        $hash = [regex]::Match($t, '(?m)^hash\s*=\s*"([^"]+)"').Groups[1].Value
        if (-not $url -or $fmt -ne 'sha512') { throw "$($p.Name): serverDownload needs a direct url with a sha512 hash (Modrinth entry)" }
        if (-not (Test-Path -LiteralPath (Join-Path $serverDir "mods\$file"))) { continue }   # not a server-side mod
        $lines += "$file|$url|$hash"
        $leaveOut += "mods/$file"
    }
    if (-not $leaveOut.Count) { return @() }

    $lf = { param($path, $text) [IO.File]::WriteAllText($path, ($text -replace "`r`n", "`n")) }
    & $lf (Join-Path $serverDir 'server-mods.txt') (($lines -join "`n") + "`n")
    Copy-Item -LiteralPath (Join-Path $root 'tools\server\install-mods.ps1') -Destination $serverDir
    & $lf (Join-Path $serverDir 'install-mods.sh') ([IO.File]::ReadAllText((Join-Path $root 'tools\server\install-mods.sh')))

    $bat = Join-Path $serverDir 'run.bat'
    if (Test-Path -LiteralPath $bat) {
        $t = [IO.File]::ReadAllText($bat)
        $hook = "@echo off`r`ncd /d `"%~dp0`"`r`npowershell -NoProfile -ExecutionPolicy Bypass -File install-mods.ps1`r`n" +
            "if errorlevel 1 (echo Some mods could not be downloaded, see above. & pause & exit /b 1)`r`n"
        $m = [regex]::Match($t, '^@echo off\r?\n')
        if (-not $m.Success) { throw 'Could not hook install-mods.ps1 into run.bat' }
        $t = $hook + $t.Substring($m.Length)
        [IO.File]::WriteAllText($bat, $t)
    }
    $sh = Join-Path $serverDir 'run.sh'
    if (Test-Path -LiteralPath $sh) {
        $t = [IO.File]::ReadAllText($sh) -replace "`r`n", "`n"
        $hook = "#!/usr/bin/env sh`ncd `"`$(dirname `"`$0`")`" || exit 1`n" +
            "sh ./install-mods.sh || { echo `"Some mods could not be downloaded, see above.`"; exit 1; }`n"
        if (-not $t.StartsWith("#!/usr/bin/env sh`n")) { throw 'Could not hook install-mods.sh into run.sh' }
        $t = $hook + $t.Substring("#!/usr/bin/env sh`n".Length)
        [IO.File]::WriteAllText($sh, $t)
    }
    Info "server zip downloads $($leaveOut.Count) mods on first start: $(($leaveOut | ForEach-Object { Split-Path $_ -Leaf }) -join ', ')"
    return $leaveOut
}

$summary = @()

# ---------------------------------------------------------------- curseforge
if ($CurseForge) {
    if (-not $packwiz) { throw 'packwiz.exe not found; -CurseForge needs it.' }
    $stage = Join-Path $root 'build\cf-staging'
    Step "CurseForge export: staging copy in $stage"
    Reset-Dir $stage
    robocopy $root $stage /E /XJ /XD (Join-Path $root '.git') (Join-Path $root 'build') /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy failed ($LASTEXITCODE)" }

    foreach ($rel in $devMetas) {
        Remove-Item -LiteralPath (Join-Path $stage $rel) -Force
        Info "dropped dev-only $rel"
    }

    # Point the mods in tools/cf_excluded.json at their CurseForge files (API-excluded or not
    # redistributable, so they can't be bundled). The export only writes project/file IDs into
    # manifest.json, so the Modrinth hash left in the staging copy is never checked.
    # Entries with "drop": true have no CurseForge file and are left out of the export.
    $excluded = Get-Content -LiteralPath (Join-Path $root 'tools\cf_excluded.json') -Raw | ConvertFrom-Json
    foreach ($p in $excluded.PSObject.Properties) {
        if ($p.Name.StartsWith('_')) { continue }
        $meta = Join-Path $stage $p.Name
        if (-not (Test-Path -LiteralPath $meta)) { Warn "cf_excluded.json: $($p.Name) not found, skipped"; continue }
        if ($p.Value.drop) {
            Remove-Item -LiteralPath $meta -Force
            Warn "dropped $($p.Name) from the CurseForge export (no CurseForge file)"
            continue
        }
        $t = [IO.File]::ReadAllText($meta)
        if ($t -match '\[update\.curseforge\]') { continue }   # already CurseForge in the repo
        $t = $t -replace '(?m)^url = .*\r?\n', ''
        $t = $t -replace '(?m)^(hash = .*)$', "`$1`nmode = `"metadata:curseforge`""
        $t = $t -replace '(?m)^\[update\.modrinth\]\r?\n(?:[^\[\r\n].*(?:\r?\n|$))*',
            "[update.curseforge]`nfile-id = $($p.Value.file)`nproject-id = $($p.Value.project)`n"
        if ($t -notmatch '\[update\.curseforge\]' -or $t -match 'update\.modrinth|cdn\.modrinth') {
            throw "Could not rewrite $($p.Name) for CurseForge"
        }
        [IO.File]::WriteAllText($meta, $t)
        Info "CurseForge entry for $($p.Name)"
    }

    Set-ProdConfig $stage   # before refresh, so the index hashes match the patched files

    Push-Location $stage
    try {
        & $packwiz refresh | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "packwiz refresh failed in staging ($LASTEXITCODE)" }
    } finally { Pop-Location }

    $bundled = @(Get-ChildItem -LiteralPath $stage -Recurse -Filter *.pw.toml |
        Where-Object { -not (Select-String -LiteralPath $_.FullName -Pattern '^\[update\.curseforge\]' -Quiet) } |
        ForEach-Object { $_.FullName.Substring($stage.Length + 1) })
    if ($bundled.Count) {
        Warn "$($bundled.Count) entries are not CurseForge files and would be bundled into overrides/:"
        $bundled | ForEach-Object { Warn "  $_" }
        Warn 'CurseForge only accepts bundled files that are on its approved third-party list.'
    } else {
        Info 'Every mod and resource pack is a CurseForge file (nothing bundled).'
    }

    if ($StageOnly) {
        $summary += "curseforge  staged only (no export)  $stage"
    } else {
        $cfZip = Join-Path $OutDir "$packName-$packVersion-curseforge.zip"
        New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
        if (Test-Path -LiteralPath $cfZip) { Remove-Item -LiteralPath $cfZip -Force }
        Step 'packwiz cf export'
        Push-Location $stage
        try {
            & $packwiz cf export -s client -o $cfZip | Out-Host
            if ($LASTEXITCODE -ne 0) { throw "packwiz cf export failed ($LASTEXITCODE)" }
        } finally { Pop-Location }

        # Report what actually ended up in the zip.
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $za = [IO.Compression.ZipFile]::OpenRead($cfZip)
        try {
            $manifestEntry = $za.GetEntry('manifest.json')
            if (-not $manifestEntry) { throw 'The export has no manifest.json' }
            $reader = New-Object IO.StreamReader($manifestEntry.Open())
            $manifest = $reader.ReadToEnd() | ConvertFrom-Json
            $reader.Close()
            $inOverrides = @($za.Entries | Where-Object { $_.FullName -match '^overrides/.*\.(jar|zip)$' } | ForEach-Object { $_.FullName })
        } finally { $za.Dispose() }
        Info "manifest.json: $(@($manifest.files).Count) CurseForge files, loader $($manifest.minecraft.modLoaders[0].id)"
        if ($inOverrides.Count) {
            Warn "$($inOverrides.Count) jar/zip files are bundled in overrides/:"
            $inOverrides | ForEach-Object { Warn "  $_" }
        }
        Remove-Item -LiteralPath $stage -Recurse -Force
        $summary += "curseforge  $(@($manifest.files).Count) in manifest, $($inOverrides.Count) bundled  $cfZip"
    }
}

# ---------------------------------------------------------------- client
if ($buildFolders -and $Side -in 'client', 'both') {
    $clientDir = Join-Path $OutDir "$packName-$packVersion-client"
    Step "Client instance: $clientDir"
    Reset-Dir $clientDir
    $gameDir = Join-Path $clientDir 'minecraft'
    New-Item -ItemType Directory -Force -Path $gameDir | Out-Null

    @"
{
    "components": [
        { "uid": "net.minecraft", "version": "$mcVersion", "important": true },
        { "uid": "net.neoforged", "version": "$neoVersion" }
    ],
    "formatVersion": 1
}
"@ | Set-Content -LiteralPath (Join-Path $clientDir 'mmc-pack.json') -Encoding ASCII

    @"
InstanceType=OneSix
name=$packName $packVersion
iconKey=curate
OverrideMemory=true
MinMemAlloc=2048
MaxMemAlloc=8192
AutomaticJava=true
"@ | Set-Content -LiteralPath (Join-Path $clientDir 'instance.cfg') -Encoding ASCII
    # Instance icon: on zip import Prism installs <iconKey>.png from the instance root into its icons.
    Copy-Item -LiteralPath (Join-Path $root 'tools\prism\curate.png') -Destination (Join-Path $clientDir 'curate.png')

    $n = Install-Pack $gameDir 'client'
    $line = "client  $n mods  $clientDir"
    if ($Zip) { $line += "`n        zip    $(New-Zip $clientDir)" }
    $summary += $line
}

# ---------------------------------------------------------------- server
if ($buildFolders -and $Side -in 'server', 'both') {
    $serverDir = Join-Path $OutDir "$packName-$packVersion-server"
    Step "Server folder: $serverDir"
    Reset-Dir $serverDir
    $n = Install-Pack $serverDir 'server'

    if (-not $NoServerLoader) {
        $neoInstaller = Join-Path $cacheDir "neoforge-$neoVersion-installer.jar"
        if (-not (Test-Path -LiteralPath $neoInstaller)) {
            Step "Downloading NeoForge $neoVersion installer"
            New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest -UseBasicParsing -OutFile $neoInstaller `
                -Uri "https://maven.neoforged.net/releases/net/neoforged/neoforge/$neoVersion/neoforge-$neoVersion-installer.jar"
        }
        Step 'Installing NeoForge server'
        Push-Location $serverDir
        try {
            & $javaExe -jar $neoInstaller --installServer $serverDir
            if ($LASTEXITCODE -ne 0) { throw "NeoForge installer failed ($LASTEXITCODE)" }
        } finally { Pop-Location }
        Get-ChildItem -LiteralPath $serverDir -Filter '*installer*.log' | Remove-Item -Force

        $jvmArgs = Join-Path $serverDir 'user_jvm_args.txt'
        Add-Content -LiteralPath $jvmArgs -Value "-Xmx$ServerRam" -Encoding ASCII
        Info "user_jvm_args.txt: -Xmx$ServerRam"
    }

    $leaveOut = @(Add-ServerDownloads $serverDir)
    $line = "server  $n mods  $serverDir"
    if ($Zip) { $line += "`n        zip    $(New-Zip $serverDir -Exclude $leaveOut)  (without $($leaveOut.Count) jars, downloaded on first start)" }
    $summary += $line
}

# ---------------------------------------------------------------- done
Write-Host ''
Write-Host "Built $packName $packVersion" -ForegroundColor Green
$summary | ForEach-Object { Write-Host "  $_" }
Write-Host @"

Client: import the zip in Prism (Add Instance > Import), or copy the folder into Prism's instances folder
        (then also copy its curate.png into Prism's icons folder; only the zip import installs the icon).
Server: accept the EULA (eula.txt, created on first start), then start it with run.bat / run.sh.
CurseForge: upload the -curseforge.zip as a modpack file (game version $mcVersion); add the server zip
            as an additional file (server pack) on that release.
"@
