import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { projectRelease } from "./release";
import { projectStreams } from "./streams";

const td = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/tralbum-details.json"), "utf8"));
const withUrls = (raw: typeof td, url = (id: number) => `https://t4.bcbits.com/stream/x/mp3-128/${id}?p=0&ts=1&t=abc`) => ({ ...raw, tracks: raw.tracks.map((t: { track_id: number }) => ({ ...t, streaming_url: { "mp3-128": url(t.track_id) } })) });

describe("projectStreams (004 AC-2, AC-16)", () => {
  it("projects the release with a stream per track from Bandcamp's host, featured track first in line", () => {
    const r = projectStreams(withUrls(td));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.tracks.length).toBe(td.tracks.length);
    expect(r.value.tracks.every((t) => t.url?.startsWith("https://t4.bcbits.com/"))).toBe(true);
    expect(r.value.tracks.every((t) => t.streamable)).toBe(true);
    expect(r.value.featuredTrackId).toBe(td.featured_track_id);
    expect(r.value.albumId).toBe(td.id);
    expect(r.value.streamingLimit).toBe(3);
    expect(r.value.releaseUrl).toBeNull(); // the fixture's url is a placeholder off bandcamp.com
    const linked = projectStreams({ ...withUrls(td), bandcamp_url: "https://someband.bandcamp.com/album/x?from=y" });
    expect(linked.ok && linked.value.releaseUrl).toBe("https://someband.bandcamp.com/album/x");
  });
  it("a stream off Bandcamp's host, or a track not streamable, yields no url and not streamable", () => {
    const r = projectStreams({ ...withUrls(td, () => "https://evil.example/s"), tracks: withUrls(td).tracks.map((t: object, i: number) => (i === 0 ? { ...t, is_streamable: false } : { ...t, streaming_url: { "mp3-128": "http://t4.bcbits.com/insecure" } })) });
    expect(r.ok && r.value.tracks.every((t) => t.url === null && !t.streamable)).toBe(true);
  });
  it("leaves the cache projection untouched and url-free, but for the item's own page (2026-09-10 night)", () => {
    const r = projectRelease(withUrls(td));
    expect(r.ok).toBe(true);
    expect(r.ok && r.value.pageUrl).toBe(td.bandcamp_url);
    expect(JSON.stringify(r.ok && { ...r.value, pageUrl: undefined })).not.toMatch(/url|bcbits|http/);
  });
  it("carries the prices: the release's (the minimum for name-your-price), its currency and purchasability, and each track's (tweak 2026-09-08)", () => {
    const r = projectStreams(withUrls(td));
    expect(r.ok && r.value.price).toBe(9);
    expect(r.ok && r.value.currency).toBe("EUR");
    expect(r.ok && r.value.purchasable).toBe(true);
    expect(r.ok && r.value.tracks[0]!.price).toBe(1.5);
    // A set-price release says so, so no price picker is offered for it (UX review 2026-09-14 evening).
    expect(r.ok && r.value.setPrice).toBe(false);
    const set = projectStreams({ ...withUrls(td), is_set_price: true });
    expect(set.ok && set.value.setPrice).toBe(true);
    const free = projectStreams({ ...withUrls(td), price: 0, is_purchasable: false, has_digital_download: false });
    expect(free.ok && free.value.price).toBe(0);
    expect(free.ok && free.value.purchasable).toBe(false);
  });
  it("rejects a moved shape", () => {
    expect(projectStreams({ nope: 1 }).ok).toBe(false);
  });

  it("buyability follows has_digital_download and a price, not is_purchasable; a track without a download carries no price (2026-09-09)", () => {
    const web = projectStreams({ ...td, is_purchasable: false, has_digital_download: true, tracks: td.tracks.map((t: object) => ({ ...t, is_purchasable: false, has_digital_download: true })) });
    expect(web.ok && web.value.purchasable).toBe(true);
    expect(web.ok && web.value.tracks[0]!.price).toBe(td.tracks[0].price);
    const noDownload = projectStreams({ ...td, has_digital_download: false, tracks: td.tracks.map((t: object) => ({ ...t, has_digital_download: false })) });
    expect(noDownload.ok && noDownload.value.purchasable).toBe(false);
    expect(noDownload.ok && noDownload.value.tracks[0]!.price).toBeUndefined();
  });

  it("a track that is not streamable carries no price either: on a preorder those are the unreleased ones (research 2026-09-09)", () => {
    const r = projectStreams({ ...withUrls(td), tracks: withUrls(td).tracks.map((t: object, i: number) => ({ ...t, is_streamable: i !== 1 })) });
    expect(r.ok && r.value.tracks[0]!.price).toBe(td.tracks[0].price);
    expect(r.ok && r.value.tracks[1]!.price).toBeUndefined();
  });
});
