import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SCHEDULER } from "../scheduler/config";
import { DEFAULT_SELECTION, getSelection, isDefaultSelection, onSelectionChanged, setSelection } from "./selectionStore";
import { appendWalk, readWalk, toWalked, type WalkedStory } from "./walkStore";
import { allCollectors, getCollectors, getCollectorsMany, putCollectors, putCollectorsPage, unionCollectors } from "./collectorsStore";
import { markAllSeen, markSeen, readSeen, replaceSeen } from "./seenStore";
import type { Story } from "../host/stories";

const DAY = 86_400;
const story = (over: Partial<Story> = {}): Story => ({
  key: "t1", type: "fp", storyDate: 1_000_000, fan: { id: 5, name: "Some Fan" }, item: { type: "t", id: 1, title: "Secret Title", url: "https://x.bandcamp.com/track/y" },
  band: { id: 9, name: "Band Name" }, albumId: 20, featuredTrack: { id: 1, title: "Track", duration: 100 }, artId: 3, price: 1.5, currency: "USD",
  purchasable: true, preorder: false, supporters: 12, tags: [{ name: "techno", isLocation: false }], ...over,
});

describe("selection store (AC-2, AC-3)", () => {
  beforeEach(() => fakeBrowser.reset());
  it("reads the default for a new fan, round-trips a change, and knows the default", async () => {
    expect(await getSelection(1)).toEqual(DEFAULT_SELECTION);
    expect(isDefaultSelection(DEFAULT_SELECTION)).toBe(true);
    const cb = vi.fn();
    const off = onSelectionChanged(1, cb);
    await setSelection(1, { ...DEFAULT_SELECTION, order: "following", fansOff: [7] });
    const s = await getSelection(1);
    expect(s.order).toBe("following");
    expect(s.fansOff).toEqual([7]);
    expect(isDefaultSelection(s)).toBe(false);
    expect(cb).toHaveBeenCalledWith(expect.objectContaining({ order: "following" }));
    expect(await getSelection(2)).toEqual(DEFAULT_SELECTION);
    off();
  });
  it("reads a corrupt record as the default", async () => {
    await fakeBrowser.storage.local.set({ "selection:1": { order: "nope" } });
    expect(await getSelection(1)).toEqual(DEFAULT_SELECTION);
  });
});

describe("walk store (AC-6, AC-18)", () => {
  beforeEach(() => fakeBrowser.reset());
  it("reduces a story to ids, dates, price and flags: no name, title or url", () => {
    const w = toWalked(story());
    expect(w).toEqual({ key: "t1", storyType: "fp", storyDate: 1_000_000, fanId: 5, itemType: "t", itemId: 1, albumId: 20, bandId: 9, artId: 3, featuredTrackId: 1, price: 1.5, currency: "USD", purchasable: true, preorder: false, supporters: 12 });
    const json = JSON.stringify(w);
    for (const bad of ["Secret", "Some Fan", "Band Name", "http", "techno"]) expect(json).not.toContain(bad);
  });
  it("appends without duplicates, tracks the oldest cursor and the end, and extends", async () => {
    const now = 2_000_000;
    const a = toWalked(story({ storyDate: now - DAY }));
    const b = toWalked(story({ key: "a2", item: { type: "a", id: 2, title: "", url: "" }, storyDate: now - 2 * DAY, fan: { id: 6, name: "" } }));
    await appendWalk(1, [a, b], { oldest: now - 2 * DAY, end: false }, now);
    await appendWalk(1, [b, toWalked(story({ storyDate: now - 3 * DAY, fan: { id: 7, name: "" } }))], { oldest: now - 3 * DAY, end: true }, now);
    const w = await readWalk(1);
    expect(w.stories.length).toBe(3);
    expect(w.oldest).toBe(now - 3 * DAY);
    expect(w.end).toBe(true);
    expect(w.newest).toBe(now - DAY);
    expect(await readWalk(2)).toEqual({ oldest: null, newest: null, end: false, stories: [] });
  });
  it("drops stories outside the window and past the cap, oldest first", async () => {
    const now = 100 * DAY;
    const old = toWalked(story({ storyDate: now - 31 * DAY }));
    const fresh: WalkedStory[] = Array.from({ length: SCHEDULER.walkCap + 5 }, (_, i) => toWalked(story({ key: `t${i}`, storyDate: now - i, fan: { id: i, name: "" } })));
    await appendWalk(1, [old, ...fresh], { oldest: now - 31 * DAY, end: false }, now);
    const w = await readWalk(1);
    expect(w.stories.length).toBe(SCHEDULER.walkCap);
    expect(w.stories.some((s) => s.storyDate === now - 31 * DAY)).toBe(false);
    expect(w.stories[0]!.storyDate).toBe(now);
  });
});

