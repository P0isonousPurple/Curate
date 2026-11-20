@echo off
rem Builds a playable dev instance into build\ProjectCura-Dev. Arguments are passed to setup-dev.ps1
rem (e.g. setup-dev.cmd -LinkPrism, setup-dev.cmd -Clean -NoGui). See setup-dev.ps1 for details.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-dev.ps1" %*
if errorlevel 1 pause
