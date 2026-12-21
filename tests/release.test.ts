import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
it("keeps installer, UI and Rust versions synchronized", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const config = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
  const cargo = readFileSync(new URL("../src-tauri/Cargo.toml", import.meta.url), "utf8");
  expect(config.version).toBe(pkg.version);
  expect(cargo.match(/\[package\][\s\S]*?version = "([^"]+)"/)?.[1]).toBe(pkg.version);
});
it("generates signed update artifacts and uses a beta-compatible manifest", () => {
  const config = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
  expect(config.bundle.createUpdaterArtifacts).toBe(true);
  expect(config.plugins.updater.endpoints).toEqual(["https://raw.githubusercontent.com/prosponky/fortcy/main/updates/latest.json"]);
  expect(config.app.security.csp).toContain("object-src 'none'");
  expect(config.app.windows[0].resizable).toBe(false);
});
