@echo off
rem Dev server for the ProjectCura-Dev Prism instance. Keep this window open while testing.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0sync-version.ps1"
"%LOCALAPPDATA%\Programs\packwiz\packwiz.exe" serve
