// The research fetcher's adapter (dev only): a job's endpoint name and params to Bandcamp's own request, made
// same-origin from a bandcamp.com page, the answer returned raw for the local research service.
import { afterEach, describe, expect, it, vi } from "vitest";
import { answerOf, researchFetch, researchRequest } from "./research";
import { firstCursor } from "./cursor";
import requests from "./__fixtures__/research-requests.json";

const NOW = 1_792_000_000_000;
describe("researchRequest", () => {
  it("maps each endpoint to Bandcamp's request, a hundred items a page, the first cursor from the clock", () => {
    expect(researchRequest("collection_items", { fan_id: 7 }, NOW)).toEqual({ method: "POST", path: "/api/fancollection/1/collection_items", json: { fan_id: 7, older_than_token: "1792000000::a::", count: 100 } });
    expect(researchRequest("following_fans", { fan_id: 7, older_than_token: "t" }, NOW)).toEqual({ method: "POST", path: "/api/fancollection/1/following_fans", json: { fan_id: 7, older_than_token: "t", count: 100 } });
    expect(researchRequest("collectors", { tralbum_type: "a", tralbum_id: 5 }, NOW)).toEqual({ method: "POST", path: "/api/tralbumcollectors/2/initial", json: { tralbum_type: "a", tralbum_id: 5, reviews_count: 20, thumbs_count: 500 } });
    expect(researchRequest("collectors", { tralbum_type: "a", tralbum_id: 5, token: "x" }, NOW)).toEqual({ method: "POST", path: "/api/tralbumcollectors/2/thumbs", json: { tralbum_type: "a", tralbum_id: 5, token: "x", count: 500 } });
    expect(researchRequest("tralbum_details", { band_id: 1, tralbum_type: "t", tralbum_id: 2 }, NOW)).toEqual({ method: "GET", path: "/api/mobile/24/tralbum_details?band_id=1&tralbum_type=t&tralbum_id=2" });
    expect(researchRequest("band_details", { band_id: 3 }, NOW)).toEqual({ method: "GET", path: "/api/mobile/24/band_details?band_id=3" });
    expect(researchRequest("discover", { tag_norm_names: ["techno"], slice: "new" }, NOW)).toEqual({ method: "POST", path: "/api/discover/1/discover_web", json: { tag_norm_names: ["techno"], slice: "new", cursor: "*", size: 60, include_result_types: ["a", "s"] } });
  });
  // 024 AC-3: the one fixture the worker's test asserts too (ml/crawler/worker/worker.test.mjs).
  it("gives the shared fixture's request for each endpoint name (the queue's own test holds the names to its list)", () => {
    for (const c of requests.cases) expect(researchRequest(c.endpoint, c.params, requests.now)).toEqual(c.request);
  });
  it("makes the first cursor from the clock it is given", () => {
    expect(firstCursor(NOW)).toBe("1792000000::a::");
  });
  it("refuses an endpoint outside the list and an id that is not an id", () => {
    expect(() => researchRequest("cart_add", {}, NOW)).toThrow(/endpoint/);
    expect(() => researchRequest("band_details", { band_id: "1; drop" }, NOW)).toThrow(/band_id/);
  });
});

describe("researchFetch", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("calls the page's own origin and returns the status, the time and the body as text, a challenge page included", async () => {
    const fetch = vi.fn(async () => new Response("<title>Client Challenge</title>", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const r = await researchFetch("band_details", { band_id: 3 }, { origin: "https://bandcamp.com", now: () => NOW });
    expect(fetch).toHaveBeenCalledWith("https://bandcamp.com/api/mobile/24/band_details?band_id=3", expect.objectContaining({ method: "GET", credentials: "same-origin" }));
    expect(r).toMatchObject({ status: 200, body: "<title>Client Challenge</title>" });
    expect(typeof r.ms).toBe("number");
  });
  it("reads a 429's Retry-After, and a network failure as status 0", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 429, headers: { "retry-after": "120" } })));
    expect(await researchFetch("band_details", { band_id: 3 }, { origin: "https://bandcamp.com" })).toMatchObject({ status: 429, retryAfterMs: 120_000 });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await researchFetch("band_details", { band_id: 3 }, { origin: "https://bandcamp.com" })).toMatchObject({ status: 0, body: "" });
  });
  it("calls only from the apex: a band's subdomain or another site refuses", async () => {
    vi.stubGlobal("fetch", vi.fn());
    await expect(researchFetch("band_details", { band_id: 3 }, { origin: "https://someband.bandcamp.com" })).rejects.toThrow(/apex/);
  });
});

describe("answerOf", () => {
  it("keeps the status, the time and the text; reads Retry-After on a 429 only, at most an hour", () => {
    expect(answerOf({ status: 200, ms: 12, body: "{}", retryAfter: "120" })).toEqual({ status: 200, ms: 12, body: "{}" });
    expect(answerOf({ status: 429, ms: 5, body: "", retryAfter: "120" })).toEqual({ status: 429, ms: 5, body: "", retryAfterMs: 120_000 });
    expect(answerOf({ status: 429, ms: 5, body: "", retryAfter: "99999" })).toMatchObject({ retryAfterMs: 3_600_000 });
    expect(answerOf({ status: 429, ms: 5, body: "", retryAfter: null })).toEqual({ status: 429, ms: 5, body: "" });
  });
});
