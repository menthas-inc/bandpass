import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { findStoryList, stories } from "../host/feed";
import { createFeedInfo } from "../feed/info";
import { appendWalk, toWalked } from "../feed/walkStore";
import { DEFAULT_SELECTION, getSelection, setSelection } from "../feed/selectionStore";
import { TASTE, type loadTaste } from "../taste/client";
import { readSeen } from "../feed/seenStore";
import { readHeard } from "../feed/heardStore";
import { putRelease } from "../feed/releaseCache";
import type { Release } from "../host/release";
import type { Task } from "../scheduler/queue";
import type { Story } from "../host/stories";
import { RailController } from "./controller";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
const NOW = 1_800_000_000;
const tick = () => new Promise((r) => setTimeout(r, 0));

function walkedFromCards(list: HTMLOListElement): Story[] {
  return stories(list).map((c, i) => ({
    key: c.key, type: "fp", storyDate: NOW - i * 3_600, fan: { id: c.fanId, name: c.fanName }, item: { type: c.type, id: c.tralbumId, title: "", url: "" },
    band: { id: c.bandId, name: "" }, albumId: c.type === "a" ? c.tralbumId : 0, featuredTrack: null, artId: 0, price: 10 - i, currency: "USD", purchasable: i % 2 === 0, preorder: false, supporters: i * 10, tags: [],
  }));
}

