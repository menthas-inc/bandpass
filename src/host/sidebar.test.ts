import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Window } from "happy-dom";
import { isShown, newReleases } from "./feed";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
function feedDocument(html = fixture) {
  const win = new Window({ url: "https://bandcamp.com/examplefan/feed" });
  win.document.body.innerHTML = html;
  return win.document as unknown as Document;
}

describe("newReleases (004 AC-20): the sidebar's tiles as playable cards", () => {
  it("lists every tile with the identity the run needs, read off Bandcamp's own attributes and its item json", () => {
    const doc = feedDocument();
    const tiles = newReleases(doc);
    expect(tiles.length).toBe(40);
    const t = tiles.find((x) => x.tralbumId === 3573376886)!;
    expect(t.key).toBe("a3573376886"); expect(t.type).toBe("a");
    expect(t.bandId).toBe(3850961412);
    expect(t.featuredTrackId).toBe(3904233432);
    expect(t.title).toBe("Mathare Slum Kids Project");
    expect(t.artist).toBe("United Freedom Collective, Moseh Drummist");
    expect(t.artId).toBe(1812403989);
    expect(t.itemUrl).toBe("https://unitedfreedomcollective.bandcamp.com/album/mathare-slum-kids-project");
    expect(t.art!.classList.contains("collection-item-art-container")).toBe(true);
    expect(t.playButton!.classList.contains("play-button")).toBe(true);
    expect(t.collect!.getAttribute("data-collect-item")).toBe("a3573376886");
    expect(t.collectList).toBeNull(); // no Queue control on a 135 px tile
    expect(t.li.classList.contains("new-release")).toBe(true);
    expect(t.fanId).toBe(0); expect(t.supportedBy).toBeNull();
    expect(t.following).toBe(true);
  });
  it("skips a tile with a broken id, a foreign item url, or no item json, and never reads a bes- node", () => {
    const doc = feedDocument();
    const lis = doc.querySelectorAll<HTMLElement>("li.new-release");
    lis[0]!.setAttribute("data-tralbumid", "x");
    lis[1]!.removeAttribute("data-item-json");
    lis[2]!.setAttribute("data-item-json", JSON.stringify({ band_id: 5, item_url: "https://evil.example/album/x", item_art_id: 7 }));
    const bes = doc.createElement("li"); bes.className = "bes-suggestion new-release"; lis[3]!.after(bes);
    const tiles = newReleases(doc);
    expect(tiles.length).toBe(38);
    const odd = tiles.find((t) => t.li === lis[2])!;
    expect(odd.itemUrl ?? "").not.toContain("evil"); // the tile's own link wins; json only when the link is missing
    lis[2]!.querySelectorAll("a.item-link").forEach((a) => a.remove());
    expect(newReleases(doc).find((t) => t.li === lis[2])!.itemUrl).toBeNull();
    expect(odd.artId).toBe(7);
    expect(tiles.some((t) => t.li === bes)).toBe(false);
  });
  it("isShown reads Bandcamp's own hiding of the tiles past the first four", () => {
    const doc = feedDocument();
    const lis = doc.querySelectorAll<HTMLElement>("li.new-release");
    expect(isShown(lis[0]!)).toBe(true);
    lis[5]!.style.display = "none";
    expect(isShown(lis[5]!)).toBe(false);
  });
  it("finds nothing on a page without the sidebar block", () => {
    expect(newReleases(feedDocument("<div id='pgBd'></div>"))).toEqual([]);
  });
});

describe("storyColumn (004 tweak 2026-09-08): where the cards stand", () => {
  it("measures the story list's left and width, and answers null when the page cannot be measured", async () => {
    const { storyColumn } = await import("./feed");
    const doc = feedDocument();
    expect(storyColumn(doc)).toBeNull(); // no layout in the test document
    const list = doc.querySelector("ol#story-list") as HTMLElement;
    list.getBoundingClientRect = () => ({ left: 541, width: 645, top: 0, right: 1186, bottom: 0, height: 0, x: 541, y: 0, toJSON: () => ({}) }) as DOMRect;
    expect(storyColumn(doc)).toEqual({ left: 541, width: 645 });
    expect(storyColumn(feedDocument("<div id='pgBd'></div>"))).toBeNull();
  });
});

describe("story type (tweak 2026-09-08): a purchase or a release", () => {
  it("reads the type off the li's class: fp for the fixture's cards, nr for a release card, and keeps the release card's identity", async () => {
    const { stories, findStoryList } = await import("./feed");
    const doc = feedDocument();
    const list = findStoryList(doc)!;
    expect(new Set(stories(list).map((c) => c.storyType))).toEqual(new Set(["fp"]));
    list.insertAdjacentHTML("beforeend", readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/story-nr.html"), "utf8"));
    const all = stories(list);
    expect(all.length).toBe(11);
    const nr = all[10]!;
    expect(nr.storyType).toBe("nr");
    expect(nr.fanId).toBe(0);
    expect(nr.type).toBe("a"); expect(nr.tralbumId).toBeGreaterThan(0);
    expect(nr.art).not.toBeNull();
  });
});
