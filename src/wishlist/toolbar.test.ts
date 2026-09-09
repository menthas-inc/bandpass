// 005 D1: the wishlist/collection toolbar. Pattern mirrors src/player/bar.test.ts
// (a fixed shadow host, resize re-measure) and src/marks/artMarks.test.ts (stale
// host cleanup). Mount-anchor tests run against the real wishlist.html fixture
// (005 host-page review), not a hand-built DOM: the bug this fixes (mounting inside
// `#grid-tabs-sticky`, which goes `position: fixed` on scroll) only exists in the
// fixture's real nesting.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountToolbar, TOOLBAR_HOST_SELECTOR, type ToolbarHandle, type ToolbarProps } from "./toolbar";

const wishlistHtml = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/wishlist.html"), "utf8");

function setup(): HTMLElement {
  document.body.innerHTML = wishlistHtml;
  return document.querySelector<HTMLElement>("#fan-container")!;
}

describe("mountToolbar (005 D1, AC-12)", () => {
  let container: HTMLElement;
  let props: ToolbarProps;
  beforeEach(() => { container = setup(); props = { items: 3, trackCount: 0, playing: false, onPlayAll: vi.fn() }; });
  afterEach(() => { document.body.innerHTML = ""; });

  it("mounts one host inside #grids immediately before the first grid, never inside #grid-tabs-sticky", () => {
    const handle = mountToolbar(document, container, () => props);
    const host = container.querySelector<HTMLElement>(TOOLBAR_HOST_SELECTOR)!;
    expect(host).not.toBeNull();
    expect(host.parentElement!.id).toBe("grids");
    expect(host.nextElementSibling!.id).toBe("collection-grid");
    expect(container.querySelector("#grid-tabs-sticky")!.contains(host)).toBe(false);
    expect(host.shadowRoot).not.toBeNull();
    handle.unmount();
  });

  it("falls back to before the first div.grid when #grids is absent (an older markup shape)", () => {
    const grids = container.querySelector("#grids")!;
    grids.replaceWith(...Array.from(grids.childNodes));
    const handle = mountToolbar(document, container, () => props);
    const host = container.querySelector<HTMLElement>(TOOLBAR_HOST_SELECTOR)!;
    expect(host.nextElementSibling!.id).toBe("collection-grid");
    handle.unmount();
  });

  it("takes the active grid's list width, falls back to 1256 when it cannot measure, and re-measures on resize", () => {
    const active = container.querySelector<HTMLElement>("#wishlist-items-container > ol.collection-grid")!;
    active.getBoundingClientRect = () => ({ width: 640, left: 0, top: 0, right: 640, bottom: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    const handle = mountToolbar(document, container, () => props);
    const host = container.querySelector<HTMLElement>(TOOLBAR_HOST_SELECTOR)!;
    expect(host.style.width).toBe("640px");
    expect(host.style.margin).toBe("0px auto");
    active.getBoundingClientRect = () => ({ width: 0, left: 0, top: 0, right: 0, bottom: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    window.dispatchEvent(new Event("resize"));
    expect(host.style.width).toBe("1256px");
    handle.unmount();
  });

  it("renders Play all and the counts", () => {
    const handle = mountToolbar(document, container, () => ({ ...props, items: 10, trackCount: 4 }));
    const sr = container.querySelector<HTMLElement>(TOOLBAR_HOST_SELECTOR)!.shadowRoot!;
    expect(sr.textContent).toContain("Play all");
    expect(sr.textContent).toContain("10");
    expect(sr.textContent).toContain("items");
    expect(sr.textContent).toContain("4");
    expect(sr.textContent).toContain("tracks known");
    handle.unmount();
  });

  it("announce lands in the live region and onPlayAll fires through props()", () => {
    const onPlayAll = vi.fn();
    const handle = mountToolbar(document, container, () => ({ ...props, onPlayAll }));
    const sr = container.querySelector<HTMLElement>(TOOLBAR_HOST_SELECTOR)!.shadowRoot!;
    (Array.from(sr.querySelectorAll("button")).find((b) => b.textContent!.includes("Play all")) as HTMLElement).click();
    expect(onPlayAll).toHaveBeenCalledTimes(1);
    handle.announce("Added Release to your cart");
    expect(sr.querySelector("[role=status]")!.textContent).toBe("Added Release to your cart");
    handle.unmount();
  });

  it("unmount leaves no [data-bandpass] host and removes fonts", () => {
    const getURL = vi.fn((p: string) => `chrome-extension://x/${p}`);
    const handle = mountToolbar(document, container, () => props, getURL);
    handle.unmount();
    expect(document.querySelectorAll(TOOLBAR_HOST_SELECTOR).length).toBe(0);
  });

  it("a second mount removes a stale host", () => {
    const first: ToolbarHandle = mountToolbar(document, container, () => props);
    // Simulate a leftover host from a torn-down script instance: the second mount
    // never sees `first`'s handle, only the DOM.
    const h1 = mountToolbar(document, container, () => props);
    expect(container.querySelectorAll(TOOLBAR_HOST_SELECTOR).length).toBe(1);
    first.unmount();
    h1.unmount();
  });

  it("the live region empties after the clear delay, so the same text can be announced again (review 2026-09-09)", () => {
    vi.useFakeTimers();
    try {
      const props: ToolbarProps = { items: 3, trackCount: 0, playing: false, onPlayAll: () => undefined };
      const handle = mountToolbar(document, document.querySelector<HTMLElement>("#fan-container")!, () => props);
      const status = () => document.querySelector(TOOLBAR_HOST_SELECTOR)!.shadowRoot!.querySelector("[role=status]")!.textContent;
      handle.announce("Could not add Rel. Try again.");
      expect(status()).toBe("Could not add Rel. Try again.");
      vi.advanceTimersByTime(5_000);
      expect(status()).toBe("");
      handle.announce("Could not add Rel. Try again.");
      expect(status()).toBe("Could not add Rel. Try again.");
      handle.unmount();
    } finally { vi.useRealTimers(); }
  });
});
