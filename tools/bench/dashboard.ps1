# Live console dashboard for run-bench.ps1 (dev-only, see README.md). Dot-sourced by the runner.
#
# The runner calls Initialize-BenchDashboard once, Start-DashRun / Update-Dashboard (every -RefreshMs) /
# Set-DashPhase / Complete-DashRun per run, Add-BenchEvent for anything worth logging, and
# Close-BenchDashboard at the end. The runner calls Update-Dashboard every -RefreshMs (500 ms); each source has
# its own interval below, so a frame never waits for a slow one. Data sources:
#   - local/curabench/status.json, written every 2 s by kubejs/client_scripts/bench/bench.js
#     (phase, scene, FPS of the last 2 s, MSPT of the last 100 ticks, per-scene sums)
#   - jcmd <pid> GC.heap_info (heap use), every 5 s outside the tour and every 30 s during it,
#     because each call starts a small JVM that competes with the measured game
#   - Get-Process (CPU, RAM; every 2 s) and Win32_OperatingSystem (free RAM; every 5 s)
#   - result.json of finished runs, configs.csv / scene_configs.csv of earlier sweeps
# The file stays ASCII: PowerShell 5.1 reads BOM-less scripts as ANSI, so every non-ASCII glyph is
# built from its code point.

$script:Dash = $null

function New-Glyphs {
  # Windows Terminal (Cascadia) has every glyph; conhost's fonts only reliably have the WGL4 set
  $wt = [bool]$env:WT_SESSION
  $c = { param($code) [string][char]$code }
  $g = @{
    Full = & $c 0x2588; Empty = & $c 0x2591; Rule = & $c 0x2500; Dot = & $c 0x00B7
    Ok = if ($wt) { & $c 0x2713 } else { & $c 0x221A }
    Run = if ($wt) { & $c 0x25B6 } else { & $c 0x25BA }
    Fail = if ($wt) { & $c 0x2717 } else { & $c 0x00D7 }
  }
  if ($wt) { $g.Spark = @(0x2581..0x2588 | ForEach-Object { & $c $_ }) }
  else { $g.Spark = @('_', (& $c 0x2584), (& $c 0x2591), (& $c 0x2592), (& $c 0x2593), (& $c 0x2588)) }
  return $g
}

