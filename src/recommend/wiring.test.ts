// The recommendations block, panel and rail row on the feed (009 AC-1, AC-6, AC-10 to AC-14, AC-18): drawn
// from the stored result, acting through the page, off with the switch. Fake page actions, real stores.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { BLOCK_HOST_SELECTOR, startRecommend, type RecommendDeps, type RecommendHandle } from "./wiring";
import { readNegatives } from "./stores";
import type { StoryCard } from "../host/feed";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
const NOW = 1_757_500_000_000;
const settings = (over: Partial<{ recommendShow: boolean; recommendCollect: boolean }> = {}) => ({ enabled: true, background: true, recommendCollect: true, recommendShow: true, recommendExplore: "normal" as const, ...over });
const result = () => ({
  v: 1, generatedAt: NOW - 7_200_000, settings: { what: "both", taste: 1, seed: "all", recent: false, count: 20 },
  graph: { fans: 1_240, items: 9_800, extendedAt: NOW - 3_600_000 }, score: { heldOut: 100, recovered: 23, k: 100 },
  releases: [
    { key: "a1", score: 0.5, neighbours: 14, shared: 6, item: { type: "a", id: 1, bandId: 10, artId: 100, title: "First Light", artist: "Arc", supporters: 133 } },
    { key: "a2", score: 0.4, neighbours: 3, shared: 2, item: { type: "a", id: 2, bandId: 11, artId: 101, title: "Second", artist: "Bee", supporters: 12 } },
    { key: "a3", score: 0.3, neighbours: 1, shared: 1 },
  ],
  fans: [{ fanId: 2000001, slug: "fantwo", score: 0.3, shared: 23, total: 3_918, unowned: 12 }, { fanId: 2000002, score: 0.2, shared: 4, unowned: 1 }],
});

