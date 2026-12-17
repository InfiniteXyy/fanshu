$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$app = Get-Content -Raw -Encoding utf8 -LiteralPath (Join-Path $root 'app/package.json') | ConvertFrom-Json
$version = $app.version
$out = Join-Path $root "dist/v$version"
$release = Join-Path $out ($app.productName + '-win32-x64')
$zip = Join-Path $out "Fanshu-$version-win-x64-portable.zip"
$stage = Join-Path $out ([guid]::NewGuid().ToString() + '.tmp')
if (!(Test-Path -LiteralPath (Join-Path $release ($app.productName + '.exe')))) { throw 'Missing executable' }
[System.IO.Compression.ZipFile]::CreateFromDirectory($release, $stage, [System.IO.Compression.CompressionLevel]::Optimal, $true, [Text.Encoding]::UTF8)
$archive = [System.IO.Compression.ZipFile]::OpenRead($stage)
try {
  $count = 0
  foreach ($entry in $archive.Entries) {
    if (!$entry.Name) { continue }
    $local = Join-Path $out $entry.FullName
    $stream = $entry.Open()
    try {
      $actual = (Get-FileHash -Algorithm SHA256 -InputStream $stream).Hash
      if ($actual -ne (Get-FileHash -Algorithm SHA256 -LiteralPath $local).Hash) {
        throw ('Archive mismatch for ' + $entry.FullName)
      }
    } finally { $stream.Dispose() }
    $count++
  }
  if ($count -ne (Get-ChildItem -LiteralPath $release -File -Recurse -Force).Count) { throw 'Incomplete archive' }
  Write-Output "Checked $count files in the portable ZIP"
} finally { $archive.Dispose() }
[System.IO.File]::Move($stage, $zip, $true)
$hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -LiteralPath ($zip + '.sha256') -Value ($hash + '  ' + (Split-Path -Leaf $zip)) -Encoding ascii
Write-Output $zip
Write-Output $hash
