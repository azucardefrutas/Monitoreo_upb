$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
if (-not (Test-Path -LiteralPath 'node_modules')) { npm ci; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
npm run setup:local
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host 'Dashboard: http://localhost:3000'
npm run dev
