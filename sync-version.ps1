# Copies the pack version from pack.toml into Better Compatibility Checker's config.
# All The Tweaks reads it from there for the window title ("Curate v<version>").
# serve.cmd runs this before every packwiz serve, so pack.toml is the only place to bump the version.
$root = $PSScriptRoot
$version = (Select-String -Path "$root\pack.toml" -Pattern '^version\s*=\s*"([^"]*)"').Matches[0].Groups[1].Value
$bcc = "$root\config\bcc-common.toml"
$text = [IO.File]::ReadAllText($bcc)
$new = $text -replace '(?m)^(\s*modpackVersion\s*=\s*)"[^"]*"', "`${1}`"$version`""
if ($new -ne $text) {
    [IO.File]::WriteAllText($bcc, $new)
    Write-Host "Pack version synced to $version"
}
