// The feature's small stores (009): the negatives, the result (validated on read), the tab record and the rate-limit
// events. 027: the pass's cursor, driver and cross-tab record left with the pass.
import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { addNegative, clearNegatives, dismissRateLimit, readNegatives, readRateLimits, readResult, readUi, recordRateLimit, removeNegative, writeUi } from "./stores";

const NOW = 1_757_500_000_000;
describe("recommend stores", () => {
  beforeEach(() => fakeBrowser.reset());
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
    const record = { v: 3, generatedAt: NOW, settings: { what: "local" }, releases: [{ key: "a1", score: 0.1, neighbours: 1, shared: 1 }] };
    await fakeBrowser.storage.local.set({ "recommend:result:9": record });
    expect(await readResult(9)).toEqual(record);
    // 027: the person cards a record written before listed (the browser's graph named them) and a card's per-track buyers are dropped on read.
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...record, releases: [{ ...record.releases[0], trackBuyers: [[5, 2]] }], fans: [{ fanId: 7, score: 1, shared: 1, unowned: 0, items: [] }] } });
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
});

describe("the tab record (2026-09-10 rework)", () => {
  beforeEach(() => fakeBrowser.reset());
  it("ui: defaults to the feed tab with no filters, round-trips, and reads a malformed record as the default", async () => {
    expect(await readUi(9)).toEqual({ tab: "feed", unheard: false, purchasable: false, albumsOnly: false, newToMe: false });
    await writeUi(9, { tab: "recs", unheard: true, purchasable: false, albumsOnly: true });
    expect(await readUi(9)).toMatchObject({ tab: "recs", unheard: true, albumsOnly: true });
    await fakeBrowser.storage.local.set({ "recommend:ui:9": { tab: "nope" } });
    expect((await readUi(9)).tab).toBe("feed");
  });
});
