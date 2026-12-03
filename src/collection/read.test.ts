import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import type { CollectionPage, CollectionPageItem } from "../host/fan";
import type { Result } from "../host/http";
import { planRead, readCollection, type ReadDeps } from "./read";
import { autoFansInHour, noteAutoRead, readCopy, writeCopy, type CollectionCopy } from "./store";

const NOW = 1_760_000_000_000;
const item = (n: number): CollectionPageItem => ({ key: `a${n}`, type: "a", id: n, bandId: 1, albumId: n, artId: n, featuredTrackId: 0, title: `T${n}`, artist: "A", supporters: n, purchasable: true, preorder: false, labelId: 0, genreId: 0, month: 202609, labelName: "" });
/** A collection of `n` items, newest first (a{n} … a1), paged at `size` from a cursor naming the last item's index. */
function collection(n: number, size = 100) {
  const all = Array.from({ length: n }, (_, i) => item(n - i));
  const calls: Array<string | null> = [];
  const fetchPage = vi.fn(async (cursor: string | null): Promise<Result<CollectionPage>> => {
    calls.push(cursor);
    const start = cursor === null ? 0 : Number(cursor);
    const items = all.slice(start, start + size);
    const end = start + items.length;
    return { ok: true, value: { items, viewerOwned: start === 0 ? ["a3"] : [], more: end < all.length, next: String(end), dropped: 0, private: false } };
  });
  return { all, calls, fetchPage };
}
const copyOf = (items: CollectionPageItem[], over: Partial<CollectionCopy> = {}): CollectionCopy => ({ v: 1, readAt: NOW - 1_000, openedAt: NOW, complete: true, count: items.length, items, ...over });
function deps(fetchPage: ReadDeps["fetchPage"], over: Partial<ReadDeps> = {}): ReadDeps & { progress: unknown[] } {
  const progress: unknown[] = [];
  return { pageFanId: 1000001, fetchPage, underLease: (fn) => fn(), isVisible: () => true, background: () => true, now: () => NOW, sleep: async () => undefined, onProgress: (p) => { progress.push(p); }, progress, ...over };
}

describe("026 (host-page review 2): a read that pages by fewer than it asked for", () => {
  beforeEach(() => { fakeBrowser.reset(); });
  it("a wishlist that answers twenty a call is read whole: the bound on calls comes from what the first page returned, not from the size asked", async () => {
    const w = collection(143, 20);
    const out = await readCollection(deps(w.fetchPage), { kind: "full", auto: false }, 143);
    expect(out.state).toBe("done"); expect(out.complete).toBe(true);
    expect(out.items.length).toBe(143); expect(w.calls.length).toBe(8);
  });
  it("one whose pages stop short of the count is a part, and says so: not complete, its cursor kept for the rest", async () => {
    const w = collection(143, 20);
    const out = await readCollection(deps(w.fetchPage), { kind: "full", auto: false }, 60);   // a count that undersells: the bound trips
    expect(out.complete).toBe(false); expect(out.state).toBe("changed");
    expect(out.items.length).toBeLessThan(143);
  });
});

