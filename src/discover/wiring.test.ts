import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { discoverCards, findCardGrid, findResultsContainer, readDiscoverContext, DISCOVER_PATH } from "../host/discover";
import { markHeard } from "../feed/heardStore";
import { EXTRAS_HOST_SELECTOR, ART_HOST_SELECTOR } from "../wishlist/cards";
import { startDiscover, type DiscoverHandles } from "./wiring";
import { ROW_SELECTOR, rowShadow } from "../collection/controls";
import { bandcampFetch } from "../host/http";
import { barShadow } from "../player/bar";

const fx = (f: string) => readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__", f), "utf8");
const results = JSON.parse(fx("discover-results.json"));
const ctxBlob = fx("discover-context.json");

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
const httpCalls: string[] = [];
vi.mock("../host/cart", async (orig) => ({ ...(await orig<typeof import("../host/cart")>()), addToCart: vi.fn(async (item: unknown) => { adds.push(item); return { ok: true, value: { id: 1, syncNum: 2 } }; }) }));
vi.mock("../host/http", () => ({ bandcampFetch: vi.fn(async (p: string) => { httpCalls.push(p); if (p === DISCOVER_PATH) return { ok: true, value: results }; return { ok: false, failure: { kind: "http", status: 500 } }; }) }));
vi.mock("../host/release", async (orig) => ({ ...(await orig<typeof import("../host/release")>()), fetchRelease: vi.fn(async (type: "a" | "t", id: number, bandId: number) => ({ ok: true, value: { key: `${type}${id}`, type, id, albumId: id, bandId, title: "Rel", artist: "Band", trackCount: 3, artId: 1, label: "", releaseDate: 0, price: 7, currency: "USD", purchasable: true, tracks: [{ id: 101, title: "One", duration: 100, num: 1, price: 1 }, { id: 102, title: "Two", duration: 90, num: 2, price: 1 }, { id: 103, title: "Three", duration: 80, num: 3, price: 1 }] } })) }));
vi.mock("../host/streams", async (orig) => ({ ...(await orig<typeof import("../host/streams")>()), fetchStreams: vi.fn(async (type: "a" | "t", id: number, bandId: number) => ({ ok: true, value: { type, id, albumId: id, bandId, title: "Rel", artist: "Band", artId: 1, label: "", releaseDate: 0, featuredTrackId: 103, streamingLimit: 0, releaseUrl: null, price: 7, currency: "USD", purchasable: true, tracks: [101, 102, 103].map((tid, i) => ({ id: tid, num: i + 1, title: ["One", "Two", "Three"][i]!, duration: 100 - i * 10, streamable: true, url: `https://t4.bcbits.com/stream/x/mp3-128/${tid}`, price: 1 })) } })) }));
const tick = (n = 4) => Array.from({ length: n }).reduce<Promise<void>>((p) => p.then(() => new Promise((r) => setTimeout(r, 0))), Promise.resolve());

