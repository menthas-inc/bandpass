// The seed read (019 AC-12; 020; 027): what a Like this press reads of Bandcamp before the server is asked. The keys
// to ask by (for an artist or label, its discography under 010's daily cap, one call at most), and, only when the
// server calls the seed thin, the first page of its buyer list (three lists for an artist or label, none already
// kept). No fan page is read: the browser's own walk and its graph are gone (027). One call at a time through the
// shared lease (its interval, budget and backoff, as 013's press read). Ids only in what it returns (BP-6).
import { SCHEDULER } from "../scheduler/config";
import { withLease } from "../scheduler/lease";
import type { CollectorsEntry } from "../feed/collectorsStore";
import type { BandDetails } from "../host/band";
import type { Result } from "../host/http";
import type { Collectors } from "../host/supporters";
import type { LikeSeed } from "../messages";
import type { BandRecord } from "./bandStore";
import type { RateLimitEvent } from "./stores";

export interface LikeReadDeps {
  fanId: number; now(): number; signal?: AbortSignal;
  collectors: { /** Every stored list for the keys, in one read. */ getMany(keys: string[]): Promise<Map<string, CollectorsEntry>>; /** Fetches and stores one page of buyers, keeping the item's band with it when known. */ fetch(key: string, bandId?: number): Promise<Result<Collectors>> };
  /** 010: a discography call, and the band store it fills. */
  fetchBand(bandId: number): Promise<Result<BandDetails>>;
  bands: { /** Every record, tombstones and check records included. */ all(): Promise<Map<number, BandRecord>>; put(b: BandDetails): Promise<void> };
  scheduler: { /** 010: the rolling day of band calls. */ bandCallsToday(): Promise<number>; recordBandCall(): Promise<void>; nextRunAt(): Promise<number> };
  /** One call under the shared lease (`withLease(holder, fn)`). */
  underLease<T>(fn: () => Promise<Result<T>>): Promise<Result<T>>;
  onRateLimit(ev: RateLimitEvent): Promise<void>;
  /** 020: a track's album id where the release cache knows it (no call), so a thin track is asked, and its buyers read, by its album. */
  albumOf?(key: string): Promise<number | null>;
}
/** 020: how far the read goes. `keys`: what to ask the server by; `buyers`: also the seed's buyer lists. */
export type LikeReadUpTo = "keys" | "buyers";
export type LikeReadStop = "done" | "cancelled" | "rate-limited" | "network" | "changed" | "band-cap";
export interface LikeReadResult { stopped: LikeReadStop; calls: number; /** With `rate-limited` before a call: how long the scheduler asks to wait. */ waitMs?: number;
  /** The seed's release keys, newest first, twenty at most. */ keys?: string[]; /** `buyers`: fan ids from the buyer lists in Bandcamp's order, 200 at most, never the person. */ buyers?: number[] }

/** Of an artist or label, this many newest releases' buyer lists. */
const LIKE_SEED_LISTS = 3;
/** 020: what one ask of the server may carry (src/sync/client.ts likeBody). */
const SERVER_SEEDS = 20; const SERVER_BUYERS = 200;
/** A wait longer than this is the scheduler's backoff or budget, said to the person rather than waited out. */
const WAIT_MS = 20_000;

/** The lease a Like this call runs under. A press (the pasted link's look-up, and the bounded read: one buyer list, three
    for an artist) goes at the next free moment, as a play press does (live pass 2026-11-19: the look-up waited behind fifty cards' details). */
export const likeLease = (holder: string) => <T>(fn: () => Promise<Result<T>>): Promise<Result<T>> => withLease(holder, fn, { preempt: true });

/** 027 AC-8: a thin seed's buyers for a load, which never calls Bandcamp: from the buyer lists already kept for the keys the press would read
    (a release's one, an artist's or a label's three newest), or null when one of them is missing. Never the person. */
export async function cachedBuyers(keys: string[], d: { fanId: number; getMany: LikeReadDeps["collectors"]["getMany"] }): Promise<number[] | null> {
  const want = keys.slice(0, LIKE_SEED_LISTS);
  const stored = await d.getMany(want);
  if (!want.length || want.some((k) => !stored.has(k))) return null;
  return [...new Set(want.flatMap((k) => stored.get(k)!.fanIds))].filter((id) => id !== d.fanId).slice(0, SERVER_BUYERS);
}

export async function readForSeed(seed: LikeSeed, d: LikeReadDeps, upTo: LikeReadUpTo): Promise<LikeReadResult> {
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
  if (seed.kind === "release" && seed.key?.[0] === "t") { const album = await d.albumOf?.(seed.key).catch(() => null); if (album) keys = [`a${album}`]; }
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
  return stop("done", { keys: all.slice(0, SERVER_SEEDS), buyers: buyers.slice(0, SERVER_BUYERS) });
}
