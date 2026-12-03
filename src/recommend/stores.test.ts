// The feature's small stores (009): the negatives, the result (validated on read), the tab record and the rate-limit
// events. 027: the pass's cursor, driver and cross-tab record left with the pass.
import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { LIKE_LINKS, addNegative, clearNegatives, dismissRateLimit, nameLikeLink, newLikeId, onLikeLinksChanged, putLikeLink, readLikeLinks, readNegatives, readRateLimits, readResult, readUi, recordRateLimit, removeNegative, writeLikeLinks, writeUi } from "./stores";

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

describe("027 A3: the links to the last twenty Like this requests", () => {
  beforeEach(() => fakeBrowser.reset());
  const KEY = "recommend:likes:9";
  const id = (n: number) => n.toString(16).padStart(16, "0");
  const link = (n: number, over: object = {}) => ({ id: id(n), seeds: [`a${n}`], kind: "release" as const, bandId: 5, title: `Title ${n}`, artist: "Arc", ...over });
  const stored = async () => (await fakeBrowser.storage.local.get(KEY))[KEY] as Array<{ id: string; at: number; title: string; artist: string }>;
  it("twenty at most, newest first, under the recommendations' never-synced prefix; a new id is sixteen hex", async () => {
    for (let n = 1; n <= 23; n++) await putLikeLink(9, link(n), NOW + n);
    const links = await readLikeLinks(9);
    expect(links.length).toBe(LIKE_LINKS); expect(LIKE_LINKS).toBe(20);
    expect(links.map((l) => l.id)).toEqual(Array.from({ length: 20 }, (_, i) => id(23 - i)));
    expect(links[0]).toEqual({ ...link(23), at: NOW + 23 });
    expect(Object.keys(await fakeBrowser.storage.local.get(null))).toEqual([KEY]); expect(KEY.startsWith("recommend:")).toBe(true);
    expect(await readLikeLinks(8)).toEqual([]);
    const a = newLikeId(), b = newLikeId();
    expect(a).toMatch(/^[0-9a-f]{16}$/); expect(b).not.toBe(a);
  });
  it("a seed asked again moves up and keeps its id; the same band as an artist and as a label are two seeds", async () => {
    await putLikeLink(9, link(1), NOW); await putLikeLink(9, link(2), NOW + 1);
    const again = await putLikeLink(9, { ...link(1), id: id(99), title: "", artist: "" }, NOW + 2);
    expect(again.id).toBe(id(1));                                                  // the address already out there still opens it
    expect((await readLikeLinks(9)).map((l) => [l.id, l.at])).toEqual([[id(1), NOW + 2], [id(2), NOW + 1]]);
    expect((await readLikeLinks(9))[0]!.title).toBe("Title 1");                     // a press with no words yet does not wipe the ones the answer gave
    await putLikeLink(9, link(3, { kind: "band", seeds: ["a7", "a8"], bandId: 77, title: "Artist" }), NOW + 3);
    await putLikeLink(9, link(4, { kind: "label", seeds: ["a7", "a9"], bandId: 77, title: "Label" }), NOW + 4);
    await putLikeLink(9, link(5, { kind: "band", seeds: ["a10"], bandId: 77, title: "Artist" }), NOW + 5);   // the same artist, its releases changed since
    expect((await readLikeLinks(9)).map((l) => l.id)).toEqual([id(3), id(4), id(1), id(2)]);
    expect((await readLikeLinks(9))[0]!.seeds).toEqual(["a10"]);
  });
  it("the answer's words are written onto the record, each cut at 300; a record of another shape is dropped on read and the rest stand", async () => {
    await putLikeLink(9, link(1, { title: "", artist: "" }), NOW);
    await nameLikeLink(9, id(1), { title: "t".repeat(400), artist: "a".repeat(400) });
    await nameLikeLink(9, id(7), { title: "No such record", artist: "" });
    const got = await readLikeLinks(9);
    expect([got.length, got[0]!.title.length, got[0]!.artist.length, got[0]!.at]).toEqual([1, 300, 300, NOW]);
    await putLikeLink(9, link(2, { title: "x".repeat(900) }), NOW + 1);
    expect((await stored())[0]!.title.length).toBe(300);
    await fakeBrowser.storage.local.set({ [KEY]: [...(await stored()), { id: "nope", seeds: ["a3"], kind: "release", bandId: 1, title: "", artist: "", at: 1 }, { ...link(4), at: 2, seeds: ["<script>"] }, { ...link(5), at: 3, title: "y".repeat(301) }, "junk", { ...link(6), at: 4 }] });
    expect((await readLikeLinks(9)).map((l) => l.id)).toEqual([id(2), id(1), id(6)]);
    await fakeBrowser.storage.local.set({ [KEY]: { not: "a list" } });
    expect(await readLikeLinks(9)).toEqual([]);
  });
  it("Clear empties the store and Undo's write puts the same records back; a change is heard", async () => {
    await putLikeLink(9, link(1), NOW); await putLikeLink(9, link(2), NOW + 1);
    const before = await readLikeLinks(9);
    let heard = 0; const off = onLikeLinksChanged(9, () => { heard++; });
    await writeLikeLinks(9, []);
    expect(await readLikeLinks(9)).toEqual([]); expect((await fakeBrowser.storage.local.get(KEY))[KEY]).toBeUndefined();
    await writeLikeLinks(9, before);
    expect(await readLikeLinks(9)).toEqual(before);
    expect(heard).toBe(2); off();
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
