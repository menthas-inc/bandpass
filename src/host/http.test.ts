import { afterEach, describe, expect, it, vi } from "vitest";
import { bandcampFetch } from "./http";

function respond(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

describe("bandcampFetch", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns parsed json on 2xx and builds the url itself", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(respond(200, { ok: true }));
    const r = await bandcampFetch("/api/fan/2/collection_summary");
    expect(r).toEqual({ ok: true, value: { ok: true } });
    expect(String(spy.mock.calls[0]![0])).toBe("https://bandcamp.com/api/fan/2/collection_summary");
    expect((spy.mock.calls[0]![1] as RequestInit).credentials).toBe("same-origin");
  });
  it("maps 429 with Retry-After to a rate-limited failure carrying no url or body", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(respond(429, "slow down", { "retry-after": "120" }));
    const r = await bandcampFetch("/api/mobile/24/tralbum_details?band_id=1&tralbum_type=a&tralbum_id=2");
    expect(r).toEqual({ ok: false, failure: { kind: "rate-limited", status: 429, retryAfterMs: 120_000 } });
    expect(JSON.stringify(r)).not.toContain("tralbum");
  });
  it("maps other non-2xx to http, network errors to network, bad json to shape", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(respond(503, "nope"));
    expect(await bandcampFetch("/x")).toEqual({ ok: false, failure: { kind: "http", status: 503 } });
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await bandcampFetch("/x")).toEqual({ ok: false, failure: { kind: "network" } });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("<html>", { status: 200, headers: { "content-type": "text/html" } }));
    expect(await bandcampFetch("/x")).toEqual({ ok: false, failure: { kind: "shape", status: 200 } });
  });
  it("posts form bodies when asked", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(respond(200, { ok: true }));
    await bandcampFetch("/fan_dash_feed_updates", { form: { fan_id: "1", older_than: "2" } });
    const init = spy.mock.calls[0]![1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(String(init.body)).toBe("fan_id=1&older_than=2");
  });
});

describe("bandcampFetch json bodies (003)", () => {
  it("posts JSON with the content type and no other header", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    await bandcampFetch("/api/x", { json: { a: 1, b: "t" } });
    const init = spy.mock.calls[0]![1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"a":1,"b":"t"}');
    expect((init.headers as Record<string, string>)["content-type"]).toBe("application/json");
    expect(init.credentials).toBe("same-origin");
  });
});

describe("bandcampFetch on a band's subdomain (011 AC-13)", () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("calls the page's own subdomain, same-origin, never the apex", async () => {
    vi.stubGlobal("location", new URL("https://jialing.bandcamp.com/music"));
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(respond(200, { ok: true }));
    const r = await bandcampFetch("/api/fan/2/collection_summary");
    expect(r.ok).toBe(true);
    expect(String(spy.mock.calls[0]![0])).toBe("https://jialing.bandcamp.com/api/fan/2/collection_summary");
    expect((spy.mock.calls[0]![1] as RequestInit).credentials).toBe("same-origin");
  });
  it("keeps the apex on the apex", async () => {
    vi.stubGlobal("location", new URL("https://bandcamp.com/discover"));
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(respond(200, { ok: true }));
    await bandcampFetch("/api/fan/2/collection_summary");
    expect(String(spy.mock.calls[0]![0])).toBe("https://bandcamp.com/api/fan/2/collection_summary");
  });
  it.each(["https://www.bandcamp.com/", "https://a.b.bandcamp.com/music", "http://jialing.bandcamp.com/music", "https://jialing.bandcamp.com:8443/music"])("refuses %s without a request", async (href) => {
    vi.stubGlobal("location", new URL(href));
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(respond(200, { ok: true }));
    const r = await bandcampFetch("/api/fan/2/collection_summary");
    expect(r).toEqual({ ok: false, failure: { kind: "network" } });
    expect(spy).not.toHaveBeenCalled();
  });
});
