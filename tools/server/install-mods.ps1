# Downloads the mods that CurseForge doesn't allow server packs to include (listed in
# server-mods.txt: file|url|sha512). run.bat calls this before starting the server.
# Mods that are already in mods/ are skipped, so it only downloads on the first start.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-Location -LiteralPath $PSScriptRoot
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$fail = 0
foreach ($line in Get-Content -LiteralPath 'server-mods.txt') {
    if (-not $line.Trim() -or $line.StartsWith('#')) { continue }
    $file, $url, $sha = $line.Trim().Split('|')
    $dest = Join-Path 'mods' $file
    if (Test-Path -LiteralPath $dest) { continue }
    Write-Host "Downloading $file"
    $tmp = "$dest.part"
    try {
        Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $tmp
    } catch {
        Write-Host "  download failed: $url ($($_.Exception.Message))"
        if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force }
        $fail = 1; continue
    }
    if ((Get-FileHash -LiteralPath $tmp -Algorithm SHA512).Hash -ne $sha) {
        Write-Host '  checksum mismatch, file removed'
        Remove-Item -LiteralPath $tmp -Force
        $fail = 1; continue
    }
    Move-Item -LiteralPath $tmp -Destination $dest
}
exit $fail
