import { beforeEach, expect, it, vi } from "vitest";
const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
import { fortniteSubregions, fortnitePingRegions, getPingRegionFromMatchmakingCode, subregionsFor, summarizeRegion, TauriPingService } from "../src/services/PingService";
beforeEach(() => { invoke.mockReset(); });
it("tracks all 16 documented Epic subregion endpoints, including Middle East", () => {
  expect(fortniteSubregions).toHaveLength(16);
  expect(new Set(fortniteSubregions.map(item => item.host)).size).toBe(16);
  expect(subregionsFor("north-america").map(item => item.name)).toEqual(["Virginia", "Ohio", "Iowa", "Texas", "Mexico", "Northern California", "Oregon"]);
  expect(subregionsFor("middle-east")).toHaveLength(3);
  expect(fortniteSubregions.every(item => /^ping-[a-z]+\.ds\.on\.epicgames\.com$/.test(item.host))).toBe(true);
});
it("supports new regional names and old match-log region codes", () => {
  expect(getPingRegionFromMatchmakingCode("North America")?.id).toBe("north-america");
  expect(getPingRegionFromMatchmakingCode(" NA ")?.id).toBe("north-america");
  expect(getPingRegionFromMatchmakingCode("NAE")?.id).toBe("na-east");
  expect(subregionsFor("na-east").map(item => item.id)).toEqual(["virginia", "ohio"]);
  expect(getPingRegionFromMatchmakingCode("Middle-East")?.id).toBe("middle-east");
  expect(getPingRegionFromMatchmakingCode("unknown")).toBeNull();
});
it("computes regional minimum only from matching valid readings", () => {
  const readings = [{ regionId: "virginia", latencyMs: 30, testedAt: "" }, { regionId: "ohio", latencyMs: 42, testedAt: "" },
    { regionId: "tokyo", latencyMs: 1, testedAt: "" }, { regionId: "texas", latencyMs: -5, testedAt: "" }];
  expect(summarizeRegion(fortnitePingRegions[0], readings).latencyMs).toBe(30);
  expect(summarizeRegion(fortnitePingRegions[0], []).latencyMs).toBeNull();
});
it("isolates failed endpoints and preserves ordered results", async () => {
  invoke.mockImplementation(async (_command, { host }) => { if (host.includes("ping-oh.")) throw new Error("DNS failure"); return { latencyMs: 31 }; });
  const readings = await new TauriPingService().testAllSubregions();
  expect(readings.map(item => item.regionId)).toEqual(fortniteSubregions.map(item => item.id));
  expect(readings.find(item => item.regionId === "ohio")?.latencyMs).toBeNull();
  expect(readings.find(item => item.regionId === "virginia")?.latencyMs).toBe(31);
});
it("bounds probes to four workers", async () => {
  let active = 0, maximum = 0;
  invoke.mockImplementation(async () => { active++; maximum = Math.max(maximum, active); await new Promise(resolve => setTimeout(resolve, 1)); active--; return { latencyMs: 12 }; });
  await new TauriPingService().testAllSubregions();
  expect(maximum).toBe(4); expect(active).toBe(0);
});
it("does not report invalid native readings as fast responses", async () => {
  invoke.mockResolvedValue({ latencyMs: NaN });
  expect((await new TauriPingService().testAllSubregions()).every(item => item.latencyMs === null)).toBe(true);
});
it("tests each endpoint once when summarizing all regions", async () => {
  invoke.mockResolvedValue({ latencyMs: 22 });
  const results = await new TauriPingService().testAllRegions(fortnitePingRegions);
  expect(invoke).toHaveBeenCalledTimes(16); expect(results).toHaveLength(6);
  expect(results.every(item => item.latencyMs === 22)).toBe(true);
});