# Turns on ANSI escape processing for this console (Windows 10+). With it a frame is one Write
# call; without it every colored segment is a separate Write, which is slow in some terminals.
function Enable-Vt {
  try {
    if (-not ('CuraBench.Vt' -as [type])) {
      Add-Type -Namespace CuraBench -Name Vt -MemberDefinition @'
[DllImport("kernel32.dll", SetLastError = true)] public static extern System.IntPtr GetStdHandle(int n);
[DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetConsoleMode(System.IntPtr h, out uint m);
[DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetConsoleMode(System.IntPtr h, uint m);
'@
    }
    $h = [CuraBench.Vt]::GetStdHandle(-11)
    $mode = [uint32]0
    if (-not [CuraBench.Vt]::GetConsoleMode($h, [ref]$mode)) { return $false }
    if ($mode -band 4) { return $true }
    return [CuraBench.Vt]::SetConsoleMode($h, $mode -bor 4)
  } catch { return $false }
}

$script:AnsiColor = @{ Black = 30; DarkRed = 31; DarkGreen = 32; DarkYellow = 33; DarkBlue = 34; DarkMagenta = 35
  DarkCyan = 36; Gray = 37; DarkGray = 90; Red = 91; Green = 92; Yellow = 93; Blue = 94; Magenta = 95; Cyan = 96; White = 97 }

function Get-NowMs { [DateTimeOffset]::Now.ToUnixTimeMilliseconds() }

function Format-Dur($sec) {
  if ($null -eq $sec) { return '?' }
  $s = [math]::Max(0, [int][math]::Round([double]$sec))
  if ($s -ge 3600) { return '{0}h{1:D2}m' -f [int][math]::Floor($s / 3600), [int][math]::Floor(($s % 3600) / 60) }
  return '{0}:{1:D2}' -f [int][math]::Floor($s / 60), [int]($s % 60)
}

function Format-Num($v, $digits = 1) {
  if ($null -eq $v -or "$v" -eq '') { return '-' }
  return ([double]$v).ToString("F$digits", [Globalization.CultureInfo]::InvariantCulture)
}

function Get-Avg($values) {
  $v = @($values | Where-Object { $null -ne $_ })
  if ($v.Count -eq 0) { return $null }
  return ($v | Measure-Object -Average).Average
}

# --- Earlier sweeps -------------------------------------------------------------------------

function Read-PrevSweeps($benchRoot, $currentStamp) {
  $list = @()
  if (-not (Test-Path $benchRoot)) { return $list }
  foreach ($dir in Get-ChildItem $benchRoot -Directory | Sort-Object Name -Descending) {
    if ($dir.Name -eq $currentStamp) { continue }
    $cfgFile = Join-Path $dir.FullName 'configs.csv'
    if (-not (Test-Path $cfgFile)) { continue }
    $flags = 'none'
    $shaders = 'unknown' # sweeps before 2026-11-26 03:00 didn't record it (they ran with shaders on)
    $sweepFile = Join-Path $dir.FullName 'sweep.json'
    if (Test-Path $sweepFile) {
      try {
        $sj = Get-Content $sweepFile -Raw | ConvertFrom-Json
        if ($sj.gcFlags) { $flags = $sj.gcFlags }
        if ($sj.shaders) { $shaders = $sj.shaders }
      } catch { }
    }
    $sceneFile = Join-Path $dir.FullName 'scene_configs.csv'
    $list += [pscustomobject]@{
      Name = $dir.Name; Flags = $flags; Shaders = $shaders
      Configs = @(Import-Csv $cfgFile)
      Scenes = if (Test-Path $sceneFile) { @(Import-Csv $sceneFile) } else { @() }
    }
  }
  return $list
}

# Newest earlier sweep that ran this GC and heap, preferring the same shaders and -GcFlags (shaders
# change FPS far more than anything the bench varies, so they rank first)
function Get-PrevConfig($gc, $gb) {
  $ctx = $script:Dash.Ctx
  $passes = @(@($true, $true), @($true, $false), @($false, $true), @($false, $false))
  foreach ($pass in $passes) {
    foreach ($s in $script:Dash.Prev) {
      if ($pass[0] -and $s.Shaders -ne $ctx.Shaders) { continue }
      if ($pass[1] -and $s.Flags -ne $ctx.GcFlags) { continue }
      $row = $s.Configs | Where-Object { $_.gc -eq $gc -and [int]$_.heapGb -eq $gb } | Select-Object -First 1
      if ($row) {
        $scenes = @{}
        foreach ($r in $s.Scenes | Where-Object { $_.gc -eq $gc -and [int]$_.heapGb -eq $gb }) { $scenes[$r.scene] = $r }
        return [pscustomobject]@{ Sweep = $s.Name; Flags = $s.Flags; Shaders = $s.Shaders; Row = $row; Scenes = $scenes }
      }
    }
  }
  return $null
}

# --- Lifecycle ------------------------------------------------------------------------------

function Initialize-BenchDashboard($ctx) {
  $plain = $ctx.NoDashboard -or [Console]::IsOutputRedirected
  $script:Dash = @{
    Ctx = $ctx; Plain = $plain; G = (New-Glyphs); StartMs = (Get-NowMs)
    Events = New-Object System.Collections.ArrayList
    Done = @{}; Cur = $null; Prev = @(Read-PrevSweeps $ctx.BenchRoot $ctx.Stamp)
    LastPlainMs = 0; LastSize = ''; Lines = 0; OldEncoding = $null; Status = @{}
    SysFreeGb = $null
  }
  foreach ($run in $ctx.Plan) { $script:Dash.Status[$run.Label] = 'pending' }
  if (-not $plain) {
    $script:Dash.OldEncoding = [Console]::OutputEncoding
    try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false } catch { }
    try { [Console]::CursorVisible = $false } catch { }
    $script:Dash.Ansi = Enable-Vt
    [Console]::Clear()
  }
  $prevCount = $script:Dash.Prev.Count
  Add-BenchEvent "Sweep started: $($ctx.Plan.Count) runs, GC flags $($ctx.GcFlags). $prevCount earlier sweep(s) for comparison."
}

function Close-BenchDashboard {
  $D = $script:Dash
  if (-not $D) { return }
  if (-not $D.Plain) {
    Show-Dashboard
    try { [Console]::SetCursorPosition(0, [math]::Min($D.Lines, [Console]::BufferHeight - 1)) } catch { }
    try { [Console]::CursorVisible = $true } catch { }
    if ($D.OldEncoding) { try { [Console]::OutputEncoding = $D.OldEncoding } catch { } }
    [Console]::ResetColor()
    Write-Host ''
  }
  # Final summary: every finished run, then the full event log
  Write-Host 'Runs:' -ForegroundColor Cyan
  foreach ($run in $D.Ctx.Plan) {
    $dr = $D.Done[$run.Label]
    if (-not $dr) {
      $what = if ($D.Cur -and $D.Cur.Label -eq $run.Label) { 'interrupted' } else { 'not run' }
      Write-Host ("  {0,-16} {1}" -f $run.Label, $what) -ForegroundColor DarkGray
      continue
    }
    $color = if ($dr.Status -eq 'ok') { 'Gray' } else { 'Red' }
    Write-Host ("  {0,-16} {1,-8} {2,7}  {3,6} FPS  1% {4,5}  TPS {5,6}  MSPT {6,6}  world {7}" -f $run.Label, $dr.Status,
      (Format-Dur $dr.DurationSec), (Format-Num $dr.Fps), (Format-Num $dr.Low1), (Format-Num $dr.Tps 2), (Format-Num $dr.Mspt 2),
      (Format-Dur $dr.ToWorldSec)) -ForegroundColor $color
  }
  Write-Host "Event log: $(Join-Path $D.Ctx.ResultsDir 'bench.log')" -ForegroundColor DarkGray
}

function Add-BenchEvent($text, $level = 'info') {
  $D = $script:Dash
  $time = Get-Date -Format 'HH:mm:ss'
  if ($D) {
    [void]$D.Events.Add([pscustomobject]@{ Time = $time; Text = $text; Level = $level })
    try { Add-Content -LiteralPath (Join-Path $D.Ctx.ResultsDir 'bench.log') -Value "$time [$level] $text" -Encoding UTF8 } catch { }
  }
  if (-not $D -or $D.Plain) {
    $color = switch ($level) { 'warn' { 'Yellow' } 'error' { 'Red' } 'ok' { 'Green' } default { 'Cyan' } }
    Write-Host "[bench] $time $text" -ForegroundColor $color
  }
}

function Start-DashRun($index, $run) {
  $D = $script:Dash
  $D.Status[$run.Label] = 'running'
  $D.Cur = @{
    Index = $index; Label = $run.Label; Gc = $run.Gc; Gb = $run.Gb; Repeat = $run.Repeat
    LaunchMs = (Get-NowMs); GamePid = $null; JvmStartMs = $null; Phase = 'launching'
    St = $null; StMs = 0; FpsHist = New-Object System.Collections.ArrayList; MsptHist = New-Object System.Collections.ArrayList
    LastStTime = 0; StWrite = $null; Heap = $null; HeapMs = 0; HeapAtMs = 0; Jcmd = $null; ProcMs = 0; Cpu = $null; CpuSample = $null; RamGb = $null
    Prev = (Get-PrevConfig $run.Gc $run.Gb); Seen = @{}; LogLine = $null; ExitStartMs = $null
    LogFiles = @(); LogPos = @{}; LogRest = @{}; LogLines = New-Object System.Collections.ArrayList
  }
  Add-BenchEvent "[$index/$($D.Ctx.Plan.Count)] $($run.Label) launching"
}

function Set-DashPhase($phase) {
  $c = $script:Dash.Cur
  if (-not $c) { return }
  if ($phase -eq 'exiting' -and -not $c.ExitStartMs) { $c.ExitStartMs = Get-NowMs }
  $c.Phase = $phase
}

function Complete-DashRun($meta, $resultPath) {
  $D = $script:Dash
  $c = $D.Cur
  $endMs = Get-NowMs
  $dr = [pscustomobject]@{ Status = $meta.status; DurationSec = ($endMs - $c.LaunchMs) / 1000; Fps = $null; Low1 = $null
    Tps = $null; Mspt = $null; ToWorldSec = $null; ExitSec = $null; LoadSec = $null }
  if ($resultPath -and (Test-Path $resultPath)) {
    try {
      $r = Get-Content $resultPath -Raw | ConvertFrom-Json
      $dr.Fps = $r.client.avgFps; $dr.Low1 = $r.client.low1Fps; $dr.Tps = $r.server.tps; $dr.Mspt = $r.server.avg
      if ($r.marks.worldReady) { $dr.LoadSec = ($r.marks.worldReady - $c.LaunchMs) / 1000 }
      if ($r.marks.worldReady -and $c.JvmStartMs) { $dr.ToWorldSec = ($r.marks.worldReady - $c.JvmStartMs) / 1000 }
      if ($r.marks.measureEnd) { $dr.ExitSec = ($endMs - $r.marks.measureEnd) / 1000 }
    } catch { }
  }
  $D.Done[$c.Label] = $dr
  $D.Status[$c.Label] = $meta.status
  if ($meta.status -eq 'ok') {
    $msg = "$($c.Label) ok in $(Format-Dur $dr.DurationSec): $(Format-Num $dr.Fps) FPS (1% $(Format-Num $dr.Low1)), TPS $(Format-Num $dr.Tps 2), MSPT $(Format-Num $dr.Mspt 2)"
    if ($c.Prev) {
      $pf = [double]$c.Prev.Row.avgFps; $pt = [double]$c.Prev.Row.tps
      if ($null -ne $dr.Fps -and $null -ne $dr.Tps) {
        $msg += " | vs $($c.Prev.Sweep): FPS {0:+0.0;-0.0}, TPS {1:+0.00;-0.00}" -f ($dr.Fps - $pf), ($dr.Tps - $pt)
      }
    }
    Add-BenchEvent $msg 'ok'
  } else {
    Add-BenchEvent "$($c.Label) ended with status '$($meta.status)'" 'error'
  }
  $c.Phase = 'finished'
}

# --- Polling --------------------------------------------------------------------------------

# jcmd runs in the background: Start-Jcmd launches it, Receive-Jcmd picks up the output on a later
# frame. A synchronous call took 0.2-0.4 s and made the dashboard stutter.
function Start-Jcmd($c) {
  $jcmd = $script:Dash.Ctx.JcmdPath
  if (-not $jcmd -or -not (Test-Path $jcmd)) { return }
  try {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $jcmd
    $psi.Arguments = "$($c.GamePid) GC.heap_info"
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    $proc = [System.Diagnostics.Process]::Start($psi)
    $c.Jcmd = @{ Proc = $proc; Out = $proc.StandardOutput.ReadToEndAsync(); Err = $proc.StandardError.ReadToEndAsync(); Started = (Get-NowMs) }
  } catch { $c.Jcmd = $null }
}

function Receive-Jcmd($c) {
  $j = $c.Jcmd
  if (-not $j) { return }
  if ($j.Proc.HasExited -and $j.Out.IsCompleted) {
    $h = ConvertFrom-HeapInfo $j.Out.Result
    if ($h) { $c.Heap = $h; $c.HeapAtMs = Get-NowMs }
    $c.Jcmd = $null
  } elseif ((Get-NowMs) - $j.Started -gt 10000) {
    try { $j.Proc.Kill() } catch { }
    $c.Jcmd = $null
  }
}

# G1: "garbage-first heap   total 10485760K, used 6234567K ..." / "region size 32768K, 37 young (1212416K), 3 survivors"
# ZGC: "ZHeap           used 6146M, capacity 10240M, max capacity 10240M"
function ConvertFrom-HeapInfo($text) {
  if (-not $text) { return $null }
  $h = @{ UsedGb = $null; TotalGb = $null; YoungGb = $null }
  if ($text -match 'total (\d+)K, used (\d+)K') {
    $h.TotalGb = [double]$Matches[1] / 1MB; $h.UsedGb = [double]$Matches[2] / 1MB
    if ($text -match 'region size (\d+)K, (\d+) young') { $h.YoungGb = [double]$Matches[1] * [double]$Matches[2] / 1MB }
  } elseif ($text -match 'used (\d+)M, capacity (\d+)M') {
    $h.UsedGb = [double]$Matches[1] / 1KB; $h.TotalGb = [double]$Matches[2] / 1KB
  } else { return $null }
  return $h
}

function Read-LogTail($path) {
  if (-not (Test-Path $path)) { return $null }
  try {
    $fs = [IO.File]::Open($path, 'Open', 'Read', 'ReadWrite')
    try {
      $len = $fs.Length
      $fs.Seek([math]::Max(0, $len - 4096), 'Begin') | Out-Null
      $buf = New-Object byte[] ([math]::Min(4096, $len))
      $n = $fs.Read($buf, 0, $buf.Length)
    } finally { $fs.Close() }
    $lines = [Text.Encoding]::UTF8.GetString($buf, 0, $n) -split "`r?`n" | Where-Object { $_.Trim() }
    $last = $lines | Select-Object -Last 1
    if ($last -match '\]\s*:?\s*(.+)$') { return $Matches[1].Trim() }
    return $last
  } catch { return $null }
}

# The files the launcher's output goes to (run-bench.ps1 redirects Prism's stdout and stderr)
function Set-DashLogFiles($files) {
  $c = $script:Dash.Cur
  if ($c) { $c.LogFiles = @($files) }
}

# Appends the lines written to the log files since the last poll to $c.LogLines, in the order they
# were seen (polls are -RefreshMs apart, so lines from two files written in the same poll may interleave
# loosely). Keeps the newest 50; the LOG section shows the last 5.
function Update-DashLog($c) {
  foreach ($f in $c.LogFiles) {
    if (-not (Test-Path -LiteralPath $f)) { continue }
    try {
      $fs = [IO.File]::Open($f, 'Open', 'Read', 'ReadWrite')
      try {
        $len = $fs.Length
        $pos = if ($c.LogPos.ContainsKey($f)) { [long]$c.LogPos[$f] } else { [long]0 }
        if ($len -lt $pos) { $pos = [long]0 } # truncated or replaced
        if ($len - $pos -gt 65536) { $pos = $len - 65536; $c.LogRest[$f] = '' }
        if ($len -eq $pos) { continue }
        [void]$fs.Seek($pos, 'Begin')
        $buf = New-Object byte[] ([int]($len - $pos))
        $n = $fs.Read($buf, 0, $buf.Length)
        $c.LogPos[$f] = $pos + $n
      } finally { $fs.Close() }
      $text = "$($c.LogRest[$f])" + [Text.Encoding]::UTF8.GetString($buf, 0, $n)
      $parts = $text -split "`r?`n"
      $c.LogRest[$f] = $parts[-1] # unfinished last line: completed on a later poll
      for ($i = 0; $i -lt $parts.Count - 1; $i++) {
        $line = $parts[$i].TrimEnd()
        if ($line) { [void]$c.LogLines.Add(($line -replace "`t", '  ')) }
      }
      while ($c.LogLines.Count -gt 50) { $c.LogLines.RemoveAt(0) }
    } catch { }
  }
}

function Get-PhaseOf($st) {
  switch ($st.state) {
    'tour' { return 'tour' }
    'warmup' { return 'warmup' }
    'done' { return 'exiting' }
  }
  if ($st.marks.worldReady) { return 'joining' }
  if ($st.marks.loadDone) { return 'world loading' }
  return 'loading'
}

function Update-Dashboard($game) {
  $D = $script:Dash
  $c = $D.Cur
  $now = Get-NowMs
  if ($c -and $c.Phase -notin 'finished', 'cooldown') {
    if ($game -and -not $c.GamePid) {
      $c.GamePid = [int]$game.ProcessId
      $c.JvmStartMs = ([DateTimeOffset]$game.CreationDate).ToUnixTimeMilliseconds()
      if ($c.Phase -eq 'launching') { $c.Phase = 'loading' }
    }
    # Live status from the game
    $stInfo = Get-Item -LiteralPath $D.Ctx.StatusFile -ErrorAction SilentlyContinue
    if ($stInfo -and $stInfo.LastWriteTimeUtc -ne $c.StWrite) {
      try {
        $st = Get-Content $D.Ctx.StatusFile -Raw -ErrorAction Stop | ConvertFrom-Json
        $c.StWrite = $stInfo.LastWriteTimeUtc
        if ($st.label -eq $c.Label -and $st.time -ne $c.LastStTime) {
          $c.St = $st; $c.StMs = $now; $c.LastStTime = $st.time
          if ($null -ne $st.live.fps) { [void]$c.FpsHist.Add([double]$st.live.fps) }
          if ($st.server -and $null -ne $st.server.msptAvg) { [void]$c.MsptHist.Add([double]$st.server.msptAvg) }
          foreach ($h in $c.FpsHist, $c.MsptHist) { while ($h.Count -gt 120) { $h.RemoveAt(0) } }
        }
      } catch { } # being rewritten right now: keep the previous one
    }
    $st = $c.St
    if ($c.Phase -ne 'exiting' -and $st) { $c.Phase = Get-PhaseOf $st }
    if (-not $st -and $c.GamePid) { $c.LogLine = Read-LogTail $D.Ctx.LatestLog }
    Update-DashLog $c
    # Milestone events
    if ($st) {
      $marks = @(@('loadDone', 'title screen'), @('worldReady', 'world ready'), @('measureStart', 'warmup done, tour started'))
      foreach ($m in $marks) {
        $v = $st.marks.($m[0])
        if ($v -and -not $c.Seen[$m[0]]) {
          $c.Seen[$m[0]] = $true
          $txt = "$($c.Label) $($m[1]) after $(Format-Dur (($v - $c.LaunchMs) / 1000))"
          if ($m[0] -eq 'worldReady' -and $c.Prev -and $c.Prev.Row.toWorldSec -and $c.JvmStartMs) {
            $txt += " (JVM start to world $(Format-Dur (($v - $c.JvmStartMs) / 1000)), prev $(Format-Dur ([double]$c.Prev.Row.toWorldSec)))"
          }
          Add-BenchEvent $txt
        }
      }
      if ($st.state -eq 'tour' -and $null -ne $st.sceneIdx) {
        $key = "scene$($st.sceneIdx)"
        if (-not $c.Seen[$key]) {
          $c.Seen[$key] = $true
          $name = $st.scenes[[int]$st.sceneIdx].name
          Add-BenchEvent "$($c.Label) scene $([int]$st.sceneIdx + 1)/$($st.scenes.Count): $name"
        }
      }
      if ($st.server -and $null -ne $st.server.msptMax -and [double]$st.server.msptMax -gt 1000 -and $c.Phase -eq 'tour') {
        Add-BenchEvent "$($c.Label) tick spike: $(Format-Num $st.server.msptMax 0) ms" 'warn'
      }
    }
    # Warnings: stuck loading, status gone quiet
    if ($c.GamePid -and -not $st -and -not $c.Seen.noStatus -and ($now - $c.JvmStartMs) -gt 240000) {
      $c.Seen.noStatus = $true
      Add-BenchEvent "$($c.Label): no status from the game after 4 min (stuck loading? check latest.log)" 'warn'
    }
    if ($st -and $c.Phase -in 'warmup', 'tour' -and ($now - $c.StMs) -gt 30000 -and -not $c.Seen.stale) {
      $c.Seen.stale = $true
      Add-BenchEvent "$($c.Label): status not updated for 30 s (game frozen?)" 'warn'
    }
    # JVM numbers
    if ($c.GamePid -and ($now - $c.ProcMs) -ge 2000) {
      $c.ProcMs = $now
      try {
        $p = Get-Process -Id $c.GamePid -ErrorAction Stop
        $sample = @{ Cpu = $p.TotalProcessorTime.TotalMilliseconds; Ms = $now }
        if ($c.CpuSample -and $now -gt $c.CpuSample.Ms) {
          $c.Cpu = ($sample.Cpu - $c.CpuSample.Cpu) / ($now - $c.CpuSample.Ms) / [Environment]::ProcessorCount * 100
        }
        $c.CpuSample = $sample
        $c.RamGb = $p.WorkingSet64 / 1GB
      } catch { }
    }
    if ($c.GamePid) {
      Receive-Jcmd $c
      $interval = if ($c.Phase -eq 'tour') { 30000 } else { 5000 }
      if (-not $c.Jcmd -and $c.Phase -ne 'exiting' -and ($now - $c.HeapMs) -ge $interval) {
        $c.HeapMs = $now
        Start-Jcmd $c
      }
    }
  }
  if (-not $D.SysMs -or ($now - $D.SysMs) -ge 5000) {
    $D.SysMs = $now
    try { $D.SysFreeGb = [double](Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB } catch { }
  }
  Show-Dashboard
}

# --- Estimates ------------------------------------------------------------------------------

function Get-Estimates {
  $D = $script:Dash
  $ctx = $D.Ctx
  $c = $D.Cur
  $now = Get-NowMs
  $ok = @($D.Done.Values | Where-Object { $_.Status -eq 'ok' })
  $expLoad = Get-Avg ($ok | ForEach-Object { $_.LoadSec })
  if ($null -eq $expLoad -and $c -and $c.Prev -and $c.Prev.Row.toWorldSec) { $expLoad = [double]$c.Prev.Row.toWorldSec + 5 }
  if ($null -eq $expLoad) { $expLoad = 150 }
  $expExit = Get-Avg ($ok | ForEach-Object { $_.ExitSec })
  if ($null -eq $expExit) { $expExit = 25 }
  $runSec = Get-Avg ($ok | ForEach-Object { $_.DurationSec })
  if ($null -eq $runSec) { $runSec = $expLoad + 10 + $ctx.WarmupSec + $ctx.MeasureSec + $expExit }

  $curElapsed = 0; $curLeft = 0
  if ($c -and $c.Phase -ne 'finished' -and $c.Phase -ne 'cooldown') {
    $curElapsed = ($now - $c.LaunchMs) / 1000
    $st = $c.St
    switch ($c.Phase) {
      'tour' { $curLeft = ($st.measureEnd - $now) / 1000 + $expExit }
      'warmup' { $curLeft = ($st.warmupEnd - $now) / 1000 + $ctx.MeasureSec + $expExit }
      'joining' { $curLeft = 5 + $ctx.WarmupSec + $ctx.MeasureSec + $expExit }
      'exiting' {
        $since = if ($c.ExitStartMs) { ($now - $c.ExitStartMs) / 1000 } else { 0 }
        $curLeft = [math]::Max(5.0, $expExit - $since)
      }
      default { $curLeft = [math]::Max(10.0, $expLoad - $curElapsed) + 5 + $ctx.WarmupSec + $ctx.MeasureSec + $expExit }
    }
    $curLeft = [math]::Max(0.0, $curLeft)
  }
  $doneCount = $D.Done.Count
  $running = if ($c -and $c.Phase -notin 'finished', 'cooldown') { 1 } else { 0 }
  $remainingRuns = $ctx.Plan.Count - $doneCount - $running
  $sweepLeft = $curLeft + $remainingRuns * ($runSec + $ctx.CooldownSec)
  if ($running -and $remainingRuns -gt 0) { $sweepLeft += $ctx.CooldownSec }
  $total = ($now - $D.StartMs) / 1000 + $sweepLeft
  $frac = if ($total -gt 0) { ($now - $D.StartMs) / 1000 / $total } else { 0 }
  return @{ CurElapsed = $curElapsed; CurLeft = $curLeft; SweepLeft = $sweepLeft; SweepFrac = $frac; RunSec = $runSec
    DoneAt = (Get-Date).AddSeconds($sweepLeft) }
}

# --- Rendering ------------------------------------------------------------------------------
# A line is an array of segments (Seg: text T, color C). Show-Dashboard draws them in place from row 0,
# padded to the window width, dropping low-priority sections when the window is too short.

function Seg($text, $color = 'Gray') { [pscustomobject]@{ T = "$text"; C = $color } }

function Get-Bar($frac, $width) {
  $G = $script:Dash.G
  # Double literals: with an int first argument PowerShell picks Math.Max(int, int) and rounds
  $f = [math]::Min(1.0, [math]::Max(0.0, [double]$frac))
  $n = [int][math]::Round($f * $width)
  return ($G.Full * $n) + ($G.Empty * ($width - $n))
}

function Get-Spark($values, $width) {
  $G = $script:Dash.G
  $v = @($values | Select-Object -Last $width)
  if ($v.Count -eq 0) { return '' }
  $min = ($v | Measure-Object -Minimum).Minimum
  $max = ($v | Measure-Object -Maximum).Maximum
  $levels = $G.Spark.Count
  $sb = New-Object System.Text.StringBuilder
  foreach ($x in $v) {
    $i = if ($max -gt $min) { [int][math]::Floor(($x - $min) / ($max - $min) * ($levels - 1)) } else { [int](($levels - 1) / 2) }
    [void]$sb.Append($G.Spark[$i])
  }
  return $sb.ToString()
}

function Get-DeltaSeg($cur, $prev, $higherBetter, $digits, $label) {
  if ($null -eq $cur -or $null -eq $prev -or "$prev" -eq '') { return Seg '' }
  $d = [double]$cur - [double]$prev
  $rel = if ([double]$prev -ne 0) { [math]::Abs($d / [double]$prev) } else { 0 }
  $color = if ($rel -lt 0.02) { 'Gray' } elseif (($d -gt 0) -eq $higherBetter) { 'Green' } else { 'Red' }
  $fmt = "{0:+0.$('0' * $digits);-0.$('0' * $digits)}"
  return Seg ("$label " + ($fmt -f $d) + '  ') $color
}

function Get-DashSections {
  $D = $script:Dash
  $ctx = $D.Ctx
  $G = $D.G
  $c = $D.Cur
  $E = Get-Estimates
  $W = $D.Width
  $sections = @()

  # Header (priority 100)
  $head = @(
    (Seg ' CURA BENCH ' 'Cyan'), (Seg "$($ctx.Stamp) $($G.Dot) " 'White'),
    (Seg "GC flags $($ctx.GcFlags)$(if ($ctx.ExtraJvmArgs) { ' + extra' }) $($G.Dot) shaders $($ctx.Shaders) $($G.Dot) $($ctx.Cpu) $($G.Dot) $($ctx.RamGb) GB $($G.Dot) " 'DarkGray'),
    (Seg "started $([DateTimeOffset]::FromUnixTimeMilliseconds($D.StartMs).ToLocalTime().ToString('HH:mm')) $($G.Dot) done ~$($E.DoneAt.ToString('HH:mm'))" 'Gray')
  )
  $sections += @{ Prio = 100; Lines = @(, $head) + @(, @(, (Seg (' ' + $G.Rule * ($W - 2)) 'DarkGray'))) }

  # Sweep progress (95)
  $done = $D.Done.Count
  $sweepLine = @((Seg ' SWEEP  ' 'Cyan'), (Seg (Get-Bar $E.SweepFrac 32) 'Cyan'),
    (Seg ("  {0}/{1} runs $($G.Dot) {2} elapsed $($G.Dot) ~{3} left (avg run {4})" -f $done, $ctx.Plan.Count,
      (Format-Dur (((Get-NowMs) - $D.StartMs) / 1000)), (Format-Dur $E.SweepLeft), (Format-Dur $E.RunSec)) 'Gray'))
  $sections += @{ Prio = 95; Lines = @($sweepLine, @(Seg '')) }

  # Grid (60): GC x repeat rows, heap columns
  $grid = @()
  $hdr = @(, (Seg ('{0,-11}' -f '')))
  foreach ($gb in $ctx.SizesGb) { $hdr += Seg ('{0,-16}' -f "$gb GB") 'DarkGray' }
  $hdr += Seg 'cell = avg FPS / TPS' 'DarkGray'
  $grid += , $hdr
  foreach ($gc in $ctx.Gcs) {
    for ($r = 1; $r -le $ctx.Repeats; $r++) {
      $row = @(, (Seg ('   {0,-4} r{1}  ' -f $(if ($r -eq 1) { $gc } else { '' }), $r) 'Gray'))
      foreach ($gb in $ctx.SizesGb) {
        $run = $ctx.Plan | Where-Object { $_.Gc -eq $gc -and $_.Gb -eq $gb -and $_.Repeat -eq $r } | Select-Object -First 1
        $status = if ($run) { $D.Status[$run.Label] } else { 'pending' }
        $dr = if ($run) { $D.Done[$run.Label] } else { $null }
        switch ($status) {
          'ok' { $row += Seg ('{0,-16}' -f "$($G.Ok) $(Format-Num $dr.Fps)/$(Format-Num $dr.Tps 2)") 'Green' }
          'running' { $row += Seg ('{0,-16}' -f "$($G.Run) $($c.Phase)") 'Yellow' }
          'pending' { $row += Seg ('{0,-16}' -f $G.Dot) 'DarkGray' }
          default { $row += Seg ('{0,-16}' -f "$($G.Fail) $status") 'Red' }
        }
      }
      $grid += , $row
    }
  }
  $grid += , @(, (Seg ''))
  $sections += @{ Prio = 60; Lines = $grid }

  # Current run (90)
  if ($c -and $c.Phase -notin 'finished', 'cooldown') {
    $st = $c.St
    $cur = @()
    $title = @((Seg ' CURRENT  ' 'Cyan'), (Seg "$($c.Label)" 'White'), (Seg "  [$($c.Index)/$($ctx.Plan.Count)]  $($c.Gc) $($c.Gb) GB" 'Gray'))
    $right = "run $(Format-Dur $E.CurElapsed) / ~$(Format-Dur ($E.CurElapsed + $E.CurLeft))"
    $used = ($title | ForEach-Object { $_.T.Length } | Measure-Object -Sum).Sum
    $title += Seg ((' ' * [math]::Max(2, $W - $used - $right.Length - 1)) + $right) 'Gray'
    $cur += , $title
    # Phase timeline: launch, title screen, world, tour start, tour end, exit
    $t = { param($ms) if ($ms) { Format-Dur (($ms - $c.LaunchMs) / 1000) } else { $null } }
    $marks = if ($st) { $st.marks } else { $null }
    $steps = @(
      @('launch', $c.JvmStartMs, ($c.Phase -eq 'launching')),
      @('menu', $(if ($marks) { $marks.loadDone }), ($c.Phase -eq 'loading')),
      @('world', $(if ($marks) { $marks.worldReady }), ($c.Phase -in 'world loading', 'joining')),
      @('warmup', $(if ($marks) { $marks.measureStart }), ($c.Phase -eq 'warmup')),
      @('tour', $(if ($marks) { $marks.measureEnd }), ($c.Phase -eq 'tour')),
      @('exit', $null, ($c.Phase -eq 'exiting'))
    )
    $tl = @(, (Seg '   '))
    foreach ($s in $steps) {
      $time = & $t $s[1]
      if ($time) { $tl += Seg "$($G.Ok) $($s[0]) $time" 'Green' }
      elseif ($s[2]) { $tl += Seg "$($G.Run) $($s[0])" 'Yellow' }
      else { $tl += Seg "$($G.Dot) $($s[0])" 'DarkGray' }
      if ($s[0] -ne 'exit') { $tl += Seg " $($G.Rule) " 'DarkGray' }
    }
    $cur += , $tl
    $frac = if (($E.CurElapsed + $E.CurLeft) -gt 0) { $E.CurElapsed / ($E.CurElapsed + $E.CurLeft) } else { 0 }
    $phaseText = $c.Phase
    if ($c.Phase -eq 'warmup' -and $st.warmupEnd) { $phaseText = "warmup, $(Format-Dur (($st.warmupEnd - (Get-NowMs)) / 1000)) left" }
    if ($c.Phase -eq 'tour' -and $st.measureEnd) { $phaseText = "tour, $(Format-Dur (($st.measureEnd - (Get-NowMs)) / 1000)) left" }
    $cur += , @((Seg '   '), (Seg (Get-Bar $frac 52) 'Yellow'), (Seg (" {0,3:N0}%  {1}" -f ($frac * 100), $phaseText) 'Gray'))
    if (-not $st -and $c.LogLine) {
      $cur += , @((Seg '   log: ' 'DarkGray'), (Seg $c.LogLine 'DarkGray'))
    }
    # Live line
    $live = @(, (Seg '   LIVE  ' 'Cyan'))
    if ($st) {
      $age = ((Get-NowMs) - $c.StMs) / 1000
      $live += Seg ("FPS {0} (slowest frame {1} ms, {2} over 50 ms)" -f (Format-Num $st.live.fps), (Format-Num $st.live.maxFrameMs 0), $st.live.over50) 'White'
      if ($st.server) {
        $live += Seg ("  $($G.Dot)  MSPT {0} avg / {1} max  $($G.Dot)  TPS {2}" -f (Format-Num $st.server.msptAvg 1), (Format-Num $st.server.msptMax 0), (Format-Num $st.server.tps 1)) 'White'
      }
      if ($age -gt 15) { $live += Seg "  (stale $(Format-Dur $age))" 'Yellow' }
    } else {
      $live += Seg 'waiting for the game (status.json appears once KubeJS client scripts run)' 'DarkGray'
    }
    $cur += , $live
    $cur += , @(, (Seg ''))
    $sections += @{ Prio = 90; Lines = $cur }

    # Scenes (80)
    $sc = @()
    $sc += , @(, (Seg ('   {0,-2}{1,-18}{2,-12}{3,7}{4,8}{5,6}{6,9}{7,9}   {8}' -f '', 'Scene', 'Time', 'FPS', 'max ms', '>50', 'MSPT', 'MSPT max', "vs prev $(if ($c.Prev) { "($($c.Prev.Sweep), $($c.Prev.Flags))" } else { '(none)' })") 'DarkGray'))
    if ($st -and $st.scenes -and $st.scenes.Count -gt 0) {
      for ($i = 0; $i -lt $st.scenes.Count; $i++) {
        $s = $st.scenes[$i]
        $isCur = ($null -ne $st.sceneIdx -and [int]$st.sceneIdx -eq $i -and $c.Phase -eq 'tour')
        $mark = if ($s.end -and -not $isCur) { $G.Ok } elseif ($isCur) { $G.Run } else { $G.Dot }
        $color = if ($isCur) { 'Yellow' } elseif ($s.end) { 'Gray' } else { 'DarkGray' }
        $seg = $ctx.MeasureSec / [math]::Max(1, $st.scenes.Count)
        $time = ''
        if ($s.start -and $s.end) { $time = Format-Dur (($s.end - $s.start) / 1000) }
        elseif ($s.start) { $time = "$(Format-Dur (((Get-NowMs) - $s.start) / 1000))/$(Format-Dur $seg)" }
        $name = if ($s.name.Length -gt 17) { $s.name.Substring(0, 17) } else { $s.name }
        $has = $s.frames -gt 0
        $row = @(, (Seg ('   {0,-2}{1,-18}{2,-12}{3,7}{4,8}{5,6}{6,9}{7,9}   ' -f $mark, $name, $time,
          $(if ($has) { Format-Num $s.fps } else { '' }), $(if ($has) { Format-Num $s.maxFrameMs 0 } else { '' }),
          $(if ($has) { $s.over50 } else { '' }), $(if ($s.ticks -gt 0) { Format-Num $s.msptAvg 1 } else { '' }),
          $(if ($s.ticks -gt 0) { Format-Num $s.msptMax 0 } else { '' })) $color))
        $p = if ($c.Prev) { $c.Prev.Scenes[$s.name] } else { $null }
        if ($p -and $s.frames -gt 0) {
          $row += Get-DeltaSeg $s.fps $p.avgFps $true 1 'FPS'
          $row += Get-DeltaSeg $s.msptAvg $p.msptAvg $false 1 'MSPT'
        }
        $sc += , $row
      }
    } else {
      $hint = if ($c.Phase -eq 'warmup') { 'scenes start with the tour' } else { 'no scenes yet' }
      if ($c.Prev -and $c.Prev.Scenes.Count) { $hint += " (prev: $(@($c.Prev.Scenes.Keys) -join ', '))" }
      $sc += , @(, (Seg "   $hint" 'DarkGray'))
    }
    $sc += , @(, (Seg ''))
    $sections += @{ Prio = 80; Lines = $sc }

    # Sparklines (50)
    if ($c.FpsHist.Count -gt 1) {
      $sw = [math]::Max(10, [math]::Min(40, [int](($W - 40) / 2)))
      $sp = @((Seg '   FPS  ' 'DarkGray'), (Seg (Get-Spark $c.FpsHist $sw) 'Cyan'), (Seg '   MSPT ' 'DarkGray'), (Seg (Get-Spark $c.MsptHist $sw) 'Magenta'),
        (Seg '   (one sample per status update, this run)' 'DarkGray'))
      $sections += @{ Prio = 50; Lines = @($sp, @(Seg '')) }
    }

    # JVM (85)
    $jvm = @(, (Seg ' JVM   ' 'Cyan'))
    if ($c.Heap) {
      $hf = if ($c.Heap.TotalGb) { $c.Heap.UsedGb / $c.Heap.TotalGb } else { 0 }
      $jvm += Seg ("heap {0}/{1} GB " -f (Format-Num $c.Heap.UsedGb), (Format-Num $c.Heap.TotalGb)) 'White'
      $jvm += Seg (Get-Bar $hf 12) 'Magenta'
      if ($null -ne $c.Heap.YoungGb) { $jvm += Seg (" young {0} $($G.Dot) old {1} GB" -f (Format-Num $c.Heap.YoungGb), (Format-Num ($c.Heap.UsedGb - $c.Heap.YoungGb))) 'Gray' }
      $age = ((Get-NowMs) - $c.HeapAtMs) / 1000
      if ($age -gt 10) { $jvm += Seg " ($(Format-Dur $age) ago)" 'DarkGray' }
    } else { $jvm += Seg 'heap -' 'DarkGray' }
    if ($null -ne $c.Cpu) { $jvm += Seg ("  $($G.Dot)  CPU {0:N0}% ({1:N1} cores)" -f $c.Cpu, ($c.Cpu / 100 * [Environment]::ProcessorCount)) 'White' }
    if ($null -ne $c.RamGb) { $jvm += Seg ("  $($G.Dot)  RAM used {0} GB" -f (Format-Num $c.RamGb)) 'White' }
    if ($null -ne $D.SysFreeGb) {
      $freeColor = if ($D.SysFreeGb -lt 2) { 'Red' } else { 'Gray' }
      $jvm += Seg ("  $($G.Dot)  system free {0} GB" -f (Format-Num $D.SysFreeGb)) $freeColor
    }
    $sections += @{ Prio = 85; Lines = @(, $jvm) }
  } else {
    $label = if ($c -and $c.Phase -eq 'cooldown') { "cooldown before the next run" } else { 'no run active' }
    $sections += @{ Prio = 90; Lines = @(@((Seg ' CURRENT  ' 'Cyan'), (Seg $label 'DarkGray')), @(, (Seg ''))) }
  }

  # Best / previous (70)
  $bp = @(, (Seg ' BEST  ' 'Cyan'))
  $okRuns = @($D.Done.GetEnumerator() | Where-Object { $_.Value.Status -eq 'ok' })
  if ($okRuns.Count) {
    $bt = $okRuns | Sort-Object { [double]$_.Value.Tps } -Descending | Select-Object -First 1
    $bf = $okRuns | Sort-Object { [double]$_.Value.Fps } -Descending | Select-Object -First 1
    $bp += Seg ("this sweep: TPS {0} ({1}) $($G.Dot) FPS {2} ({3})" -f (Format-Num $bt.Value.Tps 2), $bt.Key, (Format-Num $bf.Value.Fps), $bf.Key) 'White'
  } else { $bp += Seg 'this sweep: nothing finished yet' 'DarkGray' }
  $prevSweep = $D.Prev | Where-Object { $_.Flags -eq $ctx.GcFlags } | Select-Object -First 1
  if (-not $prevSweep) { $prevSweep = $D.Prev | Select-Object -First 1 }
  if ($prevSweep) {
    $pb = $prevSweep.Configs | Sort-Object { [double]$_.tps } -Descending | Select-Object -First 1
    $bp += Seg ("    prev {0} ({1}): TPS {2} ({3} {4} GB)" -f $prevSweep.Name, $prevSweep.Flags, (Format-Num $pb.tps 2), $pb.gc, $pb.heapGb) 'Gray'
  }
  $bpLines = @(, $bp)
  if ($c -and $c.Prev -and $c.Phase -notin 'finished', 'cooldown') {
    $r = $c.Prev.Row
    $bpLines += , @((Seg ' PREV  ' 'Cyan'), (Seg ("$($c.Gc) $($c.Gb) GB in $($c.Prev.Sweep) ($($c.Prev.Flags)): {0} FPS $($G.Dot) 1% {1} $($G.Dot) TPS {2} $($G.Dot) MSPT {3} $($G.Dot) max pause {4} ms" -f
      (Format-Num $r.avgFps), (Format-Num $r.low1Fps), (Format-Num $r.tps 2), (Format-Num $r.msptAvg 1), (Format-Num $r.gcPauseMaxMs 0)) 'Gray'))
    if ($c.Prev.Shaders -ne $ctx.Shaders) {
      # FPS deltas against a sweep with other shader settings mostly measure the shaders
      $bpLines[-1] += Seg "  (shaders there: $($c.Prev.Shaders))" 'Yellow'
    }
  }
  $bpLines += , @(, (Seg ''))
  $sections += @{ Prio = 70; Lines = $bpLines }

  # Launcher log (65, above the grid): the last 5 lines Prism printed for this run
  if ($c -and $c.LogFiles.Count -and $c.Phase -notin 'finished', 'cooldown') {
    $lg = @(, @((Seg ' LOG   ' 'Cyan'), (Seg "launcher output, last 5 lines ($(Split-Path $c.LogFiles[0] -Leaf) in the run folder)" 'DarkGray')))
    $last = @($c.LogLines | Select-Object -Last 5)
    if ($last.Count -eq 0) { $lg += , @(, (Seg '   (nothing yet)' 'DarkGray')) }
    foreach ($l in $last) {
      $color = if ($l -match '(?i)\b(error|exception|fatal|crash)') { 'Red' } elseif ($l -match '(?i)\bwarn') { 'Yellow' } else { 'DarkGray' }
      $lg += , @(, (Seg "   $l" $color))
    }
    for ($k = $last.Count; $k -lt 5 -and $last.Count -gt 0; $k++) { $lg += , @(, (Seg '')) }
    $lg += , @(, (Seg ''))
    $sections += @{ Prio = 65; Lines = $lg }
  }

  # Events (40): as many as fit, newest last
  $sections += @{ Prio = 40; Events = $true; Lines = @(, @(, (Seg ' EVENTS' 'Cyan'))) }
  return $sections
}

# The frame as lines of segments, fitted to $W x $H
function Get-DashFrame($W, $H) {
  $D = $script:Dash
  $D.Width = $W
  $sections = Get-DashSections
  # Drop the lowest-priority sections until the rest fits (events need at least 3 lines)
  $fixed = { param($list) ($list | Where-Object { -not $_.Events } | ForEach-Object { $_.Lines.Count } | Measure-Object -Sum).Sum }
  $keep = @($sections)
  while ((& $fixed $keep) + 3 -gt $H -and $keep.Count -gt 1) {
    $low = $keep | Where-Object { -not $_.Events } | Sort-Object { $_.Prio } | Select-Object -First 1
    $keep = @($keep | Where-Object { -not [object]::ReferenceEquals($_, $low) })
  }
  $lines = @()
  foreach ($s in $keep) {
    if ($s.Events) {
      $room = $H - (& $fixed $keep) - 1
      if ($room -gt 0) {
        $lines += $s.Lines
        foreach ($e in @($D.Events | Select-Object -Last $room)) {
          $color = switch ($e.Level) { 'warn' { 'Yellow' } 'error' { 'Red' } 'ok' { 'Green' } default { 'Gray' } }
          $lines += , @((Seg "   $($e.Time)  " 'DarkGray'), (Seg $e.Text $color))
        }
      }
    } else { $lines += $s.Lines }
  }
  return , @($lines | Select-Object -First $H)
}

function Show-Dashboard {
  $D = $script:Dash
  if (-not $D) { return }
  $now = Get-NowMs
  if ($D.Plain) {
    if ($now - $D.LastPlainMs -lt 30000) { return }
    $D.LastPlainMs = $now
    $E = Get-Estimates
    $c = $D.Cur
    $line = "sweep $($D.Done.Count)/$($D.Ctx.Plan.Count) ~$(Format-Dur $E.SweepLeft) left"
    if ($c -and $c.Phase -notin 'finished', 'cooldown') {
      $line = "$($c.Label) $($c.Phase) $(Format-Dur $E.CurElapsed)/~$(Format-Dur ($E.CurElapsed + $E.CurLeft)) | $line"
      if ($c.St) { $line += " | $(Format-Num $c.St.live.fps) FPS" }
      if ($c.St -and $c.St.server) { $line += ", MSPT $(Format-Num $c.St.server.msptAvg)" }
      if ($c.Heap) { $line += " | heap $(Format-Num $c.Heap.UsedGb)/$(Format-Num $c.Heap.TotalGb) GB" }
    }
    Write-Host "[bench] $(Get-Date -Format 'HH:mm:ss') $line" -ForegroundColor DarkGray
    return
  }
  try {
    $W = [math]::Max(40, [Console]::WindowWidth - 1)
    $H = [math]::Max(10, [Console]::WindowHeight - 1)
  } catch { $W = 119; $H = 40 }
  $size = "${W}x$H"
  if ($size -ne $D.LastSize) { [Console]::Clear(); $D.LastSize = $size }
  $lines = Get-DashFrame $W $H
  $esc = [char]27
  try {
    if ($D.Ansi) {
      $sb = New-Object System.Text.StringBuilder
      [void]$sb.Append("$esc[H")
      foreach ($line in $lines) {
        $left = $W
        foreach ($seg in $line) {
          if ($left -le 0) { break }
          $text = $seg.T
          if ($text.Length -gt $left) { $text = $text.Substring(0, $left) }
          [void]$sb.Append("$esc[$($script:AnsiColor[[string]$seg.C])m").Append($text)
          $left -= $text.Length
        }
        [void]$sb.Append("$esc[0m").Append(' ' * $left).Append("`n")
      }
      for ($i = $lines.Count; $i -lt $D.Lines; $i++) { [void]$sb.Append(' ' * $W).Append("`n") }
      [Console]::Write($sb.ToString())
    } else {
      [Console]::SetCursorPosition(0, 0)
      foreach ($line in $lines) {
        $left = $W
        foreach ($seg in $line) {
          if ($left -le 0) { break }
          $text = $seg.T
          if ($text.Length -gt $left) { $text = $text.Substring(0, $left) }
          [Console]::ForegroundColor = $seg.C
          [Console]::Write($text)
          $left -= $text.Length
        }
        [Console]::Write((' ' * $left) + "`n")
      }
      # Blank out what the previous frame drew below this one
      for ($i = $lines.Count; $i -lt $D.Lines; $i++) { [Console]::Write((' ' * $W) + "`n") }
      [Console]::ResetColor()
    }
    $D.Lines = $lines.Count
  } catch { }
}
