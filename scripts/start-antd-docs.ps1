param(
  [ValidateSet('Published', 'Source')][string]$Mode = 'Published',
  [ValidateRange(1, 65535)][int]$Port = 8001,
  [string]$Python = 'python'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$site = Join-Path $root '.upstream/antd-site'

function Expand-Upstream([string]$Revision, [string]$Destination) {
  $archive = [IO.Path]::GetTempFileName()
  try {
    curl.exe --fail --location --silent --show-error --retry 2 "https://codeload.github.com/ant-design/ant-design/tar.gz/$Revision" -o $archive
    if ($LASTEXITCODE) { throw "Download failed for $Revision" }
    New-Item -ItemType Directory -Path $Destination -Force | Out-Null
    tar.exe -xf $archive --strip-components=1 -C $Destination
    if ($LASTEXITCODE) { throw "Extraction failed for $Revision" }
  } finally {
    Remove-Item -LiteralPath $archive -ErrorAction SilentlyContinue
  }
}

if (!(Test-Path "$site/components/modal/index.zh-CN.md")) {
  Expand-Upstream 'refs/tags/6.7.2' $site
}
& node (Join-Path $PSScriptRoot 'prepare-antd-docs.mjs') $site
if ($LASTEXITCODE) { throw 'Failed to register the CUI demo in the documentation source.' }

if ($Mode -eq 'Published') {
  $published = Join-Path $site '.published'
  if (!(Test-Path "$published/components/modal-cn/index.html")) {
    Expand-Upstream '7e507f08f1e019b7e9f55034253af77bdb5d337b' $published
  }
  & node (Join-Path $PSScriptRoot 'extend-antd-publication.mjs') $site
  if ($LASTEXITCODE) { throw 'Failed to register the CUI demo in the official publication.' }
  if ($Python -eq 'python') {
    $bundled = Join-Path $env:USERPROFILE '.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/python.exe'
    if (Test-Path $bundled) { $Python = $bundled }
  }
  & $Python -m http.server $Port --bind 127.0.0.1 --directory $published
  exit $LASTEXITCODE
}

Push-Location $site
try {
  $env:PUPPETEER_SKIP_DOWNLOAD = 'true'
  $env:CYPRESS_INSTALL_BINARY = '0'
  if (!(Test-Path 'node_modules/.bin/dumi.cmd')) {
    npm.cmd install --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org
    if ($LASTEXITCODE) { throw 'Ant Design development dependency installation failed.' }
  }
  npm.cmd run prestart
  if ($LASTEXITCODE) { throw 'Ant Design prestart failed.' }
  $env:HOST = '127.0.0.1'
  $env:PORT = [string]$Port
  $env:NODE_OPTIONS = '--max-old-space-size=6144'
  & './node_modules/.bin/dumi.cmd' dev
  exit $LASTEXITCODE
} finally { Pop-Location }
