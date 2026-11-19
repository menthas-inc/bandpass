// The pass driver (009): runs the collection pass in this tab whenever Collect, background work
// and Bandpass are all on, waits after each stop for as long as the stop deserves, and cancels
// the moment a switch goes off. Any apex bandcamp.com tab may hold it; the pass record in storage
// keeps it to one tab at a time. Wires the real adapters, stores and scheduler into the pass.
import { fetchBandDetails } from "../host/band";
import { allBandRecords, storeBand, tombstoneBand } from "./bandStore";
import { readCollection } from "../feed/collectionCache";
import { getCollectorsMany, putCollectorsPage } from "../feed/collectorsStore";
import { rememberFans, slugOf } from "../feed/fanDirectory";
import { fetchFanPage, fetchFollowingFans } from "../host/fan";
import { fetchCollectors } from "../host/supporters";
import { claimLease, releaseLease } from "../scheduler/lease";
import { nextRunAt, recordFailure, recordRun, bandCallsToday, recordBandCall } from "../scheduler/queue";
import { readState, updateState } from "../scheduler/store";
import { SCHEDULER } from "../scheduler/config";
import { getSettings, onSettingsChanged, type Settings } from "../storage/settings";
import { GraphClient } from "./client";
import { runPass, type PassDeps, type PassProgress, type PassResult, type PassStop } from "./pass";
import { claimPass, heartbeatPass, readCursor, recordRateLimit, releasePass, writeCursor, writeDriverState } from "./stores";

