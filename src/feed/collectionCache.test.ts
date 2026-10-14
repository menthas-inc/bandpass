import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SCHEDULER } from "../scheduler/config";
import * as host from "../host/collection";
import { collection, invalidateCollection, patchCollection } from "./collectionCache";

const value = { fanId: 7, owned: ["a1"], wishlisted: ["t2"], following: [3], purchasedAt: {} };

describe("collectionCache", () => {
  beforeEach(() => fakeBrowser.reset());
  afterEach(() => vi.restoreAllMocks());

  it("fetches once, then serves from storage within six hours", async () => {
    const spy = vi.spyOn(host, "fetchCollection").mockResolvedValue({ ok: true, value });
    expect(await collection(7, 1_000)).toMatchObject(value);
    expect(await collection(7, 1_000 + SCHEDULER.collectionTtlMs - 1)).toMatchObject(value);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await collection(7, 1_000 + SCHEDULER.collectionTtlMs + 1)).toMatchObject(value);
    expect(spy).toHaveBeenCalledTimes(2);
  });
  it("returns null on failure without caching it, and invalidate forces a refetch", async () => {
    const spy = vi.spyOn(host, "fetchCollection").mockResolvedValueOnce({ ok: false, failure: { kind: "network" } }).mockResolvedValue({ ok: true, value });
    expect(await collection(7, 1)).toBeNull();
    expect(await collection(7, 2)).toMatchObject(value);
    await invalidateCollection(7);
    expect(await collection(7, 3)).toMatchObject(value);
    expect(spy).toHaveBeenCalledTimes(3);
  });
  it("a wishlist press patches the stored summary in place, no refetch, and leaves its age alone (host-page review 2026-09-14 evening)", async () => {
    const spy = vi.spyOn(host, "fetchCollection").mockResolvedValue({ ok: true, value });
    await collection(7, 1);
    await patchCollection(7, "t5", true);
    expect((await collection(7, 2))?.wishlisted).toContain("t5");
    await patchCollection(7, "t5", false);
    expect((await collection(7, 3))?.wishlisted).not.toContain("t5");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await collection(7, 1 + 6 * 3_600_000 + 1)).toMatchObject(value);
    expect(spy).toHaveBeenCalledTimes(2);
  });
  it("012: each fetched summary feeds the wishlist's baseline, and a press that adds is an add at once", async () => {
    const { readMetrics } = await import("../recommend/metrics");
    vi.spyOn(host, "fetchCollection").mockResolvedValueOnce({ ok: true, value }).mockResolvedValue({ ok: true, value: { ...value, wishlisted: ["t2", "a9"] } });
    await collection(7, 1);
    await patchCollection(7, "t5", true);
    await patchCollection(7, "t6", false);
    await collection(7, 1 + 6 * 3_600_000 + 1);
    expect((await readMetrics(7)).actions.map(([k, kind]) => [k, kind])).toEqual([["t5", "wishlist"], ["a9", "wishlist"]]);
  });
  it("ignores a cached value for another fan or a corrupt one", async () => {
    await fakeBrowser.storage.local.set({ "collection:7": { writtenAt: 1, owned: "nope" } });
    const spy = vi.spyOn(host, "fetchCollection").mockResolvedValue({ ok: true, value });
    expect(await collection(7, 2)).toMatchObject(value);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
