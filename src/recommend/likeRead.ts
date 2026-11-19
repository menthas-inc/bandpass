// The seed read (019 AC-12): before a Like build, a seed the graph barely knows has its buyers read. The seed's
// buyer list (for an artist or label, its discography under 010's daily cap, then the lists of its three newest
// releases), then up to twenty of those buyers' first pages the graph has not read in thirty days, in the list's
// order. One call at a time through the shared lease (its interval, budget and backoff, as 013's press read); it
// takes no pass record, so it never deadlocks with the collection pass. Graph writes go through the worker, as
// the pass's do; ids and catalogue fields only (BP-6).
import { SCHEDULER } from "../scheduler/config";
import { withLease } from "../scheduler/lease";
import type { Result } from "../host/http";
import type { LikeSeed } from "../messages";
import { itemRow, type PassDeps, type RateLimitEvent } from "./pass";

export interface LikeReadDeps extends Pick<PassDeps, "collectors" | "fetchFanPage" | "fetchBand" | "bands" | "now" | "signal"> {
  fanId: number;
  /** The person's owned and wished keys, for each fan's true shared count. */
  owned(): Promise<Set<string>>;
  graph: Pick<PassDeps["graph"], "fetchStates" | "write">;
  scheduler: Pick<PassDeps["scheduler"], "bandCallsToday" | "recordBandCall" | "nextRunAt">;
  /** One call under the shared lease (`withLease(holder, fn)`). */
  underLease<T>(fn: () => Promise<Result<T>>): Promise<Result<T>>;
  onRateLimit(ev: RateLimitEvent): Promise<void>;
  report?(done: number, of: number): void;
  /** 020: a track's album id where the release cache knows it (no call), so a thin track is asked, and its buyers read, by its album. */
  albumOf?(key: string): Promise<number | null>;
}
/** 020: how far the read goes. `keys`: what to ask the server by; `buyers`: also the seed's buyer lists; `fans` (019): also their pages. */
export type LikeReadUpTo = "keys" | "buyers" | "fans";
export type LikeReadStop = "done" | "cancelled" | "rate-limited" | "network" | "changed" | "band-cap";
export interface LikeReadResult { stopped: LikeReadStop; calls: number; /** With `rate-limited` before a call: how long the scheduler asks to wait. */ waitMs?: number;
  /** 020, `keys` and `buyers`: the seed's release keys, newest first, twenty at most. */ keys?: string[]; /** 020, `buyers`: fan ids from the buyer lists in Bandcamp's order, 200 at most, never the person. */ buyers?: number[] }

/** Enough fans who bought the seed already read: no call. */
export const LIKE_WARM_FANS = 20;
/** At most this many fan pages a press. */
export const LIKE_READ_FANS = 20;
/** Of an artist or label, this many newest releases' buyer lists. */
const LIKE_SEED_LISTS = 3;
/** 020: what one ask of the server may carry (src/sync/client.ts likeBody). */
const SERVER_SEEDS = 20; const SERVER_BUYERS = 200;
/** A wait longer than this is the scheduler's backoff or budget, said to the person rather than waited out. */
const WAIT_MS = 20_000;

/** The lease a Like this call runs under. A press (the pasted link's look-up, and the server path's bounded read: one
    buyer list, three for an artist) goes at the next free moment, as a play press does; the browser's own read of up to
    twenty fan pages keeps the queue's interval (live pass 2026-11-19: the look-up waited behind fifty cards' details). */
export const likeLease = (holder: string, press: boolean) => <T>(fn: () => Promise<Result<T>>): Promise<Result<T>> => withLease(holder, fn, press ? { preempt: true } : {});

