# Fortcy

Fortcy is a Windows app for tracking Fortnite performance, testing server latency and managing your game settings.

**[Download Fortcy 0.1.3 beta for Windows x64](https://github.com/prosponky/fortcy/releases/download/v0.1.3-beta/Fortcy_0.1.3_x64-setup.exe)** · [All releases](https://github.com/prosponky/fortcy/releases) · [Discord](https://discord.gg/jfxCQwzbQu)

If you use an earlier beta, install this version manually once. After that, Fortcy checks for updates on startup and from **Check for updates** in the sidebar. Fortcy verifies update packages using its own signing key. Windows may still display **Unknown publisher** because the installer lacks an Authenticode certificate.

## Your first two matches

1. Open Fortcy and leave it running. **Benchmark** starts tracking when it detects a match. You can switch tabs while playing.
2. Open **Results** after a match. After two games you’ll see the changes side by side. A dash means a reading was unavailable.
3. On **Ping**, choose **Test servers** to compare 16 locations across six regions. The green label marks the fastest reply in the selected region. You can select a different location without losing the recommendation.

FPS comes from the game log. Network tests can differ from in-game ping, and input queue delay measures only the time a message spends in the Windows queue. Temperature readings depend on available sensors. Match history stays on your PC.

## Matchmaking preferences

Close Fortnite and choose **Set as default** to update the local region preference in `%LOCALAPPDATA%\FortniteGame\Saved\Config\ClientSettings.Sav`. Fortcy recognizes the verified 42.30 profile layout and leaves unfamiliar formats alone. This action edits the profile in place without a backup. Epic’s cloud settings can overwrite this preference, and matchmaking may choose another location. [How server comparisons work](docs/compatibility.md)

## Saving and restoring settings

Close Fortnite before changing settings. **Save My Graphics Settings** copies `GameUserSettings.ini` along with any existing `Game.ini`, `Input.ini` and `Scalability.ini` files. Choose **Open backup folder** to see dated copies in `Downloads\Fortcy-Fortnite-Settings`.

- **Restore My Saved Settings** restores the most recent complete backup.
- **Upload My Settings** lets you choose specific INI files on this PC. Cancelling changes nothing. Both restore and import preserve the current configuration in a separate `Recovery` folder.
- **Apply** saves a backup, lowers graphics quality and turns off VSync. Your resolution, FPS cap and controls stay the same.

## Build locally

Use Windows x64, PowerShell 7, Node.js 24, stable Rust with MSVC build tools, WebView2 and the .NET 10 SDK.

```powershell
npm ci
./tools/build-monitor.ps1
npm test
cargo test --manifest-path src-tauri/Cargo.toml --locked --release --lib
npm run tauri dev
```

Use `npm run tauri build -- --no-bundle` for a local release executable. The [release workflow](.github/workflows/release.yml) builds both Windows installers and checks each updater signature before publishing. [Release checks and limitations](docs/release-checks.md)

Fortcy is an independent project and is unaffiliated with Epic Games.
