import { describe, expect, it } from "vitest";
import { discoverPage } from "./discoverPage";
import { fanPage } from "./fanPage";
import { feedPage } from "./feedPage";
import { bandPage } from "./bandPage";

// The manifest's match and exclude patterns (manifest.expected.json) mirror these predicates: one script per page.
const u = (s: string) => new URL(s);
describe("page modules (the per-page split, 2026-09-10 night)", () => {
  it("each module claims its own page and no other's", () => {
    expect(feedPage.matches(u("https://bandcamp.com/examplefan/feed"))).toBe(true);
    expect(fanPage.matches(u("https://bandcamp.com/examplefan/feed"))).toBe(false);
    expect(discoverPage.matches(u("https://bandcamp.com/examplefan/feed"))).toBe(false);
    expect(fanPage.matches(u("https://bandcamp.com/examplefan"))).toBe(true);
    expect(fanPage.matches(u("https://bandcamp.com/examplefan/wishlist"))).toBe(true);
    expect(feedPage.matches(u("https://bandcamp.com/examplefan"))).toBe(false);
    expect(discoverPage.matches(u("https://bandcamp.com/discover/jazz"))).toBe(true);
    expect(fanPage.matches(u("https://bandcamp.com/discover/jazz"))).toBe(false);
    // Pages Bandpass never draws on: the fan script runs there and idles.
    for (const p of [feedPage, fanPage, discoverPage]) { expect(p.matches(u("https://bandcamp.com/cart"))).toBe(false); expect(p.matches(u("https://scissorandthread.bandcamp.com/album/leland"))).toBe(false); }
  });
  it("011: the band module claims a band's own subdomain and nothing on the apex", () => {
    expect(bandPage.matches(u("https://jialing.bandcamp.com/"))).toBe(true);
    expect(bandPage.matches(u("https://jialing.bandcamp.com/music"))).toBe(true);
    expect(bandPage.matches(u("https://bandcamp.com/discover"))).toBe(false);
    expect(bandPage.matches(u("https://bandcamp.com/examplefan"))).toBe(false);
    for (const p of [feedPage, fanPage, discoverPage]) expect(p.matches(u("https://jialing.bandcamp.com/music"))).toBe(false);
  });
});

