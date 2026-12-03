<#
.SYNOPSIS
  RAM benchmark sweep for the ProjectCura dev pack (dev-only, see README.md).

.DESCRIPTION
  Builds a separate Prism instance "ProjectCura-Bench" that shares mods/config/kubejs with
  ProjectCura-Dev through junctions, then for every heap size x GC x repeat:
    1. writes the instance memory (-Xms = -Xmx), GC flags and a JFR recording into instance.cfg,
    2. copies a fresh CuraBench world from the dev instance,
    3. writes local/curabench/run.json (this switches the KubeJS bench scripts on),
    4. launches through Prism straight into the world and waits for result.json,
    5. collects result.json, the JFR recording and the logs into build/bench/<timestamp>/.
  Finally analyze.py writes summary.csv and report.html.

  Close Prism before starting: Prism caches instance settings while it runs, so the runner
  starts and stops it itself for every run. Don't touch the PC during the sweep.

.EXAMPLE
  .\tools\bench\run-bench.ps1
  .\tools\bench\run-bench.ps1 -SizesGb 8 -Gcs G1 -Repeats 1 -WarmupSec 20 -MeasureSec 60   # quick test
  .\tools\bench\run-bench.ps1 -MaxFps unlimited                                             # no frame cap
  .\tools\bench\run-bench.ps1 -ReportOnly build\bench\20261117-201500                       # re-run the analysis
#>
param(
  [int[]]$SizesGb = @(6, 8, 10, 12),
  [ValidateSet('G1', 'ZGC')][string[]]$Gcs = @('G1', 'ZGC'),
  [int]$Repeats = 2,
  [int]$WarmupSec = 60,
  [int]$MeasureSec = 300,
  [string]$World = 'CuraBench',
  [string]$DevInstance = 'ProjectCura-Dev',
  [string]$BenchInstance = 'ProjectCura-Bench',
  [int]$WindowWidth = 1600,
  [int]$WindowHeight = 900,
  # 'instance' = the dev instance's Max Framerate (options.txt), 'unlimited', or a number (10-260)
  [string]$MaxFps = 'instance',
  # Off by default (whatever the dev instance uses): vsync would cap FPS at the monitor's refresh rate
  [switch]$Vsync,
  # 'recommended' = the GC flags docs/dev/jvm-args.md recommends for each GC and heap size
  # (Get-GcArgs below); 'none' = only the GC switch (how every sweep before 2026-11-26 ran)
  [ValidateSet('recommended', 'none')][string]$GcFlags = 'recommended',
  # Iris shaders: 'instance' = whatever the dev config says, 'on' / 'off' = override in the bench's
  # own config copy (the dev config and the repo are never touched)
  [ValidateSet('instance', 'on', 'off')][string]$Shaders = 'instance',
  [string]$ExtraJvmArgs = '',
  # Plain progress lines instead of the live dashboard (also automatic when output is redirected)
  [switch]$NoDashboard,
  # Dashboard redraw interval. Each frame costs ~30-60 ms of one CPU core, taken from the measured game.
  [ValidateRange(100, 5000)][int]$RefreshMs = 500,
  [int]$CooldownSec = 15,
  [switch]$StopPrism,
  [switch]$SetupOnly,
  [string]$ReportOnly
)

$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path "$PSScriptRoot\..\..").Path
$PrismRoot = Join-Path $env:APPDATA 'PrismLauncher'
$PrismExe = Join-Path $env:LOCALAPPDATA 'Programs\PrismLauncher\prismlauncher.exe'
$DevDir = Join-Path $PrismRoot "instances\$DevInstance"
$BenchDir = Join-Path $PrismRoot "instances\$BenchInstance"
$DevMc = Join-Path $DevDir 'minecraft'
$BenchMc = Join-Path $BenchDir 'minecraft'
$Utf8 = New-Object System.Text.UTF8Encoding $false

function Write-Step($msg) { Write-Host "[bench] $msg" -ForegroundColor Cyan }

. (Join-Path $PSScriptRoot 'dashboard.ps1')

function Get-CfgValue($path, $key) {
  $line = Get-Content $path | Where-Object { $_ -match "^$key=" } | Select-Object -First 1
  if ($line) { return $line.Substring($key.Length + 1) } else { return $null }
}

