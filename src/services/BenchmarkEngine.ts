export interface BenchmarkEngine {
  start(): Promise<void>; stop(): Promise<void>; isRunning(): boolean;
}
// Session lifecycle only. Metrics are collected by the native services/store,
// not manufactured by a placeholder benchmark.
export class BenchmarkSession implements BenchmarkEngine {
  private running = false;
  async start(): Promise<void> { this.running = true; }
  async stop(): Promise<void> { this.running = false; }
  isRunning(): boolean { return this.running; }
}