describe("RailController (003 AC-2, AC-3, AC-8, AC-9, AC-15, AC-17)", () => {
  let list: HTMLOListElement;
  let render: () => void;
  let controller: RailController;
  const make = (over: Partial<ConstructorParameters<typeof RailController>[0]> = {}) => new RailController({
    doc: document, list, fanId: 1, holder: "h", newestStoryDate: NOW, info: createFeedInfo(null), render, scrollToReceipt: () => undefined,
    now: () => NOW * 1000,
    walk: async () => ({ stopped: "covered", inRange: 10, walk: await appendWalk(1, walkedFromCards(list).map(toWalked), { oldest: NOW - 40_000, end: false }, NOW) }),
    loadCards: async () => "covered",
    collection: async () => ({ fanId: 1, owned: [stories(list)[0]!.key], wishlisted: [], following: [], purchasedAt: {} }),
    ...over,
  });
  beforeEach(async () => {
    fakeBrowser.reset();
    document.body.innerHTML = fixture;
    list = findStoryList(document)!;
    // Make two album stories so Albums only has something to keep.
    const items = list.querySelectorAll<HTMLElement>(":scope > li.story > .story-innards");
    items[0]!.dataset.itemtype = "a"; items[3]!.dataset.itemtype = "a";
    render = vi.fn(() => undefined);
  });
  afterEach(() => { controller?.stop(); document.body.innerHTML = ""; });

  it("hands the rail the three filters as rows with a count each (tweak 2026-09-09)", async () => {
    controller = make();
    await controller.start();
    const f = controller.railProps().filters!;
    expect(f.map((x) => x.id)).toEqual(["notOwned", "purchasable", "albumsOnly"]);
    expect(f.every((x) => typeof x.count === "number")).toBe(true);
    expect(f[2]!.count).toBe(2);
  });
  it("counts Bandcamp's other story types in shown and total, and never hides them", async () => {
    const other = document.createElement("li"); other.className = "story np";
    const innards = document.createElement("div"); innards.className = "story-innards"; other.append(innards);
    list.append(other);
    controller = make();
    await controller.start();
    expect(controller.railProps().total).toBe(11);
    controller.setNewOnly(true);
    await fakeBrowser.storage.local.set({ "seen:1": { writtenAt: 1, keys: Object.fromEntries(stories(list).map((c) => [c.key, 1])) } });
    for (let i = 0; i < 6; i++) await tick();
    const r = controller.receiptProps()!;
    expect(r.shown).toBe(1); expect(r.total).toBe(11);
    expect(other.hasAttribute("data-bandpass-hidden")).toBe(false);
    // Live pass 2026-11-19: "Unheard only 9" beside "10 stories". A switch's count is what the page shows with it on, and
    // the rows it cannot judge stay; only New releases only hides them.
    const p = controller.railProps();
    expect(p.newCount).toBe(p.shown); expect(p.shown).toBe(1);
    controller.setNewOnly(false);
    const albums = controller.railProps().filters!.find((f) => f.id === "albumsOnly")!.count;
    controller.setFilter("albumsOnly", true);
    for (let i = 0; i < 6; i++) await tick();
    expect(controller.railProps().shown).toBe(albums);
  });
  it("does not hide cards for being older than the range until a Rebuild has applied one", async () => {
    controller = make();
    await controller.start();
    await appendWalk(1, walkedFromCards(list).map((w) => ({ ...toWalked(w), storyDate: NOW - 40 * 86_400 })), { oldest: NOW - 40 * 86_400, end: false }, NOW);
    controller.setRange("24h");
    for (let i = 0; i < 6; i++) await tick();
    expect(list.querySelectorAll("[data-bandpass-hidden]").length).toBe(0);
    expect(controller.receiptProps()).toBeNull();
  });
  it("starts in Bandcamp's order with no receipt, the default selection, not dirty", async () => {
    controller = make();
    await controller.start();
    const p = controller.railProps();
    expect(p.order).toBe("newest"); expect(p.range).toBe("24h"); expect(p.dirty).toBe(false);
    expect(p.shown).toBe(10); expect(p.total).toBe(10);
    expect(p.fans!.length).toBeGreaterThan(0);
    expect(controller.receiptProps()).toBeNull();
    expect(list.querySelectorAll("[data-bandpass-hidden]").length).toBe(0);
  });
  it("applies a filter live: cards hide in place, no move, no dirty, receipt reads Filtered", async () => {
    controller = make();
    await controller.start();
    const before = stories(list).map((c) => c.li);
    controller.setFilter("albumsOnly", true);
    await tick(); await tick();
    expect(stories(list).map((c) => c.li)).toEqual(before);
    expect(list.querySelectorAll("[data-bandpass-hidden]").length).toBe(8);
    expect(controller.railProps().dirty).toBe(false);
    const r = controller.receiptProps()!;
    expect(r.orderLabel).toBeUndefined();
    expect(r.filtersLabel).toBe("albums only");
    expect(r.shown).toBe(2);
    expect((await getSelection(1)).filters.albumsOnly).toBe(true);
  });
  it("order and range dirty the rail; Rebuild walks, loads, moves, and the receipt names the order; Bandcamp order restores", async () => {
    controller = make();
    await controller.start();
    controller.setOrder("supporters"); controller.setRange("7d");
    await tick(); await tick();
    expect(controller.railProps().dirty).toBe(true);
    const before = stories(list).map((c) => c.li);
    controller.rebuild();
    for (let i = 0; i < 20; i++) await tick();
    const after = stories(list).map((c) => c.li);
    expect(after).not.toEqual(before);
    expect(after[0]).toBe(before[before.length - 1]); // most supporters was the last card
    expect(new Set(after)).toEqual(new Set(before));
    expect(controller.railProps().dirty).toBe(false);
    const r = controller.receiptProps()!;
    expect(r.orderLabel).toBe("supporters");
    expect(r.rangeLabel).toBe("last 7 days");
    expect(r.shown).toBe(10); expect(r.total).toBe(10); expect(r.olderHidden).toBeUndefined();
    expect(typeof r.onReset).toBe("function");
    r.onReset!();
    for (let i = 0; i < 5; i++) await tick();
    expect(stories(list).map((c) => c.li)).toEqual(before);
    expect(controller.railProps().order).toBe("newest");
  });
  it("Random pressed again reshuffles and never reverses; the reshuffle waits for Rebuild like a new order (the person, 2026-11-10)", async () => {
    controller = make();
    await controller.start();
    controller.setOrder("random"); await tick(); await tick();
    controller.rebuild();
    for (let i = 0; i < 20; i++) await tick();
    expect(controller.railProps().dirty).toBe(false);
    expect(controller.receiptProps()!.orderLabel).toBe("a shuffle");
    controller.setOrder("random"); await tick(); await tick();
    expect(controller.railProps().order).toBe("random");
    expect(controller.railProps().orderReversed).toBe(false);
    expect(controller.railProps().dirty).toBe(true);
    expect(controller.railProps().orders!.find((o) => o.id === "random")!.shuffle).toBe(true);
  });
  it("pressing the chosen order again reverses it: dirty, applied by Rebuild with the receipt saying so, never persisted, cleared by Reset (the person, 2026-10-07)", async () => {
    controller = make();
    await controller.start();
    controller.setOrder("supporters"); await tick(); await tick();
    expect(controller.railProps().orderReversed).toBe(false);
    controller.setOrder("supporters"); await tick(); await tick();
    expect(controller.railProps().orderReversed).toBe(true);
    expect(controller.railProps().dirty).toBe(true);
    expect(JSON.stringify((await fakeBrowser.storage.local.get("selection:1"))["selection:1"] ?? {})).not.toContain("reversed");
    const before = stories(list).map((c) => c.li);
    controller.rebuild();
    for (let i = 0; i < 20; i++) await tick();
    const after = stories(list).map((c) => c.li);
    expect(after[after.length - 1]).toBe(before[before.length - 1]); // most supporters was the last card: reversed, it stays last
    expect(controller.railProps().dirty).toBe(false);
    expect(controller.receiptProps()!.orderLabel).toBe("fewest supporters first");
    controller.setOrder("supporters"); await tick(); await tick();
    expect(controller.railProps().orderReversed).toBe(false); expect(controller.railProps().dirty).toBe(true);
    controller.setOrder("supporters"); await tick(); await tick();
    controller.reset(); await tick(); await tick();
    expect(controller.railProps().orderReversed).toBe(false); expect(controller.railProps().order).toBe("newest");
  });
  it("Fans like you (009 AC-20): Rebuild orders by the walk's ranking, the receipt carries the held-out score, and the reasons are exposed", async () => {
    const cards0 = stories(list);
    const similar = vi.fn(async (keys: string[]) => ({ order: [keys[4]!, keys[2]!], reasons: new Map([[keys[4]!, { neighbours: 3, shared: 2 }]]), score: { heldOut: 20, recovered: 4, k: 100 } }));
    controller = make({ similar, dataDebounceMs: 0 });
    await controller.start();
    expect(controller.railProps().orders!.find((o) => o.id === "similar")!.label).toBe("Fans like you");
    controller.setOrder("similar");
    await tick(); await tick();
    controller.rebuild();
    for (let i = 0; i < 20; i++) await tick();
    const after = stories(list).map((c) => c.li);
    expect(after[0]).toBe(cards0[4]!.li);
    expect(after[1]).toBe(cards0[2]!.li);
    expect(after.slice(2)).toEqual(cards0.filter((_, i) => i !== 2 && i !== 4).map((c) => c.li));
    expect(similar).toHaveBeenCalled();
    const r = controller.receiptProps()!;
    expect(r.orderLabel).toBe("fans like you");
    expect(r.note ?? "").not.toContain("held back"); // the score stays in the record, not the receipt (2026-09-15)
    expect(controller.reasonFor(cards0[4]!.key)).toBe("3 fans who own 2 of yours");
    expect(controller.reasonFor(cards0[0]!.key)).toBeUndefined();
  });
  // 033 W6: the feed tab's "Your scenes": asked on arrival, live, never dirtying Rebuild.
  describe("Your scenes (033 slice A)", () => {
    const settle = async (n = 20) => { for (let i = 0; i < n; i++) await tick(); };
    it("asks the cards' keys at once, draws the group, hides what a scene refuses live without dirtying Rebuild, and says so in the receipt", async () => {
      const cards0 = stories(list); const asks: string[][] = [];
      const load = vi.fn(async (keys: readonly string[], onCuts: (c: ReadonlyMap<string, number>) => void, onMine: (m: Array<{ id: number; name: string }>) => void) => {
        asks.push([...keys]); onMine([{ id: 100, name: "Deep house" }]);
        onCuts(new Map(keys.map((k, i) => [k, i < 3 ? 100 : 0]))); return "done" as const;
      });
      controller = make({ scenes: { offered: () => true, load } });
      await controller.start(); await settle();
      expect(asks.length).toBe(1); expect(asks[0]!.length).toBeGreaterThan(3);
      const g = controller.railProps().scenes!;
      expect(g.rows[0]).toMatchObject({ id: "s100", label: "Deep house", count: 3, on: false });
      const shownBefore = controller.railProps().shown!;
      controller.railProps().onScene!("s100", true, new Event("click")); await settle();
      expect(controller.railProps().shown).toBeLessThan(shownBefore);
      expect(cards0.filter((c) => c.li.style.display === "none").length).toBeGreaterThan(0);
      expect(controller.railProps().dirty).toBe(false);
      expect(controller.receiptProps()!.filtersLabel).toBe("in Deep house");
      controller.railProps().onScene!("clear", false, new Event("click")); await settle();
      expect(controller.railProps().shown).toBe(shownBefore);
    });
    it("not offered: no group, nothing asked", async () => {
      const load = vi.fn();
      controller = make({ scenes: { offered: () => false, load } });
      await controller.start(); await settle();
      expect(controller.railProps().scenes).toBeUndefined(); expect(load).not.toHaveBeenCalled();
    });
  });
  describe("Your taste (026 slice B)", () => {
    type Load = typeof loadTaste;
    /** Scores for the cards at these positions of the fixture's list, by the key the controller asks for. */
    const answering = (scoreAt: Record<number, number>, atAsk?: () => void, cards = stories(list)) => vi.fn<Load>(async (keys, onScores) => {
      atAsk?.();
      const scores = new Map<string, number>();
      for (const [i, v] of Object.entries(scoreAt)) { const k = Number(i) === 1 ? "a777" : cards[Number(i)]!.key; if (keys.includes(k)) scores.set(k, v); }
      onScores(scores);
      return "done";
    });
    /** The walk says the second card's track belongs to album 777 (by key: a later walk finds the list reordered). */
    let albumTrack = "";
    beforeEach(() => { albumTrack = stories(list)[1]!.key; });
    const walk = async () => ({ stopped: "covered" as const, inRange: 10, walk: await appendWalk(1, walkedFromCards(list).map((w) => toWalked(w.key === albumTrack ? { ...w, albumId: 777 } : w)), { oldest: NOW - 40_000, end: false }, NOW) });
    const settle = async (n = 20) => { for (let i = 0; i < n; i++) await tick(); };

    it("B1: choosing it is pending and asks nothing; Rebuild feed says it is asking before the ask, asks for the cards' keys and applies; a filter afterwards asks nothing (AC-4, AC-7)", async () => {
      const cards0 = stories(list);
      const curtain: string[] = []; const seen: Array<string | undefined> = [];
      const load = answering({ 5: 800, 3: 300, 7: 800, 1: 100 }, () => { seen.push(controller.receiptProps()?.message, curtain.at(-1), controller.railProps().announce); });
      controller = make({ walk, taste: { offered: () => true, load }, curtain: (text) => { curtain.push(text); return { update: (t) => { curtain.push(t); }, hide: () => undefined }; } });
      await controller.start();
      const orders = controller.railProps().orders!;
      expect(orders.map((o) => o.id)).toEqual(["newest", "following", "supporters", "released", "similar", "taste", "random"]);
      expect(orders.find((o) => o.id === "taste")).toMatchObject({ label: "Your taste", names: { forward: "Closest to your taste first", reversed: "Furthest from your taste first" } });
      controller.setOrder("taste"); await settle(4);
      expect(controller.railProps().dirty).toBe(true);
      expect(load).not.toHaveBeenCalled();
      expect(stories(list).map((c) => c.li)).toEqual(cards0.map((c) => c.li));
      expect(controller.tasteApplied()).toBe(false);
      controller.rebuild(); await settle();
      expect(load).toHaveBeenCalledTimes(1);
      expect(load.mock.calls[0]![0]).toEqual(Array.from(new Set(cards0.map((c, i) => (i === 1 ? "a777" : c.key)))));
      expect(seen).toEqual([TASTE.asking, TASTE.asking, TASTE.asking]);
      const after = stories(list).map((c) => c.li);
      expect(after.slice(0, 4)).toEqual([cards0[5]!.li, cards0[7]!.li, cards0[3]!.li, cards0[1]!.li]);
      expect(after.slice(4)).toEqual(cards0.filter((_, i) => ![5, 7, 3, 1].includes(i)).map((c) => c.li));
      expect(controller.railProps().dirty).toBe(false);
      expect(controller.tasteApplied()).toBe(true);
      const r = controller.receiptProps()!;
      expect(`Reordered by ${r.orderLabel}`).toBe("Reordered by your taste");
      expect(r.message).toBeUndefined();
      expect(controller.railProps().announce).toContain("Reordered by your taste");
      controller.setFilter("albumsOnly", true); await settle(6);
      expect(load).toHaveBeenCalledTimes(1);
      expect(stories(list).map((c) => c.li)).toEqual(after);
    });
    it("B1: pressed again it runs furthest first, and that Rebuild asks again", async () => {
      const cards0 = stories(list);
      const load = answering({ 5: 800, 3: 300 });
      controller = make({ walk, taste: { offered: () => true, load } });
      await controller.start();
      controller.setOrder("taste"); await settle(4); controller.setOrder("taste"); await settle(4);
      expect(controller.railProps().orderReversed).toBe(true);
      controller.rebuild(); await settle();
      expect(stories(list).map((c) => c.li).slice(0, 2)).toEqual([cards0[3]!.li, cards0[5]!.li]);
      expect(controller.receiptProps()!.orderLabel).toBe("furthest from your taste first");
      controller.setOrder("taste"); await settle(4); controller.rebuild(); await settle();
      expect(load).toHaveBeenCalledTimes(2);
      expect(stories(list).map((c) => c.li).slice(0, 2)).toEqual([cards0[5]!.li, cards0[3]!.li]);
    });
    it("B1: a failed ask leaves the applied order and says so, each failure in its own words", async () => {
      let end: "away" | "none" | "not-connected" = "away";
      const load = vi.fn<Load>(async () => end);
      controller = make({ walk, taste: { offered: () => true, load } });
      await controller.start();
      controller.setOrder("supporters"); await settle(4); controller.rebuild(); await settle();
      const bySupporters = stories(list).map((c) => c.li);
      controller.setOrder("taste"); await settle(4); controller.rebuild(); await settle();
      expect(load).toHaveBeenCalledTimes(1);
      expect(stories(list).map((c) => c.li)).toEqual(bySupporters);
      let r = controller.receiptProps()!;
      expect(r.orderLabel).toBe("supporters");
      expect(r.note).toBe("Your taste: the server did not answer");
      expect(controller.railProps().dirty).toBe(true); // Rebuild feed is the way to try again
      expect(controller.railProps().order).toBe("taste");
      expect(controller.tasteApplied()).toBe(false);
      end = "none"; controller.rebuild(); await settle();
      r = controller.receiptProps()!;
      expect(r.note).toBe("Your taste is built overnight. Nothing to sort by yet.");
      end = "not-connected"; controller.rebuild(); await settle();
      expect(controller.receiptProps()!.note).toBe("Your taste needs the Bandpass server.");
      expect(stories(list).map((c) => c.li)).toEqual(bySupporters);
    });
    it("B2: the receipt carries scored of shown, live with the filters, and the development build logs the two numbers and nothing else (AC-3, AC-12)", async () => {
      const said: string[] = [];
      const log = vi.spyOn(console, "debug").mockImplementation((m: unknown) => { said.push(String(m)); });
      try {
        controller = make({ walk, taste: { offered: () => true, load: answering({ 5: 800, 3: 300, 7: 800, 1: 100 }) } });
        await controller.start();
        controller.setOrder("taste"); await settle(4); controller.rebuild(); await settle();
        expect(controller.receiptProps()!.note).toBe("4 of 10 scored");
        const lines = said.filter((m) => m.includes("taste"));
        expect(lines).toEqual(["[bandpass] rail: taste: 4 of 10 shown scored"]);
        controller.setFilter("albumsOnly", true); await settle(6);
        expect(controller.receiptProps()!.note).toBe("1 of 2 scored");
        controller.setFilter("albumsOnly", false); await settle(6);
        // Another order chosen and not yet rebuilt: the list is still in taste order, and the receipt still counts.
        controller.setOrder("supporters"); await settle(4);
        expect(controller.receiptProps()!.note).toBe("4 of 10 scored");
      } finally { log.mockRestore(); }
    });
    it("B2: a Rebuild that scored nothing says so, and a note of the scan's own follows the count", async () => {
      controller = make({ walk, taste: { offered: () => true, load: answering({}) }, loadCards: async () => "stalled" });
      await controller.start();
      controller.setOrder("taste"); await settle(4); controller.rebuild(); await settle();
      expect(controller.tasteApplied()).toBe(true);
      expect(controller.receiptProps()!.note).toBe("Nothing here has a score yet. · Bandcamp stopped loading");
    });
    it("B1: not offered (no server, or Recommendations off) the rail has no such order, a stored choice reads as Bandcamp's order, and a list in it goes back when the offer ends", async () => {
      await setSelection(1, { ...DEFAULT_SELECTION, order: "taste", range: "7d" });
      controller = make({ walk });
      await controller.start();
      expect(controller.railProps().orders!.map((o) => o.id)).not.toContain("taste");
      expect(controller.railProps().order).toBe("newest"); expect(controller.railProps().range).toBe("7d"); expect(controller.railProps().dirty).toBe(true); // the range alone
      controller.setOrder("taste"); await settle(4);
      expect(controller.railProps().order).toBe("newest");
      controller.stop();
      let on = true;
      const cards0 = stories(list).map((c) => c.li);
      const load = answering({ 5: 800 });
      controller = make({ walk, taste: { offered: () => on, load } });
      await controller.start();
      expect(controller.railProps().order).toBe("taste");
      controller.rebuild(); await settle();
      expect(stories(list)[0]!.li).toBe(cards0[5]);
      on = false; controller.tasteOfferChanged(); await settle(6);
      expect(stories(list).map((c) => c.li)).toEqual(cards0);
      expect(controller.railProps().order).toBe("newest");
      expect(controller.railProps().orders!.map((o) => o.id)).not.toContain("taste");
      expect(controller.tasteApplied()).toBe(false);
    });
  });
  it("release date: Rebuild orders by the cached release dates, asks the queue for the missing ones, and offers Re-rank when another lands (tweak 2026-09-08)", async () => {
    const cards0 = stories(list);
    const rel = (c: ReturnType<typeof stories>[number], releaseDate: number): Release => ({ key: c.key, type: c.type, id: c.tralbumId, albumId: c.tralbumId, bandId: c.bandId, title: "", artist: "", trackCount: 1, tracks: [], artId: 0, label: "", releaseDate });
    await putRelease(rel(cards0[3]!, NOW - 10), NOW * 1000);
    await putRelease(rel(cards0[5]!, NOW - 5), NOW * 1000);
    const enqueue = vi.fn<(task: Task) => Promise<void>>(async () => undefined);
    controller = make({ enqueue, dataDebounceMs: 0 });
    await controller.start();
    controller.setOrder("released");
    await tick(); await tick();
    expect(controller.railProps().orders!.map((o) => o.id)).toContain("released");
    controller.rebuild();
    for (let i = 0; i < 20; i++) await tick();
    const after = stories(list).map((c) => c.li);
    expect(after[0]).toBe(cards0[5]!.li);
    expect(after[1]).toBe(cards0[3]!.li);
    expect(after.slice(2)).toEqual(cards0.filter((_, i) => i !== 3 && i !== 5).map((c) => c.li));
    // The eight cards without a date are asked for, once, at the background priority: albums as albums, tracks as tracks (no album known here).
    const asked = enqueue.mock.calls.map((c) => c[0]);
    expect(asked.length).toBe(8);
    expect(asked.every((t) => t.kind === "release" && t.priority === 2)).toBe(true);
    expect(asked.find((t) => t.tralbumId === cards0[0]!.tralbumId)!.tralbumType).toBe("a");
    expect(asked.find((t) => t.tralbumId === cards0[1]!.tralbumId)!.tralbumType).toBe("t");
    expect(asked.some((t) => t.tralbumId === cards0[3]!.tralbumId)).toBe(false);
    let r = controller.receiptProps()!;
    expect(r.orderLabel).toBe("release date");
    expect(r.onRerank).toBeUndefined();
    // A date lands: the page does not move, the receipt offers Re-rank with the count of dates known.
    await putRelease(rel(cards0[1]!, NOW - 1), NOW * 1000);
    for (let i = 0; i < 10; i++) await tick();
    expect(stories(list).map((c) => c.li)).toEqual(after);
    r = controller.receiptProps()!;
    expect(typeof r.onRerank).toBe("function");
    expect(r.rerankLabel).toBe("Re-rank (3 of 10 dates known)");
    r.onRerank!();
    for (let i = 0; i < 10; i++) await tick();
    expect(stories(list)[0]!.li).toBe(cards0[1]!.li);
    expect(controller.receiptProps()!.onRerank).toBeUndefined();
  });
  it("New releases only hides purchase cards live, the compact also-bought notices with them, persists, counts the releases, and names itself in the receipt (tweak 2026-09-08)", async () => {
    list.insertAdjacentHTML("beforeend", readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/story-nr.html"), "utf8"));
    // Two compact "also bought" notices (np) and a band post (bp): innards without item attributes, never cards.
    for (const cls of ["np", "np", "bp"]) { const li = document.createElement("li"); li.className = `story ${cls}`; li.append(Object.assign(document.createElement("div"), { className: "story-innards" })); list.append(li); }
    controller = make();
    await controller.start();
    expect(controller.railProps().releasesCount).toBe(1);
    expect(controller.railProps().releasesOnly).toBe(false);
    expect(controller.railProps().total).toBe(14);
    controller.setReleasesOnly(true);
    for (let i = 0; i < 6; i++) await tick();
    expect((await getSelection(1)).releasesOnly).toBe(true);
    const cards = stories(list);
    expect(cards.filter((c) => c.li.hasAttribute("data-bandpass-hidden")).length).toBe(10);
    expect(cards[10]!.li.hasAttribute("data-bandpass-hidden")).toBe(false);
    const others = Array.from(list.querySelectorAll<HTMLElement>(":scope > li.story.np, :scope > li.story.bp"));
    expect(others.every((li) => li.hasAttribute("data-bandpass-hidden"))).toBe(true);
    expect(controller.railProps().dirty).toBe(false);
    const r = controller.receiptProps()!;
    expect(r.shown).toBe(1); expect(r.total).toBe(14);
    expect(r.filtersLabel).toContain("new releases only");
    controller.setReleasesOnly(false);
    for (let i = 0; i < 6; i++) await tick();
    // The release card and a purchase card share one item: one card per item (2026-09-14), the purchase stands (first in Bandcamp's order), the release hides and the receipt says so.
    expect(list.querySelectorAll("[data-bandpass-hidden]").length).toBe(1);
    expect(controller.receiptProps()?.shown ?? controller.railProps().shown).toBe(13);
    expect(controller.receiptProps()?.duplicatesHidden).toBe(1);
    // Switch-off with the filter on leaves nothing hidden, notices included.
    controller.setReleasesOnly(true);
    for (let i = 0; i < 6; i++) await tick();
    expect(list.querySelectorAll("[data-bandpass-hidden]").length).toBe(13);
    controller.stop();
    expect(list.querySelectorAll("[data-bandpass-hidden]").length).toBe(0);
  });
  it("raises the curtain at the press, carries the scan and the load in it, and drops it after the apply (fix 2026-09-10: ten silent seconds before the load phase)", async () => {
    const calls: string[] = [];
    controller = make({ curtain: (text) => { calls.push(`show:${text}`); return { update: (t) => calls.push(`update:${t}`), hide: () => calls.push("hide") }; }, loadCards: async (o) => { o.onProgress?.({ loaded: 10, wanted: 10 }); return "covered"; } });
    await controller.start();
    controller.setOrder("supporters");
    await tick();
    controller.rebuild();
    for (let i = 0; i < 20; i++) await tick();
    expect(calls[0]).toMatch(/^show:Scanning/);
    expect(calls.filter((c) => c.startsWith("show:")).length).toBe(1);
    expect(calls).toContain("update:Loading cards · 0 of 10");
    expect(calls).toContain("update:Loading cards · 10 of 10");
    expect(calls[calls.length - 1]).toBe("hide");
    expect(document.querySelectorAll('[data-bandpass="curtain"]').length).toBe(0);
  });
  it("a walk that throws still ends the busy window, so the queue is not held until a reload (2026-09-14: the buyer lists stuck at 0 after a Rebuild)", async () => {
    const busy: boolean[] = [];
    controller = make({ walk: async () => { throw new Error("boom"); }, onBusy: (b) => { busy.push(b); } });
    await controller.start();
    controller.setOrder("supporters");
    await tick();
    controller.rebuild();
    for (let i = 0; i < 10; i++) await tick();
    expect(busy).toEqual([true, false]);
    expect(controller.railProps().scanning).toBeUndefined();
    expect(controller.receiptProps()?.note ?? controller.railProps().dirty).toBeTruthy();
  });
  it("a cancelled or rate-limited walk leaves the page untouched and says so", async () => {
    controller = make({ walk: async () => ({ stopped: "rate-limited", inRange: 0, walk: { oldest: null, newest: null, end: false, stories: [] } }) });
    await controller.start();
    controller.setOrder("supporters");
    await tick();
    const before = stories(list).map((c) => c.li);
    controller.rebuild();
    for (let i = 0; i < 10; i++) await tick();
    expect(stories(list).map((c) => c.li)).toEqual(before);
    expect(controller.receiptProps()!.note).toContain("slow down");
    expect(controller.railProps().dirty).toBe(true);
  });
  it("mark all as seen writes every loaded key, offers undo, and undo restores", async () => {
    controller = make();
    await controller.start();
    controller.markAll();
    for (let i = 0; i < 5; i++) await tick();
    expect(Object.keys(await readSeen(1)).length).toBe(10);
    const p = controller.railProps();
    expect(p.undo!.label).toBe("10 stories marked as seen");
    p.undo!.onUndo();
    for (let i = 0; i < 5; i++) await tick();
    expect(await readSeen(1)).toEqual({});
    expect(controller.railProps().undo).toBeUndefined();
  });
  it("the person, 2026-11-20: seen and heard are one mark; Mark all as seen writes heard marks too once Undo has passed, so they reach the phone; Undo in time writes none", async () => {
    const keys = stories(list).map((c) => c.key).filter((k) => /^[at]\d+$/.test(k));
    expect(keys.length).toBeGreaterThan(0);
    controller = make({ heardHoldMs: 500 });
    await controller.start();
    controller.markAll();
    for (let i = 0; i < 5; i++) await tick();
    expect(await readHeard(1)).toEqual({});                                      // held while Undo is offered: a synced mark cannot be taken back
    await new Promise((r) => setTimeout(r, 700));
    expect(Object.keys(await readHeard(1)).sort()).toEqual([...keys].sort());
    controller.stop(); await fakeBrowser.storage.local.remove("heard:1");
    controller = make({ heardHoldMs: 500 });
    await controller.start();
    controller.markAll();
    for (let i = 0; i < 5; i++) await tick();
    controller.railProps().undo!.onUndo();
    await new Promise((r) => setTimeout(r, 700));
    expect(await readHeard(1)).toEqual({});
    controller.stop(); await fakeBrowser.storage.local.remove("heard:1");
    controller = make({ heardHoldMs: 60_000 });                                  // a page left before the hold ends still writes them
    await controller.start();
    controller.markAll();
    for (let i = 0; i < 5; i++) await tick();
    controller.stop();
    for (let i = 0; i < 5; i++) await tick();
    expect(Object.keys(await readHeard(1)).length).toBe(keys.length);
  });
  it("Unheard only hides what was heard on another device by the time the page loaded; a mark arriving later moves nothing (006 AC-18)", async () => {
    const [first, second] = stories(list);
    // The heard record holds a mark the sync brought from the phone; the feed's own seen record knows nothing of it.
    await fakeBrowser.storage.local.set({ "heard:1": { writtenAt: 1, keys: { [first!.key]: 5 }, from: "sync" } });
    controller = make();
    await controller.start();
    controller.setNewOnly(true);
    for (let i = 0; i < 5; i++) await tick();
    expect(first!.li.hasAttribute("data-bandpass-hidden")).toBe(true);
    expect(controller.railProps().newCount).toBe(9);
    // A second mark arrives while the page is open, and then the person's own play changes the seen record: the card stays.
    await fakeBrowser.storage.local.set({ "heard:1": { writtenAt: 2, keys: { [first!.key]: 5, [second!.key]: 6 }, from: "sync" } });
    await fakeBrowser.storage.local.set({ "seen:1": { writtenAt: 2, keys: { [stories(list)[2]!.key]: 7 } } });
    for (let i = 0; i < 6; i++) await tick();
    expect(second!.li.hasAttribute("data-bandpass-hidden")).toBe(false);
    expect(stories(list)[2]!.li.hasAttribute("data-bandpass-hidden")).toBe(true);
    expect(first!.li.hasAttribute("data-bandpass-hidden")).toBe(true);
  });
  it("New only hides seen stories live and the fan solo keeps one buyer", async () => {
    controller = make();
    await controller.start();
    const first = stories(list)[0]!;
    await fakeBrowser.storage.local.set({ "seen:1": { writtenAt: 1, keys: { [first.key]: 5 } } });
    for (let i = 0; i < 5; i++) await tick();
    controller.setNewOnly(true);
    for (let i = 0; i < 5; i++) await tick();
    expect(first.li.hasAttribute("data-bandpass-hidden")).toBe(true);
    expect(controller.railProps().newCount).toBe(9);
    controller.setFanOnly(first.fanId);
    for (let i = 0; i < 5; i++) await tick();
    const visible = stories(list).filter((c) => !c.li.hasAttribute("data-bandpass-hidden"));
    expect(visible.every((c) => c.fanId === first.fanId)).toBe(true);
  });
  it("Bandcamp refilling the list after a rebuild resets the order and offers Rebuild", async () => {
    controller = make();
    await controller.start();
    controller.setOrder("supporters");
    await tick();
    controller.rebuild();
    for (let i = 0; i < 20; i++) await tick();
    expect(controller.state().reordered).toBe(true);
    list.replaceChildren();
    for (let i = 0; i < 5; i++) await tick();
    expect(controller.state().reordered).toBe(false);
    expect(controller.receiptProps()!.note).toBe("Bandcamp reset the order");
    expect(controller.railProps().dirty).toBe(true);
  });
  it("stop restores Bandcamp's order and unhides everything", async () => {
    controller = make();
    await controller.start();
    const before = stories(list).map((c) => c.li);
    controller.setFilter("albumsOnly", true); controller.setOrder("supporters");
    await tick();
    controller.rebuild();
    for (let i = 0; i < 20; i++) await tick();
    controller.stop();
    expect(stories(list).map((c) => c.li)).toEqual(before);
    expect(list.querySelectorAll("[data-bandpass-hidden]").length).toBe(0);
  });
});
