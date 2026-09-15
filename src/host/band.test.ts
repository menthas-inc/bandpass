// The band adapter (010 AC-0, AC-5, AC-11): a band's discography from `band_details`, projected field by field.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fetchBandDetails, projectBandDetails } from "./band";

const fx = (f: string) => JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__", f), "utf8")) as unknown;
const NOW = Date.UTC(2026, 8, 14);

describe("projectBandDetails", () => {
  it("projects an artist: newest first by date, the band's own name where artist_name is null, an unknown item type dropped, a malformed date null, a future date kept, a foreign band id kept on the entry, art_id 0 or null as 0", () => {
    const b = projectBandDetails(fx("band-details.json"), 1349082205, NOW)!;
    expect(b).not.toBeNull();
    expect(b.id).toBe(1349082205); expect(b.name).toBe("Chat Pile"); expect(b.kind).toBe("artist");
    const keys = b.releases.map((r) => r.key);
    expect(keys).toEqual(["a9000000001", "a3543734916", "a2588797310", "a3437885499", "a9000000003", "a9000000005", "t4005633845", "a2574594439", "a9000000002", "t9000000006"]);
    expect(b.releases.find((r) => r.key === "a9000000005")!.bandId).toBe(1349082205); // a null band_id falls back to the queried band
    expect(b.releases.find((r) => r.key === "t9000000006")!.releasedAt).toBeNull(); // a malformed date
    expect(b.releases[1]!.artist).toBe("Chat Pile");
    expect(b.releases[3]!.artist).toBe("Chat Pile & Hayden Pedigo");
    expect(b.releases[0]!.releasedAt).toBe(Date.UTC(2027, 11, 25));
    expect(b.releases.at(-1)!.releasedAt).toBeNull();
    expect(b.releases[4]!.bandId).toBe(4005633845);
    expect(b.releases[0]!.artId).toBe(0); expect(b.releases.find((r) => r.key === "a9000000002")!.artId).toBe(0); // art_id 0 and null both read as 0
    expect(b.releases.some((r) => r.title === "Odd")).toBe(false);
    expect(b.dropped).toBe(1);
  });
  it("projects a label: the roster marks it, the artist's own band id stays on each entry, the list is cut at bandKeep", () => {
    const b = projectBandDetails(fx("band-details-label.json"), 1096119241, NOW)!;
    expect(b.kind).toBe("label");
    expect(b.releases.length).toBe(20);
    expect(b.releases[0]!.bandId).toBe(378956343);
    expect(b.releases[0]!.artist).toBe("Dance Fountain");
    expect(b.releases.filter((r) => r.type === "t").length).toBeGreaterThan(0);
  });
  it("keeps no bio, sites, location, merch, shows, url or image id but art_id (BP-6)", () => {
    const b = projectBandDetails(fx("band-details.json"), 1349082205, NOW)!;
    const text = JSON.stringify(b);
    for (const banned of ["bio", "sites", "location", "merch", "shows", "bandcamp_url", "https:", "image_id", "navbar", "REDACTED"]) expect(text).not.toContain(banned);
    expect(Object.keys(b).sort()).toEqual(["dropped", "id", "kind", "name", "releases"]);
    expect(Object.keys(b.releases[1]!).sort()).toEqual(["artId", "artist", "bandId", "key", "releasedAt", "title", "type"]);
  });
  it("refuses a shape it does not know, an id mismatch and a missing discography", () => {
    // A missing discography is an empty record of unknown kind (a label hosting nothing), not a shape failure.
    expect(projectBandDetails({ id: 1349082205, name: "x" }, 1349082205, NOW)).toEqual({ id: 1349082205, name: "x", kind: "unknown", releases: [], dropped: 0 });
    expect(projectBandDetails(fx("band-details.json"), 999, NOW)).toBeNull();
    expect(projectBandDetails("nope", 1349082205, NOW)).toBeNull();
  });
});

describe("fetchBandDetails", () => {
  it("asks band_details by id with a plain GET, maps a 404 to http and a bad body to shape", async () => {
    const http = await import("./http");
    const spy = vi.spyOn(http, "bandcampFetch");
    spy.mockResolvedValueOnce({ ok: true, value: fx("band-details.json") });
    const r = await fetchBandDetails(1349082205, NOW);
    expect(spy).toHaveBeenCalledWith("/api/mobile/24/band_details?band_id=1349082205");
    expect(r.ok && r.value.name).toBe("Chat Pile");
    spy.mockResolvedValueOnce({ ok: false, failure: { kind: "http", status: 404 } });
    expect(await fetchBandDetails(1, NOW)).toEqual({ ok: false, failure: { kind: "http", status: 404 } });
    // The error envelope comes with a 200: a gone band, for the pass to tombstone.
    spy.mockResolvedValueOnce({ ok: true, value: fx("band-details-404.json") });
    expect(await fetchBandDetails(1, NOW)).toEqual({ ok: false, failure: { kind: "http", status: 404 } });
    spy.mockResolvedValueOnce({ ok: true, value: { id: 1, name: "x", discography: "nope" } });
    expect(await fetchBandDetails(1, NOW)).toEqual({ ok: false, failure: { kind: "shape" } });
    spy.mockRestore();
  });
});