describe("planRead (013 AC-4, AC-5)", () => {
  it("auto under 500 with a count and room in the hour; a press otherwise", () => {
    expect(planRead(null, 499, { autoFansInHour: 0, pressed: false })).toEqual({ kind: "full", auto: true });
    expect(planRead(null, 500, { autoFansInHour: 0, pressed: false })).toEqual({ kind: "press" });
    expect(planRead(null, undefined, { autoFansInHour: 0, pressed: false })).toEqual({ kind: "press" });
    expect(planRead(null, 10, { autoFansInHour: 20, pressed: false })).toEqual({ kind: "press" });
    expect(planRead(null, 3918, { autoFansInHour: 0, pressed: true })).toEqual({ kind: "full", auto: false });
  });
  it("a complete copy is refreshed whatever the size; a falling count reads anew; an incomplete copy is continued under the same rules", () => {
    const c = copyOf([item(3), item(2), item(1)]);
    expect(planRead(c, 3918, { autoFansInHour: 0, pressed: false })).toEqual({ kind: "refresh", copy: c, auto: true });
    // The hour's twenty fans spent: the copy shows as it is, nothing is asked (host-page review).
    expect(planRead(c, 3918, { autoFansInHour: 20, pressed: false })).toEqual({ kind: "none" });
    expect(planRead(c, 2, { autoFansInHour: 0, pressed: false })).toEqual({ kind: "full", auto: true, dropped: true });
    const part = copyOf([item(3)], { complete: false, count: 3918 });
    expect(planRead(part, 3918, { autoFansInHour: 0, pressed: false })).toEqual({ kind: "press" });
    expect(planRead(part, 3918, { autoFansInHour: 0, pressed: true })).toEqual({ kind: "continue", copy: part, cursor: null, auto: false });
    expect(planRead(part, 300, { autoFansInHour: 0, pressed: false })).toEqual({ kind: "continue", copy: part, cursor: null, auto: true });
  });
});

