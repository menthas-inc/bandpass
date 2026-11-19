// The kit's recommendation pieces (009 AC-15, 2026-09-10 rework): the feed's cards and the rail's
// controls and tabs render from tokens only, carry the accent, keep 44 px hits, and name nothing in
// an attribute.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { BP, HOST, LIKE, RECS } from "@kit/theme";
import { FanCard, LikeControls, RecCard, RecommendFeed, RecsControls, ago } from "@kit/Recommend/Recommend";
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
const fan = (id: number, over: Partial<Parameters<typeof FanCard>[0]> = {}) => ({ kind: "fan" as const, id, url: "https://bandcamp.com/fantwo", label: "fantwo", sharedLine: "owns 23 of yours · 3,918 items", count: 12, ...over });
const built = (over: Partial<NonNullable<Parameters<typeof RecsControls>[0]["built"]>> = {}) => ({ line: "Built 2 h ago from 1,240 fans and 9,800 releases · Balanced · whole collection", fans: 1_240, ...over });

describe("tokens, hits and attributes", () => {
  afterEach(cleanup);
  it("renders no class or stylesheet, every colour a token, ochre never on text under 19 px, every button at least 44 px", () => {
    // The supporter thumbs are the one path that carries a stranger's name: rendered here so the guard below sees it (security review 2026-09-10 night).
    const { container } = render(<div><RecommendFeed cards={[release("a1", { thumbs: [{ url: "https://f4.bcbits.com/img/0022536411_42.jpg", href: "https://bandcamp.com/five", name: "Five" }] }), fan(2)]} accent={RECS} /><RecsControls settings={{ what: "albums", taste: 1, seed: "all" }} explore="normal" graph={{ fans: 1, items: 2 }} collecting state="idle" built={built()} /></div>);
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
    const { container } = render(<RecommendFeed cards={[release("a1"), fan(2)]} accent={RECS} />);
    const section = container.querySelector<HTMLElement>("section")!;
    expect(section.style.borderTopWidth).toBe("");
    const cards = [...section.querySelectorAll<HTMLElement>("section > div > div")].filter((d) => d.style.borderLeftWidth === "3px");
    expect(cards.length).toBe(2);
    for (const c of cards) { expect(rgba(c.style.borderLeftColor)).toBe(rgba(RECS.ochre)); expect(c.style.width).toBe("595px"); expect(rgba(c.style.background)).toBe(rgba("#ffffff")); }
    expect(screen.getByText("bought this.", { exact: false })).toBeTruthy();
    expect(screen.getByText("buys what you buy.", { exact: false })).toBeTruthy();
    expect(container.innerHTML).not.toMatch(/transition/);
  });
  it("the rail's controls carry what the feed was built from and the early line; the score and how it is made stay out of the rail (the person, 2026-09-15: no implementation detail in the UI)", () => {
    render(<RecsControls settings={{ what: "albums", taste: 1, seed: "all" }} explore="normal" graph={null} collecting={false} state="idle" built={built()} />);
    expect(screen.getByText("Built 2 h ago from 1,240 fans and 9,800 releases · Balanced · whole collection")).toBeTruthy();
    expect(screen.queryByText(/held back/)).toBeNull();
    expect(screen.queryByText("How this is scored")).toBeNull();
    expect(screen.queryByText(/seeds the walk/)).toBeNull();
    cleanup();
    render(<RecsControls settings={{ what: "albums", taste: 1, seed: "all" }} explore="normal" graph={null} collecting={false} state="idle" built={built({ fans: 12, early: true, earlyFans: 100 })} />);
    expect(screen.getByText("Early: 12 fans of the 100 it needs")).toBeTruthy();
    expect(screen.queryByText(/held back/)).toBeNull();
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

describe("RecCard and FanCard", () => {
  afterEach(cleanup);
  /** The style attribute with the font shorthand's slash unspaced, as the token writes it. */
  const style = (el: Element | null) => (el?.getAttribute("style") ?? "").replace(/\s*\/\s*/g, "/");
  it("2026-09-15: a fan card lists their recent purchases as rows that play from there, marks an album with a glyph, offers Load 20 more, and never says what Play queues", () => {
    const onPlayItem = vi.fn(); const onMore = vi.fn();
    const items = [{ id: "a1", title: "First", artist: "A", album: true, playing: true }, { id: "t2", title: "Second", artist: "B" }];
    const { container, getByRole, getByText, queryByText } = render(<RecommendFeed accent={RECS} cards={[fan(2, { items, onPlayItem, onMore, canMore: true })]} />);
    const rows = [...container.querySelectorAll("button[aria-label^='Play ']")].filter((b) => b.getAttribute("aria-label") !== "Play" && b.getAttribute("aria-label") !== "Pause");
    expect(rows.map((r) => r.getAttribute("aria-label"))).toEqual(["Play First by A, album", "Play Second by B"]); // the name says what the glyph shows (UX review 2026-09-15)
    expect(rows[0]!.getAttribute("aria-current")).toBe("true");
    expect(rows[0]!.querySelector("[aria-label='Album']")).not.toBeNull();
    expect(rows[1]!.querySelector("[aria-label='Album']")).toBeNull();
    fireEvent.click(rows[1]!); expect(onPlayItem).toHaveBeenCalledWith(1);
    fireEvent.click(getByRole("button", { name: "Load 20 more" })); expect(onMore).toHaveBeenCalledTimes(1);
    expect(queryByText(/Play queues/)).toBeNull();
    expect(container.textContent).toContain("by A");
    // 2026-09-15 evening: the glyph follows the title so the titles align; each row carries its own heart and cart, in the
    // wishlist card's compact rhythm; the list shows ten rows and scrolls for the rest.
    const glyph = rows[0]!.querySelector("[aria-label='Album']")!; const title = getByText("First");
    expect(title.compareDocumentPosition(glyph) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const list = container.querySelector("[aria-label='Their purchases']") as HTMLElement;
    expect(list.style.overflowY).toBe("auto"); expect(parseInt(list.style.maxHeight, 10)).toBeGreaterThan(0);
    const onWishlistItem = vi.fn(); const onCartItem = vi.fn();
    const items2 = [{ id: "a1", title: "First", album: true, wishlisted: true }, { id: "t2", title: "Second", cartState: "pending" as const }, { id: "t3", title: "Third", cartState: "unavailable" as const, wishlistBusy: true, owned: true }];
    const { container: c2 } = render(<RecommendFeed accent={RECS} cards={[fan(3, { items: items2, onWishlistItem, onCartItem, pricing: { index: 1, amount: 7, min: 7, currency: "USD", onChange: () => undefined, onCancel: () => undefined, onConfirm: () => undefined } })]} />);
    const { getByRole: g2, getByLabelText } = within(c2 as HTMLElement);
    fireEvent.click(g2("button", { name: "First is in your wishlist" })); expect(onWishlistItem).toHaveBeenCalledWith(0, false);
    expect(g2("button", { name: "First is in your wishlist" }).style.width).toBe("44px"); // the smallest targets in the product take the full width (UX review)
    fireEvent.click(g2("button", { name: "Add First to cart" })); expect(onCartItem).toHaveBeenCalledWith(0);
    expect(g2("button", { name: "Add Second to cart" }).getAttribute("aria-busy")).toBe("true");
    // Owned or unpurchasable (the person, 2026-09-15 night): the cart stays so the rows look alike, disabled; an owned item says so with a glyph.
    const off = g2("button", { name: "Third can't be added to cart" }); expect(off.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(off); expect(onCartItem).toHaveBeenCalledTimes(1);
    expect(c2.querySelectorAll("[aria-label='You own this']").length).toBe(1);
    const ownedGlyph = c2.querySelector("[aria-label='You own this']")!; const heart = g2("button", { name: "Add Third to your wishlist" });
    expect(ownedGlyph.closest("button")).toBeNull(); // its own slot, right of the heart (the person, 2026-09-15 night), before the cart
    expect(heart.compareDocumentPosition(ownedGlyph) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ownedGlyph.compareDocumentPosition(off) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(g2("button", { name: "Add Third to your wishlist" }).getAttribute("aria-busy")).toBe("true");
    expect(getByLabelText("Amount in USD")).toBeTruthy(); // the picker sits under the row it is for
    expect(c2.querySelectorAll("[aria-label='Their purchases'] button[aria-label^='Play ']").length).toBe(3);
  });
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
  it("the sidebar shows the release's own avatar, never the mark, with the host's follow link under it; a person card's sidebar is a blank box (2026-09-10 night)", () => {
    const onToggle = vi.fn();
    const card = (on: boolean) => release("a1", { avatarUrl: "https://f4.bcbits.com/img/0022536411_42.jpg", follow: { on, onToggle } });
    const { container, rerender } = render(<div><RecommendFeed accent={RECS} cards={[card(false), fan(2)]} /><RecsControls settings={{ what: "albums", taste: 1, seed: "all" }} explore="normal" graph={null} collecting={false} state="idle" /></div>);
    const sidebars = [...container.querySelectorAll<HTMLElement>("section > div > div:first-child")].filter((d) => d.style.width === `${HOST.sidebar}px`);
    expect(sidebars.length).toBe(2);
    const img = sidebars[0]!.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("https://f4.bcbits.com/img/0022536411_42.jpg"); expect(img.style.width).toBe(`${HOST.avatar}px`); expect(img.style.height).toBe(`${HOST.avatar}px`);
    expect(sidebars[0]!.querySelector("svg")).toBeNull(); expect(sidebars[1]!.querySelector("svg")).toBeNull(); expect(sidebars[1]!.querySelector("img")).toBeNull();
    rerender(<div><RecommendFeed accent={RECS} cards={[fan(3, { avatarUrl: "https://f4.bcbits.com/img/0000000123_42.jpg" })]} /></div>);
    const fanSidebar = [...container.querySelectorAll<HTMLElement>("section > div > div:first-child")].find((d) => d.style.width === `${HOST.sidebar}px`)!;
    expect(fanSidebar.querySelector("img")!.getAttribute("src")).toBe("https://f4.bcbits.com/img/0000000123_42.jpg");
    rerender(<div><RecommendFeed accent={RECS} cards={[card(false), fan(2)]} /><RecsControls settings={{ what: "albums", taste: 1, seed: "all" }} explore="normal" graph={null} collecting={false} state="idle" /></div>);
    const follow = within(sidebars[0]!).getByRole("button", { name: "Follow" });
    expect(rgba(follow.style.color)).toBe(rgba(HOST.sidebarFollow)); expect(follow.style.fontSize).toBe("11px"); expect(follow.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(follow); expect(onToggle).toHaveBeenCalledWith(true);
    rerender(<div><RecommendFeed accent={RECS} cards={[card(true), fan(2)]} /></div>);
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
  it("a person card keeps the frame: the sidebar, the title line with the slug as a link, the body, Play, Follow, Not for me, and the footer", () => {
    const { container } = render(<RecommendFeed accent={RECS} cards={[fan(2, { unownedLine: "12 recent purchases you don't own", footer: "recommended · owns 23 of yours" })]} />);
    const card = [...container.querySelectorAll<HTMLElement>("section > div > div")].find((d) => d.style.borderLeftWidth === "3px")!;
    expect((card.parentElement!.firstElementChild as HTMLElement).style.width).toBe(`${HOST.sidebar}px`);
    const slug = screen.getByText("fantwo") as HTMLAnchorElement;
    expect(slug.tagName).toBe("A"); expect(style(slug)).toMatch(/font-weight:\s*700/);
    expect(slug.parentElement!.textContent).toBe("fantwo buys what you buy.");
    expect(style(screen.getByText("fan to follow"))).toContain(HOST.stamp);
    expect(screen.getByText("owns 23 of yours · 3,918 items")).toBeTruthy(); expect(screen.getByText("12 recent purchases you don't own")).toBeTruthy();
    expect([...card.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim())).toEqual(["Play", "Follow", "Not for me"]);
    const footer = screen.getByText("recommended · owns 23 of yours").closest("div")!;
    expect(rgba(footer.style.background)).toBe(rgba(HOST.tagrow)); expect(footer).toBe(card.lastElementChild);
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
  it("a fan card names the fan as a link or plain text, plays only with purchases, follows with the busy and error states", () => {
    const onPlay = vi.fn(); const onFollow = vi.fn();
    const { rerender } = render(<FanCard {...fan(2, { onPlay, onFollow })} />);
    expect((screen.getByText("fantwo") as HTMLAnchorElement).href).toBe("https://bandcamp.com/fantwo");
    expect(screen.queryByText(/Play queues/)).toBeNull(); // gone 2026-09-15: the list itself says what plays
    fireEvent.click(screen.getByRole("button", { name: "Play" })); expect(onPlay).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Follow" })); expect(onFollow).toHaveBeenCalledWith(true);
    rerender(<FanCard {...fan(2, { url: null, label: "A fan", count: 0, followBusy: true })} />);
    expect(screen.getByText("A fan").tagName).toBe("SPAN");
    expect(screen.getByText("Nothing to play yet")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Play" }) as HTMLButtonElement).disabled).toBe(false); expect(screen.getByRole("button", { name: "Play" }).getAttribute("aria-disabled")).toBe("true"); // aria, never natively disabled (UX review 2026-09-10 night)
    const following = screen.getByRole("button", { name: "Following…" });
    expect(following.getAttribute("aria-disabled")).toBe("true");
    rerender(<FanCard {...fan(2, { following: true, followError: "Could not follow. Try again" })} />);
    expect(screen.getByText("Could not follow. Try again")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Following" })).toBeTruthy();
  });
});

describe("FanCard's list follows the playing row (2026-10-07)", () => {
  it("a playing row below the ten shown scrolls into view in the list, and again when play moves on", () => {
    const calls: string[] = [];
    const orig = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { calls.push(this.getAttribute("aria-label") ?? ""); };
    try {
      const items = (playing: number) => Array.from({ length: 15 }, (_, i) => ({ id: `a${i}`, title: `Pick ${i}`, playing: i === playing }));
      const { rerender } = render(<RecommendFeed accent={RECS} cards={[fan(2, { items: items(12) })]} />);
      expect(calls).toEqual(["Play Pick 12"]);
      rerender(<RecommendFeed accent={RECS} cards={[fan(2, { items: items(13) })]} />);
      expect(calls).toEqual(["Play Pick 12", "Play Pick 13"]);
    } finally { Element.prototype.scrollIntoView = orig; }
  });
});

describe("RecsControls while a build runs (live pass 2026-11-19: a build showed no count of its own)", () => {
  afterEach(cleanup);
  it("names the step and counts it", () => {
    const { container } = render(<RecsControls settings={{ what: "albums", taste: 1, seed: "all" }} explore="normal" graph={null} state="generating" step="Ranking · 2 of 3" collecting={false} onChange={() => undefined} onOpenOptions={() => undefined} />);
    expect(container.textContent).toContain("Building the feed · Ranking · 2 of 3");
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
    fireEvent.pointerEnter(root);
    rerender(rail(null));
    expect(row()).not.toBeNull();                                                   // the queue emptied: the row stays while the pointer is here
    rerender(rail({ ...job, done: 4 }));
    expect(row()!.textContent).toContain("4 of 10");                                  // and still reads the queue while it shows
    fireEvent.pointerLeave(root);
    rerender(rail(null));
    expect(row()).toBeNull();
    fireEvent.pointerEnter(root);
    rerender(rail(job));
    expect(row()).toBeNull();                                                       // a job that starts under the pointer waits for it to leave
    fireEvent.pointerLeave(root);
    expect(row()).not.toBeNull();
  });
});

describe("FilterRail's order direction (2026-10-07)", () => {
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
  it("each segmented press reports the new settings; the seed line explains the window; hidden offers Clear", () => {
    const onChange = vi.fn(); const onClearHidden = vi.fn();
    render(<RecsControls settings={{ what: "albums", taste: 1, seed: "all" }} explore="wide" graph={{ fans: 1_240, items: 9_800 }} collecting="collecting buyer lists · 312 of 1,916" state="idle" hiddenCount={2} onChange={onChange} onClearHidden={onClearHidden} />);
    fireEvent.click(screen.getByRole("radio", { name: "Fans" })); expect(onChange).toHaveBeenLastCalledWith({ what: "fans", taste: 1, seed: "all" });
    // 012: three sources, no Both.
    fireEvent.click(screen.getByRole("radio", { name: "Labels" })); expect(onChange).toHaveBeenLastCalledWith({ what: "labels", taste: 1, seed: "all" });
    expect(screen.getByRole("radio", { name: "Albums" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("radio", { name: "Both" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Releases" })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Adventurous" })); expect(onChange).toHaveBeenLastCalledWith({ what: "albums", taste: 2, seed: "all" });
    fireEvent.click(screen.getByRole("radio", { name: "Last 30 days" })); expect(onChange).toHaveBeenLastCalledWith({ what: "albums", taste: 1, seed: "30d" });
    // 010: the counts on one line, the pass's clause on its own under it.
    expect(screen.getByText(/^1,240 fans · /)).toBeTruthy();
    expect(screen.getByText("collecting buyer lists · 312 of 1,916")).toBeTruthy();
    expect(screen.getByText(/Exploration wide/)).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Count" })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Recent" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear" })); expect(onClearHidden).toHaveBeenCalled();
  });
  it("the rail shows the two tabs only when given, switches on a press, draws the recs controls in the recs tab with Build feed in the footer, and takes the accent", () => {
    const onSwitch = vi.fn(); const onApply = vi.fn();
    const { container, rerender } = render(<FilterRail shown={3} total={3} tabs={{ active: "feed", onSwitch }} onApply={onApply} />);
    const tabs = within(container as HTMLElement).getByRole("tablist", { name: "Feed source" });
    expect(within(tabs).getByRole("tab", { name: "Feed" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(within(tabs).getByRole("tab", { name: "Recommendations" }));
    expect(onSwitch).toHaveBeenCalledWith("recs");
    // A tablist: one tab stop, the arrows move the selection (UX review 2026-09-10).
    expect(within(tabs).getByRole("tab", { name: "Feed" }).getAttribute("tabindex")).toBe("0"); expect(within(tabs).getByRole("tab", { name: "Recommendations" }).getAttribute("tabindex")).toBe("-1");
    onSwitch.mockClear(); fireEvent.keyDown(within(tabs).getByRole("tab", { name: "Feed" }), { key: "ArrowRight" }); expect(onSwitch).toHaveBeenCalledWith("recs");
    onSwitch.mockClear(); fireEvent.keyDown(within(tabs).getByRole("tab", { name: "Feed" }), { key: "ArrowLeft" }); expect(onSwitch).toHaveBeenCalledWith("recs");
    onSwitch.mockClear(); fireEvent.keyDown(within(tabs).getByRole("tab", { name: "Feed" }), { key: "End" }); expect(onSwitch).toHaveBeenCalledWith("recs");
    expect(screen.getByRole("button", { name: "Rebuild feed" })).toBeTruthy();
    rerender(<FilterRail shown={0} total={0} tabs={{ active: "recs", onSwitch }} accent={RECS} applyLabel="Build feed" onApply={onApply} recs={{ settings: { what: "albums", taste: 1, seed: "all" }, explore: "normal", graph: null, collecting: false, state: "idle" }} filters={[{ id: "purchasable", label: "Purchasable", on: false }]} />);
    expect(container.querySelector('[data-bandpass-row="recs-controls"]')).toBeTruthy();
    expect(screen.getByRole("button", { name: "Build feed" })).toBeTruthy();
    const root = container.firstElementChild as HTMLElement;
    expect(rgba(root.style.borderTopColor)).toBe(rgba(RECS.ochre));
    expect(screen.getByText("Purchasable")).toBeTruthy();
    rerender(<FilterRail shown={0} total={0} tabs={{ active: "recs", onSwitch }} accent={RECS} applyLabel="Build feed" applyDisabled onApply={onApply} />);
    const idle = screen.getByRole("button", { name: "Build feed" });
    expect(idle.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(idle);
    // 019 UX review: the press still reaches the caller, which says why nothing happens.
    expect(onApply).toHaveBeenCalledTimes(1);
    rerender(<FilterRail shown={3} total={3} />);
    expect(container.querySelector('[role="tablist"]')).toBeNull();
    expect(rgba(root.style.borderTopColor)).toBe(rgba(BP.ochre));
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
  it("draws three tabs, Feed · Recs · Like this, on one line each, and two tabs without `like`", () => {
    const { rerender } = render(<FilterRail shown={0} total={0} tabs={{ active: "like", like: true, onSwitch: () => undefined }} accent={LIKE} onApply={() => undefined} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Feed", "Recs", "Like this"]);
    expect(tabs[2]!.getAttribute("aria-selected")).toBe("true");
    for (const t of tabs) { expect(t.style.whiteSpace).toBe("nowrap"); expect(t.style.minHeight).toBe("44px"); }
    expect(rgba(tabs[2]!.style.background)).toBe(rgba(LIKE.ochreLight));
    rerender(<FilterRail shown={0} total={0} tabs={{ active: "feed", onSwitch: () => undefined }} onApply={() => undefined} />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Feed", "Recommendations"]);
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
  it("020: the status line's button follows its sentence, is 44 px tall, and hands focus to Find similar when pressed; the note says where and when the list was built", () => {
    const onPress = vi.fn();
    const like = { draft: "", status: "The server did not answer.", tone: "error" as const, action: { label: "Use this browser instead", onPress }, note: "Last built 12 Nov" };
    const { rerender } = render(<FilterRail filters={[]} tabs={{ active: "like", like: true, onSwitch: () => undefined }} like={like} applyLabel="Find similar" accent={LIKE} />);
    const button = screen.getByRole("button", { name: "Use this browser instead" });
    const sentence = screen.getByText("The server did not answer.");
    expect(sentence.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button.style.minHeight).toBe("44px");
    expect(rgba(screen.getByText("Last built 12 Nov").style.color)).toBe(rgba(BP.muted));
    // A press that was not taken (a Recs build is running) leaves focus on the button, which stays.
    onPress.mockReturnValueOnce(false); button.focus(); fireEvent.click(button);
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Find similar" }));
    // With no action and no note, neither is drawn.
    rerender(<FilterRail filters={[]} tabs={{ active: "like", like: true, onSwitch: () => undefined }} like={{ draft: "", status: "Using this browser's own data." }} applyLabel="Find similar" accent={LIKE} />);
    expect(screen.queryByRole("button", { name: "Use this browser instead" })).toBeNull(); expect(screen.queryByText("Last built 12 Nov")).toBeNull();
  });
  it("live pass 2026-11-10: a story card's track list is shown whole, with no inner scroll to trap the wheel", () => {
    const tracks = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, n: i + 1, title: `T${i + 1}`, duration: 100 }));
    const { container } = render(<RecommendFeed accent={LIKE} cards={[release("a1", { extras: { tracks, trackCount: 12 } })]} />);
    const scrollers = [...container.querySelectorAll<HTMLElement>("*")].filter((el) => el.style.overflowY === "auto" || el.style.overflowY === "scroll");
    expect(scrollers).toEqual([]);
    expect(container.textContent).toContain("T12");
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
