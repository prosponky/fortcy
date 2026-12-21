import { Activity, Cpu, Gauge, Keyboard, Server, Wifi } from "lucide-react";
import type { BenchmarkMetrics } from "../types/services";

export const metrics = [
  { key: "averageFps", label: "Average FPS", icon: Activity, decimals: 2, unit: "" },
  { key: "allInputLatencyMs", label: "Input queue delay", icon: Keyboard, decimals: 2, unit: " ms" },
  { key: "gameServerPingMs", label: "Server ping", icon: Server, decimals: 0, unit: " ms" },
  { key: "averagePingMs", label: "Region ping", icon: Wifi, decimals: 0, unit: " ms" },
  { key: "gpuTemperatureC", label: "GPU temp", icon: Gauge, decimals: 0, unit: "°C" },
  { key: "cpuTemperatureC", label: "CPU temp", icon: Cpu, decimals: 0, unit: "°C" },
] as const satisfies readonly { key: keyof BenchmarkMetrics; label: string; icon: typeof Activity; decimals: number; unit: string }[];

type Metric = typeof metrics[number];
type Reading = number | null | undefined;

export function formatReading(metric: Metric, value: Reading, idle = false) {
  if (value == null) return idle ? "0" + metric.unit : "—";
  return value.toFixed(metric.decimals) + metric.unit;
}

export function compareReadings(metric: Metric, before: Reading, after: Reading) {
  if (before == null || after == null) return { label: "—", tone: "" };
  // Compare exactly what the player sees, including rounding at the display precision.
  const delta = Number(after.toFixed(metric.decimals)) - Number(before.toFixed(metric.decimals));
  if (!delta) return { label: "Same", tone: "" };
  return {
    label: (delta > 0 ? "↑ " : "↓ ") + formatReading(metric, Math.abs(delta)),
    tone: (metric.key === "averageFps" ? delta > 0 : delta < 0) ? "good" : "bad",
  };
}
