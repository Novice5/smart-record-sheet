$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$stageRoot = Join-Path $projectRoot ('output\team-sync-stage-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path (Join-Path $stageRoot 'server\sync'), (Join-Path $stageRoot 'src') -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot 'package.json') -Destination $stageRoot
Copy-Item -LiteralPath (Join-Path $projectRoot 'src\team-sync-core.js') -Destination (Join-Path $stageRoot 'src')
Get-ChildItem -LiteralPath (Join-Path $projectRoot 'server\sync') -File -Filter '*.mjs' | Copy-Item -Destination (Join-Path $stageRoot 'server\sync')
Copy-Item -LiteralPath (Join-Path $projectRoot 'server\sync\bootstrap') -Destination $stageRoot
Copy-Item -LiteralPath (Join-Path $projectRoot 'docs\team-sync.md') -Destination $stageRoot
$archive = Join-Path $projectRoot 'output\team-sync-function.zip'
Compress-Archive -Path (Join-Path $stageRoot '*') -DestinationPath $archive -Force
Write-Output "Cloud function package: $archive"
Write-Output 'Package contains code only; no APK, records, photos or secrets.'
