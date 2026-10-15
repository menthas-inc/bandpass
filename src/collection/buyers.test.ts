import { describe, expect, it } from "vitest";
import type { Task } from "../scheduler/queue";
import { pickBuyerItems, startBuyers } from "./buyers";

const item = (n: number) => ({ key: `a${n}`, type: "a" as const, id: n, bandId: 9 });

describe("the buyer-list run (013 H6)", () => {
  it("picks at most the cap, newest purchases first, skipping items with a fresh list", () => {
    const items = Array.from({ length: 1000 }, (_, i) => item(1000 - i));
    const have = new Set(["a1000", "a998"]);
    const picked = pickBuyerItems(items, (k) => have.has(k), 800);
    expect(picked).toHaveLength(800);
    expect(picked.slice(0, 2).map((i) => i.key)).toEqual(["a999", "a997"]);
  });

  it("enqueues one-page collectors tasks at the background priority, reports progress as the queue drains, ends once, and Stop takes the rest out", async () => {
    let queue: Task[] = [];
    const listeners: Array<() => void> = [];
    const progress: Array<[number, number]> = []; let ended = 0;
    const deps = {
      enqueue: async (tasks: Task[]) => { queue.push(...tasks); listeners.forEach((l) => l()); },
      remove: async (keys: string[]) => { queue = queue.filter((t) => !keys.includes(`${t.kind}:${t.tralbumType}${t.tralbumId}`)); },
      queuedKeys: async () => new Set(queue.map((t) => `${t.kind}:${t.tralbumType}${t.tralbumId}`)),
      onQueueChanged: (cb: () => void) => { listeners.push(cb); return () => undefined; },
      onProgress: (done: number, of: number) => { progress.push([done, of]); },
      onEnd: () => { ended++; },
    };
    const run = await startBuyers([item(3), item(2), item(1)], deps);
    expect(queue).toEqual([3, 2, 1].map((n) => ({ kind: "collectors", tralbumType: "a", tralbumId: n, bandId: 9, priority: 2, pages: 1 })));
    queue = queue.slice(1); listeners.forEach((l) => l()); await new Promise((r) => setTimeout(r, 0));
    expect(progress.at(-1)).toEqual([1, 3]);
    await run.stop();
    expect(queue).toEqual([]);
    expect(ended).toBe(1);
    listeners.forEach((l) => l()); await new Promise((r) => setTimeout(r, 0));
    expect(ended).toBe(1);
  });

  it("ends on its own when the queue holds none of its tasks", async () => {
    let queue: Task[] = []; const listeners: Array<() => void> = []; let ended = 0;
    await startBuyers([item(1)], {
      enqueue: async (t: Task[]) => { queue.push(...t); }, remove: async () => undefined,
      queuedKeys: async () => new Set(queue.map((t) => `${t.kind}:${t.tralbumType}${t.tralbumId}`)),
      onQueueChanged: (cb: () => void) => { listeners.push(cb); return () => undefined; }, onProgress: () => undefined, onEnd: () => { ended++; },
    });
    queue = []; listeners.forEach((l) => l()); await new Promise((r) => setTimeout(r, 0));
    expect(ended).toBe(1);
  });

  it("ends even when the queue ran its tasks before any change was reported (code review)", async () => {
    let ended = 0;
    await startBuyers([item(1)], {
      enqueue: async () => undefined, remove: async () => undefined,
      queuedKeys: async () => new Set<string>(),
      onQueueChanged: () => () => undefined, onProgress: () => undefined, onEnd: () => { ended++; },
    });
    expect(ended).toBe(1);
  });
});

