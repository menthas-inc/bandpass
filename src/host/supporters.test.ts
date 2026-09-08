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
    return { ok: true, value: n >= 2 ? { ...page, more_available: false } : page };
  }),
}));

describe("fetchCollectors (003 AC-12)", () => {
  beforeEach(() => { calls.length = 0; });

  it("walks initial then thumbs until no more, projecting to unique fan ids and a total", async () => {
    const { fetchCollectors } = await import("./supporters");
    const r = await fetchCollectors("a", 429290614);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(calls.map((c) => c.path)).toEqual(["/api/tralbumcollectors/2/initial", "/api/tralbumcollectors/2/thumbs", "/api/tralbumcollectors/2/thumbs"]);
    expect(calls[0]!.body).toEqual({ tralbum_type: "a", tralbum_id: 429290614, reviews_count: 0, thumbs_count: 500 });
    expect(calls[1]!.body).toEqual({ tralbum_type: "a", tralbum_id: 429290614, token: "t", count: 500 });
    // 5 + 5 + 5 rows, one fan repeated across pages, package buyers kept.
    expect(r.value.fanIds.length).toBe(9);
    expect(new Set(r.value.fanIds).size).toBe(9);
    expect(r.value.total).toBe(9);
    expect(r.value.complete).toBe(true);
    expect(Object.keys(r.value).sort()).toEqual(["complete", "fanIds", "total"]);
    const json = JSON.stringify(r.value);
    for (const bad of ["name", "username", "token", "why", "image_id", "fav_track", "mod_date"]) expect(json).not.toContain(bad);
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
});