function Get-JavaBin {
  $javaPath = Get-CfgValue (Join-Path $DevDir 'instance.cfg') 'JavaPath'
  if (-not $javaPath) { throw "No JavaPath in $DevInstance's instance.cfg" }
  return Split-Path ($javaPath -replace '/', '\')
}

function Invoke-Analysis($resultsDir) {
  $jfr = Join-Path (Get-JavaBin) 'jfr.exe'
  Write-Step "Analysing $resultsDir"
  & py -I (Join-Path $PSScriptRoot 'analyze.py') $resultsDir --jfr $jfr
  if ($LASTEXITCODE -ne 0) { throw "analyze.py failed ($LASTEXITCODE)" }
}

if ($ReportOnly) {
  Invoke-Analysis (Resolve-Path $ReportOnly).Path
  return
}

# --- Checks -------------------------------------------------------------------------------
if (-not (Test-Path $PrismExe)) { throw "Prism not found at $PrismExe" }
if (-not (Test-Path $DevMc)) { throw "Dev instance not found at $DevDir" }
$WorldSrc = Join-Path $DevMc "saves\$World"
if (-not $SetupOnly -and -not (Test-Path $WorldSrc)) {
  throw "World '$World' not found in $DevInstance's saves. Build it first (see tools\bench\README.md)."
}
$prism = Get-Process prismlauncher -ErrorAction SilentlyContinue
if ($prism -and -not $SetupOnly) {
  if ($StopPrism) { $prism | Stop-Process -Force; Start-Sleep 2 }
  else { throw 'Prism is running. Close it first (or pass -StopPrism): it caches instance settings while open.' }
}

# A running game keeps session.lock open (stopping Prism doesn't stop the game). robocopy would
# then retry the locked file forever, so refuse up front.
function Test-FileLocked($path) {
  if (-not (Test-Path $path)) { return $false }
  try { $fs = [IO.File]::Open($path, 'Open', 'ReadWrite', 'None'); $fs.Close(); return $false } catch { return $true }
}
if (-not $SetupOnly -and (Test-FileLocked (Join-Path $WorldSrc 'session.lock'))) {
  throw "World '$World' is open in a running game (probably $DevInstance). Quit to the title screen or close the game first."
}

# Frame cap. Minecraft's maxFps option: 10-260, where 260 means "Unlimited".
function Resolve-MaxFps {
  if ($MaxFps -eq 'unlimited') { return 260 }
  if ($MaxFps -eq 'instance') {
    $line = Get-Content (Join-Path $DevMc 'options.txt') | Where-Object { $_ -match '^maxFps:' } | Select-Object -First 1
    if (-not $line) { return 120 } # Minecraft's default
    return [int]($line -replace '^maxFps:', '').Trim()
  }
  $n = 0
  if (-not [int]::TryParse($MaxFps, [ref]$n) -or $n -lt 10 -or $n -gt 260) {
    throw "-MaxFps must be 'instance', 'unlimited' or a number from 10 to 260 (260 = unlimited), not '$MaxFps'"
  }
  return $n
}
$script:BenchMaxFps = Resolve-MaxFps
$maxFpsText = if ($script:BenchMaxFps -ge 260) { 'unlimited' } else { "$script:BenchMaxFps" }
Write-Step "Frame cap: $maxFpsText$(if ($MaxFps -eq 'instance') { " (from $DevInstance's options)" }), vsync $(if ($Vsync) { 'on' } else { 'off' })"
Write-Step "GC flags: $GcFlags$(if ($ExtraJvmArgs) { " + $ExtraJvmArgs" })"

# --- Bench instance -------------------------------------------------------------------------
# Everything except per-run state is junctioned to the dev instance, so mods and configs match.
# config is the exception: it is a copy, refreshed every sweep. Through a junction the game wrote
# into the dev config (which is the repo's config/) on every bench run, and the bench couldn't
# change settings such as shaders without changing the pack.
$NoLink = @('saves', 'logs', 'crash-reports', 'local', 'screenshots', 'backups', 'downloads', 'config')
$NoCopy = @('options.txt', 'packwiz-installer.jar', 'packwiz-installer-bootstrap.jar', 'packwiz.json', 'command_history.txt')

function Sync-BenchConfig {
  $src = Join-Path $DevMc 'config'
  $dst = Join-Path $BenchMc 'config'
  $item = Get-Item $dst -Force -ErrorAction SilentlyContinue
  if ($item -and $item.LinkType) {
    # Old bench instances junctioned config. rmdir removes only the link, never the target's files
    # (Remove-Item -Recurse on a junction can delete the target's contents in PowerShell 5.1).
    cmd /c rmdir "$dst"
    if (Test-Path $dst) { throw "Could not remove the config junction at $dst" }
  }
  New-Item -ItemType Directory -Force $dst | Out-Null
  if ((Get-Item $dst -Force).LinkType) { throw "$dst is still a link; refusing to mirror into it" }
  robocopy $src $dst /MIR /R:2 /W:2 /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed copying the config ($LASTEXITCODE)" }
  $global:LASTEXITCODE = 0 # 1-7 = copied/extra files, not an error; don't let it become the script's exit code
  Set-BenchShaders
}

# Applies -Shaders to the bench's config/iris.properties and returns what the runs will use
function Set-BenchShaders {
  $file = Join-Path $BenchMc 'config\iris.properties'
  $lines = if (Test-Path $file) { @(Get-Content $file) } else { @() }
  if ($Shaders -ne 'instance') {
    $value = if ($Shaders -eq 'on') { 'true' } else { 'false' }
    if ($lines -match '^enableShaders=') { $lines = $lines -replace '^enableShaders=.*', "enableShaders=$value" }
    else { $lines += "enableShaders=$value" }
    [IO.File]::WriteAllLines($file, [string[]]$lines, $Utf8)
  }
  $enabled = ($lines -match '^enableShaders=true').Count -gt 0
  $pack = (($lines -match '^shaderPack=') -replace '^shaderPack=', '') | Select-Object -First 1
  $script:ShadersText = if ($enabled -and $pack) { "on ($pack)" } elseif ($enabled) { 'on (no pack set)' } else { 'off' }
}

function Sync-BenchInstance {
  Write-Step "Syncing instance $BenchInstance with $DevInstance"
  New-Item -ItemType Directory -Force $BenchMc | Out-Null
  Copy-Item (Join-Path $DevDir 'mmc-pack.json') $BenchDir -Force
  foreach ($item in Get-ChildItem $DevMc -Force) {
    $dst = Join-Path $BenchMc $item.Name
    if ($item.PSIsContainer) {
      if ($NoLink -contains $item.Name) { continue }
      if (-not (Test-Path $dst)) { New-Item -ItemType Junction -Path $dst -Target $item.FullName | Out-Null }
    } elseif ($NoCopy -notcontains $item.Name) {
      Copy-Item $item.FullName $dst -Force
    }
  }
  Sync-BenchConfig
  $local = Join-Path $BenchMc 'local'
  if (-not (Test-Path $local) -and (Test-Path (Join-Path $DevMc 'local'))) {
    Copy-Item (Join-Path $DevMc 'local') $local -Recurse
  }
  New-Item -ItemType Directory -Force (Join-Path $BenchMc 'local\curabench') | Out-Null

  # Options: same as dev (incl. its frame cap, unless -MaxFps says otherwise), but vsync off (unless
  # -Vsync) and no pause when unfocused
  $opts = Get-Content (Join-Path $DevMc 'options.txt')
  $set = @{ 'maxFps' = "$script:BenchMaxFps"; 'enableVsync' = "$(([bool]$Vsync).ToString().ToLower())"; 'pauseOnLostFocus' = 'false'; 'fullscreen' = 'false' }
  foreach ($k in $set.Keys) {
    if ($opts -match "^${k}:") { $opts = $opts -replace "^${k}:.*", "${k}:$($set[$k])" } else { $opts += "${k}:$($set[$k])" }
  }
  [IO.File]::WriteAllLines((Join-Path $BenchMc 'options.txt'), [string[]]$opts, $Utf8)
}

# GC flags per run. With -GcFlags recommended these follow docs/dev/jvm-args.md (keep the two in
# sync). -ExtraJvmArgs comes after them, so it can override any of them (the JVM uses the last value).
$CommonGcFlags = '-XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:+PerfDisableSharedMem'
function Get-GcArgs($gc, $heapGb) {
  if ($gc -eq 'ZGC') {
    $flags = '-XX:+UseZGC -XX:+ZGenerational'
    if ($GcFlags -eq 'recommended') { $flags += " $CommonGcFlags" }
    return $flags
  }
  $flags = '-XX:+UseG1GC'
  if ($GcFlags -eq 'none') { return $flags }
  if ($heapGb -le 12) {
    # Client G1 (All The Mods' Java 17/21 default): short pause target, smaller young generation
    $flags += ' -XX:+UnlockExperimentalVMOptions -XX:G1NewSizePercent=20 -XX:G1ReservePercent=20' +
      ' -XX:MaxGCPauseMillis=50 -XX:G1HeapRegionSize=32M'
  } else {
    # Aikar's flags with his changes for heaps above 12 GB
    $flags += ' -XX:+UnlockExperimentalVMOptions -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200' +
      ' -XX:G1NewSizePercent=40 -XX:G1MaxNewSizePercent=50 -XX:G1HeapRegionSize=16M -XX:G1ReservePercent=15' +
      ' -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=20' +
      ' -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32' +
      ' -XX:MaxTenuringThreshold=1'
  }
  return "$flags $CommonGcFlags"
}

function Write-InstanceCfg($heapGb, $gc, $jfrPath) {
  $javaPath = Get-CfgValue (Join-Path $DevDir 'instance.cfg') 'JavaPath'
  $mb = $heapGb * 1024
  $gcArgs = Get-GcArgs $gc $heapGb
  $jfr = "-XX:StartFlightRecording=filename=$($jfrPath -replace '\\', '/'),settings=default,dumponexit=true"
  $jvmArgs = "$gcArgs $jfr $ExtraJvmArgs".Trim()
  # Quoted: Qt's INI parser would split an unquoted value at the commas
  $cfg = @(
    '[General]', 'ConfigVersion=1.3', 'InstanceType=OneSix', "name=$BenchInstance", 'iconKey=default',
    'notes=RAM benchmark instance, managed by tools/bench/run-bench.ps1. Do not edit.',
    'OverrideMemory=true', "MinMemAlloc=$mb", "MaxMemAlloc=$mb",
    'OverrideJavaLocation=true', "JavaPath=$javaPath", 'AutomaticJava=false',
    'OverrideJavaArgs=true', "JvmArgs=`"$jvmArgs`"",
    'OverrideWindow=true', 'LaunchMaximized=false', "MinecraftWinWidth=$WindowWidth", "MinecraftWinHeight=$WindowHeight",
    'OverrideCommands=false', 'OverrideConsole=true', 'ShowConsole=false', 'ShowConsoleOnError=false', 'AutoCloseConsole=true'
  )
  [IO.File]::WriteAllLines((Join-Path $BenchDir 'instance.cfg'), [string[]]$cfg, $Utf8)
}

# The game is the java(w) child of the Prism process this script started. Matching the command line
# doesn't work: Sodium rewrites it to "net.caffeinemc.sodium / net.minecraft.client.main.Main /".
$script:PrismPid = 0
function Get-GameProcess {
  if (-not $script:PrismPid) { return }
  Get-CimInstance Win32_Process -Filter "(Name='javaw.exe' OR Name='java.exe') AND ParentProcessId=$($script:PrismPid)"
}

function Stop-All {
  Get-GameProcess | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Get-Process prismlauncher -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}

Sync-BenchInstance
Write-Step "Shaders: $script:ShadersText$(if ($Shaders -eq 'instance') { " (from $DevInstance's config)" })"
if ($SetupOnly) { Write-Step "Instance ready at $BenchDir"; return }

# --- Sweep ----------------------------------------------------------------------------------
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$ResultsDir = Join-Path $RepoRoot "build\bench\$stamp"
New-Item -ItemType Directory -Force (Join-Path $ResultsDir 'runs') | Out-Null
$runDir = Join-Path $BenchMc 'local\curabench'
$timeoutSec = $WarmupSec + $MeasureSec + 15 * 60

$plan = @()
for ($r = 1; $r -le $Repeats; $r++) {
  foreach ($gb in $SizesGb) { foreach ($gc in $Gcs) { $plan += [pscustomobject]@{ Gb = $gb; Gc = $gc; Repeat = $r; Label = '' } } }
}
for ($k = 0; $k -lt $plan.Count; $k++) { $plan[$k].Label = '{0:D2}_{1}_{2}g_r{3}' -f ($k + 1), $plan[$k].Gc, $plan[$k].Gb, $plan[$k].Repeat }
$estMin = [math]::Ceiling($plan.Count * ($WarmupSec + $MeasureSec + 180 + $CooldownSec) / 60)
Write-Step "$($plan.Count) runs, roughly $estMin min. Results: $ResultsDir"

$sweep = [ordered]@{
  started = (Get-Date).ToString('o'); sizesGb = $SizesGb; gcs = $Gcs; repeats = $Repeats
  warmupSec = $WarmupSec; measureSec = $MeasureSec; world = $World; gcFlags = $GcFlags; shaders = $script:ShadersText; extraJvmArgs = $ExtraJvmArgs
  window = "${WindowWidth}x$WindowHeight"; maxFps = $maxFpsText; vsync = [bool]$Vsync; totalRamGb = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1)
  cpu = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name.Trim()
}
[IO.File]::WriteAllText((Join-Path $ResultsDir 'sweep.json'), ($sweep | ConvertTo-Json), $Utf8)

# Live dashboard (dashboard.ps1). From here on, messages go through Add-BenchEvent, which shows them
# in the dashboard and writes them to bench.log.
Initialize-BenchDashboard @{
  Stamp = $stamp; ResultsDir = $ResultsDir; BenchRoot = (Join-Path $RepoRoot 'build\bench'); Plan = $plan
  SizesGb = $SizesGb; Gcs = $Gcs; Repeats = $Repeats; WarmupSec = $WarmupSec; MeasureSec = $MeasureSec
  CooldownSec = $CooldownSec; GcFlags = $GcFlags; Shaders = $script:ShadersText; ExtraJvmArgs = $ExtraJvmArgs; Cpu = $sweep.cpu -replace '\s+\d+-Core Processor$', ''
  RamGb = $sweep.totalRamGb; NoDashboard = [bool]$NoDashboard
  JcmdPath = (Join-Path (Get-JavaBin) 'jcmd.exe'); StatusFile = (Join-Path $runDir 'status.json')
  LatestLog = (Join-Path $BenchMc 'logs\latest.log')
}

# The game process, found once through WMI (slow) and then checked by PID (fast)
$script:GameCache = $null
function Get-GameProcessCached {
  if ($script:GameCache -and (Get-Process -Id $script:GameCache.ProcessId -ErrorAction SilentlyContinue)) { return $script:GameCache }
  $script:GameCache = Get-GameProcess | Select-Object -First 1
  return $script:GameCache
}

# Waits up to $seconds, refreshing the dashboard every -RefreshMs. Returns early when $until returns true.
function Wait-WithDashboard($seconds, [scriptblock]$until) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) {
    $tick = Get-Date
    $game = Get-GameProcessCached
    Update-Dashboard $game
    if ($until -and (& $until $game)) { return $true }
    # Sleep for the rest of the interval, so the work above doesn't stretch it
    $ms = [int]($RefreshMs - ((Get-Date) - $tick).TotalMilliseconds)
    $ms = [int][math]::Min([double]$ms, ($end - (Get-Date)).TotalMilliseconds)
    if ($ms -gt 0) { Start-Sleep -Milliseconds $ms }
  }
  return $false
}

try {
  $i = 0
  foreach ($run in $plan) {
    $i++
    $label = $run.Label
    $out = Join-Path $ResultsDir "runs\$label"
    New-Item -ItemType Directory -Force $out | Out-Null
    Start-DashRun $i $run

    # Fresh world and run files
    $worldDst = Join-Path $BenchMc "saves\$World"
    # /R /W: fail fast instead of retrying a locked file 1,000,000 times
    robocopy $WorldSrc $worldDst /MIR /XF session.lock /R:2 /W:2 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy failed copying the world ($LASTEXITCODE)" }
    Remove-Item (Join-Path $runDir '*') -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $BenchMc 'logs\latest.log') -Force -ErrorAction SilentlyContinue
    $jfrPath = Join-Path $runDir 'run.jfr'
    Write-InstanceCfg $run.Gb $run.Gc $jfrPath
    $runCfg = [ordered]@{ runId = "$stamp-$label"; label = $label; heapGb = $run.Gb; gc = $run.Gc; repeat = $run.Repeat; warmupSec = $WarmupSec; measureSec = $MeasureSec }
    [IO.File]::WriteAllText((Join-Path $runDir 'run.json'), ($runCfg | ConvertTo-Json), $Utf8)

    $meta = [ordered]@{ label = $label; heapGb = $run.Gb; gc = $run.Gc; repeat = $run.Repeat; status = 'timeout'; launchMs = [DateTimeOffset]::Now.ToUnixTimeMilliseconds(); jvmStartMs = 0
      gcArgs = "$(Get-GcArgs $run.Gc $run.Gb) $ExtraJvmArgs".Trim() }
    # Prism attaches to the console it was started from and would print its log over the dashboard.
    # With stdout/stderr redirected it leaves the console alone; the dashboard shows the files' tail.
    $prismLogs = @((Join-Path $out 'prism.log'), (Join-Path $out 'prism.err.log'))
    $script:GameCache = $null
    $script:PrismPid = (Start-Process $PrismExe -ArgumentList @('--launch', $BenchInstance, '--world', $World) -PassThru `
        -RedirectStandardOutput $prismLogs[0] -RedirectStandardError $prismLogs[1]).Id
    Set-DashLogFiles $prismLogs

    $resultFile = Join-Path $runDir 'result.json'
    $script:SawGame = $false
    [void](Wait-WithDashboard $timeoutSec {
      param($game)
      if ($game -and -not $script:SawGame) {
        $script:SawGame = $true
        $meta.jvmStartMs = ([DateTimeOffset]$game.CreationDate).ToUnixTimeMilliseconds()
      }
      if (Test-Path $resultFile) { $meta.status = 'ok'; return $true }
      if ($script:SawGame -and -not $game) { $meta.status = 'crashed'; return $true }
      return $false
    })
    if ($meta.status -eq 'timeout') { Add-BenchEvent "$label timed out after $(Format-Dur $timeoutSec), killing it" 'error' }
    # Let the game quit by itself so JFR writes its recording on exit
    Set-DashPhase 'exiting'
    [void](Wait-WithDashboard 120 { param($game) -not $game })
    if (Get-GameProcess) { Add-BenchEvent 'Game did not exit, killing it (JFR data for this run may be missing)' 'warn' }
    Stop-All

    foreach ($f in @('result.json', 'run.jfr')) {
      $src = Join-Path $runDir $f
      if (Test-Path $src) { Move-Item $src $out -Force }
    }
    foreach ($log in @('logs\latest.log', 'logs\kubejs\client.log', 'logs\kubejs\server.log', 'logs\kubejs\startup.log')) {
      $src = Join-Path $BenchMc $log
      if (Test-Path $src) { Copy-Item $src $out -Force }
    }
    [IO.File]::WriteAllText((Join-Path $out 'meta.json'), ($meta | ConvertTo-Json), $Utf8)
    Complete-DashRun $meta (Join-Path $out 'result.json')
    if ($meta.status -ne 'ok') { Add-BenchEvent "Logs for $label are in $out" 'warn' }
    Remove-Item (Join-Path $runDir 'run.json') -Force -ErrorAction SilentlyContinue
    if ($i -lt $plan.Count) {
      Set-DashPhase 'cooldown'
      [void](Wait-WithDashboard $CooldownSec $null)
    }
  }
} finally {
  Close-BenchDashboard
}

Invoke-Analysis $ResultsDir
Write-Step "Done. Open $(Join-Path $ResultsDir 'report.html')"
