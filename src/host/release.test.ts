import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bandUrl, fetchRelease, projectRelease, tagUrl } from "./release";

const td = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/tralbum-details.json"), "utf8"));

describe("release projection", () => {
  afterEach(() => vi.restoreAllMocks());
  it("keeps the count, the track list and the metadata, and nothing that is a url", () => {
    const r = projectRelease(td);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.key).toBe(`a${td.id}`);
    expect(r.value.trackCount).toBe(td.tracks.length);
    expect(r.value.tracks[0]).toEqual({ id: td.tracks[0].track_id, title: td.tracks[0].title, duration: 122, num: 1, price: td.tracks[0].price });
    expect(r.value.artId).toBe(td.art_id);
    expect(r.value.label).toBe("GBJM STUFF");
    expect(r.value.releaseDate).toBe(td.release_date);
    // The item's own page is the one url kept (2026-09-10 night: the card's buy now is Bandcamp's link); nothing else that is a url survives.
    expect(r.value.pageUrl).toBe(td.bandcamp_url);
    const json = JSON.stringify({ ...r.value, pageUrl: undefined });
    expect(json).not.toMatch(/url|https?:|about|credits|bio|location/i);
  });
  it("keeps the tags as names and slugs, never their urls; the url is built by the adapter alone (009: the card's footer, 2026-09-10 night)", () => {
    const r = projectRelease(td);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.tags!.length).toBe(td.tags.length);
    expect(r.value.tags![0]).toEqual({ name: td.tags[0].name, slug: td.tags[0].norm_name });
    expect(JSON.stringify(r.value.tags)).not.toMatch(/discover|url/);
    const none = projectRelease({ ...td, tags: undefined });
    expect(none.ok && none.value.tags).toBeUndefined();
    expect(tagUrl("new-york")).toBe("https://bandcamp.com/discover/new-york");
    expect(tagUrl("../x")).toBeUndefined();
  });
  it("keeps the band's image id for the card's sidebar, 0 when none (2026-09-10 night)", () => {
    const r = projectRelease({ ...td, band: { ...td.band, image_id: 22536411 } });
    expect(r.ok && r.value.bandImageId).toBe(22536411);
    const none = projectRelease({ ...td, band: { band_id: td.band.band_id } });
    expect(none.ok && none.value.bandImageId).toBe(0);
  });
  it("keeps the item's page only as an https url, never anything else (SEC-1)", () => {
    const page = (over: Record<string, unknown>) => { const r = projectRelease({ ...td, ...over }); return r.ok ? r.value.pageUrl : "not ok"; };
    expect(page({ bandcamp_url: "http://example.invalid/r" })).toBeUndefined();
    expect(page({ bandcamp_url: "javascript:alert(1)" })).toBeUndefined();
    expect(page({ bandcamp_url: null })).toBeUndefined();
    expect(page({ bandcamp_url: "https://arc.bandcamp.com/album/one?from=x#y" })).toBe("https://arc.bandcamp.com/album/one");
    expect(page({ bandcamp_url: "https://user:pw@arc.bandcamp.com/album/one" })).toBeUndefined();
  });
  it("the band's page is the item page's origin (2026-09-10 night: the card's artist link)", () => {
    expect(bandUrl("https://arc.bandcamp.com/album/one")).toBe("https://arc.bandcamp.com");
    expect(bandUrl("https://music.example.com/track/two")).toBe("https://music.example.com");
    expect(bandUrl("http://arc.bandcamp.com/album/one")).toBeUndefined();
    expect(bandUrl("nope")).toBeUndefined();
  });
  it("drops stream urls even when the raw record carries them", () => {
    const raw = { ...td, tracks: td.tracks.map((t: object) => ({ ...t, streaming_url: { "mp3-128": "https://t4.bcbits.com/stream/x?token=y" } })) };
    const r = projectRelease(raw);
    expect(r.ok && JSON.stringify(r.value)).not.toContain("bcbits");
  });
  it("says a preorder is one, and says nothing otherwise (011 AC-12)", () => {
    const pre = projectRelease({ ...td, is_preorder: true });
    const now = projectRelease({ ...td, is_preorder: false });
    if (!pre.ok || !now.ok) throw new Error("no");
    expect(pre.value.preorder).toBe(true);
    expect("preorder" in now.value).toBe(false);
  });
  it("marks a track Bandcamp does not stream, and only that one (011 AC-5)", () => {
    const raw = { ...td, tracks: td.tracks.map((t: object, i: number) => (i === 1 ? { ...t, is_streamable: false } : t)) };
    const r = projectRelease(raw);
    if (!r.ok) throw new Error("no");
    expect(r.value.tracks[1]!.streamable).toBe(false);
    expect(r.value.tracks[1]!.price).toBeUndefined();
    expect("streamable" in r.value.tracks[0]!).toBe(false);
  });
  it("014: keeps an album's featured track id, the fixture's being its track 2; none for a single track, a null one, or none given", () => {
    const r = projectRelease(td);
    expect(r.ok && r.value.featuredTrackId).toBe(td.featured_track_id);
    expect(r.ok && r.value.tracks.find((t) => t.id === td.featured_track_id)?.num).toBe(2);
    for (const raw of [{ ...td, featured_track_id: null }, { ...td, featured_track_id: undefined }, { ...td, type: "t", featured_track_id: td.tracks[0].track_id }]) {
      const x = projectRelease(raw);
      expect(x.ok && "featuredTrackId" in x.value).toBe(false);
    }
  });
  it("rejects a record without tracks or with a bad id", () => {
    expect(projectRelease({ ...td, tracks: "nope" })).toEqual({ ok: false, failure: { kind: "shape" } });
    expect(projectRelease({ ...td, id: -1 })).toEqual({ ok: false, failure: { kind: "shape" } });
  });
  it("carries price, currency and purchasability, and a per-track price (005 D3)", () => {
    const r = projectRelease(td);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.price).toBe(td.price);
    expect(r.value.currency).toBe(td.currency);
    expect(r.value.purchasable).toBe(true);
    expect(r.value.tracks[0]!.price).toBe(td.tracks[0].price);
    // A set-price release says so (UX review 2026-09-14 evening: no picker where paying more is not a thing).
    expect(r.value.setPrice).toBe(false);
    expect(r.value.labelId).toBe(td.label_id); // 010: the label's own band id
    const set = projectRelease({ ...td, is_set_price: true });
    expect(set.ok && set.value.setPrice).toBe(true);
  });
  it("leaves the price undefined when Bandcamp gives none, and the currency undefined unless it is an ISO code: neither becomes a money value (review 2026-09-09)", () => {
    const raw = { ...td, price: null, currency: "usd", tracks: td.tracks.map((t: { price?: number }) => { const { price: _p, ...rest } = t; void _p; return rest; }) };
    const r = projectRelease(raw);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.price).toBeUndefined();
    expect(r.value.currency).toBeUndefined();
    expect(r.value.tracks[0]!.price).toBeUndefined();
    expect(r.value.purchasable).toBe(true);
  });
  it("buyability follows has_digital_download and a price, not the mobile API's is_purchasable (2026-09-09: an album the web sells one track at a time came back is_purchasable false)", () => {
    const web = projectRelease({ ...td, is_purchasable: false, has_digital_download: true, tracks: td.tracks.map((t: object) => ({ ...t, is_purchasable: false, has_digital_download: true })) });
    expect(web.ok && web.value.purchasable).toBe(true);
    expect(web.ok && web.value.tracks[0]!.price).toBe(td.tracks[0].price);
    const noDownload = projectRelease({ ...td, is_purchasable: true, has_digital_download: false, tracks: td.tracks.map((t: object) => ({ ...t, has_digital_download: false })) });
    expect(noDownload.ok && noDownload.value.purchasable).toBe(false);
    expect(noDownload.ok && noDownload.value.tracks[0]!.price).toBeUndefined(); // a track not sold on its own carries no price
    const legacy = projectRelease({ ...td, is_purchasable: false, has_digital_download: undefined });
    expect(legacy.ok && legacy.value.purchasable).toBe(false); // without the download flag, is_purchasable still counts
  });
  it("an unreleased preorder track (is_streamable false) carries no price even with a download flag and an amount (research 2026-09-09)", () => {
    const r = projectRelease({ ...td, is_preorder: true, tracks: td.tracks.map((t: object, i: number) => ({ ...t, has_digital_download: true, is_streamable: i !== 1 })) });
    expect(r.ok && r.value.tracks[0]!.price).toBe(td.tracks[0].price);
    expect(r.ok && r.value.tracks[1]!.price).toBeUndefined();
  });
  it("fetches with integer parameters only", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(td), { status: 200, headers: { "content-type": "application/json" } }));
    await fetchRelease("a", 429290614, 858549299);
    expect(String(spy.mock.calls[0]![0])).toBe("https://bandcamp.com/api/mobile/24/tralbum_details?band_id=858549299&tralbum_type=a&tralbum_id=429290614");
    expect(await fetchRelease("a", 1.5 as never, 7)).toEqual({ ok: false, failure: { kind: "shape" } });
  });
  it("014 review: a band id of 0 is refused before any call (Bandcamp answers band_id required)", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockClear();
    expect(await fetchRelease("a", 429290614, 0)).toEqual({ ok: false, failure: { kind: "shape" } });
    expect(spy).not.toHaveBeenCalled();
  });
});