describe("readCollection (013 H5)", () => {
  beforeEach(() => fakeBrowser.reset());

  it("a full read pages from each page's own next cursor to the end, writes the copy complete, and reports progress", async () => {
    const c = collection(250);
    const out = await readCollection(deps(c.fetchPage), { kind: "full", auto: true }, 250);
    expect(c.calls).toEqual([null, "100", "200"]);
    expect(out).toMatchObject({ state: "done", complete: true });
    expect(out.items.length).toBe(250);
    expect([...out.viewerOwned]).toEqual(["a3"]);
    const stored = await readCopy(1000001, NOW);
    expect(stored).toMatchObject({ complete: true, count: 250, readAt: NOW });
    expect(stored!.items.map((i) => i.key).slice(0, 2)).toEqual(["a250", "a249"]);
    expect(JSON.stringify(stored)).not.toContain("month");
  });

  it("writes the copy every five pages, so a page that goes mid-read keeps what landed", async () => {
    const c = collection(800);
    const ac = new AbortController();
    let n = 0;
    const d = deps(async (cur) => { if (++n === 7) ac.abort(); return c.fetchPage(cur); }, { signal: ac.signal });
    const out = await readCollection(d, { kind: "full", auto: false }, 800);
    expect(out.state).toBe("stopped");
    expect(out.complete).toBe(false);
    expect(out.cursor).toBe("700");
    expect((await readCopy(1000001, NOW))!.items.length).toBe(700);
  });

  it("Read the rest continues from the in-memory cursor; a later visit re-reads an incomplete copy from the start, merging by key", async () => {
    const c = collection(300);
    const part = copyOf(c.all.slice(0, 100), { complete: false, count: 300 });
    const rest = await readCollection(deps(c.fetchPage), { kind: "continue", copy: part, cursor: "100", auto: false }, 300);
    expect(c.calls).toEqual(["100", "200"]);
    expect(rest.items.map((i) => i.key)).toEqual(c.all.map((i) => i.key));
    c.calls.length = 0;
    const again = await readCollection(deps(c.fetchPage), { kind: "continue", copy: part, cursor: null, auto: false }, 300);
    expect(c.calls).toEqual([null, "100", "200"]);
    expect(again.items.map((i) => i.key)).toEqual(c.all.map((i) => i.key));
    expect(again.complete).toBe(true);
  });

  it("a refresh stops at the first page holding a known item and puts the new ones ahead; the copy keeps its read time", async () => {
    const c = collection(130);
    const old = copyOf(c.all.slice(30), { readAt: NOW - 5 * 24 * 3_600_000 });
    const out = await readCollection(deps(c.fetchPage), { kind: "refresh", copy: old, auto: true }, 130);
    expect(c.calls).toEqual([null]);
    expect(out.items.map((i) => i.key)).toEqual(c.all.map((i) => i.key));
    expect((await readCopy(1000001, NOW))!.readAt).toBe(NOW - 5 * 24 * 3_600_000);
  });

  it("waits while the tab is hidden, reads nothing with background fetching off, and stops on a failure keeping what landed", async () => {
    const c = collection(250);
    let visible = false; const sleeps: number[] = [];
    const d = deps(c.fetchPage, { isVisible: () => visible, sleep: async (ms) => { sleeps.push(ms); visible = true; } });
    await readCollection(d, { kind: "full", auto: true }, 250);
    expect(sleeps.length).toBeGreaterThan(0);
    const off = collection(10);
    expect((await readCollection(deps(off.fetchPage, { background: () => false }), { kind: "full", auto: true }, 10)).state).toBe("off");
    expect(off.calls).toEqual([]);
    let n = 0;
    const failing = deps(async (cur) => (++n === 2 ? ({ ok: false, failure: { kind: "rate-limited" } } as Result<CollectionPage>) : c.fetchPage(cur)));
    const out = await readCollection(failing, { kind: "full", auto: false }, 250);
    expect(out).toMatchObject({ state: "failed", complete: false, cursor: "100" });
    expect(out.items.length).toBe(100);
  });

  it("never pages past the count, and stops when Bandcamp's cursor stops moving (host-page review)", async () => {
    const echo = vi.fn(async (): Promise<Result<CollectionPage>> => ({ ok: true, value: { items: [item(1)], viewerOwned: [], more: true, next: "0", dropped: 0, private: false } }));
    const out = await readCollection(deps(echo), { kind: "full", auto: true }, 165);
    expect(echo.mock.calls.length).toBeLessThanOrEqual(2);
    expect(out.state).toBe("changed");
    const c = collection(10_000);
    const capped = await readCollection(deps(c.fetchPage), { kind: "full", auto: false }, 250);
    expect(c.calls.length).toBe(5);
    expect(capped.state).toBe("changed");
  });

  it("a refresh that meets nothing it knew within three pages keeps only what it read, as an incomplete copy", async () => {
    const c = collection(1000);
    const old = copyOf([item(1)]);
    const out = await readCollection(deps(c.fetchPage), { kind: "refresh", copy: old, auto: true }, 1000);
    expect(c.calls).toEqual([null, "100", "200"]);
    expect(out).toMatchObject({ complete: false });
    expect(out.items.length).toBe(300);
    expect(out.items.some((i) => i.key === "a1")).toBe(false);
  });

  it("says private, empty and error, and stores nothing for them", async () => {
    const answer = (value: Partial<CollectionPage>) => deps(async () => ({ ok: true, value: { items: [], viewerOwned: [], more: false, next: null, dropped: 0, private: false, ...value } }));
    expect((await readCollection(answer({ private: true, dropped: 5 }), { kind: "full", auto: true }, 5)).state).toBe("private");
    expect((await readCollection(answer({}), { kind: "full", auto: true }, 0)).state).toBe("empty");
    expect((await readCollection(answer({ error: true }), { kind: "full", auto: true }, 5)).state).toBe("error");
    expect(await readCopy(1000001, NOW)).toBeNull();
  });

  it("027: 013's read keeps what it read and writes nothing to the graph: its deps have no way to", async () => {
    const d = deps(collection(250).fetchPage);
    const out = await readCollection(d, { kind: "full", auto: true }, 250);
    expect(out.state).toBe("done"); expect(out.items).toHaveLength(250);
    expect(Object.keys(d)).not.toEqual(expect.arrayContaining(["graphWrite"]));
    expect(Object.keys(await fakeBrowser.storage.local.get(null)).filter((k) => !k.startsWith("fancoll:"))).toEqual([]);
  });

  it("the auto-read counter keeps call-start times only, for the rolling hour", async () => {
    await noteAutoRead(NOW - 2 * 3_600_000);
    await noteAutoRead(NOW - 1_000);
    await writeCopy(5, copyOf([item(1)]), NOW);
    expect(await autoFansInHour(NOW)).toBe(1);
    const raw = (await fakeBrowser.storage.local.get("fancoll:auto"))["fancoll:auto"];
    expect(raw).toEqual([NOW - 1_000]);
  });
});
