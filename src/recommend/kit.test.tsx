// The kit's recommendation pieces (009 AC-15, 2026-09-10 rework): the feed's cards and the rail's
// controls and tabs render from tokens only, carry the accent, keep 44 px hits, and name nothing in
// an attribute.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { BP, HOST, LIKE, RECS } from "@kit/theme";
import * as Kit from "@kit/Recommend/Recommend";
import { WishlistExtras } from "@kit/WishlistExtras/WishlistExtras";
import { LikeControls, RecCard, RecommendFeed, RecsControls, ago } from "@kit/Recommend/Recommend";
import { FilterRail } from "@kit/FilterRail/FilterRail";
import { FeedReceipt } from "@kit/FeedMarks/FeedMarks";

const NOW = 1_757_500_000_000;
const tokens = new Set([...Object.values(BP), ...Object.values(RECS), ...Object.values(HOST)].filter((v): v is string => typeof v === "string" && /^(#|rgba?\()/.test(v)).map((v) => v.toLowerCase().replace(/\s+/g, "")));
const likeTokens = new Set([...Object.values(BP), ...Object.values(LIKE), ...Object.values(HOST)].filter((v): v is string => typeof v === "string" && /^(#|rgba?\()/.test(v)).map((v) => v.toLowerCase().replace(/\s+/g, "")));
const rgba = (s: string) => s.toLowerCase().replace(/\s+/g, "");
const HEX = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi;
function colours(root: HTMLElement): string[] {
  const out: string[] = [];
  for (const el of root.querySelectorAll<HTMLElement>("*")) for (const m of (el.getAttribute("style") ?? "").matchAll(HEX)) out.push(m[0]);
  return out;
}
const release = (id: string, over: Partial<Parameters<typeof RecCard>[0]> = {}) => ({ id, title: `Title ${id}`, artist: "Artist", artUrl: null, itemUrl: null, reason: "3 fans who own 2 of yours", supporters: 12, ...over });

describe("tokens, hits and attributes", () => {
  afterEach(cleanup);
  it("renders no class or stylesheet, every colour a token, ochre never on text under 19 px, every button at least 44 px", () => {
    // The supporter thumbs are the one path that carries a stranger's name: rendered here so the guard below sees it (security review 2026-09-10 night).
    const { container } = render(<div><RecommendFeed cards={[release("a1", { thumbs: [{ url: "https://f4.bcbits.com/img/0022536411_42.jpg", href: "https://bandcamp.com/five", name: "Five" }] })]} accent={RECS} /><RecsControls state="idle" built={{ line: "Built on the server, 27 Nov" }} hiddenCount={1} /></div>);
    expect(container.querySelectorAll("[class], style, link").length).toBe(0);
    for (const c of colours(container as HTMLElement)) expect(tokens.has(rgba(c)), c).toBe(true);
    for (const el of container.querySelectorAll<HTMLElement>("*")) {
      const st = el.getAttribute("style") ?? "";
      const size = parseFloat((st.match(/font:\s*\d+\s+([\d.]+)px/) ?? [])[1] ?? "0");
      if (/(^|;)\s*color:\s*(#ba7517|#3d7a57)/i.test(st) && size && size < 19) throw new Error(`accent text at ${size}px: ${st}`);
    }
    for (const b of container.querySelectorAll<HTMLElement>("button")) expect(parseInt(b.style.minHeight) || 0, b.textContent ?? "").toBeGreaterThanOrEqual(44);
    expect(container.innerHTML).not.toMatch(/data-[a-z-]+="(?:a1|2|fantwo)"|title="/);
  });
});

describe("RecommendFeed", () => {
  afterEach(cleanup);
  it("draws each card in Bandcamp's story shape with the accent's edge and nothing above the list", () => {
    const { container } = render(<RecommendFeed cards={[release("a1"), release("a2")]} accent={RECS} />);
    const section = container.querySelector<HTMLElement>("section")!;
    expect(section.style.borderTopWidth).toBe("");
    const cards = [...section.querySelectorAll<HTMLElement>("section > div > div")].filter((d) => d.style.borderLeftWidth === "3px");
    expect(cards.length).toBe(2);
    for (const c of cards) { expect(rgba(c.style.borderLeftColor)).toBe(rgba(RECS.ochre)); expect(c.style.width).toBe("595px"); expect(rgba(c.style.background)).toBe(rgba("#ffffff")); }
    expect(screen.getAllByText("bought this.", { exact: false }).length).toBe(2);
    // 027: the person card went with the browser's graph; a card of that kind in an old record is not the kit's to draw.
    expect(Object.keys(Kit)).not.toContain("FanCard");
    expect(screen.queryByText("buys what you buy.", { exact: false })).toBeNull();
    expect(container.innerHTML).not.toMatch(/transition/);
  });
  it("hands the caller its sentinel, says Loading more while loading and That's all when no more", () => {
    const onMore = vi.fn();
    const { rerender } = render(<RecommendFeed cards={[release("a1")]} more loading onMore={onMore} />);
    expect(onMore).toHaveBeenCalledWith(expect.any(HTMLElement));
    expect((onMore.mock.calls[0]![0] as HTMLElement).getAttribute("data-bandpass-slot")).toBe("more");
    expect(screen.getByText("Loading more")).toBeTruthy();
    rerender(<RecommendFeed cards={[release("a1")]} more={false} onMore={onMore} />);
    expect(screen.getByText("That's all Bandpass can rank for now")).toBeTruthy();
  });
  it("the empty state offers its action; the feed carries no undo slot of its own (the rail's row holds it, UX review 2026-09-10 night)", () => {
    const onPress = vi.fn();
    const { container } = render(<RecommendFeed cards={[]} empty={{ text: "Nothing to recommend yet.", action: { label: "Turn on recommendations", onPress } }} />);
    expect(container.querySelector('[data-bandpass-slot="undo"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Turn on recommendations" }));
    expect(onPress).toHaveBeenCalled();
  });
});

describe("RecCard", () => {
  afterEach(cleanup);
  /** The style attribute with the font shorthand's slash unspaced, as the token writes it. */
  const style = (el: Element | null) => (el?.getAttribute("style") ?? "").replace(/\s*\/\s*/g, "/");
  it("the actions row is the host's (14 px 700; buy now and wishlist in the host's blue with the heart, the dot between; Not for me ours in ink with the accent's underline), the supporters block carries the header, our note with the reason, the 28 px thumbs and more..., the footer carries the tags as the host's links, and the list starts the host's 20 px under the heading (2026-09-10 night)", () => {
    const thumbs = [{ url: "https://f4.bcbits.com/img/0022536411_42.jpg", href: "https://bandcamp.com/five", name: "Five" }];
    const tags = [{ name: "electronic", url: "https://bandcamp.com/discover/electronic" }, { name: "Leeds", url: "https://bandcamp.com/discover/leeds" }];
    const card = (wishlisted: boolean) => release("a1", { itemUrl: "https://x.bandcamp.com/album/y", supporters: 7, wishlisted, thumbs, tags, extras: { artist: "Artist", albumTitle: "Title a1", price: 7, currency: "USD", cartState: "idle", tracks: [], onAddToCart: vi.fn() } });
    const { container, rerender } = render(<RecommendFeed accent={RECS} cards={[card(false)]} />);
    expect(container.querySelector("section")!.style.paddingTop).toBe(`${HOST.storyGap}px`);
    const buy = screen.getByRole("link", { name: "buy now" }); expect(style(buy)).toContain(HOST.action); expect(rgba(buy.style.color)).toBe(rgba(HOST.link)); expect(buy.getAttribute("href")).toBe("https://x.bandcamp.com/album/y");
    const wish = screen.getByRole("button", { name: "wishlist" }); expect(style(wish)).toContain(HOST.action); expect(rgba(wish.style.color)).toBe(rgba(HOST.link)); expect(wish.querySelector("svg")).toBeTruthy();
    const not = screen.getByRole("button", { name: "Not for me" }); expect(style(not)).toContain(HOST.action); expect(rgba(not.style.color)).toBe(rgba(BP.ink)); expect(rgba(not.style.textDecorationColor)).toBe(rgba(RECS.ochre));
    const dot = [...buy.parentElement!.querySelectorAll("span")].find((el) => el.textContent === "\u00b7")!; expect(rgba(dot.style.color)).toBe(rgba(HOST.dot));
    const note = screen.getByText("7 supporters"); expect(note.parentElement!.querySelector("svg")).toBeTruthy(); expect(note.parentElement!.textContent).toContain("3 fans who own 2 of yours");
    const thumb = screen.getByRole("link", { name: "Five" }); expect(thumb.getAttribute("href")).toBe("https://bandcamp.com/five");
    const img = thumb.querySelector("img")!; expect(img.getAttribute("src")).toBe(thumbs[0]!.url); expect(img.style.width).toBe("28px"); expect(img.style.height).toBe("28px");
    expect(screen.getByRole("link", { name: "more..." }).getAttribute("href")).toBe("https://x.bandcamp.com/album/y");
    const tag = screen.getByRole("link", { name: "electronic" }); expect(tag.getAttribute("href")).toBe(tags[0]!.url); expect(rgba(tag.style.color)).toBe(rgba(HOST.link));
    expect(tag.parentElement!.textContent).toBe("tags: electronic, Leeds");
    rerender(<RecommendFeed accent={RECS} cards={[card(true)]} />);
    expect(screen.getByRole("button", { name: "in wishlist" })).toBeTruthy();
  });
  it("020 live pass 2026-11-19: a Like this card's story line names the seed, as text; 'Fans like you' is the Recs list's", () => {
    const { container } = render(<RecommendFeed accent={RECS} cards={[release("a1", { seedTitle: "Untrue <b>", reason: "3 of 37 fans who bought it also bought this" }), release("a2")]} />);
    const [like, recs] = [...container.querySelectorAll("section > div")];
    expect(like!.textContent).toContain("Fans of Untrue <b> also bought this.");
    expect(like!.textContent).not.toContain("Fans like you");
    expect(recs!.textContent).toContain("Fans like you bought this.");
  });
  it("010: a card's story line follows its source: 'Close to what you buy.' with no supporters note or thumbs when only tags back it", () => {
    const { container } = render(<RecommendFeed accent={RECS} cards={[release("a1", { story: "taste", reason: "Shares tags with 12 of yours", supporters: 12, thumbs: [{ url: null, href: null, name: "x" }] }), release("a2", { reason: "more from Band · 3 fans like you" })]} />);
    const [taste, fans] = [...container.querySelectorAll("section > div")]; // the cards are the feed section's children
    expect(taste!.textContent).toContain("Close to what you buy.");
    expect(taste!.textContent).not.toContain("supporters");
    expect(taste!.textContent).not.toContain("supported by");
    expect(taste!.querySelector("img[src*='_42']")).toBeNull();
    expect(fans!.textContent).toContain("Fans like you bought this.");
    const reason = [...fans!.querySelectorAll("span")].find((e) => e.textContent === "more from Band · 3 fans like you")!;
    expect(reason.closest("a")).toBeNull(); // text, never a link, never an attribute (009 AC-18)
    expect(fans!.querySelector("[title]")).toBeNull();
  });
  it("the supporters note counts in the singular (usability run 3, 2026-09-14: '1 supporters')", () => {
    const { container } = render(<RecommendFeed accent={RECS} cards={[release("a1", { supporters: 1, reason: "1 fan who owns 9 of yours" })]} />);
    expect(container.textContent).toMatch(/1 supporter\b/);
    expect(container.textContent).not.toContain("1 supporters");
  });
  it("the sidebar shows the release's own avatar, never the mark, with the host's follow link under it; a release with no avatar yet has a blank box (2026-09-10 night)", () => {
    const onToggle = vi.fn();
    const card = (on: boolean) => release("a1", { avatarUrl: "https://f4.bcbits.com/img/0022536411_42.jpg", follow: { on, onToggle } });
    const { container, rerender } = render(<div><RecommendFeed accent={RECS} cards={[card(false), release("a2")]} /><RecsControls state="idle" built={{ line: "Built on the server, 27 Nov" }} /></div>);
    const sidebars = [...container.querySelectorAll<HTMLElement>("section > div > div:first-child")].filter((d) => d.style.width === `${HOST.sidebar}px`);
    expect(sidebars.length).toBe(2);
    const img = sidebars[0]!.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("https://f4.bcbits.com/img/0022536411_42.jpg"); expect(img.style.width).toBe(`${HOST.avatar}px`); expect(img.style.height).toBe(`${HOST.avatar}px`);
    expect(sidebars[0]!.querySelector("svg")).toBeNull(); expect(sidebars[1]!.querySelector("svg")).toBeNull(); expect(sidebars[1]!.querySelector("img")).toBeNull();
    const follow = within(sidebars[0]!).getByRole("button", { name: "Follow" });
    expect(rgba(follow.style.color)).toBe(rgba(HOST.sidebarFollow)); expect(follow.style.fontSize).toBe("11px"); expect(follow.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(follow); expect(onToggle).toHaveBeenCalledWith(true);
    rerender(<div><RecommendFeed accent={RECS} cards={[card(true), release("a2")]} /></div>);
    const again = [...container.querySelectorAll<HTMLElement>("section > div > div:first-child")].filter((d) => d.style.width === `${HOST.sidebar}px`);
    expect(within(again[0]!).getByRole("button", { name: "Following" }).getAttribute("aria-pressed")).toBe("true");
  });
  it("the feed receipt takes one sentence and another mode's edge: the recommendations tab's line above the heading (the person, 2026-09-10 night)", () => {
    const { container } = render(<FeedReceipt toast message="Everything on this page was generated by a model trained only on your activity and in your browser. No data ever leaves your device or is used in anything other than your recommendations." accent={RECS} />);
    const frame = container.firstElementChild as HTMLElement;
    expect(frame.textContent).toBe("Everything on this page was generated by a model trained only on your activity and in your browser. No data ever leaves your device or is used in anything other than your recommendations.");
    expect(frame.style.borderLeftWidth).toBe("3px"); expect(rgba(frame.style.borderLeftColor)).toBe(rgba(RECS.ochre));
    // The whole frame in the accent: its ground, its hairline border and the mark, not only the edge (the person, 2026-09-10 night).
    expect(rgba(frame.style.background)).toBe(rgba(RECS.ground)); expect(rgba(frame.style.borderTopColor)).toBe(rgba(RECS.hairline));
    expect(frame.querySelector("svg polygon")!.getAttribute("fill")).toBe(RECS.ochre);
  });
  it("a track recommendation draws no track list; its row carries Add track with the price as ours, beside Bandcamp's buy now (the person, 2026-09-10 night)", () => {
    const onAdd = vi.fn();
    const card = (state: "idle" | "pending" | "incart" | "owned") => release("t1", { itemUrl: "https://x.bandcamp.com/track/y", track: { price: 2, currency: "USD", state, onAdd } });
    const { rerender } = render(<RecommendFeed accent={RECS} cards={[card("idle")]} />);
    expect(screen.queryByRole("group", { name: /Tracks on/ })).toBeNull();
    expect(screen.getByRole("link", { name: "buy now" }).getAttribute("href")).toBe("https://x.bandcamp.com/track/y");
    const add = screen.getByRole("button", { name: "Add track $2" });
    expect(style(add)).toContain(HOST.action); expect(rgba(add.style.color)).toBe(rgba(BP.ink)); expect(rgba(add.style.textDecorationColor)).toBe(rgba(RECS.ochre));
    fireEvent.click(add); expect(onAdd).toHaveBeenCalledTimes(1);
    rerender(<RecommendFeed accent={RECS} cards={[card("pending")]} />);
    expect(screen.getByRole("button", { name: "Adding…" }).getAttribute("aria-busy")).toBe("true");
    rerender(<RecommendFeed accent={RECS} cards={[card("incart")]} />);
    expect(screen.getByRole("button", { name: "In cart" }).getAttribute("aria-disabled")).toBe("true");
    rerender(<RecommendFeed accent={RECS} cards={[card("owned")]} />);
    expect(screen.getByText("You own this")).toBeTruthy(); expect(screen.queryByRole("button", { name: /Add track/ })).toBeNull();
  });
  it("the title links to the item and the artist to the band's page, in the host's colour with no underline (the person, 2026-09-10 night)", () => {
    render(<RecommendFeed accent={RECS} cards={[release("a1", { itemUrl: "https://arc.bandcamp.com/album/one", artistUrl: "https://arc.bandcamp.com" })]} />);
    const artist = screen.getByRole("link", { name: "by Artist" });
    expect(artist.getAttribute("href")).toBe("https://arc.bandcamp.com"); expect(artist.getAttribute("rel")).toBe("noopener noreferrer");
    expect(rgba(artist.style.color)).toBe(rgba(HOST.cardText)); expect(artist.style.textDecoration).toBe("none");
    expect(screen.getByText("Title a1").closest("a")!.getAttribute("href")).toBe("https://arc.bandcamp.com/album/one");
  });
  it("a track recommendation's Add track asks the price first when askPrice is on (2026-09-14)", () => {
    const onAdd = vi.fn();
    render(<RecommendFeed accent={RECS} cards={[release("t1", { itemUrl: "https://x.bandcamp.com/track/y", track: { price: 2, currency: "USD", state: "idle", onAdd }, askPrice: true })]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add track $2" }));
    expect(onAdd).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("button", { name: "Add · $3" }));
    expect(onAdd).toHaveBeenCalledWith(3);
  });
  it("a release card is laid out as the host's story card: the sidebar mark, the title line and stamp, the art with the play control at the host's spot, the item title and artist in the host's type, supported by with the reason, the actions row, the footer line; the moss edges are the only tell", () => {
    const onAddToCart = vi.fn();
    const { container } = render(<RecommendFeed accent={RECS} cards={[release("a1", { itemUrl: "https://x.bandcamp.com/album/y", supporters: 1_284, extras: { artist: "Artist", albumTitle: "Title a1", price: 7, currency: "USD", cartState: "idle", tracks: [{ id: 1, n: 1, title: "One", duration: 100 }], onAddToCart } })]} />);
    const card = [...container.querySelectorAll<HTMLElement>("section > div > div")].find((d) => d.style.borderLeftWidth === "3px")!;
    expect(card.style.borderTopWidth).toBe("1px"); expect(card.style.borderRightWidth).toBe("1px"); expect(card.style.borderBottomWidth).toBe("1px");
    expect(rgba(card.style.borderTopColor)).toBe(rgba(RECS.ochre)); expect(rgba(card.style.borderLeftColor)).toBe(rgba(RECS.ochre));
    expect(card.style.width).toBe(`${HOST.cardW}px`); expect(rgba(card.style.background)).toBe(rgba(HOST.card));
    // The sidebar is the host's 50 px with the mark in the avatar's 42 px box, and no gap before the card.
    const row = card.parentElement!; const sidebar = row.firstElementChild as HTMLElement;
    expect(sidebar.style.width).toBe(`${HOST.sidebar}px`); expect(row.style.gap).toBe("");
    expect(sidebar.querySelector("svg")).toBeNull(); // the release's own avatar or a blank box, never the mark (2026-09-10 night)
    expect((sidebar.firstElementChild as HTMLElement).style.width).toBe(`${HOST.avatar}px`);
    // The title line: the actor in 700, the rest in the host's story type; the stamp in the date's style.
    const actor = screen.getByText("Fans like you");
    expect(style(actor)).toMatch(/font-weight:\s*700/);
    expect(style(actor.parentElement)).toContain(HOST.story);
    expect(actor.parentElement!.textContent).toBe("Fans like you bought this.");
    const stamp = screen.getByText("recommended");
    expect(style(stamp)).toContain(HOST.stamp); expect(rgba(stamp.style.color)).toBe(rgba(HOST.timestamp));
    // The art at the host's size, the play control at the host's spot, at rest Bandcamp's own dark square (tweak 2026-10-14: the feed's).
    const play = screen.getByRole("button", { name: "Play" });
    const art = play.parentElement as HTMLElement;
    expect(art.style.width).toBe(`${HOST.art}px`); expect(art.style.height).toBe(`${HOST.art}px`);
    expect(play.style.position).toBe("absolute"); expect(play.style.left).toBe(`${HOST.playInset}px`); expect(play.style.bottom).toBe(`${HOST.playInset}px`);
    expect(play.style.width).toBe(`${HOST.play}px`); expect(play.style.minHeight).toBe(`${HOST.play}px`);
    expect(rgba(play.style.background)).toBe(rgba(HOST.playBg));
    // The item title and artist in the host's exact type and colour, under the art.
    const title = screen.getByText("Title a1"); const artist = screen.getByText("by Artist", { selector: "div" });
    expect(style(title)).toContain(HOST.item); expect(rgba(title.style.color)).toBe(rgba(HOST.cardText));
    expect(style(artist)).toContain(HOST.meta); expect(rgba(artist.style.color)).toBe(rgba(HOST.cardText));
    expect(title.compareDocumentPosition(art) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    // Supported by, right of the art, holds the reason and the count in the deets type.
    const header = screen.getByText("supported by");
    expect(style(header)).toContain(HOST.deetsHeader); expect(rgba(header.style.color)).toBe(rgba(HOST.tagLabel));
    const deets = header.nextElementSibling as HTMLElement;
    expect(style(deets)).toContain(HOST.meta);
    expect(deets.textContent).toContain("3 fans who own 2 of yours"); expect(deets.textContent).toMatch(/1.284 supporters/); // the kit's own note, with its digit grouping
    // The actions row: buy now is Bandcamp's own, a link to the item (the person, 2026-09-10 night: "don't take over buy now"); then wishlist and Not for me.
    const buy = screen.getByRole("link", { name: "buy now" });
    expect(style(buy)).toContain(HOST.action); expect(rgba(buy.style.color)).toBe(rgba(HOST.link));
    expect(buy.getAttribute("href")).toBe("https://x.bandcamp.com/album/y"); expect(onAddToCart).not.toHaveBeenCalled();
    const actions = buy.parentElement!;
    expect([...actions.querySelectorAll("button")].map((b) => b.textContent?.trim())).toEqual(["wishlist", "Not for me"]);
    // The track list sits under the art where the host's tracklist goes, with no cart row or artist line of its own.
    const group = screen.getByRole("group", { name: "Tracks on Title a1" }) as HTMLElement;
    // The list is as tall as its content (the person, 2026-09-10 night), and since the 019 live pass uncapped on a story card.
    expect(group.style.maxHeight).toBe(""); expect(group.style.height).toBe("");
    expect(screen.queryByRole("button", { name: /Add to cart/ })).toBeNull();
    expect(screen.getAllByText(/by Artist/).length).toBe(1);
    // The footer in the host's grey with our line where the tags sit.
    const footer = screen.getByText("recommended · 1,284 supporters").closest("div")!;
    expect(rgba(footer.style.background)).toBe(rgba(HOST.tagrow)); expect(rgba(footer.style.borderTopColor)).toBe(rgba(HOST.rule));
    expect(footer.style.padding).toBe(`${HOST.bodyPadY}px ${HOST.cardPad}px`); expect(rgba(footer.style.color)).toBe(rgba(HOST.tagLabel));
    expect(footer).toBe(card.lastElementChild);
    // Nothing in the card carries a radius, a shadow at rest or a transition.
    expect(container.innerHTML).not.toMatch(/border-radius|transition/);
  });
  it("a release card plays, wishlists, removes, and links only when it has a url", () => {
    const onPlay = vi.fn(); const onWishlist = vi.fn(); const onNotForMe = vi.fn();
    const { rerender } = render(<RecCard {...release("a1", { onPlay, onWishlist, onNotForMe })} />);
    fireEvent.click(screen.getByRole("button", { name: "Play" })); expect(onPlay).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "wishlist" })); expect(onWishlist).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Not for me" })); expect(onNotForMe).toHaveBeenCalled();
    expect(screen.getByText("Title a1").closest("a")).toBeNull();
    rerender(<RecCard {...release("a1", { itemUrl: "https://x.bandcamp.com/album/y", wishlisted: true, playing: true })} />);
    const link = screen.getByText("Title a1").closest("a")!;
    expect(link.rel).toBe("noopener noreferrer"); expect(link.href).toBe("https://x.bandcamp.com/album/y");
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "in wishlist" })).toBeTruthy();
  });
});

describe("FilterRail's job row holds still under the pointer (live pass 2026-11-19: its coming and going moved the filters a row)", () => {
  afterEach(cleanup);
  it("while the pointer is in the rail the job row neither comes nor goes; it catches up when the pointer leaves", () => {
    const job = { label: "Fetching buyer lists", done: 3, of: 10 };
    const rail = (background: typeof job | null) => <FilterRail shown={3} total={3} background={background} onNewOnly={() => undefined} onApply={() => undefined} />;
    const { container, rerender } = render(rail(job));
    const row = () => container.querySelector('[data-bandpass-row="background"]');
    const root = container.firstElementChild as HTMLElement;
    fireEvent.mouseEnter(root);
    rerender(rail(null));
    expect(row()).not.toBeNull();                                                   // the queue emptied: the row stays while the pointer is here
    rerender(rail({ ...job, done: 4 }));
    expect(row()!.textContent).toContain("4 of 10");                                  // and still reads the queue while it shows
    fireEvent.mouseLeave(root);
    rerender(rail(null));
    expect(row()).toBeNull();
    fireEvent.mouseEnter(root);
    rerender(rail(job));
    expect(row()).toBeNull();                                                       // a job that starts under the pointer waits for it to leave
    fireEvent.mouseLeave(root);
    expect(row()).not.toBeNull();
  });
});

describe("FilterRail's Order group on the Like this tab (027 AC-14, AC-15, AC-22)", () => {
  afterEach(cleanup);
  const same = (name: string) => ({ forward: name, reversed: name });
  const orders = [{ id: "list", label: "List order", names: same("List order"), reversible: false }, { id: "blended", label: "Blended", names: same("Blended, the list and your taste together"), reversible: false },
    { id: "taste", label: "Your taste", names: { forward: "Closest to your taste first", reversed: "Furthest from your taste first" } }];
  const rail = (over: object = {}) => <FilterRail shown={3} total={3} orders={orders} order="blended" orderGroup={{ blocked: false, line: null }} onOrder={() => undefined} onApply={() => undefined} {...over} />;
  it("an order that does not reverse draws no arrow, chosen or not, and says its one name; Your taste draws its direction", () => {
    const { rerender } = render(rail());
    const blended = screen.getByRole("radio", { name: "Blended, the list and your taste together" });
    expect(blended.getAttribute("aria-checked")).toBe("true");
    expect(blended.textContent).toBe("Blended");
    rerender(rail({ order: "taste", orderReversed: true }));
    expect(screen.getByRole("radio", { name: "Furthest from your taste first" }).textContent).toContain("↑");
    rerender(rail({ order: "list", orderReversed: true }));
    expect(screen.getByRole("radio", { name: "List order" }).textContent).toBe("List order");
  });
  it("the group is one tab stop, the chosen row; the arrows, Home and End move the focus and choose nothing; each row is 44 px tall", () => {
    const onOrder = vi.fn();
    render(rail({ onOrder }));
    const rows = screen.getAllByRole("radio");
    expect(rows.map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
    for (const r of rows) expect(r.style.minHeight).toBe("44px");
    rows[1]!.focus();
    fireEvent.keyDown(rows[1]!, { key: "ArrowDown" }); expect(document.activeElement).toBe(rows[2]);
    fireEvent.keyDown(rows[2]!, { key: "ArrowDown" }); expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(rows[0]!, { key: "ArrowUp" }); expect(document.activeElement).toBe(rows[2]);
    fireEvent.keyDown(rows[2]!, { key: "Home" }); expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(rows[0]!, { key: "End" }); expect(document.activeElement).toBe(rows[2]);
    expect(onOrder).not.toHaveBeenCalled();
    fireEvent.click(rows[2]!); expect(onOrder).toHaveBeenCalledWith("taste");
  });
  it("blocked: every row is aria-disabled and a press asks nothing, the focused row keeps the focus, and the line sits under the group and describes it", () => {
    const onOrder = vi.fn();
    const { rerender } = render(rail({ onOrder }));
    const taste = screen.getByRole("radio", { name: "Your taste" });
    taste.focus();
    rerender(rail({ onOrder, orderGroup: { blocked: true, line: "Sorting by your taste…" } }));
    const rows = screen.getAllByRole("radio");
    expect(rows.map((r) => r.getAttribute("aria-disabled"))).toEqual(["true", "true", "true"]);
    expect(rows.some((r) => (r as HTMLButtonElement).disabled)).toBe(false);
    expect(document.activeElement).toBe(rows[2]);
    fireEvent.click(rows[2]!); fireEvent.click(rows[0]!);
    expect(onOrder).not.toHaveBeenCalled();
    const group = screen.getByRole("radiogroup", { name: "Order" });
    const line = screen.getByText("Sorting by your taste…");
    expect(group.getAttribute("aria-describedby")).toBe(line.id); expect(line.id).not.toBe("");
    expect(group.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    rerender(rail({ onOrder, orderGroup: { blocked: false, line: null } }));
    expect(screen.queryByText("Sorting by your taste…")).toBeNull();
    expect(screen.getByRole("radiogroup", { name: "Order" }).hasAttribute("aria-describedby")).toBe(false);
  });
  it("the feed's own Order group is as it was: every row a tab stop, no minimum height, nothing disabled", () => {
    render(rail({ orderGroup: undefined }));
    const rows = screen.getAllByRole("radio");
    expect(rows.map((r) => r.tabIndex)).toEqual([0, 0, 0]);
    expect(rows.every((r) => r.style.minHeight === "" && !r.hasAttribute("aria-disabled"))).toBe(true);
  });
});

describe("FilterRail's order direction (2026-10-07)", () => {
  afterEach(cleanup);
  it("the chosen order row carries a direction arrow and says reversed in its name; the others carry neither", () => {
    const onOrder = vi.fn();
    const orders = [{ id: "newest", label: "Newest first", names: { forward: "Newest first", reversed: "Oldest first" } }, { id: "supporters", label: "Supporters", names: { forward: "Supporters, most first", reversed: "Supporters, fewest first" } }];
    const { rerender } = render(<FilterRail shown={3} total={3} orders={orders} order="supporters" onOrder={onOrder} onApply={() => undefined} />);
    expect(screen.getByRole("radio", { name: "Supporters, most first" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Newest first" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Supporters, most first" })); expect(onOrder).toHaveBeenCalledWith("supporters");
    rerender(<FilterRail shown={3} total={3} orders={orders} order="supporters" orderReversed onOrder={onOrder} onApply={() => undefined} />);
    const row = screen.getByRole("radio", { name: "Supporters, fewest first" });
    expect(row.textContent).toContain("↑");
  });
  it("a shuffle order shows the reshuffle mark, not a direction (2026-11-10)", () => {
    const orders = [{ id: "random", label: "Random", names: { forward: "Random order", reversed: "Random order" }, shuffle: true }];
    render(<FilterRail shown={3} total={3} orders={orders} order="random" onOrder={() => undefined} onApply={() => undefined} />);
    const row = screen.getByRole("radio", { name: "Random order" });
    expect(row.textContent).toContain("↻");
    expect(row.textContent).not.toContain("↓");
  });
});

describe("RecsControls and the rail's tabs", () => {
  afterEach(cleanup);
  it("the rail shows the tabs only when given, switches on a press, draws the For you lines in its tab with Refresh list in the footer, and takes the accent", () => {
    const onSwitch = vi.fn(); const onApply = vi.fn();
    const { container, rerender } = render(<FilterRail shown={3} total={3} tabs={{ active: "feed", recs: true, onSwitch }} onApply={onApply} />);
    const tabs = within(container as HTMLElement).getByRole("tablist", { name: "Feed source" });
    expect(within(tabs).getByRole("tab", { name: "Feed" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(within(tabs).getByRole("tab", { name: "For you" }));
    expect(onSwitch).toHaveBeenCalledWith("recs");
    // A tablist: one tab stop, the arrows move the selection (UX review 2026-09-10).
    expect(within(tabs).getByRole("tab", { name: "Feed" }).getAttribute("tabindex")).toBe("0"); expect(within(tabs).getByRole("tab", { name: "For you" }).getAttribute("tabindex")).toBe("-1");
    onSwitch.mockClear(); fireEvent.keyDown(within(tabs).getByRole("tab", { name: "Feed" }), { key: "ArrowRight" }); expect(onSwitch).toHaveBeenCalledWith("recs");
    onSwitch.mockClear(); fireEvent.keyDown(within(tabs).getByRole("tab", { name: "Feed" }), { key: "ArrowLeft" }); expect(onSwitch).toHaveBeenCalledWith("recs");
    onSwitch.mockClear(); fireEvent.keyDown(within(tabs).getByRole("tab", { name: "Feed" }), { key: "End" }); expect(onSwitch).toHaveBeenCalledWith("recs");
    expect(screen.getByRole("button", { name: "Rebuild feed" })).toBeTruthy();
    rerender(<FilterRail shown={0} total={0} tabs={{ active: "recs", recs: true, onSwitch }} accent={RECS} applyLabel="Refresh list" onApply={onApply} recs={{ built: { line: "Built on the server, 27 Nov" }, state: "idle" }} filters={[{ id: "purchasable", label: "Purchasable", on: false }]} />);
    expect(container.querySelector('[data-bandpass-row="recs-controls"]')).toBeTruthy();
    expect(screen.getByRole("button", { name: "Refresh list" })).toBeTruthy();
    const root = container.firstElementChild as HTMLElement;
    expect(rgba(root.style.borderTopColor)).toBe(rgba(RECS.ochre));
    expect(screen.getByText("Purchasable")).toBeTruthy();
    rerender(<FilterRail shown={0} total={0} tabs={{ active: "recs", recs: true, onSwitch }} accent={RECS} applyLabel="Refresh list" applyDisabled onApply={onApply} />);
    const idle = screen.getByRole("button", { name: "Refresh list" });
    expect(idle.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(idle);
    // 019 UX review: the press still reaches the caller, which says why nothing happens.
    expect(onApply).toHaveBeenCalledTimes(1);
    rerender(<FilterRail shown={3} total={3} />);
    expect(container.querySelector('[role="tablist"]')).toBeNull();
    expect(rgba(root.style.borderTopColor)).toBe(rgba(BP.ochre));
  });
  it("023 tweak (2026-12-03): RecsControls says a newer list is ready, in ink, under the built line; without the word it draws no such line", () => {
    const { container, rerender } = render(<RecsControls state="idle" built={{ line: "Last built 27 Nov" }} newer="A newer list is ready." />);
    const group = container.querySelector("[data-bandpass-row='recs-controls']")!;
    const lines = Array.from(group.children).map((c) => c.textContent);
    expect(lines).toEqual(["Last built 27 Nov", "A newer list is ready."]);
    expect(rgba((group.children[1] as HTMLElement).style.color)).toBe(rgba(BP.ink));
    rerender(<RecsControls state="idle" built={{ line: "Last built 27 Nov" }} />);
    expect(container.textContent).toBe("Last built 27 Nov");
    // The word alone is something to say: the block is drawn for it.
    rerender(<RecsControls state="idle" newer="A newer list is ready." />);
    expect(container.textContent).toBe("A newer list is ready.");
  });
  it("023: RecsControls is the list's own lines: the built line and Hidden with Clear, no radiogroup, no graph line; a read says so, a failure gives its reason in ink, and with nothing to say it draws nothing", () => {
    const onClearHidden = vi.fn();
    const { container, rerender } = render(<RecsControls state="idle" built={{ line: "Built on the server, 27 Nov" }} hiddenCount={2} onClearHidden={onClearHidden} />);
    expect(screen.getByRole("group", { name: "For you" })).toBeTruthy();
    expect(screen.getByText("Built on the server, 27 Nov")).toBeTruthy();
    expect(screen.queryAllByRole("radiogroup")).toEqual([]); expect(screen.queryAllByRole("radio")).toEqual([]);
    expect(container.textContent).not.toMatch(/Exploration|Nothing collected|Early|collecting/);
    fireEvent.click(screen.getByRole("button", { name: "Clear" })); expect(onClearHidden).toHaveBeenCalled();
    rerender(<RecsControls state="generating" />);
    expect(screen.getByText("Reading the list…")).toBeTruthy();
    rerender(<RecsControls state="failed" failedReason="No list yet. The server builds one each night." />);
    expect(rgba(screen.getByText("No list yet. The server builds one each night.").style.color)).toBe(rgba(BP.ink));
    rerender(<RecsControls state="failed" />);
    expect(screen.getByText("Could not read the list. Try again")).toBeTruthy();
    rerender(<RecsControls state="idle" />);
    expect(container.querySelector('[data-bandpass-row="recs-controls"]')).toBeNull();
  });
  it("023: the tabs are Feed, For you and Like this, each drawn by its own flag; an active tab that is not drawn falls to Feed, which keeps the tab stop", () => {
    const onSwitch = vi.fn();
    const { rerender } = render(<FilterRail shown={0} total={0} tabs={{ active: "recs", recs: true, like: true, onSwitch }} accent={RECS} applyLabel="Refresh list" onApply={() => undefined} />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Feed", "For you", "Like this"]);
    expect(screen.getByRole("button", { name: "Refresh list" })).toBeTruthy();
    rerender(<FilterRail shown={0} total={0} tabs={{ active: "recs", like: true, onSwitch }} onApply={() => undefined} />);
    const two = screen.getAllByRole("tab");
    expect(two.map((t) => t.textContent)).toEqual(["Feed", "Like this"]);
    expect(two.map((t) => [t.getAttribute("aria-selected"), t.getAttribute("tabindex")])).toEqual([["true", "0"], ["false", "-1"]]);
    fireEvent.keyDown(two[0]!, { key: "ArrowRight" }); expect(onSwitch).toHaveBeenLastCalledWith("like");
    rerender(<FilterRail shown={0} total={0} tabs={{ active: "feed", recs: true, onSwitch }} onApply={() => undefined} />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Feed", "For you"]);
  });
  it("ago", () => {
    expect(ago(NOW - 10_000, NOW)).toBe("just now");
    expect(ago(NOW - 7_200_000, NOW)).toBe("2 h ago");
    expect(ago(NOW - 13 * 60_000, NOW)).toBe("13 mins ago");
    expect(ago(NOW - 60_000, NOW)).toBe("1 min ago");
  });
});

describe("019 Like this: the third tab, the deep-blue accent, the field", () => {
  afterEach(cleanup);
  it("draws three tabs, Feed · For you · Like this, on one line each, and two tabs without `like`", () => {
    const { rerender } = render(<FilterRail shown={0} total={0} tabs={{ active: "like", recs: true, like: true, onSwitch: () => undefined }} accent={LIKE} onApply={() => undefined} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Feed", "For you", "Like this"]);
    expect(tabs[2]!.getAttribute("aria-selected")).toBe("true");
    for (const t of tabs) { expect(t.style.whiteSpace).toBe("nowrap"); expect(t.style.minHeight).toBe("44px"); }
    expect(rgba(tabs[2]!.style.background)).toBe(rgba(LIKE.ochreLight));
    rerender(<FilterRail shown={0} total={0} tabs={{ active: "feed", recs: true, onSwitch: () => undefined }} onApply={() => undefined} />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Feed", "For you"]);
  });
  it("an aria-disabled footer still hears the press, so the caller can say why (UX review): Find similar on an empty field", () => {
    const onApply = vi.fn();
    render(<FilterRail shown={0} total={0} tabs={{ active: "like", like: true, onSwitch: () => undefined }} applyLabel="Find similar" applyDisabled onApply={onApply} />);
    const b = screen.getByRole("button", { name: "Find similar" });
    expect(b.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(b);
    expect(onApply).toHaveBeenCalledTimes(1);
  });
  it("the field's own states: a visible border in the accent, a muted label, a failure in ink, Enter on an empty field does nothing", async () => {
    const onSubmit = vi.fn();
    const { rerender } = render(<LikeControls draft="  " onSubmit={onSubmit} status="Bandcamp's search did not find that page." tone="error" />);
    const field = screen.getByLabelText("Paste a Bandcamp link") as HTMLInputElement;
    // The border is the accent in force (ochre with none set; the Like tab sets LIKE): a visible boundary, not the 38 % hairline (UX review).
    expect(field.style.borderColor.toLowerCase()).toBe(BP.ochre.toLowerCase());
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(rgba(screen.getByText("Bandcamp's search did not find that page.").style.color)).toBe(rgba(BP.ink));
    rerender(<LikeControls draft="" status="Looking it up…" />);
    expect(rgba(screen.getByText("Looking it up…").style.color)).toBe(rgba(BP.muted));
    expect(rgba(screen.getByText("Paste a Bandcamp link").style.color)).toBe(rgba(BP.muted));
  });
  it("027 A: the status line has no button of its own (a failure's Try again is drawn in the column, where the list would be); the note says where and when the list was built", () => {
    const like = { draft: "", status: "The server did not answer.", tone: "error" as const, note: "Last built 12 Nov", action: { label: "Try again", onPress: () => undefined } };
    const { rerender } = render(<FilterRail filters={[]} tabs={{ active: "like", like: true, onSwitch: () => undefined }} like={like as never} applyLabel="Find similar" accent={LIKE} />);
    expect(screen.getByText("The server did not answer.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(rgba(screen.getByText("Last built 12 Nov").style.color)).toBe(rgba(BP.muted));
    rerender(<FilterRail filters={[]} tabs={{ active: "like", like: true, onSwitch: () => undefined }} like={{ draft: "", status: "Finding similar…" }} applyLabel="Find similar" accent={LIKE} />);
    expect(screen.queryByText("Last built 12 Nov")).toBeNull();
  });
  it("027 A8: LikeRecents draws each request's title, artist and when, as rows of 44 px that are links to a new tab, under a head with the count and Clear; cleared, the head offers Undo in place; empty, nothing is drawn", () => {
    const NOW = 1_800_000_000_000; const onClear = vi.fn(), onUndo = vi.fn();
    const items = [
      { id: "00000000000000aa", title: "Untrue", artist: "Burial", at: NOW - 5 * 3_600_000, href: "https://bandcamp.com/fan/feed#bandpass-like=00000000000000aa" },
      { id: "00000000000000bb", title: "Hyperdub", at: NOW - 30_000, href: "https://bandcamp.com/fan/feed#bandpass-like=00000000000000bb" },
    ];
    const { container, rerender } = render(<RecommendFeed accent={LIKE} cards={[]} recents={{ items, now: NOW, onClear }} />);
    const group = screen.getByRole("group", { name: "Recent lists" });
    const rows = [...group.querySelectorAll<HTMLAnchorElement>("a")];
    expect(rows.map((a) => a.textContent)).toEqual(["UntrueBurial5 h ago", "Hyperdubjust now"]);
    for (const a of rows) { expect(a.target).toBe("_blank"); expect(a.rel).toContain("noopener"); expect(a.style.minHeight).toBe("44px"); expect(a.style.height).toBe(""); }
    expect(rows[0]!.getAttribute("href")).toBe(items[0]!.href);
    expect(group.textContent).toContain("Recent: 2 ·");
    const clear = within(group).getByRole("button", { name: "Clear" });
    expect(clear.style.minHeight).toBe("44px");
    fireEvent.click(clear); expect(onClear).toHaveBeenCalledTimes(1);
    // The frame is the column's own: the accent's edges, no class, every colour a token, and the id only where the address needs it.
    expect(rgba(group.style.borderLeftColor)).toBe(rgba(LIKE.ochre)); expect(group.style.width).toBe("595px");
    expect(container.querySelectorAll("[class], style, link").length).toBe(0);
    for (const c of colours(container as HTMLElement)) expect(likeTokens.has(rgba(c)), c).toBe(true);
    expect(container.innerHTML.match(/00000000000000aa/g)!.length).toBe(1);
    // Cleared: the head says so with Undo, in the same place, and no row is left.
    rerender(<RecommendFeed accent={LIKE} cards={[]} recents={{ items: [], now: NOW, undo: { onUndo } }} />);
    const cleared = screen.getByRole("group", { name: "Recent lists" });
    expect(cleared.textContent).toContain("Cleared ·"); expect(cleared.querySelectorAll("a").length).toBe(0);
    fireEvent.click(within(cleared).getByRole("button", { name: "Undo" })); expect(onUndo).toHaveBeenCalledTimes(1);
    // Empty and nothing to undo: not drawn, and the column's own line stands.
    rerender(<RecommendFeed accent={LIKE} cards={[]} recents={{ items: [], now: NOW }} empty={{ text: "Paste a link to find music like it." }} />);
    expect(screen.queryByRole("group", { name: "Recent lists" })).toBeNull();
    expect(screen.getByText("Paste a link to find music like it.")).toBeTruthy();
    expect(Kit.LikeRecents({ items: [], now: NOW })).toBeNull();
  });
  it("027 A7: More like this tells its caller of a press before the click navigates: on pointerdown and on Enter, on a release card and on a track list", () => {
    const onLikePress = vi.fn();
    const { rerender } = render(<RecCard {...release("a1", { likeHref: "https://bandcamp.com/fan/feed#bandpass-like=00000000000000aa", onLikePress })} />);
    const link = screen.getByRole("link", { name: "More like Title a1" });
    fireEvent.pointerDown(link); expect(onLikePress).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(link, { key: "Enter" }); expect(onLikePress).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(link, { key: "Tab" }); expect(onLikePress).toHaveBeenCalledTimes(2);
    rerender(<WishlistExtras tracks={[{ id: 1, n: 1, title: "One", duration: 100 }]} albumTitle="LP" likeHref="https://bandcamp.com/fan/feed#bandpass-like=00000000000000bb" onLikePress={onLikePress} />);
    const second = screen.getByRole("link", { name: "More like LP" });
    fireEvent.pointerDown(second); fireEvent.keyDown(second, { key: "Enter" });
    expect(onLikePress).toHaveBeenCalledTimes(4);
  });
  it("live pass 2026-11-10: a story card's track list is shown whole, with no inner scroll to trap the wheel", () => {
    const tracks = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, n: i + 1, title: `T${i + 1}`, duration: 100 }));
    const { container } = render(<RecommendFeed accent={LIKE} cards={[release("a1", { extras: { tracks, trackCount: 12 } })]} />);
    const scrollers = [...container.querySelectorAll<HTMLElement>("*")].filter((el) => el.style.overflowY === "auto" || el.style.overflowY === "scroll");
    expect(scrollers).toEqual([]);
    expect(container.textContent).toContain("T12");
  });
  it("027 slice C: a Nearby albums card's story line says it was bought in the same company as the seed, as text, never 'sounds like'", () => {
    const { container } = render(<RecommendFeed accent={LIKE} cards={[release("a1", { seedTitle: "Untrue <b>", story: "near", reason: "Close to Untrue <b> in Bandpass's model" })]} />);
    const card = container.querySelector("section > div")!;
    expect(card.textContent).toContain("Bought in the same company as Untrue <b>.");
    expect(card.textContent).not.toMatch(/sounds like|Fans of/i);
  });
  it("027 slice C (AC-16, AC-22): Similar by is a radiogroup of two chips under the field, 44 px each, one tab stop with the arrows moving the focus and choosing nothing; blocked, a press asks nothing and the focus stays; the line under it describes it", () => {
    const onEngine = vi.fn();
    const engines = [{ id: "walk", label: "Fans also bought" }, { id: "near", label: "Nearby albums" }];
    const props = { draft: "", engines, engine: "walk", onEngine, engineGroup: { blocked: false, line: null as string | null } };
    const { rerender, container } = render(<LikeControls {...props} />);
    const group = screen.getByRole("radiogroup", { name: "Similar by" });
    expect(container.textContent).toContain("Similar by");
    const chips = screen.getAllByRole("radio");
    expect(chips.map((c) => c.textContent)).toEqual(["Fans also bought", "Nearby albums"]);
    expect(chips.map((c) => c.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    expect(chips.map((c) => c.tabIndex)).toEqual([0, -1]);
    for (const c of chips) expect(c.style.minHeight).toBe("44px");
    // The field comes first: the switch sits under it.
    expect(screen.getByLabelText("Paste a Bandcamp link").compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    chips[0]!.focus();
    fireEvent.keyDown(chips[0]!, { key: "ArrowRight" }); expect(document.activeElement).toBe(chips[1]);
    fireEvent.keyDown(chips[1]!, { key: "ArrowRight" }); expect(document.activeElement).toBe(chips[0]);
    fireEvent.keyDown(chips[0]!, { key: "End" }); expect(document.activeElement).toBe(chips[1]);
    expect(onEngine).not.toHaveBeenCalled();
    fireEvent.click(chips[1]!); expect(onEngine).toHaveBeenCalledWith("near");
    rerender(<LikeControls {...props} engineGroup={{ blocked: true, line: "Nearby albums are made with each week's model. None yet." }} />);
    const blocked = screen.getAllByRole("radio");
    expect(blocked.map((c) => c.getAttribute("aria-disabled"))).toEqual(["true", "true"]);
    expect(blocked.some((c) => (c as HTMLButtonElement).disabled)).toBe(false);
    expect(document.activeElement).toBe(blocked[1]);
    fireEvent.click(blocked[0]!); expect(onEngine).toHaveBeenCalledTimes(1);
    const line = screen.getByText("Nearby albums are made with each week's model. None yet.");
    expect(screen.getByRole("radiogroup", { name: "Similar by" }).getAttribute("aria-describedby")).toBe(line.id);
    // Drawn in the tab's own accent, as every colour the kit draws.
    for (const c of colours(container as HTMLElement)) expect(likeTokens.has(rgba(c)), c).toBe(true);
    // Without engines there is no switch.
    rerender(<LikeControls draft="" />);
    expect(screen.queryByRole("radiogroup", { name: "Similar by" })).toBeNull();
  });
  it("LIKE carries RECS's keys, so accent() never falls back to ochre, and is far from Bandcamp's link blue", () => {
    expect(Object.keys(LIKE).sort()).toEqual(Object.keys(RECS).sort());
    expect(LIKE.ochre).toBe("#2B3566");
    expect(LIKE.ochre.toLowerCase()).not.toBe(HOST.link.toLowerCase());
  });
  it("the field: a visible label, 400 characters at most, Enter submits, Escape clears the draft, keys and pastes never leave the root", () => {
    const onSubmit = vi.fn(), onDraft = vi.fn(), onClearHidden = vi.fn();
    const { container } = render(<LikeControls draft="https://x.bandcamp.com/album/y" onDraft={onDraft} onSubmit={onSubmit} status="Looking it up…" hiddenCount={2} onClearHidden={onClearHidden} />);
    const field = screen.getByLabelText("Paste a Bandcamp link") as HTMLInputElement;
    expect(field.maxLength).toBe(400);
    expect(field.style.minHeight).toBe("44px");
    const outside = vi.fn();
    document.addEventListener("keydown", outside); document.addEventListener("paste", outside);
    fireEvent.keyDown(field, { key: "3" });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(field, { key: "Escape" });
    expect(onDraft).toHaveBeenLastCalledWith("");
    fireEvent.paste(field);
    expect(outside).not.toHaveBeenCalled();
    document.removeEventListener("keydown", outside); document.removeEventListener("paste", outside);
    fireEvent.input(field, { target: { value: "https://a.bandcamp.com" } });
    expect(onDraft).toHaveBeenLastCalledWith("https://a.bandcamp.com");
    expect(screen.getByText("Looking it up…")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onClearHidden).toHaveBeenCalled();
    for (const c of colours(container as HTMLElement)) expect(likeTokens.has(rgba(c))).toBe(true);
  });
});

// 033 W5: the rail's "Your scenes": its own checkbox rows, last in the scrolling middle, a long name cut and whole in its title.
describe("FilterRail's Your scenes (033)", () => {
  afterEach(cleanup);
  const scenes = { rows: [{ id: "s1", label: "Hypnotic groove techno with a name long enough to be cut in the rail", count: 18, on: true }, { id: "none", label: "Not in your scenes", count: 9, on: false }], more: 2, waiting: false };
  it("draws a Your scenes group of checkboxes named for their counts, with None and More; a long name keeps its whole self in title", () => {
    const onScene = vi.fn();
    render(<FilterRail shown={3} total={3} onNewOnly={() => undefined} onApply={() => undefined} scenes={scenes} onScene={onScene} />);
    const group = screen.getByRole("group", { name: "Your scenes" });
    const boxes = within(group).getAllByRole("checkbox");
    expect(boxes.map((b) => b.getAttribute("aria-label"))).toEqual(["Hypnotic groove techno with a name long enough to be cut in the rail, 18 albums", "Not in your scenes, 9 albums"]);
    expect(boxes[0]!.getAttribute("title")).toBe(scenes.rows[0]!.label);
    fireEvent.click(boxes[1]!); expect(onScene).toHaveBeenLastCalledWith("none", true, expect.anything());
    fireEvent.click(within(group).getByRole("button", { name: "None" })); expect(onScene).toHaveBeenLastCalledWith("clear", false, expect.anything());
    fireEvent.click(within(group).getByRole("button", { name: "More scenes (2)" })); expect(onScene).toHaveBeenLastCalledWith("more", true, expect.anything());
  });
});
