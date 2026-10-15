// The collection pass (009 AC-2, AC-3, AC-3a, AC-13): walk-shaped, five seconds apart, phases in
// order, the frontier ranked by shared items, the Exploration level's limits, fetch records, the
// followed-fans hop, the refresh, the loud stops. Fake adapters and a fake clock.
import { SCHEDULER } from "../scheduler/config";
import { describe, expect, it, vi } from "vitest";
import type { BandDetails } from "../host/band";
import type { BandRecord } from "./bandStore";
import { runPass, type PassCursor, type PassDeps } from "./pass";
import type { FetchRow } from "./graphStore";
import type { FanPage, FollowingFans } from "../host/fan";
import type { Collectors } from "../host/supporters";
import type { Result } from "../host/http";

const DAY = 86_400_000;
const NOW = 1_757_500_000_000;
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const page = (fanId: number, keys: string[], over: Partial<FanPage> = {}): FanPage => ({ items: keys.map((key) => ({ key, type: "a", id: Number(key.slice(1)), bandId: 1, artId: 1, title: key, artist: "x", supporters: 3, month: 202609, albumId: Number(key.slice(1)), labelId: 0, labelName: "", genreId: 0 })), dropped: 0, private: false, more: false, token: null, ...over });
const col = (ids: number[]): Collectors => ({ fanIds: ids, total: ids.length, complete: true, fans: ids.map((id) => ({ id, slug: `f${id}`, imageId: id * 10 })) });

