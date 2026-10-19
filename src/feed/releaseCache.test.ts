import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SCHEDULER } from "../scheduler/config";
import type { Release } from "../host/release";
import { getRelease, putRelease, releaseKeys } from "./releaseCache";

const rel = (id: number, tracks = 3): Release => ({ key: `a${id}`, type: "a", id, albumId: id, bandId: 1, title: "T", artist: "A", trackCount: tracks, tracks: Array.from({ length: tracks }, (_, i) => ({ id: i, title: "t", duration: 100, num: i + 1 })), artId: 5, label: "", releaseDate: 0 });

describe("releaseCache", () => {
  beforeEach(() => fakeBrowser.reset());

  it("stores the projection and reads it back while fresh", async () => {
    await putRelease(rel(1), 1_000);
    expect((await getRelease("a1", 2_000))?.trackCount).toBe(3);
    expect(await getRelease("a1", 1_000 + SCHEDULER.releaseTtlMs + 1)).toBeNull();
  });
  it("014: keeps the featured track id across a write and a read, at the same projection version (an entry without it is not stale)", async () => {
    await putRelease({ ...rel(1), featuredTrackId: 2 }, 1_000);
    const got = await getRelease("a1", 2_000);
    expect(got?.featuredTrackId).toBe(2);
    expect(got?.stale).toBeUndefined();
  });
  it("treats a corrupt entry as a miss and never holds a url", async () => {
    await fakeBrowser.storage.local.set({ "release:a9": { writtenAt: 1, release: { key: "a9", tracks: "x" } } });
    expect(await getRelease("a9", 2)).toBeNull();
    await putRelease(rel(2), 1);
    const all = await fakeBrowser.storage.local.get(null);
    expect(JSON.stringify(all)).not.toMatch(/https?:|streaming_url|url/);
  });
  it("evicts the least recently used entry at the cap", async () => {
    for (let i = 0; i < SCHEDULER.releaseCap; i++) await putRelease(rel(i), 1_000 + i);
    await getRelease("a0", 5_000_000); // a0 becomes recently used
    await putRelease(rel(9_999), 6_000_000);
    const keys = await releaseKeys();
    expect(keys.length).toBe(SCHEDULER.releaseCap);
    expect(keys).toContain("a0");
    expect(keys).not.toContain("a1");
    expect(keys).toContain("a9999");
  }, 30_000); // two thousand writes through the fake storage: past 5 s under a parallel run

  it("keeps the release's price, currency, purchasable flag and the tracks' prices across a write and a read (005)", async () => {
    const r: Release = { ...rel(7), price: 9.5, currency: "EUR", purchasable: false, tracks: [{ id: 1, title: "t", duration: 100, num: 1, price: 1.5 }] };
    await putRelease(r, 1_000);
    const back = await getRelease("a7", 2_000);
    expect(back).toMatchObject({ price: 9.5, currency: "EUR", purchasable: false });
    expect(back?.tracks[0]?.price).toBe(1.5);
  });

  it("an entry written by an older projection (no version) still reads, marked stale, so a card can show its tracks while a refresh is asked once; a current entry is not stale (2026-09-09, mixed bundles)", async () => {
    await putRelease(rel(8), 1_000);
    const raw = (await fakeBrowser.storage.local.get("release:a8"))["release:a8"] as { v?: number; writtenAt: number; lastUsedAt: number; release: unknown };
    expect(raw.v).toBe(3); // 011: a track's streamable flag
    expect((await getRelease("a8", 2_000))?.stale).toBeUndefined();
    await fakeBrowser.storage.local.set({ "release:a8": { ...raw, v: 2 } });
    expect((await getRelease("a8", 2_000))?.stale).toBe(true);
    const { v: _v, ...legacy } = raw; void _v;
    await fakeBrowser.storage.local.set({ "release:a8": legacy });
    const back = await getRelease("a8", 2_000);
    expect(back?.key).toBe("a8");
    expect(back?.stale).toBe(true);
    expect(back?.tracks.length).toBe(3);
  });
  it("keeps the preorder flag (011)", async () => {
    await putRelease({ ...rel(15), preorder: true }, 1_000);
    expect((await getRelease("a15", 2_000))?.preorder).toBe(true);
  });
  it("keeps a track's not-streamable flag (011)", async () => {
    const r = rel(14);
    await putRelease({ ...r, tracks: r.tracks.map((t, i) => (i === 0 ? { ...t, streamable: false } : t)) }, 1_000);
    const back = await getRelease("a14", 2_000);
    expect(back?.tracks[0]?.streamable).toBe(false);
    expect(back?.tracks[1]?.streamable).toBeUndefined();
  });
  it("keeps the set-price flag (2026-09-14 evening)", async () => {
    await putRelease({ ...rel(13), setPrice: true }, 1_000);
    expect((await getRelease("a13", 2_000))?.setPrice).toBe(true);
  });
  it("a release in its first fourteen days, or dated in the future, reads stale after a day so the card draws while one refresh is asked; an older release keeps the thirty-day window (tweak 2026-09-14)", async () => {
    const DAY = 86_400_000;
    const now = 1_757_500_000_000;
    const young = { ...rel(10), releaseDate: Math.floor((now - 3 * DAY) / 1000) };
    const future = { ...rel(11), releaseDate: Math.floor((now + 10 * DAY) / 1000) };
    const old = { ...rel(12), releaseDate: Math.floor((now - 60 * DAY) / 1000) };
    for (const r of [young, future, old]) await putRelease(r, now - 2 * DAY);
    expect((await getRelease("a10", now))?.stale).toBe(true);
    expect((await getRelease("a11", now))?.stale).toBe(true);
    expect((await getRelease("a12", now))?.stale).toBeUndefined();
    await putRelease(young, now - 3_600_000);
    expect((await getRelease("a10", now))?.stale).toBeUndefined();
    expect(SCHEDULER.releaseNewMs).toBe(14 * DAY);
    expect(SCHEDULER.releaseNewTtlMs).toBe(DAY);
  });
});
