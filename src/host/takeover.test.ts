import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findStoryList } from "./feed";
import { interceptPlay, pauseHostAudio } from "./takeover";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");

describe("interceptPlay (004 AC-1, AC-17)", () => {
  let list: HTMLOListElement; let art: HTMLElement; let bandcamp: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    document.body.innerHTML = fixture;
    list = findStoryList(document)!;
    art = list.querySelector<HTMLElement>("li.story .tralbum-art-container")!;
    // Bandcamp binds its handler on the control itself (jQuery, bubbling phase).
    bandcamp = vi.fn();
    art.addEventListener("click", bandcamp as unknown as EventListener);
  });
  afterEach(() => { document.body.innerHTML = ""; });

  it("takes the click on the art control before Bandcamp's handler, hands over the card, and gives it back when removed", () => {
    const onPlay = vi.fn();
    const remove = interceptPlay(list, onPlay);
    const icon = art.querySelector(".play-icon") as HTMLElement;
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
    icon.dispatchEvent(ev);
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onPlay.mock.calls[0]![0].li).toBe(art.closest("li"));
    expect(bandcamp).not.toHaveBeenCalled();
    expect(ev.defaultPrevented).toBe(true);
    remove();
    icon.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(bandcamp).toHaveBeenCalledTimes(1);
    expect(onPlay).toHaveBeenCalledTimes(1);
  });
  it("leaves every other click alone: the card's buy link, the sidebar, a preview button", () => {
    const onPlay = vi.fn();
    interceptPlay(list, onPlay);
    for (const sel of ["li.story a.item-link", ".story-sidebar a.pic", "li.story .preview button"]) {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) continue;
      const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(false);
    }
    expect(onPlay).not.toHaveBeenCalled();
  });
});

describe("pauseHostAudio (004 AC-1)", () => {
  afterEach(() => { document.body.innerHTML = ""; });
  it("pauses every playing Bandcamp audio element (album pages have two), never another extension's", () => {
    document.body.innerHTML = "<audio></audio><audio></audio><div class='bes-player'><audio></audio></div>";
    const audios = Array.from(document.querySelectorAll("audio"));
    const spies = audios.map((a) => { Object.defineProperty(a, "paused", { configurable: true, value: false }); return vi.spyOn(a, "pause").mockImplementation(() => undefined); });
    expect(pauseHostAudio(document)).toBe(true);
    expect(spies[0]).toHaveBeenCalled(); expect(spies[1]).toHaveBeenCalled(); expect(spies[2]).not.toHaveBeenCalled();
    document.body.innerHTML = "";
    expect(pauseHostAudio(document)).toBe(false);
  });
});

describe("interceptSidebarPlay (004 AC-20)", () => {
  let vm: HTMLElement; let bandcamp: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    document.body.innerHTML = fixture;
    vm = document.querySelector<HTMLElement>("#new-releases-vm")!;
    bandcamp = vi.fn();
    // Bandcamp binds a jQuery click on the aux link and its own handler on the Preview button.
    vm.querySelector("a.track_play_auxiliary")!.addEventListener("click", bandcamp as unknown as EventListener);
    vm.querySelector(".preview button")!.addEventListener("click", bandcamp as unknown as EventListener);
  });
  afterEach(() => { document.body.innerHTML = ""; });

  it("takes the tile's play control and its Preview button before Bandcamp, hands over the tile, and gives both back when removed", async () => {
    const { interceptSidebarPlay } = await import("./takeover");
    const onPlay = vi.fn();
    const remove = interceptSidebarPlay(vm, onPlay);
    const icon = vm.querySelector<HTMLElement>("li.new-release .play-icon")!;
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
    icon.dispatchEvent(ev);
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onPlay.mock.calls[0]![0].li).toBe(icon.closest("li"));
    expect(onPlay.mock.calls[0]![1]).toBe("play");
    expect(ev.defaultPrevented).toBe(true);
    const preview = vm.querySelector<HTMLElement>("li.new-release .preview button")!;
    const ev2 = new MouseEvent("click", { bubbles: true, cancelable: true });
    preview.dispatchEvent(ev2);
    expect(onPlay).toHaveBeenCalledTimes(2);
    expect(onPlay.mock.calls[1]![1]).toBe("preview");
    expect(ev2.defaultPrevented).toBe(true);
    expect(bandcamp).not.toHaveBeenCalled();
    remove();
    icon.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    preview.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(bandcamp).toHaveBeenCalledTimes(2);
    expect(onPlay).toHaveBeenCalledTimes(2);
  });
  it("leaves the tile's title link, its remove control, buy now and wishlist alone, and does nothing without the block", async () => {
    const { interceptSidebarPlay } = await import("./takeover");
    const onPlay = vi.fn();
    interceptSidebarPlay(vm, onPlay);
    for (const sel of ["li.new-release a.item-link", "li.new-release .remove-button", "li.new-release .buy-now a", "li.new-release .collect-item .wishlist-msg a"]) {
      const el = vm.querySelector<HTMLElement>(sel);
      expect(el, sel).not.toBeNull();
      const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
      el!.dispatchEvent(ev);
      expect(ev.defaultPrevented, sel).toBe(false);
    }
    expect(onPlay).not.toHaveBeenCalled();
    expect(typeof interceptSidebarPlay(null, onPlay)).toBe("function");
  });
});