describe("collectors store (AC-12)", () => {
  it("020: a one-page read never replaces a longer list already kept; a list as long or longer, or one for an item with none, is kept", async () => {
    const now = 5_000_000;
    await putCollectors("a40", { fanIds: [1, 2, 3], total: 900, complete: false }, now);
    await putCollectorsPage("a40", { fanIds: [7, 8], total: 2, complete: false }, now + 1, 4);
    expect((await getCollectors("a40", now + 2))!.fanIds).toEqual([1, 2, 3]);
    await putCollectorsPage("a40", { fanIds: [7, 8, 9], total: 3, complete: true }, now + 3, 4);
    expect(await getCollectors("a40", now + 4)).toMatchObject({ fanIds: [7, 8, 9], bandId: 4 });
    // What the kept entry knew of the item stays with a list that replaces it: a new release's shorter life, its band.
    await putCollectors("a42", { fanIds: [1], total: 1, complete: true }, now, 6, now - 1_000);
    await putCollectorsPage("a42", { fanIds: [2], total: 1, complete: true }, now + 1);
    expect(await getCollectors("a42", now + 2)).toMatchObject({ fanIds: [2], bandId: 6, releasedAt: now - 1_000 });
    await putCollectorsPage("a41", { fanIds: [5], total: 1, complete: true }, now);
    expect((await getCollectors("a41", now + 1))!.fanIds).toEqual([5]);
  });
  it("keeps the item's band with its list when given, and reads it back (009)", async () => {
    await putCollectors("a7", { fanIds: [1], total: 1, complete: true }, 1_000, 4242);
    expect((await getCollectors("a7", 1_000))?.bandId).toBe(4242);
    await putCollectors("a8", { fanIds: [1], total: 1, complete: true }, 1_000);
    expect((await getCollectors("a8", 1_000))?.bandId).toBeUndefined();
  });
  it("reads every stored list at once, skipping expired ones (009 AC-20)", async () => {
    const now = 1_000_000_000;
    await putCollectors("t1", { fanIds: [1, 2], total: 2, complete: true }, now);
    await putCollectors("a20", { fanIds: [2, 3], total: 3, complete: false }, now - SCHEDULER.collectorsTtlMs - 1);
    const all = await allCollectors(now);
    expect([...all.keys()]).toEqual(["t1"]);
    expect(all.get("t1")!.fanIds).toEqual([1, 2]);
  });
  it("a list stamped with a release date in the last fourteen days, or ahead, expires after seven days on every read path; an unstamped or older one keeps thirty (tweak 2026-09-14)", async () => {
    const DAY = 86_400_000;
    const now = 1_757_500_000_000;
    await putCollectors("a30", { fanIds: [1], total: 1, complete: true }, now - 8 * DAY, 1, now - 3 * DAY);
    await putCollectors("a31", { fanIds: [2], total: 1, complete: true }, now - 8 * DAY, 1, now + 5 * DAY);
    await putCollectors("a32", { fanIds: [3], total: 1, complete: true }, now - 8 * DAY, 1, now - 60 * DAY);
    await putCollectors("a33", { fanIds: [4], total: 1, complete: true }, now - 8 * DAY);
    await putCollectors("a34", { fanIds: [5], total: 1, complete: true }, now - 6 * DAY, 1, now - 3 * DAY);
    expect(await getCollectors("a30", now)).toBeNull();
    expect(await getCollectors("a31", now)).toBeNull();
    expect((await getCollectors("a32", now))?.fanIds).toEqual([3]);
    expect((await getCollectors("a33", now))?.fanIds).toEqual([4]);
    expect((await getCollectors("a34", now))?.releasedAt).toBe(now - 3 * DAY);
    expect([...(await getCollectorsMany(["a30", "a31", "a32", "a33", "a34"], now)).keys()]).toEqual(["a32", "a33", "a34"]);
    expect([...(await allCollectors(now)).keys()].sort()).toEqual(["a32", "a33", "a34"]);
    expect(SCHEDULER.collectorsNewTtlMs).toBe(7 * DAY);
  });
  beforeEach(() => fakeBrowser.reset());
  it("round-trips a record with timestamps, expires after the window, and unions track with album", async () => {
    const now = 1_000_000;
    await putCollectors("t1", { fanIds: [1, 2], total: 2, complete: true }, now);
    await putCollectors("a20", { fanIds: [2, 3], total: 3, complete: false }, now);
    const t = await getCollectors("t1", now + 1);
    expect(t).toEqual({ fanIds: [1, 2], total: 2, complete: true, writtenAt: now, lastUsedAt: now });
    expect(await getCollectors("t1", now + SCHEDULER.collectorsTtlMs + 1)).toBeNull();
    const u = await unionCollectors("t1", "a20", now + 1);
    expect(u).toEqual({ fanIds: [1, 2, 3], complete: false, known: true });
    expect(await unionCollectors("t9", "a20", now + 1)).toEqual({ fanIds: [2, 3], complete: false, known: false });
    expect(await unionCollectors("t9", null, now + 1)).toEqual({ fanIds: [], complete: false, known: false });
  });
  it("evicts least recently used records when over the byte budget", async () => {
    const now = 1_000_000;
    // Two records are "over budget", one is not: eviction must stop as soon as it is under.
    fakeBrowser.storage.local.getBytesInUse = vi.fn(async (keys: string[]) => keys.length * (SCHEDULER.collectorsBudgetBytes / 2 + 1)) as never;
    await putCollectors("a1", { fanIds: [1], total: 1, complete: true }, now);
    await putCollectors("a2", { fanIds: [2], total: 1, complete: true }, now + 1);
    await getCollectors("a1", now + 100_000); // touch a1 so a2 is the least recently used
    await putCollectors("a3", { fanIds: [3], total: 1, complete: true }, now + 200_000);
    const keys = Object.keys(await fakeBrowser.storage.local.get(null)).filter((k) => k.startsWith("collectors:"));
    expect(keys).toContain("collectors:a3");
    expect(keys).toContain("collectors:a1");
    expect(keys).not.toContain("collectors:a2");
  });
});

