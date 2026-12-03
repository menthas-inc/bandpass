// Another fan's collection page and follow list, and the fan follow (009 AC-3, AC-4, AC-8, AC-11, AC-16).
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fx = (f: string) => JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__", f), "utf8"));
const calls: Array<{ path: string; json?: Record<string, unknown>; form?: Record<string, string>; allow?: number[] }> = [];
let answers: unknown[] = [];
vi.mock("./http", () => ({
  bandcampFetch: vi.fn(async (p: string, init?: { json?: Record<string, unknown>; form?: Record<string, string>; allow?: number[] }) => {
    calls.push({ path: p, json: init?.json, form: init?.form, allow: init?.allow });
    return answers.shift() ?? { ok: false, failure: { kind: "network" } };
  }),
}));
describe("fanUrl", () => {
  it("builds the page link for a slug and refuses anything else", async () => {
    const { fanUrl } = await import("./fan");
    expect(fanUrl("fan-three")).toBe("https://bandcamp.com/fan-three");
    expect(fanUrl("Bad Slug!")).toBeNull();
    expect(fanUrl("../feed")).toBeNull();
  });
});

describe("avatarUrl (009: the card's supporter thumbs and the band's sidebar image)", () => {
  it("builds the host's fan image url from an image id, ten digits zero-padded, at the 42 px size; none for no image", async () => {
    const { avatarUrl } = await import("./fan");
    expect(avatarUrl(22536411)).toBe("https://f4.bcbits.com/img/0022536411_42.jpg");
    expect(avatarUrl(0)).toBeUndefined(); expect(avatarUrl(-1)).toBeUndefined(); expect(avatarUrl(1.5)).toBeUndefined();
  });
});

