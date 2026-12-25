import { describe, expect, test } from "bun:test";
import { JobQueue } from "../src/queue.ts";
import { fixedDelay } from "../src/backoff.ts";

describe("JobQueue", () => {
  test("drains due jobs in runAt order", () => {
    let now = 1000;
    const queue = new JobQueue({ now: () => now });
    queue.enqueue("b", { n: 2 }, 1500);
    queue.enqueue("a", { n: 1 }, 1200);
    queue.enqueue("c", { n: 3 }, 2000);

    expect(queue.drain(1300).map((job) => job.id)).toEqual(["a"]);
    now = 1600;
    expect(queue.drain().map((job) => job.id)).toEqual(["b"]);
    expect(queue.size()).toBe(1);
  });

  test("keeps future jobs and respects limit", () => {
    const queue = new JobQueue({ now: () => 100 });
    for (let i = 0; i < 5; i++) queue.enqueue(`job-${i}`, i, 50 + i);
    const taken = queue.drain(100, 2);
    expect(taken.map((job) => job.id)).toEqual(["job-0", "job-1"]);
    expect(queue.size()).toBe(3);
  });

  test("fixed delay helper stays linear", () => {
    expect(fixedDelay(100, 0)).toBe(100);
    expect(fixedDelay(100, 2)).toBe(200);
    expect(fixedDelay(100, 4)).toBe(400);
  });
});
