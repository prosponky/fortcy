import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ files: new Map<string, string>(), failRename: false }));
vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppData: 1 }, mkdir: vi.fn(async () => {}),
  exists: vi.fn(async (path: string) => state.files.has(path)),
  readTextFile: vi.fn(async (path: string) => { if (!state.files.has(path)) throw new Error("Missing"); return state.files.get(path); }),
  writeTextFile: vi.fn(async (path: string, data: string) => { state.files.set(path, data); }),
  copyFile: vi.fn(async (from: string, to: string) => { state.files.set(to, state.files.get(from)!); }),
  rename: vi.fn(async (from: string, to: string) => { if (state.failRename) throw new Error("Disk failure"); state.files.set(to, state.files.get(from)!); state.files.delete(from); }),
}));
import { TauriStorageManager, validateBenchmarks } from "../src/services/StorageManager";
const file = "benchmarks/fortcy-benchmarks.json";
const result = (id: string) => ({ id, startedAt: "2026-10-04T12:00:00Z", completedAt: "2026-10-04T12:05:00Z", matchRegion: "NAE", serverLocation: "N. VIRGINIA",
  metrics: { averageFps: null, cpuTemperatureC: null, gpuTemperatureC: null, allInputLatencyMs: null, mouseInputLatencyMs: null, averagePingMs: null, gameServerPingMs: 32 } });
beforeEach(() => { state.files.clear(); state.failRename = false; });
it("serializes concurrent saves and retains both games", async () => {
  const storage = new TauriStorageManager();
  await Promise.all([storage.saveBenchmark(result("1")), storage.saveBenchmark(result("2"))]);
  expect((await storage.getBenchmarks()).map(item => item.result.id)).toEqual(["1", "2"]);
});
it("never treats damaged history as an empty file or overwrites it", async () => {
  state.files.set(file, "{damaged"); const storage = new TauriStorageManager();
  await expect(storage.saveBenchmark(result("new"))).rejects.toThrow();
  expect(state.files.get(file)).toBe("{damaged");
});
it("preserves the previous file if the final replacement fails", async () => {
  const storage = new TauriStorageManager(); await storage.saveBenchmark(result("old"));
  const previous = state.files.get(file); state.failRename = true;
  await expect(storage.saveBenchmark(result("new"))).rejects.toThrow("Disk failure");
  expect(state.files.get(file)).toBe(previous); expect(state.files.get(file + ".bak")).toBe(previous);
});
it("makes retries idempotent", async () => {
  const storage = new TauriStorageManager(); await storage.saveBenchmark(result("one")); await storage.saveBenchmark(result("one"));
  expect(await storage.getBenchmarks()).toHaveLength(1);
});
it("recovers existing history if the primary file is missing", async () => {
  state.files.set(file + ".bak", JSON.stringify([{ result: result("prior") }]));
  const storage = new TauriStorageManager();
  await storage.saveBenchmark(result("new"));
  expect((await storage.getBenchmarks()).map(item => item.result.id)).toEqual(["prior", "new"]);
});
it("rejects invalid numeric readings and record shapes", () => {
  expect(() => validateBenchmarks({})).toThrow();
  const invalid = result("bad"); invalid.metrics.gameServerPingMs = NaN;
  expect(() => validateBenchmarks([{ result: invalid }])).toThrow();
});
it("recovers a newer valid staged file even when the backup is damaged", async () => {
  state.files.set(file + ".bak", "{damaged");
  state.files.set(file + ".tmp", JSON.stringify([{ result: result("recent") }]));
  const storage = new TauriStorageManager();
  expect((await storage.getLatestBenchmark())?.result.id).toBe("recent");
  expect(state.files.get(file)).toEqual(state.files.get(file + ".tmp"));
});
it("refuses to replace damaged history when both recovery files are unreadable", async () => {
  state.files.set(file + ".bak", "{bad");
  state.files.set(file + ".tmp", "{bad");
  await expect(new TauriStorageManager().saveBenchmark(result("new"))).rejects.toThrow("recover");
  expect(state.files.has(file)).toBe(false);
});
