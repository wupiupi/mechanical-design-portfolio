param(
  [string]$Source = 'Q:\SolidWorks 2025\_Projects\3D_models'
)
$ErrorActionPreference = 'Stop'
$workspace = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$sourceRoot = (Resolve-Path -LiteralPath $Source).Path
$exportRoot = Join-Path $workspace 'data\solidworks-export'
New-Item -ItemType Directory -Force $exportRoot | Out-Null
$files = @(Get-ChildItem -LiteralPath $sourceRoot -Recurse -File | Where-Object { $_.Extension -in '.SLDASM', '.SLDPRT' })
$selected = @($files | Sort-Object @{Expression={ if ($_.Extension -eq '.SLDASM') { 0 } else { 1 } }}, FullName)
$records = @()
$lines = @()
foreach ($file in $selected) {
  $relative = $file.FullName.Substring($sourceRoot.Length).TrimStart('\')
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $hash = [Convert]::ToHexString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($relative.ToLowerInvariant()))).Substring(0, 12).ToLowerInvariant()
  $sha.Dispose()
  $destination = Join-Path $exportRoot ('sw-' + $hash)
  New-Item -ItemType Directory -Force $destination | Out-Null
  $kind = if ($file.Extension -eq '.SLDASM') { 2 } else { 1 }
  $records += [pscustomobject]@{ id = 'sw-' + $hash; source = $file.FullName; folder = $file.Directory.Name; file = $file.BaseName; kind = $kind; destination = $destination }
  $complete = if ($kind -eq 2) { (Test-Path (Join-Path $destination 'iso.png')) -and (Test-Path (Join-Path $destination 'front.png')) -and (Test-Path (Join-Path $destination 'top.png')) } else { Test-Path (Join-Path $destination 'model.stl') }
  if (!$complete) { $lines += "$($file.FullName)`t$destination`t$kind" }
}
$records | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $exportRoot 'manifest.json') -Encoding utf8
$manifest = Join-Path $exportRoot 'export-list.txt'
if ($lines.Count) {
  $lines | Set-Content -LiteralPath $manifest -Encoding Unicode
  & cscript.exe //nologo (Join-Path $PSScriptRoot 'export-solidworks.vbs') $manifest (Join-Path $exportRoot 'export-log.txt')
  if ($LASTEXITCODE -ne 0) { throw "Экспорт завершился с кодом $LASTEXITCODE" }
}
Write-Host "Найдено проектов для экспорта: $($records.Count). Результаты: $exportRoot"
