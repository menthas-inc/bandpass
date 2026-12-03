// 005 D2: per-card wishlist/collection treatment. Pattern mirrors
// src/marks/artMarks.test.ts (a stubbed IntersectionObserver, foreign-host cleanup)
// and src/wishlist/enrichment.test.ts (a minimal GridCard builder). `near` is
// injected here so mount/unmount transitions are driven directly, as the interface
// allows.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GridCard } from "../host/fanpage";
import { ART_HOST_SELECTOR, EXTRAS_HOST_SELECTOR, cardShadow, startCards, type CardsDeps, type CardView } from "./cards";

let seq = 0;
function makeCard(): GridCard {
  const li = document.createElement("li");
  li.className = "collection-item-container";
  const art = document.createElement("div");
  art.className = "collection-item-art-container";
  const details = document.createElement("div");
  details.className = "item-details-container";
  const tagline = document.createElement("div");
  tagline.className = "collection-item-fav-track";
  tagline.textContent = "Featured";
  const actions = document.createElement("div");
  actions.className = "collection-item-actions";
  const collectedByHeader = document.createElement("div");
  collectedByHeader.className = "collected-by-header";
  details.append(tagline, actions, collectedByHeader);
  li.append(art, details);
  document.body.append(li);
  const id = ++seq;
  const playAnchor = document.createElement("a");
  return {
    li, key: `a${id}`, type: "a", tralbumId: id, bandId: 1, art,
    storyType: "wl", fanId: 0, fanName: "", fanImage: null, supportedBy: null, supportedByHeader: null,
    playButton: null, featuredTrackId: 0, collect: actions, collectList: null, itemUrl: null,
    title: "", artist: "", artId: 0,
    playAnchor, details, tagline, actions, collectedByHeader, alsoLink: null,
    purchasableAttr: true, ownedAttr: false, supportersFromLine: null,
  };
}

const view = (over: Partial<CardView> = {}): CardView => ({
  tracks: [{ id: 1, n: 1, title: "One", duration: 90 }],
  trackCount: 1, loading: false, status: "loaded", cartState: "idle", trackStates: {},
  supporters: 5, artist: "Band", artistUrl: "https://band.bandcamp.com", albumTitle: "LP",
  ...over,
});

