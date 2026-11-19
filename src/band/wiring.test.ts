// 011 A8: the band page's glue against the grid fixture: the cards, play, the cart, owned, heard, off.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { findMusicGrid } from "../host/bandpage";
import { putRelease } from "../feed/releaseCache";
import { markHeard } from "../feed/heardStore";
import type { Release } from "../host/release";
import { ART_HOST_SELECTOR, EXTRAS_HOST_SELECTOR, cardShadow } from "../wishlist/cards";
import { startBandPage, type BandPageHandles } from "./wiring";
import { rowShadow } from "../collection/controls";

const fx = (f: string) => readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__", f), "utf8");
const ORIGIN = "https://robsoulrecordings.bandcamp.com";
const FAN = 99;

class FakePort {
  sent: unknown[] = []; cbs: Array<(m: unknown) => void> = []; dcs: Array<() => void> = [];
  postMessage(m: unknown) { this.sent.push(m); }
  onMessage = { addListener: (cb: (m: unknown) => void) => { this.cbs.push(cb); } };
  onDisconnect = { addListener: (cb: () => void) => { this.dcs.push(cb); } };
  disconnect() {}
  receive(m: unknown) { for (const cb of this.cbs) cb(m); }
  last<T>(t: string) { return this.sent.filter((m) => (m as { type: string }).type === t).at(-1) as T; }
}
const adds: unknown[] = [];
vi.mock("../host/cart", async (orig) => ({ ...(await orig<typeof import("../host/cart")>()), addToCart: vi.fn(async (item: unknown) => { adds.push(item); return { ok: true, value: { id: 1, syncNum: 2 } }; }) }));
vi.mock("../host/http", () => ({ bandcampFetch: vi.fn(async () => ({ ok: false, failure: { kind: "http", status: 500 } })) }));
vi.mock("../host/streams", async (orig) => ({ ...(await orig<typeof import("../host/streams")>()), fetchStreams: vi.fn(async (type: "a" | "t", id: number, bandId: number) => ({ ok: true, value: { type, id, albumId: id, bandId, title: "Rel", artist: "Band", artId: 1, label: "", releaseDate: 0, featuredTrackId: 103, streamingLimit: 0, releaseUrl: null, price: 7, currency: "USD", purchasable: true, tracks: [101, 102, 103].map((tid, i) => ({ id: tid, num: i + 1, title: ["One", "Two", "Three"][i]!, duration: 100 - i * 10, streamable: true, url: `https://t4.bcbits.com/stream/x/mp3-128/${tid}`, price: 1 })) } })) }));
const tick = (n = 6) => Array.from({ length: n }).reduce<Promise<void>>((p) => p.then(() => new Promise((r) => setTimeout(r, 0))), Promise.resolve());
const release = (key: string, id: number, bandId: number, over: Partial<Release> = {}): Release => ({ key, type: "a", id, albumId: id, bandId, title: "Rel", artist: "Band", trackCount: 2, artId: 1, label: "Robsoul", releaseDate: 0, price: 7, currency: "USD", purchasable: true, tracks: [{ id: 11, title: "One", duration: 100, num: 1, price: 1 }, { id: 12, title: "Two", duration: 90, num: 2, price: 1, streamable: false }], ...over });

