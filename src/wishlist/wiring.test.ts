import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { activeGrid, findFanContainer, gridCards, readFanPageData } from "../host/fanpage";
import { putRelease } from "../feed/releaseCache";
import { markHeard } from "../feed/heardStore";
import type { Release } from "../host/release";
import { EXTRAS_HOST_SELECTOR, ART_HOST_SELECTOR } from "./cards";
import { startFanPage, type FanPageHandles } from "./wiring";
import { barShadow } from "../player/bar";

const fx = (f: string) => readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__", f), "utf8");
const blob = fx("wishlist-pagedata.json");

class FakePort {
  sent: unknown[] = []; cbs: Array<(m: unknown) => void> = []; dcs: Array<() => void> = [];
  postMessage(m: unknown) { this.sent.push(m); }
  onMessage = { addListener: (cb: (m: unknown) => void) => { this.cbs.push(cb); } };
  onDisconnect = { addListener: (cb: () => void) => { this.dcs.push(cb); } };
  disconnect() {}
  receive(m: unknown) { for (const cb of this.cbs) cb(m); }
  types() { return this.sent.map((m) => (m as { type: string }).type); }
  last<T>(t: string) { return this.sent.filter((m) => (m as { type: string }).type === t).at(-1) as T; }
}
const adds: unknown[] = [];
vi.mock("../host/cart", async (orig) => ({ ...(await orig<typeof import("../host/cart")>()), addToCart: vi.fn(async (item: unknown) => { adds.push(item); return { ok: true, value: { id: 1, syncNum: 2 } }; }) }));
// The play-time release call, answered from memory: the run and the item message are what is under test, not the network.
// The card's featured track is the release's third track, so a press that means "the whole album" must start at 101, not at the featured one.
vi.mock("../host/streams", async (orig) => ({ ...(await orig<typeof import("../host/streams")>()), fetchStreams: vi.fn(async (type: "a" | "t", id: number, bandId: number) => { const featured = readFanPageData(document)?.featured.get(`${type}${id}`)?.trackId ?? 103; return { ok: true, value: { type, id, albumId: id, bandId, title: "Rel", artist: "Band", artId: 1, label: "", releaseDate: 0, featuredTrackId: featured, streamingLimit: 0, releaseUrl: null, price: 7, currency: "USD", purchasable: true, tracks: [101, 102, featured].map((tid, i) => ({ id: tid, num: i + 1, title: ["One", "Two", "Three"][i]!, duration: 100 - i * 10, streamable: true, url: `https://t4.bcbits.com/stream/x/mp3-128/${tid}`, price: 1 })) } }; }) }));
const releaseFor = (key: string, id: number, bandId: number): Release => ({ key, type: "a", id, albumId: id, bandId, title: "Rel", artist: "Band", trackCount: 3, artId: 1, label: "", releaseDate: 0, price: 7, currency: "USD", purchasable: true, tracks: [{ id: 101, title: "One", duration: 100, num: 1, price: 1 }, { id: 102, title: "Two", duration: 90, num: 2, price: 1 }, { id: 103, title: "Three", duration: 80, num: 3, price: 1 }] });
const tick = (n = 4) => Array.from({ length: n }).reduce<Promise<void>>((p) => p.then(() => new Promise((r) => setTimeout(r, 0))), Promise.resolve());

