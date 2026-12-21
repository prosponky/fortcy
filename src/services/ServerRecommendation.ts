import type { StoredBenchmark } from "../types/services";
export interface ServerRecommendation { games: number; region: string; ping: number; comparedServers: number }
export function recommendServer(records: StoredBenchmark[], now = Date.now()): ServerRecommendation | null {
  const grouped = new Map<string, number[]>();
  for (const { result } of records) {
    const ping = result.metrics.gameServerPingMs;
    if (!result.completedAt || !result.serverLocation || ping === null || !Number.isFinite(ping) || ping < 0) continue;
    const date = Date.parse(result.completedAt);
    if (!Number.isFinite(date) || date > now || now - date > 30 * 86400000) continue;
    const label = result.serverLocation.trim().toUpperCase();
    if (!label || label === "UNKNOWN") continue;
    grouped.set(label, [...(grouped.get(label) ?? []), ping]);
  }
  const candidates = [...grouped].filter(([, pings]) => pings.length >= 2).map(([region, pings]) => ({
    region, games: pings.length, ping: Math.round(pings.reduce((sum, ping) => sum + ping, 0) / pings.length),
  })).sort((a, b) => a.ping - b.ping);
  return candidates.length ? { ...candidates[0], comparedServers: candidates.length } : null;
}
