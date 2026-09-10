import { describe, expect, it } from "vitest";
import { describeBackground } from "./background";

describe("describeBackground", () => {
  it("names each state with the popup's separator", () => {
    expect(describeBackground({ kind: "idle" }, { background: true, hasTab: true })).toBe("Background · idle");
    expect(describeBackground({ kind: "waiting", count: 4 }, { background: true, hasTab: true })).toBe("Background · 4 waiting");
    expect(describeBackground({ kind: "waiting", count: 4 }, { background: true, hasTab: false })).toBe("Background · waiting for a Bandcamp tab");
    expect(describeBackground({ kind: "paused", untilMs: 40_000 }, { background: true, hasTab: true })).toBe("Background · paused, retrying in about a minute");
    expect(describeBackground({ kind: "paused", untilMs: 5 * 60_000 }, { background: true, hasTab: true })).toBe("Background · paused, retrying in 5 minutes");
    expect(describeBackground({ kind: "budget", untilMs: 1 }, { background: true, hasTab: true })).toBe("Background · done for this hour");
    expect(describeBackground({ kind: "waiting", count: 9 }, { background: false, hasTab: true })).toBe("Background · off");
  });
});

describe("describeStorage and formatBytes (2026-09-10)", () => {
  it("formats bytes to the nearest unit and names the queue's size", async () => {
    const { formatBytes, describeStorage } = await import("./background");
    expect(formatBytes(0)).toBe("0 KB");
    expect(formatBytes(900)).toBe("1 KB");
    expect(formatBytes(12_345)).toBe("12 KB");
    expect(formatBytes(1_234_567)).toBe("1.2 MB");
    expect(formatBytes(2_500_000_000)).toBe("2.3 GB");
    expect(describeStorage(1_234_567, 84)).toBe("Storage · 1.2 MB · 84 tasks in the queue");
    expect(describeStorage(12_345, 1)).toBe("Storage · 12 KB · 1 task in the queue");
    expect(describeStorage(12_345, 0)).toBe("Storage · 12 KB · queue empty");
    expect(describeStorage(null, 3)).toBe("Storage · unknown · 3 tasks in the queue");
  });
});
