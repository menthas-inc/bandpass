import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { Window } from "happy-dom";
import { albumStories, countStories, findStoryList, hostContainerTop, isFeedUrl, observeStories } from "./feed";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
function feedDocument(html = fixture) {
  const win = new Window({ url: "https://bandcamp.com/examplefan/feed" });
  win.document.body.innerHTML = html;
  return win.document as unknown as Document;
}

describe("isFeedUrl", () => {
  it.each([
    ["https://bandcamp.com/examplefan/feed", true],
    ["https://bandcamp.com/examplefan/feed/", true],
    ["https://bandcamp.com/examplefan/feed?x=1", true],
    ["https://bandcamp.com/examplefan", false],
    ["https://bandcamp.com/examplefan/wishlist", false],
    ["https://bandcamp.com/feed", false],
    ["https://scissorandthread.bandcamp.com/examplefan/feed", false],
    ["http://bandcamp.com/examplefan/feed", false],
  ])("%s → %s", (url, expected) => {
    expect(isFeedUrl(new URL(url))).toBe(expected);
  });
});

describe("findStoryList and countStories", () => {
  it("finds the list in the fixture and counts ten stories", () => {
    const doc = feedDocument();
    const list = findStoryList(doc);
    expect(list).not.toBeNull();
    expect(countStories(list!)).toBe(10);
  });
  it("counts zero when Bandcamp has emptied the list", () => {
    const doc = feedDocument();
    const list = findStoryList(doc)!;
    list.replaceChildren();
    expect(countStories(list)).toBe(0);
  });
  it("returns null on a document without the list", () => {
    const doc = feedDocument("<div id='dash-container'><div id='sidebar'></div></div>");
    expect(findStoryList(doc)).toBeNull();
  });
  it("never matches the other extension's nodes", () => {
    const doc = feedDocument();
    const list = findStoryList(doc)!;
    const foreign = doc.createElement("li");
    foreign.className = "bes-story story";
    list.append(foreign);
    expect(countStories(list)).toBe(10);
  });
});

describe("observeStories", () => {
  it("reports the new count when stories are appended or removed, and disconnects", async () => {
    const doc = feedDocument();
    const list = findStoryList(doc)!;
    const cb = vi.fn();
    const stop = observeStories(list, cb);
    const li = doc.createElement("li");
    li.className = "story fp";
    list.append(li);
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenLastCalledWith(11);
    list.replaceChildren();
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenLastCalledWith(0);
    stop();
    list.append(doc.createElement("li"));
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenCalledTimes(2);
  });
});

describe("hostContainerTop", () => {
  it("returns the container's viewport top, or null without it", () => {
    const doc = feedDocument();
    expect(hostContainerTop(doc)).not.toBeNull();
    const bare = feedDocument("<div id='sidebar'></div>");
    expect(hostContainerTop(bare)).toBeNull();
  });
});

describe("albumStories", () => {
  it("lists album stories with their ids and art container, skipping tracks and broken ids", () => {
    const doc = feedDocument();
    const list = findStoryList(doc)!;
    const items = list.querySelectorAll<HTMLElement>(":scope > li.story > .story-innards");
    items[0]!.dataset.itemtype = "a";
    items[1]!.dataset.itemtype = "a"; items[1]!.dataset.tralbumid = "not-a-number";
    const albums = albumStories(list);
    expect(albums.length).toBe(1);
    expect(albums[0]!.key).toBe(`a${items[0]!.dataset.tralbumid}`);
    expect(albums[0]!.bandId).toBe(Number(items[0]!.dataset.bandid));
    expect(albums[0]!.art?.classList.contains("tralbum-art-container")).toBe(true);
  });
});
