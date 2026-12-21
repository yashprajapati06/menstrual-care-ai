$ErrorActionPreference = 'Stop'

$root = $PSScriptRoot
$apiDirectory = Join-Path $root 'apps/api'
$webDirectory = Join-Path $root 'apps/web'
$python = Join-Path $root '.venv/Scripts/python.exe'
$next = Join-Path $webDirectory 'node_modules/next/dist/bin/next'
$node = (Get-Command node.exe).Source
$logs = Join-Path $root '.local-journal'

function Test-LocalUrl($url) {
    try {
        (Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200
    } catch {
        $false
    }
}

function Wait-ForLocalUrl($url, $label, $log) {
    for ($attempt = 0; $attempt -lt 15; $attempt++) {
        if (Test-LocalUrl $url) { return }
        Start-Sleep -Seconds 1
    }
    throw "$label did not start. See $log."
}

if (!(Test-Path -LiteralPath $python) -or !(Test-Path -LiteralPath $next)) {
    throw 'Install the project dependencies first. See the new-machine instructions in README.md.'
}
if (!(Test-Path -LiteralPath (Join-Path $webDirectory '.next/BUILD_ID'))) {
    throw 'Build the journal first with npm run build in apps/web.'
}
New-Item -ItemType Directory -Path $logs -Force | Out-Null

$clusterPath = Join-Path $root '.local-postgres/cluster-path.txt'
if (Test-Path -LiteralPath $clusterPath) {
    $cluster = (Get-Content -LiteralPath $clusterPath -Raw).Trim()
    $pgCtl = Join-Path $cluster 'pgsql/bin/pg_ctl.exe'
    $data = Join-Path $cluster 'data'
    $pgLog = Join-Path $cluster 'postgresql.log'
    $pgReady = Join-Path $cluster 'pgsql/bin/pg_isready.exe'
    & $pgReady -q -h 127.0.0.1 -p 5433
    if ($LASTEXITCODE -ne 0) {
        & $pgCtl -D $data status | Out-Null
        if ($LASTEXITCODE -eq 3) {
            & $pgCtl -D $data -l $pgLog -w start
        }
        if ($LASTEXITCODE -ne 0) { throw "PostgreSQL did not start. See $pgLog." }
    }
}

if (!(Test-LocalUrl 'http://127.0.0.1:8000/health')) {
    Start-Process -FilePath $python -WorkingDirectory $apiDirectory -WindowStyle Hidden `
        -ArgumentList '-m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-proxy-headers' `
        -RedirectStandardOutput (Join-Path $logs 'api.log') -RedirectStandardError (Join-Path $logs 'api-error.log')
    Wait-ForLocalUrl 'http://127.0.0.1:8000/health' 'Journal API' (Join-Path $logs 'api-error.log')
}

$journal = 'http://127.0.0.1:3000/journal'
if (!(Test-LocalUrl $journal)) {
    $env:NEXT_TELEMETRY_DISABLED = '1'
    Start-Process -FilePath $node -WorkingDirectory $webDirectory -WindowStyle Hidden `
        -ArgumentList 'node_modules/next/dist/bin/next start --hostname 127.0.0.1' `
        -RedirectStandardOutput (Join-Path $logs 'web.log') -RedirectStandardError (Join-Path $logs 'web-error.log')
    Wait-ForLocalUrl $journal 'Journal website' (Join-Path $logs 'web-error.log')
}
Wait-ForLocalUrl 'http://127.0.0.1:3000/api/v1/health' 'Journal connection' (Join-Path $logs 'web-error.log')
Write-Host 'Journal ready at http://localhost:3000/journal'
