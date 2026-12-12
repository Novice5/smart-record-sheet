param(
  [ValidateSet("standard", "small")]
  [string]$Variant = "standard"
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$ModelRoot = Join-Path $Root "model-packages"
$ReleaseRoot = Join-Path $Root "model-releases"
$ModelId = if ($Variant -eq "standard") { "sense-voice-int8" } else { "paraformer-zh-small-int8" }
$ModelDir = Join-Path $ModelRoot $ModelId
$OutputPath = Join-Path $ReleaseRoot "$ModelId.zip"

if (!(Test-Path (Join-Path $ModelDir "model.int8.onnx")) -or !(Test-Path (Join-Path $ModelDir "tokens.txt"))) {
  throw "Model files are missing. Run download_android_asr_assets.ps1 -Variant $Variant first."
}

New-Item -ItemType Directory -Force -Path $ReleaseRoot | Out-Null
$stagingDir = Join-Path $ReleaseRoot ".staging-$ModelId"
Remove-Item -Recurse -Force $stagingDir -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $stagingDir | Out-Null

$manifest = @{
  modelId = $ModelId
  version = 1
  modelFile = "model.int8.onnx"
  tokensFile = "tokens.txt"
} | ConvertTo-Json -Compress
[System.IO.File]::WriteAllText((Join-Path $stagingDir "manifest.json"), $manifest, [System.Text.UTF8Encoding]::new($false))
Copy-Item (Join-Path $ModelDir "model.int8.onnx") (Join-Path $stagingDir "model.int8.onnx") -Force
Copy-Item (Join-Path $ModelDir "tokens.txt") (Join-Path $stagingDir "tokens.txt") -Force

Remove-Item $OutputPath -Force -ErrorAction SilentlyContinue
Compress-Archive -Path (Join-Path $stagingDir "*") -DestinationPath $OutputPath -CompressionLevel Fastest
Remove-Item -Recurse -Force $stagingDir

$file = Get-Item $OutputPath
Write-Host "Standalone ASR model package: $($file.FullName)"
Write-Host "Size: $([math]::Round($file.Length / 1MB, 2)) MB"
