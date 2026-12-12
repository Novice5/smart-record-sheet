param([string]$Device = 'emulator-5556', [string]$BuildWorkspace = 'output/android-sync-workspace-20261023-004402', [ValidateSet('all', 'init', 'online', 'offline', 'retry')][string]$Phase = 'all')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$adb = Join-Path $projectRoot '.android-sdk/platform-tools/adb.exe'
$avd = (& $adb -s $Device emu avd name) -join "`n"
if ($avd -notmatch '^FeishuUpload_API30\r?\n') { throw 'Use the dedicated FeishuUpload_API30 emulator only' }
$env:JAVA_HOME = Join-Path $projectRoot '.jdk/temurin21'
$env:PATH = (Join-Path $env:JAVA_HOME 'bin') + ';' + $env:PATH
$env:FEISHU_SMOKE_SOURCE = Join-Path $projectRoot 'tests/android'
$workspace = Join-Path $projectRoot $BuildWorkspace
$initScript = Join-Path $PSScriptRoot 'feishu-smoke.init.gradle'
Push-Location (Join-Path $workspace 'android')
try {
    & .\gradlew.bat :app:assembleReleaseAndroidTest --init-script $initScript --no-daemon
    if ($LASTEXITCODE -ne 0) { throw 'Instrumented test build failed' }
} finally { Pop-Location }
$testApk = Join-Path $workspace 'android/app/build/outputs/apk/androidTest/release/app-release-androidTest.apk'
& $adb -s $Device install -r $testApk
if ($LASTEXITCODE -ne 0) { throw 'Instrumented test installation failed' }
$privateRoot = Join-Path $projectRoot '.sync-private'
Push-Location $projectRoot
try {
    & node scripts/prepare-feishu-smoke.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Test fixture preparation failed' }
} finally { Pop-Location }
$config = Get-ChildItem $privateRoot -Filter 'direct-emulator-test-*.feishu-sync.json' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $config) { throw 'Generate the emulator-test encrypted config first' }
$transportToken = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
$env:FEISHU_SMOKE_TOKEN = $transportToken
$env:FEISHU_SMOKE_CONFIG = $config.FullName
$fixtureServer = Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList 'scripts/serve-feishu-smoke.mjs' -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $projectRoot 'output/feishu-fixture-server.log') -RedirectStandardError (Join-Path $projectRoot 'output/feishu-fixture-server-errors.log') -PassThru
& $adb -s $Device reverse tcp:18767 tcp:18767
if ($LASTEXITCODE -ne 0) { Stop-Process -Id $fixtureServer.Id; throw 'ADB loopback transport failed' }
function Invoke-Smoke([string]$phase) {
    $result = & $adb -s $Device shell am instrument -w -r -e class com.local.voicephoto.test.FeishuDirectSmokeTest -e phase $phase -e transportToken $transportToken com.local.voicephoto.test/androidx.test.runner.AndroidJUnitRunner
    $result | Tee-Object -FilePath (Join-Path $projectRoot "output/feishu-android-$phase.log")
    if (($result -join "`n") -notmatch 'OK \(1 test\)') { throw "Native test failed: $phase" }
}
try {
    & $adb -s $Device shell svc wifi enable
    & $adb -s $Device shell svc data enable
    if ($Phase -eq 'all') {
        Invoke-Smoke 'init'
        Invoke-Smoke 'online'
        & $adb -s $Device shell svc wifi disable
        & $adb -s $Device shell svc data disable
        Invoke-Smoke 'offline'
        & $adb -s $Device shell svc wifi enable
        & $adb -s $Device shell svc data enable
        Start-Sleep -Seconds 5
        Invoke-Smoke 'retry'
    } else { Invoke-Smoke $Phase }
} finally {
    & $adb -s $Device shell svc wifi enable
    & $adb -s $Device shell svc data enable
    & $adb -s $Device reverse --remove tcp:18767
    if (-not $fixtureServer.HasExited) { Stop-Process -Id $fixtureServer.Id }
    Remove-Item Env:FEISHU_SMOKE_TOKEN -ErrorAction SilentlyContinue
    Remove-Item Env:FEISHU_SMOKE_CONFIG -ErrorAction SilentlyContinue
}
Write-Output 'Feishu Android native smoke test passed. SAF/UI import and OEM camera behavior require separate UI validation.'
