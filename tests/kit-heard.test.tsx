// 011: the heard chip, the narrow card variant and the disabled row for a track without a stream.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/preact";
import { ArtPlay, HeardChip } from "@kit/FeedMarks/FeedMarks";
import { IconHeadphones } from "@kit/Glyphs/Glyphs";
import { WishlistExtras } from "@kit/WishlistExtras/WishlistExtras";
import { RecCard } from "@kit/Recommend/Recommend";
import { BP } from "@kit/theme";

describe("HeardChip (011 AC-6)", () => {
  afterEach(cleanup);
  it("is one ink chip with the headphones glyph and no text, named Heard, inert to the pointer", () => {
    const { getByRole, container } = render(<HeardChip inline />);
    const chip = getByRole("img", { name: "Heard" });
    expect(chip.textContent).toBe("");
    expect(chip.style.pointerEvents).toBe("none");
    expect(chip.style.background).toBeTruthy();
    expect(container.querySelectorAll("svg").length).toBe(1);
    expect(container.querySelector("button")).toBeNull();
  });
  it("draws the glyph at 24 px in Bandpass's colours: our ink on our light ochre (the person, 2026-10-14)", () => {
    const { getByRole, container } = render(<HeardChip inline />);
    const chip = getByRole("img", { name: "Heard" });
    const probe = document.createElement("div"); probe.style.background = BP.ochreLight; probe.style.color = BP.ink;
    expect(chip.style.background).toBe(probe.style.background);
    expect(chip.style.color).toBe(probe.style.color);
    expect(container.querySelector("svg")!.style.width).toBe("24px");
  });
  it("sits at the art's top left unless laid out inline", () => {
    const { getByRole } = render(<HeardChip />);
    const chip = getByRole("img", { name: "Heard" });
    expect(chip.style.position).toBe("absolute");
    expect(chip.style.left).toBe("0px");
    expect(chip.style.top).toBe("0px");
  });
  it("the glyph is headphones with a check (a bare headphone reads as playing now), and not the owned check", () => {
    const { container } = render(<IconHeadphones />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.querySelector("[data-part='check']")).not.toBeNull();
    expect(svg.querySelectorAll("rect").length).toBe(2);
    expect(container.innerHTML).not.toContain("M5 8.2l2 2 4-4.2");
  });
});

describe("WishlistExtras rows without a stream (011 AC-5)", () => {
  afterEach(cleanup);
  const tracks = [
    { id: 1, n: 1, title: "Intro", duration: 65, price: 1 },
    { id: 2, n: 2, title: "Locked", duration: 200, price: 1, streamable: false as const },
  ];
  it("a track without a stream is faded, named as unplayable, aria-disabled, and its press plays nothing; its buy stays", () => {
    const onPlayTrack = vi.fn();
    const { getByLabelText, container } = render(<WishlistExtras artist="Band" tracks={tracks} trackStates={{}} onPlayTrack={onPlayTrack} onBuyTrack={() => undefined} coarse />);
    const row = getByLabelText("Locked can't be played") as HTMLButtonElement;
    expect(row.getAttribute("aria-disabled")).toBe("true");
    expect(row.style.opacity).toBe("0.4");
    fireEvent.click(row);
    expect(onPlayTrack).not.toHaveBeenCalled();
    expect(container.querySelector("button[aria-label^='Add Locked to cart']")).not.toBeNull();
    fireEvent.click(getByLabelText("1. Intro, 1:05"));
    expect(onPlayTrack).toHaveBeenCalledTimes(1);
  });
});

describe("WishlistExtras narrow (011 AC-4)", () => {
  afterEach(cleanup);
  const tracks = [{ id: 1, n: 1, title: "A title long enough to need room", duration: 65, price: 1 }];
  it("a narrow card gives the title the row: a smaller end slot, a shorter list, and View cart free to wrap", () => {
    const { container, getByRole } = render(<WishlistExtras narrow artist="Band" tracks={tracks} price={5} currency="USD" cartState="incart" trackStates={{}} />);
    const slot = container.querySelector<HTMLElement>("[role=group] span[style*='position: relative']")!;
    expect(slot.style.minWidth).toBe("40px");
    expect(getByRole("group").style.maxHeight).toBe("104px");
    const cartRow = container.querySelector<HTMLElement>("a[href='https://bandcamp.com/cart']")!.parentElement!;
    expect(cartRow.style.flexWrap).toBe("wrap");
  });
  it("a wide card is as it was", () => {
    const { container, getByRole } = render(<WishlistExtras artist="Band" tracks={tracks} price={5} currency="USD" cartState="incart" trackStates={{}} />);
    expect(container.querySelector<HTMLElement>("[role=group] span[style*='position: relative']")!.style.minWidth).toBe("56px");
    expect(getByRole("group").style.maxHeight).toBe("130px");
    void BP;
  });
});

