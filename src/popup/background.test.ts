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
