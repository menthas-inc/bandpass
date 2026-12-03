// 026 slice B in the feed's wiring: the rail offers Your taste where the build has a server and Recommendations is on, and
// a play from the feed in taste order carries `feed@026`. The controller's own behaviour is in src/rail/controller.test.ts.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { readPageData } from "../host/pagedata";
import { findStoryList, stories } from "../host/feed";
import { RAIL_HOST_SELECTOR, railShadow } from "../rail/mount";
import { DEFAULT_SELECTION, setSelection } from "./selectionStore";
import type { loadTaste } from "../taste/client";
import { startFeedData, type FeedDataHandles } from "./wiring";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");

class FakePort {
  sent: unknown[] = [];
  onMessage = { addListener: () => undefined };
  onDisconnect = { addListener: () => undefined };
  postMessage(m: unknown) { this.sent.push(m); }
  disconnect() { /* noop */ }
  plays() { return this.sent.filter((m) => (m as { type: string }).type === "play") as Array<{ origin?: string; current: { storyKey: string } }>; }
}

vi.mock("../host/streams", async (orig) => ({
  ...(await orig<typeof import("../host/streams")>()),
  fetchStreams: vi.fn(async (type: "a" | "t", id: number, bandId: number) => ({ ok: true, value: { type, id, albumId: type === "a" ? id : 0, bandId, title: "One", artist: "Band", artId: 1, label: "", releaseDate: 0, featuredTrackId: id, streamingLimit: 0, releaseUrl: null, price: 1, currency: "USD", purchasable: true, tracks: [{ id, num: 1, title: "One", duration: 100, streamable: true, url: `https://t4.bcbits.com/stream/x/mp3-128/${id}`, price: 1 }] } })),
}));
// Rebuild's two calls to Bandcamp answer at once: the range is covered and the cards are loaded.
vi.mock("./walk", async (orig) => ({ ...(await orig<typeof import("./walk")>()), walk: vi.fn(async () => ({ stopped: "covered", inRange: 10, walk: { oldest: null, newest: null, end: false, stories: [] } })) }));
vi.mock("./loadCards", async (orig) => ({ ...(await orig<typeof import("./loadCards")>()), loadCards: vi.fn(async () => "covered") }));

// The sync's standing, for the Like this tab (which exists only while connected): a storage read in the real thing.
const connection = vi.hoisted(() => ({ on: false }));
vi.mock("../sync/client", async (orig) => ({ ...(await orig<typeof import("../sync/client")>()), connectedAs: vi.fn(async () => connection.on), watchConnected: vi.fn(() => () => undefined) }));

const tick = (n = 4) => Array.from({ length: n }).reduce<Promise<void>>((p) => p.then(() => new Promise((r) => setTimeout(r, 0))), Promise.resolve());

