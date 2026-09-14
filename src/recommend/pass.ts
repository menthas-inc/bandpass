// The collection pass (009): walk-shaped like Rebuild and the following pass, never queue tasks.
// One request at a time, five seconds apart, only from a visible tab, under the shared budget less
// the on-screen reserve, one pass across tabs, resumable from its cursor. Phases: buyer lists for
// the seeds (owned then wished, most recent purchase first, plus what the person engaged with),
// first pages of the seeds' buyers ranked by shared items under the level's limits, one hop of
// followed fans for close fans, then the thirty-day refresh. Every Bandcamp call goes through the
// adapters handed in; every graph write goes through the worker (a content script cannot see our
// IndexedDB). Ids only in anything it keeps or reports (BP-6).
import type { ExploreLevel } from "../scheduler/config";
import { SCHEDULER } from "../scheduler/config";
import type { Collection } from "../host/collection";
import type { CollectorsEntry } from "../feed/collectorsStore";
import type { Collectors } from "../host/supporters";
import type { FanPage, FollowingFans } from "../host/fan";
import type { Failure, Result } from "../host/http";
import type { FetchRow } from "./graphStore";
import type { FeedToWorker } from "../messages";

export interface PassCursor { phase: "buyers" | "fans" | "followed" | "refresh"; engaged: string[]; followedDone: number[]; takenPerItem: Record<string, number>; startedAt: number; lastTickAt: number }
export interface RateLimitEvent { at: number; kind: "429" | "network" | "changed"; runsInHour: number; intervalMs: number; pass: "recommend" | "following" }
export interface PassProgress { phase: PassCursor["phase"]; calls: number; fans: number; /** The buyer-list phase: seeds with a list, of all seeds and engaged items. */ buyers?: { done: number; of: number } }
export type GraphWrite = Omit<Extract<FeedToWorker, { type: "graphWrite" }>, "type">;
export interface PassDeps {
  fanId: number; holder: string; signal?: AbortSignal;
  isVisible(): boolean; now(): number; sleep?(ms: number): Promise<void>;
  explore(): ExploreLevel;
  collection(): Promise<Collection | null>;
  collectors: { /** Every stored list for the keys, in one read; the pass keeps the map for the run. */ getMany(keys: string[]): Promise<Map<string, CollectorsEntry>>; /** Fetches and stores one page of buyers, keeping the item's band with it when known. */ fetch(key: string, bandId?: number): Promise<Result<Collectors>> };
  /** A fan's page slug when the session has seen it (the thumbs directory); undefined otherwise. */
  slugOf(fanId: number): string | undefined;
  fetchFanPage(fanId: number): Promise<Result<FanPage>>;
  fetchFollowingFans(fanId: number, count: number): Promise<Result<FollowingFans>>;
  graph: { fetchStates(): Promise<FetchRow[]>; fans(): Promise<Array<{ fanId: number; shared: number; fetchedAt: number; source: "buyers" | "followed" }>>; write(m: GraphWrite): Promise<void> };
  cursor: { read(): Promise<PassCursor | null>; write(c: PassCursor): Promise<void> };
  scheduler: { claim(): Promise<boolean>; release(): Promise<void>; runsInHour(): Promise<number>; recordRun(): Promise<void>; recordFailure(f: Failure): Promise<void>; nextRunAt(): Promise<number>; /** Tasks waiting in the shared queue: on-screen work goes first (AC-2). */ queued(): Promise<number> };
  pass: { claim(): Promise<"ok" | "other-tab">; /** False when another tab holds the record now: this walk stops. */ heartbeat(progress?: PassProgress): Promise<boolean | void>; release(): Promise<void> };
  onRateLimit(ev: RateLimitEvent): Promise<void>;
  report(p: PassProgress): void;
}
export type PassStop = "done" | "cancelled" | "budget" | "changed" | "other-tab" | "rate-limited" | "network" | "off";
export interface PassResult { stopped: PassStop; calls: number }

type Unit = { kind: "buyers"; key: string } | { kind: "page"; fanId: number; slug?: string; source: "buyers" | "followed"; via?: string } | { kind: "following"; fanId: number };

