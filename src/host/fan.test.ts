// Another fan's collection page and follow list, and the fan follow (009 AC-3, AC-4, AC-8, AC-11, AC-16).
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fx = (f: string) => JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__", f), "utf8"));
const items = fx("fan-collection-items.json"), following = fx("fan-following-fans.json"), follow = fx("fan-follow.json");
const calls: Array<{ path: string; json?: Record<string, unknown>; form?: Record<string, string>; allow?: number[] }> = [];
let answers: unknown[] = [];
vi.mock("./http", () => ({
  bandcampFetch: vi.fn(async (p: string, init?: { json?: Record<string, unknown>; form?: Record<string, string>; allow?: number[] }) => {
    calls.push({ path: p, json: init?.json, form: init?.form, allow: init?.allow });
    return answers.shift() ?? { ok: false, failure: { kind: "network" } };
  }),
}));
const withCrumbs = (crumbs: Record<string, string> | null) => {
  document.head.querySelectorAll("#js-crumbs-data").forEach((m) => m.remove());
  if (!crumbs) return;
  const meta = document.createElement("meta"); meta.id = "js-crumbs-data"; meta.setAttribute("data-crumbs", JSON.stringify(crumbs)); document.head.append(meta);
};

describe("fetchFanPage", () => {
  beforeEach(() => { calls.length = 0; answers = []; });
  it("projects the items to catalogue fields and a purchase month, drops the private one and counts it, keeps no url or name", async () => {
    const { parseFanPage } = await import("./fan");
    const r = parseFanPage(items.ok);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.items.map((i) => i.key)).toEqual(["a1578305624", "t1148443452", "a1989708699", "a965592128"]);
    expect(r.value.dropped).toBe(1);
    expect(r.value.private).toBe(false);
    expect(r.value.more).toBe(true);
    expect(r.value.token).toBe(items.ok.last_token);
    expect(r.value.items[0]).toEqual({ key: "a1578305624", type: "a", id: 1578305624, bandId: 1101871858, artId: 3121170563, title: "Vagali EP", artist: "Sindh", supporters: 133, month: 202609, albumId: 1578305624, labelId: 3000001, labelName: "Kalakuta Tapes", genreId: 10 });
    // 012: a track carries its album; a missing label reads as none.
    expect(r.value.items[1]).toMatchObject({ key: "t1148443452", albumId: 3272020696, labelId: 0, labelName: "", genreId: 10 });
    expect(r.value.items[3]!.month).toBeNull();
    expect(JSON.stringify(r.value)).not.toMatch(/https?:|band_image|fan_id|item_url|Private Press/);
  });
  it("reads an all-private page as private with nothing kept, an empty page as empty, a moved shape as shape, and the error envelope as no data", async () => {
    const { parseFanPage } = await import("./fan");
    expect(parseFanPage(items.allPrivate)).toEqual({ ok: true, value: { items: [], dropped: 1, private: true, more: false, token: null } });
    expect(parseFanPage(items.empty)).toEqual({ ok: true, value: { items: [], dropped: 0, private: false, more: false, token: null } });
    expect(parseFanPage(items.moved)).toEqual({ ok: false, failure: { kind: "shape" } });
    expect(parseFanPage(items.errorEnvelope)).toEqual({ ok: true, value: { items: [], dropped: 0, private: true, more: false, token: null, error: true } });
  });
  it("2026-09-15: a person's Load 20 more asks a larger first page, bounded at a hundred", async () => {
    const { fetchFanPage } = await import("./fan");
    calls.length = 0;
    await fetchFanPage(1000001, null, { now: () => 1_757_500_000_000, count: 40 });
    expect((calls[0] as unknown as { json: { count: number } }).json.count).toBe(40);
    await fetchFanPage(1000001, null, { now: () => 1_757_500_000_000, count: 500 });
    expect((calls[1] as unknown as { json: { count: number } }).json.count).toBe(100);
  });
  it("posts fan id, a cursor and count 20, building the first cursor from the clock when none is given, and gates ids", async () => {
    const { fetchFanPage } = await import("./fan");
    answers = [{ ok: true, value: items.ok }];
    const r = await fetchFanPage(1000001, null, { now: () => 1_757_500_000_000 });
    expect(r.ok).toBe(true);
    expect(calls[0]).toEqual({ path: "/api/fancollection/1/collection_items", json: { fan_id: 1000001, older_than_token: "1757500000::a::", count: 20 }, form: undefined, allow: undefined });
    answers = [{ ok: true, value: items.ok }];
    await fetchFanPage(1000001, "1756600000:965592128:a::");
    expect(calls[1]!.json!.older_than_token).toBe("1756600000:965592128:a::");
    expect(await fetchFanPage(-1, null)).toEqual({ ok: false, failure: { kind: "shape" } });
    expect(calls.length).toBe(2);
  });
});

