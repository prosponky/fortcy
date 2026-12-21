import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  status: vi.fn(), save: vi.fn(), input: vi.fn(), stop: vi.fn(),
}));
vi.mock("../src/services", () => ({
  getPingRegionFromMatchmakingCode: () => null,
  services: {
    benchmark: { start: vi.fn(async () => {}), stop: mocks.stop },
    fortnite: { getMatchState: mocks.status },
    inputLatency: { measure: mocks.input },
    hardwareMonitoring: { getTemperatures: vi.fn(async () => ({ cpuAvailable: false, gpuAvailable: false })) },
    ping: { testGameServer: vi.fn(async () => ({ latencyMs: 32 })) },
  },
}));
vi.mock("../src/stores/resultsStore", () => ({ useResultsStore: { getState: () => ({ saveResult: mocks.save }) } }));
let store: typeof import("../src/stores/benchmarkStore").useBenchmarkStore;
const status = (state: string, id = "match-1") => ({ state, matchId: id, logFound: true, region: "NAE", gameServerIp: "1.2.3.4", gameServerPort: 9000,
  pingAddress: null, pingPort: null, serverLocation: "N. VIRGINIA", averageFps: null });
beforeEach(async () => {
  vi.resetModules(); vi.resetAllMocks(); mocks.save.mockResolvedValue(undefined); mocks.stop.mockResolvedValue(undefined);
  mocks.input.mockResolvedValue({ available: false, averageLatencyMs: null, sampleCount: 0 });
  store = (await import("../src/stores/benchmarkStore")).useBenchmarkStore;
});
it("finishes and saves matches even without FPS", async () => {
  mocks.status.mockResolvedValue(status("in_match")); await store.getState().checkMatchState();
  mocks.status.mockResolvedValue(status("match_ended")); await store.getState().checkMatchState();
  expect(store.getState().isRunning).toBe(false);
  expect(mocks.save.mock.calls[0][0].metrics.averageFps).toBeNull();
  await store.getState().checkMatchState(); expect(mocks.save).toHaveBeenCalledTimes(1);
});
it("ends a running benchmark when Fortnite closes", async () => {
  mocks.status.mockResolvedValue(status("in_match")); await store.getState().checkMatchState();
  mocks.status.mockResolvedValue({ ...status("waiting"), region: null, serverLocation: null }); await store.getState().checkMatchState();
  expect(store.getState().isRunning).toBe(false); expect(mocks.save.mock.calls[0][0].serverLocation).toBe("N. VIRGINIA");
});
it("drops late input readings from the preceding match", async () => {
  let finish!: (value: unknown) => void;
  mocks.input.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  mocks.status.mockResolvedValue(status("in_match")); await store.getState().checkMatchState();
  mocks.status.mockResolvedValue(status("match_ended")); await store.getState().checkMatchState();
  mocks.status.mockResolvedValue(status("in_match", "match-2")); await store.getState().checkMatchState();
  finish({ available: true, averageLatencyMs: 99, sampleCount: 100 }); await Promise.resolve(); await Promise.resolve();
  expect(store.getState().allInputLatencyMs).toBeNull();
});
it("detects a new match even if the end marker was missed between polls", async () => {
  mocks.status.mockResolvedValue(status("in_match")); await store.getState().checkMatchState();
  mocks.status.mockResolvedValue(status("in_match", "match-2")); await store.getState().checkMatchState();
  expect(mocks.save).toHaveBeenCalledTimes(1); expect(store.getState().matchId).toBe("match-2"); expect(store.getState().isRunning).toBe(true);
});
it("stops on a save failure and retries the same result, not a duplicate", async () => {
  mocks.status.mockResolvedValue(status("in_match")); await store.getState().checkMatchState();
  mocks.save.mockRejectedValueOnce(new Error("Disk full"));
  mocks.status.mockResolvedValue(status("match_ended")); await store.getState().checkMatchState();
  expect(store.getState().isRunning).toBe(false); expect(store.getState().monitoringError).toBe("Disk full");
  expect(store.getState().hasUnsavedResults).toBe(true);
  await store.getState().checkMatchState();
  expect(mocks.save.mock.calls[0][0].id).toBe(mocks.save.mock.calls[1][0].id);
  expect(store.getState().monitoringError).toBeNull();
  expect(store.getState().hasUnsavedResults).toBe(false);
});
it("does not end a match on a temporary detector failure", async () => {
  mocks.status.mockResolvedValue(status("in_match")); await store.getState().checkMatchState();
  mocks.status.mockRejectedValue(new Error("Log is busy")); await store.getState().checkMatchState();
  expect(store.getState().isRunning).toBe(true); expect(mocks.save).not.toHaveBeenCalled();
});
it("does not borrow another game's FPS and clears old readings on exit", async () => {
  mocks.status.mockResolvedValue({ ...status("in_match"), averageFps: 144 });
  await store.getState().checkMatchState();
  mocks.status.mockResolvedValue({ ...status("match_ended", "other"), averageFps: 72 });
  await store.getState().checkMatchState();
  expect(mocks.save.mock.calls[0][0].metrics.averageFps).toBe(144);
  mocks.status.mockResolvedValue(status("waiting"));
  await store.getState().checkMatchState();
  expect(store.getState()).toMatchObject({ averageFps: null, matchId: null, serverLocation: null, gameServerIp: null });
});
