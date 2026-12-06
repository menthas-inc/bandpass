import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { Window } from "happy-dom";
import { activeGrid, artistUrl, collectionWrapper, wishlistWrapper, isWishlistSearchActive, fanSlug, firstHostCardLink, hostGridWidth, hideHostCollection, isCollectionSearchActive, isPrivateGrid, findFanContainer, gridCards, interceptGridPlay, isFanPageUrl, isOwnPage, observeGrids, pressCollectors, readFanPageData, treatCard, collectorsOpen, extrasAnchor } from "./fanpage";

const fx = (f: string) => readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__", f), "utf8");
function page(html = fx("wishlist.html"), url = "https://bandcamp.com/fan/wishlist", blob?: string) {
  const win = new Window({ url });
  win.document.body.innerHTML = (blob ? `<div id="pagedata" data-blob='${blob.replace(/'/g, "&#39;")}'></div>` : "") + html;
  return win.document as unknown as Document;
}
const pagedata = fx("wishlist-pagedata.json");

describe("isFanPageUrl (005 AC-1)", () => {
  it("is the fan's own page and its wishlist tab on the apex host, nothing else", () => {
    for (const u of ["https://bandcamp.com/fan", "https://bandcamp.com/fan/", "https://bandcamp.com/fan/wishlist", "https://bandcamp.com/fan/wishlist/"]) expect(isFanPageUrl(new URL(u)), u).toBe(true);
    for (const u of ["https://bandcamp.com/fan/feed", "https://bandcamp.com/fan/followers", "https://bandcamp.com/fan/following/artists_and_labels", "https://someband.bandcamp.com/album/x", "http://bandcamp.com/fan", "https://bandcamp.com/", "https://bandcamp.com/discover", "https://bandcamp.com/login"]) expect(isFanPageUrl(new URL(u)), u).toBe(false);
  });
});

describe("readFanPageData (005 AC-1, AC-14)", () => {
  it("projects the narrow shape, keyed by the logged-in fan, and drops everything personal", () => {
    const d = readFanPageData(page(fx("wishlist.html"), undefined, pagedata))!;
    expect(d).not.toBeNull();
    expect(d.fanId).toBe(1);
    expect(d.ownPage).toBe(true);
    expect(d.activeTab).toBe("wishlist");
    const it = d.items.get("a2979237955")!;
    expect(it).toMatchObject({ type: "a", tralbumId: 2979237955, bandId: 959793951, featuredTrackId: 4065022139, supporters: 55, artId: 1508908684, purchasable: true, preorder: false, owned: false, subdomain: "band51", trackCount: 6 });
    expect(d.items.get("a3199745374")!.preorder).toBe(true);
    const owned = Array.from(d.items.values()).find((x) => x.owned)!;
    expect(owned).toBeTruthy();
    expect(d.featured.get("a2979237955")).toEqual({ trackId: 4065022139, title: "Track 3", num: 3, duration: 235.131 });
    expect(d.counts).toEqual({ wishlist: 16, collection: 1646 });
    const text = JSON.stringify(Array.from(d.items.values())) + JSON.stringify(Array.from(d.featured.values()));
    for (const banned of ["photo", "bio", "website", "recaptcha", "http", "band_name", "item_title"]) expect(text).not.toContain(banned);
  });
  it("is null when the blob is missing or has moved; another fan's page is read with ownPage false (013 AC-1)", () => {
    const other = JSON.parse(pagedata); other.fan_data.is_own_page = false;
    const d = readFanPageData(page(fx("wishlist.html"), undefined, JSON.stringify(other)))!;
    expect(d.ownPage).toBe(false);
    // On another fan's page the item's `purchased` is never the person's ownership (013 AC-2).
    expect(Array.from(d.items.values()).some((x) => x.owned)).toBe(false);
    expect(readFanPageData(page(fx("wishlist.html")))).toBeNull();
    expect(readFanPageData(page(fx("wishlist.html"), undefined, '{"fan_data":{}}'))).toBeNull();
  });
  it("is null when identities.fan.id is absent, never falling back to fan_data.fan_id (005 review)", () => {
    const noIdentities = JSON.parse(pagedata); delete noIdentities.identities;
    expect(readFanPageData(page(fx("wishlist.html"), undefined, JSON.stringify(noIdentities)))).toBeNull();
    const nullIdentities = JSON.parse(pagedata); nullIdentities.identities = null;
    expect(readFanPageData(page(fx("wishlist.html"), undefined, JSON.stringify(nullIdentities)))).toBeNull();
    const nullFan = JSON.parse(pagedata); nullFan.identities.fan = null;
    expect(readFanPageData(page(fx("wishlist.html"), undefined, JSON.stringify(nullFan)))).toBeNull();
  });
  it("counts is the grid totals Bandcamp prints, coerced to non-negative integers only, absent when unreadable", () => {
    const bad = JSON.parse(pagedata);
    bad.wishlist_data.item_count = -1;
    bad.collection_data.item_count = 3.5;
    const d = readFanPageData(page(fx("wishlist.html"), undefined, JSON.stringify(bad)))!;
    expect(d.counts).toEqual({});
  });
});

