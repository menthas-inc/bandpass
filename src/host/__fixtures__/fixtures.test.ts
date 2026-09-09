import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = path.resolve(process.cwd(), "src/host/__fixtures__");
const read = (f: string) => readFileSync(path.join(dir, f), "utf8");
/** Every recorded fixture in the folder, so a new capture cannot escape the gate (004 AC-18). */
const ALL = readdirSync(dir).filter((f) => /\.(json|html)$/.test(f));
const SECRETS = [/streaming_url/, /stream_redirect/, /"email"/, /paypal/, /examplefan/, /recipient=H%20b/];
const NAMES = [/"username":\s*"(?!fan")/, /"name":\s*"(?!Fan Name")/];

describe("recorded fixtures are redacted (AC-3, AC-14, AC-15)", () => {
  it("lists every fixture in the folder", () => {
    expect(ALL.length).toBeGreaterThanOrEqual(14);
    for (const f of ["pagedata.json", "feed-updates.json", "collection-summary.json", "tralbum-details.json", "supporters-initial.json", "supporters-thumbs.json", "feed.html", "player.html", "collect-item.json", "follow-band.json", "cart-add.json", "wishlist.html", "wishlist-not-mine.html", "wishlist-pagedata.json"]) expect(ALL).toContain(f);
  });
  it.each(readdirSync(dir).filter((f) => /\.(json|html)$/.test(f)))("%s carries no stream url, email or the fan's username", (f) => {
    const text = read(f);
    for (const re of SECRETS) expect(text, String(re)).not.toMatch(re);
  });
  it.each(["pagedata.json", "feed-updates.json", "collection-summary.json", "tralbum-details.json", "supporters-initial.json", "supporters-thumbs.json", "wishlist-pagedata.json"])("%s carries no third-party names", (f) => {
    const text = read(f);
    for (const re of NAMES) expect(text, String(re)).not.toMatch(re);
  });
  it("pagedata has the keys the adapter reads", () => {
    const pd = JSON.parse(read("pagedata.json"));
    expect(pd.fan_info.fan_id).toEqual(expect.any(Number));
    expect(pd.feed.following_bands).toBeTruthy();
    expect(pd.feed.oldest_story_date).toEqual(expect.any(Number));
    expect(Array.isArray(pd.track_list)).toBe(true);
    expect(pd.track_list[0].streaming_url).toBeUndefined();
  });
  it("feed-updates has entries with sidecars", () => {
    const fu = JSON.parse(read("feed-updates.json"));
    expect(fu.ok).toBe(true);
    expect(fu.stories.entries.length).toBe(20);
    expect(fu.stories.oldest_story_date).toEqual(expect.any(Number));
    expect(Object.keys(fu.fan_info).length).toBeGreaterThan(0);
  });
  it("collection-summary keys its lookup by type and id", () => {
    const cs = JSON.parse(read("collection-summary.json")).collection_summary;
    const key = Object.keys(cs.tralbum_lookup)[0]!;
    expect(key).toMatch(/^[at]\d+$/);
    expect(cs.follows.following).toBeTruthy();
  });
  it("tralbum-details is an album with its tracks", () => {
    const td = JSON.parse(read("tralbum-details.json"));
    expect(td.type).toBe("a");
    expect(td.tracks.length).toBeGreaterThan(1);
    expect(td.tracks[0].streaming_url).toBeUndefined();
  });
  it.each(["supporters-initial.json", "supporters-thumbs.json"])("%s is redacted: placeholder token, no comment text, no image id (003 AC-12, AC-18)", (f) => {
    const raw = JSON.parse(read(f));
    const rows: Array<Record<string, unknown>> = raw.thumbs ?? raw.results;
    expect(rows.length).toBe(5);
    for (const r of rows) {
      expect(r.token).toBe("t");
      expect(r.image_id).toBe(0);
      expect(r.why === null || r.why === "").toBe(true);
      expect(r.fav_track_title === null || r.fav_track_title === "").toBe(true);
      expect(r.fan_id).toEqual(expect.any(Number));
    }
  });
  it("supporters fixtures carry the keys the adapter reads and say more is available", () => {
    const init = JSON.parse(read("supporters-initial.json"));
    expect(Object.keys(init).sort()).toEqual(["more_reviews_available", "more_thumbs_available", "reviews", "thumbs"]);
    expect(init.more_thumbs_available).toBe(true);
    const page = JSON.parse(read("supporters-thumbs.json"));
    expect(Object.keys(page).sort()).toEqual(["more_available", "results"]);
    expect(page.more_available).toBe(true);
  });
  it("player.html has Bandcamp's one audio element and a playing story", () => {
    const html = read("player.html");
    expect(html.match(/<audio/g)?.length).toBe(1);
    expect(html).toContain("track_play_hilite");
    expect(html).toContain("tralbum-art-container");
  });
  it("wishlist fixtures: the fan container with mine, the tabs, four grid wrappers, the pager, the other extension's nodes, ten cards with three hand-edited variants; the not-mine copy; the page data with the keys the adapter reads (005 AC-14)", () => {
    const html = read("wishlist.html");
    expect(html).toContain('class="fan-container mine');
    expect(html).toContain('id="grid-tabs"');
    for (const id of ["collection-grid", "wishlist-grid", "collection-search-grid", "wishlist-search-grid"]) expect(html).toContain(`id="${id}"`);
    expect(html).toContain('id="wishlist-grid" class="grid active');
    expect(html).toContain("show-more");
    expect(html.match(/bes-/g)?.length ?? 0).toBeGreaterThan(0);
    expect(html.match(/class="collection-item-container/g)?.length).toBe(10);
    expect(html).toContain("item-details-container"); expect(html).toContain("collection-item-fav-track"); expect(html).toContain("track_play_auxiliary");
    expect(html.match(/data-tralbumtype="t"/g)?.length).toBe(1);
    expect(html.match(/data-ispurchasable="false"/g)?.length).toBe(1);
    expect(html.match(/collection-item-actions wishlisted purchased/g)?.length).toBe(1);
    expect(html).not.toMatch(/data-token="\d{6,}/); expect(html).not.toContain("recipient=H");
    const other = read("wishlist-not-mine.html");
    expect(other).toContain('class="fan-container "'); expect(other).not.toContain("fan-container mine");
    const pd = JSON.parse(read("wishlist-pagedata.json"));
    expect(pd.fan_data.is_own_page).toBe(true);
    expect(pd.identities.fan.id).toEqual(expect.any(Number));
    expect(Object.keys(pd.item_cache.wishlist).length).toBeGreaterThanOrEqual(10);
    expect(Object.keys(pd.item_cache.collection).length).toBe(3);
    const first = Object.values(pd.item_cache.wishlist)[0] as { band_id: number; also_collected_count: number; url_hints: { subdomain: string } };
    expect(first.band_id).toEqual(expect.any(Number)); expect(first.also_collected_count).toEqual(expect.any(Number)); expect(first.url_hints.subdomain).toMatch(/^band/);
    expect(Object.values(pd.tracklists.wishlist).every((t) => Array.isArray(t) && t.length === 1)).toBe(true);
  });
});