describe("seen store (AC-15)", () => {
  beforeEach(() => fakeBrowser.reset());
  it("marks, reads, bulk-marks with the previous record returned, and replaces", async () => {
    await markSeen(1, "t1", 100);
    expect(await readSeen(1)).toEqual({ t1: 100 });
    const previous = await markAllSeen(1, ["t1", "a2", "a3"], 200);
    expect(previous).toEqual({ t1: 100 });
    expect(await readSeen(1)).toEqual({ t1: 100, a2: 200, a3: 200 });
    await replaceSeen(1, previous);
    expect(await readSeen(1)).toEqual({ t1: 100 });
    expect(await readSeen(2)).toEqual({});
  });
  it("caps the record, oldest marks out first", async () => {
    const keys = Array.from({ length: SCHEDULER.seenCap + 3 }, (_, i) => `t${i}`);
    await markAllSeen(1, keys.slice(0, 3), 1);
    await markAllSeen(1, keys.slice(3), 2);
    const seen = await readSeen(1);
    expect(Object.keys(seen).length).toBe(SCHEDULER.seenCap);
    expect(seen.t0).toBeUndefined();
    expect(seen[keys[keys.length - 1]!]).toBe(2);
  });
  it("allCollectors lists the buyer lists' keys through getKeys where Chrome offers it, instead of reading all of local storage (host-page review 2026-09-10)", async () => {
    const { allCollectors } = await import("./collectorsStore");
    const now = Date.now();
    const entry = { fanIds: [1], total: 1, complete: true, writtenAt: now, lastUsedAt: now };
    const local = fakeBrowser.storage.local as unknown as { getKeys: () => Promise<string[]>; get: (k: unknown) => Promise<Record<string, unknown>> };
    const keys = vi.spyOn(local, "getKeys").mockResolvedValue(["collectors:aK", "release:big"]);
    const asked: unknown[] = [];
    const get = vi.spyOn(local, "get").mockImplementation(async (k) => { asked.push(k); return Array.isArray(k) && k.includes("collectors:aK") ? { "collectors:aK": entry } : {}; });
    try {
      const out = await allCollectors(now);
      expect([...out.keys()]).toEqual(["aK"]);
      // One read, of the listed keys alone: never the whole of local storage.
      expect(asked).toEqual([["collectors:aK"]]);
    } finally { get.mockRestore(); keys.mockRestore(); }
  });
});
