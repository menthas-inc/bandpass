import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/preact";
import { PlayerBar } from "@kit/PlayerBar/PlayerBar";
import { QueueDrawer } from "@kit/QueueDrawer/QueueDrawer";
import { AlbumDrawer } from "@kit/AlbumDrawer/AlbumDrawer";
import { Scrubber } from "@kit/Scrubber/Scrubber";
import { FeedReceipt, NowPlaying, QueueButton } from "@kit/FeedMarks/FeedMarks";
import { MiniPlayer } from "@kit/MiniPlayer/MiniPlayer";

const track = { id: 1, title: "Track", artist: "Band", album: "Album", artUrl: "https://f4.bcbits.com/img/a1_3.jpg", duration: 200 };

describe("PlayerBar (004 AC-7, AC-8, AC-12)", () => {
  afterEach(cleanup);
  it("draws a vertical volume column at the right when asked: a slider above a speaker button; arrows and the wheel step it; the speaker mutes and restores (2026-09-09)", () => {
    const onVolume = vi.fn();
    const { container, getByRole, getByLabelText, rerender } = render(<PlayerBar track={track} playing volume={0.6} onVolume={onVolume} />);
    const col = container.querySelector("[data-bandpass-volume]") as HTMLElement;
    expect(col).toBeTruthy();
    expect(col.style.width).toBe("44px");
    const slider = getByRole("slider", { name: "Volume" }) as HTMLElement;
    expect(slider.getAttribute("aria-orientation")).toBe("vertical");
    expect(slider.getAttribute("aria-valuenow")).toBe("60");
    expect(slider.getAttribute("aria-valuemax")).toBe("100");
    expect(slider.getAttribute("tabindex")).toBe("0");
    const speaker = getByLabelText("Mute") as HTMLElement;
    expect(speaker.tagName).toBe("BUTTON");
    expect(parseInt(speaker.style.height)).toBeGreaterThanOrEqual(44);
    // The speaker sits below the slider.
    expect(slider.compareDocumentPosition(speaker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.keyDown(slider, { key: "ArrowUp" });
    expect(onVolume).toHaveBeenLastCalledWith(0.65);
    fireEvent.keyDown(slider, { key: "ArrowDown" });
    expect(onVolume).toHaveBeenLastCalledWith(0.55);
    fireEvent.keyDown(slider, { key: "End" });
    expect(onVolume).toHaveBeenLastCalledWith(1);
    fireEvent.keyDown(slider, { key: "Home" });
    expect(onVolume).toHaveBeenLastCalledWith(0);
    fireEvent.wheel(slider, { deltaY: -100 });
    expect(onVolume).toHaveBeenLastCalledWith(0.65);
    fireEvent.click(speaker);
    expect(onVolume).toHaveBeenLastCalledWith(0);
    rerender(<PlayerBar track={track} playing volume={0} onVolume={onVolume} />);
    expect(getByRole("slider", { name: "Volume" }).getAttribute("aria-valuenow")).toBe("0");
    fireEvent.click(getByLabelText("Unmute"));
    expect(onVolume).toHaveBeenLastCalledWith(0.6);
    // Without a handler there is no column.
    rerender(<PlayerBar track={track} playing />);
    expect(container.querySelector("[data-bandpass-volume]")).toBeNull();
  });
  it("every control is a named button of at least 44 px; art is an img; the drawer pills carry expanded state", () => {
    const { container, getByLabelText } = render(<PlayerBar track={track} playing albumCount={9} drawer="queue" onDrawer={() => undefined}><div>drawer</div></PlayerBar>);
    for (const b of container.querySelectorAll("button")) {
      expect(b.getAttribute("aria-label") || b.textContent!.trim()).toBeTruthy();
      const h = parseInt((b as HTMLElement).style.height || (b as HTMLElement).style.minHeight || "0");
      expect(h).toBeGreaterThanOrEqual(44);
    }
    expect(container.querySelector("img")!.getAttribute("src")).toBe(track.artUrl);
    expect(container.querySelector("[style*='url(']")).toBeNull();
    expect(getByLabelText("Pause")).toBeTruthy();
    const queuePill = Array.from(container.querySelectorAll("button")).find((b) => /^Que( · \d+)?$/.test(b.textContent ?? ""))!;
    expect(queuePill.getAttribute("aria-expanded")).toBe("true");
    expect(queuePill.getAttribute("aria-controls")).toBe("bp-drawer");
    expect(container.querySelector("#bp-drawer")!.getAttribute("role")).toBe("region");
  });
  it("joins artist and album with a middle dot, says Nothing playing without a track, and ships no em-dash", () => {
    const { container, rerender } = render(<PlayerBar track={track} />);
    expect(container.textContent).toContain("Band · Album");
    expect(container.textContent).not.toContain("\u2014");
    rerender(<PlayerBar track={{}} />);
    expect(container.textContent).toContain("Nothing playing");
    expect(container.textContent).not.toContain("\u2014");
  });
  it("shows the second line as loading, restored, or a note, disables next at the end, and announces", () => {
    const { container, rerender } = render(<PlayerBar track={track} busy />);
    expect(container.textContent).toContain("Loading…");
    rerender(<PlayerBar track={track} restored />);
    expect(container.textContent).toContain("Paused where you left it");
    rerender(<PlayerBar track={track} note="End of the feed" nextDisabled announce="Now playing Track by Band" />);
    expect(container.textContent).toContain("End of the feed");
    expect((container.querySelector("[aria-label='Next track']") as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector("[role=status]")!.textContent).toBe("Now playing Track by Band");
  });
  it("the scrubber shows its focus and seeks from the keyboard", async () => {
    const onSeek = vi.fn();
    const { getByRole } = render(<Scrubber position={10} duration={100} onSeek={onSeek} />);
    const slider = getByRole("slider") as HTMLElement;
    fireEvent.focusIn(slider); // preact/compat listens for focusin, which a real focus also fires
    await new Promise((r) => setTimeout(r, 0));
    expect(slider.style.boxShadow).not.toBe("none");
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(onSeek).toHaveBeenCalledWith(15);
  });
});

describe("drawers and card controls (004 AC-5, AC-11)", () => {
  afterEach(cleanup);
  it("queue rows are play and remove buttons, always present", () => {
    const onPlay = vi.fn(), onRemove = vi.fn();
    const { container, getByLabelText } = render(<QueueDrawer tracks={[{ id: 1, title: "A", artist: "B", duration: 10 }]} onPlay={onPlay} onRemove={onRemove} />);
    fireEvent.click(getByLabelText("Play A"));
    fireEvent.click(getByLabelText("Remove A from queue"));
    expect(onPlay).toHaveBeenCalled(); expect(onRemove).toHaveBeenCalled();
    expect(container.querySelectorAll("[style*='visibility: hidden']").length).toBe(0);
  });
  it("album rows are buttons marking the current track; wishlist shows pending", () => {
    const onPlayTrack = vi.fn();
    const { getByLabelText, container } = render(<AlbumDrawer album={{ title: "Album" }} tracks={[{ id: 1, n: 1, title: "One", duration: 5 }, { id: 2, n: 2, title: "Two", duration: 5 }]} currentId={2} wishlistPending onPlayTrack={onPlayTrack} onWishlist={() => undefined} />);
    fireEvent.click(getByLabelText("Play One"));
    expect(onPlayTrack).toHaveBeenCalled();
    expect(getByLabelText("Play Two").getAttribute("aria-current")).toBe("true");
    expect(Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "Wishlist album")!.getAttribute("aria-busy")).toBe("true");
  });
  it("NowPlaying and QueueButton and MiniPlayer read as designed", () => {
    const onClick = vi.fn(), onPlayPause = vi.fn();
    const { container, getByLabelText, rerender } = render(<div><NowPlaying inline /><QueueButton onClick={onClick} /><MiniPlayer title="T" artist="A" playing onPlayPause={onPlayPause} /></div>);
    expect(container.textContent).toContain("playing");
    fireEvent.click(getByLabelText("Queue in Bandpass"));
    expect(onClick).toHaveBeenCalled();
    fireEvent.click(getByLabelText("Pause"));
    expect(onPlayPause).toHaveBeenCalled();
    rerender(<div><QueueButton queued /><MiniPlayer title="T" needsFeed onOpenFeed={() => undefined} /></div>);
    expect(getByLabelText("Queued in Bandpass").getAttribute("aria-disabled")).toBe("true");
    expect(container.textContent).toContain("Open the feed or your wishlist to resume");
  });
});

describe("follow control (004 AC-19)", () => {
  afterEach(cleanup);
  it("the bar's Follow is a pressed-state icon button, 44 px, pending while it goes; hidden without a handler (an icon since 2026-09-08)", () => {
    const onFollow = vi.fn();
    const { container, rerender } = render(<PlayerBar track={track} following={false} onFollow={onFollow} fixed={false} />);
    const pill = container.querySelector<HTMLButtonElement>("button[aria-pressed]")!;
    expect(pill.textContent!.trim()).toBe("");
    expect(pill.querySelector("svg")).not.toBeNull();
    expect(pill.getAttribute("aria-pressed")).toBe("false");
    expect(pill.getAttribute("aria-label")).toBe("Follow Band");
    expect(parseInt(pill.style.height, 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(pill);
    expect(onFollow).toHaveBeenCalledTimes(1);
    rerender(<PlayerBar track={track} following followPending onFollow={onFollow} fixed={false} />);
    const on = container.querySelector<HTMLButtonElement>("button[aria-pressed]")!;
    expect(on.getAttribute("aria-pressed")).toBe("true");
    expect(on.getAttribute("aria-busy")).toBe("true");
    rerender(<PlayerBar track={track} fixed={false} />);
    expect(container.querySelector("button[aria-pressed]")).toBeNull();
  });
  it("the album drawer's follow button reads the state and presses through", () => {
    const onFollow = vi.fn();
    const { container } = render(<AlbumDrawer album={{ title: "Album", artist: "Band" }} tracks={[{ id: 1, n: 1, title: "One", duration: 5 }]} following onFollow={onFollow} onWishlist={() => undefined} />);
    const btn = container.querySelector<HTMLButtonElement>("button[aria-pressed]")!;
    expect(btn.textContent).toBe("Following");
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(btn);
    expect(onFollow).toHaveBeenCalledTimes(1);
  });
});

describe("narrow bar (2026-09-08): flexible title, one-column drawers", () => {
  afterEach(cleanup);
  it("the title block flexes instead of holding 232 px, so the bar fits a 774 px host", () => {
    const { container } = render(<PlayerBar track={track} fixed={false} />);
    const title = Array.from(container.querySelectorAll<HTMLElement>("div")).find((d) => d.textContent === "Track" && d.parentElement!.textContent!.includes("Band"))!.parentElement!;
    expect(title.style.width).toBe("");
    expect(title.style.flex).toMatch(/^1 1/);
    expect(title.style.minWidth).toBe("0px");
  });
  it("drawers take columns and maxHeight from the caller", () => {
    const tracks = [{ id: 1, n: 1, title: "One", duration: 5 }, { id: 2, n: 2, title: "Two", duration: 5 }];
    const a = render(<AlbumDrawer album={{ title: "A" }} tracks={tracks} columns={1} maxHeight={352} />);
    const ag = a.container.querySelector<HTMLElement>("[style*='grid-template-columns']")!;
    expect(ag.style.gridTemplateColumns).toBe("repeat(1, minmax(0,1fr))");
    expect(ag.style.maxHeight).toBe("352px");
    const q = render(<QueueDrawer tracks={[{ id: 1, title: "Q", artist: "B", duration: 5 }]} columns={1} maxHeight={352} />);
    const qg = q.container.querySelector<HTMLElement>("[style*='grid-template-columns']")!;
    expect(qg.style.gridTemplateColumns).toBe("repeat(1, minmax(0,1fr))");
    expect(qg.style.maxHeight).toBe("352px");
  });
});

describe("album drawer header in the narrow bar (2026-09-08)", () => {
  afterEach(cleanup);
  it("keeps each action on one line and lets the row wrap under the title instead", () => {
    const { container } = render(<AlbumDrawer album={{ title: "A", artist: "B" }} tracks={[{ id: 1, n: 1, title: "One", duration: 5 }]} following onFollow={() => undefined} onOpen={() => undefined} onWishlist={() => undefined} />);
    // Queue all is gone (2026-09-14); the wishlist button stands in the same row.
    const wishlist = Array.from(container.querySelectorAll<HTMLElement>("button")).find((b) => b.textContent === "Wishlist album")!;
    expect(wishlist.style.whiteSpace).toBe("nowrap");
    const header = wishlist.parentElement!.parentElement!;
    expect(header.style.flexWrap).toBe("wrap");
  });
});

describe("album drawer without the wishlist action (tweak 2026-09-08)", () => {
  afterEach(cleanup);
  it("shows no Wishlist album button when the caller passes no handler; the heart on the bar covers it", () => {
    const { container } = render(<AlbumDrawer album={{ title: "A" }} tracks={[{ id: 1, n: 1, title: "One", duration: 5 }]} />);
    expect(Array.from(container.querySelectorAll("button")).some((b) => /Wishlist/.test(b.textContent ?? ""))).toBe(false);
  });
});

describe("queue drawer with history and what comes next (tweak 2026-09-08)", () => {
  afterEach(cleanup);
  it("renders played rows as plain rows, the current with aria-current, queued and upcoming rows as buttons with remove or skip", () => {
    const onSkip = vi.fn(), onPlayUpcoming = vi.fn(), onRemove = vi.fn();
    const q = { id: 7, title: "Queued", artist: "Other", duration: 50 };
    const { container } = render(<QueueDrawer history={[{ id: 3, title: "Before", artist: "Band", duration: 80 }]} current={{ id: 1, title: "Song", artist: "Band", duration: 100 }} tracks={[q]} upcoming={[{ key: "a44", title: "Next album", artist: "Band" }]} onRemove={onRemove} onSkipUpcoming={onSkip} onPlayUpcoming={onPlayUpcoming} />);
    expect(container.querySelector("[aria-current='true']")!.textContent).toContain("Song");
    expect(container.querySelector("button[aria-label='Play Before']")).toBeNull();
    expect(container.textContent).toContain("Before");
    fireEvent.click(container.querySelector("button[aria-label='Skip Next album']")!);
    expect(onSkip.mock.calls[0]![0]).toEqual({ key: "a44", title: "Next album", artist: "Band" });
    fireEvent.click(container.querySelector("button[aria-label='Play Next album']")!);
    expect(onPlayUpcoming).toHaveBeenCalled();
    fireEvent.click(container.querySelector("button[aria-label='Remove Queued from queue']")!);
    expect(onRemove).toHaveBeenCalledWith(q, 0);
    expect(container.textContent).toContain("2 next");
  });
  it("the pills read Albm and Que with their counts (tweak 2026-09-09); albumPill keeps the Album pill before its count is known; no Album pill with neither", () => {
    const texts = (c: Element) => Array.from(c.querySelectorAll("button")).map((b) => b.textContent);
    const { container, rerender } = render(<PlayerBar track={track} albumCount={9} onDrawer={() => undefined} fixed={false} />);
    expect(texts(container)).toContain("Albm · 9");
    expect(texts(container)).toContain("Que"); // the pill carries no count (the person, 2026-09-14 evening)
    expect(container.textContent).not.toMatch(/Album ·|Queue/);
    rerender(<PlayerBar track={track} albumPill onDrawer={() => undefined} fixed={false} />);
    expect(texts(container)).toContain("Albm");
    expect(texts(container)).toContain("Que");
    rerender(<PlayerBar track={track} albumCount={0} onDrawer={() => undefined} fixed={false} />);
    expect(texts(container).some((t) => /^Albm/.test(t ?? ""))).toBe(false);
  });
  it("the Queue pill shows without a count when nothing is queued", () => {
    const { container } = render(<PlayerBar track={track} onDrawer={() => undefined} fixed={false} />);
    expect(Array.from(container.querySelectorAll("button")).some((b) => b.textContent === "Que")).toBe(true);
  });
});

describe("cart and follow as icons (tweak 2026-09-08)", () => {
  afterEach(cleanup);
  it("the receipt names hidden duplicates, singular and plural (the person, 2026-09-14: one card per item)", () => {
    const { container, rerender } = render(<FeedReceipt shown={28} total={30} duplicatesHidden={2} />);
    expect(container.textContent).toContain("2 duplicates hidden");
    rerender(<FeedReceipt shown={29} total={30} duplicatesHidden={1} />);
    expect(container.textContent).toContain("1 duplicate hidden");
    rerender(<FeedReceipt shown={30} total={30} />);
    expect(container.textContent).not.toContain("duplicate");
  });
  it("the open button keeps its place when there is no link (disabled, never absent) so the transport never shifts under the pointer; the pills carry full names (usability run 2, 2026-09-14)", () => {
    const { container, rerender } = render(<PlayerBar track={track} onDrawer={() => undefined} albumPill fixed={false} />);
    const open = () => container.querySelector<HTMLButtonElement>("button[aria-label='Open on Bandcamp in a new tab']")!;
    expect(open()).not.toBeNull();
    expect(open().disabled).toBe(true);
    rerender(<PlayerBar track={track} onOpen={() => undefined} onDrawer={() => undefined} albumPill fixed={false} />);
    expect(open().disabled).toBe(false);
    expect(container.querySelector("button[aria-label='Queue']")!.textContent).toBe("Que");
    expect(container.querySelector("button[aria-label='Album']")!.textContent).toBe("Albm");
  });
  it("the bar shows a dollar-sign button named with the price, an in-cart state, and an icon follow button; nothing without handlers", () => {
    const onCart = vi.fn(), onFollow = vi.fn();
    const { container, rerender } = render(<PlayerBar track={track} cartLabel="Add Album to cart · $9" onCart={onCart} following onFollow={onFollow} fixed={false} />);
    const cart = container.querySelector<HTMLButtonElement>("button[aria-label='Add Album to cart · $9']")!;
    expect(cart.querySelector("svg")).not.toBeNull();
    fireEvent.click(cart);
    expect(onCart).toHaveBeenCalledTimes(1);
    const follow = container.querySelector<HTMLButtonElement>("button[aria-pressed='true']")!;
    expect(follow.getAttribute("aria-label")).toBe("Following Band"); // the name carries the state too (UX review 2026-09-14 evening)
    expect(follow.textContent!.trim()).toBe("");
    rerender(<PlayerBar track={track} inCart cartLabel="In your cart" onCart={onCart} fixed={false} />);
    expect(container.querySelector("button[aria-label='In your cart']")!.getAttribute("aria-pressed")).toBe("true");
    rerender(<PlayerBar track={track} fixed={false} />);
    expect(container.querySelector("button[aria-label^='Add Album']")).toBeNull();
  });
  it("album rows carry a cart button each, named with the track's price, marked when in the cart", () => {
    const onCartTrack = vi.fn();
    const tracks = [{ id: 1, n: 1, title: "One", duration: 5, price: 1.5 }, { id: 2, n: 2, title: "Two", duration: 5, price: 1.5 }];
    const { container } = render(<AlbumDrawer album={{ title: "A" }} tracks={tracks} currency="EUR" inCartIds={[2]} onCartTrack={onCartTrack} />);
    const one = container.querySelector<HTMLButtonElement>("button[aria-label='Add One to cart · €1.50']")!;
    fireEvent.click(one);
    expect(onCartTrack).toHaveBeenCalledWith(tracks[0]);
    expect(container.querySelector("button[aria-label='Two is in your cart']")!.getAttribute("aria-pressed")).toBe("true");
    expect(parseInt(one.style.width, 10)).toBeGreaterThanOrEqual(44);
  });
});
