#Requires -Version 5.1
param(
    [int]$Port = 3000,
    [switch]$Rebuild,
    [switch]$BuildOnly
)
$env:SHIJING_WEB_PORT = [string]$Port
& (Join-Path $PSScriptRoot 'scripts\start-shijing-local.ps1') -Mode User -Rebuild:$Rebuild -BuildOnly:$BuildOnly
