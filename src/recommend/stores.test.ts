// The feature's small stores (009): the pass cursor with engaged notes, the negatives, the result
// (validated on read), the rate-limit events, and the cross-tab pass record.
import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { addNegative, claimPass, describeProgress, describeWaiting, readDriverState, writeDriverState, clearNegatives, dismissRateLimit, heartbeatPass, noteEngaged, readCursor, readNegatives, readPassProgress, readRateLimits, readResult, readUi, recordRateLimit, releasePass, removeNegative, writeCursor, writeUi } from "./stores";

const NOW = 1_757_500_000_000;
describe("recommend stores", () => {
  beforeEach(() => fakeBrowser.reset());
  it("cursor: round-trips, reads a malformed record as null, and engaged notes append without duplicates and cap", async () => {
    expect(await readCursor(9)).toBeNull();
    await writeCursor(9, { phase: "fans", engaged: [], followedDone: [1], takenPerItem: { a4: 2 }, startedAt: 1, lastTickAt: 2 });
    expect(await readCursor(9)).toMatchObject({ phase: "fans", followedDone: [1] });
    // 010's bands phase and its done list survive the store (code review 2026-09-15: the schema had not been widened, so a pass mid-bands restarted from nothing on the next page).
    await writeCursor(9, { phase: "bands", engaged: ["a1"], followedDone: [1], bandsDone: [11, 12], takenPerItem: {}, startedAt: 1, lastTickAt: 3 });
    expect(await readCursor(9)).toMatchObject({ phase: "bands", bandsDone: [11, 12], engaged: ["a1"] });
    await writeCursor(9, { phase: "bands", engaged: [], followedDone: [], bandsDone: Array.from({ length: 3_000 }, (_, i) => i + 1), takenPerItem: {}, startedAt: 1, lastTickAt: 3 });
    expect((await readCursor(9))!.bandsDone!.length).toBe(2_000); // trimmed on write, never unreadable
    await noteEngaged(9, "a1"); await noteEngaged(9, "a1"); await noteEngaged(9, "a2");
    expect((await readCursor(9))!.engaged).toEqual(["a1", "a2"]);
    await noteEngaged(5, "a3");
    expect((await readCursor(5))!.engaged).toEqual(["a3"]);
    await fakeBrowser.storage.local.set({ "recommend:pass:9": { phase: "nope" } });
    expect(await readCursor(9)).toBeNull();
  });
  it("negatives: items and fans, add, remove, clear, capped", async () => {
    expect(await readNegatives(9)).toEqual({ items: [], fans: [] });
    await addNegative(9, { item: "a1" }, NOW); await addNegative(9, { fan: 4 }, NOW); await addNegative(9, { item: "a1" }, NOW);
    expect(await readNegatives(9)).toEqual({ items: ["a1"], fans: [4] });
    await removeNegative(9, { item: "a1" }, NOW);
    expect(await readNegatives(9)).toEqual({ items: [], fans: [4] });
    await clearNegatives(9);
    expect(await readNegatives(9)).toEqual({ items: [], fans: [] });
  });
  it("result: validated on read, an older or malformed record reads as null", async () => {
    const record = { v: 3, generatedAt: NOW, settings: { what: "local" }, releases: [{ key: "a1", score: 0.1, neighbours: 1, shared: 1 }], fans: [] };
    await fakeBrowser.storage.local.set({ "recommend:result:9": record });
    expect(await readResult(9)).toEqual(record);
    // 023 AC-7: a Local record from before, with its unused knobs, the graph's counts, a null score and a New to me list, reads as the same list.
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...record, settings: { what: "local", taste: 1, seed: "all" }, graph: { fans: 1, items: 2, extendedAt: NOW }, score: null, newToMe: [{ key: "a2", score: 0.1, neighbours: 1, shared: 1 }] } });
    expect(await readResult(9)).toEqual(record);
    // A list a removed source built is not For you's: it reads as absent.
    for (const what of ["albums", "labels", "fans"]) {
      await fakeBrowser.storage.local.set({ "recommend:result:9": { ...record, settings: { what, taste: 1, seed: "all" } } });
      expect(await readResult(9)).toBeNull();
    }
    // 012: a record from before the learned model (v1, v2, What "both") reads as absent; the tab builds on open.
    for (const older of [{ ...record, v: 2 }, { ...record, v: 1, settings: { what: "both", taste: 1, seed: "all" } }]) {
      await fakeBrowser.storage.local.set({ "recommend:result:9": older });
      expect(await readResult(9)).toBeNull();
    }
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...record, releases: [{ key: "<script>" }] } });
    expect(await readResult(9)).toBeNull();
  });
  it("rate limits: keeps the last twenty events, the newest first, and a dismissal hides them until a newer one", async () => {
    for (let i = 0; i < 25; i++) await recordRateLimit({ at: NOW + i, kind: "429", runsInHour: i, intervalMs: 5_000, pass: "recommend" });
    const r = await readRateLimits();
    expect(r.events.length).toBe(20);
    expect(r.events[0]!.at).toBe(NOW + 24);
    expect(r.undismissed).toMatchObject({ at: NOW + 24 });
    await dismissRateLimit(NOW + 24);
    expect((await readRateLimits()).undismissed).toBeNull();
    await recordRateLimit({ at: NOW + 30, kind: "network", runsInHour: 1, intervalMs: 5_000, pass: "recommend" });
    expect((await readRateLimits()).undismissed).toMatchObject({ at: NOW + 30 });
  });
  it("pass record: one pass across tabs by holder and heartbeat; a dead heartbeat is taken over; a person-pressed pass pre-empts", async () => {
    expect(await claimPass({ holder: "a", fanId: 9, kind: "recommend" }, NOW)).toBe("ok");
    expect(await claimPass({ holder: "b", fanId: 9, kind: "recommend" }, NOW + 1_000)).toBe("other-tab");
    expect(await claimPass({ holder: "b", fanId: 9, kind: "following" }, NOW + 1_000)).toBe("ok");
    expect(await claimPass({ holder: "a", fanId: 9, kind: "recommend" }, NOW + 2_000)).toBe("other-tab");
    await heartbeatPass("b", NOW + 10_000);
    expect(await claimPass({ holder: "a", fanId: 9, kind: "recommend" }, NOW + 50_000)).toBe("other-tab");
    expect(await claimPass({ holder: "a", fanId: 9, kind: "recommend" }, NOW + 56_000)).toBe("ok");
    await releasePass("a");
    expect(await claimPass({ holder: "c", fanId: 9, kind: "recommend" }, NOW + 57_000)).toBe("ok");
  });
});

