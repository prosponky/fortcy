# Release checks

The 0.1.3 beta combines the two Windows monitoring helpers into one self-contained executable. The helper accepts separate input timing and temperature modes. Only message timestamps contribute to the input average. The helper does not read key values or mouse coordinates.

## Regression coverage

- The frontend tests cover server recommendations, six-region layout, settings cancellation, backup state, match transitions, results, save retries, recovery and version consistency.
- Native tests cover malformed profiles, preference preservation, settings encodings, staged restores, backup selection, log boundaries and server classification.
- The Windows release workflow builds the helper, runs both suites, builds the EXE and MSI, and validates their updater signatures against the application's public key. It publishes the installer URL and signature in `updates/latest.json` because GitHub excludes prereleases from its latest stable release route.

## Before tagging

1. Match the version across the npm package, Tauri configuration and Rust package. Add release notes under `docs/releases/<tag>.md`.
2. Run the build and test commands in the [README](../README.md). Run `npm audit`, `cargo audit --file src-tauri/Cargo.lock` and `dotnet list tools/FortcyMonitor package --vulnerable --include-transitive`.
3. In the Windows app, check Benchmark at rest, run Ping, choose a different location, cancel an INI import and inspect Results. Test writes with disposable fixtures.
4. Confirm the updater signing key is configured as a GitHub Actions secret. Keep keys and credentials outside the repository.
5. After publishing, verify the public downloads against their signatures, compare the release and updater manifests and check for updates from the app.

## Limits

Automated fixtures cannot establish compatibility with future Fortnite formats or every PC sensor. A full gameplay run and an upgrade from a previous updater-enabled installation require separate checks. Unsaved results retry while Fortcy is open. Resolve storage errors before exiting to avoid losing queued results. Windows publisher verification requires an Authenticode certificate.
