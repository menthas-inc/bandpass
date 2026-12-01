import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = path.resolve(process.cwd(), "src/host/__fixtures__");
/** HTML fixtures carry page data as an attribute, quotes escaped: the gate reads it as the page would (security review, 013). */
const unescape = (t: string) => t.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const read = (f: string) => unescape(readFileSync(path.join(dir, f), "utf8"));
/** Every recorded fixture in the folder, so a new capture cannot escape the gate (004 AC-18). */
const ALL = readdirSync(dir).filter((f) => /\.(json|html)$/.test(f));
const SECRETS = [/stat_params/, /streaming_url/, /stream_redirect/, /"email"/, /paypal/, /examplefan/, /recipient=H%20b/, /\b9000001\b/, /"userId":900000002/, /otherfan1/, /9000004/];
const NAMES = [/"username":\s*"(?!fan")/, /"name":\s*"(?!Fan Name")/];

/**
 * The wishlist research captures, redacted in this change: the person's identifiers must
 * never survive a capture (005 SECURITY). Scoped to these two files, not every
 * `research/**\/*.html`: other captures under research/ (research/feed/*, research/wishlist/probes/*)
 * carry the same real fan's identifiers and are out of this change's edit scope; widening this
 * scan to all of research/ would fail on files this change is not authorized to touch. Flagged
 * for a follow-up redaction pass.
 */
const researchDir = path.resolve(process.cwd(), "research");
// Every capture under research/, found at test time: a new capture is under the gate the moment it lands.
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith(".html") ? [path.join(dir, e.name)] : []));
// The public copy of this repo leaves research/ out (.claude/scripts/publish-public.sh).
const RESEARCH_HTML = existsSync(researchDir) ? walk(researchDir) : [];

