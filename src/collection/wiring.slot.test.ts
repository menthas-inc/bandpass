// The fan page's one stand-in slot with both rows mounted (host-page review, Stop 3: two handles wrote it, the last writer won). The collection
// tab's grid and the wishlist tab's grid each hand the fan page their cards while their own tab is shown, and a clear from the one that does
// not hold the slot changes nothing. Real fan page, real rows; the reads and the taste ask are fakes.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { readFanPageData } from "../host/fanpage";
import type { CollectionPage, CollectionPageItem } from "../host/fan";
import type { Result } from "../host/http";
import { EXTRAS_HOST_SELECTOR } from "../wishlist/cards";
import { startFanPage, type FanPageHandles } from "../wishlist/wiring";
import { ROW_SELECTOR, rowShadow } from "./controls";
import { STAND_IN_SELECTOR, standInShadow } from "./grid";
import { startCollection, startWishlist, type CollectionHandle } from "./wiring";

const fx = (f: string) => readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__", f), "utf8");
const NOW = 1_760_000_000_000;
vi.setConfig({ testTimeout: 20_000 });
/** Past the grids' observer (150 ms debounce) and what it starts. */
const settle = () => new Promise((r) => setTimeout(r, 400));
const tick = (n = 8) => Array.from({ length: n }).reduce<Promise<void>>((p) => p.then(() => new Promise((r) => setTimeout(r, 0))), Promise.resolve());
class FakePort {
  sent: unknown[] = []; postMessage(m: unknown) { this.sent.push(m); }
  onMessage = { addListener: () => undefined }; onDisconnect = { addListener: () => undefined }; disconnect() {}
}
const item = (n: number, supporters = n): CollectionPageItem => ({ key: `a${n}`, type: "a", id: n, bandId: 9, albumId: n, artId: n, featuredTrackId: 0, title: `T${n}`, artist: "A", url: `https://band.bandcamp.com/album/r${n}`, supporters, purchasable: true, preorder: false, labelId: 0, genreId: 0, month: 202609, labelName: "" });
const pages = (items: CollectionPageItem[]) => vi.fn(async (): Promise<Result<CollectionPage>> => ({ ok: true, value: { items, viewerOwned: [], more: false, next: null, dropped: 0, private: false } }));

describe("one stand-in slot, two rows (host-page review, Stop 3)", () => {
  let fan: FanPageHandles | null = null; let coll: CollectionHandle | null = null; let wish: CollectionHandle | null = null;
  beforeEach(async () => {
    fakeBrowser.reset();
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 }, settings: { enabled: true, background: true, recommend: true, buyAtMinimum: true }, "collection:1": { writtenAt: Date.now(), owned: [], wishlisted: [], following: [] } });
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const blob = JSON.parse(fx("wishlist-pagedata.json")); blob.collection_data.item_count = 30; blob.wishlist_data.item_count = 20;
    document.body.innerHTML = `<div id="pagedata"></div>${fx("wishlist.html")}`;
    document.querySelector("#pagedata")!.setAttribute("data-blob", JSON.stringify(blob));
  });
  afterEach(() => { wish?.stop(); coll?.stop(); fan?.stop(); wish = coll = fan = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

  const show = (tab: "collection" | "wishlist") => {
    for (const li of document.querySelectorAll<HTMLElement>("#grid-tabs li[data-tab]")) li.classList.toggle("active", li.dataset.tab === tab);
    document.querySelector("#collection-grid")!.classList.toggle("active", tab === "collection");
    document.querySelector("#wishlist-grid")!.classList.toggle("active", tab === "wishlist");
  };
  const rows = () => Array.from(document.querySelectorAll<HTMLElement>(ROW_SELECTOR));
  const collRow = () => rowShadow(rows().find((r) => r.closest("#collection-grid"))!)!;
  const wishRow = () => rowShadow(rows().find((r) => !r.closest("#collection-grid"))!)!;
  const grids = () => Array.from(document.querySelectorAll<HTMLElement>(STAND_IN_SELECTOR));
  const collGrid = () => { const h = grids().find((g) => g.closest("#collection-grid")); return h ? standInShadow(h)! : null; };
  const wishGrid = () => { const h = grids().find((g) => !g.closest("#collection-grid")); return h ? standInShadow(h)! : null; };
  /** The fan page's cards are a grid's when its cards carry the page's extras. */
  const treated = (root: ShadowRoot | null) => (root ? root.querySelectorAll(EXTRAS_HOST_SELECTOR).length : 0);
  const press = (root: ShadowRoot, name: string | RegExp) => {
    const b = Array.from(root.querySelectorAll<HTMLElement>("button, [role=radio]")).find((x) => (typeof name === "string" ? (x.getAttribute("aria-label") ?? x.textContent) === name : name.test(x.getAttribute("aria-label") ?? x.textContent ?? "")));
    if (!b) throw new Error(`no ${String(name)}`);
    b.click();
  };
  const mount = () => {
    const data = readFanPageData(document)!;
    fan = startFanPage(document, { enabled: true, background: false }, data, (p) => p, { connect: () => new FakePort() as never, near: () => "near", trusted: () => true });
    const common = { doc: document, data, fan, background: () => true, isVisible: () => true, trusted: () => true, now: () => NOW, underLease: (fn: () => Promise<unknown>) => fn(), sleep: async () => undefined };
    const scores = new Map(Array.from({ length: 20 }, (_, i) => [`a${100 + i}`, 900 - i] as [string, number]));
    const taste = { offered: true, load: vi.fn(async (_keys: readonly string[], onScores: (s: ReadonlyMap<string, number>) => void) => { onScores(scores); return "done" as const; }) };
    coll = startCollection({ ...common, fetchPage: pages(Array.from({ length: 30 }, (_, i) => item(30 - i))), taste } as never);
    wish = startWishlist({ ...common, fetchPage: pages(Array.from({ length: 20 }, (_, i) => item(100 + i))), taste } as never);
  };
  /** The collection sorted by supporters on its tab, then the wishlist sorted by taste on its. */
  const bothSorted = async () => {
    mount(); show("collection"); await settle();
    press(collRow(), /^Supporters/); await tick(20);
    expect(treated(collGrid())).toBe(30);
    show("wishlist"); await settle();
    press(wishRow(), "Your taste"); await settle();
    expect(wishGrid()).not.toBeNull();
    expect(treated(wishGrid())).toBe(20);
  };

  it("collection sorted, then the wishlist in Your taste, then back to the collection: the collection grid's cards are the page's again, and the wishlist's are not", async () => {
    await bothSorted();
    show("collection"); await settle();
    expect(treated(collGrid())).toBe(30);
    expect(treated(wishGrid())).toBe(0);
    show("wishlist"); await settle();                                              // and round again
    expect(treated(wishGrid())).toBe(20); expect(treated(collGrid())).toBe(0);
  });
  it("the mirror: the collection re-ordering while the wishlist tab is shown does not take the slot from the wishlist's grid", async () => {
    await bothSorted();
    press(collRow(), /^Random/); await tick(20);                                    // a re-apply of the collection (a selection from another tab, a heard mark, a buyers run)
    expect(treated(wishGrid())).toBe(20); expect(treated(collGrid())).toBe(0);
    press(collRow(), "Purchase order"); await tick(20);                             // the collection's grid goes: its clear is not the wishlist's
    expect(treated(wishGrid())).toBe(20);
    show("collection"); await settle();
    expect(collGrid()).toBeNull(); expect(treated(wishGrid())).toBe(0);
  });
});
