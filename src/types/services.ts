export interface BenchmarkMetrics {
  averageFps: number | null;
  gpuTemperatureC: number | null;
  cpuTemperatureC: number | null;
  mouseInputLatencyMs: number | null;
  allInputLatencyMs: number | null;
  averagePingMs: number | null;
  gameServerPingMs: number | null;
}

export interface BenchmarkResult {
  id: string;
  startedAt: string;
  completedAt: string | null;

  matchRegion: string | null;
  serverLocation: string | null;

  metrics: BenchmarkMetrics;
}

export interface PingRegion {
  id: string;
  name: string;
  location: string;
}

export interface PingResult {
  regionId: string;
  latencyMs: number | null;
  testedAt: string;
}

export interface SettingsBackupInfo {
  exists: boolean;
  backupPath: string | null;
  createdAt: string | null;
}

export interface StoredBenchmark {
  result: BenchmarkResult;
}