const HOUR = 3_600_000;
function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] collect: ${message}`); }

/** How long to wait after a stop before the next run; null ends the loop until the next page load. */
export function waitAfter(stop: PassStop): number | null {
  switch (stop) {
    case "budget": case "rate-limited": return HOUR;
    case "network": return 10 * 60_000;
    case "other-tab": return 60_000;
    case "done": return 30 * 60_000;
    case "off": return 10 * 60_000;
    default: return null;
  }
}

export interface CollectOptions {
  fanId: number; holder: string;
  /** The pass itself; the default wires the real adapters. Tests hand in a fake. */
  run?: (o: { signal: AbortSignal; report(p: PassProgress): void }) => Promise<PassResult>;
  onProgress?(p: PassProgress | null): void;
  client?: GraphClient;
  isVisible?(): boolean;
  /** 010: the bands the person follows as the page knows them; their own bands not followed are asked first. */
  followedBands?(): number[];
}
export interface CollectHandle { stop(): void; running(): boolean }

/** The real dependencies of the pass for this tab. */
export function buildPassDeps(o: { fanId: number; holder: string; signal: AbortSignal; client: GraphClient; isVisible?(): boolean; report(p: PassProgress): void; /** 010: the bands the person follows as the page knows them (the feed page's partial map); their own bands not followed are asked first. */ followedBands?(): number[] }): PassDeps {
  let bandPuts = 0;
  const now = () => Date.now();
  return {
    fanId: o.fanId, holder: o.holder, signal: o.signal,
    isVisible: o.isVisible ?? (() => document.visibilityState === "visible"), now,
    explore: () => cachedSettings?.recommendExplore ?? "normal",
    // The stored summary only: the feed's own load keeps it fresh, and the pass never fetches outside the scheduler.
    collection: () => readCollection(o.fanId, now()),
    collectors: {
      getMany: (keys) => getCollectorsMany(keys),
      fetch: async (key, bandId) => {
        const type = key[0] as "a" | "t"; const id = Number(key.slice(1));
        const r = await fetchCollectors(type, id, { pageCap: 1 });
        if (r.ok) { rememberFans(r.value.fans ?? []); await putCollectorsPage(key, r.value, now(), bandId); }
        return r;
      },
    },
    slugOf,
    fetchFanPage: (fanId, cursor) => fetchFanPage(fanId, cursor ?? null, { count: SCHEDULER.fanPageCount }),
    fetchFollowingFans: (fanId, count) => fetchFollowingFans(fanId, null, count),
    graph: {
      fetchStates: async () => (await o.client.read("fetchStates"))?.fetchStates ?? [],
      fans: async () => (await o.client.read("fans"))?.fans ?? [],
      neighbourBands: async () => (await o.client.read("bands"))?.bands ?? [],
      write: (m) => o.client.write(m),
    },
    followedBands: () => o.followedBands?.() ?? [],
    fetchBand: (bandId) => fetchBandDetails(bandId, now()),
    // The sweep reads the whole band store: every twenty-fifth put, not every one (host-page review 2026-09-15); a run's first put sweeps.
    bands: { all: () => allBandRecords(now()), put: (b) => storeBand(b, now(), { sweep: bandPuts++ % 25 === 0 }), tombstone: (id) => tombstoneBand(id, now()) },
    cursor: { read: () => readCursor(o.fanId), write: (c) => writeCursor(o.fanId, c) },
    scheduler: {
      claim: () => claimLease(o.holder, now()),
      release: () => releaseLease(o.holder),
      runsInHour: async () => { const s = await readState(); const t = now(); return s.runs.filter((r) => t - r < HOUR).length; },
      recordRun: async () => { await updateState((s) => recordRun(s, now())); },
      bandCallsToday: async () => bandCallsToday(await readState(), now()),
      recordBandCall: async () => { await updateState((s) => recordBandCall(s, now())); },
      recordFailure: async (f) => { await updateState((s) => recordFailure(s, "recommend", now(), f)); },
      nextRunAt: async () => nextRunAt(await readState(), now()),
      queued: async () => (await readState()).queue.length,
    },
    pass: { claim: () => claimPass({ holder: o.holder, fanId: o.fanId, kind: "recommend" }, now()), heartbeat: (p) => heartbeatPass(o.holder, now(), p), release: () => releasePass(o.holder) },
    onRateLimit: (ev) => recordRateLimit(ev),
    report: o.report,
  };
}

let cachedSettings: Settings | null = null;
// The latest progress of this tab's pass, for the rail row (memory only).
let latest: PassProgress | null = null;
const progressCbs = new Set<() => void>();
export function collectProgress(): PassProgress | null { return latest; }
export function onCollectProgress(cb: () => void): () => void { progressCbs.add(cb); return () => { progressCbs.delete(cb); }; }
function setProgress(p: PassProgress | null): void { latest = p; for (const cb of progressCbs) { try { cb(); } catch { /* theirs */ } } }

export function startCollecting(o: CollectOptions): CollectHandle {
  const client = o.client ?? new GraphClient();
  let ctl: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  let wanted = false;
  const run = o.run ?? ((r) => runPass(buildPassDeps({ fanId: o.fanId, holder: o.holder, signal: r.signal, client, ...(o.isVisible ? { isVisible: o.isVisible } : {}), ...(o.followedBands ? { followedBands: o.followedBands } : {}), report: r.report })));

  const clearTimer = () => { if (timer) { clearTimeout(timer); timer = null; } };
  const loop = async (): Promise<void> => {
    if (stopped || !wanted || ctl) return;
    const c = new AbortController(); ctl = c;
    void writeDriverState({ state: "running", at: Date.now() });
    let result: PassResult;
    try { result = await run({ signal: c.signal, report: (p) => { setProgress(p); o.onProgress?.(p); } }); }
    catch (e) { debug(`pass threw: ${(e as Error).name}`); result = { stopped: "network", calls: 0 }; }
    finally { if (ctl === c) ctl = null; setProgress(null); o.onProgress?.(null); }
    if (stopped || !wanted || c.signal.aborted) { void writeDriverState(null); return; }
    const wait = waitAfter(result.stopped);
    // Another tab holds the pass: its own state stands; this tab writes nothing over it.
    if (result.stopped !== "other-tab") void writeDriverState({ state: "waiting", reason: result.stopped, ...(wait !== null ? { until: Date.now() + wait } : {}), at: Date.now() });
    if (wait === null) { debug(`pass ended: ${result.stopped}`); return; }
    clearTimer();
    timer = setTimeout(() => { timer = null; void loop(); }, wait);
  };
  const apply = (s: Settings) => {
    cachedSettings = s;
    const on = s.enabled && s.background && s.recommend;
    if (on === wanted) return;
    wanted = on;
    if (on) void loop();
    else { clearTimer(); ctl?.abort(); void writeDriverState(null); }
  };
  const off = onSettingsChanged(apply);
  void getSettings().then((s) => { if (!stopped) apply(s); });
  return {
    stop: () => { stopped = true; wanted = false; off(); clearTimer(); if (ctl) { ctl.abort(); void writeDriverState(null); } client.close(); void releasePass(o.holder); },
    running: () => ctl !== null,
  };
}
