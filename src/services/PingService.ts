import { invoke } from "@tauri-apps/api/core";
import type { PingRegion, PingResult } from "../types/services";

export const SERVER_CATALOG_SOURCE = "https://www.epicgames.com/help/c-34254770/c-38015632/a22355516?lang=en-US";
// Only Epic's currently documented diagnostic endpoints, not game-server IPs.
export interface FortniteSubregion { id: string; name: string; regionId: string; host: string }
export const fortniteSubregions: FortniteSubregion[] = [
  { id: "virginia", name: "Virginia", regionId: "north-america", host: "ping-va.ds.on.epicgames.com" },
  { id: "ohio", name: "Ohio", regionId: "north-america", host: "ping-oh.ds.on.epicgames.com" },
  { id: "iowa", name: "Iowa", regionId: "north-america", host: "ping-ia.ds.on.epicgames.com" },
  { id: "texas", name: "Texas", regionId: "north-america", host: "ping-tx.ds.on.epicgames.com" },
  { id: "mexico", name: "Mexico", regionId: "north-america", host: "ping-mx.ds.on.epicgames.com" },
  { id: "northern-california", name: "Northern California", regionId: "north-america", host: "ping-ncal.ds.on.epicgames.com" },
  { id: "oregon", name: "Oregon", regionId: "north-america", host: "ping-or.ds.on.epicgames.com" },
  { id: "united-kingdom", name: "United Kingdom", regionId: "europe", host: "ping-gb.ds.on.epicgames.com" },
  { id: "france", name: "France", regionId: "europe", host: "ping-fr.ds.on.epicgames.com" },
  { id: "germany", name: "Germany", regionId: "europe", host: "ping-de.ds.on.epicgames.com" },
  { id: "sydney", name: "Sydney", regionId: "oceania", host: "ping-syd.ds.on.epicgames.com" },
  { id: "sao-paulo", name: "São Paulo", regionId: "brazil", host: "ping-sao.ds.on.epicgames.com" },
  { id: "tokyo", name: "Tokyo", regionId: "asia", host: "ping-tok.ds.on.epicgames.com" },
  { id: "bahrain", name: "Bahrain", regionId: "middle-east", host: "ping-bah.ds.on.epicgames.com" },
  { id: "mumbai", name: "Mumbai", regionId: "middle-east", host: "ping-mum.ds.on.epicgames.com" },
  { id: "israel", name: "Israel", regionId: "middle-east", host: "ping-il.ds.on.epicgames.com" },
];
export const fortnitePingRegions: PingRegion[] = [
  { id: "north-america", name: "North America", location: "7 subregions" },
  { id: "europe", name: "Europe", location: "3 subregions" },
  { id: "oceania", name: "Oceania", location: "Sydney" },
  { id: "brazil", name: "Brazil", location: "São Paulo" },
  { id: "asia", name: "Asia", location: "Tokyo" },
  { id: "middle-east", name: "Middle East", location: "3 subregions" },
];
// Retain older match-log codes without exposing obsolete aggregate endpoints.
const legacyGroups: Record<string, string[]> = {
  "na-east": ["virginia", "ohio"], "na-central": ["iowa", "texas", "mexico"],
  "na-west": ["northern-california", "oregon"],
};
const aliases: Record<string, string> = { NA: "north-america", NORTHAMERICA: "north-america", NAE: "na-east",
  NAC: "na-central", NAW: "na-west", NAEAST: "na-east", NACENTRAL: "na-central", NAWEST: "na-west",
  EU: "europe", EUROPE: "europe", OCE: "oceania", OCEANIA: "oceania", BR: "brazil", BRAZIL: "brazil",
  ASIA: "asia", ME: "middle-east", MIDEAST: "middle-east", MIDDLEEAST: "middle-east" };
export function getPingRegionFromMatchmakingCode(code: string | null): PingRegion | null {
  if (!code) return null;
  const id = aliases[code.trim().toUpperCase().replace(/[\s_-]/g, "")];
  if (!id) return null;
  return fortnitePingRegions.find(region => region.id === id) ?? { id, name: code.trim(), location: "Legacy match-log region" };
}
export function subregionsFor(regionId: string): FortniteSubregion[] {
  return fortniteSubregions.filter(subregion => subregion.regionId === regionId || legacyGroups[regionId]?.includes(subregion.id));
}
export function summarizeRegion(region: PingRegion, readings: PingResult[]): PingResult {
  const ids = new Set(subregionsFor(region.id).map(subregion => subregion.id));
  const valid = readings.filter(reading => ids.has(reading.regionId) && reading.latencyMs !== null && Number.isFinite(reading.latencyMs) && reading.latencyMs >= 0);
  return { regionId: region.id, latencyMs: valid.length ? Math.min(...valid.map(reading => reading.latencyMs!)) : null, testedAt: new Date().toISOString() };
}
export interface PingService {
  testRegion(region: PingRegion): Promise<PingResult>;
  testGameServer(host: string): Promise<PingResult>;
  testAllRegions(regions: PingRegion[]): Promise<PingResult[]>;
  testAllSubregions(): Promise<PingResult[]>;
}
export class TauriPingService implements PingService {
  private async measure(id: string, host: string): Promise<PingResult> {
    const result = await invoke<{ latencyMs: number | null }>("measure_latency", { host });
    const value = result.latencyMs;
    return { regionId: id, latencyMs: value !== null && Number.isFinite(value) && value >= 0 ? value : null, testedAt: new Date().toISOString() };
  }
  private async probe(subregions: FortniteSubregion[]): Promise<PingResult[]> {
    const readings: PingResult[] = new Array(subregions.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(4, subregions.length) }, async () => {
      while (next < subregions.length) {
        const index = next++, subregion = subregions[index];
        try { readings[index] = await this.measure(subregion.id, subregion.host); }
        catch { readings[index] = { regionId: subregion.id, latencyMs: null, testedAt: new Date().toISOString() }; }
      }
    }));
    return readings;
  }
  async testRegion(region: PingRegion): Promise<PingResult> {
    return summarizeRegion(region, await this.probe(subregionsFor(region.id)));
  }
  testGameServer(host: string): Promise<PingResult> { return this.measure("game-server", host); }
  testAllSubregions(): Promise<PingResult[]> { return this.probe(fortniteSubregions); }
  async testAllRegions(regions: PingRegion[]): Promise<PingResult[]> {
    const readings = await this.testAllSubregions();
    return regions.map(region => summarizeRegion(region, readings));
  }
}
