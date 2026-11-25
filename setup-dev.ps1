<#
.SYNOPSIS
    Builds a ready-to-play dev instance of the pack inside this repo (build/ProjectCura-Dev).

.DESCRIPTION
    - Creates build/ProjectCura-Dev/ as a Prism/MultiMC instance (instance.cfg + mmc-pack.json)
      with the game directory in build/ProjectCura-Dev/minecraft/.
    - Junctions minecraft/config, minecraft/defaultconfigs and minecraft/kubejs back to the repo,
      so in-game edits (quest editor, configs, scripts) land directly in the repo.
    - Runs packwiz-installer against the local pack.toml to download every mod.

    Re-run it after pulling or after mod changes to bring the mods up to date.
    Nothing it creates is committed (build/ is in .gitignore and .packwizignore).

.PARAMETER Java
    java/javaw executable used to run the installer. Default: JAVA_HOME, then PATH,
    then Prism's bundled runtimes. Any Java 8+ works for the installer; the game needs Java 21.

.PARAMETER NoGui
    Run packwiz-installer without its window. Headless mode installs every optional mod
    (ProbeJS, KubeJS Studio) regardless of their default; run without -NoGui to pick them.

.PARAMETER LinkPrism
    Also create a junction in Prism Launcher's instances folder pointing at the build, so the
    instance shows up in Prism. Uses -PrismInstancesDir (default %APPDATA%\PrismLauncher\instances).

.PARAMETER InstanceName
    Folder name of the build and of the Prism link. Default: ProjectCura-Dev.

.PARAMETER Clean
    Delete the build (removing the junctions first, so the repo is never touched) and rebuild.

.PARAMETER Serve
    Set the instance's pre-launch command to run packwiz-installer against
    http://localhost:8080/pack.toml, so every launch picks up the changes `serve.cmd`
    (packwiz serve) refreshes. Without it the instance only updates when this script runs.
    Prism must be closed, since it rewrites instance.cfg while open.

.EXAMPLE
    .\setup-dev.cmd
    .\setup-dev.cmd -LinkPrism -Serve
    .\setup-dev.cmd -Clean -NoGui
