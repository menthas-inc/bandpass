import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SCHEDULER } from "../scheduler/config";
import { loadCards } from "./loadCards";

function storyLi(): HTMLElement {
  const li = document.createElement("li"); li.className = "story fp";
  li.append(Object.assign(document.createElement("div"), { className: "story-innards" }));
  return li;
}

describe("loadCards (003 AC-7)", () => {
  let list: HTMLOListElement;
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<ol id="story-list"></ol>';
    list = document.querySelector("ol")!;
    for (let i = 0; i < 20; i++) list.append(storyLi());

  });
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ""; });

  const loaderThatAdds = (n: number) => vi.fn(() => { setTimeout(() => { for (let i = 0; i < n; i++) list.append(storyLi()); }, 50); });

  it("scrolls to the bottom, waits for Bandcamp's cards, keeps the gap, stops when the wanted count is loaded", async () => {
    const scrollTo = loaderThatAdds(20);
    const progress: Array<{ loaded: number; wanted: number }> = [];
    const p = loadCards({ list, wanted: 60, cap: 800, scrollToBottom: scrollTo, onProgress: (x) => progress.push(x) });
    await vi.advanceTimersByTimeAsync(100);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(SCHEDULER.minIntervalMs - 200);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(SCHEDULER.minIntervalMs * 3);
    expect(await p).toBe("covered");
    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(progress[progress.length - 1]).toEqual({ loaded: 60, wanted: 60 });
  });
  it("stops at the cap, on a stall, and on cancel", async () => {
    let r = loadCards({ list, wanted: 1000, cap: 40, scrollToBottom: loaderThatAdds(20) });
    await vi.advanceTimersByTimeAsync(SCHEDULER.minIntervalMs * 3);
    expect(await r).toBe("cap");

    const stuck = vi.fn();
    r = loadCards({ list, wanted: 1000, cap: 800, scrollToBottom: stuck });
    await vi.advanceTimersByTimeAsync(SCHEDULER.loadStallMs * 2 + SCHEDULER.minIntervalMs * 3);
    expect(await r).toBe("stalled");
    expect(stuck).toHaveBeenCalledTimes(2);

    const ac = new AbortController();
    r = loadCards({ list, wanted: 1000, cap: 800, scrollToBottom: loaderThatAdds(20), signal: ac.signal });
    await vi.advanceTimersByTimeAsync(100);
    ac.abort();
    await vi.advanceTimersByTimeAsync(100);
    expect(await r).toBe("cancelled");
  });
  it("returns covered without scrolling when enough is already loaded", async () => {
    const scrollTo = vi.fn();
    expect(await loadCards({ list, wanted: 20, cap: 800, scrollToBottom: scrollTo })).toBe("covered");
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