describe("startCards (005 D2)", () => {
  let deps: CardsDeps & { onPlayTrack: ReturnType<typeof vi.fn<CardsDeps["onPlayTrack"]>>; onBuyTrack: ReturnType<typeof vi.fn<CardsDeps["onBuyTrack"]>>; onAddToCart: ReturnType<typeof vi.fn<CardsDeps["onAddToCart"]>>; onCover: ReturnType<typeof vi.fn<CardsDeps["onCover"]>>; onChip: ReturnType<typeof vi.fn<CardsDeps["onChip"]>> };
  let cardList: GridCard[];
  let states: Map<HTMLElement, "near" | "far" | "gone">;
  let viewFor: Map<string, CardView>;

  beforeEach(() => {
    seq = 0;
    document.body.innerHTML = "";
    cardList = [];
    states = new Map();
    viewFor = new Map();
    deps = {
      doc: document,
      container: document.body,
      cards: () => cardList,
      view: (c) => viewFor.get(c.key) ?? view(),
      near: (li) => states.get(li) ?? "near",
      trusted: () => true,
      onPlayTrack: vi.fn<CardsDeps["onPlayTrack"]>(),
      onBuyTrack: vi.fn<CardsDeps["onBuyTrack"]>(),
      onAddToCart: vi.fn<CardsDeps["onAddToCart"]>(),
      onCover: vi.fn<CardsDeps["onCover"]>(),
      onChip: vi.fn<CardsDeps["onChip"]>(),
    };
  });
  afterEach(() => { document.body.innerHTML = ""; });

  it("mounts the extras host before the tagline and the art host on the art with the three inline styles set", () => {
    const card = makeCard();
    cardList = [card];
    const h = startCards(deps);
    h.scan();
    const extras = card.details.querySelector<HTMLElement>(EXTRAS_HOST_SELECTOR)!;
    expect(extras).not.toBeNull();
    expect(extras.nextElementSibling).toBe(card.tagline);
    expect(extras.shadowRoot!.textContent).toContain("Band");
    const art = card.art!.querySelector<HTMLElement>(ART_HOST_SELECTOR)!;
    expect(art).not.toBeNull();
    expect(art.style.position).toBe("absolute");
    expect(art.style.inset).toBe("0px");
    expect(art.style.zIndex).toBe("2");
    expect(art.style.pointerEvents).toBe("none");
    expect(card.actions!.style.visibility).toBe("visible");
    expect(card.tagline!.style.display).toBe("none");
    h.stop();
  });

  it("mounts extras as the first child of details when there is no tagline", () => {
    const card = makeCard();
    card.tagline!.remove();
    (card as { tagline: HTMLElement | null }).tagline = null;
    cardList = [card];
    const h = startCards(deps);
    h.scan();
    const extras = card.details.querySelector<HTMLElement>(EXTRAS_HOST_SELECTOR)!;
    expect(card.details.firstElementChild).toBe(extras);
    h.stop();
  });

  it("re-renders in place on refresh without remounting", () => {
    const card = makeCard();
    cardList = [card];
    viewFor.set(card.key, view({ artist: "Band" }));
    const h = startCards(deps);
    h.scan();
    const extrasBefore = card.details.querySelector(EXTRAS_HOST_SELECTOR);
    viewFor.set(card.key, view({ artist: "Other Band" }));
    h.refresh(card);
    const extrasAfter = card.details.querySelector(EXTRAS_HOST_SELECTOR);
    expect(extrasAfter).toBe(extrasBefore);
    expect(extrasAfter!.shadowRoot!.textContent).toContain("Other Band");
    h.stop();
  });

  it("unmounts a far card and removes its inline styles", () => {
    const card = makeCard();
    cardList = [card];
    const h = startCards(deps);
    h.scan();
    expect(h.mountedCount()).toBe(1);
    states.set(card.li, "far");
    h.scan();
    expect(h.mountedCount()).toBe(0);
    expect(card.details.querySelector(EXTRAS_HOST_SELECTOR)).toBeNull();
    expect(card.art!.querySelector(ART_HOST_SELECTOR)).toBeNull();
    expect(card.actions!.getAttribute("style")).toBeNull();
    expect(card.tagline!.getAttribute("style")).toBeNull();
    h.stop();
  });

  it("cleans up a removed li on the next scan", () => {
    const card = makeCard();
    cardList = [card];
    const h = startCards(deps);
    h.scan();
    expect(h.mountedCount()).toBe(1);
    card.li.remove();
    cardList = [];
    h.scan();
    expect(h.mountedCount()).toBe(0);
    h.stop();
  });

  it("the chip is a button that calls onChip", () => {
    const card = makeCard();
    cardList = [card];
    const h = startCards(deps);
    h.scan();
    const art = card.art!.querySelector<HTMLElement>(ART_HOST_SELECTOR)!;
    const btn = art.shadowRoot!.querySelector<HTMLButtonElement>("button")!;
    expect(btn.getAttribute("aria-label")).toBe("5 supporters, show collectors");
    btn.click();
    expect(deps.onChip).toHaveBeenCalledWith(card);
    h.stop();
  });

  it("013: a chip with nothing to open is no button; with followed buyers it counts them inside it and names both for assistive technology", () => {
    const card = makeCard();
    cardList = [card];
    viewFor.set(card.key, view({ supporters: 55, chipInert: true, following: 3 }));
    const h = startCards(deps);
    h.scan();
    const art = card.art!.querySelector<HTMLElement>(ART_HOST_SELECTOR)!.shadowRoot!;
    expect(art.querySelector("button")).toBeNull();
    const chip = art.querySelector<HTMLElement>('[role="img"]')!;
    expect(chip.getAttribute("aria-label")).toBe("55 supporters, 3 you follow");
    // Compact on the 210 px art so the heard chip and the count both stay readable (live pass): the count, then the followed slice, no plus.
    expect(chip.textContent).toMatch(/^.*55\s*·\s*3 you follow$/);
    expect(chip.textContent).not.toContain("supporters");
    expect(chip.textContent).not.toContain("+");
    // The corner no longer takes the art's presses once the chip is no button (UX review).
    expect((chip.parentElement as HTMLElement).style.pointerEvents).toBe("none");
    viewFor.set(card.key, view({ supporters: 1200, chipInert: true, following: 0 }));
    h.refresh();
    expect(art.querySelector('[role="img"]')!.getAttribute("aria-label")).toBe("1,200 supporters");
    h.stop();
  });
  it("the cover appears only with view.cover", () => {
    const card = makeCard();
    cardList = [card];
    viewFor.set(card.key, view({ cover: null }));
    const h = startCards(deps);
    h.scan();
    let art = card.art!.querySelector<HTMLElement>(ART_HOST_SELECTOR)!;
    expect(art.shadowRoot!.querySelector("[aria-label='Pause'],[aria-label='Play']")).toBeNull();
    viewFor.set(card.key, view({ cover: { playing: true } }));
    h.refresh(card);
    art = card.art!.querySelector<HTMLElement>(ART_HOST_SELECTOR)!;
    const cover = art.shadowRoot!.querySelector<HTMLButtonElement>("[aria-label='Pause']")!;
    expect(cover).not.toBeNull();
    cover.click();
    expect(deps.onCover).toHaveBeenCalledWith(card);
    h.stop();
  });

  it("clicking a track row calls onPlayTrack with the id", () => {
    const card = makeCard();
    cardList = [card];
    viewFor.set(card.key, view({ tracks: [{ id: 42, n: 1, title: "Song", duration: 61 }] }));
    const h = startCards(deps);
    h.scan();
    const extras = card.details.querySelector<HTMLElement>(EXTRAS_HOST_SELECTOR)!;
    const row = extras.shadowRoot!.querySelector<HTMLButtonElement>("button[aria-label^='1. Song']")!;
    row.click();
    expect(deps.onPlayTrack).toHaveBeenCalledWith(card, 42);
    h.stop();
  });

  it("zero cards mounts nothing", () => {
    cardList = [];
    const h = startCards(deps);
    h.scan();
    expect(h.mountedCount()).toBe(0);
    expect(document.querySelectorAll(`${EXTRAS_HOST_SELECTOR}, ${ART_HOST_SELECTOR}`).length).toBe(0);
    h.stop();
  });

  it("the capped and failed notes render", () => {
    const card = makeCard();
    cardList = [card];
    viewFor.set(card.key, view({ status: "capped", loading: false }));
    const h = startCards(deps);
    h.scan();
    let extras = card.details.querySelector<HTMLElement>(EXTRAS_HOST_SELECTOR)!;
    expect(extras.shadowRoot!.textContent).toContain("Tracks load when played");
    viewFor.set(card.key, view({ status: "failed", loading: false }));
    h.refresh(card);
    extras = card.details.querySelector<HTMLElement>(EXTRAS_HOST_SELECTOR)!;
    expect(extras.shadowRoot!.textContent).toContain("Could not load the tracks");
    h.stop();
  });

  it("stop leaves no [data-bandpass] and no style attribute on the tagline, actions or collected header", () => {
    const card = makeCard();
    cardList = [card];
    const h = startCards(deps);
    h.scan();
    h.stop();
    expect(document.querySelectorAll(`${EXTRAS_HOST_SELECTOR}, ${ART_HOST_SELECTOR}`).length).toBe(0);
    expect(card.tagline!.getAttribute("style")).toBeNull();
    expect(card.actions!.getAttribute("style")).toBeNull();
    expect(card.collectedByHeader!.getAttribute("style")).toBeNull();
  });

  it("removes a foreign host bearing our attribute that we did not mount", () => {
    const stray = document.createElement("div");
    stray.setAttribute("data-bandpass", "wl-extras");
    document.body.append(stray);
    cardList = [];
    const h = startCards(deps);
    h.scan();
    expect(document.body.contains(stray)).toBe(false);
    h.stop();
  });

  it("with the default tracker, a card the observer later reports near mounts on its own, without another scan from the caller", async () => {
    const callbacks: Array<(e: unknown[]) => void> = [];
    vi.stubGlobal("IntersectionObserver", class { cb: (e: unknown[]) => void; constructor(cb: (e: unknown[]) => void) { this.cb = cb; callbacks.push(cb); } observe() {} unobserve() {} disconnect() {} });
    try {
      const card = makeCard(); cardList = [card];
      const { near: _near, ...rest } = deps; void _near;
      const h = startCards(rest);
      h.scan();
      expect(h.mountedCount()).toBe(0);
      for (const cb of callbacks) cb([{ target: card.li, isIntersecting: true }]);
      await new Promise((r) => setTimeout(r, 0));
      expect(h.mountedCount()).toBe(1);
      h.stop();
    } finally { vi.unstubAllGlobals(); }
  });

  it("by default only a trusted click reaches the cart, buy, cover and chip handlers: a synthetic click from the page does nothing (review 2026-09-09)", () => {
    const card = makeCard(); cardList = [card];
    viewFor.set(card.key, view({ price: 7, cartState: "idle", tracks: [{ id: 1, n: 1, title: "One", duration: 60, price: 1 }], trackStates: { 1: "idle" } }));
    const { trusted: _t, ...rest } = deps; void _t;
    const h = startCards(rest);
    h.scan();
    const sr = card.li.querySelector(EXTRAS_HOST_SELECTOR)!.shadowRoot!;
    const add = Array.from(sr.querySelectorAll("button")).find((b) => /Add to cart/.test(b.textContent ?? ""))!;
    add.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    expect(deps.onAddToCart).not.toHaveBeenCalled();
    const art = card.li.querySelector(ART_HOST_SELECTOR)!.shadowRoot!;
    for (const b of Array.from(art.querySelectorAll("button"))) b.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    expect(deps.onChip).not.toHaveBeenCalled();
    expect(deps.onCover).not.toHaveBeenCalled();
    h.stop();
  });

  it("treat and mountPoint hooks: a caller can place the extras and treat the card its own way (007 B1)", () => {
    const card = makeCard(); cardList = [card];
    const marker = document.createElement("div"); marker.className = "after-me"; card.details.prepend(marker);
    const treated: Array<[string, boolean]> = [];
    const h = startCards({ ...deps, treat: (c, on) => treated.push([c.key, on]), mountPoint: (c) => ({ parent: c.details, before: marker.nextSibling as Element | null }) });
    h.scan();
    const host = card.li.querySelector(EXTRAS_HOST_SELECTOR)!;
    expect(host.parentElement).toBe(card.details);
    expect(host.previousElementSibling).toBe(marker);
    expect(card.tagline!.style.display).toBe(""); // the default treatment did not run
    expect(treated).toEqual([[card.key, true]]);
    h.stop();
    expect(treated).toEqual([[card.key, true], [card.key, false]]);
  });

  it("the extras host stacks above a host overlay, and the view's palette and note reach the component (007 fixes)", () => {
    const card = makeCard(); cardList = [card];
    viewFor.set(card.key, view({ status: "loading", loading: true, note: "Paused · retrying in 5 min", palette: { ink: "rgb(255, 255, 255)", muted: "rgba(255, 255, 255, 0.72)", rule: "rgba(255, 255, 255, 0.22)", passband: "rgba(255, 255, 255, 0.12)", passbandSoft: "rgba(255, 255, 255, 0.06)" } }));
    const h = startCards(deps);
    h.scan();
    const host = card.li.querySelector<HTMLElement>(EXTRAS_HOST_SELECTOR)!;
    expect(host.style.position).toBe("relative");
    expect(parseInt(host.style.zIndex, 10)).toBeGreaterThanOrEqual(2);
    expect(host.shadowRoot!.textContent).toContain("Paused · retrying in 5 min");
    const link = host.shadowRoot!.querySelector("a") as HTMLAnchorElement;
    expect(link.style.color).toBe("rgb(255, 255, 255)");
    h.stop();
  });

  // ---- 011 ----
  const artShadow = (card: GridCard) => cardShadow(card.art!.querySelector<HTMLElement>(ART_HOST_SELECTOR)!)!;
  const extrasShadow = (card: GridCard) => cardShadow(card.details.querySelector<HTMLElement>(EXTRAS_HOST_SELECTOR)!)!;

  it("027 AC-4: with Like this off (not connected, or Recommendations off) a card draws no More like this, and nothing else of it moves", () => {
    const a = makeCard(); cardList = [a];
    document.body.insertAdjacentHTML("afterbegin", `<menu-bar page-context="${JSON.stringify({ identity: { fanUsername: "fan" } }).replace(/"/g, "&quot;")}"></menu-bar>`);
    let on = true;
    const h = startCards({ ...deps, likeOn: () => on }); h.scan();
    const drawn = () => { const d = document.createElement("div"); d.innerHTML = extrasShadow(a).innerHTML; const link = d.querySelector("a[aria-label='More like LP']"); link?.remove(); return { link: link !== null, rest: d.innerHTML }; };
    const before = drawn(); expect(before.link).toBe(true);
    on = false; h.refresh();
    expect(drawn()).toEqual({ link: false, rest: before.rest });
    h.stop();
    // A wiring that says nothing about Like this draws none.
    const b = makeCard(); cardList = [b];
    const h2 = startCards(deps); h2.scan();
    expect(extrasShadow(b).querySelector("a[aria-label='More like LP']")).toBeNull();
    h2.stop();
  });
  it("2026-11-17: every card's extras carry More like this to the person's feed, seeded by the card; none when the feed is not known", () => {
    const a = makeCard(); cardList = [a];
    document.body.insertAdjacentHTML("afterbegin", `<menu-bar page-context="${JSON.stringify({ identity: { fanUsername: "fan" } }).replace(/"/g, "&quot;")}"></menu-bar>`);
    const h = startCards({ ...deps, likeOn: () => true }); h.scan();
    const link = extrasShadow(a).querySelector<HTMLAnchorElement>("a[aria-label='More like LP']")!;
    expect(link.target).toBe("_blank");
    expect(link.getAttribute("href")!.startsWith("https://bandcamp.com/fan/feed#bandpass-like=")).toBe(true);
    expect(decodeURIComponent(link.getAttribute("href")!.split("#bandpass-like=")[1]!)).toContain(`k=${a.key}&b=1`);
    document.querySelector("menu-bar")!.remove(); h.refresh();
    expect(extrasShadow(a).querySelector("a[aria-label='More like LP']")).toBeNull();
    h.stop();
  });
  it("011: a heard card carries the heard chip at the left of the art's top row; the supporters chip sits at the right; no chip when not heard", () => {
    const a = makeCard(); const b = makeCard();
    cardList = [a, b];
    viewFor.set(a.key, view({ heard: true })); viewFor.set(b.key, view({ heard: false }));
    const h = startCards(deps); h.scan();
    const chip = artShadow(a).querySelector<HTMLElement>("[role=img][aria-label='Heard']")!;
    expect(chip).not.toBeNull();
    const row = chip.parentElement!;
    expect(row.style.position).toBe("absolute"); expect(row.style.left).toBe("0px"); expect(row.style.top).toBe("0px");
    expect(row.firstElementChild).toBe(chip);
    const supporters = artShadow(a).querySelector<HTMLButtonElement>("button[aria-label^='5 supporters']")!;
    expect(supporters.style.right).toBe("0px");
    expect(artShadow(b).querySelector("[aria-label='Heard']")).toBeNull();
    viewFor.set(b.key, view({ heard: true })); h.refresh();
    expect(artShadow(b).querySelector("[aria-label='Heard']")).not.toBeNull();
    h.stop();
  });
  it("011: a card with a play label gets the art's play control, revealed on hover or focus within the card, pressing it plays through the trust gate; the cover replaces it while the card plays", () => {
    const card = makeCard(); cardList = [card];
    viewFor.set(card.key, view({ playLabel: "Play LP", supporters: null }));
    let trusted = true;
    const h = startCards({ ...deps, trusted: () => trusted }); h.scan();
    const btn = () => artShadow(card).querySelector<HTMLButtonElement>("button[aria-label='Play LP']");
    expect(btn()!.style.opacity).toBe("0");
    card.li.dispatchEvent(new MouseEvent("mouseenter"));
    expect(btn()!.style.opacity).toBe("1");
    card.li.dispatchEvent(new MouseEvent("mouseleave"));
    expect(btn()!.style.opacity).toBe("0");
    card.li.dispatchEvent(new FocusEvent("focusin"));
    expect(btn()!.style.opacity).toBe("1");
    btn()!.click();
    expect(deps.onCover).toHaveBeenCalledWith(card);
    trusted = false; btn()!.click();
    expect(deps.onCover).toHaveBeenCalledTimes(1);
    viewFor.set(card.key, view({ playLabel: "Play LP", supporters: null, cover: { playing: true } })); h.refresh();
    // The person, 2026-10-14: the control stays at the bottom left while the card plays and turns into pause; no centred cover.
    const pause = artShadow(card).querySelector<HTMLButtonElement>("button[aria-label='Pause']")!;
    expect(pause.style.left).toBe("0px"); expect(pause.style.bottom).toBe("0px");
    expect(artShadow(card).querySelectorAll("button").length).toBe(1);
    trusted = true; pause.click();
    expect(deps.onCover).toHaveBeenCalledTimes(2);
    h.stop();
    card.li.dispatchEvent(new MouseEvent("mouseenter")); // listeners gone with the card's hosts
  });
  it("011: closed roots on request, reachable only through the module's own accessor", () => {
    const card = makeCard(); cardList = [card];
    const h = startCards({ ...deps, closed: true }); h.scan();
    const host = card.art!.querySelector<HTMLElement>(ART_HOST_SELECTOR)!;
    expect(host.shadowRoot).toBeNull();
    expect(cardShadow(host)).toBeTruthy();
    expect(card.details.querySelector<HTMLElement>(EXTRAS_HOST_SELECTOR)!.shadowRoot).toBeNull();
    h.stop();
  });
  it("011: a narrow card draws the narrow list; an unstreamable track reaches the row as such", () => {
    const card = makeCard(); cardList = [card];
    viewFor.set(card.key, view({ tracks: [{ id: 1, n: 1, title: "One", duration: 90 }, { id: 2, n: 2, title: "Two", duration: 90, streamable: false }] }));
    const h = startCards({ ...deps, narrow: () => true }); h.scan();
    const root = extrasShadow(card);
    expect(root.querySelector<HTMLElement>("[role=group]")!.style.maxHeight).toBe("104px");
    expect(root.querySelector("button[aria-label=\"Two can't be played\"]")).not.toBeNull();
    h.stop();
  });
  it("011: the narrow check is measured once per mount, not on every repaint", () => {
    const card = makeCard(); cardList = [card];
    const narrow = vi.fn(() => true);
    const h = startCards({ ...deps, narrow }); h.scan();
    h.refresh(); h.refresh(); h.refresh(card);
    expect(narrow).toHaveBeenCalledTimes(1);
    h.stop();
  });
  it("011: the cover replaces a focused play control and follows the player (live pass: it stayed on Play)", async () => {
    const card = makeCard(); cardList = [card];
    viewFor.set(card.key, view({ playLabel: "Play LP", supporters: null, heard: true }));
    const h = startCards(deps); h.scan();
    const root = () => cardShadow(card.art!.querySelector<HTMLElement>(ART_HOST_SELECTOR)!)!;
    const play = root().querySelector<HTMLButtonElement>("button[aria-label='Play LP']")!;
    play.focus(); play.dispatchEvent(new FocusEvent("focus")); play.click();
    await new Promise((r) => setTimeout(r, 0));
    viewFor.set(card.key, view({ playLabel: "Play LP", supporters: null, heard: true, cover: { playing: false } })); h.refresh();
    await new Promise((r) => setTimeout(r, 0));
    viewFor.set(card.key, view({ playLabel: "Play LP", supporters: null, heard: true, cover: { playing: true } })); h.refresh();
    await new Promise((r) => setTimeout(r, 0));
    expect(Array.from(root().querySelectorAll("button")).map((b) => b.getAttribute("aria-label"))).toEqual(["Pause"]);
    h.stop();
  });
});

