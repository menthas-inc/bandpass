import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Current, PlayerView } from "../messages";
import { BAR_HOST_SELECTOR, barShadow, mountBar, SPACER_SELECTOR, type BarDeps } from "./bar";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
const view = (over: Partial<PlayerView> = {}): PlayerView => ({
  current: { storyKey: "t1", trackId: 1, albumId: 9, bandId: 2, title: "Song", artist: "Band", album: "LP", artId: 5, duration: 100, num: 1, tracks: [{ trackId: 1, albumId: 9, bandId: 2, title: "Song", artist: "Band", artId: 5, duration: 100, num: 1 }, { trackId: 2, albumId: 9, bandId: 2, title: "Two", artist: "Band", artId: 5, duration: 90, num: 2 }] },
  position: 10, duration: 100, buffered: 0.2, playing: true, busy: false, restored: false, needsFeed: false, note: null,
  queue: [{ trackId: 7, albumId: 8, bandId: 2, title: "Queued", artist: "Other", artId: 6, duration: 50, num: 1 }], run: { length: 10, cursor: 0 },
  history: [{ trackId: 3, albumId: 9, bandId: 2, title: "Before", artist: "Band", artId: 5, duration: 80, num: 1 }],
  upcoming: [{ key: "a44", type: "a", title: "Next album", artist: "Band", artId: 5 }], volume: 1, ...over,
});

