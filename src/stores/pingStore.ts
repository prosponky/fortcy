import { create } from "zustand";
import { services } from "../services";
import { fortnitePingRegions, summarizeRegion } from "../services/PingService";
import type { PingResult } from "../types/services";
interface PingStore {
  isTesting: boolean; hasTested: boolean; values: Array<number | null>;
  subregionValues: Record<string, number | null>; testedAt: string | null; error: string | null;
  testAllRegions: () => Promise<void>; resetTest: () => void;
}
export const usePingStore = create<PingStore>((set, get) => {
  let generation = 0;
  const empty = { isTesting: false, hasTested: false, values: [], subregionValues: {}, testedAt: null, error: null };
  return {
    ...empty,
    testAllRegions: async () => {
      if (get().isTesting) return;
      const current = ++generation;
      set({ ...empty, isTesting: true });
      try {
        const readings: PingResult[] = await services.ping.testAllSubregions();
        if (generation !== current) return;
        const values = fortnitePingRegions.map(region => summarizeRegion(region, readings).latencyMs);
        set({ isTesting: false, hasTested: true, values,
          subregionValues: Object.fromEntries(readings.map(reading => [reading.regionId, reading.latencyMs])),
          testedAt: new Date().toISOString(),
          error: values.every(value => value === null) ? "No endpoints responded. ICMP may be blocked. Fortnite may still be online." : null });
      } catch (error) {
        if (generation === current) set({ ...empty, error: error instanceof Error ? error.message : String(error) });
      }
    },
    resetTest: () => { ++generation; set(empty); },
  };
});
