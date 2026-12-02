# Run with PowerShell 7 from any working directory. Requires curl and tar.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$commit = '14f397749dca177e5495dc9d1c2f7debfb639545'
$cache = Join-Path $root '.upstream'
$tree = Join-Path $cache 'ant-design'
$archive = Join-Path $cache 'antd-v5.29.3.tar.gz'
$vendor = Join-Path $root 'apps/playground/src/vendor/antd-modal'
New-Item -Force -ItemType Directory $cache,$tree,$vendor,"$vendor/original" | Out-Null
if (-not (Test-Path $archive)) {
  curl.exe --fail --location --retry 2 --output "$archive.part" "https://codeload.github.com/ant-design/ant-design/tar.gz/$commit"
  if ($LASTEXITCODE) { throw 'Upstream download failed.' }
  [IO.File]::Copy("$archive.part", $archive, $false)
}
function Assert-Hash($path, $hash) {
  if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $hash) { throw "SHA-256 mismatch: $path" }
}
Assert-Hash $archive '2CE461477A00474082CB11D205756ED157CAD0D3C5F9150287D48A571BF2D751'
tar -xf $archive --strip-components 1 -C $tree
if ($LASTEXITCODE) { throw 'Upstream extraction failed.' }
$modal = "$tree/components/modal/Modal.tsx"
$basic = "$tree/components/modal/demo/basic.tsx"
Assert-Hash $modal '3899EA9D46F9367CF692AF41A03D82D5FEAC10DC71AE1D572AD9184329A2E94F'
Assert-Hash $basic '748973A47301A28ED1AF6881D39015C889C3266D11FCB558791DCC3DBCB111C1'
Assert-Hash "$tree/LICENSE" '3C82654BB472EBBCACC4C1FF00F94AA8C60C4B7EE011B16BAFCBACECC3703458'
Copy-Item $modal "$vendor/original/Modal.tsx.txt"
Copy-Item $basic "$vendor/original/basic.tsx.txt"
Copy-Item "$tree/LICENSE" "$vendor/LICENSE"
# Rewrite only the relative module specifiers in the upstream import header.
$src = [IO.File]::ReadAllText($modal).Replace(" from '../", " from 'antd/es/").Replace(" from './", " from 'antd/es/modal/")
[IO.File]::WriteAllText("$vendor/Modal.tsx", $src)
$src = [IO.File]::ReadAllText($basic).Replace("import { Button, Modal } from 'antd';", "import { Button } from 'antd';`nimport Modal from './Modal';")
[IO.File]::WriteAllText("$vendor/basic.tsx", $src)
Write-Output "Prepared ant-design v5.29.3 ($commit)"
