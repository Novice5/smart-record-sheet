param([int]$StartIndex=0,[int]$EndIndex=6)
$ErrorActionPreference='Stop'
$adb='C:/Users/ovv26/AppData/Local/Android/Sdk/platform-tools/adb.exe'
New-Item -ItemType Directory -Path output/template-videos -Force | Out-Null
& $adb -s emulator-5554 install -r C:/temp/smart-record-merged-20261025/android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
& $adb -s emulator-5554 push output/video-demo-fixtures.json /sdcard/Android/data/com.local.voicephoto.trial/files/video-demo-fixtures.json
for($caseIndex=$StartIndex;$caseIndex -le $EndIndex;$caseIndex++) {
 $fileName='template-'+($caseIndex+1).ToString('00')
 $devicePath="/sdcard/$fileName.mp4"
 $capture=Start-Process -FilePath $adb -ArgumentList "-s emulator-5554 shell screenrecord --size 720x1600 --bit-rate 2000000 --time-limit 180 $devicePath" -WindowStyle Hidden -RedirectStandardOutput "C:/temp/$fileName-record.log" -RedirectStandardError "C:/temp/$fileName-record-error.log" -PassThru
 Start-Sleep -Seconds 2
 try {
  $result=& $adb -s emulator-5554 shell am instrument -w -r -e class com.local.voicephoto.test.RecordedTemplateDemo -e caseIndex $caseIndex com.local.voicephoto.trial.test/androidx.test.runner.AndroidJUnitRunner
  $result | Set-Content -Encoding utf8 "output/template-videos/$fileName.log"
 } finally {
  $screenPids=(& $adb -s emulator-5554 shell pidof screenrecord).Trim()
  if($screenPids){foreach($screenPid in ($screenPids -split ' ')){& $adb -s emulator-5554 shell kill -2 $screenPid}}
  $capture.WaitForExit(10000) | Out-Null
  & $adb -s emulator-5554 pull $devicePath "output/template-videos/$fileName.mp4"
 }
 if(($result -join "`n") -notmatch 'OK \(1 test\)'){Write-Output $result;throw "Recording case $caseIndex failed"}
 & $adb -s emulator-5554 pull "/sdcard/Android/data/com.local.voicephoto.trial/files/video-result-$caseIndex.json" "output/template-videos/$fileName.json"
 & $adb -s emulator-5554 pull "/sdcard/Android/data/com.local.voicephoto.trial/files/video-result-$caseIndex.png" "output/template-videos/$fileName.png"
 Write-Output "PASS recorded App case $($caseIndex+1)"
}
