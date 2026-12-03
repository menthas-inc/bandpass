import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { readFanPageData, type GridCard } from "../host/fanpage";
import type { CollectionPage, CollectionPageItem } from "../host/fan";
import type { Result } from "../host/http";
import { ROW_SELECTOR, rowShadow } from "./controls";
import { STAND_IN_SELECTOR, standInShadow } from "./grid";
import { DEFAULT_COLL_SELECTION } from "./rank";
import { setCollSelection, getCollSelection } from "./selection";
import { writeCopy } from "./store";
import { startCollection, type CollectionHandle } from "./wiring";
import { addSynced, markHeard } from "../feed/heardStore";

const wishCalls: unknown[] = [];
vi.mock("../host/wishlist", async (orig) => ({ ...(await orig<typeof import("../host/wishlist")>()), setWishlisted: vi.fn(async (item: unknown, on: boolean) => { wishCalls.push([item, on]); return { ok: true, value: true }; }) }));

const fx = (f: string) => readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__", f), "utf8");
const NOW = 1_760_000_000_000;
const item = (n: number, supporters = n): CollectionPageItem => ({ key: `a${n}`, type: "a", id: n, bandId: 9, albumId: n, artId: n, featuredTrackId: 0, title: `T${n}`, artist: "A", url: `https://band.bandcamp.com/album/r${n}`, supporters, purchasable: true, preorder: false, labelId: 0, genreId: 0, month: 202609, labelName: "" });
const tick = (n = 6) => Array.from({ length: n }).reduce<Promise<void>>((p) => p.then(() => new Promise((r) => setTimeout(r, 0))), Promise.resolve());

function page(count = 165) {
  document.body.innerHTML = fx("fan-visitor.html");
  const el = document.querySelector("#pagedata")!;
  const blob = JSON.parse(el.getAttribute("data-blob")!);
  blob.collection_data.item_count = count; blob.collection_count = count;
  el.setAttribute("data-blob", JSON.stringify(blob));
}
function source(n: number) {
  // Newest first: a{n} … a1; supporters equal to the id except a2, the most supported.
  const all = Array.from({ length: n }, (_, i) => item(n - i, n - i === 2 ? 10_000 : n - i));
  const calls: Array<string | null> = [];
  const fetchPage = vi.fn(async (_fan: number, cursor: string | null): Promise<Result<CollectionPage>> => {
    calls.push(cursor);
    const start = cursor === null ? 0 : Number(cursor);
    const items = all.slice(start, start + 100);
    return { ok: true, value: { items, viewerOwned: [], more: start + 100 < n, next: String(start + 100), dropped: 0, private: false } };
  });
  return { all, calls, fetchPage };
}