describe("the grids (005 AC-1)", () => {
  it("finds the person's container, the active grid and its tab; another fan's page is not own", () => {
    const doc = page();
    const root = findFanContainer(doc)!;
    expect(isOwnPage(root)).toBe(true);
    const g = activeGrid(root)!;
    expect(g.tab).toBe("wishlist");
    expect(g.list.tagName).toBe("OL");
    expect(g.list.querySelectorAll("li.collection-item-container").length).toBe(10);
    const other = findFanContainer(page(fx("wishlist-not-mine.html")))!;
    expect(isOwnPage(other)).toBe(false);
  });
  it("follows the active class to another grid and reports no grid on the excluded tabs", () => {
    const doc = page();
    const root = findFanContainer(doc)!;
    doc.querySelector("#wishlist-grid")!.classList.remove("active");
    doc.querySelector("#collection-grid")!.classList.add("active");
    doc.querySelector("#grid-tabs li.active")!.classList.remove("active");
    doc.querySelector('#grid-tabs li[data-tab="collection"]')!.classList.add("active");
    expect(activeGrid(root)!.tab).toBe("collection");
    doc.querySelector("#collection-grid")!.classList.remove("active");
    doc.querySelector("#grid-tabs li.active")!.classList.remove("active");
    doc.querySelector('#grid-tabs li[data-tab="followers"]')!.classList.add("active");
    expect(activeGrid(root)).toBeNull();
  });
  it("observeGrids fires for a wrapper's class flip and for a card appended, scoped to the container, and stops when told", async () => {
    const doc = page();
    const root = findFanContainer(doc)!;
    const cb = vi.fn();
    const settle = () => new Promise((r) => setTimeout(r, 30));
    const stop = observeGrids(root, cb, 0);
    doc.querySelector("#collection-grid")!.classList.add("active");
    await settle();
    expect(cb.mock.calls.length).toBeGreaterThanOrEqual(1);
    const before = cb.mock.calls.length;
    const li = doc.createElement("li"); li.className = "collection-item-container";
    doc.querySelector("#wishlist-items-container ol")!.append(li);
    await settle();
    expect(cb.mock.calls.length).toBeGreaterThan(before);
    stop();
    const after = cb.mock.calls.length;
    doc.querySelector("#wishlist-items-container ol")!.append(doc.createElement("li"));
    await settle();
    expect(cb.mock.calls.length).toBe(after);
  });
  it("picks the list inside .collection-items, never #hidden-items, on the collection tab (005 review)", () => {
    const doc = page();
    const root = findFanContainer(doc)!;
    doc.querySelector("#wishlist-grid")!.classList.remove("active");
    doc.querySelector("#collection-grid")!.classList.add("active");
    doc.querySelector("#grid-tabs li.active")!.classList.remove("active");
    doc.querySelector('#grid-tabs li[data-tab="collection"]')!.classList.add("active");
    const g = activeGrid(root)!;
    expect(g.tab).toBe("collection");
    expect(g.list.closest("#hidden-items")).toBeNull();
    expect(g.list.parentElement!.id).toBe("collection-items");
    expect(gridCards(g.list).some((c) => c.key === "a9999999901")).toBe(false);
  });
});


