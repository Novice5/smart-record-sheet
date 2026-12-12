param(
  [Parameter(Mandatory = $true)]
  [string]$Ods,

  [string]$Url,
  [string]$Mapping = "config\\form-mapping.example.json",
  [string]$Sheet,
  [switch]$DryRun,
  [switch]$PrintData,
  [switch]$Headless,
  [switch]$KeepOpen
)

$node = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"

$args = @(
  "scripts/fill_form_from_ods.mjs",
  "--ods", $Ods,
  "--mapping", $Mapping
)

if ($Url) {
  $args += @("--url", $Url)
}

if ($Sheet) {
  $args += @("--sheet", $Sheet)
}

if ($DryRun) {
  $args += "--dry-run"
}

if ($PrintData) {
  $args += "--print-data"
}

if ($Headless) {
  $args += "--headless"
}

if ($KeepOpen) {
  $args += "--keep-open"
}

& $node @args
