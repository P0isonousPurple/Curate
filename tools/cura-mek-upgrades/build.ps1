<#
.SYNOPSIS
    Builds the ProjectCura Mekanism upgrade helper mod into pack/mods/.

.DESCRIPTION
    No Gradle: compiles with javac from Prism's Java 21 runtime against the Mekanism and Evolved Mekanism Extras jars of
    the dev instance and Prism's NeoForge libraries, then packs the jar with jar.exe.
    Run `packwiz refresh` in pack/ afterwards.
#>
param(
    [string]$Instance = (Join-Path $env:APPDATA 'PrismLauncher\instances\ProjectCura-Dev'),
    [string]$JavaBin = (Join-Path $env:APPDATA 'PrismLauncher\java\java-runtime-delta\bin')
)
$ErrorActionPreference = 'Stop'

$root    = $PSScriptRoot
$libs    = Join-Path $env:APPDATA 'PrismLauncher\libraries'
$modsDir = Join-Path $Instance 'minecraft\mods'
$outJar  = Join-Path $root '..\..\mods\cura-mek-upgrades-1.1.0.jar'

function Find-One([string]$dir, [string]$filter) {
    $f = Get-ChildItem -Path $dir -Filter $filter -Recurse -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -notmatch 'sources|installer' } |
        Sort-Object FullName | Select-Object -Last 1
    if (-not $f) { throw "Not found: $filter in $dir" }
    $f.FullName
}

$cp = @(
    (Find-One $modsDir 'Mekanism-1.21.1-*.jar'),
    (Find-One $modsDir 'EvolvedMekanismExtras-*.jar'),
    (Find-One (Join-Path $libs 'net\fabricmc\sponge-mixin') 'sponge-mixin-*.jar'),
    (Find-One (Join-Path $libs 'net\neoforged\fancymodloader\loader') 'loader-*.jar'),
    (Find-One (Join-Path $libs 'net\neoforged\neoforge') 'neoforge-*-universal.jar'),
    (Find-One (Join-Path $libs 'net\minecraft\client') 'client-*-srg.jar')
) -join ';'

$classes = Join-Path $root 'out'
if (Test-Path $classes) { Remove-Item -Recurse -Force $classes }
New-Item -ItemType Directory -Force $classes | Out-Null

$sources = Get-ChildItem -Path (Join-Path $root 'src') -Filter *.java -Recurse | ForEach-Object { $_.FullName }
& (Join-Path $JavaBin 'javac.exe') --release 21 -proc:none -nowarn -cp $cp -d $classes @sources
if ($LASTEXITCODE) { throw "javac failed ($LASTEXITCODE)" }

Copy-Item -Recurse -Force (Join-Path $root 'resources\*') $classes
if (Test-Path $outJar) { Remove-Item -Force $outJar }
& (Join-Path $JavaBin 'jar.exe') --create --file $outJar -C $classes .
if ($LASTEXITCODE) { throw "jar failed ($LASTEXITCODE)" }
Remove-Item -Recurse -Force $classes
Write-Host "Built $((Resolve-Path $outJar).Path)"