describe("gridCards (005 AC-2, AC-4, AC-9)", () => {
  it("reads every card off Bandcamp's own attributes: the a/t code from data-tralbumtype, the parts the treatment touches, the count from the collections line", () => {
    const doc = page();
    const cards = gridCards(activeGrid(findFanContainer(doc)!)!.list);
    expect(cards.length).toBe(10);
    const c = cards[0]!;
    expect(c).toMatchObject({ key: "a2979237955", type: "a", tralbumId: 2979237955, bandId: 959793951, featuredTrackId: 4065022139, title: "Chestnut People Volume 2", artist: "Chestnut People", artId: 1508908684, itemUrl: "https://naffrecordings.bandcamp.com/album/chestnut-people-volume-2", storyType: "wl", fanId: 0, supportersFromLine: 55, purchasableAttr: true, ownedAttr: false });
    expect(c.art!.classList.contains("collection-item-art-container")).toBe(true);
    expect(c.playAnchor.classList.contains("track_play_auxiliary")).toBe(true);
    expect(c.details.classList.contains("item-details-container")).toBe(true);
    expect(c.tagline!.classList.contains("collection-item-fav-track")).toBe(true);
    expect(c.actions!.classList.contains("collection-item-actions")).toBe(true);
    expect(c.alsoLink!.classList.contains("also-link")).toBe(true);
    expect(c.collectList).toBeNull();
    expect(cards[1]!.type).toBe("t"); expect(cards[1]!.key).toMatch(/^t/);
    expect(cards[2]!.purchasableAttr).toBe(false);
    expect(cards[3]!.ownedAttr).toBe(true);
    expect(cards[9]!.supportersFromLine).toBe(1);
    const noLine = cards.find((x) => !x.alsoLink)!;
    expect(noLine.supportersFromLine).toBeNull();
  });
  it("skips a card without a details block or an actions row, and a bes- row", () => {
    const doc = page();
    const list = activeGrid(findFanContainer(doc)!)!.list;
    list.querySelector("li.collection-item-container .item-details-container")!.remove();
    const bes = doc.createElement("li"); bes.className = "bes-something collection-item-container"; list.append(bes);
    expect(gridCards(list).length).toBe(9);
  });
});

describe("artistUrl (005 AC-2, SEC-1)", () => {
  it("is the item link's origin on bandcamp.com, else the hinted subdomain, else nothing; never a custom domain or an odd scheme", () => {
    const doc = page();
    const cards = gridCards(activeGrid(findFanContainer(doc)!)!.list);
    expect(artistUrl(cards[0]!, "band51")).toBe("https://naffrecordings.bandcamp.com");
    const bare = { ...cards[0]!, itemUrl: null };
    expect(artistUrl(bare, "band51")).toBe("https://band51.bandcamp.com");
    expect(artistUrl(bare, undefined)).toBeNull();
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "http://x.bandcamp.com/album/y", "https://evil.example/album/y", "https://bandcamp.com.evil.example/album/y", "https://custom-domain.example/album/y"]) expect(artistUrl({ ...cards[0]!, itemUrl: bad }, undefined), bad).toBeNull();
    for (const bad of ["Band Name", "band.evil", "<b>", ""]) expect(artistUrl(bare, bad), bad).toBeNull();
  });
});

