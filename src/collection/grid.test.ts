import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectionWrapper, findFanContainer } from "../host/fanpage";
import { mountStandIn, type StandIn, type StandInItem } from "./grid";

const fx = (f: string) => readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__", f), "utf8");
const item = (n: number, over: Partial<StandInItem> = {}): StandInItem => ({ key: `a${n}`, type: "a", id: n, bandId: 9, albumId: n, artId: 100 + n, featuredTrackId: 0, title: `Title ${n}`, artist: "Artist", url: `https://band.bandcamp.com/album/r${n}`, supporters: n, purchasable: true, preorder: false, labelId: 0, genreId: 0, ...over });

describe("Bandpass's grid in Bandcamp's place (013 H9)", () => {
  let standIn: StandIn | null = null;
  beforeEach(() => { document.body.innerHTML = fx("fan-visitor.html"); });
  afterEach(() => { standIn?.unmount(); standIn = null; document.body.innerHTML = ""; });
  const parts = () => collectionWrapper(findFanContainer(document)!)!;
  const mount = (over: Partial<Parameters<typeof mountStandIn>[0]> = {}) => {
    const deps = { doc: document, parts: parts(), owned: (k: string) => k === "a2", wishlisted: (k: string) => k === "a3", onPlay: vi.fn(), onWishlist: vi.fn(), onShowHost: vi.fn(), onMore: vi.fn(), ...over };
    standIn = mountStandIn(deps);
    return { deps, standIn };
  };

  it("hides Bandcamp's grid and its pager with one inline style and draws the shown items as cards; hide gives the grid back exactly", () => {
    const { standIn: s } = mount();
    const p = parts();
    const before = p.items.getAttribute("style");
    s.show([item(1), item(2), item(3)], { moreLabel: null, heading: "" });
    expect(p.items.style.display).toBe("none");
    expect(s.cards().map((c) => c.key)).toEqual(["a1", "a2", "a3"]);
    const root = s.shadow();
    expect(root.textContent).toContain("Title 1");
    // The extras draw the artist on the fan page; the card prints no second "by" line.
    expect(root.textContent).not.toContain("by Artist");
    expect(root.textContent).toContain("You own this");
    expect(root.querySelector('button[aria-pressed="true"]')?.textContent).toBe("in wishlist");
    s.hide({ focus: false });
    expect(p.items.getAttribute("style")).toBe(before);
    expect(p.inner.querySelector('[data-bandpass="fc-grid"]')).toBeNull();
  });

  it("each card is a GridCard whose extras slot and art slot are ours, with a detached state holder for the bar's heart", () => {
    const { standIn: s } = mount();
    s.show([item(1), item(3)], { moreLabel: null, heading: "" });
    const [c1, c3] = s.cards();
    expect(c1!.details.getAttribute("data-slot")).toBe("extras");
    expect(c1!.art!.getAttribute("data-slot")).toBe("art");
    expect(c1!.itemUrl).toBe("https://band.bandcamp.com/album/r1");
    expect(c1!.collect?.isConnected).toBe(false);
    expect(c3!.collect?.classList.contains("wishlisted")).toBe(true);
    expect(c1!.supportersFromLine).toBe(1);
  });

  it("Show 100 more appears when more are left and presses through; the art and the wishlist control hand over the card", () => {
    const { deps, standIn: s } = mount();
    s.show([item(1), item(4)], { moreLabel: "Show 100 more", heading: "" });
    const root = s.shadow();
    (Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "Show 100 more")!).click();
    expect(deps.onMore).toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('button[aria-label="Play Title 4 by Artist, album"]')!.click();
    expect(vi.mocked(deps.onPlay).mock.calls[0]![0].key).toBe("a4");
    (Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "wishlist")!).click();
    expect(vi.mocked(deps.onWishlist).mock.calls[0]![0].key).toBe("a1");
    (Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "Show Bandcamp's grid")!).click();
    expect(deps.onShowHost).toHaveBeenCalled();
  });

  it("focus goes to our head when the person swaps, and to Bandcamp's first card's link when it comes back; Skip the grid focuses the end", () => {
    const { standIn: s } = mount();
    s.show([item(1)], { moreLabel: null, heading: "1 of 1, sorted by supporters, most first", focus: "head" });
    const root = s.shadow();
    expect(root.activeElement?.getAttribute("role")).toBe("heading");
    expect(root.activeElement?.textContent).toBe("1 of 1, sorted by supporters, most first");
    const skip = Array.from(root.querySelectorAll("button")).find((a) => a.textContent === "Skip the grid")!;
    skip.click();
    expect(root.activeElement?.getAttribute("data-end")).toBe("true");
    s.hide({ focus: true });
    expect(document.activeElement).toBe(parts().items.querySelector("li.collection-item-container a[href]"));
  });

  it("writes no markup, no host class name and no bes- selector; a hostile title is text", () => {
    const { standIn: s } = mount();
    s.show([item(1, { title: '<img src=x onerror="alert(1)">', url: "javascript:alert(1)" } as Partial<StandInItem>)], { moreLabel: null, heading: "" });
    const root = s.shadow();
    expect(root.querySelector("img[onerror]")).toBeNull();
    expect(root.querySelectorAll("[class]").length).toBe(0);
    expect(root.textContent).toContain('<img src=x onerror="alert(1)">');
    expect(root.querySelector('a[href^="javascript"]')).toBeNull();
    const src = readFileSync(path.resolve(process.cwd(), "src/collection/grid.ts"), "utf8");
    expect(src).not.toMatch(/innerHTML|insertAdjacentHTML|bes-/);
    // A closed root: the page's scripts cannot reach our cards (security review).
    expect(document.querySelector('[data-bandpass="fc-grid"]')!.shadowRoot).toBeNull();
  });
});