describe("recorded fixtures are redacted (AC-3, AC-14, AC-15)", () => {
  it("013: the gate reads escaped page data as the page would", () => {
    expect(unescape('data-blob="{&quot;email&quot;:1}"')).toMatch(/"email"/);
  });
  it("lists every fixture in the folder", () => {
    expect(ALL.length).toBeGreaterThanOrEqual(18);
    for (const f of ["pagedata.json", "feed-updates.json", "collection-summary.json", "tralbum-details.json", "band-details.json", "band-details-label.json", "band-details-404.json", "supporters-initial.json", "supporters-thumbs.json", "feed.html", "player.html", "collect-item.json", "follow-band.json", "cart-add.json", "wishlist.html", "wishlist-not-mine.html", "wishlist-pagedata.json", "fan-collection-items.json", "fan-following-fans.json", "fan-followers.json", "fan-follow.json", "bandpage.html", "bandpage-album.html", /* 013 */ "fan-visitor.html", "fan-collection-100.json", /* 018: hand-made cases plus B1's live captures */ "following-bands.json", "search-autocomplete.json", "wishlist-items.json"]) expect(ALL).toContain(f);
  });
  it.each(readdirSync(dir).filter((f) => /\.(json|html)$/.test(f)))("%s carries no stream url, email or the fan's username", (f) => {
    const text = read(f);
    for (const re of SECRETS) expect(text, String(re)).not.toMatch(re);
  });
  it.skipIf(!existsSync(researchDir))("lists the wishlist research captures", () => {
    expect(RESEARCH_HTML.length).toBeGreaterThanOrEqual(6);
  });
  // The captures are the raw page (stream urls and the username are its anatomy); what must never be in them is the person's account: ids, image id, gift-link name.
  const IDENTIFIERS = [/900000002/, /90000003/, /9000001/, /H%20b/, /recipient=H\b/, /otherfan1/, /9000004/, /* 011: a signed stream's token (the band captures carry stream urls) */ /[?&](amp;)?t=[0-9a-f]{32,}/];
  it.each(RESEARCH_HTML)("%s carries none of the person's identifiers (005 SECURITY)", (f) => {
    const text = readFileSync(f, "utf8");
    for (const re of IDENTIFIERS) expect(text, String(re)).not.toMatch(re);
  });
  it.each(["pagedata.json", "feed-updates.json", "collection-summary.json", "tralbum-details.json", "supporters-initial.json", "supporters-thumbs.json", "wishlist-pagedata.json", "fan-collection-items.json", "fan-following-fans.json", "fan-followers.json", "fan-collection-100.json", "fan-visitor.html"])("%s carries no third-party names", (f) => {
    const text = read(f);
    for (const re of NAMES) expect(text, String(re)).not.toMatch(re);
  });
  // 018: a search capture names fans in its "f" rows, and a follow list says whom the person follows: placeholders only.
  it("018: search and follow-list fixtures carry placeholder names only", () => {
    const search = JSON.parse(read("search-autocomplete.json"));
    const rows = [search.ok, search.empty, search.captured].flatMap((a) => a?.auto?.results ?? []);
    for (const r of rows.filter((r: { type: string }) => r.type === "f")) expect(r.name).toBe("Fan Name");
    const fb = JSON.parse(read("following-bands.json"));
    const follows = [fb.ok, fb.captured, fb.capturedNext].flatMap((p) => p?.followeers ?? []) as Array<{ name?: string | null }>;
    for (const f of follows) if (f.name) expect(f.name).toMatch(/^(Artist|Label|Band) \w+$|^Bad Row$/);
  });
  // B1: the person's own wishlist, scrubbed: placeholder titles and artists, no fan id, gift names or urls.
  it("018: the wishlist capture carries placeholders only", () => {
    const items = JSON.parse(read("wishlist-items.json")).captured.items as Array<Record<string, unknown>>;
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) {
      expect(String(i.item_title)).toMatch(/^(Album|Track) \d+$/);
      expect(String(i.band_name)).toMatch(/^Artist \d+$/);
      expect(i.fan_id).toBe(1);
      expect(i.gift_sender_name ?? null).toBeNull();
      expect(i.gift_recipient_name ?? null).toBeNull();
      expect(String(i.item_url ?? "")).toMatch(/^(https:\/\/example\.bandcamp\.com\/.*)?$/);
    }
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
  it("wishlist fixtures: the fan container with mine, #grids nesting (grid-tabs-anchor, grid-tabs-sticky, wishlist-controls), eight grid wrappers, the pager, the other extension's nodes, ten wishlist cards with three hand-edited variants plus one hidden-items test card; the not-mine copy; the page data with the keys the adapter reads (005 AC-14, host-page review)", () => {
    const html = read("wishlist.html");
    expect(html).toContain('class="fan-container mine');
    expect(html).toContain('id="grids"');
    expect(html).toContain('id="grid-tabs"');
    expect(html).toContain('class="grid-tabs-anchor"');
    expect(html).toContain('id="grid-tabs-sticky"');
    expect(html).toContain('id="wishlist-controls"');
    for (const id of ["collection-grid", "wishlist-grid", "playlists-grid", "collection-search-grid", "wishlist-search-grid", "followers-grid", "following-grid"]) expect(html).toContain(`id="${id}"`);
    expect(html).toContain('id="wishlist-grid" class="grid active');
    expect(html).toContain("show-more");
    expect(html.match(/bes-/g)?.length ?? 0).toBeGreaterThan(0);
    // Ten real wishlist cards, one synthetic card inside #hidden-items that must never be treated (005 review), and one
    // hand-built collection card with the collection tab's own anatomy (2026-09-09).
    expect(html.match(/class="collection-item-container/g)?.length).toBe(12);
    expect(html.match(/class="collection-item-details-container"/g)?.length).toBe(1);
    expect(html).toContain("item-details-container"); expect(html).toContain("collection-item-fav-track"); expect(html).toContain("track_play_auxiliary");
    expect(html.match(/data-tralbumtype="t"/g)?.length).toBe(2); // one wishlist track card, the collection card
    expect(html.match(/data-ispurchasable="false"/g)?.length).toBe(1);
    expect(html.match(/collection-item-actions wishlisted purchased/g)?.length).toBe(1);
    expect(html).not.toMatch(/data-token="\d{6,}/); expect(html).not.toContain("recipient=H");
    const other = read("wishlist-not-mine.html");
    expect(other).toContain('class="fan-container "'); expect(other).not.toContain("fan-container mine");
    const pd = JSON.parse(read("wishlist-pagedata.json"));
    expect(pd.fan_data.is_own_page).toBe(true);
    expect(pd.identities.fan.id).toEqual(expect.any(Number));
    expect(pd.wishlist_data.item_count).toEqual(expect.any(Number));
    expect(pd.collection_data.item_count).toEqual(expect.any(Number));
    expect(Object.keys(pd.item_cache.wishlist).length).toBeGreaterThanOrEqual(10);
    expect(Object.keys(pd.item_cache.collection).length).toBe(3);
    const first = Object.values(pd.item_cache.wishlist)[0] as { band_id: number; also_collected_count: number; num_streamable_tracks: number; url_hints: { subdomain: string } };
    expect(first.band_id).toEqual(expect.any(Number)); expect(first.also_collected_count).toEqual(expect.any(Number)); expect(first.num_streamable_tracks).toEqual(expect.any(Number)); expect(first.url_hints.subdomain).toMatch(/^band/);
    expect(Object.values(pd.tracklists.wishlist).every((t) => Array.isArray(t) && t.length === 1)).toBe(true);
  });
});
