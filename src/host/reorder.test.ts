import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findStoryList, observeStories, stories } from "./feed";
import { applyOrder, matches, restore, snapshot } from "./reorder";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");

describe("reorder (003 AC-8)", () => {
  let list: HTMLOListElement;
  beforeEach(() => { document.body.innerHTML = fixture; list = findStoryList(document)!; });
  afterEach(() => { document.body.innerHTML = ""; });

  it("moves the same elements, never clones, and restores the exact original order", () => {
    const before = snapshot(list);
    const els = stories(list).map((s) => s.li);
    expect(before).toEqual(els);
    const reversed = els.slice().reverse();
    applyOrder(list, reversed, new Set());
    const after = stories(list).map((s) => s.li);
    expect(after).toEqual(reversed);
    expect(new Set(after)).toEqual(new Set(els)); // identity preserved
    expect(list.querySelectorAll(":scope > li.story").length).toBe(10);
    restore(list, before);
    expect(stories(list).map((s) => s.li)).toEqual(els);
    expect(list.querySelectorAll("[data-bandpass-hidden]").length).toBe(0);
  });
  it("hides through an attribute plus display none and shows again on restore", () => {
    const before = snapshot(list);
    const els = stories(list).map((s) => s.li);
    applyOrder(list, els, new Set([els[1]!, els[3]!]));
    expect(els[1]!.getAttribute("data-bandpass-hidden")).toBe("");
    expect(els[1]!.style.display).toBe("none");
    expect(els[0]!.style.display).toBe("");
    applyOrder(list, els, new Set());
    expect(els[1]!.hasAttribute("data-bandpass-hidden")).toBe(false);
    expect(els[1]!.style.display).toBe("");
    restore(list, before);
    expect(els.every((el) => el.style.display === "" && !el.hasAttribute("data-bandpass-hidden"))).toBe(true);
  });
  it("leaves foreign children where they are and fires one resize per call", () => {
    const foreign = document.createElement("li");
    foreign.className = "bes-panel";
    list.prepend(foreign);
    const resize = vi.fn();
    window.addEventListener("resize", resize);
    const els = stories(list).map((s) => s.li);
    applyOrder(list, els.slice().reverse(), new Set());
    expect(resize).toHaveBeenCalledTimes(1);
    expect(list.firstElementChild).toBe(foreign);
    restore(list, els);
    expect(resize).toHaveBeenCalledTimes(2);
    window.removeEventListener("resize", resize);
  });
  it("keeps an inline display Bandcamp set and puts it back", () => {
    const els = stories(list).map((s) => s.li);
    els[0]!.style.display = "flex";
    applyOrder(list, els, new Set([els[0]!]));
    expect(els[0]!.style.display).toBe("none");
    applyOrder(list, els, new Set());
    expect(els[0]!.style.display).toBe("flex");
  });
  it("does not wake the story observer during a move batch, but a real append in the same batch is seen, and a refill is reported", async () => {
    const cb = vi.fn();
    const stop = observeStories(list, cb);
    const before = snapshot(list);
    applyOrder(list, before.slice().reverse(), new Set());
    await Promise.resolve(); await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).not.toHaveBeenCalled();
    expect(matches(list, before)).toBe(true);
    applyOrder(list, before, new Set());
    const li = document.createElement("li"); li.className = "story fp"; li.append(Object.assign(document.createElement("div"), { className: "story-innards" }));
    list.append(li);
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenCalledTimes(1);
    cb.mockClear();
    list.replaceChildren();
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenCalled();
    expect(matches(list, before)).toBe(false);
    stop();
  });
});
