import { describe, expect, it, vi } from "vitest";
import { createResultsIndex } from "./results";
import type { DiscoverItem, DiscoverQuery } from "../host/discover";

const item = (id: number): DiscoverItem => ({ key: `a${id}`, itemId: id, type: "a", bandId: 1, title: `T${id}`, artist: "A", artId: 1, featuredTrackId: id * 10, featuredTitle: "F", featuredDuration: 10, trackCount: 2, price: 1, currency: "USD", purchasable: true, preorder: false, owned: false, wishlisted: false });
const q = (slice = "top"): DiscoverQuery => ({ category_id: 0, tag_norm_names: [], geoname_id: 0, slice, time_facet_id: null, followed_bands: false });
const tick = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };

describe("the results index (007 B2)", () => {
  it("fetches page one for a new state, the next cursor only while the grid holds more cards than it knows, never the same page twice, one call in flight", async () => {
    const calls: Array<[string, string]> = [];
    const pages: Record<string, { items: DiscoverItem[]; cursor: string | null }> = { "*": { items: [item(1), item(2)], cursor: "c2" }, c2: { items: [item(3), item(4)], cursor: "c3" }, c3: { items: [item(5)], cursor: null } };
    let resolveFirst: (() => void) | null = null;
    const fetch = vi.fn(async (query: DiscoverQuery, cursor: string) => { calls.push([query.slice, cursor]); if (cursor === "*" && !resolveFirst) await new Promise<void>((r) => { resolveFirst = r; }); return { ok: true as const, value: { ...pages[cursor]!, count: 100 } }; });
    const onChange = vi.fn();
    const index = createResultsIndex({ fetch, onChange });
    void index.syncTo(q(), 2);
    void index.syncTo(q(), 2); // a second ask while the first is in flight
    expect(calls).toEqual([["top", "*"]]);
    resolveFirst!(); await tick();
    expect(index.get(1)?.title).toBe("T1");
    expect(index.size()).toBe(2);
    expect(onChange).toHaveBeenCalled();
    await index.syncTo(q(), 2); // nothing new to ask for
    expect(calls.length).toBe(1);
    await index.syncTo(q(), 4); // view more: one more page
    expect(calls.map((c) => c[1])).toEqual(["*", "c2"]);
    expect(index.size()).toBe(4);
    await index.syncTo(q(), 6); // more than the results hold: the last page, then no cursor left
    expect(calls.map((c) => c[1])).toEqual(["*", "c2", "c3"]);
    await index.syncTo(q(), 9);
    expect(calls.length).toBe(3);
  });
  it("a new state resets and refetches page one; a failed call is not retried until the next ask", async () => {
    const calls: string[] = [];
    let fail = false;
    const fetch = vi.fn(async (query: DiscoverQuery, cursor: string) => { calls.push(`${query.slice}:${cursor}`); if (fail) return { ok: false as const, failure: { kind: "shape" as const } }; return { ok: true as const, value: { items: [item(query.slice === "new" ? 7 : 1)], cursor: null, count: 1 } }; });
    const index = createResultsIndex({ fetch, onChange: () => undefined });
    await index.syncTo(q(), 1);
    expect(index.get(1)).toBeTruthy();
    await index.syncTo(q("new"), 1);
    expect(index.get(1)).toBeUndefined();
    expect(index.get(7)).toBeTruthy();
    expect(calls).toEqual(["top:*", "new:*"]);
    fail = true;
    await index.syncTo(q("rand"), 1);
    expect(calls).toEqual(["top:*", "new:*", "rand:*"]);
    await index.syncTo(q("rand"), 1); // same ask again, still failed: no automatic retry
    expect(calls.length).toBe(3);
    await index.syncTo(q("rand"), 2); // a new ask (more cards) may try again
    expect(calls.length).toBe(4);
  });
});
