import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { compareReadings, metrics } from "../src/components/metrics";
import ResultsPage from "../src/pages/results/ResultsPage";
import BenchmarkPage from "../src/pages/benchmark/benchmarkPage";
import SettingsPage from "../src/pages/fortniteSettings/FortniteSettingsPage";
import { useResultsStore } from "../src/stores/resultsStore";
import { useSettingsStore } from "../src/stores/settingsStore";

vi.mock("../src/services", () => ({ services: {} }));
// Server rendering reads Zustand's initial state. Render the test's current snapshot instead.
vi.mock("zustand", async importOriginal => {
  const { create } = await importOriginal<typeof import("zustand")>();
  return { create: (initializer: Parameters<typeof create>[0]) => {
    const store = create(initializer);
    return Object.assign(() => store.getState(), store);
  } };
});
const game = {
  id: "game", startedAt: "2026-10-04T17:00:00Z", completedAt: "2026-10-04T17:10:00Z",
  matchRegion: "NA", serverLocation: "OHIO",
  metrics: {
    averageFps: 180, gpuTemperatureC: null, cpuTemperatureC: null, allInputLatencyMs: 0.2,
    mouseInputLatencyMs: null, averagePingMs: 34, gameServerPingMs: 42,
  },
};
const results = () => renderToStaticMarkup(<MemoryRouter><ResultsPage /></MemoryRouter>);

describe("match and settings screens", () => {
  beforeEach(() => useResultsStore.setState({ latestResult: null, previousResult: null }));
  it("guides new users from empty results to Benchmark", () => {
    expect(results()).toContain('href="/benchmark"');
    const benchmark = renderToStaticMarkup(<BenchmarkPage />);
    expect(benchmark).toContain("Waiting for a match");
    expect(benchmark.match(/<dd>0/g)).toHaveLength(6);
  });
  it("shows a single game without fake comparisons", () => {
    useResultsStore.setState({ latestResult: game });
    expect(results()).toContain("Finish one more match");
    expect(results()).toContain("180.00");
    expect(results()).not.toContain("Same");
  });
  it("compares real values and marks missing data", () => {
    useResultsStore.setState({ latestResult: game, previousResult: { ...game, metrics: { ...game.metrics, averageFps: 160 } } });
    expect(results()).toContain("↑ 20.00");
    expect(results()).toContain("—");
    expect(results()).toContain("Same");
  });
  it("rounds ping before comparing it", () => {
    const ping = metrics.find(metric => metric.key === "gameServerPingMs")!;
    expect(compareReadings(ping, 32.2, 32.4).label).toBe("Same");
    expect(compareReadings(ping, 32.6, 32.4)).toEqual({ label: "↓ 1 ms", tone: "good" });
    expect(compareReadings(ping, null, 0).label).toBe("—");
  });
  it("disables only restore for new users and all actions during import", () => {
    const screen = () => renderToStaticMarkup(<SettingsPage />);
    expect(screen().match(/<button[^>]*disabled/g)).toHaveLength(1);
    useSettingsStore.setState({ isBusy: true });
    expect(screen().match(/<button[^>]*disabled/g)).toHaveLength(5);
    useSettingsStore.setState({ isBusy: false, hasBackup: true });
    expect(screen()).not.toContain('disabled=""');
  });
});
