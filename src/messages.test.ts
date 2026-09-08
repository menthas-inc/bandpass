import { describe, expect, it } from "vitest";
import { PageStateRequest, PageState } from "./messages";

describe("messages", () => {
  it("accepts the one request and rejects anything else", () => {
    expect(PageStateRequest.safeParse({ type: "bandpass/page-state" }).success).toBe(true);
    expect(PageStateRequest.safeParse({ type: "bandpass/other" }).success).toBe(false);
    expect(PageStateRequest.safeParse("bandpass/page-state").success).toBe(false);
  });
  it("accepts the three page states", () => {
    expect(PageState.safeParse({ kind: "feed", stories: 12, mounted: true }).success).toBe(true);
    expect(PageState.safeParse({ kind: "feed-unreadable" }).success).toBe(true);
    expect(PageState.safeParse({ kind: "bandcamp" }).success).toBe(true);
  });
  it("rejects a negative, fractional or oversized story count", () => {
    expect(PageState.safeParse({ kind: "feed", stories: -1, mounted: false }).success).toBe(false);
    expect(PageState.safeParse({ kind: "feed", stories: 1.5, mounted: false }).success).toBe(false);
    expect(PageState.safeParse({ kind: "feed", stories: 10_000_000, mounted: false }).success).toBe(false);
  });
  it("carries nothing but the fields above", () => {
    const r = PageState.safeParse({ kind: "bandcamp", username: "x" });
    expect(r.success).toBe(true);
    expect(r.success && "username" in r.data).toBe(false);
  });
});
