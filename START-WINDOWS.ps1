param([switch]$Demo)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$taskNode = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $taskNode -or [int]((& $taskNode -p 'process.versions.node.split(".")[0]') | Select-Object -Last 1) -lt 24) {
    $bundledNode = Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe'
    if (Test-Path -LiteralPath $bundledNode) { $taskNode = $bundledNode }
    else { throw 'Install Node.js 24 LTS from https://nodejs.org and run this script again.' }
}
if (-not (Test-Path -LiteralPath '.env')) { Copy-Item -LiteralPath '.env.example' -Destination '.env' }
if (-not (Test-Path -LiteralPath 'node_modules/express')) {
    $npmCommand = (Get-Command npm.cmd -ErrorAction Stop).Source
    $npmCli = Join-Path (Split-Path $npmCommand) 'node_modules/npm/bin/npm-cli.js'
    & $taskNode $npmCli ci --ignore-scripts
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
}
& $taskNode scripts/vendor.js
if ($LASTEXITCODE -ne 0) { throw 'Browser dependency setup failed.' }
if ($Demo -and -not (Test-Path -LiteralPath 'data/.demo-ids.json')) {
    & $taskNode scripts/seed-demo.js
    if ($LASTEXITCODE -ne 0) { throw 'Demo setup failed. Existing data was not replaced.' }
}
if ($Demo -and (Test-Path -LiteralPath 'data/.demo-accounts.txt')) {
    Get-Content -LiteralPath 'data/.demo-accounts.txt' -Encoding UTF8 | Write-Host
}
Write-Host 'Open http://localhost:3000 (unless PORT is changed in .env). Ctrl+C stops the server.'
& $taskNode server.js
