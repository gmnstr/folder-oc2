import { describe, expect, test } from "bun:test";
import { computeBackoffDelay } from "../src/backoff.ts";
import { JobQueue } from "../src/queue.ts";
import { nextRunAt } from "../src/retry.ts";
import type { Job, RetryPolicy } from "../src/types.ts";

describe("computeBackoffDelay", () => {
  test("starts at baseMs on attempt 1", () => {
    expect(computeBackoffDelay(1, 100, 250)).toBe(100);
  });

  test("doubles per attempt and caps at maxMs", () => {
    expect(computeBackoffDelay(2, 100, 250)).toBe(200);
    expect(computeBackoffDelay(3, 100, 250)).toBe(250);
    expect(computeBackoffDelay(9, 100, 250)).toBe(250);
  });

  test("rejects invalid inputs", () => {
    expect(() => computeBackoffDelay(0, 100, 250)).toThrow(RangeError);
    expect(() => computeBackoffDelay(1, -1, 250)).toThrow(RangeError);
    expect(() => computeBackoffDelay(1, 100, 0)).toThrow(RangeError);
  });
});

describe("retry policy", () => {
  const policy: RetryPolicy = { maxAttempts: 3, baseMs: 100, maxMs: 250 };
  const job: Job = { id: "j1", attempt: 1, runAt: 0, payload: null };

  test("schedules attempts up to maxAttempts", () => {
    expect(nextRunAt(job, policy, 1000)).toBe(1200);
    expect(nextRunAt({ ...job, attempt: 2 }, policy, 1000)).toBe(1250);
    expect(nextRunAt({ ...job, attempt: 3 }, policy, 1000)).toBeNull();
  });

  test("queue retry increments attempt and stops at maxAttempts", () => {
    const queue = new JobQueue({ now: () => 1000 });
    const queued = queue.enqueue("a", null, 0);
    const taken = queue.drain(1000);
    expect(taken.length).toBe(1);
    expect(queue.retry(queued, policy, 1000)).toBe(true);
    expect(queued.attempt).toBe(2);
    expect(queued.runAt).toBe(1200);
    const second = queue.drain(1200);
    expect(second.length).toBe(1);
    expect(queue.retry(second[0]!, policy, 1200)).toBe(true);
    expect(second[0]!.attempt).toBe(3);
    const third = queue.drain(2000);
    expect(queue.retry(third[0]!, policy, 2000)).toBe(false);
  });
});