describe("mountBar (004 AC-7, AC-8, AC-12, AC-17)", () => {
  let deps: BarDeps & { onCommand: ReturnType<typeof vi.fn<BarDeps["onCommand"]>> };
  beforeEach(() => {
    document.body.innerHTML = fixture; // the fixture carries #pgBd
    deps = { onCommand: vi.fn<BarDeps["onCommand"]>(), onWishlist: vi.fn(), onOpen: vi.fn(), onDrawerChange: vi.fn(), trackWishlisted: (id: number) => id === 2, onWishlistTrack: vi.fn(), onFollow: vi.fn(), onCart: vi.fn(), wishlisted: () => false, following: () => false, inCart: () => false, cartPrice: (kind) => (kind === "release" ? { amount: 9, currency: "EUR" } : { amount: 1.5, currency: "EUR" }), hasLink: () => true, trusted: () => true };
  });
  afterEach(() => { document.body.innerHTML = ""; });

  it("mounts a fixed host with a shadow root and a spacer at the end of the page body, announces the track, and unmounts cleanly", () => {
    const bar = mountBar(document, deps);
    bar.render(view());
    const host = document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!;
    expect(host.style.position).toBe("fixed"); expect(host.style.bottom).toBe("0px");
    const spacer = document.querySelector<HTMLElement>(SPACER_SELECTOR)!;
    expect(spacer.parentElement!.id).toBe("pgBd"); expect(spacer.style.height).toBe("104px");
    expect(barShadow(host)!.textContent).toContain("Song");
    expect(barShadow(host)!.querySelector("[role=status]")!.textContent).toBe("Now playing Song by Band");
    expect(barShadow(host)!.querySelector("img")!.getAttribute("src")).toBe("https://f4.bcbits.com/img/a5_3.jpg");
    bar.unmount();
    expect(document.querySelectorAll(`${BAR_HOST_SELECTOR}, ${SPACER_SELECTOR}`).length).toBe(0);
  });
  it("marks the tab title with a play glyph while playing, never twice, drops it when paused, re-applies when the host renames the page, and restores the title on unmount (tweak 2026-09-09)", async () => {
    document.title = "Bandcamp";
    const bar = mountBar(document, deps);
    bar.render(view({ playing: true }));
    expect(document.title).toBe("\u25B6 Bandcamp");
    bar.render(view({ playing: true, position: 11 }));
    expect(document.title).toBe("\u25B6 Bandcamp");
    bar.render(view({ playing: false }));
    expect(document.title).toBe("Bandcamp");
    bar.render(view({ playing: true }));
    document.title = "Bandcamp (2)"; // the host renamed the page while we play
    await new Promise((r) => setTimeout(r, 0));
    expect(document.title).toBe("\u25B6 Bandcamp (2)");
    bar.unmount();
    expect(document.title).toBe("Bandcamp (2)");
    bar.render(view({ playing: true }));
    expect(document.title).toBe("\u25B6 Bandcamp (2)");
    bar.render(view({ current: null }));
    expect(document.title).toBe("Bandcamp (2)");
  });
  it("routes the transport to commands and opens, focuses and closes drawers with Escape returning focus to the pill", async () => {
    const bar = mountBar(document, deps);
    bar.render(view());
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    (sr.querySelector("[aria-label='Pause']") as HTMLElement).click();
    expect(deps.onCommand).toHaveBeenCalledWith({ command: "pause" });
    const queuePill = Array.from(sr.querySelectorAll("button")).find((b) => /^Que( · \d+)?$/.test(b.textContent ?? ""))!;
    queuePill.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(sr.querySelector("#bp-drawer")).not.toBeNull();
    expect(sr.textContent).toContain("Queued");
    (sr.querySelector("#bp-drawer [aria-label='Remove Queued from queue']") as HTMLElement).click();
    expect(deps.onCommand).toHaveBeenCalledWith({ command: "dequeue", index: 0 });
    sr.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(sr.querySelector("#bp-drawer")).toBeNull();
    const albumPill = Array.from(sr.querySelectorAll("button")).find((b) => /^Albm( · \d+)?$/.test(b.textContent ?? ""))!;
    albumPill.click();
    await new Promise((r) => setTimeout(r, 0));
    (sr.querySelector("#bp-drawer [aria-label='Play Two']") as HTMLElement).click();
    expect(deps.onCommand).toHaveBeenCalledWith({ command: "playTrack", trackId: 2 });
    // A track Bandcamp does not stream (a pre-order's, an unavailable one) is drawn disabled and its press does nothing (the person, 2026-10-07).
    const v3 = view(); v3.current!.tracks = [...v3.current!.tracks, { trackId: 3, albumId: 9, bandId: 2, title: "Three", artist: "Band", artId: 5, duration: 80, num: 3, streamable: false }];
    bar.render(v3);
    const off = sr.querySelector("#bp-drawer [aria-label=\"Three can't be played\"]") as HTMLElement;
    expect(off).not.toBeNull(); expect(off.getAttribute("aria-disabled")).toBe("true");
    const calls = (deps.onCommand as ReturnType<typeof vi.fn>).mock.calls.length; off.click();
    expect((deps.onCommand as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls);
    // No Queue all (the person, 2026-09-14): the first track pressed queues the rest. A heart per row wishlists that track (Bandcamp keeps a track under its own key, probed live 2026-09-14).
    expect(Array.from(sr.querySelectorAll("button")).find((b) => b.textContent === "Queue all")).toBeUndefined();
    expect(deps.onDrawerChange).toHaveBeenLastCalledWith("album");
    const heartTwo = sr.querySelector("#bp-drawer [aria-label='Two is in your wishlist']") as HTMLElement;
    expect(heartTwo.getAttribute("aria-pressed")).toBe("true");
    (sr.querySelector("#bp-drawer [aria-label='Add Song to your wishlist']") as HTMLElement).click();
    expect(deps.onWishlistTrack).toHaveBeenCalledWith(1);
    sr.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(deps.onDrawerChange).toHaveBeenLastCalledWith("none");
  });
  it("shows end of feed with next disabled, needs-feed; the Queue pill and drawer stay with an empty queue (tweak 2026-09-08); unmounts when nothing is loaded", async () => {
    const bar = mountBar(document, deps);
    bar.render(view({ note: "End of the feed", queue: [], upcoming: [] }));
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    expect(sr.textContent).toContain("End of the feed");
    expect((sr.querySelector("[aria-label='Next track']") as HTMLButtonElement).disabled).toBe(true);
    const queuePill = Array.from(sr.querySelectorAll("button")).find((b) => /^Que( · \d+)?$/.test(b.textContent ?? ""))!;
    expect(queuePill.textContent).toBe("Que");
    queuePill.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(sr.querySelector("#bp-drawer")).not.toBeNull();
    expect(sr.querySelector("#bp-drawer [aria-current='true']")!.textContent).toContain("Song");
    bar.render(view({ needsFeed: true }));
    expect(sr.textContent).toContain("Open the feed or your wishlist to resume");
    bar.render(view({ current: null }));
    expect(document.querySelector(BAR_HOST_SELECTOR)).toBeNull();
  });
  it("the follow control reads the artist's state, presses through onFollow from the bar and the album drawer, and shows pending (AC-19)", async () => {
    let following = false;
    deps.following = () => following;
    const bar = mountBar(document, deps);
    bar.render(view());
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    // The name carries the state: "Follow Band" until pressed, "Following Band" after (UX review 2026-09-14 evening).
    const follow = () => sr.querySelector<HTMLButtonElement>("button[aria-pressed][aria-label='Follow Band'], button[aria-pressed][aria-label='Following Band']")!;
    expect(follow().getAttribute("aria-pressed")).toBe("false");
    follow().click();
    expect(deps.onFollow).toHaveBeenCalledTimes(1);
    bar.setFollowPending(true);
    expect(follow().getAttribute("aria-busy")).toBe("true");
    following = true; bar.setFollowPending(false);
    bar.render(view());
    expect(follow().getAttribute("aria-pressed")).toBe("true");
    expect(follow().getAttribute("aria-busy")).toBeNull();
    const albumPill = Array.from(sr.querySelectorAll("button")).find((b) => /^Albm( · \d+)?$/.test(b.textContent ?? ""))!;
    albumPill.click();
    await new Promise((r) => setTimeout(r, 0));
    const drawerFollow = sr.querySelector<HTMLButtonElement>("#bp-drawer button[aria-pressed]")!;
    expect(drawerFollow.textContent).toBe("Following");
    drawerFollow.click();
    expect(deps.onFollow).toHaveBeenCalledTimes(2);
  });
  it("stands under the story column, a fifth wider than it and centred on it; falls back to the design's geometry; re-measures on resize (2026-09-08)", () => {
    const list = document.querySelector("ol#story-list") as HTMLElement;
    const widthSpy = vi.spyOn(window, "innerWidth", "get").mockReturnValue(2056);
    let rect = { left: 541, width: 645 };
    list.getBoundingClientRect = () => ({ ...rect, top: 0, right: rect.left + rect.width, bottom: 0, height: 0, x: rect.left, y: 0, toJSON: () => ({}) }) as DOMRect;
    const bar = mountBar(document, deps);
    bar.render(view());
    const host = document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!;
    expect(host.style.left).toBe("476px");
    // 1.2 × the column plus the volume column snapped to the right (2026-09-09).
    expect(host.style.width).toBe("818px");
    expect(host.style.right).toBe("");
    rect = { left: 300, width: 645 };
    window.dispatchEvent(new Event("resize"));
    expect(host.style.left).toBe("235px");
    // The kit's own fixed mode is off: the host is what is fixed.
    const inner = barShadow(host)!.firstElementChild as HTMLElement;
    expect(inner.style.position).not.toBe("fixed");
    bar.unmount();
    widthSpy.mockReturnValue(1024);
    list.getBoundingClientRect = () => ({ left: 0, width: 0, top: 0, right: 0, bottom: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    const b2 = mountBar(document, deps);
    b2.render(view());
    const h2 = document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!;
    // happy-dom's window is 1024 wide: the design's 975 block sits at 24.5, the column at its left edge, the bar clamped to the viewport.
    expect(h2.style.width).toBe("818px");
    expect(h2.style.left).toBe("0px");
    b2.unmount();
    widthSpy.mockRestore();
  });
  it("lists queue and album tracks in one column with a taller scrolling list (2026-09-08)", async () => {
    const bar = mountBar(document, deps);
    bar.render(view());
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    Array.from(sr.querySelectorAll("button")).find((b) => /^Que( · \d+)?$/.test(b.textContent ?? ""))!.click();
    await new Promise((r) => setTimeout(r, 0));
    const grid = () => sr.querySelector<HTMLElement>("#bp-drawer [style*='grid-template-columns']")!;
    expect(grid().style.gridTemplateColumns).toBe("repeat(1, minmax(0,1fr))");
    expect(grid().style.maxHeight).toBe("352px");
    Array.from(sr.querySelectorAll("button")).find((b) => /^Albm( · \d+)?$/.test(b.textContent ?? ""))!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(grid().style.gridTemplateColumns).toBe("repeat(1, minmax(0,1fr))");
    expect(grid().style.maxHeight).toBe("352px");
  });
  it("the queue drawer lists history, the current track and what comes next; skip and jump go to the worker (tweak 2026-09-08)", async () => {
    const bar = mountBar(document, deps);
    bar.render(view());
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    const queuePill = Array.from(sr.querySelectorAll("button")).find((b) => /^Que( · \d+)?$/.test(b.textContent ?? ""))!;
    expect(queuePill.textContent).toBe("Que");
    queuePill.click();
    await new Promise((r) => setTimeout(r, 0));
    const drawer = sr.querySelector("#bp-drawer")!;
    const text = drawer.textContent!;
    expect(text.indexOf("Before")).toBeLessThan(text.indexOf("Song"));
    expect(text.indexOf("Song")).toBeLessThan(text.indexOf("Queued"));
    expect(text.indexOf("Queued")).toBeLessThan(text.indexOf("Next album"));
    expect(drawer.querySelector("[aria-current='true']")!.textContent).toContain("Song");
    expect(drawer.querySelector("[aria-label='Play Before']")).toBeNull(); // history is not a control
    (drawer.querySelector("[aria-label='Skip Next album']") as HTMLElement).click();
    expect(deps.onCommand).toHaveBeenCalledWith({ command: "skipRun", key: "a44" });
    (drawer.querySelector("[aria-label='Play Next album']") as HTMLElement).click();
    expect(deps.onCommand).toHaveBeenCalledWith({ command: "playRun", key: "a44" });
    (drawer.querySelector("[aria-label='Remove Queued from queue']") as HTMLElement).click();
    expect(deps.onCommand).toHaveBeenCalledWith({ command: "dequeue", index: 0 });
  });
  it("2026-11-10: playRow(n) presses the row that draws n in the open drawer, the same press as the row's own; nothing without a drawer, on a played or current row, or a track that cannot play", () => {
    const bar = mountBar(document, { ...deps, album: () => null });
    const v = view(); v.current!.tracks = [...v.current!.tracks, { trackId: 3, albumId: 9, bandId: 2, title: "Three", artist: "Band", artId: 5, duration: 80, num: 3, streamable: false }];
    bar.render(v);
    expect(bar.playRow(3)).toBe(false);
    bar.setDrawer("queue"); // 1 Before (played), 2 Song (now), 3 Queued, 4 Next album
    expect([1, 2, 5].map((n) => bar.playRow(n))).toEqual([false, false, false]);
    expect(deps.onCommand).not.toHaveBeenCalled();
    expect(bar.playRow(3)).toBe(true); expect(deps.onCommand).toHaveBeenLastCalledWith({ command: "playQueued", index: 0 });
    expect(bar.playRow(4)).toBe(true); expect(deps.onCommand).toHaveBeenLastCalledWith({ command: "playRun", key: "a44" });
    bar.setDrawer("album"); // 1 Song, 2 Two, 3 Three (not streamed)
    expect(bar.playRow(2)).toBe(true); expect(deps.onCommand).toHaveBeenLastCalledWith({ command: "playTrack", trackId: 2 });
    expect([3, 4].map((n) => bar.playRow(n))).toEqual([false, false]);
    expect(deps.onCommand).toHaveBeenCalledTimes(3);
    bar.setDrawer("none");
    expect(bar.playRow(2)).toBe(false);
  });
  it("2026-11-10: playRow(n) in a single track's album drawer plays the album's track there", () => {
    const onPlayIn = vi.fn();
    const v = view(); const t = v.current!.tracks[0]!;
    const album = { ...v.current!, album: "LP", releaseType: "a" as const };
    const bar = mountBar(document, { ...deps, album: () => album, onPlayIn });
    bar.render({ ...v, current: { ...v.current!, album: "", releaseType: "t", tracks: [t] } });
    bar.setDrawer("album");
    expect(bar.playRow(2)).toBe(true);
    expect(onPlayIn).toHaveBeenCalledWith(2);
    expect(deps.onCommand).not.toHaveBeenCalled();
  });
  it("the root is closed and a press is the person's: a synthetic click on the heart, Follow, the cart or a drawer heart posts nothing without a trusted event (security review 2026-09-14 evening, SEC-1)", async () => {
    const { trusted: _t, ...plain } = deps; void _t;
    const bar = mountBar(document, plain);
    bar.render(view());
    const host = document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!;
    expect(host.shadowRoot).toBeNull();
    const sr = barShadow(host)!;
    sr.querySelector<HTMLButtonElement>("button[aria-label='Add to wishlist']")!.click();
    sr.querySelector<HTMLButtonElement>("button[aria-label='Follow Band']")!.click();
    sr.querySelector<HTMLButtonElement>("button[aria-label^='Add LP to cart']")!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(deps.onWishlist).not.toHaveBeenCalled(); expect(deps.onFollow).not.toHaveBeenCalled(); expect(deps.onCart).not.toHaveBeenCalled();
    bar.unmount();
  });
  it("an open price picker closes when the current changes, so an amount chosen for one track is never posted against the next; a press on something already in the cart skips the picker (UX review 2026-09-14 evening)", async () => {
    deps.askPrice = () => true;
    const bar = mountBar(document, deps);
    const v = view();
    bar.render(v);
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    sr.querySelector<HTMLButtonElement>("button[aria-label^='Add LP to cart']")!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(sr.querySelector("[role='group'][aria-label='Your price']")).not.toBeNull();
    bar.render({ ...v, current: { ...v.current!, trackId: 2, storyKey: "a99", title: "Other" } });
    await new Promise((r) => setTimeout(r, 0));
    expect(sr.querySelector("[role='group'][aria-label='Your price']")).toBeNull();
    deps.inCart = () => true;
    bar.render({ ...v, current: { ...v.current!, trackId: 2, storyKey: "a99", title: "Other" } });
    sr.querySelector<HTMLButtonElement>("button[aria-label='In your cart']")!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(sr.querySelector("[role='group'][aria-label='Your price']")).toBeNull();
    expect(deps.onCart).toHaveBeenCalledWith("release", undefined);
    bar.unmount();
  });
  it("with askPrice the bar's cart press opens the price picker above the actions; Add confirms with the amount (2026-09-14)", async () => {
    deps.askPrice = () => true;
    const bar = mountBar(document, deps);
    bar.render(view());
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    sr.querySelector<HTMLButtonElement>("button[aria-label^='Add LP to cart']")!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(deps.onCart).not.toHaveBeenCalled();
    const picker = sr.querySelector("[role='group'][aria-label='Your price']")!;
    expect(picker).not.toBeNull();
    (Array.from(picker.querySelectorAll("button")).find((b: Element) => b.getAttribute("aria-label") === "More") as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
    // The amount is a text field too, the sign outside it; a typed value commits on Enter (or blur), under the minimum it clamps (the person, 2026-09-14 evening).
    const field = picker.querySelector<HTMLInputElement>("input[aria-label='Amount in EUR']")!;
    expect(field.value).toBe("10");
    expect(picker.textContent).toContain("€");
    field.value = "12.5"; field.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(Array.from(sr.querySelectorAll("button")).some((b: Element) => b.textContent === "Add · €12.50")).toBe(true);
    field.value = "2"; field.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(field.value).toBe("9");
    (Array.from(sr.querySelectorAll("button")).find((b: Element) => b.textContent === "Add · €9") as HTMLElement).click();
    expect(deps.onCart).toHaveBeenCalledWith("release", undefined, 9);
    bar.unmount();
  });
  it("the cart buttons: an icon on the bar for the release and one per album track, with the price in the name; in-cart state; follow is an icon (tweak 2026-09-08)", async () => {
    const bar = mountBar(document, deps);
    bar.render(view());
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    const cart = sr.querySelector<HTMLButtonElement>("button[aria-label^='Add LP to cart']")!;
    expect(cart.getAttribute("aria-label")).toBe("Add LP to cart · €9");
    cart.click();
    expect(deps.onCart).toHaveBeenCalledWith("release", undefined);
    const follow = sr.querySelector<HTMLButtonElement>("button[aria-pressed][aria-label='Follow Band']")!;
    expect(follow.textContent!.trim()).toBe(""); // an icon, no label text
    expect(follow.querySelector("svg")).not.toBeNull();
    Array.from(sr.querySelectorAll("button")).find((b) => /^Albm( · \d+)?$/.test(b.textContent ?? ""))!.click();
    await new Promise((r) => setTimeout(r, 0));
    const trackCart = sr.querySelector<HTMLButtonElement>("#bp-drawer button[aria-label='Add Two to cart · €1.50']")!;
    expect(trackCart).not.toBeNull();
    trackCart.click();
    expect(deps.onCart).toHaveBeenCalledWith("track", 2);
    // A track with nothing to buy (owned, not for sale, no price) keeps its cart, disabled, so the rows look alike (the person, 2026-09-15 night).
    deps.cartPrice = (kind, trackId) => (kind === "release" ? { amount: 9, currency: "EUR" } : trackId === 2 ? { amount: 1.5, currency: "EUR" } : null);
    bar.render(view());
    const off = sr.querySelector<HTMLButtonElement>("#bp-drawer button[aria-label=\"Song can't be added to cart\"]")!;
    expect(off).not.toBeNull(); expect(off.getAttribute("aria-disabled")).toBe("true");
    const calls = (deps.onCart as ReturnType<typeof vi.fn>).mock.calls.length; off.click(); expect((deps.onCart as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls);
    deps.inCart = () => true;
    bar.render(view());
    expect(sr.querySelector("button[aria-label='In your cart']")).not.toBeNull();
  });
  it("what the person owns is marked: after the bar's title for the playing track, and on the album drawer's row (tweak 2026-10-14)", async () => {
    deps.owned = (key) => key === "t1";
    const bar = mountBar(document, deps);
    bar.render(view());
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    expect(sr.querySelectorAll("[aria-label='You own this']").length).toBe(1);
    Array.from(sr.querySelectorAll("button")).find((b) => /^Albm( · \d+)?$/.test(b.textContent ?? ""))!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(sr.querySelectorAll("#bp-drawer [aria-label='You own this']").length).toBe(1);
    // The whole album owned marks every row and the bar whichever track plays.
    deps.owned = (key) => key === "a9";
    bar.render(view({ current: { ...view().current!, trackId: 2, storyKey: "a9" } }));
    expect(sr.querySelectorAll("#bp-drawer [aria-label='You own this']").length).toBe(2);
    expect(sr.querySelectorAll("[aria-label='You own this']").length).toBe(3);
  });
  it("a press outside the bar closes an open drawer (005 AC-5)", async () => {
    const bar = mountBar(document, deps);
    bar.render(view());
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    Array.from(sr.querySelectorAll("button")).find((b) => /^Que( · \d+)?$/.test(b.textContent ?? ""))!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(sr.querySelector("#bp-drawer")).not.toBeNull();
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(sr.querySelector("#bp-drawer")).toBeNull();
    const removed = vi.spyOn(document, "removeEventListener");
    bar.unmount();
    expect(removed.mock.calls.some(([type, , opts]) => type === "pointerdown" && opts === true)).toBe(true); // the capture listener is taken off the page's document
    removed.mockRestore();
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  });

  it("a column() override centres the bar on what the caller measured, at the feed's width (005 AC-5, review 2026-09-09)", () => {
    const widthSpy = vi.spyOn(window, "innerWidth", "get").mockReturnValue(2056);
    try {
      const bar = mountBar(document, { ...deps, column: () => ({ left: 400, width: 645 }) });
      bar.render(view());
      const host = document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!;
      expect(host.style.width).toBe("818px"); // 774 plus the volume column, which grows the bar to the right (2026-09-09)
      expect(host.style.left).toBe(`${Math.floor(400 + 645 / 2 - 774 / 2)}px`);
      bar.unmount();
    } finally { widthSpy.mockRestore(); }
  });

  it("a single track keeps the Album pill (tweak 2026-09-09): Albm until its album is known, then the album's count; the drawer lists the album with the track highlighted, a press plays in the album, a standalone single reads Albm · 1", async () => {
    const single = (over: Partial<Current> = {}): PlayerView => { const v = view(); const t = v.current!.tracks[0]!; return { ...v, current: { ...v.current!, album: "", releaseType: "t", albumId: 9, tracks: [t], ...over } }; };
    let album: Current | null = null;
    const onAlbumOpen = vi.fn(); const onPlayIn = vi.fn();
    const bar = mountBar(document, { ...deps, album: () => album, onAlbumOpen, onPlayIn });
    bar.render(single());
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    const pill = () => Array.from(sr.querySelectorAll("button")).find((b) => /^Albm/.test(b.textContent ?? ""))!;
    expect(pill().textContent).toBe("Albm");
    pill().click();
    await new Promise((r) => setTimeout(r, 0));
    expect(onAlbumOpen).toHaveBeenCalledTimes(1);
    expect(sr.querySelector("#bp-drawer [aria-current='true']")!.textContent).toContain("Song"); // the one track until the album lands
    const three = { trackId: 3, albumId: 9, bandId: 2, title: "Three", artist: "Band", artId: 5, duration: 70, num: 3 };
    album = { ...view().current!, album: "LP", releaseType: "a", tracks: [...view().current!.tracks, three] };
    bar.render(single());
    await new Promise((r) => setTimeout(r, 0));
    expect(pill().textContent).toBe("Albm · 3");
    const drawer = () => sr.querySelector("#bp-drawer")!;
    expect(drawer().textContent).toContain("LP");
    expect(drawer().textContent).toContain("Three");
    expect(drawer().querySelector("[aria-current='true']")!.textContent).toContain("Song");
    (drawer().querySelector("[aria-label='Play Two']") as HTMLElement).click();
    expect(onPlayIn).toHaveBeenCalledWith(2);
    expect(deps.onCommand).not.toHaveBeenCalledWith(expect.objectContaining({ command: "playTrack" }));
    expect(Array.from(sr.querySelectorAll("button")).find((b) => b.textContent === "Queue all")).toBeUndefined(); // gone 2026-09-14
    album = null;
    bar.render(single({ albumId: 0 }));
    await new Promise((r) => setTimeout(r, 0));
    expect(pill().textContent).toBe("Albm · 1");
    expect(drawer().textContent).not.toContain("Three");
    expect(drawer().querySelector("[aria-current='true']")!.textContent).toContain("Song");
    bar.unmount();
  });

  it("with albumDrawer off (the grids, where the cards show the tracks) the bar has no Album pill; the cart button names what plays: the album for an album, the track for a track (2026-09-09)", () => {
    const bar = mountBar(document, { ...deps, albumDrawer: false });
    bar.render(view());
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    expect(Array.from(sr.querySelectorAll("button")).some((b) => /^Albm/.test(b.textContent ?? ""))).toBe(false);
    expect(Array.from(sr.querySelectorAll("button")).some((b) => /^Que/.test(b.textContent ?? ""))).toBe(true);
    expect(sr.querySelector("button[aria-label='Add LP to cart · €9']")).not.toBeNull(); // an album: the whole album
    const v = view();
    bar.render({ ...v, current: { ...v.current!, album: "", releaseType: "t", tracks: [v.current!.tracks[0]!] } });
    expect(sr.querySelector("button[aria-label='Add Song to cart · €9']")).not.toBeNull(); // a track: the track
    bar.unmount();
  });
});

describe("the volume column (2026-09-09)", () => {
  it("shows the view's volume and sends a volume command", () => {
    document.body.innerHTML = fixture;
    const onCommand = vi.fn<BarDeps["onCommand"]>();
    const bar = mountBar(document, { onCommand, onWishlist: vi.fn(), onOpen: vi.fn(), onFollow: vi.fn(), onCart: vi.fn(), wishlisted: () => false, following: () => false, inCart: () => false, cartPrice: () => null, hasLink: () => true });
    bar.render(view({ volume: 0.25 }));
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    const slider = sr.querySelector<HTMLElement>("[role=slider][aria-label=Volume]")!;
    expect(slider.getAttribute("aria-valuenow")).toBe("25");
    slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    expect(onCommand).toHaveBeenLastCalledWith({ command: "volume", level: 0.3 });
    bar.unmount();
    document.body.innerHTML = "";
  });
});

describe("a press outside the bar closes a drawer, but a play that follows brings it back (fix 2026-09-10)", () => {
  it("restoreDrawer reopens the drawer the last outside press closed, within three seconds only", () => {
    document.body.innerHTML = fixture;
    const bar = mountBar(document, { onCommand: vi.fn(), onWishlist: vi.fn(), onOpen: vi.fn(), onFollow: vi.fn(), onCart: vi.fn(), wishlisted: () => false, following: () => false, inCart: () => false, cartPrice: () => null, hasLink: () => true });
    bar.render(view());
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    bar.setDrawer("album");
    expect(sr.querySelector("#bp-drawer [aria-label='Album']") ?? sr.querySelector("#bp-drawer")).not.toBeNull();
    let now = 1_000_000;
    const spy = vi.spyOn(Date, "now").mockImplementation(() => now);
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    expect(sr.querySelector("#bp-drawer")).toBeNull();
    bar.restoreDrawer();
    expect(sr.querySelector("#bp-drawer")).not.toBeNull();
    expect(sr.querySelector("#bp-drawer")!.getAttribute("aria-label")).toBe("Album");
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    now += 5_000;
    bar.restoreDrawer();
    expect(sr.querySelector("#bp-drawer")).toBeNull();
    // Escape and the pill are the person's own closes: never restored.
    bar.setDrawer("queue");
    sr.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    bar.restoreDrawer();
    expect(sr.querySelector("#bp-drawer")).toBeNull();
    spy.mockRestore();
    bar.unmount();
    document.body.innerHTML = "";
  });
});
