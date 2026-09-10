import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import { BP } from "@kit/theme";
import { FanRow, RecCard, RecommendBlock, RecommendPanel } from "@kit/Recommend/Recommend";
import type { FanRowProps, GenerateSettings, RecCardProps, RecommendBlockProps, RecommendPanelProps } from "@kit/Recommend/Recommend";
import { FilterRail } from "@kit/FilterRail/FilterRail";

/* H8 (009 AC-15, BP-9): the four kit pieces and the rail's Recommendations row, checked
   the way the design system is enforced: inline styles from tokens only, no class names,
   no stylesheet, no ochre text under 19 px, 44 px hit boxes, sentence case controls. */

const NOW = 1_757_500_000_000;
const card = (i: number, extra: Partial<RecCardProps> = {}): RecCardProps => ({
  id: `a${i}`, title: `Release ${i}`, artist: `Artist ${i}`, artUrl: i % 2 ? `https://f4.bcbits.com/img/a${i}_7.jpg` : null,
  itemUrl: `https://artist${i}.bandcamp.com/album/release-${i}`, reason: `${10 + i} fans who own ${i} of yours`, supporters: 1000 * i + 234, ...extra,
});
const fan = (i: number, extra: Partial<FanRowProps> = {}): FanRowProps => ({
  fanId: 100 + i, url: `https://bandcamp.com/fan${i}`, label: `fan${i}`, sharedLine: `owns ${20 + i} of yours · ${n(3000 + i)} items`, following: false, ...extra,
});
const n = (x: number) => x.toLocaleString();
const header: RecommendBlockProps["header"] = {
  fans: 1240, items: 9800, extendedAt: NOW - 2 * 3600_000, now: NOW,
  score: { heldOut: 100, recovered: 23, k: 100 }, explore: "normal",
  asked: "20 releases · Balanced · whole collection", generatedLabel: "Generated 2 h ago",
};
const block = (p: Partial<RecommendBlockProps> = {}): RecommendBlockProps => ({
  header, releases: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => card(i)), fans: [fan(1), fan(2)], expanded: false, ...p,
});
const settings: GenerateSettings = { what: "releases", taste: 1, seed: "all", recent: false, count: 20 };
const panel = (p: Partial<RecommendPanelProps> = {}): RecommendPanelProps => ({
  settings, explore: "normal", graph: { fans: 1240, items: 9800 }, collecting: true, state: "idle", ...p,
});

/* Colour tokens as numbers, so `#BA7517` and happy-dom's `rgba(186, 117, 23, 0.22)` compare. */
function rgba(s: string): string | null {
  const hex = /^#([0-9a-f]{3,8})$/i.exec(s.trim());
  if (hex) {
    let h = hex[1]!;
    if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
    const v = [0, 2, 4, 6].map((i) => (h.length > i ? parseInt(h.slice(i, i + 2), 16) : 255));
    return `${v[0]},${v[1]},${v[2]},${(v[3]! / 255).toFixed(2)}`;
  }
  const fn = /^rgba?\(([^)]*)\)$/i.exec(s.trim());
  if (fn) {
    const v = fn[1]!.split(",").map((x) => parseFloat(x));
    return `${v[0]},${v[1]},${v[2]},${(v.length > 3 ? v[3]! : 1).toFixed(2)}`;
  }
  return null;
}
const TOKENS = new Set(Object.values(BP).map(rgba).filter((x): x is string => x !== null));
const COLOURS = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi;
const NAMED = /:\s*(white|black|gray|grey|red|blue|green|yellow|orange)\s*(;|$)/i;

function all(root: ParentNode): HTMLElement[] { return Array.from(root.querySelectorAll<HTMLElement>("*")); }
function styleOf(el: HTMLElement): string { return el.getAttribute("style") ?? ""; }
function fontSizeOf(el: HTMLElement): number | null {
  for (let e: HTMLElement | null = el; e; e = e.parentElement) {
    const fs = parseFloat(e.style.fontSize);
    if (fs) return fs;
  }
  return null;
}
const FOCUSABLE = "a[href], button, summary, input, select, textarea, [tabindex]";

