@echo off
rem Builds production copies of the pack into build\dist (no dev mods, no packwiz serve).
rem Arguments are passed to build-dist.ps1 (e.g. build-dist.cmd -Side client -Zip). See build-dist.ps1.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-dist.ps1" -CurseForge %*
if errorlevel 1 pause