describe("startDiscover (007 B3)", () => {
  let port: FakePort; let handles: DiscoverHandles | null = null;
  beforeEach(async () => {
    fakeBrowser.reset(); adds.length = 0; httpCalls.length = 0;
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } });
    vi.stubGlobal("IntersectionObserver", class { cb: (e: unknown[]) => void; constructor(cb: (e: unknown[]) => void) { this.cb = cb; } observe(el: Element) { this.cb([{ target: el, isIntersecting: true, intersectionRatio: 1 }]); } unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    document.body.innerHTML = fx("discover.html");
    document.getElementById("DiscoverApp")!.setAttribute("data-blob", ctxBlob);
    const grid = findCardGrid(document)!;
    grid.getBoundingClientRect = () => ({ width: 1576, left: 100, top: 0, right: 1676, bottom: 0, height: 0, x: 100, y: 0, toJSON: () => ({}) }) as DOMRect;
    port = new FakePort();
  });
  afterEach(() => { handles?.stop(); handles = null; document.body.innerHTML = ""; });
  const start = (loc = new URL("https://bandcamp.com/discover")) => {
    const ctx = readDiscoverContext(document)!;
    handles = startDiscover(document, { enabled: true, background: false }, ctx, (p) => p, { connect: () => port as never, near: () => "near", trusted: () => true, location: () => loc });
    return handles;
  };

  it("011: a card the person has heard carries the heard chip, and a play elsewhere adds it without a reload", async () => {
    const [first, second] = discoverCards(findCardGrid(document)!);
    await markHeard(1, [first!.key], 1);
    start();
    await tick(8);
    const chip = (li: HTMLElement) => li.querySelector<HTMLElement>(ART_HOST_SELECTOR)!.shadowRoot!.querySelector("[aria-label='Heard']");
    expect(chip(first!.li)).not.toBeNull();
    expect(chip(second!.li)).toBeNull();
    await markHeard(1, [second!.key], 2);
    await tick(4);
    expect(chip(second!.li)).not.toBeNull();
  });
  it("applies the layout, asks the results call once for the page's state, and treats every card the results know", async () => {
    start();
    await tick(8);
    const container = findResultsContainer(document)!;
    expect(container.querySelector<HTMLElement>(".focused-result")!.style.display).toBe("none");
    expect(container.querySelector<HTMLElement>(".divider")!.style.display).toBe("none");
    expect(container.style.gridTemplateColumns).toBe("1fr");
    expect(findCardGrid(document)!.style.gridTemplateColumns).toContain("repeat(5");
    expect(httpCalls.filter((p) => p === DISCOVER_PATH).length).toBe(1);
    expect(document.querySelectorAll(EXTRAS_HOST_SELECTOR).length).toBe(6);
    expect(document.querySelectorAll(ART_HOST_SELECTOR).length).toBe(6);
    const first = document.querySelector<HTMLElement>("li.tralbum-card")!;
    const host = first.querySelector(EXTRAS_HOST_SELECTOR)!;
    expect(host.parentElement!.classList.contains("content")).toBe(true);
    expect(host.previousElementSibling!.classList.contains("header")).toBe(true);
  });
  it("cart rows from the results: a preorder has none, a priced release shows its minimum in major units, a zero-priced one has none either (Bandcamp hands it out as a download; 2026-10-08); the featured track shows until the release lands", async () => {
    start();
    await tick(8);
    const cards = Array.from(document.querySelectorAll<HTMLElement>("li.tralbum-card"));
    const texts = cards.map((c) => Array.from(c.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!.querySelectorAll("button")).filter((b) => /cart/i.test(b.textContent ?? "")).map((b) => b.textContent));
    expect(texts[0]).toEqual([]); // Wayfarer: a preorder
    expect(texts[1]).toEqual([]); // Alien Metal: 0 AUD, no cart line
    expect(texts[2]![0]).toContain("$10.99"); // Chat Pile
    const rows = cards[2]!.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!.querySelectorAll("button[aria-label*='. ']");
    expect(rows.length).toBe(1); // the featured track only, until the release call lands
    expect(rows[0]!.getAttribute("aria-label")).toContain("Deep Blue");
  });
  it("a trusted press on Bandcamp's play control plays the release from its first track with the grid as the run; the art click too; the playing card gets the cover", async () => {
    start();
    await tick(8);
    const cards = Array.from(document.querySelectorAll<HTMLElement>("li.tralbum-card"));
    cards[2]!.querySelector<HTMLElement>("button.play-pause-button")!.click();
    await tick(10);
    const play = port.last<{ run: Array<{ key: string; bandId: number }>; cursor: number; expand?: boolean; current: { trackId: number; storyKey: string } }>("play");
    expect(play).toBeTruthy();
    expect(play.expand).toBe(true);
    expect(play.cursor).toBe(2);
    expect(play.run.length).toBe(6);
    expect(play.run[2]!.bandId).toBe(1349082205); // the band id came from the results
    expect(play.current.trackId).toBe(101);
    expect(play.current.storyKey).toBe("a3543734916");
    port.receive({ type: "state", view: { current: { ...play.current, albumId: 3543734916, bandId: 1349082205, title: "One", artist: "Band", album: "Rel", artId: 1, duration: 100, num: 1, tracks: [] }, position: 0, duration: 100, buffered: 0, playing: true, busy: false, restored: false, needsFeed: false, note: null, queue: [], run: { length: 6, cursor: 2, expand: true }, history: [], upcoming: [] } });
    await tick(4);
    expect(cards[2]!.querySelector(ART_HOST_SELECTOR)!.shadowRoot!.querySelector("button[aria-label='Pause']")).not.toBeNull();
    const bar = document.querySelector('[data-bandpass="player"]')!;
    expect(bar).not.toBeNull();
    // The Album pill and its drawer are on the grids too (the person, 2026-09-14 evening).
    expect(Array.from(barShadow(bar as HTMLElement)!.querySelectorAll("button")).some((b) => /^Albm/.test(b.textContent ?? ""))).toBe(true);
    expect(barShadow(bar as HTMLElement)!.querySelector("button[aria-label='Follow Band']")).not.toBeNull();
    // A card press loads the album the moment its track plays, as on the feed (parity, 2026-09-14 evening).
    const { fetchStreams } = await import("../host/streams");
    expect(vi.mocked(fetchStreams).mock.calls.some(([type, id]) => type === "a" && id === 3543734916)).toBe(true);
    // A set-price release: the bar's cart press posts at its price even with Buy at the minimum off (UX review 2026-09-14 evening).
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: false, recommend: false, recommendExplore: "normal", buyAtMinimum: false } });
    await tick(4);
    port.receive({ type: "state", view: { current: { ...play.current, albumId: 3543734916, bandId: 1349082205, title: "One", artist: "Band", album: "Rel", artId: 1, duration: 100, num: 1, tracks: [], price: 7, currency: "USD", purchasable: true, setPrice: true }, position: 0, duration: 100, buffered: 0, playing: true, busy: false, restored: false, needsFeed: false, note: null, queue: [], run: { length: 6, cursor: 2, expand: true }, history: [], upcoming: [] } });
    await tick(4);
    (barShadow(bar as HTMLElement)!.querySelector("button[aria-label^='Add Rel to cart']") as HTMLElement).click();
    await tick(8);
    expect(barShadow(bar as HTMLElement)!.querySelector("[role='group'][aria-label='Your price']")).toBeNull();
    expect(adds).toHaveLength(1);
    expect(adds[0]).toMatchObject({ unitPrice: 7 });
    // The heart goes to Bandcamp as on the feed: the album's wishlist call (it fails here, the mock answers 500, and the bar says so).
    (barShadow(bar as HTMLElement)!.querySelector("button[aria-label='Add to wishlist']") as HTMLElement).click();
    await tick(6);
    expect(httpCalls.some((p) => p.includes("collect_item_cb"))).toBe(true);
    cards[3]!.querySelector<HTMLElement>("div.focus-target")!.click();
    await tick(10);
    expect(port.last<{ current: { storyKey: string } }>("play").current.storyKey).toBe("a3533068293");
  });
  it("add to cart posts the results' price through the shared flow", async () => {
    start();
    await tick(8);
    const card = document.querySelectorAll<HTMLElement>("li.tralbum-card")[2]!;
    const sr = card.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!;
    Array.from(sr.querySelectorAll("button")).find((b) => /^Add to cart/.test(b.textContent ?? ""))!.click();
    await tick(8);
    expect(adds.length).toBe(1);
    expect(adds[0]).toMatchObject({ itemType: "a", itemId: 3543734916, bandId: 1349082205, unitPrice: 10.99, currency: "USD" });
    expect(Array.from(sr.querySelectorAll("button")).some((b) => /^In cart/.test(b.textContent ?? ""))).toBe(true);
  });
  it("a card the results do not know stays Bandcamp's; cards appended later are treated when the results reach them", async () => {
    start();
    await tick(8);
    const grid = findCardGrid(document)!;
    const stray = grid.querySelector("li.tralbum-card")!.cloneNode(true) as HTMLElement;
    stray.setAttribute("data-test", "results-grid-item-999");
    grid.append(stray);
    await new Promise((r) => setTimeout(r, 250));
    expect(stray.querySelector(EXTRAS_HOST_SELECTOR)).toBeNull();
    expect(document.querySelectorAll(EXTRAS_HOST_SELECTOR).length).toBe(6);
  });
  it("reads the card's own text colour and draws the extras in it (dark pages)", async () => {
    const first = document.querySelector<HTMLElement>("li.tralbum-card")!;
    first.querySelector<HTMLElement>("div.title")!.style.color = "rgb(255, 255, 255)";
    start();
    await tick(8);
    const sr = first.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!;
    expect((sr.querySelector("a") as HTMLAnchorElement).style.color).toBe("rgb(255, 255, 255)");
    const second = document.querySelectorAll<HTMLElement>("li.tralbum-card")[1]!;
    expect((second.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!.querySelector("a") as HTMLAnchorElement).style.color).not.toBe("rgb(255, 255, 255)");
    // A filter change recolours the page in place (Bandcamp transitions the colours); the extras follow once the transition ends (fix 2026-09-09).
    const title = first.querySelector<HTMLElement>("div.title")!;
    title.style.color = "rgb(20, 20, 20)";
    const ended = new Event("transitionend", { bubbles: true });
    Object.defineProperty(ended, "propertyName", { value: "color" });
    title.dispatchEvent(ended);
    await tick(8);
    await new Promise((r) => setTimeout(r, 200));
    expect((sr.querySelector("a") as HTMLAnchorElement).style.color).toBe("rgb(20, 20, 20)");
  });
  it("with background work on, a visible card's release is asked for after the dwell, fetched by this tab's executor, cached and drawn: the loading line goes and the tracks appear", async () => {
    const ctx = readDiscoverContext(document)!;
    handles = startDiscover(document, { enabled: true, background: true }, ctx, (p) => p, { connect: () => port as never, near: () => "near", trusted: () => true, location: () => new URL("https://bandcamp.com/discover") });
    await tick(8);
    const first = document.querySelectorAll<HTMLElement>("li.tralbum-card")[2]!;
    const sr = first.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!;
    expect(sr.textContent).toContain("Deep Blue"); // the featured track from the results
    await new Promise((r) => setTimeout(r, 2500)); // the 400 ms dwell, the executor's first run, the cache landing
    expect(sr.textContent).not.toContain("Loading the rest");
    expect(sr.querySelectorAll("button[aria-label*='. ']").length).toBe(3);
    expect(sr.querySelector("button[aria-label^='1. One']")).not.toBeNull();
  });
  it("stop removes every node and restores every inline style", async () => {
    const h = start();
    await tick(8);
    h.stop(); handles = null;
    expect(document.querySelectorAll("[data-bandpass]").length).toBe(0);
    const container = findResultsContainer(document)!;
    expect(container.getAttribute("style") ?? "").toBe("");
    expect(container.querySelector<HTMLElement>(".focused-result")!.getAttribute("style") ?? "").toBe("");
    expect(findCardGrid(document)!.getAttribute("style") ?? "").toBe("");
    for (const art of document.querySelectorAll<HTMLElement>("div.image-container")) expect(art.getAttribute("style") ?? "").toBe("");
  });
});

