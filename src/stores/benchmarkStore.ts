import { create } from "zustand";
import { services, getPingRegionFromMatchmakingCode } from "../services";
import type { BenchmarkMetrics, BenchmarkResult } from "../types/services";
import type { FortniteMatchStatus } from "../services/FortniteDetectionService";
import { useResultsStore } from "./resultsStore";
type MatchState = "waiting" | "in_match" | "match_ended";
interface BenchmarkState extends BenchmarkMetrics {
  hasUnsavedResults: boolean; isRunning: boolean; benchmarkStartedAt: string | null;
  matchState: MatchState; logFound: boolean; isCheckingMatch: boolean;
  matchId: string | null; matchRegion: string | null;
  gameServerIp: string | null; gameServerPort: number | null;
  serverLocation: string | null;
  isInputLatencySampling: boolean; monitoringError: string | null;
  startBenchmark: () => Promise<void>; stopBenchmark: () => Promise<void>;
  checkMatchState: () => Promise<void>; sampleMatchPing: () => Promise<void>;
  sampleTemperatures: () => Promise<void>; sampleInputLatency: () => Promise<void>;
  setMetrics: (metrics: Partial<BenchmarkMetrics>) => void; resetBenchmark: () => void;
}
const emptyMetrics: BenchmarkMetrics = { averageFps: null, gpuTemperatureC: null, cpuTemperatureC: null,
  mouseInputLatencyMs: null, allInputLatencyMs: null, averagePingMs: null, gameServerPingMs: null };
const initialState = { ...emptyMetrics, hasUnsavedResults: false, isRunning: false, benchmarkStartedAt: null,
  matchState: "waiting" as MatchState, logFound: false, isCheckingMatch: false, matchId: null,
  matchRegion: null, gameServerIp: null, gameServerPort: null,
  serverLocation: null, isInputLatencySampling: false, monitoringError: null };