describe("startFeedData: Your taste on the feed (026 slice B)", () => {
  let port: FakePort;
  let handles: FeedDataHandles | null = null;
  const rail = () => railShadow(document.querySelector<HTMLElement>(RAIL_HOST_SELECTOR)!)!;
  const orderRows = () => Array.from(rail().querySelectorAll("[role='radio']")).map((r) => (r.textContent ?? "").replace(/[^A-Za-z ]/g, "").trim());
  const press = (card: { li: HTMLElement }) => card.li.querySelector<HTMLElement>(".tralbum-art-container .play-icon")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

  beforeEach(async () => {
    fakeBrowser.reset();
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } });
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    document.body.innerHTML = fixture;
    const pd = document.createElement("div"); pd.id = "pagedata";
    pd.setAttribute("data-blob", JSON.stringify({ fan_info: { fan_id: 1 }, feed: { oldest_story_date: 1, newest_story_date: 2, following_bands: {} }, track_list: [] }));
    document.body.prepend(pd);
    port = new FakePort();
    vi.spyOn(fakeBrowser.runtime, "connect").mockReturnValue(port as never);
  });
  afterEach(() => { handles?.stop(); handles = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); connection.on = false; });

  it("with Recommendations on, a stored Your taste is rebuilt by the scores and its plays carry feed@026; switched off, the order leaves the rail and plays carry feed", async () => {
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: false, recommend: true, buyAtMinimum: true } });
    await setSelection(1, { ...DEFAULT_SELECTION, order: "taste" });
    const list = findStoryList(document)!;
    const cards0 = stories(list);
    const best = cards0[4]!;
    const load = vi.fn<typeof loadTaste>(async (_keys, onScores) => { onScores(new Map([[best.key, 900]])); return "done"; });
    handles = startFeedData(document, { enabled: true, background: false }, readPageData(document)!, (p) => p, { trusted: () => true, taste: { offered: true, load } });
    await tick(12);
    expect(orderRows()).toContain("Your taste");
    press(cards0[0]!); await tick(12);
    expect(port.plays().at(-1)!.origin).toBe("feed"); // chosen, not yet rebuilt
    Array.from(rail().querySelectorAll("button")).find((b) => b.textContent === "Rebuild feed")!.click();
    await tick(30);
    expect(load).toHaveBeenCalledTimes(1);
    expect(stories(list)[0]!.li).toBe(best.li);
    press(best); await tick(12);
    expect(port.plays().at(-1)).toMatchObject({ origin: "feed@026", current: { storyKey: best.key } });
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: false, recommend: false, buyAtMinimum: true } });
    await tick(12);
    expect(orderRows()).not.toContain("Your taste");
    expect(stories(list).map((c) => c.li)).toEqual(cards0.map((c) => c.li));
    press(cards0[0]!); await tick(12);
    expect(port.plays().at(-1)!.origin).toBe("feed");
  });

  it("026 C1, 027 B3: on the Like this tab the rail's Order group is that tab's own three, in its 44 px form, and a press there reaches the tab; the Feed tab's orders are not drawn", async () => {
    connection.on = true;
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: false, recommend: true, buyAtMinimum: true }, "recommend:ui:1": { tab: "like", unheard: false, purchasable: false, albumsOnly: false } });
    handles = startFeedData(document, { enabled: true, background: false }, readPageData(document)!, (p) => p, { trusted: () => true, taste: { offered: true, load: vi.fn<typeof loadTaste>(async () => "done") } });
    await vi.waitFor(() => expect(orderRows()).toContain("List order"), { timeout: 5_000 });
    const group = () => Array.from(rail().querySelectorAll<HTMLElement>("[role='radiogroup'][aria-label='Order'] [role='radio']"));
    expect(group().map((r) => (r.textContent ?? "").replace(/[^A-Za-z ]/g, "").trim())).toEqual(["List order", "Blended", "Your taste"]);
    expect(group().every((r) => r.style.minHeight === "44px")).toBe(true);
    expect(group().map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
    expect(orderRows()).not.toContain("Newest first");
    // 027 slice C: Similar by, under the field, in the same rail.
    const engines = () => Array.from(rail().querySelectorAll<HTMLElement>("[role='radiogroup'][aria-labelledby='bp-engine-head'] [role='radio']"));
    expect(engines().map((r) => r.textContent)).toEqual(["Fans also bought", "Nearby albums"]);
    engines()[1]!.click();
    await vi.waitFor(() => expect(engines().map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "true"]));
    group()[2]!.click();                                                  // no list on screen: the choice alone moves
    await vi.waitFor(() => expect(group().map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "false", "true"]));
    connection.on = false;
  });

  it("with Recommendations off, or in a build with no server, the rail has no Your taste", async () => {
    const load = vi.fn<typeof loadTaste>(async () => "done");
    handles = startFeedData(document, { enabled: true, background: false }, readPageData(document)!, (p) => p, { trusted: () => true, taste: { offered: true, load } });
    await tick(12);
    expect(orderRows()).toContain("Fans like you");
    expect(orderRows()).not.toContain("Your taste");
    handles.stop();
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: false, recommend: true, buyAtMinimum: true } });
    handles = startFeedData(document, { enabled: true, background: false }, readPageData(document)!, (p) => p, { trusted: () => true, taste: { offered: false, load } });
    await tick(12);
    expect(orderRows()).toContain("Fans like you");
    expect(orderRows()).not.toContain("Your taste");
  });
});