describe("treatCard, pressCollectors, interceptGridPlay (005 AC-2, AC-4, AC-6, AC-13)", () => {
  it("shows the actions row and hides the tagline, the collections line and the artist line with inline styles, and takes them all back", () => {
    const doc = page();
    const c = gridCards(activeGrid(findFanContainer(doc)!)!.list)[0]!;
    treatCard(c, true);
    expect(c.actions!.style.visibility).toBe("visible");
    expect(c.tagline!.style.display).toBe("none");
    expect(c.collectedByHeader!.style.display).toBe("none");
    expect(c.artistLine!.style.display).toBe("none");
    expect(c.li.className).not.toMatch(/\bactive\b|\bplaying\b/);
    treatCard(c, false);
    expect(c.actions!.getAttribute("style") ?? "").toBe("");
    expect(c.tagline!.getAttribute("style") ?? "").toBe("");
    expect(c.collectedByHeader!.getAttribute("style") ?? "").toBe("");
    expect(c.artistLine!.getAttribute("style") ?? "").toBe("");
    expect(c.tagline!.isConnected).toBe(true);
  });
  it("restores whatever inline value an element had before treatCard touched it, rather than blindly removing the property (005 review)", () => {
    const doc = page();
    const c = gridCards(activeGrid(findFanContainer(doc)!)!.list)[0]!;
    c.collectedByHeader!.setAttribute("style", "display: none");
    treatCard(c, true);
    expect(c.collectedByHeader!.style.display).toBe("none");
    treatCard(c, false);
    expect(c.collectedByHeader!.style.display).toBe("none");
    expect(c.collectedByHeader!.getAttribute("style")).toBeTruthy();
    // An element with no prior style attribute ends with none at all, not an empty one.
    expect(c.tagline!.getAttribute("style")).toBeNull();
  });
  it("pressCollectors forwards a click to Bandcamp's own link", () => {
    const doc = page();
    const c = gridCards(activeGrid(findFanContainer(doc)!)!.list)[0]!;
    const seen = vi.fn();
    c.alsoLink!.addEventListener("click", seen);
    expect(pressCollectors(c)).toBe(true);
    expect(seen).toHaveBeenCalledTimes(1);
  });
  it("takes a trusted click on the art anchor before Bandcamp, hands over the card, ignores untrusted and other clicks, and gives the anchor back", () => {
    const doc = page();
    const root = findFanContainer(doc)!;
    const c = gridCards(activeGrid(root)!.list)[0]!;
    const bandcamp = vi.fn(); c.playAnchor.addEventListener("click", bandcamp);
    const onPlay = vi.fn();
    let trusted = true;
    const remove = interceptGridPlay(root, onPlay, { trusted: () => trusted });
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
    c.playAnchor.querySelector(".item_link_play")!.dispatchEvent(ev);
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onPlay.mock.calls[0]![0].key).toBe(c.key);
    expect(ev.defaultPrevented).toBe(true);
    expect(bandcamp).not.toHaveBeenCalled();
    trusted = false;
    c.playAnchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(bandcamp).toHaveBeenCalledTimes(1);
    trusted = true;
    for (const sel of [".collection-title-details a.item-link", ".collection-item-actions .buy-now a", ".collected-by a.also-link"]) {
      const el = c.li.querySelector<HTMLElement>(sel)!;
      const e2 = new MouseEvent("click", { bubbles: true, cancelable: true });
      el.dispatchEvent(e2);
      expect(e2.defaultPrevented, sel).toBe(false);
    }
    expect(onPlay).toHaveBeenCalledTimes(1);
    remove();
    c.playAnchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(bandcamp).toHaveBeenCalledTimes(2);
  });
  it("opts.within: a click outside the treated list goes on to Bandcamp, one inside it is taken (005 review)", () => {
    const doc = page();
    const root = findFanContainer(doc)!;
    const activeList = activeGrid(root)!.list;
    const activeCard = gridCards(activeList)[0]!;
    const hiddenLi = doc.querySelector<HTMLElement>("#hidden-items li.collection-item-container")!;
    const hiddenPlayAnchor = hiddenLi.querySelector<HTMLElement>("a.track_play_auxiliary")!;
    const bandcampHidden = vi.fn(); hiddenPlayAnchor.addEventListener("click", bandcampHidden);
    const onPlay = vi.fn();
    const remove = interceptGridPlay(root, onPlay, { trusted: () => true, within: () => activeList });
    hiddenPlayAnchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(onPlay).not.toHaveBeenCalled();
    expect(bandcampHidden).toHaveBeenCalledTimes(1);
    activeCard.playAnchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onPlay.mock.calls[0]![0].key).toBe(activeCard.key);
    remove();
  });