describe("the collection read at a hundred (013 H3)", () => {
  const hundred = fx("fan-collection-100.json");
  beforeEach(() => { calls.length = 0; answers = []; });
  it("pages from the last item's own token, never Bandcamp's last_token, which points at the twentieth (research 2026-10-15)", async () => {
    const { parseCollectionPage } = await import("./fan");
    const last = hundred.ok.items.at(-1).token;
    expect(hundred.ok.last_token).not.toBe(last);
    const r = parseCollectionPage(hundred.ok);
    expect(r.ok && r.value.next).toBe(last);
  });
  it("keeps only items Bandcamp marks not private, skips hidden and subscriber-only ones, and counts them", async () => {
    const { parseCollectionPage } = await import("./fan");
    const r = parseCollectionPage(hundred.ok);
    expect(r.ok).toBe(true); if (!r.ok) return;
    const keys = r.value.items.map((i) => i.key);
    expect(keys).toHaveLength(7);
    for (const id of ["9999999901", "9999999902", "9999999903"]) expect(keys).not.toContain(`a${id}`);
    expect(r.value.dropped).toBe(3);
    const noFlag = structuredClone(hundred.ok); delete noFlag.items[0].is_private;
    const r2 = parseCollectionPage(noFlag);
    expect(r2.ok && r2.value.items.map((i) => i.key)).not.toContain(`${noFlag.items[0].tralbum_type}${noFlag.items[0].tralbum_id}`);
  });
  it("projects the card's fields; a hostile title stays a string, a javascript: or custom-domain url is dropped; the viewer's lookup is read", async () => {
    const { parseCollectionPage } = await import("./fan");
    const r = parseCollectionPage(hundred.ok);
    if (!r.ok) throw new Error("parse");
    const first = r.value.items[0]!;
    const raw = hundred.ok.items[0];
    expect(first).toMatchObject({ key: `a${raw.tralbum_id}`, type: "a", id: raw.tralbum_id, bandId: raw.band_id, albumId: raw.tralbum_id, artId: raw.item_art_id, featuredTrackId: raw.featured_track, title: raw.item_title, artist: raw.band_name, purchasable: raw.is_purchasable !== false, preorder: raw.is_preorder === true });
    expect(first.url).toMatch(/^https:\/\/[a-z0-9-]+\.bandcamp\.com\/album\//);
    expect(first.month).toBe(202609);
    const hostile = r.value.items.find((i) => i.id === 9999999904)!;
    expect(hostile.title).toContain("<img");
    expect(hostile.url).toBeUndefined();
    expect(JSON.stringify(r.value)).not.toMatch(/purchased|token|fan_id|"added"/);
    expect(r.value.viewerOwned).toEqual([`${hundred.ok.items[1].tralbum_type}${hundred.ok.items[1].tralbum_id}`]);
  });
  it("says private for an all-private page, empty for none, no data for the error envelope, shape for a moved one", async () => {
    const { parseCollectionPage } = await import("./fan");
    const allPriv = structuredClone(hundred.ok); for (const i of allPriv.items) i.is_private = true;
    expect(parseCollectionPage(allPriv)).toMatchObject({ ok: true, value: { private: true, items: [], more: false } });
    expect(parseCollectionPage({ items: [], more_available: false })).toMatchObject({ ok: true, value: { private: false, items: [], more: false } });
    expect(parseCollectionPage({ error: true })).toMatchObject({ ok: true, value: { error: true, items: [] } });
    expect(parseCollectionPage({ nope: 1 })).toMatchObject({ ok: false, failure: { kind: "shape" } });
  });
  it("asks a hundred for the page fan, from the clock with no cursor, and gates ids", async () => {
    const { fetchCollectionPage } = await import("./fan");
    answers = [{ ok: true, value: hundred.ok }];
    const r = await fetchCollectionPage(1000001, null, { now: () => 1_760_000_000_000 });
    expect(r.ok).toBe(true);
    expect(calls[0]).toMatchObject({ path: "/api/fancollection/1/collection_items", json: { fan_id: 1000001, older_than_token: "1760000000::a::", count: 100 } });
    expect((await fetchCollectionPage(-1, null)).ok).toBe(false);
  });
});

describe("the wishlist read, for sorting it (026 C2)", () => {
  // 018's capture of a live wishlist_items answer, scrubbed: five rows, more_available false.
  const wish = fx("wishlist-items.json").captured;
  beforeEach(() => { calls.length = 0; answers = []; });
  it("asks wishlist_items a hundred for the page fan, from the clock with no cursor and from the given one after, and gates ids", async () => {
    const { fetchWishlistPage } = await import("./fan");
    answers = [{ ok: true, value: wish }, { ok: true, value: wish }];
    expect((await fetchWishlistPage(1000001, null, { now: () => 1_760_000_000_000 })).ok).toBe(true);
    await fetchWishlistPage(1000001, "1793305120:1200000022:t::");
    expect(calls).toMatchObject([
      { path: "/api/fancollection/1/wishlist_items", json: { fan_id: 1000001, older_than_token: "1760000000::a::", count: 100 } },
      { path: "/api/fancollection/1/wishlist_items", json: { fan_id: 1000001, older_than_token: "1793305120:1200000022:t::", count: 100 } }]);
    expect((await fetchWishlistPage(-1, null)).ok).toBe(false);
    expect(calls.length).toBe(2);
  });
  it("gives the collection read's items and pages from the last item's own token, whatever last_token says", async () => {
    const { fetchWishlistPage } = await import("./fan");
    const more = { ...structuredClone(wish), more_available: true, last_token: wish.items[1].token };   // as the collection's answer does at a hundred: it points part-way
    answers = [{ ok: true, value: more }];
    const r = await fetchWishlistPage(1000001, null);
    expect(r).toMatchObject({ ok: true, value: { more: true, next: wish.items.at(-1).token, dropped: 0, private: false } });
    if (!r.ok) return;
    expect(r.value.items.map((i) => i.key)).toEqual(["a1200000006", "a1200000012", "a1200000017", "t1200000022", "a1200000024"]);
    expect(r.value.items[0]).toMatchObject({ type: "a", id: 1200000006, bandId: 1200000007, albumId: 1200000006, artId: 1200000009, title: "Album 1", artist: "Artist 1", url: "https://example.bandcamp.com/album/1", supporters: 6, purchasable: true, trackCount: 10 });
    expect(r.value.items[3]!.type).toBe("t");
  });
  it("stops on an error envelope: no items, nothing more, and the answer says so; a moved shape and a failed call are failures", async () => {
    const { fetchWishlistPage } = await import("./fan");
    answers = [{ ok: true, value: { error: true } }, { ok: true, value: { nope: 1 } }, { ok: false, failure: { kind: "rate-limited" } }];
    expect(await fetchWishlistPage(1000001, null)).toMatchObject({ ok: true, value: { error: true, items: [], more: false, next: null } });
    expect(await fetchWishlistPage(1000001, null)).toMatchObject({ ok: false, failure: { kind: "shape" } });
    expect(await fetchWishlistPage(1000001, null)).toMatchObject({ ok: false, failure: { kind: "rate-limited" } });
  });
});

describe("buyNowUrl (013)", () => {
  it("is the release page with the buy dialog asked for, only for a release on a Bandcamp subdomain", async () => {
    const { buyNowUrl } = await import("./fan");
    expect(buyNowUrl("https://band.bandcamp.com/album/x")).toBe("https://band.bandcamp.com/album/x?action=buy");
    for (const u of [undefined, "javascript:alert(1)", "https://example.com/album/x", "https://band.bandcamp.com/album/x?y=1"]) expect(buyNowUrl(u)).toBeUndefined();
  });
});

describe("013 review fixes in the read", () => {
  const hundred = fx("fan-collection-100.json");
  it("the viewer's lookup counts only for items in the same answer; a last_token that is no cursor is never sent back", async () => {
    const { parseCollectionPage } = await import("./fan");
    const a = structuredClone(hundred.ok);
    a.item_lookup["4242"] = { item_type: "a", purchased: true };
    const r = parseCollectionPage(a);
    expect(r.ok && r.value.viewerOwned).toEqual([`${a.items[1].tralbum_type}${a.items[1].tralbum_id}`]);
    const b = structuredClone(hundred.ok);
    for (const i of b.items) delete i.token;
    b.last_token = "<script>";
    const r2 = parseCollectionPage(b);
    expect(r2.ok && r2.value.next).toBeNull();
  });
  it("a gift the fan received is kept as the item it is, and nothing of its sender survives", async () => {
    const { parseCollectionPage } = await import("./fan");
    const g = structuredClone(hundred.ok);
    Object.assign(g.items[0], { gift_id: 77, gift_sender_name: "Sender Name", gift_sender_note: "for you" });
    const r = parseCollectionPage(g);
    expect(r.ok && r.value.items.map((i) => i.key)).toContain(`a${g.items[0].tralbum_id}`);
    expect(JSON.stringify(r)).not.toMatch(/Sender Name|for you|gift/);
  });
});
