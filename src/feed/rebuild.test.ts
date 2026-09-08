import { describe, expect, it, vi } from "vitest";
import { rebuild, type RebuildDeps, type RebuildEvent } from "./rebuild";

function deps(over: Partial<RebuildDeps> = {}): RebuildDeps & { events: RebuildEvent[] } {
  const events: RebuildEvent[] = [];
  return {
    events,
    walk: vi.fn(async () => ({ stopped: "covered" as const, inRange: 40 })),
    loadCards: vi.fn(async () => "covered" as const),
    matches: vi.fn(() => true),
    rank: vi.fn(() => ({ shown: 30, total: 40 })),
    apply: vi.fn(),
    scrollToReceipt: vi.fn(),
    onEvent: (e: RebuildEvent) => events.push(e),
    ...over,
  };
}

describe("rebuild pipeline (003 AC-5, AC-7, AC-8)", () => {
  it("runs walk, load cards, rank, apply, scroll, in that order, and reports each step", async () => {
    const order: string[] = [];
    const d = deps({
      walk: vi.fn(async () => { order.push("walk"); return { stopped: "covered" as const, inRange: 40 }; }),
      loadCards: vi.fn(async () => { order.push("loadCards"); return "covered" as const; }),
      rank: vi.fn(() => { order.push("rank"); return { shown: 30, total: 40 }; }),
      apply: vi.fn(() => { order.push("apply"); }),
      scrollToReceipt: vi.fn(() => { order.push("scrollToReceipt"); }),
    });
    const r = await rebuild(d);
    expect(order).toEqual(["walk", "loadCards", "rank", "apply", "scrollToReceipt"]);
    expect(r).toEqual({ ok: true, walkStopped: "covered", loadStopped: "covered", shown: 30, total: 40 });
    expect(d.events.map((e) => e.step)).toEqual(["walk", "load", "apply", "done"]);
  });
  it("passes the walk's in-range count to load cards as the wanted count", async () => {
    const d = deps({ walk: vi.fn(async () => ({ stopped: "end" as const, inRange: 123 })) });
    await rebuild(d);
    expect((d.loadCards as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toBe(123);
  });
  it("stops after the walk when cancelled or rate limited, without touching the page", async () => {
    for (const stopped of ["cancelled", "rate-limited", "network"] as const) {
      const d = deps({ walk: vi.fn(async () => ({ stopped, inRange: 5 })) });
      const r = await rebuild(d);
      expect(r).toEqual({ ok: false, reason: stopped });
      expect(d.loadCards).not.toHaveBeenCalled();
      expect(d.apply).not.toHaveBeenCalled();
    }
  });
  it("aborts before applying when Bandcamp refilled the list, and when load cards was cancelled", async () => {
    let d = deps({ matches: vi.fn(() => false) });
    expect(await rebuild(d)).toEqual({ ok: false, reason: "reset" });
    expect(d.apply).not.toHaveBeenCalled();
    d = deps({ loadCards: vi.fn(async () => "cancelled" as const) });
    expect(await rebuild(d)).toEqual({ ok: false, reason: "cancelled" });
  });
  it("applies on cap and stall, carrying the reason for the receipt's note", async () => {
    const d = deps({ loadCards: vi.fn(async () => "cap" as const) });
    const r = await rebuild(d);
    expect(r).toMatchObject({ ok: true, loadStopped: "cap" });
    expect(d.apply).toHaveBeenCalled();
  });
  it("a throwing step becomes a failed result, never an exception", async () => {
    const d = deps({ rank: vi.fn(() => { throw new Error("boom"); }) });
    expect(await rebuild(d)).toEqual({ ok: false, reason: "error" });
  });
});