describe("treatCard positions the art and collectorsOpen reads Bandcamp's list (usability run 1, 2026-09-09)", () => {
  it("gives a static art container position: relative while treated (the cover's containing block is the art, not the card), and restores it after", () => {
    document.body.innerHTML = fx("wishlist.html");
    const card = gridCards(activeGrid(findFanContainer(document)!)!.list)[0]!;
    expect(card.art).not.toBeNull();
    treatCard(card, true);
    expect(card.art!.style.position).toBe("relative");
    treatCard(card, false);
    expect(card.art!.getAttribute("style") ?? "").toBe("");
  });
  it("collectorsOpen is false while Bandcamp's details block is display:none and true once it is shown", () => {
    document.body.innerHTML = fx("wishlist.html");
    const card = gridCards(activeGrid(findFanContainer(document)!)!.list)[0]!;
    const deets = card.li.querySelector<HTMLElement>(".collected-by .deets");
    expect(deets).not.toBeNull();
    deets!.style.display = "none";
    expect(collectorsOpen(card)).toBe(false);
    deets!.style.display = "block";
    expect(collectorsOpen(card)).toBe(true);
  });
});

describe("the collection tab's cards (2026-09-09: they keep their details in .collection-item-details-container)", () => {
  const toCollection = () => {
    document.body.innerHTML = fx("wishlist.html");
    const container = findFanContainer(document)!;
    for (const li of container.querySelectorAll("#grid-tabs li")) li.classList.toggle("active", li.getAttribute("data-tab") === "collection");
    container.querySelector("#wishlist-grid")!.classList.remove("active");
    container.querySelector("#collection-grid")!.classList.add("active");
    return container;
  };
  it("a collection card is a GridCard: its details block is the collection one, the tagline is found inside it, the hidden-items card is not in the list", () => {
    const container = toCollection();
    const grid = activeGrid(container)!;
    expect(grid.tab).toBe("collection");
    const cards = gridCards(grid.list);
    expect(cards.map((c) => c.key)).toEqual(["t8800000001"]);
    expect(cards[0]!.details.classList.contains("collection-item-details-container")).toBe(true);
    expect(cards[0]!.tagline?.classList.contains("collection-item-fav-track")).toBe(true);
    expect(cards[0]!.actions).not.toBeNull();
    expect(cards[0]!.collectedByHeader).not.toBeNull();
  });
  it("extrasAnchor is the tagline itself when it is a direct child of the details, and the details' child that holds it when it is nested", () => {
    const container = toCollection();
    const col = gridCards(activeGrid(container)!.list)[0]!;
    const anchor = extrasAnchor(col)!;
    expect(anchor.parentElement).toBe(col.details);
    expect(anchor.tagName).toBe("SPAN");
    expect(anchor.contains(col.tagline!)).toBe(true);
    document.body.innerHTML = fx("wishlist.html");
    const wl = gridCards(activeGrid(findFanContainer(document)!)!.list)[0]!;
    expect(extrasAnchor(wl)).toBe(wl.tagline);
  });
});

