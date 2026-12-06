import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { discoverRowAnchor, visualOrder, applyDiscoverLayout, discoverCards, extrasMountPoint, fetchDiscoverPage, findCardGrid, findResultsContainer, interceptDiscoverPlay, isDiscoverUrl, observeResults, queryFromUrl, readDiscoverContext, stateKey, treatDiscoverCard, withItem, type DiscoverContext } from "./discover";

const fx = (f: string) => readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__", f), "utf8");
const results = JSON.parse(fx("discover-results.json"));
const ctxBlob = fx("discover-context.json");

vi.mock("./http", () => ({ bandcampFetch: vi.fn() }));

function mount(): { ctx: DiscoverContext; container: HTMLElement; grid: HTMLElement } {
  document.body.innerHTML = fx("discover.html");
  document.getElementById("DiscoverApp")!.setAttribute("data-blob", ctxBlob);
  const ctx = readDiscoverContext(document)!;
  return { ctx, container: findResultsContainer(document)!, grid: findCardGrid(document)! };
}

describe("discover adapter (007 A2-A5)", () => {
  it("knows the page by url: /discover and its filter states, nothing else", () => {
    expect(isDiscoverUrl(new URL("https://bandcamp.com/discover"))).toBe(true);
    expect(isDiscoverUrl(new URL("https://bandcamp.com/discover/electronic+house/vinyl?s=new"))).toBe(true);
    expect(isDiscoverUrl(new URL("https://bandcamp.com/discovery"))).toBe(false);
    expect(isDiscoverUrl(new URL("https://bandcamp.com/examplefan/feed"))).toBe(false);
    expect(isDiscoverUrl(new URL("https://band.bandcamp.com/discover"))).toBe(false);
  });
  it("reads the context from the app blob: fan id, signed in, and the slug tables; null without the blob", () => {
    const { ctx } = mount();
    expect(ctx.fanId).toBe(1);
    expect(ctx.loggedIn).toBe(true);
    expect(ctx.tables.genres.get("electronic")).toBe(10);
    expect(ctx.tables.subgenres.get("house")).toBe(1010);
    expect(ctx.tables.categories.get("vinyl")).toBe(2);
    expect(ctx.tables.times.get("this-week")).toBe(1);
    expect(ctx.tables.slices.has("new")).toBe(true);
    document.getElementById("DiscoverApp")!.removeAttribute("data-blob");
    expect(readDiscoverContext(document)).toBeNull();
  });
  it("turns the url into the results call's body: defaults on /discover, the path and query on a filter state, unknown slugs to defaults", () => {
    const { ctx } = mount();
    expect(queryFromUrl(new URL("https://bandcamp.com/discover"), ctx.tables)).toEqual({ category_id: 0, tag_norm_names: [], geoname_id: 0, slice: "top", time_facet_id: null, followed_bands: false });
    expect(queryFromUrl(new URL("https://bandcamp.com/discover/electronic+house/vinyl?s=new&t=this-week&loc=2759794&fb=1&tags=lofi,ambient"), ctx.tables)).toEqual({ category_id: 2, tag_norm_names: ["electronic", "house", "lofi", "ambient"], geoname_id: 2759794, slice: "new", time_facet_id: 1, followed_bands: true });
    expect(queryFromUrl(new URL("https://bandcamp.com/discover/vinyl"), ctx.tables).category_id).toBe(2);
    expect(queryFromUrl(new URL("https://bandcamp.com/discover/notagenre/notacategory?s=weird&t=never&loc=abc"), ctx.tables)).toEqual({ category_id: 0, tag_norm_names: [], geoname_id: 0, slice: "top", time_facet_id: null, followed_bands: false });
    expect(stateKey(queryFromUrl(new URL("https://bandcamp.com/discover"), ctx.tables))).toBe(stateKey({ followed_bands: false, time_facet_id: null, slice: "top", geoname_id: 0, tag_norm_names: [], category_id: 0 }));
  });
  it("fetches a page of results with the page's own body and projects items with prices in major units and no url or stream", async () => {
    const http = await import("./http");
    const fetchMock = http.bandcampFetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock.mockResolvedValueOnce({ ok: true, value: results });
    const { ctx } = mount();
    const q = queryFromUrl(new URL("https://bandcamp.com/discover"), ctx.tables);
    const r = await fetchDiscoverPage(q, "*");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/discover/1/discover_web");
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ json: { ...q, cursor: "*", size: 60, include_result_types: ["a", "s"] } });
    expect(r.value.items.length).toBe(6);
    expect(r.value.cursor).toBe("CURSOR");
    expect(r.value.count).toBe(6438363);
    expect(r.value.items[0]).toMatchObject({ key: "a3062985372", itemId: 3062985372, type: "a", bandId: 3736691407, title: "Riders Of The Setting Sun", artist: "Wayfarer", artId: 1373731034, featuredTrackId: 2788410781, featuredTitle: "Hollow Hearts On The Trail To Eden", featuredDuration: 335, trackCount: 8, price: 9, currency: "USD", purchasable: true, preorder: true, owned: false, wishlisted: false });
    expect(r.value.items[1]!.price).toBe(0);
    expect(r.value.items[1]!.currency).toBe("AUD");
    expect(r.value.items[2]!.price).toBe(10.99);
    expect(JSON.stringify(r.value)).not.toMatch(/url|stream|STRIPPED|bandcamp\.com/i);
    fetchMock.mockResolvedValueOnce({ ok: true, value: { nope: 1 } });
    expect(await fetchDiscoverPage(q, "*")).toEqual({ ok: false, failure: { kind: "shape" } });
  });
  it("reads the cards: id and type from the test hook and the link, art id, title, artist, the item url gated, the parts", () => {
    const { grid } = mount();
    const cards = discoverCards(grid);
    expect(cards.map((c) => c.key)).toEqual(["a3062985372", "a824574161", "a3543734916", "a3533068293", "a2296857657", "a295441197"]);
    const c = cards[0]!;
    expect(c.type).toBe("a");
    expect(c.tralbumId).toBe(3062985372);
    expect(c.bandId).toBe(0);
    expect(c.artId).toBe(1373731034);
    expect(c.title).toBe("Riders Of The Setting Sun");
    expect(c.artist).toBe("Wayfarer");
    expect(c.itemUrl).toMatch(/^https:\/\/[a-z0-9-]+\.bandcamp\.com\/album\//);
    expect(c.art?.classList.contains("image-container")).toBe(true);
    expect(c.playAnchor.classList.contains("play-pause-button")).toBe(true);
    expect(c.details.classList.contains("content")).toBe(true);
    expect(c.header.classList.contains("header")).toBe(true);
    expect(c.tagline).toBeNull();
    const joined = withItem(c, { key: "a3062985372", itemId: 3062985372, type: "a", bandId: 7, title: "T", artist: "A", artId: 1, featuredTrackId: 99, featuredTitle: "F", featuredDuration: 10, trackCount: 3, price: 9, currency: "USD", purchasable: true, preorder: false, owned: false, wishlisted: false });
    expect(joined.bandId).toBe(7);
    expect(joined.featuredTrackId).toBe(99);
    const mp = extrasMountPoint(c);
    expect(mp.parent).toBe(c.details);
    expect(mp.before).toBe(c.header.nextElementSibling); // null when the header is last: the host is appended
  });
  it("the layout: the details column and divider hidden, the container one column, five grid columns from 1250 px, everything restored on off with prior inline values kept", () => {
    const { container, grid } = mount();
    const focused = container.querySelector<HTMLElement>(".focused-result")!;
    const divider = container.querySelector<HTMLElement>(".divider")!;
    divider.style.opacity = "0.5";
    let width = 1576;
    grid.getBoundingClientRect = () => ({ width, left: 0, top: 0, right: width, bottom: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    const relayout = applyDiscoverLayout(document, true, { minGridWidth: 1250 });
    expect(focused.style.display).toBe("none");
    expect(divider.style.display).toBe("none");
    expect(container.style.gridTemplateColumns).toBe("1fr");
    expect(grid.style.gridTemplateColumns).toContain("repeat(5");
    width = 1100; relayout();
    expect(grid.style.gridTemplateColumns).toBe("");
    width = 1300; relayout();
    expect(grid.style.gridTemplateColumns).toContain("repeat(5");
    container.style.display = "grid"; // Bandcamp's own inline value, never ours
    applyDiscoverLayout(document, false);
    expect(container.style.display).toBe("grid"); // switch-off restores exactly (host-page review 2026-09-15)
    expect(focused.getAttribute("style") ?? "").toBe("");
    expect(divider.style.display).toBe("");
    expect(divider.style.opacity).toBe("0.5");
    expect(container.style.gridTemplateColumns).toBe("");
    expect(grid.getAttribute("style") ?? "").toBe("");
  });
  it("the layout survives Bandcamp drawing the region late: the grid, divider and focused result rendered after the layout was applied, or replaced, are still hidden and five columns; off restores and stops watching", async () => {
    // The SSR payload carries only div.results-grid; Vue draws ul.card-grid, div.divider and div.focused-result client-side (observed 2026-09-14).
    const { container, grid } = mount();
    const resultsGrid = grid.parentElement!;
    const focused = container.querySelector<HTMLElement>(":scope > .focused-result")!;
    const divider = container.querySelector<HTMLElement>(":scope > .divider")!;
    grid.remove(); focused.remove(); divider.remove();
    const wide = (el: HTMLElement) => { el.getBoundingClientRect = () => ({ width: 1576, left: 0, top: 0, right: 1576, bottom: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect; };
    wide(grid);
    const tick = () => new Promise((r) => setTimeout(r, 0));
    applyDiscoverLayout(document, true, { minGridWidth: 1250 });
    expect(container.style.gridTemplateColumns).toBe("1fr");
    resultsGrid.prepend(grid);
    container.append(divider, focused);
    await tick();
    expect(focused.style.display).toBe("none");
    expect(divider.style.display).toBe("none");
    expect(grid.style.gridTemplateColumns).toContain("repeat(5");
    // A filter change replaces the grid and the focused result with fresh nodes.
    const grid2 = grid.cloneNode(true) as HTMLElement; wide(grid2); grid2.removeAttribute("style");
    const focused2 = focused.cloneNode(true) as HTMLElement; focused2.removeAttribute("style");
    grid.replaceWith(grid2); focused.replaceWith(focused2);
    await tick();
    expect(grid2.style.gridTemplateColumns).toContain("repeat(5");
    expect(focused2.style.display).toBe("none");
    applyDiscoverLayout(document, false);
    for (const el of [container, grid2, divider, focused2]) expect(el.getAttribute("style") ?? "").toBe(""); // the replaced nodes (grid, focused) are Vue's to drop; nothing is kept for them
    const focused3 = focused2.cloneNode(true) as HTMLElement; // a fresh node after off (the replaced one keeps whatever it had: it is Vue's, not ours)
    focused2.replaceWith(focused3);
    await tick();
    expect(focused3.getAttribute("style") ?? "").toBe("");
  });
  it("treatDiscoverCard positions a static art container and restores it", () => {
    const { grid } = mount();
    const c = discoverCards(grid)[0]!;
    treatDiscoverCard(c, true);
    expect(c.art!.style.position).toBe("relative");
    treatDiscoverCard(c, false);
    expect(c.art!.getAttribute("style") ?? "").toBe("");
  });
  it("the takeover: a trusted press on Bandcamp's play control or on the art of a card in the treated list is ours; an untrusted one, or a card outside the list, goes to Bandcamp", () => {
    const { container, grid } = mount();
    const seen: string[] = [];
    const stop = interceptDiscoverPlay(container, (c) => seen.push(c.key), { trusted: (e) => (e as Event & { bp?: boolean }).bp === true, within: () => grid });
    const first = grid.querySelector<HTMLElement>("li.tralbum-card")!;
    const press = (el: Element, bp: boolean) => { const e = new MouseEvent("click", { bubbles: true, cancelable: true }); (e as Event & { bp?: boolean }).bp = bp; el.dispatchEvent(e); return e; };
    const e1 = press(first.querySelector("button.play-pause-button")!, true);
    expect(seen).toEqual(["a3062985372"]);
    expect(e1.defaultPrevented).toBe(true);
    press(first.querySelector("div.focus-target")!, true);
    expect(seen.length).toBe(2);
    press(first.querySelector("button.play-pause-button")!, false);
    expect(seen.length).toBe(2);
    const stray = first.cloneNode(true) as HTMLElement;
    document.body.append(stray);
    press(stray.querySelector("button.play-pause-button")!, true);
    expect(seen.length).toBe(2);
    stop();
    press(first.querySelector("button.play-pause-button")!, true);
    expect(seen.length).toBe(2);
  });
  it("observeResults fires once for a batch of appended cards and once when the grid is replaced, and stops", async () => {
    const { container, grid } = mount();
    const cb = vi.fn();
    const stop = observeResults(container, cb, 10);
    const li = grid.querySelector("li")!.cloneNode(true);
    grid.append(li, li.cloneNode(true));
    await new Promise((r) => setTimeout(r, 40));
    expect(cb).toHaveBeenCalledTimes(1);
    const fresh = grid.cloneNode(false) as HTMLElement;
    grid.replaceWith(fresh);
    await new Promise((r) => setTimeout(r, 40));
    expect(cb).toHaveBeenCalledTimes(2);
    stop();
    fresh.append(li.cloneNode(true));
    await new Promise((r) => setTimeout(r, 40));
    expect(cb).toHaveBeenCalledTimes(2);
  });
});

// The capture is a logged-in page, kept out of the public copy: these run only where it is.
describe.skipIf(!existsSync(path.resolve(process.cwd(), "research/discover/capture/discover-dom.html")))("026 C5: the drawn order of the results, and the row's place (on the live capture)", () => {
  const capture = () => {
    // The capture is the whole page: its stylesheet links and scripts are cut first, so the test DOM asks the network for nothing.
    document.body.innerHTML = readFileSync(path.resolve(process.cwd(), "research/discover/capture/discover-dom.html"), "utf8").replace(/<script\b[\s\S]*?<\/script>|<link\b[^>]*>/gi, "");
    const grid = findCardGrid(document)!;
    grid.style.display = "grid";   // what Bandcamp's own stylesheet gives it (DISCOVER_REFERENCE.md); the capture carries no stylesheet
    return { grid, lis: discoverCards(grid).map((c) => c.li) };
  };
  it("visualOrder sets `order` on the cards handed to it and nothing else: no card moves, and a card not handed over is untouched and draws after them", () => {
    const { grid, lis } = capture();
    expect(lis.length).toBe(58);                                                      // sixty results in the capture, fifty-eight of them release cards
    const children = Array.from(grid.children);
    const styles = lis.map((li) => li.getAttribute("style"));
    const html = grid.innerHTML;
    const [a, b, c, rest] = [lis[0]!, lis[1]!, lis[2]!, lis[3]!];
    visualOrder(grid, [c, a, b]);
    expect(Array.from(grid.children)).toEqual(children);                              // Vue's list is where Vue put it
    // Drawn c, a, b, then everything untouched in Bandcamp's own order: the handed cards sort below zero, the default.
    expect([c, a, b].map((li) => Number(li.style.order))).toEqual([-3, -2, -1]);
    expect(rest.style.order).toBe(""); expect(rest.getAttribute("style")).toBe(styles[3]);
    for (const li of [a, b, c]) expect(li.getAttribute("style")!.replace(/\s*order:\s*-?\d+;?\s*/, "").trim()).toBe((styles[lis.indexOf(li)] ?? "").trim());   // one property added, the card's own kept
    expect(grid.getAttribute("style")).toBe("display: grid;");                       // the grid's own style is untouched
    expect(grid.innerHTML).not.toBe(html);
  });
  it("its restore removes exactly what it set: every card's style attribute is as it was, a value Bandcamp set itself comes back, and a card another hand styled meanwhile keeps that", () => {
    const { grid, lis } = capture();
    const [a, b, c] = [lis[0]!, lis[1]!, lis[2]!];
    b.style.setProperty("order", "7");                                                // as if the page had its own
    c.removeAttribute("style");
    const before = [a, b, c].map((li) => li.getAttribute("style"));
    const html = grid.innerHTML;
    const restore = visualOrder(grid, [b, c, a])!;
    const was = lis[5]!.getAttribute("style");
    lis[5]!.style.setProperty("z-index", "3");                                        // another hand on a card of the grid
    restore();
    expect([a, b, c].map((li) => li.getAttribute("style"))).toEqual(before);
    expect(lis[5]!.style.zIndex).toBe("3");
    lis[5]!.setAttribute("style", was!);
    expect(grid.innerHTML).toBe(html);
    restore();                                                                        // twice is nothing
    expect(grid.innerHTML).toBe(html);
  });
  it("host-page review 3: a container that no longer lays out as a grid or a flex row is not styled at all: no restore, the shape change said, and the caller stays on Bandcamp's order", () => {
    const { grid, lis } = capture();
    const said = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    try {
      for (const display of ["block", "contents", "table", ""]) {
        grid.style.display = display;
        expect(visualOrder(grid, lis.slice(0, 3)), display).toBeNull();
        expect(lis.slice(0, 3).every((li) => li.style.order === "")).toBe(true);
      }
      expect(said.mock.calls.some(([m]) => /discover: the results are laid out as/.test(String(m)))).toBe(true);
      for (const display of ["grid", "inline-grid", "flex", "inline-flex"]) {
        grid.style.display = display;
        const restore = visualOrder(grid, lis.slice(0, 2));
        expect(restore, display).not.toBeNull(); restore!();
      }
    } finally { said.mockRestore(); }
  });
  it("a card that is not in this grid is not styled", () => {
    const { grid, lis } = capture();
    const stray = lis[0]!.cloneNode(true) as HTMLElement; document.body.append(stray);
    visualOrder(grid, [stray, lis[1]!]);
    expect(stray.style.order).toBe(""); expect(lis[1]!.style.order).not.toBe("");
  });
  it("the row's anchor is the results container, before the block that holds the grid: outside Bandcamp's filters and its sort menu, and the same two nodes after Vue replaces the grid", () => {
    const { grid } = capture();
    const anchor = discoverRowAnchor(document)!;
    expect(anchor.parent).toBe(findResultsContainer(document));
    expect(anchor.before.matches("div.results-grid")).toBe(true); expect(anchor.before.parentElement).toBe(anchor.parent);
    expect(anchor.before.contains(grid)).toBe(true);
    expect(anchor.parent.closest("#filters")).toBeNull(); expect(anchor.parent.querySelector(".sort-filter-dropdown")).toBeNull();
    expect(document.querySelector("#filters .sort-filter-dropdown")).not.toBeNull();   // Bandcamp's own sort menu is in the banner above
    const next = document.createElement("ul"); next.className = grid.className;
    grid.replaceWith(next);
    const again = discoverRowAnchor(document)!;
    expect(again.parent).toBe(anchor.parent); expect(again.before).toBe(anchor.before);
    anchor.before.remove();
    expect(discoverRowAnchor(document)).toBeNull();
  });
});
