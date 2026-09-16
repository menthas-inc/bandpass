// The band store (010 AC-5, AC-10): 008's `band:` prefix widened, two freshness windows, tombstones, eviction to a check record.
import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SCHEDULER } from "../scheduler/config";
import { allBands, bandFresh, evictBands, getBand, putBand, storeBand, tombstoneBand } from "./bandStore";
import type { BandDetails } from "../host/band";

const DAY = 86_400_000;
const NOW = 1_757_800_000_000;
const band = (id: number, releasedAt: number | null, n = 3): BandDetails => ({ id, name: `Band ${id}`, kind: "artist", dropped: 0, releases: Array.from({ length: n }, (_, i) => ({ key: `a${id * 100 + i}`, type: "a", title: `R${i}`, artist: `Band ${id}`, artId: 1, bandId: id, releasedAt: releasedAt === null ? null : releasedAt - i * DAY })) });

describe("bandStore", () => {
  beforeEach(() => fakeBrowser.reset());
  it("round-trips a record under band:<id> with checkedAt and newestAt, and reads a v1 (008's) record as absent", async () => {
    await putBand(band(7, NOW - 2 * DAY), NOW);
    const r = await getBand(7, NOW);
    expect(r?.name).toBe("Band 7"); expect(r?.checkedAt).toBe(NOW); expect(r?.newestAt).toBe(NOW - 2 * DAY); expect(r?.releases.length).toBe(3);
    await fakeBrowser.storage.local.set({ "band:8": { v: 1, checkedAt: NOW, newestAt: null, count: 0, releases: [] } });
    expect(await getBand(8, NOW)).toBeNull();
  });
  it("is fresh for a day when the band released inside 90 days, seven days otherwise; a tombstone and an evicted check record follow the quiet window", async () => {
    await putBand(band(1, NOW - 10 * DAY), NOW);
    await putBand(band(2, NOW - 200 * DAY), NOW);
    expect(bandFresh((await getBand(1, NOW))!, NOW + SCHEDULER.bandFreshActiveMs - 1)).toBe(true);
    expect(bandFresh((await getBand(1, NOW))!, NOW + SCHEDULER.bandFreshActiveMs + 1)).toBe(false);
    expect(bandFresh((await getBand(2, NOW))!, NOW + 3 * DAY)).toBe(true);
    expect(bandFresh((await getBand(2, NOW))!, NOW + SCHEDULER.bandFreshQuietMs + 1)).toBe(false);
    await tombstoneBand(3, NOW);
    const t = await getBand(3, NOW);
    expect(t?.gone).toBe(true);
    expect(bandFresh(t!, NOW + DAY)).toBe(true);
    expect(bandFresh(t!, NOW + SCHEDULER.bandFreshQuietMs + 1)).toBe(false);
  });
  it("evicts past the cap to a check record that stays fresh, least recently checked first; allBands skips tombstones and check records", async () => {
    for (let i = 1; i <= 5; i++) await putBand(band(i, NOW - DAY), NOW + i);
    await tombstoneBand(6, NOW);
    await evictBands(NOW + 10, { cap: 3, budgetBytes: SCHEDULER.bandBudgetBytes });
    const one = await getBand(1, NOW + 10);
    expect(one?.evicted).toBe(true); expect(one?.releases ?? []).toEqual([]);
    expect(bandFresh(one!, NOW + 20)).toBe(true);
    expect((await getBand(5, NOW + 10))?.releases.length).toBe(3);
    const all = await allBands(NOW + 10);
    expect([...all.keys()].sort()).toEqual([3, 4, 5]);
  });
  it("storeBand writes and sweeps: past the cap the least recently checked record collapses (security review 2026-09-14: eviction had no caller)", async () => {
    for (let i = 1; i <= 4; i++) await storeBand(band(i, NOW - DAY), NOW + i, { cap: 3 });
    expect((await getBand(1, NOW + 10))?.evicted).toBe(true);
    expect((await getBand(4, NOW + 10))?.releases.length).toBe(3);
  });
  it("storeBand skips the sweep when told to (host-page review 2026-09-15: a full read per put on the page's thread); the next sweeping put catches up", async () => {
    for (let i = 1; i <= 4; i++) await storeBand(band(i, NOW - DAY), NOW + i, { cap: 3, sweep: false });
    expect((await getBand(1, NOW + 10))?.evicted).toBeUndefined();
    await storeBand(band(5, NOW - DAY), NOW + 5, { cap: 3 });
    expect((await getBand(1, NOW + 10))?.evicted).toBe(true); expect((await getBand(2, NOW + 10))?.evicted).toBe(true);
  });
});