describe("startFanPage (005 D4, D5, D6)", () => {
  let port: FakePort; let handles: FanPageHandles | null = null;
  beforeEach(async () => {
    fakeBrowser.reset(); adds.length = 0;
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } });
    // Every card is on screen at once: the observer reports each one as soon as it is observed.
    vi.stubGlobal("IntersectionObserver", class { cb: (e: unknown[]) => void; constructor(cb: (e: unknown[]) => void) { this.cb = cb; } observe(el: Element) { this.cb([{ target: el, isIntersecting: true, intersectionRatio: 1 }]); } unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    document.body.innerHTML = `<div id="pagedata" data-blob='${blob.replace(/'/g, "&#39;")}'></div>` + fx("wishlist.html");
    port = new FakePort();
  });
  afterEach(() => { handles?.stop(); handles = null; document.body.innerHTML = ""; });
  const start = (over: Record<string, unknown> = {}) => {
    const data = readFanPageData(document)!;
    const hooks: Record<string, unknown> = { connect: () => port as never, near: () => "near", trusted: () => true, ...over };
    for (const k of Object.keys(hooks)) if (hooks[k] === null) delete hooks[k];
    handles = startFanPage(document, { enabled: true, background: false }, data, (p) => p, hooks as never);
    return handles;
  };

  it("011: a card the person has heard carries the heard chip, and a play elsewhere adds it without a reload", async () => {
    const data = readFanPageData(document)!;
    start();
    await tick(6);
    const lis = Array.from(document.querySelectorAll<HTMLElement>(ART_HOST_SELECTOR)).map((h) => h.closest<HTMLElement>("li")!);
    expect(lis.length).toBeGreaterThan(1);
    const keyOf = (li: HTMLElement) => `${li.getAttribute("data-tralbumtype")}${li.getAttribute("data-tralbumid")}`;
    const chip = (li: HTMLElement) => li.querySelector<HTMLElement>(ART_HOST_SELECTOR)!.shadowRoot!.querySelector("[aria-label='Heard']");
    expect(chip(lis[0]!)).toBeNull();
    await markHeard(data.fanId, [keyOf(lis[0]!)], 1);
    await tick(4);
    expect(chip(lis[0]!)).not.toBeNull();
    expect(chip(lis[1]!)).toBeNull();
  });
  it("026 (AC-15): a play from a grid in the fan's taste order says so in its origin: wishlist@026 on the person's own wishlist, collection@026 on their collection; any other order is the page's plain code", async () => {
    const was = location.pathname;
    try {
      history.replaceState(null, "", "/fan/wishlist");
      start(); await tick();
      const cards = gridCards(activeGrid(findFanContainer(document)!)!.list);
      const origin = async () => { handles!.play(cards[0]!); await tick(10); return port.last<{ origin?: string }>("play").origin; };
      expect(await origin()).toBe("wishlist");
      handles!.setStandIn({ cards: () => cards, box: () => null, taste: true });
      expect(await origin()).toBe("wishlist@026");
      handles!.setStandIn({ cards: () => cards, box: () => null });
      expect(await origin()).toBe("wishlist");
      history.replaceState(null, "", "/fan");
      handles!.setStandIn({ cards: () => cards, box: () => null, taste: true });
      expect(await origin()).toBe("collection@026");
    } finally { history.replaceState(null, "", was); }
  });
  it("treats every card of the active grid; a press on the first card's native play anchor starts a run of the grid, expanded, from its first track", async () => {
    start();
    await tick();
    expect(document.querySelectorAll(EXTRAS_HOST_SELECTOR).length).toBe(10);
    expect(document.querySelectorAll(ART_HOST_SELECTOR).length).toBe(10);
    const tagline = document.querySelector<HTMLElement>("#wishlist-grid .collection-item-fav-track")!;
    expect(tagline.style.display).toBe("none");
    const container = findFanContainer(document)!;
    const first = container.querySelector<HTMLElement>("#wishlist-grid li.collection-item-container")!;
    (first.querySelector("a.track_play_auxiliary") as HTMLElement).click();
    await tick(10);
    const play = port.last<{ run: Array<{ key: string }>; cursor: number; expand?: boolean; current: { trackId: number } }>("play");
    expect(play).toBeTruthy();
    expect(play.expand).toBe(true);
    expect(play.cursor).toBe(0);
    expect(play.run.length).toBe(10);
    expect(play.current.trackId).toBe(101); // the whole album from its first track, not the featured one
  });
  it("a track row press plays that card from that track; the playing card carries the cover", async () => {
    const container = findFanContainer(document)!;
    const first = container.querySelector<HTMLElement>("#wishlist-grid li.collection-item-container")!;
    const key = `a${first.dataset.tralbumid}`;
    await putRelease(releaseFor(key, Number(first.dataset.tralbumid), Number(first.dataset.bandid)));
    start();
    await tick(6);
    const extras = first.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!;
    (extras.querySelector("button[aria-label^='2. Two']") as HTMLElement).click();
    await tick(10);
    const play = port.last<{ current: { trackId: number; storyKey: string }; expand?: boolean }>("play");
    expect(play.current.trackId).toBe(102);
    expect(play.current.storyKey).toBe(key);
    port.receive({ type: "state", view: { current: { ...play.current, albumId: 1, bandId: 1, title: "Two", artist: "Band", album: "Rel", artId: 1, duration: 90, num: 2, tracks: [{ trackId: 101, albumId: 1, bandId: 1, title: "One", artist: "Band", artId: 1, duration: 100, num: 1 }, { trackId: 102, albumId: 1, bandId: 1, title: "Two", artist: "Band", artId: 1, duration: 90, num: 2 }, { trackId: 103, albumId: 1, bandId: 1, title: "Three", artist: "Band", artId: 1, duration: 80, num: 3 }] }, position: 0, duration: 90, buffered: 0, playing: true, busy: false, restored: false, needsFeed: false, note: null, queue: [], run: { length: 10, cursor: 0, expand: true }, history: [], upcoming: [] } });
    await tick(4);
    expect(first.querySelector(ART_HOST_SELECTOR)!.shadowRoot!.querySelector("button[aria-label='Pause']")).not.toBeNull();
    expect(extras.querySelector("button[aria-current='true']")!.getAttribute("aria-label")).toMatch(/^2\. Two/);
    // The Album pill and its drawer are on the grids too (the person, 2026-09-14 evening): the release's three tracks, the playing one lit.
    const sr = barShadow(document.querySelector<HTMLElement>('[data-bandpass="player"]')!)!;
    const pill = Array.from(sr.querySelectorAll("button")).find((b) => /^Albm/.test(b.textContent ?? ""))!;
    expect(pill.textContent).toBe("Albm · 3");
    pill.click();
    await tick(6);
    expect(sr.querySelector("#bp-drawer [aria-current='true']")!.textContent).toContain("Two");
    expect(port.sent.map((m) => (m as { command?: { command: string } }).command?.command)).not.toContain("expand"); // the drawer is a view (2026-11-10)
    // Follow is on the bar here too; nothing on this page names the followed bands, so it starts as not following.
    expect(sr.querySelector("button[aria-label='Follow Band']")!.getAttribute("aria-pressed")).toBe("false");
  });
  it("the bar matches the feed's (parity, 2026-09-14 evening): with Buy at the minimum off its cart press opens the picker and Add posts the typed amount; a single track's album loads the moment it plays, and the drawer's rows carry cart buttons at the album's prices", async () => {
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: false, recommend: false, recommendExplore: "normal", buyAtMinimum: false } });
    const container = findFanContainer(document)!;
    const first = container.querySelector<HTMLElement>("#wishlist-grid li.collection-item-container")!;
    start();
    await tick(6);
    (first.querySelector("a.track_play_auxiliary") as HTMLElement).click();
    await tick(10);
    const play = port.last<{ current: { trackId: number; storyKey: string; bandId: number } }>("play");
    const { fetchStreams } = await import("../host/streams");
    const before = vi.mocked(fetchStreams).mock.calls.length;
    // A single track plays (its album unknown): the album loads at once, without the drawer.
    port.receive({ type: "state", view: { current: { ...play.current, albumId: 1, bandId: 1, releaseType: "t", title: "Two", artist: "Band", album: "Rel", artId: 1, duration: 90, num: 2, price: 7, currency: "USD", purchasable: true, tracks: [{ trackId: 102, albumId: 1, bandId: 1, title: "Two", artist: "Band", artId: 1, duration: 90, num: 2, price: 1 }] }, position: 0, duration: 90, buffered: 0, playing: true, busy: false, restored: false, needsFeed: false, note: null, queue: [], run: { length: 10, cursor: 0, expand: true }, history: [], upcoming: [] } });
    await tick(12);
    expect(vi.mocked(fetchStreams).mock.calls.slice(before).some(([type, id]) => type === "a" && id === 1)).toBe(true);
    const sr = barShadow(document.querySelector<HTMLElement>('[data-bandpass="player"]')!)!;
    const pill = Array.from(sr.querySelectorAll("button")).find((b) => /^Albm/.test(b.textContent ?? ""))!;
    expect(pill.textContent).toBe("Albm · 3");
    pill.click();
    await tick(6);
    expect(sr.querySelector("#bp-drawer button[aria-label='Add One to cart · $1']")).not.toBeNull();
    // The bar's own cart press asks the price first, and Add posts the typed amount.
    sr.querySelector<HTMLButtonElement>("button[aria-label^='Add Two to cart']")!.click();
    await tick(2);
    expect(adds.length).toBe(0);
    const field = sr.querySelector<HTMLInputElement>("input[aria-label='Amount in USD']")!;
    field.value = "11"; field.dispatchEvent(new Event("input", { bubbles: true }));
    await tick(2);
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await tick(2);
    (Array.from(sr.querySelectorAll("button")).find((b) => b.textContent === "Add · $11") as HTMLElement).click();
    await tick(8);
    expect(adds).toHaveLength(1);
    expect(adds[0]).toMatchObject({ unitPrice: 11, itemType: "t" });
    expect(sr.textContent).toContain("Added to your cart · $11");
  });
  it("add to cart posts the release at its minimum through the shared flow and the row reads In cart; a track buy posts the track; owned cards get no cart row", async () => {
    const container = findFanContainer(document)!;
    const cards = Array.from(container.querySelectorAll<HTMLElement>("#wishlist-grid li.collection-item-container"));
    const first = cards[0]!;
    const key = `a${first.dataset.tralbumid}`;
    await putRelease(releaseFor(key, Number(first.dataset.tralbumid), Number(first.dataset.bandid)));
    start();
    await tick(6);
    const extras = first.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!;
    const add = Array.from(extras.querySelectorAll("button")).find((b) => /^Add to cart/.test(b.textContent ?? ""))!;
    expect(add.textContent).toContain("$7");
    add.click();
    await tick(8);
    expect(adds.length).toBe(1);
    expect(adds[0]).toMatchObject({ itemType: "a", itemId: Number(first.dataset.tralbumid), unitPrice: 7, currency: "USD" });
    expect(Array.from(extras.querySelectorAll("button")).some((b) => /^In cart/.test(b.textContent ?? ""))).toBe(true);
    expect(extras.querySelector("a[href='https://bandcamp.com/cart']")).not.toBeNull();
    // the release is in the cart: no track offers a buy any more
    expect(extras.querySelector("button[aria-label^='Add ']")).toBeNull();
    // an owned card (the fourth) has no cart row at all
    const owned = cards[3]!.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!;
    expect(Array.from(owned.querySelectorAll("button")).some((b) => /cart/i.test(b.textContent ?? ""))).toBe(false);
  });
  it("a track card offers its row buy as well; the chip carries aria-expanded from Bandcamp's list (usability run 1, 2026-09-09)", async () => {
    const container = findFanContainer(document)!;
    const cards = Array.from(container.querySelectorAll<HTMLElement>("#wishlist-grid li.collection-item-container"));
    const trackCard = cards.find((li) => li.dataset.tralbumtype === "t")!;
    const key = `t${trackCard.dataset.tralbumid}`;
    await putRelease({ ...releaseFor(key, Number(trackCard.dataset.tralbumid), Number(trackCard.dataset.bandid)), type: "t", tracks: [{ id: Number(trackCard.dataset.tralbumid), title: "Solo", duration: 100, num: 1, price: 1 }] });
    start();
    await tick(6);
    const extras = trackCard.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!;
    expect(extras.querySelector("button[aria-label^='1. Solo']")).not.toBeNull();
    expect(extras.querySelector("button[aria-label^='Add Solo']")).not.toBeNull(); // the row buy stays on a track card too (the person, 2026-09-09)
    expect(Array.from(extras.querySelectorAll("button")).some((b) => /^Add to cart/.test(b.textContent ?? ""))).toBe(true);
    const chip = cards[0]!.querySelector(ART_HOST_SELECTOR)!.shadowRoot!.querySelector("button[aria-label*='supporters']")!;
    expect(chip.getAttribute("aria-expanded")).toBe("false");
    const deets = cards[0]!.querySelector<HTMLElement>(".collected-by .deets")!;
    deets.style.display = "block";
    handles!.stop(); handles = null; // a fresh mount reads the open state; live, the observer's class-change sync repaints
    start();
    await tick(6);
    expect(cards[0]!.querySelector(ART_HOST_SELECTOR)!.shadowRoot!.querySelector("button[aria-label*='supporters']")!.getAttribute("aria-expanded")).toBe("true");
  });
  it("a preorder card has no album row but offers its released tracks one by one (research 2026-09-09: Bandcamp sells them)", async () => {
    const container = findFanContainer(document)!;
    const first = container.querySelector<HTMLElement>("#wishlist-grid li.collection-item-container")!;
    const key = `a${first.dataset.tralbumid}`;
    const pd = document.querySelector<HTMLElement>("#pagedata")!;
    const blobData = JSON.parse(pd.dataset.blob!) as { item_cache: { wishlist: Record<string, { is_preorder: boolean }> } };
    blobData.item_cache.wishlist[key]!.is_preorder = true;
    pd.dataset.blob = JSON.stringify(blobData);
    // Track 103 is unreleased: it comes back without a price.
    await putRelease({ ...releaseFor(key, Number(first.dataset.tralbumid), Number(first.dataset.bandid)), tracks: [{ id: 101, title: "One", duration: 100, num: 1, price: 1 }, { id: 102, title: "Two", duration: 90, num: 2, price: 1 }, { id: 103, title: "Three", duration: 80, num: 3 }] });
    start();
    await tick(6);
    const extras = first.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!;
    expect(Array.from(extras.querySelectorAll("button")).some((b) => /Add to cart/.test(b.textContent ?? ""))).toBe(false);
    expect(extras.querySelector("button[aria-label^='Add One']")).not.toBeNull();
    expect(extras.querySelector("button[aria-label^='Add Two']")).not.toBeNull();
    expect(extras.querySelector("button[aria-label^='Add Three']")).toBeNull();
  });
  it("without a trust hook, a synthetic click on Add to cart posts nothing (review 2026-09-09)", async () => {
    const container = findFanContainer(document)!;
    const first = container.querySelector<HTMLElement>("#wishlist-grid li.collection-item-container")!;
    await putRelease(releaseFor(`a${first.dataset.tralbumid}`, Number(first.dataset.tralbumid), Number(first.dataset.bandid)));
    start({ trusted: null });
    await tick(6);
    const extras = first.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!;
    const add = Array.from(extras.querySelectorAll("button")).find((b) => /^Add to cart/.test(b.textContent ?? ""))!;
    add.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    await tick(6);
    expect(adds.length).toBe(0);
  });
  it("cards leave with the treated grid when a tab without one becomes active, and return with it (review 2026-09-09)", async () => {
    start();
    await tick();
    expect(document.querySelectorAll(EXTRAS_HOST_SELECTOR).length).toBe(10);
    const wishlist = document.querySelector("#wishlist-grid")!;
    // The follow tabs' wrappers have no collection list; the fixture's cut stops at the search grids, so add one beside them.
    const followers = document.createElement("div"); followers.id = "followers-grid"; followers.className = "grid follow-grid"; wishlist.parentElement!.append(followers);
    wishlist.classList.remove("active"); followers.classList.add("active");
    await new Promise((r) => setTimeout(r, 400));
    expect(document.querySelectorAll(EXTRAS_HOST_SELECTOR).length).toBe(0);
    followers.classList.remove("active"); wishlist.classList.add("active");
    await new Promise((r) => setTimeout(r, 400));
    expect(document.querySelectorAll(EXTRAS_HOST_SELECTOR).length).toBe(10);
  });
  it("the collection tab's cards are treated too (2026-09-09): its one card gets extras and art hosts", async () => {
    const container = findFanContainer(document)!;
    for (const li of container.querySelectorAll("#grid-tabs li")) li.classList.toggle("active", li.getAttribute("data-tab") === "collection");
    container.querySelector("#wishlist-grid")!.classList.remove("active");
    container.querySelector("#collection-grid")!.classList.add("active");
    start();
    await tick(6);
    const card = container.querySelector<HTMLElement>("#collection-items li.collection-item-container")!;
    expect(card.querySelector(EXTRAS_HOST_SELECTOR)).not.toBeNull();
    expect(card.querySelector(ART_HOST_SELECTOR)).not.toBeNull();
    expect(card.querySelector(EXTRAS_HOST_SELECTOR)!.parentElement!.classList.contains("collection-item-details-container")).toBe(true); // before the span that holds the tagline, not inside it
  });
  it("stop removes every host and every inline style, and disconnects the player", async () => {
    const h = start();
    await tick();
    h.stop();
    expect(document.querySelectorAll("[data-bandpass]").length).toBe(0);
    for (const sel of [".collection-item-fav-track", ".collection-item-actions", ".collected-by-header"]) for (const el of document.querySelectorAll<HTMLElement>(sel)) expect(el.getAttribute("style") ?? "", sel).toBe("");
    handles = null;
  });
});