describe("the card's title (2026-09-09)", () => {
  it("comes from the card's own data-title, so a note nested in the title element (\"(gift given)\") is not part of it", () => {
    document.body.innerHTML = fx("wishlist.html");
    const list = activeGrid(findFanContainer(document)!)!.list;
    const li = list.querySelector<HTMLElement>("li.collection-item-container")!;
    const titleEl = li.querySelector(".collection-title-details .collection-item-title")!;
    const note = document.createElement("span"); note.textContent = " (gift given)"; titleEl.append(note);
    const card = gridCards(list)[0]!;
    expect(card.title).toBe(li.dataset.title);
    expect(card.title).not.toContain("gift given");
    li.removeAttribute("data-title");
    expect(gridCards(list)[0]!.title).toContain("gift given"); // without the attribute the element's text is all there is
  });
});
});

describe("another fan's page, seen as a visitor (013 H1)", () => {
  const visitor = () => page(fx("fan-visitor.html"), "https://bandcamp.com/fan");
  it("projects the page with its date-valued purchases, the viewer's own lookup and the collection count, keyed by the viewer", () => {
    const d = readFanPageData(visitor())!;
    expect(d).not.toBeNull();
    expect(d.fanId).toBe(1);
    expect(d.pageFanId).toBe(1000001);
    expect(d.ownPage).toBe(false);
    expect(d.items.size).toBe(6);
    expect(Array.from(d.items.values()).every((x) => !x.owned)).toBe(true);
    expect(d.viewerOwned.size).toBe(1);
    const second = Array.from(d.items.keys())[1]!;
    expect(d.viewerOwned.has(second)).toBe(true);
    expect(d.collectionCount).toBe(165);
    expect(d.counts.collection).toBe(165);
  });
  it("the collection count falls back to collection_count, and is absent when neither is an integer", () => {
    const blob = JSON.parse(visitor().querySelector("#pagedata")!.getAttribute("data-blob")!);
    delete blob.collection_data.item_count;
    expect(readFanPageData(page(fx("wishlist.html"), "https://bandcamp.com/fan", JSON.stringify(blob)))!.collectionCount).toBe(165);
    blob.collection_count = "lots";
    expect(readFanPageData(page(fx("wishlist.html"), "https://bandcamp.com/fan", JSON.stringify(blob)))!.collectionCount).toBeUndefined();
  });
  it("finds the collection tab's wrapper, hides Bandcamp's grid and its pager with one inline style, and gives the exact style back", () => {
    const doc = visitor();
    const container = findFanContainer(doc)!;
    expect(isOwnPage(container)).toBe(false);
    const parts = collectionWrapper(container)!;
    expect(parts.grid.id).toBe("collection-grid");
    expect(parts.items.id).toBe("collection-items");
    expect(parts.inner.contains(parts.items)).toBe(true);
    expect(parts.items.querySelector("button.show-more")).not.toBeNull();
    const before = parts.items.getAttribute("style");
    hideHostCollection(parts, true);
    expect(parts.items.style.display).toBe("none");
    hideHostCollection(parts, false);
    expect(parts.items.getAttribute("style")).toBe(before);
    expect(isCollectionSearchActive(container)).toBe(false);
    expect(isPrivateGrid(container)).toBe(false);
  });
  it("a search grid made active and a grid marked private are read as such; nothing else is", () => {
    const doc = visitor();
    const container = findFanContainer(doc)!;
    container.querySelector("#collection-search-grid")!.classList.add("active");
    expect(isCollectionSearchActive(container)).toBe(true);
    container.querySelector("#collection-items ol.collection-grid")!.setAttribute("data-isprivate", "true");
    expect(isPrivateGrid(container)).toBe(true);
  });
  it("the visitor's cards are GridCards on the collection tab", () => {
    const doc = visitor();
    const g = activeGrid(findFanContainer(doc)!)!;
    expect(g.tab).toBe("collection");
    expect(gridCards(g.list).length).toBe(6);
  });
});

