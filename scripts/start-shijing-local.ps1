#Requires -Version 5.1
param(
    [ValidateSet('Development', 'User')]
    [string]$Mode = 'Development',
    [switch]$Rebuild,
    [switch]$BuildOnly
)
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
if (-not $env:NODE_OPTIONS) {
    $env:NODE_OPTIONS = if ($Mode -eq 'User') { '--max-old-space-size=3072' } else { '--max-old-space-size=6144' }
}
Write-Host "Using existing PostgreSQL database at $connectedDirectory (127.0.0.1:55433)"

if ($Mode -eq 'Development' -and (Get-NetTCPConnection -LocalPort $webPort -State Listen -ErrorAction SilentlyContinue)) {
    Write-Host "Port $webPort already has a running service. Open http://localhost:$webPort/"
    return
}

if ($Mode -eq 'User') {
    $env:SHIJING_USER_MODE = '1'
    if (-not $env:SHIJING_LOW_MEMORY_BUILD) { $env:SHIJING_LOW_MEMORY_BUILD = '1' }
} else {
    Remove-Item Env:\SHIJING_USER_MODE -ErrorAction SilentlyContinue
}

if ($Mode -eq 'User' -and -not $Rebuild -and (Test-Path -LiteralPath '.next/user/BUILD_ID')) {
    Write-Host 'Using the compiled user build. After code changes, pass -Rebuild to update it.'
} else {
    foreach ($prepareScript in @('scripts/sync-interactive-assets.mjs', 'scripts/prepare-code-editor.mjs', 'scripts/build-standalone-player.mjs')) {
        & $nodeExecutable $prepareScript
        if ($LASTEXITCODE -ne 0) { throw "Project preparation failed at $prepareScript" }
    }
    if ($Mode -eq 'User') {
        & $nodeExecutable 'scripts/assert-vendor-maic-importer.mjs'
        if ($LASTEXITCODE -ne 0) { throw 'Missing runtime PPTX importer.' }
        Write-Host 'Compiling the user build before startup. Browsing will not compile pages on demand.'
        & $nodeExecutable '.\node_modules\next\dist\bin\next' build --webpack
        if ($LASTEXITCODE -ne 0) { throw "User build failed with code $LASTEXITCODE" }
    }
}
if ($BuildOnly) { return }
if ($Mode -eq 'User') {
    if (Get-NetTCPConnection -LocalPort $webPort -State Listen -ErrorAction SilentlyContinue) {
        throw "Port $webPort is occupied. Stop its existing service, or set SHIJING_WEB_PORT to another port. The compiled user build is ready."
    }
    Write-Host "Starting compiled Shijing user mode at http://localhost:$webPort/"
    & $nodeExecutable '.\node_modules\next\dist\bin\next' start --hostname 127.0.0.1 --port $webPort
    if ($LASTEXITCODE -ne 0) { throw "Next.js exited with code $LASTEXITCODE" }
    return
}
Write-Host "Starting Shijing at http://localhost:$webPort/"
& $nodeExecutable '.\node_modules\next\dist\bin\next' dev --hostname 127.0.0.1 --port $webPort
if ($LASTEXITCODE -ne 0) { throw "Next.js exited with code $LASTEXITCODE" }
