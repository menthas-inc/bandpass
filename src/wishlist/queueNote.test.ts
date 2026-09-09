import { describe, expect, it } from "vitest";
import { queueNote } from "./queueNote";

describe("queueNote (007 fix: a card says why its tracks are still loading)", () => {
  it("names the pause, the spent budget, or the place in the queue; nothing when the load is next", () => {
    expect(queueNote({ kind: "paused", untilMs: 5 * 60_000 }, 3)).toBe("Paused · retrying in 5 min");
    expect(queueNote({ kind: "paused", untilMs: 20_000 }, 3)).toBe("Paused · retrying in 1 min");
    expect(queueNote({ kind: "budget", untilMs: 10 * 60_000 }, 0)).toBe("Done for this hour · tracks load later");
    expect(queueNote({ kind: "waiting", count: 40 }, 12)).toBe("Loading · 12 ahead in the queue");
    expect(queueNote({ kind: "waiting", count: 40 }, 0)).toBeUndefined();
    expect(queueNote({ kind: "waiting", count: 40 }, null)).toBeUndefined();
    expect(queueNote({ kind: "idle" }, null)).toBeUndefined();
  });
});