function expectHygiene(root: ParentNode) {
  for (const el of all(root)) {
    expect(el.hasAttribute("class"), `${el.tagName} carries a class`).toBe(false);
    expect(el.tagName).not.toBe("STYLE");
    expect(el.tagName).not.toBe("LINK");
  }
}
function expectTokens(root: ParentNode) {
  for (const el of all(root)) {
    const s = styleOf(el);
    expect(NAMED.test(s), `named colour in ${s}`).toBe(false);
    for (const c of s.match(COLOURS) ?? []) {
      expect(TOKENS.has(rgba(c)!), `${c} is not a token (in ${el.tagName}: ${s})`).toBe(true);
    }
  }
}
function expectNoSmallOchreText(root: ParentNode) {
  const ochres = new Set([rgba(BP.ochre), rgba(BP.ochreLight)]);
  for (const el of all(root)) {
    if (!ochres.has(rgba(el.style.color))) continue;
    if (!el.textContent?.trim()) continue;
    expect(fontSizeOf(el) ?? 0, `ochre text "${el.textContent}" under 19 px`).toBeGreaterThanOrEqual(19);
  }
}
function expectHitBoxes(root: ParentNode) {
  const buttons = Array.from(root.querySelectorAll<HTMLElement>("button"));
  expect(buttons.length).toBeGreaterThan(0);
  for (const b of buttons) {
    expect(parseFloat(b.style.minHeight), `"${b.textContent || b.getAttribute("aria-label")}" has no 44 px min-height`).toBeGreaterThanOrEqual(44);
    expect(b.style.height, "height, never min-height, on a control").toBe("");
  }
}

describe("Recommend kit: design hygiene (AC-15)", () => {
  afterEach(cleanup);

  it("ships no class names and no stylesheet, and every colour is a token", () => {
    const { container } = render(
      <div>
        <RecommendBlock {...block({ releases: [card(1, { extras: { artist: "Artist 1", tracks: [{ id: 1, n: 1, title: "One", duration: 191, price: 1 }], price: 7, cartState: "idle" } }), card(2)], undo: { label: "Removed", onUndo: () => {} }, early: true } as never)} />
        <RecommendPanel {...panel({ state: "generating", progress: { done: 3, of: 10 }, hiddenCount: 2 })} />
        <FilterRail recommend={{ line: "Generated 2 h ago", working: true, onOpen: () => {} }} extra={<div>extra</div>} />
      </div>,
    );
    expectHygiene(container);
    const scoped = [
      container.querySelector("section")!,
      container.querySelector("[data-bandpass-row=recommend-panel]")!,
      container.querySelector("[data-bandpass-row=recommend]")!,
    ];
    for (const s of scoped) { expect(s).toBeTruthy(); expectTokens(s); expectNoSmallOchreText(s); }
  });

  it("gives every button a 44 px hit box with min-height, never height", () => {
    const { container } = render(
      <div>
        <RecommendBlock {...block({ undo: { label: "Removed", onUndo: () => {} }, empty: { text: "Nothing yet", action: { label: "Turn collecting on", onPress: () => {} } } })} />
        <RecommendPanel {...panel({ hiddenCount: 1 })} />
        <FilterRail recommend={{ line: "Off", onOpen: () => {} }} />
      </div>,
    );
    expectHitBoxes(container.querySelector("section")!);
    expectHitBoxes(container.querySelector("[data-bandpass-row=recommend-panel]")!);
    expectHitBoxes(container.querySelector("[data-bandpass-row=recommend]")!);
  });

  it("carries one ochre top edge on the block and none on a card, and no transition under reduced motion", () => {
    const { container } = render(<RecommendBlock {...block({ reducedMotion: true })} />);
    const section = container.querySelector<HTMLElement>("section")!;
    expect(section.style.borderTopWidth).toBe("3px");
    expect(rgba(section.style.borderTopColor)).toBe(rgba(BP.ochre));
    const edges = all(section).filter((el) => el !== section && rgba(el.style.borderTopColor) === rgba(BP.ochre));
    expect(edges).toEqual([]);
    for (const el of all(section)) expect(el.style.transition === "" || el.style.transition === "none", `transition on ${el.tagName}`).toBe(true);
  });
});