describe("startFanPage on another fan's page (013 H2)", () => {
  let port: FakePort; let handles: FanPageHandles | null = null;
  beforeEach(async () => {
    fakeBrowser.reset(); adds.length = 0;
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } });
    vi.stubGlobal("IntersectionObserver", class { cb: (e: unknown[]) => void; constructor(cb: (e: unknown[]) => void) { this.cb = cb; } observe(el: Element) { this.cb([{ target: el, isIntersecting: true, intersectionRatio: 1 }]); } unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    document.body.innerHTML = fx("fan-visitor.html");
    port = new FakePort();
  });
  afterEach(() => { handles?.stop(); handles = null; document.body.innerHTML = ""; });

  it("treats the visitor's collection cards; an item the viewer owns shows no cart row whatever the page fan's state; heard is the viewer's", async () => {
    const data = readFanPageData(document)!;
    expect(data.ownPage).toBe(false);
    const lis = Array.from(document.querySelectorAll<HTMLElement>("#collection-items li.collection-item-container"));
    const keyOf = (li: HTMLElement) => `${li.dataset.tralbumtype}${li.dataset.tralbumid}`;
    for (const li of lis.slice(0, 2)) await putRelease(releaseFor(keyOf(li), Number(li.dataset.tralbumid), Number(li.dataset.bandid)));
    handles = startFanPage(document, { enabled: true, background: false }, data, (p) => p, { connect: () => port as never, near: () => "near", trusted: () => true } as never);
    await tick(6);
    expect(document.querySelectorAll(EXTRAS_HOST_SELECTOR).length).toBe(lis.length);
    const buttons = (li: HTMLElement) => Array.from(li.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!.querySelectorAll("button")).map((b) => b.textContent ?? "");
    expect(buttons(lis[0]!).some((t) => /^Add to cart/.test(t))).toBe(true);
    // the second card is the viewer's own (the page's viewer lookup), not the page fan's purchase
    expect(buttons(lis[1]!).some((t) => /cart/i.test(t))).toBe(false);
    const chip = (li: HTMLElement) => li.querySelector<HTMLElement>(ART_HOST_SELECTOR)!.shadowRoot!.querySelector("[aria-label='Heard']");
    await markHeard(1000001, [keyOf(lis[2]!)], 1);
    await tick(4);
    expect(chip(lis[2]!)).toBeNull();
    await markHeard(1, [keyOf(lis[2]!)], 1);
    await tick(4);
    expect(chip(lis[2]!)).not.toBeNull();
  });
});
