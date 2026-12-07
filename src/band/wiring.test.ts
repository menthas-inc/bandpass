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
      taste: { offered: true, load: vi.fn(async () => "done" as const) } });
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

  describe("026 A9: Your taste on a band's or a label's page", () => {
    type Pending = { keys: string[]; onScores: (s: ReadonlyMap<string, number>) => void; end: (how: string) => void; signal?: AbortSignal };
    let asks: Pending[];
    const taste = (offered = true) => ({ offered, load: vi.fn((keys: readonly string[], onScores: (s: ReadonlyMap<string, number>) => void, o?: { signal?: AbortSignal }) => new Promise<string>((resolve) => { asks.push({ keys: [...keys], onScores, end: resolve, ...(o?.signal ? { signal: o.signal } : {}) }); })) });
    beforeEach(async () => { asks = []; await fakeBrowser.storage.local.set({ settings: { enabled: true, background: false, recommend: true, buyAtMinimum: true } }); });
    const begin = async (t = taste()) => { handles = startBandPage(document, { enabled: true, background: false }, { fanId: FAN, origin: ORIGIN }, (p) => p, { connect: () => port as never, near: () => "near", trusted: () => true, taste: t as never }); await tick(); return t; };
    const rowHost = () => document.querySelector<HTMLElement>("[data-bandpass='fc-row']");
    const rowText = () => rowShadow(rowHost()!)!.textContent ?? "";
    const radios = () => [...rowShadow(rowHost()!)!.querySelectorAll<HTMLElement>("[role='radio']")];
    const radio = (name: string) => radios().find((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").includes(name) || (b.textContent ?? "").includes(name))!;
    /** The orders by name, without the chosen one's direction mark. */
    const labels = () => radios().map((b) => (b.textContent ?? "").replace(/[^A-Za-z' ]/g, "").trim());
    const settle = () => new Promise((r) => setTimeout(r, 250));   // the grid's observer waits 150 ms before it looks again
    const chosen = () => { const b = radios().find((x) => x.getAttribute("aria-checked") === "true"); return b?.getAttribute("aria-label") ?? b?.textContent ?? ""; };
    const keys = () => [...findMusicGrid(document)!.querySelectorAll("li[data-item-id]")].map((x) => x.getAttribute("data-item-id"));
    const PAGE = ["album-4166876003", "album-1428626305", "track-1203017367", "album-3301830414", "album-55", "package-66"];

    it("the row offers Bandcamp's order, Random and Your taste; a press asks for the grid's keys and keeps Bandcamp's order and its mark while it asks; the cards move when the scores land; a second press reverses without asking; Bandcamp's order puts every node back", async () => {
      const grid = findMusicGrid(document)!; const before = [...grid.children];
      const t = await begin();
      expect(labels()).toEqual(["Bandcamp's order", "Random", "Your taste"]);
      expect(keys()).toEqual(PAGE);
      radio("Your taste").click(); await tick();
      expect(t.load).toHaveBeenCalledTimes(1);
      expect(asks[0]!.keys).toEqual(["a1428626305", "t1203017367", "a3301830414"]);   // the grid's shown cards; the featured release's hidden copy is not one
      expect(chosen()).toBe("Bandcamp's order"); expect(keys()).toEqual(PAGE); expect(rowText()).toContain("Sorting by your taste…");
      asks[0]!.onScores(new Map([["a3301830414", 950], ["a1428626305", 100]])); await tick();
      // The shown cards: closest first, then the other scored album, the unscored track last; the featured release's hidden copy stays put.
      expect(keys()).toEqual(["album-4166876003", "album-3301830414", "album-1428626305", "track-1203017367", "album-55", "package-66"]);
      expect(chosen()).toBe("Closest to your taste first");
      asks[0]!.end("done"); await tick();
      expect(rowText()).toContain("Sorted by your taste, 2 of 3 scored"); expect(rowText()).not.toContain("Sorting by your taste…");
      radio("taste").click(); await tick();
      expect(t.load).toHaveBeenCalledTimes(1);
      expect(chosen()).toBe("Furthest from your taste first");
      expect(keys()).toEqual(["album-4166876003", "album-1428626305", "album-3301830414", "track-1203017367", "album-55", "package-66"]);   // the unscored still last
      radio("Bandcamp's order").click(); await tick();
      expect([...grid.children]).toEqual(before);
      radio("Your taste").click(); await tick();
      handles!.stop(); handles = null;
      expect([...grid.children]).toEqual(before); expect(rowHost()).toBeNull();
    });
    it("AC-15: a play from the grid in taste order carries band@026; in Bandcamp's order, band", async () => {
      await begin();
      const press = async () => { li("album-3301830414").querySelector("div.art img")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })); await tick(10); return port.last<{ origin?: string; run: Array<{ key: string }> }>("play"); };
      expect((await press()).origin).toBe("band");
      radio("Your taste").click(); await tick();
      asks[0]!.onScores(new Map([["a3301830414", 950], ["a1428626305", 100]])); asks[0]!.end("done"); await tick(); await settle();
      const play = await press();
      expect(play.origin).toBe("band@026");
      expect(play.run.map((r) => r.key)).toEqual(["a4166876003", "a3301830414", "a1428626305", "t1203017367"]);   // the run follows the drawn order
    });
    it("cards the grid gains while it is sorted are asked for and sorted in", async () => {
      const t = await begin();
      radio("Your taste").click(); await tick();
      asks[0]!.onScores(new Map([["a3301830414", 950], ["a1428626305", 100]])); asks[0]!.end("done"); await tick();
      const more = li("album-1428626305").cloneNode(true) as HTMLElement;
      more.setAttribute("data-item-id", "album-777"); for (const el of more.querySelectorAll("[data-bandpass]")) el.remove();
      const a = more.querySelector("a"); if (a) a.setAttribute("href", "/album/another");
      findMusicGrid(document)!.append(more);
      await settle();
      expect(t.load).toHaveBeenCalledTimes(2);
      expect(asks[1]!.keys).toContain("a777");
      asks[1]!.onScores(new Map([["a3301830414", 950], ["a1428626305", 100], ["a777", 999]])); asks[1]!.end("done"); await tick();
      expect(keys().filter((k) => k !== "album-4166876003").slice(0, 4)).toEqual(["album-777", "album-3301830414", "album-1428626305", "track-1203017367"]);
      expect(rowText()).toContain("3 of 4 scored");
    });
    it("States: the row says nothing of taste until it is chosen; then nothing built yet, not connected and the server away each say their line, the last with Try again; Bandcamp's order stands and its mark stays; another order pressed while asking drops the answer", async () => {
      const before = [...findMusicGrid(document)!.children];
      const t = await begin();
      expect(rowText()).not.toMatch(/taste…|overnight|did not answer|needs the Bandpass/);
      for (const [why, line] of [["none", "Your taste is built overnight. Nothing to sort by yet."], ["not-connected", "Your taste needs the Bandpass server."], ["away", "Your taste: the server did not answer"]] as const) {
        radio("Your taste").click(); await tick();
        asks.at(-1)!.end(why); await tick();
        expect(rowText()).toContain(line); expect(chosen()).toBe("Bandcamp's order");
        expect([...findMusicGrid(document)!.children]).toEqual(before);
      }
      const n = t.load.mock.calls.length;
      [...rowShadow(rowHost()!)!.querySelectorAll("button")].find((b) => b.textContent === "Try again")!.click(); await tick();
      expect(t.load).toHaveBeenCalledTimes(n + 1);
      asks.at(-1)!.onScores(new Map()); asks.at(-1)!.end("done"); await tick();
      expect(rowText()).toContain("Nothing here has a score yet."); expect(chosen()).toBe("Bandcamp's order");
      radio("Your taste").click(); await tick();
      radio("Random").click(); await tick();
      expect(asks.at(-1)!.signal?.aborted).toBe(true);
      const shuffled = keys();
      asks.at(-1)!.onScores(new Map([["a3301830414", 950]])); asks.at(-1)!.end("cancelled"); await tick();
      expect(keys()).toEqual(shuffled); expect(chosen()).toBe("Random order");
    });
    it("a build with no server draws no row; with Recommendations off the row does not offer Your taste, and comes to offer it when the switch goes on; nothing is asked meanwhile", async () => {
      const before = [...findMusicGrid(document)!.children];
      const none = await begin(taste(false));
      expect(rowHost()).toBeNull(); expect(none.load).not.toHaveBeenCalled();
      handles!.stop(); handles = null;
      await fakeBrowser.storage.local.set({ settings: { enabled: true, background: false, recommend: false, buyAtMinimum: true } });
      const off = await begin();
      expect(labels()).toEqual(["Bandcamp's order", "Random"]);
      expect(off.load).not.toHaveBeenCalled(); expect([...findMusicGrid(document)!.children]).toEqual(before);
      await fakeBrowser.storage.local.set({ settings: { enabled: true, background: false, recommend: true, buyAtMinimum: true } });
      await tick();
      expect(labels()).toEqual(["Bandcamp's order", "Random", "Your taste"]);
      expect(off.load).not.toHaveBeenCalled();
    });
    describe("033 W9: Your scenes on a band's page", () => {
      const scenes = () => vi.fn(async (keys: readonly string[], onCuts: (c: ReadonlyMap<string, number>) => void, onMine: (m: { id: number; name: string }[]) => void) => {
        onMine([{ id: 100, name: "Dub techno" }, { id: 101, name: "Ambient" }]);
        const cut: Record<string, number> = { a1428626305: 100, a3301830414: 101 };
        onCuts(new Map(keys.map((k) => [k, cut[k] ?? 0]))); return "done" as const;
      });
      const box = (name: RegExp) => [...rowShadow(rowHost()!)!.querySelectorAll<HTMLElement>("[role='checkbox'], button")].find((b) => name.test(b.getAttribute("aria-label") ?? b.textContent ?? ""))!;
      it("asks the grid's keys on arrival; a scene hides the cards it refuses in place, a track under none stays, the play's run skips what is hidden; None shows them as they were", async () => {
        const grid = findMusicGrid(document)!; const pristine = [...grid.children].map((c) => c.getAttribute("style"));
        const load = scenes();
        handles = startBandPage(document, { enabled: true, background: false }, { fanId: FAN, origin: ORIGIN }, (p) => p, { connect: () => port as never, near: () => "near", trusted: () => true, taste: taste() as never, scenes: load } as never);
        await tick(10);
        expect(load).toHaveBeenCalledTimes(1);
        expect([...load.mock.calls[0]![0]]).toEqual(["a1428626305", "t1203017367", "a3301830414"]);
        const before = [...grid.children].map((c) => c.getAttribute("style"));   // after the cards' treatment (011) set theirs
        expect(rowText()).toContain("Your scenes");
        box(/^Dub techno, 1 album/).click(); await tick();
        expect(li("album-3301830414").style.display).toBe("none");
        expect(li("album-1428626305").style.display).toBe("");
        expect(li("track-1203017367").style.display).toBe("");
        expect(keys()).toEqual(PAGE);
        expect(rowText()).toContain("in Dub techno");
        li("album-1428626305").querySelector("div.art img")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })); await tick(10);
        expect(port.last<{ run: Array<{ key: string }> }>("play").run.map((r) => r.key)).toEqual(["a4166876003", "a1428626305", "t1203017367"]);
        box(/^None$/).click(); await tick();
        expect([...grid.children].map((c) => c.getAttribute("style"))).toEqual(before);
        box(/^Ambient, 1 album/).click(); await tick();
        handles!.stop(); handles = null;
        expect([...grid.children].map((c) => c.getAttribute("style"))).toEqual(pristine);
      });
    });
  });
});
