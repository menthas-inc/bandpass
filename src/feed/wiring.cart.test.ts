// The feed's cart wiring, migrated to the shared CartFlow (review 2026-09-08, MEDIUM 3):
// a press posts once through the flow, and a second press on the same release does not
// post again. Everything else about startFeedData (the rail, art marks, the queue) is
// covered elsewhere; this file only drives the player far enough to reach the bar's
// cart control.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { readPageData } from "../host/pagedata";
import { findStoryList } from "../host/feed";
import { BAR_HOST_SELECTOR, barShadow } from "../player/bar";
import { startFeedData, type FeedDataHandles } from "./wiring";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
const getURL = (p: string) => p;

class FakePort {
  sent: unknown[] = [];
  private cbs: Array<(m: unknown) => void> = [];
  onMessage = { addListener: (cb: (m: unknown) => void) => { this.cbs.push(cb); } };
  onDisconnect = { addListener: () => undefined };
  postMessage(m: unknown) { this.sent.push(m); }
  disconnect() { /* noop */ }
  receive(m: unknown) { for (const cb of this.cbs) cb(m); }
  last<T>(type: string) { return this.sent.filter((m) => (m as { type: string }).type === type).at(-1) as T; }
}

const adds: unknown[] = [];
vi.mock("../host/cart", async (orig) => ({
  ...(await orig<typeof import("../host/cart")>()),
  addToCart: vi.fn(async (item: unknown) => { adds.push(item); return { ok: true, value: { id: 1, syncNum: 2 } }; }),
}));
// The play-time release call, answered from memory: the cart control's price comes from
// this shape (price, currency, purchasable, per-track price), same as 004/005's own tests.
vi.mock("../host/streams", async (orig) => ({
  ...(await orig<typeof import("../host/streams")>()),
  fetchStreams: vi.fn(async (type: "a" | "t", id: number, bandId: number) => ({
    ok: true,
    value: {
      type, id, albumId: id, bandId, title: "Rel", artist: "Band", artId: 1, label: "", releaseDate: 0,
      featuredTrackId: 101, streamingLimit: 0, releaseUrl: null, price: 7, currency: "USD", purchasable: true,
      tracks: [101, 102, 103].map((tid, i) => ({
        id: tid, num: i + 1, title: ["One", "Two", "Three"][i]!, duration: 100 - i * 10,
        streamable: true, url: `https://t4.bcbits.com/stream/x/mp3-128/${tid}`, price: 1,
      })),
    },
  })),
}));

const tick = (n = 4) => Array.from({ length: n }).reduce<Promise<void>>((p) => p.then(() => new Promise((r) => setTimeout(r, 0))), Promise.resolve());

function addPageData() {
  const blob = JSON.stringify({ fan_info: { fan_id: 1 }, feed: { oldest_story_date: 1, newest_story_date: 2, following_bands: {} }, track_list: [] });
  const pd = document.createElement("div"); pd.id = "pagedata"; pd.setAttribute("data-blob", blob);
  document.body.prepend(pd);
}

describe("startFeedData cart (review 2026-09-08, MEDIUM 3: migrated to the shared CartFlow)", () => {
  let port: FakePort;
  let handles: FeedDataHandles | null = null;

  beforeEach(async () => {
    fakeBrowser.reset();
    adds.length = 0;
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    document.body.innerHTML = fixture;
    addPageData();
    port = new FakePort();
    vi.spyOn(fakeBrowser.runtime, "connect").mockReturnValue(port as never);
  });
  afterEach(() => { handles?.stop(); handles = null; document.body.innerHTML = ""; });

  const start = (): FeedDataHandles => {
    const data = readPageData(document)!;
    handles = startFeedData(document, { enabled: true, background: false }, data, getURL, { trusted: () => true });
    return handles;
  };
  const press = () => {
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    const btn = Array.from(sr.querySelectorAll("button")).find((b) => /to cart|your cart/i.test(b.getAttribute("aria-label") ?? ""))!;
    btn.click();
    return btn;
  };

  it("adds the release to the cart through the shared flow at its minimum price, and a second press on the same release does not post again", async () => {
    start();
    const list = findStoryList(document)!;
    const icon = list.querySelector<HTMLElement>("li.story .tralbum-art-container .play-icon")!;
    icon.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await tick(6);
    const play = port.last<{ current: { storyKey: string; trackId: number; albumId: number; bandId: number; releaseType?: "a" | "t" } }>("play");
    expect(play).toBeTruthy();
    port.receive({ type: "state", view: {
      current: play.current, position: 0, duration: 100, buffered: 0, playing: true, busy: false, restored: false,
      needsFeed: false, note: null, queue: [], run: { length: 1, cursor: 0 }, history: [], upcoming: [],
    } });
    await tick(4);

    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    const cart = Array.from(sr.querySelectorAll("button")).find((b) => /^Add .+ to cart/.test(b.getAttribute("aria-label") ?? ""))!;
    expect(cart.getAttribute("aria-label")).toMatch(/^Add .+ to cart · \$7$/);

    press();
    await tick(8);
    expect(adds.length).toBe(1);
    const isTrack = play.current.releaseType === "t";
    expect(adds[0]).toMatchObject({ itemType: isTrack ? "t" : "a", itemId: isTrack ? play.current.trackId : play.current.albumId, bandId: play.current.bandId, unitPrice: 7, currency: "USD" });
    // the row now reads "in cart"; the same release's control does not post a second time
    expect(barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!.querySelector("button[aria-label='In your cart']")).not.toBeNull();

    press();
    await tick(8);
    expect(adds.length).toBe(1);

    // the shared flow's own memory (not a private in-tab set) is what remembers it, so a
    // second tab reading the same fan's storage sees it in the cart too (005's cart:<fan> key).
    const key = isTrack ? `t${play.current.trackId}` : `a${play.current.albumId}`;
    const saved = (await fakeBrowser.storage.local.get("cart:1"))["cart:1"] as { items: Record<string, number> } | undefined;
    expect(saved?.items[key]).toEqual(expect.any(Number));
  });
});
