import { BaseDirectory, exists, mkdir, readTextFile, writeTextFile, copyFile, rename } from "@tauri-apps/plugin-fs";
import type { BenchmarkResult, StoredBenchmark } from "../types/services";
const DIRECTORY = "benchmarks";
const FILE = "benchmarks/fortcy-benchmarks.json";
const options = { baseDir: BaseDirectory.AppData };
const moveOptions = { oldPathBaseDir: BaseDirectory.AppData, newPathBaseDir: BaseDirectory.AppData };
const metrics = ["averageFps", "gpuTemperatureC", "cpuTemperatureC", "mouseInputLatencyMs", "allInputLatencyMs", "averagePingMs", "gameServerPingMs"] as const;
export function validateBenchmarks(value: unknown): StoredBenchmark[] {
  if (!Array.isArray(value)) throw new Error("Benchmark history is damaged. Existing files were not changed.");
  for (const item of value) {
    const result = item?.result;
    if (!result || typeof result.id !== "string" || !result.id || typeof result.startedAt !== "string" ||
        !Number.isFinite(Date.parse(result.startedAt)) ||
        (result.completedAt !== null && (typeof result.completedAt !== "string" || !Number.isFinite(Date.parse(result.completedAt)))) ||
        (result.matchRegion !== null && typeof result.matchRegion !== "string") ||
        (result.serverLocation !== null && typeof result.serverLocation !== "string") || !result.metrics ||
        metrics.some(key => result.metrics[key] !== null && (typeof result.metrics[key] !== "number" || !Number.isFinite(result.metrics[key]) || result.metrics[key] < 0))) {
      throw new Error("Benchmark history contains an invalid record. Existing files were not changed.");
    }
  }
  return value as StoredBenchmark[];
}
export interface StorageManager {
  saveBenchmark(result: BenchmarkResult): Promise<void>;
  getBenchmarks(): Promise<StoredBenchmark[]>;
  getLatestBenchmark(): Promise<StoredBenchmark | null>;
  clearBenchmarks(): Promise<void>;
}
export class TauriStorageManager implements StorageManager {
  private pending: Promise<void> = Promise.resolve();
  private async read(): Promise<StoredBenchmark[]> {
    await mkdir(DIRECTORY, { ...options, recursive: true });
    if (!(await exists(FILE, options))) {
      // Recover a valid prior/staged file when a crash removed the primary file.
      let damaged = false;
      for (const candidate of [FILE + ".tmp", FILE + ".bak"]) {
        if (!(await exists(candidate, options))) continue;
        const text = await readTextFile(candidate, options);
        let records: StoredBenchmark[];
        try { records = validateBenchmarks(JSON.parse(text)); }
        catch { damaged = true; continue; }
        // Restore the primary before the next save can reuse the staging path.
        await copyFile(candidate, FILE, { fromPathBaseDir: BaseDirectory.AppData, toPathBaseDir: BaseDirectory.AppData });
        return records;
      }
      if (damaged) throw new Error("Unable to recover match history. The original files are unchanged.");
      return [];
    }
    return validateBenchmarks(JSON.parse(await readTextFile(FILE, options)));
  }
  private async write(benchmarks: StoredBenchmark[]): Promise<void> {
    validateBenchmarks(benchmarks);
    await mkdir(DIRECTORY, { ...options, recursive: true });
    // Write and validate first, preserve the prior file, then atomically replace.
    const temp = FILE + ".tmp";
    await writeTextFile(temp, JSON.stringify(benchmarks), options);
    validateBenchmarks(JSON.parse(await readTextFile(temp, options)));
    if (await exists(FILE, options)) await copyFile(FILE, FILE + ".bak", { fromPathBaseDir: BaseDirectory.AppData, toPathBaseDir: BaseDirectory.AppData });
    await rename(temp, FILE, moveOptions);
  }
  private enqueue(work: () => Promise<void>): Promise<void> {
    const operation = this.pending.then(work);
    this.pending = operation.catch(() => undefined);
    return operation;
  }
  saveBenchmark(result: BenchmarkResult): Promise<void> {
    return this.enqueue(async () => {
      const records = await this.read();
      validateBenchmarks([{ result }]);
      if (records.some(record => record.result.id === result.id)) return;
      records.push({ result });
      await this.write(records);
    });
  }
  getBenchmarks(): Promise<StoredBenchmark[]> {
    const read = this.pending.then(() => this.read());
    this.pending = read.then(() => undefined, () => undefined);
    return read;
  }
  async getLatestBenchmark(): Promise<StoredBenchmark | null> { const records = await this.getBenchmarks(); return records[records.length - 1] ?? null; }
  clearBenchmarks(): Promise<void> { return this.enqueue(async () => { await this.read(); await this.write([]); }); }
}