describe("the collection tab (013 H10)", () => {
  let handle: CollectionHandle | null = null;
  let fan: { setStandIn: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn> };
  beforeEach(async () => {
    fakeBrowser.reset(); wishCalls.length = 0;
    await fakeBrowser.storage.local.set({ "collection:1": { writtenAt: Date.now(), owned: ["a5"], wishlisted: [], following: [7] } });
    fan = { setStandIn: vi.fn(), play: vi.fn() };
  });
  afterEach(() => { handle?.stop(); handle = null; document.body.innerHTML = ""; });
  const start = (src: ReturnType<typeof source>, over: Record<string, unknown> = {}) => {
    handle = startCollection({ doc: document, data: readFanPageData(document)!, fan: fan as never, background: () => true, recommendOn: () => false, isVisible: () => true, trusted: () => true, now: () => NOW, fetchPage: src.fetchPage, underLease: (fn: () => Promise<unknown>) => fn(), sleep: async () => undefined, ...over } as never);
    return handle;
  };
  const row = () => rowShadow(document.querySelector<HTMLElement>(ROW_SELECTOR)!)!;
  const standIn = () => { const h = document.querySelector<HTMLElement>(STAND_IN_SELECTOR); return h ? standInShadow(h) ?? null : null; };
  const press = (root: ShadowRoot, name: string | RegExp) => {
    const b = Array.from(root.querySelectorAll<HTMLElement>("button, [role=radio], [role=checkbox]")).find((x) => (typeof name === "string" ? (x.getAttribute("aria-label") ?? x.textContent) === name : name.test(x.getAttribute("aria-label") ?? x.textContent ?? "")));
    if (!b) throw new Error(`no ${String(name)}`);
    b.click();
  };

  it("under 500 the read starts on its own, the copy is kept, Bandcamp's grid stays in purchase order", async () => {
    page(165);
    const src = source(165);
    start(src);
    await tick(10);
    expect(src.calls).toEqual([null, "100"]);
    expect(row().textContent).toContain("165 of 165 shown");
    expect(standIn()).toBeNull();
    expect(Object.keys(await fakeBrowser.storage.local.get(null))).toContain("fancoll:1000001");
  });

  it("an order pressed swaps Bandcamp's grid for Bandpass's, sorted, the fan page's cards following it; pressed again it flips", async () => {
    page(165);
    const src = source(165);
    start(src);
    await tick(10);
    press(row(), "Supporters");
    await tick(4);
    const keys = (fan.setStandIn.mock.calls.at(-1)![0] as { cards(): GridCard[] }).cards().map((c) => c.key);
    expect(keys.slice(0, 3)).toEqual(["a2", "a165", "a164"]);
    expect(keys).toHaveLength(100);
    expect((document.querySelector("#collection-items") as HTMLElement).style.display).toBe("none");
    expect(standIn()!.textContent).toContain("Show 65 more");
    press(row(), "Supporters, most first");
    await tick(4);
    const flipped = (fan.setStandIn.mock.calls.at(-1)![0] as { cards(): GridCard[] }).cards().map((c) => c.key);
    expect(flipped.slice(0, 2)).toEqual(["a1", "a3"]);
    expect((await getCollSelection(1)).reversed).toBe(true);
  });

  it("Random shuffles Bandpass's grid; pressed again it reshuffles and never reverses (the person, 2026-11-10)", async () => {
    page(165);
    start(source(165));
    await tick(10);
    press(row(), "Random");
    await tick(4);
    const first = (await getCollSelection(1));
    expect(first.order).toBe("random");
    const shown = (fan.setStandIn.mock.calls.at(-1)![0] as { cards(): GridCard[] }).cards().map((c) => c.key);
    expect(shown).toHaveLength(100);
    press(row(), "Random order");
    await tick(4);
    const again = await getCollSelection(1);
    expect(again.order).toBe("random");
    expect(again.reversed).toBe(false);
    expect(again.seed).not.toBe(first.seed);
  });

  it("006: under Unheard only, a heard mark from another device removes no card; a play here filters again as before", async () => {
    page(165);
    await setCollSelection(1, { ...DEFAULT_COLL_SELECTION, order: "supporters", filters: { ...DEFAULT_COLL_SELECTION.filters, unheard: true } });
    await writeCopy(1000001, { v: 1, readAt: NOW - 1000, openedAt: NOW, complete: true, count: 3, items: [item(3), item(2, 50), item(1)] }, NOW);
    const never = { all: [], calls: [] as Array<string | null>, fetchPage: vi.fn(() => new Promise<Result<CollectionPage>>(() => undefined)) };
    start(never as never);
    await tick(8);
    expect(standIn()!.textContent).toContain("T2"); expect(standIn()!.textContent).toContain("T3");
    await addSynced(1, [["a2", 5]]);                      // the phone played it
    await tick(8);
    expect(standIn()!.textContent).toContain("T2");       // nothing moves under the reader (BP-1)
    await markHeard(1, ["a3"], 6);                        // a play on this device
    await tick(8);
    expect(standIn()!.textContent).not.toContain("T3");
  });
  it("a fresh copy and a remembered order draw Bandpass's grid before any call lands; 500 or more without a copy waits for the press", async () => {
    page(165);
    await setCollSelection(1, { ...DEFAULT_COLL_SELECTION, order: "supporters" });
    await writeCopy(1000001, { v: 1, readAt: NOW - 1000, openedAt: NOW, complete: true, count: 3, items: [item(3), item(2, 50), item(1)] }, NOW);
    const never = { all: [], calls: [] as Array<string | null>, fetchPage: vi.fn(() => new Promise<Result<CollectionPage>>(() => undefined)) };
    start(never as never);
    await tick(8);
    expect(standIn()!.textContent).toContain("T2");
    handle!.stop(); handle = null;
    fakeBrowser.reset();
    await fakeBrowser.storage.local.set({ "collection:1": { writtenAt: Date.now(), owned: [], wishlisted: [], following: [] } });
    page(3918);
    await setCollSelection(1, { ...DEFAULT_COLL_SELECTION, order: "supporters" });
    const big = source(3918);
    start(big);
    await tick(8);
    expect(big.calls).toEqual([]);
    expect(row().textContent).toContain("Supporters needs the whole collection");
    expect(standIn()).toBeNull();
    press(row(), "Read all 3,918 to sort");
    await tick(60);
    expect(big.calls.length).toBe(40);
    expect(standIn()).not.toBeNull();
  });

  it("Show Bandcamp's grid gives the grid back exactly and forgets the order; the art and the wishlist act only on the person's press", async () => {
    page(165);
    const src = source(165);
    let trusted = false;
    start(src, { trusted: () => trusted });
    await tick(10);
    // A script's press on the row does nothing either (security review).
    press(row(), "Supporters");
    await tick(4);
    expect(standIn()).toBeNull();
    trusted = true;
    press(row(), "Supporters");
    await tick(4);
    trusted = false;
    const root = standIn()!;
    root.querySelector<HTMLButtonElement>('button[aria-label="Play T2 by A, album"]')!.click();
    (Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "wishlist")!).click();
    expect(fan.play).not.toHaveBeenCalled();
    expect(wishCalls).toEqual([]);
    trusted = true;
    root.querySelector<HTMLButtonElement>('button[aria-label="Play T2 by A, album"]')!.click();
    expect(fan.play.mock.calls[0]![0].key).toBe("a2");
    (Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "wishlist")!).click();
    await tick(4);
    expect(wishCalls[0]).toEqual([{ fanId: 1, itemId: 2, itemType: "a", bandId: 9 }, true]);
    press(root, "Show Bandcamp's grid");
    await tick(4);
    expect(standIn()).toBeNull();
    expect((document.querySelector("#collection-items") as HTMLElement).getAttribute("style")).toBeNull();
    expect(fan.setStandIn.mock.calls.at(-1)![0]).toBeNull();
    expect(await getCollSelection(1)).toEqual(DEFAULT_COLL_SELECTION);
  });

  it("stop takes the row and Bandpass's grid away, gives Bandcamp's grid back and cancels a read in flight", async () => {
    page(3918);
    const src = source(3918);
    let release: () => void = () => undefined;
    const slow = vi.fn(async (f: number, c: string | null) => { await new Promise<void>((r) => { release = r; }); return src.fetchPage(f, c); });
    start({ ...src, fetchPage: slow });
    await tick(4);
    press(row(), "Read all 3,918 to sort");
    await tick(4);
    handle!.stop(); handle = null;
    release();
    await tick(6);
    expect(slow).toHaveBeenCalledTimes(1);
    expect(document.querySelector(ROW_SELECTOR)).toBeNull();
    expect(document.querySelector(STAND_IN_SELECTOR)).toBeNull();
    expect((document.querySelector("#collection-items") as HTMLElement).getAttribute("style")).toBeNull();
    expect(fan.setStandIn.mock.calls.at(-1)?.[0] ?? null).toBeNull();
  });

  it("a collection gone private drops the kept copy and Bandpass's grid with it", async () => {
    page(165);
    await setCollSelection(1, { ...DEFAULT_COLL_SELECTION, order: "supporters" });
    await writeCopy(1000001, { v: 1, readAt: NOW - 1000, openedAt: NOW, complete: true, count: 3, items: [item(3), item(2), item(1)] }, NOW);
    const priv = { all: [], calls: [] as Array<string | null>, fetchPage: vi.fn(async (): Promise<Result<CollectionPage>> => ({ ok: true, value: { items: [], viewerOwned: [], more: false, next: null, dropped: 3, private: true } })) };
    start(priv as never);
    await tick(12);
    expect(row().textContent).toContain("This fan's collection is private");
    expect(standIn()).toBeNull();
    expect((await fakeBrowser.storage.local.get("fancoll:1000001"))["fancoll:1000001"]).toBeUndefined();
  });

  it("leaving the collection tab stops a read in flight; a cursor that stops moving leaves the popup's page-changed line", async () => {
    page(3918);
    const src = source(3918);
    let release: () => void = () => undefined;
    const slow = vi.fn(async (f: number, c: string | null) => { await new Promise<void>((r) => { release = r; }); return src.fetchPage(f, c); });
    start({ ...src, fetchPage: slow });
    await tick(4);
    press(row(), "Read all 3,918 to sort");
    await tick(4);
    const container = document.querySelector("#fan-container")!;
    container.querySelector("#collection-grid")!.classList.remove("active");
    container.querySelector('li[data-tab="collection"]')!.classList.remove("active");
    container.querySelector('li[data-tab="followers"]')!.classList.add("active");
    await new Promise((r) => setTimeout(r, 200));
    release();
    await tick(8);
    expect(slow).toHaveBeenCalledTimes(1);
    handle!.stop(); handle = null;

    page(165);
    const echo = { all: [], calls: [] as Array<string | null>, fetchPage: vi.fn(async (): Promise<Result<CollectionPage>> => ({ ok: true, value: { items: [item(1)], viewerOwned: [], more: true, next: "7", dropped: 0, private: false } })) };
    start(echo as never);
    await tick(12);
    const rl = (await fakeBrowser.storage.local.get("ratelimit")).ratelimit as { events: Array<{ kind: string; pass: string }> };
    expect(rl.events[0]).toMatchObject({ kind: "changed", pass: "collection" });
  });

  it("live pass: Bandcamp's grid stays while the read runs and is swapped only once it lands; a Stop with nothing read offers the read again, never a failure", async () => {
    page(3918);
    await setCollSelection(1, { ...DEFAULT_COLL_SELECTION, order: "supporters" });
    const src = source(3918);
    let release: () => void = () => undefined;
    const gated = vi.fn(async (f: number, c: string | null) => { if (c === null) await new Promise<void>((r) => { release = r; }); return src.fetchPage(f, c); });
    start({ ...src, fetchPage: gated });
    await tick(6);
    press(row(), "Read all 3,918 to sort");
    await tick(6);
    expect(standIn()).toBeNull();
    expect((document.querySelector("#collection-items") as HTMLElement).getAttribute("style")).toBeNull();
    // The page in flight when Stop is pressed still lands: what landed is shown, and the rest is offered.
    press(row(), "Stop");
    release();
    await tick(10);
    expect(standIn()).not.toBeNull();
    expect(row().textContent).toContain("Read the rest");
    handle!.stop(); handle = null;

    // Stop before any call went out (the tab hidden, the read waiting): the read is offered again, no failure is claimed.
    fakeBrowser.reset();
    await fakeBrowser.storage.local.set({ "collection:1": { writtenAt: Date.now(), owned: [], wishlisted: [], following: [] } });
    page(3918);
    const idle = source(3918);
    start(idle, { isVisible: () => false, sleep: () => new Promise((r) => setTimeout(r, 5)) });
    await tick(6);
    press(row(), "Read all 3,918 to sort");
    await tick(4);
    press(row(), "Stop");
    await tick(10);
    expect(idle.calls).toEqual([]);
    expect(row().textContent).not.toContain("Could not read");
    expect(row().textContent).toContain("Read all 3,918 to sort");
  });

  it("live pass: refreshing a complete copy is silent: no reading line, no Stop", async () => {
    page(165);
    await writeCopy(1000001, { v: 1, readAt: NOW - 1000, openedAt: NOW, complete: true, count: 3, items: [item(3), item(2), item(1)] }, NOW);
    const never = { all: [], calls: [] as Array<string | null>, fetchPage: vi.fn(() => new Promise<Result<CollectionPage>>(() => undefined)) };
    start(never as never);
    await tick(8);
    expect(never.fetchPage).toHaveBeenCalled();
    expect(row().textContent).not.toContain("Reading");
    expect(row().textContent).toContain("3 of 3 shown");
  });

  describe("026 A8: Your taste on the collection tab", () => {
    type Pending = { keys: string[]; onScores: (s: ReadonlyMap<string, number>) => void; end: (how: string) => void; signal?: AbortSignal };
    let asks: Pending[];
    const taste = () => ({ offered: true, load: vi.fn((keys: readonly string[], onScores: (s: ReadonlyMap<string, number>) => void, o?: { signal?: AbortSignal }) => new Promise<string>((resolve) => { asks.push({ keys: [...keys], onScores, end: resolve, ...(o?.signal ? { signal: o.signal } : {}) }); })) });
    beforeEach(async () => { asks = []; await fakeBrowser.storage.local.set({ settings: { enabled: true, background: true, recommend: true, buyAtMinimum: true } }); });
    const chosen = () => { const b = row().querySelector<HTMLElement>("[role=radio][aria-checked=true]"); return b?.getAttribute("aria-label") ?? b?.textContent ?? ""; };
    /** The first three cards of Bandpass's grid, as the fan page was handed them. */
    const order = () => (standIn() ? (fan.setStandIn.mock.calls.at(-1)![0] as { cards(): GridCard[] } | null)?.cards().slice(0, 3).map((c) => `T${c.key.slice(1)}`) ?? [] : []);

    it("a press asks once for the whole collection's keys and keeps the grid and the mark as they were while it asks; the grid is sorted as the scores land; a second press reverses without asking", async () => {
      page(165); const src = source(165); const t = taste();
      start(src, { taste: t });
      await tick(10);
      expect(row().textContent).toContain("Your taste");
      press(row(), /^Supporters/);
      await tick();
      expect(order()).toEqual(["T2", "T165", "T164"]);
      press(row(), /^Your taste/);
      await tick();
      expect(t.load).toHaveBeenCalledTimes(1);
      expect(asks[0]!.keys.length).toBe(165); expect(asks[0]!.keys.slice(0, 2)).toEqual(["a165", "a164"]);
      expect(chosen()).toContain("Supporters"); expect(order()).toEqual(["T2", "T165", "T164"]);   // AC-4: the mark and the grid stay on the order the list is in
      expect(row().textContent).toContain("Sorting by your taste…");
      asks[0]!.onScores(new Map([["a1", 900], ["a7", 100], ["a9", 500]]));
      await tick();
      expect(chosen()).toBe("Closest to your taste first"); expect(order()).toEqual(["T1", "T9", "T7"]);
      asks[0]!.end("done");
      await tick();
      expect(row().textContent).toContain("Sorted by your taste, 3 of 165 scored");
      expect(row().textContent).not.toContain("Sorting by your taste…");
      expect(fan.setStandIn.mock.calls.at(-1)![0]).toMatchObject({ taste: true });      // the fan page's plays then say so in their origin
      expect((await getCollSelection(1)).order).toBe("taste");
      press(row(), /taste/i);
      await tick();
      expect(t.load).toHaveBeenCalledTimes(1);
      expect(order()).toEqual(["T7", "T9", "T1"]);                                     // furthest first; the unscored still after
      expect((await getCollSelection(1)).reversed).toBe(true);
      press(row(), /^Supporters/);
      await tick();
      expect(fan.setStandIn.mock.calls.at(-1)![0]).not.toHaveProperty("taste");
    });
    it("another order pressed while asking drops the answer: the ask is cancelled, and scores that still arrive move nothing", async () => {
      page(165); const src = source(165); const t = taste();
      start(src, { taste: t });
      await tick(10);
      press(row(), /^Your taste/);
      await tick();
      press(row(), /^Supporters/);
      await tick();
      expect(asks[0]!.signal?.aborted).toBe(true);
      asks[0]!.onScores(new Map([["a1", 900]])); asks[0]!.end("cancelled");
      await tick();
      expect(chosen()).toContain("Supporters"); expect(order()).toEqual(["T2", "T165", "T164"]);
      expect(row().textContent).not.toContain("your taste…");
    });
    it("States: not connected, a press changes nothing and the row says so, and the choice stays stored; the server away says so with Try again, which asks again; none scored keeps the list's own order", async () => {
      page(165); const src = source(165); const t = taste();
      start(src, { taste: t });
      await tick(10);
      press(row(), /^Your taste/); await tick();
      asks[0]!.end("not-connected"); await tick();
      expect(row().textContent).toContain("Your taste needs the Bandpass server.");
      expect(chosen()).toContain("Purchase order"); expect(standIn()).toBeNull();        // Bandcamp's own grid, untouched
      expect((await getCollSelection(1)).order).toBe("taste");
      press(row(), /^Your taste/); await tick();                                         // pressed again: asked again, not reversed
      expect(t.load).toHaveBeenCalledTimes(2); expect((await getCollSelection(1)).reversed).toBe(false);
      asks[1]!.end("away"); await tick();
      expect(row().textContent).toContain("Your taste: the server did not answer");
      press(row(), "Try again"); await tick();
      expect(t.load).toHaveBeenCalledTimes(3);
      asks[2]!.onScores(new Map()); asks[2]!.end("done"); await tick();
      expect(row().textContent).toContain("Nothing here has a score yet.");
      expect(chosen()).toContain("Purchase order"); expect(standIn()).toBeNull();
    });
    it("a stored choice of Your taste asks once the collection is read; a stored Your scenes is purchase order; a build with no server offers no Your taste and a stored choice of it draws the list's own order", async () => {
      await setCollSelection(1, { ...DEFAULT_COLL_SELECTION, order: "taste" });
      page(165); const src = source(165); const t = taste();
      start(src, { taste: t });
      await tick(12);
      expect(t.load).toHaveBeenCalledTimes(1); expect(asks[0]!.keys.length).toBe(165);
      handle!.stop(); handle = null;
      await fakeBrowser.storage.local.set({ "selection:collection:1": { order: "scenes", reversed: false, filters: DEFAULT_COLL_SELECTION.filters } });
      page(165); const none = { offered: false, load: vi.fn() };
      start(source(165), { taste: none });
      await tick(12);
      expect(row().textContent).not.toContain("Your taste"); expect(row().textContent).not.toContain("Your scenes");
      expect(chosen()).toContain("Purchase order"); expect(standIn()).toBeNull();
      handle!.stop(); handle = null;
      await setCollSelection(1, { ...DEFAULT_COLL_SELECTION, order: "taste" });
      page(165);
      start(source(165), { taste: none });
      await tick(12);
      expect(none.load).not.toHaveBeenCalled(); expect(chosen()).toContain("Purchase order"); expect(standIn()).toBeNull();
      expect((await getCollSelection(1)).order).toBe("taste");
      // Recommendations off: the same. No row offers it and nothing is asked; on again, the stored choice is asked for.
      handle!.stop(); handle = null;
      await fakeBrowser.storage.local.set({ settings: { enabled: true, background: true, recommend: false, buyAtMinimum: true } });
      page(165); const off = taste();
      start(source(165), { taste: off });
      await tick(12);
      expect(row().textContent).not.toContain("Your taste"); expect(off.load).not.toHaveBeenCalled(); expect(standIn()).toBeNull();
      await fakeBrowser.storage.local.set({ settings: { enabled: true, background: true, recommend: true, buyAtMinimum: true } });
      await tick(6);
      expect(row().textContent).toContain("Your taste"); expect(off.load).toHaveBeenCalledTimes(1);
    });
  });
});

