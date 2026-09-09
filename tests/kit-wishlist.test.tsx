import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/preact";
import { readFileSync } from "node:fs";
import { WishlistExtras } from "@kit/WishlistExtras/WishlistExtras";
import { WishlistToolbar } from "@kit/WishlistToolbar/WishlistToolbar";
import { BP } from "@kit/theme";

const tracks = [
  { id: 1, n: 1, title: "Intro", duration: 65, price: 1 },
  { id: 2, n: 2, title: "Verse", duration: 200, price: 1 },
];

describe("WishlistExtras track rows (005 AC-2)", () => {
  afterEach(cleanup);
  it("no button is nested in another: the row plays, the buy beside it buys", () => {
    const { container } = render(<WishlistExtras artist="Band" tracks={tracks} trackStates={{ 1: "idle" }} onBuyTrack={() => undefined} />);
    expect(container.querySelector("button button")).toBeNull();
    expect(container.querySelectorAll("button[aria-label^='Add ']").length).toBeGreaterThan(0);
  });
  it("track rows are buttons named with number, title and duration; the playing row is current; focus scrolls the row into view", () => {
    const onPlayTrack = vi.fn();
    const { getByLabelText, getByRole } = render(
      <WishlistExtras artist="Band" tracks={tracks} playingTrackId={2} albumTitle="Album" onPlayTrack={onPlayTrack} />
    );
    const row1 = getByLabelText("1. Intro, 1:05") as HTMLButtonElement;
    expect(row1.tagName).toBe("BUTTON");
    expect(row1.getAttribute("type")).toBe("button");
    fireEvent.click(row1);
    expect(onPlayTrack).toHaveBeenCalledWith(tracks[0]);
    const row2 = getByLabelText("2. Verse, 3:20") as HTMLButtonElement;
    expect(row2.getAttribute("aria-current")).toBe("true");
    expect(row1.getAttribute("aria-current")).toBeNull();
    expect(getByRole("group", { name: "Tracks on Album" })).toBeTruthy();

    let scrolled = false;
    (row1 as unknown as { scrollIntoView: () => void }).scrollIntoView = () => {
      scrolled = true;
    };
    fireEvent.focusIn(row1);
    expect(scrolled).toBe(true);
  });

  it("falls back to the group label 'Tracks' without an albumTitle", () => {
    const { getByRole } = render(<WishlistExtras artist="Band" tracks={tracks} />);
    expect(getByRole("group", { name: "Tracks" })).toBeTruthy();
  });

  it("the artist link is ink text with an ochre underline, not ochre text (review finding 2)", () => {
    const { getByText } = render(<WishlistExtras artist="Band" artistUrl="https://band.bandcamp.com" tracks={tracks} />);
    const link = getByText("by Band", { exact: false }).closest("a") as HTMLAnchorElement;
    expect(link.style.color).not.toContain(BP.ochre);
    expect(link.style.textDecoration).toContain("underline");
    expect(link.style.textDecorationColor).toBeTruthy();
  });
});

describe("WishlistExtras keeps the acted-on row in view (usability run 1, 2026-09-09)", () => {
  afterEach(cleanup);
  it("the playing row scrolls into view when playingTrackId changes, and a focused buy scrolls itself into view", () => {
    const seen: string[] = [];
    const proto = HTMLElement.prototype as unknown as { scrollIntoView: (o?: unknown) => void };
    const orig = proto.scrollIntoView;
    proto.scrollIntoView = function (this: HTMLElement) { seen.push(this.getAttribute("aria-label") ?? this.tagName); };
    try {
      const { getByLabelText, rerender } = render(<WishlistExtras artist="Band" tracks={tracks} playingTrackId={1} trackStates={{ 2: "idle" }} onBuyTrack={() => undefined} />);
      rerender(<WishlistExtras artist="Band" tracks={tracks} playingTrackId={2} trackStates={{ 2: "idle" }} onBuyTrack={() => undefined} />);
      expect(seen.some((l) => l.startsWith("2. Verse"))).toBe(true);
      seen.length = 0;
      fireEvent.focusIn(getByLabelText("Add Verse to cart for $1"));
      expect(seen.some((l) => l.startsWith("Add Verse"))).toBe(true);
    } finally { proto.scrollIntoView = orig; }
  });
});