describe("026 C6: Your taste on discover", () => {
  type Pending = { keys: string[]; onScores: (s: ReadonlyMap<string, number>) => void; end: (how: string) => void };
  let port: FakePort; let handles: DiscoverHandles | null = null; let asks: Pending[];
  const taste = (offered = true) => ({ offered, load: vi.fn((keys: readonly string[], onScores: (s: ReadonlyMap<string, number>) => void) => new Promise<string>((resolve) => { asks.push({ keys: [...keys], onScores, end: resolve }); })) });
  const KEYS = ["a3062985372", "a824574161", "a3543734916", "a3533068293", "a2296857657", "a295441197"];
  beforeEach(async () => {
    fakeBrowser.reset(); adds.length = 0; httpCalls.length = 0; asks = [];
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 }, settings: { enabled: true, background: false, recommend: true, buyAtMinimum: true } });
    vi.stubGlobal("IntersectionObserver", class { cb: (e: unknown[]) => void; constructor(cb: (e: unknown[]) => void) { this.cb = cb; } observe(el: Element) { this.cb([{ target: el, isIntersecting: true, intersectionRatio: 1 }]); } unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    document.body.innerHTML = fx("discover.html");
    document.getElementById("DiscoverApp")!.setAttribute("data-blob", ctxBlob);
    findCardGrid(document)!.style.display = "grid";   // Bandcamp's stylesheet's, which the fixture does not carry
    port = new FakePort();
  });
  afterEach(() => { handles?.stop(); handles = null; document.body.innerHTML = ""; });
  const start = (t: ReturnType<typeof taste>) => {
    handles = startDiscover(document, { enabled: true, background: false }, readDiscoverContext(document)!, (p) => p, { connect: () => port as never, near: () => "near", trusted: () => true, location: () => new URL("https://bandcamp.com/discover"), taste: t as never });
    return handles;
  };
  const host = () => document.querySelector<HTMLElement>(ROW_SELECTOR);
  const row = () => rowShadow(host()!)!;
  const radios = () => Array.from(row().querySelectorAll<HTMLElement>("[role=radio]"));
  const chosen = () => { const b = row().querySelector<HTMLElement>("[role=radio][aria-checked=true]"); return b?.getAttribute("aria-label") ?? b?.textContent ?? ""; };
  const press = (name: string | RegExp) => {
    const b = Array.from(row().querySelectorAll<HTMLElement>("button, [role=radio]")).find((x) => (typeof name === "string" ? (x.getAttribute("aria-label") ?? x.textContent) === name : name.test(x.getAttribute("aria-label") ?? x.textContent ?? "")));
    if (!b) throw new Error(`no ${String(name)}`);
    b.click();
  };
  const lis = () => Array.from(findCardGrid(document)!.querySelectorAll<HTMLElement>(":scope > li.tralbum-card"));
  const idOf = (li: HTMLElement) => `a${li.getAttribute("data-test")!.replace("results-grid-item-", "")}`;
  /** The cards as CSS draws them: by `order`, then by place in the list. */
  const drawn = () => lis().map((li, i) => ({ li, i, o: Number(li.style.order || 0) })).sort((x, y) => x.o - y.o || x.i - y.i).map((x) => idOf(x.li));
  const playRun = async (li: HTMLElement) => { li.querySelector<HTMLElement>("button.play-pause-button")!.click(); await tick(10); return port.last<{ run: Array<{ key: string }>; origin?: string }>("play"); };

  it("the row sits in the results container above the grid's block and offers Bandcamp's order and Your taste, nothing else; nothing is asked or styled until a press", async () => {
    const t = taste(); start(t); await tick(8);
    expect(host()!.parentElement).toBe(findResultsContainer(document)); expect(host()!.nextElementSibling!.matches("div.results-grid")).toBe(true);
    expect(radios().map((r) => r.textContent!.replace(/[^A-Za-z' ]/g, "").trim())).toEqual(["Bandcamp's order", "Your taste"]);
    expect(row().querySelectorAll("[role=checkbox]").length).toBe(0);
    expect(chosen()).toBe("Bandcamp's order");
    expect(t.load).not.toHaveBeenCalled(); expect(drawn()).toEqual(KEYS); expect(lis().every((li) => li.style.order === "")).toBe(true);
    expect((await playRun(lis()[2]!)).origin).toBe("discover");
  });

  it("Your taste asks for the cards' keys and keeps the mark while it asks; as scores land the cards are drawn closest first without one being moved; the player's run follows the drawn order and says discover@026; pressed again it reverses with no ask", async () => {
    const t = taste(); start(t); await tick(8);
    const before = lis();
    press("Your taste"); await tick();
    expect(t.load).toHaveBeenCalledTimes(1); expect(asks[0]!.keys).toEqual(KEYS);
    expect(chosen()).toBe("Bandcamp's order"); expect(row().textContent).toContain("Sorting by your taste…"); expect(drawn()).toEqual(KEYS);
    asks[0]!.onScores(new Map([[KEYS[4]!, 900], [KEYS[1]!, 300]])); asks[0]!.end("done"); await tick();
    expect(chosen()).toBe("Closest to your taste first");
    expect(drawn()).toEqual([KEYS[4], KEYS[1], KEYS[0], KEYS[2], KEYS[3], KEYS[5]]);   // unscored after, in Bandcamp's order
    expect(lis()).toEqual(before);                                                    // no card moved: Vue's list is as Vue left it
    expect(row().textContent).toContain("Sorted by your taste, 2 of 6 scored");
    const play = await playRun(lis()[1]!);
    expect(play.run.map((r) => r.key)).toEqual([KEYS[4], KEYS[1], KEYS[0], KEYS[2], KEYS[3], KEYS[5]]);
    expect(play.origin).toBe("discover@026");
    press(/taste/i); await tick();
    expect(t.load).toHaveBeenCalledTimes(1);
    expect(drawn()).toEqual([KEYS[1], KEYS[4], KEYS[0], KEYS[2], KEYS[3], KEYS[5]]);
    expect(chosen()).toBe("Furthest from your taste first");
    press("Bandcamp's order"); await tick();
    expect(drawn()).toEqual(KEYS); expect(lis().every((li) => li.style.order === "")).toBe(true);
    expect((await playRun(lis()[2]!)).origin).toBe("discover");
  });

  it("a batch from View more results is asked for and ordered in", async () => {
    const t = taste(); start(t); await tick(8);
    press("Your taste"); await tick();
    asks[0]!.onScores(new Map([[KEYS[4]!, 900]])); asks[0]!.end("done"); await tick();
    // Bandcamp appends the next batch; the results call's next page knows it.
    vi.mocked(bandcampFetch).mockImplementationOnce(async () => ({ ok: true, value: { ...results, results: [{ ...results.results[0], item_id: 777 }], cursor: null } }) as never);
    const grid = findCardGrid(document)!;
    const more = grid.querySelector("li.tralbum-card")!.cloneNode(true) as HTMLElement;
    more.setAttribute("data-test", "results-grid-item-777"); more.removeAttribute("style");
    for (const ours of more.querySelectorAll("[data-bandpass]")) ours.remove();
    grid.append(more);
    await vi.waitFor(() => expect(t.load).toHaveBeenCalledTimes(2), { timeout: 3_000 });
    expect(asks[1]!.keys).toEqual([...KEYS, "a777"]);
    expect(drawn().at(-1)).toBe("a777");                                              // untouched until its score lands: after the sorted ones
    asks[1]!.onScores(new Map([[KEYS[4]!, 900], ["a777", 950]])); asks[1]!.end("done"); await tick();
    expect(drawn().slice(0, 2)).toEqual(["a777", KEYS[4]]);
    expect(row().textContent).toContain("Sorted by your taste, 2 of 7 scored");
  });

  it("a grid node Bandcamp replaces (a filter change) puts the row back on Bandcamp's order: nothing of the old sort is carried over", async () => {
    const t = taste(); start(t); await tick(8);
    press("Your taste"); await tick();
    asks[0]!.onScores(new Map([[KEYS[4]!, 900]])); asks[0]!.end("done"); await tick();
    expect(chosen()).toBe("Closest to your taste first");
    const old = findCardGrid(document)!;
    const next = old.cloneNode(true) as HTMLElement;
    for (const li of next.querySelectorAll<HTMLElement>("li")) { li.style.removeProperty("order"); for (const ours of li.querySelectorAll("[data-bandpass]")) ours.remove(); }
    old.replaceWith(next);
    await vi.waitFor(() => expect(chosen()).toBe("Bandcamp's order"), { timeout: 3_000 });
    expect(t.load).toHaveBeenCalledTimes(1);
    expect(lis().every((li) => li.style.order === "")).toBe(true);
    expect(row().textContent).not.toContain("Sorted by your taste");
    expect(host()!.isConnected).toBe(true);
    expect((await playRun(lis()[2]!)).origin).toBe("discover");
  });

  it("live pass 2026-12-03: a press before the results call has joined any card asks nothing yet and says it is sorting; once the cards join it asks, and a 404 says what every surface says", async () => {
    // The page's own results call is still out: no card is Bandpass's yet.
    let answer: () => void = () => undefined;
    vi.mocked(bandcampFetch).mockImplementationOnce(() => new Promise((resolve) => { answer = () => resolve({ ok: true, value: results } as never); }));
    const t = taste(); start(t); await tick(8);
    press("Your taste"); await tick();
    expect(t.load).not.toHaveBeenCalled();
    expect(row().textContent).toContain("Sorting by your taste…"); expect(row().textContent).not.toContain("Nothing here has a score yet.");
    answer(); await vi.waitFor(() => expect(t.load).toHaveBeenCalledTimes(1), { timeout: 3_000 });
    expect(asks[0]!.keys).toEqual(KEYS);
    asks[0]!.end("none"); await tick();
    expect(row().textContent).toContain("Your taste is built overnight. Nothing to sort by yet.");
    expect(row().textContent).not.toContain("Nothing here has a score yet.");
  });
  it("host-page review 4: a swap that passes through no grid at all (Vue removes the list, then draws the next) still puts the row back on Bandcamp's order", async () => {
    const t = taste(); start(t); await tick(8);
    press("Your taste"); await tick();
    asks[0]!.onScores(new Map([[KEYS[4]!, 900]])); asks[0]!.end("done"); await tick();
    expect(chosen()).toBe("Closest to your taste first");
    const old = findCardGrid(document)!; const parent = old.parentElement!;
    const next = old.cloneNode(true) as HTMLElement;
    for (const li of next.querySelectorAll<HTMLElement>("li")) { li.style.removeProperty("order"); for (const ours of li.querySelectorAll("[data-bandpass]")) ours.remove(); }
    old.remove();
    await new Promise((r) => setTimeout(r, 250));                                 // the observer's pass with no grid
    parent.append(next);
    await vi.waitFor(() => expect(chosen()).toBe("Bandcamp's order"), { timeout: 3_000 });
    expect(row().textContent).not.toContain("Sorted by your taste");
  });
  it("host-page review 3: a grid that is no longer laid out as a grid keeps Bandcamp's order: nothing moves and nothing says it is sorted", async () => {
    findCardGrid(document)!.style.display = "block";
    const t = taste(); start(t); await tick(8);
    press("Your taste"); await tick();
    asks[0]!.onScores(new Map([[KEYS[4]!, 900]])); asks[0]!.end("done"); await tick();
    expect(chosen()).toBe("Bandcamp's order");
    expect(row().textContent).not.toContain("Sorted by your taste");
    expect(lis().every((li) => li.style.order === "")).toBe(true);
    expect((await playRun(lis()[2]!)).origin).toBe("discover");
  });
  it("States: the server away says so with Try again and the cards stay as they are; none scored says so; stop takes the row and every order away", async () => {
    const t = taste(); const h = start(t); await tick(8);
    press("Your taste"); await tick();
    asks[0]!.end("away"); await tick();
    expect(row().textContent).toContain("Your taste: the server did not answer"); expect(chosen()).toBe("Bandcamp's order"); expect(drawn()).toEqual(KEYS);
    press("Try again"); await tick();
    expect(t.load).toHaveBeenCalledTimes(2);
    asks[1]!.onScores(new Map()); asks[1]!.end("done"); await tick();
    expect(row().textContent).toContain("Nothing here has a score yet."); expect(chosen()).toBe("Bandcamp's order");
    press("Your taste"); await tick();
    asks[2]!.onScores(new Map([[KEYS[2]!, 500]])); asks[2]!.end("done"); await tick();
    expect(drawn()[0]).toBe(KEYS[2]);
    h.stop(); handles = null;
    expect(host()).toBeNull(); expect(lis().every((li) => li.style.order === "")).toBe(true);
    expect(document.querySelectorAll("[data-bandpass]").length).toBe(0);
  });

  it("where Your taste is not offered there is no row: a build with no server, or Recommendations off; switched off while sorted, Bandcamp's order comes back", async () => {
    start(taste(false)); await tick(8);
    expect(host()).toBeNull();
    handles!.stop(); handles = null;
    const t = taste(); start(t); await tick(8);
    press("Your taste"); await tick();
    asks[0]!.onScores(new Map([[KEYS[4]!, 900]])); asks[0]!.end("done"); await tick();
    expect(drawn()[0]).toBe(KEYS[4]);
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: false, recommend: false, buyAtMinimum: true } });
    await vi.waitFor(() => expect(host()!.style.display).toBe("none"));
    expect(drawn()).toEqual(KEYS); expect(lis().every((li) => li.style.order === "")).toBe(true);
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: false, recommend: true, buyAtMinimum: true } });
    await vi.waitFor(() => expect(host()!.style.display).toBe(""));
    expect(chosen()).toBe("Bandcamp's order");
  });
});
