param(
  [ValidateSet("standard", "small", "both")]
  [string]$Variant = "standard"
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$CacheDir = Join-Path $Root ".tmp\asr-downloads"
$LibDir = Join-Path $Root "android\app\libs"
$ModelRoot = Join-Path $Root "model-packages"

New-Item -ItemType Directory -Force -Path $CacheDir, $LibDir, $ModelRoot | Out-Null

function Download-FileIfMissing {
  param(
    [string]$Url,
    [string]$Destination,
    [int64]$MinimumBytes = 1
  )

  if ((Test-Path $Destination) -and ((Get-Item $Destination).Length -ge $MinimumBytes)) {
    Write-Host "Already exists: $Destination"
    return
  }

  Write-Host "Downloading: $Url"
  Invoke-WebRequest -Uri $Url -OutFile $Destination
}

function Extract-Model {
  param(
    [string]$ArchivePath,
    [string]$InnerDir,
    [string]$TargetDir
  )

  $ExtractRoot = Join-Path $CacheDir $InnerDir
  if (!(Test-Path $ExtractRoot)) {
    tar -xjf $ArchivePath -C $CacheDir
  }

  Remove-Item -Recurse -Force $TargetDir -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
  Copy-Item -LiteralPath (Join-Path $ExtractRoot "model.int8.onnx") -Destination (Join-Path $TargetDir "model.int8.onnx") -Force
  Copy-Item -LiteralPath (Join-Path $ExtractRoot "tokens.txt") -Destination (Join-Path $TargetDir "tokens.txt") -Force
}

$AarPath = Join-Path $LibDir "sherpa-onnx-1.12.40.aar"
Download-FileIfMissing `
  -Url "https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.12.40/sherpa-onnx-1.12.40.aar" `
  -Destination $AarPath `
  -MinimumBytes 1000000

if ($Variant -eq "standard" -or $Variant -eq "both") {
  $StandardArchive = Join-Path $CacheDir "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17.tar.bz2"
  Download-FileIfMissing `
    -Url "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17.tar.bz2" `
    -Destination $StandardArchive `
    -MinimumBytes 1000000
  Extract-Model `
    -ArchivePath $StandardArchive `
    -InnerDir "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17" `
    -TargetDir (Join-Path $ModelRoot "sense-voice-int8")
}

if ($Variant -eq "small" -or $Variant -eq "both") {
  $SmallArchive = Join-Path $CacheDir "sherpa-onnx-paraformer-zh-small-2024-03-09.tar.bz2"
  Download-FileIfMissing `
    -Url "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-paraformer-zh-small-2024-03-09.tar.bz2" `
    -Destination $SmallArchive `
    -MinimumBytes 1000000
  Extract-Model `
    -ArchivePath $SmallArchive `
    -InnerDir "sherpa-onnx-paraformer-zh-small-2024-03-09" `
    -TargetDir (Join-Path $ModelRoot "paraformer-zh-small-int8")
}

Write-Host "ASR assets are ready for variant: $Variant"