describe("026 C3: the wishlist tab's wrapper", () => {
  it("on the person's own wishlist: Bandcamp's grid block, its pager when there is one, and a mount place inside #grids, before the wishlist's grid, outside the sticky tab block and clear of the wishlist's controls", () => {
    const container = findFanContainer(page())!;
    const parts = wishlistWrapper(container)!;
    expect(parts.grid.id).toBe("wishlist-grid");
    expect(parts.items.id).toBe("wishlist-items-container");
    expect(parts.items.querySelector(":scope > ol.collection-grid[data-iswish='true']")).not.toBeNull();
    expect(parts.pager).toBeNull();                                                   // ten of ten loaded in the capture: no "view all"
    expect(firstHostCardLink(parts)).not.toBeNull();                                  // where focus lands when Bandcamp's grid comes back
    expect(parts.inner.id).toBe("grids"); expect(parts.before).toBe(parts.grid);
    expect(parts.grid.parentElement).toBe(parts.inner);
    // Where Bandpass's row goes: a child of #grids just before the wishlist's grid.
    const host = container.ownerDocument.createElement("div");
    parts.inner.insertBefore(host, parts.before!);
    expect(host.nextElementSibling).toBe(parts.grid);
    expect(host.closest("#grid-tabs-sticky")).toBeNull(); expect(host.closest("#wishlist-controls")).toBeNull(); expect(host.closest("#wishlist-grid")).toBeNull();
    // A wishlist longer than loaded has Bandcamp's "view all" in the block: found, and hidden with it.
    const more = container.ownerDocument.createElement("button"); more.className = "show-more g-button";
    parts.items.querySelector(".expand-container")!.prepend(more);
    expect(wishlistWrapper(container)!.pager).toBe(more);
  });
  it("on another fan's wishlist the block has another id and is found by its shape; hiding and giving back restores every inline style, the pager's too when Bandcamp lifts it out", () => {
    const container = findFanContainer(page(fx("wishlist-not-mine.html")))!;
    const parts = wishlistWrapper(container)!;
    expect(parts.grid.id).toBe("wishlist-grid");
    expect(parts.items.parentElement).toBe(parts.grid); expect(parts.items.querySelector("#wishlist-items > ol.collection-grid")).not.toBeNull();
    expect(parts.inner).toBe(parts.grid.parentElement);
    // The live capture nests the list one div deeper than the fixture: the same block is found. The capture is a logged-in page,
    // kept out of the public copy, so this part runs only where it is.
    const capture = path.resolve(process.cwd(), "research/wishlist/capture/wishlist-dom.html");
    if (existsSync(capture)) {
      const captured = wishlistWrapper(findFanContainer(page(readFileSync(capture, "utf8").replace(/<script\b[\s\S]*?<\/script>|<link\b[^>]*>/gi, "")))!)!;
      expect(captured.items.id).toBe("wishlist-items-container"); expect(captured.inner.id).toBe("grids");
      expect(captured.items.querySelector("#wishlist-items > ol.collection-grid")).not.toBeNull();
    }
    parts.items.setAttribute("style", "opacity: 0.9;");
    const pager = container.ownerDocument.createElement("button"); pager.className = "show-more"; pager.setAttribute("style", "color: red;");
    parts.grid.append(pager);
    const lifted = wishlistWrapper(container)!;
    hideHostCollection(lifted, true);
    expect(lifted.items.style.display).toBe("none"); expect(pager.style.display).toBe("none");
    hideHostCollection(lifted, false);
    expect(lifted.items.getAttribute("style")).toBe("opacity: 0.9;"); expect(pager.getAttribute("style")).toBe("color: red;");
  });
  it("no wrapper where the shape is not there: no wishlist grid, a grid with no list, or a grid that sits inside the sticky block", () => {
    const doc = page();
    const container = findFanContainer(doc)!;
    const grid = container.querySelector<HTMLElement>("#wishlist-grid")!;
    container.querySelector("#grid-tabs-sticky")!.append(grid);
    expect(wishlistWrapper(container)).toBeNull();
    const again = findFanContainer(page())!;
    again.querySelector("#wishlist-grid ol.collection-grid")!.remove();
    expect(wishlistWrapper(again)).toBeNull();
    const none = findFanContainer(page())!;
    none.querySelector("#wishlist-grid")!.remove();
    expect(wishlistWrapper(none)).toBeNull();
  });
  it("host-page review 8: wishlist_data.hidden true is a wishlist that cannot be read; the list the captures hold there is not that", () => {
    const blob = JSON.parse(pagedata);
    expect(readFanPageData(page(fx("wishlist.html"), undefined, JSON.stringify(blob)))!.wishlistHidden).toBeUndefined();   // [] in the capture
    blob.wishlist_data.hidden = true;
    expect(readFanPageData(page(fx("wishlist.html"), undefined, JSON.stringify(blob)))!.wishlistHidden).toBe(true);
    blob.wishlist_data.hidden = "true";
    expect(readFanPageData(page(fx("wishlist.html"), undefined, JSON.stringify(blob)))!.wishlistHidden).toBeUndefined();
  });
  it("Bandcamp's own wishlist search is read from its results grid being the active one", () => {
    const container = findFanContainer(page())!;
    expect(isWishlistSearchActive(container)).toBe(false);
    container.querySelector("#wishlist-search-grid")!.classList.add("active");
    expect(isWishlistSearchActive(container)).toBe(true);
  });
});

