#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot

$nodeExecutable = 'D:\node.exe'
if (-not (Test-Path -LiteralPath $nodeExecutable)) {
    $nodeExecutable = (Get-Command node -ErrorAction Stop).Source
}
$postgresBin = 'D:\postgresql\18\bin'
$databaseDirectory = Join-Path (Split-Path -Parent $projectRoot) 'output\openmaic-preview\pgdata'
$webPort = 3000
if ($env:SHIJING_WEB_PORT) { $webPort = [int]$env:SHIJING_WEB_PORT }

if (-not (Test-Path -LiteralPath (Join-Path $databaseDirectory 'PG_VERSION'))) {
    throw "Existing local database missing at $databaseDirectory"
}
if (-not (Test-Path -LiteralPath "$postgresBin\pg_ctl.exe")) {
    throw "PostgreSQL 18 tools missing at $postgresBin"
}
if (-not (Test-Path -LiteralPath 'node_modules\next\dist\bin\next')) {
    throw 'Project dependencies missing. Run pnpm install first.'
}

& "$postgresBin\pg_ctl.exe" status -D $databaseDirectory
if ($LASTEXITCODE -ne 0) {
    $databaseLog = Join-Path $env:TEMP ('shijing-postgres-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.log')
    & "$postgresBin\pg_ctl.exe" start -D $databaseDirectory -o '-p 55433 -h 127.0.0.1' -l $databaseLog -w
    if ($LASTEXITCODE -ne 0) { throw "Database startup failed. See $databaseLog" }
}

& "$postgresBin\pg_isready.exe" -h 127.0.0.1 -p 55433
if ($LASTEXITCODE -ne 0) { throw 'Local PostgreSQL on port 55433 is unavailable.' }

$actualDirectory = & "$postgresBin\psql.exe" -X -w -A -t -h 127.0.0.1 -p 55433 -U openmaic -d postgres -c 'SHOW data_directory;'
if ($LASTEXITCODE -ne 0) { throw 'Unable to verify the current local database.' }
$expectedDirectory = [System.IO.Path]::GetFullPath($databaseDirectory).TrimEnd('\', '/')
$connectedDirectory = [System.IO.Path]::GetFullPath(($actualDirectory -join '').Trim()).TrimEnd('\', '/')
if (-not [string]::Equals($expectedDirectory, $connectedDirectory, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Port 55433 belongs to a different database directory: $connectedDirectory"
}

$env:DATABASE_URL = 'postgresql://openmaic@127.0.0.1:55433/postgres'
$env:OPENMAIC_POETRY_HOME = '1'
$env:NEXT_TELEMETRY_DISABLED = '1'
if (-not $env:NODE_OPTIONS) { $env:NODE_OPTIONS = '--max-old-space-size=6144' }
Write-Host "Using existing PostgreSQL database at $connectedDirectory (127.0.0.1:55433)"

if (Get-NetTCPConnection -LocalPort $webPort -State Listen -ErrorAction SilentlyContinue) {
    Write-Host "Port $webPort already has a running service. Open http://localhost:$webPort/"
    return
}

foreach ($prepareScript in @('scripts/sync-interactive-assets.mjs', 'scripts/prepare-code-editor.mjs', 'scripts/build-standalone-player.mjs')) {
    & $nodeExecutable $prepareScript
    if ($LASTEXITCODE -ne 0) { throw "Project preparation failed at $prepareScript" }
}
Write-Host "Starting Shijing at http://localhost:$webPort/"
& $nodeExecutable '.\node_modules\next\dist\bin\next' dev --hostname 127.0.0.1 --port $webPort
if ($LASTEXITCODE -ne 0) { throw "Next.js exited with code $LASTEXITCODE" }
