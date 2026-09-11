// The kit's recommendation pieces (009 AC-15, 2026-09-10 rework): the feed's cards and the rail's
// controls and tabs render from tokens only, carry the accent, keep 44 px hits, and name nothing in
// an attribute.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { BP, HOST, RECS } from "@kit/theme";
import { FanCard, RecCard, RecommendFeed, RecsControls, ago } from "@kit/Recommend/Recommend";
import { FilterRail } from "@kit/FilterRail/FilterRail";

const NOW = 1_757_500_000_000;
const tokens = new Set([...Object.values(BP), ...Object.values(RECS), ...Object.values(HOST)].filter((v): v is string => typeof v === "string" && /^(#|rgba?\()/.test(v)).map((v) => v.toLowerCase().replace(/\s+/g, "")));
const rgba = (s: string) => s.toLowerCase().replace(/\s+/g, "");
const HEX = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi;
function colours(root: HTMLElement): string[] {
  const out: string[] = [];
  for (const el of root.querySelectorAll<HTMLElement>("*")) for (const m of (el.getAttribute("style") ?? "").matchAll(HEX)) out.push(m[0]);
  return out;
}
const release = (id: string, over: Partial<Parameters<typeof RecCard>[0]> = {}) => ({ id, title: `Title ${id}`, artist: "Artist", artUrl: null, itemUrl: null, reason: "3 fans who own 2 of yours", supporters: 12, ...over });
const fan = (id: number, over: Partial<Parameters<typeof FanCard>[0]> = {}) => ({ kind: "fan" as const, id, url: "https://bandcamp.com/fantwo", label: "fantwo", sharedLine: "owns 23 of yours · 3,918 items", count: 12, ...over });
const built = (over: Partial<NonNullable<Parameters<typeof RecsControls>[0]["built"]>> = {}) => ({ line: "Built 2 h ago from 1,240 fans and 9,800 releases · Balanced · whole collection", fans: 1_240, score: { heldOut: 100, recovered: 23, k: 100 }, ...over });

describe("tokens, hits and attributes", () => {
  afterEach(cleanup);
  it("renders no class or stylesheet, every colour a token, ochre never on text under 19 px, every button at least 44 px", () => {
    const { container } = render(<div><RecommendFeed cards={[release("a1"), fan(2)]} accent={RECS} /><RecsControls settings={{ what: "both", taste: 1, seed: "all" }} explore="normal" graph={{ fans: 1, items: 2 }} collecting state="idle" built={built()} /></div>);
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
  it("the rail's controls carry what the feed was built from, the scored disclosure and the early line", () => {
    render(<RecsControls settings={{ what: "both", taste: 1, seed: "all" }} explore="normal" graph={null} collecting={false} state="idle" built={built()} />);
    expect(screen.getByText("Built 2 h ago from 1,240 fans and 9,800 releases · Balanced · whole collection")).toBeTruthy();
    expect(screen.getByText("Of 100 purchases held back, 23 came back in the top 100")).toBeTruthy();
    expect(screen.getByText("How this is scored")).toBeTruthy();
    cleanup();
    render(<RecsControls settings={{ what: "both", taste: 1, seed: "all" }} explore="normal" graph={null} collecting={false} state="idle" built={built({ fans: 12, early: true, earlyFans: 100, score: null })} />);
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
  it("the undo line appears only while an undo waits, and the empty state offers its action", () => {
    const onUndo = vi.fn(); const onPress = vi.fn();
    const { container, rerender } = render(<RecommendFeed cards={[release("a1")]} undo={{ label: "Release removed", onUndo }} />);
    const slot = () => container.querySelector<HTMLElement>('[data-bandpass-slot="undo"]')!;
    expect(slot().style.minHeight).toBe("44px");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalled();
    rerender(<RecommendFeed cards={[]} empty={{ text: "Nothing to recommend yet.", action: { label: "Turn on recommendations", onPress } }} />);
    expect(slot().style.minHeight).toBe("0px");
    fireEvent.click(screen.getByRole("button", { name: "Turn on recommendations" }));
    expect(onPress).toHaveBeenCalled();
  });
});

describe("RecCard and FanCard", () => {
  afterEach(cleanup);
  it("a release card plays, wishlists, removes, and links only when it has a url", () => {
    const onPlay = vi.fn(); const onWishlist = vi.fn(); const onNotForMe = vi.fn();
    const { rerender } = render(<RecCard {...release("a1", { onPlay, onWishlist, onNotForMe })} />);
    fireEvent.click(screen.getByRole("button", { name: "Play" })); expect(onPlay).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Wishlist" })); expect(onWishlist).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Not for me" })); expect(onNotForMe).toHaveBeenCalled();
    expect(screen.queryByText("Open on Bandcamp")).toBeNull();
    rerender(<RecCard {...release("a1", { itemUrl: "https://x.bandcamp.com/album/y", wishlisted: true, playing: true })} />);
    expect((screen.getByText("Open on Bandcamp") as HTMLAnchorElement).rel).toBe("noopener noreferrer");
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(screen.getByText("Wishlisted")).toBeTruthy();
  });
  it("a fan card names the fan as a link or plain text, plays only with purchases, follows with the busy and error states", () => {
    const onPlay = vi.fn(); const onFollow = vi.fn();
    const { rerender } = render(<FanCard {...fan(2, { onPlay, onFollow })} />);
    expect((screen.getByText("fantwo") as HTMLAnchorElement).href).toBe("https://bandcamp.com/fantwo");
    expect(screen.getByText("Play queues 12 of their recent purchases")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Play" })); expect(onPlay).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Follow" })); expect(onFollow).toHaveBeenCalledWith(true);
    rerender(<FanCard {...fan(2, { url: null, label: "A fan", count: 0, followBusy: true })} />);
    expect(screen.getByText("A fan").tagName).toBe("SPAN");
    expect(screen.getByText("Nothing to play yet")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Play" }) as HTMLButtonElement).disabled).toBe(true);
    const following = screen.getByRole("button", { name: "Following…" });
    expect(following.getAttribute("aria-disabled")).toBe("true");
    rerender(<FanCard {...fan(2, { following: true, followError: "Could not follow. Try again" })} />);
    expect(screen.getByText("Could not follow. Try again")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Following" })).toBeTruthy();
  });
});

describe("RecsControls and the rail's tabs", () => {
  afterEach(cleanup);
  it("each segmented press reports the new settings; the seed line explains the window; hidden offers Clear", () => {
    const onChange = vi.fn(); const onClearHidden = vi.fn();
    render(<RecsControls settings={{ what: "both", taste: 1, seed: "all" }} explore="wide" graph={{ fans: 1_240, items: 9_800 }} collecting="collecting buyer lists · 312 of 1,916" state="idle" hiddenCount={2} onChange={onChange} onClearHidden={onClearHidden} />);
    fireEvent.click(screen.getByRole("radio", { name: "Fans" })); expect(onChange).toHaveBeenLastCalledWith({ what: "fans", taste: 1, seed: "all" });
    fireEvent.click(screen.getByRole("radio", { name: "Adventurous" })); expect(onChange).toHaveBeenLastCalledWith({ what: "both", taste: 2, seed: "all" });
    fireEvent.click(screen.getByRole("radio", { name: "Last 30 days" })); expect(onChange).toHaveBeenLastCalledWith({ what: "both", taste: 1, seed: "30d" });
    expect(screen.getByText("Fan pages: 1,240 · collecting buyer lists · 312 of 1,916")).toBeTruthy();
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
    expect(screen.getByRole("button", { name: "Rebuild feed" })).toBeTruthy();
    rerender(<FilterRail shown={0} total={0} tabs={{ active: "recs", onSwitch }} accent={RECS} applyLabel="Build feed" onApply={onApply} recs={{ settings: { what: "both", taste: 1, seed: "all" }, explore: "normal", graph: null, collecting: false, state: "idle" }} filters={[{ id: "purchasable", label: "Purchasable", on: false }]} />);
    expect(container.querySelector('[data-bandpass-row="recs-controls"]')).toBeTruthy();
    expect(screen.getByRole("button", { name: "Build feed" })).toBeTruthy();
    const root = container.firstElementChild as HTMLElement;
    expect(rgba(root.style.borderTopColor)).toBe(rgba(RECS.ochre));
    expect(screen.getByText("Purchasable")).toBeTruthy();
    rerender(<FilterRail shown={0} total={0} tabs={{ active: "recs", onSwitch }} accent={RECS} applyLabel="Build feed" applyDisabled onApply={onApply} />);
    const idle = screen.getByRole("button", { name: "Build feed" });
    expect(idle.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(idle);
    expect(onApply).not.toHaveBeenCalled();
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
