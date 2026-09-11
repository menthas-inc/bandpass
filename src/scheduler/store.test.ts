import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { enqueue, type Task } from "./queue";
import { readState, updateState } from "./store";

const t = (id: number): Task => ({ kind: "release", tralbumType: "a", tralbumId: id, bandId: 7, priority: 1 });

describe("updateState", () => {
  beforeEach(() => fakeBrowser.reset());
  it("lands every one of a burst of concurrent updates from one context (2026-09-10 night: the recommendations tab asked forty tasks at once and one survived)", async () => {
    await Promise.all(Array.from({ length: 40 }, (_, i) => updateState((s) => enqueue(s, t(i + 1)))));
    expect((await readState()).queue.length).toBe(40);
  });
});
