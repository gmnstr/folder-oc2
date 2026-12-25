export interface MetricsSnapshot {
  runs: number;
  failures: number;
  retries: number;
}

export class Metrics {
  private runs = 0;
  private failures = 0;
  private retries = 0;

  recordRun(): void {
    this.runs += 1;
  }

  recordFailure(): void {
    this.failures += 1;
  }

  recordRetry(): void {
    this.retries += 1;
  }

  snapshot(): MetricsSnapshot {
    return { runs: this.runs, failures: this.failures, retries: this.retries };
  }
}