describe("ArtPlay (011 AC-10)", () => {
  afterEach(cleanup);
  it("is a real 44 px button named for the release, at the art's bottom left, hidden until revealed but always focusable", () => {
    const onClick = vi.fn();
    const { getByRole, rerender } = render(<ArtPlay label="Play WHISTLE TIP" revealed={false} onClick={onClick} />);
    const b = getByRole("button", { name: "Play WHISTLE TIP" }) as HTMLButtonElement;
    expect(b.getAttribute("type")).toBe("button");
    expect(b.style.minWidth).toBe("44px");
    expect(b.style.minHeight).toBe("44px");
    expect(b.style.left).toBe("0px"); expect(b.style.bottom).toBe("0px");
    expect(b.style.opacity).toBe("0");
    expect(b.tabIndex).not.toBe(-1);
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<ArtPlay label="Play WHISTLE TIP" revealed onClick={onClick} />);
    expect((getByRole("button") as HTMLElement).style.opacity).toBe("1");
  });
});

describe("RecCard heard (011 AC-6)", () => {
  afterEach(cleanup);
  it("draws the heard chip on the art when heard, and nothing otherwise", () => {
    const { queryAllByRole, rerender } = render(<RecCard id="a1" reason="" title="T" artist="A" artUrl={null} itemUrl={null} heard />);
    expect(queryAllByRole("img", { name: "Heard" }).length).toBe(1);
    rerender(<RecCard id="a1" reason="" title="T" artist="A" artUrl={null} itemUrl={null} />);
    expect(queryAllByRole("img", { name: "Heard" }).length).toBe(0);
  });
});

describe("WishlistExtras on a host palette (011 UX review)", () => {
  afterEach(cleanup);
  const light = { ink: "rgb(217, 217, 217)", muted: "rgba(217, 217, 217, 0.7)", rule: "rgba(217, 217, 217, 0.25)", passband: "rgba(217, 217, 217, 0.12)", passbandSoft: "rgba(217, 217, 217, 0.06)" };
  it("the filled cart control keeps our ink on our ochre whatever the band's text colour", () => {
    const { container } = render(<WishlistExtras palette={light} artist="Band" tracks={[]} price={5} currency="USD" cartState="idle" />);
    const span = Array.from(container.querySelectorAll<HTMLElement>("button span")).find((x) => /Add to cart/.test(x.textContent ?? ""))!;
    expect(span.style.color).not.toBe("");
    expect(span.style.color).not.toBe("rgb(217, 217, 217)");
  });
  it("an unstreamable row fades its duration too", () => {
    const { container } = render(<WishlistExtras artist="Band" tracks={[{ id: 2, n: 2, title: "Locked", duration: 200, streamable: false }]} trackStates={{}} />);
    const time = Array.from(container.querySelectorAll<HTMLElement>("span")).find((x) => x.textContent === "3:20" && !x.querySelector("span"))!;
    expect(time.style.opacity).toBe("0.4");
  });
  it("the price picker reads a light rgb ink as a dark ground", () => {
    const { container } = render(<WishlistExtras palette={light} askPrice artist="Band" tracks={[]} price={5} currency="USD" cartState="idle" />);
    const add = Array.from(container.querySelectorAll("button")).find((b) => /Add to cart/.test(b.textContent ?? ""))!;
    fireEvent.click(add);
    expect(container.querySelector("[data-dark='true']")).not.toBeNull();
  });
});

describe("ArtPlay while its card plays (011, the person: keep it bottom left)", () => {
  afterEach(cleanup);
  it("draws pause in the same square at the same corner, always shown, and plays nothing new when pressed (the caller pauses)", () => {
    const onClick = vi.fn();
    const { getByRole } = render(<ArtPlay label="Pause" playing revealed={false} onClick={onClick} />);
    const b = getByRole("button", { name: "Pause" }) as HTMLButtonElement;
    expect(b.style.left).toBe("0px"); expect(b.style.bottom).toBe("0px");
    expect(b.style.opacity).toBe("1");
    expect(b.querySelectorAll("rect").length).toBe(2); // the pause glyph
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
