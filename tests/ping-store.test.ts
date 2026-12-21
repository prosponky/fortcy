import { beforeEach, expect, it, vi } from "vitest";
const probe = vi.hoisted(() => vi.fn());
vi.mock("../src/services", () => ({ services: { ping: { testAllSubregions: probe } } }));
let store: typeof import("../src/stores/pingStore").usePingStore;
beforeEach(async () => { vi.resetModules(); probe.mockReset(); store = (await import("../src/stores/pingStore")).usePingStore; });
it("shows endpoint failures without pretending Fortnite is offline", async () => {
  probe.mockResolvedValue([{ regionId: "virginia", latencyMs: null, testedAt: "" }]);
  await store.getState().testAllRegions();
  expect(store.getState().isTesting).toBe(false); expect(store.getState().hasTested).toBe(true);
  expect(store.getState().error).toContain("ICMP may be blocked");
});
it("rejects overlapping user tests and discards results after reset", async () => {
  let finish!: (value: unknown) => void;
  probe.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const first = store.getState().testAllRegions();
  await store.getState().testAllRegions(); expect(probe).toHaveBeenCalledTimes(1);
  store.getState().resetTest(); finish([{ regionId: "virginia", latencyMs: 30, testedAt: "" }]); await first;
  expect(store.getState().hasTested).toBe(false); expect(store.getState().values).toEqual([]);
});
it("retains separate subregion and regional readings", async () => {
  probe.mockResolvedValue([{ regionId: "virginia", latencyMs: 30, testedAt: "" }, { regionId: "ohio", latencyMs: 42, testedAt: "" }]);
  await store.getState().testAllRegions();
  expect(store.getState().values[0]).toBe(30); expect(store.getState().subregionValues.ohio).toBe(42);
  expect(store.getState().error).toBeNull();
});
