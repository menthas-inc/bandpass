// The collection pass (009 AC-2, AC-3, AC-3a, AC-13): walk-shaped, five seconds apart, phases in
// order, the frontier ranked by shared items, the Exploration level's limits, fetch records, the
// followed-fans hop, the refresh, the loud stops. Fake adapters and a fake clock.
import { SCHEDULER } from "../scheduler/config";
import { describe, expect, it, vi } from "vitest";
import { runPass, type PassCursor, type PassDeps } from "./pass";
import type { FetchRow } from "./graphStore";
import type { FanPage, FollowingFans } from "../host/fan";
import type { Collectors } from "../host/supporters";
import type { Result } from "../host/http";

const DAY = 86_400_000;
const NOW = 1_757_500_000_000;
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const page = (fanId: number, keys: string[], over: Partial<FanPage> = {}): FanPage => ({ items: keys.map((key) => ({ key, type: "a", id: Number(key.slice(1)), bandId: 1, artId: 1, title: key, artist: "x", supporters: 3, month: 202609 })), dropped: 0, private: false, more: false, token: null, ...over });
const col = (ids: number[]): Collectors => ({ fanIds: ids, total: ids.length, complete: true, fans: ids.map((id) => ({ id, slug: `f${id}`, imageId: id * 10 })) });

interface World { calls: string[]; writes: unknown[]; cursor: PassCursor | null; fetchStates: FetchRow[]; fans: Array<{ fanId: number; shared: number; fetchedAt: number; source: "buyers" | "followed" }>; runs: number; sleeps: number[]; rate: unknown[]; failures: unknown[]; queued: number[] }
function world(over: Partial<{ collectors: Record<string, number[]>; pages: Record<number, Result<FanPage>>; following: Record<number, Result<FollowingFans>>; fetchStates: FetchRow[]; fans: World["fans"]; explore: "light" | "normal" | "wide"; runsInHour: number; cursor: PassCursor | null; passClaim: "ok" | "other-tab"; owned: string[]; wished: string[] }> = {}) {
  const stored: Record<string, number[]> = { ...(over.collectors ?? {}) };
  const w: World = { calls: [], writes: [], cursor: over.cursor ?? null, fetchStates: over.fetchStates ?? [], fans: over.fans ?? [], runs: over.runsInHour ?? 0, sleeps: [], rate: [], failures: [], queued: [] };
  const deps: PassDeps = {
    fanId: 9, holder: "h", isVisible: () => true, now: () => NOW, sleep: async (ms) => { w.sleeps.push(ms); },
    explore: () => over.explore ?? "normal",
    collection: async () => ({ fanId: 9, owned: over.owned ?? ["aA", "aB"], wishlisted: over.wished ?? ["aW"], following: [7], purchasedAt: { aA: NOW - 1 * DAY, aB: NOW - 5 * DAY }, bandIds: { aB: 55 } }),
    collectors: {
      getMany: async (keys) => new Map(keys.filter((k) => stored[k]).map((k) => [k, { fanIds: stored[k]!, total: stored[k]!.length, complete: true, writtenAt: NOW, lastUsedAt: NOW }])),
      fetch: async (key, bandId) => { w.calls.push(`buyers:${key}${bandId !== undefined ? `@${bandId}` : ""}`); const ids = ({ aB: [3, 4], aW: [4, 5], aE: [6] } as Record<string, number[]>)[key] ?? []; stored[key] = ids; return ok(col(ids)); },
    },
    slugOf: (id) => (id === 3 ? "three" : undefined),
    fetchFanPage: async (fanId) => { w.calls.push(`page:${fanId}`); return over.pages?.[fanId] ?? ok(page(fanId, [`a${fanId}00`, `a${fanId}01`])); },
    fetchFollowingFans: async (fanId) => { w.calls.push(`following:${fanId}`); return over.following?.[fanId] ?? ok({ fans: [], more: false, token: null }); },
    graph: {
      fetchStates: async () => w.fetchStates,
      fans: async () => w.fans,
      write: async (m) => { w.writes.push(m); for (const f of m.fans ?? []) { w.fetchStates = w.fetchStates.filter((s) => s.fanId !== f.fanId).concat({ fanId: f.fanId, fetchedAt: f.fetchedAt, state: "ok" }); w.fans = w.fans.filter((x) => x.fanId !== f.fanId).concat({ fanId: f.fanId, shared: f.shared, fetchedAt: f.fetchedAt, source: f.source }); } if (m.fetch) w.fetchStates = w.fetchStates.filter((s) => s.fanId !== m.fetch!.fanId).concat(m.fetch); },
    },
    cursor: { read: async () => w.cursor, write: async (c) => { w.cursor = c; } },
    scheduler: { claim: async () => true, release: async () => undefined, runsInHour: async () => w.runs, recordRun: async () => { w.runs++; }, recordFailure: async (f) => { w.failures.push(f); }, nextRunAt: async () => 0, queued: async () => w.queued.shift() ?? 0 },
    pass: { claim: async () => over.passClaim ?? "ok", heartbeat: async () => undefined, release: async () => undefined },
    onRateLimit: async (ev) => { w.rate.push(ev); },
    report: vi.fn(),
  };
  return { w, deps };
}

