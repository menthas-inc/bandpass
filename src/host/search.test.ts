// The search adapter (019 AC-4, AC-6, AC-7, AC-9, AC-17): a pasted link parsed on the device, then resolved through
// Bandcamp's autocomplete by an exact host-and-path match; never fetched itself.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lookupSeed, parseSeedLink, projectResults } from "./search";

const fx = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/search-autocomplete.json"), "utf8")) as Record<string, unknown>;

describe("parseSeedLink", () => {
  it.each([
    ["https://fourtet.bandcamp.com/album/sixteen-oceans", { kind: "a", host: "fourtet.bandcamp.com", path: "/album/sixteen-oceans", text: "sixteen oceans" }],
    ["https://bicep.bandcamp.com/track/opal-four-tet-remix-2", { kind: "t", host: "bicep.bandcamp.com", path: "/track/opal-four-tet-remix-2", text: "opal four tet remix 2" }],
    ["https://fourtet.bandcamp.com", { kind: "b", host: "fourtet.bandcamp.com", path: "", text: "fourtet" }],
    ["https://fourtet.bandcamp.com/music", { kind: "b", host: "fourtet.bandcamp.com", path: "", text: "fourtet" }],
    ["https://fourtet.bandcamp.com/releases/", { kind: "b", host: "fourtet.bandcamp.com", path: "", text: "fourtet" }],
    ["https://music.sufjan.com/album/aporia", { kind: "a", host: "music.sufjan.com", path: "/album/aporia", text: "aporia" }],
    ["https://music.sufjan.com/", { kind: "b", host: "music.sufjan.com", path: "", text: "sufjan" }],
    ["  https://FourTet.Bandcamp.com/album/sixteen-oceans/?from=search#x  ", { kind: "a", host: "fourtet.bandcamp.com", path: "/album/sixteen-oceans", text: "sixteen oceans" }],
  ])("parses %s", (text, want) => { expect(parseSeedLink(text)).toEqual(want); });

  it.each([
    ["https://bandcamp.com/somefan"], ["https://bandcamp.com/somefan/feed"], ["https://bandcamp.com/search?q=burial"], ["https://www.bandcamp.com/"],
    ["https://fourtet.bandcamp.com/merch/a-shirt"], ["https://fourtet.bandcamp.com/album/"], ["javascript:alert(1)"], ["https://user:pw@fourtet.bandcamp.com/album/x"],
    ["four tet"], [""], [`https://fourtet.bandcamp.com/album/${"x".repeat(400)}`],
  ])("refuses %s", (text) => { expect(parseSeedLink(text)).toBeNull(); });
});

describe("projectResults", () => {
  it("keeps the allowed fields of bands, albums and tracks, drops fans, unknown types and the analytics string", () => {
    const raw = structuredClone((fx.ok as { auto: { results: Array<Record<string, unknown>> } }));
    raw.auto.results[2]!.stat_params = "search_item_id=1&search_match_part=%3F";
    const rows = projectResults(raw)!;
    expect(rows.map((r) => r.type)).toEqual(["b", "b", "a", "t", "t", "a"]);
    expect(JSON.stringify(rows)).not.toMatch(/stat_params|search_item_id|bcbits|location|genre/);
  });
  it("answers null for an answer of another shape", () => { expect(projectResults(fx.moved)).toBeNull(); });
});

