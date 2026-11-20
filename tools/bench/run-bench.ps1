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
  [string]$ExtraJvmArgs = '',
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

# --- Bench instance -------------------------------------------------------------------------
# Everything except per-run state is junctioned to the dev instance, so mods and configs match.
$NoLink = @('saves', 'logs', 'crash-reports', 'local', 'screenshots', 'backups', 'downloads')
$NoCopy = @('options.txt', 'packwiz-installer.jar', 'packwiz-installer-bootstrap.jar', 'packwiz.json', 'command_history.txt')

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
  $local = Join-Path $BenchMc 'local'
  if (-not (Test-Path $local) -and (Test-Path (Join-Path $DevMc 'local'))) {
    Copy-Item (Join-Path $DevMc 'local') $local -Recurse
  }
  New-Item -ItemType Directory -Force (Join-Path $BenchMc 'local\curabench') | Out-Null

  # Options: same as dev, but uncapped FPS (so differences show) and no pause when unfocused
  $opts = Get-Content (Join-Path $DevMc 'options.txt')
  $set = @{ 'maxFps' = '260'; 'enableVsync' = 'false'; 'pauseOnLostFocus' = 'false'; 'fullscreen' = 'false' }
  foreach ($k in $set.Keys) {
    if ($opts -match "^${k}:") { $opts = $opts -replace "^${k}:.*", "${k}:$($set[$k])" } else { $opts += "${k}:$($set[$k])" }
  }
  [IO.File]::WriteAllLines((Join-Path $BenchMc 'options.txt'), [string[]]$opts, $Utf8)
}

function Write-InstanceCfg($heapGb, $gc, $jfrPath) {
  $javaPath = Get-CfgValue (Join-Path $DevDir 'instance.cfg') 'JavaPath'
  $mb = $heapGb * 1024
  $gcArgs = if ($gc -eq 'ZGC') { '-XX:+UseZGC -XX:+ZGenerational' } else { '-XX:+UseG1GC' }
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

function Get-GameProcess {
  Get-CimInstance Win32_Process -Filter "Name='javaw.exe' OR Name='java.exe'" |
    Where-Object { $_.CommandLine -like "*$BenchInstance*" }
}

function Stop-All {
  Get-GameProcess | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Get-Process prismlauncher -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}

Sync-BenchInstance
if ($SetupOnly) { Write-Step "Instance ready at $BenchDir"; return }

# --- Sweep ----------------------------------------------------------------------------------
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$ResultsDir = Join-Path $RepoRoot "build\bench\$stamp"
New-Item -ItemType Directory -Force (Join-Path $ResultsDir 'runs') | Out-Null
$runDir = Join-Path $BenchMc 'local\curabench'
$timeoutSec = $WarmupSec + $MeasureSec + 15 * 60

$plan = @()
for ($r = 1; $r -le $Repeats; $r++) {
  foreach ($gb in $SizesGb) { foreach ($gc in $Gcs) { $plan += [pscustomobject]@{ Gb = $gb; Gc = $gc; Repeat = $r } } }
}
$estMin = [math]::Ceiling($plan.Count * ($WarmupSec + $MeasureSec + 180 + $CooldownSec) / 60)
Write-Step "$($plan.Count) runs, roughly $estMin min. Results: $ResultsDir"

$sweep = [ordered]@{
  started = (Get-Date).ToString('o'); sizesGb = $SizesGb; gcs = $Gcs; repeats = $Repeats
  warmupSec = $WarmupSec; measureSec = $MeasureSec; world = $World; extraJvmArgs = $ExtraJvmArgs
  window = "${WindowWidth}x$WindowHeight"; totalRamGb = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1)
  cpu = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name
}
[IO.File]::WriteAllText((Join-Path $ResultsDir 'sweep.json'), ($sweep | ConvertTo-Json), $Utf8)

$i = 0
foreach ($run in $plan) {
  $i++
  $label = '{0:D2}_{1}_{2}g_r{3}' -f $i, $run.Gc, $run.Gb, $run.Repeat
  $out = Join-Path $ResultsDir "runs\$label"
  New-Item -ItemType Directory -Force $out | Out-Null
  Write-Step "[$i/$($plan.Count)] $label"

  # Fresh world and run files
  $worldDst = Join-Path $BenchMc "saves\$World"
  robocopy $WorldSrc $worldDst /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed copying the world ($LASTEXITCODE)" }
  Remove-Item (Join-Path $runDir '*') -Force -ErrorAction SilentlyContinue
  Remove-Item (Join-Path $BenchMc 'logs\latest.log') -Force -ErrorAction SilentlyContinue
  $jfrPath = Join-Path $runDir 'run.jfr'
  Write-InstanceCfg $run.Gb $run.Gc $jfrPath
  $runCfg = [ordered]@{ runId = "$stamp-$label"; label = $label; heapGb = $run.Gb; gc = $run.Gc; repeat = $run.Repeat; warmupSec = $WarmupSec; measureSec = $MeasureSec }
  [IO.File]::WriteAllText((Join-Path $runDir 'run.json'), ($runCfg | ConvertTo-Json), $Utf8)

  $meta = [ordered]@{ label = $label; heapGb = $run.Gb; gc = $run.Gc; repeat = $run.Repeat; status = 'timeout'; launchMs = [DateTimeOffset]::Now.ToUnixTimeMilliseconds(); jvmStartMs = 0 }
  Start-Process $PrismExe -ArgumentList @('--launch', $BenchInstance, '--world', $World) | Out-Null

  $resultFile = Join-Path $runDir 'result.json'
  $deadline = (Get-Date).AddSeconds($timeoutSec)
  $sawGame = $false
  while ((Get-Date) -lt $deadline) {
    Start-Sleep 5
    $game = Get-GameProcess | Select-Object -First 1
    if ($game -and -not $sawGame) {
      $sawGame = $true
      $meta.jvmStartMs = ([DateTimeOffset]$game.CreationDate).ToUnixTimeMilliseconds()
    }
    if (Test-Path $resultFile) { $meta.status = 'ok'; break }
    if ($sawGame -and -not $game) { $meta.status = 'crashed'; break }
  }
  # Let the game quit by itself so JFR writes its recording on exit
  $exitDeadline = (Get-Date).AddSeconds(120)
  while ((Get-GameProcess) -and (Get-Date) -lt $exitDeadline) { Start-Sleep 2 }
  if (Get-GameProcess) { Write-Warning 'Game did not exit, killing it (JFR data for this run may be missing)' }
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
  if ($meta.status -ne 'ok') { Write-Warning "$label ended with status '$($meta.status)'. Logs are in $out" }
  Remove-Item (Join-Path $runDir 'run.json') -Force -ErrorAction SilentlyContinue
  if ($i -lt $plan.Count) { Start-Sleep $CooldownSec }
}

Invoke-Analysis $ResultsDir
Write-Step "Done. Open $(Join-Path $ResultsDir 'report.html')"