type Sample = { total: number; count: number };
export const useBenchmarkStore = create<BenchmarkState>((set, get) => {
  let runId: string | null = null;
  let pingBusy = false, temperatureBusy = false, inputBusy = false, checking = false;
  let lastTemperatureAt = 0;
  let totals: Partial<Record<keyof BenchmarkMetrics, Sample>> = {};
  const pendingResults: BenchmarkResult[] = [];
  const valid = (value: number | null): value is number => value !== null && Number.isFinite(value) && value >= 0;
  const active = (id: string | null) => id !== null && runId === id && get().isRunning;
  const add = (key: keyof BenchmarkMetrics, value: number | null, weight = 1) => {
    if (!valid(value) || !Number.isFinite(weight) || weight <= 0) return;
    const sample = totals[key] ?? { total: 0, count: 0 };
    sample.total += value * weight; sample.count += weight; totals[key] = sample;
    set({ [key]: Math.round(sample.total / sample.count * 100) / 100 });
  };
  const begin = async () => {
    if (get().isRunning) return;
    await services.benchmark.start();
    runId = crypto.randomUUID(); totals = {}; lastTemperatureAt = 0;
    set({ ...emptyMetrics, benchmarkStartedAt: new Date().toISOString(), isRunning: true });
  };
  const finish = async () => {
    if (!get().isRunning) return;
    const state = get();
    runId = null;
    // Stop immediately, even when optional metrics are missing or disk saves fail.
    set({ isRunning: false, hasUnsavedResults: true, benchmarkStartedAt: null });
    await services.benchmark.stop();
    pendingResults.push({
      id: crypto.randomUUID(), startedAt: state.benchmarkStartedAt ?? new Date().toISOString(),
      completedAt: new Date().toISOString(), matchRegion: state.matchRegion, serverLocation: state.serverLocation,
      metrics: Object.fromEntries(Object.keys(emptyMetrics).map(key => [key, state[key as keyof BenchmarkMetrics]])) as unknown as BenchmarkMetrics,
    });
  };
  const savePending = async () => {
    while (pendingResults.length) {
      await useResultsStore.getState().saveResult(pendingResults[0]);
      pendingResults.shift();
      set({ hasUnsavedResults: pendingResults.length > 0 });
    }
  };
  const metadata = (status: FortniteMatchStatus) => ({
    matchId: status.matchId, matchRegion: status.region, gameServerIp: status.gameServerIp,
    gameServerPort: status.gameServerPort,
    serverLocation: status.serverLocation,
  });
  return {
    ...initialState,
    startBenchmark: begin,
    stopBenchmark: async () => { await finish(); await savePending(); },
    sampleInputLatency: async () => {
      if (!get().isRunning || get().matchState !== "in_match" || inputBusy) return;
      const id = runId; inputBusy = true; set({ isInputLatencySampling: true });
      try {
        const reading = await services.inputLatency.measure();
        if (active(id) && reading.available) add("allInputLatencyMs", reading.averageLatencyMs, reading.sampleCount);
      } catch { /* Optional Windows queue measurements remain unavailable. */ }
      finally { inputBusy = false; set({ isInputLatencySampling: false }); }
    },
    sampleTemperatures: async () => {
      if (!get().isRunning || get().matchState !== "in_match" || temperatureBusy || Date.now() - lastTemperatureAt < 10000) return;
      const id = runId; temperatureBusy = true; lastTemperatureAt = Date.now();
      try {
        const reading = await services.hardwareMonitoring.getTemperatures();
        if (!active(id)) return;
        if (reading.cpuAvailable) add("cpuTemperatureC", reading.cpuTemperatureC);
        if (reading.gpuAvailable) add("gpuTemperatureC", reading.gpuTemperatureC);
      } catch { /* Unsupported sensors remain unavailable. */ }
      finally { temperatureBusy = false; }
    },
    sampleMatchPing: async () => {
      if (!get().isRunning || get().matchState !== "in_match" || pingBusy) return;
      const id = runId, state = get(); pingBusy = true;
      const region = getPingRegionFromMatchmakingCode(state.matchRegion);
      try {
        await Promise.all([
          region ? services.ping.testRegion(region).then(result => { if (active(id)) add("averagePingMs", result.latencyMs); }).catch(() => undefined) : Promise.resolve(),
          state.gameServerIp ? services.ping.testGameServer(state.gameServerIp).then(result => { if (active(id)) add("gameServerPingMs", result.latencyMs); }).catch(() => undefined) : Promise.resolve(),
        ]);
      } finally { pingBusy = false; }
    },
    checkMatchState: async () => {
      if (checking) return; checking = true; set({ isCheckingMatch: true });
      try {
        const status = await services.fortnite.getMatchState();
        const changed = status.state === "in_match" && get().matchId !== null && status.matchId !== get().matchId;
        if (get().isRunning && (status.state !== "in_match" || changed)) {
          if (status.state === "match_ended" && status.matchId === get().matchId && valid(status.averageFps)) set({ averageFps: status.averageFps });
          await finish();
        }
        if (status.state === "waiting") {
          set({ ...emptyMetrics, matchId: null, matchRegion: null, gameServerIp: null, gameServerPort: null, serverLocation: null });
        }
        set({ matchState: status.state, logFound: status.logFound });
        if (status.state === "in_match") {
          if (!get().isRunning) await begin();
          set({ ...metadata(status), averageFps: valid(status.averageFps) ? status.averageFps : get().averageFps });
          void get().sampleMatchPing(); void get().sampleTemperatures(); void get().sampleInputLatency();
        }
        await savePending();
        set({ monitoringError: null });
      } catch (error) { set({ monitoringError: error instanceof Error ? error.message : String(error) }); }
      finally { checking = false; set({ isCheckingMatch: false }); }
    },
    setMetrics: metrics => set(metrics),
    resetBenchmark: () => {
      // Invalidate unfinished samplers without allowing overlapping native sidecars.
      runId = null; totals = {}; lastTemperatureAt = 0;
      void services.benchmark.stop().catch(() => undefined);
      set({ ...initialState, hasUnsavedResults: pendingResults.length > 0, isInputLatencySampling: inputBusy });
    },
  };
});