describe("lookupSeed", () => {
  beforeEach(() => { vi.stubGlobal("location", new URL("https://bandcamp.com/somefan/feed")); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  const answer = async (block: string) => { const http = await import("./http"); return vi.spyOn(http, "bandcampFetch").mockResolvedValue({ ok: true, value: fx[block] }); };

  it("resolves a live row whose item_url_path is an absolute URL, with one POST carrying fan_id null", async () => {
    const spy = await answer("captured");
    const r = await lookupSeed(parseSeedLink("https://fourtet.bandcamp.com/album/sixteen-oceans")!);
    expect(r).toEqual({ ok: true, value: { kind: "release", key: "a3104888983", bandId: 3437273216, title: "Sixteen Oceans", artist: "Four Tet" } });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith("/api/bcsearch_public_api/1/autocomplete_elastic", { json: { search_text: "sixteen oceans", search_filter: "a", fan_id: null, full_page: false } });
  });
  it("bug 2026-11-10: a link on the artist's bandcamp subdomain resolves a row that answers with the artist's own domain, by the same path", async () => {
    await answer("captured");
    const t = await lookupSeed(parseSeedLink("https://x-kalay.bandcamp.com/track/spiral-2-the-other-side")!);
    expect(t).toEqual({ ok: true, value: { kind: "release", key: "a3272020696", bandId: 1865430809, title: "Spiral 2 the Other Side", artist: "X-Kalay" } });
    const a = await lookupSeed(parseSeedLink("https://x-kalay.bandcamp.com/album/spiral-2-the-other-side")!);
    expect(a.ok && a.value?.key).toBe("a3272020696");
    const b = await lookupSeed(parseSeedLink("https://x-kalay.bandcamp.com/music")!);
    expect(b.ok && b.value).toMatchObject({ kind: "band", bandId: 1865430809 });
    // A path on another subdomain is not this release: only a custom-domain row may stand in for a subdomain.
    expect(await lookupSeed(parseSeedLink("https://fourtet.bandcamp.com/track/spiral-2-the-other-side")!)).toEqual({ ok: true, value: null });
  });
  it("bug 2026-11-10: a common slug that misses is asked once more with the artist's words, each call through the caller's pacing", async () => {
    const http = await import("./http");
    const spy = vi.spyOn(http, "bandcampFetch").mockImplementation(async (_p, o) => ({ ok: true, value: (o?.json as { search_text: string }).search_text === "meadow" ? fx.captured : fx.widened }));
    const paced: number[] = [];
    const r = await lookupSeed(parseSeedLink("https://pi-pi-pi.bandcamp.com/track/meadow")!, async (fn) => { paced.push(1); return fn(); });
    expect(r).toEqual({ ok: true, value: { kind: "release", key: "a2967876637", bandId: 3000000099, title: "Meadow", artist: "Plebeian" } });
    expect(spy.mock.calls.map((c) => (c[1]!.json as { search_text: string }).search_text)).toEqual(["meadow", "meadow pi pi pi"]);
    expect(paced.length).toBe(2);
    // A hit on the first ask makes no second; an artist link is never widened.
    spy.mockReset(); spy.mockResolvedValue({ ok: true, value: fx.captured });
    await lookupSeed(parseSeedLink("https://fourtet.bandcamp.com/album/sixteen-oceans")!);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockClear();
    await lookupSeed(parseSeedLink("https://nobody.bandcamp.com/music")!);
    expect(spy).toHaveBeenCalledTimes(1);
  });
  it("bug 2026-11-17: when the title with the artist's words misses too, the artist's words alone are asked last (saltqueen's are-u-ok-2 came back only for \"saltqueen\")", async () => {
    const http = await import("./http");
    const spy = vi.spyOn(http, "bandcampFetch").mockImplementation(async (_p, o) => ({ ok: true, value: (o?.json as { search_text: string }).search_text === "pi pi pi" ? fx.widened : fx.captured }));
    const r = await lookupSeed(parseSeedLink("https://pi-pi-pi.bandcamp.com/track/meadow")!);
    expect(r).toEqual({ ok: true, value: { kind: "release", key: "a2967876637", bandId: 3000000099, title: "Meadow", artist: "Plebeian" } });
    expect(spy.mock.calls.map((c) => [(c[1]!.json as { search_text: string }).search_text, (c[1]!.json as { search_filter: string }).search_filter])).toEqual([["meadow", "t"], ["meadow pi pi pi", "t"], ["pi pi pi", "t"]]);
  });
  it("resolves a hand-made row whose item_url_path is a bare path", async () => {
    await answer("ok");
    const r = await lookupSeed(parseSeedLink("https://artisttwo.bandcamp.com/album/album-one")!);
    expect(r.ok && r.value).toEqual({ kind: "release", key: "a3000000001", bandId: 2000000002, title: "Album One", artist: "Artist Two" });
  });
  it("resolves a release on an artist's own domain", async () => {
    await answer("ok");
    const r = await lookupSeed(parseSeedLink("https://music.artistthree.com/album/album-three")!);
    expect(r.ok && r.value).toEqual({ kind: "release", key: "a3000000004", bandId: 2000000003, title: "Album Three", artist: "Artist Three" });
  });
  it("folds a track on an album into its album, and keeps a single as a track", async () => {
    await answer("ok");
    const t = await lookupSeed(parseSeedLink("https://artisttwo.bandcamp.com/track/track-one")!);
    expect(t.ok && t.value).toEqual({ kind: "release", key: "a3000000001", bandId: 2000000002, title: "Album One", artist: "Artist Two" });
    const s = await lookupSeed(parseSeedLink("https://artisttwo.bandcamp.com/track/single")!);
    expect(s.ok && s.value).toEqual({ kind: "release", key: "t3000000003", bandId: 2000000002, title: "Single", artist: "Artist Two" });
  });
  it("resolves an artist and a label by their root", async () => {
    const spy = await answer("ok");
    const a = await lookupSeed(parseSeedLink("https://artisttwo.bandcamp.com/music")!);
    expect(a.ok && a.value).toEqual({ kind: "band", key: null, bandId: 2000000002, title: "Artist Two", artist: "Artist Two" });
    expect(spy.mock.calls[0]![1]).toMatchObject({ json: { search_text: "artisttwo", search_filter: "b" } });
    const l = await lookupSeed(parseSeedLink("https://labelone.bandcamp.com")!);
    expect(l.ok && l.value).toEqual({ kind: "label", key: null, bandId: 2000000001, title: "Label One", artist: "Label One" });
  });
  it("matches host and path exactly: a look-alike host or a longer path is no match", async () => {
    await answer("ok");
    expect(await lookupSeed({ kind: "a", host: "artisttwo.bandcamp.com.evil.com", path: "/album/album-one", text: "album one" })).toEqual({ ok: true, value: null });
    expect(await lookupSeed({ kind: "a", host: "artisttwo.bandcamp.com", path: "/album/album", text: "album" })).toEqual({ ok: true, value: null });
    expect(await lookupSeed({ kind: "t", host: "artisttwo.bandcamp.com", path: "/album/album-one", text: "album one" })).toEqual({ ok: true, value: null });
  });
  it("answers shape for an answer of another shape, and passes a failure through", async () => {
    await answer("moved");
    expect(await lookupSeed(parseSeedLink("https://fourtet.bandcamp.com")!)).toEqual({ ok: false, failure: { kind: "shape" } });
    const http = await import("./http");
    vi.spyOn(http, "bandcampFetch").mockResolvedValue({ ok: false, failure: { kind: "rate-limited", status: 429 } });
    expect(await lookupSeed(parseSeedLink("https://fourtet.bandcamp.com")!)).toEqual({ ok: false, failure: { kind: "rate-limited", status: 429 } });
  });
  it("an answer whose rows all lost a field it needs is a moved shape, not a miss (host-page review)", async () => {
    const http = await import("./http");
    vi.spyOn(http, "bandcampFetch").mockResolvedValue({ ok: true, value: { auto: { results: [{ type: "a", id: 1, name: "X", band_id: 2, url_root: "https://x.bandcamp.com" }] } } });
    expect(await lookupSeed(parseSeedLink("https://x.bandcamp.com/album/x")!)).toEqual({ ok: false, failure: { kind: "shape" } });
  });
  it("makes no call off the apex: from a page that is not bandcamp.com the call would not be same-origin", async () => {
    const spy = await answer("ok");
    vi.stubGlobal("location", new URL("https://example.com/"));
    expect(await lookupSeed(parseSeedLink("https://artisttwo.bandcamp.com/album/album-one")!)).toEqual({ ok: false, failure: { kind: "network" } });
    expect(spy).not.toHaveBeenCalled();
  });
  it("makes no call from a band's subdomain, where the call would go to that subdomain", async () => {
    const spy = await answer("ok");
    vi.stubGlobal("location", new URL("https://artisttwo.bandcamp.com/album/album-one"));
    expect(await lookupSeed(parseSeedLink("https://artisttwo.bandcamp.com/album/album-one")!)).toEqual({ ok: false, failure: { kind: "network" } });
    expect(spy).not.toHaveBeenCalled();
  });
});
