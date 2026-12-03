import { describe, expect, it, vi } from "vitest";
import { DEFAULT_COLL_SELECTION } from "./rank";
import { controlsProps, type RowState } from "./controls";

const state = (over: Partial<RowState> = {}): RowState => ({ selection: DEFAULT_COLL_SELECTION, count: 3918, read: 0, complete: false, shown: 0, counts: null, phase: "idle", buyers: null, knownLists: 0, announce: "", ...over });
const h = () => ({ onOrder: vi.fn(), onFilter: vi.fn(), onRead: vi.fn(), onStop: vi.fn(), onBuyers: vi.fn(), onStopBuyers: vi.fn(), onClear: vi.fn(), onTaste: vi.fn() });
const texts = (p: ReturnType<typeof controlsProps>) => (p.lines ?? []).map((l) => [l.text, l.action?.label ?? null]);

describe("the row's props (013 H9)", () => {
  it("names the three orders both ways and the five filters with their solo counts", () => {
    const p = controlsProps(state({ read: 9, selection: { ...DEFAULT_COLL_SELECTION, order: "following", reversed: true }, counts: { notOwned: 1, purchasable: 2, albumsOnly: 3, unheard: 4, following: 5 } }), h());
    expect(p.orders!.map((o) => o.label)).toEqual(["Purchase order", "Supporters", "Bought by fans you follow", "Random"]);
    expect(p.orders![2]!.names).toEqual({ forward: "Bought by fans you follow, most first", reversed: "Bought by fans you follow, fewest first" });
    expect(p.order).toBe("following"); expect(p.reversed).toBe(true);
    expect(p.filters!.map((f) => [f.label, f.count])).toEqual([["Not in my collection", 1], ["Purchasable", 2], ["Albums only", 3], ["Unheard only", 4], ["Has a buyer you follow", 5]]);
  });
  it("live pass: no filter counts before anything is read (a 0 reads as a fact about the collection)", () => {
    const p = controlsProps(state({ read: 0, counts: { notOwned: 0, purchasable: 0, albumsOnly: 0, unheard: 0, following: 0 }, phase: "press" }), h());
    expect(p.filters!.every((f) => f.count === undefined)).toBe(true);
  });
  it("the state line without a count says how many were read so far, never a question mark", () => {
    expect(controlsProps(state({ read: 1200, complete: false, shown: 84, phase: "partial", count: undefined }), h()).status).toBe("84 shown · 1,200 read so far");
  });
  it("the state line: shown of read when whole, shown and read of the count while partial", () => {
    expect(controlsProps(state({ read: 312, complete: true, shown: 84, count: 312 }), h()).status).toBe("84 of 312 shown");
    const p = controlsProps(state({ read: 1200, complete: false, shown: 84, phase: "partial" }), h());
    expect(p.status).toBe("84 shown · 1,200 read of 3,918");
    expect(texts(p)).toContainEqual(["Sorted over the 1,200 read so far", "Read the rest"]);
  });
  it("an order the grid is not in yet is not drawn as chosen: until the collection is read the row shows Purchase order, and the line offers the read (the live pass, 2026-11-19)", () => {
    const chosen = { ...DEFAULT_COLL_SELECTION, order: "supporters" as const, reversed: true };
    for (const phase of ["press", "private", "empty", "error", "off"] as const) {
      const p = controlsProps(state({ phase, selection: chosen }), h());
      expect([phase, p.order, p.reversed]).toEqual([phase, "purchase", false]);
    }
    expect(texts(controlsProps(state({ phase: "press", selection: chosen }), h()))).toEqual([["Supporters needs the whole collection", "Read all 3,918 to sort"]]);
    // Once rows are being sorted, or are, the chosen order is the one drawn.
    const reading = controlsProps(state({ phase: "reading", read: 1200, selection: chosen }), h());
    expect([reading.order, reading.reversed]).toEqual(["supporters", true]);
    const partial = controlsProps(state({ phase: "partial", read: 1200, selection: chosen }), h());
    expect([partial.order, partial.reversed]).toEqual(["supporters", true]);
  });
  it("the press, the read's progress with Stop, and the three refusals", () => {
    const handlers = h();
    const press = controlsProps(state({ phase: "press" }), handlers);
    expect(texts(press)).toEqual([["", "Read all 3,918 to sort"]]);
    press.lines![0]!.action!.onPress(new Event("click"));
    expect(handlers.onRead).toHaveBeenCalled();
    expect(texts(controlsProps(state({ phase: "press", count: undefined }), h()))).toEqual([["", "Read the whole collection to sort"]]);
    expect(texts(controlsProps(state({ phase: "press", selection: { ...DEFAULT_COLL_SELECTION, order: "supporters" } }), h()))).toEqual([["Supporters needs the whole collection", "Read all 3,918 to sort"]]);
    expect(texts(controlsProps(state({ phase: "reading", read: 1200 }), h()))).toEqual([["Reading 1,200 of 3,918", "Stop"]]);
    expect(texts(controlsProps(state({ phase: "private" }), h()))).toEqual([["This fan's collection is private", null]]);
    expect(texts(controlsProps(state({ phase: "empty" }), h()))).toEqual([["Nothing in this collection to sort", null]]);
    expect(texts(controlsProps(state({ phase: "error" }), h()))).toEqual([["Could not read this collection.", "Try again"]]);
  });
  it("the buyer lists: progress with Stop while asking, then how many are known and the next press", () => {
    const sel = { ...DEFAULT_COLL_SELECTION, order: "following" as const };
    expect(texts(controlsProps(state({ selection: sel, read: 450, complete: true, buyers: { running: true, done: 120, of: 450 } }), h()))).toEqual([["Asking for buyers · 120 of 450", "Stop"]]);
    expect(texts(controlsProps(state({ selection: sel, read: 3918, complete: true, knownLists: 900 }), h()))).toEqual([["Buyers known for 900 of 3,918", "Ask for the next 800"]]);
    expect(texts(controlsProps(state({ selection: sel, read: 450, complete: true, knownLists: 340 }), h()))).toEqual([["Buyers known for 340 of 450", "Ask for the other 110"]]);
    expect(texts(controlsProps(state({ selection: sel, read: 450, complete: true, knownLists: 450 }), h()))).toEqual([]);
  });
  it("a combination that keeps nothing says so and offers Clear filters", () => {
    const handlers = h();
    const p = controlsProps(state({ read: 10, complete: true, shown: 0, selection: { ...DEFAULT_COLL_SELECTION, filters: { ...DEFAULT_COLL_SELECTION.filters, unheard: true } } }), handlers);
    expect(texts(p)).toEqual([["Nothing left under these filters", "Clear filters"]]);
    p.lines![0]!.action!.onPress(new Event("click"));
    expect(handlers.onClear).toHaveBeenCalled();
  });
  describe("026: Your taste", () => {
    const tasteSel = { ...DEFAULT_COLL_SELECTION, order: "taste" as const };
    const read = { read: 60, complete: true, shown: 60, count: 60 };
    it("is offered where the build has a server, by one name with its two directions; without it the four orders stay", () => {
      const p = controlsProps(state({ taste: { state: "idle", scored: 0, of: 0 } }), h());
      expect(p.orders!.map((o) => o.label)).toEqual(["Purchase order", "Supporters", "Bought by fans you follow", "Random", "Your taste"]);
      expect(p.orders![4]!.names).toEqual({ forward: "Closest to your taste first", reversed: "Furthest from your taste first" });
      expect(controlsProps(state(), h()).orders!.length).toBe(4);
    });
    it("AC-4: with the grid in Supporters order and Your taste pressed, the mark stays on Supporters and the row says it is sorting, until the scores land", () => {
      const asking = controlsProps(state({ ...read, selection: tasteSel, applied: { order: "supporters", reversed: true }, taste: { state: "asking", scored: 0, of: 60 } }), h());
      expect([asking.order, asking.reversed]).toEqual(["supporters", true]);
      expect(texts(asking)).toEqual([["Sorting by your taste…", null]]);
      expect(asking.status).toBe("60 of 60 shown");
      const landed = controlsProps(state({ ...read, selection: { ...tasteSel, reversed: true }, applied: { order: "taste", reversed: true }, taste: { state: "sorted", scored: 48, of: 60 } }), h());
      expect([landed.order, landed.reversed]).toEqual(["taste", true]);
      expect(landed.status).toBe("Sorted by your taste, 48 of 60 scored · 60 of 60 shown");   // AC-3: a sort over a few of many does not pass for a sort of all
      expect(texts(landed)).toEqual([]);
    });
    it("States: none scored, not connected, nothing built yet and the server away each say their own line, the last with Try again; the mark stays on the order the grid is in", () => {
      const at = (st: "sorted" | "not-connected" | "none" | "away" | "too-many", handlers = h()) => controlsProps(state({ ...read, selection: tasteSel, applied: { order: "purchase", reversed: false }, taste: { state: st, scored: 0, of: 60 } }), handlers);
      expect(texts(at("sorted"))).toEqual([["Nothing here has a score yet.", null]]);
      expect(texts(at("not-connected"))).toEqual([["Your taste needs the Bandpass server.", null]]);
      expect(texts(at("none"))).toEqual([["Your taste is built overnight. Nothing to sort by yet.", null]]);
      expect(texts(at("too-many"))).toEqual([["Your taste: the server did not answer", "Try again"]]);
      const handlers = h(); const away = at("away", handlers);
      expect(texts(away)).toEqual([["Your taste: the server did not answer", "Try again"]]);
      expect(away.order).toBe("purchase"); expect(away.status).toBe("60 of 60 shown");
      away.lines![0]!.action!.onPress(new Event("click"));
      expect(handlers.onTaste).toHaveBeenCalledTimes(1);
    });
    it("until the collection is read the row shows Purchase order and offers the read, as for any order that needs all of it", () => {
      const p = controlsProps(state({ selection: tasteSel, phase: "press", taste: { state: "idle", scored: 0, of: 0 } }), h());
      expect(p.order).toBe("purchase");
      expect(texts(p)).toEqual([["Your taste needs the whole collection", "Read all 3,918 to sort"]]);
    });
  });
});
