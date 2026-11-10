import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { Window } from "happy-dom";
import { albumStories, containStories, storyDetails, countStories, findStoriesHeader, findStoryList, hostContainerTop, isFeedUrl, observeStories, stories, supporterThumbs } from "./feed";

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

describe("containStories", () => {
  it("adds one rule that lets the browser skip off-screen story cards, once, and removes it on off (the person, 2026-10-06: hundreds of loaded cards made the page slow)", () => {
    const doc = feedDocument();
    const rules = () => Array.from(doc.querySelectorAll("style[data-bandpass='story-containment']"));
    containStories(doc, true); containStories(doc, true);
    expect(rules().length).toBe(1);
    expect(rules()[0]!.textContent).toContain("content-visibility: auto");
    expect(rules()[0]!.textContent).toContain("li.story");
    containStories(doc, false);
    expect(rules().length).toBe(0);
    containStories(doc, false); // nothing to remove: fine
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
    li.append(Object.assign(doc.createElement("div"), { className: "story-innards" }));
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

describe("stories (003 AC-8, AC-18)", () => {
  it("lists every Bandcamp story with its identity and art, both item types", async () => {
    const { stories } = await import("./feed");
    const doc = feedDocument();
    const list = findStoryList(doc)!;
    const all = stories(list);
    expect(all.length).toBe(10);
    expect(all[0]!.key).toMatch(/^[at]\d+$/);
    expect(all[0]!.type).toMatch(/^[at]$/);
    expect(all[0]!.art?.classList.contains("tralbum-art-container")).toBe(true);
    expect(all[0]!.li.classList.contains("story")).toBe(true);
    expect(all[0]!.fanId).toBe(Number(all[0]!.li.dataset.storyFanId));
    expect(all[0]!.fanId).toBeGreaterThan(0);
    expect(all[0]!.fanName.length).toBeGreaterThan(0);
    expect(all[0]!.supportedBy?.classList.contains("collected-by")).toBe(true);
    expect(all[0]!.supportedByHeader?.classList.contains("collected-by-header")).toBe(true);
    expect(all[0]!.playButton?.classList.contains("play-button")).toBe(true);
    expect(all[0]!.featuredTrackId).toBeGreaterThan(0);
    expect(all[0]!.collect?.classList.contains("collect-item")).toBe(true);
    expect(all[0]!.collectList?.tagName).toBe("UL");
    expect(all[0]!.collectList?.querySelector("li.buy-now")).not.toBeNull();
    expect(all[0]!.itemUrl).toMatch(/^https:\/\/[a-z0-9-]+\.bandcamp\.com\/(album|track)\//);
    expect(all[0]!.itemUrl).not.toContain("?");
    expect(all[0]!.title.length).toBeGreaterThan(0);
    expect(all[0]!.artist.startsWith("by ")).toBe(false);
    expect(all[0]!.artId).toBe(0); // the fixture strips image sources
    list.querySelector<HTMLImageElement>("li.story img.tralbum-art-large")!.setAttribute("src", "https://f4.bcbits.com/img/a4283092096_16.jpg");
    expect(stories(list)[0]!.artId).toBe(4283092096);
  });
  it("refuses an item link off bandcamp.com or off https, and finds the page body (004)", async () => {
    const { stories, pageBody } = await import("./feed");
    const doc = feedDocument();
    const list = findStoryList(doc)!;
    const links = list.querySelectorAll<HTMLAnchorElement>(":scope > li.story a.item-link");
    links[0]!.setAttribute("href", "javascript:alert(1)");
    links[1]!.setAttribute("href", "https://evil.example/album/x");
    const all = stories(list);
    expect(all[0]!.itemUrl).toBeNull();
    expect(all[1]!.itemUrl).toBeNull();
    expect(pageBody(doc)?.id).toBe("pgBd"); // the fixture wraps the page in #pgBd like the live page
  });
  it("takes the fan's avatar only from Bandcamp's image host (003 tweak)", async () => {
    const { stories } = await import("./feed");
    const doc = feedDocument();
    const list = findStoryList(doc)!;
    const imgs = list.querySelectorAll<HTMLImageElement>(":scope > li.story > .story-sidebar img.fan-image");
    imgs[0]!.setAttribute("src", "https://f4.bcbits.com/img/0012345_42.jpg");
    imgs[1]!.setAttribute("src", "https://evil.example/img/x.jpg");
    imgs[2]!.setAttribute("src", "javascript:alert(1)");
    const all = stories(list);
    expect(all[0]!.fanImage).toBe("https://f4.bcbits.com/img/0012345_42.jpg");
    expect(all[1]!.fanImage).toBeNull();
    expect(all[2]!.fanImage).toBeNull();
    expect(all[3]!.fanImage).toBeNull(); // the fixture strips image sources
  });
  it("keeps a Bandcamp story that Bandcamp Enhancement Suite has tagged, and skips a row it inserted", async () => {
    const { stories } = await import("./feed");
    const doc = feedDocument();
    const list = findStoryList(doc)!;
    const first = list.querySelector<HTMLElement>(":scope > li.story")!;
    first.classList.add("bes-decorated");
    const inserted = doc.createElement("li");
    inserted.className = "story bes-panel";
    list.append(inserted);
    expect(stories(list).length).toBe(10);
    expect(countStories(list)).toBe(10);
    expect(stories(list)[0]!.li).toBe(first);
  });
});

describe("findStoriesHeader (the receipt's anchor, 2026-09-09)", () => {
  it("returns the Fan Activity heading inside #stories, the story list's previous sibling", () => {
    const doc = feedDocument();
    const h2 = findStoriesHeader(doc);
    expect(h2?.tagName).toBe("H2");
    expect(h2?.textContent).toBe("Fan Activity");
    expect(h2?.nextElementSibling).toBe(findStoryList(doc));
  });
  it("is null without the stories block", () => {
    expect(findStoriesHeader(feedDocument("<div><h2>Fan Activity</h2></div>"))).toBeNull();
  });
});

describe("supporterThumbs (followed supporters first, 2026-09-10)", () => {
  it("lists Bandcamp's thumbs in a story's supported-by block with the fan's slug from the link, and their container", () => {
    const doc = feedDocument();
    const card = stories(findStoryList(doc)!).find((c) => c.supportedBy && c.supportedBy.querySelectorAll("a.fan.pic").length > 2)!;
    const t = supporterThumbs(card)!;
    expect(t.container).toBeTruthy();
    expect(t.thumbs.length).toBeGreaterThan(2);
    for (const th of t.thumbs) { expect(th.a.tagName).toBe("A"); expect(th.a.parentElement).toBe(t.container); expect(th.img?.tagName).toBe("IMG"); }
    expect(t.thumbs.map((th) => th.slug)).toContain("simonecappelletto");
    expect(t.thumbs.every((th) => th.slug === null || /^[a-z0-9_.-]{1,64}$/.test(th.slug))).toBe(true);
    const bare = { ...card, supportedBy: null };
    expect(supporterThumbs(bare)).toBeNull();
  });
});

describe("storyDetails (2026-11-10: the album's track list mounts at its end)", () => {
  it("is the details column under each story's art, holding Bandcamp's title link and Preview", () => {
    const cards = stories(findStoryList(feedDocument())!);
    expect(cards.length).toBe(10);
    for (const c of cards) {
      const d = storyDetails(c)!;
      expect(d.classList.contains("tralbum-details")).toBe(true);
      expect(d.querySelector(".collection-item-title")).not.toBeNull();
      expect(c.li.contains(d)).toBe(true);
    }
  });
  it("is null on a story without one", () => {
    const cards = stories(findStoryList(feedDocument())!);
    cards[0]!.li.querySelector(".tralbum-details")!.remove();
    expect(storyDetails(cards[0]!)).toBeNull();
  });
});
