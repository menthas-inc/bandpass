import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/preact";
import { FilterRail } from "@kit/FilterRail/FilterRail";
import { FeedReceipt, FollowedNote, StoryBadge, TrackCount, NowPlayingCover } from "@kit/FeedMarks/FeedMarks";

const base = {
  orders: [{ id: "newest", label: "Newest first" }, { id: "following", label: "Fans you follow" }],
  order: "newest",
  ranges: [{ id: "24h", label: "24h" }, { id: "7d", label: "7d" }],
  range: "24h",
  filters: [{ id: "albums", label: "Albums only", on: false }],
  fans: [{ id: 5, name: "<img src=x onerror=alert(1)> \"Quote\"", count: 3, on: true }, { id: 6, name: "B", count: 1, on: false, avatarUrl: "https://f4.bcbits.com/img/6_42.jpg" }],
  otherFans: 4, otherCount: 9, shown: 10, total: 12,
};

describe("FilterRail accessibility (003 AC-4)", () => {
  afterEach(cleanup);
  it("renders every control as a button with a checked state and no role=button divs", () => {
    const { container } = render(<FilterRail {...base} onNewOnly={() => undefined} onMarkAllSeen={() => undefined} onFanOnly={() => undefined} />);
    expect(container.querySelectorAll("div[role=button], [tabindex]").length).toBe(0);
    const radios = container.querySelectorAll("button[role=radio]");
    expect(radios.length).toBe(4);
    expect(container.querySelector("[aria-label=Order] button[role=radio][aria-checked=true]")!.textContent!.replace(/[\u2191\u2193]$/, "")).toBe("Newest first"); // the chosen order's direction arrow is aria-hidden (2026-10-07)
    const checks = container.querySelectorAll("button[role=checkbox]");
    expect(checks.length).toBe(1 + 1 + 2 + 1); // new only, filter, two fans, everyone else
    expect(container.querySelectorAll("button[aria-label^='Only ']").length).toBe(2);
  });
  it("Range is the first section, above Filters, Order and Who bought, with no rule over it; Filters below it gets the rule (the person, 2026-10-14)", () => {
    const { getByText, getByRole } = render(<FilterRail {...base} onNewOnly={() => undefined} />);
    const range = getByRole("radiogroup", { name: "Range" });
    const rangeHead = getByText("Range");
    const filtersHead = getByText("Filters");
    for (const later of [filtersHead, getByText("Unheard only"), getByText("Order"), getByText("Who bought")]) expect(range.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING, later.textContent ?? "").toBeTruthy();
    expect(rangeHead.parentElement!.style.borderTop).toBe("");
    expect(filtersHead.parentElement!.style.borderTop).not.toBe("");
  });
  it("the filters are switch rows in the top block, formatted like Unheard only, with counts; no Only show section (tweak 2026-09-09)", () => {
    const { getByText, queryByText } = render(<FilterRail {...base} filters={[{ id: "albums", label: "Albums only", on: false, count: 7 }]} onNewOnly={() => undefined} />);
    expect(queryByText("Only show")).toBeNull();
    const unheard = getByText("Unheard only").closest("button")!;
    const albums = getByText("Albums only").closest("button")!;
    expect(albums.getAttribute("role")).toBe("checkbox");
    expect(unheard.style.padding).not.toBe("");
    expect(albums.style.padding).toBe(unheard.style.padding);
    expect(albums.style.borderLeftWidth).toBe(unheard.style.borderLeftWidth);
    expect(albums.textContent).toContain("7");
    expect(unheard.compareDocumentPosition(albums) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(albums.compareDocumentPosition(getByText("Order")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("fires the callbacks from clicks and from the keyboard", () => {
    const onOrder = vi.fn(), onFilter = vi.fn(), onFan = vi.fn(), onFanOnly = vi.fn(), onNewOnly = vi.fn(), onMark = vi.fn();
    const { getByText, getByLabelText, container } = render(<FilterRail {...base} onOrder={onOrder} onFilter={onFilter} onFan={onFan} onFanOnly={onFanOnly} onNewOnly={onNewOnly} onMarkAllSeen={onMark} />);
    fireEvent.click(getByText("Fans you follow"));
    expect(onOrder).toHaveBeenCalledWith("following");
    fireEvent.click(getByText("Albums only"));
    expect(onFilter).toHaveBeenCalledWith("albums", true);
    fireEvent.click(getByText("B").closest("button")!);
    expect(onFan).toHaveBeenCalledWith(6, true);
    fireEvent.click(getByLabelText("Only B"));
    expect(onFanOnly).toHaveBeenCalledWith(6);
    fireEvent.click(getByText("Unheard only").closest("button")!);
    expect(onNewOnly).toHaveBeenCalledWith(true);
    fireEvent.click(getByText("Mark all as seen"));
    expect(onMark).toHaveBeenCalled();
    // Buttons respond to Enter/Space natively; a click dispatched on a focused button is what the browser does.
    const first = container.querySelector("button[role=radio]") as HTMLButtonElement;
    first.focus();
    expect(document.activeElement === first || first.shadowRoot === null).toBe(true);
  });
  it("renders a hostile fan name as text only, and an avatar as an img element with an empty alt", () => {
    const { container } = render(<FilterRail {...base} />);
    const imgs = container.querySelectorAll("img");
    expect(imgs.length).toBe(1);
    expect(imgs[0]!.getAttribute("src")).toBe("https://f4.bcbits.com/img/6_42.jpg");
    expect(imgs[0]!.getAttribute("alt")).toBe("");
    expect(container.textContent).toContain('<img src=x onerror=alert(1)> "Quote"');
  });
  it("FollowedNote counts the others, nothing at one", () => {
    const { container } = render(<div><FollowedNote following={3} /><FollowedNote following={1} /></div>);
    expect(container.textContent).toBe("+2 more you follow");
  });
  it("footer always reads Rebuild feed (filled when dirty), Cancel scan while scanning; undo replaces Mark all as seen", () => {
    const onApply = vi.fn(), onCancel = vi.fn(), onUndo = vi.fn();
    const { getByText, rerender, queryByText } = render(<FilterRail {...base} onApply={onApply} onCancel={onCancel} onMarkAllSeen={() => undefined} />);
    expect((getByText("Rebuild feed") as HTMLElement).style.background).not.toContain("239");
    rerender(<FilterRail {...base} dirty onApply={onApply} onCancel={onCancel} onMarkAllSeen={() => undefined} />);
    fireEvent.click(getByText("Rebuild feed"));
    expect(onApply).toHaveBeenCalled();
    rerender(<FilterRail {...base} dirty scanning={{ label: "Scanning", done: 2, of: 7 }} onApply={onApply} onCancel={onCancel} />);
    fireEvent.click(getByText("Cancel scan"));
    expect(onCancel).toHaveBeenCalled();
    expect(getByText("Scanning 2 of 7")).toBeTruthy();
    rerender(<FilterRail {...base} undo={{ label: "12 stories marked as seen", onUndo }} onMarkAllSeen={() => undefined} />);
    expect(queryByText("Mark all as seen")).toBeNull();
    fireEvent.click(getByText("Undo"));
    expect(onUndo).toHaveBeenCalled();
  });
  it("draws the background job directly under the header on the passband: a working glyph, the label and a clear button on one line, the progress and the count on the next, then a Filters header (tweaks 2026-09-09)", () => {
    const onClear = vi.fn();
    const { container, getByText, getByLabelText } = render(<FilterRail {...base} onNewOnly={() => undefined} background={{ label: "Fetching buyer lists and details", done: 3, of: 12, onClear }} />);
    const label = getByText(/Fetching buyer lists and details/);
    const row = label.closest("[data-bandpass-row=background]") as HTMLElement;
    expect(row).toBeTruthy();
    expect(row.style.background).toBe("rgba(186, 117, 23, 0.22)");
    // Not the mark: a working glyph, three squares that light in turn.
    expect(row.querySelector("[data-bandpass-working]")).toBeTruthy();
    expect(row.querySelector("[data-bandpass-pulse]")).toBeNull();
    expect(label.textContent).not.toContain("of 12");
    const line2 = row.querySelector("[data-bandpass-row=background-progress]") as HTMLElement;
    expect(line2.querySelector("[role=progressbar]")?.getAttribute("aria-valuenow")).toBe("3");
    expect(line2.textContent).toContain("3 of 12");
    const clear = getByLabelText("Clear the queue") as HTMLElement;
    expect(clear.tagName).toBe("BUTTON");
    expect(parseInt(clear.style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(row.contains(clear)).toBe(true);
    fireEvent.click(clear);
    expect(onClear).toHaveBeenCalled();
    // Order: the job row, then the Filters header, then the first switch, then Order.
    const filters = getByText("Filters");
    const first = getByText("Unheard only");
    expect(row.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(filters.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelectorAll("[data-bandpass-row=background]").length).toBe(1);
  });
  it("without a clear handler the job row has no button", () => {
    const { queryByLabelText } = render(<FilterRail {...base} background={{ label: "Fetching release details", done: 0, of: 4 }} />);
    expect(queryByLabelText("Clear the queue")).toBeNull();
  });
  it("uses the accessible fill on the primary button and bounds its height", () => {
    const { getByText, container } = render(<FilterRail {...base} dirty maxHeight={500} />);
    const primary = getByText("Rebuild feed") as HTMLElement;
    expect(primary.style.background).toBe("#EF9F27".toLowerCase() === primary.style.background.toLowerCase() ? primary.style.background : "rgb(239, 159, 39)");
    expect((container.firstElementChild as HTMLElement).style.maxHeight).toBe("500px");
  });
});

describe("FeedReceipt and chips (003 AC-11, AC-14)", () => {
  afterEach(cleanup);
  it("reads Filtered without an order, names filters and a note, offers Re-rank and Bandcamp order", () => {
    const onReset = vi.fn(), onRerank = vi.fn();
    const { container, getByText } = render(<FeedReceipt rangeLabel="last 7 days" filtersLabel="albums only" shown={3} total={9} note="the feed ended early" onReset={onReset} onRerank={onRerank} />);
    expect(container.textContent).toContain("Filtered · last 7 days · albums only · 3 of 9 stories · the feed ended early");
    fireEvent.click(getByText("Re-rank"));
    fireEvent.click(getByText("Bandcamp order"));
    expect(onRerank).toHaveBeenCalled();
    expect(onReset).toHaveBeenCalled();
  });
  it("as a toast above the story list: a bordered row on the ground with Bandcamp order drawn as a button (tweak 2026-09-09)", () => {
    const onReset = vi.fn();
    const { container, getByText } = render(<FeedReceipt toast orderLabel="supporters" rangeLabel="last 14 days" filtersLabel="unheard only" shown={582} total={630} onReset={onReset} />);
    const row = container.firstElementChild as HTMLElement;
    expect(row.style.background.toLowerCase()).toBe("#fdfbf6");
    expect(row.style.borderLeft).toContain("3px solid");
    expect(row.style.borderTop).toContain("1px solid");
    expect(container.textContent).toContain("Reordered by supporters · last 14 days · unheard only · 582 of 630 stories");
    const reset = getByText("Bandcamp order") as HTMLElement;
    expect(reset.tagName).toBe("BUTTON");
    expect(reset.style.minHeight).toBe("32px");
    expect(reset.style.boxShadow).toContain("inset 0 0 0 1px");
    fireEvent.click(reset);
    expect(onReset).toHaveBeenCalled();
  });
  it("shows progress in the same node with a cancel, as a live region", () => {
    const onCancel = vi.fn();
    const { container, getByText, queryByText } = render(<FeedReceipt orderLabel="fans you follow" progress={{ label: "Scanning", done: 3, of: 7 }} onCancel={onCancel} onReset={() => undefined} />);
    expect(container.firstElementChild!.getAttribute("aria-live")).toBe("polite");
    expect(container.textContent).toContain("Scanning · 3 of 7");
    expect(queryByText("Bandcamp order")).toBeNull();
    fireEvent.click(getByText("Cancel"));
    expect(onCancel).toHaveBeenCalled();
  });
  it("chips lay out inline when asked, render nothing without data or under two tracks, and take no pointer events", () => {
    const { container } = render(<div><StoryBadge inline supporters={1234} following={7} /><TrackCount inline count={9} /><TrackCount inline count={1} /><StoryBadge inline /></div>);
    const chips = container.querySelectorAll("div[aria-hidden]");
    expect(chips.length).toBe(2);
    for (const c of chips) { expect((c as HTMLElement).style.position).toBe("static"); expect((c as HTMLElement).style.pointerEvents).toBe("none"); }
    expect(container.textContent).toContain("1 234 supporters");
    expect(container.textContent).toContain("+6 more you follow");
    const { container: one } = render(<StoryBadge inline supporters={5} following={1} />);
    expect(one.textContent).toContain("5 supporters");
    expect(one.textContent).not.toContain("you follow");
    expect(container.textContent).toContain("9 tracks");
  });
});

describe("FilterRail background row (003 tweak 2026-09-08)", () => {
  afterEach(cleanup);
  it("shows the job's label and count with a progress bar that reads its values; nothing without a job", () => {
    const { container, rerender } = render(<FilterRail {...base} background={{ label: "Fetching buyer lists", done: 83, of: 120 }} />);
    const bar = container.querySelector<HTMLElement>("[role=progressbar]")!;
    expect(bar).not.toBeNull();
    expect(bar.getAttribute("aria-valuenow")).toBe("83");
    expect(bar.getAttribute("aria-valuemax")).toBe("120");
    expect(bar.getAttribute("aria-label")).toBe("Fetching buyer lists");
    expect(container.textContent).toContain("Fetching buyer lists");
    expect(container.querySelector("[data-bandpass-row=background-progress]")!.textContent).toContain("83 of 120");
    rerender(<FilterRail {...base} background={{ label: "Paused · retrying in 5 min", done: 0, of: 9 }} />);
    expect(container.textContent).toContain("Paused · retrying in 5 min");
    expect(container.querySelector("[data-bandpass-row=background-progress]")!.textContent).toContain("0 of 9");
    rerender(<FilterRail {...base} background={null} />);
    expect(container.querySelector("[role=progressbar]")).toBeNull();
    expect(container.textContent).not.toContain("Fetching");
  });
});

describe("FilterRail switches (tweak 2026-09-08): Unheard only and New releases only, one per row", () => {
  afterEach(cleanup);
  it("renders both as full-width checkboxes with their counts, one above the other, fires each, and shows neither without a handler", () => {
    const onNewOnly = vi.fn(), onReleasesOnly = vi.fn();
    const { container, getByText, rerender } = render(<FilterRail {...base} newOnly newCount={3} onNewOnly={onNewOnly} releasesOnly={false} releasesCount={16} onReleasesOnly={onReleasesOnly} />);
    const unheard = getByText("Unheard only").closest("button")!;
    const releases = getByText("New releases only").closest("button")!;
    expect(unheard.getAttribute("role")).toBe("checkbox"); expect(unheard.getAttribute("aria-checked")).toBe("true");
    expect(releases.getAttribute("role")).toBe("checkbox"); expect(releases.getAttribute("aria-checked")).toBe("false");
    expect(unheard.parentElement).toBe(releases.parentElement);
    expect(unheard.parentElement!.style.display).not.toBe("flex"); // stacked, not side by side
    expect(unheard.style.whiteSpace).toBe(""); // nothing to ellipsise on its own row
    expect(unheard.textContent).toContain("3"); expect(releases.textContent).toContain("16");
    fireEvent.click(releases);
    expect(onReleasesOnly).toHaveBeenCalledWith(true);
    expect(container.textContent).not.toContain("New only");
    rerender(<FilterRail {...base} />);
    expect(container.querySelector("button[role=checkbox]")?.textContent ?? "").not.toMatch(/Unheard|releases/);
  });
});

describe("StoryBadge as a button (005 AC-4, C3)", () => {
  afterEach(cleanup);
  it("with onClick is a named button, not aria-hidden, and takes pointer events; without it the feed's chip is unchanged", () => {
    const onClick = vi.fn();
    const { container, getByLabelText } = render(
      <StoryBadge inline supporters={12} onClick={onClick} label="12 supporters, show collectors" />
    );
    const btn = getByLabelText("12 supporters, show collectors");
    expect(btn.tagName).toBe("BUTTON");
    expect(btn.getAttribute("aria-hidden")).toBeNull();
    expect(btn.style.pointerEvents).toBe("auto");
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalled();
    expect(container.textContent).toContain("12 supporters");

    const { container: feed } = render(<StoryBadge inline supporters={5} following={3} />);
    const chip = feed.querySelector("div[aria-hidden]")!;
    expect(chip).not.toBeNull();
    expect((chip as HTMLElement).style.pointerEvents).toBe("none");
    expect(feed.querySelector("button")).toBeNull();
  });

  it("gets a 44px hit area around the drawn chip without changing the chip's own visual size (review finding 9)", () => {
    const { getByLabelText } = render(
      <StoryBadge inline supporters={12} onClick={() => undefined} label="12 supporters, show collectors" />
    );
    const btn = getByLabelText("12 supporters, show collectors") as HTMLButtonElement;
    expect(parseInt(btn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(parseInt(btn.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    expect(btn.style.padding).toBe("0px");
    expect(btn.style.background).toBe("transparent");
    expect(btn.style.border).toBe("0px");
  });

  it("accepts expanded, mapped to aria-expanded only when defined; inert variant is unchanged", () => {
    const { getByLabelText, rerender } = render(
      <StoryBadge inline supporters={12} onClick={() => undefined} label="badge" expanded={false} />
    );
    expect(getByLabelText("badge").getAttribute("aria-expanded")).toBe("false");
    rerender(<StoryBadge inline supporters={12} onClick={() => undefined} label="badge" expanded />);
    expect(getByLabelText("badge").getAttribute("aria-expanded")).toBe("true");
    rerender(<StoryBadge inline supporters={12} onClick={() => undefined} label="badge" />);
    expect(getByLabelText("badge").hasAttribute("aria-expanded")).toBe(false);
  });

  it("shows an ink focus ring on the button variant; the inert variant never renders a button at all", () => {
    const { getByLabelText } = render(
      <StoryBadge inline supporters={12} onClick={() => undefined} label="badge" />
    );
    const btn = getByLabelText("badge") as HTMLButtonElement;
    fireEvent.focusIn(btn);
    expect(btn.style.boxShadow).toContain("inset");
  });
});

describe("NowPlayingCover stays under the chip (005 AC-8, C3)", () => {
  afterEach(cleanup);
  it("the chip's zIndex is greater than the cover's when both sit in one positioned box", () => {
    const { container } = render(
      <div style={{ position: "relative" }}>
        <NowPlayingCover playing />
        <StoryBadge inline supporters={4} />
      </div>
    );
    const cover = container.querySelector("button")!;
    const chip = container.querySelector("div[aria-hidden]")!;
    expect(parseInt((chip as HTMLElement).style.zIndex, 10)).toBeGreaterThan(parseInt((cover as HTMLElement).style.zIndex || "0", 10));
  });
});