describe("runPass", () => {
  it("phase one: buyer lists for owned then wished items without a fresh list, most recent purchase first, one page each, five seconds apart, one run recorded per call; a fan page after every three lists once there are candidates", async () => {
    const { w, deps } = world({ collectors: { aA: [1, 2, 3] }, owned: ["aA", "aB", "aC", "aD", "aE2"], pages: { 1: ok(page(1, [])), 2: ok(page(2, [])), 3: ok(page(3, [])), 4: ok(page(4, [])), 5: ok(page(5, [])) } });
    const r = await runPass(deps);
    expect(w.calls.slice(0, 5)).toEqual(["buyers:aB@55", "buyers:aC", "buyers:aD", "page:3", "buyers:aE2"]);
    expect(r.stopped).toBe("done");
    expect(w.sleeps.every((ms) => ms === 5_000)).toBe(true);
    expect(w.runs).toBe(w.calls.length);
  });
  it("phase two: first pages of the seeds' buyers ranked by shared items, never-asked before expired, skipping fans fetched within their window; a page writes fan, items and a fetch record with the level's cap; the error envelope is no data", async () => {
    const { w, deps } = world({ collectors: { aA: [1, 2, 3], aB: [3, 4], aW: [4, 5] }, fetchStates: [{ fanId: 1, fetchedAt: NOW - 1 * DAY, state: "ok" }, { fanId: 2, fetchedAt: NOW - 91 * DAY, state: "nodata" }], pages: { 4: ok(page(4, [], { private: true, dropped: 3 })), 2: ok({ ...page(2, []), private: true, error: true }), 5: { ok: false, failure: { kind: "shape" } } } });
    await runPass(deps);
    // 3 shares two (aA, aB); 4 shares aB and aW (two); 5 one and never asked; 2's no-data is older than ninety days so it is asked again, after the never-asked; 1 is fresh.
    expect(w.calls).toEqual(["page:3", "page:4", "page:5", "page:2"]);
    const fanWrite = w.writes.find((m) => (m as { fans?: unknown[] }).fans?.length) as { fans: Array<{ fanId: number; slug?: string; shared: number; source: string; items: unknown[] }>; items: unknown[]; fanCap: number };
    expect(fanWrite.fans[0]).toMatchObject({ fanId: 3, slug: "three", shared: 2, source: "buyers" });
    expect(fanWrite.fans[0]!.items.length).toBe(2);
    expect(fanWrite.items.length).toBe(2);
    expect(fanWrite.fanCap).toBe(5_000);
    expect(w.fetchStates.find((s) => s.fanId === 4)).toMatchObject({ state: "nodata" });
    // Fan 2 answered an error envelope: no new record (a fixed adapter asks again; three in a row stop the pass), the old one stays (host-page review 2026-09-10 night).
    expect(w.fetchStates.find((s) => s.fanId === 2)).toMatchObject({ state: "nodata", fetchedAt: NOW - 91 * DAY });
    // A moved shape leaves no record for the fan (a fixed adapter asks again) and counts toward "changed".
    expect(w.fetchStates.find((s) => s.fanId === 5)).toBeUndefined();
  });
  it("Exploration limits: Light takes five per item and no followed-fans hop; Wide takes the hop for fans sharing two, one page, never expanded again", async () => {
    const many = Array.from({ length: 8 }, (_, i) => 10 + i);
    const light = world({ explore: "light", collectors: { aA: many, aB: [], aW: [] }, pages: Object.fromEntries(many.map((id) => [id, ok(page(id, []))])) });
    await runPass(light.deps);
    expect(light.w.calls.filter((c) => c.startsWith("page:")).length).toBe(5);
    expect(light.w.calls.some((c) => c.startsWith("following:"))).toBe(false);
    const wide = world({ explore: "wide", collectors: { aA: [3], aB: [3], aW: [] }, following: { 3: ok({ fans: [{ fanId: 50, slug: "fifty", imageId: 0 }, { fanId: 51, slug: "fifty-one", imageId: 0 }], more: true, token: "t" }) }, pages: { 3: ok(page(3, [])), 50: ok(page(50, ["aA"])), 51: ok(page(51, [])) } });
    await runPass(wide.deps);
    expect(wide.w.calls).toEqual(["page:3", "following:3", "page:50", "page:51"]);
    const w50 = wide.w.writes.find((m) => (m as { fans?: Array<{ fanId: number }> }).fans?.[0]?.fanId === 50) as { fans: Array<{ source: string; shared: number; slug?: string }> };
    expect(w50.fans[0]).toMatchObject({ source: "followed", shared: 1, slug: "fifty" });
    expect(wide.w.cursor?.followedDone).toEqual([3]);
  });
  it("past the cap a candidate is fetched only when it shares more than the least-shared fan kept", async () => {
    const { w, deps } = world({ explore: "light", collectors: { aA: [1, 2], aB: [2], aW: [] }, fans: Array.from({ length: 1_000 }, (_, i) => ({ fanId: 100 + i, shared: 1, fetchedAt: NOW, source: "buyers" as const })), fetchStates: Array.from({ length: 1_000 }, (_, i) => ({ fanId: 100 + i, fetchedAt: NOW, state: "ok" as const })), pages: { 2: ok(page(2, [])) } });
    await runPass(deps);
    expect(w.calls.filter((c) => c.startsWith("page:"))).toEqual(["page:2"]);
  });
  it("engaged items from the cursor join phase one; the refresh re-asks fans older than thirty days, least recent first", async () => {
    const { w, deps } = world({ collectors: { aA: [1], aB: [1], aW: [1] }, cursor: { phase: "buyers", engaged: ["aE"], followedDone: [], takenPerItem: {}, startedAt: NOW, lastTickAt: NOW }, fetchStates: [{ fanId: 1, fetchedAt: NOW - 40 * DAY, state: "ok" }, { fanId: 6, fetchedAt: NOW - 35 * DAY, state: "ok" }], fans: [{ fanId: 1, shared: 3, fetchedAt: NOW - 40 * DAY, source: "buyers" }, { fanId: 6, shared: 1, fetchedAt: NOW - 35 * DAY, source: "buyers" }], pages: { 1: ok(page(1, [])), 6: ok(page(6, [])) } });
    await runPass(deps);
    // aE's buyer joins the frontier (shared 0, last); fan 1 at shared 3 gets the followed-fans hop; the refresh finds nothing left.
    expect(w.calls).toEqual(["buyers:aE", "page:1", "page:6", "following:1"]);
    expect(w.cursor?.engaged).toEqual([]);
    expect(w.cursor?.followedDone).toEqual([1]);
  });
  it("the refresh re-asks a close fan (three shared items or more) after seven days, a distant one only after thirty (tweak 2026-09-14)", async () => {
    const { w, deps } = world({ collectors: { aA: [], aB: [], aW: [] }, cursor: { phase: "refresh", engaged: [], followedDone: [1, 6], takenPerItem: {}, startedAt: NOW, lastTickAt: NOW }, fetchStates: [{ fanId: 1, fetchedAt: NOW - 8 * DAY, state: "ok" }, { fanId: 6, fetchedAt: NOW - 8 * DAY, state: "ok" }], fans: [{ fanId: 1, shared: 3, fetchedAt: NOW - 8 * DAY, source: "buyers" }, { fanId: 6, shared: 1, fetchedAt: NOW - 8 * DAY, source: "buyers" }], pages: { 1: ok(page(1, [])) } });
    await runPass(deps);
    expect(w.calls).toEqual(["page:1"]);
    expect(SCHEDULER.fanCloseFreshMs).toBe(7 * DAY);
    expect(SCHEDULER.fanCloseShared).toBe(3);
  });
  it("yields while on-screen work waits in the queue: a short wait, then the call", async () => {
    const { w, deps } = world({ collectors: { aA: [3], aB: [], aW: [] }, pages: { 3: ok(page(3, [])) } });
    w.queued = [2, 1, 0];
    await runPass(deps);
    expect(w.calls).toEqual(["page:3"]);
    expect(w.sleeps.filter((ms) => ms === 2_000).length).toBe(2);
  });
  it("stops for the hour at the budget less the reserve, before any call", async () => {
    const { w, deps } = world({ runsInHour: SCHEDULER.hourlyBudget - SCHEDULER.passReserve });
    expect((await runPass(deps)).stopped).toBe("budget");
    expect(w.calls).toEqual([]);
  });
  it("sleeps the interval before taking the lease, never while holding it", async () => {
    const order: string[] = [];
    const { deps } = world({ collectors: { aA: [3, 4], aB: [], aW: [] }, pages: { 3: ok(page(3, [])), 4: ok(page(4, [])) } });
    deps.sleep = async (ms) => { order.push(`sleep:${ms}`); };
    deps.scheduler.claim = async () => { order.push("claim"); return true; };
    deps.scheduler.release = async () => { order.push("release"); };
    await runPass(deps);
    const second = order.indexOf("sleep:5000");
    expect(second).toBeGreaterThan(order.indexOf("release"));
    expect(order[second + 1]).toBe("claim");
  });
  it("a rate limit stops the pass loudly with the count of calls in the hour; a network failure backs off; three consecutive shape failures stop it as changed", async () => {
    const limited = world({ collectors: { aA: [3], aB: [], aW: [] }, runsInHour: 12, pages: { 3: { ok: false, failure: { kind: "rate-limited", status: 429, retryAfterMs: 60_000 } } } });
    expect((await runPass(limited.deps)).stopped).toBe("rate-limited");
    expect(limited.w.rate[0]).toMatchObject({ kind: "429", runsInHour: 13, intervalMs: 5_000, pass: "recommend" });
    expect(limited.w.failures.length).toBe(1);
    const network = world({ collectors: { aA: [3], aB: [], aW: [] }, pages: { 3: { ok: false, failure: { kind: "network" } } } });
    expect((await runPass(network.deps)).stopped).toBe("network");
    expect(network.w.failures[0]).toEqual({ kind: "network" });
    const moved = world({ collectors: { aA: [3, 4, 5], aB: [], aW: [] }, pages: { 3: { ok: false, failure: { kind: "shape" } }, 4: { ok: false, failure: { kind: "shape" } }, 5: { ok: false, failure: { kind: "shape" } } } });
    expect((await runPass(moved.deps)).stopped).toBe("changed");
    expect(moved.w.rate[0]).toMatchObject({ kind: "changed" });
  });
  it("yields to another tab's pass, and stops at a cancel keeping what landed", async () => {
    const other = world({ passClaim: "other-tab" });
    expect((await runPass(other.deps)).stopped).toBe("other-tab");
    const ctl = new AbortController();
    const { w, deps } = world({ collectors: { aA: [3, 4], aB: [], aW: [] }, pages: { 3: ok(page(3, [])), 4: ok(page(4, [])) } });
    deps.signal = ctl.signal;
    deps.fetchFanPage = async (fanId) => { w.calls.push(`page:${fanId}`); ctl.abort(); return ok(page(fanId, [])); };
    expect((await runPass(deps)).stopped).toBe("cancelled");
    expect(w.calls).toEqual(["page:3"]);
    expect(w.writes.some((m) => (m as { fans?: unknown[] }).fans?.length)).toBe(true);
  });
  it("a fan's photo id seen in a buyer list reaches the graph: patched onto rows already there, and written with the fan's own row (2026-09-10 night: the person card's avatar)", async () => {
    const { w, deps } = world({ collectors: { aA: [1, 2, 3] }, owned: ["aA", "aB"], pages: { 1: ok(page(1, [])), 2: ok(page(2, [])), 3: ok(page(3, [])), 4: ok(page(4, [])) } });
    await runPass(deps);
    expect(w.calls).toContain("buyers:aB@55");
    const patch = w.writes.find((m) => (m as { fanImages?: unknown[] }).fanImages?.length) as { fanImages: Array<{ fanId: number; imageId: number }> } | undefined;
    expect(patch?.fanImages).toEqual(expect.arrayContaining([{ fanId: 3, imageId: 30 }, { fanId: 4, imageId: 40 }]));
    const rows = w.writes.flatMap((m) => ((m as { fans?: Array<{ fanId: number; imageId?: number }> }).fans ?? []));
    for (const row of rows) if (row.fanId === 3 || row.fanId === 4) expect(row.imageId).toBe(row.fanId * 10);
    expect(rows.some((r) => r.fanId === 3 || r.fanId === 4)).toBe(true);
  });
  it("three fan pages refused in a row stop the pass as changed, and an error envelope counts as a refusal (host-page review 2026-09-10 night)", async () => {
    const refused = { ok: false as const, failure: { kind: "http" as const, status: 403 } };
    const { w, deps } = world({ collectors: { aA: [1, 2, 3], aB: [3, 4] }, pages: { 1: refused, 2: refused, 3: refused, 4: refused } });
    const out = await runPass(deps);
    expect(out.stopped).toBe("changed");
    expect(w.calls.filter((c) => c.startsWith("page:")).length).toBe(3);
  });
  it("a heartbeat that finds another tab holding the record stops this walk (host-page review 2026-09-10 night)", async () => {
    const { w, deps } = world({ collectors: { aA: [1, 2, 3] }, pages: { 1: ok(page(1, [])), 2: ok(page(2, [])), 3: ok(page(3, [])) } });
    let beats = 0;
    deps.pass = { ...deps.pass, heartbeat: async () => { beats++; return beats < 2; } };
    const out = await runPass(deps);
    expect(out.stopped).toBe("other-tab");
    expect(w.calls.length).toBeLessThanOrEqual(2);
  });
});