describe("startBandPage (011 A8)", () => {
  let port: FakePort; let handles: BandPageHandles | null = null;
  beforeEach(async () => {
    fakeBrowser.reset(); adds.length = 0;
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } });
    vi.stubGlobal("IntersectionObserver", class { cb: (e: unknown[]) => void; constructor(cb: (e: unknown[]) => void) { this.cb = cb; } observe(el: Element) { this.cb([{ target: el, isIntersecting: true, intersectionRatio: 1 }]); } unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    document.body.innerHTML = fx("bandpage.html");
    port = new FakePort();
  });
  afterEach(() => { handles?.stop(); handles = null; document.body.innerHTML = ""; });
  const start = () => { handles = startBandPage(document, { enabled: true, background: false }, { fanId: FAN, origin: ORIGIN }, (p) => p, { connect: () => port as never, near: () => "near", trusted: () => true }); return handles; };
  const li = (id: string) => document.querySelector<HTMLElement>(`li[data-item-id="${id}"]`)!;
  const extras = (id: string) => cardShadow(li(id).querySelector<HTMLElement>(EXTRAS_HOST_SELECTOR)!)!;
  const art = (id: string) => cardShadow(li(id).querySelector<HTMLElement>(ART_HOST_SELECTOR)!)!;

  it("treats the cards with both ids, in closed roots, the extras inside the card after its link; the rest are Bandcamp's", async () => {
    start(); await tick();
    expect(document.querySelectorAll(EXTRAS_HOST_SELECTOR).length).toBe(4); // the three grid cards and the featured MACO
    expect(document.querySelectorAll(ART_HOST_SELECTOR).length).toBe(4);
    expect(document.querySelector("li.featured-item [data-bandpass='wl-extras']")).not.toBeNull();
    // The art host is the card's, beside Bandcamp's link, never inside it (a press on our control must not follow the link).
    expect(document.querySelector<HTMLElement>("ol.featured-grid")!.style.height).toBe("auto");
    for (const h of document.querySelectorAll(ART_HOST_SELECTOR)) { expect(h.closest("a"), "inside the link").toBeNull(); expect(h.parentElement!.tagName).toBe("LI"); }
    const host = li("album-3301830414").querySelector<HTMLElement>(EXTRAS_HOST_SELECTOR)!;
    expect(host.shadowRoot).toBeNull();
    expect(host.previousElementSibling!.tagName).toBe("A");
    for (const id of ["album-4166876003", "album-55", "package-66"]) expect(li(id).querySelector("[data-bandpass]"), id).toBeNull();
    expect(art("track-1203017367").querySelector("button[aria-label=\"Play what it is (BIG J's flip)\"]")).not.toBeNull();
    // Bandcamp prints the artist under the title on these cards; Bandpass does not print it again.
    expect(extras("track-1203017367").textContent).not.toContain("Doechii");
  });
  it("a plain press on the art plays the release from its first track with the grid as the run; the album page does not open", async () => {
    start(); await tick();
    const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    li("album-3301830414").querySelector("div.art img")!.dispatchEvent(e);
    await tick(10);
    expect(e.defaultPrevented).toBe(true);
    const play = port.last<{ run: Array<{ key: string; bandId: number }>; cursor: number; expand?: boolean; current: { trackId: number; storyKey: string } }>("play");
    expect(play.expand).toBe(true);
    expect(play.run.map((r) => r.key)).toEqual(["a4166876003", "a1428626305", "t1203017367", "a3301830414"]);
    expect(play.cursor).toBe(3);
    expect(play.run[3]!.bandId).toBe(3850193321);
    expect(play.current.trackId).toBe(101);
    // A modified press is Bandcamp's: a new tab.
    const cmd = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, metaKey: true });
    li("album-1428626305").querySelector("div.art")!.dispatchEvent(cmd);
    expect(cmd.defaultPrevented).toBe(false);
  });
  it("the drawn play control plays the card too, and the page does not follow the link", async () => {
    start(); await tick();
    let followed = false;
    document.addEventListener("click", (e) => { if ((e.target as Element).closest?.("a[href]") && !e.defaultPrevented) followed = true; });
    art("album-1428626305").querySelector<HTMLButtonElement>("button[aria-label^='Play ']")!.click();
    await tick(10);
    expect(port.last<{ current: { storyKey: string } }>("play").current.storyKey).toBe("a1428626305");
    expect(followed).toBe(false);
  });
  it("the playing card's control, bottom left, shows pause while the player plays, play when it is paused", async () => {
    start(); await tick();
    li("album-3301830414").querySelector("div.art img")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    await tick(10);
    const play = port.last<{ current: Record<string, unknown> }>("play");
    const state = (playing: boolean) => ({ type: "state", view: { current: { ...play.current, albumId: 3301830414, bandId: 3850193321, title: "One", artist: "Band", album: "Rel", artId: 1, duration: 100, num: 1, tracks: [] }, position: 0, duration: 100, buffered: 0, playing, busy: false, restored: false, needsFeed: false, note: null, queue: [], run: { length: 4, cursor: 3, expand: true }, history: [], upcoming: [] } });
    port.receive(state(true)); await tick();
    expect(art("album-3301830414").querySelector("button[aria-label='Pause']")).not.toBeNull();
    port.receive(state(false)); await tick();
    expect(art("album-3301830414").querySelector("button[aria-label='Play WHISTLE TIP']")).not.toBeNull();
  });
  it("a featured release plays from its own art", async () => {
    start(); await tick();
    const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    document.querySelector("li.featured-item div.art img")!.dispatchEvent(e);
    await tick(10);
    expect(e.defaultPrevented).toBe(true);
    expect(port.last<{ current: { storyKey: string }; cursor: number }>("play")).toMatchObject({ current: { storyKey: "a4166876003" }, cursor: 0 });
  });
  it("a known release: its tracks, an unstreamable one greyed, the label, the cart at its minimum; an owned one has no cart row", async () => {
    await putRelease(release("a3301830414", 3301830414, 3850193321), Date.now());
    await putRelease(release("a1428626305", 1428626305, 3172996493), Date.now());
    await fakeBrowser.storage.local.set({ [`collection:${FAN}`]: { writtenAt: Date.now(), owned: ["a1428626305"], wishlisted: [], following: [], purchasedAt: {} } });
    start(); await tick(10);
    const sr = extras("album-3301830414");
    expect(sr.querySelector("button[aria-label=\"Two can't be played\"]")).not.toBeNull();
    const add = Array.from(sr.querySelectorAll("button")).find((b) => /^Add to cart/.test(b.textContent ?? ""))!;
    expect(add.textContent).toContain("$7");
    add.click();
    await tick(8);
    expect(adds[0]).toMatchObject({ itemType: "a", itemId: 3301830414, bandId: 3850193321, unitPrice: 7, currency: "USD" });
    expect(Array.from(extras("album-1428626305").querySelectorAll("button")).some((b) => /^Add to cart/.test(b.textContent ?? ""))).toBe(false);
  });
  it("an owned release says so where its cart row would be; a preorder says so too; a release with no streamable track has no play control", async () => {
    await putRelease(release("a1428626305", 1428626305, 3172996493), Date.now());
    await putRelease(release("a3301830414", 3301830414, 3850193321, { preorder: true }), Date.now());
    const r = release("t1203017367", 1203017367, 3850193321);
    await putRelease({ ...r, type: "t", tracks: r.tracks.map((t) => ({ ...t, streamable: false as const })) }, Date.now());
    await fakeBrowser.storage.local.set({ [`collection:${FAN}`]: { writtenAt: Date.now(), owned: ["a1428626305"], wishlisted: [], following: [], purchasedAt: {} } });
    start(); await tick(10);
    expect(extras("album-1428626305").textContent).toContain("You own this");
    expect(extras("album-3301830414").textContent).toContain("Pre-order");
    expect(art("track-1203017367").querySelector("button[aria-label^='Play ']")).toBeNull();
    expect(art("album-3301830414").querySelector("button[aria-label^='Play ']")).not.toBeNull();
  });
  it("a heard release carries the chip; a play elsewhere adds it", async () => {
    await markHeard(FAN, ["a3301830414"], 1);
    start(); await tick();
    expect(art("album-3301830414").querySelector("[aria-label='Heard']")).not.toBeNull();
    expect(art("track-1203017367").querySelector("[aria-label='Heard']")).toBeNull();
    await markHeard(FAN, ["t1203017367"], 2);
    await tick();
    expect(art("track-1203017367").querySelector("[aria-label='Heard']")).not.toBeNull();
  });
  it("stop leaves no node and no inline style of ours, and the art is a link again", async () => {
    const grid = findMusicGrid(document)!;
    const before = grid.innerHTML;
    start(); await tick();
    handles!.stop(); handles = null;
    expect(document.querySelectorAll("[data-bandpass]").length).toBe(0);
    expect(grid.innerHTML).toBe(before);
    expect(document.querySelector("ol.featured-grid")!.hasAttribute("style")).toBe(false);
    const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    li("album-3301830414").querySelector("div.art")!.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });
  it("Random moves the grid's own cards into a shuffle; pressed again it reshuffles; stop puts every node back (2026-11-10)", async () => {
    const grid = findMusicGrid(document)!;
    const before = [...grid.children];
    const seeds = [0.11, 0.77];
    const spy = vi.spyOn(Math, "random").mockImplementation(() => seeds.shift() ?? 0.5);
    handles = startBandPage(document, { enabled: true, background: false }, { fanId: FAN, origin: ORIGIN }, (p) => p, { connect: () => port as never, near: () => "near", trusted: () => true,
      scenes: async () => new Map() });
    await tick();
    const host = document.querySelector<HTMLElement>("[data-bandpass='fc-row']")!;
    const radio = (name: string) => [...rowShadow(host)!.querySelectorAll<HTMLElement>("[role='radio']")].find((b) => (b.getAttribute("aria-label") ?? b.textContent)?.includes(name))!;
    const keys = () => [...grid.querySelectorAll("li[data-item-id]")].map((li) => li.getAttribute("data-item-id"));
    const page = keys();
    radio("Random").click();
    await tick();
    const first = keys();
    expect([...first].sort()).toEqual([...page].sort());
    radio("Random order").click();
    await tick();
    expect([...keys()].sort()).toEqual([...page].sort());
    expect(keys()).not.toEqual(first);
    spy.mockRestore();
    handles.stop(); handles = null;
    expect([...grid.children]).toEqual(before);
  });

  it("017: Your scenes moves the grid's own cards into the person's scene order, and stop puts every node back", async () => {
    const grid = findMusicGrid(document)!;
    const before = [...grid.children];
    handles = startBandPage(document, { enabled: true, background: false }, { fanId: FAN, origin: ORIGIN }, (p) => p, { connect: () => port as never, near: () => "near", trusted: () => true,
      scenes: async () => new Map([[3301830414, 0.95], [1428626305, 0.1]]) });
    await tick();
    const host = document.querySelector<HTMLElement>("[data-bandpass='fc-row']")!;
    const scenesButton = [...rowShadow(host)!.querySelectorAll<HTMLElement>("[role='radio']")].find((b) => b.textContent?.includes("Your scenes"))!;
    scenesButton.click();
    await tick();
    const keys = () => [...grid.querySelectorAll("li[data-item-id]")].map((li) => li.getAttribute("data-item-id"));
    // The shown cards: closest first, then the other scored album, the unscored track last; the featured release's hidden copy stays put.
    expect(keys()).toEqual(["album-4166876003", "album-3301830414", "album-1428626305", "track-1203017367", "album-55", "package-66"]);
    handles.stop(); handles = null;
    expect([...grid.children]).toEqual(before);
    expect(document.querySelector("[data-bandpass='fc-row']")).toBeNull();
  });

  it("006: the row says nothing about the scenes until Your scenes is chosen, then why there are none: not built yet, or no answer", async () => {
    const rowText = () => rowShadow(document.querySelector<HTMLElement>("[data-bandpass='fc-row']")!)!.textContent ?? "";
    const press = async () => { [...rowShadow(document.querySelector<HTMLElement>("[data-bandpass='fc-row']")!)!.querySelectorAll<HTMLElement>("[role='radio']")].find((b) => b.textContent?.includes("Your scenes"))!.click(); await tick(); };
    const before = [...findMusicGrid(document)!.children];
    for (const [answer, line] of [["none", "No scenes yet. The server builds them overnight."], [null, "Your scenes did not load: the service did not answer"]] as const) {
      handles = startBandPage(document, { enabled: true, background: false }, { fanId: FAN, origin: ORIGIN }, (p) => p, { connect: () => port as never, near: () => "near", trusted: () => true, scenes: async () => answer });
      await tick();
      expect(rowText()).not.toMatch(/scenes yet|did not load|Loading/);
      await press();
      expect(rowText()).toContain(line);
      expect([...findMusicGrid(document)!.children]).toEqual(before);   // Bandcamp's order stands
      handles.stop(); handles = null;
    }
  });
});