describe("WishlistExtras per-track buy (005 AC-11)", () => {
  afterEach(cleanup);
  it("the per-track buy exists in the DOM, is revealed on hover, ignores a click in its first 150 ms (pointer reveal only, review finding 5), stays as 'In cart' aria-disabled after", async () => {
    vi.useFakeTimers();
    try {
      const onBuyTrack = vi.fn();
      const { getByLabelText, getByText, container, rerender } = render(
        <WishlistExtras artist="Band" tracks={tracks} trackStates={{ 1: "idle" }} onBuyTrack={onBuyTrack} />
      );
      const buy = getByLabelText("Add Intro to cart for $1") as HTMLButtonElement;
      expect(buy.tagName).toBe("BUTTON");
      expect(buy.style.opacity).toBe("0");

      const row = getByLabelText("1. Intro, 1:05");
      const rowDiv = row.closest("div") as HTMLElement;
      fireEvent.mouseEnter(rowDiv);
      await vi.advanceTimersByTimeAsync(0);
      expect(buy.style.opacity).toBe("1");

      fireEvent.click(buy);
      expect(onBuyTrack).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(150);
      fireEvent.click(buy);
      expect(onBuyTrack).toHaveBeenCalledWith(tracks[0]);

      rerender(
        <WishlistExtras artist="Band" tracks={tracks} trackStates={{ 1: "incart" }} onBuyTrack={onBuyTrack} />
      );
      const settled = getByText("In cart", { selector: "button" }) as HTMLButtonElement;
      expect(settled.getAttribute("aria-disabled")).toBe("true");
      expect(settled.hasAttribute("disabled")).toBe(false);
      fireEvent.click(settled);
      expect(onBuyTrack).toHaveBeenCalledTimes(1);
      // the duration span never leaves the DOM
      expect(container.textContent).toContain("1:05");
    } finally {
      vi.useRealTimers();
    }
  });

  it("is always visible when the pointer is coarse, without hover or focus", () => {
    const { getByLabelText } = render(
      <WishlistExtras artist="Band" tracks={tracks} trackStates={{ 1: "idle" }} coarse onBuyTrack={() => undefined} />
    );
    const buy = getByLabelText("Add Intro to cart for $1") as HTMLButtonElement;
    expect(buy.style.opacity).toBe("1");
  });

  it("arms immediately (no 150ms dwell) when the row is revealed by focus, not by pointer (review finding 5)", async () => {
    vi.useFakeTimers();
    try {
      const onBuyTrack = vi.fn();
      const { getByLabelText } = render(
        <WishlistExtras artist="Band" tracks={tracks} trackStates={{ 1: "idle" }} onBuyTrack={onBuyTrack} />
      );
      const row = getByLabelText("1. Intro, 1:05");
      const buy = getByLabelText("Add Intro to cart for $1") as HTMLButtonElement;
      fireEvent.focusIn(row);
      await vi.advanceTimersByTimeAsync(0);
      fireEvent.click(buy);
      expect(onBuyTrack).toHaveBeenCalledWith(tracks[0]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("the buy slot keeps a 56px minWidth so 'Adding…' and 'In cart' never spill over the title (review finding 6)", () => {
    const { getByLabelText } = render(
      <WishlistExtras artist="Band" tracks={tracks} trackStates={{ 1: "idle" }} coarse onBuyTrack={() => undefined} />
    );
    const buy = getByLabelText("Add Intro to cart for $1") as HTMLButtonElement;
    const slot = buy.parentElement as HTMLElement;
    expect(parseInt(slot.style.minWidth, 10)).toBeGreaterThanOrEqual(56);
  });

  it("the track row's focus ring and the per-track buy's focus ring are ink, not ochreLight (review finding 2)", () => {
    const { getByLabelText } = render(
      <WishlistExtras artist="Band" tracks={tracks} trackStates={{ 1: "idle" }} onBuyTrack={() => undefined} />
    );
    const row = getByLabelText("1. Intro, 1:05") as HTMLButtonElement;
    fireEvent.focusIn(row);
    expect(row.style.boxShadow).toContain("inset");
    expect(row.style.boxShadow).not.toContain(BP.ochreLight);

    const buy = getByLabelText("Add Intro to cart for $1") as HTMLButtonElement;
    fireEvent.focusIn(buy);
    expect(buy.style.boxShadow).toContain("inset");
    expect(buy.style.boxShadow).not.toContain(BP.ochreLight);
  });
});

describe("WishlistExtras cart row (005 AC-9, AC-10)", () => {
  afterEach(cleanup);
  it("the cart row is there before the price, never natively disabled, becomes 'Add to cart · $7', 'Adding…', then 'In cart · $7' on the same element with a View cart link; owned/preorder/unpurchasable render no row", () => {
    const onAdd = vi.fn();
    const { container, getByText, rerender } = render(
      <WishlistExtras artist="Band" tracks={[]} cartState="idle" onAddToCart={onAdd} />
    );
    // review finding 1 (CRITICAL): never natively `disabled` — that drops focus mid-flow.
    // Gated on pending || !priced || incart instead, surfaced as aria-disabled.
    let btn = container.querySelector("button") as HTMLButtonElement;
    expect(btn.hasAttribute("disabled")).toBe(false);
    expect(btn.getAttribute("aria-disabled")).toBe("true");
    expect(btn.textContent).toBe("Add to cart");
    fireEvent.click(btn);
    expect(onAdd).not.toHaveBeenCalled();

    rerender(<WishlistExtras artist="Band" tracks={[]} cartState="idle" price={7} onAddToCart={onAdd} />);
    btn = getByText("Add to cart · $7", { selector: "button span", exact: false }).closest("button") as HTMLButtonElement; // the drawn face is a span inside the 44 px button
    expect(btn.hasAttribute("disabled")).toBe(false);
    expect(btn.getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(btn);
    expect(onAdd).toHaveBeenCalledTimes(1);

    rerender(<WishlistExtras artist="Band" tracks={[]} cartState="pending" price={7} onAddToCart={onAdd} />);
    const pendingBtn = container.querySelector("button")!;
    expect(pendingBtn.getAttribute("aria-busy")).toBe("true");
    expect(pendingBtn.getAttribute("aria-disabled")).toBe("true");
    expect(pendingBtn.hasAttribute("disabled")).toBe(false);
    expect(container.textContent).toContain("Adding…");

    const sameButton = container.querySelector("button")!;
    rerender(<WishlistExtras artist="Band" tracks={[]} cartState="incart" price={7} onAddToCart={onAdd} />);
    const afterButton = container.querySelector("button")!;
    expect(afterButton).toBe(sameButton); // the same element, never unmounted
    expect(afterButton.textContent).toContain("In cart");
    expect(afterButton.textContent).toContain("$7");
    expect(afterButton.getAttribute("aria-disabled")).toBe("true");
    expect(afterButton.hasAttribute("disabled")).toBe(false);
    fireEvent.click(afterButton);
    expect(onAdd).toHaveBeenCalledTimes(1); // click on an in-cart row does nothing
    // review finding 10: "view cart" -> "View cart"
    const link = getByText("View cart") as HTMLAnchorElement;
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("https://bandcamp.com/cart");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    // review finding 2: ink text, ochre underline — not ochre text
    expect(link.style.color).not.toContain(BP.ochre);
    expect(link.style.textDecorationColor).toBeTruthy();

    for (const cartState of ["owned", "preorder", "unpurchasable"] as const) {
      const { container: c } = render(<WishlistExtras artist="Band" tracks={[]} cartState={cartState} price={7} />);
      expect(c.querySelector("button")).toBeNull();
      cleanup();
    }
  });

  it("a cart error renders as a sibling status line under the row, and the button keeps its stable name including the price (review finding 4)", () => {
    const onAdd = vi.fn();
    const { container, queryByText } = render(
      <WishlistExtras artist="Band" tracks={[]} cartState="idle" price={7} cartError="Could not add. Try again." onAddToCart={onAdd} />
    );
    const btn = container.querySelector("button") as HTMLButtonElement;
    expect(btn.textContent).toBe("Add to cart · $7");
    expect(queryByText("Could not add. Try again.", { selector: "button" })).toBeNull();
    const status = container.querySelector('[role="status"]') as HTMLElement;
    expect(status).toBeTruthy();
    expect(status.textContent).toBe("Could not add. Try again.");
  });

  it("hover on the cart button keeps ochreLight as the fill and signals hover with an inset ink edge, never a darker ochre fill (review finding 2)", () => {
    const { container } = render(
      <WishlistExtras artist="Band" tracks={[]} cartState="idle" price={7} onAddToCart={() => undefined} />
    );
    const btn = container.querySelector("button") as HTMLButtonElement;
    const face = btn.querySelector("span") as HTMLSpanElement; // the drawn control; the button is the transparent hit box
    const restBackground = face.style.background;
    fireEvent.mouseEnter(btn);
    expect(face.style.background).toBe(restBackground); // fill never changes to ochre on hover
    expect(face.style.boxShadow).toContain("inset");
    expect(face.style.boxShadow).not.toContain(BP.ochre);
  });
});

describe("WishlistExtras track list scroll chaining", () => {
  afterEach(cleanup);
  it("the list's overscroll-behavior is not 'contain', so a wheel over a list with nothing to scroll chains to the page; overflowY:auto and the fixed height stay", () => {
    const { getByRole } = render(
      <WishlistExtras artist="Band" tracks={[tracks[0]!]} listHeight={130} />
    );
    const list = getByRole("group") as HTMLElement;
    expect(["", "auto"]).toContain(list.style.overscrollBehavior);
    expect(list.style.overflowY).toBe("auto");
    expect(list.style.height).toBe("130px");
  });
});

describe("WishlistExtras note prop (review finding 3)", () => {
  afterEach(cleanup);
  it("renders the note inside the 130px track list, after the rows, in the same style as the loading line", () => {
    const { getByRole } = render(
      <WishlistExtras artist="Band" tracks={tracks} note="Tracks load when played" />
    );
    const list = getByRole("group");
    expect(list.textContent).toContain("Tracks load when played");
    const noteEl = Array.from(list.querySelectorAll("div")).find((d) => d.textContent === "Tracks load when played") as HTMLElement;
    expect(noteEl).toBeTruthy();
    expect(noteEl.style.color).toBeTruthy();
  });

  it("renders nothing extra when note is absent", () => {
    const { getByRole } = render(<WishlistExtras artist="Band" tracks={tracks} />);
    expect(getByRole("group").textContent).not.toContain("Tracks load");
  });
});

describe("no literal hex outside theme.js (005 AC-16)", () => {
  it("WishlistExtras.jsx, WishlistToolbar.jsx and FeedMarks.jsx consume tokens only (review finding 8)", () => {
    const hex = /#[0-9a-f]{3,6}\b/i;
    for (const file of [
      ".claude/skills/bandpass-design/kit/WishlistExtras/WishlistExtras.jsx",
      ".claude/skills/bandpass-design/kit/WishlistToolbar/WishlistToolbar.jsx",
      ".claude/skills/bandpass-design/kit/FeedMarks/FeedMarks.jsx",
    ]) {
      const code = readFileSync(file, "utf8");
      expect(hex.test(code)).toBe(false);
      expect(code).not.toContain("rgba(");
    }
  });
});

describe("WishlistToolbar (005 AC-12, AC-16)", () => {
  afterEach(cleanup);
  it("Play all is 44 px with no aria-pressed (the changing name is the state), counts put digits in mono spans and words in the UI face, playing track n of k, loaded readout hidden over 200, empty state, live region", () => {
    const onPlayAll = vi.fn();
    const { container, getByText, rerender } = render(
      <WishlistToolbar items={12} trackCount={5} onPlayAll={onPlayAll} liveRegion="Added Album to your cart" />
    );
    const playAll = getByText("Play all").closest("button") as HTMLButtonElement;
    expect(parseInt(playAll.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    // review finding 7: aria-pressed dropped — the changing button name is the state.
    expect(playAll.hasAttribute("aria-pressed")).toBe(false);
    fireEvent.click(playAll);
    expect(onPlayAll).toHaveBeenCalled();
    expect(container.textContent).toContain("12 items");
    expect(container.textContent).toContain("5 tracks known");
    const digitSpans = Array.from(container.querySelectorAll("span")).filter((s) => s.textContent === "12");
    expect(digitSpans.length).toBeGreaterThan(0);
    expect(digitSpans[0]!.style.fontFamily || digitSpans[0]!.style.font).toMatch(/Plex Mono/);
    const status = container.querySelector("[role=status]")!;
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toBe("Added Album to your cart");

    rerender(
      <WishlistToolbar items={12} trackCount={5} playing playingIndex={2} playingOf={9} onPlayAll={onPlayAll} />
    );
    expect(getByText("Pause all")).toBeTruthy();
    expect(container.querySelector("button[aria-pressed]")).toBeNull();
    // review finding 7: "playing n of k" -> "playing track n of k"
    expect(container.textContent).toContain("playing track 2 of 9");

    rerender(<WishlistToolbar items={12} loadedFor={4} onPlayAll={onPlayAll} />);
    expect(container.textContent).toContain("tracks loaded for 4 of 12");

    rerender(<WishlistToolbar items={250} loadedFor={4} onPlayAll={onPlayAll} />);
    expect(container.textContent).not.toContain("tracks loaded for");

    rerender(<WishlistToolbar items={0} onPlayAll={onPlayAll} />);
    expect(container.textContent).toContain("Nothing here yet");
    expect(container.querySelector("button")).toBeNull();
  });

  it("reads 'Resume' (still the play glyph) when resumable and not playing (review finding 7)", () => {
    const { getByText, queryByText, rerender } = render(
      <WishlistToolbar items={5} resumable onPlayAll={() => undefined} />
    );
    expect(getByText("Resume")).toBeTruthy();
    expect(queryByText("Play all")).toBeNull();

    rerender(<WishlistToolbar items={5} resumable playing onPlayAll={() => undefined} />);
    expect(getByText("Pause all")).toBeTruthy();
  });

  it("hover on Play all keeps ochreLight as the fill and signals hover with an inset ink edge, never a darker ochre fill (review finding 2)", () => {
    const { getByText } = render(<WishlistToolbar items={5} onPlayAll={() => undefined} />);
    const playAll = getByText("Play all").closest("button") as HTMLButtonElement;
    const restBackground = playAll.style.background;
    fireEvent.mouseEnter(playAll);
    expect(playAll.style.background).toBe(restBackground);
    expect(playAll.style.boxShadow).toContain("inset");
    expect(playAll.style.boxShadow).not.toContain(BP.ochre);
  });

  it("drops the order chips entirely", () => {
    const { container } = render(
      // @ts-expect-error orders is no longer a prop
      <WishlistToolbar items={3} orders={[{ id: "newest", label: "Newest first" }]} order="newest" ordersEnabled />
    );
    expect(container.textContent).not.toContain("Newest first");
    expect(container.textContent).not.toContain("Order");
  });

describe("WishlistExtras buy controls after the person's second look (2026-09-09)", () => {
  afterEach(cleanup);
  it("the per-track buy takes a filled background on hover so it reads as a button", () => {
    const { getByLabelText } = render(<WishlistExtras artist="Band" tracks={tracks} trackStates={{ 1: "idle" }} coarse onBuyTrack={() => undefined} />);
    const buy = getByLabelText("Add Intro to cart for $1") as HTMLButtonElement;
    expect(buy.style.background === "" || buy.style.background === "transparent").toBe(true);
    fireEvent.mouseEnter(buy);
    expect(buy.style.background).not.toBe("transparent");
    expect(buy.style.background).not.toBe("");
  });
  it("the album buy is drawn small inside a 44 px transparent hit box", () => {
    const { getByText } = render(<WishlistExtras artist="Band" tracks={[]} cartState="idle" price={7} onAddToCart={() => undefined} />);
    const btn = getByText("Add to cart · $7", { selector: "button *, button", exact: false }).closest("button") as HTMLButtonElement;
    expect(parseInt(btn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(btn.style.background).toBe("transparent");
    const inner = btn.querySelector("span") as HTMLSpanElement;
    expect(inner).not.toBeNull();
    expect(parseFloat(/(\d+(?:\.\d+)?)px/.exec(inner.style.font)?.[1] ?? "99")).toBeLessThanOrEqual(11.5);
    expect(inner.style.background).not.toBe("transparent");
  });
});

describe("WishlistExtras palette (007 fix: dark pages)", () => {
  afterEach(cleanup);
  it("takes the host's colours when given, and keeps the tokens when not", () => {
    const palette = { ink: "rgb(255, 255, 255)", muted: "rgba(255, 255, 255, 0.72)", rule: "rgba(255, 255, 255, 0.22)", passband: "rgba(255, 255, 255, 0.12)", passbandSoft: "rgba(255, 255, 255, 0.06)" };
    const { getByLabelText, getByText } = render(<WishlistExtras artist="Band" tracks={tracks} palette={palette} />);
    const row = getByLabelText("1. Intro, 1:05") as HTMLButtonElement;
    const title = Array.from(row.querySelectorAll("span")).find((s) => s.textContent === "Intro") as HTMLSpanElement;
    expect(title.style.color).toBe("rgb(255, 255, 255)");
    expect((getByText("by Band").closest("a") as HTMLAnchorElement).style.color).toBe("rgb(255, 255, 255)");
    cleanup();
    const plain = render(<WishlistExtras artist="Band" tracks={tracks} />);
    const row2 = plain.getByLabelText("1. Intro, 1:05") as HTMLButtonElement;
    const title2 = Array.from(row2.querySelectorAll("span")).find((s) => s.textContent === "Intro") as HTMLSpanElement;
    expect(title2.style.color).not.toBe("rgb(255, 255, 255)");
  });
});
});
