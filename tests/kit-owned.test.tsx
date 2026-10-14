// Tweak 2026-10-14: what the person owns is marked in the card's track list, the album drawer and the bar; the
// recommendation card's play control is the feed's (Bandcamp's dark square at rest, our ochre cover and chip in the player).
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, within } from "@testing-library/preact";
import { WishlistExtras } from "@kit/WishlistExtras/WishlistExtras";
import { AlbumDrawer } from "@kit/AlbumDrawer/AlbumDrawer";
import { PlayerBar } from "@kit/PlayerBar/PlayerBar";
import { RecCard } from "@kit/Recommend/Recommend";
import { BP, HOST } from "@kit/theme";

const colour = (c: string) => { const p = document.createElement("div"); p.style.background = c; return p.style.background; };
const tracks = [{ id: 1, n: 1, title: "One", duration: 100, price: 1 }, { id: 2, n: 2, title: "Two", duration: 100, price: 1 }];

describe("owned marks", () => {
  afterEach(cleanup);
  it("a track list row the person owns carries the owned glyph, says so in its name, and offers no buy", () => {
    const { getByRole, queryByRole } = render(<WishlistExtras tracks={tracks} trackStates={{ 1: "owned", 2: "idle" }} onBuyTrack={() => undefined} />);
    const row = getByRole("button", { name: "1. One, 1:40, you own this" });
    expect(within(row).getByRole("img", { name: "You own this" })).toBeTruthy();
    expect(queryByRole("button", { name: /Add One to cart/ })).toBeNull();
    expect(queryByRole("button", { name: /Add Two to cart/ })).not.toBeNull();
  });
  it("the album drawer marks an owned track in its own slot between the heart and the disabled cart, as the fan card's rows", () => {
    const { container, getAllByRole } = render(<AlbumDrawer album={{ title: "A" }} tracks={[{ id: 1, n: 1, title: "One", duration: 5 }, { id: 2, n: 2, title: "Two", duration: 5, price: 1 }]} currency="USD" ownedIds={[1]} onCartTrack={() => undefined} onWishlistTrack={() => undefined} />);
    expect(getAllByRole("img", { name: "You own this" }).length).toBe(1);
    const owned = getAllByRole("img", { name: "You own this" })[0]!.parentElement!.parentElement!;
    const kids = [...owned.children].map((c) => c.getAttribute("aria-label") ?? c.querySelector("[aria-label]")?.getAttribute("aria-label"));
    expect(kids).toEqual(["Play One", "Add One to your wishlist", "You own this", "One can't be added to cart"]);
    // The slot stays on a row the person does not own, so the carts align.
    const rows = [...container.querySelectorAll("button[aria-label^='Play ']")].map((b) => b.parentElement!);
    expect(rows[0]!.children.length).toBe(rows[1]!.children.length);
  });
  it("the bar marks a track the person owns after its title", () => {
    const { getByRole, queryByRole, rerender } = render(<PlayerBar track={{ id: 1, title: "One", artist: "Band" }} owned />);
    expect(getByRole("img", { name: "You own this" })).toBeTruthy();
    rerender(<PlayerBar track={{ id: 1, title: "One", artist: "Band" }} />);
    expect(queryByRole("img", { name: "You own this" })).toBeNull();
  });
});

describe("the recommendation card's play control is the feed's", () => {
  afterEach(cleanup);
  const card = (over: Partial<Parameters<typeof RecCard>[0]> = {}) => <RecCard id="a1" title="T" artist="A" artUrl={null} itemUrl={null} reason="r" {...over} />;
  it("at rest: Bandcamp's own dark square with the white triangle, 50 px, 8 px in from the art's bottom left, and no chip", () => {
    const { getByRole, container } = render(card());
    const play = getByRole("button", { name: "Play" });
    expect(play.style.background).toBe(colour(HOST.playBg));
    expect(play.style.left).toBe(`${HOST.playInset}px`); expect(play.style.bottom).toBe(`${HOST.playInset}px`);
    expect(play.style.width).toBe(`${HOST.play}px`); expect(play.style.minHeight).toBe(`${HOST.play}px`);
    const ink = document.createElement("div"); ink.style.color = HOST.playGlyph;
    expect(play.style.color).toBe(ink.style.color); expect(play.querySelector("polygon")).not.toBeNull();
    expect(container.textContent).not.toMatch(/playing|paused/);
  });
  it("playing: the ochre cover with the pause bars on the same square, and the playing chip first in the art's top row, before heard", () => {
    const { getByRole, getByText } = render(card({ playing: true, heard: true }));
    const pause = getByRole("button", { name: "Pause" });
    expect(pause.style.background).toBe(colour(BP.ochreLight));
    expect(pause.style.left).toBe(`${HOST.playInset}px`);
    const chip = getByText("playing").parentElement!;
    const heard = getByRole("img", { name: "Heard" });
    expect(chip.compareDocumentPosition(heard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chip.parentElement).toBe(heard.parentElement);
  });
  it("paused in the player: the cover stays ochre with the play glyph, and the chip reads paused", () => {
    const { getByRole, getByText } = render(card({ paused: true }));
    expect(getByRole("button", { name: "Play" }).style.background).toBe(colour(BP.ochreLight));
    expect(getByText("paused")).toBeTruthy();
  });
});
