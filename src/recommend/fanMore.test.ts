import { describe, expect, it } from "vitest";
import { loadMoreFanItems } from "./fanMore";
import { emptyState, type SchedulerState } from "../scheduler/queue";
import type { FanPage } from "../host/fan";
import type { Result } from "../host/http";

// "Load 20 more" on a fan card is a person-pressed Bandcamp call outside the queue (host-page review 2026-09-15): it honours the
// scheduler's backoff, records its run, and a failure backs the scheduler off like any other.
const NOW = 1_800_000_000_000;
const page = (n: number, token: string | null, more: boolean): Result<FanPage> => ({ ok: true, value: { items: Array.from({ length: n }, (_, i) => ({ key: `a${i}`, type: "a" as const, id: i, bandId: 1, artId: 1, title: `T${i}`, artist: "X", supporters: 0, month: null, albumId: 0, labelId: 0, labelName: "", genreId: 0 })), dropped: 0, private: false, more, token } });
const world = (state: SchedulerState, answer: Result<FanPage>) => {
  let s = state; const fetched: Array<[number, string | null]> = [];
  const d = { readState: async () => s, updateState: async (fn: (x: SchedulerState) => SchedulerState) => { s = fn(s); }, fetch: async (fanId: number, cursor: string | null) => { fetched.push([fanId, cursor]); return answer; }, now: () => NOW };
  return { d, fetched, state: () => s };
};
describe("loadMoreFanItems", () => {
  it("fetches the page at the page's own size, records the run, and hands back the items with the cursor", async () => {
    const { d, fetched, state } = world(emptyState(), page(20, "tok", true));
    const r = await loadMoreFanItems(7, null, d);
    expect(fetched).toEqual([[7, null]]);
    expect(r).toMatchObject({ token: "tok", more: true }); expect(r!.items.length).toBe(20);
    expect(state().runs.length).toBe(1);
  });
  it("does not fetch while the scheduler is backed off", async () => {
    const { d, fetched } = world({ ...emptyState(), backoff: { until: NOW + 60_000, attempt: 1 } }, page(20, null, false));
    expect(await loadMoreFanItems(7, null, d)).toBeNull();
    expect(fetched).toEqual([]);
  });
  it("a rate limit backs the scheduler off and answers null", async () => {
    const { d, state } = world(emptyState(), { ok: false, failure: { kind: "rate-limited", status: 429, retryAfterMs: 30_000 } });
    expect(await loadMoreFanItems(7, "tok", d)).toBeNull();
    expect(state().backoff?.until).toBeGreaterThan(NOW + 30_000);
  });
});
