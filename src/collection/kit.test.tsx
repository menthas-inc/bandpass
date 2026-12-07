// 013 H8: the collection tab's row and Bandpass's own collection card render from tokens only,
// keep 44 px hits, carry the host card's measurements, and render fetched text as text.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { BP, HOST } from "@kit/theme";
import { CollectionCard, CollectionControls, CollectionFrame } from "@kit/Collection/Collection";

const tokens = new Set([...Object.values(BP), ...Object.values(HOST)].filter((v): v is string => typeof v === "string" && /^(#|rgba?\()/.test(v)).map((v) => v.toLowerCase().replace(/\s+/g, "")));
const HEX = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi;
const colours = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>("*")).flatMap((el) => Array.from((el.getAttribute("style") ?? "").matchAll(HEX), (m) => m[0].toLowerCase().replace(/\s+/g, "")));
const orders = [
  { id: "purchase", label: "Purchase order", names: { forward: "Purchase order, newest first", reversed: "Purchase order, oldest first" } },
  { id: "supporters", label: "Supporters", names: { forward: "Supporters, most first", reversed: "Supporters, fewest first" } },
  { id: "following", label: "Bought by fans you follow", names: { forward: "Bought by fans you follow, most first", reversed: "Bought by fans you follow, fewest first" } },
];
const filters = [{ id: "notOwned", label: "Not in my collection", count: 120, on: true }, { id: "unheard", label: "Unheard only", count: 80, on: false }];

describe("CollectionControls (013 H8)", () => {
  afterEach(cleanup);
  it("tokens only, no class or stylesheet, 44 px hits, the ochre top edge", () => {
    const { container } = render(<CollectionControls orders={orders} order="supporters" reversed={false} filters={filters} status="84 shown · 1,200 read of 3,918" lines={[{ text: "Sorted over the 1,200 read so far", action: { label: "Read the rest", onPress: () => undefined } }]} announce="Supporters, most first" />);
    expect(container.querySelectorAll("[class], style, link").length).toBe(0);
    for (const c of colours(container as HTMLElement)) expect(tokens.has(c), c).toBe(true);
    for (const b of container.querySelectorAll<HTMLElement>("button")) expect(Number.parseFloat(b.style.minHeight), b.textContent ?? "").toBeGreaterThanOrEqual(44);
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.borderTop).toContain("3px");
    expect(screen.getByRole("status").textContent).toBe("Supporters, most first");
  });
  it("a shuffle order shows the reshuffle mark and says it reshuffles on a second press (2026-11-10)", () => {
    const withRandom = [...orders, { id: "random", label: "Random", names: { forward: "Random order", reversed: "Random order" }, shuffle: true }];
    render(<CollectionControls orders={withRandom} order="random" reversed={false} filters={[]} status="" />);
    const chosen = screen.getByRole("radio", { name: "Random order" });
    expect(chosen.textContent).toContain("↻");
    const hint = chosen.getAttribute("aria-describedby");
    expect(hint && document.getElementById(hint)?.textContent).toBe("Press again to reshuffle");
  });
  it("the orders are one radio group roving on arrow keys; the chosen one names its direction and is pressed again to flip", () => {
    const onOrder = vi.fn();
    render(<CollectionControls orders={orders} order="supporters" reversed onOrder={onOrder} filters={[]} status="" />);
    const group = screen.getByRole("radiogroup", { name: "Order" });
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);
    expect(radios[1]!.getAttribute("aria-label")).toBe("Supporters, fewest first");
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
    fireEvent.keyDown(radios[1]!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(radios[2]);
    fireEvent.click(radios[1]!);
    expect(onOrder.mock.calls[0]![0]).toBe("supporters");
    // The event rides along, so the caller can tell the person's press from a script's (security review).
    expect(onOrder.mock.calls[0]![1]).toBeInstanceOf(Event);
    // The chosen order says it reverses on a second press (UX review).
    const hint = radios[1]!.getAttribute("aria-describedby");
    expect(hint && document.getElementById(hint)?.textContent).toBe("Press again to reverse");
  });
  it("filters are checkboxes carrying their solo count; a line's action presses", () => {
    const onFilter = vi.fn(); const onPress = vi.fn();
    render(<CollectionControls orders={orders} order="purchase" reversed={false} filters={filters} onFilter={onFilter} status="" lines={[{ text: "Reading 300 of 3,918", action: { label: "Stop", onPress } }]} />);
    const box = screen.getByRole("checkbox", { name: /Not in my collection/ });
    expect(box.getAttribute("aria-checked")).toBe("true");
    expect(box.textContent).toContain("120");
    fireEvent.click(box);
    expect(onFilter.mock.calls[0]!.slice(0, 2)).toEqual(["notOwned", false]);
    // The count reads in ink, not ochre: ochre on our ground is under 4.5:1 at 12 px (UX review).
    expect(within(box).getByText("120").style.color.replace(/\s+/g, "").toLowerCase()).toBe(BP.ink.toLowerCase());
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(onPress).toHaveBeenCalled();
  });
});

describe("CollectionCard and CollectionFrame (013 H8)", () => {
  afterEach(cleanup);
  const hostile = '<img src=x onerror="alert(1)">Hostile';
  it("the host collection card's measurements from tokens; a hostile title is text; no ribbon; the art is a named play button", () => {
    const onPlay = vi.fn();
    const { container } = render(<CollectionCard playLabel={`Play ${hostile}`} title={hostile} artist="<b>bold</b> band" artUrl="https://f4.bcbits.com/img/a1_16.jpg" itemUrl="https://band.bandcamp.com/album/x" buyUrl="https://band.bandcamp.com/album/x?action=buy" onPlay={onPlay} onWishlist={() => undefined} />);
    expect(container.querySelectorAll("[class], style, link, script").length).toBe(0);
    expect(container.querySelector("img[onerror]")).toBeNull();
    expect(container.textContent).toContain(hostile);
    for (const c of colours(container as HTMLElement)) expect(tokens.has(c), c).toBe(true);
    const card = container.firstElementChild as HTMLElement;
    expect(card.style.width).toBe(`${HOST.ccItemW}px`);
    expect(card.style.minHeight).toBe(`${HOST.ccMinH}px`);
    expect(container.textContent).not.toMatch(/\bnew\b/i);
    const play = screen.getByRole("button", { name: `Play ${hostile}` });
    fireEvent.click(play);
    expect(onPlay).toHaveBeenCalled();
    expect(container.querySelector('[data-slot="extras"]')).not.toBeNull();
    expect(container.querySelector('[data-slot="art"]')).not.toBeNull();
    expect(screen.getByRole("link", { name: "buy now" }).getAttribute("href")).toBe("https://band.bandcamp.com/album/x?action=buy");
    for (const b of container.querySelectorAll<HTMLElement>("button")) expect(Number.parseFloat(b.style.minHeight || b.style.height)).toBeGreaterThanOrEqual(44);
  });
  it("owned says so and offers no wishlist; wishlisted reads in wishlist; no url means plain text", () => {
    const { container, rerender } = render(<CollectionCard title="T" owned onPlay={() => undefined} />);
    expect(container.textContent).toContain("You own this");
    expect(screen.queryByRole("button", { name: /wishlist/ })).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    // No artist given: no "by" line (on the fan page the extras draw the artist, as on Bandcamp's own treated cards; live pass 2026-10-15).
    expect(container.textContent).not.toContain("by ");
    rerender(<CollectionCard title="T" artist="A" wishlisted onWishlist={() => undefined} onPlay={() => undefined} />);
    expect(screen.getByRole("button", { name: "in wishlist" }).getAttribute("aria-pressed")).toBe("true");
  });
  it("the frame: a named region with an ochre top edge and a heading, Show Bandcamp's grid and Skip the grid at its head, Show 100 more at its end when more are left", () => {
    const onShowHost = vi.fn(); const onMore = vi.fn();
    const { container, rerender } = render(<CollectionFrame heading="84 of 312, sorted by supporters, most first" onShowHost={onShowHost} onMore={onMore} moreLabel="Show 100 more" />);
    const region = screen.getByRole("region", { name: "Bandpass's collection grid" });
    expect(region.style.borderTop).toContain("3px");
    const heading = screen.getByRole("heading", { level: 2 });
    expect(heading.textContent).toBe("84 of 312, sorted by supporters, most first");
    // Visible, with a drawn focus ring: focus lands there on the swap (live pass).
    expect(heading.style.position).not.toBe("absolute");
    act(() => { heading.focus(); });
    expect(heading.style.boxShadow).toContain("2px");
    fireEvent.click(screen.getByRole("button", { name: "Show Bandcamp's grid" }));
    expect(onShowHost).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Skip the grid" }));
    expect(document.activeElement?.getAttribute("data-end")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Show 100 more" }));
    expect(onMore).toHaveBeenCalled();
    rerender(<CollectionFrame heading="" onShowHost={onShowHost} />);
    expect(screen.queryByRole("button", { name: /Show 100 more/ })).toBeNull();
    for (const c of colours(container as HTMLElement)) expect(tokens.has(c), c).toBe(true);
  });
  it("the cards wrap in Bandcamp's own grid width when given (live pass: 1,256 px holds five, the wrapper's 1,254 only four)", () => {
    const { container } = render(<CollectionFrame heading="" gridWidth={1256} />);
    const wrap = container.querySelector<HTMLElement>('[role="region"] > div:nth-of-type(2)')!;
    expect(wrap.style.width).toBe("1256px");
    expect(wrap.style.marginLeft).toBe(`-${HOST.ccGridBleed}px`);
  });
});

// 033 W5: the row's "Your scenes" group: toggles with their counts in their names, None while any is on, More, a held line while waiting.
describe("CollectionControls' Your scenes (033)", () => {
  afterEach(cleanup);
  const scenes = { rows: [{ id: "s1", label: "Hypnotic groove techno", count: 18, on: true }, { id: "s2", label: "Deep house", count: 1, on: false }, { id: "none", label: "Not in your scenes", count: 9, on: false }], more: 4, waiting: false };
  it("one group of checkboxes named for their counts, None and More, 44 px hits, tokens only; a press says its id", () => {
    const onScene = vi.fn();
    const { container } = render(<CollectionControls orders={orders} order="purchase" filters={[]} status="" scenes={scenes} onScene={onScene} />);
    const group = screen.getByRole("group", { name: "Your scenes" });
    const boxes = within(group).getAllByRole("checkbox");
    expect(boxes.map((b) => [b.getAttribute("aria-label"), b.getAttribute("aria-checked")])).toEqual([["Hypnotic groove techno, 18 albums", "true"], ["Deep house, 1 album", "false"], ["Not in your scenes, 9 albums", "false"]]);
    fireEvent.click(boxes[1]!); expect(onScene).toHaveBeenLastCalledWith("s2", true, expect.anything());
    fireEvent.click(within(group).getByRole("button", { name: "None" })); expect(onScene).toHaveBeenLastCalledWith("clear", false, expect.anything());
    fireEvent.click(within(group).getByRole("button", { name: "More scenes (4)" })); expect(onScene).toHaveBeenLastCalledWith("more", true, expect.anything());
    for (const b of container.querySelectorAll<HTMLElement>("button")) expect(Number.parseFloat(b.style.minHeight), b.textContent ?? "").toBeGreaterThanOrEqual(44);
    for (const c of colours(container as HTMLElement)) expect(tokens.has(c), c).toBe(true);
  });
  it("no None with none on; waiting draws the head and holds a line's height; no scenes prop, no group", () => {
    render(<CollectionControls filters={[]} status="" scenes={{ ...scenes, rows: scenes.rows.map((r) => ({ ...r, on: false })) }} onScene={() => undefined} />);
    expect(screen.queryByRole("button", { name: "None" })).toBeNull();
    cleanup();
    render(<CollectionControls filters={[]} status="" scenes={{ rows: [], more: 0, waiting: true }} onScene={() => undefined} />);
    const group = screen.getByRole("group", { name: "Your scenes" });
    expect(Number.parseFloat((group.lastElementChild as HTMLElement).style.minHeight)).toBeGreaterThanOrEqual(44);
    cleanup();
    render(<CollectionControls filters={[]} status="" />);
    expect(screen.queryByRole("group", { name: "Your scenes" })).toBeNull();
  });
});