#>
[CmdletBinding()]
param(
    [string]$Java,
    [switch]$NoGui,
    [switch]$LinkPrism,
    [string]$PrismInstancesDir = (Join-Path $env:APPDATA 'PrismLauncher\instances'),
    [string]$InstanceName = 'ProjectCura-Dev',
    [switch]$Clean,
    [switch]$Serve
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$instanceDir = Join-Path $root "build\$InstanceName"
$gameDir = Join-Path $instanceDir 'minecraft'
$linkedFolders = @('config', 'defaultconfigs', 'kubejs')
$bootstrapUrl = 'https://github.com/packwiz/packwiz-installer-bootstrap/releases/latest/download/packwiz-installer-bootstrap.jar'

function Step($msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Info($msg) { Write-Host "    $msg" }
function Warn($msg) { Write-Host "    $msg" -ForegroundColor Yellow }

function Test-Junction($path) {
    $item = Get-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
    return $item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)
}

# Removes only the link itself, never the target's contents.
function Remove-Junction($path) {
    cmd /c rmdir "`"$path`"" | Out-Null
    if (Test-Path -LiteralPath $path) { throw "Could not remove junction $path" }
}

function Get-JunctionTarget($path) {
    $t = (Get-Item -LiteralPath $path -Force).Target
    if ($t -is [array]) { $t = $t[0] }
    return [IO.Path]::GetFullPath(($t -replace '^\\\\\?\\', ''))
}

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
    throw 'No Java found. Install Java 21 (e.g. https://adoptium.net), set JAVA_HOME, or pass -Java <path to java.exe>.'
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
    Warn 'packwiz not found: using index.toml as committed. Uncommitted mod/config changes need `packwiz refresh` first.'
}

# ---------------------------------------------------------------- clean
if ($Clean -and (Test-Path -LiteralPath $instanceDir)) {
    Step "Removing $instanceDir"
    # Unlink every junction first so the recursive delete can never reach into the repo.
    # Only the known link locations are checked (no recursion, which could follow a junction).
    foreach ($dir in @($gameDir, $instanceDir)) {
        if (-not (Test-Path -LiteralPath $dir)) { continue }
        Get-ChildItem -LiteralPath $dir -Force -Directory |
            Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint } |
            ForEach-Object { Remove-Junction $_.FullName }
    }
    foreach ($name in $linkedFolders) {
        if (Test-Path -LiteralPath (Join-Path $gameDir $name)) { throw "Could not unlink $name; not deleting the build." }
    }
    Remove-Item -LiteralPath $instanceDir -Recurse -Force
}

# ---------------------------------------------------------------- instance files
Step "Instance folder: $instanceDir"
New-Item -ItemType Directory -Force -Path $gameDir | Out-Null

$mmcPack = Join-Path $instanceDir 'mmc-pack.json'
if (-not (Test-Path -LiteralPath $mmcPack)) {
    # packwiz-installer keeps the NeoForge/Minecraft versions in here up to date on later runs.
    @"
{
    "components": [
        { "uid": "net.minecraft", "version": "$mcVersion", "important": true },
        { "uid": "net.neoforged", "version": "$neoVersion" }
    ],
    "formatVersion": 1
}
"@ | Set-Content -LiteralPath $mmcPack -Encoding ASCII
}

$instanceCfg = Join-Path $instanceDir 'instance.cfg'
if (-not (Test-Path -LiteralPath $instanceCfg)) {
    @"
InstanceType=OneSix
name=$InstanceName
iconKey=curate
OverrideMemory=true
MinMemAlloc=512
MaxMemAlloc=8192
AutomaticJava=true
"@ | Set-Content -LiteralPath $instanceCfg -Encoding ASCII
}
# Instance icon (iconKey=curate). Prism only reads it from the instance root on zip import; a linked
# instance gets it from Prism's icons folder (copied there under -LinkPrism).
$iconSrc = Join-Path $root 'tools\prism\curate.png'
Copy-Item -LiteralPath $iconSrc -Destination (Join-Path $instanceDir 'curate.png') -Force

if ($Serve) {
    Step 'Setting the pre-launch command (packwiz serve on localhost:8080)'
    if (Get-Process prismlauncher -ErrorAction SilentlyContinue) {
        Warn 'Prism is running and rewrites instance.cfg while open. Close Prism and run again, or the change may be lost.'
    }
    # Written without quotes: Prism's config parser strips them. The command runs in the game dir.
    $cfgValues = [ordered]@{
        OverrideCommands = 'true'
        PreLaunchCommand = '$INST_JAVA -jar packwiz-installer-bootstrap.jar http://localhost:8080/pack.toml'
    }
    $lines = [Collections.Generic.List[string]](Get-Content -LiteralPath $instanceCfg)
    foreach ($key in $cfgValues.Keys) {
        $line = "$key=$($cfgValues[$key])"
        $i = $lines.FindIndex({ param($l) $l -match "^$key=" })
        if ($i -ge 0) { $lines[$i] = $line; continue }
        $general = $lines.IndexOf('[General]')
        if ($general -ge 0) { $lines.Insert($general + 1, $line) } else { $lines.Add($line) }
    }
    $lines | Set-Content -LiteralPath $instanceCfg -Encoding ASCII
    Info 'Start serve.cmd before launching the instance.'
}

# ---------------------------------------------------------------- junctions
Step 'Linking config, defaultconfigs and kubejs to the repo'
foreach ($name in $linkedFolders) {
    $link = Join-Path $gameDir $name
    $target = Join-Path $root $name
    if (-not (Test-Path -LiteralPath $target)) { New-Item -ItemType Directory -Path $target | Out-Null }
    if (Test-Junction $link) {
        if ((Get-JunctionTarget $link) -ieq [IO.Path]::GetFullPath($target)) { Info "$name -> ok"; continue }
        Remove-Junction $link
    } elseif (Test-Path -LiteralPath $link) {
        throw "$link is a real folder, not a link to the repo. Move anything you need out of it, delete it, and run again (or use -Clean)."
    }
    New-Item -ItemType Junction -Path $link -Target $target | Out-Null
    Info "$name -> $target"
}

# ---------------------------------------------------------------- install mods
$bootstrap = Join-Path $gameDir 'packwiz-installer-bootstrap.jar'
if (-not (Test-Path -LiteralPath $bootstrap)) {
    Step 'Downloading packwiz-installer-bootstrap'
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $bootstrapUrl -OutFile $bootstrap -UseBasicParsing
}

Step 'Installing mods with packwiz-installer'
$packUri = ([Uri](Join-Path $root 'pack.toml')).AbsoluteUri
$installerArgs = @('-jar', $bootstrap)
if ($NoGui) { $installerArgs += '-g' }
$installerArgs += @('-s', 'client', $packUri)
# The installer installs into the current directory and updates ..\mmc-pack.json.
Push-Location $gameDir
try {
    & $javaExe @installerArgs
    if ($LASTEXITCODE -ne 0) { throw "packwiz-installer failed ($LASTEXITCODE)" }
} finally { Pop-Location }

# ---------------------------------------------------------------- prism link
if ($LinkPrism) {
    Step 'Linking into Prism Launcher'
    if (-not (Test-Path -LiteralPath $PrismInstancesDir)) { throw "Prism instances folder not found: $PrismInstancesDir (pass -PrismInstancesDir)" }
    $prismLink = Join-Path $PrismInstancesDir $InstanceName
    if (Test-Junction $prismLink) {
        if ((Get-JunctionTarget $prismLink) -ine [IO.Path]::GetFullPath($instanceDir)) {
            throw "$prismLink already links somewhere else. Pass a different -InstanceName."
        }
        Info "already linked: $prismLink"
    } elseif (Test-Path -LiteralPath $prismLink) {
        throw "$prismLink is an existing Prism instance. Pass a different -InstanceName (e.g. -InstanceName ProjectCura-Repo)."
    } else {
        New-Item -ItemType Junction -Path $prismLink -Target $instanceDir | Out-Null
        Info "$prismLink -> $instanceDir  (restart Prism if it is open)"
    }
    $prismIcons = Join-Path (Split-Path $PrismInstancesDir -Parent) 'icons'
    New-Item -ItemType Directory -Force -Path $prismIcons | Out-Null
    Copy-Item -LiteralPath $iconSrc -Destination (Join-Path $prismIcons 'curate.png') -Force
    Info "icon -> $prismIcons\curate.png"
}

# ---------------------------------------------------------------- done
$mods = @(Get-ChildItem -LiteralPath (Join-Path $gameDir 'mods') -Filter *.jar -ErrorAction SilentlyContinue).Count
Write-Host ''
Write-Host "Done: $mods mod jars in $gameDir\mods" -ForegroundColor Green
Write-Host @"

Add it to your launcher (Java 21, 8 GB+ RAM recommended):
  Prism / MultiMC   run again with -LinkPrism, or copy/link build\$InstanceName into the launcher's instances folder.
  Other launchers   create a NeoForge $neoVersion / Minecraft $mcVersion profile and set its game directory to:
                      $gameDir
                    Vanilla launcher: install NeoForge first with
                      https://maven.neoforged.net/releases/net/neoforged/neoforge/$neoVersion/neoforge-$neoVersion-installer.jar

config/, defaultconfigs/ and kubejs/ in the instance are the repo's folders, so edits go straight to git.
Re-run setup-dev.cmd after pulling to update the mods.
"@
