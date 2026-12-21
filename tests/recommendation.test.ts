import { expect, it } from "vitest";
import { recommendServer } from "../src/services/ServerRecommendation";
const now = Date.parse("2026-10-04T12:00:00Z");
const record = (server: string, ping: number | null, regionPing = 5) => ({ result: { id: Math.random().toString(), startedAt: new Date(now - 100000).toISOString(), completedAt: new Date(now - 1000).toISOString(),
  matchRegion: "NAE", serverLocation: server, metrics: { averageFps: null, cpuTemperatureC: null, gpuTemperatureC: null, allInputLatencyMs: null, mouseInputLatencyMs: null, gameServerPingMs: ping, averagePingMs: regionPing } } });
it("does not mix region endpoint RTT with real server RTT", () => { expect(recommendServer([record("Virginia", null), record("Virginia", null)], now)).toBeNull(); });
it("requires two samples per candidate and compares their averages", () => {
  const recommendation = recommendServer([record("Virginia", 30), record("Virginia", 32), record("Ohio", 44), record("Ohio", 46), record("Dallas", 1)], now);
  expect(recommendation).toEqual({ region: "VIRGINIA", ping: 31, games: 2, comparedServers: 2 });
});
it("labels a single observed server as only one candidate", () => {
  expect(recommendServer([record("Virginia", 30), record("Virginia", 32)], now)?.comparedServers).toBe(1);
});
it("ignores stale results", () => { const sample = record("Virginia", 30); sample.result.completedAt = new Date(now - 31 * 86400000).toISOString(); expect(recommendServer([sample, sample], now)).toBeNull(); });
