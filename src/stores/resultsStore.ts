import { create } from "zustand";
import { services } from "../services";
import type { BenchmarkResult } from "../types/services";

interface ResultsStore {
  latestResult: BenchmarkResult | null;
  previousResult: BenchmarkResult | null;
  isLoading: boolean;
  error: string | null;
  saveResult(result: BenchmarkResult): Promise<void>;
  loadLatestResult(): Promise<void>;
  clearResults(): Promise<void>;
}

export const useResultsStore = create<ResultsStore>(set => {
  let revision = 0;
  const refresh = async (write?: () => Promise<void>) => {
    const current = ++revision;
    set({ isLoading: true, error: null });
    try {
      if (write) await write();
      const records = await services.storage.getBenchmarks();
      if (revision === current) set({
        latestResult: records[records.length - 1]?.result ?? null,
        previousResult: records[records.length - 2]?.result ?? null,
      });
    } catch (error) {
      if (revision === current) set({ error: error instanceof Error ? error.message : String(error) });
      if (write) throw error;
    } finally {
      if (revision === current) set({ isLoading: false });
    }
  };
  return {
    latestResult: null, previousResult: null, isLoading: false, error: null,
    saveResult: result => refresh(() => services.storage.saveBenchmark(result)),
    loadLatestResult: () => refresh(),
    clearResults: () => refresh(() => services.storage.clearBenchmarks()),
  };
});
