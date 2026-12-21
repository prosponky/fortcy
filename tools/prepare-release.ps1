param([Parameter(Mandatory)][string] $Tag)
$ErrorActionPreference = 'Stop'
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
if ($Tag -cnotin "v$version", "v$version-beta") { throw 'Tag and app versions differ' }
$bundle = 'src-tauri/target/release/bundle'
$exe = "$bundle/nsis/Fortcy_${version}_x64-setup.exe"
$msi = "$bundle/msi/Fortcy_${version}_x64_en-US.msi"
cargo run --locked --release --manifest-path src-tauri/Cargo.toml --example verify_update -- $exe $msi
if ($LASTEXITCODE -ne 0) { throw 'Release signature verification failed' }

$filename = Split-Path -Leaf $exe
$url = "https://github.com/prosponky/fortcy/releases/download/$Tag/$filename"
$notes = (Get-Content -Raw "docs/releases/$Tag.md").Trim()
$manifest = @{
  version = $version
  notes = $notes
  pub_date = [DateTime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ")
  platforms = @{
    'windows-x86_64' = @{
      signature = (Get-Content -Raw "$exe.sig").Trim()
      url = $url
    }
  }
}

New-Item -ItemType Directory -Path release-assets -ErrorAction Stop | Out-Null
Copy-Item -LiteralPath $exe, "$exe.sig", $msi, "$msi.sig" -Destination release-assets
$manifest | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8NoBOM release-assets/latest.json
