param([switch]$Direct)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$buildRoot = Join-Path $projectRoot ('output\android-sync-workspace-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))

function Copy-MaterializedTree([string]$source, [string]$destination) {
    [System.IO.Directory]::CreateDirectory($destination) | Out-Null
    foreach ($item in Get-ChildItem -LiteralPath $source -Force) {
        if ($item.PSIsContainer) {
            if ($item.Name -in @('build', '.gradle', '.git', 'node_modules')) { continue }
            Copy-MaterializedTree $item.FullName (Join-Path $destination $item.Name)
        } else {
            if ($item.Name -eq 'stats-secrets.properties' -or $item.Extension -eq '.log') { continue }
            # Re-read cloud-backed files into ordinary files that Gradle can snapshot.
            $inputStream = [System.IO.File]::OpenRead($item.FullName)
            try {
                $outputStream = [System.IO.File]::Create((Join-Path $destination $item.Name))
                try { $inputStream.CopyTo($outputStream) } finally { $outputStream.Dispose() }
            } finally { $inputStream.Dispose() }
        }
    }
}

Copy-MaterializedTree (Join-Path $projectRoot 'android') (Join-Path $buildRoot 'android')
foreach ($module in @('android', 'camera', 'filesystem', 'share')) {
    Copy-MaterializedTree (Join-Path $projectRoot "node_modules\@capacitor\$module") (Join-Path $buildRoot "node_modules\@capacitor\$module")
}
$env:JAVA_HOME = Join-Path $projectRoot '.jdk\temurin21'
$env:PATH = (Join-Path $env:JAVA_HOME 'bin') + ';' + $env:PATH
Push-Location (Join-Path $buildRoot 'android')
try {
    & .\gradlew.bat :app:assembleRelease --no-daemon
    if ($LASTEXITCODE -ne 0) { throw "Android build failed: $LASTEXITCODE" }
    $apk = Join-Path $buildRoot 'android\app\build\outputs\apk\release\app-release.apk'
    $delivery = Join-Path $projectRoot $(if ($Direct) { 'output\voice-photo-feishu-direct.apk' } else { 'output\voice-photo-team-sync-trial.apk' })
    Copy-Item -LiteralPath $apk -Destination $delivery -Force
    Write-Output "Trial APK: $delivery"
} finally { Pop-Location }