interface World { calls: string[]; writes: unknown[]; bandsPut: number[]; tombstones: number[]; bandCalls: number; cursor: PassCursor | null; fetchStates: FetchRow[]; fans: Array<{ fanId: number; shared: number; fetchedAt: number; source: "buyers" | "followed" | "explore" | "opened" }>; runs: number; sleeps: number[]; rate: unknown[]; failures: unknown[]; queued: number[] }
function world(over: Partial<{ collectors: Record<string, number[]>; pages: Record<number, Result<FanPage>>; following: Record<number, Result<FollowingFans>>; fetchStates: FetchRow[]; fans: World["fans"]; explore: "light" | "normal" | "wide"; runsInHour: number; cursor: PassCursor | null; passClaim: "ok" | "other-tab"; followedBands: number[]; bandAnswers: Record<number, Result<BandDetails>>; bands: Record<number, BandRecord | null>; bandsStale: boolean; bandCallsToday: number; neighbourBands: Array<{ bandId: number; weight: number }>; owned: string[]; wished: string[] }> = {}) {
  const stored: Record<string, number[]> = { ...(over.collectors ?? {}) };
  const w: World = { calls: [], writes: [], bandsPut: [], tombstones: [], bandCalls: 0, cursor: { phase: "buyers", engaged: [], followedDone: [], takenPerItem: {}, startedAt: NOW, lastTickAt: NOW, ownAt: NOW, ...(over.cursor ?? {}) }, fetchStates: over.fetchStates ?? [], fans: over.fans ?? [], runs: over.runsInHour ?? 0, sleeps: [], rate: [], failures: [], queued: [] };
  const deps: PassDeps = {
    fanId: 9, holder: "h", isVisible: () => true, now: () => NOW, sleep: async (ms) => { w.sleeps.push(ms); },
    explore: () => over.explore ?? "normal",
    collection: async () => ({ fanId: 9, owned: over.owned ?? ["aA", "aB"], wishlisted: over.wished ?? ["aW"], following: [7], purchasedAt: { aA: NOW - 1 * DAY, aB: NOW - 5 * DAY }, bandIds: { aB: 55 } }),
    collectors: {
      getMany: async (keys) => new Map(keys.filter((k) => stored[k]).map((k) => [k, { fanIds: stored[k]!, total: stored[k]!.length, complete: true, writtenAt: NOW, lastUsedAt: NOW }])),
      fetch: async (key, bandId) => { w.calls.push(`buyers:${key}${bandId !== undefined ? `@${bandId}` : ""}`); const ids = ({ aB: [3, 4], aW: [4, 5], aE: [6] } as Record<string, number[]>)[key] ?? []; stored[key] = ids; return ok(col(ids)); },
    },
    slugOf: (id) => (id === 3 ? "three" : undefined),
    fetchFanPage: async (fanId, cursor) => { w.calls.push(cursor ? `page:${fanId}@${cursor}` : `page:${fanId}`); return over.pages?.[fanId] ?? ok(page(fanId, [`a${fanId}00`, `a${fanId}01`])); },
    fetchFollowingFans: async (fanId) => { w.calls.push(`following:${fanId}`); return over.following?.[fanId] ?? ok({ fans: [], more: false, token: null }); },
    graph: {
      fetchStates: async () => w.fetchStates,
      fans: async () => w.fans,
      neighbourBands: async () => over.neighbourBands ?? [],
      write: async (m) => { w.writes.push(m); for (const f of m.fans ?? []) { w.fetchStates = w.fetchStates.filter((s) => s.fanId !== f.fanId).concat({ fanId: f.fanId, fetchedAt: f.fetchedAt, state: "ok" }); w.fans = w.fans.filter((x) => x.fanId !== f.fanId).concat({ fanId: f.fanId, shared: f.shared, fetchedAt: f.fetchedAt, source: f.source }); } if (m.fetch) w.fetchStates = w.fetchStates.filter((s) => s.fanId !== m.fetch!.fanId).concat(m.fetch); },
    },
    cursor: { read: async () => w.cursor, write: async (c) => { w.cursor = c; } },
    scheduler: { claim: async () => true, release: async () => undefined, runsInHour: async () => w.runs, recordRun: async () => { w.runs++; }, bandCallsToday: async () => over.bandCallsToday ?? 0, recordBandCall: async () => { w.bandCalls++; }, recordFailure: async (f) => { w.failures.push(f); }, nextRunAt: async () => 0, queued: async () => w.queued.shift() ?? 0 },
    pass: { claim: async () => over.passClaim ?? "ok", heartbeat: async () => undefined, release: async () => undefined },
    onRateLimit: async (ev) => { w.rate.push(ev); },
    report: vi.fn(),
    // 010: the band phase. Every band reads fresh unless the test says otherwise, so 009's sequences hold.
    followedBands: () => over.followedBands ?? [],
    fetchBand: async (bandId) => { w.calls.push(`band:${bandId}`); const r = over.bandAnswers?.[bandId]; return r ?? ok({ id: bandId, name: `Band ${bandId}`, kind: "artist", dropped: 0, releases: [{ key: `a${bandId}9`, type: "a", title: `T${bandId}`, artist: `Band ${bandId}`, artId: 1, bandId, releasedAt: NOW - DAY }] }); },
    bands: {
      all: async () => { const m = new Map<number, BandRecord>(); for (const [k, v] of Object.entries(over.bands ?? {})) if (v) m.set(Number(k), v); if (!over.bandsStale) for (const b of [4, 1, 2, 3, 5, 6, 11, 55, 66, 77, 80, 90]) if (!m.has(b) && !(over.bands && b in over.bands)) m.set(b, { id: b, checkedAt: NOW, newestAt: NOW - DAY, name: "x", kind: "artist", releases: [] }); return m; },
      put: async (b) => { w.bandsPut.push(b.id); },
      tombstone: async (bandId) => { w.tombstones.push(bandId); },
    },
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
    // 012: the hop keeps the close fan's follow ids (one call of a hundred) and asks no followed fan's page.
    const wide = world({ explore: "wide", collectors: { aA: [3], aB: [3], aW: [] }, following: { 3: ok({ fans: [{ fanId: 50, slug: "fifty", imageId: 0 }, { fanId: 51, slug: "fifty-one", imageId: 0 }, { fanId: 9, slug: "me", imageId: 0 }], more: false, token: null }) }, pages: { 3: ok(page(3, [])) } });
    await runPass(wide.deps);
    expect(wide.w.calls).toEqual(["page:3", "following:3"]);
    const follows = wide.w.writes.find((m) => (m as { follows?: unknown }).follows) as { follows: Array<{ fanId: number; ids: number[] }> };
    expect(follows.follows).toEqual([{ fanId: 3, ids: [50, 51, 9], fetchedAt: NOW }]);
    expect(wide.w.cursor?.followedDone).toEqual([3]);
  });
  it("012: the person's own collection is read in pages of a hundred before anything else, its items written with their album, label and genre, and not again within a week", async () => {
    const own = (token: string | null, more: boolean, keys: string[]): FanPage => ({ ...page(9, keys), items: keys.map((key) => ({ key, type: "t" as const, id: Number(key.slice(1)), bandId: 1, artId: 2, title: key, artist: "x", supporters: 3, month: 202609, albumId: 77, labelId: 5, labelName: "L", genreId: 10 })), more, token });
    const { w, deps } = world({ cursor: { ownAt: NOW - 8 * DAY } as PassCursor, collectors: { aA: [], aB: [], aW: [] } });
    deps.fetchFanPage = async (fanId, cursor) => { w.calls.push(cursor ? `page:${fanId}@${cursor}` : `page:${fanId}`); return fanId === 9 ? ok(cursor ? own(null, false, ["t2"]) : own("next", true, ["t1"])) : ok(page(fanId, [])); };
    await runPass(deps);
    expect(w.calls.slice(0, 2)).toEqual(["page:9", "page:9@next"]);
    const items = w.writes.flatMap((m) => (m as { items?: Array<Record<string, unknown>> }).items ?? []);
    expect(items.find((i) => i.key === "t1")).toMatchObject({ albumId: 77, labelId: 5, labelName: "L", genreId: 10, own: true });
    expect(w.writes.some((m) => ((m as { fans?: Array<{ fanId: number }> }).fans ?? []).some((f) => f.fanId === 9))).toBe(false);
    expect(w.cursor?.ownAt).toBe(NOW);
    w.calls.length = 0;
    await runPass(deps);
    expect(w.calls.some((c) => c.startsWith("page:9"))).toBe(false);
  });
  it("012: an own-collection page that says more without a cursor is a failure, not the end: the read is due again next run", async () => {
    const { w, deps } = world({ cursor: { ownAt: NOW - 8 * DAY } as PassCursor, collectors: { aA: [], aB: [], aW: [] } });
    deps.fetchFanPage = async (fanId) => { w.calls.push(`page:${fanId}`); return ok({ ...page(fanId, ["t1"]), more: true, token: null }); };
    await runPass(deps);
    expect(w.calls.filter((c) => c === "page:9").length).toBe(1);
    expect(w.cursor?.ownAt).toBe(NOW - 8 * DAY);
  });
  it("012: one page call in five goes to a buyer the per-item limit left out, read as an exploration fan, while they are under the level's share", async () => {
    const many = Array.from({ length: 30 }, (_, i) => 10 + i);
    const { w, deps } = world({ collectors: { aA: many, aB: [], aW: [] } });
    await runPass(deps);
    const pages = w.calls.filter((c) => c.startsWith("page:"));
    const sources = w.writes.flatMap((m) => (m as { fans?: Array<{ fanId: number; source: string }> }).fans ?? []);
    // Normal takes fifteen per item; the other fifteen are the exploration pool, one after every four.
    expect(pages.length).toBe(15 + 3);
    expect(sources.filter((f) => f.source === "explore").length).toBe(3);
    expect(sources.map((f) => f.source).slice(0, 5)).toEqual(["buyers", "buyers", "buyers", "buyers", "explore"]);
    const full = world({ collectors: { aA: many, aB: [], aW: [] }, fans: Array.from({ length: 1_000 }, (_, i) => ({ fanId: 5_000 + i, shared: 1, fetchedAt: NOW, source: "explore" as const })) });
    await runPass(full.deps);
    expect(full.w.writes.flatMap((m) => (m as { fans?: Array<{ source: string }> }).fans ?? []).some((f) => f.source === "explore")).toBe(false);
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

describe("010: the band phase", () => {
  const bandWorld = (over: Parameters<typeof world>[0] = {}) => world({ collectors: { aA: [3], aB: [], aW: [] }, pages: { 3: ok(page(3, [])) }, bandsStale: true, ...over });
  it("P1: at the daily cap no band is asked and the pass says so", async () => {
    const { w, deps } = bandWorld({ bandCallsToday: 300 });
    const r = await runPass(deps);
    expect(w.calls.filter((c) => c.startsWith("band:"))).toEqual([]);
    expect(r.bandsCapped).toBe(true);
  });
  it("P2: one own band in four during the buyers phase, unfollowed before followed, neighbours after the fan pages most-neighbouring first; fresh and tombstoned bands skipped; bandsDone in the cursor", async () => {
    // Seeds: aA (band 11), aB (band 55, followed), aW (band 77). Neighbours 90 (weight 2) and 80 (weight 5). Band 11 fresh, 90 tombstoned.
    const { w, deps } = bandWorld({ owned: ["aA", "aB", "aC", "aD"], collectors: { aA: [3], aC: [], aD: [] }, followedBands: [55], neighbourBands: [{ bandId: 90, weight: 2 }, { bandId: 80, weight: 5 }], bands: { 11: { id: 11, checkedAt: NOW, newestAt: NOW - DAY, name: "x", kind: "artist", releases: [] }, 90: { id: 90, checkedAt: NOW, newestAt: null, name: "", kind: "unknown", gone: true, releases: [] } } });
    deps.collection = async () => ({ fanId: 9, owned: ["aA", "aB", "aC", "aD"], wishlisted: ["aW"], following: [], purchasedAt: {}, bandIds: { aA: 11, aB: 55, aC: 66, aD: 66, aW: 77 } });
    await runPass(deps);
    const bands = w.calls.filter((c) => c.startsWith("band:"));
    expect(bands).toEqual(["band:66", "band:77", "band:80", "band:55"]);
    const firstBand = w.calls.indexOf("band:66");
    expect(firstBand).toBeGreaterThan(0); expect(firstBand).toBeLessThan(4);
    expect(w.bandsPut).toEqual([66, 77, 80, 55]);
    expect(w.cursor?.bandsDone).toEqual([66, 77, 80, 55]);
    expect(w.bandCalls).toBe(4);
  });
  it("P4: a finished cycle asks the stale bands again from the refresh phase, and a refresh run starts its own done list (host-page review 2026-09-15: the ladder ran once)", async () => {
    const { w, deps } = bandWorld({ owned: ["aA"], collectors: { aA: [3] }, cursor: { phase: "refresh", engaged: [], followedDone: [], bandsDone: [], takenPerItem: {}, startedAt: NOW - DAY, lastTickAt: NOW - DAY } });
    deps.collection = async () => ({ fanId: 9, owned: ["aA"], wishlisted: [], following: [], purchasedAt: {}, bandIds: { aA: 11 } });
    const r = await runPass(deps);
    expect(w.calls.filter((c) => c.startsWith("band:"))).toEqual(["band:11"]);
    expect(r.stopped).toBe("done");
    expect(w.cursor?.phase).toBe("refresh"); expect(w.cursor?.bandsDone).toEqual([11]); // this run's list; the next refresh run starts its own
  });
  it("P3: three band shape failures in a row stop the pass as changed while fan pages keep succeeding; a 404 tombstones and never counts", async () => {
    const shape = { ok: false as const, failure: { kind: "shape" as const } };
    const { w, deps } = bandWorld({ owned: ["aA", "aB", "aC", "aD", "aE2", "aF"], collectors: { aA: [3], aB: [], aC: [], aD: [], aE2: [], aF: [] }, bandAnswers: { 1: shape, 2: shape, 3: shape, 4: { ok: false, failure: { kind: "http", status: 404 } } } });
    deps.collection = async () => ({ fanId: 9, owned: ["aA", "aB", "aC", "aD", "aE2", "aF"], wishlisted: [], following: [], purchasedAt: {}, bandIds: { aA: 4, aB: 1, aC: 2, aD: 3, aE2: 5, aF: 6 } });
    const r = await runPass(deps);
    expect(w.tombstones).toEqual([4]);
    expect(r.stopped).toBe("changed");
    expect(w.calls.filter((c) => c.startsWith("band:"))).toEqual(["band:4", "band:1", "band:2", "band:3"]);
  });
  it("P4: a band's releases join the graph's items with source band, no supporters, the artist from the adapter", async () => {
    const { w, deps } = bandWorld({ owned: ["aA", "aB"] });
    deps.collection = async () => ({ fanId: 9, owned: ["aA", "aB"], wishlisted: [], following: [], purchasedAt: {}, bandIds: { aA: 11, aB: 55 } });
    await runPass(deps);
    const write = w.writes.find((m) => (m as { items?: Array<{ source?: string }> }).items?.some((i) => i.source === "band")) as { items: Array<{ key: string; bandId: number; supporters: number; artist: string; source?: string }> };
    expect(write).toBeTruthy();
    expect(write.items[0]).toMatchObject({ key: "a119", bandId: 11, supporters: 0, artist: "Band 11", source: "band" });
  });
});
});
