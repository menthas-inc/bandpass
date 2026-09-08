import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchCollection, parseCollection } from "./collection";

const cs = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/collection-summary.json"), "utf8"));

describe("collection summary", () => {
  afterEach(() => vi.restoreAllMocks());
  it("splits the lookup into owned and wishlisted keys and a following set", () => {
    const c = parseCollection(cs);
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    expect(c.value.fanId).toBe(cs.fan_id);
    expect(c.value.owned.length + c.value.wishlisted.length).toBe(Object.keys(cs.collection_summary.tralbum_lookup).length);
    expect(c.value.owned.every((k) => /^[at]\d+$/.test(k))).toBe(true);
    expect(c.value.following.length).toBe(Object.keys(cs.collection_summary.follows.following).length);
    expect(JSON.stringify(c.value)).not.toMatch(/https?:|username|purchased/);
  });
  it("rejects a shape it does not recognise", () => {
    expect(parseCollection({ fan_id: 1 })).toEqual({ ok: false, failure: { kind: "shape" } });
  });
  it("fetches the summary from the one endpoint", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(cs), { status: 200, headers: { "content-type": "application/json" } }));
    const r = await fetchCollection();
    expect(r.ok).toBe(true);
    expect(String(spy.mock.calls[0]![0])).toBe("https://bandcamp.com/api/fan/2/collection_summary");
  });
});
