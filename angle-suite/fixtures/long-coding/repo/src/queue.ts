import type { Clock, Job } from "./types.ts";

export class JobQueue<T = unknown> {
  private jobs: Job<T>[] = [];

  constructor(private readonly clock: Clock = { now: () => Date.now() }) {}

  enqueue(id: string, payload: T, runAt?: number): Job<T> {
    const job: Job<T> = { id, attempt: 1, runAt: runAt ?? this.clock.now(), payload };
    this.jobs.push(job);
    return job;
  }

  /** Remove and return jobs whose runAt is at or before now, oldest runAt first. */
  drain(now: number = this.clock.now(), limit = Number.POSITIVE_INFINITY): Job<T>[] {
    const due = this.jobs.filter((job) => job.runAt <= now);
    due.sort((a, b) => a.runAt - b.runAt || a.id.localeCompare(b.id));
    const taken = due.slice(0, Math.max(0, limit));
    const takenIds = new Set(taken.map((job) => job.id));
    this.jobs = this.jobs.filter((job) => !takenIds.has(job.id));
    return taken;
  }

  size(): number {
    return this.jobs.length;
  }

  peek(): readonly Job<T>[] {
    return this.jobs;
  }
}