const freshCursor = (now: number): PassCursor => ({ phase: "buyers", engaged: [], followedDone: [], takenPerItem: {}, startedAt: now, lastTickAt: now });
const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function runPass(d: PassDeps): Promise<PassResult> {
  const sleep = d.sleep ?? defaultSleep;
  const level = SCHEDULER.recommendExplore[d.explore()];
  if ((await d.pass.claim()) === "other-tab") return { stopped: "other-tab", calls: 0 };
  let calls = 0;
  const finish = async (stopped: PassStop): Promise<PassResult> => { await d.pass.release().catch(() => undefined); return { stopped, calls }; };
  const cursor = (await d.cursor.read()) ?? freshCursor(d.now());
  const c = await d.collection();
  if (!c) return finish("off");

  // Seeds: owned by purchase time (newest first), then the wishlist.
  const owned = c.owned.slice().sort((a, b) => (c.purchasedAt[b] ?? 0) - (c.purchasedAt[a] ?? 0));
  const seeds = [...owned, ...c.wishlisted.filter((k) => !owned.includes(k))];
  const seedSet = new Set(seeds);
  // What the person engaged with on the feed: its buyer lists are fetched and its buyers join the frontier, though it is no seed for the model.
  const engaged = cursor.engaged.filter((k) => !seedSet.has(k));
  const done = new Set<number>();
  let frontier: Unit[] | null = null;
  const followedQueue: Array<{ fanId: number; slug?: string }> = [];
  /** Photo ids seen in the run's lists, for the fan rows written later (2026-09-10 night). */
  const images = new Map<number, number>();
  const noteImages = async (fans: Array<{ fanId: number; imageId?: number }>) => { const seen = fans.filter((f) => f.imageId).slice(0, 500); for (const f of seen) images.set(f.fanId, f.imageId!); if (seen.length) await d.graph.write({ fanImages: seen.map((f) => ({ fanId: f.fanId, imageId: f.imageId! })) }); };
  let consecutiveShape = 0;
  /** Fan pages refused (a 4xx, or an error envelope with nothing parsed) in a row: three stop the pass as "changed" rather than burn the frontier as no-data (host-page review 2026-09-10 night). */
  let consecutiveRefused = 0;
  let lastFans = 0;

  /** A page's window: ninety days for a private or moved answer, seven for a close fan (tweak 2026-09-14), thirty otherwise. */
  const freshMs = (state: FetchRow["state"] | undefined, shared: number): number => state === "nodata" ? SCHEDULER.fanNoDataMs : shared >= SCHEDULER.fanCloseShared ? SCHEDULER.fanCloseFreshMs : SCHEDULER.fanFreshMs;
  const fresh = (states: Map<number, FetchRow>, id: number, shared = 0): boolean => {
    const s = states.get(id); if (!s) return false;
    return d.now() - s.fetchedAt < freshMs(s.state, shared);
  };
  /** Shared items of a fan with the seeds: buyer-list memberships plus a page's items. */
  const sharedWith = (lists: Map<string, number[]>, fanId: number, pageKeys: string[]): number => {
    const keys = new Set<string>();
    for (const [key, ids] of lists) if (ids.includes(fanId)) keys.add(key);
    for (const k of pageKeys) if (seedSet.has(k)) keys.add(k);
    return keys.size;
  };
  // The buyer lists of the seeds and the engaged items, read once per run and refreshed after each list lands.
  let lists = new Map<string, number[]>();
  const reloadLists = async (): Promise<void> => { lists = new Map([...(await d.collectors.getMany([...seeds, ...engaged]))].map(([k, e]) => [k, e.fanIds])); };
  await reloadLists();
  const seedLists = async (keys: string[] = seeds): Promise<Map<string, number[]>> => new Map([...lists].filter(([k]) => keys.includes(k)));
  /** The ranked frontier for the fans phase, built once per run. */
  const buildFrontier = async (): Promise<Unit[]> => {
    const lists = await seedLists([...seeds, ...engaged]);
    const states = new Map((await d.graph.fetchStates()).map((s) => [s.fanId, s]));
    const stored = await d.graph.fans();
    const shared = new Map<number, number>();
    for (const [key, ids] of lists) for (const id of ids) if (id !== d.fanId) shared.set(id, (shared.get(id) ?? 0) + (seedSet.has(key) ? 1 : 0));
    const chosen = new Map<number, Unit>();
    for (const [key, ids] of lists) {
      let room = level.perItem - (cursor.takenPerItem[key] ?? 0);
      const ranked = ids.filter((id) => id !== d.fanId && !fresh(states, id, shared.get(id) ?? 0) && !done.has(id)).sort((a, b) => (shared.get(b) ?? 0) - (shared.get(a) ?? 0) || (states.has(a) ? 1 : 0) - (states.has(b) ? 1 : 0) || a - b);
      for (const id of ranked) { if (room <= 0) break; if (chosen.has(id)) continue; chosen.set(id, { kind: "page", fanId: id, ...(d.slugOf(id) ? { slug: d.slugOf(id) } : {}), source: "buyers", via: key }); room--; }
    }
    let units = [...chosen.values()].sort((a, b) => { const x = a as { fanId: number }, y = b as { fanId: number }; return (shared.get(y.fanId) ?? 0) - (shared.get(x.fanId) ?? 0) || (states.has(x.fanId) ? 1 : 0) - (states.has(y.fanId) ? 1 : 0) || x.fanId - y.fanId; });
    // Past the cap, only a candidate sharing more than the least-shared fan kept is worth a call.
    if (stored.length >= level.fanCap) { const min = Math.min(...stored.map((f) => f.shared)); units = units.filter((u) => (shared.get((u as { fanId: number }).fanId) ?? 0) > min); }
    return units;
  };
  // The buyer-list phase is long (one call per owned item), so a fan page is read after every three lists once the
  // frontier has candidates: releases from outside the feed reach the model within minutes, not hours (2026-09-10 evening).
  let listsSinceFrontier = 0;
  const plan = async (): Promise<Unit | null> => {
    if (cursor.phase === "buyers") {
      const next = [...engaged, ...seeds].find((key) => !lists.has(key));
      if (next !== undefined) {
        if (calls % 4 === 3) {
          if (!frontier || listsSinceFrontier >= 12) { frontier = await buildFrontier(); listsSinceFrontier = 0; }
          while (frontier.length) { const u = frontier.shift()!; if (u.kind === "page" && done.has(u.fanId)) continue; return u; }
        }
        return { kind: "buyers", key: next };
      }
      cursor.phase = "fans"; frontier = null;
    }
    if (cursor.phase === "fans") {
      frontier ??= await buildFrontier();
      while (frontier.length) { const u = frontier.shift()!; if (u.kind === "page" && done.has(u.fanId)) continue; return u; }
      if (followedQueue.length) { const f = followedQueue.shift()!; if (!done.has(f.fanId)) return { kind: "page", fanId: f.fanId, ...(f.slug ? { slug: f.slug } : {}), source: "followed" }; }
      cursor.phase = "followed";
    }
    if (cursor.phase === "followed") {
      if (level.followed > 0) {
        const states = new Map((await d.graph.fetchStates()).map((s) => [s.fanId, s]));
        const close = (await d.graph.fans()).filter((f) => f.source === "buyers" && f.shared >= level.close && !cursor.followedDone.includes(f.fanId)).sort((a, b) => b.shared - a.shared || a.fanId - b.fanId);
        if (close.length) return { kind: "following", fanId: close[0]!.fanId };
        while (followedQueue.length) { const f = followedQueue.shift()!; if (!done.has(f.fanId) && !fresh(states, f.fanId)) return { kind: "page", fanId: f.fanId, ...(f.slug ? { slug: f.slug } : {}), source: "followed" }; }
      }
      cursor.phase = "refresh";
    }
    if (cursor.phase === "refresh") {
      const stale = (await d.graph.fans()).filter((f) => !done.has(f.fanId) && d.now() - f.fetchedAt >= freshMs("ok", f.shared)).sort((a, b) => a.fetchedAt - b.fetchedAt);
      if (stale.length) return { kind: "page", fanId: stale[0]!.fanId, ...(d.slugOf(stale[0]!.fanId) ? { slug: d.slugOf(stale[0]!.fanId) } : {}), source: stale[0]!.source };
    }
    return null;
  };
  const shapeFailed = async (): Promise<PassStop | null> => {
    consecutiveShape++;
    if (consecutiveShape < 3) return null;
    await d.onRateLimit({ at: d.now(), kind: "changed", runsInHour: await d.scheduler.runsInHour(), intervalMs: SCHEDULER.recommendIntervalMs, pass: "recommend" });
    return "changed";
  };

  for (;;) {
    if (d.signal?.aborted) return finish("cancelled");
    const unit = await plan();
    if (!unit) { cursor.phase = "refresh"; await d.cursor.write({ ...cursor, lastTickAt: d.now() }); return finish("done"); }
    // Pace: the hour's ceiling, a visible tab, the shared lease, the interval.
    if ((await d.scheduler.runsInHour()) >= SCHEDULER.hourlyBudget - SCHEDULER.passReserve) return finish("budget");
    const at = await d.scheduler.nextRunAt(); if (at > d.now()) await sleep(at - d.now());
    while (!d.isVisible()) { if (d.signal?.aborted) return finish("cancelled"); await sleep(1_000); }
    while ((await d.scheduler.queued()) > 0) { if (d.signal?.aborted) return finish("cancelled"); await sleep(2_000); }
    // The interval is slept before the lease is taken, never while holding it: a person's play preempts the lease and must not wait behind the pass.
    if (calls > 0) await sleep(SCHEDULER.recommendIntervalMs);
    if (d.signal?.aborted) return finish("cancelled");
    for (let i = 0; !(await d.scheduler.claim()); i++) { if (d.signal?.aborted || i > 60) return finish("cancelled"); await sleep(SCHEDULER.leaseMs / 3); }
    if ((await d.pass.heartbeat({ phase: cursor.phase, calls, fans: lastFans, buyers: { done: lists.size, of: seeds.length + engaged.length } })) === false) return finish("other-tab");
    let failure: Failure | null = null;
    try {
      calls++;
      if (unit.kind === "buyers") {
        const r = await d.collectors.fetch(unit.key, c.bandIds?.[unit.key]);
        await d.scheduler.recordRun();
        if (!r.ok) failure = r.failure; else { consecutiveShape = 0; cursor.engaged = cursor.engaged.filter((k) => k !== unit.key); await noteImages((r.value.fans ?? []).map((f) => ({ fanId: f.id, imageId: f.imageId }))); await reloadLists(); listsSinceFrontier++; }
      } else if (unit.kind === "following") {
        const r = await d.fetchFollowingFans(unit.fanId, level.followed);
        await d.scheduler.recordRun();
        cursor.followedDone.push(unit.fanId);
        if (!r.ok) failure = r.failure; else { consecutiveShape = 0; followedQueue.push(...r.value.fans.filter((f) => f.fanId !== d.fanId)); await noteImages(r.value.fans); }
      } else {
        const r = await d.fetchFanPage(unit.fanId);
        await d.scheduler.recordRun();
        done.add(unit.fanId);
        if (unit.via) cursor.takenPerItem[unit.via] = (cursor.takenPerItem[unit.via] ?? 0) + 1;
        if (!r.ok) failure = r.failure;
        else if (r.value.private && r.value.dropped === 0) {
          // An error envelope, not a private page: no record for the fan (a fixed adapter asks again); three in a row and the pass stops.
          consecutiveShape = 0; consecutiveRefused++;
          if (consecutiveRefused >= 3) { await d.onRateLimit({ at: d.now(), kind: "changed", runsInHour: await d.scheduler.runsInHour(), intervalMs: SCHEDULER.recommendIntervalMs, pass: "recommend" }); return finish("changed"); }
        }
        else if (r.value.private) { consecutiveShape = 0; consecutiveRefused = 0; await d.graph.write({ fetch: { fanId: unit.fanId, fetchedAt: d.now(), state: "nodata" } }); }
        else {
          consecutiveShape = 0; consecutiveRefused = 0;
          const lists = await seedLists();
          const shared = sharedWith(lists, unit.fanId, r.value.items.map((i) => i.key));
          const now = d.now();
          await d.graph.write({
            fans: [{ fanId: unit.fanId, ...(unit.slug ? { slug: unit.slug } : {}), ...(images.get(unit.fanId) ? { imageId: images.get(unit.fanId)! } : {}), fetchedAt: now, items: r.value.items.map((i) => ({ key: i.key, month: i.month })), shared, source: unit.source }],
            items: r.value.items.map((i) => ({ key: i.key, type: i.type, id: i.id, bandId: i.bandId, artId: i.artId, title: i.title, artist: i.artist, supporters: i.supporters, seenAt: now })),
            fanCap: level.fanCap,
          });
        }
      }
    } finally { await d.scheduler.release(); }
    await d.cursor.write({ ...cursor, lastTickAt: d.now() });
    lastFans = (await d.graph.fans()).length;
    d.report({ phase: cursor.phase, calls, fans: lastFans, buyers: { done: lists.size, of: seeds.length + engaged.length } });
    if (failure) {
      // A moved shape is the adapter's problem, not the fan's: no no-data record (a fixed adapter asks again), three in a row stop the pass.
      if (failure.kind === "shape") { const stop = await shapeFailed(); if (stop) return finish(stop); continue; }
      await d.scheduler.recordFailure(failure);
      if (failure.kind === "http" && unit.kind === "page") { consecutiveRefused++; if (consecutiveRefused >= 3) { await d.onRateLimit({ at: d.now(), kind: "changed", runsInHour: await d.scheduler.runsInHour(), intervalMs: SCHEDULER.recommendIntervalMs, pass: "recommend" }); return finish("changed"); } }
      if (failure.kind === "rate-limited") { await d.onRateLimit({ at: d.now(), kind: "429", runsInHour: await d.scheduler.runsInHour(), intervalMs: SCHEDULER.recommendIntervalMs, pass: "recommend" }); return finish("rate-limited"); }
      if (failure.kind === "network") { await d.onRateLimit({ at: d.now(), kind: "network", runsInHour: await d.scheduler.runsInHour(), intervalMs: SCHEDULER.recommendIntervalMs, pass: "recommend" }); return finish("network"); }
      continue;
    }
  }
}