describe("startRecommend", () => {
  let deps: RecommendDeps; let handle: RecommendHandle | null; let states: Array<(s: { type: "generateState"; state: "running" | "done" | "failed" | "cancelled"; progress?: { done: number; of: number } }) => void>;
  const plays: StoryCard[] = []; const follows: unknown[] = []; const wishes: unknown[] = []; const announced: string[] = []; const generated: unknown[] = [];
  // The block alternates a zero-width space so the rail's live region re-reads a repeat; the tests compare without it.
  beforeEach(async () => {
    fakeBrowser.reset(); document.body.innerHTML = fixture; plays.length = 0; follows.length = 0; wishes.length = 0; announced.length = 0; generated.length = 0; states = [];
    await fakeBrowser.storage.local.set({ settings: settings(), "recommend:result:9": result(), "collection:9": { writtenAt: NOW, owned: [], wishlisted: ["a2"], following: [], purchasedAt: {} } });
    deps = {
      doc: document, fanId: 9, getURL: (p) => p, now: () => NOW,
      play: async (card) => { plays.push(card); }, playingKey: () => undefined,
      getRelease: async (key) => (key === "a1" ? { key, type: "a", id: 1, albumId: 1, bandId: 10, title: "First Light", artist: "Arc", trackCount: 1, tracks: [{ id: 501, title: "One", duration: 100, num: 1, price: 1 }], artId: 100, label: "", releaseDate: 0, price: 7, currency: "USD", purchasable: true } : null),
      enqueueRelease: async () => undefined,
      cart: { add: async () => ({ ok: true }), inCart: () => false, pending: () => false },
      wishlist: async (item, on) => { wishes.push([item, on]); return { ok: true, value: true }; },
      follow: async (t, on) => { follows.push([t, on]); return t.followId === 2000002 ? { ok: true, value: { following: !on, refused: "read_only" } } : { ok: true, value: { following: on } }; },
      client: { generate: (fanId, s) => { generated.push([fanId, s]); }, cancel: () => undefined, onState: (cb) => { states.push(cb); return () => undefined; }, read: async () => ({ type: "graph", requestId: 1, counts: { fans: 1_240, items: 9_800 } }), openOptions: () => undefined },
      announce: (t) => { announced.push(t.replace(/\u200B/g, "")); }, onRailChange: () => undefined, collecting: () => null, onCollecting: () => () => undefined,
    };
    handle = null;
  });
  afterEach(() => { handle?.stop(); document.body.innerHTML = ""; });
  const host = () => document.querySelector<HTMLElement>(BLOCK_HOST_SELECTOR);
  const root = () => handle!.root()!;
  const text = () => root().textContent ?? "";

  it("mounts one closed root before the story list from the stored result, draws only releases with catalogue fields, names no key or id in an attribute", async () => {
    handle = startRecommend(deps);
    await vi.waitFor(() => expect(host()).not.toBeNull());
    const h = host()!;
    expect(h.nextElementSibling?.matches("ol#story-list")).toBe(true);
    expect(h.shadowRoot).toBeNull();
    expect(text()).toContain("First Light"); expect(text()).toContain("14 fans who own 6 of yours");
    expect(text()).toContain("Second"); expect(text()).not.toContain("a3");
    expect(text()).toContain("Of 100 purchases held back, 23 came back in the top 100");
    expect(text()).toContain("fantwo"); expect(text()).toContain("owns 23 of yours · 3,918 items"); expect(text()).toContain("A fan");
    expect(root().innerHTML).not.toMatch(/2000001|2000002|"a1"|data-key/);
    expect(handle.railRow()?.line).toBe("Generated 2 h ago");
  });
  it("draws nothing with Show off, and removes everything when it goes off", async () => {
    await fakeBrowser.storage.local.set({ settings: settings({ recommendShow: false }) });
    handle = startRecommend(deps);
    await new Promise((r) => setTimeout(r, 20));
    expect(host()).toBeNull();
    expect(handle.railRow()).toBeNull();
    await fakeBrowser.storage.local.set({ settings: settings() });
    await vi.waitFor(() => expect(host()).not.toBeNull());
    await fakeBrowser.storage.local.set({ settings: settings({ recommendShow: false }) });
    await vi.waitFor(() => expect(host()).toBeNull());
    expect(document.querySelectorAll("ol#story-list > li.story").length).toBeGreaterThan(0);
  });
  it("Generate sends the panel's settings, the row works while running, and Generated returns on done", async () => {
    handle = startRecommend(deps);
    await vi.waitFor(() => expect(host()).not.toBeNull());
    handle.openPanel();
    const panel = document.createElement("div"); document.body.append(panel);
    const { render } = await import("preact");
    render(handle.railExtra(), panel);
    const gen = [...panel.querySelectorAll("button")].find((b) => /generate/i.test(b.textContent ?? ""))!;
    gen.click();
    expect(generated[0]).toEqual([9, { what: "both", taste: 1, seed: "all", recent: false, count: 20 }]);
    for (const cb of states) cb({ type: "generateState", state: "running" });
    expect(handle.railRow()?.working).toBe(true);
    expect(announced).toContain("Generating");
    for (const cb of states) cb({ type: "generateState", state: "done" });
    expect(handle.railRow()?.working).toBe(false);
    expect(announced).toContain("Generated");
  });
  it("Not for me removes the card, stores the negative, announces, offers undo, and undo restores", async () => {
    handle = startRecommend(deps);
    await vi.waitFor(() => expect(host()).not.toBeNull());
    const notForMe = [...root().querySelectorAll("button")].filter((b) => /not for me/i.test(b.textContent ?? ""));
    notForMe[0]!.click();
    await vi.waitFor(async () => expect((await readNegatives(9)).items).toEqual(["a1"]));
    expect(text()).not.toContain("First Light");
    expect(announced.at(-1)).toMatch(/Removed/);
    const undo = [...root().querySelectorAll("button")].find((b) => /undo/i.test(b.textContent ?? ""))!;
    undo.click();
    await vi.waitFor(async () => expect((await readNegatives(9)).items).toEqual([]));
    expect(text()).toContain("First Light");
  });
  it("Follow posts through the page and reverts with the read-only line when refused; Wishlist posts the item", async () => {
    handle = startRecommend(deps);
    await vi.waitFor(() => expect(host()).not.toBeNull());
    const followButtons = [...root().querySelectorAll("button")].filter((b) => /^follow$/i.test((b.textContent ?? "").trim()));
    followButtons[0]!.click();
    await vi.waitFor(() => expect(follows[0]).toEqual([{ fanId: 9, followId: 2000001 }, true]));
    await vi.waitFor(() => expect(text()).toContain("Following"));
    followButtons[1]!.click();
    await vi.waitFor(() => expect(text()).toMatch(/read only/i));
    const wish = [...root().querySelectorAll("button")].find((b) => /^wishlist$/i.test((b.textContent ?? "").trim()))!;
    wish.click();
    await vi.waitFor(() => expect(wishes[0]).toEqual([{ fanId: 9, itemId: 1, itemType: "a", bandId: 10 }, true]));
  });
  it("Play hands the card to the player with the block as its run once its release is cached; Skip focuses the story list", async () => {
    handle = startRecommend(deps);
    await vi.waitFor(() => expect(host()).not.toBeNull());
    await vi.waitFor(() => expect(text()).toContain("One"));
    const play = [...root().querySelectorAll("button")].find((b) => /^play$/i.test((b.textContent ?? "").trim()) || b.getAttribute("aria-label") === "Play")!;
    play.click();
    await vi.waitFor(() => expect(plays.length).toBe(1));
    expect(plays[0]).toMatchObject({ key: "a1", featuredTrackId: 501, title: "First Light" });
    const skip = [...root().querySelectorAll("button")].find((b) => /skip to the feed/i.test(b.textContent ?? ""))!;
    skip.click();
    expect(document.activeElement?.closest("ol#story-list")).toBeTruthy();
  });
});