describe("fetchFollowingFans", () => {
  beforeEach(() => { calls.length = 0; answers = []; });
  it("keeps fan id and slug only, drops a fan whose slug is not a slug, and pages", async () => {
    const { fetchFollowingFans } = await import("./fan");
    answers = [{ ok: true, value: following.ok }];
    const r = await fetchFollowingFans(1000001, null, 10, { now: () => 1_757_500_000_000 });
    expect(r.ok && r.value.more).toBe(true); expect(r.ok && r.value.token).toBe(following.ok.last_token);
    // Each followed fan with their page slug and photo id (2026-09-10 night: the person card's avatar), nothing else of the row.
    expect(r.ok && r.value.fans[0]).toEqual({ fanId: 2000001, slug: "fantwo", imageId: 123 });
    expect(r.ok && r.value.fans.map((f) => f.fanId)).toEqual([2000001, 2000002]);
    expect(r.ok && Object.keys(r.value.fans[1]!).sort()).toEqual(["fanId", "imageId", "slug"]);
    expect(calls[0]!.json).toEqual({ fan_id: 1000001, older_than_token: "1757500000::a::", count: 10 });
    expect(JSON.stringify(r)).not.toMatch(/Fan Name|image_id|Somewhere/);
  });
  it("012: asks a close fan's whole list in one call of a hundred (probed 2026-10-14), and refuses more", async () => {
    const { fetchFollowingFans } = await import("./fan");
    answers = [{ ok: true, value: following.ok }];
    expect((await fetchFollowingFans(1000001, null, 100, { now: () => 1_757_500_000_000 })).ok).toBe(true);
    expect(calls[0]!.json!.count).toBe(100);
    expect(await fetchFollowingFans(1000001, null, 101)).toEqual({ ok: false, failure: { kind: "shape" } });
  });
  it("reads an empty list and rejects a moved envelope", async () => {
    const { parseFollowingFans } = await import("./fan");
    expect(parseFollowingFans(following.empty)).toEqual({ ok: true, value: { fans: [], more: false, token: "x" } });
    expect(parseFollowingFans(following.moved)).toEqual({ ok: false, failure: { kind: "shape" } });
  });
});

describe("setFanFollowed (AC-11)", () => {
  beforeEach(() => { calls.length = 0; answers = []; withCrumbs(null); });
  it("posts the person's id, the fan's id and the action with the page's crumb, and answers with the state", async () => {
    const { setFanFollowed } = await import("./fan");
    withCrumbs({ fan_follow_cb: "page-crumb" });
    answers = [{ ok: true, value: follow.ok }];
    expect(await setFanFollowed({ fanId: 1, followId: 2000001 }, true)).toEqual({ ok: true, value: { following: true } });
    expect(calls[0]).toEqual({ path: "/fan_follow_cb", json: undefined, form: { fan_id: "1", follow_id: "2000001", action: "follow", crumb: "page-crumb" }, allow: [400, 403] });
  });
  it("replays one crumb challenge, maps read_only to a refusal that keeps the old state, and never retries a refusal", async () => {
    const { setFanFollowed } = await import("./fan");
    answers = [{ ok: true, value: follow.challenge }, { ok: true, value: follow.ok }];
    expect(await setFanFollowed({ fanId: 1, followId: 2000001 }, true)).toEqual({ ok: true, value: { following: true } });
    expect(calls.length).toBe(2);
    expect(calls[1]!.form!.crumb).toBe("c");
    answers = [{ ok: true, value: follow.readOnly }];
    expect(await setFanFollowed({ fanId: 1, followId: 2000001 }, true)).toEqual({ ok: true, value: { following: false, refused: "read_only" } });
    expect(calls.length).toBe(3);
    answers = [{ ok: true, value: follow.refused }];
    expect(await setFanFollowed({ fanId: 1, followId: 2000001 }, false)).toEqual({ ok: true, value: { following: true, refused: "other" } });
    expect(calls.length).toBe(4);
  });
  it("gates ids", async () => {
    const { setFanFollowed } = await import("./fan");
    expect(await setFanFollowed({ fanId: 1, followId: 1.5 }, true)).toEqual({ ok: false, failure: { kind: "shape" } });
  });
});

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

describe("a last page without more_available (host-page review 2026-09-10 night)", () => {
  it("reads as the last page, not as a moved shape", async () => {
    const { fetchFanPage } = await import("./fan");
    const http = await import("./http");
    (http.bandcampFetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true, value: { items: [], last_token: null } });
    const r = await fetchFanPage(1, null);
    expect(r.ok && r.value.more).toBe(false);
  });
});
});

describe("the collection read at a hundred (013 H3)", () => {
  const hundred = fx("fan-collection-100.json");
  beforeEach(() => { calls.length = 0; answers = []; });
  it("pages from the last item's own token, never Bandcamp's last_token, which points at the twentieth (research 2026-10-15); 012's read too", async () => {
    const { parseFanPage, parseCollectionPage } = await import("./fan");
    const last = hundred.ok.items.at(-1).token;
    expect(hundred.ok.last_token).not.toBe(last);
    const r = parseCollectionPage(hundred.ok);
    expect(r.ok && r.value.next).toBe(last);
    const legacy = parseFanPage(hundred.ok);
    expect(legacy.ok && legacy.value.token).toBe(last);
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
