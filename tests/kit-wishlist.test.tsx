import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/preact";
import { readFileSync } from "node:fs";
import { WishlistExtras } from "@kit/WishlistExtras/WishlistExtras";
import { WishlistToolbar } from "@kit/WishlistToolbar/WishlistToolbar";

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
});

describe("WishlistExtras per-track buy (005 AC-11)", () => {
  afterEach(cleanup);
  it("the per-track buy exists in the DOM, is revealed on focus within the row, ignores a click in its first 150 ms, stays as 'In cart' aria-disabled after", async () => {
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
      fireEvent.focusIn(row);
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
});

describe("WishlistExtras cart row (005 AC-9, AC-10)", () => {
  afterEach(cleanup);
  it("the cart row is there before the price with a disabled button, becomes 'Add to cart · $7', 'Adding…', then 'In cart · $7' on the same element with a view cart link; owned/preorder/unpurchasable render no row; cartError shows in the slot", () => {
    const onAdd = vi.fn();
    const { container, getByText, queryByText, rerender } = render(
      <WishlistExtras artist="Band" tracks={[]} cartState="idle" onAddToCart={onAdd} />
    );
    let btn = container.querySelector("button[disabled]") as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.textContent).toBe("Add to cart");

    rerender(<WishlistExtras artist="Band" tracks={[]} cartState="idle" price={7} onAddToCart={onAdd} />);
    btn = getByText("Add to cart · $7", { selector: "button", exact: false }).closest("button") as HTMLButtonElement;
    expect(btn.hasAttribute("disabled")).toBe(false);
    fireEvent.click(btn);
    expect(onAdd).toHaveBeenCalledTimes(1);

    rerender(<WishlistExtras artist="Band" tracks={[]} cartState="pending" price={7} onAddToCart={onAdd} />);
    expect(container.querySelector("button")!.getAttribute("aria-busy")).toBe("true");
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
    const link = getByText("view cart") as HTMLAnchorElement;
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("https://bandcamp.com/cart");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");

    for (const cartState of ["owned", "preorder", "unpurchasable"] as const) {
      const { container: c } = render(<WishlistExtras artist="Band" tracks={[]} cartState={cartState} price={7} />);
      expect(c.querySelector("button")).toBeNull();
      cleanup();
    }

    rerender(
      <WishlistExtras artist="Band" tracks={[]} cartState="idle" price={7} cartError="Could not add. Try again." onAddToCart={onAdd} />
    );
    expect(container.textContent).toContain("Could not add. Try again.");
    expect(queryByText("$7")).toBeNull();
  });
});

describe("no literal hex outside theme.js (005 AC-16)", () => {
  it("WishlistExtras.jsx and WishlistToolbar.jsx consume tokens only", () => {
    const hex = /#[0-9a-f]{3,6}\b/i;
    for (const file of [
      ".claude/skills/bandpass-design/kit/WishlistExtras/WishlistExtras.jsx",
      ".claude/skills/bandpass-design/kit/WishlistToolbar/WishlistToolbar.jsx",
    ]) {
      const code = readFileSync(file, "utf8");
      expect(hex.test(code)).toBe(false);
    }
  });
});

describe("WishlistToolbar (005 AC-12, AC-16)", () => {
  afterEach(cleanup);
  it("Play all is 44 px with aria-pressed, counts put digits in mono spans and words in the UI face, playing n of k, loaded readout hidden over 200, empty state, live region", () => {
    const onPlayAll = vi.fn();
    const { container, getByText, rerender } = render(
      <WishlistToolbar items={12} trackCount={5} onPlayAll={onPlayAll} liveRegion="Added Album to your cart" />
    );
    const playAll = getByText("Play all").closest("button") as HTMLButtonElement;
    expect(parseInt(playAll.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(playAll.getAttribute("aria-pressed")).toBe("false");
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
    expect(container.querySelector("button[aria-pressed=true]")).toBeTruthy();
    expect(container.textContent).toContain("playing 2 of 9");

    rerender(<WishlistToolbar items={12} loadedFor={4} onPlayAll={onPlayAll} />);
    expect(container.textContent).toContain("tracks loaded for 4 of 12");

    rerender(<WishlistToolbar items={250} loadedFor={4} onPlayAll={onPlayAll} />);
    expect(container.textContent).not.toContain("tracks loaded for");

    rerender(<WishlistToolbar items={0} onPlayAll={onPlayAll} />);
    expect(container.textContent).toContain("Nothing here yet");
    expect(container.querySelector("button")).toBeNull();
  });

  it("drops the order chips entirely", () => {
    const { container } = render(
      // @ts-expect-error orders is no longer a prop
      <WishlistToolbar items={3} orders={[{ id: "newest", label: "Newest first" }]} order="newest" ordersEnabled />
    );
    expect(container.textContent).not.toContain("Newest first");
    expect(container.textContent).not.toContain("Order");
  });
});