export async function readForSeed(seed: LikeSeed, d: LikeReadDeps, upTo: LikeReadUpTo = "fans"): Promise<LikeReadResult> {
  let calls = 0;
  const stop = (stopped: LikeReadStop, extra: Partial<LikeReadResult> = {}): LikeReadResult => ({ stopped, calls, ...extra });
  /** Before each call: Cancel, then a backoff or budget the scheduler holds. */
  const gate = async (): Promise<LikeReadResult | null> => {
    if (d.signal?.aborted) return stop("cancelled");
    const wait = (await d.scheduler.nextRunAt()) - d.now();
    return wait > WAIT_MS ? stop("rate-limited", { waitMs: wait }) : null;
  };
  const failed = async (kind: "rate-limited" | "network" | "shape" | "http"): Promise<LikeReadResult> => {
    // Only Bandcamp's own limit is an event for the popup: a network answer may be our own lease not coming in time, and withLease records real failures itself (host-page review).
    if (kind === "rate-limited") await d.onRateLimit({ at: d.now(), kind: "429", runsInHour: 0, intervalMs: SCHEDULER.minIntervalMs, pass: "recommend" }).catch(() => undefined);
    return stop(kind === "rate-limited" ? "rate-limited" : kind === "network" ? "network" : "changed");
  };

  // The release keys whose buyers are the seed's.
  let keys: string[] = seed.key ? [seed.key] : [];
  if (seed.kind === "release" && upTo !== "fans" && seed.key?.[0] === "t") { const album = await d.albumOf?.(seed.key).catch(() => null); if (album) keys = [`a${album}`]; }
  let all = keys;
  if (seed.kind !== "release") {
    const known = (await d.bands.all()).get(seed.bandId);
    let releases = known && !known.gone ? known.releases.map((r) => ({ key: `${r.type}${r.itemId}`, releasedAt: r.releasedAt })) : null;
    if (!releases) {
      if ((await d.scheduler.bandCallsToday()) >= SCHEDULER.bandDailyCap) return stop("band-cap");
      const g = await gate(); if (g) return g;
      const r = await d.underLease(() => d.fetchBand(seed.bandId)); calls++;
      await d.scheduler.recordBandCall();
      if (!r.ok) return failed(r.failure.kind);
      await d.bands.put(r.value);
      const now = d.now();
      // As the pass writes a discography: the model learns the band's releases and their band id.
      if (r.value.releases.length) await d.graph.write({ items: r.value.releases.map((x) => ({ key: x.key, type: x.type, id: Number(x.key.slice(1)) || 0, bandId: x.bandId, artId: x.artId, title: x.title, artist: x.artist, supporters: 0, ...(x.releasedAt !== null ? { releasedAt: x.releasedAt } : {}), seenAt: now, source: "band" as const })) });
      releases = r.value.releases;
    }
    all = releases.slice().sort((a, b) => (b.releasedAt ?? -Infinity) - (a.releasedAt ?? -Infinity)).map((r) => r.key);
    keys = all.slice(0, LIKE_SEED_LISTS);
  }
  if (upTo === "keys") return stop("done", { keys: all.slice(0, SERVER_SEEDS) });

  // Their buyer lists, stored or read.
  const stored = await d.collectors.getMany(keys);
  const lists: number[][] = [];
  for (const key of keys) {
    const s = stored.get(key);
    if (s) { lists.push(s.fanIds); continue; }
    const g = await gate(); if (g) return g;
    // A label's id is not its releases' band: the list keeps the band only for a release or an artist seed.
    const r = await d.underLease(() => d.collectors.fetch(key, seed.kind === "label" ? undefined : seed.bandId)); calls++;
    if (!r.ok) return failed(r.failure.kind);
    lists.push(r.value.fanIds);
  }
  const buyers = [...new Set(lists.flat())].filter((id) => id !== d.fanId);
  // 020 AC-9: a connected device sends the ids and reads no fan page.
  if (upTo === "buyers") return stop("done", { keys: all.slice(0, SERVER_SEEDS), buyers: buyers.slice(0, SERVER_BUYERS) });

  // The cold gate: fans with a fresh page in the graph among the buyers.
  const now = d.now();
  const fresh = new Set((await d.graph.fetchStates()).filter((f) => now - f.fetchedAt < SCHEDULER.fanFreshMs).map((f) => f.fanId));
  if (buyers.filter((id) => fresh.has(id)).length >= LIKE_WARM_FANS) return stop("done");
  const toRead = buyers.filter((id) => !fresh.has(id)).slice(0, LIKE_READ_FANS);
  // shortcut: the first twenty in Bandcamp's order (newest first), not chosen by overlap; upgrade if the live pass finds the lists thin.
  const mine = await d.owned();
  let done = 0;
  if (toRead.length) d.report?.(0, toRead.length);
  for (const fanId of toRead) {
    const g = await gate(); if (g) return g;
    const r = await d.underLease(() => d.fetchFanPage(fanId)); calls++;
    if (!r.ok) return failed(r.failure.kind);
    const t = d.now();
    if (r.value.private && r.value.dropped === 0) return stop("changed");
    if (r.value.private) await d.graph.write({ fetch: { fanId, fetchedAt: t, state: "nodata" } });
    else {
      const items = r.value.items;
      await d.graph.write({
        fans: [{ fanId, fetchedAt: t, items: items.map((i) => ({ key: i.key, month: i.month })), shared: items.filter((i) => mine.has(i.key)).length, source: "like" }],
        items: items.map((i) => itemRow(i, t)),
      });
    }
    d.report?.(++done, toRead.length);
  }
  return stop("done");
}