describe("the tab record and the pass's progress (2026-09-10 rework)", () => {
  beforeEach(() => fakeBrowser.reset());
  it("ui: defaults to the feed tab with no filters, round-trips, and reads a malformed record as the default", async () => {
    expect(await readUi(9)).toEqual({ tab: "feed", unheard: false, purchasable: false, albumsOnly: false, newToMe: false });
    await writeUi(9, { tab: "recs", unheard: true, purchasable: false, albumsOnly: true });
    expect(await readUi(9)).toMatchObject({ tab: "recs", unheard: true, albumsOnly: true });
    await fakeBrowser.storage.local.set({ "recommend:ui:9": { tab: "nope" } });
    expect((await readUi(9)).tab).toBe("feed");
  });
  it("progress rides the heartbeat and reads back only while the pass is alive", async () => {
    await claimPass({ holder: "a", fanId: 9, kind: "recommend" }, NOW);
    await heartbeatPass("a", NOW + 1_000, { phase: "buyers", calls: 12, fans: 0 });
    expect(await readPassProgress(NOW + 2_000)).toEqual({ phase: "buyers", calls: 12, fans: 0 });
    expect(await readPassProgress(NOW + 60_000)).toBeNull();
  });
});

describe("the driver's state (2026-09-10 evening)", () => {
  beforeEach(() => fakeBrowser.reset());
  it("round-trips, reads a stale running state as nothing, and says why the pass waits", async () => {
    expect(await readDriverState()).toBeNull();
    await writeDriverState({ state: "waiting", reason: "budget", until: Date.UTC(2026, 8, 11, 0, 34), at: NOW });
    const d = await readDriverState(NOW);
    expect(d).toMatchObject({ state: "waiting", reason: "budget" });
    expect(describeWaiting(d)).toMatch(/^collecting paused, the hour's budget is spent · resumes at \d\d:\d\d$/);
    expect(describeWaiting({ state: "waiting", reason: "other-tab", at: NOW })).toBe("collecting in another tab");
    expect(describeWaiting({ state: "running", at: NOW })).toBeNull();
    await writeDriverState({ state: "running", at: NOW - 3 * 60_000 });
    expect(await readDriverState(NOW)).toBeNull();
    await writeDriverState(null);
    expect(await readDriverState()).toBeNull();
  });
  it("010: the phase line names the band phase by counts alone", () => {
    expect(describeProgress({ phase: "bands", calls: 40, fans: 12, bands: { done: 12, capped: false } })).toBe("asking discographies · 12 of 300");
    expect(describeProgress({ phase: "bands", calls: 40, fans: 12, bands: { done: 300, capped: true } })).toBe("asking discographies · daily limit reached");
  });
});