describe("RecommendBlock", () => {
  afterEach(cleanup);

  it("shows the two header lines, the scored disclosure, the asked line and the level", () => {
    render(<RecommendBlock {...block()} />);
    expect(screen.getByText("Built from 1,240 fans and 9,800 releases · updated 2 h ago")).toBeTruthy();
    expect(screen.getByText("Of 100 purchases held back, 23 came back in the top 100")).toBeTruthy();
    const details = document.querySelector("details")!;
    expect(details.querySelector("summary")?.textContent).toBe("How this is scored");
    expect(details.open).toBe(false);
    expect(screen.getByText(/20 releases · Balanced · whole collection · Exploration normal · Generated 2 h ago/)).toBeTruthy();
    expect(screen.queryByText(/^Early:/)).toBeNull();
  });

  it("says when the list is early (AC-17)", () => {
    render(<RecommendBlock {...block({ header: { ...header, fans: 41, early: true } })} />);
    expect(screen.getByText("Early: Bandpass has 41 fans of the 100 it needs")).toBeTruthy();
  });

  it("collapsed shows `strip` cards and Show all N expands in place; Hide collapses", () => {
    function Harness() {
      const [expanded, setExpanded] = useState(false);
      return <RecommendBlock {...block({ expanded, onShowAll: () => setExpanded(true), onHide: () => setExpanded(false) })} />;
    }
    render(<Harness />);
    expect(screen.getAllByRole("button", { name: "Play" }).length).toBe(6);
    fireEvent.click(screen.getByRole("button", { name: "Show all 10" }));
    expect(screen.getAllByRole("button", { name: "Play" }).length).toBe(8);
    expect(screen.getAllByRole("button", { name: "Not for me" }).length).toBe(10);
    expect(screen.queryByRole("button", { name: "Show all 10" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Hide" }));
    expect(screen.getAllByRole("button", { name: "Play" }).length).toBe(6);
  });

  it("honours a custom strip and a strip of 0 (header only)", () => {
    const { rerender } = render(<RecommendBlock {...block({ strip: 3 })} />);
    expect(screen.getAllByRole("button", { name: "Play" }).length).toBe(3);
    rerender(<RecommendBlock {...block({ strip: 0 })} />);
    expect(screen.queryAllByRole("button", { name: "Play" }).length).toBe(0);
    expect(screen.getByRole("button", { name: "Show all 10" })).toBeTruthy();
  });

  it("puts Skip to the feed first in the tab order and wires it", () => {
    const onSkip = vi.fn();
    const { container } = render(<RecommendBlock {...block({ onSkip })} />);
    const first = container.querySelector<HTMLElement>(FOCUSABLE)!;
    expect(first.textContent).toBe("Skip to the feed");
    expect(first.tagName).toBe("BUTTON");
    fireEvent.click(first);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("keeps the undo slot at a fixed width with and without an undo", () => {
    const onUndo = vi.fn();
    const { container, rerender } = render(<RecommendBlock {...block()} />);
    const slot = () => container.querySelector<HTMLElement>("[data-bandpass-slot=undo]")!;
    const without = slot().style.width;
    expect(parseFloat(without)).toBeGreaterThan(0);
    expect(slot().querySelector("button")).toBeNull();
    rerender(<RecommendBlock {...block({ undo: { label: "Removed", onUndo } })} />);
    expect(slot().style.width).toBe(without);
    expect(slot().style.flexShrink).toBe("0");
    fireEvent.click(within(slot()).getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(slot().textContent).toContain("Removed");
  });

  it("draws the empty state with its action and wires Open panel", () => {
    const onPress = vi.fn(); const onOpenPanel = vi.fn();
    render(<RecommendBlock {...block({ releases: [], fans: [], empty: { text: "Nothing collected yet", action: { label: "Turn collecting on", onPress } }, onOpenPanel })} />);
    expect(screen.getByText("Nothing collected yet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Turn collecting on" }));
    expect(onPress).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Open panel" }));
    expect(onOpenPanel).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /^Show all/ })).toBeNull();
  });

  it("states the graph without an extension and without a score", () => {
    render(<RecommendBlock {...block({ header: { ...header, extendedAt: null, score: null } })} />);
    expect(screen.getByText("Built from 1,240 fans and 9,800 releases · not updated yet")).toBeTruthy();
    expect(screen.getByText("Not scored yet")).toBeTruthy();
  });
});

describe("RecCard", () => {
  afterEach(cleanup);

  it("draws the art, title, artist, reason and a locale-separated supporters count, with its controls", () => {
    const onPlay = vi.fn(); const onWishlist = vi.fn(); const onNotForMe = vi.fn();
    const { container } = render(<RecCard {...card(3, { onPlay, onWishlist, onNotForMe })} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("https://f4.bcbits.com/img/a3_7.jpg");
    expect(screen.getByText("Release 3")).toBeTruthy();
    expect(screen.getByText("Artist 3")).toBeTruthy();
    expect(screen.getByText("13 fans who own 3 of yours")).toBeTruthy();
    expect(screen.getByText("3,234 supporters")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(onPlay).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Wishlist" }));
    expect(onWishlist).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Not for me" }));
    expect(onNotForMe).toHaveBeenCalledTimes(1);
    const link = screen.getByRole("link", { name: "Open on Bandcamp" });
    expect(link.getAttribute("href")).toBe("https://artist3.bandcamp.com/album/release-3");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("reads Wishlisted and Pause in their states, blocks a busy wishlist press, and hides the link without a url", () => {
    const onWishlist = vi.fn();
    render(<RecCard {...card(2, { playing: true, wishlisted: true, wishlistBusy: true, itemUrl: null, onWishlist })} />);
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    const w = screen.getByRole("button", { name: "Wishlisted" });
    expect(w.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(w);
    expect(onWishlist).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Open on Bandcamp" })).toBeNull();
    expect(document.querySelector("img")).toBeNull();
  });

  it("composes WishlistExtras for the track list and cart row when extras are given", () => {
    const onPlayTrack = vi.fn();
    render(<RecCard {...card(1, { extras: { artist: "Artist 1", albumTitle: "Release 1", tracks: [{ id: 9, n: 1, title: "Opener", duration: 191, price: 1 }], price: 7, cartState: "idle", note: "Tracks could not load", onPlayTrack } })} />);
    const list = screen.getByRole("group", { name: "Tracks on Release 1" });
    fireEvent.click(within(list).getByRole("button", { name: "1. Opener, 3:11" }));
    expect(onPlayTrack).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Tracks could not load")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add to cart · $7" })).toBeTruthy();
  });
});

describe("FanRow", () => {
  afterEach(cleanup);

  it("links the label when a url is given, shows both lines, and toggles Follow", () => {
    const onFollow = vi.fn(); const onNotForMe = vi.fn();
    render(<FanRow {...fan(1, { unownedLine: "12 recent purchases you don't own", onFollow, onNotForMe })} />);
    const link = screen.getByRole("link", { name: "fan1" });
    expect(link.getAttribute("href")).toBe("https://bandcamp.com/fan1");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByText("owns 21 of yours · 3,001 items")).toBeTruthy();
    expect(screen.getByText("12 recent purchases you don't own")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Follow" }));
    expect(onFollow).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Not for me" }));
    expect(onNotForMe).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain("101");
  });

  it("draws plain text without a url, Following when following, Following… while busy, and the error line", () => {
    const onFollow = vi.fn();
    const { rerender } = render(<FanRow {...fan(2, { url: null, label: "A fan", following: true, onFollow })} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("A fan")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Following" }));
    expect(onFollow).toHaveBeenCalledWith(false);
    rerender(<FanRow {...fan(2, { url: null, label: "A fan", following: false, followBusy: true, onFollow })} />);
    const busy = screen.getByRole("button", { name: "Following…" });
    expect(busy.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(busy);
    expect(onFollow).toHaveBeenCalledTimes(1);
    rerender(<FanRow {...fan(2, { url: null, label: "A fan", following: false, followError: "Could not follow. Try again" })} />);
    expect(screen.getByText("Could not follow. Try again")).toBeTruthy();
  });
});

describe("RecommendPanel", () => {
  afterEach(cleanup);

  it("moves focus to the first control on mount and closes on Escape and on Close", () => {
    const onClose = vi.fn();
    const { container } = render(<RecommendPanel {...panel({ onClose })} />);
    const first = container.querySelector<HTMLElement>(FOCUSABLE)!;
    expect(document.activeElement).toBe(first);
    expect(first.getAttribute("role")).toBe("radio");
    fireEvent.keyDown(first, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("reports each segmented press and the switch as new settings", () => {
    const onChange = vi.fn();
    render(<RecommendPanel {...panel({ onChange })} />);
    const press = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
    press("Fans"); expect(onChange).toHaveBeenLastCalledWith({ ...settings, what: "fans" });
    press("Both"); expect(onChange).toHaveBeenLastCalledWith({ ...settings, what: "both" });
    press("Familiar"); expect(onChange).toHaveBeenLastCalledWith({ ...settings, taste: 0 });
    press("Adventurous"); expect(onChange).toHaveBeenLastCalledWith({ ...settings, taste: 2 });
    press("Last 90 days"); expect(onChange).toHaveBeenLastCalledWith({ ...settings, seed: "90d" });
    press("50"); expect(onChange).toHaveBeenLastCalledWith({ ...settings, count: 50 });
    fireEvent.click(screen.getByRole("switch", { name: "Recent" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...settings, recent: true });
    expect(screen.getByRole("radio", { name: "Releases" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "Balanced" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "Whole collection" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "20" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("switch", { name: "Recent" }).getAttribute("aria-checked")).toBe("false");
  });

  it("names the level with a way to the setting, states the graph, and generates", () => {
    const onOpenOptions = vi.fn(); const onGenerate = vi.fn();
    const { rerender } = render(<RecommendPanel {...panel({ onOpenOptions, onGenerate })} />);
    expect(screen.getByText(/Exploration normal/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "change" }));
    expect(onOpenOptions).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Fan pages collected: 1,240 · collecting")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(onGenerate).toHaveBeenCalledTimes(1);
    rerender(<RecommendPanel {...panel({ graph: null, collecting: false, state: "done" })} />);
    expect(screen.getByText("Nothing collected yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Regenerate" })).toBeTruthy();
  });

  it("shows Cancel with a 2 px ochre progress while generating, the failure line, and Hidden · Clear", () => {
    const onCancel = vi.fn(); const onClearHidden = vi.fn();
    const { container, rerender } = render(<RecommendPanel {...panel({ state: "generating", progress: { done: 3, of: 12 }, onCancel, hiddenCount: 4, onClearHidden })} />);
    expect(screen.queryByRole("button", { name: "Generate" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    const bar = container.querySelector<HTMLElement>("[role=progressbar]")!;
    expect(bar.getAttribute("aria-valuenow")).toBe("3");
    expect(bar.style.height).toBe("2px");
    const fill = bar.firstElementChild as HTMLElement;
    expect(rgba(fill.style.background)).toBe(rgba(BP.ochre));
    expect(fill.style.width).toBe("25%");
    expect(screen.getByText(/Hidden: 4/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onClearHidden).toHaveBeenCalledTimes(1);
    rerender(<RecommendPanel {...panel({ state: "failed" })} />);
    expect(screen.getByText("Could not generate. Try again")).toBeTruthy();
  });
});

describe("FilterRail: the Recommendations row and the extra slot", () => {
  afterEach(cleanup);

  it("renders the label, the state line and Open under the job row, with the extra directly under it", () => {
    const onOpen = vi.fn();
    const { container } = render(
      <FilterRail background={{ label: "Fetching buyers", done: 1, of: 4 }} recommend={{ line: "Generated 2 h ago", onOpen }} extra={<div data-bandpass-row="recommend-panel">panel</div>} />,
    );
    const row = container.querySelector<HTMLElement>("[data-bandpass-row=recommend]")!;
    expect(row.previousElementSibling?.getAttribute("data-bandpass-row")).toBe("background");
    expect(row.textContent).toContain("Recommendations");
    expect(row.textContent).toContain("Generated 2 h ago");
    fireEvent.click(within(row).getByRole("button", { name: "Open" }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(row.nextElementSibling?.querySelector("[data-bandpass-row]")?.getAttribute("data-bandpass-row")).toBe("recommend-panel");
    expect(row.querySelector("[data-bandpass-working]")).toBeNull();
    expect(row.querySelector("[role=progressbar]")).toBeNull();
  });

  it("draws the job idiom while working and nothing of it when the prop is absent", () => {
    const { container, rerender } = render(<FilterRail recommend={{ line: "Collecting · 1,240 fans", working: true, progress: { done: 2, of: 8 } }} />);
    const row = container.querySelector<HTMLElement>("[data-bandpass-row=recommend]")!;
    expect(row.querySelector("[data-bandpass-working]")).toBeTruthy();
    const bar = row.querySelector<HTMLElement>("[role=progressbar]")!;
    expect(bar.style.height).toBe("2px");
    expect(bar.getAttribute("aria-valuenow")).toBe("2");
    expect(within(row).queryByRole("button", { name: "Open" })).toBeNull();
    rerender(<FilterRail />);
    expect(container.querySelector("[data-bandpass-row=recommend]")).toBeNull();
  });
});