describe("013 review fixes in the adapter", () => {
  const visitor = () => page(fx("fan-visitor.html"), "https://bandcamp.com/fan");
  it("hides a pager Bandcamp has lifted out of the grid's block too, and gives it back", () => {
    const doc = visitor();
    const container = findFanContainer(doc)!;
    const pager = container.querySelector<HTMLElement>("button.show-more")!;
    container.querySelector("#collection-grid")!.append(pager);
    const parts = collectionWrapper(container)!;
    expect(parts.pager).toBe(pager);
    hideHostCollection(parts, true);
    expect(pager.style.display).toBe("none");
    hideHostCollection(parts, false);
    expect(pager.getAttribute("style")).toBeNull();
  });
  it("measures Bandcamp's own grid width, zero when it is not laid out", () => {
    const parts = collectionWrapper(findFanContainer(visitor())!)!;
    const ol = parts.items.querySelector("ol.collection-grid")!;
    (ol as HTMLElement).getBoundingClientRect = () => ({ width: 1256 }) as DOMRect;
    expect(hostGridWidth(parts)).toBe(1256);
    (ol as HTMLElement).getBoundingClientRect = () => ({ width: 0 }) as DOMRect;
    expect(hostGridWidth(parts)).toBe(0);
  });
  it("names the first card's link for focus, and the fan's slug from the page's path", () => {
    const parts = collectionWrapper(findFanContainer(visitor())!)!;
    expect(firstHostCardLink(parts)?.closest("li.collection-item-container")).not.toBeNull();
    expect(fanSlug(new URL("https://bandcamp.com/fan_one/wishlist"))).toBe("fan_one");
    expect(fanSlug(new URL("https://bandcamp.com/"))).toBeUndefined();
  });
  it("the viewer's lookup counts only for items on the page", () => {
    const doc = visitor();
    const el = doc.querySelector("#pagedata")!;
    const blob = JSON.parse(el.getAttribute("data-blob")!);
    blob.current_fan.item_lookup["4242"] = { item_type: "a", purchased: true };
    el.setAttribute("data-blob", JSON.stringify(blob));
    const d = readFanPageData(doc)!;
    expect(d.viewerOwned.has("a4242")).toBe(false);
    expect(d.viewerOwned.size).toBe(1);
  });
});
