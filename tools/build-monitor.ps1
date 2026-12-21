$ErrorActionPreference = 'Stop'
dotnet publish tools/FortcyMonitor -c Release -o src-tauri/binaries/monitor-build
if ($LASTEXITCODE -ne 0) { throw 'Monitor build failed' }
Copy-Item src-tauri/binaries/monitor-build/FortcyMonitor.exe src-tauri/binaries/FortcyMonitor-x86_64-pc-windows-msvc.exe
