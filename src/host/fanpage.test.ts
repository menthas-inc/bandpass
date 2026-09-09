import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { Window } from "happy-dom";
import { activeGrid, activeGridWidth, artistUrl, findFanContainer, gridCards, interceptGridPlay, isFanPageUrl, isOwnPage, observeGrids, pressCollectors, readFanPageData, toolbarAnchor, treatCard, collectorsOpen, extrasAnchor } from "./fanpage";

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
  it("is null when the page is not the person's, when the blob is missing, or when it has moved", () => {
    const other = JSON.parse(pagedata); other.fan_data.is_own_page = false;
    expect(readFanPageData(page(fx("wishlist.html"), undefined, JSON.stringify(other)))).toBeNull();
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

describe("toolbarAnchor, activeGridWidth (005 review)", () => {
  it("anchors inside #grids immediately before the first div.grid, and never inside #grid-tabs-sticky", () => {
    const doc = page();
    const root = findFanContainer(doc)!;
    const anchor = toolbarAnchor(root)!;
    expect(anchor).not.toBeNull();
    expect(anchor.parent.id).toBe("grids");
    expect((anchor.before as HTMLElement).id).toBe("collection-grid");
    const sticky = root.querySelector("#grid-tabs-sticky")!;
    expect(sticky.contains(anchor.parent)).toBe(false);
    expect(sticky.contains(anchor.before!)).toBe(false);
  });
  it("falls back to before the first div.grid when #grids is absent, and is null with no div.grid at all", () => {
    const doc = page();
    const root = findFanContainer(doc)!;
    const grids = root.querySelector("#grids")!;
    grids.replaceWith(...Array.from(grids.childNodes));
    const anchor = toolbarAnchor(root)!;
    expect((anchor.before as HTMLElement).id).toBe("collection-grid");
    expect(anchor.parent).toBe(root);
    for (const grid of Array.from(root.querySelectorAll("div.grid"))) grid.remove();
    expect(toolbarAnchor(root)).toBeNull();
  });
  it("activeGridWidth reads the active grid's list width, 0 when it cannot measure", () => {
    const doc = page();
    const root = findFanContainer(doc)!;
    const list = root.querySelector<HTMLElement>("#wishlist-items-container > ol.collection-grid")!;
    list.getBoundingClientRect = () => ({ width: 640, left: 0, top: 0, right: 640, bottom: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    expect(activeGridWidth(root)).toBe(640);
    list.getBoundingClientRect = () => ({ width: 0, left: 0, top: 0, right: 0, bottom: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    expect(activeGridWidth(root)).toBe(0);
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
