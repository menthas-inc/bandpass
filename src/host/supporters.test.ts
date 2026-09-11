import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const dir = path.resolve(process.cwd(), "src/host/__fixtures__");
const initial = JSON.parse(readFileSync(path.join(dir, "supporters-initial.json"), "utf8"));
const page = JSON.parse(readFileSync(path.join(dir, "supporters-thumbs.json"), "utf8"));

const calls: Array<{ path: string; body: unknown }> = [];
vi.mock("./http", () => ({
  bandcampFetch: vi.fn(async (p: string, init?: { json?: unknown }) => {
    calls.push({ path: p, body: init?.json });
    if (p.endsWith("/initial")) return { ok: true, value: initial };
    const n = calls.filter((c) => c.path.endsWith("/thumbs")).length;
    // Second thumbs page: fresh ids, last page.
    const shifted = { ...page, results: page.results.map((r: { fan_id: number }) => ({ ...r, fan_id: r.fan_id + 1_000_000 })) };
    return { ok: true, value: n >= 2 ? { ...shifted, more_available: false } : page };
  }),
}));

describe("fetchCollectors (003 AC-12)", () => {
  beforeEach(() => { calls.length = 0; });

  it("walks initial then thumbs until no more, projecting to unique fan ids and a total", async () => {
    // Three pages here: the default cap is two since the 2026-09-09 tweak, so this test lifts it to see the walk run to the end.
    vi.doMock("../scheduler/config", () => ({ SCHEDULER: { collectorsPageCap: 10, collectorsPageSize: 500, collectorsIdsCap: 5_000 } }));
    vi.resetModules();
    const { fetchCollectors } = await import("./supporters");
    const r = await fetchCollectors("a", 429290614);
    vi.doUnmock("../scheduler/config");
    vi.resetModules();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(calls.map((c) => c.path)).toEqual(["/api/tralbumcollectors/2/initial", "/api/tralbumcollectors/2/thumbs", "/api/tralbumcollectors/2/thumbs"]);
    expect(calls[0]!.body).toEqual({ tralbum_type: "a", tralbum_id: 429290614, reviews_count: 0, thumbs_count: 500 });
    expect(calls[1]!.body).toEqual({ tralbum_type: "a", tralbum_id: 429290614, token: "t", count: 500 });
    // 5 + 5 + 5 rows, one fan repeated across the first two pages, package buyers kept.
    expect(r.value.fanIds.length).toBe(14);
    expect(new Set(r.value.fanIds).size).toBe(14);
    expect(r.value.total).toBe(14);
    expect(r.value.complete).toBe(true);
    expect(Object.keys(r.value).sort()).toEqual(["complete", "fanIds", "fans", "thumbs", "total"]);
    // The fans' slugs ride along for the page session's directory (never stored: the store writes named fields).
    expect(r.value.fans!.length).toBe(r.value.fanIds.length);
    expect(r.value.fans![0]).toEqual({ id: r.value.fanIds[0], slug: "fan", imageId: 0 }); // the photo id rides along too (2026-09-10 night: the person card's avatar)
    // The thumbs (id, slug, image id, name) are the page session's and never the store's (009); everything else Bandcamp sent stays out.
    const json = JSON.stringify({ ...r.value, thumbs: undefined });
    for (const bad of ["name", "username", "token", "why", "image_id", "fav_track", "mod_date"]) expect(json).not.toContain(bad);
    expect(r.value.thumbs!.length).toBe(6);
  });
  it("stops at the page cap with complete false", async () => {
    vi.doMock("../scheduler/config", () => ({ SCHEDULER: { collectorsPageCap: 2, collectorsPageSize: 500, collectorsIdsCap: 5_000 } }));
    vi.resetModules();
    const { fetchCollectors } = await import("./supporters");
    const r = await fetchCollectors("a", 1);
    expect(r.ok && r.value.complete).toBe(false);
    expect(calls.length).toBe(2);
    vi.doUnmock("../scheduler/config");
    vi.resetModules();
  });
  it("stops paging when a page adds nothing new, and marks the list incomplete", async () => {
    const http = await import("./http");
    const fetchMock = http.bandcampFetch as unknown as ReturnType<typeof vi.fn>;
    // Two answers for the two calls the walk makes; a third would queue for the next case.
    fetchMock.mockResolvedValueOnce({ ok: true, value: initial }).mockResolvedValueOnce({ ok: true, value: { results: initial.thumbs, more_available: true } });
    const before = fetchMock.mock.calls.length;
    const { fetchCollectors } = await import("./supporters");
    const r = await fetchCollectors("a", 3);
    expect(r.ok && r.value.complete).toBe(false);
    expect(fetchMock.mock.calls.length - before).toBe(2);
  });
  it("a page whose rows no longer parse is a shape failure, not an empty list", async () => {
    const http = await import("./http");
    (http.bandcampFetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true, value: { thumbs: [{ fan: 1 }, { fan: 2 }], reviews: [], more_thumbs_available: false, more_reviews_available: false } });
    const { fetchCollectors } = await import("./supporters");
    const r = await fetchCollectors("a", 4);
    expect(r.ok === false && r.failure.kind).toBe("shape");
  });
  it("refuses non-integer ids without a request and reports a shape failure on a malformed response", async () => {
    const { fetchCollectors } = await import("./supporters");
    const r = await fetchCollectors("a", 1.5);
    expect(r.ok).toBe(false);
    expect(calls.length).toBe(0);
    const http = await import("./http");
    (http.bandcampFetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true, value: { nope: 1 } });
    const bad = await fetchCollectors("t", 2);
    expect(bad.ok === false && bad.failure.kind).toBe("shape");
  });
  it("carries the first six thumbs (id, slug, image id, name) beside the ids for the page session's supporter row; memory only, the store never sees them (009, 2026-09-10 night)", async () => {
    // A queued once-answer left by an earlier case would land here; the initial page must be the fixture's.
    const http = await import("./http");
    (http.bandcampFetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true, value: initial });
    const { fetchCollectors } = await import("./supporters");
    const r = await fetchCollectors("a", 429290614, { pageCap: 1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.thumbs!.length).toBe(5);
    expect(r.value.thumbs![0]).toEqual({ id: initial.thumbs[0].fan_id, slug: "fan", imageId: 0, name: "Fan Name" });
  });
});
